import {
  ABOUT_ACCOUNT_CACHE_TTL_MS,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  isUILocaleSetting,
  isUIThemeSetting,
  MAX_ABOUT_ACCOUNT_CACHE_ENTRIES,
  MAX_HANDLE_HISTORY_ENTRIES,
  MAX_PROTECTED_ANCHORS,
  MAX_TOP_SIGNAL_ENTRIES,
  maybeUpsertProtectedAnchor,
  pruneExpiredTopSignals,
  recordHandleObservation,
  STORAGE_KEYS,
  upsertAboutAccountCache,
  upsertTopSignalEntries,
  type AboutAccountRecord,
  type ExtractedAuthor,
  type FilterConfig,
  type HandleHistoryRecord,
  type ImpersonatedTargetInfo,
  type InterceptionLogEntry,
  type ProtectedAnchor,
  type RuleEvidence,
  type SuspectedFalsePositiveSignal,
  type TopSignalEntry,
  type TweetScene,
} from '@keepxclean/shared';
import { getActiveErrors, getErrors } from '../i18n/errors';
import { setActiveLocaleSetting } from '../i18n/state';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  digest,
  localDate,
  rollStats,
  UI_KEYS,
  type AppState,
  type CloudSyncMeta,
  type CloudSyncStatus,
  type ParseHealthState,
} from '../services/model';
import {
  CORE_GRAPHQL_OPS,
  normalizeParseHealth,
  PARSE_HEALTH_MAX_TOP_KEYS,
  PARSE_HEALTH_MIN_SPAN_MS,
  sanitizeParseHealthReport,
} from '../services/parse-health';
import { PROTO_POLLUTION_KEYS, SCREEN_NAME, UID } from '../services/schema';
import { assert, validateConfig, validateSnapshot } from '../services/validation';
import { serialQueue } from './config';
import {
  canonicalJson,
  computePreMigrationSyncedHashes,
  deepClonePlainData,
  extractSyncedPayload,
  sanitizePlainBackupData,
  sha256Hex,
} from './sync-hash';

export { rollStats };

const TWEET_ID_RE = /^\d{1,30}$/;
const RULE_ID_RE = /^[a-z0-9_]{1,64}$/;
const MAX_DATE_MS = 8_640_000_000_000_000;
const MAX_LOG_BATCH = 2000;
const MAX_LOG_EVIDENCE_ITEMS = 16;
const VALID_LOG_SCENES = new Set<TweetScene>([
  'timeline',
  'reply',
  'search',
  'profile',
  'bookmarks',
  'notifications',
]);

const VALID_SUSPECTED_SIGNALS = new Set<SuspectedFalsePositiveSignal>([
  'high_followers',
  'follower_reply',
  'high_likes',
  'quote_comment',
  'trusted_context',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return false;
  }
  if (Object.prototype.toString.call(value) !== '[object Object]') {
    return false;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (PROTO_POLLUTION_KEYS.has(key)) return false;
  }
  return true;
}

function readOwnData(obj: Record<string, unknown>, key: string): unknown {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (
    !desc ||
    !('value' in desc) ||
    typeof desc.get === 'function' ||
    typeof desc.set === 'function'
  ) {
    return undefined;
  }
  return desc.value;
}

function sanitizeLogEvidence(raw: unknown): RuleEvidence[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: RuleEvidence[] = [];
  const limit = Math.min(raw.length, MAX_LOG_EVIDENCE_ITEMS);
  for (let i = 0; i < limit; i++) {
    const desc = Object.getOwnPropertyDescriptor(raw, i);
    if (
      !desc ||
      !('value' in desc) ||
      typeof desc.get === 'function' ||
      typeof desc.set === 'function'
    ) {
      continue;
    }
    const item = desc.value;
    if (!isPlainRecord(item)) continue;
    const label = readOwnData(item, 'label');
    const value = readOwnData(item, 'value');
    if (typeof label !== 'string') continue;
    let cleanValue: string | number | boolean;
    if (typeof value === 'string') {
      cleanValue = value.slice(0, 500);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      cleanValue = value;
    } else if (typeof value === 'boolean') {
      cleanValue = value;
    } else {
      continue;
    }
    const key = readOwnData(item, 'key');
    const entry: RuleEvidence = {
      label: label.slice(0, 200),
      value: cleanValue,
    };
    if (
      typeof key === 'string' &&
      key.length > 0 &&
      !PROTO_POLLUTION_KEYS.has(key)
    ) {
      entry.key = key.slice(0, 64);
    }
    out.push(entry);
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeLogEntry(raw: unknown): InterceptionLogEntry | null {
  if (!isPlainRecord(raw)) return null;
  const tweetId = readOwnData(raw, 'tweetId');
  const ruleId = readOwnData(raw, 'ruleId');
  const reasonText = readOwnData(raw, 'reasonText');
  const timestamp = readOwnData(raw, 'timestamp');
  if (
    typeof tweetId !== 'string' ||
    !TWEET_ID_RE.test(tweetId) ||
    typeof ruleId !== 'string' ||
    !RULE_ID_RE.test(ruleId) ||
    PROTO_POLLUTION_KEYS.has(ruleId) ||
    typeof reasonText !== 'string' ||
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp) ||
    timestamp < 0 ||
    timestamp > MAX_DATE_MS
  ) {
    return null;
  }
  const rawScene = readOwnData(raw, 'scene');
  if (
    rawScene !== undefined &&
    (typeof rawScene !== 'string' ||
      !VALID_LOG_SCENES.has(rawScene as TweetScene))
  ) {
    return null;
  }
  const scene: TweetScene = (rawScene as TweetScene | undefined) ?? 'timeline';
  const rawId = readOwnData(raw, 'id');
  const rawAuthorUid = readOwnData(raw, 'authorUid');
  const rawScreenName = readOwnData(raw, 'authorScreenName');
  const rawAuthorName = readOwnData(raw, 'authorName');
  const rawAvatar = readOwnData(raw, 'authorAvatar');
  const rawSnippet = readOwnData(raw, 'tweetSnippet');
  const evidence = sanitizeLogEvidence(readOwnData(raw, 'evidence'));

  let suspectedSignals: SuspectedFalsePositiveSignal[] | undefined;
  const rawSignals = readOwnData(raw, 'suspectedSignals');
  if (
    Array.isArray(rawSignals) &&
    Object.getPrototypeOf(rawSignals) === Array.prototype &&
    Object.getOwnPropertySymbols(rawSignals).length === 0 &&
    Object.getOwnPropertyNames(rawSignals).length === rawSignals.length + 1
  ) {
    const cleanedSignals: SuspectedFalsePositiveSignal[] = [];
    const seenSignals = new Set<SuspectedFalsePositiveSignal>();
    for (
      let i = 0;
      i < rawSignals.length && cleanedSignals.length < 5;
      i++
    ) {
      const desc = Object.getOwnPropertyDescriptor(rawSignals, i);
      if (
        !desc ||
        !('value' in desc) ||
        typeof desc.get === 'function' ||
        typeof desc.set === 'function'
      ) {
        suspectedSignals = undefined;
        cleanedSignals.length = 0;
        break;
      }
      const sig = desc.value;
      if (
        typeof sig === 'string' &&
        VALID_SUSPECTED_SIGNALS.has(sig as SuspectedFalsePositiveSignal) &&
        !seenSignals.has(sig as SuspectedFalsePositiveSignal)
      ) {
        seenSignals.add(sig as SuspectedFalsePositiveSignal);
        cleanedSignals.push(sig as SuspectedFalsePositiveSignal);
      }
    }
    if (cleanedSignals.length > 0) {
      suspectedSignals = cleanedSignals;
    }
  }
  const eligibleForSuspected =
    ruleId !== 'promoted_ad' && ruleId !== 'local_blocklist';
  const rawSuspectedFlag = readOwnData(raw, 'suspectedFalsePositive');
  const suspectedFalsePositive =
    eligibleForSuspected &&
    (rawSuspectedFlag === true || Boolean(suspectedSignals?.length));

  const readNonNegNum = (key: string): number | undefined => {
    const val = readOwnData(raw, key);
    return typeof val === 'number' && Number.isFinite(val) && val >= 0
      ? val
      : undefined;
  };
  const authorFollowers = readNonNegNum('authorFollowers');
  const authorDailyRate = readNonNegNum('authorDailyRate');
  const favoriteCount = readNonNegNum('favoriteCount');
  const rawIsBlue = readOwnData(raw, 'authorIsBlue');
  const rawIsReply = readOwnData(raw, 'isReply');
  const rawBio = readOwnData(raw, 'authorBio');
  const rawImp = readOwnData(raw, 'impersonatedTarget');
  let impersonatedTarget: ImpersonatedTargetInfo | undefined;
  if (isPlainRecord(rawImp)) {
    const impUid = readOwnData(rawImp, 'uid');
    const impSn = readOwnData(rawImp, 'screenName');
    const impName = readOwnData(rawImp, 'name');
    const impFl = readOwnData(rawImp, 'followersCount');
    const impSource = readOwnData(rawImp, 'source');
    const impSignal = readOwnData(rawImp, 'signal');
    if (
      typeof impUid === 'string' &&
      UID.test(impUid) &&
      typeof impSn === 'string' &&
      (impSource === 'local_radar' || impSource === 'crowd_consensus')
    ) {
      impersonatedTarget = {
        uid: impUid,
        screenName: impSn.slice(0, 100),
        ...(typeof impName === 'string' && impName.length > 0
          ? { name: impName.slice(0, 200) }
          : {}),
        ...(typeof impFl === 'number' && Number.isFinite(impFl) && impFl >= 0
          ? { followersCount: impFl }
          : {}),
        source: impSource,
        ...(typeof impSignal === 'string' &&
        [
          'handle_confusable',
          'handle_affix',
          'name_lure',
          'avatar_clone',
          'crowd_consensus',
        ].includes(impSignal)
          ? { signal: impSignal as ImpersonatedTargetInfo['signal'] }
          : {}),
      };
    }
  }

  const clean: InterceptionLogEntry = {
    id:
      typeof rawId === 'string' && rawId.length > 0
        ? rawId.slice(0, 128)
        : `${tweetId}-${Math.floor(timestamp)}`,
    tweetId,
    authorUid:
      typeof rawAuthorUid === 'string' &&
      !PROTO_POLLUTION_KEYS.has(rawAuthorUid) &&
      !(rawAuthorUid in Object.prototype)
        ? rawAuthorUid.slice(0, 64)
        : '',
    authorScreenName:
      typeof rawScreenName === 'string' ? rawScreenName.slice(0, 100) : '',
    authorName:
      typeof rawAuthorName === 'string' ? rawAuthorName.slice(0, 200) : '',
    tweetSnippet:
      typeof rawSnippet === 'string' ? rawSnippet.slice(0, 500) : '',
    scene,
    ruleId: ruleId as InterceptionLogEntry['ruleId'],
    reasonText: reasonText.slice(0, 500),
    timestamp,
    ...(typeof rawAvatar === 'string' &&
    rawAvatar.length <= 2048 &&
    /^https:\/\//.test(rawAvatar)
      ? { authorAvatar: rawAvatar }
      : {}),
    ...(authorFollowers !== undefined ? { authorFollowers } : {}),
    ...(authorDailyRate !== undefined ? { authorDailyRate } : {}),
    ...(typeof rawIsBlue === 'boolean' ? { authorIsBlue: rawIsBlue } : {}),
    ...(typeof rawBio === 'string' && rawBio.length > 0
      ? { authorBio: rawBio.slice(0, 500) }
      : {}),
    ...(favoriteCount !== undefined ? { favoriteCount } : {}),
    ...(typeof rawIsReply === 'boolean' ? { isReply: rawIsReply } : {}),
    ...(impersonatedTarget ? { impersonatedTarget } : {}),
    ...(evidence ? { evidence } : {}),
    ...(suspectedFalsePositive ? { suspectedFalsePositive: true } : {}),
    ...(eligibleForSuspected && suspectedSignals ? { suspectedSignals } : {}),
  };
  return clean;
}

const CLOUD_SYNC_STATUSES = new Set<CloudSyncStatus>([
  'idle',
  'syncing',
  'synced',
  'conflict',
  'quota_exceeded',
  'error',
]);

let onConfigWrittenHook: ((config: FilterConfig) => void) | undefined;

export function setOnConfigWrittenHook(
  fn: ((config: FilterConfig) => void) | undefined
) {
  onConfigWrittenHook = fn;
}

export const enqueue = serialQueue();

export async function readConfig(): Promise<FilterConfig> {
  const data = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
  const config =
    data[STORAGE_KEYS.CONFIG] === undefined
      ? createDefaultConfig()
      : validateConfig(data[STORAGE_KEYS.CONFIG]);
  setActiveLocaleSetting(config.locale);
  return config;
}

export async function writeConfig(
  config: FilterConfig,
  options?: { skipCloudSync?: boolean }
): Promise<FilterConfig> {
  const validated = validateConfig(config);
  setActiveLocaleSetting(validated.locale);
  await chrome.storage.local.set({
    [STORAGE_KEYS.CONFIG]: validated,
  });
  if (!options?.skipCloudSync) {
    onConfigWrittenHook?.(validated);
  }
  return validated;
}

export function normalizeCloudSyncMeta(raw: unknown): CloudSyncMeta {
  if (!isPlainRecord(raw)) {
    return defaultCloudSyncMeta();
  }
  const rawStatus = readOwnData(raw, 'status');
  const status =
    typeof rawStatus === 'string' &&
    CLOUD_SYNC_STATUSES.has(rawStatus as CloudSyncStatus)
      ? (rawStatus as CloudSyncStatus)
      : 'idle';
  const meta: CloudSyncMeta = {
    enabled: readOwnData(raw, 'enabled') === true,
    status,
  };
  const lastPushAt = readOwnData(raw, 'lastPushAt');
  if (typeof lastPushAt === 'number' && Number.isFinite(lastPushAt)) {
    meta.lastPushAt = lastPushAt;
  }
  const lastPullAt = readOwnData(raw, 'lastPullAt');
  if (typeof lastPullAt === 'number' && Number.isFinite(lastPullAt)) {
    meta.lastPullAt = lastPullAt;
  }
  const bytesUsed = readOwnData(raw, 'bytesUsed');
  if (typeof bytesUsed === 'number' && Number.isFinite(bytesUsed)) {
    meta.bytesUsed = bytesUsed;
  }
  const chunkCount = readOwnData(raw, 'chunkCount');
  if (typeof chunkCount === 'number' && Number.isFinite(chunkCount)) {
    meta.chunkCount = chunkCount;
  }
  const error = readOwnData(raw, 'error');
  if (typeof error === 'string' && error) {
    meta.error = error;
  }
  const pendingRemote = readOwnData(raw, 'pendingRemote');
  if (isPlainRecord(pendingRemote)) {
    const clonedRemote = deepClonePlainData(pendingRemote, 16);
    if (clonedRemote.ok && isPlainRecord(clonedRemote.value)) {
      meta.pendingRemote = clonedRemote.value as CloudSyncMeta['pendingRemote'];
    }
  }
  const remoteUpdatedAt = readOwnData(raw, 'remoteUpdatedAt');
  if (typeof remoteUpdatedAt === 'number' && Number.isFinite(remoteUpdatedAt)) {
    meta.remoteUpdatedAt = remoteUpdatedAt;
  }
  const deviceId = readOwnData(raw, 'deviceId');
  if (typeof deviceId === 'string' && deviceId) {
    meta.deviceId = deviceId;
  }
  const lastSyncedSha256 = readOwnData(raw, 'lastSyncedSha256');
  if (typeof lastSyncedSha256 === 'string' && lastSyncedSha256) {
    meta.lastSyncedSha256 = lastSyncedSha256;
  }
  return meta;
}

export async function readCloudSyncMeta(): Promise<CloudSyncMeta> {
  const data = await chrome.storage.local.get(UI_KEYS.cloudSync);
  return normalizeCloudSyncMeta(data[UI_KEYS.cloudSync]);
}

export async function writeCloudSyncMeta(meta: CloudSyncMeta): Promise<void> {
  await chrome.storage.local.set({
    [UI_KEYS.cloudSync]: normalizeCloudSyncMeta(meta),
  });
}

export { normalizeParseHealth };

export async function readParseHealth(): Promise<ParseHealthState> {
  const data = await chrome.storage.local.get(UI_KEYS.health);
  return normalizeParseHealth(data[UI_KEYS.health]);
}

export async function updateParseHealth(
  incoming: unknown
): Promise<ParseHealthState> {
  const report = sanitizeParseHealthReport(incoming);
  const data = await chrome.storage.local.get(UI_KEYS.health);
  const prev = normalizeParseHealth(data[UI_KEYS.health]);
  if (!report) {
    return prev;
  }
  if (report.status === 'ok') {
    if (
      prev.status === 'ok' &&
      prev.consecutiveZeroCount === 0 &&
      prev.dismissedAt === undefined
    ) {
      return prev;
    }
    const clean = defaultParseHealth();
    await chrome.storage.local.set({ [UI_KEYS.health]: clean });
    return clean;
  }

  let mergedFirst: number | undefined;
  let mergedLast: number | undefined;
  if (prev.status === 'degraded') {
    if (
      prev.firstFailureAt !== undefined &&
      prev.lastFailureAt !== undefined &&
      report.firstFailureAt !== undefined &&
      report.lastFailureAt !== undefined
    ) {
      mergedFirst = Math.min(prev.firstFailureAt, report.firstFailureAt);
      mergedLast = Math.max(
        prev.lastFailureAt,
        report.lastFailureAt,
        mergedFirst + PARSE_HEALTH_MIN_SPAN_MS
      );
    } else if (
      prev.firstFailureAt !== undefined &&
      prev.lastFailureAt !== undefined
    ) {
      mergedFirst = prev.firstFailureAt;
      mergedLast = prev.lastFailureAt;
    } else if (
      report.firstFailureAt !== undefined &&
      report.lastFailureAt !== undefined
    ) {
      mergedFirst = report.firstFailureAt;
      mergedLast = report.lastFailureAt;
    }
  } else if (
    report.firstFailureAt !== undefined &&
    report.lastFailureAt !== undefined
  ) {
    mergedFirst = report.firstFailureAt;
    mergedLast = report.lastFailureAt;
  }

  const next: ParseHealthState =
    prev.status === 'degraded'
      ? {
          status: 'degraded',
          consecutiveZeroCount: Math.max(
            prev.consecutiveZeroCount,
            report.consecutiveZeroCount
          ),
          ...(mergedFirst !== undefined && mergedLast !== undefined
            ? { firstFailureAt: mergedFirst, lastFailureAt: mergedLast }
            : {}),
          endpoints: [
            ...new Set([...prev.endpoints, ...report.endpoints]),
          ].slice(0, CORE_GRAPHQL_OPS.length),
          topKeys: [...new Set([...prev.topKeys, ...report.topKeys])].slice(
            0,
            PARSE_HEALTH_MAX_TOP_KEYS
          ),
          ...(prev.dismissedAt !== undefined
            ? { dismissedAt: prev.dismissedAt }
            : {}),
        }
      : {
          ...report,
          ...(mergedFirst !== undefined && mergedLast !== undefined
            ? { firstFailureAt: mergedFirst, lastFailureAt: mergedLast }
            : {}),
        };

  await chrome.storage.local.set({ [UI_KEYS.health]: next });
  return next;
}

export async function dismissParseHealth(): Promise<ParseHealthState> {
  const prev = await readParseHealth();
  if (prev.status !== 'degraded') return prev;
  const next: ParseHealthState = {
    ...prev,
    dismissedAt: Date.now(),
  };
  await chrome.storage.local.set({ [UI_KEYS.health]: next });
  return next;
}

export async function recoverConfig(expected: string) {
  const e = getActiveErrors();
  const data = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
  const rawConfig = data[STORAGE_KEYS.CONFIG];
  assert(digest(rawConfig) === expected, e.configChangedReload);
  const fresh = createDefaultConfig();
  if (
    rawConfig &&
    typeof rawConfig === 'object' &&
    !Array.isArray(rawConfig)
  ) {
    const raw = rawConfig as Record<string, unknown>;
    if (isUILocaleSetting(raw.locale)) {
      fresh.locale = raw.locale;
    }
    if (isUIThemeSetting(raw.theme)) {
      fresh.theme = raw.theme;
    }
  }
  setActiveLocaleSetting(fresh.locale);
  await chrome.storage.local.set({
    [UI_KEYS.backup]: {
      config: rawConfig,
      savedAt: Date.now(),
    },
    [STORAGE_KEYS.CONFIG]: fresh,
  });
}

function readStorageEntry(storageObj: unknown, key: string): unknown {
  if (!storageObj || typeof storageObj !== 'object' || Array.isArray(storageObj)) {
    return undefined;
  }
  return readOwnData(storageObj as Record<string, unknown>, key);
}

export async function initializeStorage() {
  await enqueue(async () => {
    const data = await chrome.storage.local.get(null);
    const updates: Record<string, unknown> = {};
    let migratedCloudSyncSha256: string | undefined;
    const rawStoredConfig = readStorageEntry(data, STORAGE_KEYS.CONFIG);
    if (rawStoredConfig === undefined) {
      const fresh = createDefaultConfig();
      fresh.onboardingDismissed = false;
      setActiveLocaleSetting(fresh.locale);
      updates[STORAGE_KEYS.CONFIG] = fresh;
    } else {
      const originalRaw = rawStoredConfig;
      if (readStorageEntry(data, UI_KEYS.backup) === undefined) {
        updates[UI_KEYS.backup] = {
          savedAt: Date.now(),
          config: sanitizePlainBackupData(originalRaw, 16) ?? null,
        };
      }
      try {
        const cfg = validateConfig(originalRaw);
        setActiveLocaleSetting(cfg.locale);
        const rawPresetVersion = isPlainRecord(originalRaw)
          ? readOwnData(originalRaw, 'presetVersion')
          : undefined;
        if (
          typeof rawPresetVersion !== 'number' ||
          rawPresetVersion < CURRENT_PRESET_VERSION
        ) {
          try {
            const rawCloudMeta = readStorageEntry(data, UI_KEYS.cloudSync);
            const existingCloudMeta =
              rawCloudMeta !== undefined
                ? normalizeCloudSyncMeta(rawCloudMeta)
                : undefined;
            if (
              existingCloudMeta?.lastSyncedSha256 &&
              existingCloudMeta.status !== 'conflict' &&
              isPlainRecord(originalRaw)
            ) {
              const preHashes = await computePreMigrationSyncedHashes(
                originalRaw,
                cfg
              );
              if (preHashes.has(existingCloudMeta.lastSyncedSha256)) {
                migratedCloudSyncSha256 = await sha256Hex(
                  canonicalJson(extractSyncedPayload(cfg))
                );
              }
            }
          } catch {
            // Ignore hash advance failure without aborting config migration write
          }
          updates[STORAGE_KEYS.CONFIG] = cfg;
        }
      } catch {
        // Preserve corrupt config for recovery backup above
      }
    }
    if (readStorageEntry(data, UI_KEYS.stats) === undefined) {
      const oldRaw = readStorageEntry(data, STORAGE_KEYS.STATS);
      const old = isPlainRecord(oldRaw) ? oldRaw : undefined;
      const oldTotal = old ? readOwnData(old, 'totalBlocked') : undefined;
      const oldByRuleRaw = old ? readOwnData(old, 'byRule') : undefined;
      const clonedByRule = isPlainRecord(oldByRuleRaw)
        ? deepClonePlainData(oldByRuleRaw, 4)
        : { ok: false as const };
      updates[UI_KEYS.stats] = {
        ...defaultStats(),
        totalBlocked:
          typeof oldTotal === 'number' && Number.isFinite(oldTotal)
            ? oldTotal
            : 0,
        byRule:
          clonedByRule.ok && isPlainRecord(clonedByRule.value)
            ? (clonedByRule.value as Record<string, number>)
            : {},
        ...(old ? { partialDay: localDate() } : {}),
      };
    }
    const rawSyncEntry = readStorageEntry(data, UI_KEYS.sync);
    if (rawSyncEntry === undefined) {
      updates[UI_KEYS.sync] = {
        status: 'idle',
        source: readStorageEntry(data, STORAGE_KEYS.CROWD_SNAPSHOT)
          ? 'cache'
          : 'builtin',
      };
    } else if (
      isPlainRecord(rawSyncEntry) &&
      readOwnData(rawSyncEntry, 'status') === 'syncing'
    ) {
      const clonedSync = deepClonePlainData(rawSyncEntry, 4);
      const baseSync =
        clonedSync.ok && isPlainRecord(clonedSync.value)
          ? clonedSync.value
          : { source: 'builtin' };
      updates[UI_KEYS.sync] = {
        ...baseSync,
        status: 'error',
        error: getActiveErrors().restartedSyncInterrupted,
      };
    }
    const rawCloudSyncEntry = readStorageEntry(data, UI_KEYS.cloudSync);
    if (rawCloudSyncEntry === undefined) {
      updates[UI_KEYS.cloudSync] = defaultCloudSyncMeta();
    } else {
      const normalizedCloudMeta = normalizeCloudSyncMeta(rawCloudSyncEntry);
      let cloudMetaChanged = false;
      if (
        isPlainRecord(rawCloudSyncEntry) &&
        readOwnData(rawCloudSyncEntry, 'status') === 'syncing'
      ) {
        normalizedCloudMeta.status = 'idle';
        cloudMetaChanged = true;
      }
      if (
        migratedCloudSyncSha256 !== undefined &&
        normalizedCloudMeta.lastSyncedSha256 !== migratedCloudSyncSha256
      ) {
        normalizedCloudMeta.lastSyncedSha256 = migratedCloudSyncSha256;
        cloudMetaChanged = true;
      }
      if (cloudMetaChanged) {
        updates[UI_KEYS.cloudSync] = normalizedCloudMeta;
      }
    }
    if (readStorageEntry(data, UI_KEYS.health) === undefined) {
      updates[UI_KEYS.health] = defaultParseHealth();
    }
    if (readStorageEntry(data, STORAGE_KEYS.TOP_SIGNALS) === undefined) {
      updates[STORAGE_KEYS.TOP_SIGNALS] = [];
    }
    if (readStorageEntry(data, STORAGE_KEYS.ABOUT_ACCOUNTS) === undefined) {
      updates[STORAGE_KEYS.ABOUT_ACCOUNTS] = {};
    }
    if (Object.keys(updates).length) await chrome.storage.local.set(updates);
  });
}

export function normalizeHandleHistory(
  raw: unknown
): Record<string, HandleHistoryRecord> {
  if (!isPlainRecord(raw)) return {};
  const out: Record<string, HandleHistoryRecord> = {};
  const keys = Object.keys(raw);
  const limit = Math.min(keys.length, MAX_HANDLE_HISTORY_ENTRIES);
  for (let i = 0; i < limit; i++) {
    const uid = keys[i]!;
    if (!UID.test(uid)) continue;
    const item = readOwnData(raw, uid);
    if (!isPlainRecord(item)) continue;
    const current = readOwnData(item, 'current');
    const updatedAt = readOwnData(item, 'updatedAt');
    const rawPrev = readOwnData(item, 'previous');
    if (
      typeof current !== 'string' ||
      !SCREEN_NAME.test(current) ||
      typeof updatedAt !== 'number' ||
      !Number.isFinite(updatedAt)
    ) {
      continue;
    }
    const previous: HandleHistoryRecord['previous'] = [];
    if (Array.isArray(rawPrev)) {
      for (let j = 0; j < Math.min(rawPrev.length, 6); j++) {
        const p = rawPrev[j];
        if (!isPlainRecord(p)) continue;
        const sn = readOwnData(p, 'screenName');
        const seenAt = readOwnData(p, 'seenAt');
        if (
          typeof sn === 'string' &&
          SCREEN_NAME.test(sn) &&
          typeof seenAt === 'number' &&
          Number.isFinite(seenAt)
        ) {
          previous.push({ screenName: sn, seenAt });
        }
      }
    }
    out[uid] = { current, previous, updatedAt };
  }
  return out;
}

export function normalizeProtectedAnchors(
  raw: unknown
): Record<string, ProtectedAnchor> {
  if (!isPlainRecord(raw)) return {};
  const out: Record<string, ProtectedAnchor> = {};
  const keys = Object.keys(raw);
  const limit = Math.min(keys.length, MAX_PROTECTED_ANCHORS);
  for (let i = 0; i < limit; i++) {
    const uid = keys[i]!;
    if (!UID.test(uid)) continue;
    const item = readOwnData(raw, uid);
    if (!isPlainRecord(item)) continue;
    const screenName = readOwnData(item, 'screenName');
    const name = readOwnData(item, 'name');
    const followersCount = readOwnData(item, 'followersCount');
    const updatedAt = readOwnData(item, 'updatedAt');
    const pinned = readOwnData(item, 'pinned');
    const avatarUrl = readOwnData(item, 'avatarUrl');
    const avatarDhash = readOwnData(item, 'avatarDhash');
    if (
      typeof screenName !== 'string' ||
      !SCREEN_NAME.test(screenName) ||
      typeof name !== 'string' ||
      typeof followersCount !== 'number' ||
      !Number.isFinite(followersCount) ||
      followersCount < 0
    ) {
      continue;
    }
    out[uid] = {
      uid,
      screenName,
      name: name.slice(0, 200),
      followersCount,
      ...(pinned === true ? { pinned: true } : {}),
      ...(typeof updatedAt === 'number' && Number.isFinite(updatedAt)
        ? { updatedAt }
        : {}),
      ...(typeof avatarUrl === 'string' && /^https:\/\//.test(avatarUrl)
        ? { avatarUrl: avatarUrl.slice(0, 2048) }
        : {}),
      ...(typeof avatarDhash === 'string' && /^[0-9a-f]{16}$/i.test(avatarDhash)
        ? { avatarDhash: avatarDhash.toLowerCase() }
        : {}),
    };
  }
  return out;
}

export async function observeAuthorsInStorage(
  rawAuthors: unknown
): Promise<{ historyChanged: boolean; anchorsChanged: boolean }> {
  if (!Array.isArray(rawAuthors) || rawAuthors.length === 0) {
    return { historyChanged: false, anchorsChanged: false };
  }
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.CONFIG,
    STORAGE_KEYS.HANDLE_HISTORY,
    STORAGE_KEYS.PROTECTED_ANCHORS,
  ]);
  const config =
    data[STORAGE_KEYS.CONFIG] === undefined
      ? createDefaultConfig()
      : validateConfig(data[STORAGE_KEYS.CONFIG]);
  const handleHistory = normalizeHandleHistory(data[STORAGE_KEYS.HANDLE_HISTORY]);
  const protectedAnchors = normalizeProtectedAnchors(
    data[STORAGE_KEYS.PROTECTED_ANCHORS]
  );

  let historyChanged = false;
  let anchorsChanged = false;
  const nowMs = Date.now();
  const limit = Math.min(rawAuthors.length, 200);

  for (let i = 0; i < limit; i++) {
    const raw = rawAuthors[i];
    if (!isPlainRecord(raw)) continue;
    const restId = readOwnData(raw, 'restId');
    const screenName = readOwnData(raw, 'screenName');
    const name = readOwnData(raw, 'name');
    const followersCount = readOwnData(raw, 'followersCount');
    if (
      typeof restId !== 'string' ||
      !UID.test(restId) ||
      typeof screenName !== 'string' ||
      !SCREEN_NAME.test(screenName)
    ) {
      continue;
    }
    if (
      recordHandleObservation(handleHistory, restId, screenName, nowMs).updated
    ) {
      historyChanged = true;
    }
    const following = readOwnData(raw, 'following') === true;
    const rawVt = readOwnData(raw, 'verifiedType');
    const verifiedType =
      rawVt === 'Business' || rawVt === 'Government' || rawVt === 'Blue'
        ? rawVt
        : undefined;
    const rawAvatar = readOwnData(raw, 'avatarUrl');
    const avatarUrl =
      typeof rawAvatar === 'string' && /^https:\/\//.test(rawAvatar)
        ? rawAvatar.slice(0, 2048)
        : undefined;
    const rawDhash = readOwnData(raw, 'avatarDhash');
    const avatarDhash =
      typeof rawDhash === 'string' && /^[0-9a-f]{16}$/i.test(rawDhash)
        ? rawDhash.toLowerCase()
        : undefined;
    const authorStub: ExtractedAuthor = {
      restId,
      screenName,
      name: typeof name === 'string' ? name.slice(0, 200) : screenName,
      bio: '',
      bioUrls: [],
      createdAt: '',
      followersCount:
        typeof followersCount === 'number' &&
        Number.isFinite(followersCount) &&
        followersCount >= 0
          ? followersCount
          : 0,
      friendsCount: 0,
      followRatio: 0,
      statusesCount: 0,
      dailyTweetRate: 0,
      mediaCount: 0,
      favouritesCount: 0,
      accountAgeDays: 365,
      isBlueVerified: verifiedType === 'Blue',
      verifiedType,
      following,
      followedBy: false,
      defaultProfileImage: false,
      avatarUrl,
      avatarDhash,
    };
    const isWhitelisted = Boolean(config.whitelistUids[restId]);
    if (
      maybeUpsertProtectedAnchor(
        protectedAnchors,
        authorStub,
        isWhitelisted,
        nowMs
      )
    ) {
      anchorsChanged = true;
    }
  }

  const updates: Record<string, unknown> = {};
  if (historyChanged) updates[STORAGE_KEYS.HANDLE_HISTORY] = handleHistory;
  if (anchorsChanged) updates[STORAGE_KEYS.PROTECTED_ANCHORS] = protectedAnchors;
  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
  return { historyChanged, anchorsChanged };
}

export async function saveProtectedAnchor(rawAnchor: unknown): Promise<void> {
  const e = getActiveErrors();
  assert(isPlainRecord(rawAnchor), e.expectObject('anchor'));
  const uid = readOwnData(rawAnchor, 'uid');
  const screenName = readOwnData(rawAnchor, 'screenName');
  const name = readOwnData(rawAnchor, 'name');
  const followersCount = readOwnData(rawAnchor, 'followersCount');
  const avatarUrl = readOwnData(rawAnchor, 'avatarUrl');
  const avatarDhash = readOwnData(rawAnchor, 'avatarDhash');
  assert(typeof uid === 'string' && UID.test(uid), e.uidNumericOnly);
  assert(
    typeof screenName === 'string' && SCREEN_NAME.test(screenName.trim()),
    e.invalidHandleFormat
  );
  const cleanSn = screenName.trim();
  const data = await chrome.storage.local.get(STORAGE_KEYS.PROTECTED_ANCHORS);
  const anchors = normalizeProtectedAnchors(data[STORAGE_KEYS.PROTECTED_ANCHORS]);
  anchors[uid] = {
    uid,
    screenName: cleanSn,
    name:
      typeof name === 'string' && name.trim().length > 0
        ? name.trim().slice(0, 200)
        : cleanSn,
    followersCount:
      typeof followersCount === 'number' &&
      Number.isFinite(followersCount) &&
      followersCount >= 0
        ? followersCount
        : anchors[uid]?.followersCount ?? 0,
    pinned: true,
    updatedAt: Date.now(),
    ...(typeof avatarUrl === 'string' && /^https:\/\//.test(avatarUrl)
      ? { avatarUrl: avatarUrl.slice(0, 2048) }
      : anchors[uid]?.avatarUrl
        ? { avatarUrl: anchors[uid]!.avatarUrl }
        : {}),
    ...(typeof avatarDhash === 'string' && /^[0-9a-f]{16}$/i.test(avatarDhash)
      ? { avatarDhash: avatarDhash.toLowerCase() }
      : anchors[uid]?.avatarDhash
        ? { avatarDhash: anchors[uid]!.avatarDhash }
        : {}),
  };
  const keys = Object.keys(anchors);
  if (keys.length > MAX_PROTECTED_ANCHORS) {
    const sorted = Object.values(anchors).sort((a, b) => {
      const rank = (item: ProtectedAnchor) => (item.pinned ? 2 : 1);
      const diff = rank(b) - rank(a);
      return diff !== 0 ? diff : (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    });
    const trimmed: Record<string, ProtectedAnchor> = {};
    for (const item of sorted.slice(0, MAX_PROTECTED_ANCHORS)) {
      trimmed[item.uid] = item;
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.PROTECTED_ANCHORS]: trimmed,
    });
    return;
  }
  await chrome.storage.local.set({
    [STORAGE_KEYS.PROTECTED_ANCHORS]: anchors,
  });
}

export async function deleteProtectedAnchor(uid: string): Promise<void> {
  const e = getActiveErrors();
  assert(typeof uid === 'string' && UID.test(uid), e.uidNumericOnly);
  const data = await chrome.storage.local.get(STORAGE_KEYS.PROTECTED_ANCHORS);
  const anchors = normalizeProtectedAnchors(data[STORAGE_KEYS.PROTECTED_ANCHORS]);
  if (Object.prototype.hasOwnProperty.call(anchors, uid)) {
    delete anchors[uid];
    await chrome.storage.local.set({
      [STORAGE_KEYS.PROTECTED_ANCHORS]: anchors,
    });
  }
}

function sanitizeTopSignalEntry(raw: unknown): TopSignalEntry | null {
  if (!isPlainRecord(raw)) return null;
  const tweetId = readOwnData(raw, 'tweetId');
  const authorUid = readOwnData(raw, 'authorUid');
  const authorScreenName = readOwnData(raw, 'authorScreenName');
  const authorName = readOwnData(raw, 'authorName');
  const textSnippet = readOwnData(raw, 'textSnippet');
  const publishedAtMs = readOwnData(raw, 'publishedAtMs');
  const capturedAtMs = readOwnData(raw, 'capturedAtMs');
  if (
    typeof tweetId !== 'string' ||
    !TWEET_ID_RE.test(tweetId) ||
    typeof authorUid !== 'string' ||
    !UID.test(authorUid) ||
    typeof authorScreenName !== 'string' ||
    !SCREEN_NAME.test(authorScreenName.trim()) ||
    typeof textSnippet !== 'string' ||
    typeof publishedAtMs !== 'number' ||
    !Number.isFinite(publishedAtMs) ||
    publishedAtMs <= 0 ||
    typeof capturedAtMs !== 'number' ||
    !Number.isFinite(capturedAtMs) ||
    capturedAtMs <= 0
  ) {
    return null;
  }
  const readNum = (k: string, def = 0): number => {
    const v = readOwnData(raw, k);
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : def;
  };
  const rawScene = readOwnData(raw, 'scene');
  const scene: TweetScene =
    typeof rawScene === 'string' && VALID_LOG_SCENES.has(rawScene as TweetScene)
      ? (rawScene as TweetScene)
      : 'timeline';
  const rawAvatar = readOwnData(raw, 'authorAvatar');
  const rawDomain = readOwnData(raw, 'primaryDomain');
  const pinned = readOwnData(raw, 'pinned') === true;
  const isEarlyBreakout = readOwnData(raw, 'isEarlyBreakout') === true;
  const isBookmarkGem = readOwnData(raw, 'isBookmarkGem') === true;
  const isLowReplyViral = readOwnData(raw, 'isLowReplyViral') === true;
  const rawReplyCount = readOwnData(raw, 'replyCount');
  const replyCount =
    typeof rawReplyCount === 'number' &&
    Number.isFinite(rawReplyCount) &&
    rawReplyCount >= 0
      ? Math.floor(rawReplyCount)
      : undefined;
  if (!isEarlyBreakout && !isBookmarkGem && !isLowReplyViral && !pinned) {
    return null;
  }

  return {
    tweetId,
    authorUid,
    authorScreenName: authorScreenName.trim(),
    authorName:
      typeof authorName === 'string' && authorName.trim().length > 0
        ? authorName.trim().slice(0, 200)
        : authorScreenName.trim(),
    ...(typeof rawAvatar === 'string' && /^https:\/\//.test(rawAvatar)
      ? { authorAvatar: rawAvatar.slice(0, 2048) }
      : {}),
    authorFollowers: readNum('authorFollowers'),
    textSnippet: textSnippet.slice(0, 240),
    publishedAtMs,
    capturedAtMs,
    updatedAtMs: readNum('updatedAtMs', capturedAtMs),
    scene,
    isEarlyBreakout,
    isBookmarkGem,
    ...(isLowReplyViral ? { isLowReplyViral: true } : {}),
    reachRatio: readNum('reachRatio'),
    bookmarkToLikeRatio: readNum('bookmarkToLikeRatio'),
    viewsPerMinute: readNum('viewsPerMinute'),
    viewCount: readNum('viewCount'),
    favoriteCount: readNum('favoriteCount'),
    bookmarkCount: readNum('bookmarkCount'),
    ...(replyCount !== undefined ? { replyCount } : {}),
    ...(typeof rawDomain === 'string' && rawDomain.trim().length > 0
      ? { primaryDomain: rawDomain.trim().slice(0, 120) }
      : {}),
    ...(pinned ? { pinned: true } : {}),
  };
}

export function normalizeTopSignals(
  raw: unknown,
  nowMs = Date.now()
): TopSignalEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: TopSignalEntry[] = [];
  const limit = Math.min(raw.length, MAX_TOP_SIGNAL_ENTRIES * 2);
  for (let i = 0; i < limit; i++) {
    const desc = Object.getOwnPropertyDescriptor(raw, i);
    if (
      !desc ||
      !('value' in desc) ||
      typeof desc.get === 'function' ||
      typeof desc.set === 'function'
    ) {
      continue;
    }
    const clean = sanitizeTopSignalEntry(desc.value);
    if (clean) list.push(clean);
  }
  return pruneExpiredTopSignals(list, nowMs);
}

function sanitizeAboutAccountRecord(raw: unknown): AboutAccountRecord | null {
  if (!isPlainRecord(raw)) return null;
  const uid = readOwnData(raw, 'uid');
  const screenName = readOwnData(raw, 'screenName');
  const fetchedAt = readOwnData(raw, 'fetchedAt');
  if (
    typeof uid !== 'string' ||
    !UID.test(uid) ||
    typeof screenName !== 'string' ||
    typeof fetchedAt !== 'number' ||
    !Number.isFinite(fetchedAt) ||
    fetchedAt <= 0
  ) {
    return null;
  }
  const basedIn = readOwnData(raw, 'basedIn');
  const createdCountry = readOwnData(raw, 'createdCountry');
  const usernameChangeCount = readOwnData(raw, 'usernameChangeCount');
  const lastUsernameChangedAt = readOwnData(raw, 'lastUsernameChangedAt');
  const verifiedSince = readOwnData(raw, 'verifiedSince');
  const verifiedSinceMs = readOwnData(raw, 'verifiedSinceMs');
  const isDormantTakeoverSuspect =
    readOwnData(raw, 'isDormantTakeoverSuspect') === true;

  return {
    uid,
    screenName: screenName.trim().slice(0, 100),
    ...(typeof basedIn === 'string' && basedIn.trim()
      ? { basedIn: basedIn.trim().slice(0, 80) }
      : {}),
    ...(typeof createdCountry === 'string' && createdCountry.trim()
      ? { createdCountry: createdCountry.trim().slice(0, 80) }
      : {}),
    ...(typeof usernameChangeCount === 'number' &&
    Number.isFinite(usernameChangeCount) &&
    usernameChangeCount >= 0
      ? { usernameChangeCount: Math.floor(usernameChangeCount) }
      : {}),
    ...(typeof lastUsernameChangedAt === 'string' && lastUsernameChangedAt.trim()
      ? { lastUsernameChangedAt: lastUsernameChangedAt.trim().slice(0, 32) }
      : {}),
    ...(typeof verifiedSince === 'string' && verifiedSince.trim()
      ? { verifiedSince: verifiedSince.trim().slice(0, 32) }
      : {}),
    ...(typeof verifiedSinceMs === 'number' && Number.isFinite(verifiedSinceMs)
      ? { verifiedSinceMs }
      : {}),
    ...(isDormantTakeoverSuspect ? { isDormantTakeoverSuspect: true } : {}),
    fetchedAt,
  };
}

export function normalizeAboutAccounts(
  raw: unknown,
  nowMs = Date.now()
): Record<string, AboutAccountRecord> {
  if (!isPlainRecord(raw)) return {};
  const cutoff = nowMs - ABOUT_ACCOUNT_CACHE_TTL_MS;
  const entries: AboutAccountRecord[] = [];
  const keys = Object.keys(raw);
  const limit = Math.min(keys.length, MAX_ABOUT_ACCOUNT_CACHE_ENTRIES * 2);
  for (let i = 0; i < limit; i++) {
    const k = keys[i]!;
    if (!UID.test(k)) continue;
    const item = sanitizeAboutAccountRecord(readOwnData(raw, k));
    if (item && item.uid === k && item.fetchedAt > cutoff) {
      entries.push(item);
    }
  }
  entries.sort((a, b) => b.fetchedAt - a.fetchedAt);
  const out: Record<string, AboutAccountRecord> = {};
  for (const item of entries.slice(0, MAX_ABOUT_ACCOUNT_CACHE_ENTRIES)) {
    out[item.uid] = item;
  }
  return out;
}

export async function upsertTopSignalsInStorage(
  rawEntries: unknown,
  nowMs = Date.now()
): Promise<TopSignalEntry[]> {
  if (!Array.isArray(rawEntries)) return [];
  const cleanBatch: TopSignalEntry[] = [];
  for (let i = 0; i < Math.min(rawEntries.length, 50); i++) {
    const clean = sanitizeTopSignalEntry(rawEntries[i]);
    if (clean) cleanBatch.push(clean);
  }
  const data = await chrome.storage.local.get(STORAGE_KEYS.TOP_SIGNALS);
  const current = normalizeTopSignals(data[STORAGE_KEYS.TOP_SIGNALS], nowMs);
  if (cleanBatch.length === 0) return current;
  const next = upsertTopSignalEntries(current, cleanBatch, nowMs);
  await chrome.storage.local.set({ [STORAGE_KEYS.TOP_SIGNALS]: next });
  return next;
}

export async function pinTopSignalInStorage(
  tweetId: string,
  pinned: boolean,
  nowMs = Date.now()
): Promise<void> {
  const e = getActiveErrors();
  assert(
    typeof tweetId === 'string' && TWEET_ID_RE.test(tweetId),
    e.invalidString('tweetId')
  );
  const data = await chrome.storage.local.get(STORAGE_KEYS.TOP_SIGNALS);
  const current = normalizeTopSignals(data[STORAGE_KEYS.TOP_SIGNALS], nowMs);
  const next = current.map((item) => {
    if (item.tweetId !== tweetId) return item;
    if (pinned) return { ...item, pinned: true };
    const { pinned: _omit, ...rest } = item;
    return rest;
  });
  await chrome.storage.local.set({
    [STORAGE_KEYS.TOP_SIGNALS]: pruneExpiredTopSignals(next, nowMs),
  });
}

export async function deleteTopSignalInStorage(
  tweetId: string,
  nowMs = Date.now()
): Promise<void> {
  const e = getActiveErrors();
  assert(
    typeof tweetId === 'string' && TWEET_ID_RE.test(tweetId),
    e.invalidString('tweetId')
  );
  const data = await chrome.storage.local.get(STORAGE_KEYS.TOP_SIGNALS);
  const current = normalizeTopSignals(data[STORAGE_KEYS.TOP_SIGNALS], nowMs);
  const next = current.filter((item) => item.tweetId !== tweetId);
  await chrome.storage.local.set({ [STORAGE_KEYS.TOP_SIGNALS]: next });
}

export async function clearTopSignalsInStorage(
  keepPinned = true,
  nowMs = Date.now()
): Promise<void> {
  if (!keepPinned) {
    await chrome.storage.local.set({ [STORAGE_KEYS.TOP_SIGNALS]: [] });
    return;
  }
  const data = await chrome.storage.local.get(STORAGE_KEYS.TOP_SIGNALS);
  const current = normalizeTopSignals(data[STORAGE_KEYS.TOP_SIGNALS], nowMs);
  const next = current.filter((item) => item.pinned === true);
  await chrome.storage.local.set({ [STORAGE_KEYS.TOP_SIGNALS]: next });
}

export async function saveAboutAccountInStorage(
  rawRecord: unknown,
  nowMs = Date.now()
): Promise<AboutAccountRecord> {
  const e = getActiveErrors();
  const clean = sanitizeAboutAccountRecord(rawRecord);
  assert(clean !== null, e.expectObject('aboutAccount'));
  const data = await chrome.storage.local.get(STORAGE_KEYS.ABOUT_ACCOUNTS);
  const current = normalizeAboutAccounts(
    data[STORAGE_KEYS.ABOUT_ACCOUNTS],
    nowMs
  );
  const next = upsertAboutAccountCache(current, clean, nowMs);
  await chrome.storage.local.set({ [STORAGE_KEYS.ABOUT_ACCOUNTS]: next });
  return next[clean.uid]!;
}

export async function pruneLocalTelemetryCaches(
  nowMs = Date.now()
): Promise<void> {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.TOP_SIGNALS,
    STORAGE_KEYS.ABOUT_ACCOUNTS,
  ]);
  const updates: Record<string, unknown> = {};
  const rawTop = data[STORAGE_KEYS.TOP_SIGNALS];
  if (Array.isArray(rawTop) && rawTop.length > 0) {
    const prunedTop = normalizeTopSignals(rawTop, nowMs);
    if (prunedTop.length !== rawTop.length) {
      updates[STORAGE_KEYS.TOP_SIGNALS] = prunedTop;
    }
  }
  const rawAbout = data[STORAGE_KEYS.ABOUT_ACCOUNTS];
  if (isPlainRecord(rawAbout)) {
    const prunedAbout = normalizeAboutAccounts(rawAbout, nowMs);
    if (Object.keys(prunedAbout).length !== Object.keys(rawAbout).length) {
      updates[STORAGE_KEYS.ABOUT_ACCOUNTS] = prunedAbout;
    }
  }
  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
}

export async function readBadgeState() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.CONFIG,
    UI_KEYS.stats,
  ]);
  const config =
    data[STORAGE_KEYS.CONFIG] === undefined
      ? createDefaultConfig()
      : validateConfig(data[STORAGE_KEYS.CONFIG]);
  return {
    enabled: config.enabled,
    todayBlocked: rollStats(data[UI_KEYS.stats] ?? defaultStats()).todayBlocked,
  };
}

export async function readState(): Promise<AppState> {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.CONFIG,
    STORAGE_KEYS.CROWD_SNAPSHOT,
    STORAGE_KEYS.INTERCEPTION_LOGS,
    STORAGE_KEYS.HANDLE_HISTORY,
    STORAGE_KEYS.PROTECTED_ANCHORS,
    STORAGE_KEYS.TOP_SIGNALS,
    STORAGE_KEYS.ABOUT_ACCOUNTS,
    UI_KEYS.sync,
    UI_KEYS.cloudSync,
    UI_KEYS.health,
    UI_KEYS.stats,
    UI_KEYS.operations,
    UI_KEYS.imports,
  ]);
  const config =
    data[STORAGE_KEYS.CONFIG] === undefined
      ? createDefaultConfig()
      : validateConfig(data[STORAGE_KEYS.CONFIG]);
  setActiveLocaleSetting(config.locale);
  const e = getErrors(config.locale);
  let snapshot = createDefaultCrowdSnapshot();
  let sync = data[UI_KEYS.sync] ?? { status: 'idle', source: 'builtin' };
  if (data[STORAGE_KEYS.CROWD_SNAPSHOT]) {
    try {
      snapshot = validateSnapshot(data[STORAGE_KEYS.CROWD_SNAPSHOT]);
    } catch {
      sync = {
        ...sync,
        status: 'error',
        source: 'builtin',
        error: e.corruptSnapshotFallback,
      };
    }
  }
  return {
    config,
    snapshot,
    sync,
    cloudSync: normalizeCloudSyncMeta(data[UI_KEYS.cloudSync]),
    health: normalizeParseHealth(data[UI_KEYS.health]),
    stats: rollStats(data[UI_KEYS.stats] ?? defaultStats()),
    logs: data[STORAGE_KEYS.INTERCEPTION_LOGS] ?? [],
    operations: data[UI_KEYS.operations] ?? [],
    imports: data[UI_KEYS.imports] ?? [],
    handleHistory: normalizeHandleHistory(data[STORAGE_KEYS.HANDLE_HISTORY]),
    protectedAnchors: normalizeProtectedAnchors(
      data[STORAGE_KEYS.PROTECTED_ANCHORS]
    ),
    topSignals: normalizeTopSignals(data[STORAGE_KEYS.TOP_SIGNALS]),
    aboutAccounts: normalizeAboutAccounts(data[STORAGE_KEYS.ABOUT_ACCOUNTS]),
  };
}

export async function appendLogs(entries: InterceptionLogEntry[]) {
  if (!Array.isArray(entries) || !entries.length) return;
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.INTERCEPTION_LOGS,
    UI_KEYS.stats,
    UI_KEYS.seenTweets,
  ]);
  const old: InterceptionLogEntry[] = Array.isArray(
    data[STORAGE_KEYS.INTERCEPTION_LOGS]
  )
    ? data[STORAGE_KEYS.INTERCEPTION_LOGS]
    : [];
  // Keep deduplication independent of the 200 visible logs and manual clearing.
  // Only IDs are retained, bounded to the most recent 10,000 unique tweets.
  const seenRaw: unknown[] = Array.isArray(data[UI_KEYS.seenTweets])
    ? data[UI_KEYS.seenTweets]
    : [];
  const seen = new Set(
    seenRaw.filter((id): id is string => typeof id === 'string')
  );
  const storedCount = seen.size;
  for (const log of old) {
    if (typeof log?.tweetId === 'string') seen.add(log.tweetId);
  }
  const fresh: InterceptionLogEntry[] = [];
  const limit = Math.min(entries.length, MAX_LOG_BATCH);
  for (let i = 0; i < limit; i++) {
    const desc = Object.getOwnPropertyDescriptor(entries, i);
    if (
      !desc ||
      !('value' in desc) ||
      typeof desc.get === 'function' ||
      typeof desc.set === 'function'
    ) {
      continue;
    }
    const clean = sanitizeLogEntry(desc.value);
    if (!clean || seen.has(clean.tweetId)) continue;
    seen.add(clean.tweetId);
    fresh.push(clean);
  }
  if (!fresh.length && data[UI_KEYS.stats]?.todayDate === localDate()) {
    // Ads can evict IDs that are still visible. Keep them after a history clear.
    if (seen.size !== storedCount) {
      await chrome.storage.local.set({
        [UI_KEYS.seenTweets]: [...seen].slice(-10000),
      });
    }
    return;
  }
  const stats = rollStats(data[UI_KEYS.stats] ?? defaultStats());
  if (
    !stats.byRule ||
    typeof stats.byRule !== 'object' ||
    Array.isArray(stats.byRule)
  ) {
    stats.byRule = {};
  }
  const bucketByDate = new Map(
    (stats.dailyHistory ?? []).map((entry) => [entry.date, entry])
  );
  const nonAdFresh: InterceptionLogEntry[] = [];
  for (const entry of fresh) {
    const prevCount =
      Object.prototype.hasOwnProperty.call(stats.byRule, entry.ruleId) &&
      typeof stats.byRule[entry.ruleId] === 'number' &&
      Number.isFinite(stats.byRule[entry.ruleId])
        ? stats.byRule[entry.ruleId]
        : 0;
    stats.byRule[entry.ruleId] = prevCount + 1;
    const entryDate = localDate(new Date(entry.timestamp));
    const isToday = entryDate === stats.todayDate;
    const bucket = bucketByDate.get(entryDate);
    if (entry.ruleId === 'promoted_ad') {
      stats.totalAdsHidden = (stats.totalAdsHidden ?? 0) + 1;
      if (isToday) stats.todayAdsHidden = (stats.todayAdsHidden ?? 0) + 1;
      if (bucket) bucket.ads += 1;
    } else {
      stats.totalBlocked++;
      if (isToday) stats.todayBlocked++;
      if (bucket) bucket.blocked += 1;
      nonAdFresh.push(entry);
    }
  }
  await chrome.storage.local.set({
    [UI_KEYS.seenTweets]: [...seen].slice(-10000),
    [STORAGE_KEYS.INTERCEPTION_LOGS]: [...nonAdFresh, ...old].slice(0, 200),
    [UI_KEYS.stats]: stats,
  });
}

import {
  createDefaultPostXRayConfig,
  createDefaultUICleanConfig,
  CURRENT_PRESET_VERSION,
  isDefaultQuickPeekConfig,
  MAX_ACCOUNT_NOTES,
  type AccountNoteEntry,
  type FilterConfig,
} from '@keepxclean/shared';
import type {
  SyncedConfigFields,
  SyncedConfigPayload,
} from '../services/model';
import { PROTO_POLLUTION_KEYS } from '../services/schema';
import { validateConfig } from '../services/validation';

export const SYNCED_CONFIG_KEYS: readonly (keyof SyncedConfigFields)[] = [
  'enabled',
  'preset',
  'presetVersion',
  'interceptionMode',
  'sceneModes',
  'exemptFollowing',
  'exemptFollowers',
  'profileSceneBadgeOnly',
  'showInlineXRayPills',
  'showSidebarNavEntry',
  'postXRay',
  'uiClean',
  'quickPeek',
  'locale',
  'theme',
  'enableCloudKeywords',
  'enabledCloudLangGroups',
  'disabledCloudKeywordIds',
  'cloudKeywordExcludeWords',
  'rules',
  'installedPacks',
  'accountNotes',
] as const;

const V030_HIGH_FREQ_NEW_FIELDS = [
  'dailyAverageEnabled',
  'dailyAverageExemptReplies',
  'dailyAverageMaxFollowers',
  'maxTopLevelRepliesPerAuthor',
] as const;

const V040_REPLY_SPAM_NEW_FIELDS = [
  'blockBlueReplySpam',
  'blueReplyMaxFollowers',
  'blockAllLowFollowerBlueReplies',
] as const;

const V060_REPLY_SPAM_NEW_FIELDS = [
  'blockSniperReplies',
  'sniperMaxLatencySeconds',
  'blockCrossThreadDuplicates',
] as const;

const V090_REPLY_SPAM_NEW_FIELDS = ['blockAiSlopReplies'] as const;

const V090_UI_CLEAN_NEW_FIELDS = [
  'hideLeftNavBloat',
  'defaultFollowingTab',
  'hideRepostsInFollowing',
] as const;

const syncHashTextEncoder = new TextEncoder();

const BACKUP_BUDGET_EXCEEDED = Symbol('BACKUP_BUDGET_EXCEEDED');

export function deepClonePlainData(
  value: unknown,
  maxDepth = 16,
  ancestors: WeakSet<object> = new WeakSet<object>(),
  budget: { remaining: number; containers?: number } = {
    remaining: 350_000,
    containers: 40_000,
  },
  revisits: WeakMap<object, number> = new WeakMap<object, number>()
): { ok: true; value: unknown } | { ok: false } {
  try {
    budget.remaining -= 1;
    if (budget.remaining < 0 || maxDepth < 0) return { ok: false };
    if (
      value === null ||
      value === undefined ||
      typeof value === 'boolean' ||
      typeof value === 'string'
    ) {
      return { ok: true, value };
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? { ok: true, value } : { ok: false };
    }
    if (typeof value !== 'object') {
      return { ok: false };
    }
    if (budget.containers !== undefined) {
      budget.containers -= 1;
      if (budget.containers < 0) return { ok: false };
    }
    if (ancestors.has(value)) {
      return { ok: false };
    }
    const visits = (revisits.get(value) ?? 0) + 1;
    revisits.set(value, visits);
    if (visits > 128) {
      return { ok: false };
    }
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        return { ok: false };
      }
      if (Object.getOwnPropertySymbols(value).length !== 0) {
        return { ok: false };
      }
      const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
      if (
        !lenDesc ||
        lenDesc.get !== undefined ||
        lenDesc.set !== undefined ||
        !('value' in lenDesc) ||
        typeof lenDesc.value !== 'number' ||
        !Number.isInteger(lenDesc.value) ||
        lenDesc.value < 0
      ) {
        return { ok: false };
      }
      const len = lenDesc.value;
      if (len > 16 && visits > 8) {
        return { ok: false };
      }
      if (len + 1 > budget.remaining) {
        budget.remaining = -1;
        return { ok: false };
      }
      const ownNames = Object.getOwnPropertyNames(value);
      budget.remaining -= ownNames.length;
      if (budget.remaining < 0 || ownNames.length !== len + 1) {
        return { ok: false };
      }
      ancestors.add(value);
      try {
        const out: unknown[] = [];
        for (let i = 0; i < len; i++) {
          const desc = Object.getOwnPropertyDescriptor(value, String(i));
          if (
            !desc ||
            desc.get !== undefined ||
            desc.set !== undefined ||
            !('value' in desc)
          ) {
            return { ok: false };
          }
          const child = deepClonePlainData(
            desc.value,
            maxDepth - 1,
            ancestors,
            budget,
            revisits
          );
          if (!child.ok) return { ok: false };
          out.push(child.value);
        }
        return { ok: true, value: out };
      } finally {
        ancestors.delete(value);
      }
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false };
    }
    if (Object.getOwnPropertySymbols(value).length !== 0) {
      return { ok: false };
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return { ok: false };
    }
    const keys = Object.getOwnPropertyNames(value);
    if (keys.length > 16 && visits > 8) {
      return { ok: false };
    }
    budget.remaining -= keys.length;
    if (budget.remaining < 0) {
      return { ok: false };
    }
    ancestors.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (PROTO_POLLUTION_KEYS.has(key)) {
          return { ok: false };
        }
        const desc = Object.getOwnPropertyDescriptor(value, key);
        if (
          !desc ||
          desc.get !== undefined ||
          desc.set !== undefined ||
          !('value' in desc)
        ) {
          return { ok: false };
        }
        const child = deepClonePlainData(
          desc.value,
          maxDepth - 1,
          ancestors,
          budget,
          revisits
        );
        if (!child.ok) return { ok: false };
        out[key] = child.value;
      }
      return { ok: true, value: out };
    } finally {
      ancestors.delete(value);
    }
  } catch {
    return { ok: false };
  }
}

function sanitizePlainBackupDataInner(
  value: unknown,
  maxDepth: number,
  ancestors: WeakSet<object>,
  budget: { remaining: number; containers?: number },
  revisits: WeakMap<object, number>
): unknown {
  try {
    budget.remaining -= 1;
    if (budget.remaining < 0) {
      throw BACKUP_BUDGET_EXCEEDED;
    }
    if (maxDepth < 0) return undefined;
    if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string'
    ) {
      return value;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : undefined;
    }
    if (typeof value !== 'object') {
      return undefined;
    }
    if (budget.containers !== undefined) {
      budget.containers -= 1;
      if (budget.containers < 0) {
        throw BACKUP_BUDGET_EXCEEDED;
      }
    }
    if (ancestors.has(value)) {
      return undefined;
    }
    const visits = (revisits.get(value) ?? 0) + 1;
    revisits.set(value, visits);
    if (visits > 128) {
      throw BACKUP_BUDGET_EXCEEDED;
    }
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        return undefined;
      }
      const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
      if (
        !lenDesc ||
        lenDesc.get !== undefined ||
        lenDesc.set !== undefined ||
        !('value' in lenDesc) ||
        typeof lenDesc.value !== 'number' ||
        !Number.isInteger(lenDesc.value) ||
        lenDesc.value < 0
      ) {
        return undefined;
      }
      const len = lenDesc.value;
      const limit = Math.min(len, 50_000);
      if (limit > 16 && visits > 8) {
        throw BACKUP_BUDGET_EXCEEDED;
      }
      if (limit > budget.remaining) {
        budget.remaining = -1;
        throw BACKUP_BUDGET_EXCEEDED;
      }
      const ownNames = Object.getOwnPropertyNames(value);
      if (ownNames.length > 17 && visits > 8) {
        throw BACKUP_BUDGET_EXCEEDED;
      }
      budget.remaining -= Math.max(limit, ownNames.length);
      if (budget.remaining < 0) {
        throw BACKUP_BUDGET_EXCEEDED;
      }
      if (Object.getOwnPropertySymbols(value).length !== 0) {
        return undefined;
      }
      ancestors.add(value);
      try {
        const out: unknown[] = [];
        if (ownNames.length === len + 1 && len <= 50_000) {
          for (let i = 0; i < limit; i++) {
            const desc = Object.getOwnPropertyDescriptor(value, String(i));
            if (
              !desc ||
              desc.get !== undefined ||
              desc.set !== undefined ||
              !('value' in desc)
            ) {
              continue;
            }
            const child = sanitizePlainBackupDataInner(
              desc.value,
              maxDepth - 1,
              ancestors,
              budget,
              revisits
            );
            if (child !== undefined) {
              out.push(child);
            }
          }
        } else {
          const indices: number[] = [];
          for (const k of ownNames) {
            if (k === 'length') continue;
            const idx = Number(k);
            if (
              Number.isInteger(idx) &&
              idx >= 0 &&
              idx < limit &&
              String(idx) === k
            ) {
              indices.push(idx);
            }
          }
          indices.sort((a, b) => a - b);
          for (const i of indices) {
            const desc = Object.getOwnPropertyDescriptor(value, String(i));
            if (
              !desc ||
              desc.get !== undefined ||
              desc.set !== undefined ||
              !('value' in desc)
            ) {
              continue;
            }
            const child = sanitizePlainBackupDataInner(
              desc.value,
              maxDepth - 1,
              ancestors,
              budget,
              revisits
            );
            if (child !== undefined) {
              out.push(child);
            }
          }
        }
        return out;
      } finally {
        ancestors.delete(value);
      }
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return undefined;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return undefined;
    }
    const keys = Object.getOwnPropertyNames(value);
    if (keys.length > 16 && visits > 8) {
      throw BACKUP_BUDGET_EXCEEDED;
    }
    budget.remaining -= keys.length;
    if (budget.remaining < 0) {
      throw BACKUP_BUDGET_EXCEEDED;
    }
    if (Object.getOwnPropertySymbols(value).length !== 0) {
      return undefined;
    }
    ancestors.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (PROTO_POLLUTION_KEYS.has(key)) continue;
        const desc = Object.getOwnPropertyDescriptor(value, key);
        if (
          !desc ||
          !desc.enumerable ||
          desc.get !== undefined ||
          desc.set !== undefined ||
          !('value' in desc)
        ) {
          continue;
        }
        const child = sanitizePlainBackupDataInner(
          desc.value,
          maxDepth - 1,
          ancestors,
          budget,
          revisits
        );
        if (child !== undefined) {
          out[key] = child;
        }
      }
      return out;
    } finally {
      ancestors.delete(value);
    }
  } catch (err) {
    if (err === BACKUP_BUDGET_EXCEEDED) throw err;
    return undefined;
  }
}

/**
 * Best-effort descriptor-safe plain-JSON cloner for pre-migration storage backups.
 * Never invokes getters/setters, omits cyclic references, bounds total node count,
 * and omits non-cloneable fields (functions, symbols, bigints, non-finite numbers,
 * prototype-pollution keys) so `chrome.storage.local.set` never throws `DataCloneError`
 * or executes hostile getters.
 */
export function sanitizePlainBackupData(
  value: unknown,
  maxDepth = 16,
  ancestors: WeakSet<object> = new WeakSet<object>(),
  budget: { remaining: number; containers?: number } = {
    remaining: 350_000,
    containers: 40_000,
  },
  revisits: WeakMap<object, number> = new WeakMap<object, number>()
): unknown {
  try {
    return sanitizePlainBackupDataInner(
      value,
      maxDepth,
      ancestors,
      budget,
      revisits
    );
  } catch {
    return undefined;
  }
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item === undefined ? 'null' : canonicalJson(item)
    );
    return `[${items.join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const pairs: string[] = [];
  for (const key of keys) {
    const entryVal = obj[key];
    if (entryVal === undefined) continue;
    pairs.push(`${JSON.stringify(key)}:${canonicalJson(entryVal)}`);
  }
  return `{${pairs.join(',')}}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = syncHashTextEncoder.encode(input);
  const buffer = new Uint8Array(encoded).buffer;
  const digestBuf = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const MAX_SYNCED_ACCOUNT_NOTES_BYTES = 52_000;
const syncNotesEncoder = new TextEncoder();

export function compactAccountNotesForSync(
  notes: Record<string, AccountNoteEntry> | undefined
): Record<string, AccountNoteEntry> | undefined {
  if (!notes) return undefined;
  const entries = Object.values(notes);
  if (entries.length === 0) return undefined;
  const sorted = [...entries].sort(
    (a, b) => b.updatedAt - a.updatedAt || a.uid.localeCompare(b.uid)
  );
  const out: Record<string, AccountNoteEntry> = {};
  let usedBytes = 2; // "{}"
  let count = 0;
  for (const entry of sorted) {
    if (count >= MAX_ACCOUNT_NOTES) break;
    const compact: AccountNoteEntry = {
      uid: entry.uid,
      screenName: entry.screenName,
      ...(entry.name ? { name: entry.name } : {}),
      presetId: entry.presetId,
      label: entry.label,
      color: entry.color,
      ...(entry.memo ? { memo: entry.memo } : {}),
      ...(entry.evidence
        ? {
            evidence: {
              tweetId: entry.evidence.tweetId,
              authorScreenName: entry.evidence.authorScreenName,
              snippet: '',
              capturedAt: entry.evidence.capturedAt,
            },
          }
        : {}),
      updatedAt: entry.updatedAt,
    };
    const itemBytes =
      syncNotesEncoder.encode(JSON.stringify(entry.uid)).byteLength +
      1 +
      syncNotesEncoder.encode(JSON.stringify(compact)).byteLength +
      (count > 0 ? 1 : 0);
    if (usedBytes + itemBytes > MAX_SYNCED_ACCOUNT_NOTES_BYTES && count > 0) {
      break;
    }
    out[entry.uid] = compact;
    usedBytes += itemBytes;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

export function extractSyncedPayload(
  config: FilterConfig
): SyncedConfigPayload {
  const syncedNotes = compactAccountNotesForSync(config.accountNotes);
  return {
    version: 1,
    enabled: config.enabled,
    preset: config.preset,
    presetVersion: config.presetVersion ?? CURRENT_PRESET_VERSION,
    interceptionMode: config.interceptionMode,
    sceneModes: structuredClone(
      config.sceneModes ?? {
        for_you: 'inherit',
        following: 'inherit',
        lists: 'inherit',
        communities: 'inherit',
        explore: 'inherit',
        reply: 'inherit',
        search: 'inherit',
      }
    ),
    exemptFollowing: config.exemptFollowing,
    exemptFollowers: config.exemptFollowers ?? true,
    profileSceneBadgeOnly: config.profileSceneBadgeOnly,
    showInlineXRayPills: config.showInlineXRayPills ?? true,
    ...(config.showSidebarNavEntry === false
      ? { showSidebarNavEntry: false }
      : {}),
    postXRay: structuredClone(
      config.postXRay ?? createDefaultPostXRayConfig()
    ),
    uiClean: (() => {
      const uc = structuredClone(
        config.uiClean ?? createDefaultUICleanConfig()
      );
      // Post-v0.10 optional fields stay out of the payload while off, so
      // configs that never touched them keep their previous sync hash.
      if (uc.hideSidebarPremium !== true) delete uc.hideSidebarPremium;
      if (!uc.hiddenLeftNavItems?.length) delete uc.hiddenLeftNavItems;
      return uc;
    })(),
    ...(config.quickPeek && !isDefaultQuickPeekConfig(config.quickPeek)
      ? (() => {
          const { dismissedIntroTip: _localOnly, ...syncedQp } =
            structuredClone(config.quickPeek);
          void _localOnly;
          if (syncedQp.mediaDirectTheatre === true) {
            delete syncedQp.mediaDirectTheatre;
          }
          if (syncedQp.theatreAutoUnmute === true) {
            delete syncedQp.theatreAutoUnmute;
          }
          return { quickPeek: syncedQp };
        })()
      : {}),
    locale: config.locale,
    theme: config.theme,
    enableCloudKeywords: config.enableCloudKeywords,
    ...(config.enabledCloudLangGroups !== undefined
      ? { enabledCloudLangGroups: [...config.enabledCloudLangGroups] }
      : {}),
    disabledCloudKeywordIds: [...config.disabledCloudKeywordIds],
    ...(config.cloudKeywordExcludeWords &&
    Object.keys(config.cloudKeywordExcludeWords).length > 0
      ? {
          cloudKeywordExcludeWords: structuredClone(
            config.cloudKeywordExcludeWords
          ),
        }
      : {}),
    rules: structuredClone(config.rules),
    installedPacks: structuredClone(config.installedPacks ?? []),
    ...(syncedNotes ? { accountNotes: syncedNotes } : {}),
  };
}

/**
 * Computes all canonical SHA-256 hashes that `originalRaw` could have recorded
 * in `UI_KEYS.cloudSync.lastSyncedSha256` prior to automatic `v0.2.0 -> v0.3.0`
 * migration (both exact `v0.2.0` 13-key synced payloads and `presetVersion: 1|2`
 * pre-`applyPresetToConfig` synced payloads).
 *
 * Descriptor-safe and total: never invokes getters/setters and returns an empty
 * `Set` on any malformed, non-plain, or schema-invalid input.
 */
export async function computePreMigrationSyncedHashes(
  originalRaw: unknown,
  migratedConfig: FilterConfig
): Promise<Set<string>> {
  try {
    const cloned = deepClonePlainData(originalRaw, 16);
    if (
      !cloned.ok ||
      typeof cloned.value !== 'object' ||
      cloned.value === null ||
      Array.isArray(cloned.value)
    ) {
      return new Set<string>();
    }
    const cleanRaw = cloned.value as Record<string, unknown>;

    // Validate cleanRaw structure/schema first (skipping preset-upgrade rule overwrite)
    // so corrupt or schema-invalid configs immediately return an empty Set.
    const prePresetValidated = validateConfig({
      ...cleanRaw,
      presetVersion: CURRENT_PRESET_VERSION,
    });

    const canonicalCandidates = new Set<string>();

    // 1. Exact v0.2.0 13-key synced payload built from cleanRaw's stored fields
    const hasRawSceneModes =
      cleanRaw.sceneModes !== undefined &&
      typeof cleanRaw.sceneModes === 'object' &&
      cleanRaw.sceneModes !== null &&
      !Array.isArray(cleanRaw.sceneModes);
    const rawV020Payload: Record<string, unknown> = {
      version: 1,
      enabled: migratedConfig.enabled,
      preset: migratedConfig.preset,
      interceptionMode: migratedConfig.interceptionMode,
      sceneModes: hasRawSceneModes
        ? structuredClone(cleanRaw.sceneModes)
        : {
            for_you: 'inherit',
            following: 'inherit',
            reply: 'inherit',
            search: 'inherit',
          },
      exemptFollowing: migratedConfig.exemptFollowing,
      profileSceneBadgeOnly: migratedConfig.profileSceneBadgeOnly,
      locale: migratedConfig.locale,
      theme: migratedConfig.theme,
      enableCloudKeywords: migratedConfig.enableCloudKeywords,
      ...(cleanRaw.enabledCloudLangGroups !== undefined
        ? {
            enabledCloudLangGroups: structuredClone(
              cleanRaw.enabledCloudLangGroups
            ),
          }
        : {}),
      disabledCloudKeywordIds: Array.isArray(cleanRaw.disabledCloudKeywordIds)
        ? structuredClone(cleanRaw.disabledCloudKeywordIds)
        : [...migratedConfig.disabledCloudKeywordIds],
      rules: structuredClone(cleanRaw.rules),
      installedPacks: Array.isArray(cleanRaw.installedPacks)
        ? structuredClone(cleanRaw.installedPacks)
        : [],
    };
    canonicalCandidates.add(canonicalJson(rawV020Payload));

    // 2. Schema-normalized pre-applyPresetToConfig shapes (covers partial v0.2.0 configs
    //    as well as presetVersion: 1|2|3 pre-upgrade payloads)
    const rawRules =
      typeof cleanRaw.rules === 'object' && cleanRaw.rules !== null
        ? (cleanRaw.rules as Record<string, unknown>)
        : {};
    const rawHf =
      typeof rawRules.highFrequency === 'object' &&
      rawRules.highFrequency !== null
        ? (rawRules.highFrequency as Record<string, unknown>)
        : {};
    const rawReplySpam =
      typeof rawRules.replySpam === 'object' && rawRules.replySpam !== null
        ? (rawRules.replySpam as Record<string, unknown>)
        : {};
    const rawUiClean =
      typeof cleanRaw.uiClean === 'object' && cleanRaw.uiClean !== null
        ? (cleanRaw.uiClean as Record<string, unknown>)
        : {};

    const stripV090Additions = (payloadObj: Record<string, unknown>) => {
      const pUiClean = payloadObj.uiClean as Record<string, unknown> | undefined;
      if (pUiClean) {
        for (const field of V090_UI_CLEAN_NEW_FIELDS) {
          if (!Object.prototype.hasOwnProperty.call(rawUiClean, field)) {
            delete pUiClean[field];
          }
        }
      }
      const pRules = payloadObj.rules as Record<string, unknown> | undefined;
      const normReplySpam = pRules?.replySpam as
        | Record<string, unknown>
        | undefined;
      if (normReplySpam) {
        for (const field of V090_REPLY_SPAM_NEW_FIELDS) {
          if (!Object.prototype.hasOwnProperty.call(rawReplySpam, field)) {
            delete normReplySpam[field];
          }
        }
      }
    };

    const stripV060Additions = (payloadObj: Record<string, unknown>) => {
      stripV090Additions(payloadObj);
      if (!Object.prototype.hasOwnProperty.call(cleanRaw, 'postXRay')) {
        delete payloadObj.postXRay;
      }
      if (!Object.prototype.hasOwnProperty.call(cleanRaw, 'uiClean')) {
        delete payloadObj.uiClean;
      }
      if (!Object.prototype.hasOwnProperty.call(cleanRaw, 'quickPeek')) {
        delete payloadObj.quickPeek;
      }
      const pRules = payloadObj.rules as Record<string, unknown> | undefined;
      if (pRules) {
        if (!Object.prototype.hasOwnProperty.call(rawRules, 'feedCleaner')) {
          delete pRules.feedCleaner;
        }
        const normReplySpam = pRules.replySpam as
          | Record<string, unknown>
          | undefined;
        if (normReplySpam) {
          for (const field of V060_REPLY_SPAM_NEW_FIELDS) {
            if (!Object.prototype.hasOwnProperty.call(rawReplySpam, field)) {
              delete normReplySpam[field];
            }
          }
        }
      }
    };

    const stripV050Additions = (payloadObj: Record<string, unknown>) => {
      stripV060Additions(payloadObj);
      if (
        !Object.prototype.hasOwnProperty.call(cleanRaw, 'showInlineXRayPills')
      ) {
        delete payloadObj.showInlineXRayPills;
      }
      if (!Object.prototype.hasOwnProperty.call(cleanRaw, 'accountNotes')) {
        delete payloadObj.accountNotes;
      }
    };

    const stripV040Additions = (payloadObj: Record<string, unknown>) => {
      stripV050Additions(payloadObj);
      const sm = payloadObj.sceneModes as Record<string, unknown> | undefined;
      if (sm) {
        if (
          !hasRawSceneModes ||
          !Object.prototype.hasOwnProperty.call(
            cleanRaw.sceneModes,
            'communities'
          )
        ) {
          delete sm.communities;
        }
        if (
          !hasRawSceneModes ||
          !Object.prototype.hasOwnProperty.call(cleanRaw.sceneModes, 'explore')
        ) {
          delete sm.explore;
        }
      }
      const normReplySpam = (payloadObj.rules as Record<string, unknown>)
        ?.replySpam as Record<string, unknown> | undefined;
      if (normReplySpam) {
        for (const field of V040_REPLY_SPAM_NEW_FIELDS) {
          if (!Object.prototype.hasOwnProperty.call(rawReplySpam, field)) {
            delete normReplySpam[field];
          }
        }
      }
      if (
        !Object.prototype.hasOwnProperty.call(
          cleanRaw,
          'cloudKeywordExcludeWords'
        )
      ) {
        delete payloadObj.cloudKeywordExcludeWords;
      }
    };

    const normalizedV020 = extractSyncedPayload(
      prePresetValidated
    ) as unknown as Record<string, unknown>;
    stripV040Additions(normalizedV020);
    delete normalizedV020.presetVersion;
    delete normalizedV020.exemptFollowers;
    if (
      !hasRawSceneModes ||
      !Object.prototype.hasOwnProperty.call(cleanRaw.sceneModes, 'lists')
    ) {
      delete (normalizedV020.sceneModes as Record<string, unknown>).lists;
    }
    const normHf = (normalizedV020.rules as Record<string, unknown>)
      .highFrequency as Record<string, unknown>;
    for (const field of V030_HIGH_FREQ_NEW_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(rawHf, field)) {
        delete normHf[field];
      }
    }
    canonicalCandidates.add(canonicalJson(normalizedV020));

    // 3a. Exact v0.3.0 (presetVersion: 3) pre-migration payload shape
    const normalizedV030 = extractSyncedPayload(
      prePresetValidated
    ) as unknown as Record<string, unknown>;
    stripV040Additions(normalizedV030);
    normalizedV030.presetVersion =
      typeof cleanRaw.presetVersion === 'number' ? cleanRaw.presetVersion : 3;
    canonicalCandidates.add(canonicalJson(normalizedV030));

    // 3b. Exact v0.4.0 (presetVersion: 4) pre-migration payload shape
    const normalizedV040 = extractSyncedPayload(
      prePresetValidated
    ) as unknown as Record<string, unknown>;
    stripV050Additions(normalizedV040);
    normalizedV040.presetVersion =
      typeof cleanRaw.presetVersion === 'number' ? cleanRaw.presetVersion : 4;
    canonicalCandidates.add(canonicalJson(normalizedV040));

    // 3c. Exact v0.5.0 (presetVersion: 5) pre-migration payload shape
    const normalizedV050 = extractSyncedPayload(
      prePresetValidated
    ) as unknown as Record<string, unknown>;
    stripV060Additions(normalizedV050);
    normalizedV050.presetVersion =
      typeof cleanRaw.presetVersion === 'number' ? cleanRaw.presetVersion : 5;
    canonicalCandidates.add(canonicalJson(normalizedV050));

    // 3d. Pre-applyPresetToConfig current-schema payload (with stored presetVersion if present)
    const prePresetPayload = extractSyncedPayload(
      prePresetValidated
    ) as unknown as Record<string, unknown>;
    if (typeof cleanRaw.presetVersion === 'number') {
      prePresetPayload.presetVersion = cleanRaw.presetVersion;
    }
    canonicalCandidates.add(canonicalJson(prePresetPayload));

    // 3e. Exact v0.6.x (presetVersion: 6) pre-migration payload where telemetryMode defaulted to 'always_main'
    const normalizedV060 = structuredClone(prePresetPayload);
    stripV090Additions(normalizedV060);
    normalizedV060.presetVersion =
      typeof cleanRaw.presetVersion === 'number' ? cleanRaw.presetVersion : 6;
    if (
      normalizedV060.postXRay &&
      typeof normalizedV060.postXRay === 'object'
    ) {
      const rawPxObj =
        typeof cleanRaw.postXRay === 'object' && cleanRaw.postXRay !== null
          ? (cleanRaw.postXRay as Record<string, unknown>)
          : undefined;
      if (!rawPxObj || rawPxObj.telemetryMode === undefined || rawPxObj.telemetryMode === 'always_main') {
        (normalizedV060.postXRay as Record<string, unknown>).telemetryMode =
          'always_main';
      }
    }
    canonicalCandidates.add(canonicalJson(normalizedV060));

    // 3f. Exact v0.7.x / v0.8.0 (presetVersion: 7) pre-migration payload shape
    const normalizedV070 = structuredClone(prePresetPayload);
    stripV090Additions(normalizedV070);
    normalizedV070.presetVersion =
      typeof cleanRaw.presetVersion === 'number' ? cleanRaw.presetVersion : 7;
    canonicalCandidates.add(canonicalJson(normalizedV070));

    // 4. Direct extractSyncedPayload(cleanRaw) shape if computed prior to migration
    try {
      if (
        Array.isArray(cleanRaw.disabledCloudKeywordIds) &&
        typeof cleanRaw.rules === 'object' &&
        cleanRaw.rules !== null
      ) {
        const directPayload = extractSyncedPayload(
          cleanRaw as unknown as FilterConfig
        ) as unknown as Record<string, unknown>;
        canonicalCandidates.add(canonicalJson(directPayload));
        const directPreV090 = structuredClone(directPayload);
        stripV090Additions(directPreV090);
        canonicalCandidates.add(canonicalJson(directPreV090));
        const directPreV060 = structuredClone(directPayload);
        stripV060Additions(directPreV060);
        canonicalCandidates.add(canonicalJson(directPreV060));
        const directPreV050 = structuredClone(directPayload);
        stripV050Additions(directPreV050);
        canonicalCandidates.add(canonicalJson(directPreV050));
      }
    } catch {
      // Ignore if optional fields on raw config are omitted
    }

    const hashes = new Set<string>();
    for (const json of canonicalCandidates) {
      hashes.add(await sha256Hex(json));
    }
    return hashes;
  } catch {
    return new Set<string>();
  }
}

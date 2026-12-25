import {
  BUILTIN_PROTECTED_ANCHORS,
  OBJECTIVE_BLOCK_REASON_TAGS,
  pruneExpiredConfigItems,
  resolveLocale,
  resolveNativeXSyncMode,
  STORAGE_KEYS,
  TIMED_MUTE_DURATIONS_MS,
  type AccountListEntry,
  type FilterConfig,
  type ObjectiveBlockReasonTag,
  type SupportedLocale,
  type TimedMutePreset,
  type ViewerProfile,
} from '@keepxclean/shared';
import { getActiveErrors, getErrors } from '../i18n/errors';
import {
  digest,
  errorText,
  isNotFoundError,
  isPermanentBlock,
  isUnconfirmedError,
  notFoundError,
  UI_KEYS,
  unconfirmedError,
  type ImportJob,
  type NativeResult,
  type Operation,
  type ResolvedAccount,
} from '../services/model';
import {
  assert,
  parseAccountQuery,
  UID,
  validateAccount,
} from '../services/validation';
import {
  enqueue,
  pruneLocalTelemetryCaches,
  readConfig,
  readState,
  writeConfig,
} from './repository';
import { prepareCommunityPost } from './remote';

export const TIMED_MUTE_PRUNE_ALARM = 'kxc-timed-mute-prune';

const OBJECTIVE_TAG_SET = new Set<string>(OBJECTIVE_BLOCK_REASON_TAGS);

const IMPORTED_MUTES_REASON_DICT: Record<SupportedLocale, string> = {
  en: 'Imported from X muted accounts',
  'zh-CN': '从 X 静音列表导入',
  'zh-TW': '從 X 靜音清單匯入',
  ja: 'X ミュート一覧からインポート',
  ko: 'X 뮤트 목록에서 가져옴',
  es: 'Importado de cuentas silenciadas en X',
  pt: 'Importado de contas silenciadas no X',
  fr: 'Importé des comptes masqués sur X',
  de: 'Aus X-Stummschaltungen importiert',
  ru: 'Импортировано из игнор-листа X',
};

export function findNextTimedMuteExpiry(
  config: FilterConfig
): number | undefined {
  let minExp: number | undefined;
  const observe = (exp?: number) => {
    if (typeof exp === 'number' && Number.isFinite(exp) && exp > 0) {
      minExp = minExp === undefined ? exp : Math.min(minExp, exp);
    }
  };
  for (const k of config.rules.keywords.items) observe(k.expiresAt);
  for (const d of config.rules.domainFilter.items) observe(d.expiresAt);
  for (const u of Object.values(config.localBlocklistUids))
    observe(u.expiresAt);
  for (const pack of config.installedPacks ?? []) {
    for (const k of pack.keywords ?? []) observe(k.expiresAt);
    for (const d of pack.domains ?? []) observe(d.expiresAt);
    for (const u of pack.blockedUids ?? []) observe(u.expiresAt);
  }
  return minExp;
}

export function scheduleNextTimedMuteAlarm(config: FilterConfig): void {
  try {
    const nextExp = findNextTimedMuteExpiry(config);
    if (nextExp === undefined) {
      void chrome.alarms?.clear?.(TIMED_MUTE_PRUNE_ALARM)?.catch?.(
        () => undefined
      );
    } else {
      const when = Math.max(Date.now() + 1000, nextExp + 250);
      void chrome.alarms?.create?.(TIMED_MUTE_PRUNE_ALARM, { when });
    }
  } catch {
    // Ignore when alarms API is unavailable
  }
}

export async function pruneTimedMutesAndSchedule(
  nowMs = Date.now()
): Promise<boolean> {
  return enqueue(async () => {
    await pruneLocalTelemetryCaches(nowMs).catch(() => undefined);
    let config: FilterConfig;
    try {
      config = await readConfig();
    } catch {
      return false;
    }
    const { nextConfig, prunedCount } = pruneExpiredConfigItems(config, nowMs);
    if (prunedCount > 0) {
      await writeConfig(nextConfig);
      scheduleNextTimedMuteAlarm(nextConfig);
      return true;
    }
    scheduleNextTimedMuteAlarm(config);
    return false;
  });
}

export async function native(
  tabId: number | undefined,
  action: string,
  params: Record<string, unknown> = {}
): Promise<NativeResult> {
  const e = getActiveErrors();
  assert(tabId !== undefined, e.missingXTab);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, {
        type: 'KXC_NATIVE_BRIDGE',
        action,
        ...params,
      }) as Promise<NativeResult>,
      new Promise<NativeResult>((_, reject) => {
        timer = setTimeout(
          () => reject(unconfirmedError(e.xRequestTimeout)),
          25000
        );
      }),
    ]);
  } catch (error) {
    const msg = e.xConnectionFailed(errorText(error));
    throw isUnconfirmedError(error) ? unconfirmedError(msg) : new Error(msg);
  } finally {
    clearTimeout(timer);
  }
}
async function viewerFor(
  tabId: number | undefined,
  expected?: string
): Promise<ViewerProfile> {
  const e = getActiveErrors();
  const result = await native(tabId, 'GET_VIEWER');
  assert(
    result.ok &&
      result.viewerUid &&
      (!expected || expected === result.viewerUid),
    e.xAccountSwitchedOrLoggedOut
  );
  const data = await chrome.storage.local.get(UI_KEYS.viewers);
  const viewer: ViewerProfile | undefined =
    data[UI_KEYS.viewers]?.[String(tabId)];
  assert(
    viewer && viewer.restId === result.viewerUid && viewer.accountAgeDays > 0,
    e.viewerProfileMissing
  );
  return viewer;
}
async function getOperations(): Promise<Operation[]> {
  return (
    (await chrome.storage.local.get(UI_KEYS.operations))[UI_KEYS.operations] ??
    []
  );
}
async function getImports(): Promise<ImportJob[]> {
  return (
    (await chrome.storage.local.get(UI_KEYS.imports))[UI_KEYS.imports] ?? []
  );
}
async function updateOperation(id: string, update: (op: Operation) => void) {
  return enqueue(async () => {
    const list = await getOperations();
    const op = list.find((x) => x.id === id);
    assert(op, getActiveErrors().operationNotFound);
    update(op);
    await chrome.storage.local.set({ [UI_KEYS.operations]: list });
    return op;
  });
}
async function updateImport(id: string, update: (job: ImportJob) => void) {
  return enqueue(async () => {
    const list = await getImports();
    const job = list.find((x) => x.id === id);
    assert(job, getActiveErrors().importJobNotFound);
    update(job);
    await chrome.storage.local.set({ [UI_KEYS.imports]: list });
    return job;
  });
}
export async function startBlock(
  entryInput: AccountListEntry,
  tabId: number | undefined,
  followers?: number,
  nativeAlreadyDone = false,
  impersonated?: {
    uid?: string;
    screenName?: string;
    followers?: number;
  }
) {
  const entry = validateAccount(entryInput);
  const cleanImpUid =
    typeof impersonated?.uid === 'string' && UID.test(impersonated.uid)
      ? impersonated.uid
      : undefined;
  const cleanImpSn =
    cleanImpUid && typeof impersonated?.screenName === 'string'
      ? impersonated.screenName.trim().slice(0, 100)
      : undefined;
  const cleanImpFollowers =
    cleanImpUid &&
    typeof impersonated?.followers === 'number' &&
    Number.isFinite(impersonated.followers) &&
    impersonated.followers >= 0
      ? impersonated.followers
      : undefined;
  return enqueue(async () => {
    const config = await readConfig(),
      list = await getOperations();
    const active = list.find(
      (x) =>
        x.entry.uid === entry.uid &&
        config.localBlocklistUids[entry.uid]?.addedAt === x.entry.addedAt &&
        x.tabId === tabId &&
        !x.cancelled &&
        (x.nativeX === 'pending' ||
          x.nativeX === 'running' ||
          x.community === 'pending' ||
          x.community === 'running' ||
          x.undoUntil > Date.now())
    );
    if (active) return active.id;
    const viewer = (await chrome.storage.local.get(UI_KEYS.viewers))[
      UI_KEYS.viewers
    ]?.[String(tabId)] as ViewerProfile | undefined;
    const isTemporary = entry.expiresAt !== undefined;
    const syncMode = resolveNativeXSyncMode(config);
    const nativeAction: 'mute' | 'block' | undefined = nativeAlreadyDone
      ? 'block'
      : !isTemporary && syncMode === 'block'
        ? 'block'
        : !isTemporary && syncMode === 'mute'
          ? 'mute'
          : undefined;
    const now = Date.now();
    const operation: Operation = {
      id: crypto.randomUUID(),
      entry,
      tabId,
      viewerUid: viewer?.restId,
      followers,
      ...(cleanImpUid ? { impersonatedUid: cleanImpUid } : {}),
      ...(cleanImpSn ? { impersonatedScreenName: cleanImpSn } : {}),
      ...(cleanImpFollowers !== undefined
        ? { impersonatedFollowers: cleanImpFollowers }
        : {}),
      createdAt: now,
      undoUntil: nativeAlreadyDone ? 0 : now + 4500,
      ...(nativeAlreadyDone && !isTemporary && config.enableCrowdReport
        ? { reasonUntil: now + 6000 }
        : {}),
      ...(nativeAction ? { nativeAction } : {}),
      local: 'succeeded',
      nativeX: nativeAlreadyDone
        ? 'succeeded'
        : nativeAction
          ? 'pending'
          : 'not_requested',
      community:
        !isTemporary && config.enableCrowdReport ? 'pending' : 'not_requested',
      errors: {},
      previousBlack: config.localBlocklistUids[entry.uid],
      previousWhite: config.whitelistUids[entry.uid],
      savedEntry: entry,
    };
    delete config.whitelistUids[entry.uid];
    config.localBlocklistUids[entry.uid] = entry;
    let completed = 0;
    const retained = list.filter((x) => {
      if (
        x.undoUntil > now ||
        (x.reasonUntil ?? 0) > now ||
        [x.nativeX, x.community].some(
          (stage) => stage === 'pending' || stage === 'running'
        )
      )
        return true;
      return x.createdAt > now - 7 * 86400000 && completed++ < 99;
    });
    await chrome.storage.local.set({
      [STORAGE_KEYS.CONFIG]: config,
      [UI_KEYS.operations]: [operation, ...retained],
    });
    scheduleNextTimedMuteAlarm(config);
    schedule(operation);
    return operation.id;
  });
}
function schedule(op: Operation) {
  if (op.nativeX !== 'pending' && op.community !== 'pending') return;
  const when = Math.max(Date.now() + 20, op.undoUntil);
  void chrome.alarms.create(`kxc-op-${op.id}`, { when });
  setTimeout(
    () => {
      void runOperation(op.id);
    },
    Math.max(0, when - Date.now())
  );
}
const running = new Set<string>();
const rerunPending = new Set<string>();
function isCurrentBlock(config: FilterConfig, entry: AccountListEntry) {
  const current = config.localBlocklistUids[entry.uid];
  return isPermanentBlock(current) && current?.addedAt === entry.addedAt;
}

export async function runOperation(id: string, only?: 'nativeX' | 'community') {
  if (running.has(id)) {
    // An explicit retry can arrive while the other stage is still running.
    if (only) rerunPending.add(id);
    return;
  }
  running.add(id);
  try {
    for (const stage of (only ? [only] : ['nativeX', 'community']) as (
      | 'nativeX'
      | 'community'
    )[]) {
      let repeatCommunityForTagUpdate = false;
      do {
        repeatCommunityForTagUpdate = false;
        const op = (await getOperations()).find((x) => x.id === id);
        if (!op || op.cancelled || op.undoUntil > Date.now()) break;
        if (op[stage] !== 'pending') break;
        if (op.entry.expiresAt !== undefined) {
          await updateOperation(id, (x) => {
            x[stage] = 'not_requested';
          });
          break;
        }
        await updateOperation(id, (x) => {
          x[stage] = 'running';
          delete x.errors[stage];
        });
        try {
          const config = await readConfig();
          const e = getErrors(config.locale);
          const syncMode = resolveNativeXSyncMode(config);
          // The account or the requested action can change during undo or a retry.
          if (
            !isCurrentBlock(config, op.entry) ||
            (stage === 'nativeX' &&
              op.nativeAction &&
              syncMode !== 'none' &&
              op.nativeAction !== syncMode)
          ) {
            await updateOperation(id, (x) => {
              x[stage] = 'cancelled';
            });
            break;
          }
          if (
            stage === 'nativeX'
              ? syncMode === 'none'
              : !config.enableCrowdReport
          ) {
            await updateOperation(id, (x) => {
              x[stage] = 'not_requested';
            });
            break;
          }
          if (stage === 'nativeX') {
            if (!op.viewerUid) throw unconfirmedError(e.viewerUnconfirmed);
            const chosenAction: 'mute' | 'block' =
              syncMode === 'mute' ? 'mute' : 'block';
            const bridgeAction =
              chosenAction === 'mute'
                ? 'NATIVE_MUTE_USER'
                : 'NATIVE_BLOCK_USER';
            const result = await native(op.tabId, bridgeAction, {
              targetUid: op.entry.uid,
              expectedViewer: op.viewerUid,
            });
            if (!result?.ok) {
              const msg =
                result?.error ||
                (chosenAction === 'mute'
                  ? e.xMuteUnconfirmed
                  : e.xBlockUnconfirmed);
              throw result?.code === 'TIMEOUT' ||
                result?.code === 'UNCONFIRMED' ||
                !result?.error
                ? unconfirmedError(msg)
                : new Error(msg);
            }
            await updateOperation(id, (x) => {
              x.nativeAction = chosenAction;
              x.nativeX = 'succeeded';
            });
          } else {
            const viewer = await viewerFor(op.tabId, op.viewerUid);
            const { latest, post } = await prepareCommunityPost(config);
            if (!isCurrentBlock(latest, op.entry)) {
              await updateOperation(id, (x) => {
                x.community = 'cancelled';
              });
              break;
            }
            const reportedTag = op.entry.tag ?? 'other';
            const result = await post('/v1/blocks/report', {
              targetUid: op.entry.uid,
              targetScreenName: op.entry.screenName,
              targetName: op.entry.name,
              targetFollowersCount: op.followers,
              tag: reportedTag,
              reporterUidHash: viewer.reporterHash,
              reporterAccountAgeDays: viewer.accountAgeDays,
              reporterFollowersCount: viewer.followersCount,
              ...(op.impersonatedUid
                ? {
                    impersonatedUid: op.impersonatedUid,
                    impersonatedScreenName: op.impersonatedScreenName,
                    impersonatedFollowersCount: op.impersonatedFollowers,
                  }
                : {}),
            });
            if (
              result.ok !== true ||
              typeof result.countedPublicly !== 'boolean'
            ) {
              throw unconfirmedError(e.communityResponseInvalid);
            }
            await updateOperation(id, (x) => {
              if (
                !x.cancelled &&
                x.entry.expiresAt === undefined &&
                (x.entry.tag ?? 'other') !== reportedTag
              ) {
                x.community = 'pending';
                delete x.errors.community;
                repeatCommunityForTagUpdate = true;
                return;
              }
              x.community = result.countedPublicly ? 'succeeded' : 'not_counted';
              if (!result.countedPublicly)
                x.errors.community = e.communityNotCountedNote;
            });
          }
        } catch (error) {
          const message = errorText(error);
          const unconfirmed = isUnconfirmedError(error);
          await updateOperation(id, (x) => {
            x[stage] = unconfirmed ? 'unknown' : 'failed';
            x.errors[stage] = message;
          });
        }
      } while (stage === 'community' && repeatCommunityForTagUpdate);
    }
  } finally {
    running.delete(id);
    if (rerunPending.delete(id)) await runOperation(id);
    else await chrome.alarms.clear(`kxc-op-${id}`);
  }
}
export async function undoBlock(id: string) {
  await enqueue(async () => {
    const config = await readConfig();
    const e = getErrors(config.locale);
    const list = await getOperations(),
      op = list.find((x) => x.id === id);
    assert(op, e.operationNotFound);
    assert(
      !op.cancelled &&
        op.undoUntil > Date.now() &&
        op.nativeX !== 'running' &&
        op.community !== 'running',
      e.undoWindowExpired
    );
    assert(
      digest(config.localBlocklistUids[op.entry.uid]) ===
        digest(op.savedEntry) && !config.whitelistUids[op.entry.uid],
      e.accountModifiedExternally
    );
    delete config.localBlocklistUids[op.entry.uid];
    if (op.previousBlack)
      config.localBlocklistUids[op.entry.uid] = op.previousBlack;
    if (op.previousWhite) config.whitelistUids[op.entry.uid] = op.previousWhite;
    op.cancelled = true;
    op.local = 'cancelled';
    op.nativeX = 'cancelled';
    op.community = 'cancelled';
    await chrome.storage.local.set({
      [STORAGE_KEYS.CONFIG]: config,
      [UI_KEYS.operations]: list,
    });
    scheduleNextTimedMuteAlarm(config);
  });
  await chrome.alarms.clear(`kxc-op-${id}`);
}
export async function changeReason(id: string, tag: AccountListEntry['tag']) {
  let rerunCommunity = false;
  await enqueue(async () => {
    const config = await readConfig();
    const e = getErrors(config.locale);
    const now = Date.now();
    const list = await getOperations(),
      op = list.find((x) => x.id === id);
    assert(
      op &&
        !op.cancelled &&
        Math.max(op.undoUntil, op.reasonUntil ?? 0) > now,
      e.reasonWindowExpired
    );
    assert(
      digest(config.localBlocklistUids[op.entry.uid]) === digest(op.savedEntry),
      e.accountModifiedExternally
    );
    op.entry = validateAccount({ ...op.entry, tag });
    op.savedEntry = op.entry;
    config.localBlocklistUids[op.entry.uid] = op.entry;
    if (
      op.undoUntil <= now &&
      op.entry.expiresAt === undefined &&
      config.enableCrowdReport &&
      (op.community === 'succeeded' ||
        op.community === 'not_counted' ||
        op.community === 'failed')
    ) {
      op.community = 'pending';
      delete op.errors.community;
      rerunCommunity = true;
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.CONFIG]: config,
      [UI_KEYS.operations]: list,
    });
  });
  if (rerunCommunity) {
    void runOperation(id, 'community');
  }
}
export async function changeDuration(id: string, duration: TimedMutePreset) {
  let shouldScheduleOp: Operation | undefined;
  await enqueue(async () => {
    const config = await readConfig();
    const e = getErrors(config.locale);
    const now = Date.now();
    assert(
      duration === 'permanent' ||
        Object.prototype.hasOwnProperty.call(TIMED_MUTE_DURATIONS_MS, duration),
      e.invalidMuteDuration
    );
    const list = await getOperations(),
      op = list.find((x) => x.id === id);
    assert(
      op &&
        !op.cancelled &&
        op.undoUntil > now &&
        op.nativeX !== 'running' &&
        op.community !== 'running',
      e.undoWindowExpired
    );
    assert(
      digest(config.localBlocklistUids[op.entry.uid]) === digest(op.savedEntry),
      e.accountModifiedExternally
    );
    const nextRaw = { ...op.entry };
    if (duration === 'permanent') {
      delete nextRaw.expiresAt;
    } else {
      nextRaw.expiresAt = now + TIMED_MUTE_DURATIONS_MS[duration];
    }
    op.entry = validateAccount(nextRaw);
    op.savedEntry = op.entry;
    config.localBlocklistUids[op.entry.uid] = op.entry;
    if (op.entry.expiresAt !== undefined) {
      op.nativeX = 'not_requested';
      op.community = 'not_requested';
      delete op.nativeAction;
    } else {
      const syncMode = resolveNativeXSyncMode(config);
      if (syncMode === 'mute' || syncMode === 'block') {
        op.nativeAction = syncMode;
        op.nativeX = 'pending';
      } else {
        delete op.nativeAction;
        op.nativeX = 'not_requested';
      }
      op.community = config.enableCrowdReport ? 'pending' : 'not_requested';
      shouldScheduleOp = op;
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.CONFIG]: config,
      [UI_KEYS.operations]: list,
    });
    scheduleNextTimedMuteAlarm(config);
  });
  if (shouldScheduleOp) {
    schedule(shouldScheduleOp);
  }
}
export async function retryBlock(id: string, stage: 'nativeX' | 'community') {
  await readConfig();
  const e = getActiveErrors();
  await updateOperation(id, (op) => {
    assert(op[stage] === 'failed', e.retryFailedOnly);
    op[stage] = 'pending';
  });
  void runOperation(id, stage);
}
export async function submitVerdict(params: {
  tabId?: number;
  targetUid: string;
  targetScreenName?: string;
  targetName?: string;
  targetFollowers?: number;
  tag: ObjectiveBlockReasonTag;
  impersonatedUid?: string;
  impersonatedScreenName?: string;
  impersonatedFollowers?: number;
}) {
  const config = await readConfig();
  const e = getErrors(config.locale);
  assert(
    typeof params.targetUid === 'string' && UID.test(params.targetUid),
    e.uidNumericOnly
  );
  assert(
    typeof params.tag === 'string' && OBJECTIVE_TAG_SET.has(params.tag),
    e.invalidReasonTag
  );
  assert(config.enableCrowdReport, e.enableCrowdReportFirst);
  if (params.impersonatedUid !== undefined && params.impersonatedUid !== '') {
    assert(
      typeof params.impersonatedUid === 'string' &&
        UID.test(params.impersonatedUid) &&
        params.impersonatedUid !== params.targetUid,
      e.uidNumericOnly
    );
  }
  let targetTabId = params.tabId;
  if (targetTabId === undefined) {
    const tabs = (
      await chrome.tabs.query({
        url: ['*://*.x.com/*', '*://*.twitter.com/*'],
      })
    )
      .filter((t) => t.id !== undefined)
      .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
    targetTabId = tabs[0]?.id;
  }
  const viewer = await viewerFor(targetTabId);
  const { post } = await prepareCommunityPost(config);
  const result = await post('/v1/verdicts/report', {
    targetUid: params.targetUid,
    targetScreenName:
      typeof params.targetScreenName === 'string'
        ? params.targetScreenName.slice(0, 100)
        : undefined,
    targetName:
      typeof params.targetName === 'string'
        ? params.targetName.slice(0, 200)
        : undefined,
    targetFollowersCount:
      typeof params.targetFollowers === 'number' &&
      Number.isFinite(params.targetFollowers) &&
      params.targetFollowers >= 0
        ? params.targetFollowers
        : undefined,
    tag: params.tag,
    reporterUidHash: viewer.reporterHash,
    reporterAccountAgeDays: viewer.accountAgeDays,
    reporterFollowersCount: viewer.followersCount,
    ...(params.impersonatedUid
      ? {
          impersonatedUid: params.impersonatedUid,
          impersonatedScreenName:
            typeof params.impersonatedScreenName === 'string'
              ? params.impersonatedScreenName.slice(0, 100)
              : undefined,
          impersonatedFollowersCount:
            typeof params.impersonatedFollowers === 'number' &&
            Number.isFinite(params.impersonatedFollowers) &&
            params.impersonatedFollowers >= 0
              ? params.impersonatedFollowers
              : undefined,
        }
      : {}),
  });
  if (result.ok !== true || typeof result.countedPublicly !== 'boolean') {
    throw unconfirmedError(e.communityResponseInvalid);
  }
  return {
    ok: true,
    countedPublicly: result.countedPublicly,
    impersonationCounted:
      typeof result.impersonationVotes === 'number' &&
      result.impersonationVotes > 0,
  };
}

export async function startImport(
  tabId: number,
  source: 'blocks' | 'mutes' = 'blocks'
) {
  const config = await readConfig();
  const e = getErrors(config.locale);
  assert(Number.isInteger(tabId), e.selectXTab);
  const cleanSource: 'blocks' | 'mutes' =
    source === 'mutes' ? 'mutes' : 'blocks';
  const job: ImportJob = {
    id: crypto.randomUUID(),
    tabId,
    source: cleanSource,
    createdAt: Date.now(),
    status: 'reading',
    ids: [],
    invalid: 0,
    pages: 0,
    localAdded: 0,
    skipped: 0,
    communityAdded: 0,
    communityNotCounted: 0,
    failedBatches: [],
    completedBatches: 0,
  };
  await enqueue(async () => {
    const list = await getImports();
    assert(
      !list.some(
        (x) =>
          x.tabId === tabId &&
          ['reading', 'saving', 'sharing'].includes(x.status)
      ),
      e.tabImportAlreadyRunning
    );
    await chrome.storage.local.set({
      [UI_KEYS.imports]: [
        job,
        ...list.filter(
          (x, index) =>
            index < 9 || ['reading', 'saving', 'sharing'].includes(x.status)
        ),
      ],
    });
  });
  void readImport(job.id);
  return job.id;
}
async function readImport(id: string) {
  try {
    let cursor = '-1';
    const cursors = new Set<string>();
    const unique = new Set<string>();
    while (cursor !== '0') {
      const e = getActiveErrors();
      const job = (await getImports()).find((x) => x.id === id)!;
      if (job.cancelRequested) return;
      assert(!cursors.has(cursor), e.duplicateCursor);
      cursors.add(cursor);
      const bridgeAction =
        job.source === 'mutes'
          ? 'FETCH_EXISTING_MUTES'
          : 'FETCH_EXISTING_BLOCKS';
      const result = await native(job.tabId, bridgeAction, {
        cursor,
        expectedViewer: job.viewerUid,
      });
      assert(
        result.ok &&
          Array.isArray(result.ids) &&
          typeof result.nextCursor === 'string' &&
          result.viewerUid,
        result.error || e.incompleteBlocklistResponse
      );
      let invalid = 0;
      for (const uid of result.ids) {
        if (typeof uid === 'string' && UID.test(uid)) unique.add(uid);
        else invalid++;
      }
      cursor = result.nextCursor;
      const next = await updateImport(id, (x) => {
        if (x.cancelRequested) return;
        x.viewerUid = result.viewerUid;
        x.ids = [...unique];
        x.invalid += invalid;
        x.pages++;
      });
      if (next.cancelRequested) return;
    }
    await updateImport(id, (x) => {
      if (!x.cancelRequested) x.status = 'preview';
    });
  } catch (error) {
    await updateImport(id, (x) => {
      if (!x.cancelRequested) {
        x.status = 'error';
        x.error = errorText(error);
      }
    });
  }
}
export async function applyImport(
  id: string,
  share: boolean,
  moveConflicts: boolean
) {
  const initialConfig = await readConfig();
  const e0 = getActiveErrors();
  const preview = (await getImports()).find((x) => x.id === id);
  assert(preview?.status === 'preview', e0.rereadPreviewRequired);
  const identity = await native(preview.tabId, 'GET_VIEWER', {
    expectedViewer: preview.viewerUid,
  });
  assert(
    identity.ok && identity.viewerUid === preview.viewerUid,
    e0.xAccountChangedReread
  );
  const job = await enqueue(async () => {
    const config = await readConfig();
    const e = getErrors(config.locale);
    const list = await getImports(),
      job = list.find((x) => x.id === id);
    assert(
      job && job.status === 'preview' && !job.cancelRequested,
      e.rereadPreviewRequired
    );
    assert(!share || config.enableCrowdReport, e.enableCrowdReportFirst);
    assert(
      !share || config.customApiBaseUrl === initialConfig.customApiBaseUrl,
      e.serviceUrlChanged
    );
    const importReason =
      job.source === 'mutes'
        ? IMPORTED_MUTES_REASON_DICT[resolveLocale(config.locale)]
        : e.importedFromXReason;
    for (const uid of job.ids) {
      const existingBlock = config.localBlocklistUids[uid];
      if (
        isPermanentBlock(existingBlock) ||
        (config.whitelistUids[uid] && !moveConflicts)
      ) {
        job.skipped++;
        continue;
      }
      delete config.whitelistUids[uid];
      config.localBlocklistUids[uid] = {
        uid,
        screenName: '',
        reason: importReason,
        addedAt: Date.now(),
      };
      job.localAdded++;
    }
    job.ids = share ? job.ids.filter((uid) => !config.whitelistUids[uid]) : [];
    job.status = share ? 'sharing' : 'done';
    await chrome.storage.local.set({
      [STORAGE_KEYS.CONFIG]: config,
      [UI_KEYS.imports]: list,
    });
    return job;
  });
  if (share) void shareImport(job, initialConfig);
  return job.id;
}
async function shareImport(
  job: ImportJob,
  config: FilterConfig,
  retryBatches?: string[][]
) {
  const id = job.id;
  const batches =
    retryBatches ??
    Array.from({ length: Math.ceil(job.ids.length / 500) }, (_, i) =>
      job.ids.slice(i * 500, (i + 1) * 500)
    );
  for (const batch of batches) {
    let targets = batch;
    try {
      const viewer = await viewerFor(job.tabId, job.viewerUid);
      // Viewer confirmation may take several seconds. Recheck consent and the
      // current list immediately before submitting, including on manual retry.
      const { latest, post } = await prepareCommunityPost(config);
      const current = (await getImports()).find((x) => x.id === id);
      if (current?.status !== 'sharing' || current.cancelRequested) return;
      const e = getErrors(latest.locale);
      targets = batch.filter((uid) =>
        isPermanentBlock(latest.localBlocklistUids[uid])
      );
      if (!targets.length) continue;
      const response = await post('/v1/blocks/batch-import', {
        targetUids: targets,
        reporterUidHash: viewer.reporterHash,
        reporterAccountAgeDays: viewer.accountAgeDays,
      });
      assert(
        response.ok === true &&
          typeof response.countedPublicly === 'boolean' &&
          Number.isInteger(response.importedCount) &&
          Number(response.importedCount) >= 0 &&
          Number(response.importedCount) <= targets.length,
        e.batchResponseInvalid
      );
      const updated = await updateImport(id, (x) => {
        x.communityAdded += Number(response.importedCount);
        x.communityNotCounted +=
          targets.length - Number(response.importedCount);
        x.completedBatches++;
      });
      if (updated.cancelRequested) return;
    } catch (error) {
      const updated = await updateImport(id, (x) => {
        if (x.cancelRequested) return;
        x.failedBatches.push(targets);
        x.error = errorText(error);
      });
      if (updated.cancelRequested) return;
    }
  }
  await updateImport(id, (x) => {
    x.ids = [];
    x.status = x.cancelRequested ? 'cancelled' : 'done';
  });
}
export async function cancelImport(id: string) {
  await updateImport(id, (x) => {
    x.cancelRequested = true;
    x.status = 'cancelled';
    x.ids = [];
    x.failedBatches = [];
  });
}
export async function retryImport(id: string) {
  const config = await readConfig();
  const e = getActiveErrors();
  assert(config.enableCrowdReport, e.enableCrowdReportFirst);
  // A manual retry is explicit; server deduplicates each target/reporter pair.
  let batches: string[][] = [];
  const job = await updateImport(id, (x) => {
    assert(x.status === 'done' && x.failedBatches.length, e.noRetryableBatches);
    batches = x.failedBatches;
    x.failedBatches = [];
    x.error = undefined;
    x.status = 'sharing';
  });
  void shareImport(job, config, batches);
}
export async function resolveAccount(
  rawQuery: string,
  preferredTabId?: number
): Promise<ResolvedAccount> {
  const { config, logs, protectedAnchors } = await readState();
  const e = getErrors(config.locale);
  const parsed = parseAccountQuery(rawQuery);

  const knownEntries: ResolvedAccount[] = [
    ...Object.values(config.whitelistUids).map((x) => ({
      uid: x.uid,
      screenName: x.screenName,
      name: x.name,
      avatarUrl: x.avatarUrl,
    })),
    ...Object.values(config.localBlocklistUids).map((x) => ({
      uid: x.uid,
      screenName: x.screenName,
      name: x.name,
      avatarUrl: x.avatarUrl,
    })),
    ...Object.values(config.accountNotes ?? {}).map((x) => ({
      uid: x.uid,
      screenName: x.screenName,
      name: x.name,
      avatarUrl: x.avatarUrl,
    })),
    ...Object.values(protectedAnchors ?? {}).map((x) => ({
      uid: x.uid,
      screenName: x.screenName,
      name: x.name,
      avatarUrl: x.avatarUrl,
    })),
    ...BUILTIN_PROTECTED_ANCHORS.map((x) => ({
      uid: x.uid,
      screenName: x.screenName,
      name: x.name,
    })),
    ...logs.map((x) => ({
      uid: x.authorUid,
      screenName: x.authorScreenName,
      name: x.authorName,
      avatarUrl: x.authorAvatar,
    })),
  ];

  if (parsed.kind === 'uid') {
    const existing = knownEntries.find(
      (x) => x.uid === parsed.uid && (x.screenName || x.name)
    );
    return existing ?? { uid: parsed.uid, screenName: '' };
  }

  const targetLower = parsed.handle.toLowerCase();
  const localMatch = knownEntries.find(
    (x) =>
      typeof x.uid === 'string' &&
      UID.test(x.uid) &&
      typeof x.screenName === 'string' &&
      x.screenName.toLowerCase() === targetLower
  );
  if (localMatch) {
    return localMatch;
  }

  const tabs = (
    await chrome.tabs.query({
      url: ['*://*.x.com/*', '*://*.twitter.com/*'],
    })
  )
    .filter((t) => t.id !== undefined)
    .sort((a, b) => {
      if (a.id === preferredTabId) return -1;
      if (b.id === preferredTabId) return 1;
      return Number(Boolean(b.active)) - Number(Boolean(a.active));
    });

  assert(tabs.length > 0, e.openXTabToResolveHandle(parsed.handle));

  let lastError = e.cannotResolveHandle(parsed.handle);
  for (const tab of tabs) {
    try {
      const res = await native(tab.id, 'RESOLVE_USER_HANDLE', {
        screenName: parsed.handle,
      });
      if (
        res.ok &&
        res.user &&
        typeof res.user.uid === 'string' &&
        UID.test(res.user.uid)
      ) {
        return {
          uid: res.user.uid,
          screenName: res.user.screenName || parsed.handle,
          name: res.user.name,
          avatarUrl: res.user.avatarUrl,
        };
      }
      if (res.code === 'NOT_FOUND' && res.error) {
        throw notFoundError(res.error);
      }
      if (res.error) lastError = res.error;
    } catch (error) {
      if (isNotFoundError(error)) throw error;
      lastError = errorText(error);
    }
  }
  throw new Error(lastError);
}

export async function resumeJobs() {
  const e = getActiveErrors();
  const list = await getOperations();
  for (const op of list) {
    if (op.nativeX === 'running' || op.community === 'running')
      await updateOperation(op.id, (x) => {
        for (const stage of ['nativeX', 'community'] as const)
          if (x[stage] === 'running') {
            x[stage] = 'unknown';
            x.errors[stage] = e.restartedSyncInterrupted;
          }
      });
    if (
      !op.cancelled &&
      (op.nativeX === 'pending' || op.community === 'pending')
    )
      schedule(op);
  }
  for (const job of await getImports())
    if (['reading', 'saving', 'sharing'].includes(job.status))
      await updateImport(job.id, (x) => {
        x.status = 'error';
        x.error = e.restartedSyncInterrupted;
        x.ids = [];
      });
}

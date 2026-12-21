import { useSyncExternalStore } from 'react';
import {
  applyPresetToConfig,
  createDefaultConfig,
  createDefaultPostXRayConfig,
  createDefaultUICleanConfig,
  STORAGE_KEYS,
  validateRulePack,
} from '@keepxclean/shared';
import { setActiveLocaleSetting } from '../i18n/state';
import { command, isExtensionContextValid } from '../services/client';
import {
  defaultCloudSyncMeta,
  defaultStats,
  digest,
  localDate,
  rollStats,
  UI_KEYS,
  type AppState,
  type Command,
} from '../services/model';
import {
  normalizeAboutAccounts,
  normalizeHandleHistory,
  normalizeProtectedAnchors,
  normalizeTopSignals,
} from '../background/repository';
import { normalizeParseHealth } from '../services/parse-health';
import {
  validateAccount,
  validateAccountNote,
  validateConfig,
  validateDomainRule,
  validateInstalledPack,
  validateKeyword,
  validateSnapshot,
} from '../services/validation';
import { cacheThemeSetting } from '../ui/theme';

interface Store {
  data?: AppState;
  loading: boolean;
  error?: string;
  pending: number;
  saveError?: string;
  lastSavedAt?: number;
}

interface MutationTicket {
  expectedKeys: readonly string[] | null;
  satisfiedKeys: Set<string>;
}

const RELEVANT_STORAGE_KEYS = [
  STORAGE_KEYS.CONFIG,
  STORAGE_KEYS.CROWD_SNAPSHOT,
  STORAGE_KEYS.INTERCEPTION_LOGS,
  STORAGE_KEYS.HANDLE_HISTORY,
  STORAGE_KEYS.PROTECTED_ANCHORS,
  STORAGE_KEYS.TOP_SIGNALS,
  STORAGE_KEYS.ABOUT_ACCOUNTS,
  UI_KEYS.stats,
  UI_KEYS.sync,
  UI_KEYS.cloudSync,
  UI_KEYS.health,
  UI_KEYS.operations,
  UI_KEYS.imports,
] as const;

function getExpectedStorageKeys(action: Command): readonly string[] | null {
  switch (action.type) {
    case 'state.get':
    case 'account.resolve':
    case 'tabs.list':
    case 'tabs.reloadX':
    case 'tabs.openBackground':
    case 'options.open':
    case 'viewer.set':
    case 'verdict.submit':
      return [];
    case 'config.patch':
    case 'config.preset':
    case 'config.replace':
    case 'config.reset':
    case 'config.recover':
    case 'keyword.save':
    case 'keyword.delete':
    case 'domain.save':
    case 'domain.delete':
    case 'cloudKeyword.toggle':
    case 'cloudKeyword.customize':
    case 'cloudLangGroup.toggle':
    case 'target.disable':
    case 'target.addExclude':
    case 'target.removeExclude':
    case 'pack.install':
    case 'pack.toggle':
    case 'pack.uninstall':
    case 'account.save':
    case 'account.delete':
    case 'note.save':
    case 'note.delete':
    case 'note.importPackTags':
      return [STORAGE_KEYS.CONFIG];
    case 'anchor.save':
    case 'anchor.delete':
      return [STORAGE_KEYS.PROTECTED_ANCHORS];
    case 'topSignal.upsert':
    case 'topSignal.pin':
    case 'topSignal.delete':
    case 'topSignal.clear':
      return [STORAGE_KEYS.TOP_SIGNALS];
    case 'aboutAccount.save':
      return [STORAGE_KEYS.ABOUT_ACCOUNTS];
    case 'xray.observe':
      return null;
    case 'block.start':
    case 'block.undo':
    case 'block.reason':
      return [STORAGE_KEYS.CONFIG, UI_KEYS.operations];
    case 'block.retry':
      return [UI_KEYS.operations];
    case 'import.apply':
      return [STORAGE_KEYS.CONFIG, UI_KEYS.imports];
    case 'import.read':
    case 'import.cancel':
    case 'import.retry':
      return [UI_KEYS.imports];
    case 'logs.clear':
      return [STORAGE_KEYS.INTERCEPTION_LOGS];
    case 'logs.append':
      return [STORAGE_KEYS.INTERCEPTION_LOGS, UI_KEYS.stats];
    case 'health.update':
    case 'health.dismiss':
      return [UI_KEYS.health];
    case 'cloudSync.enable':
    case 'cloudSync.disable':
    case 'cloudSync.pushNow':
      return [UI_KEYS.cloudSync];
    case 'cloudSync.resolve':
      return action.strategy === 'local' ? [UI_KEYS.cloudSync] : null;
    case 'snapshot.refresh':
      return [STORAGE_KEYS.CROWD_SNAPSHOT, UI_KEYS.sync];
    default:
      return null;
  }
}

function isActionReflectedInState(
  action: Command,
  state: AppState,
  result: unknown
): boolean {
  try {
    switch (action.type) {
      case 'state.get':
      case 'account.resolve':
      case 'tabs.list':
      case 'tabs.reloadX':
      case 'tabs.openBackground':
      case 'options.open':
      case 'viewer.set':
      case 'verdict.submit':
        return true;
      case 'config.patch': {
        for (const [k, v] of Object.entries(action.patch)) {
          if (
            k === 'rules' ||
            k === 'sceneModes' ||
            k === 'postXRay' ||
            k === 'uiClean' ||
            k === 'quickPeek'
          )
            continue;
          if (k === 'enabledCloudLangGroups') {
            if (v === undefined) {
              if (state.config.enabledCloudLangGroups !== undefined) {
                return false;
              }
            } else if (
              digest(state.config.enabledCloudLangGroups) !== digest(v)
            ) {
              return false;
            }
          } else if (k === 'customApiBaseUrl' && v !== undefined) {
            if (typeof v === 'string' && v.trim() === '') {
              if (state.config.customApiBaseUrl) return false;
            } else if (typeof v === 'string') {
              if (
                !state.config.customApiBaseUrl ||
                state.config.customApiBaseUrl.replace(/\/+$/, '') !==
                  v.trim().replace(/\/+$/, '')
              ) {
                return false;
              }
            }
          } else if (k === 'showSidebarNavEntry') {
            if (
              v !== undefined &&
              (state.config.showSidebarNavEntry !== false) !== Boolean(v)
            ) {
              return false;
            }
          } else if (v !== undefined) {
            if (
              digest((state.config as unknown as Record<string, unknown>)[k]) !==
              digest(v)
            ) {
              return false;
            }
          }
        }
        if (action.patch.sceneModes !== undefined) {
          for (const [sk, sv] of Object.entries(action.patch.sceneModes)) {
            if (
              sv !== undefined &&
              (state.config.sceneModes?.[
                sk as keyof typeof state.config.sceneModes
              ] ?? 'inherit') !== sv
            ) {
              return false;
            }
          }
        }
        if (action.patch.postXRay !== undefined) {
          const effPx: Record<string, unknown> = {
            ...createDefaultPostXRayConfig(),
            ...state.config.postXRay,
          };
          for (const [pk, pv] of Object.entries(action.patch.postXRay)) {
            if (pv !== undefined && effPx[pk] !== pv) {
              return false;
            }
          }
        }
        if (action.patch.uiClean !== undefined) {
          const effUc: Record<string, unknown> = {
            ...createDefaultUICleanConfig(),
            ...state.config.uiClean,
          };
          for (const [uk, uv] of Object.entries(action.patch.uiClean)) {
            if (uv !== undefined && effUc[uk] !== uv) {
              return false;
            }
          }
        }
        if (action.patch.quickPeek !== undefined) {
          const curQp = state.config.quickPeek;
          const effCur: Record<string, unknown> = {
            enabled: curQp?.enabled ?? true,
            replyLoadMode: curQp?.replyLoadMode ?? 'on_demand',
            copyFormat: curQp?.copyFormat ?? 'markdown',
            closeOnRightClick: curQp?.closeOnRightClick ?? true,
            closeOnSpace: curQp?.closeOnSpace ?? false,
            closeOnMidOrDblClick: curQp?.closeOnMidOrDblClick ?? false,
            closeOnMouseLeave: curQp?.closeOnMouseLeave ?? false,
            dismissedIntroTip: curQp?.dismissedIntroTip ?? false,
          };
          for (const [qk, qv] of Object.entries(action.patch.quickPeek)) {
            if (qv !== undefined && effCur[qk] !== qv) {
              return false;
            }
          }
        }
        if (action.patch.rules !== undefined) {
          let mutatedPresetRule = false;
          for (const [rk, rPatch] of Object.entries(action.patch.rules)) {
            if (!rPatch) continue;
            const targetRule = state.config.rules[
              rk as keyof typeof state.config.rules
            ] as unknown as Record<string, unknown> | undefined;
            if (!targetRule) return false;
            let appliedAnyParam = false;
            for (const [pk, pv] of Object.entries(
              rPatch as Record<string, unknown>
            )) {
              if (pv !== undefined) {
                appliedAnyParam = true;
                if (digest(targetRule[pk]) !== digest(pv)) {
                  return false;
                }
              }
            }
            if (
              appliedAnyParam &&
              rk !== 'keywords' &&
              rk !== 'languageFilter' &&
              rk !== 'domainFilter'
            ) {
              mutatedPresetRule = true;
            }
          }
          if (mutatedPresetRule && state.config.preset !== 'custom') {
            return false;
          }
        }
        return true;
      }
      case 'config.preset':
        return (
          digest(state.config) ===
          digest(
            validateConfig(
              applyPresetToConfig(structuredClone(state.config), action.preset)
            )
          )
        );
      case 'config.replace':
        return digest(state.config) === digest(validateConfig(action.config));
      case 'config.reset': {
        const defaults = createDefaultConfig();
        let expectedReset = applyPresetToConfig(
          structuredClone(state.config),
          'standard'
        );
        expectedReset.interceptionMode = defaults.interceptionMode;
        expectedReset.exemptFollowing = defaults.exemptFollowing;
        expectedReset.exemptFollowers = defaults.exemptFollowers;
        expectedReset.profileSceneBadgeOnly = defaults.profileSceneBadgeOnly;
        expectedReset.showInlineXRayPills = defaults.showInlineXRayPills;
        delete expectedReset.showSidebarNavEntry;
        expectedReset.sceneModes = structuredClone(defaults.sceneModes);
        expectedReset.rules.keywords.enabled = defaults.rules.keywords.enabled;
        expectedReset.rules.languageFilter = structuredClone(
          defaults.rules.languageFilter
        );
        expectedReset.rules.domainFilter.enabled =
          defaults.rules.domainFilter.enabled;
        expectedReset = validateConfig(expectedReset);
        return digest(state.config) === digest(expectedReset);
      }
      case 'config.recover': {
        const expectedRecovered = validateConfig({
          ...createDefaultConfig(),
          locale: state.config.locale,
          theme: state.config.theme,
        });
        return digest(state.config) === digest(expectedRecovered);
      }
      case 'keyword.save': {
        const normalized = validateKeyword(action.item, {
          checkRegexSafety: false,
        });
        const found = state.config.rules.keywords.items.find(
          (k) => k.id === normalized.id
        );
        return found !== undefined && digest(found) === digest(normalized);
      }
      case 'keyword.delete':
        return !state.config.rules.keywords.items.some(
          (k) => k.id === action.id
        );
      case 'domain.save': {
        const normalized = validateDomainRule(action.item);
        const found = state.config.rules.domainFilter.items.find(
          (d) => d.id === normalized.id
        );
        return found !== undefined && digest(found) === digest(normalized);
      }
      case 'domain.delete':
        return !state.config.rules.domainFilter.items.some(
          (d) => d.id === action.id
        );
      case 'cloudKeyword.toggle': {
        const id = action.id.trim();
        return action.enabled
          ? !state.config.disabledCloudKeywordIds.includes(id)
          : state.config.disabledCloudKeywordIds.includes(id);
      }
      case 'cloudKeyword.customize': {
        const sourceId = action.sourceId.trim();
        const normalized = validateKeyword(action.item);
        const found = state.config.rules.keywords.items.find(
          (k) => k.id === normalized.id
        );
        return (
          found !== undefined &&
          digest(found) === digest(normalized) &&
          state.config.rules.keywords.enabled === true &&
          state.config.disabledCloudKeywordIds.includes(sourceId)
        );
      }
      case 'cloudLangGroup.toggle':
        return (
          Array.isArray(state.config.enabledCloudLangGroups) &&
          (action.enabled
            ? state.config.enabledCloudLangGroups.includes(action.group)
            : !state.config.enabledCloudLangGroups.includes(action.group))
        );
      case 'target.disable': {
        const id = action.target.id.trim();
        if (action.target.kind === 'cloud_keyword') {
          return state.config.disabledCloudKeywordIds.includes(id);
        }
        if (action.target.kind === 'keyword') {
          return (
            state.config.rules.keywords.items.find((k) => k.id === id)
              ?.enabled === false
          );
        }
        if (action.target.kind === 'domain') {
          return (
            state.config.rules.domainFilter.items.find((d) => d.id === id)
              ?.enabled === false
          );
        }
        if (action.target.kind === 'pack_item') {
          const packId = action.target.packId?.trim();
          return Boolean(
            packId &&
              state.config.installedPacks
                ?.find((p) => p.id === packId)
                ?.disabledItemIds?.includes(id)
          );
        }
        return false;
      }
      case 'pack.install': {
        const payload = validateRulePack(action.pack);
        const installed = state.config.installedPacks?.find(
          (p) => p.id === payload.id
        );
        if (!installed) return false;
        const validDisabled = (installed.disabledItemIds ?? []).every((id) =>
          Boolean(
            payload.keywords?.some((k) => k.id === id) ||
              payload.domains?.some((d) => d.id === id) ||
              payload.blockedUids?.some((u) => u.uid === id) ||
              payload.accountTags?.some((t) => t.uid === id)
          )
        );
        if (!validDisabled) return false;
        const expectedInstalled = validateInstalledPack({
          ...payload,
          enabled: installed.enabled,
          installedAt: installed.installedAt,
          ...(installed.disabledItemIds && installed.disabledItemIds.length > 0
            ? { disabledItemIds: installed.disabledItemIds }
            : {}),
          ...(installed.keywordExcludeWords &&
          Object.keys(installed.keywordExcludeWords).length > 0
            ? { keywordExcludeWords: installed.keywordExcludeWords }
            : {}),
        });
        return digest(installed) === digest(expectedInstalled);
      }
      case 'pack.toggle':
        return (
          state.config.installedPacks?.find((p) => p.id === action.id.trim())
            ?.enabled === action.enabled
        );
      case 'pack.uninstall':
        return !(state.config.installedPacks ?? []).some(
          (p) => p.id === action.id.trim()
        );
      case 'account.save': {
        const normalized = validateAccount(action.entry);
        const targetMap =
          action.list === 'white'
            ? state.config.whitelistUids
            : state.config.localBlocklistUids;
        const otherMap =
          action.list === 'white'
            ? state.config.localBlocklistUids
            : state.config.whitelistUids;
        return (
          Object.prototype.hasOwnProperty.call(targetMap, normalized.uid) &&
          digest(targetMap[normalized.uid]) === digest(normalized) &&
          !Object.prototype.hasOwnProperty.call(otherMap, normalized.uid)
        );
      }
      case 'account.delete': {
        const targetMap =
          action.list === 'white'
            ? state.config.whitelistUids
            : state.config.localBlocklistUids;
        return !Object.prototype.hasOwnProperty.call(targetMap, action.uid);
      }
      case 'note.save': {
        const normalized = validateAccountNote(action.note);
        const found = state.config.accountNotes?.[normalized.uid];
        return (
          found !== undefined &&
          found.label === normalized.label &&
          found.color === normalized.color &&
          found.updatedAt === normalized.updatedAt
        );
      }
      case 'note.delete':
        return (
          !state.config.accountNotes ||
          !Object.prototype.hasOwnProperty.call(
            state.config.accountNotes,
            action.uid
          )
        );
      case 'note.importPackTags':
        return true;
      case 'anchor.save':
        return Boolean(state.protectedAnchors?.[action.anchor.uid]);
      case 'anchor.delete':
        return (
          !state.protectedAnchors ||
          !Object.prototype.hasOwnProperty.call(
            state.protectedAnchors,
            action.uid
          )
        );
      case 'xray.observe':
        return true;
      case 'block.start':
        return (
          Object.prototype.hasOwnProperty.call(
            state.config.localBlocklistUids,
            action.entry.uid
          ) &&
          !Object.prototype.hasOwnProperty.call(
            state.config.whitelistUids,
            action.entry.uid
          ) &&
          (typeof result !== 'string' ||
            state.operations.some((op) => op.id === result))
        );
      case 'block.undo': {
        const op = state.operations.find((o) => o.id === action.id);
        return Boolean(
          op &&
            op.cancelled === true &&
            (op.previousBlack
              ? Object.prototype.hasOwnProperty.call(
                  state.config.localBlocklistUids,
                  op.entry.uid
                )
              : !Object.prototype.hasOwnProperty.call(
                  state.config.localBlocklistUids,
                  op.entry.uid
                ))
        );
      }
      case 'block.reason': {
        const op = state.operations.find((o) => o.id === action.id);
        return Boolean(
          op &&
            op.entry.tag === action.tag &&
            state.config.localBlocklistUids[op.entry.uid]?.tag === action.tag
        );
      }
      case 'block.retry':
        return state.operations.some((o) => o.id === action.id);
      case 'import.read':
        return typeof result === 'string'
          ? state.imports.some((j) => j.id === result)
          : state.imports.length > 0;
      case 'import.apply': {
        const job = state.imports.find((j) => j.id === action.id);
        if (!job || (job.status !== 'sharing' && job.status !== 'done')) {
          return false;
        }
        return (
          Object.keys(state.config.localBlocklistUids).length >=
            job.localAdded &&
          job.ids.every((uid) =>
            Object.prototype.hasOwnProperty.call(
              state.config.localBlocklistUids,
              uid
            )
          )
        );
      }
      case 'import.cancel':
        return state.imports.find((j) => j.id === action.id)?.status === 'cancelled';
      case 'import.retry':
        return state.imports.some((j) => j.id === action.id);
      case 'logs.clear':
        return state.logs.length === 0;
      case 'logs.append': {
        const nonAdIds = action.entries
          .filter(
            (e) =>
              e && e.ruleId !== 'promoted_ad' && typeof e.tweetId === 'string'
          )
          .map((e) => e.tweetId);
        return (
          nonAdIds.length === 0 ||
          nonAdIds.some((id) => state.logs.some((l) => l.tweetId === id))
        );
      }
      case 'health.update':
        if (result && typeof result === 'object' && 'status' in result) {
          return digest(state.health) === digest(normalizeParseHealth(result));
        }
        return state.health.status === action.report.status;
      case 'health.dismiss':
        if (result && typeof result === 'object' && 'status' in result) {
          return digest(state.health) === digest(normalizeParseHealth(result));
        }
        return (
          state.health.status !== 'degraded' ||
          state.health.dismissedAt !== undefined
        );
      case 'cloudSync.disable':
        return (
          state.cloudSync.enabled === false && state.cloudSync.status === 'idle'
        );
      case 'cloudSync.enable':
      case 'cloudSync.pushNow': {
        if (result && typeof result === 'object' && 'status' in result) {
          const r = result as { status?: unknown; enabled?: unknown };
          return (
            state.cloudSync.status === r.status &&
            state.cloudSync.enabled === r.enabled
          );
        }
        return false;
      }
      case 'cloudSync.resolve': {
        if (result && typeof result === 'object' && 'status' in result) {
          const r = result as {
            status?: unknown;
            lastSyncedSha256?: unknown;
          };
          return (
            state.cloudSync.status === r.status &&
            state.cloudSync.lastSyncedSha256 === r.lastSyncedSha256
          );
        }
        return state.cloudSync.status !== 'conflict';
      }
      case 'snapshot.refresh':
        return state.sync.status === 'success';
      case 'topSignal.pin':
        return (
          state.topSignals?.some(
            (s) => s.tweetId === action.tweetId && Boolean(s.pinned) === action.pinned
          ) ?? false
        );
      case 'topSignal.delete':
        return !(state.topSignals?.some((s) => s.tweetId === action.tweetId) ?? false);
      case 'topSignal.clear':
        return action.keepPinned === false
          ? (state.topSignals?.length ?? 0) === 0
          : (state.topSignals ?? []).every((s) => s.pinned === true);
      case 'aboutAccount.save':
        return Boolean(state.aboutAccounts?.[action.record.uid]);
      default:
        return false;
    }
  } catch {
    return false;
  }
}

let current: Store = { loading: true, pending: 0 };
const listeners = new Set<() => void>();
let mounted = false;
let bufferedChanges: Record<string, chrome.storage.StorageChange> = {};
let bufferedChangeSeq: Record<string, number> = {};
let readSequence = 0;
let nextStateSeq = 0;
let appliedStateSeq = 0;
const keySeq = {
  config: 0,
  snapshot: 0,
  stats: 0,
  sync: 0,
  cloudSync: 0,
  health: 0,
  logs: 0,
  operations: 0,
  imports: 0,
  handleHistory: 0,
  protectedAnchors: 0,
  topSignals: 0,
  aboutAccounts: 0,
};
const inFlightTickets = new Set<MutationTicket>();

function getKeySeqForStorageKey(storageKey: string): number {
  switch (storageKey) {
    case STORAGE_KEYS.CONFIG:
      return keySeq.config;
    case STORAGE_KEYS.CROWD_SNAPSHOT:
      return keySeq.snapshot;
    case STORAGE_KEYS.INTERCEPTION_LOGS:
      return keySeq.logs;
    case STORAGE_KEYS.HANDLE_HISTORY:
      return keySeq.handleHistory;
    case STORAGE_KEYS.PROTECTED_ANCHORS:
      return keySeq.protectedAnchors;
    case STORAGE_KEYS.TOP_SIGNALS:
      return keySeq.topSignals;
    case STORAGE_KEYS.ABOUT_ACCOUNTS:
      return keySeq.aboutAccounts;
    case UI_KEYS.stats:
      return keySeq.stats;
    case UI_KEYS.sync:
      return keySeq.sync;
    case UI_KEYS.cloudSync:
      return keySeq.cloudSync;
    case UI_KEYS.health:
      return keySeq.health;
    case UI_KEYS.operations:
      return keySeq.operations;
    case UI_KEYS.imports:
      return keySeq.imports;
    default:
      return 0;
  }
}

function mergeFreshWithNewerKeySeq(
  fresh: AppState,
  minSeq: number
): AppState {
  if (!current.data) return fresh;
  return {
    ...fresh,
    ...(keySeq.config > minSeq ? { config: current.data.config } : {}),
    ...(keySeq.snapshot > minSeq ? { snapshot: current.data.snapshot } : {}),
    ...(keySeq.stats > minSeq ? { stats: current.data.stats } : {}),
    ...(keySeq.sync > minSeq ? { sync: current.data.sync } : {}),
    ...(keySeq.cloudSync > minSeq ? { cloudSync: current.data.cloudSync } : {}),
    ...(keySeq.health > minSeq ? { health: current.data.health } : {}),
    ...(keySeq.logs > minSeq ? { logs: current.data.logs } : {}),
    ...(keySeq.operations > minSeq
      ? { operations: current.data.operations }
      : {}),
    ...(keySeq.imports > minSeq ? { imports: current.data.imports } : {}),
    ...(keySeq.handleHistory > minSeq
      ? { handleHistory: current.data.handleHistory }
      : {}),
    ...(keySeq.protectedAnchors > minSeq
      ? { protectedAnchors: current.data.protectedAnchors }
      : {}),
    ...(keySeq.topSignals > minSeq
      ? { topSignals: current.data.topSignals }
      : {}),
    ...(keySeq.aboutAccounts > minSeq
      ? { aboutAccounts: current.data.aboutAccounts }
      : {}),
  };
}

function emit(patch: Partial<Store>) {
  current = { ...current, ...patch };
  if (current.data?.config?.locale) {
    setActiveLocaleSetting(current.data.config.locale);
  }
  if (current.data?.config?.theme) {
    cacheThemeSetting(current.data.config.theme);
  }
  listeners.forEach((fn) => fn());
}

export async function reload() {
  const sequence = ++readSequence;
  const fullSeq = ++nextStateSeq;
  emit({ loading: true, error: undefined });
  try {
    const data = await command<AppState>({ type: 'state.get' });
    if (sequence !== readSequence) return;
    const pending = bufferedChanges;
    const pendingSeq = bufferedChangeSeq;
    bufferedChanges = {};
    bufferedChangeSeq = {};

    if (fullSeq < appliedStateSeq && current.data !== undefined) {
      emit({ loading: false, error: undefined });
      const newerReplay: Record<string, chrome.storage.StorageChange> = {};
      for (const [k, change] of Object.entries(pending)) {
        if (
          (pendingSeq[k] ?? 0) >
          Math.max(appliedStateSeq, getKeySeqForStorageKey(k))
        ) {
          newerReplay[k] = change;
        }
      }
      if (Object.keys(newerReplay).length > 0) {
        onStorage(newerReplay, 'local', true);
      }
      return;
    }

    const merged = mergeFreshWithNewerKeySeq(data, fullSeq);
    appliedStateSeq = Math.max(appliedStateSeq, fullSeq);
    emit({ data: merged, loading: false, error: undefined });

    const newerReplay: Record<string, chrome.storage.StorageChange> = {};
    for (const [k, change] of Object.entries(pending)) {
      if (
        (pendingSeq[k] ?? 0) >
        Math.max(appliedStateSeq, getKeySeqForStorageKey(k))
      ) {
        newerReplay[k] = change;
      }
    }
    if (Object.keys(newerReplay).length > 0) {
      onStorage(newerReplay, 'local', true);
    }
  } catch (error) {
    if (sequence === readSequence)
      emit({ loading: false, error: (error as Error).message });
  }
}

function satisfyInFlightTickets(
  changes: Record<string, chrome.storage.StorageChange>
) {
  if (inFlightTickets.size === 0) return;
  const unconsumedKeys = new Set<string>();
  for (const key of RELEVANT_STORAGE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(changes, key)) continue;
    const entry = changes[key];
    if (!entry) continue;
    if (
      'oldValue' in entry &&
      entry.oldValue !== undefined &&
      digest(entry.newValue) === digest(entry.oldValue)
    ) {
      continue;
    }
    unconsumedKeys.add(key);
  }
  if (unconsumedKeys.size === 0) return;

  // Pass 1: Atomically claim multi-key writes on tickets expecting >= 2 keys
  for (const ticket of inFlightTickets) {
    if (!ticket.expectedKeys || ticket.expectedKeys.length < 2) continue;
    const unsatisfied = ticket.expectedKeys.filter(
      (k) => !ticket.satisfiedKeys.has(k)
    );
    if (
      unsatisfied.length > 0 &&
      unsatisfied.every((k) => unconsumedKeys.has(k))
    ) {
      for (const k of unsatisfied) {
        ticket.satisfiedKeys.add(k);
        unconsumedKeys.delete(k);
      }
    }
  }

  // Pass 2: Claim each remaining key strictly on single-key tickets expecting that key
  for (const key of [...unconsumedKeys]) {
    for (const ticket of inFlightTickets) {
      if (
        ticket.expectedKeys !== null &&
        ticket.expectedKeys.length === 1 &&
        ticket.expectedKeys[0] === key &&
        !ticket.satisfiedKeys.has(key)
      ) {
        ticket.satisfiedKeys.add(key);
        unconsumedKeys.delete(key);
        break;
      }
    }
  }
}

function onStorage(
  changes: Record<string, chrome.storage.StorageChange>,
  area: string,
  isReplay = false
) {
  if (area !== 'local') return;
  if (current.loading && !isReplay && !current.data) {
    const bufSeq = ++nextStateSeq;
    bufferedChanges = { ...bufferedChanges, ...changes };
    for (const key of Object.keys(changes)) {
      bufferedChangeSeq[key] = bufSeq;
    }
  }
  if (!current.data) return;
  if (!RELEVANT_STORAGE_KEYS.some((key) => key in changes)) return;
  const data = { ...current.data };
  try {
    if (changes[STORAGE_KEYS.CONFIG])
      data.config = validateConfig(changes[STORAGE_KEYS.CONFIG].newValue);
    if (changes[STORAGE_KEYS.CROWD_SNAPSHOT])
      data.snapshot = validateSnapshot(
        changes[STORAGE_KEYS.CROWD_SNAPSHOT].newValue
      );
    if (changes[STORAGE_KEYS.INTERCEPTION_LOGS])
      data.logs = changes[STORAGE_KEYS.INTERCEPTION_LOGS].newValue ?? [];
    if (changes[UI_KEYS.stats])
      data.stats = rollStats(changes[UI_KEYS.stats].newValue ?? defaultStats());
    if (changes[UI_KEYS.sync])
      data.sync = changes[UI_KEYS.sync].newValue ?? {
        status: 'idle',
        source: 'builtin',
      };
    if (changes[UI_KEYS.cloudSync])
      data.cloudSync =
        changes[UI_KEYS.cloudSync].newValue ?? defaultCloudSyncMeta();
    if (changes[UI_KEYS.health])
      data.health = normalizeParseHealth(changes[UI_KEYS.health].newValue);
    if (changes[UI_KEYS.operations])
      data.operations = changes[UI_KEYS.operations].newValue ?? [];
    if (changes[UI_KEYS.imports])
      data.imports = changes[UI_KEYS.imports].newValue ?? [];
    if (changes[STORAGE_KEYS.HANDLE_HISTORY])
      data.handleHistory = normalizeHandleHistory(
        changes[STORAGE_KEYS.HANDLE_HISTORY].newValue
      );
    if (changes[STORAGE_KEYS.PROTECTED_ANCHORS])
      data.protectedAnchors = normalizeProtectedAnchors(
        changes[STORAGE_KEYS.PROTECTED_ANCHORS].newValue
      );
    if (changes[STORAGE_KEYS.TOP_SIGNALS])
      data.topSignals = normalizeTopSignals(
        changes[STORAGE_KEYS.TOP_SIGNALS].newValue
      );
    if (changes[STORAGE_KEYS.ABOUT_ACCOUNTS])
      data.aboutAccounts = normalizeAboutAccounts(
        changes[STORAGE_KEYS.ABOUT_ACCOUNTS].newValue
      );

    const storageSeq = ++nextStateSeq;
    if (changes[STORAGE_KEYS.CONFIG]) keySeq.config = storageSeq;
    if (changes[STORAGE_KEYS.CROWD_SNAPSHOT]) keySeq.snapshot = storageSeq;
    if (changes[STORAGE_KEYS.INTERCEPTION_LOGS]) keySeq.logs = storageSeq;
    if (changes[STORAGE_KEYS.HANDLE_HISTORY]) keySeq.handleHistory = storageSeq;
    if (changes[STORAGE_KEYS.PROTECTED_ANCHORS])
      keySeq.protectedAnchors = storageSeq;
    if (changes[STORAGE_KEYS.TOP_SIGNALS]) keySeq.topSignals = storageSeq;
    if (changes[STORAGE_KEYS.ABOUT_ACCOUNTS])
      keySeq.aboutAccounts = storageSeq;
    if (changes[UI_KEYS.stats]) keySeq.stats = storageSeq;
    if (changes[UI_KEYS.sync]) keySeq.sync = storageSeq;
    if (changes[UI_KEYS.cloudSync]) keySeq.cloudSync = storageSeq;
    if (changes[UI_KEYS.health]) keySeq.health = storageSeq;
    if (changes[UI_KEYS.operations]) keySeq.operations = storageSeq;
    if (changes[UI_KEYS.imports]) keySeq.imports = storageSeq;

    if (!isReplay) {
      satisfyInFlightTickets(changes);
    }

    emit({ data, error: undefined });
  } catch (error) {
    emit({ error: (error as Error).message });
  }
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!mounted) {
    mounted = true;
    try {
      if (isExtensionContextValid()) {
        chrome.storage.onChanged.addListener(onStorage);
      }
    } catch {
      // Ignore when extension context is invalidated
    }
    void reload();
    dayTimer = setInterval(() => {
      if (!isExtensionContextValid()) {
        clearInterval(dayTimer);
        return;
      }
      if (!current.data?.stats) return;
      if (current.data.stats.todayDate !== localDate())
        emit({
          data: {
            ...current.data,
            stats: rollStats(current.data.stats),
          },
        });
    }, 30000);
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      mounted = false;
      try {
        if (isExtensionContextValid()) {
          chrome.storage.onChanged.removeListener(onStorage);
        }
      } catch {
        // Ignore removeListener throw after extension context invalidation
      }
      clearInterval(dayTimer);
    }
  };
}
let dayTimer: ReturnType<typeof setInterval>;
export function getState() {
  return current;
}
export function useApp() {
  return useSyncExternalStore(subscribe, getState);
}
export function clearSaveError() {
  emit({ saveError: undefined });
}
export async function mutate<T = void>(
  action: Parameters<typeof command>[0]
): Promise<T> {
  const expectedKeys = getExpectedStorageKeys(action);
  const isStateMutation = expectedKeys === null || expectedKeys.length > 0;
  const ticket: MutationTicket | undefined = isStateMutation
    ? { expectedKeys, satisfiedKeys: new Set<string>() }
    : undefined;
  if (ticket) {
    inFlightTickets.add(ticket);
  }
  emit({ pending: current.pending + 1, saveError: undefined });
  try {
    let result: T;
    let needsFallbackRefresh = false;
    try {
      result = await command<T>(action);
      if (ticket) {
        const ticketSatisfied =
          ticket.expectedKeys !== null &&
          ticket.expectedKeys.every((k) => ticket.satisfiedKeys.has(k));
        const reflectedInState =
          current.data !== undefined &&
          isActionReflectedInState(action, current.data, result);
        if (!ticketSatisfied || !reflectedInState) {
          needsFallbackRefresh = true;
        }
      }
    } finally {
      if (ticket) {
        inFlightTickets.delete(ticket);
      }
    }
    if (needsFallbackRefresh) {
      const refreshSeq = ++nextStateSeq;
      try {
        const fresh = await command<AppState>({ type: 'state.get' });
        if (
          refreshSeq > appliedStateSeq &&
          fresh &&
          typeof fresh === 'object' &&
          'config' in fresh
        ) {
          const merged = mergeFreshWithNewerKeySeq(fresh, refreshSeq);
          appliedStateSeq = refreshSeq;
          emit({
            data: merged,
            loading: false,
            error: undefined,
            lastSavedAt: Date.now(),
          });
          return result;
        }
      } catch {
        // Ignore fallback refresh errors when storage listener handles state
      }
    }
    emit({ lastSavedAt: Date.now() });
    return result;
  } catch (error) {
    emit({ saveError: (error as Error).message });
    throw error;
  } finally {
    emit({ pending: Math.max(0, current.pending - 1) });
  }
}

import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  HIGH_FOLLOWER_PROTECT_THRESHOLD,
  resolveLocale,
  type AboutAccountRecord,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type HandleHistoryRecord,
  type InterceptionLogEntry,
  type NativeTweetActionKind,
  type ProtectedAnchor,
  type QuickPeekThreadResult,
  type TopSignalEntry,
  type ViewerProfile,
} from '@keepxclean/shared';
import {
  computeAvatarDhash,
  getCachedAvatarDhash,
} from '../src/services/avatar-dhash';
import { command, isExtensionContextValid } from '../src/services/client';
import type { ObservedAuthorInput } from '../src/services/model';
import { sanitizeParseHealthReport } from '../src/services/parse-health';
import { getState, subscribe } from '../src/state/store';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import {
  cloneSafeMainPayload,
  createMainBridge,
} from '../src/content/main-bridge';
import uiCss from '../src/ui/ui.css?inline';

const PROTO_KEYS = new Set(['then', '__proto__', 'constructor', 'prototype']);

function isSafePlainDetail(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.length > 64 || ownKeys.some((k) => typeof k === 'symbol')) {
    return false;
  }
  if (Object.prototype.toString.call(value) !== '[object Object]') {
    return false;
  }
  for (const rawKey of ownKeys) {
    const key = rawKey as string;
    if (PROTO_KEYS.has(key)) return false;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (desc && (desc.get !== undefined || desc.set !== undefined)) {
      return false;
    }
  }
  return true;
}

function readOwnProp(
  obj: object,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (desc === undefined) return { ok: true, value: undefined };
  if (desc.get !== undefined || desc.set !== undefined || !('value' in desc)) {
    return { ok: false };
  }
  return { ok: true, value: desc.value };
}

function readCustomEventDetail(event: Event): unknown {
  try {
    if (!event || typeof event !== 'object') return undefined;
    if (Object.getOwnPropertySymbols(event).length !== 0) return undefined;
    if (
      !(event instanceof CustomEvent) ||
      Object.getPrototypeOf(event) !== CustomEvent.prototype
    ) {
      return undefined;
    }
    const ownDesc = Object.getOwnPropertyDescriptor(event, 'detail');
    if (ownDesc !== undefined) {
      if (
        ownDesc.get !== undefined ||
        ownDesc.set !== undefined ||
        !('value' in ownDesc)
      ) {
        return undefined;
      }
      return ownDesc.value;
    }
    if (
      typeof Object.getOwnPropertyDescriptor(CustomEvent.prototype, 'detail')
        ?.get !== 'function'
    ) {
      return undefined;
    }
    return event.detail;
  } catch {
    return undefined;
  }
}

const PER_LOG_ENTRY_BUDGET = 450;
const MAX_FAILED_LOG_BATCH_WORK = 15_000;
const LOG_ENTRY_CLONE_LIMITS = {
  maxArrayLen: 64,
  maxObjectKeys: 48,
} as const;

function sanitizeInterceptedLogs(rawLogs: unknown): InterceptionLogEntry[] {
  try {
    if (
      !Array.isArray(rawLogs) ||
      Object.getPrototypeOf(rawLogs) !== Array.prototype
    ) {
      return [];
    }
    const lenDesc = Object.getOwnPropertyDescriptor(rawLogs, 'length');
    if (
      !lenDesc ||
      lenDesc.get !== undefined ||
      lenDesc.set !== undefined ||
      !('value' in lenDesc) ||
      typeof lenDesc.value !== 'number' ||
      !Number.isInteger(lenDesc.value) ||
      lenDesc.value <= 0
    ) {
      return [];
    }
    if (Object.getOwnPropertySymbols(rawLogs).length !== 0) {
      return [];
    }
    const limit = Math.min(lenDesc.value, 2000);
    const sharedRejected = new WeakSet<object>();
    const failedEntries = new WeakSet<object>();
    const safeEntries: InterceptionLogEntry[] = [];
    let failedWork = 0;
    for (let i = 0; i < limit; i++) {
      const elemDesc = Object.getOwnPropertyDescriptor(rawLogs, String(i));
      if (
        !elemDesc ||
        elemDesc.get !== undefined ||
        elemDesc.set !== undefined ||
        !('value' in elemDesc)
      ) {
        continue;
      }
      const rawEntry = elemDesc.value;
      if (
        !rawEntry ||
        typeof rawEntry !== 'object' ||
        Array.isArray(rawEntry) ||
        failedEntries.has(rawEntry)
      ) {
        continue;
      }
      const entryBudget = { remaining: PER_LOG_ENTRY_BUDGET, containers: 24 };
      const cloned = cloneSafeMainPayload(
        rawEntry,
        4,
        new WeakSet<object>(),
        entryBudget,
        sharedRejected,
        new WeakMap<object, number>(),
        LOG_ENTRY_CLONE_LIMITS
      );
      if (
        !cloned.ok ||
        !cloned.value ||
        typeof cloned.value !== 'object' ||
        Array.isArray(cloned.value)
      ) {
        failedEntries.add(rawEntry);
        failedWork += Math.max(
          1,
          PER_LOG_ENTRY_BUDGET - Math.max(0, entryBudget.remaining)
        );
        if (failedWork > MAX_FAILED_LOG_BATCH_WORK) {
          break;
        }
        continue;
      }
      safeEntries.push(cloned.value as InterceptionLogEntry);
    }
    return safeEntries;
  } catch {
    return [];
  }
}

export default defineContentScript({
  matches: ['*://*.x.com/*', '*://*.twitter.com/*'],
  runAt: 'document_start',
  cssInjectionMode: 'manual',
  async main(ctx) {
    if (!isExtensionContextValid() || ctx.isInvalid) return;
    const bridge = createMainBridge();
    let controller: DomController | undefined;
    let ui: { mount: () => void; remove: () => void } | undefined;
    let disposed = false;
    const buffer: Array<{ event: CustomEvent; seq: number }> = [];
    let eventSeq = 0;
    let lastViewerSeq = 0;

    let lastConfig: FilterConfig | undefined;
    let lastSnapshot: CrowdBlockSnapshot | undefined;
    let lastHandleHistory: Record<string, HandleHistoryRecord> | undefined;
    let lastProtectedAnchors: Record<string, ProtectedAnchor> | undefined;
    let lastViewerUid: string | undefined;
    const pendingObservations = new Map<string, ObservedAuthorInput>();
    const observedFingerprints = new Map<string, string>();
    let observeTimer: ReturnType<typeof setTimeout> | undefined;
    const pendingTopSignals = new Map<string, TopSignalEntry>();
    let topSignalTimer: ReturnType<typeof setTimeout> | undefined;

    const flushTopSignals = () => {
      topSignalTimer = undefined;
      if (!guardContext() || pendingTopSignals.size === 0) return;
      if (lastConfig?.postXRay?.captureTopSignals === false) {
        pendingTopSignals.clear();
        return;
      }
      const batch = [...pendingTopSignals.values()].slice(0, 40);
      pendingTopSignals.clear();
      void command({ type: 'topSignal.upsert', entries: batch }).catch(
        () => undefined
      );
    };

    const queueTopSignalBatch = (entries: TopSignalEntry[]) => {
      if (
        !entries.length ||
        lastConfig?.postXRay?.captureTopSignals === false
      ) {
        return;
      }
      for (const item of entries) {
        if (item?.tweetId) pendingTopSignals.set(item.tweetId, item);
      }
      if (!topSignalTimer) {
        topSignalTimer = setTimeout(flushTopSignals, 1500);
      }
    };

    const flushObservations = () => {
      observeTimer = undefined;
      if (!guardContext() || pendingObservations.size === 0) return;
      const batch = [...pendingObservations.values()].slice(0, 120);
      pendingObservations.clear();
      void command({ type: 'xray.observe', authors: batch }).catch(
        () => undefined
      );
    };

    const queueAuthorObservation = (author: ExtractedAuthor) => {
      if (
        !author ||
        typeof author.restId !== 'string' ||
        !/^\d{1,25}$/.test(author.restId) ||
        typeof author.screenName !== 'string' ||
        !/^[a-zA-Z0-9_]{1,15}$/.test(author.screenName)
      ) {
        return;
      }
      const cachedDhash = getCachedAvatarDhash(author.avatarUrl);
      const isAnchorCandidate =
        author.following === true ||
        Boolean(lastConfig?.whitelistUids?.[author.restId]) ||
        author.verifiedType === 'Business' ||
        author.verifiedType === 'Government' ||
        author.followersCount >= HIGH_FOLLOWER_PROTECT_THRESHOLD;
      const fp = `${author.screenName}|${isAnchorCandidate ? 1 : 0}|${cachedDhash ?? ''}`;
      if (observedFingerprints.get(author.restId) === fp) return;
      observedFingerprints.set(author.restId, fp);
      if (observedFingerprints.size > 3000) {
        observedFingerprints.delete(observedFingerprints.keys().next().value!);
      }
      pendingObservations.set(author.restId, {
        restId: author.restId,
        screenName: author.screenName,
        name: author.name || author.screenName,
        followersCount: author.followersCount ?? 0,
        following: author.following,
        verifiedType: author.verifiedType,
        avatarUrl: author.avatarUrl,
        ...(cachedDhash ? { avatarDhash: cachedDhash } : {}),
      });
      const isSuspectCloneCandidate =
        !isAnchorCandidate &&
        (author.followersCount ?? 0) < 500 &&
        Object.values(lastProtectedAnchors ?? {}).some((a) =>
          Boolean(a.avatarDhash)
        );
      if (
        (isAnchorCandidate || isSuspectCloneCandidate) &&
        author.avatarUrl &&
        !cachedDhash
      ) {
        void computeAvatarDhash(author.avatarUrl).then((dhash) => {
          if (!dhash || !guardContext()) return;
          controller?.applyAvatarDhash(author.restId, dhash);
          if (isAnchorCandidate) {
            observedFingerprints.set(
              author.restId,
              `${author.screenName}|1|${dhash}`
            );
            pendingObservations.set(author.restId, {
              restId: author.restId,
              screenName: author.screenName,
              name: author.name || author.screenName,
              followersCount: author.followersCount ?? 0,
              following: author.following,
              verifiedType: author.verifiedType,
              avatarUrl: author.avatarUrl,
              avatarDhash: dhash,
            });
            if (!observeTimer) {
              observeTimer = setTimeout(flushObservations, 1200);
            }
          }
        });
      }
      if (!observeTimer) {
        observeTimer = setTimeout(flushObservations, 1500);
      }
    };

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      try {
        ui?.remove();
      } catch {
        // Ignore shadow UI teardown errors after context invalidation
      }
      ui = undefined;
      off();
      bridge.dispose();
      controller?.dispose();
      controller = undefined;
      if (observeTimer !== undefined) {
        clearTimeout(observeTimer);
        observeTimer = undefined;
      }
      if (topSignalTimer !== undefined) {
        clearTimeout(topSignalTimer);
        topSignalTimer = undefined;
      }
      window.removeEventListener('KXC_VIEWER_DETECTED', viewer);
      window.removeEventListener('KXC_GRAPHQL_PROCESSED', graphql);
      window.removeEventListener('KXC_NATIVE_BLOCK_DETECTED', nativeBlock);
      window.removeEventListener('KXC_PARSE_HEALTH', parseHealth);
      window.removeEventListener('KXC_ABOUT_ACCOUNT_CAPTURED', aboutCaptured);
      window.removeEventListener('KXC_INTERCEPTOR_READY', ready);
    };

    const isCtxInvalid = () => {
      try {
        return ctx.isInvalid;
      } catch {
        return true;
      }
    };

    const guardContext = () => {
      if (disposed || !isExtensionContextValid() || isCtxInvalid()) {
        cleanup();
        return false;
      }
      return true;
    };

    const sync = (force = false) => {
      if (!guardContext()) return;
      const state = getState();
      if (!state.data || state.error) return;
      if (
        force ||
        lastConfig !== state.data.config ||
        lastSnapshot !== state.data.snapshot ||
        lastHandleHistory !== state.data.handleHistory ||
        lastProtectedAnchors !== state.data.protectedAnchors
      ) {
        lastConfig = state.data.config;
        lastSnapshot = state.data.snapshot;
        lastHandleHistory = state.data.handleHistory;
        lastProtectedAnchors = state.data.protectedAnchors;
        const redactedMainConfig: FilterConfig = {
          ...lastConfig,
          locale: resolveLocale(lastConfig.locale),
          ...(Array.isArray(lastConfig.installedPacks)
            ? {
                installedPacks: lastConfig.installedPacks.map((pack) => {
                  const { accountTags: _omitTags, ...restPack } = pack;
                  return restPack;
                }),
              }
            : {}),
        };
        delete redactedMainConfig.accountNotes;
        delete redactedMainConfig.customApiBaseUrl;
        window.dispatchEvent(
          new CustomEvent('KXC_SYNC_STATE', {
            detail: {
              config: redactedMainConfig,
              crowdSnapshot: lastSnapshot,
              protectedAnchors: lastProtectedAnchors ?? {},
            },
          })
        );
        controller?.update(
          lastConfig,
          lastSnapshot,
          lastHandleHistory,
          lastProtectedAnchors
        );
      }
    };

    const off = subscribe(() => sync());
    const ready = () => sync(true);
    const viewer = (event: Event) => {
      if (!guardContext()) return;
      try {
        const raw = readCustomEventDetail(event);
        if (!isSafePlainDetail(raw)) return;
        const restIdProp = readOwnProp(raw, 'restId');
        if (!restIdProp.ok || typeof restIdProp.value !== 'string') return;
        const restId = restIdProp.value;
        if (/^\d{1,25}$/.test(restId)) {
          const screenNameProp = readOwnProp(raw, 'screenName');
          const ageProp = readOwnProp(raw, 'accountAgeDays');
          const followersProp = readOwnProp(raw, 'followersCount');
          const hashProp = readOwnProp(raw, 'reporterHash');
          if (
            !screenNameProp.ok ||
            !ageProp.ok ||
            !followersProp.ok ||
            !hashProp.ok
          ) {
            return;
          }
          if (
            (screenNameProp.value !== undefined &&
              typeof screenNameProp.value !== 'string') ||
            (ageProp.value !== undefined &&
              (typeof ageProp.value !== 'number' ||
                !Number.isFinite(ageProp.value) ||
                ageProp.value < 0)) ||
            (followersProp.value !== undefined &&
              (typeof followersProp.value !== 'number' ||
                !Number.isFinite(followersProp.value) ||
                followersProp.value < 0)) ||
            (hashProp.value !== undefined &&
              typeof hashProp.value !== 'string')
          ) {
            return;
          }
          lastViewerSeq = ++eventSeq;
          lastViewerUid = restId;
          controller?.setViewer(restId);
          const cleanViewer: ViewerProfile = {
            restId,
            screenName:
              typeof screenNameProp.value === 'string'
                ? screenNameProp.value.slice(0, 100)
                : '',
            accountAgeDays:
              typeof ageProp.value === 'number' ? ageProp.value : 0,
            followersCount:
              typeof followersProp.value === 'number' ? followersProp.value : 0,
            reporterHash:
              typeof hashProp.value === 'string' ? hashProp.value : '',
          };
          if (/^[a-f0-9]{64}$/.test(cleanViewer.reporterHash)) {
            void command({ type: 'viewer.set', viewer: cleanViewer }).catch(
              () => undefined
            );
          }
        } else if (restId === '') {
          lastViewerSeq = ++eventSeq;
          lastViewerUid = undefined;
          controller?.setViewer(undefined);
        }
      } catch {
        // Ignore untrusted MAIN-world event errors
      }
    };
    const processGraphqlEvent = (event: Event, seq: number) => {
      if (!guardContext()) return;
      try {
        const raw = readCustomEventDetail(event);
        if (!isSafePlainDetail(raw)) return;
        if (!controller) {
          buffer.push({ event: event as CustomEvent, seq });
          if (buffer.length > 20) buffer.shift();
          return;
        }
        if (seq >= lastViewerSeq) {
          const viewerProp = readOwnProp(raw, 'viewerUid');
          if (viewerProp.ok) {
            if (
              typeof viewerProp.value === 'string' &&
              /^\d{1,25}$/.test(viewerProp.value)
            ) {
              lastViewerSeq = seq;
              lastViewerUid = viewerProp.value;
              controller.setViewer(viewerProp.value);
            } else if (
              viewerProp.value === undefined ||
              viewerProp.value === ''
            ) {
              lastViewerSeq = seq;
              lastViewerUid = undefined;
              controller.setViewer(undefined);
            }
          }
        }
        let decisions: Record<string, { tweet: ExtractedTweet }> = {};
        let authors: Record<string, { author: ExtractedAuthor }> = {};
        const decisionsProp = readOwnProp(raw, 'decisionsByTweetId');
        if (
          decisionsProp.ok &&
          decisionsProp.value &&
          typeof decisionsProp.value === 'object' &&
          !Array.isArray(decisionsProp.value)
        ) {
          decisions = decisionsProp.value as Record<
            string,
            { tweet: ExtractedTweet }
          >;
        }
        const authorsProp = readOwnProp(raw, 'authorsByScreenName');
        if (
          authorsProp.ok &&
          authorsProp.value &&
          typeof authorsProp.value === 'object' &&
          !Array.isArray(authorsProp.value)
        ) {
          authors = authorsProp.value as Record<
            string,
            { author: ExtractedAuthor }
          >;
        }
        const focalProp = readOwnProp(raw, 'focalTweet');
        const focalTweet =
          focalProp.ok &&
          focalProp.value &&
          typeof focalProp.value === 'object' &&
          !Array.isArray(focalProp.value)
            ? (focalProp.value as ExtractedTweet)
            : undefined;
        try {
          controller.ingest(decisions, authors, focalTweet);
          const freshTopSignals = controller.drainPendingTopSignals();
          if (freshTopSignals.length > 0) {
            queueTopSignalBatch(freshTopSignals);
          }
          for (const entry of Object.values(authors)) {
            if (entry?.author) queueAuthorObservation(entry.author);
          }
        } catch {
          // Never allow untrusted MAIN-world payloads to abort content processing
        }
        const logsProp = readOwnProp(raw, 'interceptedLogs');
        if (logsProp.ok) {
          const safeEntries = sanitizeInterceptedLogs(logsProp.value);
          if (safeEntries.length > 0) {
            void command({
              type: 'logs.append',
              entries: safeEntries,
            }).catch(() => undefined);
          }
        }
      } catch {
        // Ignore untrusted MAIN-world event errors
      }
    };
    const graphql = (event: Event) => {
      processGraphqlEvent(event, ++eventSeq);
    };
    const nativeBlock = (event: Event) => {
      if (!guardContext()) return;
      try {
        const raw = readCustomEventDetail(event);
        if (!isSafePlainDetail(raw)) return;
        const uidProp = readOwnProp(raw, 'targetUid');
        if (
          !uidProp.ok ||
          typeof uidProp.value !== 'string' ||
          !/^\d{1,25}$/.test(uidProp.value)
        ) {
          return;
        }
        const uid = uidProp.value;
        const author = controller?.findAuthor(uid);
        void command({
          type: 'block.start',
          nativeAlreadyDone: true,
          entry: {
            uid,
            screenName: author?.screenName || '',
            name: author?.name,
            addedAt: Date.now(),
          },
          followers: author?.followersCount,
        }).catch(() => undefined);
      } catch {
        // Ignore untrusted MAIN-world event errors
      }
    };

    const parseHealth = (event: Event) => {
      if (!guardContext()) return;
      try {
        const raw = readCustomEventDetail(event);
        if (!isSafePlainDetail(raw)) return;
        const report = sanitizeParseHealthReport(raw);
        if (!report) return;
        const state = getState();
        if (report.status === 'ok' && state.data?.health?.status === 'ok') {
          return;
        }
        void command({ type: 'health.update', report }).catch(() => undefined);
      } catch {
        // Ignore untrusted MAIN-world event errors
      }
    };

    const aboutCaptured = (event: Event) => {
      if (!guardContext()) return;
      try {
        const raw = readCustomEventDetail(event);
        if (!isSafePlainDetail(raw)) return;
        const cloned = cloneSafeMainPayload(raw, 4);
        if (
          !cloned.ok ||
          !cloned.value ||
          typeof cloned.value !== 'object' ||
          Array.isArray(cloned.value)
        ) {
          return;
        }
        const rec = cloned.value as AboutAccountRecord;
        if (
          typeof rec.uid === 'string' &&
          /^\d{1,25}$/.test(rec.uid) &&
          typeof rec.screenName === 'string' &&
          typeof rec.fetchedAt === 'number'
        ) {
          void command({ type: 'aboutAccount.save', record: rec }).catch(
            () => undefined
          );
        }
      } catch {
        // Ignore untrusted MAIN-world event errors
      }
    };

    const queryAboutAccount = async (
      author: ExtractedAuthor
    ): Promise<AboutAccountRecord> => {
      const res = await bridge.request('FETCH_ABOUT_ACCOUNT', {
        targetUid: author.restId,
        screenName: author.screenName,
        accountAgeDays: author.accountAgeDays,
      });
      if (!res.ok || !res.aboutAccount) {
        throw new Error(res.error || 'Unable to query account info');
      }
      await command({
        type: 'aboutAccount.save',
        record: res.aboutAccount,
      }).catch(() => undefined);
      return res.aboutAccount;
    };

    const queryTweetDetail = async (
      focalTweetId: string,
      loadMode: 'auto' | 'manual',
      screenName?: string,
      cursor?: string
    ): Promise<QuickPeekThreadResult> => {
      const res = await bridge.request('FETCH_TWEET_DETAIL', {
        focalTweetId,
        loadMode,
        ...(screenName ? { screenName } : {}),
        ...(cursor ? { cursor } : {}),
      });
      if (!res.ok || !res.quickPeekThread) {
        const err = new Error(res.error || 'Unable to load thread') as Error & {
          code?: string;
        };
        if (res.code) err.code = res.code;
        throw err;
      }
      if (res.quickPeekThread.focalTweet) {
        controller?.upsertTweet(res.quickPeekThread.focalTweet);
      }
      return res.quickPeekThread;
    };

    const performNativeTweetAction = async (
      tweetId: string,
      action: NativeTweetActionKind
    ): Promise<
      | { ok: true; channel: 'dom' | 'api' }
      | { ok: false; code?: string; error: string }
    > => {
      if (controller) {
        const domHandled = await controller
          .tryNativeDomTweetAction(tweetId, action)
          .catch(() => false);
        if (domHandled) {
          return { ok: true, channel: 'dom' };
        }
      }
      const res = await bridge.request('NATIVE_TWEET_ACTION', {
        tweetId,
        tweetAction: action,
      });
      if (!res.ok) {
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Action failed',
        };
      }
      return { ok: true, channel: 'api' };
    };

    const performNativeFollowUser = async (
      targetUid: string,
      follow: boolean
    ): Promise<
      | { ok: true }
      | { ok: false; code?: string; error: string }
    > => {
      const res = await bridge.request('NATIVE_FOLLOW_USER', {
        targetUid,
        follow,
      });
      if (!res.ok) {
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Action failed',
        };
      }
      return { ok: true };
    };

    const triggerNativeReply = (tweetId: string): 'modal' | 'intent' => {
      if (controller?.tryTriggerNativeReplyModal(tweetId)) {
        return 'modal';
      }
      const intentUrl = `https://x.com/intent/post?in_reply_to=${encodeURIComponent(tweetId)}`;
      void command({
        type: 'tabs.openBackground',
        url: intentUrl,
        active: true,
      }).catch(() => {
        window.open(intentUrl, '_blank', 'noopener,noreferrer');
      });
      return 'intent';
    };

    window.addEventListener('KXC_VIEWER_DETECTED', viewer);
    window.addEventListener('KXC_GRAPHQL_PROCESSED', graphql);
    window.addEventListener('KXC_NATIVE_BLOCK_DETECTED', nativeBlock);
    window.addEventListener('KXC_PARSE_HEALTH', parseHealth);
    window.addEventListener('KXC_ABOUT_ACCOUNT_CAPTURED', aboutCaptured);
    window.addEventListener('KXC_INTERCEPTOR_READY', ready);
    ctx.onInvalidated(cleanup);
    // Proactively detect extension reloads so orphaned observers tear down cleanly
    // before X DOM mutations trigger dead chrome.* calls.
    ctx.setInterval(() => {
      guardContext();
    }, 1500);

    if (!document.body)
      await new Promise<void>((resolve) =>
        document.addEventListener('DOMContentLoaded', () => resolve(), {
          once: true,
        })
      );
    if (!guardContext()) return;

    controller = new DomController(uiCss, guardContext);
    if (lastViewerUid) controller.setViewer(lastViewerUid);
    const createdUi = await createShadowRootUi(ctx, {
      name: 'kxc-main-ui',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      css: uiCss,
      onMount(container) {
        const root = createRoot(container);
        root.render(
          React.createElement(ContentApp, {
            controller: controller!,
            onQueryAboutAccount: queryAboutAccount,
            onQueryTweetDetail: queryTweetDetail,
            onNativeTweetAction: performNativeTweetAction,
            onNativeFollowUser: performNativeFollowUser,
            onTriggerNativeReply: triggerNativeReply,
          })
        );
        return root;
      },
      onRemove(root) {
        try {
          root?.unmount();
        } catch {
          // Ignore React unmount errors if host already detached
        }
      },
    });
    if (!guardContext()) {
      try {
        createdUi.remove();
      } catch {
        // Ignore
      }
      return;
    }
    ui = createdUi;
    ui.mount();
    const state = getState();
    if (state.data)
      controller.update(
        state.data.config,
        state.data.snapshot,
        state.data.handleHistory,
        state.data.protectedAnchors
      );
    controller.start();
    buffer
      .splice(0)
      .forEach(({ event, seq }) => processGraphqlEvent(event, seq));
    sync();
    void bridge.request('GET_VIEWER').catch(() => undefined);
  },
});

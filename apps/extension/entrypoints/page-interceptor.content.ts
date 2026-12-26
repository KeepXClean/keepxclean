import { ParseHealthTracker } from '../src/services/parse-health';
import {
  validateConfigSilent,
  validateSnapshotSilent,
} from '../src/services/schema';
import {
  computeAccountAgeDays,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  deriveAccountAgeDaysFromRestId,
  extractAboutAccountFromGraphql,
  extractQuickPeekFocalContextFromGraphql,
  extractQuickPeekThreadFromGraphql,
  getBridgeMessages,
  MAX_PROTECTED_ANCHORS,
  maybeUpsertProtectedAnchor,
  processGraphqlResponsePayload,
  resolveLocale,
  SessionCopypastaTracker,
  SlidingWindowTracker,
  ThreadDuplicateTracker,
  type AccountListEntry,
  type CrowdBlockSnapshot,
  type FilterConfig,
  type ProtectedAnchor,
} from '@keepxclean/shared';

// Default public X Web Client Bearer token (used as fallback if not yet captured from headers)
const DEFAULT_X_BEARER =
  'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';

export default defineContentScript({
  matches: ['*://*.x.com/*', '*://*.twitter.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const FAST_BOOT_CACHE_KEY = '__kxc_fast_boot_cache_v1__';
    let currentConfig: FilterConfig = createDefaultConfig('standard');
    let currentSnapshot: CrowdBlockSnapshot = createDefaultCrowdSnapshot();
    let currentProtectedAnchors: Record<string, ProtectedAnchor> = {};
    const windowTracker = new SlidingWindowTracker();
    const duplicateTracker = new ThreadDuplicateTracker();
    const copypastaTracker = new SessionCopypastaTracker();
    const healthTracker = new ParseHealthTracker({ emitOnFirstHealthy: true });
    let capturedBearerToken = DEFAULT_X_BEARER;
    let capturedAboutAccountQueryId = '';
    let capturedAboutAccountOpName:
      | 'AboutAccountQuery'
      | 'userAboutAccountHoverCardContentQuery' = 'AboutAccountQuery';
    let capturedTweetDetailQueryId = '';
    const capturedOperationQueryIds = new Map<
      string,
      { qid: string; isRelay: boolean }
    >();
    const operationBundleScanAt = new Map<string, number>();
    const nativeWriteActionTimestamps: number[] = [];
    const MAX_NATIVE_WRITE_ACTIONS_PER_MIN = 40;
    const CAPTURED_MUTATION_OPS = new Set([
      'FavoriteTweet',
      'UnfavoriteTweet',
      'likeButtonControlUnfavoriteMutation',
      'CreateBookmark',
      'DeleteBookmark',
      'BookmarkAdd',
      'BookmarkDelete',
      'CreateRetweet',
      'DeleteRetweet',
      'retweetButtonUnretweetMutation',
    ]);
    const RELAY_ONLY_MUTATION_OPS = new Set([
      'likeButtonControlUnfavoriteMutation',
      'BookmarkAdd',
      'BookmarkDelete',
      'retweetButtonUnretweetMutation',
    ]);
    const TWIMG_SCRIPT_URL_RE =
      /^https:\/\/abs\.twimg\.com\/(?:responsive-web|x-web)\/.*\.js(?:\?|$)/i;
    let capturedIsRelayXWeb = false;
    let capturedTweetDetailFeatures: Record<string, boolean> | null = null;
    let capturedTweetDetailFieldToggles: Record<string, boolean> | null = null;
    const capturedLiveFeatures: Record<string, boolean> = {};
    const capturedRelayProvidedVars: Record<string, boolean> = {};
    const extraNullSafeFeatures: Record<string, boolean> = {};
    let bundleTweetDetailSwitches: string[] = [];
    let bundleRelayProvidedVarNames: string[] = [];
    let lastBundleScanAt = 0;
    let lastTweetDetailBundleScanAt = 0;
    const TWEET_DETAIL_CACHE_TTL_MS = 10 * 60_000;
    const MAX_TWEET_DETAIL_CACHE = 50;
    const MAX_AUTO_DETAIL_PER_MIN = 10;
    const MAX_TOTAL_DETAIL_PER_MIN = 24;
    const tweetDetailCache = new Map<
      string,
      { rawBody: unknown; fetchedAt: number }
    >();
    const pendingPreloadWaiters = new Map<
      string,
      Array<(res: { body: unknown | null; httpStatus?: number }) => void>
    >();
    const autoDetailTimestamps: number[] = [];
    const totalDetailTimestamps: number[] = [];
    const knownAuthorsByHandle = new Map<
      string,
      { uid: string; screenName: string; name?: string; avatarUrl?: string }
    >();

    function sanitizeProtectedAnchorsSilent(
      raw: unknown
    ): Record<string, ProtectedAnchor> {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out: Record<string, ProtectedAnchor> = {};
      const keys = Object.keys(raw as Record<string, unknown>);
      const limit = Math.min(keys.length, MAX_PROTECTED_ANCHORS);
      for (let i = 0; i < limit; i++) {
        const uid = keys[i]!;
        if (!/^\d{1,25}$/.test(uid)) continue;
        const item = (raw as Record<string, unknown>)[uid];
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        const sn = rec.screenName;
        const name = rec.name;
        const fl = rec.followersCount;
        if (
          typeof sn !== 'string' ||
          !/^[a-zA-Z0-9_]{1,15}$/.test(sn) ||
          typeof name !== 'string' ||
          typeof fl !== 'number' ||
          !Number.isFinite(fl) ||
          fl < 0
        ) {
          continue;
        }
        out[uid] = {
          uid,
          screenName: sn,
          name: name.slice(0, 200),
          followersCount: fl,
          ...(rec.pinned === true ? { pinned: true } : {}),
          ...(typeof rec.updatedAt === 'number' &&
          Number.isFinite(rec.updatedAt)
            ? { updatedAt: rec.updatedAt }
            : {}),
          ...(typeof rec.avatarDhash === 'string' &&
          /^[0-9a-f]{16}$/i.test(rec.avatarDhash)
            ? { avatarDhash: rec.avatarDhash.toLowerCase() }
            : {}),
        };
      }
      return out;
    }

    function compactFastBootConfig(config: FilterConfig): FilterConfig {
      const compactAccountMap = (
        map: Record<string, AccountListEntry>
      ): Record<string, AccountListEntry> => {
        const out: Record<string, AccountListEntry> = {};
        for (const [uid, entry] of Object.entries(map)) {
          out[uid] = {
            uid,
            screenName: '',
            addedAt: 0,
            ...(entry.expiresAt !== undefined
              ? { expiresAt: entry.expiresAt }
              : {}),
          };
        }
        return out;
      };
      const clone: FilterConfig = {
        ...config,
        whitelistUids: compactAccountMap(config.whitelistUids),
        localBlocklistUids: compactAccountMap(config.localBlocklistUids),
        ...(Array.isArray(config.installedPacks)
          ? {
              installedPacks: config.installedPacks.map((pack) => {
                const { accountTags: _omitTags, ...restPack } = pack;
                return restPack;
              }),
            }
          : {}),
      };
      delete clone.accountNotes;
      delete clone.customApiBaseUrl;
      return clone;
    }

    // 0. Synchronously hydrate from localStorage fast-boot cache so even 0ms initial XHRs use user's exact rules
    try {
      const rawCache = window.localStorage.getItem(FAST_BOOT_CACHE_KEY);
      if (rawCache) {
        const parsedCache = JSON.parse(rawCache);
        if (parsedCache?.config)
          currentConfig = validateConfigSilent(parsedCache.config);
        if (parsedCache?.crowdSnapshot) {
          currentSnapshot = validateSnapshotSilent(parsedCache.crowdSnapshot);
        }
        if (parsedCache?.protectedAnchors) {
          currentProtectedAnchors = sanitizeProtectedAnchorsSilent(
            parsedCache.protectedAnchors
          );
        }
      }
    } catch {
      // Ignore storage access errors
    }

    function getCsrfToken(): string {
      try {
        const match = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : '';
      } catch {
        return '';
      }
    }

    function readAccountId(raw: unknown): string {
      if (typeof raw === 'string' && /^\d{1,25}$/.test(raw)) return raw;
      if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0) {
        return String(raw);
      }
      // Preserve invalid rows for the import preview's rejected-record count.
      return '';
    }

    function getTwidUid(): string {
      try {
        const match = document.cookie.match(/(?:^|;\s*)twid=([^;]+)/);
        if (!match) return '';
        const decoded = decodeURIComponent(match[1]);
        const uidMatch = decoded.match(/u=(\d+)/);
        return uidMatch ? uidMatch[1] : '';
      } catch {
        return '';
      }
    }

    async function sha256Hex(input: string): Promise<string> {
      const data = new TextEncoder().encode(input);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }

    let lastTwidUid = getTwidUid();
    let currentViewerUid = lastTwidUid;

    function applyViewerUidChange(nextUid: string): boolean {
      const normalized = /^\d{1,25}$/.test(nextUid) ? nextUid : '';
      if (normalized === currentViewerUid) return false;
      const hadPreviousViewer = currentViewerUid !== '';
      currentViewerUid = normalized;
      duplicateTracker.clear();
      copypastaTracker.clear();
      if (hadPreviousViewer) {
        windowTracker.clear();
      }
      if (!normalized && hadPreviousViewer) {
        window.dispatchEvent(
          new CustomEvent('KXC_VIEWER_DETECTED', {
            detail: { restId: '' },
          })
        );
      }
      return true;
    }

    // Attempt to detect current logged-in viewer profile from cookie / Viewer response
    async function emitViewerFromUid(
      restId: string,
      screenName = '',
      accountAgeDays = 0,
      followersCount = 0
    ) {
      if (!restId) return;
      applyViewerUidChange(restId);
      const resolvedAgeDays =
        accountAgeDays > 0
          ? accountAgeDays
          : (deriveAccountAgeDaysFromRestId(restId) ?? 0);
      const reporterHash = await sha256Hex(`kxc_v1_${restId}`);
      window.dispatchEvent(
        new CustomEvent('KXC_VIEWER_DETECTED', {
          detail: {
            restId,
            screenName,
            accountAgeDays: resolvedAgeDays,
            followersCount,
            reporterHash,
          },
        })
      );
    }

    function syncViewerFromCookie(): void {
      const cookieUid = getTwidUid();
      if (cookieUid) {
        const changed = applyViewerUidChange(cookieUid);
        lastTwidUid = cookieUid;
        if (changed) void emitViewerFromUid(cookieUid);
      } else if (lastTwidUid) {
        lastTwidUid = '';
        applyViewerUidChange('');
      }
    }

    if (lastTwidUid) {
      void emitViewerFromUid(lastTwidUid);
    }

    function fnv1aMapDigest(
      entries: Array<[string, string | number | undefined]>
    ): string {
      entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      let hash = 0x811c9dc5;
      for (let i = 0; i < entries.length; i++) {
        const str = `${entries[i]![0]}:${entries[i]![1] ?? ''};`;
        for (let j = 0; j < str.length; j++) {
          hash ^= str.charCodeAt(j);
          hash = Math.imul(hash, 0x01000193);
        }
      }
      return `${entries.length}:${(hash >>> 0).toString(16)}`;
    }

    function duplicateStateFingerprint(
      config: FilterConfig,
      snapshot: CrowdBlockSnapshot,
      viewerUid = '',
      anchors: Record<string, ProtectedAnchor> = {}
    ): string {
      return JSON.stringify({
        enabled: config.enabled,
        exemptFollowing: config.exemptFollowing,
        exemptFollowers: config.exemptFollowers,
        viewerUid,
        whitelistDigest: fnv1aMapDigest(
          Object.keys(config.whitelistUids).map((u) => [u, 1])
        ),
        blocklistDigest: fnv1aMapDigest(
          Object.entries(config.localBlocklistUids).map(([u, e]) => [
            u,
            e.expiresAt ?? 0,
          ])
        ),
        anchorsDigest: fnv1aMapDigest(
          Object.entries(anchors).map(([u, a]) => [
            u,
            `${a.screenName}:${a.avatarDhash ?? ''}`,
          ])
        ),
        sceneModes: config.sceneModes,
        enableCloudKeywords: config.enableCloudKeywords,
        enabledCloudLangGroups: config.enabledCloudLangGroups,
        disabledCloudKeywordIds: config.disabledCloudKeywordIds,
        cloudKeywordExcludeWords: config.cloudKeywordExcludeWords,
        rules: config.rules,
        installedPacks: config.installedPacks,
        snapshotCountsDigest: fnv1aMapDigest(
          Object.entries(snapshot.counts).map(([u, c]) => [
            u,
            `${c.c}:${c.p ? 1 : 0}:${c.imp?.u ?? ''}`,
          ])
        ),
        snapshotCloudKeywords: snapshot.cloudKeywords,
      });
    }

    let lastDuplicateStateFp = duplicateStateFingerprint(
      currentConfig,
      currentSnapshot,
      currentViewerUid,
      currentProtectedAnchors
    );

    let hasSyncedState = false;
    const pendingSsrReplayFragments: string[] = [];

    // Listen for config & crowd snapshot updates from ISOLATED content script
    window.addEventListener('KXC_SYNC_STATE', ((e: CustomEvent) => {
      let nextConfig = currentConfig;
      let nextSnapshot = currentSnapshot;
      let nextAnchors = currentProtectedAnchors;
      try {
        if (e.detail?.config)
          nextConfig = validateConfigSilent(e.detail.config);
        if (e.detail?.crowdSnapshot)
          nextSnapshot = validateSnapshotSilent(e.detail.crowdSnapshot);
        if (e.detail?.protectedAnchors !== undefined)
          nextAnchors = sanitizeProtectedAnchorsSilent(
            e.detail.protectedAnchors
          );
      } catch {
        return;
      }
      const isFirstSync = !hasSyncedState;
      hasSyncedState = true;
      currentConfig = nextConfig;
      currentSnapshot = nextSnapshot;
      currentProtectedAnchors = nextAnchors;
      syncViewerFromCookie();
      const nextFp = duplicateStateFingerprint(
        currentConfig,
        currentSnapshot,
        currentViewerUid,
        currentProtectedAnchors
      );
      if (nextFp !== lastDuplicateStateFp) {
        lastDuplicateStateFp = nextFp;
        duplicateTracker.clear();
        copypastaTracker.clear();
      }
      try {
        window.localStorage.setItem(
          FAST_BOOT_CACHE_KEY,
          JSON.stringify({
            config: compactFastBootConfig(currentConfig),
            crowdSnapshot: currentSnapshot,
            protectedAnchors: currentProtectedAnchors,
          })
        );
      } catch {
        // Ignore quota errors
      }
      if (isFirstSync && pendingSsrReplayFragments.length > 0) {
        const queued = pendingSsrReplayFragments.splice(0);
        for (const fragment of queued) {
          transformGraphqlJsonText(fragment, 'SSR_RELAY', undefined, {
            recordInWindow: true,
            suppressLogs: false,
          });
        }
      }
    }) as EventListener);

    // Notify ISOLATED script that MAIN world interceptor is ready for state sync
    window.dispatchEvent(new CustomEvent('KXC_INTERCEPTOR_READY'));

    function isTargetGraphqlUrl(url: string): boolean {
      return url.includes('/graphql/') || /\/graphql(?:[?#]|$)/.test(url);
    }

    function inspectViewerPayload(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      payload: any
    ) {
      const viewerNode = payload?.data?.viewer_v2 ?? payload?.data?.viewer;
      const viewerResult =
        viewerNode?.user_results?.result ?? viewerNode?.user_result?.result;
      if (!viewerResult) {
        if (
          payload?.data &&
          typeof payload.data === 'object' &&
          ('viewer' in payload.data || 'viewer_v2' in payload.data) &&
          !getTwidUid()
        ) {
          applyViewerUidChange('');
        }
        return;
      }
      const legacy = viewerResult.legacy ?? {};
      const core = viewerResult.core ?? {};
      const relCounts = viewerResult.relationship_counts ?? {};
      const restId = readAccountId(viewerResult.rest_id ?? legacy.id_str);
      const screenName = String(core.screen_name ?? legacy.screen_name ?? '');
      const createdAt = String(core.created_at ?? legacy.created_at ?? '');
      const createdAtMs =
        typeof core.created_at_ms === 'number' ? core.created_at_ms : undefined;
      const ageDays = computeAccountAgeDays(
        createdAt,
        Date.now(),
        createdAtMs,
        restId
      );
      const followers = Number(
        relCounts.followers ?? legacy.followers_count ?? 0
      );
      if (/^\d{1,25}$/.test(restId)) {
        applyViewerUidChange(restId);
        void emitViewerFromUid(restId, screenName, ageDays, followers);
      }
    }

    // Scan inline SSR Relay ($R / TanStack Start) script tags before they call document.currentScript.remove()
    const scannedScripts = new WeakSet<Element>();
    const seenSsrFragmentFingerprints = new Set<string>();

    function extractSsrRelayFragmentsFromScript(script: Element): string[] {
      if (scannedScripts.has(script)) return [];
      const txt = script.textContent ?? '';
      if (
        !txt.includes('Result.Ok') ||
        (!txt.includes('\\"data\\"') && !txt.includes('"data"'))
      ) {
        return [];
      }
      scannedScripts.add(script);
      capturedIsRelayXWeb = true;

      // Capture Relay providedVariables hints embedded in SSR key:"<queryId>{...}"
      const pvRe = /\\?"(__relay_internal__pv__[a-zA-Z0-9_]+)\\?"\s*:\s*(true|false)/g;
      let pvMatch: RegExpExecArray | null;
      while ((pvMatch = pvRe.exec(txt)) !== null) {
        if (pvMatch[1]) {
          capturedRelayProvidedVars[pvMatch[1]] = pvMatch[2] === 'true';
        }
      }

      const fragments: string[] = [];
      const regex = /value:("(?:\\.|[^"\\])*")/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(txt)) !== null) {
        try {
          const innerJsonStr = JSON.parse(match[1]) as string;
          if (
            typeof innerJsonStr === 'string' &&
            innerJsonStr.startsWith('{')
          ) {
            const fp = `${innerJsonStr.length}:${innerJsonStr.slice(0, 120)}:${innerJsonStr.slice(-60)}`;
            if (!seenSsrFragmentFingerprints.has(fp)) {
              seenSsrFragmentFingerprints.add(fp);
              if (seenSsrFragmentFingerprints.size > 120) {
                seenSsrFragmentFingerprints.delete(
                  seenSsrFragmentFingerprints.values().next().value!
                );
              }
              fragments.push(innerJsonStr);
            }
          }
        } catch {
          // Ignore malformed script fragment
        }
      }
      return fragments;
    }

    function dispatchSsrFragments(fragments: string[]): void {
      if (fragments.length === 0) return;
      fragments.sort(
        (a, b) =>
          (b.includes('"viewer"') || b.includes('"viewer_v2"') ? 1 : 0) -
          (a.includes('"viewer"') || a.includes('"viewer_v2"') ? 1 : 0)
      );
      for (const fragment of fragments) {
        if (!hasSyncedState) {
          if (pendingSsrReplayFragments.length < 24) {
            pendingSsrReplayFragments.push(fragment);
          }
          // Pre-sync pass: hydrate decisions/authors for 0ms rendering without
          // mutating session trackers or emitting premature/dropped logs;
          // the single authoritative pass runs once on first KXC_SYNC_STATE.
          transformGraphqlJsonText(fragment, 'SSR_RELAY', undefined, {
            recordInWindow: false,
            suppressLogs: true,
          });
        } else {
          transformGraphqlJsonText(fragment, 'SSR_RELAY');
        }
      }
    }

    function scanSsrRelayScripts() {
      const scripts = document.querySelectorAll('script:not([src])');
      const fragments: string[] = [];
      scripts.forEach((script) => {
        fragments.push(...extractSsrRelayFragmentsFromScript(script));
      });
      dispatchSsrFragments(fragments);
    }

    // Observe streaming SSR <script> elements in real time because TanStack Start removes
    // them via `document.currentScript.remove()` immediately after execution (before DOMContentLoaded).
    let ssrScriptObserver: MutationObserver | undefined;
    const stopSsrObserver = () => {
      ssrScriptObserver?.disconnect();
      ssrScriptObserver = undefined;
    };
    if (
      typeof MutationObserver !== 'undefined' &&
      document &&
      document.readyState !== 'complete'
    ) {
      ssrScriptObserver = new MutationObserver((records) => {
        const fragments: string[] = [];
        for (const rec of records) {
          const checkNode = (node: Node) => {
            if (
              node.nodeType === 1 &&
              (node as Element).tagName === 'SCRIPT' &&
              !(node as Element).hasAttribute('src')
            ) {
              fragments.push(
                ...extractSsrRelayFragmentsFromScript(node as Element)
              );
            }
          };
          rec.addedNodes.forEach(checkNode);
          rec.removedNodes.forEach(checkNode);
        }
        dispatchSsrFragments(fragments);
      });
      ssrScriptObserver.observe(document, { childList: true, subtree: true });
      setTimeout(stopSsrObserver, 15_000);
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scanSsrRelayScripts, {
        once: true,
      });
      window.addEventListener(
        'load',
        () => {
          scanSsrRelayScripts();
          stopSsrObserver();
        },
        { once: true }
      );
    } else {
      scanSsrRelayScripts();
    }

    function captureGraphqlRequestHints(url: string): void {
      try {
        if (!url.includes('/graphql/')) return;
        const fullUrl = url.startsWith('http')
          ? new URL(url)
          : new URL(url, window.location.origin);
        if (/^api\.(?:x|twitter)\.com$/i.test(fullUrl.hostname)) {
          capturedIsRelayXWeb = true;
        }
        const rawVars = fullUrl.searchParams.get('variables');
        if (rawVars && rawVars.length <= 16_384) {
          const parsedVars = JSON.parse(rawVars);
          if (
            parsedVars &&
            typeof parsedVars === 'object' &&
            !Array.isArray(parsedVars)
          ) {
            for (const [vk, vv] of Object.entries(parsedVars)) {
              if (
                vk.startsWith('__relay_internal__pv__') &&
                typeof vv === 'boolean'
              ) {
                capturedRelayProvidedVars[vk] = vv;
                capturedIsRelayXWeb = true;
              }
            }
          }
        }
        const rawFeatures = fullUrl.searchParams.get('features');
        if (rawFeatures && rawFeatures.length <= 16_384) {
          const parsedFeat = JSON.parse(rawFeatures);
          if (
            parsedFeat &&
            typeof parsedFeat === 'object' &&
            !Array.isArray(parsedFeat)
          ) {
            for (const [fk, fv] of Object.entries(parsedFeat)) {
              if (
                typeof fv === 'boolean' &&
                fk !== '__proto__' &&
                fk !== 'constructor' &&
                fk !== 'prototype'
              ) {
                capturedLiveFeatures[fk] = fv;
              }
            }
          }
        }
        const genericOpMatch = fullUrl.pathname.match(
          /\/graphql\/([a-zA-Z0-9_-]{10,64})\/([A-Za-z0-9_]{3,64})\b/
        );
        if (
          genericOpMatch?.[1] &&
          genericOpMatch[2] &&
          CAPTURED_MUTATION_OPS.has(genericOpMatch[2])
        ) {
          const opName = genericOpMatch[2];
          capturedOperationQueryIds.set(opName, {
            qid: genericOpMatch[1],
            isRelay:
              RELAY_ONLY_MUTATION_OPS.has(opName) ||
              /^api\.(?:x|twitter)\.com$/i.test(fullUrl.hostname),
          });
        }
        const tdMatch = fullUrl.pathname.match(
          /\/graphql\/([a-zA-Z0-9_-]{10,64})\/TweetDetail\b/i
        );
        if (tdMatch?.[1]) {
          capturedTweetDetailQueryId = tdMatch[1];
          if (rawFeatures && rawFeatures.length <= 16_384) {
            const parsedTdFeat = JSON.parse(rawFeatures);
            if (
              parsedTdFeat &&
              typeof parsedTdFeat === 'object' &&
              !Array.isArray(parsedTdFeat)
            ) {
              const cleanFeat: Record<string, boolean> = {};
              for (const [fk, fv] of Object.entries(parsedTdFeat)) {
                if (typeof fv === 'boolean') cleanFeat[fk] = fv;
              }
              capturedTweetDetailFeatures = cleanFeat;
            }
          }
          const rawToggles = fullUrl.searchParams.get('fieldToggles');
          if (rawToggles && rawToggles.length <= 4096) {
            const parsedTog = JSON.parse(rawToggles);
            if (
              parsedTog &&
              typeof parsedTog === 'object' &&
              !Array.isArray(parsedTog)
            ) {
              const cleanTog: Record<string, boolean> = {};
              for (const [tk, tv] of Object.entries(parsedTog)) {
                if (typeof tv === 'boolean') cleanTog[tk] = tv;
              }
              capturedTweetDetailFieldToggles = cleanTog;
            }
          }
        }
      } catch {
        // Ignore URL hint parse errors
      }
    }

    function cacheTweetDetailPayload(focalId: string, body: unknown): void {
      if (!/^\d{1,30}$/.test(focalId) || !body || typeof body !== 'object') {
        return;
      }
      let safeCopy: unknown = body;
      try {
        safeCopy = structuredClone(body);
      } catch {
        // Fallback to raw reference if non-cloneable
      }
      if (tweetDetailCache.has(focalId)) {
        tweetDetailCache.delete(focalId);
      }
      tweetDetailCache.set(focalId, {
        rawBody: safeCopy,
        fetchedAt: Date.now(),
      });
      while (tweetDetailCache.size > MAX_TWEET_DETAIL_CACHE) {
        const oldest = tweetDetailCache.keys().next().value;
        if (oldest === undefined) break;
        tweetDetailCache.delete(oldest);
      }
      const waiters = pendingPreloadWaiters.get(focalId);
      if (waiters?.length) {
        pendingPreloadWaiters.delete(focalId);
        for (const fn of waiters) {
          try {
            fn({ body: safeCopy, httpStatus: 200 });
          } catch {
            // Ignore waiter callback errors
          }
        }
      }
    }

    function notifyPreloadWaitersFailure(
      focalId: string,
      httpStatus?: number
    ): void {
      const waiters = pendingPreloadWaiters.get(focalId);
      if (!waiters?.length) return;
      pendingPreloadWaiters.delete(focalId);
      for (const fn of waiters) {
        try {
          fn({ body: null, httpStatus });
        } catch {
          // Ignore waiter callback errors
        }
      }
    }

    function extractFocalIdFromTweetDetailUrl(url: string): string | undefined {
      if (!/\/graphql\/[a-zA-Z0-9_-]{10,64}\/TweetDetail\b/i.test(url)) {
        return undefined;
      }
      const decodedUrl = url
        .replace(/%22/gi, '"')
        .replace(/%3a/gi, ':')
        .replace(/%20/g, ' ');
      return (
        decodedUrl.match(
          /(?:focalTweetId|focal_tweet_id)"[\s+]*:[\s+]*"(\d+)/i
        )?.[1] ?? undefined
      );
    }

    function transformGraphqlJsonText(
      rawText: string,
      url: string,
      httpStatus?: number,
      opts?: { recordInWindow?: boolean; suppressLogs?: boolean }
    ): string {
      const suppressLogs = opts?.suppressLogs === true;
      const recordInWindow = opts?.recordInWindow !== false;
      const passiveTdFocal = extractFocalIdFromTweetDetailUrl(url);
      if (
        passiveTdFocal &&
        httpStatus !== undefined &&
        (httpStatus < 200 || httpStatus >= 300)
      ) {
        notifyPreloadWaitersFailure(passiveTdFocal, httpStatus);
      }
      if (!rawText) return rawText;
      try {
        syncViewerFromCookie();
        captureGraphqlRequestHints(url);
        const parsed = JSON.parse(rawText);
        if (
          url.includes('/Viewer') ||
          url.includes('/viewerQuery') ||
          parsed?.data?.viewer ||
          parsed?.data?.viewer_v2
        ) {
          inspectViewerPayload(parsed);
        }

        if (
          passiveTdFocal &&
          (httpStatus === undefined || (httpStatus >= 200 && httpStatus < 300))
        ) {
          const hadPreloadWaiter = pendingPreloadWaiters.has(passiveTdFocal);
          cacheTweetDetailPayload(passiveTdFocal, parsed);
          if (hadPreloadWaiter) {
            return rawText;
          }
        }

        const aboutMatch = url.match(
          /\/graphql\/([a-zA-Z0-9_-]{10,64})\/(AboutAccountQuery|userAboutAccountHoverCardContentQuery)\b/i
        );
        if (aboutMatch?.[1]) {
          capturedAboutAccountQueryId = aboutMatch[1];
          capturedAboutAccountOpName =
            aboutMatch[2]?.toLowerCase() ===
            'useraboutaccounthovercardcontentquery'
              ? 'userAboutAccountHoverCardContentQuery'
              : 'AboutAccountQuery';
          const passiveAbout = extractAboutAccountFromGraphql(parsed);
          if (passiveAbout) {
            window.dispatchEvent(
              new CustomEvent('KXC_ABOUT_ACCOUNT_CAPTURED', {
                detail: passiveAbout,
              })
            );
          }
        }

        const activeViewerUid = currentViewerUid || undefined;
        const anchorList = Object.values(currentProtectedAnchors);
        const processed = processGraphqlResponsePayload(
          parsed,
          url,
          window.location.pathname,
          currentConfig,
          currentSnapshot,
          windowTracker,
          duplicateTracker,
          {
            ...(activeViewerUid ? { viewerUid: activeViewerUid } : {}),
            ...(anchorList.length > 0 ? { protectedAnchors: anchorList } : {}),
            copypastaTracker,
            recordInWindow,
          }
        );

        const healthReport = healthTracker.observe({
          url,
          rawText,
          parsed,
          extractedTweetCount: processed.extractedTweetCount,
          httpStatus,
        });
        if (healthReport) {
          window.dispatchEvent(
            new CustomEvent('KXC_PARSE_HEALTH', {
              detail: healthReport,
            })
          );
        }

        const ownAuthor = Object.values(processed.authorsByScreenName).find(
          ({ author }) =>
            currentViewerUid !== '' && author.restId === currentViewerUid
        )?.author;
        if (ownAuthor)
          void emitViewerFromUid(
            ownAuthor.restId,
            ownAuthor.screenName,
            ownAuthor.accountAgeDays,
            ownAuthor.followersCount
          );

        const hasDecisions =
          Object.keys(processed.decisionsByTweetId).length > 0;
        const hasAuthors =
          Object.keys(processed.authorsByScreenName).length > 0;

        if (hasAuthors) {
          const nowMs = Date.now();
          for (const { author } of Object.values(
            processed.authorsByScreenName
          )) {
            if (author?.restId && author?.screenName) {
              knownAuthorsByHandle.set(author.screenName.toLowerCase(), {
                uid: author.restId,
                screenName: author.screenName,
                name: author.name || undefined,
                avatarUrl: author.avatarUrl,
              });
              maybeUpsertProtectedAnchor(
                currentProtectedAnchors,
                author,
                Boolean(currentConfig.whitelistUids[author.restId]),
                nowMs
              );
            }
          }
          while (knownAuthorsByHandle.size > 3000) {
            knownAuthorsByHandle.delete(
              knownAuthorsByHandle.keys().next().value!
            );
          }
        }

        const emittedLogs = suppressLogs ? [] : processed.interceptedLogs;
        if (
          emittedLogs.length > 0 ||
          hasDecisions ||
          hasAuthors ||
          Boolean(processed.focalTweet)
        ) {
          window.dispatchEvent(
            new CustomEvent('KXC_GRAPHQL_PROCESSED', {
              detail: {
                interceptedLogs: emittedLogs,
                decisionsByTweetId: processed.decisionsByTweetId,
                authorsByScreenName: processed.authorsByScreenName,
                ...(processed.focalTweet
                  ? { focalTweet: processed.focalTweet }
                  : {}),
                viewerUid: activeViewerUid,
              },
            })
          );
        }

        if (processed.modified) {
          return JSON.stringify(parsed);
        }
        return rawText;
      } catch {
        return rawText;
      }
    }

    // 1. Hook XMLHttpRequest (Primary transport used by X Web Client)
    const BaseXHR = window.XMLHttpRequest;

    interface XhrRequestState {
      url: string;
      method: string;
      cachedText: string | null;
      hasCachedJson: boolean;
      cachedJson: unknown;
    }

    const xhrStates = new WeakMap<XMLHttpRequest, XhrRequestState>();

    function getPatchedGraphqlText(
      xhr: XMLHttpRequest,
      state: XhrRequestState,
      rawResponse: unknown
    ): string | null {
      if (state.cachedText !== null) return state.cachedText;
      let originalText: string | null = null;
      if (xhr.responseType === '' || xhr.responseType === 'text') {
        if (typeof rawResponse === 'string') {
          originalText = rawResponse;
        }
      } else if (xhr.responseType === 'json') {
        if (rawResponse !== null && typeof rawResponse === 'object') {
          try {
            originalText = JSON.stringify(rawResponse);
          } catch {
            return null;
          }
        }
      }
      if (originalText === null) return null;
      state.cachedText = transformGraphqlJsonText(
        originalText,
        state.url,
        xhr.status
      );
      return state.cachedText;
    }

    window.XMLHttpRequest = class KeepXCleanXHR extends BaseXHR {
      open(method: string, url: string | URL): void;
      open(
        method: string,
        url: string | URL,
        async: boolean,
        username?: string | null,
        password?: string | null
      ): void;
      open(
        method: string,
        url: string | URL,
        ...rest: [
          async?: boolean,
          username?: string | null,
          password?: string | null,
        ]
      ): void {
        xhrStates.set(this, {
          url: String(url),
          method,
          cachedText: null,
          hasCachedJson: false,
          cachedJson: null,
        });
        Reflect.apply(super.open, this, [method, url, ...rest]);
      }

      setRequestHeader(header: string, value: string): void {
        if (
          header.toLowerCase() === 'authorization' &&
          value.startsWith('Bearer ')
        ) {
          capturedBearerToken = value;
        }
        super.setRequestHeader(header, value);
      }

      send(body?: Document | XMLHttpRequestBodyInit | null): void {
        const url = xhrStates.get(this)?.url ?? '';
        const isInternal = Boolean(
          (this as XMLHttpRequest & { _kxcInternal?: boolean })._kxcInternal
        );

        // Detect native X Block action initiated by the user
        if (
          !isInternal &&
          url.includes('/blocks/create.json') &&
          typeof body === 'string'
        ) {
          const params = new URLSearchParams(body);
          const blockedUserId = params.get('user_id');
          if (blockedUserId) {
            this.addEventListener(
              'load',
              () => {
                if (this.status < 200 || this.status >= 300) return;
                let response;
                try {
                  response =
                    this.responseType === 'json'
                      ? this.response
                      : JSON.parse(this.responseText);
                } catch {
                  return;
                }
                if (
                  readAccountId(response?.id_str ?? response?.id) ===
                    blockedUserId &&
                  response?.blocking === true &&
                  !response?.errors?.length
                )
                  window.dispatchEvent(
                    new CustomEvent('KXC_NATIVE_BLOCK_DETECTED', {
                      detail: { targetUid: blockedUserId },
                    })
                  );
              },
              { once: true }
            );
          }
        }

        super.send(body);
      }

      get response(): unknown {
        const state = xhrStates.get(this);
        if (
          this.readyState !== 4 ||
          !state ||
          !isTargetGraphqlUrl(state.url)
        ) {
          return super.response;
        }
        const responseType = this.responseType;
        if (responseType === '' || responseType === 'text') {
          if (state.cachedText !== null) {
            return state.cachedText;
          }
          const rawResponse = super.response;
          return getPatchedGraphqlText(this, state, rawResponse) ?? rawResponse;
        }
        if (responseType === 'json') {
          if (state.hasCachedJson) {
            return state.cachedJson;
          }
          if (state.cachedText !== null) {
            try {
              state.cachedJson = JSON.parse(state.cachedText);
              state.hasCachedJson = true;
              return state.cachedJson;
            } catch {
              return super.response;
            }
          }
          const rawResponse = super.response;
          const patched = getPatchedGraphqlText(this, state, rawResponse);
          if (patched === null) {
            return rawResponse;
          }
          try {
            state.cachedJson = JSON.parse(patched);
            state.hasCachedJson = true;
            return state.cachedJson;
          } catch {
            return rawResponse;
          }
        }
        return super.response;
      }

      get responseText(): string {
        const state = xhrStates.get(this);
        if (
          this.readyState !== 4 ||
          !state ||
          !isTargetGraphqlUrl(state.url) ||
          (this.responseType !== '' && this.responseType !== 'text')
        ) {
          return super.responseText;
        }
        if (state.cachedText !== null) {
          return state.cachedText;
        }
        const rawResponse = super.response;
        const patched = getPatchedGraphqlText(this, state, rawResponse);
        return patched ?? (typeof rawResponse === 'string' ? rawResponse : '');
      }
    };

    // 2. Hook window.fetch (Fallback transport for newer X modules)
    const origFetch = window.fetch;
    window.fetch = async function (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      try {
        const rawHdrs =
          init?.headers ??
          (typeof Request !== 'undefined' && input instanceof Request
            ? input.headers
            : undefined);
        if (rawHdrs) {
          const h = new Headers(rawHdrs);
          const auth = h.get('authorization');
          if (auth && auth.startsWith('Bearer ')) {
            capturedBearerToken = auth;
          }
        }
        captureGraphqlRequestHints(url);
      } catch {
        // Ignore header inspection errors
      }

      const response = await origFetch.call(window, input, init);
      if (
        url.includes('/blocks/create.json') &&
        response.ok &&
        (typeof init?.body === 'string' || init?.body instanceof URLSearchParams)
      ) {
        try {
          const params =
            init.body instanceof URLSearchParams
              ? init.body
              : new URLSearchParams(init.body);
          const blockedUserId = params.get('user_id');
          if (blockedUserId) {
            void response
              .clone()
              .json()
              .then((body) => {
                if (
                  readAccountId(body?.id_str ?? body?.id) === blockedUserId &&
                  body?.blocking === true &&
                  !body?.errors?.length
                ) {
                  window.dispatchEvent(
                    new CustomEvent('KXC_NATIVE_BLOCK_DETECTED', {
                      detail: { targetUid: blockedUserId },
                    })
                  );
                }
              })
              .catch(() => undefined);
          }
        } catch {
          // Ignore native block inspection errors
        }
      }
      if (!isTargetGraphqlUrl(url)) {
        return response;
      }

      try {
        const cloned = response.clone();
        const rawText = await cloned.text();
        const modifiedText = transformGraphqlJsonText(
          rawText,
          url,
          response.status
        );
        if (modifiedText === rawText) {
          return response;
        }
        const headers = new Headers(response.headers);
        headers.delete('content-encoding');
        headers.delete('content-length');
        const modifiedResponse = new Response(modifiedText, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
        Object.defineProperties(modifiedResponse, {
          ok: { value: response.ok, configurable: true },
          redirected: { value: response.redirected, configurable: true },
          type: { value: response.type, configurable: true },
          url: { value: response.url, configurable: true },
        });
        return modifiedResponse;
      } catch {
        return response;
      }
    };

    function collectAllTwimgScriptUrls(): string[] {
      const urls = new Set<string>();
      const accept = (raw: string) => {
        if (!raw) return;
        try {
          const full = raw.startsWith('http')
            ? raw
            : new URL(raw, window.location.origin).toString();
          if (TWIMG_SCRIPT_URL_RE.test(full)) {
            urls.add(full);
          }
        } catch {
          // Ignore malformed script URLs
        }
      };
      for (const s of Array.from(document.querySelectorAll('script[src]'))) {
        accept(s.getAttribute('src') ?? '');
      }
      for (const l of Array.from(
        document.querySelectorAll('link[rel="modulepreload"], link[as="script"]')
      )) {
        accept(l.getAttribute('href') ?? '');
      }
      try {
        for (const pe of performance.getEntriesByType('resource')) {
          if (typeof pe?.name === 'string') accept(pe.name);
        }
      } catch {
        // Ignore performance API errors
      }
      return [...urls];
    }

    async function resolveGraphqlOperationQueryId(
      opNames: readonly string[],
      signal: AbortSignal
    ): Promise<{ qid: string; opName: string; isRelay: boolean } | null> {
      for (const opName of opNames) {
        const cached = capturedOperationQueryIds.get(opName);
        if (cached) return { ...cached, opName };
      }
      const scanKey = opNames.join('|');
      const now = Date.now();
      const lastScan = operationBundleScanAt.get(scanKey) ?? 0;
      if (now - lastScan < 15_000) return null;
      operationBundleScanAt.set(scanKey, now);

      const patterns = opNames.map((opName) => {
        const escaped = opName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return {
          opName,
          reA: new RegExp(
            `queryId\\s*:\\s*["'\`]([a-zA-Z0-9_-]{10,64})["'\`]\\s*,\\s*operationName\\s*:\\s*["'\`]${escaped}["'\`]`
          ),
          reB: new RegExp(
            `operationName\\s*:\\s*["'\`]${escaped}["'\`][^}]{0,140}?queryId\\s*:\\s*["'\`]([a-zA-Z0-9_-]{10,64})["'\`]`
          ),
          reC: new RegExp(
            `params\\s*:\\s*\\{id\\s*:\\s*["'\`]([a-zA-Z0-9_-]{10,64})["'\`]\\s*,\\s*metadata\\s*:\\s*\\{[^}]*\\}\\s*,\\s*name\\s*:\\s*["'\`]${escaped}["'\`]`
          ),
        };
      });

      try {
        const scriptSrcs = collectAllTwimgScriptUrls()
          .sort((a, b) => {
            const score = (u: string) =>
              /api\.|endpoints|main\.|entry-client/i.test(u) ? 0 : 1;
            return score(a) - score(b);
          })
          .slice(0, 24);
        for (const src of scriptSrcs) {
          const resp = await origFetch.call(window, src, {
            method: 'GET',
            credentials: 'omit',
            cache: 'force-cache',
            signal,
          });
          if (!resp.ok) continue;
          const jsText = await resp.text();
          for (const pat of patterns) {
            if (!jsText.includes(pat.opName)) continue;
            const relayMatch = jsText.match(pat.reC);
            if (relayMatch?.[1]) {
              const entry = { qid: relayMatch[1], isRelay: true };
              capturedOperationQueryIds.set(pat.opName, entry);
              capturedIsRelayXWeb = true;
              return { ...entry, opName: pat.opName };
            }
            const legacyMatch = jsText.match(pat.reA) ?? jsText.match(pat.reB);
            if (legacyMatch?.[1]) {
              const entry = {
                qid: legacyMatch[1],
                isRelay: RELAY_ONLY_MUTATION_OPS.has(pat.opName),
              };
              capturedOperationQueryIds.set(pat.opName, entry);
              return { ...entry, opName: pat.opName };
            }
          }
        }
      } catch {
        // Ignore bundle lookup errors
      }
      return null;
    }

    async function resolveAboutAccountQueryId(
      signal: AbortSignal
    ): Promise<string> {
      if (capturedAboutAccountQueryId) return capturedAboutAccountQueryId;
      const now = Date.now();
      if (now - lastBundleScanAt < 15_000) return '';
      lastBundleScanAt = now;
      try {
        const scriptSrcs = collectAllTwimgScriptUrls()
          .sort((a, b) => {
            const score = (u: string) =>
              /AboutAccount|api\.|endpoints/i.test(u)
                ? 0
                : /main\.|BrzBXrLi|entry-client/i.test(u)
                  ? 1
                  : 2;
            return score(a) - score(b);
          })
          .slice(0, 24);
        const parseAboutOp = (
          jsText: string
        ):
          | {
              qid: string;
              opName:
                | 'AboutAccountQuery'
                | 'userAboutAccountHoverCardContentQuery';
            }
          | null => {
          const relayHoverMatch = jsText.match(
            /params\s*:\s*\{id\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]\s*,\s*metadata\s*:\s*\{[^}]*\}\s*,\s*name\s*:\s*["'`]userAboutAccountHoverCardContentQuery["'`]/
          );
          if (relayHoverMatch?.[1]) {
            capturedIsRelayXWeb = true;
            return {
              qid: relayHoverMatch[1],
              opName: 'userAboutAccountHoverCardContentQuery',
            };
          }
          const m =
            jsText.match(
              /queryId\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]\s*,\s*operationName\s*:\s*["'`]AboutAccountQuery["'`]/
            ) ??
            jsText.match(
              /operationName\s*:\s*["'`]AboutAccountQuery["'`][^}]{0,120}?queryId\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]/
            ) ??
            jsText.match(
              /params\s*:\s*\{id\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]\s*,\s*metadata\s*:\s*\{[^}]*\}\s*,\s*name\s*:\s*["'`]AboutAccountQuery["'`]/
            );
          if (m?.[1]) {
            return { qid: m[1], opName: 'AboutAccountQuery' };
          }
          return null;
        };
        const scannedAboutUrls = new Set<string>();
        const lazyAboutChunks = new Set<string>();
        for (const src of scriptSrcs) {
          scannedAboutUrls.add(src);
          const resp = await origFetch.call(window, src, {
            method: 'GET',
            credentials: 'omit',
            cache: 'force-cache',
            signal,
          });
          if (!resp.ok) continue;
          const jsText = await resp.text();
          const parsed = parseAboutOp(jsText);
          if (parsed) {
            capturedAboutAccountQueryId = parsed.qid;
            capturedAboutAccountOpName = parsed.opName;
            return parsed.qid;
          }
          if (jsText.includes('UserAboutAccountHoverCardContent')) {
            const importMatch = jsText.match(
              /import\(["'`](\.\/[A-Za-z0-9_/-]+\.js)["'`]\)[\s\S]{0,160}?UserAboutAccountHoverCardContent/
            );
            if (importMatch?.[1] && !importMatch[1].includes('..')) {
              const baseDir = src.slice(0, src.lastIndexOf('/') + 1);
              const candidateUrl = new URL(importMatch[1], baseDir).toString();
              if (
                TWIMG_SCRIPT_URL_RE.test(candidateUrl) &&
                !scannedAboutUrls.has(candidateUrl)
              ) {
                lazyAboutChunks.add(candidateUrl);
              }
            }
          }
        }
        for (const lazyUrl of [...lazyAboutChunks].slice(0, 6)) {
          if (scannedAboutUrls.has(lazyUrl) || !TWIMG_SCRIPT_URL_RE.test(lazyUrl)) {
            continue;
          }
          scannedAboutUrls.add(lazyUrl);
          const resp = await origFetch.call(window, lazyUrl, {
            method: 'GET',
            credentials: 'omit',
            cache: 'force-cache',
            signal,
          });
          if (!resp.ok) continue;
          const parsed = parseAboutOp(await resp.text());
          if (parsed) {
            capturedAboutAccountQueryId = parsed.qid;
            capturedAboutAccountOpName = parsed.opName;
            return parsed.qid;
          }
        }
      } catch {
        // Ignore bundle lookup errors
      }
      return '';
    }

    const DEFAULT_TWEET_DETAIL_FEATURES: Record<string, boolean> = {
      rweb_tipjar_consumption_enabled: false,
      responsive_web_graphql_exclude_directive_enabled: true,
      verified_phone_label_enabled: false,
      creator_subscriptions_tweet_preview_api_enabled: true,
      responsive_web_graphql_timeline_navigation_enabled: true,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
      communities_web_enable_tweet_community_results_fetch: true,
      c9s_tweet_anatomy_moderator_badge_enabled: true,
      articles_preview_enabled: true,
      responsive_web_edit_tweet_api_enabled: true,
      graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
      view_counts_everywhere_api_enabled: true,
      longform_notetweets_consumption_enabled: true,
      responsive_web_twitter_article_tweet_consumption_enabled: true,
      tweet_awards_web_tipping_enabled: false,
      creator_subscriptions_quote_tweet_preview_enabled: false,
      freedom_of_speech_not_reach_fetch_enabled: true,
      standardized_nudges_misinfo: true,
      tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled:
        true,
      rweb_video_timestamps_enabled: true,
      longform_notetweets_rich_text_read_enabled: true,
      longform_notetweets_inline_media_enabled: true,
      responsive_web_enhance_cards_enabled: false,
      profile_label_improvements_pcf_label_in_post_enabled: true,
      rweb_lists_timeline_redesign_enabled: true,
      premium_content_api_read_enabled: false,
    };

    const DEFAULT_RELAY_PROVIDED_VARS: Record<string, boolean> = {
      __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider:
        true,
      __relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider:
        false,
      __relay_internal__pv__replydownvoteenabledrelayprovider: false,
      __relay_internal__pv__xclientsfeaturestweetcomponentspostctapostctafetchenabledrelayprovider:
        true,
      __relay_internal__pv__xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider:
        false,
      __relay_internal__pv__xclientsfeaturestranslationnoteautotranslationenabledrelayprovider:
        false,
      __relay_internal__pv__liveeventpostcontextenabledrelayprovider: false,
      __relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider:
        false,
      __relay_internal__pv__timelineuserbioautotranslationrelayprovider: false,
    };

    function parseTweetDetailFromJsSource(jsText: string): string {
      const wpMatch =
        jsText.match(
          /queryId\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]\s*,\s*operationName\s*:\s*["'`]TweetDetail["'`]([\s\S]{0,1800}?)\}/
        ) ??
        jsText.match(
          /operationName\s*:\s*["'`]TweetDetail["'`][^}]{0,120}?queryId\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]([\s\S]{0,1800}?)\}/
        );
      if (wpMatch?.[1]) {
        capturedTweetDetailQueryId = wpMatch[1];
        const switchBlock = wpMatch[2]?.match(
          /featureSwitches\s*:\s*\[([^\]]{0,5000})\]/
        )?.[1];
        if (switchBlock) {
          const switches: string[] = [];
          const re = /["'`]([a-zA-Z0-9_]{3,120})["'`]/g;
          let sm: RegExpExecArray | null;
          while ((sm = re.exec(switchBlock)) !== null) {
            if (sm[1]) switches.push(sm[1]);
          }
          if (switches.length > 0) bundleTweetDetailSwitches = switches;
        }
        return wpMatch[1];
      }

      const relayMatch = jsText.match(
        /params\s*:\s*\{id\s*:\s*["'`]([a-zA-Z0-9_-]{10,64})["'`]\s*,\s*metadata\s*:\s*\{[^}]*\}\s*,\s*name\s*:\s*["'`]TweetDetail["'`][\s\S]{0,1600}?\}/
      );
      if (relayMatch?.[1]) {
        capturedTweetDetailQueryId = relayMatch[1];
        capturedIsRelayXWeb = true;
        const pvNames: string[] = [];
        const pvRe = /(__relay_internal__pv__[a-zA-Z0-9_]+)/g;
        let pm: RegExpExecArray | null;
        while ((pm = pvRe.exec(relayMatch[0])) !== null) {
          if (pm[1] && !pvNames.includes(pm[1])) pvNames.push(pm[1]);
        }
        if (pvNames.length > 0) bundleRelayProvidedVarNames = pvNames;
        return relayMatch[1];
      }

      return '';
    }

    interface WebpackRuntimeLike {
      p?: string;
      u?: (chunkId: string | number) => string;
      c?: Record<string, { exports?: unknown }>;
    }

    let cachedWebpackReq: WebpackRuntimeLike | null = null;

    function getResponsiveWebRuntime(): WebpackRuntimeLike | null {
      if (cachedWebpackReq) return cachedWebpackReq;
      try {
        const wpArr = (
          window as unknown as {
            webpackChunk_twitter_responsive_web?: unknown[];
          }
        ).webpackChunk_twitter_responsive_web;
        if (!Array.isArray(wpArr)) return null;
        wpArr.push([
          [`kxc_probe_${Date.now()}`],
          {},
          (req: WebpackRuntimeLike) => {
            cachedWebpackReq = req;
          },
        ]);
        return cachedWebpackReq;
      } catch {
        return null;
      }
    }

    function tryPreloadViaXRouter(
      focalId: string,
      handleHint?: string
    ): Promise<{ body: unknown | null; httpStatus?: number }> {
      return new Promise((resolve) => {
        try {
          const rootCandidates = [
            document.getElementById('root'),
            document.getElementById('react-root'),
            ...Array.from(document.body?.children ?? []),
          ].filter((el): el is HTMLElement => Boolean(el));

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let startNode: any = null;
          for (const el of rootCandidates) {
            const fk = Object.keys(el).find(
              (k) =>
                k.startsWith('__reactContainer') || k.startsWith('__reactFiber')
            );
            if (fk) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const cand = (el as any)[fk];
              if (cand && typeof cand === 'object') {
                startNode = cand;
                break;
              }
            }
          }
          if (!startNode) {
            resolve({ body: null });
            return;
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const queue: any[] = [startNode];
          const visited = new Set<object>();
          let navCtx: {
            preload?: (url: string) => unknown;
            preloadOnPress?: (url: string) => unknown;
          } | null = null;

          while (queue.length > 0 && visited.size < 900) {
            const node = queue.shift();
            if (!node || typeof node !== 'object' || visited.has(node)) {
              continue;
            }
            visited.add(node);
            const val = node.memoizedProps?.value;
            if (
              val &&
              typeof val === 'object' &&
              typeof val.preloadOnPress === 'function' &&
              typeof val.preload === 'function'
            ) {
              navCtx = val;
              break;
            }
            if (node.child) queue.push(node.child);
            if (node.sibling) queue.push(node.sibling);
          }

          if (!navCtx) {
            resolve({ body: null });
            return;
          }

          let settled = false;
          const finish = (res: { body: unknown | null; httpStatus?: number }) => {
            if (settled) return;
            settled = true;
            clearTimeout(waitTimer);
            const list = pendingPreloadWaiters.get(focalId);
            if (list) {
              const filtered = list.filter((fn) => fn !== onData);
              if (filtered.length > 0) {
                pendingPreloadWaiters.set(focalId, filtered);
              } else {
                pendingPreloadWaiters.delete(focalId);
              }
            }
            resolve(res);
          };
          const onData = (res: { body: unknown | null; httpStatus?: number }) =>
            finish(res);
          const waitTimer = setTimeout(() => finish({ body: null }), 2800);
          const existing = pendingPreloadWaiters.get(focalId) ?? [];
          existing.push(onData);
          pendingPreloadWaiters.set(focalId, existing);

          const safeHandle =
            typeof handleHint === 'string' &&
            /^[a-zA-Z0-9_]{1,15}$/.test(handleHint)
              ? handleHint
              : 'i';
          const statusPath = `/${safeHandle}/status/${focalId}`;
          try {
            navCtx.preloadOnPress?.(statusPath);
          } catch {
            // Ignore preloadOnPress error
          }
          try {
            navCtx.preload?.(statusPath);
          } catch {
            // Ignore preload error
          }
        } catch {
          resolve({ body: null });
        }
      });
    }

    async function resolveTweetDetailQueryId(
      signal: AbortSignal
    ): Promise<string> {
      if (capturedTweetDetailQueryId) return capturedTweetDetailQueryId;
      const now = Date.now();
      if (now - lastTweetDetailBundleScanAt < 4_000) return '';
      lastTweetDetailBundleScanAt = now;
      try {
        // 1. Check responsive-web Webpack in-memory module cache first (0 network cost)
        const wpReq = getResponsiveWebRuntime();
        if (wpReq?.c && typeof wpReq.c === 'object') {
          for (const mod of Object.values(wpReq.c)) {
            const exp = mod?.exports as Record<string, unknown> | undefined;
            if (!exp || typeof exp !== 'object') continue;
            const candidates = [exp, ...Object.values(exp)];
            for (const c of candidates) {
              if (!c || typeof c !== 'object') continue;
              const rec = c as {
                queryId?: unknown;
                operationName?: unknown;
                metadata?: { featureSwitches?: unknown };
              };
              if (
                rec.operationName === 'TweetDetail' &&
                typeof rec.queryId === 'string' &&
                /^[a-zA-Z0-9_-]{10,64}$/.test(rec.queryId)
              ) {
                capturedTweetDetailQueryId = rec.queryId;
                if (Array.isArray(rec.metadata?.featureSwitches)) {
                  bundleTweetDetailSwitches =
                    rec.metadata.featureSwitches.filter(
                      (s): s is string => typeof s === 'string'
                    );
                }
                return rec.queryId;
              }
            }
          }
        }

        const scriptCandidates = new Set<string>(collectAllTwimgScriptUrls());
        if (
          [...scriptCandidates].some((u) =>
            /^https:\/\/abs\.twimg\.com\/x-web\//i.test(u)
          )
        ) {
          capturedIsRelayXWeb = true;
        }

        // 2. Discover lazy responsive-web TweetDetail chunk URL from webpack runtime or inline scripts
        if (typeof wpReq?.u === 'function' && typeof wpReq.p === 'string') {
          const uSrc = String(wpReq.u);
          const idMatches = [
            ...uSrc.matchAll(
              /["'`]?([a-zA-Z0-9_~.-]*TweetDetail[a-zA-Z0-9_~.-]*)["'`]?\s*:/g
            ),
          ];
          for (const m of idMatches.slice(0, 4)) {
            if (!m[1]) continue;
            try {
              const rel = wpReq.u(m[1]);
              if (typeof rel === 'string' && rel.endsWith('.js')) {
                scriptCandidates.add(new URL(rel, wpReq.p).toString());
              }
            } catch {
              // Ignore invalid chunk key
            }
          }
        }
        const rwebBase =
          [...scriptCandidates]
            .find((u) =>
              /^https:\/\/abs\.twimg\.com\/responsive-web\/client-web/i.test(u)
            )
            ?.replace(/\/[^/]+$/, '/') ??
          'https://abs.twimg.com/responsive-web/client-web/';
        for (const inlineScript of Array.from(
          document.querySelectorAll('script:not([src])')
        )) {
          const txt = inlineScript.textContent ?? '';
          if (!txt.includes('TweetDetail')) continue;
          for (const hm of txt.matchAll(
            /["']((?:bundle|endpoints|loader)\.[a-zA-Z0-9_~.-]*TweetDetail[a-zA-Z0-9_~.-]*)["']\s*:\s*["']([a-f0-9]{6,16})["']/g
          )) {
            if (hm[1] && hm[2]) {
              scriptCandidates.add(`${rwebBase}${hm[1]}.${hm[2]}a.js`);
            }
          }
        }

        const orderedSrcs = [...scriptCandidates]
          .sort((a, b) => {
            const score = (u: string) =>
              /TweetDetail|endpoints/i.test(u)
                ? 0
                : /api\./i.test(u)
                  ? 1
                  : /main\.|entry-client/i.test(u)
                    ? 2
                    : 3;
            return score(a) - score(b);
          })
          .slice(0, 28);

        const lazyViteChunks = new Set<string>();

        for (const src of orderedSrcs) {
          const resp = await origFetch.call(window, src, {
            method: 'GET',
            credentials: 'omit',
            cache: 'force-cache',
            signal,
          });
          if (!resp.ok) continue;
          const jsText = await resp.text();
          const found = parseTweetDetailFromJsSource(jsText);
          if (found) return found;

          // Extract lazy responsive-web chunk hashes from main.js if present
          if (
            jsText.includes('TweetDetail') &&
            src.includes('/responsive-web/')
          ) {
            for (const hm of jsText.matchAll(
              /["']((?:bundle|endpoints)\.[a-zA-Z0-9_~.-]*TweetDetail[a-zA-Z0-9_~.-]*)["']\s*:\s*["']([a-f0-9]{6,16})["']/g
            )) {
              if (hm[1] && hm[2]) {
                lazyViteChunks.add(`${rwebBase}${hm[1]}.${hm[2]}a.js`);
              }
            }
          }

          // Extract lazy x-web conversation chunks via __vite__mapDeps([idx,...]) + m.f=[...]
          if (
            jsText.includes('preloadConversation') &&
            jsText.includes('__vite__mapDeps')
          ) {
            const mfMatch = jsText.match(/m\.f=\[([^\]]+)\]/);
            const convCall = jsText.match(
              /preloadConversation[\s\S]{0,260}?__vite__mapDeps\(\[([0-9,\s]+)\]\)/
            );
            if (mfMatch?.[1] && convCall?.[1]) {
              const depArr = [...mfMatch[1].matchAll(/["']([^"']+\.js)["']/g)].map(
                (x) => x[1]!
              );
              const baseRoot = src.includes('/assets/')
                ? src.slice(0, src.indexOf('/assets/') + 1)
                : src.slice(0, src.lastIndexOf('/') + 1);
              for (const rawIdx of convCall[1].split(',')) {
                const idx = Number.parseInt(rawIdx.trim(), 10);
                if (Number.isInteger(idx) && depArr[idx]) {
                  const candUrl = new URL(depArr[idx]!, baseRoot).toString();
                  if (TWIMG_SCRIPT_URL_RE.test(candUrl)) {
                    lazyViteChunks.add(candUrl);
                  }
                }
              }
            }
          }
        }

        for (const lazyUrl of [...lazyViteChunks].slice(0, 16)) {
          if (scriptCandidates.has(lazyUrl)) continue;
          const resp = await origFetch.call(window, lazyUrl, {
            method: 'GET',
            credentials: 'omit',
            cache: 'force-cache',
            signal,
          });
          if (!resp.ok) continue;
          const found = parseTweetDetailFromJsSource(await resp.text());
          if (found) return found;
        }
      } catch {
        // Ignore bundle lookup errors
      }
      return '';
    }

    function buildRelayTweetDetailVariables(
      focalTweetId: string,
      pageCursor?: string
    ): Record<string, unknown> {
      const pv: Record<string, boolean> = {
        ...DEFAULT_RELAY_PROVIDED_VARS,
        ...capturedRelayProvidedVars,
        __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider:
          true,
      };
      for (const k of bundleRelayProvidedVarNames) {
        if (pv[k] === undefined) {
          pv[k] = k.includes('isloggedin');
        }
      }
      return {
        cursor: pageCursor ?? null,
        focalTweetId,
        rankingMode: 'Relevance',
        referrer: 'home',
        withFocalTweet: !pageCursor,
        ...pv,
      };
    }

    function buildTweetDetailFeatures(): Record<string, boolean> {
      if (capturedTweetDetailFeatures) {
        return {
          ...capturedTweetDetailFeatures,
          ...extraNullSafeFeatures,
        };
      }
      const initialConfig = (
        window as unknown as {
          __INITIAL_STATE__?: {
            featureSwitch?: {
              defaultConfig?: Record<string, { value?: unknown }>;
              user?: { config?: Record<string, { value?: unknown }> };
            };
          };
        }
      ).__INITIAL_STATE__?.featureSwitch;

      const initialDataFeatures = (
        window as unknown as {
          __INITIAL_DATA__?: {
            featureSwitchPayload?: {
              features?: Record<string, unknown>;
            };
          };
        }
      ).__INITIAL_DATA__?.featureSwitchPayload?.features;

      const lookupInitialFlag = (key: string): boolean | undefined => {
        const uVal = initialConfig?.user?.config?.[key]?.value;
        if (typeof uVal === 'boolean') return uVal;
        const dVal = initialConfig?.defaultConfig?.[key]?.value;
        if (typeof dVal === 'boolean') return dVal;
        const xwebVal = initialDataFeatures?.[key];
        if (typeof xwebVal === 'boolean') return xwebVal;
        return undefined;
      };

      const features: Record<string, boolean> = {
        ...DEFAULT_TWEET_DETAIL_FEATURES,
        ...capturedLiveFeatures,
      };
      for (const sw of bundleTweetDetailSwitches) {
        if (features[sw] === undefined) {
          features[sw] = lookupInitialFlag(sw) ?? false;
        }
      }
      return {
        ...features,
        ...extraNullSafeFeatures,
      };
    }

    function pruneTimestamps(arr: number[], now: number, windowMs = 60_000) {
      while (arr.length > 0 && now - arr[0]! > windowMs) {
        arr.shift();
      }
    }

    // Only this bridge accesses X authentication; no credentials leave MAIN world.
    const cmdListenerSym = Symbol.for('kxc.mainCmdListener');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prevCmdListener = (window as any)[cmdListenerSym] as
      | EventListener
      | undefined;
    if (typeof prevCmdListener === 'function') {
      window.removeEventListener('KXC_MAIN_COMMAND', prevCmdListener);
    }
    const onMainCommand = (async (event: CustomEvent) => {
      const {
        command,
        targetUid,
        requestId,
        cursor,
        expectedViewer,
        screenName,
        accountAgeDays,
        focalTweetId,
        loadMode,
        tweetId,
        tweetAction,
        follow,
      } = event.detail ?? {};
      if (
        typeof requestId !== 'string' ||
        requestId.length > 100 ||
        ![
          'GET_VIEWER',
          'NATIVE_BLOCK_USER',
          'NATIVE_MUTE_USER',
          'NATIVE_TWEET_ACTION',
          'NATIVE_FOLLOW_USER',
          'FETCH_EXISTING_BLOCKS',
          'FETCH_EXISTING_MUTES',
          'RESOLVE_USER_HANDLE',
          'FETCH_ABOUT_ACCOUNT',
          'FETCH_TWEET_DETAIL',
        ].includes(command)
      )
        return;
      const bm = getBridgeMessages(resolveLocale(currentConfig.locale));
      const reply = (result: Record<string, unknown>) =>
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', {
            detail: { requestId, ...result },
          })
        );
      if (command === 'RESOLVE_USER_HANDLE') {
        if (
          typeof screenName !== 'string' ||
          !/^[a-zA-Z0-9_]{1,15}$/.test(screenName)
        ) {
          reply({ ok: false, error: bm.invalidHandle });
          return;
        }
        const cached = knownAuthorsByHandle.get(screenName.toLowerCase());
        if (cached) {
          reply({ ok: true, user: cached });
          return;
        }
      }
      const viewerUid = getTwidUid();
      if (!viewerUid) {
        reply({ ok: false, error: bm.notLoggedIn, code: 'NO_SESSION' });
        return;
      }
      if (expectedViewer && expectedViewer !== viewerUid) {
        reply({
          ok: false,
          error: bm.accountMismatch,
          code: 'ACCOUNT_CHANGED',
        });
        return;
      }
      if (command === 'GET_VIEWER') {
        await emitViewerFromUid(viewerUid);
        reply({ ok: true, viewerUid });
        return;
      }
      const csrf = getCsrfToken();
      if (!csrf) {
        reply({
          ok: false,
          error: bm.sessionIncomplete,
          code: 'NO_SESSION',
        });
        return;
      }
      if (
        (command === 'NATIVE_BLOCK_USER' || command === 'NATIVE_MUTE_USER') &&
        (!/^\d{1,25}$/.test(targetUid ?? '') || !expectedViewer)
      ) {
        reply({ ok: false, error: bm.unconfirmedTarget, code: 'UNCONFIRMED' });
        return;
      }
      if (
        (command === 'FETCH_EXISTING_BLOCKS' ||
          command === 'FETCH_EXISTING_MUTES') &&
        !/^-?\d+$/.test(cursor ?? '-1')
      ) {
        reply({ ok: false, error: bm.invalidCursor });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      try {
        const headers = {
          authorization: capturedBearerToken,
          'x-csrf-token': csrf,
          'x-twitter-active-user': 'yes',
          'x-twitter-auth-type': 'OAuth2Session',
          'content-type': 'application/x-www-form-urlencoded',
        };
        if (command === 'RESOLVE_USER_HANDLE') {
          const targetLower = String(screenName).toLowerCase();
          for (const src of ['compose', 'search_box']) {
            const resp = await origFetch.call(
              window,
              `${location.origin}/i/api/1.1/search/typeahead.json?q=${encodeURIComponent('@' + screenName)}&src=${src}&result_type=users`,
              {
                method: 'GET',
                headers,
                credentials: 'include',
                signal: controller.signal,
              }
            );
            if (!resp.ok) continue;
            const body = await resp.json();
            const match = Array.isArray(body?.users)
              ? body.users.find(
                  (u: Record<string, unknown>) =>
                    typeof u?.screen_name === 'string' &&
                    u.screen_name.toLowerCase() === targetLower &&
                    readAccountId(u.id_str) !== ''
                )
              : undefined;
            if (match) {
              const user = {
                uid: readAccountId(match.id_str),
                screenName: String(match.screen_name),
                name: match.name ? String(match.name) : undefined,
                avatarUrl:
                  typeof match.profile_image_url_https === 'string' &&
                  match.profile_image_url_https.startsWith('https://')
                    ? match.profile_image_url_https
                    : undefined,
              };
              knownAuthorsByHandle.set(targetLower, user);
              reply({ ok: true, viewerUid, user });
              return;
            }
          }
          reply({
            ok: false,
            error: bm.handleNotFound(String(screenName)),
            code: 'NOT_FOUND',
          });
          return;
        }
        if (command === 'FETCH_ABOUT_ACCOUNT') {
          if (
            typeof targetUid !== 'string' ||
            !/^\d{1,25}$/.test(targetUid) ||
            typeof screenName !== 'string' ||
            !/^[a-zA-Z0-9_]{1,15}$/.test(screenName)
          ) {
            reply({ ok: false, error: bm.invalidHandle });
            return;
          }
          const qid = await resolveAboutAccountQueryId(controller.signal);
          if (!qid) {
            reply({
              ok: false,
              error: bm.requestFailed,
              code: 'UNAVAILABLE',
            });
            return;
          }
          const opName = capturedAboutAccountOpName;
          const vars = JSON.stringify(
            opName === 'userAboutAccountHoverCardContentQuery'
              ? { screenName }
              : { screenName, restId: targetUid }
          );
          const aboutHeaders = {
            authorization: capturedBearerToken,
            'x-csrf-token': csrf,
            'x-twitter-active-user': 'yes',
            'x-twitter-auth-type': 'OAuth2Session',
          };
          const doFetchAbout = (baseEndpoint: string) =>
            origFetch.call(
              window,
              `${baseEndpoint}/graphql/${encodeURIComponent(qid)}/${opName}?variables=${encodeURIComponent(vars)}`,
              {
                method: 'GET',
                headers: aboutHeaders,
                credentials: 'include',
                signal: controller.signal,
              }
            );
          let resp = capturedIsRelayXWeb
            ? await doFetchAbout('https://api.x.com')
            : await doFetchAbout(`${location.origin}/i/api`);
          if (!resp.ok && resp.status !== 429) {
            resp = capturedIsRelayXWeb
              ? await doFetchAbout(`${location.origin}/i/api`)
              : await doFetchAbout('https://api.x.com');
          }
          if (!resp.ok) throw new Error(bm.httpStatus(resp.status));
          const body = await resp.json();
          const ageNum =
            typeof accountAgeDays === 'number' && Number.isFinite(accountAgeDays)
              ? accountAgeDays
              : (deriveAccountAgeDaysFromRestId(targetUid) ?? 0);
          const extracted = extractAboutAccountFromGraphql(
            body,
            targetUid,
            screenName,
            ageNum
          );
          if (!extracted) {
            reply({ ok: false, error: bm.requestFailed, code: 'EMPTY' });
            return;
          }
          reply({ ok: true, viewerUid, aboutAccount: extracted });
          return;
        }
        if (command === 'FETCH_TWEET_DETAIL') {
          if (
            typeof focalTweetId !== 'string' ||
            !/^\d{1,30}$/.test(focalTweetId)
          ) {
            reply({ ok: false, error: bm.requestFailed, code: 'INVALID_ID' });
            return;
          }
          const hasControlChars = (s: string): boolean => {
            for (let i = 0; i < s.length; i++) {
              if (s.charCodeAt(i) < 32) return true;
            }
            return false;
          };
          const pageCursor =
            typeof cursor === 'string' &&
            cursor.trim().length > 0 &&
            cursor.trim().length <= 512 &&
            !hasControlChars(cursor.trim())
              ? cursor.trim()
              : undefined;
          const evalOpts = {
            ...(viewerUid ? { viewerUid } : {}),
            protectedAnchors: Object.values(currentProtectedAnchors),
            copypastaTracker,
          };
          const now = Date.now();
          if (!pageCursor) {
            const cached = tweetDetailCache.get(focalTweetId);
            if (cached && now - cached.fetchedAt <= TWEET_DETAIL_CACHE_TTL_MS) {
              const quickPeekThread = extractQuickPeekThreadFromGraphql(
                cached.rawBody,
                focalTweetId,
                currentConfig,
                currentSnapshot,
                { ...evalOpts, nowMs: now }
              );
              reply({ ok: true, viewerUid, quickPeekThread });
              return;
            }
          }

          pruneTimestamps(autoDetailTimestamps, now);
          pruneTimestamps(totalDetailTimestamps, now);
          const isAuto = loadMode === 'auto' && !pageCursor;
          if (
            (isAuto && autoDetailTimestamps.length >= MAX_AUTO_DETAIL_PER_MIN) ||
            totalDetailTimestamps.length >= MAX_TOTAL_DETAIL_PER_MIN
          ) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }

          if (isAuto) autoDetailTimestamps.push(now);
          totalDetailTimestamps.push(now);

          // Tier 2: Trigger X's native router preload (page 1 only — signs x-client-transaction-id & loads lazy chunk automatically)
          if (!pageCursor) {
            const resolvedHandle =
              typeof screenName === 'string' &&
              /^[a-zA-Z0-9_]{1,15}$/.test(screenName)
                ? screenName
                : undefined;
            const preloadRes = await tryPreloadViaXRouter(
              focalTweetId,
              resolvedHandle
            );
            const preloadedBody =
              preloadRes.body ??
              tweetDetailCache.get(focalTweetId)?.rawBody ??
              null;
            if (preloadedBody) {
              const quickPeekThread = extractQuickPeekThreadFromGraphql(
                preloadedBody,
                focalTweetId,
                currentConfig,
                currentSnapshot,
                { ...evalOpts, nowMs: Date.now() }
              );
              reply({ ok: true, viewerUid, quickPeekThread });
              return;
            }
            if (preloadRes.httpStatus === 429) {
              reply({
                ok: false,
                error: 'RATE_LIMITED',
                code: 'RATE_LIMITED',
              });
              return;
            }
          }

          // Tier 3 & 4: Resolve TweetDetail queryId across x-web / responsive-web & fetch directly
          const qid = await resolveTweetDetailQueryId(controller.signal);
          if (!qid) {
            reply({
              ok: false,
              error: bm.requestFailed,
              code: 'UNAVAILABLE',
            });
            return;
          }

          const gqlHeaders = {
            authorization: capturedBearerToken,
            'x-csrf-token': csrf,
            'x-twitter-active-user': 'yes',
            'x-twitter-auth-type': 'OAuth2Session',
          };

          const rwebVars = JSON.stringify({
            focalTweetId,
            ...(pageCursor ? { cursor: pageCursor } : {}),
            with_rux_injections: false,
            rankingMode: 'Relevance',
            includePromotedContent: false,
            withCommunity: true,
            withQuickPromoteEligibilityTweetFields: true,
            withBirdwatchNotes: true,
            withVoice: true,
          });
          const toggles = JSON.stringify(
            capturedTweetDetailFieldToggles ?? {
              withArticleRichContentState: true,
              withArticlePlainText: false,
              withGrokAnalyze: false,
              withDisallowedReplyControls: false,
            }
          );

          const doFetchResponsiveWeb = async (): Promise<Response> => {
            const buildRwebCall = () => {
              const featJson = JSON.stringify(buildTweetDetailFeatures());
              return origFetch.call(
                window,
                `${location.origin}/i/api/graphql/${encodeURIComponent(qid)}/TweetDetail?variables=${encodeURIComponent(rwebVars)}&features=${encodeURIComponent(featJson)}&fieldToggles=${encodeURIComponent(toggles)}`,
                {
                  method: 'GET',
                  headers: gqlHeaders,
                  credentials: 'include',
                  signal: controller.signal,
                }
              );
            };
            let r = await buildRwebCall();
            if (r.status === 400) {
              try {
                const errBody = await r.clone().json();
                const msg = String(errBody?.errors?.[0]?.message ?? '');
                const missingMatch = msg.match(
                  /features cannot be null:\s*([a-zA-Z0-9_,\s]+)/i
                );
                if (missingMatch?.[1]) {
                  for (const rawKey of missingMatch[1].split(',')) {
                    const k = rawKey.trim();
                    if (
                      /^[a-zA-Z0-9_]{2,120}$/.test(k) &&
                      k !== '__proto__' &&
                      k !== 'constructor' &&
                      k !== 'prototype'
                    ) {
                      extraNullSafeFeatures[k] = false;
                    }
                  }
                  r = await buildRwebCall();
                }
              } catch {
                // Fall through to status check
              }
            }
            return r;
          };

          const doFetchRelayXWeb = async (
            baseEndpoint: string
          ): Promise<Response> => {
            const relayVars = JSON.stringify(
              buildRelayTweetDetailVariables(focalTweetId, pageCursor)
            );
            return origFetch.call(
              window,
              `${baseEndpoint}/graphql/${encodeURIComponent(qid)}/TweetDetail?variables=${encodeURIComponent(relayVars)}`,
              {
                method: 'GET',
                headers: gqlHeaders,
                credentials: 'include',
                signal: controller.signal,
              }
            );
          };

          let resp: Response;
          if (capturedIsRelayXWeb) {
            resp = await doFetchRelayXWeb('https://api.x.com');
            if (!resp.ok && resp.status !== 429) {
              resp = await doFetchRelayXWeb(`${location.origin}/i/api`);
            }
            if (resp.status === 400 || resp.status === 404) {
              resp = await doFetchResponsiveWeb();
            }
          } else {
            resp = await doFetchResponsiveWeb();
            if (resp.status === 404) {
              resp = await doFetchRelayXWeb('https://api.x.com');
            }
          }

          if (resp.status === 429) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }
          if (!resp.ok) {
            let detailMsg = '';
            try {
              const errJson = await resp.json();
              const rawMsg = errJson?.errors?.[0]?.message;
              if (typeof rawMsg === 'string' && rawMsg.trim()) {
                detailMsg = ` (${rawMsg.trim().slice(0, 140)})`;
              }
            } catch {
              // Ignore non-JSON error body
            }
            throw new Error(`${bm.httpStatus(resp.status)}${detailMsg}`);
          }
          const body = await resp.json();
          if (!pageCursor) {
            cacheTweetDetailPayload(focalTweetId, body);
          }
          const cachedPage1Body = pageCursor
            ? tweetDetailCache.get(focalTweetId)?.rawBody
            : undefined;
          const fallbackFocal = cachedPage1Body
            ? extractQuickPeekFocalContextFromGraphql(
                cachedPage1Body,
                focalTweetId
              )
            : undefined;
          const quickPeekThread = extractQuickPeekThreadFromGraphql(
            body,
            focalTweetId,
            currentConfig,
            currentSnapshot,
            { ...evalOpts, nowMs: Date.now() },
            fallbackFocal
          );
          reply({ ok: true, viewerUid, quickPeekThread });
          return;
        }
        if (command === 'NATIVE_TWEET_ACTION') {
          const actionMap: Record<
            string,
            {
              legacyOpName: string;
              relayOpName: string;
              active: boolean;
              buildLegacyVars: (id: string) => Record<string, unknown>;
              buildRelayVars: (id: string) => Record<string, unknown>;
              idempotentCodes: number[];
            }
          > = {
            favorite: {
              legacyOpName: 'FavoriteTweet',
              relayOpName: 'FavoriteTweet',
              active: true,
              buildLegacyVars: (id) => ({ tweet_id: id }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [139],
            },
            unfavorite: {
              legacyOpName: 'UnfavoriteTweet',
              relayOpName: 'likeButtonControlUnfavoriteMutation',
              active: false,
              buildLegacyVars: (id) => ({ tweet_id: id }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [144],
            },
            bookmark: {
              legacyOpName: 'CreateBookmark',
              relayOpName: 'BookmarkAdd',
              active: true,
              buildLegacyVars: (id) => ({ tweet_id: id }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [],
            },
            unbookmark: {
              legacyOpName: 'DeleteBookmark',
              relayOpName: 'BookmarkDelete',
              active: false,
              buildLegacyVars: (id) => ({ tweet_id: id }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [],
            },
            retweet: {
              legacyOpName: 'CreateRetweet',
              relayOpName: 'CreateRetweet',
              active: true,
              buildLegacyVars: (id) => ({ tweet_id: id, dark_request: false }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [327],
            },
            unretweet: {
              legacyOpName: 'DeleteRetweet',
              relayOpName: 'retweetButtonUnretweetMutation',
              active: false,
              buildLegacyVars: (id) => ({
                source_tweet_id: id,
                dark_request: false,
              }),
              buildRelayVars: (id) => ({ tweetId: id }),
              idempotentCodes: [],
            },
          };
          const spec =
            typeof tweetAction === 'string' &&
            Object.prototype.hasOwnProperty.call(actionMap, tweetAction)
              ? actionMap[tweetAction]
              : undefined;
          if (
            !spec ||
            typeof tweetId !== 'string' ||
            !/^\d{1,30}$/.test(tweetId)
          ) {
            reply({ ok: false, error: bm.requestFailed, code: 'INVALID_ID' });
            return;
          }
          const now = Date.now();
          pruneTimestamps(nativeWriteActionTimestamps, now);
          if (
            nativeWriteActionTimestamps.length >=
            MAX_NATIVE_WRITE_ACTIONS_PER_MIN
          ) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }
          const candidateOpNames =
            spec.relayOpName === spec.legacyOpName
              ? [spec.legacyOpName]
              : capturedIsRelayXWeb
                ? [spec.relayOpName, spec.legacyOpName]
                : [spec.legacyOpName, spec.relayOpName];
          const resolvedOp = await resolveGraphqlOperationQueryId(
            candidateOpNames,
            controller.signal
          );
          if (!resolvedOp) {
            reply({
              ok: false,
              error: bm.requestFailed,
              code: 'UNAVAILABLE',
            });
            return;
          }
          const useRelayPayload =
            resolvedOp.isRelay ||
            RELAY_ONLY_MUTATION_OPS.has(resolvedOp.opName);
          nativeWriteActionTimestamps.push(now);
          const actionFetchOpts: RequestInit = {
            method: 'POST',
            headers: {
              authorization: capturedBearerToken,
              'x-csrf-token': csrf,
              'x-twitter-active-user': 'yes',
              'x-twitter-auth-type': 'OAuth2Session',
              'content-type': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify({
              variables: useRelayPayload
                ? spec.buildRelayVars(tweetId)
                : spec.buildLegacyVars(tweetId),
              queryId: resolvedOp.qid,
            }),
            signal: controller.signal,
          };
          const useApiXPrimary = useRelayPayload || capturedIsRelayXWeb;
          const primaryActionBase = useApiXPrimary
            ? 'https://api.x.com'
            : `${location.origin}/i/api`;
          const fallbackActionBase = useApiXPrimary
            ? `${location.origin}/i/api`
            : 'https://api.x.com';
          let resp = await origFetch.call(
            window,
            `${primaryActionBase}/graphql/${encodeURIComponent(resolvedOp.qid)}/${resolvedOp.opName}`,
            actionFetchOpts
          );
          if (!resp.ok && resp.status !== 429 && resp.status !== 403) {
            resp = await origFetch.call(
              window,
              `${fallbackActionBase}/graphql/${encodeURIComponent(resolvedOp.qid)}/${resolvedOp.opName}`,
              actionFetchOpts
            );
          }
          if (resp.status === 429) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }
          let body: Record<string, unknown> | null = null;
          try {
            body = (await resp.json()) as Record<string, unknown>;
          } catch {
            body = null;
          }
          const errList = Array.isArray(body?.errors)
            ? (body.errors as Array<{ code?: number; message?: string }>)
            : [];
          const hasIdempotentErr =
            errList.length > 0 &&
            errList.every(
              (e) =>
                typeof e?.code === 'number' &&
                spec.idempotentCodes.includes(e.code)
            );
          if (hasIdempotentErr) {
            reply({
              ok: true,
              viewerUid,
              actionState: {
                kind: 'tweet',
                tweetId,
                action: tweetAction,
                active: spec.active,
              },
            });
            return;
          }
          const isAutomationBlocked =
            resp.status === 403 ||
            errList.some(
              (e) =>
                e?.code === 226 ||
                e?.code === 326 ||
                /automated/i.test(String(e?.message ?? ''))
            );
          if (isAutomationBlocked) {
            reply({
              ok: false,
              error: bm.httpStatus(resp.status || 403),
              code: 'ACTION_BLOCKED',
            });
            return;
          }
          if (!resp.ok || errList.length > 0) {
            const firstMsg = errList[0]?.message;
            reply({
              ok: false,
              error:
                typeof firstMsg === 'string' && firstMsg.trim()
                  ? firstMsg.trim().slice(0, 140)
                  : bm.httpStatus(resp.status || 500),
              code: 'FAILED',
            });
            return;
          }
          if (getTwidUid() !== viewerUid) {
            reply({
              ok: false,
              error: bm.accountSwitched,
              code: 'UNCONFIRMED',
            });
            return;
          }
          reply({
            ok: true,
            viewerUid,
            actionState: {
              kind: 'tweet',
              tweetId,
              action: tweetAction,
              active: spec.active,
            },
          });
          return;
        }
        if (command === 'NATIVE_FOLLOW_USER') {
          if (
            typeof targetUid !== 'string' ||
            !/^\d{1,25}$/.test(targetUid) ||
            typeof follow !== 'boolean'
          ) {
            reply({ ok: false, error: bm.unconfirmedTarget, code: 'INVALID_ID' });
            return;
          }
          const now = Date.now();
          pruneTimestamps(nativeWriteActionTimestamps, now);
          if (
            nativeWriteActionTimestamps.length >=
            MAX_NATIVE_WRITE_ACTIONS_PER_MIN
          ) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }
          nativeWriteActionTimestamps.push(now);
          const followPath = follow
            ? '/i/api/1.1/friendships/create.json'
            : '/i/api/1.1/friendships/destroy.json';
          const resp = await origFetch.call(
            window,
            `${location.origin}${followPath}`,
            {
              method: 'POST',
              headers,
              credentials: 'include',
              body: `user_id=${encodeURIComponent(targetUid)}&include_profile_interstitial_type=1`,
              signal: controller.signal,
            }
          );
          if (resp.status === 429) {
            reply({
              ok: false,
              error: 'RATE_LIMITED',
              code: 'RATE_LIMITED',
            });
            return;
          }
          let data: Record<string, unknown> | null = null;
          try {
            data = (await resp.json()) as Record<string, unknown>;
          } catch {
            data = null;
          }
          const errList = Array.isArray(data?.errors)
            ? (data.errors as Array<{ code?: number; message?: string }>)
            : [];
          if (
            resp.status === 403 ||
            errList.some(
              (e) =>
                e?.code === 226 ||
                e?.code === 326 ||
                /automated/i.test(String(e?.message ?? ''))
            )
          ) {
            reply({
              ok: false,
              error: bm.httpStatus(resp.status || 403),
              code: 'ACTION_BLOCKED',
            });
            return;
          }
          if (!resp.ok || errList.length > 0) {
            throw new Error(bm.httpStatus(resp.status || 500));
          }
          if (getTwidUid() !== viewerUid) {
            reply({
              ok: false,
              error: bm.accountSwitched,
              code: 'UNCONFIRMED',
            });
            return;
          }
          reply({
            ok: true,
            viewerUid,
            actionState: {
              kind: 'follow',
              targetUid,
              following: follow,
            },
          });
          return;
        }
        const isBlock = command === 'NATIVE_BLOCK_USER';
        const isMute = command === 'NATIVE_MUTE_USER';
        const isWriteUserAction = isBlock || isMute;
        const path = isBlock
          ? '/i/api/1.1/blocks/create.json'
          : isMute
            ? '/i/api/1.1/mutes/users/create.json'
            : command === 'FETCH_EXISTING_MUTES'
              ? `/i/api/1.1/mutes/users/ids.json?stringify_ids=true&count=5000&cursor=${encodeURIComponent(cursor ?? '-1')}`
              : `/i/api/1.1/blocks/ids.json?stringify_ids=true&count=5000&cursor=${encodeURIComponent(cursor ?? '-1')}`;
        const response = await origFetch.call(
          window,
          `${location.origin}${path}`,
          {
            method: isWriteUserAction ? 'POST' : 'GET',
            headers,
            credentials: 'include',
            signal: controller.signal,
            ...(isWriteUserAction
              ? { body: `user_id=${encodeURIComponent(targetUid)}` }
              : {}),
          }
        );
        if (!response.ok) throw new Error(bm.httpStatus(response.status));
        const data = await response.json();
        if (data?.errors?.length) throw new Error(bm.requestFailed);
        if (getTwidUid() !== viewerUid) {
          reply({
            ok: false,
            error: bm.accountSwitched,
            code: 'UNCONFIRMED',
          });
          return;
        }
        if (isBlock) {
          const returnedUid = readAccountId(data?.id_str ?? data?.id);
          if (returnedUid !== targetUid || data?.blocking !== true) {
            reply({
              ok: false,
              error: bm.blockUnconfirmed,
              code: 'UNCONFIRMED',
            });
            return;
          }
          reply({ ok: true, viewerUid });
        } else if (isMute) {
          const returnedUid = readAccountId(data?.id_str ?? data?.id);
          if (returnedUid !== targetUid || data?.muting !== true) {
            reply({
              ok: false,
              error: bm.muteUnconfirmed,
              code: 'UNCONFIRMED',
            });
            return;
          }
          reply({ ok: true, viewerUid });
        } else {
          if (
            !Array.isArray(data?.ids) ||
            typeof data?.next_cursor_str !== 'string' ||
            !/^-?\d+$/.test(data.next_cursor_str)
          )
            throw new Error(bm.invalidBlockPage);
          reply({
            ok: true,
            viewerUid,
            ids: data.ids.map(readAccountId),
            nextCursor: data.next_cursor_str,
          });
        }
      } catch (error) {
        reply({
          ok: false,
          error: controller.signal.aborted
            ? bm.requestTimeout
            : (error as Error).message,
          code: controller.signal.aborted ? 'TIMEOUT' : 'NETWORK',
        });
      } finally {
        clearTimeout(timer);
      }
    }) as unknown as EventListener;
    Object.defineProperty(window, cmdListenerSym, {
      value: onMainCommand,
      configurable: true,
      enumerable: false,
      writable: true,
    });
    window.addEventListener('KXC_MAIN_COMMAND', onMainCommand);
    const checkViewer = () => {
      syncViewerFromCookie();
    };
    window.addEventListener('focus', checkViewer);
    document.addEventListener('visibilitychange', checkViewer);
  },
});

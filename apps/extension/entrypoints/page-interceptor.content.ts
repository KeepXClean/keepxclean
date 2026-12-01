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
  getBridgeMessages,
  processGraphqlResponsePayload,
  resolveLocale,
  SlidingWindowTracker,
  ThreadDuplicateTracker,
  type CrowdBlockSnapshot,
  type FilterConfig,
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
    const windowTracker = new SlidingWindowTracker();
    const duplicateTracker = new ThreadDuplicateTracker();
    const healthTracker = new ParseHealthTracker({ emitOnFirstHealthy: true });
    let capturedBearerToken = DEFAULT_X_BEARER;
    const knownAuthorsByHandle = new Map<
      string,
      { uid: string; screenName: string; name?: string; avatarUrl?: string }
    >();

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

    function duplicateStateFingerprint(
      config: FilterConfig,
      snapshot: CrowdBlockSnapshot,
      viewerUid = ''
    ): string {
      return JSON.stringify({
        enabled: config.enabled,
        exemptFollowing: config.exemptFollowing,
        exemptFollowers: config.exemptFollowers,
        viewerUid,
        whitelistUids: config.whitelistUids,
        localBlocklistUids: config.localBlocklistUids,
        sceneModes: config.sceneModes,
        enableCloudKeywords: config.enableCloudKeywords,
        enabledCloudLangGroups: config.enabledCloudLangGroups,
        disabledCloudKeywordIds: config.disabledCloudKeywordIds,
        cloudKeywordExcludeWords: config.cloudKeywordExcludeWords,
        rules: config.rules,
        installedPacks: config.installedPacks,
        snapshotCounts: snapshot.counts,
        snapshotCloudKeywords: snapshot.cloudKeywords,
      });
    }

    let lastDuplicateStateFp = duplicateStateFingerprint(
      currentConfig,
      currentSnapshot,
      currentViewerUid
    );

    // Listen for config & crowd snapshot updates from ISOLATED content script
    window.addEventListener('KXC_SYNC_STATE', ((e: CustomEvent) => {
      let nextConfig = currentConfig;
      let nextSnapshot = currentSnapshot;
      try {
        if (e.detail?.config)
          nextConfig = validateConfigSilent(e.detail.config);
        if (e.detail?.crowdSnapshot)
          nextSnapshot = validateSnapshotSilent(e.detail.crowdSnapshot);
      } catch {
        return;
      }
      currentConfig = nextConfig;
      currentSnapshot = nextSnapshot;
      syncViewerFromCookie();
      const nextFp = duplicateStateFingerprint(
        currentConfig,
        currentSnapshot,
        currentViewerUid
      );
      if (nextFp !== lastDuplicateStateFp) {
        lastDuplicateStateFp = nextFp;
        duplicateTracker.clear();
      }
      try {
        window.localStorage.setItem(
          FAST_BOOT_CACHE_KEY,
          JSON.stringify({
            config: currentConfig,
            crowdSnapshot: currentSnapshot,
          })
        );
      } catch {
        // Ignore quota errors
      }
    }) as EventListener);

    // Notify ISOLATED script that MAIN world interceptor is ready for state sync
    window.dispatchEvent(new CustomEvent('KXC_INTERCEPTOR_READY'));

    function isTargetGraphqlUrl(url: string): boolean {
      return url.includes('/graphql/');
    }

    function inspectViewerPayload(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      payload: any
    ) {
      const viewerResult =
        payload?.data?.viewer?.user_results?.result ??
        payload?.data?.viewer?.user_result?.result;
      if (!viewerResult) {
        if (
          payload?.data &&
          typeof payload.data === 'object' &&
          'viewer' in payload.data &&
          !getTwidUid()
        ) {
          applyViewerUidChange('');
        }
        return;
      }
      const legacy = viewerResult.legacy ?? {};
      const core = viewerResult.core ?? {};
      const relCounts = viewerResult.relationship_counts ?? {};
      const restId = String(viewerResult.rest_id ?? legacy.id_str ?? '');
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

    // Scan inline SSR Relay ($R) script tags on initial document load
    const scannedScripts = new WeakSet<Element>();
    function scanSsrRelayScripts() {
      const scripts = document.querySelectorAll('script:not([src])');
      const fragments: string[] = [];
      scripts.forEach((script) => {
        if (scannedScripts.has(script)) return;
        const txt = script.textContent ?? '';
        if (!txt.includes('Result.Ok') || !txt.includes('\\"data\\"')) return;
        scannedScripts.add(script);

        const regex = /value:("(?:\\.|[^"\\])*")/g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(txt)) !== null) {
          try {
            const innerJsonStr = JSON.parse(match[1]) as string;
            if (
              typeof innerJsonStr === 'string' &&
              innerJsonStr.startsWith('{')
            ) {
              fragments.push(innerJsonStr);
            }
          } catch {
            // Ignore malformed script fragment
          }
        }
      });
      fragments.sort(
        (a, b) =>
          (b.includes('"viewer"') ? 1 : 0) - (a.includes('"viewer"') ? 1 : 0)
      );
      for (const fragment of fragments) {
        transformGraphqlJsonText(fragment, 'SSR_RELAY');
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scanSsrRelayScripts);
      window.addEventListener('load', scanSsrRelayScripts);
    } else {
      scanSsrRelayScripts();
    }

    function transformGraphqlJsonText(
      rawText: string,
      url: string,
      httpStatus?: number
    ): string {
      if (!rawText) return rawText;
      try {
        syncViewerFromCookie();
        const parsed = JSON.parse(rawText);
        if (url.includes('/Viewer') || parsed?.data?.viewer) {
          inspectViewerPayload(parsed);
        }

        const activeViewerUid = currentViewerUid || undefined;
        const processed = processGraphqlResponsePayload(
          parsed,
          url,
          window.location.pathname,
          currentConfig,
          currentSnapshot,
          windowTracker,
          duplicateTracker,
          activeViewerUid ? { viewerUid: activeViewerUid } : undefined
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
            }
          }
          while (knownAuthorsByHandle.size > 3000) {
            knownAuthorsByHandle.delete(
              knownAuthorsByHandle.keys().next().value!
            );
          }
        }

        if (
          processed.interceptedLogs.length > 0 ||
          hasDecisions ||
          hasAuthors
        ) {
          window.dispatchEvent(
            new CustomEvent('KXC_GRAPHQL_PROCESSED', {
              detail: {
                interceptedLogs: processed.interceptedLogs,
                decisionsByTweetId: processed.decisionsByTweetId,
                authorsByScreenName: processed.authorsByScreenName,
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
                  String(response?.id_str ?? response?.id ?? '') ===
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
          if (state.cachedText !== null) {
            try {
              return JSON.parse(state.cachedText);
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
            return JSON.parse(patched);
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

      const response = await origFetch.call(window, input, init);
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
          ok: { value: response.ok },
          redirected: { value: response.redirected },
          type: { value: response.type },
          url: { value: response.url },
        });
        return modifiedResponse;
      } catch {
        return response;
      }
    };

    // Only this bridge accesses X authentication; no credentials leave MAIN world.
    window.addEventListener('KXC_MAIN_COMMAND', (async (event: CustomEvent) => {
      const {
        command,
        targetUid,
        requestId,
        cursor,
        expectedViewer,
        screenName,
      } = event.detail ?? {};
      if (
        typeof requestId !== 'string' ||
        requestId.length > 100 ||
        ![
          'GET_VIEWER',
          'NATIVE_BLOCK_USER',
          'NATIVE_MUTE_USER',
          'FETCH_EXISTING_BLOCKS',
          'RESOLVE_USER_HANDLE',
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
        command === 'FETCH_EXISTING_BLOCKS' &&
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
                    String(u?.screen_name ?? '').toLowerCase() ===
                      targetLower && /^\d{1,25}$/.test(String(u?.id_str ?? ''))
                )
              : undefined;
            if (match) {
              const user = {
                uid: String(match.id_str),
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
        const isBlock = command === 'NATIVE_BLOCK_USER';
        const isMute = command === 'NATIVE_MUTE_USER';
        const isWriteUserAction = isBlock || isMute;
        const path = isBlock
          ? '/i/api/1.1/blocks/create.json'
          : isMute
            ? '/i/api/1.1/mutes/users/create.json'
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
          const returnedUid = String(data?.id_str ?? data?.id ?? '');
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
          const returnedUid = String(data?.id_str ?? data?.id ?? '');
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
            ids: data.ids.map(String),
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
    }) as unknown as EventListener);
    const checkViewer = () => {
      syncViewerFromCookie();
    };
    window.addEventListener('focus', checkViewer);
    document.addEventListener('visibilitychange', checkViewer);
  },
});

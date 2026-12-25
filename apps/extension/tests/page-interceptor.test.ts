import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
} from '@keepxclean/shared';

const GRAPHQL_URL =
  'https://x.com/i/api/graphql/abc123/HomeTimeline?variables=%7B%7D';

function makeTweetEntry(entryId: string, id: string, uid: string, text: string) {
  return {
    entryId,
    content: {
      itemContent: {
        tweet_results: {
          result: {
            rest_id: id,
            legacy: { full_text: text },
            core: {
              user_results: {
                result: {
                  rest_id: uid,
                  legacy: {
                    screen_name: `user_${uid}`,
                    name: `User ${uid}`,
                    statuses_count: 100,
                    followers_count: 500,
                    created_at: 'Wed Jan 01 00:00:00 +0000 2022',
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

function makeTimelinePayload(firstEntryId = 'tweet-1001') {
  return {
    data: {
      home: {
        home_timeline_urt: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                makeTweetEntry(firstEntryId, '1001', '100001', 'Clean post'),
                makeTweetEntry('promoted-tweet-1002', '1002', '100002', 'Ad'),
                makeTweetEntry('tweet-1003', '1003', '999999', 'Blocked post'),
              ],
            },
          ],
        },
      },
    },
  };
}

const entryIds = (payload: any): string[] =>
  payload?.data?.home?.home_timeline_urt?.instructions?.[0]?.entries?.map(
    (e: any) => e.entryId
  ) ?? [];

function createFakeBaseXhr() {
  let nextBody: string | ArrayBuffer | null = null;

  class FakeBaseXHR extends EventTarget {
    readyState = 0;
    status = 0;
    responseType: XMLHttpRequestResponseType = '';
    #body: string | ArrayBuffer | null = null;

    open(): void {
      this.readyState = 1;
      this.status = 0;
      this.#body = null;
    }
    setRequestHeader(): void {}
    send(): void {
      this.status = 200;
      this.#body = nextBody;
      this.readyState = 4;
      this.dispatchEvent(new Event('load'));
    }
    get response(): any {
      if (this.readyState !== 4) {
        return this.responseType === '' || this.responseType === 'text' ? '' : null;
      }
      if (this.responseType === 'json') {
        return typeof this.#body === 'string' ? JSON.parse(this.#body) : null;
      }
      return this.#body ?? '';
    }
    get responseText(): string {
      if (this.responseType !== '' && this.responseType !== 'text') {
        throw new DOMException('InvalidStateError', 'InvalidStateError');
      }
      return this.readyState === 4 && typeof this.#body === 'string' ? this.#body : '';
    }
  }

  return {
    FakeBaseXHR: FakeBaseXHR as unknown as typeof XMLHttpRequest,
    setNextBody: (body: string | ArrayBuffer | null) => {
      nextBody = body;
    },
  };
}

/** Simulates uBOL `json-prune-xhr-response`: prunes promoted entries with uBOL's response cache in `get response()`, and reads `this.response` in `get responseText()`. */
function installUbolJsonPruneXhr() {
  const BaseXHR = window.XMLHttpRequest;
  const states = new WeakMap<
    XMLHttpRequest,
    { url: string; lastResponseLength?: number; response?: unknown }
  >();
  const prune = (obj: any) => {
    const inst = obj?.data?.home?.home_timeline_urt?.instructions?.[0];
    if (Array.isArray(inst?.entries)) {
      inst.entries = inst.entries.filter(
        (e: any) => !String(e?.entryId ?? '').startsWith('promoted-tweet-')
      );
    }
  };

  window.XMLHttpRequest = class UbolPruneXHR extends BaseXHR {
    open(method: string, url: string | URL, ...rest: unknown[]): void {
      states.set(this, { url: String(url) });
      Reflect.apply(super.open, this, [method, url, ...rest]);
    }
    get response(): any {
      const inner = super.response;
      const state = states.get(this);
      if (!state || !state.url.includes('/graphql/')) return inner;
      const responseLength = typeof inner === 'string' ? inner.length : undefined;
      if (state.lastResponseLength !== responseLength) {
        state.response = undefined;
        state.lastResponseLength = responseLength;
      }
      if (state.response !== undefined) return state.response;
      if (typeof inner === 'string') {
        try {
          const parsed = JSON.parse(inner);
          prune(parsed);
          state.response = JSON.stringify(parsed);
        } catch {
          state.response = inner;
        }
        return state.response;
      }
      if (inner && typeof inner === 'object') prune(inner);
      state.response = inner;
      return state.response;
    }
    get responseText(): string {
      const response = this.response;
      return typeof response === 'string' ? response : super.responseText;
    }
  } as unknown as typeof XMLHttpRequest;
}

describe('page-interceptor XHR subclass & fetch Response hardening', () => {
  let origFetch: typeof window.fetch;
  let origXhr: typeof window.XMLHttpRequest;
  let main: () => void;

  beforeEach(async () => {
    origFetch = window.fetch;
    origXhr = window.XMLHttpRequest;
    vi.stubGlobal('defineContentScript', (def: unknown) => def);
    main = ((await import('../entrypoints/page-interceptor.content')).default as { main: () => void }).main;
  });

  afterEach(() => {
    window.fetch = origFetch;
    window.XMLHttpRequest = origXhr;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not treat nested or imprecise account IDs as real accounts', async () => {
    document.cookie = 'twid=u%3D777001';
    document.cookie = 'ct0=mock-session';
    const upstream = vi.fn(async () =>
      Response.json({
        ids: ['1234567890123456789', 123, ['456'], Number.MAX_SAFE_INTEGER + 1],
        next_cursor_str: '0',
        id_str: ['456'],
        blocking: true,
        muting: true,
      })
    );
    window.fetch = upstream;
    main();
    const send = (command: string) =>
      new Promise<{ ids?: string[]; ok: boolean; code?: string }>((resolve) => {
        const requestId = 'test-' + command;
        const handler = (event: Event) => {
          const result = (event as CustomEvent).detail;
          if (result.requestId !== requestId) return;
          window.removeEventListener('KXC_MAIN_RESULT', handler);
          resolve(result);
        };
        window.addEventListener('KXC_MAIN_RESULT', handler);
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_COMMAND', {
            detail: {
              command,
              requestId,
              expectedViewer: '777001',
              targetUid: '456',
            },
          })
        );
      });
    try {
      for (const command of ['FETCH_EXISTING_BLOCKS', 'FETCH_EXISTING_MUTES']) {
        const page = await send(command);
        expect(page.ok).toBe(true);
        expect(page.ids).toEqual(['1234567890123456789', '123', '', '']);
      }
      for (const command of ['NATIVE_BLOCK_USER', 'NATIVE_MUTE_USER']) {
        expect(await send(command)).toMatchObject({
          ok: false,
          code: 'UNCONFIRMED',
        });
      }
    } finally {
      document.cookie = 'twid=; Max-Age=0';
      document.cookie = 'ct0=; Max-Age=0';
    }
  });

  function syncBlockConfig() {
    const config = createDefaultConfig('standard');
    config.interceptionMode = 'strip';
    config.localBlocklistUids = {
      '999999': { uid: '999999', screenName: 'user_999999', addedAt: Date.now() },
    };
    window.dispatchEvent(
      new CustomEvent('KXC_SYNC_STATE', {
        detail: { config, crowdSnapshot: createDefaultCrowdSnapshot() },
      })
    );
  }

  for (const order of ['ubol-first', 'keepxclean-first'] as const) {
    it(`coexists with uBOL json-prune-xhr-response (${order}) for "" and "json" without RangeError`, () => {
      const { FakeBaseXHR, setNextBody } = createFakeBaseXhr();
      window.XMLHttpRequest = FakeBaseXHR;
      if (order === 'ubol-first') {
        installUbolJsonPruneXhr();
        main();
      } else {
        main();
        installUbolJsonPruneXhr();
      }
      syncBlockConfig();

      // responseType = ''
      setNextBody(JSON.stringify(makeTimelinePayload()));
      const textXhr = new window.XMLHttpRequest();
      textXhr.open('GET', GRAPHQL_URL, true);
      textXhr.send();
      expect(Object.prototype.hasOwnProperty.call(textXhr, 'responseText')).toBe(false);
      expect(textXhr.response).toBe(textXhr.responseText);
      expect(entryIds(JSON.parse(textXhr.responseText))).toEqual(['tweet-1001']);

      // responseType = 'json' (read after completion, matching XHR load handlers and avoiding uBOL's own pre-DONE null-cache quirk)
      setNextBody(JSON.stringify(makeTimelinePayload()));
      const jsonXhr = new window.XMLHttpRequest();
      jsonXhr.open('GET', GRAPHQL_URL);
      jsonXhr.responseType = 'json';
      jsonXhr.send();
      expect(jsonXhr.response).toBe(jsonXhr.response);
      expect(entryIds(jsonXhr.response)).toEqual(['tweet-1001']);
      expect(() => jsonXhr.responseText).toThrow(/InvalidStateError/);
    });
  }

  it('passes through pre-DONE non-text and arraybuffer responses and resets WeakMap cache on XHR reuse', () => {
    const { FakeBaseXHR, setNextBody } = createFakeBaseXhr();
    window.XMLHttpRequest = FakeBaseXHR;
    main();
    syncBlockConfig();

    const buf = new Uint8Array([1, 2, 3]).buffer;
    setNextBody(buf);
    const binXhr = new window.XMLHttpRequest();
    binXhr.open('GET', GRAPHQL_URL);
    binXhr.responseType = 'arraybuffer';
    expect(binXhr.response).toBeNull();
    binXhr.send();
    expect(binXhr.response).toBe(buf);

    const reuseXhr = new window.XMLHttpRequest();
    setNextBody(JSON.stringify(makeTimelinePayload('tweet-1001')));
    reuseXhr.open('GET', GRAPHQL_URL);
    reuseXhr.send();
    expect(entryIds(JSON.parse(reuseXhr.responseText))).toEqual(['tweet-1001', 'promoted-tweet-1002']);

    setNextBody(JSON.stringify(makeTimelinePayload('tweet-2001')));
    reuseXhr.open('GET', GRAPHQL_URL);
    reuseXhr.responseType = 'json';
    reuseXhr.send();
    expect(reuseXhr.response).toBe(reuseXhr.response);
    expect(entryIds(reuseXhr.response)).toEqual(['tweet-2001', 'promoted-tweet-1002']);
  });

  it('window.fetch preserves response metadata and drops stale content-encoding/content-length', async () => {
    const rawBody = JSON.stringify(makeTimelinePayload());
    const upstream = new Response(rawBody, {
      status: 200,
      statusText: 'OK',
      headers: {
        'content-type': 'application/json',
        'content-encoding': 'gzip',
        'content-length': String(rawBody.length),
      },
    });
    Object.defineProperties(upstream, {
      url: { value: GRAPHQL_URL },
      redirected: { value: true },
      type: { value: 'cors' },
    });

    window.fetch = vi.fn(async () => upstream) as unknown as typeof window.fetch;
    main();
    syncBlockConfig();

    const res = await window.fetch(GRAPHQL_URL);
    expect(res).not.toBe(upstream);
    expect(res.url).toBe(GRAPHQL_URL);
    expect(res.ok).toBe(true);
    expect(res.redirected).toBe(true);
    expect(res.type).toBe('cors');
    for (const prop of ['ok', 'redirected', 'type', 'url'] as const) {
      expect(Object.getOwnPropertyDescriptor(res, prop)?.configurable).toBe(
        true
      );
    }
    expect(res.headers.has('content-encoding')).toBe(false);
    expect(res.headers.has('content-length')).toBe(false);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(entryIds(await res.json())).toEqual(['tweet-1001', 'promoted-tweet-1002']);
  });

  it('FETCH_TWEET_DETAIL resolves via X router preload context while ignoring intermediate TweetResultByRestId', async () => {
    document.cookie = 'twid=u%3D777001';
    document.cookie = 'ct0=test_csrf_token_123';
    const focalId = '2128136924430991456';
    const replyId = '2128139999999999999';

    const detailBody = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                makeTweetEntry(`tweet-${focalId}`, focalId, '439862', 'Root post'),
                makeTweetEntry(`tweet-${replyId}`, replyId, '888111', 'Thoughtful reply in Quick Peek'),
              ],
            },
          ],
        },
      },
    };

    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/TweetResultByRestId')) {
        return new Response(
          JSON.stringify({ data: { tweet_result_by_rest_id: { rest_id: focalId } } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/TweetDetail')) {
        return new Response(JSON.stringify(detailBody), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof window.fetch;

    main();

    const preloadedPaths: string[] = [];
    const appRoot = document.createElement('div');
    appRoot.id = 'root';
    Object.defineProperty(appRoot, '__reactFiber$kxc_test', {
      configurable: true,
      enumerable: true,
      value: {
        memoizedProps: {
          value: {
            preloadOnPress: (p: string) => {
              preloadedPaths.push(`press:${p}`);
              void window.fetch(
                `https://api.x.com/graphql/BK_LnVmpsT-KpZf-qBqjAA/TweetResultByRestId?variables=${encodeURIComponent(JSON.stringify({ restId: focalId }))}`
              );
            },
            preload: (p: string) => {
              preloadedPaths.push(`preload:${p}`);
              setTimeout(() => {
                void window.fetch(
                  `https://api.x.com/graphql/rA-8SZt4BD-nkmdTlfaFZQ/TweetDetail?variables=${encodeURIComponent(JSON.stringify({ focalTweetId: focalId }))}`
                );
              }, 10);
            },
          },
        },
      },
    });
    document.body.appendChild(appRoot);

    const resultPromise = new Promise<Record<string, any>>((resolve) => {
      const handler = (ev: Event) => {
        const detail = (ev as CustomEvent).detail;
        if (detail?.requestId === 'req-preload-1') {
          window.removeEventListener('KXC_MAIN_RESULT', handler);
          resolve(detail);
        }
      };
      window.addEventListener('KXC_MAIN_RESULT', handler);
    });

    window.dispatchEvent(
      new CustomEvent('KXC_MAIN_COMMAND', {
        detail: {
          command: 'FETCH_TWEET_DETAIL',
          requestId: 'req-preload-1',
          focalTweetId: focalId,
          loadMode: 'manual',
          screenName: 'OpenAI',
        },
      })
    );

    const res = await resultPromise;
    expect(res.ok).toBe(true);
    expect(preloadedPaths).toEqual([
      `press:/OpenAI/status/${focalId}`,
      `preload:/OpenAI/status/${focalId}`,
    ]);
    expect(res.quickPeekThread.focalTweetId).toBe(focalId);
    expect(
      res.quickPeekThread.cleanReplies.map((r: { tweetId: string }) => r.tweetId)
    ).toEqual([replyId]);

    appRoot.remove();
  });

  it('FETCH_TWEET_DETAIL resolves lazy x-web Vite TweetDetail chunk via __vite__mapDeps when router fiber is absent', async () => {
    document.cookie = 'twid=u%3D777002';
    document.cookie = 'ct0=test_csrf_token_456';
    const focalId = '2129000000000000001';
    const replyId = '2129000000000000099';

    const scriptEl = document.createElement('script');
    scriptEl.setAttribute(
      'src',
      'https://abs.twimg.com/x-web/x-web/assets/BrzBXrLi.js'
    );
    document.head.appendChild(scriptEl);

    const routerJs = `
      const m = () => {}; m.f=["assets/other.js","assets/D_bpDTvZ.js"];
      function preloadConversation(){ return E(()=>import("./D_bpDTvZ.js"),__vite__mapDeps([1])); }
    `;
    const convChunkJs =
      'var op={params:{id:`rA-8SZt4BD-nkmdTlfaFZQ`,metadata:{},name:`TweetDetail`,operationKind:`query`,text:null,providedVariables:{__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider:ge}}};';

    const detailBody = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                makeTweetEntry(`tweet-${focalId}`, focalId, '439862', 'Lazy root'),
                makeTweetEntry(`tweet-${replyId}`, replyId, '888222', 'Reply via x-web fallback'),
              ],
            },
          ],
        },
      },
    };

    const fetchedUrls: string[] = [];
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      fetchedUrls.push(url);
      if (url.endsWith('/assets/BrzBXrLi.js')) {
        return new Response(routerJs, { status: 200 });
      }
      if (url.endsWith('/assets/D_bpDTvZ.js')) {
        return new Response(convChunkJs, { status: 200 });
      }
      if (url.startsWith('https://api.x.com/graphql/rA-8SZt4BD-nkmdTlfaFZQ/TweetDetail')) {
        return new Response(JSON.stringify(detailBody), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof window.fetch;

    main();

    const resultPromise = new Promise<Record<string, any>>((resolve) => {
      const handler = (ev: Event) => {
        const detail = (ev as CustomEvent).detail;
        if (detail?.requestId === 'req-xweb-lazy-1') {
          window.removeEventListener('KXC_MAIN_RESULT', handler);
          resolve(detail);
        }
      };
      window.addEventListener('KXC_MAIN_RESULT', handler);
    });

    window.dispatchEvent(
      new CustomEvent('KXC_MAIN_COMMAND', {
        detail: {
          command: 'FETCH_TWEET_DETAIL',
          requestId: 'req-xweb-lazy-1',
          focalTweetId: focalId,
          loadMode: 'manual',
        },
      })
    );

    const res = await resultPromise;
    expect(res.ok).toBe(true);
    expect(
      fetchedUrls.some((u) =>
        u.startsWith('https://api.x.com/graphql/rA-8SZt4BD-nkmdTlfaFZQ/TweetDetail')
      )
    ).toBe(true);
    expect(
      res.quickPeekThread.cleanReplies.map((r: { tweetId: string }) => r.tweetId)
    ).toEqual([replyId]);

    scriptEl.remove();
  });

  it('v0.8.0: resolves GraphQL mutation queryId from bundle for NATIVE_TWEET_ACTION (including 139 idempotent & 226 ACTION_BLOCKED) and handles NATIVE_FOLLOW_USER via REST 1.1', async () => {
    document.cookie = 'twid=u%3D123456; ct0=test_csrf_token';

    const scriptEl = document.createElement('script');
    scriptEl.src = 'https://abs.twimg.com/responsive-web/client-web/api.test123.js';
    document.head.appendChild(scriptEl);

    const bundleJs = `const ops=[{queryId:"FavQid1234567890",operationName:"FavoriteTweet"},{queryId:"BmQid1234567890",operationName:"CreateBookmark"}];`;
    const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push({ url, method: init?.method, body: init?.body });
      if (url.endsWith('/api.test123.js')) {
        return new Response(bundleJs, { status: 200 });
      }
      if (url.includes('/graphql/FavQid1234567890/FavoriteTweet')) {
        return new Response(
          JSON.stringify({ errors: [{ code: 139, message: 'Already favorited' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/graphql/BmQid1234567890/CreateBookmark')) {
        return new Response(
          JSON.stringify({ errors: [{ code: 226, message: 'Automated request' }] }),
          { status: 403, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/i/api/1.1/friendships/create.json')) {
        return new Response(JSON.stringify({ id_str: '9001', following: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof window.fetch;

    main();

    const dispatchCmd = (detail: Record<string, unknown>) =>
      new Promise<Record<string, any>>((resolve) => {
        const handler = (ev: Event) => {
          const d = (ev as CustomEvent).detail;
          if (d?.requestId === detail.requestId) {
            window.removeEventListener('KXC_MAIN_RESULT', handler);
            resolve(d);
          }
        };
        window.addEventListener('KXC_MAIN_RESULT', handler);
        window.dispatchEvent(new CustomEvent('KXC_MAIN_COMMAND', { detail }));
      });

    // 1. FavoriteTweet resolves queryId from bundle and treats error 139 as idempotent success
    const favRes = await dispatchCmd({
      command: 'NATIVE_TWEET_ACTION',
      requestId: 'req-fav-1',
      tweetId: '777001',
      tweetAction: 'favorite',
    });
    expect(favRes.ok).toBe(true);
    expect(favRes.actionState).toEqual({
      kind: 'tweet',
      tweetId: '777001',
      action: 'favorite',
      active: true,
    });

    // 2. CreateBookmark hitting 403/226 maps cleanly to ACTION_BLOCKED
    const bmRes = await dispatchCmd({
      command: 'NATIVE_TWEET_ACTION',
      requestId: 'req-bm-1',
      tweetId: '777001',
      tweetAction: 'bookmark',
    });
    expect(bmRes.ok).toBe(false);
    expect(bmRes.code).toBe('ACTION_BLOCKED');

    // 3. Follow user calls REST 1.1 friendships/create.json
    const followRes = await dispatchCmd({
      command: 'NATIVE_FOLLOW_USER',
      requestId: 'req-follow-1',
      targetUid: '9001',
      follow: true,
    });
    expect(followRes.ok).toBe(true);
    expect(followRes.actionState).toEqual({
      kind: 'follow',
      targetUid: '9001',
      following: true,
    });
    expect(
      calls.some(
        (c) =>
          c.url.includes('/i/api/1.1/friendships/create.json') &&
          c.method === 'POST' &&
          String(c.body).includes('user_id=9001')
      )
    ).toBe(true);

    scriptEl.remove();
  });

  it('x-web: captures self-removing SSR $R["tsr"] scripts via MutationObserver, handles viewer_v2, fetch blocks, non-persisted /graphql, and userAboutAccountHoverCardContentQuery', async () => {
    document.cookie = 'twid=u%3D555001; ct0=xweb_csrf_token';

    const origReadyState = Object.getOwnPropertyDescriptor(document, 'readyState');
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'loading',
    });

    const scriptEl = document.createElement('script');
    scriptEl.src = 'https://abs.twimg.com/x-web/x-web/entry-client-dh7RZk8v.js';
    document.head.appendChild(scriptEl);

    const aboutChunkUrl = 'https://abs.twimg.com/x-web/x-web/assets/H_Z6HMfw.js';
    const bmJs = `const Oe=la(()=>E(()=>import("./assets/H_Z6HMfw.js"),__vite__mapDeps([2])),"UserAboutAccountHoverCardContent");const Bm={params:{id:\`9559L3Eb62SZndMSVHIeNw\`,metadata:{},name:\`BookmarkAdd\`,operationKind:\`mutation\`,text:null}};const Unf={params:{id:\`jd_5MSDRzKH4MJ3c4BmrqQ\`,metadata:{},name:\`likeButtonControlUnfavoriteMutation\`,operationKind:\`mutation\`,text:null}};`;
    const aboutChunkJs = `const I={params:{id:\`ke5rbBICeaUiVPXldR8_5Q\`,metadata:{},name:\`userAboutAccountHoverCardContentQuery\`,operationKind:\`query\`,text:null}};`;

    const fetchedUrls: string[] = [];
    const fetchedBodies = new Map<string, string>();
    let bookmarkApiAttempts = 0;
    window.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      fetchedUrls.push(url);
      if (typeof init?.body === 'string') {
        fetchedBodies.set(url, init.body);
      }
      if (url.endsWith('/entry-client-dh7RZk8v.js')) {
        return new Response(bmJs, { status: 200 });
      }
      if (url === aboutChunkUrl) {
        return new Response(aboutChunkJs, { status: 200 });
      }
      if (url.startsWith('https://api.x.com/graphql/9559L3Eb62SZndMSVHIeNw/BookmarkAdd')) {
        bookmarkApiAttempts += 1;
        return new Response('upstream error', { status: 500 });
      }
      if (url.endsWith('/i/api/graphql/9559L3Eb62SZndMSVHIeNw/BookmarkAdd')) {
        return new Response(JSON.stringify({ data: { tweet_bookmark_put: 'Done' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('https://api.x.com/graphql/jd_5MSDRzKH4MJ3c4BmrqQ/likeButtonControlUnfavoriteMutation')) {
        return new Response(JSON.stringify({ data: { unfavorite_tweet: 'Done' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('https://api.x.com/graphql/ke5rbBICeaUiVPXldR8_5Q/userAboutAccountHoverCardContentQuery')) {
        return new Response(
          JSON.stringify({
            data: {
              user_result_by_screen_name: {
                result: {
                  rest_id: '900888',
                  core: { screen_name: 'xweb_target' },
                  about_profile: { account_based_in: 'Japan', username_changes: { count: 2 } },
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.x.com/graphql') {
        return new Response(
          JSON.stringify({
            data: {
              viewer_v2: {
                user_results: {
                  result: {
                    rest_id: '555001',
                    core: { screen_name: 'xweb_viewer', created_at_ms: 1577836800000 },
                    relationship_counts: { followers: 321 },
                  },
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/blocks/create.json')) {
        return new Response(
          JSON.stringify({ id_str: '900888', blocking: true }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof window.fetch;

    const graphqlEvents: Array<Record<string, any>> = [];
    const viewerEvents: Array<Record<string, any>> = [];
    const nativeBlockEvents: Array<Record<string, any>> = [];
    const onGql = (e: Event) => graphqlEvents.push((e as CustomEvent).detail);
    const onViewer = (e: Event) => viewerEvents.push((e as CustomEvent).detail);
    const onBlock = (e: Event) => nativeBlockEvents.push((e as CustomEvent).detail);
    window.addEventListener('KXC_GRAPHQL_PROCESSED', onGql);
    window.addEventListener('KXC_VIEWER_DETECTED', onViewer);
    window.addEventListener('KXC_NATIVE_BLOCK_DETECTED', onBlock);

    try {
      main();

      // 1. Append an inline TanStack Start SSR script and immediately remove it (mimics document.currentScript.remove())
      const ssrInnerJson = JSON.stringify({
        data: {
          user_result_by_screen_name: {
            result: {
              __typename: 'User',
              rest_id: '900888',
              core: { screen_name: 'xweb_target', name: 'XWeb Target' },
              profile_user_originals_timeline: {
                timeline: {
                  instructions: [
                    {
                      __typename: 'TimelineAddEntries',
                      entries: [
                        {
                          entry_id: 'tweet-2130999000111',
                          content: {
                            __typename: 'TimelineTimelineItem',
                            content: {
                              __typename: 'TimelineTweet',
                              tweet_results: {
                                rest_id: '2130999000111',
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '2130999000111',
                                  details: { full_text: 'SSR streamed x-web post', created_at_ms: 1796843315000 },
                                  core: {
                                    user_results: {
                                      result: {
                                        __typename: 'User',
                                        rest_id: '900888',
                                        core: { screen_name: 'xweb_target', name: 'XWeb Target' },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
        },
      });
      const ssrScript = document.createElement('script');
      ssrScript.textContent = `(self.$R=self.$R||{})["tsr"]={21:{next(){}}};($R=>$R[21].next($R[23]={kind:1,requestId:2,key:"PZRk{\\"__relay_internal__pv__replydownvoteenabledrelayprovider\\":false}",value:{kind:"Result.Ok",value:${JSON.stringify(ssrInnerJson)}}}))($R["tsr"]);document.currentScript&&document.currentScript.remove()`;
      document.body.appendChild(ssrScript);
      if (ssrScript.isConnected) ssrScript.remove();

      // Flush MutationObserver microtask
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 10));

      // Pre-sync pass hydrates decisions/authors with zero premature logs and without mutating trackers
      expect(
        graphqlEvents.some((ev) => Boolean(ev.decisionsByTweetId?.['2130999000111']))
      ).toBe(true);
      expect(graphqlEvents[graphqlEvents.length - 1]?.interceptedLogs).toEqual([]);

      // First KXC_SYNC_STATE executes the single authoritative SSR pass with synced config:
      // 1) blocked SSR tweet produces exactly 1 interception log (no log loss on boot race)
      // 2) sliding window count is only recorded once (does NOT false-trigger maxPostsInWindow: 1)
      const beforeSyncCount = graphqlEvents.length;
      const syncCfg = createDefaultConfig('standard');
      syncCfg.localBlocklistUids = {
        '900888': { uid: '900888', screenName: 'xweb_target', addedAt: Date.now() },
      };
      syncCfg.rules.highFrequency = {
        ...syncCfg.rules.highFrequency,
        enabled: true,
        slidingWindowEnabled: true,
        slidingWindowHours: 1,
        slidingWindowMaxTweets: 1,
      };
      window.dispatchEvent(
        new CustomEvent('KXC_SYNC_STATE', {
          detail: {
            config: syncCfg,
            crowdSnapshot: createDefaultCrowdSnapshot(),
          },
        })
      );
      expect(graphqlEvents.length).toBe(beforeSyncCount + 1);
      const replayEvent = graphqlEvents[graphqlEvents.length - 1];
      expect(replayEvent?.interceptedLogs).toHaveLength(1);
      expect(replayEvent?.interceptedLogs?.[0]?.tweetId).toBe('2130999000111');
      expect(replayEvent?.decisionsByTweetId?.['2130999000111']?.decision.ruleId).toBe(
        'local_blocklist'
      );

      // 2. Non-persisted POST https://api.x.com/graphql + viewer_v2
      await window.fetch('https://api.x.com/graphql', { method: 'POST', body: '{}' });
      await new Promise((r) => setTimeout(r, 10));
      expect(
        viewerEvents.some(
          (v) => v.restId === '555001' && v.screenName === 'xweb_viewer'
        )
      ).toBe(true);

      // 3. Native block via window.fetch (/blocks/create.json)
      await window.fetch('https://api.x.com/1.1/blocks/create.json', {
        method: 'POST',
        body: 'user_id=900888',
      });
      await new Promise((r) => setTimeout(r, 10));
      expect(nativeBlockEvents.some((b) => b.targetUid === '900888')).toBe(true);

      // 4. FETCH_ABOUT_ACCOUNT resolves x-web lazy userAboutAccountHoverCardContentQuery
      const aboutRes = await new Promise<Record<string, any>>((resolve) => {
        const handler = (ev: Event) => {
          const d = (ev as CustomEvent).detail;
          if (d?.requestId === 'req-xweb-about-1') {
            window.removeEventListener('KXC_MAIN_RESULT', handler);
            resolve(d);
          }
        };
        window.addEventListener('KXC_MAIN_RESULT', handler);
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_COMMAND', {
            detail: {
              command: 'FETCH_ABOUT_ACCOUNT',
              requestId: 'req-xweb-about-1',
              targetUid: '900888',
              screenName: 'xweb_target',
            },
          })
        );
      });
      expect(aboutRes.ok).toBe(true);
      expect(aboutRes.aboutAccount?.basedIn).toBe('Japan');
      expect(aboutRes.aboutAccount?.usernameChangeCount).toBe(2);
      expect(
        fetchedUrls.some((u) =>
          u.startsWith(
            'https://api.x.com/graphql/ke5rbBICeaUiVPXldR8_5Q/userAboutAccountHoverCardContentQuery'
          )
        )
      ).toBe(true);

      // 5. NATIVE_TWEET_ACTION resolves x-web Relay mutation aliases (`BookmarkAdd` + `likeButtonControlUnfavoriteMutation`),
      //    sends camelCase `{ tweetId }`, and falls back from api.x.com 500 to same-origin /i/api
      const runCmd = (detail: Record<string, unknown>) =>
        new Promise<Record<string, any>>((resolve) => {
          const handler = (ev: Event) => {
            const d = (ev as CustomEvent).detail;
            if (d?.requestId === detail.requestId) {
              window.removeEventListener('KXC_MAIN_RESULT', handler);
              resolve(d);
            }
          };
          window.addEventListener('KXC_MAIN_RESULT', handler);
          window.dispatchEvent(new CustomEvent('KXC_MAIN_COMMAND', { detail }));
        });
      const bmRes = await runCmd({
        command: 'NATIVE_TWEET_ACTION',
        requestId: 'req-xweb-bm-1',
        tweetId: '2130999000111',
        tweetAction: 'bookmark',
      });
      expect(bmRes.ok).toBe(true);
      expect(bookmarkApiAttempts).toBe(1);
      const bmBody = fetchedBodies.get(
        'https://api.x.com/graphql/9559L3Eb62SZndMSVHIeNw/BookmarkAdd'
      );
      expect(JSON.parse(bmBody ?? '{}')).toEqual({
        variables: { tweetId: '2130999000111' },
        queryId: '9559L3Eb62SZndMSVHIeNw',
      });

      const unfavRes = await runCmd({
        command: 'NATIVE_TWEET_ACTION',
        requestId: 'req-xweb-unfav-1',
        tweetId: '2130999000111',
        tweetAction: 'unfavorite',
      });
      expect(unfavRes.ok).toBe(true);
      const unfavBody = fetchedBodies.get(
        'https://api.x.com/graphql/jd_5MSDRzKH4MJ3c4BmrqQ/likeButtonControlUnfavoriteMutation'
      );
      expect(JSON.parse(unfavBody ?? '{}')).toEqual({
        variables: { tweetId: '2130999000111' },
        queryId: 'jd_5MSDRzKH4MJ3c4BmrqQ',
      });
    } finally {
      window.removeEventListener('KXC_GRAPHQL_PROCESSED', onGql);
      window.removeEventListener('KXC_VIEWER_DETECTED', onViewer);
      window.removeEventListener('KXC_NATIVE_BLOCK_DETECTED', onBlock);
      if (origReadyState) {
        Object.defineProperty(document, 'readyState', origReadyState);
      }
      scriptEl.remove();
    }
  });
});

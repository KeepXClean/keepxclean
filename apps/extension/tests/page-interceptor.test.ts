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
});

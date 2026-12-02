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
});

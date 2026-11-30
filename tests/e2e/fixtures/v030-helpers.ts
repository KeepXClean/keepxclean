/**
 * KeepXClean v0.3.0 — Shared Opaque-Box E2E Fixture & Harness Helpers
 *
 * Extends `v020-helpers.ts` & `browser-env.ts` without modifying existing v0.2.0 fixtures.
 * Zero Vitest imports; 100% deterministic, offline, parallel-safe.
 */

import type {
  ExtractedAuthor,
  ExtractedTweet,
  FilterPresetId,
  FocalTweetAuthor,
  TimelineFeed,
  TweetScene,
} from '@keepxclean/shared';
import {
  createVirtualBrowser,
  FetchMock,
  validateBrandLogoSvg,
  validateBrandTokens,
  type VirtualBrowserInstance,
} from './browser-env';
import {
  applyServerMigrations,
  bootBackgroundHarness,
  createMockChromeEnv,
  createSqliteD1Adapter,
  fileExists,
  getExpectedRepoVersion,
  installDialogModalPolyfill,
  installVirtualDomGlobals,
  mountExtensionComponent,
  REPO_ROOT,
  requireExport,
  requireFile,
  requireModule,
} from './v020-helpers';

export {
  REPO_ROOT,
  requireExport,
  requireModule,
  requireFile,
  fileExists,
  getExpectedRepoVersion,
  createVirtualBrowser,
  FetchMock,
  validateBrandLogoSvg,
  validateBrandTokens,
  createMockChromeEnv,
  installVirtualDomGlobals,
  installDialogModalPolyfill,
  bootBackgroundHarness,
  mountExtensionComponent,
  createSqliteD1Adapter,
  applyServerMigrations,
};

// ============================================================================
// 1. v0.3.0 X GraphQL URLs & Snowflake Timestamp Helpers
// ============================================================================

export const V030_GRAPHQL_URLS = {
  forYou: 'https://x.com/i/api/graphql/kxcForYou01/HomeTimeline',
  following: 'https://x.com/i/api/graphql/kxcFollow02/HomeLatestTimeline',
  tweetDetail: 'https://x.com/i/api/graphql/kxcDetail03/TweetDetail',
  search: 'https://x.com/i/api/graphql/kxcSearch04/SearchTimeline',
  bookmarks: 'https://x.com/i/api/graphql/kxcBookmarks05/Bookmarks',
  bookmarkFolder: 'https://x.com/i/api/graphql/kxcBmFolder06/BookmarkFolderTimeline',
  bookmarkSearch: 'https://x.com/i/api/graphql/kxcBmSearch07/BookmarkSearchTimeline',
  listsLatest: 'https://x.com/i/api/graphql/kxcListLatest08/ListLatestTweetsTimeline',
  listsRanked: 'https://x.com/i/api/graphql/kxcListRanked09/ListRankedTweetsTimeline',
  userArticles: 'https://x.com/i/api/graphql/kxcUserArticles10/UserArticles',
  viewer: 'https://x.com/i/api/graphql/kxcViewer11/Viewer',
} as const;

export const TWITTER_SNOWFLAKE_EPOCH_MS = 1288834974657n;

/**
 * Encodes a real millisecond timestamp (>= Nov 2010) into a valid 64-bit X Snowflake tweet ID.
 */
export function encodeSnowflakeTweetId(timestampMs: number, sequence = 1): string {
  const tsBig = BigInt(Math.floor(timestampMs));
  const delta = tsBig > TWITTER_SNOWFLAKE_EPOCH_MS ? tsBig - TWITTER_SNOWFLAKE_EPOCH_MS : 1n;
  const workerBits = 1n << 12n;
  const seqBits = BigInt(Math.max(0, sequence) & 0xfff);
  return ((delta << 22n) | workerBits | seqBits).toString();
}

// ============================================================================
// 2. v0.3.0 Engine Factories (`makeV030Author`, `makeV030Tweet`)
// ============================================================================

export function makeV030Author(
  overrides: Partial<ExtractedAuthor> = {}
): ExtractedAuthor {
  const accountAgeDays = overrides.accountAgeDays ?? 365;
  const statusesCount =
    overrides.statusesCount ??
    (overrides.dailyTweetRate !== undefined
      ? Math.round(overrides.dailyTweetRate * Math.max(1, accountAgeDays))
      : 180);
  const dailyTweetRate =
    overrides.dailyTweetRate ?? statusesCount / Math.max(1, accountAgeDays);
  const followersCount = overrides.followersCount ?? 1200;
  const friendsCount = overrides.friendsCount ?? 250;
  const followRatio =
    overrides.followRatio ?? friendsCount / Math.max(1, followersCount);

  return {
    restId: overrides.restId ?? '300001',
    screenName: overrides.screenName ?? 'v030_user',
    name: overrides.name ?? 'V030 User',
    bio: overrides.bio ?? 'Software engineer & reader.',
    bioUrls: overrides.bioUrls ? [...overrides.bioUrls] : [],
    createdAt: overrides.createdAt ?? 'Mon Jan 01 00:00:00 +0000 2024',
    accountAgeDays,
    statusesCount,
    dailyTweetRate,
    followersCount,
    friendsCount,
    followRatio,
    mediaCount: overrides.mediaCount ?? 25,
    favouritesCount: overrides.favouritesCount ?? 500,
    isBlueVerified: overrides.isBlueVerified ?? false,
    following: overrides.following ?? false,
    ...(overrides.followedBy !== undefined
      ? { followedBy: overrides.followedBy }
      : {}),
    ...(overrides.verifiedType !== undefined
      ? { verifiedType: overrides.verifiedType }
      : {}),
    defaultProfileImage: overrides.defaultProfileImage ?? false,
    ...(overrides.avatarUrl ? { avatarUrl: overrides.avatarUrl } : {}),
  };
}

export function makeV030Tweet(
  overrides: Partial<ExtractedTweet> = {}
): ExtractedTweet {
  const scene: TweetScene = overrides.scene ?? 'timeline';
  const isReply = overrides.isReply ?? scene === 'reply';
  const author = overrides.author
    ? makeV030Author(overrides.author)
    : makeV030Author();

  const out: ExtractedTweet = {
    tweetId: overrides.tweetId ?? encodeSnowflakeTweetId(1_760_000_000_000, 1),
    ...(overrides.createdAtMs !== undefined
      ? { createdAtMs: overrides.createdAtMs }
      : {}),
    text: overrides.text ?? 'Thoughtful engineering thread on distributed systems.',
    ...(overrides.retweetedText !== undefined
      ? { retweetedText: overrides.retweetedText }
      : {}),
    ...(overrides.quotedText !== undefined
      ? { quotedText: overrides.quotedText }
      : {}),
    lang: overrides.lang ?? 'en',
    hasMedia: overrides.hasMedia ?? false,
    urls: overrides.urls ? [...overrides.urls] : [],
    ...(overrides.retweetedUrls
      ? { retweetedUrls: [...overrides.retweetedUrls] }
      : {}),
    ...(overrides.quotedUrls ? { quotedUrls: [...overrides.quotedUrls] } : {}),
    hashtagCount: overrides.hashtagCount ?? 0,
    cashtagCount: overrides.cashtagCount ?? 0,
    isPromoted: overrides.isPromoted ?? false,
    isReply,
    ...(overrides.inReplyToTweetId !== undefined
      ? { inReplyToTweetId: overrides.inReplyToTweetId }
      : {}),
    ...(overrides.inReplyToUserId !== undefined
      ? { inReplyToUserId: overrides.inReplyToUserId }
      : {}),
    ...(overrides.focalTweetId !== undefined
      ? { focalTweetId: overrides.focalTweetId }
      : {}),
    ...(overrides.conversationTrusted !== undefined
      ? { conversationTrusted: overrides.conversationTrusted }
      : {}),
    replyCount: overrides.replyCount ?? 2,
    favoriteCount: overrides.favoriteCount ?? 12,
    viewCount: overrides.viewCount ?? 800,
    scene,
    ...(overrides.timelineFeed !== undefined
      ? { timelineFeed: overrides.timelineFeed as TimelineFeed }
      : {}),
    author,
    ...(overrides.retweetedAuthor
      ? { retweetedAuthor: makeV030Author(overrides.retweetedAuthor) }
      : {}),
    ...(overrides.quotedAuthor
      ? { quotedAuthor: makeV030Author(overrides.quotedAuthor) }
      : {}),
    ...(overrides.focalAuthor
      ? { focalAuthor: { ...overrides.focalAuthor } as FocalTweetAuthor }
      : {}),
  };

  return out;
}

// ============================================================================
// 3. v0.3.0 X GraphQL Payload Builders (Conversation Modules, Bookmarks, Lists, Viewer)
// ============================================================================

export interface V030GraphqlAuthorInput {
  restId: string;
  screenName: string;
  name?: string;
  bio?: string;
  bioUrls?: string[];
  profileUrl?: string;
  followersCount?: number;
  friendsCount?: number;
  following?: boolean;
  followedBy?: boolean;
  verifiedType?: 'Business' | 'Government' | string;
  statusesCount?: number;
  dailyTweetRate?: number;
  accountAgeDays?: number;
  createdAt?: string;
  isBlueVerified?: boolean;
  defaultProfileImage?: boolean;
  avatarUrl?: string;
  mediaCount?: number;
  favouritesCount?: number;
}

export interface V030GraphqlTweetInput {
  tweetId: string;
  text: string;
  author: V030GraphqlAuthorInput;
  tweetCreatedAt?: string;
  tweetCreatedAtMs?: number;
  noteTweetText?: string;
  lang?: string;
  urls?: string[];
  hashtags?: string[];
  cashtags?: string[];
  hasMedia?: boolean;
  isPromoted?: boolean;
  inReplyToTweetId?: string;
  inReplyToUserId?: string;
  replyCount?: number;
  favoriteCount?: number;
  viewCount?: number;
  quotedTweet?: V030GraphqlTweetInput;
  retweetedTweet?: V030GraphqlTweetInput;
  wrapVisibility?: boolean;
  entryId?: string;
}

export function buildV030GraphqlUserResult(
  author: V030GraphqlAuthorInput
): Record<string, unknown> {
  const accountAgeDays = author.accountAgeDays ?? 365;
  const statusesCount =
    author.statusesCount ??
    (author.dailyTweetRate !== undefined
      ? Math.round(author.dailyTweetRate * Math.max(1, accountAgeDays))
      : 120);
  const createdAt =
    author.createdAt ??
    new Date(Date.now() - accountAgeDays * 86_400_000).toUTCString();

  const descriptionUrls = (author.bioUrls ?? []).map((u) => ({
    expanded_url: u,
    url: 'https://t.co/mockbio',
    display_url: u,
  }));
  const profileUrls = author.profileUrl
    ? [
        {
          expanded_url: author.profileUrl,
          url: 'https://t.co/mockurl',
          display_url: author.profileUrl,
        },
      ]
    : [];

  return {
    __typename: 'User',
    rest_id: author.restId,
    is_blue_verified: author.isBlueVerified ?? false,
    ...(author.verifiedType
      ? { verification: { verified_type: author.verifiedType } }
      : {}),
    legacy: {
      screen_name: author.screenName,
      name: author.name ?? author.screenName,
      description: author.bio ?? '',
      created_at: createdAt,
      statuses_count: statusesCount,
      followers_count: author.followersCount ?? 1200,
      friends_count: author.friendsCount ?? 250,
      media_count: author.mediaCount ?? 20,
      favourites_count: author.favouritesCount ?? 400,
      following: author.following ?? false,
      ...(author.followedBy !== undefined
        ? { followed_by: author.followedBy }
        : {}),
      default_profile_image: author.defaultProfileImage ?? false,
      profile_image_url_https:
        author.avatarUrl ??
        `https://pbs.twimg.com/profile_images/${author.restId}/avatar_normal.jpg`,
      entities: {
        description: { urls: descriptionUrls },
        ...(profileUrls.length > 0 ? { url: { urls: profileUrls } } : {}),
      },
    },
  };
}

export function buildV030GraphqlTweetResult(
  opts: V030GraphqlTweetInput
): Record<string, unknown> {
  const entities: Record<string, unknown> = {
    urls: (opts.urls ?? []).map((u) => ({
      expanded_url: u,
      url: 'https://t.co/mock',
      display_url: u,
    })),
  };
  if (opts.hashtags !== undefined) {
    entities.hashtags = opts.hashtags.map((text) => ({ text }));
  }
  if (opts.cashtags !== undefined) {
    entities.symbols = opts.cashtags.map((text) => ({ text }));
  }

  const legacy: Record<string, unknown> = {
    id_str: opts.tweetId,
    full_text: opts.text,
    lang: opts.lang ?? 'en',
    reply_count: opts.replyCount ?? 1,
    favorite_count: opts.favoriteCount ?? 10,
    entities,
  };

  if (opts.tweetCreatedAt !== undefined) {
    legacy.created_at = opts.tweetCreatedAt;
  }
  if (opts.hasMedia) {
    legacy.extended_entities = {
      media: [{ id_str: `media-${opts.tweetId}`, type: 'photo' }],
    };
  }
  if (opts.inReplyToTweetId !== undefined) {
    legacy.in_reply_to_status_id_str = opts.inReplyToTweetId;
  }
  if (opts.inReplyToUserId !== undefined) {
    legacy.in_reply_to_user_id_str = opts.inReplyToUserId;
  }
  if (opts.retweetedTweet) {
    legacy.retweeted_status_result = {
      result: buildV030GraphqlTweetResult(opts.retweetedTweet),
    };
  }

  const tweetNode: Record<string, unknown> = {
    __typename: 'Tweet',
    rest_id: opts.tweetId,
    ...(opts.tweetCreatedAtMs !== undefined
      ? { created_at_ms: opts.tweetCreatedAtMs }
      : {}),
    views: { count: String(opts.viewCount ?? 500) },
    core: {
      user_results: {
        result: buildV030GraphqlUserResult(opts.author),
      },
    },
    legacy,
  };

  if (opts.noteTweetText !== undefined) {
    tweetNode.note_tweet = {
      note_tweet_results: {
        result: {
          text: opts.noteTweetText,
        },
      },
    };
  }

  if (opts.quotedTweet) {
    tweetNode.quoted_status_result = {
      result: buildV030GraphqlTweetResult(opts.quotedTweet),
    };
  }

  if (opts.wrapVisibility) {
    return {
      __typename: 'TweetWithVisibilityResults',
      tweet: tweetNode,
    };
  }
  return tweetNode;
}

export function buildV030GraphqlTweetEntry(
  opts: V030GraphqlTweetInput
): Record<string, unknown> {
  const itemContent: Record<string, unknown> = {
    itemType: 'TimelineTweet',
    tweet_results: {
      result: buildV030GraphqlTweetResult(opts),
    },
  };
  if (opts.isPromoted) {
    itemContent.promotedMetadata = {
      impressionId: `imp-${opts.tweetId}`,
      advertiser_results: { result: { rest_id: opts.author.restId } },
    };
  }
  return {
    entryId: opts.entryId ?? `tweet-${opts.tweetId}`,
    content: {
      entryType: 'TimelineTimelineItem',
      itemContent,
    },
  };
}

export interface ConversationModuleSpec {
  moduleId: string;
  items: V030GraphqlTweetInput[];
}

/**
 * Builds a multi-item `TweetDetail` payload containing `conversationthread-<moduleId>`
 * modules so Pass-1 conversation trust propagation (`F3`), Self-Threads (`F4`),
 * and nested sub-replies (`F4`) can be exercised through `processGraphqlResponsePayload`.
 */
export function buildConversationThreadDetailPayload(
  focalTweet: V030GraphqlTweetInput,
  modules: ConversationModuleSpec[],
  extraTopEntries: V030GraphqlTweetInput[] = []
): Record<string, unknown> {
  const focalEntry = buildV030GraphqlTweetEntry(focalTweet);

  const moduleEntries = modules.map((mod) => {
    const cleanId = mod.moduleId.replace(/^conversationthread-/i, '');
    return {
      entryId: `conversationthread-${cleanId}`,
      content: {
        entryType: 'TimelineTimelineModule',
        items: mod.items.map((r) => {
          const itemContent: Record<string, unknown> = {
            itemType: 'TimelineTweet',
            tweet_results: {
              result: buildV030GraphqlTweetResult({
                ...r,
                inReplyToTweetId: r.inReplyToTweetId ?? focalTweet.tweetId,
                inReplyToUserId: r.inReplyToUserId ?? focalTweet.author.restId,
              }),
            },
          };
          if (r.isPromoted) {
            itemContent.promotedMetadata = {
              impressionId: `imp-${r.tweetId}`,
              advertiser_results: { result: { rest_id: r.author.restId } },
            };
          }
          return {
            entryId: `conversationthread-${cleanId}-tweet-${r.tweetId}`,
            item: { itemContent },
          };
        }),
      },
    };
  });

  const flatEntries = extraTopEntries.map((e) => buildV030GraphqlTweetEntry(e));

  return {
    data: {
      threaded_conversation_with_injections_v2: {
        instructions: [
          {
            type: 'TimelineAddEntries',
            entries: [focalEntry, ...moduleEntries, ...flatEntries],
          },
        ],
      },
    },
  };
}

/**
 * Builds a `TimelineAddToModule` pagination response ("Show more replies" inside an existing
 * `conversationthread-<moduleId>` branch).
 */
export function buildAddToModulePayload(
  moduleId: string,
  items: V030GraphqlTweetInput[],
  focalTweet?: V030GraphqlTweetInput
): Record<string, unknown> {
  const cleanId = moduleId.replace(/^conversationthread-/i, '');
  const moduleItems = items.map((r) => {
    const itemContent: Record<string, unknown> = {
      itemType: 'TimelineTweet',
      tweet_results: {
        result: buildV030GraphqlTweetResult({
          ...r,
          ...(focalTweet
            ? {
                inReplyToTweetId: r.inReplyToTweetId ?? focalTweet.tweetId,
                inReplyToUserId: r.inReplyToUserId ?? focalTweet.author.restId,
              }
            : {}),
        }),
      },
    };
    if (r.isPromoted) {
      itemContent.promotedMetadata = {
        impressionId: `imp-${r.tweetId}`,
        advertiser_results: { result: { rest_id: r.author.restId } },
      };
    }
    return {
      entryId: `conversationthread-${cleanId}-tweet-${r.tweetId}`,
      item: { itemContent },
    };
  });

  const instructions: Array<Record<string, unknown>> = [];
  if (focalTweet) {
    instructions.push({
      type: 'TimelineAddEntries',
      entries: [buildV030GraphqlTweetEntry(focalTweet)],
    });
  }
  instructions.push({
    type: 'TimelineAddToModule',
    moduleEntryId: `conversationthread-${cleanId}`,
    moduleItems,
  });

  return {
    data: {
      threaded_conversation_with_injections_v2: {
        instructions,
      },
    },
  };
}

function normalizeV030Entries(
  entries: Array<Record<string, unknown> | V030GraphqlTweetInput>
): Array<Record<string, unknown>> {
  return entries.map((e) =>
    'tweetId' in e && 'author' in e && !('content' in e)
      ? buildV030GraphqlTweetEntry(e as V030GraphqlTweetInput)
      : (e as Record<string, unknown>)
  );
}

export function buildBookmarksTimelinePayload(
  entries: Array<Record<string, unknown> | V030GraphqlTweetInput>,
  variant: 'v2' | 'folder' | 'search' = 'v2'
): Record<string, unknown> {
  const normalized = normalizeV030Entries(entries);
  if (variant === 'folder') {
    return {
      data: {
        bookmark_collection_timeline: {
          timeline: {
            instructions: [{ type: 'TimelineAddEntries', entries: normalized }],
          },
        },
      },
    };
  }
  if (variant === 'search') {
    return {
      data: {
        bookmark_search_timeline: {
          timeline: {
            instructions: [{ type: 'TimelineAddEntries', entries: normalized }],
          },
        },
      },
    };
  }
  return {
    data: {
      bookmark_timeline_v2: {
        timeline: {
          instructions: [{ type: 'TimelineAddEntries', entries: normalized }],
        },
      },
    },
  };
}

export function buildListTimelinePayload(
  entries: Array<Record<string, unknown> | V030GraphqlTweetInput>
): Record<string, unknown> {
  return {
    data: {
      list: {
        tweets_timeline: {
          timeline: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: normalizeV030Entries(entries),
              },
            ],
          },
        },
      },
    },
  };
}

export function buildUserArticlesPayload(
  entries: Array<Record<string, unknown> | V030GraphqlTweetInput>
): Record<string, unknown> {
  return {
    data: {
      user: {
        result: {
          __typename: 'User',
          timeline_v2: {
            timeline: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: normalizeV030Entries(entries),
                },
              ],
            },
          },
        },
      },
    },
  };
}

export function buildViewerPayload(viewer: {
  restId: string;
  screenName?: string;
  accountAgeDays?: number;
  followersCount?: number;
}): Record<string, unknown> {
  const ageDays = viewer.accountAgeDays ?? 800;
  return {
    data: {
      viewer: {
        user_results: {
          result: {
            __typename: 'User',
            rest_id: viewer.restId,
            legacy: {
              id_str: viewer.restId,
              screen_name: viewer.screenName ?? 'viewer_me',
              created_at: new Date(Date.now() - ageDays * 86_400_000).toUTCString(),
              followers_count: viewer.followersCount ?? 450,
            },
          },
        },
      },
    },
  };
}

// ============================================================================
// 4. v0.3.0 MAIN-World Page Interceptor Harness (with `twid` Cookie & `/Viewer`)
// ============================================================================

export interface V030PageInterceptorHarness {
  browser: VirtualBrowserInstance;
  processedEvents: Array<Record<string, unknown>>;
  healthEvents: Array<Record<string, unknown>>;
  viewerEvents: Array<Record<string, unknown>>;
  setNow: (ms: number) => void;
  advanceNow: (deltaMs: number) => void;
  setCookie: (cookieStr: string) => void;
  syncState: (config: unknown, crowdSnapshot?: unknown) => void;
  sendViewerFetch: (viewer: {
    restId: string;
    screenName?: string;
    accountAgeDays?: number;
    followersCount?: number;
  }) => Promise<{ status: number; text: string }>;
  sendGraphqlFetch: (
    url: string,
    body: unknown,
    opts?: { status?: number; rawText?: boolean }
  ) => Promise<{ status: number; text: string }>;
  cleanup: () => void;
}

export async function bootV030PageInterceptorHarness(
  options: {
    url?: string;
    startTimeMs?: number;
    config?: unknown;
    crowdSnapshot?: unknown;
    viewerUid?: string;
    cookie?: string;
  } = {}
): Promise<V030PageInterceptorHarness> {
  const initialStorage: Record<string, string> = {};
  if (options.config || options.crowdSnapshot) {
    initialStorage.__kxc_fast_boot_cache_v1__ = JSON.stringify({
      ...(options.config ? { config: options.config } : {}),
      ...(options.crowdSnapshot ? { crowdSnapshot: options.crowdSnapshot } : {}),
    });
  }

  const browser = createVirtualBrowser({
    url: options.url ?? 'https://x.com/home',
    storage: initialStorage,
  });

  if (options.cookie !== undefined) {
    browser.document.cookie = options.cookie;
  } else if (options.viewerUid) {
    browser.document.cookie = `twid=u%3D${options.viewerUid}`;
  }

  const origSetTimeout = globalThis.setTimeout;
  const restoreDomGlobals = installVirtualDomGlobals(browser);

  const prevDefineCsDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    'defineContentScript'
  );
  Object.defineProperty(globalThis, 'defineContentScript', {
    value: (def: unknown) => def,
    configurable: true,
    writable: true,
  });

  let nowMs = options.startTimeMs ?? 1_760_000_000_000;
  const origDateNow = Date.now;
  Date.now = () => nowMs;
  browser.window.Date.now = () => nowMs;

  const responseQueue: Array<{ text: string; status: number }> = [];
  browser.window.fetch = async (
    _input: unknown,
    _init?: unknown
  ): Promise<Response> => {
    const next = responseQueue.shift() ?? { text: '{}', status: 200 };
    return new Response(next.text, {
      status: next.status,
      headers: { 'content-type': 'application/json' },
    });
  };

  const processedEvents: Array<Record<string, unknown>> = [];
  const healthEvents: Array<Record<string, unknown>> = [];
  const viewerEvents: Array<Record<string, unknown>> = [];

  browser.window.addEventListener('KXC_GRAPHQL_PROCESSED', (ev: CustomEvent) => {
    processedEvents.push((ev.detail ?? {}) as Record<string, unknown>);
  });
  browser.window.addEventListener('KXC_PARSE_HEALTH', (ev: CustomEvent) => {
    healthEvents.push((ev.detail ?? {}) as Record<string, unknown>);
  });
  browser.window.addEventListener('KXC_VIEWER_DETECTED', (ev: CustomEvent) => {
    viewerEvents.push((ev.detail ?? {}) as Record<string, unknown>);
  });

  try {
    const piMod = await requireModule<{ default: { main: () => void } }>(
      'apps/extension/entrypoints/page-interceptor.content.ts',
      'MAIN-world page-interceptor entrypoint'
    );
    piMod.default.main();
    // Allow async emitViewerFromUid(initialTwid) SHA-256 digest to settle before returning
    await new Promise((resolve) => origSetTimeout(resolve, 25));
  } catch (err) {
    Date.now = origDateNow;
    if (prevDefineCsDesc) {
      Object.defineProperty(globalThis, 'defineContentScript', prevDefineCsDesc);
    } else {
      delete (globalThis as Record<string, unknown>).defineContentScript;
    }
    restoreDomGlobals();
    browser.cleanup();
    throw err;
  }

  let cleaned = false;
  const sendGraphqlFetch = async (
    url: string,
    body: unknown,
    opts: { status?: number; rawText?: boolean } = {}
  ): Promise<{ status: number; text: string }> => {
    const text =
      opts.rawText || typeof body === 'string'
        ? String(body)
        : JSON.stringify(body);
    responseQueue.push({ text, status: opts.status ?? 200 });
    const res: Response = await browser.window.fetch(url);
    const outText = await res.text();
    // Allow any async emitViewerFromUid triggered by ownAuthor or /Viewer to settle
    await new Promise((resolve) => origSetTimeout(resolve, 20));
    return { status: res.status, text: outText };
  };

  return {
    browser,
    processedEvents,
    healthEvents,
    viewerEvents,
    setNow(ms: number) {
      nowMs = ms;
    },
    advanceNow(deltaMs: number) {
      nowMs += deltaMs;
    },
    setCookie(cookieStr: string) {
      browser.document.cookie = cookieStr;
    },
    syncState(config: unknown, crowdSnapshot?: unknown) {
      browser.window.dispatchEvent(
        new browser.window.CustomEvent('KXC_SYNC_STATE', {
          detail: {
            config,
            ...(crowdSnapshot ? { crowdSnapshot } : {}),
          },
        })
      );
    },
    async sendViewerFetch(viewer) {
      return sendGraphqlFetch(V030_GRAPHQL_URLS.viewer, buildViewerPayload(viewer));
    },
    sendGraphqlFetch,
    cleanup() {
      if (cleaned) return;
      cleaned = true;
      Date.now = origDateNow;
      if (prevDefineCsDesc) {
        Object.defineProperty(globalThis, 'defineContentScript', prevDefineCsDesc);
      } else {
        delete (globalThis as Record<string, unknown>).defineContentScript;
      }
      restoreDomGlobals();
      browser.cleanup();
    },
  };
}

// ============================================================================
// 5. Legacy v0.2.0 Config Fixture (for `F19` Upgrade Migration Testing)
// ============================================================================

export function createLegacyV020ConfigFixture(
  preset: FilterPresetId = 'standard'
): Record<string, unknown> {
  const legacyMaxDaily =
    preset === 'light'
      ? 80
      : preset === 'standard'
        ? 45
        : preset === 'strict'
          ? 25
          : 37;
  const legacySlidingHours = preset === 'strict' ? 2 : 1;
  const legacySlidingMax =
    preset === 'light' ? 12 : preset === 'standard' ? 8 : preset === 'strict' ? 6 : 5;
  const legacyMinWeighted =
    preset === 'light' ? 3 : preset === 'standard' ? 6 : preset === 'strict' ? 10 : 7;

  // Deliberately omits `presetVersion`, `exemptFollowers`, `sceneModes.lists`,
  // and the new `highFrequency` v0.3.0 keys (`dailyAverageEnabled`, `dailyAverageExemptReplies`,
  // `dailyAverageMaxFollowers`, `maxTopLevelRepliesPerAuthor`).
  return {
    version: 1,
    enabled: true,
    preset,
    interceptionMode: 'collapse',
    sceneModes: {
      for_you: 'strip',
      following: 'bypass',
      reply: 'inherit',
      search: 'inherit',
    },
    exemptFollowing: true,
    profileSceneBadgeOnly: true,
    syncNativeXBlock: true,
    enableCrowdReport: true,
    enableCloudKeywords: true,
    enabledCloudLangGroups: ['universal', 'en', 'zh'],
    disabledCloudKeywordIds: ['cloud-zh-cliche-1'],
    customApiBaseUrl: '',
    onboardingDismissed: true,
    locale: 'zh-CN',
    theme: 'light',
    localBlocklistUids: {
      '9900111': {
        uid: '9900111',
        screenName: 'legacy_blocked_bot',
        name: 'Legacy Blocked Bot',
        tag: 'scam',
        reason: 'v0.2.0 manual block',
        addedAt: 1_720_000_000_000,
      },
    },
    whitelistUids: {
      '8800222': {
        uid: '8800222',
        screenName: 'legacy_trusted_friend',
        name: 'Legacy Trusted Friend',
        addedAt: 1_720_000_000_000,
      },
    },
    installedPacks: [
      {
        format: 'kxc-pack-v1',
        id: 'legacy-pack-v020',
        name: 'Legacy Pack v0.2.0',
        description: 'Installed before v0.3.0 upgrade',
        version: '1.0.0',
        updatedAt: '2026-06-01T00:00:00.000Z',
        enabled: true,
        installedAt: 1_720_000_000_000,
        disabledItemIds: [],
        keywords: [
          {
            id: 'legacy-pk-kw-1',
            pattern: 'legacy-pack-scam-phrase',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        ],
      },
    ],
    rules: {
      replySpam: {
        enabled: true,
        detectImpersonation: true,
        blockShortOrEmoji: true,
        minWeightedLength: legacyMinWeighted,
        blockBioLinkSpam: true,
        bioLinkMaxFollowers: preset === 'strict' ? 2000 : 800,
        blockPureMediaReplies: preset === 'strict',
        blockDuplicateReplies: preset !== 'light',
      },
      grokFilter: {
        enabled: true,
        protectOfficialGrok: true,
        blockShortMentions: preset !== 'light',
        maxMentionWeightedLength: preset === 'strict' ? 24 : 16,
        hideGrokReplies: false,
      },
      engagementBait: {
        enabled: true,
        blockCommentGiveaway: true,
        blockFollowBack: preset !== 'light',
      },
      highFrequency: {
        enabled: true,
        maxDailyTweets: legacyMaxDaily,
        slidingWindowEnabled: true,
        slidingWindowHours: legacySlidingHours,
        slidingWindowMaxTweets: legacySlidingMax,
      },
      crowdBlock: {
        enabled: true,
        minBlockCount: preset === 'light' ? 5 : preset === 'standard' ? 3 : 2,
      },
      keywords: {
        enabled: true,
        items: [
          {
            id: 'legacy-custom-kw-1',
            pattern: 'my-v020-custom-mute',
            isRegex: false,
            scopes: ['text', 'bio'],
            enabled: true,
          },
        ],
      },
      domainFilter: {
        enabled: true,
        items: [
          {
            id: 'legacy-domain-1',
            domain: 'legacy-shill.example',
            enabled: true,
          },
        ],
      },
      tagSpam: {
        enabled: true,
        maxHashtags: preset === 'light' ? 6 : preset === 'standard' ? 4 : 3,
        maxCashtags: preset === 'light' ? 4 : preset === 'standard' ? 3 : 2,
      },
      accountQuality: {
        enabled: preset !== 'light',
        minAccountAgeDays: preset === 'strict' ? 14 : 7,
        blockDefaultAvatarInReplies: true,
        maxFollowRatio: preset === 'strict' ? 8 : 15,
        minFollowingForRatioCheck: preset === 'strict' ? 200 : 400,
      },
      languageFilter: {
        enabled: true,
        mode: 'allow',
        languages: ['zh', 'en'],
      },
      hidePromotedAds: {
        enabled: true,
      },
    },
  };
}

// ============================================================================
// 6. Cloud-Sync Chunk Reconstructor & Recursive i18n Parity Helpers
// ============================================================================

export function reconstructCloudSyncPayload(
  syncStore: Record<string, unknown>
): { meta: Record<string, unknown>; config: Record<string, any> } {
  const meta = (syncStore.kxc_sync_meta_v1 ?? {}) as Record<string, any>;
  const chunkCount = Number(meta.chunks ?? meta.chunkCount ?? 0);
  let joined = '';
  for (let i = 0; i < chunkCount; i++) {
    const chunk = syncStore[`kxc_sync_chunk_${i}`];
    if (typeof chunk === 'string') {
      joined += chunk;
    }
  }
  const parsed = joined ? (JSON.parse(joined) as Record<string, any>) : {};
  const config = (parsed.config ?? parsed) as Record<string, any>;
  return { meta, config };
}

export function collectRecursiveKeys(
  obj: Record<string, unknown>,
  prefix = ''
): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of Object.keys(obj).sort()) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    const val = obj[key];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, t] of collectRecursiveKeys(
        val as Record<string, unknown>,
        fullKey
      )) {
        out.set(k, t);
      }
    } else {
      out.set(fullKey, Array.isArray(val) ? 'array' : typeof val);
    }
  }
  return out;
}

export function extractFormatterParamNames(fn: (...args: never[]) => unknown): string[] {
  const src = fn.toString().trim();
  const arrowIdx = src.indexOf('=>');
  const openParen = src.indexOf('(');
  if (arrowIdx !== -1 && (openParen === -1 || arrowIdx < openParen)) {
    const single = src.slice(0, arrowIdx).replace(/^async\s+/, '').trim();
    return single ? [single] : [];
  }
  const closeParen = src.indexOf(')', openParen + 1);
  if (openParen === -1 || closeParen === -1) return [];
  const raw = src.slice(openParen + 1, closeParen).trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((p) => p.trim().replace(/^\.\.\./, '').split(/[:=\s]/)[0]!)
    .filter(Boolean);
}

// ============================================================================
// 7. Resilient Multi-Tier JSDOM UI Locators & React Input Helpers
// ============================================================================

export function setReactInputValue(
  win: Record<string, any>,
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
): void {
  const proto = Object.getPrototypeOf(el);
  const descriptor = proto
    ? Object.getOwnPropertyDescriptor(proto, 'value')
    : undefined;
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  const EvtCtor =
    (el.ownerDocument?.defaultView as Record<string, any> | null)?.Event ??
    win?.Event ??
    Event;
  el.dispatchEvent(new EvtCtor('input', { bubbles: true }));
  el.dispatchEvent(new EvtCtor('change', { bubbles: true }));
}

export function findHighFrequencySection(doc: Document): HTMLElement | null {
  return (
    doc.querySelector<HTMLElement>('[data-rule-key="highFrequency"]') ??
    doc.querySelector<HTMLElement>('#rule-highFrequency')?.closest('section') ??
    null
  );
}

export function findListsSceneModeRow(doc: Document): HTMLElement | null {
  const explicit = doc.querySelector<HTMLElement>(
    '[data-scene-mode-row="lists"], [data-scene="lists"], [data-testid="scene-mode-lists"]'
  );
  if (explicit) return explicit;
  const rows = Array.from(
    doc.querySelectorAll<HTMLElement>('.scene-modes-row, [role="group"], .setting-row')
  );
  return (
    rows.find((r) =>
      /\blists?\b|列表|リスト|리스트|listas?|listes?|listen|списк/i.test(
        r.textContent ?? ''
      )
    ) ?? null
  );
}

export function findExemptFollowersSwitch(doc: Document): HTMLButtonElement | null {
  const explicit = doc.querySelector<HTMLButtonElement>(
    'button[role="switch"][data-kxc-exempt-followers], button[role="switch"][data-testid="exempt-followers-switch"]'
  );
  if (explicit) return explicit;
  const switches = Array.from(doc.querySelectorAll<HTMLButtonElement>('button[role="switch"]'));
  return (
    switches.find((btn) => {
      const label = `${btn.getAttribute('aria-label') ?? ''} ${btn.closest('.setting, .row, label, section')?.textContent ?? ''}`;
      return /follower replies|protect follower|粉丝回复|关注你的粉丝|フォロワー|팔로워/i.test(
        label
      );
    }) ?? null
  );
}

export function findDryRunSandboxPanel(doc: Document): HTMLElement | null {
  const explicit = doc.querySelector<HTMLElement>(
    '[data-kxc-sandbox="true"], [data-kxc-dry-run], [data-testid="dry-run-sandbox"], #dry-run-sandbox'
  );
  if (explicit) return explicit;
  const panels = Array.from(doc.querySelectorAll<HTMLElement>('section.panel, section, .card'));
  return (
    panels.find((p) =>
      /dry[- ]?run|backtest|sandbox|试运行|回测|沙盒|サンドボックス|샌드박스/i.test(
        p.querySelector('h2, h3, summary, .panel-head')?.textContent ?? ''
      )
    ) ?? null
  );
}

export function findKeywordExcludeWordsControl(
  root: ParentNode
): HTMLInputElement | HTMLTextAreaElement | null {
  const explicit = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    '[data-kxc-exclude-words-input="true"], [data-kxc-exclude-words], [data-testid="keyword-exclude-words"], textarea[name="excludeWords"], input[name="excludeWords"]'
  );
  if (explicit) return explicit;
  const fields = Array.from(root.querySelectorAll<HTMLElement>('label.field, .field, label'));
  for (const f of fields) {
    if (
      /exclude|exception|except|排除词|例外词|除外|제외|excluir|exclure|ausnahme|исключ/i.test(
        f.textContent ?? ''
      )
    ) {
      const input = f.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input:not([type])');
      if (input) return input;
    }
  }
  return null;
}

/**
 * Finds the `#/history` Suspected False Positives filter chip while strictly avoiding
 * `data-kxc-report-btn` (`Battle Report`), Clear Log, table action buttons, and `<select>` menus.
 */
export function findSuspectedFpChip(doc: Document): HTMLElement | null {
  const explicit = doc.querySelector<HTMLElement>(
    '[data-kxc-suspected-filter], [data-testid="suspected-fp-filter"], [data-filter="suspected"]'
  );
  if (explicit) return explicit;
  const candidates = Array.from(
    doc.querySelectorAll<HTMLElement>('button, [role="tab"], [role="switch"], label')
  );
  return (
    candidates.find((el) => {
      if (el.hasAttribute('data-kxc-report-btn')) return false;
      if (el.closest('table, thead, tbody, dialog, .rule-dist-list')) return false;
      const txt = `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`;
      return /suspected false positive|疑似误伤|疑似誤判|誤判定の疑い|오탐 의심|falsos? positivos?|faux positifs?|fehlalarme|ложн/i.test(
        txt
      );
    }) ?? null
  );
}

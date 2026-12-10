import {
  deriveTweetTimestampMs,
  evaluateAuthorProfile,
  evaluateTweet,
  isValidDomainRule,
  normalizeDomainRule,
  SlidingWindowTracker,
  ThreadDuplicateTracker,
} from './engine';
import type {
  CrowdBlockSnapshot,
  EvaluateTweetOptions,
  ExtractedArticle,
  ExtractedArticleBlock,
  ExtractedArticleBlockKind,
  ExtractedArticleSpan,
  ExtractedAuthor,
  ExtractedCommunityNote,
  ExtractedCommunityNoteUrl,
  ExtractedLinkCard,
  ExtractedMediaItem,
  ExtractedMediaType,
  ExtractedPoll,
  ExtractedPollChoice,
  ExtractedTweet,
  FilterConfig,
  FocalTweetAuthor,
  InterceptionDecision,
  InterceptionLogEntry,
  ParodyDeclarationLabel,
  QuickPeekHiddenReplyItem,
  QuickPeekThreadResult,
  ReplyRestrictionKind,
  TimelineFeed,
  TweetScene,
} from './types';

export const RESERVED_X_PATHS = new Set([
  'home',
  'explore',
  'trends',
  'notifications',
  'messages',
  'bookmarks',
  'settings',
  'search',
  'i',
  'compose',
  'intent',
  'tos',
  'privacy',
  'jobs',
  'lists',
  'communities',
  'grok',
]);

/**
 * Determines the TweetScene from a GraphQL request URL and current page pathname.
 */
export function detectSceneFromUrl(
  graphqlUrl: string,
  pagePathname = '/'
): TweetScene {
  const pathPart = graphqlUrl.split(/[?#]/, 1)[0] ?? graphqlUrl;
  if (
    /(?:^|\/)(?:NotificationsTimeline|NotificationsAll|NotificationsMentions)\/?$/i.test(
      pathPart
    ) ||
    /^\/(?:i\/)?notifications(?:\/|$)/i.test(pagePathname)
  ) {
    return 'notifications';
  }
  if (
    /(?:^|\/)(?:Bookmarks|BookmarkFolderTimeline|BookmarkSearchTimeline)\/?$/i.test(
      pathPart
    ) ||
    /^\/(?:i\/)?bookmarks(?:\/|$)/i.test(pagePathname)
  ) {
    return 'bookmarks';
  }
  if (
    /SearchTimeline|TweetQuotes/i.test(pathPart) ||
    pagePathname.startsWith('/search') ||
    /\/status\/\d+\/quotes(?:\/|$)/i.test(pagePathname)
  ) {
    return 'search';
  }
  if (/TweetDetail/i.test(pathPart) || /\/status\/\d+/.test(pagePathname)) {
    return 'reply';
  }
  const profileHandle = pagePathname
    .match(
      /^\/([a-zA-Z0-9_]{1,15})(?:\/(?:with_replies|replies|reposts|media|highlights|likes|articles))?\/?$/
    )?.[1]
    ?.toLowerCase();
  if (profileHandle && !RESERVED_X_PATHS.has(profileHandle)) {
    return 'profile';
  }
  if (/UserTweets|UserMedia|UserArticles|ProfileOriginals|ProfileReplies|ProfileReposts|ProfileMedia/i.test(pathPart)) {
    return 'profile';
  }
  return 'timeline';
}

/**
 * Distinguishes Home "Following" (`HomeLatestTimeline`), "For You" (`HomeTimeline`),
 * X Lists (`ListLatestTweetsTimeline`, `/i/lists/*`), X Communities (`CommunityTweetsTimeline`,
 * `/i/communities/*`), and Explore/Trends (`ExplorePage`, `/explore*`) feeds.
 * Always tests `/HomeLatestTimeline/i` before `/HomeTimeline/i`.
 */
export function detectTimelineFeedFromUrl(
  graphqlUrl: string,
  pagePathname = '/'
): TimelineFeed | undefined {
  const pathPart = graphqlUrl.split(/[?#]/, 1)[0] ?? graphqlUrl;
  if (/HomeLatest(?:Timeline)?|HomeFollowing/i.test(pathPart)) {
    return 'following';
  }
  if (/HomeTimeline/i.test(pathPart)) {
    return 'for_you';
  }
  if (
    /List(?:Latest|Ranked)?(?:Tweets)?Timeline/i.test(pathPart) ||
    /^\/i\/lists(?:\/|$)/i.test(pagePathname)
  ) {
    return 'lists';
  }
  if (
    /Communit(?:y|ies)(?:Tweets|Ranked|FetchOne|Main)?Timeline/i.test(
      pathPart
    ) ||
    /^\/i\/communities(?:\/|$)/i.test(pagePathname)
  ) {
    return 'communities';
  }
  if (
    /(?:ExplorePage|ExploreSidebar|GenericTimelineById)/i.test(pathPart) ||
    /^\/(?:i\/)?(?:explore|trends)(?:\/|$)/i.test(pagePathname)
  ) {
    return 'explore';
  }
  return undefined;
}

export function normalizeTweetLang(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower.startsWith('zh')) return 'zh';
  if (lower === 'in') return 'id';
  if (lower === 'iw') return 'he';
  return lower.split('-')[0];
}

const TWITTER_SNOWFLAKE_EPOCH = 1288834974657n;
const TWITTER_FOUNDING_MS = 1142908800000; // March 2006
const TWITTER_SNOWFLAKE_START_MS = 1288834974657; // Nov 2010
const TWITTER_USER_SNOWFLAKE_START_MS = 1455000000000; // Feb 2016

/**
 * Derives an X account's age in days strictly from its numeric `rest_id`
 * (supports 2006–2016 sequential IDs and 2016+ 64-bit Snowflake IDs).
 * Returns `null` when `restId` is outside valid X user ID ranges or in the future.
 */
export function deriveAccountAgeDaysFromRestId(
  restId: string | undefined,
  nowMs = Date.now()
): number | null {
  if (!restId || !/^\d+$/.test(restId)) return null;
  try {
    const idBig = BigInt(restId);
    if (idBig >= 100_000_000_000_000n) {
      const snowMs = Number((idBig >> 22n) + TWITTER_SNOWFLAKE_EPOCH);
      if (snowMs > TWITTER_SNOWFLAKE_START_MS && snowMs <= nowMs + 60_000) {
        return Math.max(0.2, (nowMs - Math.min(snowMs, nowMs)) / 86400_000);
      }
      return null;
    }
    if (idBig > 250_000_000n && idBig <= 5_000_000_000n) {
      const ratio = Number(idBig - 250_000_000n) / 4_750_000_000;
      const estMs =
        TWITTER_SNOWFLAKE_START_MS +
        ratio * (TWITTER_USER_SNOWFLAKE_START_MS - TWITTER_SNOWFLAKE_START_MS);
      return estMs <= nowMs ? Math.max(0.2, (nowMs - estMs) / 86400_000) : null;
    }
    if (idBig > 0n && idBig <= 250_000_000n) {
      const ratio = Number(idBig) / 250_000_000;
      const estMs =
        TWITTER_FOUNDING_MS +
        ratio * (TWITTER_SNOWFLAKE_START_MS - TWITTER_FOUNDING_MS);
      return estMs <= nowMs ? Math.max(0.2, (nowMs - estMs) / 86400_000) : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function computeAccountAgeDays(
  createdAtStr: string | undefined,
  nowMs = Date.now(),
  createdAtMs?: number,
  restId?: string
): number {
  if (
    typeof createdAtMs === 'number' &&
    !Number.isNaN(createdAtMs) &&
    createdAtMs > 1100000000000 &&
    createdAtMs <= nowMs
  ) {
    return Math.max(0.2, (nowMs - createdAtMs) / 86400_000);
  }

  if (createdAtStr) {
    const parsed = Date.parse(createdAtStr);
    if (!Number.isNaN(parsed) && parsed <= nowMs) {
      return Math.max(0.2, (nowMs - parsed) / 86400_000);
    }
  }

  return deriveAccountAgeDaysFromRestId(restId, nowMs) ?? 365;
}

/**
 * Merges two ExtractedAuthor snapshots for the same user so a partial stub never overwrites rich metrics.
 */
export function mergeAuthors(
  existing: ExtractedAuthor,
  incoming: ExtractedAuthor
): ExtractedAuthor {
  const statusesCount =
    incoming.statusesCount > 0
      ? incoming.statusesCount
      : existing.statusesCount;
  const createdAt = incoming.createdAt || existing.createdAt;
  const accountAgeDays =
    incoming.createdAt || existing.accountAgeDays === 365
      ? incoming.accountAgeDays
      : existing.accountAgeDays;
  const dailyTweetRate = statusesCount / Math.max(1, accountAgeDays);

  return {
    restId: incoming.restId || existing.restId,
    screenName: incoming.screenName || existing.screenName,
    name: incoming.name || existing.name,
    bio: incoming.bio || existing.bio,
    bioUrls:
      Array.isArray(incoming.bioUrls) && incoming.bioUrls.length > 0
        ? incoming.bioUrls
        : Array.isArray(existing.bioUrls)
          ? existing.bioUrls
          : [],
    createdAt,
    accountAgeDays,
    statusesCount,
    dailyTweetRate,
    followersCount:
      incoming.followersCount > 0
        ? incoming.followersCount
        : existing.followersCount,
    friendsCount:
      incoming.friendsCount > 0 ? incoming.friendsCount : existing.friendsCount,
    followRatio:
      incoming.followersCount > 0 || incoming.friendsCount > 0
        ? incoming.followRatio
        : existing.followRatio,
    mediaCount:
      incoming.mediaCount > 0 ? incoming.mediaCount : existing.mediaCount,
    favouritesCount:
      incoming.favouritesCount > 0
        ? incoming.favouritesCount
        : existing.favouritesCount,
    ...(incoming.listedCount && incoming.listedCount > 0
      ? { listedCount: incoming.listedCount }
      : existing.listedCount && existing.listedCount > 0
        ? { listedCount: existing.listedCount }
        : {}),
    isBlueVerified: incoming.isBlueVerified || existing.isBlueVerified,
    following: incoming.following || existing.following,
    followedBy: Boolean(incoming.followedBy || existing.followedBy),
    ...(incoming.verifiedType || existing.verifiedType
      ? { verifiedType: incoming.verifiedType || existing.verifiedType }
      : {}),
    ...(incoming.affiliatedLabel || existing.affiliatedLabel
      ? { affiliatedLabel: incoming.affiliatedLabel || existing.affiliatedLabel }
      : {}),
    ...(incoming.parodyLabel || existing.parodyLabel
      ? { parodyLabel: incoming.parodyLabel || existing.parodyLabel }
      : {}),
    ...(incoming.professionalCategory || existing.professionalCategory
      ? {
          professionalCategory:
            incoming.professionalCategory || existing.professionalCategory,
        }
      : {}),
    defaultProfileImage:
      incoming.defaultProfileImage || existing.defaultProfileImage,
    avatarUrl: incoming.avatarUrl || existing.avatarUrl,
    ...(incoming.avatarDhash || existing.avatarDhash
      ? { avatarDhash: incoming.avatarDhash || existing.avatarDhash }
      : {}),
  };
}

/**
 * Unwraps X's `TweetWithVisibilityResults` or nested tweet result wrappers.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function unwrapTweetResult(rawResult: any): any {
  if (!rawResult || typeof rawResult !== 'object') return null;
  if (
    rawResult.__typename === 'TweetTombstone' ||
    rawResult.__typename === 'TweetUnavailable'
  ) {
    return null;
  }
  if (rawResult.tweet && typeof rawResult.tweet === 'object') {
    return rawResult.tweet;
  }
  if (rawResult.visibilityResults?.tweet) {
    return rawResult.visibilityResults.tweet;
  }
  return rawResult;
}

function toNonNegativeFiniteCount(raw: unknown): number {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Extracts normalized ExtractedAuthor from an X GraphQL user result object
 * (supports X 2026 Relay `user_results` / `author` wrappers, `tweet_counts`/`relationship_counts`/`verification`, and `legacy` schema).
 */
export function extractAuthorFromUserResult(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rawUserResult: any
): ExtractedAuthor | null {
  if (!rawUserResult || typeof rawUserResult !== 'object') return null;
  const outerRestId = rawUserResult.rest_id;
  const unwrappedResult =
    rawUserResult.result && typeof rawUserResult.result === 'object'
      ? rawUserResult.result
      : rawUserResult;
  const userResult =
    unwrappedResult.author &&
    typeof unwrappedResult.author === 'object' &&
    !unwrappedResult.core &&
    !unwrappedResult.legacy
      ? unwrappedResult.author
      : unwrappedResult;

  const legacy = userResult.legacy ?? {};
  const core = userResult.core ?? {};
  const tweetCounts = userResult.tweet_counts ?? {};
  const relCounts = userResult.relationship_counts ?? {};

  const restId = String(
    userResult.rest_id ??
      unwrappedResult.author?.rest_id ??
      outerRestId ??
      userResult.id_str ??
      legacy.id_str ??
      ''
  );
  const screenName = String(core.screen_name ?? legacy.screen_name ?? '');
  if (!restId && !screenName) return null;

  const name = String(core.name ?? legacy.name ?? screenName);
  const bio = String(
    userResult.profile_bio?.description ?? legacy.description ?? ''
  );
  const createdAt = String(core.created_at ?? legacy.created_at ?? '');
  const createdAtMs =
    typeof core.created_at_ms === 'number'
      ? core.created_at_ms
      : typeof userResult.created_at_ms === 'number'
        ? userResult.created_at_ms
        : undefined;

  const accountAgeDays = computeAccountAgeDays(
    createdAt,
    Date.now(),
    createdAtMs,
    restId
  );

  const statusesCount = toNonNegativeFiniteCount(
    tweetCounts.tweets ?? legacy.statuses_count ?? 0
  );
  const dailyTweetRate = statusesCount / Math.max(1, accountAgeDays);
  const followersCount = toNonNegativeFiniteCount(
    relCounts.followers ?? legacy.followers_count ?? 0
  );
  const friendsCount = toNonNegativeFiniteCount(
    relCounts.following ?? legacy.friends_count ?? 0
  );
  const followRatio = friendsCount / Math.max(1, followersCount);
  const mediaCount = toNonNegativeFiniteCount(
    tweetCounts.media_tweets ?? legacy.media_count ?? 0
  );
  const favouritesCount = toNonNegativeFiniteCount(
    userResult.action_counts?.favorites_count ?? legacy.favourites_count ?? 0
  );
  const listedCount = toNonNegativeFiniteCount(
    relCounts.listed ??
      userResult.action_counts?.listed_count ??
      legacy.listed_count ??
      0
  );

  const isBlueVerified = Boolean(
    userResult.verification?.is_blue_verified ??
      userResult.is_blue_verified ??
      legacy.verified ??
      false
  );
  const following = Boolean(
    userResult.relationship_perspectives?.following ?? legacy.following ?? false
  );
  const followedBy = Boolean(
    userResult.relationship_perspectives?.followed_by ??
      legacy.followed_by ??
      false
  );
  const rawVerifiedType =
    userResult.verification?.verified_type ??
    userResult.verified_type ??
    legacy.verified_type;
  const verifiedType =
    rawVerifiedType === 'Business' || rawVerifiedType === 'Government'
      ? rawVerifiedType
      : undefined;

  const rawAffiliatedDesc =
    userResult.affiliates_highlighted_label?.label?.description ??
    legacy.affiliates_highlighted_label?.label?.description;
  const affiliatedLabel =
    typeof rawAffiliatedDesc === 'string' && rawAffiliatedDesc.trim()
      ? rawAffiliatedDesc.trim().slice(0, 80)
      : undefined;

  const rawParody =
    userResult.parody_commentary_fan_label ??
    userResult.profile_label?.parody_commentary_fan_label ??
    legacy.parody_commentary_fan_label;
  const parodyLabel: ParodyDeclarationLabel | undefined =
    rawParody === 'Parody' ||
    rawParody === 'Commentary' ||
    rawParody === 'Fan'
      ? rawParody
      : undefined;

  const rawProfCat = userResult.professional?.category?.[0]?.name;
  const professionalCategory =
    typeof rawProfCat === 'string' && rawProfCat.trim()
      ? rawProfCat.trim().slice(0, 60)
      : undefined;

  const avatarUrl =
    userResult.avatar?.image_url ??
    unwrappedResult.avatar?.image_url ??
    rawUserResult.avatar?.image_url ??
    userResult.profile_image_url_https ??
    legacy.profile_image_url_https ??
    undefined;
  const defaultProfileImage = Boolean(
    legacy.default_profile_image ??
      (typeof avatarUrl === 'string' && avatarUrl.includes('default_profile'))
  );

  const bioUrls: string[] = [];
  const urlSources = [
    userResult.profile_bio?.entities?.description?.urls,
    userResult.profile_bio?.entities?.url?.urls,
    legacy.entities?.description?.urls,
    legacy.entities?.url?.urls,
  ];
  for (const list of urlSources) {
    if (Array.isArray(list)) {
      for (const u of list) {
        for (const rawUrl of [u?.expanded_url, u?.unwound_url]) {
          if (typeof rawUrl === 'string') {
            const trimmed = rawUrl.trim();
            if (trimmed && !bioUrls.includes(trimmed)) {
              bioUrls.push(trimmed);
            }
          }
        }
      }
    }
  }

  return {
    restId,
    screenName,
    name,
    bio,
    bioUrls,
    createdAt:
      createdAt || (createdAtMs ? new Date(createdAtMs).toISOString() : ''),
    accountAgeDays,
    statusesCount,
    dailyTweetRate,
    followersCount,
    friendsCount,
    followRatio,
    mediaCount,
    favouritesCount,
    ...(listedCount > 0 ? { listedCount } : {}),
    isBlueVerified,
    following,
    followedBy,
    ...(verifiedType ? { verifiedType } : {}),
    ...(affiliatedLabel ? { affiliatedLabel } : {}),
    ...(parodyLabel ? { parodyLabel } : {}),
    ...(professionalCategory ? { professionalCategory } : {}),
    defaultProfileImage,
    avatarUrl,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function countTweetTags(rawTweet: any, fallbackText: string): {
  hashtags: number;
  cashtags: number;
} {
  if (!rawTweet || typeof rawTweet !== 'object') {
    return { hashtags: 0, cashtags: 0 };
  }
  const legacy = rawTweet.legacy ?? {};
  const details = rawTweet.details ?? {};
  const hashtagEntities = details.hashtag_entities ?? legacy.entities?.hashtags;
  const hashtags = Array.isArray(hashtagEntities)
    ? hashtagEntities.length
    : (fallbackText.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;

  const cashtagEntities =
    details.cashtag_entities ??
    rawTweet.cashtag_attachments ??
    legacy.entities?.symbols;
  const cashtags = Array.isArray(cashtagEntities)
    ? cashtagEntities.length
    : (fallbackText.match(/\$[A-Za-z]{2,10}\b/g) ?? []).length;

  return { hashtags, cashtags };
}

const CARD_URL_KEYS = new Set([
  'card_url',
  'cta_url',
  'dest_url',
  'website_url',
  'website_dest_url',
  'vanity_url',
  'domain',
]);

const CARD_TEXT_KEYS = new Set(['title', 'description', 'summary']);

const IGNORED_CARD_HOSTS = new Set([
  't.co',
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
]);

function normalizeCardUrlValue(rawVal: unknown, isBareDomainKey = false): string | null {
  if (typeof rawVal !== 'string') return null;
  const trimmed = rawVal.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (IGNORED_CARD_HOSTS.has(host)) return null;
      return trimmed;
    } catch {
      return null;
    }
  }
  if (isBareDomainKey) {
    const candidateDomain = normalizeDomainRule(trimmed);
    if (
      candidateDomain &&
      !IGNORED_CARD_HOSTS.has(candidateDomain) &&
      isValidDomainRule(candidateDomain)
    ) {
      return `https://${candidateDomain}`;
    }
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractCardMetadata(...rawTweets: any[]): {
  urls: string[];
  cardText?: string;
} {
  const urls: string[] = [];
  const seenUrls = new Set<string>();
  const textParts: string[] = [];
  const seenTexts = new Set<string>();
  let totalTextLen = 0;

  const pushUrl = (raw: unknown, isBareDomain = false) => {
    const normalized = normalizeCardUrlValue(raw, isBareDomain);
    if (normalized && !seenUrls.has(normalized)) {
      seenUrls.add(normalized);
      urls.push(normalized);
    }
  };

  const pushText = (raw: unknown) => {
    if (typeof raw !== 'string' || totalTextLen >= 1000) return;
    const trimmed = raw.trim();
    if (!trimmed || /^https?:\/\/t\.co\//i.test(trimmed)) return;
    const capped =
      totalTextLen + trimmed.length > 1000
        ? trimmed.slice(0, 1000 - totalTextLen)
        : trimmed;
    if (!seenTexts.has(capped)) {
      seenTexts.add(capped);
      textParts.push(capped);
      totalTextLen += capped.length;
    }
  };

  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    // Extract X Native Longform Article metadata (title + preview_text)
    const articleRes =
      rt.article?.article_results?.result ?? rt.article?.result;
    if (articleRes && typeof articleRes === 'object') {
      pushText(articleRes.title);
      pushText(articleRes.preview_text ?? articleRes.summary);
    }

    const card = rt.card;
    if (!card || typeof card !== 'object') continue;
    const cardRoot =
      card.legacy && typeof card.legacy === 'object' ? card.legacy : card;
    pushUrl(cardRoot.url);
    pushUrl(card.url);

    const bindings = cardRoot.binding_values ?? card.binding_values;
    const entries: Array<[string, unknown]> = [];
    if (Array.isArray(bindings)) {
      for (const item of bindings) {
        if (item && typeof item === 'object' && typeof item.key === 'string') {
          const val =
            item.value?.string_value ??
            item.string_value ??
            (typeof item.value === 'string' ? item.value : undefined);
          entries.push([item.key, val]);
        }
      }
    } else if (bindings && typeof bindings === 'object') {
      for (const key of Object.keys(bindings)) {
        const rawEntry = bindings[key];
        const val =
          typeof rawEntry === 'string'
            ? rawEntry
            : rawEntry?.string_value ?? rawEntry?.value?.string_value;
        entries.push([key, val]);
      }
    }

    for (const [key, val] of entries) {
      const lowerKey = key.toLowerCase();
      if (CARD_URL_KEYS.has(lowerKey)) {
        pushUrl(
          val,
          lowerKey === 'vanity_url' || lowerKey === 'domain'
        );
      } else if (CARD_TEXT_KEYS.has(lowerKey)) {
        pushText(val);
      } else if (
        lowerKey === 'unified_card' &&
        typeof val === 'string' &&
        val.length > 2 &&
        val.length <= 32768
      ) {
        try {
          const uc = JSON.parse(val);
          if (uc?.destination_objects && typeof uc.destination_objects === 'object') {
            for (const dest of Object.values(uc.destination_objects) as Array<
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              Record<string, any>
            >) {
              const urlData = dest?.data?.url_data;
              if (urlData && typeof urlData === 'object') {
                pushUrl(urlData.url);
                pushUrl(urlData.vanity_url, true);
              }
            }
          }
          if (uc?.component_objects && typeof uc.component_objects === 'object') {
            for (const comp of Object.values(uc.component_objects) as Array<
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              Record<string, any>
            >) {
              const d = comp?.data;
              if (d && typeof d === 'object') {
                pushText(d.title);
                pushText(d.subtitle);
                pushText(d.detail);
              }
            }
          }
        } catch {
          // Ignore malformed unified_card JSON
        }
      }
    }
  }

  return {
    urls,
    ...(textParts.length > 0 ? { cardText: textParts.join(' · ') } : {}),
  };
}

function mergeUniqueStrings(primary: string[], extra: string[]): string[] {
  if (extra.length === 0) return primary;
  if (primary.length === 0) return extra;
  const seen = new Set(primary);
  const out = [...primary];
  for (const item of extra) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractTcoUrlMap(...rawTweets: any[]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let count = 0;
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const rawUrlLists = [
      rt.url_entities,
      rt.details?.url_entities,
      rt.legacy?.entities?.urls,
      rt.note_tweet?.note_tweet_results?.result?.entity_set?.urls,
    ];
    for (const list of rawUrlLists) {
      if (!Array.isArray(list)) continue;
      for (const u of list) {
        if (count >= 32) break;
        const shortUrl = typeof u?.url === 'string' ? u.url.trim() : '';
        const expanded =
          typeof u?.unwound_url === 'string' && u.unwound_url.trim()
            ? u.unwound_url.trim()
            : typeof u?.expanded_url === 'string'
              ? u.expanded_url.trim()
              : '';
        if (
          shortUrl &&
          expanded &&
          /^https?:\/\/t\.co\/[a-zA-Z0-9]+$/i.test(shortUrl) &&
          /^https?:\/\//i.test(expanded) &&
          expanded.length <= 2048 &&
          !Object.prototype.hasOwnProperty.call(out, shortUrl)
        ) {
          try {
            const parsed = new URL(expanded);
            if (
              (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
              !parsed.username &&
              !parsed.password
            ) {
              out[shortUrl] = parsed.toString();
              count++;
            }
          } catch {
            // Ignore malformed URL entity
          }
        }
      }
    }
  }
  return count > 0 ? out : undefined;
}

function extractHiddenTcoUrls(
  urlMap: Record<string, string> | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...rawTweets: any[]
): string[] | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  const pushTco = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!/^https?:\/\/t\.co\/[a-zA-Z0-9]+$/i.test(trimmed)) return;
    // Never hide a t.co that maps to a real external URL in urlMap
    if (
      urlMap &&
      (Object.prototype.hasOwnProperty.call(urlMap, trimmed) ||
        Object.prototype.hasOwnProperty.call(
          urlMap,
          trimmed.replace(/^http:\/\//i, 'https://')
        ))
    ) {
      return;
    }
    const normalized = trimmed.replace(/^http:\/\//i, 'https://');
    if (seen.has(normalized) || out.length >= 16) return;
    seen.add(normalized);
    out.push(normalized);
  };

  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const mediaLists = [
      rt.legacy?.extended_entities?.media,
      rt.legacy?.entities?.media,
      rt.media_entities,
      rt.media_entities2,
      rt.details?.media_entities,
      rt.details?.media_entities2,
    ];
    for (const list of mediaLists) {
      if (!Array.isArray(list)) continue;
      for (const m of list) {
        pushTco(m?.url);
      }
    }
    pushTco(rt.quoted_status_permalink?.url);
    pushTco(rt.legacy?.quoted_status_permalink?.url);
  }
  return out.length > 0 ? out : undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractExpandedUrls(...rawTweets: any[]): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const rawUrlLists = [
      rt.url_entities,
      rt.details?.url_entities,
      rt.legacy?.entities?.urls,
      rt.note_tweet?.note_tweet_results?.result?.entity_set?.urls,
    ];
    for (const list of rawUrlLists) {
      if (!Array.isArray(list)) continue;
      for (const u of list) {
        for (const rawUrl of [u?.expanded_url, u?.unwound_url]) {
          if (typeof rawUrl === 'string') {
            const trimmed = rawUrl.trim();
            if (trimmed && !seen.has(trimmed)) {
              seen.add(trimmed);
              urls.push(trimmed);
            }
          }
        }
      }
    }
  }
  return urls;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractRawTweetTimestampMs(rawTweet: any): number | undefined {
  if (!rawTweet || typeof rawTweet !== 'object') return undefined;
  const legacy = rawTweet.legacy ?? {};
  const details = rawTweet.details ?? {};
  const id = String(rawTweet.rest_id ?? legacy.id_str ?? '');
  const rawMs =
    typeof details.created_at_ms === 'number'
      ? details.created_at_ms
      : typeof rawTweet.created_at_ms === 'number'
        ? rawTweet.created_at_ms
        : typeof legacy.created_at_ms === 'number'
          ? legacy.created_at_ms
          : undefined;
  const rawStr =
    typeof details.created_at === 'string'
      ? details.created_at
      : typeof legacy.created_at === 'string'
        ? legacy.created_at
        : typeof rawTweet.created_at === 'string'
          ? rawTweet.created_at
          : undefined;
  return deriveTweetTimestampMs(id || undefined, rawStr, rawMs);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractEditCount(rawTweet: any): number | undefined {
  if (!rawTweet || typeof rawTweet !== 'object') return undefined;
  const ec =
    rawTweet.edit_control?.edit_control_initial ?? rawTweet.edit_control;
  const ids = ec?.edit_tweet_ids;
  if (Array.isArray(ids) && ids.length > 1) {
    return ids.length - 1;
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractReplyRestriction(rawTweet: any): ReplyRestrictionKind | undefined {
  if (!rawTweet || typeof rawTweet !== 'object') return undefined;
  const cc =
    rawTweet.conversation_control ??
    rawTweet.legacy?.conversation_control ??
    rawTweet.details?.conversation_control;
  if (!cc || typeof cc !== 'object') return undefined;
  const rawPolicy = String(cc.policy ?? cc.mode ?? '').toLowerCase();
  if (!rawPolicy || rawPolicy === 'all' || rawPolicy === 'everyone') {
    return undefined;
  }
  if (rawPolicy.includes('invitation') || rawPolicy.includes('mention')) {
    return 'mentioned';
  }
  if (rawPolicy.includes('subscriber')) {
    return 'subscribers';
  }
  if (rawPolicy.includes('verified')) {
    return 'verified';
  }
  // Note: X API historically calls "People @author follows" policy "Community"
  if (rawPolicy === 'community' || rawPolicy.includes('follow')) {
    return 'following';
  }
  return 'following';
}

const SAFE_TWIMG_HOST_RE = /^(?:pbs|video|abs)\.twimg\.com$/i;
const X_TRACKING_HOST_RE = /^(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com)$/i;
const X_TRACKING_QUERY_PARAMS = ['s', 't', 'ref_src', 'ref_url', 'twclid'] as const;

export function stripXTrackingParams(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      X_TRACKING_HOST_RE.test(parsed.hostname)
    ) {
      for (const param of X_TRACKING_QUERY_PARAMS) {
        parsed.searchParams.delete(param);
      }
      return parsed.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

function isSafeExternalHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(raw.trim());
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function readCardBindingMap(card: any): Map<string, any> {
  const map = new Map<string, unknown>();
  if (!card || typeof card !== 'object') return map;
  const root = card.legacy && typeof card.legacy === 'object' ? card.legacy : card;
  const bindings = root.binding_values ?? card.binding_values;
  if (Array.isArray(bindings)) {
    for (const item of bindings) {
      if (item && typeof item === 'object' && typeof item.key === 'string') {
        map.set(item.key.toLowerCase(), item.value ?? item);
      }
    }
  } else if (bindings && typeof bindings === 'object') {
    for (const key of Object.keys(bindings)) {
      map.set(key.toLowerCase(), bindings[key]);
    }
  }
  return map;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getBindingString(map: Map<string, any>, key: string): string | undefined {
  const entry = map.get(key.toLowerCase());
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    if (typeof entry.string_value === 'string') return entry.string_value;
    if (typeof entry.value?.string_value === 'string') return entry.value.string_value;
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getBindingBoolean(map: Map<string, any>, key: string): boolean | undefined {
  const entry = map.get(key.toLowerCase());
  if (typeof entry === 'boolean') return entry;
  if (entry && typeof entry === 'object') {
    if (typeof entry.boolean_value === 'boolean') return entry.boolean_value;
    if (typeof entry.value?.boolean_value === 'boolean') return entry.value.boolean_value;
    if (typeof entry.string_value === 'string') {
      if (entry.string_value.toLowerCase() === 'true') return true;
      if (entry.string_value.toLowerCase() === 'false') return false;
    }
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getBindingImage(map: Map<string, any>, keys: readonly string[]): { url: string; alt?: string } | undefined {
  for (const key of keys) {
    const entry = map.get(key.toLowerCase());
    if (!entry || typeof entry !== 'object') continue;
    const img = entry.image_value ?? entry.value?.image_value ?? entry;
    const rawUrl = img?.url;
    if (isSafeTwimgMediaUrl(rawUrl)) {
      const alt =
        typeof img?.alt === 'string' && img.alt.trim()
          ? img.alt.trim().slice(0, 240)
          : undefined;
      return { url: rawUrl.trim(), ...(alt ? { alt } : {}) };
    }
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractCommunityNote(...rawTweets: any[]): ExtractedCommunityNote | undefined {
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const pivot = rt.birdwatch_pivot ?? rt.birdwatch_pivot_v2;
    if (!pivot || typeof pivot !== 'object') continue;

    const rawSubtitleObj =
      pivot.subtitle && typeof pivot.subtitle === 'object'
        ? pivot.subtitle
        : undefined;
    const rawNoteObj =
      pivot.note && typeof pivot.note === 'object' ? pivot.note : undefined;

    const rawText =
      (typeof rawSubtitleObj?.text === 'string' && rawSubtitleObj.text.trim()) ||
      (typeof rawNoteObj?.text === 'string' && rawNoteObj.text.trim()) ||
      (typeof pivot.subtitle === 'string' && pivot.subtitle.trim()) ||
      (typeof pivot.summary === 'string' && pivot.summary.trim()) ||
      '';
    if (!rawText) continue;

    const text = rawText.slice(0, 2000);
    const shortTitleRaw =
      (typeof pivot.shorttitle === 'string' && pivot.shorttitle.trim()) ||
      (typeof pivot.title === 'string' && pivot.title.trim()) ||
      undefined;
    const shortTitle = shortTitleRaw ? shortTitleRaw.slice(0, 160) : undefined;
    const subtitleRaw =
      typeof pivot.footer?.text === 'string' && pivot.footer.text.trim()
        ? pivot.footer.text.trim().slice(0, 200)
        : undefined;

    const urls: ExtractedCommunityNoteUrl[] = [];
    const seenUrls = new Set<string>();
    const entityLists = [rawSubtitleObj?.entities, rawNoteObj?.entities];
    for (const list of entityLists) {
      if (!Array.isArray(list)) continue;
      for (const ent of list) {
        if (urls.length >= 8) break;
        const candidate = ent?.ref?.url ?? ent?.url;
        if (!isSafeExternalHttpUrl(candidate)) continue;
        const cleaned = stripXTrackingParams(candidate);
        if (seenUrls.has(cleaned)) continue;
        seenUrls.add(cleaned);
        let label = '';
        if (
          typeof ent?.fromIndex === 'number' &&
          typeof ent?.toIndex === 'number' &&
          ent.fromIndex >= 0 &&
          ent.toIndex > ent.fromIndex &&
          ent.toIndex <= text.length
        ) {
          label = text.slice(ent.fromIndex, ent.toIndex).trim();
        }
        if (!label) {
          try {
            label = new URL(cleaned).hostname.replace(/^www\./i, '');
          } catch {
            label = cleaned;
          }
        }
        urls.push({ label: label.slice(0, 120), url: cleaned });
      }
    }

    return {
      text,
      ...(shortTitle ? { shortTitle } : {}),
      ...(subtitleRaw ? { subtitle: subtitleRaw } : {}),
      ...(urls.length > 0 ? { urls } : {}),
    };
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractPoll(...rawTweets: any[]): ExtractedPoll | undefined {
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const card = rt.card;
    if (!card || typeof card !== 'object') continue;
    const root = card.legacy && typeof card.legacy === 'object' ? card.legacy : card;
    const cardName = String(root.name ?? card.name ?? '').toLowerCase();
    const map = readCardBindingMap(card);
    if (
      !cardName.includes('poll') &&
      !(map.has('choice1_label') && map.has('choice2_label'))
    ) {
      continue;
    }

    const rawChoices: Array<{ label: string; count: number }> = [];
    for (let i = 1; i <= 4; i++) {
      const label = getBindingString(map, `choice${i}_label`)?.trim();
      if (!label) continue;
      const countRaw = getBindingString(map, `choice${i}_count`);
      const parsedCount = countRaw !== undefined ? Number(countRaw) : 0;
      const count =
        Number.isFinite(parsedCount) && parsedCount >= 0
          ? Math.floor(parsedCount)
          : 0;
      rawChoices.push({ label: label.slice(0, 160), count });
    }
    if (rawChoices.length < 2) continue;

    const totalVotes = rawChoices.reduce((sum, c) => sum + c.count, 0);
    const choices: ExtractedPollChoice[] = rawChoices.map((c) => ({
      label: c.label,
      count: c.count,
      pct:
        totalVotes > 0
          ? Math.round((c.count / totalVotes) * 1000) / 10
          : 0,
    }));
    const isFinal = getBindingBoolean(map, 'counts_are_final') ?? false;
    const endRaw = getBindingString(map, 'end_datetime_utc');
    const parsedEnd = endRaw ? Date.parse(endRaw) : NaN;
    const endAtMs = Number.isFinite(parsedEnd) ? parsedEnd : undefined;

    return {
      choices,
      totalVotes,
      isFinal,
      ...(endAtMs !== undefined ? { endAtMs } : {}),
    };
  }
  return undefined;
}

const SKIP_LINK_CARD_NAME_RE =
  /(?:poll\dchoice|amplify|broadcast|live_event|audiospace|periscope|direct_store_link|message_me|tweet_video|unified_card_video)/i;

export function extractLinkCard(
  urlMap: Record<string, string> | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...rawTweets: any[]
): ExtractedLinkCard | undefined {
  const resolveUrl = (raw: string | undefined): string | undefined => {
    if (!raw || typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const mapped =
      urlMap?.[trimmed] ??
      urlMap?.[trimmed.replace(/^http:\/\//i, 'https://')] ??
      trimmed;
    if (!isSafeExternalHttpUrl(mapped)) return undefined;
    return stripXTrackingParams(mapped);
  };

  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const card = rt.card;
    if (!card || typeof card !== 'object') continue;
    const root = card.legacy && typeof card.legacy === 'object' ? card.legacy : card;
    const cardName = String(root.name ?? card.name ?? '').toLowerCase();
    if (SKIP_LINK_CARD_NAME_RE.test(cardName)) continue;

    const map = readCardBindingMap(card);
    if (map.has('choice1_label') && map.has('choice2_label')) continue;

    const unifiedRaw = getBindingString(map, 'unified_card');
    if (unifiedRaw && unifiedRaw.length > 2 && unifiedRaw.length <= 32768) {
      try {
        const uc = JSON.parse(unifiedRaw);
        let destUrl: string | undefined;
        let vanityDomain: string | undefined;
        if (uc?.destination_objects && typeof uc.destination_objects === 'object') {
          for (const dest of Object.values(uc.destination_objects) as Array<
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            Record<string, any>
          >) {
            const urlData = dest?.data?.url_data;
            const resolved = resolveUrl(urlData?.url);
            if (resolved) {
              destUrl = resolved;
              if (typeof urlData?.vanity_url === 'string' && urlData.vanity_url.trim()) {
                vanityDomain = urlData.vanity_url.trim();
              }
              break;
            }
          }
        }
        let title: string | undefined;
        let description: string | undefined;
        if (uc?.component_objects && typeof uc.component_objects === 'object') {
          for (const comp of Object.values(uc.component_objects) as Array<
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            Record<string, any>
          >) {
            const d = comp?.data;
            if (d && typeof d === 'object') {
              const t =
                typeof d.title === 'string'
                  ? d.title
                  : typeof d.title?.content === 'string'
                    ? d.title.content
                    : undefined;
              const sub =
                typeof d.subtitle === 'string'
                  ? d.subtitle
                  : typeof d.subtitle?.content === 'string'
                    ? d.subtitle.content
                    : undefined;
              if (!title && t && t.trim()) title = t.trim().slice(0, 240);
              if (!description && sub && sub.trim()) {
                description = sub.trim().slice(0, 360);
              }
            }
          }
        }
        if (destUrl && title) {
          let imageUrl: string | undefined;
          let imageAlt: string | undefined;
          if (uc?.media_entities && typeof uc.media_entities === 'object') {
            for (const m of Object.values(uc.media_entities) as Array<
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              Record<string, any>
            >) {
              if (m?.type === 'photo' && isSafeTwimgMediaUrl(m?.media_url_https)) {
                imageUrl = m.media_url_https.trim();
                if (typeof m?.ext_alt_text === 'string' && m.ext_alt_text.trim()) {
                  imageAlt = m.ext_alt_text.trim().slice(0, 240);
                }
                break;
              }
            }
          }
          try {
            if (new URL(destUrl).hostname.toLowerCase() === 't.co') {
              continue;
            }
          } catch {
            continue;
          }
          const domain =
            vanityDomain ||
            (() => {
              try {
                return new URL(destUrl).hostname.replace(/^www\./i, '');
              } catch {
                return '';
              }
            })();
          if (domain) {
            return {
              url: destUrl,
              domain: domain.slice(0, 120),
              title,
              ...(description ? { description } : {}),
              ...(imageUrl ? { imageUrl } : {}),
              ...(imageAlt ? { imageAlt } : {}),
              cardType: 'unified',
            };
          }
        }
      } catch {
        // Ignore malformed unified_card JSON
      }
    }

    const title = getBindingString(map, 'title')?.trim();
    const resolvedUrl =
      resolveUrl(getBindingString(map, 'card_url')) ??
      resolveUrl(typeof root.url === 'string' ? root.url : undefined) ??
      resolveUrl(typeof card.url === 'string' ? card.url : undefined);
    if (!title || !resolvedUrl) continue;

    // Skip cards that merely point back to t.co unresolved or x.com/i/article (rendered by ArticleView)
    try {
      const parsed = new URL(resolvedUrl);
      if (parsed.hostname.toLowerCase() === 't.co') continue;
    } catch {
      continue;
    }

    const description = getBindingString(map, 'description')?.trim().slice(0, 360);
    const vanity =
      getBindingString(map, 'vanity_url')?.trim() ||
      getBindingString(map, 'domain')?.trim();
    const domain =
      vanity ||
      (() => {
        try {
          return new URL(resolvedUrl).hostname.replace(/^www\./i, '');
        } catch {
          return '';
        }
      })();
    if (!domain) continue;

    const img = getBindingImage(map, [
      'summary_photo_image_large',
      'summary_photo_image',
      'photo_image_full_size_large',
      'photo_image_full_size',
      'thumbnail_image_large',
      'thumbnail_image',
      'player_image_large',
      'player_image',
    ]);
    const cardType: ExtractedLinkCard['cardType'] = cardName.includes(
      'summary_large_image'
    )
      ? 'summary_large_image'
      : cardName.includes('player')
        ? 'player'
        : 'summary';

    return {
      url: resolvedUrl,
      domain: domain.slice(0, 120),
      title: title.slice(0, 240),
      ...(description ? { description } : {}),
      ...(img?.url ? { imageUrl: img.url } : {}),
      ...(img?.alt ? { imageAlt: img.alt } : {}),
      cardType,
    };
  }
  return undefined;
}

export function isSafeTwimgMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(raw.trim());
    return (
      parsed.protocol === 'https:' &&
      SAFE_TWIMG_HOST_RE.test(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function buildTwimgPhotoUrls(rawUrl: string): {
  previewUrl: string;
  origUrl: string;
} {
  try {
    const preview = new URL(rawUrl.trim());
    const orig = new URL(rawUrl.trim());
    if (preview.hostname.toLowerCase() === 'pbs.twimg.com') {
      if (!preview.searchParams.has('name')) {
        preview.searchParams.set('name', 'large');
      }
      orig.searchParams.set('name', 'orig');
    }
    return { previewUrl: preview.toString(), origUrl: orig.toString() };
  } catch {
    return { previewUrl: rawUrl.trim(), origUrl: rawUrl.trim() };
  }
}

const MAX_ARTICLE_BLOCKS = 300;
const MAX_ARTICLE_BLOCK_CHARS = 8000;
const MAX_ARTICLE_SPANS_PER_BLOCK = 64;
const MAX_ARTICLE_TOTAL_SPANS = 2000;

function sanitizeSafeArticleHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return undefined;
}

function mapDraftBlockType(rawType: unknown): ExtractedArticleBlockKind | null {
  switch (String(rawType ?? '').toLowerCase()) {
    case 'header-one':
      return 'h1';
    case 'header-two':
      return 'h2';
    case 'header-three':
      return 'h3';
    case 'blockquote':
      return 'blockquote';
    case 'unordered-list-item':
      return 'ul';
    case 'ordered-list-item':
      return 'ol';
    case 'code-block':
      return 'code';
    case 'atomic':
      return 'media';
    case 'unstyled':
    case 'paragraph':
    case '':
      return 'paragraph';
    default:
      return 'paragraph';
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeDraftEntityMap(rawMap: any): Map<string, any> {
  const out = new Map<string, unknown>();
  if (!rawMap || typeof rawMap !== 'object') return out;
  if (Array.isArray(rawMap)) {
    for (const entry of rawMap) {
      if (!entry || typeof entry !== 'object') continue;
      const k = entry.key !== undefined ? String(entry.key) : '';
      if (!k) continue;
      out.set(k, entry.value ?? entry);
    }
    return out;
  }
  for (const [k, v] of Object.entries(rawMap)) {
    if (v && typeof v === 'object') {
      out.set(String(k), v);
    }
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractArticleMediaById(articleRes: any): Map<string, ExtractedMediaItem> {
  const map = new Map<string, ExtractedMediaItem>();
  const rawEntities =
    articleRes?.media_entities ?? articleRes?.mediaEntities ?? [];
  const entries = Array.isArray(rawEntities)
    ? rawEntities
    : rawEntities && typeof rawEntities === 'object'
      ? Object.values(rawEntities)
      : [];
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = raw as any;
    const id = String(
      rec.media_id ?? rec.mediaId ?? rec.id_str ?? rec.id ?? ''
    ).trim();
    if (!id) continue;
    const info = rec.media_info ?? rec.mediaInfo ?? rec;
    const rawUrl =
      info?.original_img_url ??
      info?.originalImgUrl ??
      info?.url ??
      rec.media_url_https ??
      rec.media_url;
    const safeUrl = sanitizeSafeArticleHttpUrl(rawUrl);
    if (!safeUrl) continue;
    const normalized = buildTwimgPhotoUrls(safeUrl);
    const width = toNonNegativeFiniteCount(
      info?.original_img_width ?? info?.width ?? 0
    );
    const height = toNonNegativeFiniteCount(
      info?.original_img_height ?? info?.height ?? 0
    );
    const altRaw = info?.alt_text ?? rec.alt_text ?? rec.ext_alt_text;
    const alt =
      typeof altRaw === 'string' && altRaw.trim()
        ? altRaw.trim().slice(0, 400)
        : undefined;
    map.set(id, {
      type: 'photo',
      url: normalized.previewUrl,
      origUrl: normalized.origUrl,
      ...(width > 0 ? { width } : {}),
      ...(height > 0 ? { height } : {}),
      ...(alt ? { alt } : {}),
    });
  }
  return map;
}

function buildInlineSpans(
  text: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  inlineStyleRanges: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entityRanges: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entityMap: Map<string, any>,
  remainingSpanBudget: number
): ExtractedArticleSpan[] | undefined {
  const len = text.length;
  if (len === 0 || remainingSpanBudget <= 0) return undefined;

  const styles: Array<{ start: number; end: number; style: string }> = [];
  const hasSurrogatePair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(text);
  const cpToUtf16: number[] | null = hasSurrogatePair
    ? (() => {
        const arr: number[] = [];
        for (let idx = 0; idx < len; ) {
          arr.push(idx);
          const code = text.codePointAt(idx) ?? 0;
          idx += code > 0xffff ? 2 : 1;
        }
        arr.push(len);
        return arr;
      })()
    : null;

  // Detect whether raw Draft.js offsets use Unicode code points (some X server serializers)
  // vs JS UTF-16 code units (standard browser Draft.js).
  const isLowSurrogateAt = (idx: number) => {
    if (idx <= 0 || idx >= len) return false;
    const cu = text.charCodeAt(idx);
    return cu >= 0xdc00 && cu <= 0xdfff;
  };
  let useCodePointOffsets = false;
  if (cpToUtf16) {
    const allRawRanges = [
      ...(Array.isArray(inlineStyleRanges) ? inlineStyleRanges : []),
      ...(Array.isArray(entityRanges) ? entityRanges : []),
    ];
    for (const r of allRawRanges) {
      const off = Math.floor(Number(r?.offset));
      const rLen = Math.floor(Number(r?.length));
      if (!Number.isFinite(off) || !Number.isFinite(rLen) || rLen <= 0) continue;
      if (isLowSurrogateAt(off) || isLowSurrogateAt(off + rLen)) {
        useCodePointOffsets = true;
        break;
      }
    }
  }
  const mapOffset = (rawPos: number): number => {
    const pos = Math.max(0, Math.floor(rawPos));
    if (useCodePointOffsets && cpToUtf16) {
      return cpToUtf16[Math.min(pos, cpToUtf16.length - 1)] ?? len;
    }
    const clamped = Math.min(len, pos);
    return isLowSurrogateAt(clamped) ? clamped + 1 : clamped;
  };

  if (Array.isArray(inlineStyleRanges)) {
    for (const r of inlineStyleRanges) {
      if (!r || typeof r !== 'object') continue;
      const offset = Number(r.offset);
      const length = Number(r.length);
      const style = String(r.style ?? '').toLowerCase();
      if (
        !Number.isFinite(offset) ||
        !Number.isFinite(length) ||
        length <= 0
      ) {
        continue;
      }
      const start = mapOffset(offset);
      const end = Math.max(start, mapOffset(offset + length));
      if (end > start && style) {
        styles.push({ start, end, style });
      }
    }
  }

  const links: Array<{ start: number; end: number; href: string }> = [];
  if (Array.isArray(entityRanges)) {
    for (const r of entityRanges) {
      if (!r || typeof r !== 'object') continue;
      const offset = Number(r.offset);
      const length = Number(r.length);
      const key = r.key !== undefined ? String(r.key) : '';
      if (
        !key ||
        !Number.isFinite(offset) ||
        !Number.isFinite(length) ||
        length <= 0
      ) {
        continue;
      }
      const ent = entityMap.get(key);
      if (!ent || typeof ent !== 'object') continue;
      const entType = String(ent.type ?? '').toUpperCase();
      if (entType !== 'LINK' && entType !== 'URL') continue;
      const href = sanitizeSafeArticleHttpUrl(
        ent.data?.url ??
          ent.data?.href ??
          ent.data?.expanded_url ??
          ent.data?.url_entity?.expanded_url ??
          ent.url
      );
      if (!href) continue;
      const start = mapOffset(offset);
      const end = Math.max(start, mapOffset(offset + length));
      if (end > start) {
        links.push({ start, end, href });
      }
    }
  }

  if (styles.length === 0 && links.length === 0) return undefined;

  const boundaries = new Set<number>([0, len]);
  for (const s of styles) {
    boundaries.add(s.start);
    boundaries.add(s.end);
  }
  for (const l of links) {
    boundaries.add(l.start);
    boundaries.add(l.end);
  }
  const sorted = [...boundaries].sort((a, b) => a - b);
  const cap = Math.min(MAX_ARTICLE_SPANS_PER_BLOCK, remainingSpanBudget);
  const spans: ExtractedArticleSpan[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]!;
    const end = sorted[i + 1]!;
    if (end <= start) continue;
    if (spans.length >= cap - 1 && i < sorted.length - 2) {
      spans.push({ text: text.slice(start) });
      break;
    }
    const segText = text.slice(start, end);
    let bold = false;
    let italic = false;
    let code = false;
    let strikethrough = false;
    let href: string | undefined;

    for (const s of styles) {
      if (s.start <= start && s.end >= end) {
        if (s.style === 'bold') bold = true;
        else if (s.style === 'italic') italic = true;
        else if (s.style === 'code') code = true;
        else if (s.style === 'strikethrough') strikethrough = true;
      }
    }
    for (const l of links) {
      if (l.start <= start && l.end >= end) {
        href = l.href;
        break;
      }
    }
    spans.push({
      text: segText,
      ...(bold ? { bold: true } : {}),
      ...(italic ? { italic: true } : {}),
      ...(code ? { code: true } : {}),
      ...(strikethrough ? { strikethrough: true } : {}),
      ...(href ? { href } : {}),
    });
  }

  return spans.length > 0 ? spans : undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractRichArticle(articleRes: any): ExtractedArticle | undefined {
  if (!articleRes || typeof articleRes !== 'object') return undefined;
  const title =
    typeof articleRes.title === 'string' && articleRes.title.trim()
      ? articleRes.title.trim().slice(0, 300)
      : '';
  const rawPreview = articleRes.preview_text ?? articleRes.summary;
  const previewText =
    typeof rawPreview === 'string' && rawPreview.trim()
      ? rawPreview.trim().slice(0, 800)
      : undefined;
  const id =
    typeof articleRes.rest_id === 'string' || typeof articleRes.id === 'string'
      ? String(articleRes.rest_id ?? articleRes.id).slice(0, 64)
      : undefined;

  const coverInfo =
    articleRes.cover_media?.media_info ?? articleRes.cover_media ?? undefined;
  const rawCoverUrl =
    coverInfo?.original_img_url ??
    coverInfo?.originalImgUrl ??
    coverInfo?.url ??
    articleRes.cover_media?.media_url_https;
  const safeCover = sanitizeSafeArticleHttpUrl(rawCoverUrl);
  const coverNorm = safeCover ? buildTwimgPhotoUrls(safeCover) : undefined;
  const rawCoverAlt =
    coverInfo?.alt_text ?? articleRes.cover_media?.alt_text ?? undefined;
  const coverAlt =
    typeof rawCoverAlt === 'string' && rawCoverAlt.trim()
      ? rawCoverAlt.trim().slice(0, 300)
      : undefined;

  const blocks: ExtractedArticleBlock[] = [];
  let truncated = false;
  let totalSpans = 0;

  const contentState =
    articleRes.content_state ?? articleRes.contentState ?? undefined;
  const rawBlocks = Array.isArray(contentState?.blocks)
    ? contentState.blocks
    : null;

  if (rawBlocks && rawBlocks.length > 0) {
    const entityMap = normalizeDraftEntityMap(contentState?.entityMap);
    const mediaById = extractArticleMediaById(articleRes);

    for (const rawBlock of rawBlocks) {
      if (blocks.length >= MAX_ARTICLE_BLOCKS) {
        truncated = true;
        break;
      }
      if (!rawBlock || typeof rawBlock !== 'object') continue;
      const rawType = String(rawBlock.type ?? '').toLowerCase();
      const rawText =
        typeof rawBlock.text === 'string'
          ? rawBlock.text.slice(0, MAX_ARTICLE_BLOCK_CHARS)
          : '';

      if (rawType === 'atomic') {
        const entityRanges = Array.isArray(rawBlock.entityRanges)
          ? rawBlock.entityRanges
          : [];
        for (const er of entityRanges) {
          if (blocks.length >= MAX_ARTICLE_BLOCKS) {
            truncated = true;
            break;
          }
          const entKey = er?.key !== undefined ? String(er.key) : '';
          const ent = entKey ? entityMap.get(entKey) : undefined;
          if (!ent || typeof ent !== 'object') continue;
          const entType = String(ent.type ?? '').toUpperCase();
          if (entType === 'DIVIDER') {
            blocks.push({ kind: 'divider' });
          } else if (entType === 'MARKDOWN') {
            const mdRaw =
              typeof ent.data?.markdown === 'string'
                ? ent.data.markdown.slice(0, MAX_ARTICLE_BLOCK_CHARS)
                : '';
            if (mdRaw.trim()) {
              const fenceMatch = mdRaw
                .trim()
                .match(/^```([a-zA-Z0-9_+-]*)\n([\s\S]*?)\n?```$/);
              if (fenceMatch) {
                blocks.push({
                  kind: 'code',
                  language: fenceMatch[1] || undefined,
                  text: fenceMatch[2] ?? '',
                });
              } else {
                blocks.push({ kind: 'code', text: mdRaw.trim() });
              }
            }
          } else if (entType === 'MEDIA') {
            const mItems = Array.isArray(ent.data?.mediaItems)
              ? ent.data.mediaItems
              : ent.data?.mediaId || ent.data?.media_id
                ? [{ mediaId: ent.data.mediaId ?? ent.data.media_id }]
                : [];
            for (const mi of mItems) {
              if (blocks.length >= MAX_ARTICLE_BLOCKS) {
                truncated = true;
                break;
              }
              const mid = String(mi?.mediaId ?? mi?.media_id ?? '').trim();
              const resolved = mid ? mediaById.get(mid) : undefined;
              if (resolved) {
                const captionRaw = ent.data?.caption;
                const caption =
                  typeof captionRaw === 'string' && captionRaw.trim()
                    ? captionRaw.trim().slice(0, 400)
                    : undefined;
                blocks.push({
                  kind: 'media',
                  media:
                    caption && !resolved.alt
                      ? { ...resolved, alt: caption }
                      : resolved,
                });
              }
            }
          }
        }
        continue;
      }

      const kind = mapDraftBlockType(rawType);
      if (!kind || kind === 'media') continue;
      if (!rawText.trim() && kind !== 'code') continue;

      if (kind === 'code') {
        blocks.push({
          kind: 'code',
          text: rawText,
          ...(typeof rawBlock.data?.language === 'string' &&
          rawBlock.data.language.trim()
            ? { language: rawBlock.data.language.trim().slice(0, 32) }
            : {}),
        });
        continue;
      }

      const spans = buildInlineSpans(
        rawText,
        rawBlock.inlineStyleRanges,
        rawBlock.entityRanges,
        entityMap,
        MAX_ARTICLE_TOTAL_SPANS - totalSpans
      );
      if (spans) {
        totalSpans += spans.length;
        blocks.push({ kind, spans });
      } else {
        blocks.push({ kind, text: rawText });
      }
    }
  } else if (
    typeof articleRes.plain_text === 'string' &&
    articleRes.plain_text.trim()
  ) {
    const paras = articleRes.plain_text
      .split(/\n{2,}/)
      .map((p: string) => p.trim())
      .filter(Boolean);
    for (const p of paras) {
      if (blocks.length >= MAX_ARTICLE_BLOCKS) {
        truncated = true;
        break;
      }
      blocks.push({
        kind: 'paragraph',
        text: p.slice(0, MAX_ARTICLE_BLOCK_CHARS),
      });
    }
  }

  if (!title && !previewText && blocks.length === 0 && !coverNorm) {
    return undefined;
  }

  return {
    ...(id ? { id } : {}),
    title: title || previewText?.slice(0, 120) || 'Article',
    ...(previewText ? { previewText } : {}),
    ...(coverNorm
      ? {
          coverImageUrl: coverNorm.previewUrl,
          coverOrigUrl: coverNorm.origUrl,
        }
      : {}),
    ...(coverAlt ? { coverAlt } : {}),
    blocks,
    ...(truncated ? { truncated: true } : {}),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractArticleFields(...rawTweets: any[]): {
  articleTitle?: string;
  articlePreview?: string;
  article?: ExtractedArticle;
} {
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const articleRes =
      rt.article?.article_results?.result ?? rt.article?.result;
    if (!articleRes || typeof articleRes !== 'object') continue;
    const title =
      typeof articleRes.title === 'string' && articleRes.title.trim()
        ? articleRes.title.trim().slice(0, 300)
        : undefined;
    const rawPreview = articleRes.preview_text ?? articleRes.summary;
    const preview =
      typeof rawPreview === 'string' && rawPreview.trim()
        ? rawPreview.trim().slice(0, 800)
        : undefined;
    const article = extractRichArticle(articleRes);
    if (title || preview || article) {
      return {
        ...(title ? { articleTitle: title } : {}),
        ...(preview ? { articlePreview: preview } : {}),
        ...(article ? { article } : {}),
      };
    }
  }
  return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractUnifiedCardMediaEntities(rt: any): unknown[] {
  const card = rt?.card;
  if (!card || typeof card !== 'object') return [];
  const bindings = card.legacy?.binding_values ?? card.binding_values;
  let rawUc: unknown;
  if (Array.isArray(bindings)) {
    const found = bindings.find(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (b: any) => b && typeof b === 'object' && b.key === 'unified_card'
    );
    rawUc =
      found?.value?.string_value ??
      found?.string_value ??
      (typeof found?.value === 'string' ? found.value : undefined);
  } else if (bindings && typeof bindings === 'object') {
    const entry = bindings.unified_card;
    rawUc =
      typeof entry === 'string'
        ? entry
        : (entry?.string_value ?? entry?.value?.string_value);
  }
  if (typeof rawUc !== 'string' || rawUc.length < 4 || rawUc.length > 32768) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawUc);
    if (parsed?.media_entities && typeof parsed.media_entities === 'object') {
      return Object.values(parsed.media_entities);
    }
  } catch {
    // Ignore malformed unified_card JSON
  }
  return [];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractMediaItems(...rawTweets: any[]): ExtractedMediaItem[] {
  const out: ExtractedMediaItem[] = [];
  const seenIndexByKey = new Map<string, number>();
  for (const rt of rawTweets) {
    if (!rt || typeof rt !== 'object') continue;
    const lists = [
      rt.media_entities2,
      rt.details?.media_entities2,
      rt.content?.media_entities2,
      rt.media_entities,
      rt.details?.media_entities,
      rt.content?.media_entities,
      rt.legacy?.extended_entities?.media,
      rt.legacy?.entities?.media,
      rt.note_tweet?.note_tweet_results?.result?.media?.inline_media?.map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (im: any) => im?.media ?? im
      ),
      extractUnifiedCardMediaEntities(rt),
    ];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rawType = String(item.type ?? 'photo').toLowerCase();
        const type: ExtractedMediaType =
          rawType === 'video'
            ? 'video'
            : rawType === 'animated_gif'
              ? 'animated_gif'
              : 'photo';
        const rawPoster = item.media_url_https ?? item.url;
        const posterUrl = isSafeTwimgMediaUrl(rawPoster)
          ? rawPoster.trim()
          : undefined;

        let bestVideoUrl: string | undefined;
        let bestBitrate = -1;
        if (type === 'video' || type === 'animated_gif') {
          const variants = item.video_info?.variants;
          if (Array.isArray(variants)) {
            for (const v of variants) {
              if (!v || typeof v !== 'object' || !isSafeTwimgMediaUrl(v.url)) {
                continue;
              }
              const ct = String(v.content_type ?? '').toLowerCase();
              if (ct !== 'video/mp4' && !/\.mp4(?:[?#]|$)/i.test(v.url)) {
                continue;
              }
              const br =
                typeof v.bitrate === 'number' && Number.isFinite(v.bitrate)
                  ? v.bitrate
                  : 0;
              if (br >= bestBitrate) {
                bestBitrate = br;
                bestVideoUrl = v.url.trim();
              }
            }
          }
        }

        if (!posterUrl && !bestVideoUrl) continue;
        const rawDuration = item.video_info?.duration_millis;
        const durationMs =
          typeof rawDuration === 'number' &&
          Number.isFinite(rawDuration) &&
          rawDuration > 0
            ? Math.round(rawDuration)
            : undefined;

        const dedupKey = String(
          item.id_str ?? item.media_key ?? bestVideoUrl ?? posterUrl
        );
        const existingIdx = seenIndexByKey.get(dedupKey);
        if (existingIdx !== undefined) {
          const prev = out[existingIdx];
          if (prev && bestVideoUrl && !prev.videoUrl) {
            out[existingIdx] = {
              ...prev,
              type,
              videoUrl: bestVideoUrl,
              ...(durationMs ? { durationMs } : {}),
            };
          }
          continue;
        }
        if (out.length >= 8) continue;
        seenIndexByKey.set(dedupKey, out.length);

        const rawWidth =
          item.original_info?.width ?? item.sizes?.large?.w ?? undefined;
        const rawHeight =
          item.original_info?.height ?? item.sizes?.large?.h ?? undefined;
        const width =
          typeof rawWidth === 'number' &&
          Number.isFinite(rawWidth) &&
          rawWidth > 0
            ? Math.round(rawWidth)
            : undefined;
        const height =
          typeof rawHeight === 'number' &&
          Number.isFinite(rawHeight) &&
          rawHeight > 0
            ? Math.round(rawHeight)
            : undefined;
        const rawAlt = item.ext_alt_text ?? item.alt_text;
        const alt =
          typeof rawAlt === 'string' && rawAlt.trim()
            ? rawAlt.trim().slice(0, 500)
            : undefined;

        if (type === 'photo' && posterUrl) {
          const { previewUrl, origUrl } = buildTwimgPhotoUrls(posterUrl);
          out.push({
            type: 'photo',
            url: previewUrl,
            origUrl,
            ...(width ? { width } : {}),
            ...(height ? { height } : {}),
            ...(alt ? { alt } : {}),
          });
        } else {
          out.push({
            type,
            url: posterUrl ?? bestVideoUrl!,
            ...(bestVideoUrl ? { videoUrl: bestVideoUrl } : {}),
            ...(durationMs ? { durationMs } : {}),
            ...(width ? { width } : {}),
            ...(height ? { height } : {}),
            ...(alt ? { alt } : {}),
          });
        }
      }
    }
  }
  return out;
}

/**
 * Extracts normalized ExtractedTweet from an X GraphQL timeline itemContent object
 * (supports both 2026 `details`/`counts`/`content` schema and `legacy` schema).
 */
export function extractTweetFromItemContent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  itemContent: any,
  scene: TweetScene,
  focalTweetId?: string,
  focalAuthor?: FocalTweetAuthor,
  timelineFeed?: TimelineFeed,
  allowFocalReadOnly = false
): ExtractedTweet | null {
  if (!itemContent || typeof itemContent !== 'object') return null;

  const tweetResultsWrapper =
    itemContent.tweet_results ?? itemContent.tweetResult;
  const rawTweet = unwrapTweetResult(tweetResultsWrapper?.result);
  if (!rawTweet) return null;

  const legacy = rawTweet.legacy ?? {};
  const details = rawTweet.details ?? {};
  const counts = rawTweet.counts ?? {};

  const tweetId = String(
    rawTweet.rest_id ?? tweetResultsWrapper?.rest_id ?? legacy.id_str ?? ''
  );
  if (!tweetId) return null;

  const isFocal = Boolean(focalTweetId && tweetId === focalTweetId);
  // Never filter the main focal tweet that the user clicked on in TweetDetail!
  if (isFocal && !allowFocalReadOnly) {
    return null;
  }

  const userResult =
    rawTweet.core?.user_results ?? rawTweet.core?.user_result;
  const author = extractAuthorFromUserResult(userResult);
  if (!author) return null;

  // Tweet creation timestamp strictly from tweet-level fields (never rawTweet.core, which holds user registration metadata)
  const rawTweetCreatedAtMs =
    typeof details.created_at_ms === 'number'
      ? details.created_at_ms
      : typeof rawTweet.created_at_ms === 'number'
        ? rawTweet.created_at_ms
        : typeof legacy.created_at_ms === 'number'
          ? legacy.created_at_ms
          : undefined;
  const rawTweetCreatedAtStr =
    typeof details.created_at === 'string'
      ? details.created_at
      : typeof legacy.created_at === 'string'
        ? legacy.created_at
        : typeof rawTweet.created_at === 'string'
          ? rawTweet.created_at
          : undefined;
  const createdAtMs = deriveTweetTimestampMs(
    tweetId,
    rawTweetCreatedAtStr,
    rawTweetCreatedAtMs
  );

  // Full text (handles NoteTweet, 2026 details.full_text / content.text, and legacy.full_text)
  const noteTweetText = rawTweet.note_tweet?.note_tweet_results?.result?.text;
  const text = String(
    noteTweetText ??
      details.full_text ??
      rawTweet.content?.text ??
      legacy.full_text ??
      legacy.text ??
      ''
  );

  // Unwrap Retweet before Quote so Retweet-of-Quote also captures quotedRaw
  const retweetedRaw = unwrapTweetResult(
    legacy.retweeted_status_result?.result ??
      rawTweet.retweeted_status_result?.result
  );
  const quotedRaw = unwrapTweetResult(
    rawTweet.quoted_status_result?.result ??
      rawTweet.quoted_tweet_results?.result ??
      retweetedRaw?.quoted_status_result?.result ??
      retweetedRaw?.quoted_tweet_results?.result
  );
  const quotedAuthor = quotedRaw
    ? (extractAuthorFromUserResult(
        quotedRaw.core?.user_results ?? quotedRaw.core?.user_result
      ) ?? undefined)
    : undefined;
  const retweetedAuthor = retweetedRaw
    ? (extractAuthorFromUserResult(
        retweetedRaw.core?.user_results ?? retweetedRaw.core?.user_result
      ) ?? undefined)
    : undefined;

  const rawQuotedText =
    quotedRaw?.note_tweet?.note_tweet_results?.result?.text ??
    quotedRaw?.details?.full_text ??
    quotedRaw?.legacy?.full_text ??
    quotedRaw?.legacy?.text;
  const quotedText =
    rawQuotedText !== undefined &&
    rawQuotedText !== null &&
    String(rawQuotedText).length > 0
      ? String(rawQuotedText)
      : undefined;

  const rawRetweetedText =
    retweetedRaw?.note_tweet?.note_tweet_results?.result?.text ??
    retweetedRaw?.details?.full_text ??
    retweetedRaw?.legacy?.full_text ??
    retweetedRaw?.legacy?.text;
  const retweetedText = retweetedRaw
    ? rawRetweetedText !== undefined && rawRetweetedText !== null
      ? String(rawRetweetedText)
      : ''
    : undefined;

  // On a pure Retweet, outer rawTweet only echoes retweetedRaw's entities (sometimes with
  // trailing-slash normalization differences), so keep all RT URLs strictly under retweetedUrls.
  const rtCard = retweetedRaw
    ? extractCardMetadata(retweetedRaw, rawTweet)
    : { urls: [] as string[] };
  const primaryCard = retweetedRaw
    ? { urls: [] as string[] }
    : extractCardMetadata(rawTweet);
  const quotedCard = quotedRaw
    ? extractCardMetadata(quotedRaw)
    : { urls: [] as string[] };

  const urlMap = extractTcoUrlMap(rawTweet, retweetedRaw, quotedRaw);
  const hiddenTcoUrls = extractHiddenTcoUrls(
    urlMap,
    rawTweet,
    retweetedRaw,
    quotedRaw
  );
  const rtUrls = retweetedRaw
    ? mergeUniqueStrings(extractExpandedUrls(retweetedRaw, rawTweet), rtCard.urls)
    : [];
  const urls = retweetedRaw
    ? []
    : mergeUniqueStrings(extractExpandedUrls(rawTweet), primaryCard.urls);
  const quotedUrls = quotedRaw
    ? mergeUniqueStrings(extractExpandedUrls(quotedRaw), quotedCard.urls)
    : [];

  const outerTags = countTweetTags(rawTweet, text);
  const rtTags = retweetedRaw
    ? countTweetTags(retweetedRaw, retweetedText ?? '')
    : { hashtags: 0, cashtags: 0 };
  const hashtagCount = Math.max(outerTags.hashtags, rtTags.hashtags);
  const cashtagCount = Math.max(outerTags.cashtags, rtTags.cashtags);

  const mediaLists = [
    rawTweet.media_entities2,
    details.media_entities2,
    rawTweet.content?.media_entities2,
    rawTweet.media_entities,
    details.media_entities,
    legacy.extended_entities?.media,
    legacy.entities?.media,
  ];
  const hasMedia =
    mediaLists.some((m) => Array.isArray(m) && m.length > 0) ||
    extractUnifiedCardMediaEntities(rawTweet).length > 0;
  const altParts: string[] = [];
  const seenAlts = new Set<string>();
  let altTotalLen = 0;
  for (const mList of mediaLists) {
    if (!Array.isArray(mList)) continue;
    for (const item of mList) {
      const rawAlt = item?.ext_alt_text ?? item?.alt_text;
      if (typeof rawAlt !== 'string' || altTotalLen >= 1000) continue;
      const trimmedAlt = rawAlt.trim();
      if (!trimmedAlt || seenAlts.has(trimmedAlt)) continue;
      const capped =
        altTotalLen + trimmedAlt.length > 1000
          ? trimmedAlt.slice(0, 1000 - altTotalLen)
          : trimmedAlt;
      seenAlts.add(trimmedAlt);
      altParts.push(capped);
      altTotalLen += capped.length;
    }
  }
  const mediaAltText = altParts.length > 0 ? altParts.join(' · ') : undefined;
  const mediaItems = retweetedRaw
    ? extractMediaItems(retweetedRaw, rawTweet)
    : extractMediaItems(rawTweet);
  const quotedMediaItems = quotedRaw ? extractMediaItems(quotedRaw) : [];
  const articleFields = retweetedRaw
    ? extractArticleFields(retweetedRaw, rawTweet)
    : extractArticleFields(rawTweet);
  const communityNote = retweetedRaw
    ? extractCommunityNote(retweetedRaw, rawTweet)
    : extractCommunityNote(rawTweet);
  const quotedCommunityNote = quotedRaw
    ? extractCommunityNote(quotedRaw)
    : undefined;
  const poll = retweetedRaw
    ? extractPoll(retweetedRaw, rawTweet)
    : extractPoll(rawTweet);
  const quotedPoll = quotedRaw ? extractPoll(quotedRaw) : undefined;
  const linkCard = !articleFields.article && !poll
    ? retweetedRaw
      ? extractLinkCard(urlMap, retweetedRaw, rawTweet)
      : extractLinkCard(urlMap, rawTweet)
    : undefined;
  const quotedLinkCard =
    quotedRaw && !quotedPoll ? extractLinkCard(urlMap, quotedRaw) : undefined;
  const rawRetweetedId = retweetedRaw
    ? String(retweetedRaw.rest_id ?? retweetedRaw.legacy?.id_str ?? '')
    : '';
  const rawQuotedId = quotedRaw
    ? String(quotedRaw.rest_id ?? quotedRaw.legacy?.id_str ?? '')
    : '';

  const lang = normalizeTweetLang(
    details.lang ??
      rawTweet.lang ??
      legacy.lang ??
      retweetedRaw?.details?.lang ??
      retweetedRaw?.legacy?.lang
  );

  const isPromoted = Boolean(
    itemContent.promotedMetadata ||
      itemContent.promoted_metadata ||
      itemContent.TweetPromotedMetadata
  );

  const inReplyToTweetId =
    details.in_reply_to_status_id_str ??
    rawTweet.in_reply_to_status_id_str ??
    rawTweet.reply_to_results?.rest_id ??
    rawTweet.reply_to_results?.result?.rest_id ??
    legacy.in_reply_to_status_id_str;
  const inReplyToUserId =
    details.in_reply_to_user_id_str ??
    rawTweet.in_reply_to_user_id_str ??
    rawTweet.reply_to_user_results?.rest_id ??
    rawTweet.reply_to_user_results?.result?.rest_id ??
    rawTweet.reply_to_results?.result?.core?.user_results?.rest_id ??
    rawTweet.reply_to_results?.result?.core?.user_results?.result?.rest_id ??
    legacy.in_reply_to_user_id_str;
  const isReply = Boolean(
    !isFocal && (inReplyToTweetId || scene === 'reply')
  );

  let resolvedFocal = focalAuthor;
  if (
    !resolvedFocal &&
    focalTweetId &&
    inReplyToTweetId &&
    String(inReplyToTweetId) === focalTweetId &&
    inReplyToUserId
  ) {
    resolvedFocal = {
      restId: String(inReplyToUserId),
      screenName: '',
      name: '',
      followersCount: 0,
    };
  }

  const replyCount = toNonNegativeFiniteCount(
    counts.reply_count ?? legacy.reply_count ?? 0
  );
  const favoriteCount = toNonNegativeFiniteCount(
    counts.favorite_count ?? legacy.favorite_count ?? 0
  );
  const viewCount = toNonNegativeFiniteCount(rawTweet.views?.count ?? 0);
  const retweetCount = toNonNegativeFiniteCount(
    counts.retweet_count ?? legacy.retweet_count ?? 0
  );
  const bookmarkCount = toNonNegativeFiniteCount(
    counts.bookmark_count ?? legacy.bookmark_count ?? 0
  );
  const quoteCount = toNonNegativeFiniteCount(
    counts.quote_count ?? legacy.quote_count ?? 0
  );

  const retweetedCreatedAtMs = retweetedRaw
    ? extractRawTweetTimestampMs(retweetedRaw)
    : undefined;
  const rtCounts = retweetedRaw?.counts ?? {};
  const rtLegacy = retweetedRaw?.legacy ?? {};
  const retweetedViewCount = retweetedRaw
    ? toNonNegativeFiniteCount(retweetedRaw.views?.count ?? 0)
    : 0;
  const retweetedFavoriteCount = retweetedRaw
    ? toNonNegativeFiniteCount(
        rtCounts.favorite_count ?? rtLegacy.favorite_count ?? 0
      )
    : 0;
  const retweetedBookmarkCount = retweetedRaw
    ? toNonNegativeFiniteCount(
        rtCounts.bookmark_count ?? rtLegacy.bookmark_count ?? 0
      )
    : 0;
  const retweetedQuoteCount = retweetedRaw
    ? toNonNegativeFiniteCount(
        rtCounts.quote_count ?? rtLegacy.quote_count ?? 0
      )
    : 0;
  const retweetedReplyCount = retweetedRaw
    ? toNonNegativeFiniteCount(
        rtCounts.reply_count ?? rtLegacy.reply_count ?? 0
      )
    : 0;
  const retweetedRetweetCount = retweetedRaw
    ? toNonNegativeFiniteCount(
        rtCounts.retweet_count ?? rtLegacy.retweet_count ?? 0
      )
    : 0;

  const quotedCreatedAtMs = quotedRaw
    ? extractRawTweetTimestampMs(quotedRaw)
    : undefined;
  const editCount = extractEditCount(retweetedRaw ?? rawTweet);
  const replyRestriction = extractReplyRestriction(retweetedRaw ?? rawTweet);
  const viewerStateSource = retweetedRaw ? rtLegacy : legacy;
  const viewerFavorited =
    typeof viewerStateSource.favorited === 'boolean'
      ? viewerStateSource.favorited
      : undefined;
  const viewerBookmarked =
    typeof viewerStateSource.bookmarked === 'boolean'
      ? viewerStateSource.bookmarked
      : undefined;
  const viewerRetweeted =
    typeof viewerStateSource.retweeted === 'boolean'
      ? viewerStateSource.retweeted
      : undefined;

  return {
    tweetId,
    ...(createdAtMs !== undefined ? { createdAtMs } : {}),
    text,
    ...(primaryCard.cardText ? { cardText: primaryCard.cardText } : {}),
    ...(articleFields.articleTitle
      ? { articleTitle: articleFields.articleTitle }
      : {}),
    ...(articleFields.articlePreview
      ? { articlePreview: articleFields.articlePreview }
      : {}),
    ...(articleFields.article ? { article: articleFields.article } : {}),
    ...(communityNote ? { communityNote } : {}),
    ...(quotedCommunityNote ? { quotedCommunityNote } : {}),
    ...(poll ? { poll } : {}),
    ...(quotedPoll ? { quotedPoll } : {}),
    ...(linkCard ? { linkCard } : {}),
    ...(quotedLinkCard ? { quotedLinkCard } : {}),
    ...(mediaAltText ? { mediaAltText } : {}),
    ...(mediaItems.length > 0 ? { mediaItems } : {}),
    ...(viewerFavorited !== undefined ? { viewerFavorited } : {}),
    ...(viewerBookmarked !== undefined ? { viewerBookmarked } : {}),
    ...(viewerRetweeted !== undefined ? { viewerRetweeted } : {}),
    ...(rawRetweetedId ? { retweetedTweetId: rawRetweetedId } : {}),
    ...(retweetedText !== undefined ? { retweetedText } : {}),
    ...(rtCard.cardText ? { retweetedCardText: rtCard.cardText } : {}),
    ...(retweetedCreatedAtMs !== undefined ? { retweetedCreatedAtMs } : {}),
    ...(retweetedViewCount > 0 ? { retweetedViewCount } : {}),
    ...(retweetedFavoriteCount > 0 ? { retweetedFavoriteCount } : {}),
    ...(retweetedBookmarkCount > 0 ? { retweetedBookmarkCount } : {}),
    ...(retweetedQuoteCount > 0 ? { retweetedQuoteCount } : {}),
    ...(retweetedReplyCount > 0 ? { retweetedReplyCount } : {}),
    ...(retweetedRetweetCount > 0 ? { retweetedRetweetCount } : {}),
    ...(rawQuotedId ? { quotedTweetId: rawQuotedId } : {}),
    quotedText,
    ...(quotedCard.cardText ? { quotedCardText: quotedCard.cardText } : {}),
    ...(quotedCreatedAtMs !== undefined ? { quotedCreatedAtMs } : {}),
    ...(quotedMediaItems.length > 0 ? { quotedMediaItems } : {}),
    lang,
    hasMedia,
    urls,
    ...(urlMap ? { urlMap } : {}),
    ...(hiddenTcoUrls ? { hiddenTcoUrls } : {}),
    ...(rtUrls.length > 0 ? { retweetedUrls: rtUrls } : {}),
    ...(quotedUrls.length > 0 ? { quotedUrls } : {}),
    hashtagCount,
    cashtagCount,
    isPromoted,
    isReply,
    ...(isFocal ? { isFocalTweet: true } : {}),
    inReplyToTweetId: inReplyToTweetId ? String(inReplyToTweetId) : undefined,
    ...(inReplyToUserId ? { inReplyToUserId: String(inReplyToUserId) } : {}),
    ...(focalTweetId ? { focalTweetId } : {}),
    replyCount,
    favoriteCount,
    viewCount,
    ...(retweetCount > 0 ? { retweetCount } : {}),
    ...(bookmarkCount > 0 ? { bookmarkCount } : {}),
    ...(quoteCount > 0 ? { quoteCount } : {}),
    ...(editCount !== undefined ? { editCount } : {}),
    ...(replyRestriction ? { replyRestriction } : {}),
    scene,
    ...(timelineFeed ? { timelineFeed } : {}),
    author,
    retweetedAuthor,
    quotedAuthor,
    focalAuthor: resolvedFocal,
  };
}

export interface GraphqlProcessResult {
  modified: boolean;
  interceptedLogs: InterceptionLogEntry[];
  decisionsByTweetId: Record<
    string,
    {
      decision: InterceptionDecision;
      tweet: ExtractedTweet;
    }
  >;
  authorsByScreenName: Record<
    string,
    {
      author: ExtractedAuthor;
      riskBadges: string[];
    }
  >;
  focalTweet?: ExtractedTweet;
  clutterStrippedCount?: number;
  extractedTweetCount: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function locateFocalAuthor(node: any, focalTweetId: string, depth = 0): ExtractedAuthor | undefined {
  if (!node || typeof node !== 'object' || depth > 14) return undefined;
  const rawTweet = unwrapTweetResult(node.tweet_results?.result ?? node.result);
  if (rawTweet && (node.tweet_results || node.rest_id === focalTweetId)) {
    const id = String(
      rawTweet.rest_id ??
        node.tweet_results?.rest_id ??
        node.rest_id ??
        rawTweet.legacy?.id_str ??
        ''
    );
    if (id === focalTweetId) {
      const userRes =
        rawTweet.core?.user_results ?? rawTweet.core?.user_result;
      return extractAuthorFromUserResult(userRes) ?? undefined;
    }
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = locateFocalAuthor(child, focalTweetId, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  for (const key of Object.keys(node)) {
    const found = locateFocalAuthor(node[key], focalTweetId, depth + 1);
    if (found) return found;
  }
  return undefined;
}

export interface ProcessGraphqlOptions extends EvaluateTweetOptions {
  /**
   * When `false`, evaluates tweets purely read-only without recording into
   * `SlidingWindowTracker`, `ThreadDuplicateTracker`, or `SessionCopypastaTracker`.
   * Defaults to `true`.
   */
  recordInWindow?: boolean;
}

/**
 * Recursively traverses an X GraphQL / Relay response payload:
 * - Extracts UserByScreenName / user_result_by_screen_name / timeline author metadata
 * - Evaluates every tweet against FilterConfig
 * - In `strip` mode, mutates `instructions` in-place to remove blocked tweets before React renders
 * - In `collapse` or `badge_only` mode, keeps the entries and returns `decisionsByTweetId` for DOM rendering
 */
export function processGraphqlResponsePayload(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
  graphqlUrl: string,
  pagePathname: string,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  windowTracker?: SlidingWindowTracker,
  duplicateTracker?: ThreadDuplicateTracker,
  options?: ProcessGraphqlOptions
): GraphqlProcessResult {
  const result: GraphqlProcessResult = {
    modified: false,
    interceptedLogs: [],
    decisionsByTweetId: {},
    authorsByScreenName: {},
    extractedTweetCount: 0,
  };

  if (!payload || typeof payload !== 'object') {
    return result;
  }

  const scene = detectSceneFromUrl(graphqlUrl, pagePathname);
  const inferTimelineFeedFromPayload = (): TimelineFeed | undefined => {
    const home = payload?.data?.home;
    if (home && typeof home === 'object') {
      if (home.home_latest_timeline_urt) return 'following';
      const timelineId = String(
        home.home_timeline_urt?.id ??
          home.home_timeline_urt?.timeline?.id ??
          ''
      );
      if (/latest|following|chronological/i.test(timelineId)) {
        return 'following';
      }
      if (home.home_timeline_urt) return 'for_you';
    }
    return undefined;
  };
  const timelineFeed =
    scene === 'timeline'
      ? (detectTimelineFeedFromUrl(graphqlUrl, pagePathname) ??
        inferTimelineFeedFromPayload())
      : undefined;
  const statusMatch = pagePathname.match(
    /\/(?:([a-zA-Z0-9_]{1,15})\/)?status\/(\d+)/
  );
  const graphqlPathPart = graphqlUrl.split(/[?#]/, 1)[0] ?? graphqlUrl;
  const urlFocalMatch = /TweetDetail/i.test(graphqlPathPart)
    ? graphqlUrl
        .replace(/%22/gi, '"')
        .replace(/%3a/gi, ':')
        .replace(/%20/g, ' ')
        .match(/(?:focalTweetId|focal_tweet_id)"[\s+]*:[\s+]*"(\d+)/i)
    : null;
  const focalTweetId =
    scene === 'reply' ? (urlFocalMatch?.[1] ?? statusMatch?.[2]) : undefined;
  const focalHandleFromPath =
    focalTweetId && (!urlFocalMatch || statusMatch?.[2] === focalTweetId)
      ? (statusMatch?.[1] ?? '')
      : '';
  const activeDuplicateTracker =
    duplicateTracker ??
    (scene === 'reply' ? new ThreadDuplicateTracker() : undefined);
  const seenExtractedTweetIds = new Set<string>();
  const viewerUid =
    typeof options?.viewerUid === 'string' && options.viewerUid.length > 0
      ? options.viewerUid
      : undefined;
  const shouldRecordInWindow = options?.recordInWindow !== false;

  const recordAuthor = (author: ExtractedAuthor) => {
    if (!author.screenName) return;
    const key = author.screenName.toLowerCase();
    const prev = Object.prototype.hasOwnProperty.call(
      result.authorsByScreenName,
      key
    )
      ? result.authorsByScreenName[key]?.author
      : undefined;
    const merged = prev ? mergeAuthors(prev, author) : author;
    const profileEval = evaluateAuthorProfile(
      merged,
      config,
      crowdSnapshot,
      viewerUid,
      options?.nowMs
    );
    Object.defineProperty(result.authorsByScreenName, key, {
      value: {
        author: merged,
        riskBadges: profileEval.riskBadges,
      },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  };

  let focalAuthor: FocalTweetAuthor | undefined;
  if (focalTweetId) {
    const located = locateFocalAuthor(payload, focalTweetId);
    if (located) {
      recordAuthor(located);
      focalAuthor = {
        restId: located.restId,
        screenName: located.screenName || focalHandleFromPath,
        name: located.name,
        followersCount: located.followersCount,
      };
      activeDuplicateTracker?.recordFocalAuthor(focalTweetId, focalAuthor);
    } else {
      focalAuthor = activeDuplicateTracker?.getFocalAuthor(focalTweetId);
    }
  }

  // Check if this is a UserByScreenName / user_result_by_screen_name / viewer_v2 response
  const topUserCandidates = [
    payload?.data?.user?.result,
    payload?.data?.user_result_by_screen_name?.result,
    payload?.data?.user_result_by_rest_id?.result,
    payload?.data?.user_results?.result,
    payload?.data?.viewer_v2?.user_results?.result,
    payload?.data?.viewer?.user_results?.result,
  ];
  for (const candidate of topUserCandidates) {
    if (candidate) {
      const profileAuthor = extractAuthorFromUserResult(candidate);
      if (profileAuthor && profileAuthor.screenName) {
        recordAuthor(profileAuthor);
      }
    }
  }

  const normalizeConversationModuleId = (
    rawId: unknown
  ): string | undefined => {
    if (typeof rawId !== 'string') return undefined;
    const trimmed = rawId.trim();
    if (!/^conversationthread-/i.test(trimmed)) return undefined;
    const suffixMatch = /-(?:tweet|cursor)-/i.exec(trimmed);
    return suffixMatch ? trimmed.slice(0, suffixMatch.index) : trimmed;
  };

  // Pass-1 helper: checks whether a conversationthread item is an outer, non-focal, non-promoted, non-RT reply by a trusted participant
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isTrustedConversationItem = (itemContent: any): boolean => {
    if (!itemContent || typeof itemContent !== 'object') return false;
    const isPromoted = Boolean(
      itemContent.promotedMetadata ||
        itemContent.promoted_metadata ||
        itemContent.TweetPromotedMetadata
    );
    if (isPromoted) return false;
    const rawTweet = unwrapTweetResult(itemContent.tweet_results?.result);
    if (!rawTweet) return false;
    const rawId = String(
      rawTweet.rest_id ??
        itemContent.tweet_results?.rest_id ??
        rawTweet.legacy?.id_str ??
        ''
    );
    if (!rawId || (focalTweetId && rawId === focalTweetId)) return false;
    if (
      rawTweet.legacy?.retweeted_status_result?.result ||
      rawTweet.retweeted_status_result?.result ||
      /^\s*RT\s+@[a-zA-Z0-9_]{1,15}:/i.test(
        String(
          rawTweet.note_tweet?.note_tweet_results?.result?.text ??
            rawTweet.details?.full_text ??
            rawTweet.content?.text ??
            rawTweet.legacy?.full_text ??
            rawTweet.legacy?.text ??
            ''
        )
      )
    ) {
      return false;
    }
    const author = extractAuthorFromUserResult(
      rawTweet.core?.user_results ?? rawTweet.core?.user_result
    );
    if (!author?.restId) return false;
    if (viewerUid && author.restId === viewerUid) return true;
    if (
      config.whitelistUids &&
      Object.prototype.hasOwnProperty.call(config.whitelistUids, author.restId)
    ) {
      return true;
    }
    if (
      config.localBlocklistUids &&
      Object.prototype.hasOwnProperty.call(
        config.localBlocklistUids,
        author.restId
      )
    ) {
      return false;
    }
    if (focalAuthor?.restId && author.restId === focalAuthor.restId) {
      return true;
    }
    if (config.exemptFollowing && author.following) return true;
    return false;
  };

  // Helper to evaluate an itemContent and decide whether to strip it from the array
  const handleItemContent = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    itemContent: any,
    conversationTrusted = false
  ): boolean => {
    const tweet = extractTweetFromItemContent(
      itemContent,
      scene,
      focalTweetId,
      focalAuthor,
      timelineFeed
    );
    if (!tweet) {
      // Valid focal tweet inside instructions is intentionally skipped from filtering,
      // but MUST still count as extracted so zero-reply TweetDetail pages do not
      // false-trigger parse health alerts while broken instructions still report 0,
      // and exposes read-only `result.focalTweet` for sub-header telemetry rendering.
      if (focalTweetId) {
        const focalReadOnly = extractTweetFromItemContent(
          itemContent,
          scene,
          focalTweetId,
          focalAuthor,
          timelineFeed,
          true
        );
        if (focalReadOnly) {
          seenExtractedTweetIds.add(focalReadOnly.tweetId);
          recordAuthor(focalReadOnly.author);
          if (focalReadOnly.retweetedAuthor) {
            recordAuthor(focalReadOnly.retweetedAuthor);
          }
          if (focalReadOnly.quotedAuthor) {
            recordAuthor(focalReadOnly.quotedAuthor);
          }
          result.focalTweet = focalReadOnly;
        }
      }
      return false;
    }

    if (
      result.focalTweet?.createdAtMs !== undefined &&
      tweet.focalCreatedAtMs === undefined
    ) {
      tweet.focalCreatedAtMs = result.focalTweet.createdAtMs;
    }

    if (conversationTrusted) {
      tweet.conversationTrusted = true;
    }

    seenExtractedTweetIds.add(tweet.tweetId);

    // Optional UI Clean: hide pure reposts (RTs, including RTs of Quote Tweets) in Following / Lists
    // while preserving genuine Quote Tweets & original posts
    if (
      config.enabled &&
      config.uiClean?.hideRepostsInFollowing &&
      (timelineFeed === 'following' || timelineFeed === 'lists') &&
      !tweet.isFocalTweet &&
      (tweet.retweetedTweetId !== undefined ||
        tweet.retweetedText !== undefined ||
        tweet.retweetedAuthor !== undefined)
    ) {
      clutterStrippedCount += 1;
      return true;
    }

    recordAuthor(tweet.author);
    if (tweet.retweetedAuthor) {
      recordAuthor(tweet.retweetedAuthor);
    }
    if (tweet.quotedAuthor) {
      recordAuthor(tweet.quotedAuthor);
    }

    const decision = evaluateTweet(
      tweet,
      config,
      crowdSnapshot,
      windowTracker,
      shouldRecordInWindow,
      activeDuplicateTracker,
      options
    );

    Object.defineProperty(result.decisionsByTweetId, tweet.tweetId, {
      value: { decision, tweet },
      enumerable: true,
      writable: true,
      configurable: true,
    });

    if (decision.blocked && decision.ruleId && decision.reasonText) {
      const hitUid = decision.evidence?.find(
        (ev) => ev.key === 'hit_uid'
      )?.value;
      const secondaryHit = [tweet.retweetedAuthor, tweet.quotedAuthor].find(
        (u) =>
          u?.restId &&
          u.restId !== tweet.author.restId &&
          hitUid !== undefined &&
          String(hitUid) === u.restId
      );
      const logAuthor = secondaryHit ?? tweet.author;
      const snippetSource =
        secondaryHit === tweet.quotedAuthor && tweet.quotedText
          ? tweet.quotedText
          : secondaryHit === tweet.retweetedAuthor && tweet.retweetedText
            ? tweet.retweetedText
            : secondaryHit && tweet.quotedText
              ? tweet.quotedText
              : tweet.text;

      result.interceptedLogs.push({
        id: `${tweet.tweetId}-${Date.now()}`,
        tweetId: tweet.tweetId,
        authorUid: logAuthor.restId,
        authorScreenName: logAuthor.screenName,
        authorName: logAuthor.name,
        authorAvatar: logAuthor.avatarUrl,
        authorFollowers: logAuthor.followersCount,
        authorDailyRate: Math.round(logAuthor.dailyTweetRate * 10) / 10,
        authorIsBlue: logAuthor.isBlueVerified,
        ...(logAuthor.bio ? { authorBio: logAuthor.bio.slice(0, 200) } : {}),
        ...(tweet.favoriteCount > 0
          ? { favoriteCount: tweet.favoriteCount }
          : {}),
        ...(tweet.isReply ? { isReply: true } : {}),
        tweetSnippet: snippetSource.slice(0, 140),
        scene: tweet.scene,
        ruleId: decision.ruleId,
        reasonText: decision.reasonText,
        timestamp: Date.now(),
        evidence: decision.evidence,
        ...(decision.impersonatedTarget
          ? { impersonatedTarget: decision.impersonatedTarget }
          : {}),
        ...(decision.suspectedFalsePositive
          ? { suspectedFalsePositive: true }
          : {}),
        ...(decision.suspectedSignals && decision.suspectedSignals.length > 0
          ? { suspectedSignals: decision.suspectedSignals }
          : {}),
      });

      if (decision.action === 'strip') {
        return true; // Strip this entry from GraphQL JSON!
      }
    }

    return false;
  };

  const feedCleaner =
    config.enabled && config.rules.feedCleaner?.enabled
      ? config.rules.feedCleaner
      : undefined;
  let clutterStrippedCount = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recordStrippedClutterTweetSchema = (node: any) => {
    const rawT = unwrapTweetResult(node?.tweet_results?.result);
    const id = rawT ? String(rawT.rest_id ?? rawT.legacy?.id_str ?? '') : '';
    if (id) {
      const u = extractAuthorFromUserResult(
        rawT.core?.user_results?.result ?? rawT.core?.user_result?.result
      );
      if (u) seenExtractedTweetIds.add(id);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shouldStripClutterEntry = (entry: any, inDiscoverMore: { active: boolean }): boolean => {
    if (!feedCleaner || !entry || typeof entry !== 'object') return false;
    const entryId = String(entry.entryId ?? entry.entry_id ?? '').trim();
    const content = entry.content;
    const itemContent = content?.itemContent ?? content?.content;
    const component = String(
      content?.clientEventInfo?.component ??
        content?.client_event_info?.component ??
        itemContent?.clientEventInfo?.component ??
        itemContent?.client_event_info?.component ??
        ''
    ).trim();

    if (scene === 'reply' && feedCleaner.stripDiscoverMore) {
      if (inDiscoverMore.active) {
        recordStrippedClutterTweetSchema(itemContent);
        if (Array.isArray(content?.items)) {
          for (const sub of content.items) {
            recordStrippedClutterTweetSchema(
              sub?.item?.itemContent ?? sub?.item?.content
            );
          }
        }
        return true;
      }

      const labelText = String(
        itemContent?.text ??
          itemContent?.labelText ??
          itemContent?.label_text ??
          content?.header?.text ??
          ''
      ).trim();
      const itemType = itemContent?.itemType ?? itemContent?.item_type;
      const isDiscoverDivider =
        (/^(?:label|separator|heading|cursor-showmorethreads-prompt)-/i.test(
          entryId
        ) ||
          itemContent?.__typename === 'TimelineLabel' ||
          itemType === 'TimelineLabel') &&
        (/^(?:discover more|more tweets|more posts|发现更多|發掘更多|もっと見つける|더 찾아보기)$/i.test(
          labelText
        ) ||
          /^(?:related_tweets|discover_more|urt_related_tweets|rux_context|tweet_detail_related)$/i.test(
            component
          ));

      if (isDiscoverDivider) {
        inDiscoverMore.active = true;
        return true;
      }

      if (
        /^(?:tweetdetailrelatedtweets|relatedtweets|discover-more|discovermore|relevanceprompt)(?:[-_:]|$)/i.test(
          entryId
        ) ||
        /^(?:related_tweets|discover_more|urt_related_tweets|rux_context|tweet_detail_related|suggest_ranked_organic_tweet|suggest_sc_organic_tweet)$/i.test(
          component
        )
      ) {
        recordStrippedClutterTweetSchema(itemContent);
        if (Array.isArray(content?.items)) {
          for (const sub of content.items) {
            recordStrippedClutterTweetSchema(
              sub?.item?.itemContent ?? sub?.item?.content
            );
          }
        }
        return true;
      }
    }

    // Never strip core timeline pagination cursors outside Discover More
    if (/^cursor-/i.test(entryId)) return false;

    if (
      feedCleaner.stripWhoToFollow &&
      (/^(?:who-to-follow|whotofollow|connect-module|similar-to-module|user-recommendations)(?:[-_:]|$)/i.test(
        entryId
      ) ||
        /^(?:suggest_who_to_follow|who_to_follow|follow_module)$/i.test(
          component
        ))
    ) {
      return true;
    }

    if (
      feedCleaner.stripCommunitiesToJoin &&
      (/^(?:communities-to-join|community-to-join|pinned-communities|explore-communities)(?:[-_:]|$)/i.test(
        entryId
      ) ||
        /communities_to_join/i.test(component))
    ) {
      return true;
    }

    if (
      feedCleaner.stripPremiumUpsells &&
      (/^(?:premium-upsell|verified-orgs-upsell|superfollow-upsell|subscribe-upsell|inline-prompt|message-prompt|creator-subscriptions|jobs-upsell)(?:[-_:]|$)/i.test(
        entryId
      ) ||
        itemContent?.__typename === 'TimelineMessagePrompt' ||
        (itemContent?.itemType ?? itemContent?.item_type) ===
          'TimelineMessagePrompt')
    ) {
      return true;
    }

    return false;
  };

  // Recursively find all `instructions` arrays inside payload
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walkObject = (node: any, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 14) return;

    if (Array.isArray(node.instructions)) {
      for (const instruction of node.instructions) {
        if (!instruction || typeof instruction !== 'object') continue;

        // 1. TimelineAddEntries (entries array)
        if (Array.isArray(instruction.entries)) {
          const originalLen = instruction.entries.length;
          const discoverState = { active: false };
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          instruction.entries = instruction.entries.filter((entry: any) => {
            if (!entry?.content) return true;
            if (shouldStripClutterEntry(entry, discoverState)) {
              clutterStrippedCount++;
              return false;
            }
            const content = entry.content;

            // Single tweet item (supports `itemContent`, 2026 `content`, and x-web Relay `item.content.post`)
            const singleItemContent =
              content.itemContent ??
              content.content ??
              content.item?.content?.post ??
              content.post;
            if (singleItemContent?.tweet_results) {
              const shouldStrip = handleItemContent(singleItemContent);
              return !shouldStrip;
            }

            // Conversation module / thread module (e.g. replies in TweetDetail)
            if (Array.isArray(content.items)) {
              const moduleId = normalizeConversationModuleId(
                entry.entryId ??
                  entry.entry_id ??
                  content.items[0]?.entryId ??
                  content.items[0]?.entry_id
              );
              let moduleTrusted = false;
              if (scene === 'reply' && moduleId) {
                const scopedModuleKey = `${focalTweetId ?? ''}:${moduleId}`;
                moduleTrusted =
                  Boolean(
                    activeDuplicateTracker?.isTrustedModule(scopedModuleKey)
                  ) ||
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  content.items.some((sub: any) =>
                    isTrustedConversationItem(
                      sub?.item?.itemContent ??
                        sub?.item?.content?.post ??
                        sub?.item?.content
                    )
                  );
                if (moduleTrusted) {
                  activeDuplicateTracker?.markTrustedModule(scopedModuleKey);
                }
              }

              const origItemsLen = content.items.length;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              content.items = content.items.filter((sub: any) => {
                const subItemContent =
                  sub?.item?.itemContent ??
                  sub?.item?.content?.post ??
                  sub?.item?.content ??
                  sub?.content?.post;
                if (!subItemContent) return true;
                const shouldStrip = handleItemContent(
                  subItemContent,
                  moduleTrusted
                );
                return !shouldStrip;
              });
              if (content.items.length !== origItemsLen) {
                result.modified = true;
              }
              return content.items.length > 0;
            }

            return true;
          });

          if (instruction.entries.length !== originalLen) {
            result.modified = true;
          }
        }

        // 2. TimelineAddToModule (moduleItems / x-web module_items array)
        const moduleItemsKey = Array.isArray(instruction.moduleItems)
          ? 'moduleItems'
          : Array.isArray(instruction.module_items)
            ? 'module_items'
            : null;
        if (moduleItemsKey) {
          const modItems = instruction[moduleItemsKey];
          const moduleId = normalizeConversationModuleId(
            instruction.moduleEntryId ??
              instruction.module_entry_id ??
              instruction.entryId ??
              instruction.entry_id ??
              modItems[0]?.entryId ??
              modItems[0]?.entry_id
          );
          let moduleTrusted = false;
          if (scene === 'reply' && moduleId) {
            const scopedModuleKey = `${focalTweetId ?? ''}:${moduleId}`;
            moduleTrusted =
              Boolean(
                activeDuplicateTracker?.isTrustedModule(scopedModuleKey)
              ) ||
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              modItems.some((modItem: any) =>
                isTrustedConversationItem(
                  modItem?.item?.itemContent ??
                    modItem?.item?.content?.post ??
                    modItem?.item?.content
                )
              );
            if (moduleTrusted) {
              activeDuplicateTracker?.markTrustedModule(scopedModuleKey);
            }
          }

          const originalLen = modItems.length;
          instruction[moduleItemsKey] = modItems.filter(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (modItem: any) => {
              const subItemContent =
                modItem?.item?.itemContent ??
                modItem?.item?.content?.post ??
                modItem?.item?.content;
              if (!subItemContent) return true;
              const shouldStrip = handleItemContent(
                subItemContent,
                moduleTrusted
              );
              return !shouldStrip;
            }
          );
          if (instruction[moduleItemsKey].length !== originalLen) {
            result.modified = true;
          }
        }

        // 3. TimelinePinEntry / TimelineReplaceEntry (singular entry)
        const pinItemContent =
          instruction.entry?.content?.itemContent ??
          instruction.entry?.content?.content ??
          instruction.entry?.content?.item?.content?.post ??
          instruction.entry?.content?.post;
        if (pinItemContent?.tweet_results) {
          const shouldStrip = handleItemContent(pinItemContent);
          if (shouldStrip) {
            delete instruction.entry;
            result.modified = true;
          }
        }
      }
      return;
    }

    for (const key of Object.keys(node)) {
      const child = node[key];
      if (child && typeof child === 'object' && !Array.isArray(child)) {
        walkObject(child, depth + 1);
      }
    }
  };

  walkObject(payload, 0);

  // Single-tweet Relay responses (e.g. x-web TweetResultByRestId) that lack `instructions`:
  // read-only metadata hydration (never mutates session trackers or emits timeline interception logs)
  const topSingleTweetRes =
    payload?.data?.tweet_result_by_rest_id ?? payload?.data?.tweetResult;
  if (topSingleTweetRes?.result) {
    const rawTop = unwrapTweetResult(topSingleTweetRes.result);
    const topId = String(
      rawTop?.rest_id ?? topSingleTweetRes.rest_id ?? rawTop?.legacy?.id_str ?? ''
    );
    if (!topId || !seenExtractedTweetIds.has(topId)) {
      const singleTweet = extractTweetFromItemContent(
        { tweet_results: topSingleTweetRes },
        scene,
        focalTweetId,
        focalAuthor,
        timelineFeed,
        true
      );
      if (singleTweet) {
        seenExtractedTweetIds.add(singleTweet.tweetId);
        recordAuthor(singleTweet.author);
        if (singleTweet.retweetedAuthor) {
          recordAuthor(singleTweet.retweetedAuthor);
        }
        if (singleTweet.quotedAuthor) {
          recordAuthor(singleTweet.quotedAuthor);
        }
        if (singleTweet.isFocalTweet) {
          result.focalTweet = singleTweet;
        } else {
          const singleDecision = evaluateTweet(
            singleTweet,
            config,
            crowdSnapshot,
            windowTracker,
            false,
            activeDuplicateTracker,
            options
          );
          Object.defineProperty(result.decisionsByTweetId, singleTweet.tweetId, {
            value: { decision: singleDecision, tweet: singleTweet },
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
    }
  }
  if (clutterStrippedCount > 0) {
    result.clutterStrippedCount = clutterStrippedCount;
  }
  result.extractedTweetCount = seenExtractedTweetIds.size;
  return result;
}

function compareSnowflakeIds(a: string, b: string): number {
  if (a === b) return 0;
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    if (a.length !== b.length) return a.length < b.length ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return a < b ? -1 : 1;
}

/**
 * Pure read-only extractor for Quick Peek's `TweetDetail` thread & purified reply view:
 * - Never mutates `payload` or writes interception logs
 * - Separates the author's chronological Self-Thread from reader replies
 * - Filters reader replies with `evaluateTweet` (`recordInWindow = false`) and groups
 *   blocked replies into `hiddenReplies` + `totalHiddenCount`
 */
export interface QuickPeekFocalContext {
  focalAuthor?: FocalTweetAuthor;
  focalCreatedAtMs?: number;
}

export function extractQuickPeekFocalContextFromGraphql(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
  focalTweetId: string
): QuickPeekFocalContext | undefined {
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof focalTweetId !== 'string' ||
    !/^\d{1,30}$/.test(focalTweetId)
  ) {
    return undefined;
  }
  const located = locateFocalAuthor(payload, focalTweetId);
  const focalAuthor: FocalTweetAuthor | undefined = located
    ? {
        restId: located.restId,
        screenName: located.screenName,
        name: located.name,
        followersCount: located.followersCount,
      }
    : undefined;
  let focalCreatedAtMs: number | undefined;
  try {
    const idBig = BigInt(focalTweetId);
    const derived = Number((idBig >> 22n) + 1288834974657n);
    if (Number.isFinite(derived) && derived > 1_288_834_974_657) {
      focalCreatedAtMs = derived;
    }
  } catch {
    // Ignore non-Snowflake id
  }
  if (!focalAuthor && focalCreatedAtMs === undefined) return undefined;
  return {
    ...(focalAuthor ? { focalAuthor } : {}),
    ...(focalCreatedAtMs !== undefined ? { focalCreatedAtMs } : {}),
  };
}

export function extractQuickPeekThreadFromGraphql(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
  focalTweetId: string,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  options?: EvaluateTweetOptions,
  fallbackFocal?: QuickPeekFocalContext
): QuickPeekThreadResult {
  const fetchedAt = options?.nowMs ?? Date.now();
  const emptyResult: QuickPeekThreadResult = {
    focalTweetId,
    selfThread: [],
    cleanReplies: [],
    hiddenReplies: [],
    totalHiddenCount: 0,
    fetchedAt,
  };
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof focalTweetId !== 'string' ||
    !/^\d{1,30}$/.test(focalTweetId)
  ) {
    return emptyResult;
  }

  const locatedAuthor = locateFocalAuthor(payload, focalTweetId);
  const focalAuthor: FocalTweetAuthor | undefined = locatedAuthor
    ? {
        restId: locatedAuthor.restId,
        screenName: locatedAuthor.screenName,
        name: locatedAuthor.name,
        followersCount: locatedAuthor.followersCount,
      }
    : fallbackFocal?.focalAuthor;

  const duplicateTracker = new ThreadDuplicateTracker();
  if (focalAuthor) {
    duplicateTracker.recordFocalAuthor(focalTweetId, focalAuthor);
  }
  const viewerUid =
    typeof options?.viewerUid === 'string' && options.viewerUid.length > 0
      ? options.viewerUid
      : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isTrustedModuleItem = (itemContent: any): boolean => {
    if (!itemContent || typeof itemContent !== 'object') return false;
    if (
      itemContent.promotedMetadata ||
      itemContent.promoted_metadata ||
      itemContent.TweetPromotedMetadata
    ) {
      return false;
    }
    const rawTweet = unwrapTweetResult(itemContent.tweet_results?.result);
    if (!rawTweet) return false;
    const rawId = String(
      rawTweet.rest_id ??
        itemContent.tweet_results?.rest_id ??
        rawTweet.legacy?.id_str ??
        ''
    );
    if (!rawId || rawId === focalTweetId) return false;
    const author = extractAuthorFromUserResult(
      rawTweet.core?.user_results ?? rawTweet.core?.user_result
    );
    if (!author?.restId) return false;
    if (viewerUid && author.restId === viewerUid) return true;
    if (
      config.whitelistUids &&
      Object.prototype.hasOwnProperty.call(config.whitelistUids, author.restId)
    ) {
      return true;
    }
    if (
      config.localBlocklistUids &&
      Object.prototype.hasOwnProperty.call(
        config.localBlocklistUids,
        author.restId
      )
    ) {
      return false;
    }
    if (focalAuthor?.restId && author.restId === focalAuthor.restId) {
      return true;
    }
    if (config.exemptFollowing && author.following) return true;
    return false;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isDiscoverEntry = (entry: any, state: { active: boolean }): boolean => {
    if (!entry || typeof entry !== 'object') return false;
    if (state.active) return true;
    const entryId = String(entry.entryId ?? entry.entry_id ?? '').trim();
    const content = entry.content;
    const itemContent = content?.itemContent ?? content?.content;
    const component = String(
      content?.clientEventInfo?.component ??
        content?.client_event_info?.component ??
        itemContent?.clientEventInfo?.component ??
        itemContent?.client_event_info?.component ??
        ''
    ).trim();
    const labelText = String(
      itemContent?.text ??
        itemContent?.labelText ??
        itemContent?.label_text ??
        content?.header?.text ??
        ''
    ).trim();
    const itemType = itemContent?.itemType ?? itemContent?.item_type;
    if (
      (/^(?:label|separator|heading|cursor-showmorethreads-prompt)-/i.test(
        entryId
      ) ||
        itemContent?.__typename === 'TimelineLabel' ||
        itemType === 'TimelineLabel') &&
      (/^(?:discover more|more tweets|more posts|发现更多|發掘更多|もっと見つける|더 찾아보기)$/i.test(
        labelText
      ) ||
        /^(?:related_tweets|discover_more|urt_related_tweets|rux_context|tweet_detail_related)$/i.test(
          component
        ))
    ) {
      state.active = true;
      return true;
    }
    return (
      /^(?:tweetdetailrelatedtweets|relatedtweets|discover-more|discovermore|relevanceprompt)(?:[-_:]|$)/i.test(
        entryId
      ) ||
      /^(?:related_tweets|discover_more|urt_related_tweets|rux_context|tweet_detail_related|suggest_ranked_organic_tweet|suggest_sc_organic_tweet)$/i.test(
        component
      )
    );
  };

  const collected: ExtractedTweet[] = [];
  const seenIds = new Set<string>();
  let primaryBottomCursor: string | undefined;
  let fallbackShowMoreCursor: string | undefined;
  const hasControlChar = (s: string): boolean => {
    for (let i = 0; i < s.length; i++) {
      if (s.charCodeAt(i) < 32) return true;
    }
    return false;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const captureCursorNode = (node: any, entryIdHint = ''): void => {
    if (!node || typeof node !== 'object') return;
    const rawVal = typeof node.value === 'string' ? node.value.trim() : '';
    if (!rawVal || rawVal.length > 512 || hasControlChar(rawVal)) {
      return;
    }
    const rawType = String(
      node.cursorType ?? node.cursor_type ?? ''
    ).trim();
    const isCursorObject =
      node.entryType === 'TimelineTimelineCursor' ||
      node.itemType === 'TimelineTimelineCursor' ||
      node.item_type === 'TimelineTimelineCursor' ||
      node.__typename === 'TimelineTimelineCursor' ||
      rawType.length > 0;
    if (!isCursorObject) return;
    if (/prompt/i.test(rawType) || /prompt/i.test(entryIdHint)) return;
    if (/^bottom$/i.test(rawType) || /^cursor-bottom-/i.test(entryIdHint)) {
      if (!primaryBottomCursor) primaryBottomCursor = rawVal;
      return;
    }
    if (
      /^(?:showmore|showmorethreads)$/i.test(rawType) ||
      /^cursor-showmore/i.test(entryIdHint)
    ) {
      if (!fallbackShowMoreCursor) fallbackShowMoreCursor = rawVal;
    }
  };
  const pushItem = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    itemContent: any,
    trusted = false
  ) => {
    const t = extractTweetFromItemContent(
      itemContent,
      'reply',
      focalTweetId,
      focalAuthor,
      undefined,
      true
    );
    if (!t || seenIds.has(t.tweetId)) return;
    seenIds.add(t.tweetId);
    if (trusted && !t.isFocalTweet) {
      t.conversationTrusted = true;
    }
    collected.push(t);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (node: any, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 14) return;
    if (Array.isArray(node.instructions)) {
      for (const instruction of node.instructions) {
        if (!instruction || typeof instruction !== 'object') continue;
        if (Array.isArray(instruction.entries)) {
          const discoverState = { active: false };
          for (const entry of instruction.entries) {
            if (!entry?.content) continue;
            if (isDiscoverEntry(entry, discoverState)) continue;
            const content = entry.content;
            const entryIdStr = String(entry.entryId ?? entry.entry_id ?? '');
            captureCursorNode(content, entryIdStr);
            const single =
              content.itemContent ??
              content.content ??
              content.item?.content?.post ??
              content.post;
            if (single) {
              captureCursorNode(single, entryIdStr);
            }
            if (single?.tweet_results) {
              pushItem(single, false);
              continue;
            }
            if (Array.isArray(content.items)) {
              const moduleTrusted = content.items.some(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (sub: any) =>
                  isTrustedModuleItem(
                    sub?.item?.itemContent ??
                      sub?.item?.content?.post ??
                      sub?.item?.content
                  )
              );
              for (const sub of content.items) {
                const subItem =
                  sub?.item?.itemContent ??
                  sub?.item?.content?.post ??
                  sub?.item?.content ??
                  sub?.content?.post;
                if (subItem) pushItem(subItem, moduleTrusted);
              }
            }
          }
        }
        const modItems = Array.isArray(instruction.moduleItems)
          ? instruction.moduleItems
          : Array.isArray(instruction.module_items)
            ? instruction.module_items
            : null;
        if (modItems) {
          const moduleTrusted = modItems.some(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (modItem: any) =>
              isTrustedModuleItem(
                modItem?.item?.itemContent ??
                  modItem?.item?.content?.post ??
                  modItem?.item?.content
              )
          );
          for (const modItem of modItems) {
            const subItem =
              modItem?.item?.itemContent ??
              modItem?.item?.content?.post ??
              modItem?.item?.content;
            if (subItem) {
              captureCursorNode(
                subItem,
                String(modItem?.entryId ?? modItem?.entry_id ?? '')
              );
              pushItem(subItem, moduleTrusted);
            }
          }
        }
        if (instruction.entry && typeof instruction.entry === 'object') {
          const singleDiscoverState = { active: false };
          if (!isDiscoverEntry(instruction.entry, singleDiscoverState)) {
            const singleEntryId = String(
              instruction.entry.entryId ?? instruction.entry.entry_id ?? ''
            );
            const singleContent = instruction.entry.content;
            if (singleContent) {
              captureCursorNode(singleContent, singleEntryId);
            }
            const pinItem =
              singleContent?.itemContent ??
              singleContent?.content ??
              singleContent?.item?.content?.post ??
              singleContent?.post;
            if (pinItem) {
              captureCursorNode(pinItem, singleEntryId);
            }
            if (pinItem?.tweet_results) {
              pushItem(pinItem, false);
            }
          }
        }
      }
      return;
    }
    for (const key of Object.keys(node)) {
      const child = node[key];
      if (child && typeof child === 'object' && !Array.isArray(child)) {
        walk(child, depth + 1);
      }
    }
  };

  const topTweetRes =
    payload?.data?.tweet_result_by_rest_id ?? payload?.data?.tweetResult;
  if (topTweetRes?.result) {
    pushItem({ tweet_results: topTweetRes }, false);
  }

  walk(payload, 0);

  const focalTweet = collected.find((t) => t.tweetId === focalTweetId);
  const opUid = focalTweet?.author.restId || focalAuthor?.restId;

  // Reconstruct chronological upstream ancestor chain (Root Post -> ... -> Direct Parent)
  const upstreamCandidates = collected
    .filter(
      (t) =>
        t.tweetId !== focalTweetId &&
        !t.isPromoted &&
        t.retweetedText === undefined &&
        compareSnowflakeIds(t.tweetId, focalTweetId) < 0
    )
    .sort((a, b) => compareSnowflakeIds(a.tweetId, b.tweetId));

  const ancestorChain =
    upstreamCandidates.length > 8
      ? [upstreamCandidates[0]!, ...upstreamCandidates.slice(-7)]
      : upstreamCandidates;
  const parentTweet =
    (focalTweet?.inReplyToTweetId
      ? collected.find((t) => t.tweetId === focalTweet.inReplyToTweetId)
      : undefined) ?? ancestorChain[ancestorChain.length - 1];

  const selfThreadCandidates = collected
    .filter(
      (t) =>
        Boolean(opUid) &&
        t.author.restId === opUid &&
        t.tweetId !== focalTweetId &&
        !t.isPromoted &&
        t.retweetedText === undefined &&
        compareSnowflakeIds(t.tweetId, focalTweetId) > 0 &&
        (!t.inReplyToUserId || t.inReplyToUserId === opUid)
    )
    .sort((a, b) => compareSnowflakeIds(a.tweetId, b.tweetId));

  const selfThreadIds = new Set<string>([focalTweetId]);
  const selfThread: ExtractedTweet[] = [];
  for (const cand of selfThreadCandidates) {
    if (!cand.inReplyToTweetId || selfThreadIds.has(cand.inReplyToTweetId)) {
      selfThreadIds.add(cand.tweetId);
      selfThread.push(cand);
    }
  }

  const cleanReplies: ExtractedTweet[] = [];
  const hiddenReplies: QuickPeekHiddenReplyItem[] = [];
  let totalHiddenCount = 0;

  for (const t of collected) {
    if (
      t.tweetId === focalTweetId ||
      selfThreadIds.has(t.tweetId) ||
      compareSnowflakeIds(t.tweetId, focalTweetId) < 0
    ) {
      continue;
    }
    if (t.isPromoted) {
      if (config.enabled && config.rules.hidePromotedAds.enabled) {
        totalHiddenCount++;
      }
      continue;
    }
    const effectiveFocalCreatedAtMs =
      focalTweet?.createdAtMs ?? fallbackFocal?.focalCreatedAtMs;
    if (
      effectiveFocalCreatedAtMs !== undefined &&
      t.focalCreatedAtMs === undefined
    ) {
      t.focalCreatedAtMs = effectiveFocalCreatedAtMs;
    }
    if (config.enabled) {
      const decision = evaluateTweet(
        t,
        config,
        crowdSnapshot,
        undefined,
        false,
        duplicateTracker,
        options
      );
      if (decision.blocked) {
        totalHiddenCount++;
        if (hiddenReplies.length < 40) {
          hiddenReplies.push({
            tweet: t,
            reasonText: decision.reasonText || '',
            ...(decision.ruleId ? { ruleId: decision.ruleId } : {}),
          });
        }
        continue;
      }
    }
    if (cleanReplies.length < 25) {
      cleanReplies.push(t);
    }
  }

  const bottomCursor = primaryBottomCursor ?? fallbackShowMoreCursor;

  return {
    focalTweetId,
    ...(focalTweet ? { focalTweet } : {}),
    ...(parentTweet ? { parentTweet } : {}),
    ...(ancestorChain.length > 0 ? { ancestorChain } : {}),
    selfThread,
    cleanReplies,
    hiddenReplies,
    totalHiddenCount,
    ...(bottomCursor ? { bottomCursor } : {}),
    fetchedAt,
  };
}

import {
  ABOUT_ACCOUNT_CACHE_TTL_MS,
  DEFAULT_SNIPER_MAX_LATENCY_SECONDS,
  DORMANT_TAKEOVER_MIN_AGE_DAYS,
  DORMANT_TAKEOVER_RECENT_BLUE_DAYS,
  EARLY_BREAKOUT_MAX_AGE_MINUTES,
  MAX_ABOUT_ACCOUNT_CACHE_ENTRIES,
  MAX_SESSION_COPYPASTA_ENTRIES,
  MAX_TOP_SIGNAL_ENTRIES,
  MIN_CROSS_THREAD_DEDUP_WEIGHTED_LENGTH,
  OLD_POST_ALERT_MIN_DAYS,
  TOP_SIGNAL_TTL_MS,
} from './constants';
import {
  deriveTweetTimestampMs,
  extractHostnameFromUrl,
  normalizeReplyForDedup,
} from './engine';
import { getPostXRayMessages, resolveLocale } from './i18n';
import type {
  AboutAccountRecord,
  AuthorContentDiet,
  CopypastaSourceInfo,
  ExtractedTweet,
  FeedCleanerRuleConfig,
  PostSignalSensitivity,
  PostXRayConfig,
  PostXRayReport,
  PostXRaySignalItem,
  QuickPeekConfig,
  SupportedLocale,
  TopSignalEntry,
  UICleanConfig,
  UnwoundUrlInfo,
} from './types';

export function createDefaultPostXRayConfig(): PostXRayConfig {
  return {
    telemetryMode: 'signals_only',
    enablePositiveSignals: true,
    sensitivity: 'strict',
    enableForensicSignals: true,
    captureTopSignals: true,
  };
}

export function createDefaultUICleanConfig(): UICleanConfig {
  return {
    hideSidebarTrends: false,
    hideSidebarWhoToFollow: false,
    hideFloatingGrok: false,
    hideLeftNavBloat: false,
    defaultFollowingTab: false,
    hideRepostsInFollowing: false,
  };
}

export function createDefaultQuickPeekConfig(): QuickPeekConfig {
  return {
    enabled: true,
    replyLoadMode: 'on_demand',
  };
}

export function isDefaultQuickPeekConfig(
  qp?: QuickPeekConfig | null
): boolean {
  if (!qp) return true;
  return (
    qp.enabled === true &&
    qp.replyLoadMode === 'on_demand' &&
    qp.copyFormat !== 'plain' &&
    qp.enableShortcuts !== false &&
    (qp.playbackRate === undefined || qp.playbackRate === 1) &&
    qp.mediaDirectTheatre !== false &&
    qp.theatreAutoUnmute !== false &&
    qp.closeOnRightClick !== false &&
    !qp.closeOnSpace &&
    !qp.closeOnMidOrDblClick &&
    !qp.closeOnMouseLeave
  );
}

export function createDefaultFeedCleanerConfig(
  enabled = true
): FeedCleanerRuleConfig {
  return {
    enabled,
    stripDiscoverMore: enabled,
    stripWhoToFollow: enabled,
    stripCommunitiesToJoin: enabled,
    stripPremiumUpsells: enabled,
  };
}

const CODE_HOST_REF_EXEMPT = new Set([
  'github.com',
  'www.github.com',
  'gist.github.com',
  'gitlab.com',
  'www.gitlab.com',
  'bitbucket.org',
  'huggingface.co',
  'npmjs.com',
  'www.npmjs.com',
  'crates.io',
  'pypi.org',
]);

const AFFILIATE_QUERY_KEYS = new Set([
  'ref',
  'ref_id',
  'refid',
  'ref_code',
  'refcode',
  'referral',
  'referralcode',
  'referral_code',
  'refer',
  'via',
  'aff',
  'aff_id',
  'affid',
  'affiliate',
  'affiliate_id',
  'invite',
  'invite_code',
  'invitecode',
  'inviter',
  'promocode',
  'promo_code',
  'fpr',
  'clickid',
  'sub_id',
  'subid',
  'partner_id',
]);

const AFFILIATE_SHORTENER_HOSTS = new Set([
  'amzn.to',
  's.click.aliexpress.com',
  'shope.ee',
  'u.jd.com',
  'm.tb.cn',
  'tb.cn',
  'geni.us',
  'rstyle.me',
  'howl.me',
  'prf.hn',
  'sovrn.co',
]);

const EXCHANGE_REFERRAL_HOSTS = new Set([
  'binance.com',
  'www.binance.com',
  'accounts.binance.com',
  'okx.com',
  'www.okx.com',
  'bybit.com',
  'www.bybit.com',
  'bitget.com',
  'www.bitget.com',
  'gate.io',
  'www.gate.io',
  'mexc.com',
  'www.mexc.com',
  'kucoin.com',
  'www.kucoin.com',
  'hyperliquid.xyz',
  'app.hyperliquid.xyz',
]);

const IGNORED_INTERNAL_HOSTS = new Set([
  't.co',
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'pic.twitter.com',
]);

function stripWww(host: string): string {
  return host.startsWith('www.') ? host.slice(4) : host;
}

export function inspectExternalUrl(rawUrl: string): UnwoundUrlInfo | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const lowerHost = parsed.hostname.toLowerCase();
  if (!lowerHost || IGNORED_INTERNAL_HOSTS.has(lowerHost)) {
    return null;
  }
  const cleanDomain = stripWww(lowerHost);

  if (AFFILIATE_SHORTENER_HOSTS.has(lowerHost)) {
    return {
      url: trimmed,
      domain: cleanDomain,
      isAffiliate: true,
      affiliateHint: cleanDomain,
    };
  }

  const isCodeHost = CODE_HOST_REF_EXEMPT.has(lowerHost);
  for (const [rawKey, rawVal] of parsed.searchParams.entries()) {
    const key = rawKey.toLowerCase();
    const val = rawVal.trim();
    if (!val) continue;
    if (isCodeHost && key === 'ref') continue;
    if (AFFILIATE_QUERY_KEYS.has(key)) {
      return {
        url: trimmed,
        domain: cleanDomain,
        isAffiliate: true,
        affiliateHint: `${rawKey}=${val.slice(0, 24)}`,
      };
    }
    if (
      key === 'tag' &&
      /(?:^|\.)amazon\.[a-z.]{2,6}$/i.test(lowerHost) &&
      val.includes('-')
    ) {
      return {
        url: trimmed,
        domain: cleanDomain,
        isAffiliate: true,
        affiliateHint: `tag=${val.slice(0, 24)}`,
      };
    }
  }

  if (
    EXCHANGE_REFERRAL_HOSTS.has(lowerHost) &&
    /\/(?:join|invite|referral|register|activity\/referral)/i.test(
      parsed.pathname
    )
  ) {
    return {
      url: trimmed,
      domain: cleanDomain,
      isAffiliate: true,
      affiliateHint: `${cleanDomain}${parsed.pathname.slice(0, 24)}`,
    };
  }

  return {
    url: trimmed,
    domain: cleanDomain,
    isAffiliate: false,
  };
}

export interface SessionCopypastaOrigin {
  authorUid: string;
  authorScreenName: string;
  tweetId: string;
  publishedAtMs: number;
  focalTweetId?: string;
}

export interface SessionCopypastaMatch {
  isCrossThreadReplyDuplicate: boolean;
  lateSource?: CopypastaSourceInfo;
  originAuthorScreenName?: string;
  originAuthorUid?: string;
}

function compareTweetIdOrder(a: string, b: string): number {
  if (a === b) return 0;
  const digitsA = /^\d+$/.test(a);
  const digitsB = /^\d+$/.test(b);
  if (digitsA && digitsB) {
    if (a.length !== b.length) return a.length < b.length ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return a < b ? -1 : 1;
}

/**
 * Bounded LRU tracker across threads and timeline feeds for:
 * 1. Cross-thread bot reply copypasta deduplication (`scene === 'reply'`, distinct `focalTweetId`)
 * 2. Timeline/Search late-repost provenance disclosure (`📋 晚于 @author 发布`)
 */
export class SessionCopypastaTracker {
  private origins = new Map<string, SessionCopypastaOrigin>();

  constructor(private readonly maxEntries = MAX_SESSION_COPYPASTA_ENTRIES) {}

  clear(): void {
    this.origins.clear();
  }

  size(): number {
    return this.origins.size;
  }

  observe(
    tweet: ExtractedTweet,
    recordState = true
  ): SessionCopypastaMatch {
    const isPureRetweet = tweet.retweetedText !== undefined;
    const sourceText = isPureRetweet ? tweet.retweetedText! : tweet.text;
    const sourceAuthor =
      isPureRetweet && tweet.retweetedAuthor?.restId
        ? tweet.retweetedAuthor
        : tweet.author;
    if (!sourceText || !sourceAuthor.restId) {
      return { isCrossThreadReplyDuplicate: false };
    }

    const { normalized: key, weightedLength } =
      normalizeReplyForDedup(sourceText);
    if (!key || weightedLength < MIN_CROSS_THREAD_DEDUP_WEIGHTED_LENGTH) {
      return { isCrossThreadReplyDuplicate: false };
    }

    const publishedAtMs =
      (isPureRetweet ? tweet.retweetedCreatedAtMs : tweet.createdAtMs) ??
      deriveTweetTimestampMs(tweet.tweetId) ??
      Date.now();
    const threadId = tweet.focalTweetId || tweet.inReplyToTweetId;

    const existing = this.origins.get(key);
    if (!existing) {
      if (recordState && sourceAuthor.screenName) {
        this.setLru(key, {
          authorUid: sourceAuthor.restId,
          authorScreenName: sourceAuthor.screenName,
          tweetId: tweet.tweetId,
          publishedAtMs,
          ...(threadId ? { focalTweetId: threadId } : {}),
        });
      }
      return { isCrossThreadReplyDuplicate: false };
    }

    // Re-observing the exact same tweet (e.g. HomeTimeline -> TweetDetail hydration)
    if (existing.tweetId === tweet.tweetId) {
      if (recordState) {
        this.origins.delete(key);
        this.setLru(key, {
          ...existing,
          ...(threadId && !existing.focalTweetId
            ? { focalTweetId: threadId }
            : {}),
        });
      }
      return { isCrossThreadReplyDuplicate: false };
    }

    const isStrictlyOlder =
      publishedAtMs + 1000 < existing.publishedAtMs ||
      (Math.abs(publishedAtMs - existing.publishedAtMs) <= 1000 &&
        compareTweetIdOrder(tweet.tweetId, existing.tweetId) < 0);

    // Touch LRU
    if (recordState) {
      this.origins.delete(key);
      // If newly encountered post is genuinely older by Snowflake order, promote it as canonical origin
      if (isStrictlyOlder && sourceAuthor.screenName) {
        this.setLru(key, {
          authorUid: sourceAuthor.restId,
          authorScreenName: sourceAuthor.screenName,
          tweetId: tweet.tweetId,
          publishedAtMs,
          ...(threadId ? { focalTweetId: threadId } : {}),
        });
        return { isCrossThreadReplyDuplicate: false };
      }
      this.setLru(key, existing);
    } else if (isStrictlyOlder) {
      return { isCrossThreadReplyDuplicate: false };
    }

    if (isPureRetweet) {
      return { isCrossThreadReplyDuplicate: false };
    }

    if (tweet.scene === 'reply') {
      const isDifferentThread = Boolean(
        existing.focalTweetId &&
          threadId &&
          existing.focalTweetId !== threadId
      );
      if (isDifferentThread) {
        return {
          isCrossThreadReplyDuplicate: true,
          originAuthorScreenName: existing.authorScreenName,
          originAuthorUid: existing.authorUid,
        };
      }
      return { isCrossThreadReplyDuplicate: false };
    }

    if (existing.authorUid === tweet.author.restId) {
      return { isCrossThreadReplyDuplicate: false };
    }

    const deltaMs = publishedAtMs - existing.publishedAtMs;
    if (deltaMs >= 60_000 && existing.authorScreenName) {
      return {
        isCrossThreadReplyDuplicate: false,
        lateSource: {
          screenName: existing.authorScreenName,
          tweetId: existing.tweetId,
          deltaMinutes: Math.max(1, Math.round(deltaMs / 60_000)),
        },
        originAuthorScreenName: existing.authorScreenName,
        originAuthorUid: existing.authorUid,
      };
    }

    return { isCrossThreadReplyDuplicate: false };
  }

  private setLru(key: string, value: SessionCopypastaOrigin): void {
    this.origins.set(key, value);
    while (this.origins.size > this.maxEntries) {
      const oldestKey = this.origins.keys().next().value;
      if (oldestKey === undefined) break;
      this.origins.delete(oldestKey);
    }
  }
}

function formatCompactMetric(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  if (n >= 10) return String(Math.round(n));
  return n.toFixed(1).replace(/\.0$/, '');
}

function formatRatioMultiplier(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '0x';
  if (ratio >= 100) return `${Math.round(ratio)}x`;
  if (ratio >= 10) return `${ratio.toFixed(1).replace(/\.0$/, '')}x`;
  if (ratio >= 0.1) return `${ratio.toFixed(1)}x`;
  return '<0.1x';
}

export function computeReplyLatencyMs(
  tweet: ExtractedTweet,
  nowMs = Date.now()
): number | undefined {
  if (!tweet.isReply && tweet.scene !== 'reply') return undefined;
  const replyMs =
    tweet.createdAtMs ??
    deriveTweetTimestampMs(tweet.tweetId, undefined, undefined, nowMs) ??
    undefined;
  if (replyMs === undefined) return undefined;

  const parentMs =
    tweet.parentCreatedAtMs ??
    (tweet.inReplyToTweetId
      ? (deriveTweetTimestampMs(
          tweet.inReplyToTweetId,
          undefined,
          undefined,
          nowMs
        ) ?? undefined)
      : undefined) ??
    tweet.focalCreatedAtMs ??
    (tweet.focalTweetId
      ? (deriveTweetTimestampMs(
          tweet.focalTweetId,
          undefined,
          undefined,
          nowMs
        ) ?? undefined)
      : undefined);
  if (parentMs === undefined) return undefined;

  const delta = replyMs - parentMs;
  return delta >= 0 ? delta : undefined;
}

export interface EvaluateTweetXRayOptions {
  locale?: SupportedLocale;
  nowMs?: number;
  sensitivity?: PostSignalSensitivity;
  enablePositiveSignals?: boolean;
  enableForensicSignals?: boolean;
  sniperMaxLatencySeconds?: number;
  copypastaSource?: CopypastaSourceInfo;
}

/**
 * Computes `< 0.02 ms` deterministic Post-level X-Ray telemetry:
 * - Velocity 3-pack (`viewsPerMinute` / `reachRatio` / `bookmarkToLikeRatio`)
 * - Positive discovery signals (`early_breakout`, `bookmark_gem`) with hollow/rage-bait veto
 * - Forensic transparency disclosures (`affiliate_link`, `reply_restricted`, `old_post`, `edited_post`, `sniper_reply`, `late_copypasta`)
 */
export function evaluateTweetXRay(
  tweet: ExtractedTweet,
  options: EvaluateTweetXRayOptions = {}
): PostXRayReport {
  const locale = options.locale ?? resolveLocale('auto');
  const pm = getPostXRayMessages(locale);
  const nowMs = options.nowMs ?? Date.now();
  const sensitivity: PostSignalSensitivity = options.sensitivity ?? 'strict';
  const enablePositive = options.enablePositiveSignals !== false;
  const enableForensic = options.enableForensicSignals !== false;
  const sniperMaxMs =
    Math.max(1, options.sniperMaxLatencySeconds ?? DEFAULT_SNIPER_MAX_LATENCY_SECONDS) *
    1000;

  const isPureRetweet = tweet.retweetedText !== undefined;
  const effectivePublishedAtMs =
    (isPureRetweet ? tweet.retweetedCreatedAtMs : undefined) ??
    tweet.createdAtMs ??
    deriveTweetTimestampMs(tweet.tweetId) ??
    nowMs - 60_000;

  const effectiveAuthor =
    isPureRetweet && tweet.retweetedAuthor
      ? tweet.retweetedAuthor
      : tweet.author;
  const effectiveFollowers = Math.max(0, effectiveAuthor.followersCount ?? 0);
  const effectiveViews = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedViewCount ?? 0, tweet.viewCount ?? 0)
      : (tweet.viewCount ?? 0)
  );
  const effectiveLikes = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedFavoriteCount ?? 0, tweet.favoriteCount ?? 0)
      : (tweet.favoriteCount ?? 0)
  );
  const effectiveBookmarks = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedBookmarkCount ?? 0, tweet.bookmarkCount ?? 0)
      : (tweet.bookmarkCount ?? 0)
  );
  const effectiveReplies = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedReplyCount ?? 0, tweet.replyCount ?? 0)
      : (tweet.replyCount ?? 0)
  );
  const effectiveQuotes = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedQuoteCount ?? 0, tweet.quoteCount ?? 0)
      : (tweet.quoteCount ?? 0)
  );
  const effectiveRetweets = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedRetweetCount ?? 0, tweet.retweetCount ?? 0)
      : (tweet.retweetCount ?? 0)
  );

  const ageMs = Math.max(0, nowMs - effectivePublishedAtMs);
  const ageMinutes = Math.max(0.5, ageMs / 60_000);
  const viewsPerMinute = effectiveViews > 0 ? effectiveViews / Math.max(1, ageMinutes) : 0;

  let velocityDisplay: string;
  if (effectiveViews === 0) {
    velocityDisplay = ageMinutes < 3 ? pm.justNow : pm.perMin('0');
  } else if (viewsPerMinute >= 1 || ageMinutes < 60) {
    velocityDisplay = pm.perMin(formatCompactMetric(viewsPerMinute));
  } else {
    const viewsPerHour = viewsPerMinute * 60;
    velocityDisplay = pm.perHour(
      viewsPerHour >= 1 ? formatCompactMetric(viewsPerHour) : '<1'
    );
  }

  const reachRatio =
    effectiveFollowers > 0 ? effectiveViews / effectiveFollowers : 0;
  const reachDisplay =
    effectiveFollowers > 0 ? formatRatioMultiplier(reachRatio) : '—';

  const bookmarkToLikeRatio =
    effectiveLikes > 0
      ? effectiveBookmarks / effectiveLikes
      : effectiveBookmarks > 0
        ? 1
        : 0;
  const bookmarkPctRounded = Math.min(
    999,
    Math.round(bookmarkToLikeRatio * 100)
  );
  const bookmarkRatioDisplay =
    effectiveLikes === 0 && effectiveBookmarks === 0
      ? '0%'
      : `${bookmarkPctRounded}%`;

  const totalEngagements =
    effectiveLikes +
    effectiveReplies +
    effectiveQuotes +
    effectiveRetweets +
    effectiveBookmarks;
  const engagementRate =
    effectiveViews > 0 ? totalEngagements / effectiveViews : 0;
  const engagementRateDisplay =
    effectiveViews > 0
      ? `${Math.min(100, engagementRate * 100).toFixed(1).replace(/\.0$/, '')}%`
      : '—';

  // Inspect external URLs for primary domain & affiliate parameters
  const candidateUrls = isPureRetweet
    ? [...(tweet.retweetedUrls ?? []), ...(tweet.quotedUrls ?? [])]
    : [...(tweet.urls ?? []), ...(tweet.quotedUrls ?? [])];
  const unwoundUrls: UnwoundUrlInfo[] = [];
  const seenUrlSet = new Set<string>();
  const affiliateParams: string[] = [];
  for (let i = 0; i < candidateUrls.length; i++) {
    const rawU = candidateUrls[i];
    if (!rawU || seenUrlSet.has(rawU)) continue;
    seenUrlSet.add(rawU);
    const info = inspectExternalUrl(rawU);
    if (!info) continue;
    unwoundUrls.push(info);
    if (info.isAffiliate && info.affiliateHint) {
      affiliateParams.push(info.affiliateHint);
    }
  }
  const primaryDomain =
    unwoundUrls[0]?.domain ??
    (candidateUrls[0] && candidateUrls[0].length <= 2048
      ? (extractHostnameFromUrl(candidateUrls[0]) ?? undefined)
      : undefined);

  const signals: PostXRaySignalItem[] = [];

  // --- 1. Forensic & Anti-Manipulation Signals ---
  const isHollowLikes =
    (effectiveLikes >= 80 &&
      effectiveViews >= 50 &&
      effectiveLikes / effectiveViews > 0.22 &&
      effectiveBookmarks <= Math.max(1, effectiveLikes * 0.01) &&
      effectiveReplies <= Math.max(2, effectiveLikes * 0.015)) ||
    (effectiveLikes >= 40 &&
      effectiveViews > 0 &&
      effectiveLikes > effectiveViews &&
      effectiveBookmarks === 0);

  const isRageBait =
    effectiveViews >= 2_000 &&
    effectiveReplies + effectiveQuotes >= 25 &&
    (effectiveReplies + effectiveQuotes) / Math.max(1, effectiveLikes) >= 3.0 &&
    bookmarkToLikeRatio < 0.03;

  const isSelfReply =
    Boolean(tweet.inReplyToUserId && tweet.inReplyToUserId === tweet.author.restId) ||
    Boolean(tweet.focalAuthor?.restId && tweet.focalAuthor.restId === tweet.author.restId);
  const replyLatencyMs = !isSelfReply
    ? computeReplyLatencyMs(tweet, nowMs)
    : undefined;
  const isSniperReply =
    replyLatencyMs !== undefined &&
    replyLatencyMs >= 200 &&
    replyLatencyMs < sniperMaxMs &&
    !tweet.author.following;

  // --- 2. Positive Discovery Signals (Vetoed by Hollow Likes / Rage-Bait / Community Note) ---
  const hasCommunityNote = Boolean(tweet.communityNote?.text?.trim());
  const isReplyItem =
    tweet.scene === 'reply' && !tweet.isFocalTweet;
  const baselineFollowers = Math.max(80, effectiveFollowers);
  const baselineReachRatio = effectiveViews / baselineFollowers;

  let isEarlyBreakout = false;
  if (
    !isReplyItem &&
    !isHollowLikes &&
    !isRageBait &&
    !hasCommunityNote &&
    !tweet.isPromoted
  ) {
    if (sensitivity === 'strict') {
      isEarlyBreakout =
        ageMinutes >= 1.5 &&
        ageMinutes <= EARLY_BREAKOUT_MAX_AGE_MINUTES &&
        effectiveViews >= 1_200 &&
        effectiveLikes >= 15 &&
        ((viewsPerMinute >= 80 && baselineReachRatio >= 3.0) ||
          (baselineReachRatio >= 8.0 && viewsPerMinute >= 25) ||
          (viewsPerMinute >= 250 && bookmarkToLikeRatio >= 0.15));
    } else if (sensitivity === 'balanced') {
      isEarlyBreakout =
        ageMinutes >= 1.5 &&
        ageMinutes <= 120 &&
        effectiveViews >= 600 &&
        effectiveLikes >= 10 &&
        ((viewsPerMinute >= 45 && baselineReachRatio >= 2.0) ||
          (baselineReachRatio >= 5.0 && viewsPerMinute >= 15));
    } else {
      isEarlyBreakout =
        ageMinutes >= 1 &&
        ageMinutes <= 180 &&
        effectiveViews >= 300 &&
        effectiveLikes >= 6 &&
        (viewsPerMinute >= 25 || baselineReachRatio >= 3.0);
    }
  }

  let isBookmarkGem = false;
  if (!isHollowLikes && !hasCommunityNote && !tweet.isPromoted) {
    if (sensitivity === 'strict') {
      const minBm = isReplyItem ? 12 : 20;
      const minViews = isReplyItem ? 300 : 800;
      isBookmarkGem =
        effectiveBookmarks >= minBm &&
        effectiveViews >= minViews &&
        bookmarkToLikeRatio >= 0.4;
    } else if (sensitivity === 'balanced') {
      const minBm = isReplyItem ? 8 : 12;
      const minViews = isReplyItem ? 150 : 400;
      isBookmarkGem =
        effectiveBookmarks >= minBm &&
        effectiveViews >= minViews &&
        bookmarkToLikeRatio >= 0.32;
    } else {
      const minBm = isReplyItem ? 5 : 6;
      const minViews = isReplyItem ? 80 : 150;
      isBookmarkGem =
        effectiveBookmarks >= minBm &&
        effectiveViews >= minViews &&
        bookmarkToLikeRatio >= 0.25;
    }
  }

  let isLowReplyViral = false;
  if (
    !isReplyItem &&
    !tweet.replyRestriction &&
    !tweet.isPromoted &&
    !isHollowLikes &&
    !isRageBait &&
    !hasCommunityNote &&
    ageMs <= 14 * 86_400_000
  ) {
    const repliesPer1kViews =
      effectiveViews > 0 ? effectiveReplies / (effectiveViews / 1000) : Infinity;
    if (sensitivity === 'strict') {
      const maxReplies = effectiveViews >= 50_000 ? 15 : 10;
      isLowReplyViral =
        effectiveViews >= 10_000 &&
        effectiveLikes >= 25 &&
        effectiveReplies <= maxReplies &&
        repliesPer1kViews <= 0.6 &&
        (viewsPerMinute >= 25 ||
          baselineReachRatio >= 2.5 ||
          effectiveViews >= 25_000);
    } else if (sensitivity === 'balanced') {
      const maxReplies = effectiveViews >= 40_000 ? 20 : 14;
      isLowReplyViral =
        effectiveViews >= 5_000 &&
        effectiveLikes >= 12 &&
        effectiveReplies <= maxReplies &&
        repliesPer1kViews <= 1.0 &&
        (viewsPerMinute >= 12 ||
          baselineReachRatio >= 1.8 ||
          effectiveViews >= 12_000);
    } else {
      isLowReplyViral =
        effectiveViews >= 2_500 &&
        effectiveLikes >= 6 &&
        effectiveReplies <= 25 &&
        repliesPer1kViews <= 1.5;
    }
  }

  if (enableForensic && hasCommunityNote) {
    const notePreview = tweet.communityNote?.text
      ? tweet.communityNote.text.replace(/\s+/g, ' ').trim().slice(0, 140)
      : undefined;
    signals.push({
      id: 'has_community_note',
      label: pm.communityNote,
      detail: pm.explainCommunityNote(notePreview),
      tone: 'warning',
      inline: true,
    });
  }

  if (enableForensic && isHollowLikes) {
    signals.push({
      id: 'hollow_likes',
      label: pm.hollowLikes,
      detail: pm.explainHollowLikes(
        formatCompactMetric(effectiveLikes),
        formatCompactMetric(effectiveViews),
        formatCompactMetric(effectiveBookmarks)
      ),
      tone: 'danger',
      inline: true,
    });
  }

  if (enableForensic && isSniperReply && replyLatencyMs !== undefined) {
    const secStr = (replyLatencyMs / 1000).toFixed(1).replace(/\.0$/, '');
    signals.push({
      id: 'sniper_reply',
      label: pm.sniperReply(secStr),
      detail: pm.explainSniperReply(secStr),
      tone: 'danger',
      inline: true,
    });
  }

  if (enablePositive && isEarlyBreakout) {
    const breakoutRatioStr =
      effectiveFollowers > 0
        ? formatRatioMultiplier(reachRatio)
        : formatRatioMultiplier(baselineReachRatio);
    signals.push({
      id: 'early_breakout',
      label: pm.earlyBreakout(breakoutRatioStr),
      detail: pm.explainEarlyBreakout(
        Math.max(1, Math.round(ageMinutes)),
        breakoutRatioStr
      ),
      tone: 'positive',
      inline: true,
    });
  }

  if (enablePositive && isBookmarkGem) {
    const pctStr = `${bookmarkPctRounded}%`;
    signals.push({
      id: 'bookmark_gem',
      label: pm.bookmarkGem(pctStr),
      detail: pm.explainBookmarkGem(
        formatCompactMetric(effectiveBookmarks),
        formatCompactMetric(effectiveLikes),
        pctStr
      ),
      tone: 'positive',
      inline: true,
    });
  }

  if (enablePositive && isLowReplyViral) {
    signals.push({
      id: 'low_reply_viral',
      label: pm.lowReplyViral(effectiveReplies),
      detail: pm.explainLowReplyViral(
        formatCompactMetric(effectiveViews),
        effectiveReplies
      ),
      tone: 'positive',
      inline: !(isEarlyBreakout && isBookmarkGem),
    });
  }

  // Old-post / Necro-quote check
  let oldPostYears: number | undefined;
  let isQuotedOldPost: boolean | undefined;
  const oldThresholdMs = OLD_POST_ALERT_MIN_DAYS * 86_400_000;
  if (
    tweet.quotedCreatedAtMs &&
    nowMs - tweet.quotedCreatedAtMs >= oldThresholdMs &&
    ageMs < 30 * 86_400_000
  ) {
    oldPostYears = Math.max(
      1,
      Math.floor((nowMs - tweet.quotedCreatedAtMs) / (365 * 86_400_000))
    );
    isQuotedOldPost = true;
    if (enableForensic) {
      signals.push({
        id: 'old_post',
        label: pm.quotedOldPost(oldPostYears),
        detail: pm.explainOldPost(oldPostYears, true),
        tone: 'warning',
        inline: true,
      });
    }
  } else if (ageMs >= oldThresholdMs) {
    oldPostYears = Math.max(1, Math.floor(ageMs / (365 * 86_400_000)));
    isQuotedOldPost = false;
    if (enableForensic) {
      signals.push({
        id: 'old_post',
        label: pm.oldPost(oldPostYears),
        detail: pm.explainOldPost(oldPostYears, false),
        tone: 'warning',
        inline: true,
      });
    }
  }

  if (enableForensic && isRageBait) {
    signals.push({
      id: 'rage_bait',
      label: pm.rageBait,
      detail: pm.explainRageBait(
        formatCompactMetric(effectiveReplies + effectiveQuotes),
        formatCompactMetric(effectiveLikes)
      ),
      tone: 'warning',
      inline: true,
    });
  }

  if (enableForensic && tweet.replyRestriction) {
    signals.push({
      id: 'reply_restricted',
      label: pm.replyRestricted(tweet.replyRestriction),
      detail: pm.explainReplyRestricted(tweet.replyRestriction),
      tone: 'warning',
      inline: true,
    });
  }

  if (enableForensic && affiliateParams.length > 0) {
    const paramSummary = affiliateParams.join(', ');
    signals.push({
      id: 'affiliate_link',
      label: pm.affiliateLink,
      detail: pm.explainAffiliateLink(paramSummary),
      tone: 'warning',
      inline: true,
    });
  }

  if (enableForensic && options.copypastaSource) {
    const src = options.copypastaSource;
    const deltaLabel =
      src.deltaMinutes >= 60
        ? pm.deltaHours(Math.round(src.deltaMinutes / 60))
        : pm.deltaMinutes(src.deltaMinutes);
    signals.push({
      id: 'late_copypasta',
      label: pm.lateCopypasta(src.screenName, deltaLabel),
      detail: pm.explainLateCopypasta(src.screenName, deltaLabel),
      tone: 'warning',
      inline: true,
    });
  }

  if (enableForensic && tweet.editCount && tweet.editCount >= 1) {
    const hasLinks = unwoundUrls.length > 0 || affiliateParams.length > 0;
    const showEditInline = tweet.editCount >= 2 || hasLinks;
    signals.push({
      id: 'edited_post',
      label: pm.editedPost(tweet.editCount),
      detail: pm.explainEditedPost(tweet.editCount, hasLinks),
      tone: showEditInline ? 'warning' : 'neutral',
      inline: showEditInline,
    });
  }

  const inlineSignals = signals.filter((s) => s.inline);

  return {
    ageMs,
    ageMinutes,
    viewsPerMinute,
    velocityDisplay,
    reachRatio,
    reachDisplay,
    bookmarkToLikeRatio,
    bookmarkRatioDisplay,
    engagementRate,
    engagementRateDisplay,
    ...(primaryDomain ? { primaryDomain } : {}),
    ...(affiliateParams.length > 0 ? { affiliateParams } : {}),
    unwoundUrls,
    signals,
    inlineSignals,
    isEarlyBreakout: enablePositive && isEarlyBreakout,
    isBookmarkGem: enablePositive && isBookmarkGem,
    isLowReplyViral: enablePositive && isLowReplyViral,
    ...(hasCommunityNote ? { hasCommunityNote: true } : {}),
    ...(tweet.editCount && tweet.editCount >= 1
      ? { editCount: tweet.editCount }
      : {}),
    ...(tweet.replyRestriction
      ? { replyRestriction: tweet.replyRestriction }
      : {}),
    ...(oldPostYears !== undefined ? { oldPostYears } : {}),
    ...(isQuotedOldPost !== undefined ? { isQuotedOldPost } : {}),
    ...(replyLatencyMs !== undefined ? { replyLatencyMs } : {}),
    ...(options.copypastaSource
      ? { copypastaSource: options.copypastaSource }
      : {}),
  };
}

export function toTopSignalEntry(
  tweet: ExtractedTweet,
  report: PostXRayReport,
  nowMs = Date.now(),
  existing?: TopSignalEntry,
  options?: { forcePin?: boolean }
): TopSignalEntry | null {
  const allowManualPin = Boolean(existing?.pinned || options?.forcePin);
  if (report.hasCommunityNote && !allowManualPin) {
    return null;
  }
  if (
    !report.isEarlyBreakout &&
    !report.isBookmarkGem &&
    !report.isLowReplyViral &&
    !allowManualPin
  ) {
    return null;
  }
  const isPureRetweet = tweet.retweetedText !== undefined;
  const targetAuthor =
    isPureRetweet && tweet.retweetedAuthor?.restId
      ? tweet.retweetedAuthor
      : tweet.author;
  const rawText = isPureRetweet ? (tweet.retweetedText ?? tweet.text) : tweet.text;
  if (!tweet.tweetId || !targetAuthor.restId || !targetAuthor.screenName) {
    return null;
  }
  const publishedAtMs =
    (isPureRetweet ? tweet.retweetedCreatedAtMs : tweet.createdAtMs) ??
    deriveTweetTimestampMs(tweet.tweetId) ??
    nowMs;
  const effectiveReplies = Math.max(
    0,
    isPureRetweet
      ? Math.max(tweet.retweetedReplyCount ?? 0, tweet.replyCount ?? 0)
      : (tweet.replyCount ?? 0)
  );
  const isLowReplyViral = Boolean(
    report.isLowReplyViral || existing?.isLowReplyViral
  );

  return {
    tweetId: tweet.tweetId,
    authorUid: targetAuthor.restId,
    authorScreenName: targetAuthor.screenName,
    authorName: targetAuthor.name || targetAuthor.screenName,
    ...(targetAuthor.avatarUrl ? { authorAvatar: targetAuthor.avatarUrl } : {}),
    authorFollowers: Math.max(0, targetAuthor.followersCount ?? 0),
    textSnippet: rawText.replace(/\s+/g, ' ').trim().slice(0, 180),
    publishedAtMs,
    capturedAtMs: existing?.capturedAtMs ?? nowMs,
    updatedAtMs: nowMs,
    scene: tweet.scene,
    isEarlyBreakout: Boolean(
      report.isEarlyBreakout || existing?.isEarlyBreakout
    ),
    isBookmarkGem: Boolean(report.isBookmarkGem || existing?.isBookmarkGem),
    ...(isLowReplyViral ? { isLowReplyViral: true } : {}),
    reachRatio: Math.max(report.reachRatio, existing?.reachRatio ?? 0),
    bookmarkToLikeRatio: Math.max(
      report.bookmarkToLikeRatio,
      existing?.bookmarkToLikeRatio ?? 0
    ),
    viewsPerMinute: Math.max(
      report.viewsPerMinute,
      existing?.viewsPerMinute ?? 0
    ),
    viewCount: Math.max(
      isPureRetweet
        ? Math.max(tweet.retweetedViewCount ?? 0, tweet.viewCount ?? 0)
        : (tweet.viewCount ?? 0),
      existing?.viewCount ?? 0
    ),
    favoriteCount: Math.max(
      isPureRetweet
        ? Math.max(tweet.retweetedFavoriteCount ?? 0, tweet.favoriteCount ?? 0)
        : (tweet.favoriteCount ?? 0),
      existing?.favoriteCount ?? 0
    ),
    bookmarkCount: Math.max(
      isPureRetweet
        ? Math.max(tweet.retweetedBookmarkCount ?? 0, tweet.bookmarkCount ?? 0)
        : (tweet.bookmarkCount ?? 0),
      existing?.bookmarkCount ?? 0
    ),
    replyCount: effectiveReplies,
    ...(report.primaryDomain
      ? { primaryDomain: report.primaryDomain }
      : existing?.primaryDomain
        ? { primaryDomain: existing.primaryDomain }
        : {}),
    ...(existing?.pinned || options?.forcePin ? { pinned: true } : {}),
  };
}

export function pruneExpiredTopSignals(
  entries: readonly TopSignalEntry[],
  nowMs = Date.now(),
  ttlMs = TOP_SIGNAL_TTL_MS
): TopSignalEntry[] {
  const cutoff = nowMs - ttlMs;
  const kept = entries.filter(
    (item) => Boolean(item.pinned) || item.capturedAtMs > cutoff
  );
  kept.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return b.capturedAtMs - a.capturedAtMs;
  });
  return kept.slice(0, MAX_TOP_SIGNAL_ENTRIES);
}

export function upsertTopSignalEntries(
  existing: readonly TopSignalEntry[],
  incomingBatch: readonly TopSignalEntry[],
  nowMs = Date.now()
): TopSignalEntry[] {
  const byId = new Map<string, TopSignalEntry>();
  for (const entry of existing) {
    if (entry?.tweetId) byId.set(entry.tweetId, entry);
  }
  for (const inc of incomingBatch) {
    if (!inc?.tweetId) continue;
    const prev = byId.get(inc.tweetId);
    if (!prev) {
      byId.set(inc.tweetId, inc);
    } else {
      byId.set(inc.tweetId, {
        ...prev,
        ...inc,
        capturedAtMs: prev.capturedAtMs,
        updatedAtMs: nowMs,
        isEarlyBreakout: Boolean(prev.isEarlyBreakout || inc.isEarlyBreakout),
        isBookmarkGem: Boolean(prev.isBookmarkGem || inc.isBookmarkGem),
        ...(prev.isLowReplyViral || inc.isLowReplyViral
          ? { isLowReplyViral: true }
          : {}),
        reachRatio: Math.max(prev.reachRatio, inc.reachRatio),
        bookmarkToLikeRatio: Math.max(
          prev.bookmarkToLikeRatio,
          inc.bookmarkToLikeRatio
        ),
        viewsPerMinute: Math.max(prev.viewsPerMinute, inc.viewsPerMinute),
        viewCount: Math.max(prev.viewCount, inc.viewCount),
        favoriteCount: Math.max(prev.favoriteCount, inc.favoriteCount),
        bookmarkCount: Math.max(prev.bookmarkCount, inc.bookmarkCount),
        ...(inc.replyCount !== undefined || prev.replyCount !== undefined
          ? { replyCount: inc.replyCount ?? prev.replyCount }
          : {}),
        ...(prev.pinned || inc.pinned ? { pinned: true } : {}),
      });
    }
  }
  return pruneExpiredTopSignals(Array.from(byId.values()), nowMs);
}

export function computeAuthorContentDiet(
  authorUid: string,
  tweets: Iterable<ExtractedTweet>,
  minSamples = 3
): AuthorContentDiet | undefined {
  if (!authorUid) return undefined;
  let total = 0;
  let retweets = 0;
  let replies = 0;
  let withExternalLinks = 0;
  const seenIds = new Set<string>();

  for (const t of tweets) {
    if (!t || t.author?.restId !== authorUid || !t.tweetId) continue;
    if (t.isPromoted || seenIds.has(t.tweetId)) continue;
    seenIds.add(t.tweetId);
    total++;
    const isRt = t.retweetedText !== undefined;
    if (isRt) {
      retweets++;
    } else if (t.isReply && (!t.inReplyToUserId || t.inReplyToUserId !== authorUid)) {
      replies++;
    }
    const candidateLinks = isRt ? (t.retweetedUrls ?? []) : (t.urls ?? []);
    if (candidateLinks.some((u) => inspectExternalUrl(u) !== null)) {
      withExternalLinks++;
    }
  }

  if (total < minSamples) return undefined;
  const retweetPct = Math.round((retweets / total) * 100);
  const replyPct = Math.round((replies / total) * 100);
  const originalPct = Math.max(0, 100 - retweetPct - replyPct);
  const externalLinkPct = Math.round((withExternalLinks / total) * 100);

  return {
    sampleCount: total,
    originalPct,
    retweetPct,
    replyPct,
    externalLinkPct,
  };
}

/**
 * Extracts `AboutAccountRecord` from X's native `AboutAccountQuery` / `about_profile` GraphQL payload.
 */
export function extractAboutAccountFromGraphql(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
  fallbackUid = '',
  fallbackScreenName = '',
  accountAgeDays = 0,
  nowMs = Date.now()
): AboutAccountRecord | null {
  if (!payload || typeof payload !== 'object') return null;

  // Locate user result or about_profile node across X 2025/2026 response shapes
  const candidates = [
    payload?.data?.user_result_by_screen_name?.result,
    payload?.data?.user_result_by_rest_id?.result,
    payload?.data?.user?.result,
    payload?.data?.about_account,
    payload,
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let userNode: any = null;
  for (const c of candidates) {
    if (
      c &&
      typeof c === 'object' &&
      (c.about_profile ||
        c.about_account ||
        c.account_based_in ||
        c.username_changes ||
        c.verification_info)
    ) {
      userNode = c;
      break;
    }
  }
  if (!userNode) return null;

  const about = userNode.about_profile ?? userNode.about_account ?? userNode;
  const uid = String(
    userNode.rest_id ?? userNode.id_str ?? fallbackUid ?? ''
  ).trim();
  const screenName = String(
    userNode.core?.screen_name ??
      userNode.legacy?.screen_name ??
      about.screen_name ??
      fallbackScreenName ??
      ''
  ).trim();
  if (!/^\d{1,25}$/.test(uid)) return null;

  const rawBasedIn =
    about.account_based_in ??
    about.based_in ??
    about.country ??
    about.location_country;
  const basedIn =
    typeof rawBasedIn === 'string' && rawBasedIn.trim()
      ? rawBasedIn.trim().slice(0, 80)
      : undefined;

  const rawCreatedCountry =
    about.created_country ?? about.registration_country ?? about.signup_country;
  const createdCountry =
    typeof rawCreatedCountry === 'string' && rawCreatedCountry.trim()
      ? rawCreatedCountry.trim().slice(0, 80)
      : undefined;

  const rawChangesObj = about.username_changes ?? userNode.username_changes;
  const rawChangeCount =
    typeof rawChangesObj === 'number'
      ? rawChangesObj
      : (rawChangesObj?.count ?? about.username_change_count);
  const usernameChangeCount =
    typeof rawChangeCount === 'number' &&
    Number.isFinite(rawChangeCount) &&
    rawChangeCount >= 0
      ? Math.floor(rawChangeCount)
      : typeof rawChangeCount === 'string' && /^\d+$/.test(rawChangeCount)
        ? Number(rawChangeCount)
        : undefined;

  const rawLastChangedMs =
    rawChangesObj?.last_changed_at_msec ??
    rawChangesObj?.last_changed_ms ??
    about.last_username_changed_at_msec;
  let lastUsernameChangedAt: string | undefined;
  if (
    (typeof rawLastChangedMs === 'number' ||
      (typeof rawLastChangedMs === 'string' && /^\d+$/.test(rawLastChangedMs))) &&
    Number(rawLastChangedMs) > 1_100_000_000_000
  ) {
    lastUsernameChangedAt = new Date(Number(rawLastChangedMs))
      .toISOString()
      .slice(0, 10);
  } else if (
    typeof rawChangesObj?.last_changed_at === 'string' &&
    rawChangesObj.last_changed_at.trim()
  ) {
    lastUsernameChangedAt = rawChangesObj.last_changed_at.trim().slice(0, 32);
  }

  const verInfo = userNode.verification_info ?? about.verification_info;
  const rawVerifiedMs =
    verInfo?.verified_since_msec ??
    about.verified_since_msec ??
    userNode.verified_since_msec;
  let verifiedSinceMs: number | undefined;
  let verifiedSince: string | undefined;
  if (
    (typeof rawVerifiedMs === 'number' ||
      (typeof rawVerifiedMs === 'string' && /^\d+$/.test(rawVerifiedMs))) &&
    Number(rawVerifiedMs) > 1_100_000_000_000
  ) {
    verifiedSinceMs = Number(rawVerifiedMs);
    verifiedSince = new Date(verifiedSinceMs).toISOString().slice(0, 10);
  }

  if (
    basedIn === undefined &&
    createdCountry === undefined &&
    usernameChangeCount === undefined &&
    verifiedSinceMs === undefined
  ) {
    return null;
  }

  const recentBlueWindowMs = DORMANT_TAKEOVER_RECENT_BLUE_DAYS * 86_400_000;
  const recentlyVerified =
    verifiedSinceMs !== undefined &&
    nowMs - verifiedSinceMs >= 0 &&
    nowMs - verifiedSinceMs <= recentBlueWindowMs;
  const isDormantTakeoverSuspect =
    accountAgeDays >= DORMANT_TAKEOVER_MIN_AGE_DAYS &&
    (recentlyVerified || (usernameChangeCount ?? 0) >= 5);

  return {
    uid,
    screenName,
    ...(basedIn ? { basedIn } : {}),
    ...(createdCountry ? { createdCountry } : {}),
    ...(usernameChangeCount !== undefined ? { usernameChangeCount } : {}),
    ...(lastUsernameChangedAt ? { lastUsernameChangedAt } : {}),
    ...(verifiedSince ? { verifiedSince } : {}),
    ...(verifiedSinceMs !== undefined ? { verifiedSinceMs } : {}),
    ...(isDormantTakeoverSuspect ? { isDormantTakeoverSuspect: true } : {}),
    fetchedAt: nowMs,
  };
}

export function upsertAboutAccountCache(
  store: Record<string, AboutAccountRecord>,
  incoming: AboutAccountRecord,
  nowMs = Date.now()
): Record<string, AboutAccountRecord> {
  if (!incoming?.uid || !/^\d{1,25}$/.test(incoming.uid)) return store;
  const cutoff = nowMs - ABOUT_ACCOUNT_CACHE_TTL_MS;
  const entries = Object.values(store).filter(
    (item) =>
      item &&
      /^\d{1,25}$/.test(item.uid) &&
      item.uid !== incoming.uid &&
      item.fetchedAt > cutoff
  );
  entries.push({ ...incoming, fetchedAt: nowMs });
  entries.sort((a, b) => b.fetchedAt - a.fetchedAt);
  const out: Record<string, AboutAccountRecord> = {};
  for (const rec of entries.slice(0, MAX_ABOUT_ACCOUNT_CACHE_ENTRIES)) {
    out[rec.uid] = rec;
  }
  return out;
}

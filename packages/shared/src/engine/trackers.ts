import type { FocalTweetAuthor } from '../types';

const TWITTER_SNOWFLAKE_EPOCH = 1288834974657n;
const MAX_SNOWFLAKE_BIGINT = (1n << 63n) - 1n;
const TWITTER_FOUNDING_MS = 1142908800000; // March 2006
const TWITTER_SNOWFLAKE_START_MS = 1288834974657; // Nov 2010
const MAX_TWEET_FUTURE_SKEW_MS = 86_400_000; // 24h local clock skew tolerance

/**
 * Derives a tweet's real creation timestamp in milliseconds from explicit GraphQL
 * `created_at_ms` / `created_at` fields or its 64-bit X Snowflake `tweetId`.
 * Returns `undefined` for non-Snowflake synthetic IDs or out-of-range dates.
 */
export function deriveTweetTimestampMs(
  tweetId?: string,
  createdAtStr?: string,
  createdAtMs?: number,
  nowMs = Date.now()
): number | undefined {
  const maxAllowedMs = nowMs + MAX_TWEET_FUTURE_SKEW_MS;
  if (
    typeof createdAtMs === 'number' &&
    Number.isFinite(createdAtMs) &&
    createdAtMs >= TWITTER_FOUNDING_MS &&
    createdAtMs <= maxAllowedMs
  ) {
    return Math.floor(createdAtMs);
  }
  if (typeof createdAtStr === 'string' && createdAtStr.trim()) {
    const parsed = Date.parse(createdAtStr);
    if (
      Number.isFinite(parsed) &&
      parsed >= TWITTER_FOUNDING_MS &&
      parsed <= maxAllowedMs
    ) {
      return parsed;
    }
  }
  if (typeof tweetId === 'string' && /^\d+$/.test(tweetId)) {
    try {
      const idBig = BigInt(tweetId);
      if (idBig >= 100_000_000_000_000n && idBig <= MAX_SNOWFLAKE_BIGINT) {
        const snowMs = Number((idBig >> 22n) + TWITTER_SNOWFLAKE_EPOCH);
        if (
          Number.isFinite(snowMs) &&
          snowMs >= TWITTER_SNOWFLAKE_START_MS &&
          snowMs <= maxAllowedMs
        ) {
          return snowMs;
        }
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const MAX_TRACKED_WINDOW_AUTHORS = 3000;
const MAX_TWEETS_PER_AUTHOR = 256;

/**
 * Tracks how many distinct tweets by each author were published within a configurable
 * real-timestamp sliding window (e.g. 1h), safely handling out-of-order and multi-day search/profile feeds.
 */
export class SlidingWindowTracker {
  private history = new Map<string, Map<string, number>>();

  private countInWindow(
    authorTweets: Map<string, number>,
    effectiveTs: number,
    windowMs: number
  ): number {
    const near: number[] = [];
    for (const ts of authorTweets.values()) {
      if (Math.abs(ts - effectiveTs) <= windowMs) {
        near.push(ts);
      }
    }
    if (near.length <= 1) return near.length;
    near.sort((a, b) => a - b);
    let left = 0;
    let best = 1;
    for (let right = 0; right < near.length; right++) {
      while (near[right]! - near[left]! > windowMs) {
        left++;
      }
      const spanCount = right - left + 1;
      if (spanCount > best) {
        best = spanCount;
      }
    }
    return best;
  }

  public recordAndCount(
    authorUid: string,
    tweetId: string,
    windowHours: number,
    now = Date.now()
  ): number {
    if (!authorUid || !tweetId) return 1;
    const safeHours = Number.isFinite(windowHours)
      ? Math.max(0.1, windowHours)
      : 1;
    const windowMs = safeHours * 3600_000;
    const safeNow = Number.isFinite(now) ? now : Date.now();

    let authorTweets = this.history.get(authorUid);
    if (authorTweets) {
      this.history.delete(authorUid);
      this.history.set(authorUid, authorTweets);
    } else {
      if (this.history.size >= MAX_TRACKED_WINDOW_AUTHORS) {
        const oldestAuthor = this.history.keys().next().value;
        if (oldestAuthor !== undefined) {
          this.history.delete(oldestAuthor);
        }
      }
      authorTweets = new Map<string, number>();
      this.history.set(authorUid, authorTweets);
    }

    const existingTs = authorTweets.get(tweetId);
    if (existingTs !== undefined) {
      authorTweets.delete(tweetId);
      authorTweets.set(tweetId, existingTs);
      return this.countInWindow(authorTweets, existingTs, windowMs);
    }

    if (authorTweets.size >= MAX_TWEETS_PER_AUTHOR) {
      const oldestTweetId = authorTweets.keys().next().value;
      if (oldestTweetId !== undefined) {
        authorTweets.delete(oldestTweetId);
      }
    }
    authorTweets.set(tweetId, safeNow);
    return this.countInWindow(authorTweets, safeNow, windowMs);
  }

  public clear(): void {
    this.history.clear();
  }

  public count(
    authorUid: string,
    windowHours: number,
    now = Date.now(),
    tweetId?: string
  ): number {
    if (!authorUid) return 0;
    const authorTweets = this.history.get(authorUid);
    if (!authorTweets || authorTweets.size === 0) return 0;
    const safeHours = Number.isFinite(windowHours)
      ? Math.max(0.1, windowHours)
      : 1;
    const windowMs = safeHours * 3600_000;
    const recordedTs = tweetId ? authorTweets.get(tweetId) : undefined;
    const effectiveTs =
      recordedTs !== undefined
        ? recordedTs
        : Number.isFinite(now)
          ? now
          : Date.now();
    return this.countInWindow(authorTweets, effectiveTs, windowMs);
  }
}

interface DuplicateOrigin {
  firstTweetId: string;
  firstAuthorUid: string;
  seenTweetIds: Set<string>;
}

const MAX_TRACKED_THREADS = 200;
const MAX_SIGNATURES_PER_THREAD = 500;
const MAX_SEEN_TWEETS_PER_SIGNATURE = 1000;
const MAX_TOP_LEVEL_AUTHORS_PER_THREAD = 500;
const MAX_TOP_LEVEL_TWEETS_PER_AUTHOR = 256;
const MAX_TRUSTED_MODULES = 500;

/**
 * Bounded-memory tracker detecting identical copy-paste replies, per-author top-level reply ordinals,
 * and trusted conversation thread module persistence across paginated TweetDetail responses.
 */
export class ThreadDuplicateTracker {
  private threads = new Map<string, Map<string, DuplicateOrigin>>();
  private topLevelByThread = new Map<string, Map<string, string[]>>();
  private trustedModules = new Set<string>();
  private focalAuthors = new Map<string, FocalTweetAuthor>();

  public recordAndCheck(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    normalized: string
  ): boolean {
    if (!threadKey || !tweetId || !authorUid || !normalized) return false;

    let sigs = this.threads.get(threadKey);
    if (sigs) {
      this.threads.delete(threadKey);
      this.threads.set(threadKey, sigs);
    } else {
      if (this.threads.size >= MAX_TRACKED_THREADS) {
        const oldestKey = this.threads.keys().next().value;
        if (oldestKey !== undefined) this.threads.delete(oldestKey);
      }
      sigs = new Map<string, DuplicateOrigin>();
      this.threads.set(threadKey, sigs);
    }

    const existing = sigs.get(normalized);
    if (!existing) {
      if (sigs.size >= MAX_SIGNATURES_PER_THREAD) {
        const oldestSig = sigs.keys().next().value;
        if (oldestSig !== undefined) sigs.delete(oldestSig);
      }
      sigs.set(normalized, {
        firstTweetId: tweetId,
        firstAuthorUid: authorUid,
        seenTweetIds: new Set([tweetId]),
      });
      return false;
    }

    sigs.delete(normalized);
    sigs.set(normalized, existing);

    if (existing.firstTweetId === tweetId) return false;
    if (existing.firstAuthorUid === authorUid) return false;

    if (existing.seenTweetIds.size < MAX_SEEN_TWEETS_PER_SIGNATURE) {
      existing.seenTweetIds.add(tweetId);
    }
    return true;
  }

  public isDuplicate(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    normalized: string
  ): boolean {
    if (!threadKey || !tweetId || !authorUid || !normalized) return false;
    const existing = this.threads.get(threadKey)?.get(normalized);
    if (!existing || existing.firstTweetId === tweetId) return false;
    return existing.firstAuthorUid !== authorUid;
  }

  public getDuplicateCount(threadKey: string, normalized: string): number {
    if (!threadKey || !normalized) return 0;
    const existing = this.threads.get(threadKey)?.get(normalized);
    return existing ? existing.seenTweetIds.size : 0;
  }

  public recordTopLevelReplyOrdinal(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    record = true
  ): number {
    if (!threadKey || !tweetId || !authorUid) return 1;

    let byAuthor = this.topLevelByThread.get(threadKey);
    if (!byAuthor) {
      if (!record) return 1;
      if (this.topLevelByThread.size >= MAX_TRACKED_THREADS) {
        const oldestThread = this.topLevelByThread.keys().next().value;
        if (oldestThread !== undefined) {
          this.topLevelByThread.delete(oldestThread);
        }
      }
      byAuthor = new Map<string, string[]>();
      this.topLevelByThread.set(threadKey, byAuthor);
    } else if (record) {
      this.topLevelByThread.delete(threadKey);
      this.topLevelByThread.set(threadKey, byAuthor);
    }

    const orderedIds = byAuthor.get(authorUid);
    if (!orderedIds) {
      if (!record) return 1;
      if (byAuthor.size >= MAX_TOP_LEVEL_AUTHORS_PER_THREAD) {
        const oldestAuthor = byAuthor.keys().next().value;
        if (oldestAuthor !== undefined) {
          byAuthor.delete(oldestAuthor);
        }
      }
      byAuthor.set(authorUid, [tweetId]);
      return 1;
    }

    const existingIdx = orderedIds.indexOf(tweetId);
    if (existingIdx !== -1) {
      if (record) {
        byAuthor.delete(authorUid);
        byAuthor.set(authorUid, orderedIds);
      }
      return existingIdx + 1;
    }

    if (!record) {
      return orderedIds.length + 1;
    }

    byAuthor.delete(authorUid);
    byAuthor.set(authorUid, orderedIds);
    if (orderedIds.length < MAX_TOP_LEVEL_TWEETS_PER_AUTHOR) {
      orderedIds.push(tweetId);
      return orderedIds.length;
    }
    return orderedIds.length + 1;
  }

  public markTrustedModule(entryId: string): void {
    if (!entryId) return;
    if (this.trustedModules.has(entryId)) {
      this.trustedModules.delete(entryId);
    } else if (this.trustedModules.size >= MAX_TRUSTED_MODULES) {
      const oldest = this.trustedModules.values().next().value;
      if (oldest !== undefined) {
        this.trustedModules.delete(oldest);
      }
    }
    this.trustedModules.add(entryId);
  }

  public isTrustedModule(entryId: string): boolean {
    if (!entryId) return false;
    return this.trustedModules.has(entryId);
  }

  public recordFocalAuthor(
    focalTweetId: string,
    focalAuthor: FocalTweetAuthor
  ): void {
    if (!focalTweetId || !focalAuthor?.restId) return;
    if (this.focalAuthors.has(focalTweetId)) {
      this.focalAuthors.delete(focalTweetId);
    } else if (this.focalAuthors.size >= MAX_TRACKED_THREADS) {
      const oldest = this.focalAuthors.keys().next().value;
      if (oldest !== undefined) {
        this.focalAuthors.delete(oldest);
      }
    }
    this.focalAuthors.set(focalTweetId, focalAuthor);
  }

  public getFocalAuthor(focalTweetId: string): FocalTweetAuthor | undefined {
    if (!focalTweetId) return undefined;
    return this.focalAuthors.get(focalTweetId);
  }

  public clear(): void {
    this.threads.clear();
    this.topLevelByThread.clear();
    this.trustedModules.clear();
    this.focalAuthors.clear();
  }
}

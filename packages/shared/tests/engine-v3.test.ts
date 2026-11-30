import { describe, expect, it } from 'vitest';
import {
  applyPresetToConfig,
  checkRegexSafety,
  CLOUD_KEYWORD_LANG_GROUPS,
  COMMENT_GIVEAWAY_BAIT_PATTERNS,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  DEFAULT_CLICHE_MAX_FOLLOWERS_EXEMPT,
  DEFAULT_CLOUD_KEYWORDS,
  deriveTweetTimestampMs,
  desensitizeQuotedCitations,
  detectSceneFromUrl,
  detectTimelineFeedFromUrl,
  evaluateAuthorProfile,
  evaluateDryRun,
  evaluateTweet,
  extractAuthorFromUserResult,
  extractHostnameFromUrl,
  extractTweetFromItemContent,
  FOLLOW_BACK_TRIGGER_RE,
  getDryRunExemptionLabels,
  getEngineMessages,
  getSuspectedSignalLabels,
  hasSubstantiveQuoteComment,
  isCommentGiveawayBait,
  isInstitutionalVerifiedAuthor,
  isLikelyImpersonator,
  isLowEffortReply,
  isSuspectedFalsePositiveLog,
  isValidDomainRule,
  LOW_EFFORT_REPLY_PREFIX_RE,
  mergeAuthors,
  mergeCloudKeywords,
  NON_REPLY_DECORATION_CHAR_RE,
  normalizeReplyForDedup,
  PRESET_DEFINITIONS,
  processGraphqlResponsePayload,
  RT_TEXT_PREFIX_RE,
  RULE_PACK_FORMAT,
  SCHEMELESS_HOST_PORT_RE,
  SCHEMELESS_USERINFO_HOST_RE,
  serializeRulePack,
  SlidingWindowTracker,
  stripMentionsAndUrls,
  SUPPORTED_LOCALES,
  ThreadDuplicateTracker,
  validateRulePack,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type RulePackPayload,
} from '../src/index';

const SNOWFLAKE_EPOCH = 1288834974657n;

function makeSnowflakeId(timestampMs: number, seq = 0): string {
  const delta = BigInt(Math.floor(timestampMs)) - SNOWFLAKE_EPOCH;
  return ((delta << 22n) | BigInt(seq & 0xfff)).toString();
}

function measureMedianMs(fn: () => void, samples = 5): number {
  fn();
  const durations: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    fn();
    durations.push(performance.now() - t0);
  }
  durations.sort((a, b) => a - b);
  return durations[Math.floor(durations.length / 2)]!;
}

function warmEnginePipelines(cfg: FilterConfig): void {
  const uc16WarmText =
    '回复「架构」评论区扣留打转赞评转发点赞互关互粉必回 comment "spec" reply drop like rt must be following connect follow everyone in our engineering team https://example.org/docs '.repeat(
      22
    );
  const latin1WarmText =
    'comment "spec" reply drop like rt must be following connect follow everyone in our engineering team https://example.org/docs '.repeat(
      26
    );
  expect(uc16WarmText.length).toBeGreaterThanOrEqual(2500);
  expect(latin1WarmText.length).toBeGreaterThanOrEqual(2500);
  expect(evaluateDryRun({ text: uc16WarmText }, cfg).decision.blocked).toBe(
    false
  );
  expect(evaluateDryRun({ text: latin1WarmText }, cfg).decision.blocked).toBe(
    false
  );
}

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '100200300',
    screenName: 'normal_dev',
    name: 'Normal Dev',
    bio: 'Building clean web interfaces and developer tools.',
    bioUrls: [],
    createdAt: 'Wed Jan 01 00:00:00 +0000 2020',
    accountAgeDays: 1200,
    statusesCount: 600,
    dailyTweetRate: 0.5,
    followersCount: 800,
    friendsCount: 240,
    followRatio: 0.3,
    mediaCount: 30,
    favouritesCount: 400,
    isBlueVerified: false,
    following: false,
    followedBy: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(
  overrides: Partial<ExtractedTweet> = {},
  authorOverrides: Partial<ExtractedAuthor> = {}
): ExtractedTweet {
  return {
    tweetId: '999001',
    text: 'Sharing reproducible local latency benchmarks for browser filtering.',
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 2,
    favoriteCount: 12,
    viewCount: 600,
    scene: 'timeline',
    author: makeAuthor(authorOverrides),
    ...overrides,
  };
}

function makeGraphqlTweetEntry(opts: {
  entryId: string;
  tweetId: string;
  text: string;
  authorId: string;
  screenName: string;
  name?: string;
  followersCount?: number;
  following?: boolean;
  followedBy?: boolean;
  verifiedType?: string;
  accountCreatedAt?: string;
  tweetCreatedAt?: string;
  tweetCreatedAtMs?: number;
  inReplyToStatusId?: string;
  inReplyToUserId?: string;
  isPromoted?: boolean;
  hasMedia?: boolean;
  bioUrls?: string[];
  quotedResult?: Record<string, unknown>;
  retweetedResult?: Record<string, unknown>;
}) {
  return {
    entryId: opts.entryId,
    item: {
      entryId: opts.entryId,
      itemContent: {
        ...(opts.isPromoted ? { promotedMetadata: { impressionId: 'ad-1' } } : {}),
        tweet_results: {
          result: {
            __typename: 'Tweet',
            rest_id: opts.tweetId,
            ...(opts.tweetCreatedAtMs !== undefined
              ? { details: { created_at_ms: opts.tweetCreatedAtMs, full_text: opts.text } }
              : {}),
            legacy: {
              id_str: opts.tweetId,
              full_text: opts.text,
              ...(opts.tweetCreatedAt ? { created_at: opts.tweetCreatedAt } : {}),
              ...(opts.inReplyToStatusId
                ? { in_reply_to_status_id_str: opts.inReplyToStatusId }
                : {}),
              ...(opts.inReplyToUserId
                ? { in_reply_to_user_id_str: opts.inReplyToUserId }
                : {}),
              ...(opts.hasMedia
                ? { entities: { media: [{ type: 'photo' }] } }
                : {}),
              ...(opts.retweetedResult
                ? { retweeted_status_result: { result: opts.retweetedResult } }
                : {}),
            },
            ...(opts.quotedResult
              ? { quoted_status_result: { result: opts.quotedResult } }
              : {}),
            core: {
              user_results: {
                result: {
                  __typename: 'User',
                  rest_id: opts.authorId,
                  verification: {
                    is_blue_verified: false,
                    ...(opts.verifiedType ? { verified_type: opts.verifiedType } : {}),
                  },
                  relationship_perspectives: {
                    following: Boolean(opts.following),
                    followed_by: Boolean(opts.followedBy),
                  },
                  profile_bio: {
                    description: '',
                    entities: {
                      url: {
                        urls: (opts.bioUrls ?? []).map((u) => ({
                          expanded_url: u,
                        })),
                      },
                    },
                  },
                  legacy: {
                    screen_name: opts.screenName,
                    name: opts.name ?? opts.screenName,
                    followers_count: opts.followersCount ?? 120,
                    friends_count: 100,
                    statuses_count: 200,
                    following: Boolean(opts.following),
                    followed_by: Boolean(opts.followedBy),
                    created_at:
                      opts.accountCreatedAt ?? 'Wed Jan 01 00:00:00 +0000 2020',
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

describe('Suite 1 — F1 Real-Timestamp Extraction & Out-of-Order SlidingWindowTracker', () => {
  it('derives accurate tweet timestamps in priority order and rejects synthetic/out-of-range IDs', () => {
    const fixedNow = Date.UTC(2026, 10, 28, 12, 0, 0);
    const explicitMs = Date.UTC(2026, 5, 15, 8, 30, 0);
    const explicitStr = 'Mon Jun 15 09:00:00 +0000 2026';
    const snowTs = Date.UTC(2026, 5, 15, 10, 0, 0);
    const snowId = makeSnowflakeId(snowTs);

    // 1. createdAtMs wins over createdAtStr and tweetId
    expect(
      deriveTweetTimestampMs(snowId, explicitStr, explicitMs, fixedNow)
    ).toBe(explicitMs);

    // 2. createdAtStr wins over tweetId when createdAtMs is absent
    expect(
      deriveTweetTimestampMs(snowId, explicitStr, undefined, fixedNow)
    ).toBe(Date.parse(explicitStr));

    // 3. Snowflake tweetId resolves exact embedded ms (including real X ID 2120779465236025353)
    expect(deriveTweetTimestampMs(snowId, undefined, undefined, fixedNow)).toBe(
      snowTs
    );
    expect(
      deriveTweetTimestampMs(
        '2120779465236025353',
        undefined,
        undefined,
        Date.UTC(2027, 0, 1)
      )
    ).toBe(Number((2120779465236025353n >> 22n) + SNOWFLAKE_EPOCH));

    // 4. Rejects synthetic IDs, 2^63-1 overflow, pre-2006 dates, and >24h future timestamps
    expect(deriveTweetTimestampMs('t-1', undefined, undefined, fixedNow)).toBeUndefined();
    expect(deriveTweetTimestampMs('0', undefined, undefined, fixedNow)).toBeUndefined();
    expect(deriveTweetTimestampMs('222999', undefined, undefined, fixedNow)).toBeUndefined();
    expect(
      deriveTweetTimestampMs('9223372036854775807', undefined, undefined, fixedNow)
    ).toBeUndefined();
    expect(
      deriveTweetTimestampMs(
        undefined,
        undefined,
        Date.UTC(2001, 0, 1),
        fixedNow
      )
    ).toBeUndefined();
    expect(
      deriveTweetTimestampMs(
        undefined,
        undefined,
        fixedNow + 86_400_000 * 3,
        fixedNow
      )
    ).toBeUndefined();

    // 5. GraphQL extractTweetFromItemContent reads tweet timestamps and NEVER confuses user core.created_at_ms
    const userRegMs = Date.UTC(2018, 2, 10, 0, 0, 0);
    const tweetMs = Date.UTC(2026, 9, 5, 14, 20, 0);
    const itemContent = {
      tweet_results: {
        result: {
          __typename: 'Tweet',
          rest_id: makeSnowflakeId(tweetMs),
          legacy: { full_text: 'Real timestamp post' },
          core: {
            created_at_ms: userRegMs,
            user_results: {
              result: {
                __typename: 'User',
                rest_id: '8801',
                core: {
                  screen_name: 'veteran_user',
                  name: 'Veteran',
                  created_at_ms: userRegMs,
                },
                tweet_counts: { tweets: 500 },
                relationship_counts: { followers: 900, following: 200 },
              },
            },
          },
        },
      },
    };
    const extracted = extractTweetFromItemContent(itemContent, 'search');
    expect(extracted?.createdAtMs).toBe(tweetMs);
    expect(extracted?.createdAtMs).not.toBe(userRegMs);
  });

  it('eliminates multi-day search/scroll false bursts while catching real reverse-chronological 1h bursts and keeping split clusters unmerged', () => {
    const config = createDefaultConfig('standard'); // slidingWindowHours = 1, slidingWindowMaxTweets = 8
    const baseDayMs = Date.UTC(2026, 8, 1, 12, 0, 0);

    // 1. 15 posts spaced 1 day apart: chronological, reverse-chronological, and interleaved -> 0 blocked
    const dayOffsets = Array.from({ length: 15 }, (_, d) => d);
    const orders = [
      dayOffsets,
      [...dayOffsets].reverse(),
      [7, 0, 14, 3, 11, 1, 9, 5, 13, 2, 8, 4, 12, 6, 10],
    ];
    for (const order of orders) {
      const tracker = new SlidingWindowTracker();
      for (const d of order) {
        const ts = baseDayMs + d * 86_400_000;
        const tw = makeTweet(
          {
            tweetId: makeSnowflakeId(ts),
            createdAtMs: ts,
            scene: 'search',
          },
          { restId: 'active-author' }
        );
        expect(evaluateTweet(tw, config, null, tracker).blocked).toBe(false);
      }
    }

    // 2. Real 1h burst fed in reverse-chronological order (10:48 down to 10:00): #1..#8 allowed, #9 blocked
    const burstTracker = new SlidingWindowTracker();
    const tenAm = Date.UTC(2026, 9, 10, 10, 0, 0);
    for (let i = 0; i < 9; i++) {
      const ts = tenAm + (48 - i * 6) * 60_000;
      const tw = makeTweet(
        {
          tweetId: makeSnowflakeId(ts, i),
          createdAtMs: ts,
          scene: 'search',
        },
        { restId: 'burst-bot' }
      );
      const res = evaluateTweet(tw, config, null, burstTracker);
      if (i < 8) {
        expect(res.blocked).toBe(false);
      } else {
        expect(res.blocked).toBe(true);
        expect(res.ruleId).toBe('high_frequency_window');
      }
    }

    // 3. Split clusters invariant: 5 posts at 09:10 + 5 posts at 10:50 (100m apart > 60m), then 1 post at 10:00
    // Max window covering 10:00 has at most 6 posts (<= 8), NEVER falsely merging to 11!
    const splitTracker = new SlidingWindowTracker();
    const nineTen = tenAm - 50 * 60_000;
    const tenFifty = tenAm + 50 * 60_000;
    for (let i = 0; i < 5; i++) {
      splitTracker.recordAndCount('u-split', `early-${i}`, 1, nineTen + i * 1000);
      splitTracker.recordAndCount('u-split', `late-${i}`, 1, tenFifty + i * 1000);
    }
    const bridgeCount = splitTracker.recordAndCount('u-split', 'mid-10am', 1, tenAm);
    expect(bridgeCount).toBe(6);

    const bridgeTweet = makeTweet(
      { tweetId: 'mid-10am', createdAtMs: tenAm, scene: 'timeline' },
      { restId: 'u-split' }
    );
    expect(evaluateTweet(bridgeTweet, config, null, splitTracker, false).blocked).toBe(
      false
    );

    // 4. Idempotency & LRU bounds (>256 tweets per author & >3,000 authors)
    const idempTracker = new SlidingWindowTracker();
    expect(idempTracker.recordAndCount('u-idemp', 'tw-fixed', 1, tenAm)).toBe(1);
    expect(
      idempTracker.recordAndCount('u-idemp', 'tw-fixed', 1, tenAm + 5 * 3600_000)
    ).toBe(1);
    expect(idempTracker.count('u-unseen', 1, tenAm)).toBe(0);

    for (let i = 0; i < 270; i++) {
      idempTracker.recordAndCount('u-many-tweets', `m-${i}`, 1, tenAm + i * 7_200_000);
    }
    expect(idempTracker.count('u-many-tweets', 1, tenAm)).toBe(0);

    for (let a = 0; a < 3010; a++) {
      idempTracker.recordAndCount(`author-${a}`, 't-1', 1, tenAm);
    }
    expect(idempTracker.count('author-0', 1, tenAm)).toBe(0);
    expect(idempTracker.count('author-3009', 1, tenAm)).toBe(1);
  });
});

describe('Suite 2 — F2 Dual-Track highFrequency Config, Presets & maxTopLevelRepliesPerAuthor', () => {
  it('configures v0.3.0 preset thresholds, dailyAverageEnabled, dailyAverageExemptReplies, and dailyAverageMaxFollowers', () => {
    expect(CURRENT_PRESET_VERSION).toBeGreaterThanOrEqual(3);
    expect(PRESET_DEFINITIONS.light.rules.highFrequency).toMatchObject({
      dailyAverageEnabled: true,
      dailyAverageExemptReplies: true,
      maxDailyTweets: 200,
      dailyAverageMaxFollowers: 5000,
      maxTopLevelRepliesPerAuthor: 0,
    });
    expect(PRESET_DEFINITIONS.standard.rules.highFrequency).toMatchObject({
      dailyAverageEnabled: true,
      dailyAverageExemptReplies: true,
      maxDailyTweets: 150,
      dailyAverageMaxFollowers: 5000,
      maxTopLevelRepliesPerAuthor: 4,
    });
    expect(PRESET_DEFINITIONS.strict.rules.highFrequency).toMatchObject({
      dailyAverageEnabled: true,
      dailyAverageExemptReplies: true,
      maxDailyTweets: 80,
      dailyAverageMaxFollowers: 5000,
      maxTopLevelRepliesPerAuthor: 3,
    });

    const cfg = createDefaultConfig('standard');
    expect(cfg.presetVersion).toBeGreaterThanOrEqual(3);
    expect(cfg.exemptFollowers).toBe(true);
    expect(cfg.sceneModes?.lists).toBe('inherit');

    const upgraded = applyPresetToConfig({ ...cfg, presetVersion: 2 }, 'strict');
    expect(upgraded.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(upgraded.rules.highFrequency.maxDailyTweets).toBe(80);
    expect(upgraded.rules.highFrequency.maxTopLevelRepliesPerAuthor).toBe(3);

    // 1. dailyAverageExemptReplies = true exempts replies while timeline still checks daily average
    const veteranChatter = makeAuthor({
      statusesCount: 36_000,
      dailyTweetRate: 180,
      followersCount: 1200,
    });
    expect(
      evaluateTweet(
        makeTweet({ scene: 'reply', isReply: true, text: 'Makes total sense to me!' }, veteranChatter),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(makeTweet({ scene: 'timeline' }, veteranChatter), cfg).ruleId
    ).toBe('high_frequency_daily');

    cfg.rules.highFrequency.dailyAverageExemptReplies = false;
    expect(
      evaluateTweet(
        makeTweet({ scene: 'reply', isReply: true, text: 'Makes total sense to me!' }, veteranChatter),
        cfg
      ).ruleId
    ).toBe('high_frequency_daily');
    cfg.rules.highFrequency.dailyAverageExemptReplies = true;

    // 2. dailyAverageEnabled = false disables lifetime daily average (and profile badge) while keeping window active
    cfg.rules.highFrequency.dailyAverageEnabled = false;
    expect(
      evaluateTweet(makeTweet({ scene: 'timeline' }, veteranChatter), cfg).blocked
    ).toBe(false);
    expect(evaluateAuthorProfile(veteranChatter, cfg).riskBadges).toEqual([]);
    cfg.rules.highFrequency.dailyAverageEnabled = true;

    // 3. dailyAverageMaxFollowers boundary: 4999 blocked, 5000 exempted, extreme follow ratio overrides exemption, 0 disables exemption
    const flw4999 = makeAuthor({
      statusesCount: 40_000,
      dailyTweetRate: 190,
      followersCount: 4999,
    });
    const flw5000 = makeAuthor({
      statusesCount: 40_000,
      dailyTweetRate: 190,
      followersCount: 5000,
      friendsCount: 300,
      followRatio: 0.06,
    });
    expect(evaluateTweet(makeTweet({}, flw4999), cfg).ruleId).toBe(
      'high_frequency_daily'
    );
    expect(evaluateTweet(makeTweet({}, flw5000), cfg).blocked).toBe(false);
    expect(evaluateAuthorProfile(flw5000, cfg).riskBadges).toEqual([]);

    const extremeFollowBot = makeAuthor({
      statusesCount: 40_000,
      dailyTweetRate: 190,
      followersCount: 5500,
      friendsCount: 90_000,
      followRatio: 90_000 / 5500,
    });
    expect(evaluateTweet(makeTweet({}, extremeFollowBot), cfg).ruleId).toBe(
      'high_frequency_daily'
    );

    cfg.rules.highFrequency.dailyAverageMaxFollowers = 0;
    expect(
      evaluateTweet(
        makeTweet({}, { ...flw5000, followersCount: 500_000 }),
        cfg
      ).ruleId
    ).toBe('high_frequency_daily');
  });

  it('enforces maxTopLevelRepliesPerAuthor in reply threads with DOM rescan ordinal idempotency', () => {
    const cfg = createDefaultConfig('standard'); // maxTopLevelRepliesPerAuthor = 4
    cfg.locale = 'zh-CN';
    const dupTracker = new ThreadDuplicateTracker();

    const makeTopReply = (idx: number) =>
      makeTweet(
        {
          tweetId: `top-r-${idx}`,
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-100',
          inReplyToTweetId: 'focal-100',
          text: `关于第 ${idx} 个技术细节的详细补充说明`,
        },
        { restId: 'u-flooder', followersCount: 600 }
      );

    for (let i = 1; i <= 4; i++) {
      expect(
        evaluateTweet(makeTopReply(i), cfg, null, undefined, true, dupTracker).blocked
      ).toBe(false);
    }

    const fifth = evaluateTweet(
      makeTopReply(5),
      cfg,
      null,
      undefined,
      true,
      dupTracker
    );
    expect(fifth.blocked).toBe(true);
    expect(fifth.ruleId).toBe('high_frequency_window');
    expect(fifth.matchedTarget).toEqual({ kind: 'rule', id: 'highFrequency' });
    expect(fifth.reasonText).toContain('独立首层回复 5 条 (>4)');
    expect(fifth.evidence).toContainEqual({ label: '同贴首层回复数', value: 5 });
    expect(fifth.evidence).toContainEqual({ label: '首层回复上限', value: 4 });

    // Even after 280 additional spam replies, DOM rescanning (recordObservation = false) keeps #1..#4 allowed and #5 blocked!
    for (let i = 6; i <= 280; i++) {
      evaluateTweet(makeTopReply(i), cfg, null, undefined, true, dupTracker);
    }
    for (let i = 1; i <= 4; i++) {
      expect(
        evaluateTweet(makeTopReply(i), cfg, null, undefined, false, dupTracker)
          .blocked
      ).toBe(false);
    }
    expect(
      evaluateTweet(makeTopReply(5), cfg, null, undefined, false, dupTracker)
        .blocked
    ).toBe(true);

    // Nested replies, Self-Threads, OP, followed authors, viewerUid, trusted threads, and light preset (0) are exempt
    const nestedReply = makeTweet(
      {
        tweetId: 'nested-r-99',
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-100',
        inReplyToTweetId: 'top-r-1',
        text: '继续楼中楼深入讨论架构方案',
      },
      { restId: 'u-flooder', followersCount: 600 }
    );
    expect(
      evaluateTweet(nestedReply, cfg, null, undefined, true, dupTracker).blocked
    ).toBe(false);

    const lightCfg = createDefaultConfig('light');
    expect(
      evaluateTweet(makeTopReply(9), lightCfg, null, undefined, true, dupTracker)
        .blocked
    ).toBe(false);
  });
});

describe('Suite 3 — F3 Conversation Thread Trust Propagation & TimelineAddToModule Pagination', () => {
  it('propagates trust to OP/viewerUid/followed/whitelisted conversationthread branches across pagination while keeping hard rules active', () => {
    const cfg = createDefaultConfig('strict');
    cfg.interceptionMode = 'strip';
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    cfg.localBlocklistUids['u-local-bad'] = {
      uid: 'u-local-bad',
      screenName: 'local_bad',
      addedAt: 1,
    };
    cfg.rules.keywords.items.push({
      id: 'kw-custom-1',
      pattern: '私人违禁词',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });
    const snapshot = createDefaultCrowdSnapshot();
    snapshot.counts['u-crowd-scam'] = { c: 5, t: 'scam' };

    const dupTracker = new ThreadDuplicateTracker();

    const page1Payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                // Focal post by OP ('u-op')
                {
                  entryId: 'tweet-100',
                  content: {
                    itemContent:
                      makeGraphqlTweetEntry({
                        entryId: 'tweet-100',
                        tweetId: '100',
                        text: 'What do you think about our v0.3.0 release?',
                        authorId: 'u-op',
                        screenName: 'linheitu',
                        name: 'Lin Heitu',
                        followersCount: 50_000,
                      }).item.itemContent,
                  },
                },
                // Branch A: Stranger asks short question -> OP replies -> Stranger replies short '同意' + pure media + new account
                {
                  entryId: 'conversationthread-200',
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-201',
                        tweetId: '201',
                        text: '好吗',
                        authorId: 'u-reader-a',
                        screenName: 'reader_a',
                        followersCount: 20,
                        accountCreatedAt: new Date(Date.now() - 2 * 86_400_000).toUTCString(),
                        inReplyToStatusId: '100',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-202',
                        tweetId: '202',
                        text: '非常稳定！',
                        authorId: 'u-op',
                        screenName: 'linheitu',
                        name: 'Lin Heitu',
                        followersCount: 50_000,
                        inReplyToStatusId: '201',
                        inReplyToUserId: 'u-reader-a',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-203',
                        tweetId: '203',
                        text: '',
                        hasMedia: true,
                        authorId: 'u-reader-a',
                        screenName: 'reader_a',
                        followersCount: 20,
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                      // Hard rules inside trusted Branch A MUST STILL BLOCK:
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-204',
                        tweetId: '204',
                        text: '注册送彩金，威尼斯人娱乐秒提现',
                        authorId: 'u-gambler',
                        screenName: 'gambler_bot',
                        followersCount: 30,
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-205',
                        tweetId: '205',
                        text: 'Nice discussion here',
                        authorId: 'u-crowd-scam',
                        screenName: 'crowd_scammer',
                        followersCount: 100,
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-206',
                        tweetId: '206',
                        text: '包含私人违禁词的回复',
                        authorId: 'u-kw-hit',
                        screenName: 'kw_hitter',
                        followersCount: 300,
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-207',
                        tweetId: '207',
                        text: 'Check out my profile for exclusive content',
                        authorId: 'u-of-bot',
                        screenName: 'of_funnel',
                        followersCount: 150,
                        bioUrls: ['https://onlyfans.com/funnel_x'],
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-200-tweet-208',
                        tweetId: '208',
                        text: 'Hello everyone',
                        authorId: 'u-local-bad',
                        screenName: 'local_bad',
                        followersCount: 500,
                        inReplyToStatusId: '202',
                        inReplyToUserId: 'u-op',
                      }),
                    ],
                  },
                },
                // Branch B: Untrusted branch (even if spammer quotes OP to spoof trust!)
                {
                  entryId: 'conversationthread-300',
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-300-tweet-301',
                        tweetId: '301',
                        text: '顶',
                        authorId: 'u-stranger-spam',
                        screenName: 'stranger_spam',
                        followersCount: 40,
                        inReplyToStatusId: '100',
                        inReplyToUserId: 'u-op',
                        quotedResult: {
                          __typename: 'Tweet',
                          rest_id: '100',
                          legacy: { full_text: 'OP post' },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: 'u-op',
                                legacy: { screen_name: 'linheitu', name: 'Lin Heitu' },
                              },
                            },
                          },
                        },
                      }),
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const res1 = processGraphqlResponsePayload(
      page1Payload,
      'https://x.com/i/api/graphql/abc/TweetDetail?variables=%7B%22focalTweetId%22%3A%22100%22%7D',
      '/linheitu/status/100',
      cfg,
      snapshot,
      undefined,
      dupTracker,
      { viewerUid: 'u-viewer-me' }
    );

    // Trusted Branch A soft items (201, 203) are allowed and marked conversationTrusted: true
    expect(res1.decisionsByTweetId['201']?.tweet.conversationTrusted).toBe(true);
    expect(res1.decisionsByTweetId['201']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['203']?.decision.blocked).toBe(false);

    // Hard rules inside Branch A (204 scam, 205 crowd, 206 custom kw, 207 OF bio, 208 local blocklist) ALL block
    expect(res1.decisionsByTweetId['204']?.decision.blocked).toBe(true);
    expect(res1.decisionsByTweetId['205']?.decision.ruleId).toBe('crowd_block');
    expect(res1.decisionsByTweetId['206']?.decision.ruleId).toBe('keyword');
    expect(res1.decisionsByTweetId['207']?.decision.blocked).toBe(true);
    expect(res1.decisionsByTweetId['208']?.decision.ruleId).toBe('local_blocklist');

    // Untrusted Branch B (301) is NOT marked trusted despite quoting OP -> blocked as reply_spam
    expect(res1.decisionsByTweetId['301']?.tweet.conversationTrusted).toBeUndefined();
    expect(res1.decisionsByTweetId['301']?.decision.blocked).toBe(true);
    expect(res1.decisionsByTweetId['301']?.decision.ruleId).toBe('reply_spam');

    // Page 2: TimelineAddToModule pagination on conversationthread-200 with only strangers continuing chat
    const page2Payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddToModule',
              moduleEntryId: 'conversationthread-200',
              moduleItems: [
                makeGraphqlTweetEntry({
                  entryId: 'conversationthread-200-tweet-209',
                  tweetId: '209',
                  text: '赞同',
                  authorId: 'u-reader-b',
                  screenName: 'reader_b',
                  followersCount: 15,
                  accountCreatedAt: new Date(Date.now() - 1 * 86_400_000).toUTCString(),
                  inReplyToStatusId: '203',
                  inReplyToUserId: 'u-reader-a',
                }),
              ],
            },
          ],
        },
      },
    };

    const res2 = processGraphqlResponsePayload(
      page2Payload,
      'https://x.com/i/api/graphql/abc/TweetDetail?variables=%7B%22focalTweetId%22%3A%22100%22%7D',
      '/linheitu/status/100',
      cfg,
      snapshot,
      undefined,
      dupTracker,
      { viewerUid: 'u-viewer-me' }
    );
    expect(res2.decisionsByTweetId['209']?.tweet.conversationTrusted).toBe(true);
    expect(res2.decisionsByTweetId['209']?.decision.blocked).toBe(false);
    expect(res2.decisionsByTweetId['209']?.tweet.focalAuthor?.restId).toBe('u-op');
  });
});

describe('Suite 4 — F4 Self-Thread & Nested Sub-Reply Protection', () => {
  it('preserves inReplyToUserId in GraphQL extraction and protects author Self-Threads and nested sub-replies', () => {
    const cfg = createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];

    const entry = makeGraphqlTweetEntry({
      entryId: 'self-1',
      tweetId: '502',
      text: '2/',
      authorId: 'u-essayist',
      screenName: 'essayist',
      inReplyToStatusId: '501',
      inReplyToUserId: 'u-essayist',
    });
    const extracted = extractTweetFromItemContent(entry.item.itemContent, 'timeline');
    expect(extracted?.inReplyToUserId).toBe('u-essayist');

    // Self-Thread in timeline/search: short '2/', pure media, default avatar, @grok summon, and onlyInReplies rule are all exempted
    for (const scene of ['timeline', 'search', 'reply'] as const) {
      expect(
        evaluateTweet(
          makeTweet(
            {
              scene,
              isReply: true,
              inReplyToTweetId: '501',
              inReplyToUserId: 'u-essayist',
              text: '2/',
            },
            { restId: 'u-essayist', followersCount: 80, defaultProfileImage: true }
          ),
          cfg
        ).blocked
      ).toBe(false);

      expect(
        evaluateTweet(
          makeTweet(
            {
              scene,
              isReply: true,
              inReplyToTweetId: '501',
              inReplyToUserId: 'u-essayist',
              text: '',
              hasMedia: true,
            },
            { restId: 'u-essayist', followersCount: 80 }
          ),
          cfg
        ).blocked
      ).toBe(false);

      expect(
        evaluateTweet(
          makeTweet(
            {
              scene,
              isReply: true,
              inReplyToTweetId: '501',
              inReplyToUserId: 'u-essayist',
              text: '@grok explain',
            },
            { restId: 'u-essayist', followersCount: 80 }
          ),
          cfg
        ).blocked
      ).toBe(false);
    }

    // Author Self-Thread in timeline/search is exempt from onlyInReplies ('Coinbase official support team DM' / '看我主页置顶'),
    // whereas a third-party spammer replying to their own comment inside someone else's TweetDetail is STILL caught!
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'timeline',
            isReply: true,
            inReplyToTweetId: '501',
            inReplyToUserId: 'u-essayist',
            text: '整理完了，来我主页置顶看完整目录',
          },
          { restId: 'u-essayist', followersCount: 500 }
        ),
        cfg
      ).blocked
    ).toBe(false);

    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            focalTweetId: '100',
            focalAuthor: {
              restId: 'u-op',
              screenName: 'op_user',
              name: 'OP',
              followersCount: 10_000,
            },
            inReplyToTweetId: '901',
            inReplyToUserId: 'u-spammer',
            text: 'Coinbase official support team please DM to recover wallet',
          },
          { restId: 'u-spammer', followersCount: 500 }
        ),
        cfg
      ).ruleId
    ).toBe('cloud_keyword');

    // Nested sub-reply (inReplyToTweetId !== focalTweetId): exempts short, pure media, and cliche cloud rules, while blocking scam/OF
    const nestedBase: Partial<ExtractedTweet> = {
      scene: 'reply',
      isReply: true,
      focalTweetId: '100',
      inReplyToTweetId: '105',
    };
    expect(
      evaluateTweet(makeTweet({ ...nestedBase, text: '确实' }, { followersCount: 100 }), cfg)
        .blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet({ ...nestedBase, text: '', hasMedia: true }, { followersCount: 100 }),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet(
          { ...nestedBase, text: '说句暴论，这个设计确实更合理' },
          { followersCount: 100 }
        ),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet(
          { ...nestedBase, text: '注册送彩金，哈希竞猜秒到账' },
          { followersCount: 100 }
        ),
        cfg
      ).ruleId
    ).toBe('cloud_keyword');
  });
});

describe('Suite 5 — F5 viewerUid Self-Allow, Own-Post Reader Protection & exemptFollowers', () => {
  it('extracts/merges followedBy, unconditionally allows viewerUid, and protects link-free own-post & follower replies', () => {
    const a1 = extractAuthorFromUserResult({
      rest_id: 'u-fan-1',
      relationship_perspectives: { following: false, followed_by: true },
      legacy: { screen_name: 'fan_one', name: 'Fan One', followers_count: 80 },
    });
    expect(a1?.followedBy).toBe(true);
    const merged = mergeAuthors(a1!, makeAuthor({ restId: 'u-fan-1', followedBy: false }));
    expect(merged.followedBy).toBe(true);

    const cfg = createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    cfg.rules.keywords.items.push({
      id: 'kw-self',
      pattern: 'my-secret-trigger',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });

    // 1. viewerUid self-allow at Stage 1 (even matching custom keyword or high-freq; promoted ads still strip at Stage 0)
    const selfTweet = makeTweet(
      { text: 'Testing my-secret-trigger in my own post' },
      { restId: 'u-me', statusesCount: 50_000, dailyTweetRate: 300, accountAgeDays: 2 }
    );
    expect(
      evaluateTweet(selfTweet, cfg, null, undefined, true, undefined, {
        viewerUid: 'u-me',
      }).blocked
    ).toBe(false);
    expect(evaluateAuthorProfile(selfTweet.author, cfg, null, 'u-me').riskBadges).toEqual(
      []
    );
    // Untyped non-string 4th arg to evaluateAuthorProfile is safely ignored
    expect(
      evaluateAuthorProfile(
        selfTweet.author,
        cfg,
        null,
        new SlidingWindowTracker() as unknown as string
      ).riskBadges.length
    ).toBeGreaterThan(0);

    expect(
      evaluateTweet(
        makeTweet({ isPromoted: true }, { restId: 'u-me' }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'u-me' }
      ).ruleId
    ).toBe('promoted_ad');

    // 2. Own focal post reader protection: link-free short praise, emojis, and feedback screenshots are allowed
    const ownPostCtx: Partial<ExtractedTweet> = {
      scene: 'reply',
      isReply: true,
      focalTweetId: 'my-post-1',
      inReplyToTweetId: 'my-post-1',
      focalAuthor: {
        restId: 'u-me',
        screenName: 'me_dev',
        name: 'Me Dev',
        followersCount: 2000,
      },
    };
    for (const sample of [
      { text: '支持！' },
      { text: '好使' },
      { text: '👍🔥' },
      { text: '', hasMedia: true },
    ]) {
      expect(
        evaluateTweet(
          makeTweet({ ...ownPostCtx, ...sample }, { followersCount: 30, defaultProfileImage: true }),
          cfg,
          null,
          undefined,
          true,
          undefined,
          { viewerUid: 'u-me' }
        ).blocked
      ).toBe(false);
    }

    // External URLs or high-risk bio links on own post are NOT exempted -> blocked!
    expect(
      evaluateTweet(
        makeTweet(
          { ...ownPostCtx, text: '支持！', urls: ['https://phish.example/claim'] },
          { followersCount: 30 }
        ),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'u-me' }
      ).blocked
    ).toBe(true);

    // 3. Follower reply (followedBy = true) with exemptFollowers toggle
    const followerShortReply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        focalTweetId: 'other-post-1',
        inReplyToTweetId: 'other-post-1',
        text: '太强了！',
      },
      { restId: 'u-follower', followedBy: true, followersCount: 60 }
    );
    expect(evaluateTweet(followerShortReply, cfg).blocked).toBe(false);

    cfg.exemptFollowers = false;
    expect(evaluateTweet(followerShortReply, cfg).ruleId).toBe('reply_spam');
  });
});

describe('Suite 6 — F6 Reply Quote / Guillemet Citation Desensitization & Anti-Bypass Guard', () => {
  it('desensitizes paired quote/guillemet citations in replies with >= 4 outer weighted chars while blocking quote-wrapped spam', () => {
    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];

    const metaDiscussions = [
      '看到「冷知识」这三个字开头就想划走',
      '为什么评论区都在刷『暴论』带节奏',
      '最烦那种“家人们谁懂啊”起手的水帖了',
      'Every thread starts with "Unpopular opinion:" nowadays',
      '标题写着《熬夜整理》结果全是抄的文档',
      '为什么总有人回复一句 "This" 灌水呢',
    ];
    for (const text of metaDiscussions) {
      const res = evaluateTweet(
        makeTweet({ scene: 'reply', isReply: true, text }, { followersCount: 200 }),
        cfg
      );
      expect(res.blocked, `Expected meta-discussion to be allowed: ${text}`).toBe(
        false
      );
    }

    // Anti-bypass 1: Wrapping the entire spam reply in quotes (< 4 outer weighted chars) STILL BLOCKS
    expect(desensitizeQuotedCitations('「冷知识：章鱼有三颗心脏」')).toBe(
      '「冷知识：章鱼有三颗心脏」'
    );
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '「冷知识：章鱼有三颗心脏」' },
          { followersCount: 200 }
        ),
        cfg
      ).ruleId
    ).toBe('cloud_keyword');
    expect(
      evaluateTweet(
        makeTweet({ scene: 'reply', isReply: true, text: '"This!"' }, { followersCount: 200 }),
        cfg
      ).ruleId
    ).toBe('reply_spam');

    // Anti-bypass 2: Wrapping hard scam/nsfw/crypto or custom keywords in quotes STILL BLOCKS
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '这种「注册送彩金」的广告太烦人了' },
          { followersCount: 200 }
        ),
        cfg
      ).ruleId
    ).toBe('cloud_keyword');

    cfg.rules.keywords.items.push({
      id: 'kw-1',
      pattern: '必拦词',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '讨论一下「必拦词」为什么会被拦' },
          { followersCount: 200 }
        ),
        cfg
      ).ruleId
    ).toBe('keyword');

    // Non-reply timeline posts do NOT strip quotes on cliche rules
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'timeline', isReply: false, text: '看到「冷知识：章鱼」分享一下' },
          { followersCount: 200 }
        ),
        cfg
      ).ruleId
    ).toBe('cloud_keyword');
  });
});

describe('Suite 7 — F7 hasSubstantiveQuoteComment & Protected Quote Tweet vs Pure RT', () => {
  it('distinguishes substantive commentary from empty/punctuation/single-emoji QTs and protects followed/whitelisted/viewer QTs only', () => {
    for (const nonSubstantive of [
      '',
      '   ',
      '@alice @bob https://t.co/abcd123',
      '.',
      '...',
      '？！',
      '👀',
      '👆🏻',
      '👨‍👩‍👧',
      '1️⃣',
    ]) {
      expect(
        hasSubstantiveQuoteComment(nonSubstantive),
        `Expected false for: ${nonSubstantive}`
      ).toBe(false);
    }

    for (const substantive of ['假的', 'WTF', 'Scam!', '大家别信这个钓鱼号', '👀🔥']) {
      expect(
        hasSubstantiveQuoteComment(substantive),
        `Expected true for: ${substantive}`
      ).toBe(true);
    }

    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    const snap = createDefaultCrowdSnapshot();
    snap.counts['u-bad-qt'] = { c: 8, t: 'scam' };

    const badQuotedAuthor = makeAuthor({
      restId: 'u-bad-qt',
      screenName: 'bad_qt',
      followersCount: 100,
      following: false,
    });

    // 1. Followed outer author + substantive QT -> exempts crowd_block, cloud_keyword, engagement_bait
    expect(
      evaluateTweet(
        makeTweet(
          {
            text: 'Beware: classic phishing scammer!',
            quotedText: 'Claim your $SOL free mint wallet airdrop now!',
            quotedAuthor: badQuotedAuthor,
          },
          { restId: 'u-followed', following: true }
        ),
        cfg,
        snap
      ).blocked
    ).toBe(false);

    // 2. Unfollowed outer author + substantive QT -> STILL BLOCKS!
    expect(
      evaluateTweet(
        makeTweet(
          {
            text: 'Beware: classic phishing scammer!',
            quotedText: 'Claim your $SOL free mint wallet airdrop now!',
            quotedAuthor: badQuotedAuthor,
          },
          { restId: 'u-stranger', following: false }
        ),
        cfg,
        snap
      ).ruleId
    ).toBe('crowd_block');

    // 3. Followed outer author + local_blocklist or custom keyword/domain on quoted target -> STILL BLOCKS!
    cfg.rules.domainFilter.items.push({
      id: 'dom-1',
      domain: 'wallet-drainer.evil',
      enabled: true,
    });
    expect(
      evaluateTweet(
        makeTweet(
          {
            text: 'Beware of this site!',
            quotedUrls: ['https://wallet-drainer.evil/claim'],
            quotedAuthor: makeAuthor({ restId: 'u-clean-qt' }),
          },
          { restId: 'u-followed', following: true }
        ),
        cfg
      ).ruleId
    ).toBe('domain_filter');

    cfg.localBlocklistUids['u-local-qt'] = {
      uid: 'u-local-qt',
      screenName: 'local_qt',
      addedAt: 1,
    };
    expect(
      evaluateTweet(
        makeTweet(
          {
            text: 'Commenting on locally blocked user',
            quotedAuthor: makeAuthor({ restId: 'u-local-qt' }),
          },
          { restId: 'u-followed', following: true }
        ),
        cfg
      ).ruleId
    ).toBe('local_blocklist');
  });
});

describe('Suite 8 — F8 Two-Tier Bio Link Split & F9 cliche maxFollowersExempt: 20_000', () => {
  it('splits neutral creator multi-link bios from high-risk funnel bios and enforces 20k follower exemption strictly on cliche rules', () => {
    const cfg = createDefaultConfig('standard');
    cfg.enableCloudKeywords = false;

    for (const creatorUrl of [
      'https://linktr.ee/indie_artist',
      'https://lit.link/illustrator_jp',
      'https://solo.to/indie_hacker',
      'https://beacons.ai/music_maker',
    ]) {
      // Thoughtful reply -> allowed
      expect(
        evaluateTweet(
          makeTweet(
            {
              scene: 'reply',
              isReply: true,
              text: '@op Love how clean the typography and color hierarchy turned out!',
            },
            { followersCount: 250, bioUrls: [creatorUrl] }
          ),
          cfg
        ).blocked
      ).toBe(false);

      // Ultra-short / water reply -> blocked with replyCreatorBioWaterReason
      const waterRes = evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '@op Nice!' },
          { followersCount: 250, bioUrls: [creatorUrl] }
        ),
        cfg
      );
      expect(waterRes.blocked).toBe(true);
      expect(waterRes.ruleId).toBe('reply_spam');
      expect(waterRes.reasonText).toBe(
        getEngineMessages('en').replyCreatorBioWaterReason
      );
    }

    // High-risk funnel links -> blocked even on long thoughtful replies!
    for (const highRiskUrl of [
      'https://onlyfans.com/promo_1',
      'https://fansly.com/promo_2',
      'https://t.me/+vip_signals',
      'https://wa.me/1234567890',
      'https://allmylinks.com/funnel_acct',
      'https://fantia.jp/fanclubs/999',
      'https://line.me/ti/p/xyz',
    ]) {
      const hrRes = evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '@op Love how clean the typography and color hierarchy turned out!',
          },
          { followersCount: 250, bioUrls: [highRiskUrl] }
        ),
        cfg
      );
      expect(hrRes.blocked, `Expected high-risk bio link to block: ${highRiskUrl}`).toBe(
        true
      );
      expect(hrRes.ruleId).toBe('reply_spam');
      expect(hrRes.reasonText).toBe(getEngineMessages('en').replyBioLinkReason);
    }

    // Verify exact 45-rule category distribution (9/5/9/9/13) and mergeCloudKeywords preservation against stale v0.2.0 rows
    const countsByCat: Record<string, number> = {};
    for (const item of DEFAULT_CLOUD_KEYWORDS) {
      const cat = item.packCategory ?? 'unknown';
      countsByCat[cat] = (countsByCat[cat] ?? 0) + 1;
      if (cat === 'cliche') {
        expect(item.maxFollowersExempt).toBe(DEFAULT_CLICHE_MAX_FOLLOWERS_EXEMPT);
      } else {
        expect(item.maxFollowersExempt).toBeUndefined();
      }
    }
    expect(countsByCat).toEqual({
      cliche: 9,
      crypto: 5,
      follow: 9,
      nsfw: 9,
      scam: 13,
    });

    const staleRemote = DEFAULT_CLOUD_KEYWORDS.map((k) => ({
      ...k,
      maxFollowersExempt: undefined,
    }));
    const merged = mergeCloudKeywords(staleRemote, true);
    expect(
      merged
        .filter((k) => k.packCategory === 'cliche')
        .every((k) => k.maxFollowersExempt === 20_000)
    ).toBe(true);
  });
});

describe('Suite 9 — F10 Institutional Badges, F11 zh/ja Script Correction & F12 Tightened Impersonator', () => {
  it('exempts Business & Government institutional accounts from age, high-frequency, and impersonation while keeping hard rules active', () => {
    const bizAuthor = extractAuthorFromUserResult({
      rest_id: '7001',
      verification: { is_blue_verified: true, verified_type: 'Business' },
      legacy: {
        screen_name: 'acme_cloud',
        name: 'Acme Cloud',
        followers_count: 300,
        statuses_count: 50_000,
        created_at: new Date(Date.now() - 3 * 86_400_000).toUTCString(),
      },
    })!;
    const govAuthor = extractAuthorFromUserResult({
      rest_id: '7002',
      legacy: {
        screen_name: 'city_transit',
        name: 'City Transit',
        verified_type: 'Government',
        followers_count: 400,
        statuses_count: 80_000,
        created_at: new Date(Date.now() - 5 * 86_400_000).toUTCString(),
      },
    })!;
    const blueOnly = extractAuthorFromUserResult({
      rest_id: '7003',
      verification: { is_blue_verified: true, verified_type: 'Blue' },
      legacy: { screen_name: 'blue_spammer', name: 'Blue' },
    })!;

    expect(bizAuthor.verifiedType).toBe('Business');
    expect(govAuthor.verifiedType).toBe('Government');
    expect(blueOnly.verifiedType).toBeUndefined();
    expect(isInstitutionalVerifiedAuthor(bizAuthor)).toBe(true);
    expect(isInstitutionalVerifiedAuthor(govAuthor)).toBe(true);
    expect(isInstitutionalVerifiedAuthor(blueOnly)).toBe(false);

    const cfg = createDefaultConfig('strict');
    const winTracker = new SlidingWindowTracker();
    for (const inst of [bizAuthor, govAuthor]) {
      expect(evaluateAuthorProfile(inst, cfg).riskBadges).toEqual([]);
      for (let i = 1; i <= 10; i++) {
        expect(
          evaluateTweet(
            makeTweet({ tweetId: `inst-${inst.restId}-${i}` }, inst),
            cfg,
            null,
            winTracker
          ).blocked
        ).toBe(false);
      }
      expect(
        isLikelyImpersonator(inst, {
          restId: 'u-focal',
          screenName: inst.screenName,
          name: inst.name,
          followersCount: 500_000,
        })
      ).toBe(false);
    }

    // Hard crowd_block & scam rules STILL block compromised institutional accounts
    const snap = createDefaultCrowdSnapshot();
    snap.counts['7001'] = { c: 6, t: 'scam' };
    expect(evaluateTweet(makeTweet({}, bizAuthor), cfg, snap).ruleId).toBe(
      'crowd_block'
    );
  });

  it('auto-corrects X-mislabeled ja Chinese posts (Han without Kana) when zh is permitted, without harming Japanese-only allowlists', () => {
    const allowZhEn = createDefaultConfig('standard');
    allowZhEn.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh', 'en'],
    };

    // Pure Han Chinese post mislabeled as 'ja' by X -> rescued as 'zh' -> allowed!
    expect(
      evaluateTweet(
        makeTweet({ lang: 'ja', text: '今天天气真好，分享一下新做的键盘配列' }),
        allowZhEn
      ).blocked
    ).toBe(false);

    // Real Japanese post containing Hiragana/Katakana -> stays 'ja' -> blocked!
    expect(
      evaluateTweet(
        makeTweet({ lang: 'ja', text: '今日はいい天気ですね、新しいキーボード' }),
        allowZhEn
      ).ruleId
    ).toBe('language_filter');

    // Block mode blocking 'ja' (zh is permitted): pure Han Chinese post is rescued!
    const blockJaOnly = createDefaultConfig('standard');
    blockJaOnly.rules.languageFilter = {
      enabled: true,
      mode: 'block',
      languages: ['ja'],
    };
    expect(
      evaluateTweet(
        makeTweet({ lang: 'ja', text: '纯中文内容不该因为误标日语被屏蔽' }),
        blockJaOnly
      ).blocked
    ).toBe(false);

    // Japanese user allowing ONLY ['ja'] (zh NOT permitted): pure-Kanji Japanese headline stays 'ja' -> allowed!
    const allowJaOnly = createDefaultConfig('standard');
    allowJaOnly.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['ja'],
    };
    expect(
      evaluateTweet(makeTweet({ lang: 'ja', text: '東京都知事選挙速報' }), allowJaOnly)
        .blocked
    ).toBe(false);

    // User blocking both ['zh', 'ja'] (zh NOT permitted): stays blocked!
    const blockZhAndJa = createDefaultConfig('standard');
    blockZhAndJa.rules.languageFilter = {
      enabled: true,
      mode: 'block',
      languages: ['zh', 'ja'],
    };
    expect(
      evaluateTweet(
        makeTweet({ lang: 'ja', text: '纯中文内容在明确屏蔽中文时依然拦截' }),
        blockZhAndJa
      ).ruleId
    ).toBe('language_filter');
  });

  it('tightens isLikelyImpersonator so ordinary users sharing common names are not false-flagged while real clones/lures still block', () => {
    const focal = {
      restId: 'u-alex-famous',
      screenName: 'alexchen',
      name: 'Alex Chen',
      followersCount: 120_000,
    };

    // Established ordinary user who happens to also be named 'Alex Chen' with dissimilar handle
    const ordinaryAlex = makeAuthor({
      restId: 'u-alex-ordinary',
      screenName: 'chendev_2019',
      name: 'Alex Chen',
      accountAgeDays: 900,
      followersCount: 180,
      bio: 'Frontend developer in Seattle.',
      bioUrls: [],
    });
    expect(
      isLikelyImpersonator(ordinaryAlex, focal, 'Great writeup on WebGPU!')
    ).toBe(false);

    // Dissimilar handle + brand-new account (<30d), tiny followers (<50), or DM/Telegram/helpdesk lure -> FLAGGED!
    expect(
      isLikelyImpersonator({ ...ordinaryAlex, accountAgeDays: 5 }, focal)
    ).toBe(true);
    expect(
      isLikelyImpersonator({ ...ordinaryAlex, followersCount: 12 }, focal)
    ).toBe(true);
    expect(
      isLikelyImpersonator(
        ordinaryAlex,
        focal,
        'Contact my official support on Telegram t.me/alex_vip'
      )
    ).toBe(true);

    // Lookalike handle or >=4 handle prefix overlap -> FLAGGED!
    expect(
      isLikelyImpersonator({ ...ordinaryAlex, screenName: 'alexchen_' }, focal)
    ).toBe(true);
    expect(
      isLikelyImpersonator(
        { ...ordinaryAlex, screenName: 'alexchen_official_desk' },
        focal
      )
    ).toBe(true);
  });
});

describe('Suite 10 — F13 Bookmarks/Lists/articles Scenes, F14 High-Like Replies & F15 crowdBlock Objective Tags', () => {
  it('detects Bookmarks (including BookmarkSearchTimeline), Lists, and /articles accurately and enforces scene contracts', () => {
    // Bookmarks BEFORE SearchTimeline
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/123/BookmarkSearchTimeline',
        '/i/bookmarks'
      )
    ).toBe('bookmarks');
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/123/BookmarkSearchTimeline',
        '/home'
      )
    ).toBe('bookmarks');
    expect(
      detectSceneFromUrl('https://x.com/i/api/graphql/123/Bookmarks', '/home')
    ).toBe('bookmarks');
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/123/BookmarkFolderTimeline',
        '/i/bookmarks'
      )
    ).toBe('bookmarks');

    // Profile /articles subpath & UserArticles operation
    expect(detectSceneFromUrl('SSR_RELAY', '/linheitu/articles')).toBe('profile');
    expect(
      detectSceneFromUrl('https://x.com/i/api/graphql/123/UserArticles', '/home')
    ).toBe('profile');

    // Lists timeline feed detection & sceneModes.lists override
    expect(
      detectTimelineFeedFromUrl(
        'https://x.com/i/api/graphql/123/ListLatestTweetsTimeline',
        '/home'
      )
    ).toBe('lists');
    expect(
      detectTimelineFeedFromUrl(
        'https://x.com/i/api/graphql/123/ListRankedTweetsTimeline',
        '/home'
      )
    ).toBe('lists');
    expect(detectTimelineFeedFromUrl('SSR_RELAY', '/i/lists/987654321')).toBe(
      'lists'
    );

    const cfg = createDefaultConfig('strict');
    cfg.localBlocklistUids['u-saved-blocked'] = {
      uid: 'u-saved-blocked',
      screenName: 'saved_blocked',
      addedAt: 1,
    };
    const snap = createDefaultCrowdSnapshot();
    snap.counts['u-saved-scam'] = { c: 10, t: 'scam' };

    // Bookmarks strips promoted_ad ONLY and allows every saved tweet (even local_blocklist / crowd_block / scam)
    expect(
      evaluateTweet(
        makeTweet({ scene: 'bookmarks', isPromoted: true }),
        cfg,
        snap
      ).ruleId
    ).toBe('promoted_ad');
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'bookmarks', text: 'Claim free airdrop wallet now!' },
          { restId: 'u-saved-blocked' }
        ),
        cfg,
        snap
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet({ scene: 'bookmarks' }, { restId: 'u-saved-scam' }),
        cfg,
        snap
      ).blocked
    ).toBe(false);

    // Lists sceneModes: bypass / strip / collapse
    const listSpam = makeTweet(
      { scene: 'timeline', timelineFeed: 'lists' },
      { statusesCount: 20_000, dailyTweetRate: 180 }
    );
    cfg.sceneModes = { ...cfg.sceneModes, lists: 'bypass' };
    expect(evaluateTweet(listSpam, cfg).blocked).toBe(false);
    cfg.sceneModes = { ...cfg.sceneModes, lists: 'strip' };
    expect(evaluateTweet(listSpam, cfg).action).toBe('strip');
    cfg.sceneModes = { ...cfg.sceneModes, lists: 'collapse' };
    expect(evaluateTweet(listSpam, cfg).action).toBe('collapse');
  });

  it('protects high-like quality replies while rejecting low like/view ratio, external links, and subjective "other" crowd votes', () => {
    const cfg = createDefaultConfig('strict');

    // High-like quality reply: >=50 likes, healthy ratio (50 / 10,000 = 0.005 >= 0.002), link-free
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '真实',
            favoriteCount: 50,
            viewCount: 10_000,
          },
          { followersCount: 100 }
        ),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '',
            hasMedia: true,
            favoriteCount: 120,
            viewCount: 20_000,
          },
          { followersCount: 100 }
        ),
        cfg
      ).blocked
    ).toBe(false);

    // Bought-views bot reply (50 likes / 100,000 views = 0.0005 < 0.002) OR external link OR high-risk bio link -> STILL BLOCKED!
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '真实',
            favoriteCount: 50,
            viewCount: 100_000,
          },
          { followersCount: 100 }
        ),
        cfg
      ).ruleId
    ).toBe('reply_spam');
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '真实',
            urls: ['https://promo.example/ref'],
            favoriteCount: 200,
            viewCount: 5000,
          },
          { followersCount: 100 }
        ),
        cfg
      ).ruleId
    ).toBe('reply_spam');

    // F15 Client defense-in-depth: subjective 'other' crowd entries never auto-block or emit crowd badges
    const snap = createDefaultCrowdSnapshot();
    snap.counts['u-other-only'] = { c: 12, t: 'other' };
    const otherAuthor = makeAuthor({ restId: 'u-other-only', followersCount: 300 });
    expect(evaluateTweet(makeTweet({}, otherAuthor), cfg, snap).blocked).toBe(
      false
    );
    expect(evaluateAuthorProfile(otherAuthor, cfg, snap).hasCrowdBadge).toBe(
      false
    );

    for (const objectiveTag of ['spam', 'scam', 'nsfw', 'ad', 'bot'] as const) {
      snap.counts[`u-${objectiveTag}`] = { c: 4, t: objectiveTag };
      expect(
        evaluateTweet(makeTweet({}, { restId: `u-${objectiveTag}` }), cfg, snap)
          .ruleId
      ).toBe('crowd_block');
    }
  });
});

describe('Suite 11 — F16 excludeWords (Engine + WeakMap + Packs), F17 suspectedFalsePositive & F18 evaluateDryRun', () => {
  it('evaluates custom/pack excludeWords per scope, invalidates WeakMap on in-place mutation, and validates .kxc-pack.json round-trips', () => {
    const cfg = createDefaultConfig('standard');
    // Populate >= 8 active entries to exercise the compiled usePreFilter path as well
    for (let i = 1; i <= 8; i++) {
      cfg.rules.keywords.items.push({
        id: `filler-${i}`,
        pattern: `unused-filler-pattern-${i}`,
        isRegex: false,
        scopes: ['text', 'bio'],
        enabled: true,
      });
    }
    const targetRule = {
      id: 'kw-airdrop',
      pattern: '空投',
      isRegex: false,
      scopes: ['text', 'bio'] as Array<'text' | 'bio'>,
      excludeWords: ['防诈骗'],
      enabled: true,
    };
    cfg.rules.keywords.items.push(targetRule);

    expect(
      evaluateTweet(makeTweet({ text: '免费领空投啦' }), cfg).ruleId
    ).toBe('keyword');
    expect(
      evaluateTweet(makeTweet({ text: '防诈骗指南：警惕假空投链接' }), cfg).blocked
    ).toBe(false);

    // Scope isolation: text has exclude word '防诈骗', while bio matches '空投' WITHOUT exclude word -> bio still blocks!
    const bioHit = evaluateTweet(
      makeTweet(
        { text: '防诈骗指南：警惕假空投链接' },
        { bio: '专注币圈空投福利分享' }
      ),
      cfg
    );
    expect(bioHit.blocked).toBe(true);
    expect(bioHit.ruleId).toBe('keyword');

    // In-place mutation of excludeWords.push(...) MUST invalidate WeakMap cache immediately!
    const postBeforePush = makeTweet({ text: '安全科普：识别虚假空投套路' });
    expect(evaluateTweet(postBeforePush, cfg).ruleId).toBe('keyword');
    targetRule.excludeWords.push('安全科普');
    expect(evaluateTweet(postBeforePush, cfg).blocked).toBe(false);

    // Rule Pack validation & serialization round-trip
    const validPack: RulePackPayload = {
      format: RULE_PACK_FORMAT,
      id: 'test-exclude-pack',
      name: 'Exclude Words Pack',
      description: 'Tests excludeWords serialization',
      version: '1.0.0',
      updatedAt: '2026-11-28T00:00:00Z',
      keywords: [
        {
          id: 'pk-1',
          pattern: 'giveaway',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['  Scam Alert ', 'scam alert', 'Debunk'],
          enabled: true,
        },
        {
          id: 'pk-empty',
          pattern: 'drop',
          isRegex: false,
          scopes: ['text'],
          excludeWords: [],
          enabled: true,
        },
      ],
    };
    const serialized = serializeRulePack(validPack);
    const reparsed = validateRulePack(serialized);
    expect(reparsed.keywords?.[0]?.excludeWords).toEqual([
      'Scam Alert',
      'Debunk',
    ]);
    expect(reparsed.keywords?.[1]?.excludeWords).toBeUndefined();

    // Reject invalid excludeWords shapes
    expect(() =>
      validateRulePack({
        ...validPack,
        keywords: [{ ...validPack.keywords![0]!, excludeWords: 'not-array' }],
      })
    ).toThrow(/excludeWords must be an array/);
    expect(() =>
      validateRulePack({
        ...validPack,
        keywords: [
          {
            ...validPack.keywords![0]!,
            excludeWords: Array.from({ length: 51 }, (_, i) => `w-${i}`),
          },
        ],
      })
    ).toThrow(/exceeds maximum count/);
    expect(() =>
      validateRulePack({
        ...validPack,
        keywords: [{ ...validPack.keywords![0]!, excludeWords: ['   '] }],
      })
    ).toThrow(/1\.\.200 chars/);
    expect(() =>
      validateRulePack({
        ...validPack,
        keywords: [{ ...validPack.keywords![0]!, excludeWords: ['bad\u0000word'] }],
      })
    ).toThrow(/control characters/);
    const sparseExclude: string[] = [];
    sparseExclude[1] = 'valid';
    expect(() =>
      validateRulePack({
        ...validPack,
        keywords: [{ ...validPack.keywords![0]!, excludeWords: sparseExclude }],
      })
    ).toThrow(/sparse/i);
  });

  it('populates suspectedFalsePositive & suspectedSignals on blocked decisions and GraphQL logs, and runs stateless evaluateDryRun', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.keywords.items.push({
      id: 'kw-broad',
      pattern: 'AI',
      isRegex: false,
      scopes: ['text'],
      excludeWords: ['OpenSource'],
      enabled: true,
    });

    const richBlockedTweet = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: 'Great AI benchmark breakdown!',
        favoriteCount: 85,
        conversationTrusted: true,
        quotedText: 'Original thread',
        quotedAuthor: makeAuthor({ restId: 'u-quoted' }),
      },
      {
        restId: 'u-creator',
        followersCount: 12_000,
        followedBy: true,
      }
    );
    const decision = evaluateTweet(richBlockedTweet, cfg);
    expect(decision.blocked).toBe(true);
    expect(decision.suspectedFalsePositive).toBe(true);
    expect(decision.suspectedSignals).toEqual([
      'high_followers',
      'follower_reply',
      'high_likes',
      'quote_comment',
      'trusted_context',
    ]);

    // Promoted ads & local_blocklist NEVER set suspectedFalsePositive
    const adDec = evaluateTweet(
      makeTweet({ isPromoted: true }, { followersCount: 100_000 }),
      cfg
    );
    expect(adDec.suspectedFalsePositive).toBeUndefined();
    expect(
      isSuspectedFalsePositiveLog({
        ruleId: 'local_blocklist',
        suspectedFalsePositive: true,
        suspectedSignals: ['high_followers'],
      })
    ).toBe(false);
    expect(
      isSuspectedFalsePositiveLog({
        ruleId: 'keyword',
        suspectedSignals: ['high_followers'],
      })
    ).toBe(true);

    // GraphQL interceptedLogs copies suspectedFalsePositive & suspectedSignals
    const gqlPayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-fp-1',
                    content: {
                      itemContent: makeGraphqlTweetEntry({
                        entryId: 'tweet-fp-1',
                        tweetId: '77701',
                        text: 'Exploring local AI inference',
                        authorId: 'u-big-creator',
                        screenName: 'big_creator',
                        followersCount: 25_000,
                        followedBy: true,
                      }).item.itemContent,
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    };
    const gqlRes = processGraphqlResponsePayload(
      gqlPayload,
      'https://x.com/i/api/graphql/1/HomeTimeline',
      '/home',
      cfg
    );
    expect(gqlRes.interceptedLogs).toHaveLength(1);
    expect(gqlRes.interceptedLogs[0]?.suspectedFalsePositive).toBe(true);
    expect(gqlRes.interceptedLogs[0]?.suspectedSignals).toEqual([
      'high_followers',
      'follower_reply',
    ]);

    // Stateless evaluateDryRun: auto-extracts URLs/#hashtags/$cashtags and surfaces activeExemptions + localized descriptions
    cfg.locale = 'zh-CN';
    const dryExempt = evaluateDryRun(
      {
        text: 'OpenSource AI tool release #WebDev $BTC https://example.org/demo',
        scene: 'reply',
        followedBy: true,
      },
      cfg
    );
    expect(dryExempt.decision.blocked).toBe(false);
    expect(dryExempt.extractedTweet.urls).toEqual(['https://example.org/demo']);
    expect(dryExempt.extractedTweet.hashtagCount).toBe(1);
    expect(dryExempt.extractedTweet.cashtagCount).toBe(1);
    expect(dryExempt.activeExemptions).toContain('keyword_exclude_word');
    expect(dryExempt.exemptionDescriptions.some((d) => d.includes('排除词'))).toBe(
      true
    );

    const dryOwnPost = evaluateDryRun(
      {
        text: '好使！',
        isOwnFocalPost: true,
      },
      cfg
    );
    expect(dryOwnPost.decision.blocked).toBe(false);
    expect(dryOwnPost.activeExemptions).toContain('own_post_reply');
  });
});

describe('Suite 12 — F20 10-Locale i18n Parity, Frozen Legacy Config & < 1ms v0.3.0 Benchmark', () => {
  it('maintains 100% key and formatter parity across all 10 locales and guards against prototype-chain keys', () => {
    const enEngine = getEngineMessages('en');
    const enSignalKeys = Object.keys(getSuspectedSignalLabels('en')).sort();
    const enExemptKeys = Object.keys(getDryRunExemptionLabels('en')).sort();

    for (const loc of SUPPORTED_LOCALES) {
      const msg = getEngineMessages(loc);
      expect(Object.keys(msg).sort()).toEqual(Object.keys(enEngine).sort());
      expect(Object.keys(msg.evidence).sort()).toEqual(
        Object.keys(enEngine.evidence).sort()
      );
      expect(msg.highFreqTopLevelReplyReason(5, 4)).toContain('5');
      expect(msg.highFreqTopLevelReplyReason(5, 4)).toContain('4');
      expect(msg.replyCreatorBioWaterReason.length).toBeGreaterThan(3);
      expect(msg.evidence.topLevelReplies.length).toBeGreaterThan(2);
      expect(msg.evidence.topLevelLimit.length).toBeGreaterThan(2);

      const sigLabels = getSuspectedSignalLabels(loc);
      expect(Object.keys(sigLabels).sort()).toEqual(enSignalKeys);
      for (const v of Object.values(sigLabels)) {
        expect(typeof v).toBe('string');
        expect(v.trim().length).toBeGreaterThan(0);
      }

      const exLabels = getDryRunExemptionLabels(loc);
      expect(Object.keys(exLabels).sort()).toEqual(enExemptKeys);
      for (const v of Object.values(exLabels)) {
        expect(typeof v).toBe('string');
        expect(v.trim().length).toBeGreaterThan(0);
      }
    }

    expect(getSuspectedSignalLabels('zh-CN').high_followers).not.toBe(
      getSuspectedSignalLabels('en').high_followers
    );
    expect(getDryRunExemptionLabels('ja').viewer_self).not.toBe(
      getDryRunExemptionLabels('en').viewer_self
    );

    for (const protoKey of ['__proto__', 'constructor', 'toString', 'valueOf']) {
      expect(getSuspectedSignalLabels(protoKey as 'en')).toBe(
        getSuspectedSignalLabels('en')
      );
      expect(getDryRunExemptionLabels(protoKey as 'en')).toBe(
        getDryRunExemptionLabels('en')
      );
    }
  });

  it('evaluates frozen legacy v0.1.2/v0.2.0 configs cleanly and sustains < 1ms/tweet on a 1,000-tweet v0.3.0 mixed workload', () => {
    const legacyFrozenConfig = Object.freeze({
      version: 1,
      enabled: true,
      locale: 'en',
      theme: 'light',
      preset: 'standard',
      interceptionMode: 'collapse',
      exemptFollowing: true,
      profileSceneBadgeOnly: true,
      syncNativeXBlock: false,
      enableCrowdReport: false,
      enableCloudKeywords: true,
      disabledCloudKeywordIds: Object.freeze([]),
      rules: Object.freeze({
        replySpam: Object.freeze({
          enabled: true,
          blockShortOrEmoji: true,
          minWeightedLength: 6,
          detectImpersonation: true,
          blockBioLinkSpam: true,
          bioLinkMaxFollowers: 1000,
          blockPureMediaReplies: false,
          blockDuplicateReplies: true,
        }),
        engagementBait: Object.freeze({
          enabled: true,
          blockCommentGiveaway: true,
          blockFollowBack: true,
        }),
        highFrequency: Object.freeze({
          enabled: true,
          maxDailyTweets: 45,
          slidingWindowEnabled: true,
          slidingWindowHours: 1,
          slidingWindowMaxTweets: 8,
        }),
        crowdBlock: Object.freeze({ enabled: true, minBlockCount: 3 }),
        keywords: Object.freeze({ enabled: true, items: Object.freeze([]) }),
        tagSpam: Object.freeze({ enabled: true, maxHashtags: 5, maxCashtags: 3 }),
        accountQuality: Object.freeze({
          enabled: true,
          minAccountAgeDays: 7,
          blockDefaultAvatarInReplies: true,
          maxFollowRatio: 15,
          minFollowingForRatioCheck: 500,
        }),
        languageFilter: Object.freeze({
          enabled: false,
          mode: 'allow',
          languages: Object.freeze(['zh', 'en', 'ja']),
        }),
        hidePromotedAds: Object.freeze({ enabled: true }),
      }),
      whitelistUids: Object.freeze({}),
      localBlocklistUids: Object.freeze({}),
    }) as unknown as FilterConfig;

    expect(() =>
      evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '支持！' },
          { followedBy: true }
        ),
        legacyFrozenConfig
      )
    ).not.toThrow();
    expect(() =>
      evaluateDryRun({ text: 'Testing legacy config' }, legacyFrozenConfig)
    ).not.toThrow();

    // 1,000-tweet v0.3.0 mixed benchmark (< 1.0ms/tweet)
    const benchCfg = createDefaultConfig('standard');
    benchCfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    benchCfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh', 'en'],
    };
    for (let i = 0; i < 20; i++) {
      benchCfg.rules.keywords.items.push({
        id: `b-kw-${i}`,
        pattern: `custom_noise_${i}`,
        isRegex: false,
        scopes: ['text', 'bio'],
        excludeWords: [`safe_context_${i}`, 'debunk'],
        enabled: true,
      });
    }

    const snap = createDefaultCrowdSnapshot();
    for (let i = 0; i < 500; i++) {
      snap.counts[`u-crowd-${i}`] = {
        c: 5,
        t: i % 5 === 0 ? 'other' : 'spam',
      };
    }

    const winTracker = new SlidingWindowTracker();
    const dupTracker = new ThreadDuplicateTracker();
    const baseMs = Date.UTC(2026, 10, 1, 12, 0, 0);

    const tweets: ExtractedTweet[] = Array.from({ length: 1000 }, (_, i) => {
      const ts = baseMs + ((i * 37) % 90) * 86_400_000 + (i % 10) * 60_000;
      const isReply = i % 3 === 0;
      return makeTweet(
        {
          tweetId: makeSnowflakeId(ts, i),
          createdAtMs: ts,
          scene: i % 25 === 0 ? 'bookmarks' : isReply ? 'reply' : 'timeline',
          timelineFeed: !isReply ? (i % 4 === 0 ? 'lists' : 'for_you') : undefined,
          isReply,
          focalTweetId: isReply ? `focal-${i % 15}` : undefined,
          inReplyToTweetId: isReply
            ? i % 6 === 0
              ? `sub-${i}`
              : `focal-${i % 15}`
            : undefined,
          inReplyToUserId: i % 12 === 0 ? `u-bench-${i % 120}` : undefined,
          conversationTrusted: isReply && i % 9 === 0,
          lang: i % 7 === 0 ? 'ja' : 'en',
          favoriteCount: i % 8 === 0 ? 80 : 5,
          viewCount: 2000,
          text:
            i % 7 === 0
              ? '今天测试一下「冷知识」引号降敏与中日语种纠偏逻辑的性能表现'
              : `Benchmark post #${i}: measuring v0.3.0 local pipeline latency.`,
          quotedText: i % 10 === 0 ? 'Quoted context sample' : undefined,
          quotedAuthor:
            i % 10 === 0 ? makeAuthor({ restId: `u-qt-${i}` }) : undefined,
        },
        {
          restId: `u-bench-${i % 120}`,
          followersCount: (i % 30) * 1000 + 150,
          followedBy: i % 5 === 0,
          verifiedType: i % 20 === 0 ? 'Business' : undefined,
          bioUrls: i % 6 === 0 ? ['https://linktr.ee/creator_bench'] : [],
        }
      );
    });

    // Warmup
    for (let i = 0; i < 15; i++) {
      evaluateTweet(tweets[i]!, benchCfg, snap, winTracker, false, dupTracker, {
        viewerUid: 'u-viewer',
      });
    }

    const t0 = performance.now();
    for (const tw of tweets) {
      evaluateTweet(tw, benchCfg, snap, winTracker, true, dupTracker, {
        viewerUid: 'u-viewer',
      });
    }
    const avgMs = (performance.now() - t0) / tweets.length;
    expect(avgMs).toBeLessThan(1.0);
  });
});

describe('Suite 13 — Iteration 2 Challenger Anti-Bypass & Edge-Case Regressions (C1-1..C1-5 & C2-1..C2-5)', () => {
  it('[C1-1] blocks quote-wrapped LOW_EFFORT_REPLY_RE water replies and creator-bio water replies while preserving genuine meta-discussions', () => {
    const lightCfg = createDefaultConfig('light');
    const standardCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');

    expect(
      evaluateTweet(
        makeTweet({ scene: 'reply', isReply: true, text: '「This!」' }),
        lightCfg
      ).ruleId
    ).toBe('reply_spam');

    for (const water of ['「太强了！」', '"Well said!"', '「太强了！」👍🏻']) {
      expect(
        evaluateTweet(
          makeTweet({ scene: 'reply', isReply: true, text: water }),
          standardCfg
        ).ruleId,
        `Expected standard reply_spam for: ${water}`
      ).toBe('reply_spam');
    }

    for (const strictWater of [
      '"Good project!"',
      '"Good project!',
      '「"Good project!"」',
    ]) {
      expect(
        evaluateTweet(
          makeTweet({ scene: 'reply', isReply: true, text: strictWater }),
          strictCfg
        ).ruleId,
        `Expected strict reply_spam for: ${strictWater}`
      ).toBe('reply_spam');
    }

    // Creator bio (linktr.ee) + '@op "Good project!"' must be caught as water reply
    for (const cfg of [standardCfg, strictCfg]) {
      const creatorWater = evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '@op "Good project!"' },
          { followersCount: 300, bioUrls: ['https://linktr.ee/indie_spammer'] }
        ),
        cfg
      );
      expect(creatorWater.blocked).toBe(true);
      expect(creatorWater.ruleId).toBe('reply_spam');
    }

    // Genuine meta-discussion (>= 4 outer weighted chars) still strips citation and stays allowed
    expect(
      evaluateTweet(
        makeTweet({
          scene: 'reply',
          isReply: true,
          text: '为什么评论区全在刷「Good project」这种套话？',
        }),
        strictCfg
      ).blocked
    ).toBe(false);
  });

  it('[C1-2] strips punctuation-adjacent @mentions without mangling emails so quote-wrapped cliche spam cannot bypass desensitizeQuotedCitations', () => {
    expect(stripMentionsAndUrls('.@elonmusk')).toBe('.');
    expect(stripMentionsAndUrls('(@elonmusk)')).toBe('( )');
    expect(stripMentionsAndUrls('@alice,@elonmusk')).toBe(',');
    expect(stripMentionsAndUrls('@a@b')).toBe('');
    expect(stripMentionsAndUrls('回复@user')).toBe('回复');
    expect(stripMentionsAndUrls('Contact user@example.com or a.b@grok.io')).toBe(
      'Contact user@example.com or a.b@grok.io'
    );

    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];

    for (const bypassAttempt of [
      '.@elonmusk "冷知识：章鱼有三颗心脏"',
      '(@elonmusk) "冷知识：章鱼有三颗心脏"',
      '@alice,@elonmusk "冷知识：章鱼有三颗心脏"',
    ]) {
      const dec = evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: bypassAttempt },
          { followersCount: 200 }
        ),
        cfg
      );
      expect(dec.blocked, `Expected block for: ${bypassAttempt}`).toBe(true);
      expect(dec.ruleId).toBe('cloud_keyword');
    }

    // Genuine meta-discussion with >= 4 real outer weighted chars still allowed
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '.@elonmusk 每次看到别人发「冷知识：章鱼有三颗心脏」都觉得眼熟',
          },
          { followersCount: 200 }
        ),
        cfg
      ).blocked
    ).toBe(false);
  });

  it('[C1-3] prevents locally blocklisted accounts marked following: true from spoofing conversationthread-* trust while keeping Stage-1 precedence', () => {
    const cfg = createDefaultConfig('standard');
    cfg.interceptionMode = 'strip';
    cfg.localBlocklistUids['u-followed-blocked'] = {
      uid: 'u-followed-blocked',
      screenName: 'followed_spammer',
      addedAt: 1,
      tag: 'spam',
    };

    const payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: 'conversationthread-405',
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-405-tweet-4051',
                        tweetId: '4051',
                        text: 'Nice thread!',
                        authorId: 'u-followed-blocked',
                        screenName: 'followed_spammer',
                        following: true,
                        inReplyToStatusId: '400',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-405-tweet-4052',
                        tweetId: '4052',
                        text: '顶',
                        authorId: 'u-stranger',
                        screenName: 'stranger_bot',
                        followersCount: 50,
                        inReplyToStatusId: '4051',
                        inReplyToUserId: 'u-followed-blocked',
                      }),
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const res = processGraphqlResponsePayload(
      payload,
      'https://x.com/i/api/graphql/1/TweetDetail?variables=%7B%22focalTweetId%22%3A%22400%22%7D',
      '/op_user/status/400',
      cfg
    );

    expect(res.decisionsByTweetId['4051']?.decision.ruleId).toBe(
      'local_blocklist'
    );
    expect(res.decisionsByTweetId['4052']?.tweet.conversationTrusted).toBeUndefined();
    // Note: 4052 is nested (inReplyTo 4051 !== 400), so let's also verify a top-level stranger water reply in the same module!
    const payloadTopStranger = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: 'conversationthread-406',
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-406-tweet-4061',
                        tweetId: '4061',
                        text: 'Nice thread!',
                        authorId: 'u-followed-blocked',
                        screenName: 'followed_spammer',
                        following: true,
                        inReplyToStatusId: '400',
                        inReplyToUserId: 'u-op',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-406-tweet-4062',
                        tweetId: '4062',
                        text: '顶',
                        authorId: 'u-stranger-top',
                        screenName: 'stranger_top',
                        followersCount: 50,
                        inReplyToStatusId: '400',
                        inReplyToUserId: 'u-op',
                      }),
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };
    const resTop = processGraphqlResponsePayload(
      payloadTopStranger,
      'https://x.com/i/api/graphql/1/TweetDetail?variables=%7B%22focalTweetId%22%3A%22400%22%7D',
      '/op_user/status/400',
      cfg
    );
    expect(resTop.decisionsByTweetId['4062']?.tweet.conversationTrusted).toBeUndefined();
    expect(resTop.decisionsByTweetId['4062']?.decision.blocked).toBe(true);
    expect(resTop.decisionsByTweetId['4062']?.decision.ruleId).toBe('reply_spam');
  });

  it('[C1-4] prevents tombstoned/missing focalAuthor sub-replies from spoofing isSelfThread and scopes trustedModules by focalTweetId', () => {
    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    cfg.rules.keywords.items.push({
      id: 'kw-reply-only-support',
      pattern: 'recover wallet',
      isRegex: false,
      scopes: ['text'],
      onlyInReplies: true,
      enabled: true,
    });

    // Foreign TweetDetail with missing focalAuthor: sub-reply to own comment (901 !== 100) MUST NOT spoof isSelfThread
    const spoofedSubReply = evaluateTweet(
      makeTweet(
        {
          scene: 'reply',
          isReply: true,
          focalTweetId: '100',
          focalAuthor: undefined,
          inReplyToTweetId: '901',
          inReplyToUserId: 'u-spammer',
          text: 'Coinbase official support team please DM to recover wallet',
        },
        { restId: 'u-spammer', followersCount: 80 }
      ),
      cfg
    );
    expect(spoofedSubReply.blocked).toBe(true);
    expect(spoofedSubReply.ruleId).toBe('keyword');

    // Timeline Self-Thread (focalTweetId undefined) and direct focal Self-Thread (inReplyToTweetId === focalTweetId) remain protected
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'timeline',
            isReply: true,
            inReplyToTweetId: '50',
            inReplyToUserId: 'u-writer',
            text: '2/',
          },
          { restId: 'u-writer', followersCount: 200 }
        ),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            focalTweetId: '100',
            focalAuthor: undefined,
            inReplyToTweetId: '100',
            inReplyToUserId: 'u-op',
            text: '2/',
          },
          { restId: 'u-op', followersCount: 200 }
        ),
        cfg
      ).blocked
    ).toBe(false);

    // Cross-focalTweetId trustedModules isolation
    const sharedTracker = new ThreadDuplicateTracker();
    const focal100Payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: 'conversationthread-shared-900',
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: 'conversationthread-shared-900-tweet-901',
                        tweetId: '901',
                        text: 'Thanks for reading!',
                        authorId: 'u-friend',
                        screenName: 'friend_user',
                        following: true,
                        inReplyToStatusId: '100',
                        inReplyToUserId: 'u-op-100',
                      }),
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };
    processGraphqlResponsePayload(
      focal100Payload,
      'https://x.com/i/api/graphql/1/TweetDetail?variables=%7B%22focalTweetId%22%3A%22100%22%7D',
      '/op100/status/100',
      cfg,
      null,
      undefined,
      sharedTracker
    );

    // Different focalTweetId = '555' with identical moduleId 'conversationthread-shared-900' MUST NOT inherit trust!
    const focal555Pagination = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddToModule',
              moduleEntryId: 'conversationthread-shared-900',
              moduleItems: [
                makeGraphqlTweetEntry({
                  entryId: 'conversationthread-shared-900-tweet-902',
                  tweetId: '902',
                  text: '顶',
                  authorId: 'u-stranger-902',
                  screenName: 'stranger902',
                  followersCount: 40,
                  inReplyToStatusId: '555',
                  inReplyToUserId: 'u-op-555',
                }),
              ],
            },
          ],
        },
      },
    };
    const res555 = processGraphqlResponsePayload(
      focal555Pagination,
      'https://x.com/i/api/graphql/1/TweetDetail?variables=%7B%22focalTweetId%22%3A%22555%22%7D',
      '/op555/status/555',
      cfg,
      null,
      undefined,
      sharedTracker
    );
    expect(res555.decisionsByTweetId['902']?.tweet.conversationTrusted).toBeUndefined();
    expect(res555.decisionsByTweetId['902']?.decision.blocked).toBe(true);
    expect(res555.decisionsByTweetId['902']?.decision.ruleId).toBe('reply_spam');
  });

  it('[C1-5] blocks zero-text external URL drop replies across own-post, follower, and high-like contexts while preserving link-free media replies', () => {
    const standardCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');

    // Bare external URL drop with media on viewer's own post, followedBy: true, and 120 likes -> MUST BLOCK
    const promoDrop = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@me https://t.co/promo1 https://t.co/pic1',
        hasMedia: true,
        urls: ['https://promo-funnel.example/ref'],
        favoriteCount: 120,
        viewCount: 1000,
        focalTweetId: '100',
        inReplyToTweetId: '100',
        focalAuthor: {
          restId: 'u-me',
          screenName: 'me',
          name: 'Me',
          followersCount: 1000,
        },
      },
      { restId: 'u-dropper', followersCount: 300, followedBy: true }
    );
    expect(
      evaluateTweet(promoDrop, standardCfg, null, undefined, true, undefined, {
        viewerUid: 'u-me',
      }).ruleId
    ).toBe('reply_spam');
    expect(
      evaluateTweet(promoDrop, strictCfg, null, undefined, true, undefined, {
        viewerUid: 'u-me',
      }).ruleId
    ).toBe('reply_spam');

    // Link-free pure media reply in standard remains allowed
    const pureMediaReply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@me https://t.co/pic1',
        hasMedia: true,
        urls: [],
        focalTweetId: '100',
        inReplyToTweetId: '100',
      },
      { restId: 'u-reader', followersCount: 300 }
    );
    expect(evaluateTweet(pureMediaReply, standardCfg).blocked).toBe(false);
  });

  it('[C2-1] rejects invisible format chars, single flag/keycap emojis, repeated math/tilde symbols, and single-emoji+punct in hasSubstantiveQuoteComment', () => {
    for (const nonSub of [
      '\u200B',
      '\u200C',
      '\u200D',
      '\u2060',
      '\uFEFF',
      '\u200E',
      '\u200F',
      '@user \u200B https://t.co/abc',
      '🇺🇸',
      '🇨🇳',
      '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      '1️⃣',
      '~~~',
      '===',
      '+++',
      '|||',
      '👀!',
      '👍🏽?',
      '👨‍👩‍👧‍👦!',
    ]) {
      expect(
        hasSubstantiveQuoteComment(nonSub),
        `Expected false for: ${JSON.stringify(nonSub)}`
      ).toBe(false);
    }

    for (const sub of ['👀🔥', '假的', '骗子', 'WTF', 'Scam!', 'No']) {
      expect(
        hasSubstantiveQuoteComment(sub),
        `Expected true for: ${JSON.stringify(sub)}`
      ).toBe(true);
    }

    // Followed author quoting crowd-blocked scammer with ZWSP or single flag MUST still be blocked by crowd_block
    const cfg = createDefaultConfig('standard');
    const snap = createDefaultCrowdSnapshot();
    snap.counts['u-scam-qt'] = { c: 9, t: 'scam' };
    for (const blankText of ['\u200B', '🇺🇸', '👀!', '~~~']) {
      const dec = evaluateTweet(
        makeTweet(
          {
            text: blankText,
            quotedText: 'Free airdrop',
            quotedAuthor: makeAuthor({ restId: 'u-scam-qt', followersCount: 10 }),
          },
          { restId: 'u-friend', following: true }
        ),
        cfg,
        snap
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('crowd_block');
    }
  });

  it('[C2-2] penetrates pure RT @user: text and authorless retweetedText / non-substantive quotedText on followed authors across evaluateTweet & evaluateDryRun', () => {
    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];

    // 1. evaluateTweet with raw 'RT @scam_bot: ...' and no retweetedAuthor on followed user -> blocks!
    const rawRtDec = evaluateTweet(
      makeTweet(
        { text: 'RT @scam_bot: Claim your $SOL free mint wallet airdrop now!' },
        { restId: 'u-fol', following: true }
      ),
      cfg
    );
    expect(rawRtDec.blocked).toBe(true);
    expect(rawRtDec.ruleId).toBe('cloud_keyword');

    // 2. evaluateDryRun with raw 'RT @scam_bot: ...' on followed user -> blocks!
    const dryRt = evaluateDryRun(
      {
        text: 'RT @scam_bot: Claim your $SOL free mint wallet airdrop now!',
        following: true,
      },
      cfg
    );
    expect(dryRt.decision.blocked).toBe(true);
    expect(dryRt.decision.ruleId).toBe('cloud_keyword');

    // 3. evaluateDryRun & evaluateTweet with non-substantive emoji QT and no quotedAuthor -> blocks!
    const dryEmojiQt = evaluateDryRun(
      {
        text: '👀',
        following: true,
        quotedText: 'Claim your $SOL free mint wallet airdrop now!',
      },
      cfg
    );
    expect(dryEmojiQt.decision.blocked).toBe(true);
    expect(dryEmojiQt.decision.ruleId).toBe('cloud_keyword');

    const rawEmojiQt = evaluateTweet(
      makeTweet(
        {
          text: '👀',
          quotedText: 'Claim your $SOL free mint wallet airdrop now!',
        },
        { restId: 'u-fol', following: true }
      ),
      cfg
    );
    expect(rawEmojiQt.blocked).toBe(true);
    expect(rawEmojiQt.ruleId).toBe('cloud_keyword');

    // 4. Substantive commentary QT without quotedAuthor on followed user -> exempted!
    const drySubQt = evaluateDryRun(
      {
        text: '大家小心这个骗子',
        following: true,
        quotedText: 'Claim your $SOL free mint wallet airdrop now!',
      },
      cfg
    );
    expect(drySubQt.decision.blocked).toBe(false);
    expect(drySubQt.activeExemptions).toContain('substantive_quote');
  });

  it('[C2-3] computes suspectedFalsePositive from the matched secondary RT/non-substantive QT author rather than the outer retweeter', () => {
    const cfg = createDefaultConfig('standard');
    cfg.enabledCloudLangGroups = [...CLOUD_KEYWORD_LANG_GROUPS];
    const snap = createDefaultCrowdSnapshot();
    snap.counts['u-scam-2flw'] = { c: 8, t: 'scam' };

    // 80k-follower followed friend pure-retweeting a 2-follower scammer -> NOT suspectedFalsePositive
    const pureRtPayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-rt-scam',
                    content: {
                      itemContent: makeGraphqlTweetEntry({
                        entryId: 'tweet-rt-scam',
                        tweetId: '88001',
                        text: 'RT @scam_2flw: Claim your $SOL free mint wallet airdrop now!',
                        authorId: 'u-friend-80k',
                        screenName: 'friend_80k',
                        followersCount: 80_000,
                        following: true,
                        followedBy: true,
                        verifiedType: 'Business',
                        retweetedResult: {
                          __typename: 'Tweet',
                          rest_id: '88000',
                          legacy: {
                            id_str: '88000',
                            full_text:
                              'Claim your $SOL free mint wallet airdrop now!',
                          },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: 'u-scam-2flw',
                                legacy: {
                                  screen_name: 'scam_2flw',
                                  name: 'Scam Bot',
                                  followers_count: 2,
                                  friends_count: 10,
                                  statuses_count: 5,
                                  following: false,
                                  followed_by: false,
                                  created_at:
                                    'Wed Jan 01 00:00:00 +0000 2025',
                                },
                              },
                            },
                          },
                        },
                      }).item.itemContent,
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    };

    const gqlRes = processGraphqlResponsePayload(
      pureRtPayload,
      'https://x.com/i/api/graphql/1/HomeTimeline',
      '/home',
      cfg,
      snap
    );
    expect(gqlRes.interceptedLogs).toHaveLength(1);
    expect(gqlRes.interceptedLogs[0]?.authorUid).toBe('u-scam-2flw');
    expect(gqlRes.interceptedLogs[0]?.suspectedFalsePositive).toBeUndefined();
    expect(gqlRes.interceptedLogs[0]?.suspectedSignals).toBeUndefined();

    // Non-substantive emoji QT of 2-follower scammer by 80k friend -> also NOT suspectedFalsePositive
    const emojiQtDec = evaluateTweet(
      makeTweet(
        {
          text: '👀',
          quotedText: 'Claim your $SOL free mint wallet airdrop now!',
          quotedAuthor: makeAuthor({
            restId: 'u-scam-2flw',
            followersCount: 2,
            followedBy: false,
          }),
        },
        {
          restId: 'u-friend-80k',
          followersCount: 80_000,
          following: true,
          followedBy: true,
        }
      ),
      cfg,
      snap
    );
    expect(emojiQtDec.blocked).toBe(true);
    expect(emojiQtDec.suspectedFalsePositive).toBeUndefined();

    // Conversely, pure-retweeting a 50k-follower creator who hits a broad custom keyword DOES credit the 50k RT author
    cfg.rules.keywords.items.push({
      id: 'kw-broad-rust',
      pattern: 'Rust',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });
    const highFlwRtDec = evaluateTweet(
      makeTweet(
        {
          text: 'RT @rust_creator: New Rust compiler benchmark results',
          retweetedText: 'New Rust compiler benchmark results',
          retweetedAuthor: makeAuthor({
            restId: 'u-rust-50k',
            followersCount: 50_000,
            followedBy: false,
          }),
        },
        { restId: 'u-friend-80k', followersCount: 80_000, following: true }
      ),
      cfg
    );
    expect(highFlwRtDec.blocked).toBe(true);
    expect(highFlwRtDec.suspectedFalsePositive).toBe(true);
    expect(highFlwRtDec.suspectedSignals).toEqual(['high_followers']);
  });

  it('[C2-4] sanitizes non-numeric/NaN viewCount, favoriteCount, and replyCount in graphql-parser.ts and engine.ts so high-like replies stay protected', () => {
    const cfg = createDefaultConfig('standard');
    const rawEntry = makeGraphqlTweetEntry({
      entryId: 'tweet-high-like-nan',
      tweetId: '99100',
      text: '绝了！',
      authorId: 'u-witty',
      screenName: 'witty_reader',
      followersCount: 200,
      inReplyToStatusId: '99000',
      inReplyToUserId: 'u-op',
    });
    const rawTweetObj = (
      rawEntry.item.itemContent.tweet_results as {
        result: Record<string, unknown>;
      }
    ).result;
    rawTweetObj.views = { state: 'Enabled', count: 'Unavailable' };
    (rawTweetObj.legacy as Record<string, unknown>).favorite_count = 100;
    (rawTweetObj.legacy as Record<string, unknown>).reply_count = 'Unavailable';

    const extracted = extractTweetFromItemContent(
      rawEntry.item.itemContent,
      'reply',
      '99000'
    );
    expect(extracted).not.toBeNull();
    expect(extracted!.viewCount).toBe(0);
    expect(extracted!.replyCount).toBe(0);
    expect(extracted!.favoriteCount).toBe(100);
    expect(evaluateTweet(extracted!, cfg).blocked).toBe(false);

    // Direct engine guard against raw NaN viewCount / favoriteCount
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '绝了！',
            favoriteCount: 100,
            viewCount: Number.NaN,
          },
          { followersCount: 200 }
        ),
        cfg
      ).blocked
    ).toBe(false);
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '绝了！',
            favoriteCount: Number.NaN,
            viewCount: 0,
          },
          { followersCount: 200 }
        ),
        cfg
      ).ruleId
    ).toBe('reply_spam');
  });

  it('[C2-5] extracts URLs cleanly when adjacent to fullwidth CJK punctuation/brackets in evaluateDryRun text, quotedText, and authorBio', () => {
    const cjkDomCfg = createDefaultConfig('standard');
    cjkDomCfg.rules.domainFilter.items.push({
      id: 'dom-evil',
      domain: 'evil.com',
      enabled: true,
    });

    const dryTextHit = evaluateDryRun(
      { text: '大家小心这个钓鱼链接 https://evil.com，千万别点！' },
      cjkDomCfg
    );
    expect(dryTextHit.extractedTweet.urls).toEqual(['https://evil.com']);
    expect(dryTextHit.decision.blocked).toBe(true);
    expect(dryTextHit.decision.ruleId).toBe('domain_filter');

    const dryBioHit = evaluateDryRun(
      {
        text: '普通评论内容足够长不会触发短评规则',
        authorBio: '商务合作请点击「https://evil.com」。',
      },
      cjkDomCfg
    );
    expect(dryBioHit.extractedTweet.author.bioUrls).toEqual([
      'https://evil.com',
    ]);
    expect(dryBioHit.decision.blocked).toBe(true);
    expect(dryBioHit.decision.ruleId).toBe('domain_filter');
  });
});

describe('Suite 14 — Iteration 3 Domain Boundaries, Period Mentions, DryRun/RT Truth Table & 25k NoteTweet O(N) Bounds', () => {
  it('[C2_2-1] anchors bio-link and impersonator domain patterns on non-label boundaries so about.me, ogawa.me, and split.link never false-positive across F8/F5/F12/F14', () => {
    const standardCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');

    // F8: Legitimate portfolio domains ending in t.me/, wa.me/, or lit.link/ are NOT misclassified
    for (const safeBioUrl of [
      'https://about.me/indie_dev',
      'https://git.me/rust_repo',
      'https://art.me/portfolio',
      'https://my-t.me/profile',
      'https://ogawa.me/works',
      'https://ishikawa.me/illust',
    ]) {
      const replyDec = evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'We reproduced this rendering bug on Chromium 131 and narrowed it down to subpixel compositing.',
          },
          { followersCount: 300, bioUrls: [safeBioUrl] }
        ),
        strictCfg
      );
      expect(replyDec.blocked).toBe(false);
    }

    // split.link is NOT misclassified as creator bio link lit.link on short replies with >= minWeightedLength
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'Useful CLI',
          },
          { followersCount: 300, bioUrls: ['https://split.link/tool'] }
        ),
        standardCfg
      ).blocked
    ).toBe(false);

    // F5: Follower reader protection stays intact with about.me bio link
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '支持！',
          },
          {
            followersCount: 150,
            followedBy: true,
            bioUrls: ['https://about.me/reader'],
          }
        ),
        strictCfg
      ).blocked
    ).toBe(false);

    // F14: High-like quality reply protection stays intact with about.me bio link
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '绝了！',
            favoriteCount: 200,
            viewCount: 5000,
          },
          {
            followersCount: 200,
            bioUrls: ['https://about.me/comic'],
          }
        ),
        strictCfg
      ).blocked
    ).toBe(false);

    // F12: Established developer with shared first name 'Alex' and about.me / ogawa.me is NOT flagged as scam impersonator
    const focalAlex = {
      restId: 'u-focal-alex',
      screenName: 'alex_founder',
      name: 'Alex',
      followersCount: 50_000,
    };
    const devAlex = makeAuthor({
      restId: 'u-nyc-rust',
      screenName: 'nyc_rustacean',
      name: 'Alex',
      accountAgeDays: 1100,
      followersCount: 300,
      bio: 'Systems engineer — https://about.me/alex & https://ogawa.me/alex',
      bioUrls: ['https://about.me/alex', 'https://ogawa.me/alex'],
    });
    expect(
      isLikelyImpersonator(devAlex, focalAlex, 'Great writeup on memory layout!')
    ).toBe(false);

    // Real high-risk and creator bio links continue matching cleanly (tested both end-to-end and isolated in Rule D without cloud_keyword precedence)
    const noCloudCfg = { ...standardCfg, enableCloudKeywords: false };
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'Detailed reply text that still has a high-risk funnel in bio.',
          },
          { followersCount: 300, bioUrls: ['https://t.me/+vip_signals'] }
        ),
        noCloudCfg
      ).ruleId
    ).toBe('reply_spam');
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'Detailed reply text with subdomain onlyfans link.',
          },
          { followersCount: 300, bioUrls: ['http://www.onlyfans.com/model'] }
        ),
        noCloudCfg
      ).ruleId
    ).toBe('reply_spam');
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'Detailed reply text with WhatsApp short link.',
          },
          { followersCount: 300, bioUrls: ['https://wa.me/15550199'] }
        ),
        noCloudCfg
      ).ruleId
    ).toBe('reply_spam');
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: 'gm',
          },
          { followersCount: 300, bioUrls: ['https://linktr.ee/dev'] }
        ),
        standardCfg
      ).ruleId
    ).toBe('reply_spam');
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-imp-tg',
          screenName: 'totally_diff',
          name: 'Alex',
          accountAgeDays: 800,
          followersCount: 300,
          bio: 'Reach me at t.me/+support_desk',
        }),
        focalAlex,
        'Hello'
      )
    ).toBe(true);
  });

  it('[C2_2-2] strips period-adjacent @mentions and blocks leading-punctuation water replies while preserving all email formats including user_@example.com', () => {
    const standardCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');

    expect(stripMentionsAndUrls('@elonmusk.gm')).toBe('.gm');
    expect(stripMentionsAndUrls('@op.Good project!')).toBe('.Good project!');

    // Period-adjacent & punctuation-prefixed water replies block cleanly
    for (const spamReply of [
      '@elonmusk.gm',
      '@op.Good project!',
      '.@op Good project!',
      '@op: Good project!',
      '(@op) Good project!',
    ]) {
      const dec = evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: spamReply },
          { followersCount: 100, bioUrls: ['https://linktr.ee/spammer'] }
        ),
        strictCfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    }

    // Period-adjacent @mention cannot inflate outer weighted length to bypass cliche citation guard
    const clicheBypassDec = evaluateTweet(
      makeTweet(
        {
          scene: 'reply',
          isReply: true,
          text: '@elonmusk.ok "Feels illegal to know"',
        },
        { followersCount: 100 }
      ),
      standardCfg
    );
    expect(clicheBypassDec.blocked).toBe(true);
    expect(clicheBypassDec.ruleId).toBe('cloud_keyword');

    // Real emails (including trailing underscore before @) remain 100% preserved and allowed
    for (const emailSample of [
      'support@example.com',
      'a.b@grok.io',
      'first.last+tag@sub.example.co.uk',
      'user_@example.com',
      'dev-team@keepxclean.com',
    ]) {
      const msg = `Security contact: ${emailSample} — please send reproducible logs`;
      expect(stripMentionsAndUrls(msg)).toBe(msg);
      expect(
        evaluateTweet(
          makeTweet({ scene: 'reply', isReply: true, text: msg }, { followersCount: 150 }),
          strictCfg
        ).blocked
      ).toBe(false);
    }
  });

  it('[C2_2-3] preserves self_thread exemption in evaluateDryRun when combined with isNestedReply or isOwnFocalPost', () => {
    const strictCfg = createDefaultConfig('strict');

    const nestedSelfThread = evaluateDryRun(
      {
        text: '继续补充第三点',
        scene: 'reply',
        isSelfThread: true,
        isNestedReply: true,
        defaultProfileImage: true,
        followersCount: 50,
      },
      strictCfg
    );
    expect(nestedSelfThread.decision.blocked).toBe(false);
    expect(nestedSelfThread.activeExemptions).toContain('self_thread');
    expect(nestedSelfThread.activeExemptions).toContain('nested_reply');

    const ownFocalSelfThread = evaluateDryRun(
      {
        text: '继续连载下一段',
        scene: 'reply',
        isSelfThread: true,
        isOwnFocalPost: true,
      },
      strictCfg
    );
    expect(ownFocalSelfThread.decision.blocked).toBe(false);
    expect(ownFocalSelfThread.activeExemptions).toContain('self_thread');
  });

  it('[C2_2-4] evaluates all pure-RT shapes on slot: rt in TweetMatchContext so hit_uid is preserved and outer suspectedFalsePositive signals never leak', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.keywords.items.push({
      id: 'kw-banned-token',
      pattern: 'custom_banned_token',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });

    // Shape A: Authorless RT with BOTH 'RT @scam_2flw: ...' in text AND retweetedText defined
    const bothTextRtDec = evaluateTweet(
      makeTweet(
        {
          scene: 'reply',
          isReply: true,
          text: 'RT @scam_2flw: custom_banned_token giveaway!',
          retweetedText: 'custom_banned_token giveaway!',
        },
        {
          restId: 'u-friend-80k',
          followersCount: 80_000,
          following: true,
          followedBy: true,
        }
      ),
      cfg
    );
    expect(bothTextRtDec.blocked).toBe(true);
    expect(bothTextRtDec.ruleId).toBe('keyword');
    expect(bothTextRtDec.suspectedFalsePositive).toBeUndefined();
    expect(bothTextRtDec.suspectedSignals).toBeUndefined();

    // Shape B: X 2026 RT with retweetedAuthor defined, retweetedText === undefined, and text without 'RT @' prefix
    const authorOnlyRtDec = evaluateTweet(
      makeTweet(
        {
          text: 'Claim your $SOL free mint wallet airdrop now!',
          retweetedAuthor: makeAuthor({
            restId: 'u-scam-2',
            screenName: 'scam_2flw',
            followersCount: 2,
          }),
        },
        {
          restId: 'u-big-retweeter',
          followersCount: 60_000,
          following: false,
        }
      ),
      cfg
    );
    expect(authorOnlyRtDec.blocked).toBe(true);
    expect(authorOnlyRtDec.ruleId).toBe('cloud_keyword');
    expect(authorOnlyRtDec.evidence?.find((e) => e.key === 'hit_uid')?.value).toBe(
      'u-scam-2'
    );
    expect(authorOnlyRtDec.suspectedFalsePositive).toBeUndefined();
    expect(authorOnlyRtDec.suspectedSignals).toBeUndefined();
  });

  it('[R2-1..R2-4] rejects ZWSP-injected ZWJ single emoji, aligns DryRun RT tag Math.max, and guarantees < 5ms O(N) latency on 25,000-char NoteTweet adversarial inputs', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.domainFilter.items.push({
      id: 'dom-evil-25k',
      domain: 'evil.com',
      enabled: true,
    });

    // R2-4a: Per-code-point lookahead in NON_SUBSTANTIVE_NOISE_RE prevents ZWSP-before-ZWJ / modifier / flag-tag spoofing
    expect(hasSubstantiveQuoteComment('👨\u200B\u200D👩')).toBe(false);
    expect(hasSubstantiveQuoteComment('👍\u200B🏽')).toBe(false);
    expect(
      hasSubstantiveQuoteComment(
        '🏴\u200B\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}'
      )
    ).toBe(false);

    // R2-4b: evaluateDryRun takes Math.max of hashtagCount & cashtagCount across text and effectiveRetweetedText
    const dryRtTags = evaluateDryRun(
      {
        text: 'RT @bot: check',
        retweetedText: '$BTC $ETH $SOL $DOGE',
      },
      cfg
    );
    expect(dryRtTags.extractedTweet.cashtagCount).toBe(4);
    expect(dryRtTags.decision.blocked).toBe(true);
    expect(dryRtTags.decision.ruleId).toBe('tag_spam');

    // Deterministic >2.5KB UC16 + Latin1 non-blocking JIT warmup before 25,000-char NoteTweet timing assertions
    warmEnginePipelines(cfg);
    hasSubstantiveQuoteComment(`a${'\u200D'.repeat(2600)}b`);

    // R2-1: 25,000-char trailing-dot NoteTweet URL extraction in < 5ms median (was 1,684ms with $+ regex)
    const noteUrlInput = `Check https://evil.com/${'.'.repeat(25_000)}a，小心！`;
    const dryNoteUrl = evaluateDryRun({ text: noteUrlInput }, cfg);
    expect(dryNoteUrl.decision.blocked).toBe(true);
    expect(dryNoteUrl.decision.ruleId).toBe('domain_filter');
    expect(
      measureMedianMs(() => {
        evaluateDryRun({ text: noteUrlInput }, cfg);
      }, 5)
    ).toBeLessThan(5);

    // R2-2: 25,000-char interior ZWJ NoteTweet Quote Tweet check in < 5ms median (was 1,230ms with $+ regex)
    const noteZwjInput = `a${'\u200D'.repeat(25_000)}b`;
    expect(hasSubstantiveQuoteComment(noteZwjInput)).toBe(true);
    expect(
      measureMedianMs(() => {
        hasSubstantiveQuoteComment(noteZwjInput);
      }, 5)
    ).toBeLessThan(5);

    // R2-3: 3,000-repeat conversationthread-(tweet|cursor)-...\nx module ID normalization in < 5ms median (was 98ms)
    const advModuleId = `conversationthread-1${'-tweet-9'.repeat(3_000)}\nx`;
    const makeConvPayload = (modEntryId: string) => ({
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: 'tweet-focal-900',
                  content: {
                    itemContent: makeGraphqlTweetEntry({
                      entryId: 'tweet-focal-900',
                      tweetId: '900',
                      text: 'Focal thread root post',
                      authorId: 'u-op-900',
                      screenName: 'op_900',
                      followersCount: 5000,
                    }).item.itemContent,
                  },
                },
                {
                  entryId: modEntryId,
                  content: {
                    items: [
                      makeGraphqlTweetEntry({
                        entryId: `${modEntryId}-item-1`,
                        tweetId: '901',
                        text: 'OP follow-up clarification in branch',
                        authorId: 'u-op-900',
                        screenName: 'op_900',
                        followersCount: 5000,
                        inReplyToStatusId: '900',
                        inReplyToUserId: 'u-op-900',
                      }),
                      makeGraphqlTweetEntry({
                        entryId: `${modEntryId}-item-2`,
                        tweetId: '902',
                        text: '顶',
                        authorId: 'u-reader-902',
                        screenName: 'reader_902',
                        followersCount: 80,
                        inReplyToStatusId: '901',
                        inReplyToUserId: 'u-op-900',
                      }),
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    });
    const convPayload = makeConvPayload(advModuleId);
    const dupTracker = new ThreadDuplicateTracker();
    const modRes = processGraphqlResponsePayload(
      convPayload,
      'https://x.com/i/api/graphql/1/TweetDetail',
      '/op_900/status/900',
      cfg,
      undefined,
      undefined,
      dupTracker
    );
    expect(modRes.decisionsByTweetId['902']?.decision.blocked).toBe(false);
    expect(dupTracker.isTrustedModule('900:conversationthread-1')).toBe(true);
    expect(
      measureMedianMs(() => {
        processGraphqlResponsePayload(
          convPayload,
          'https://x.com/i/api/graphql/1/TweetDetail',
          '/op_900/status/900',
          cfg,
          undefined,
          undefined,
          new ThreadDuplicateTracker()
        );
      }, 5)
    ).toBeLessThan(5);
  });
});

describe('Suite 15 — Iteration 4 C3_1-1..C3_1-3 Regressions & Full Regex Safety', () => {
  it('[C3_1-1] guarantees checkRegexSafety { safe: true } and < 5ms 25,000-char NoteTweet O(N) latency on COMMENT_GIVEAWAY_BAIT while preserving EN/ZH giveaway matching', () => {
    expect(COMMENT_GIVEAWAY_BAIT_PATTERNS.length).toBeGreaterThan(0);
    for (const re of COMMENT_GIVEAWAY_BAIT_PATTERNS) {
      expect(checkRegexSafety(re.source)).toEqual({ safe: true });
    }
    expect(checkRegexSafety(RT_TEXT_PREFIX_RE.source)).toEqual({ safe: true });
    for (const kw of DEFAULT_CLOUD_KEYWORDS) {
      if (kw.isRegex) {
        expect(checkRegexSafety(kw.pattern)).toEqual({ safe: true });
      }
    }

    const cfg = createDefaultConfig('standard');

    // Positive English & Chinese giveaway baits
    for (const giveawayText of [
      'Comment "VIP" and I\'ll send you the Notion template!',
      'Comment " VIP " and I\'ll send you the PDF!',
      'Reply AI_2026 to dm you the guide',
      'Drop "FREE-PACK" & we’ll share the link',
      'Like & RT to win $500 giveaway!',
      'RT + follow for free airdrop!',
      'Must be following me so I can DM the link',
      '评论区回复「666」免费领取全套资料',
      '下方扣 1 我发你安装包',
      '留 "求带" 私信发你',
      '打【888】自动打包发',
      '转赞评抽 3 位送出会员',
      '转发 + 关注 瓜分 1000U 空投',
    ]) {
      expect(isCommentGiveawayBait(giveawayText)).toBe(true);
      const dec = evaluateTweet(
        makeTweet({ text: giveawayText }, { followersCount: 500 }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('engagement_bait');
    }

    // Negative non-bait texts (including unquoted prefix-word collision `comment resend`)
    for (const cleanText of [
      'I left a comment on the PR and will resend the patch tomorrow.',
      'comment resend button issue on Safari',
      'reply reshare bug fixed in v0.3.0',
      '今天回复了好几封邮件，终于把架构文档写完了。',
      '转发这篇文章纯粹因为技术分析写得非常扎实。',
    ]) {
      expect(isCommentGiveawayBait(cleanText)).toBe(false);
      expect(
        evaluateTweet(makeTweet({ text: cleanText }, { followersCount: 500 }), cfg)
          .blocked
      ).toBe(false);
    }

    // Warmup both >= 2,500-char UC16 and >= 2,500-char Latin1 non-blocking V8 Irregexp paths
    warmEnginePipelines(cfg);

    // 25,000-char NoteTweet adversarial inputs (< 2ms direct giveaway check & < 5ms full evaluateDryRun median)
    const adversarialNoteTweets = [
      `回复${' '.repeat(12_500)}abcdefghij${' '.repeat(12_500)}!`,
      `回复${' '.repeat(25_000)}a!`,
      `comment abcdefghijklmno${' '.repeat(25_000)}!`,
      `转发 + 关注 ${'a'.repeat(25_000)}`,
      `like & rt ${'a'.repeat(25_000)}`,
    ];
    for (const advText of adversarialNoteTweets) {
      expect(isCommentGiveawayBait(advText)).toBe(false);
      expect(
        measureMedianMs(() => {
          isCommentGiveawayBait(advText);
        }, 5)
      ).toBeLessThan(2);

      const dry = evaluateDryRun({ text: advText }, cfg);
      expect(dry.decision.blocked).toBe(false);
      expect(
        measureMedianMs(() => {
          evaluateDryRun({ text: advText }, cfg);
        }, 5)
      ).toBeLessThan(5);
    }
  });

  it('[C3_1-2] guarantees checkRegexSafety { safe: true } and < 5ms 25,000-char O(N) bounds on SCHEMELESS_HOST_PORT_RE & SCHEMELESS_USERINFO_HOST_RE', () => {
    expect(checkRegexSafety(SCHEMELESS_HOST_PORT_RE.source)).toEqual({
      safe: true,
    });
    expect(checkRegexSafety(SCHEMELESS_USERINFO_HOST_RE.source)).toEqual({
      safe: true,
    });

    // Preserves legitimate schemeless host:port and user:pass@host inputs
    expect(extractHostnameFromUrl('sub.t.me:8443/path')).toBe('sub.t.me');
    expect(extractHostnameFromUrl('sub.t.me.:8443/path')).toBe('sub.t.me');
    expect(extractHostnameFromUrl('user:pass@sub.t.me/path')).toBe('sub.t.me');
    expect(extractHostnameFromUrl('user:pa:ss@sub.t.me:8443/path')).toBe(
      'sub.t.me'
    );
    expect(extractHostnameFromUrl('sub.t.me..:8443/path')).toBeNull();
    expect(extractHostnameFromUrl('mailto:user@sub.t.me')).toBeNull();

    // 25,000-char adversarial schemeless inputs (< 5ms regex & < 5ms end-to-end median)
    const cfg = createDefaultConfig('standard');
    cfg.rules.domainFilter.items.push({
      id: 'dom-tme',
      domain: 't.me',
      enabled: true,
    });
    warmEnginePipelines(cfg);
    extractHostnameFromUrl('sub.example.com:8080/test');

    for (const advUrl of [
      `a:${':'.repeat(25_000)}`,
      `a:p@${'b.'.repeat(12_500)}@`,
      `a.${'b.'.repeat(12_500)}:abc`,
      `u1.${'b.'.repeat(12_000)}c:x`,
    ]) {
      const reHit =
        SCHEMELESS_HOST_PORT_RE.test(advUrl) ||
        SCHEMELESS_USERINFO_HOST_RE.test(advUrl);
      expect(reHit).toBe(false);
      expect(
        measureMedianMs(() => {
          void (
            SCHEMELESS_HOST_PORT_RE.test(advUrl) ||
            SCHEMELESS_USERINFO_HOST_RE.test(advUrl)
          );
        }, 5)
      ).toBeLessThan(5);

      const dry = evaluateDryRun({ text: 'Check link', urls: [advUrl] }, cfg);
      expect(dry.decision.blocked).toBe(false);
      expect(
        measureMedianMs(() => {
          evaluateDryRun({ text: 'Check link', urls: [advUrl] }, cfg);
        }, 5)
      ).toBeLessThan(5);
    }
  });

  it('[C3_1-3 Part 1] blocks leading emoji/symbol water replies across standard, strict & creator-bio spammers while allowing substantive emoji/symbol-prefixed replies in < 5ms at 25,000 chars', () => {
    expect(checkRegexSafety(NON_REPLY_DECORATION_CHAR_RE.source)).toEqual({
      safe: true,
    });
    expect(checkRegexSafety(LOW_EFFORT_REPLY_PREFIX_RE.source)).toEqual({
      safe: true,
    });

    const standardCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');

    for (const waterReply of [
      '👉 @op Good project!',
      '🔥 Good project!',
      '> Good project!',
      '~ Good project!',
      '🚀 @op LFG!',
      '✨ 太强了！',
      '💯 100%!',
    ]) {
      for (const presetCfg of [standardCfg, strictCfg]) {
        const plainDec = evaluateTweet(
          makeTweet(
            { scene: 'reply', isReply: true, text: waterReply },
            { followersCount: 100 }
          ),
          presetCfg
        );
        expect(plainDec.blocked).toBe(true);
        expect(plainDec.ruleId).toBe('reply_spam');
      }

      for (const creatorUrl of [
        'https://linktr.ee/spammer',
        'https://beacons.ai/spammer',
      ]) {
        const creatorDec = evaluateTweet(
          makeTweet(
            { scene: 'reply', isReply: true, text: waterReply },
            { followersCount: 600, bioUrls: [creatorUrl] }
          ),
          standardCfg
        );
        expect(creatorDec.blocked).toBe(true);
        expect(creatorDec.ruleId).toBe('reply_spam');
      }
    }

    // Genuine substantive replies starting with emojis/symbols remain ALLOWED
    for (const substantiveReply of [
      '🔥 Good project architecture, especially the local NFA checker!',
      '> Good project docs explain how to migrate v0.2.0 presets cleanly',
    ]) {
      for (const presetCfg of [standardCfg, strictCfg]) {
        const dec = evaluateDryRun(
          {
            scene: 'reply',
            isReply: true,
            text: substantiveReply,
            followersCount: 150,
            authorBioUrls: ['https://linktr.ee/indie_dev'],
          },
          presetCfg
        );
        expect(dec.decision.blocked).toBe(false);
        expect(dec.activeExemptions).toContain('creator_bio_substantive');
      }
    }

    // Plain numeric '100' without '%' is NOT treated as '100%' water phrase
    expect(isLowEffortReply('100')).toBe(false);
    expect(isLowEffortReply('100%')).toBe(true);

    // Warmup >= 2,500-char UC16 + Latin1 V8 Irregexp & TurboFan loops, then verify 25,000-char emoji/ZWJ/symbol/punct stress (< 5ms median with & without ThreadDuplicateTracker)
    warmEnginePipelines(strictCfg);
    const warmLatin1Reply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-warm-1',
        inReplyToTweetId: 'focal-warm-1',
        text: 'Solid engineering analysis on browser filtering performance and NFA safety! '.repeat(
          36
        ),
      },
      { followersCount: 150, bioUrls: ['https://linktr.ee/indie_dev'] }
    );
    expect(
      evaluateTweet(
        warmLatin1Reply,
        strictCfg,
        null,
        undefined,
        true,
        new ThreadDuplicateTracker()
      ).blocked
    ).toBe(false);

    const stressEmojiReply = `${'👨‍👩‍👧‍👦👉🔥~>+'.repeat(1200)}Good project architecture, very clean!${'🔥✨!'.repeat(1200)}`;
    expect(stressEmojiReply.length).toBeGreaterThan(25_000);
    const stressTweet = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-stress-1',
        inReplyToTweetId: 'focal-stress-1',
        text: stressEmojiReply,
      },
      { followersCount: 150, bioUrls: ['https://linktr.ee/indie_dev'] }
    );
    expect(isLowEffortReply(stressEmojiReply)).toBe(false);
    expect(
      measureMedianMs(() => {
        isLowEffortReply(stressEmojiReply);
      }, 5)
    ).toBeLessThan(5);

    expect(evaluateTweet(stressTweet, strictCfg).blocked).toBe(false);
    expect(
      measureMedianMs(() => {
        evaluateTweet(stressTweet, strictCfg);
      }, 5)
    ).toBeLessThan(5);

    expect(
      evaluateTweet(
        stressTweet,
        strictCfg,
        null,
        undefined,
        true,
        new ThreadDuplicateTracker()
      ).blocked
    ).toBe(false);
    expect(
      measureMedianMs(() => {
        evaluateTweet(
          stressTweet,
          strictCfg,
          null,
          undefined,
          true,
          new ThreadDuplicateTracker()
        );
      }, 5)
    ).toBeLessThan(5);
  });

  it('[C3_1-3 Part 2] prevents leading-whitespace text RTs ("  RT @..." / "\\nRT @...") by followed, OP, or whitelisted users from tainting conversationTrusted in TweetDetail', () => {
    const cfg = createDefaultConfig('standard');
    cfg.whitelistUids = {
      'u-whitelisted': {
        uid: 'u-whitelisted',
        screenName: 'wl_friend',
        addedAt: 1,
      },
    };

    for (const [idx, rtCase] of [
      {
        authorId: 'u-followed-rt',
        screenName: 'followed_friend',
        following: true,
        text: '  RT @random_acc: hello world',
      },
      {
        authorId: 'u-op-950',
        screenName: 'op_950',
        following: false,
        text: '\nRT @random_acc: hello',
      },
      {
        authorId: 'u-whitelisted',
        screenName: 'wl_friend',
        following: false,
        text: '\t RT  @random_acc: hello world',
      },
    ].entries()) {
      const modId = `conversationthread-${950 + idx}`;
      const payload = {
        data: {
          threaded_conversation_with_injections_v2: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-focal-950',
                    content: {
                      itemContent: makeGraphqlTweetEntry({
                        entryId: 'tweet-focal-950',
                        tweetId: '950',
                        text: 'Focal discussion root post',
                        authorId: 'u-op-950',
                        screenName: 'op_950',
                        followersCount: 5000,
                      }).item.itemContent,
                    },
                  },
                  {
                    entryId: modId,
                    content: {
                      items: [
                        makeGraphqlTweetEntry({
                          entryId: `${modId}-tweet-1`,
                          tweetId: `${960 + idx * 3}`,
                          text: rtCase.text,
                          authorId: rtCase.authorId,
                          screenName: rtCase.screenName,
                          followersCount: 2000,
                          following: rtCase.following,
                          inReplyToStatusId: '950',
                          inReplyToUserId: 'u-op-950',
                        }),
                        makeGraphqlTweetEntry({
                          entryId: `${modId}-tweet-2`,
                          tweetId: `${961 + idx * 3}`,
                          text: '顶',
                          authorId: 'u-stranger-bot',
                          screenName: 'stranger_bot',
                          followersCount: 20,
                          inReplyToStatusId: '950',
                          inReplyToUserId: 'u-op-950',
                        }),
                        makeGraphqlTweetEntry({
                          entryId: `${modId}-tweet-3`,
                          tweetId: `${962 + idx * 3}`,
                          text: 'Thanks for the context, interesting discussion!',
                          authorId: 'u-young-nested',
                          screenName: 'young_nested',
                          followersCount: 20,
                          accountCreatedAt: new Date(
                            Date.now() - 2 * 86_400_000
                          ).toUTCString(),
                          inReplyToStatusId: `${960 + idx * 3}`,
                          inReplyToUserId: rtCase.authorId,
                        }),
                      ],
                    },
                  },
                ],
              },
            ],
          },
        },
      };

      const dupTracker = new ThreadDuplicateTracker();
      const res = processGraphqlResponsePayload(
        payload,
        'https://x.com/i/api/graphql/1/TweetDetail',
        '/op_950/status/950',
        cfg,
        undefined,
        undefined,
        dupTracker
      );
      expect(dupTracker.isTrustedModule(`950:${modId}`)).toBe(false);
      const strangerEntry = res.decisionsByTweetId[`${961 + idx * 3}`];
      expect(strangerEntry?.tweet.conversationTrusted).toBeUndefined();
      expect(strangerEntry?.decision.blocked).toBe(true);
      expect(strangerEntry?.decision.ruleId).toBe('reply_spam');

      const youngNestedEntry = res.decisionsByTweetId[`${962 + idx * 3}`];
      expect(youngNestedEntry?.tweet.conversationTrusted).toBeUndefined();
      expect(youngNestedEntry?.decision.blocked).toBe(true);
      expect(youngNestedEntry?.decision.ruleId).toBe('account_quality');
    }
  });
});

describe('Suite 16 — Iteration 5 C4_1-1, C4_1-2 & R4_1-2 Regressions', () => {
  it('[C4_1-1] guarantees < 5ms O(1) >253-char suffix jump in matchDomainList while preserving 25,000-char subdomain & max 253-char domain rule matching', () => {
    const maxDomain253 = `${'a.'.repeat(124)}abcde`;
    expect(maxDomain253.length).toBe(253);
    expect(isValidDomainRule(maxDomain253)).toBe(true);

    const cfg = createDefaultConfig('standard');
    cfg.rules.domainFilter.enabled = true;
    cfg.rules.domainFilter.items = [
      { id: 'dom-tme', domain: 't.me', enabled: true },
      { id: 'dom-evil', domain: 'evil.example.com', enabled: true },
      { id: 'dom-max253', domain: maxDomain253, enabled: true },
    ];
    warmEnginePipelines(cfg);

    // Non-matching >25,000-char NoteTweet dotted hostname across text + urls + bioUrls (< 5ms median)
    const longCleanUrl = `https://${'a.'.repeat(12_500)}com`;
    const longCleanText = `Check ${longCleanUrl} now!`;
    expect(longCleanText.length).toBeGreaterThan(25_000);
    const cleanDry = evaluateDryRun(
      {
        text: longCleanText,
        urls: [longCleanUrl],
        authorBioUrls: [longCleanUrl],
      },
      cfg
    );
    expect(cleanDry.decision.blocked).toBe(false);
    expect(
      measureMedianMs(() => {
        evaluateDryRun(
          {
            text: longCleanText,
            urls: [longCleanUrl],
            authorBioUrls: [longCleanUrl],
          },
          cfg
        );
      }, 5)
    ).toBeLessThan(5);

    // Oversized final label with no dot in trailing 254 chars skips cleanly in O(1)
    const oversizedLabelUrl = `https://sub.${'a'.repeat(300)}`;
    expect(
      evaluateDryRun({ text: `Visit ${oversizedLabelUrl}` }, cfg).decision
        .blocked
    ).toBe(false);

    // Matching >25,000-char dotted subdomain of t.me still blocks (< 5ms median)
    const longTmeText = `Check https://${'a.'.repeat(12_500)}t.me now!`;
    const tmeDry = evaluateDryRun({ text: longTmeText }, cfg);
    expect(tmeDry.decision.blocked).toBe(true);
    expect(tmeDry.decision.ruleId).toBe('domain_filter');
    expect(
      measureMedianMs(() => {
        evaluateDryRun({ text: longTmeText }, cfg);
      }, 5)
    ).toBeLessThan(5);

    // Matching >25,000-char dotted subdomain of max 253-char domain rule still blocks (< 5ms median)
    const longMax253Text = `Check https://${'x.'.repeat(12_500)}${maxDomain253} now!`;
    const max253Dry = evaluateDryRun({ text: longMax253Text }, cfg);
    expect(max253Dry.decision.blocked).toBe(true);
    expect(max253Dry.decision.ruleId).toBe('domain_filter');
    expect(
      measureMedianMs(() => {
        evaluateDryRun({ text: longMax253Text }, cfg);
      }, 5)
    ).toBeLessThan(5);
  });

  it('[C4_1-2] guarantees < 5ms exact k = 2 Ukkonen banded DP & handle-length guard in isLikelyImpersonator while catching < 64-char typosquats', () => {
    const cfg = createDefaultConfig('standard');
    warmEnginePipelines(cfg);

    for (const prefixLen of [12_500, 24_999]) {
      const synHandleA = `${'a'.repeat(prefixLen)}x`;
      const synHandleB = `${'a'.repeat(prefixLen)}y`;
      const author = makeAuthor({
        restId: 'u-syn-1',
        screenName: synHandleA,
        name: 'Alice Builder',
        followersCount: 25,
      });
      const focal = {
        restId: 'u-focal-1',
        screenName: synHandleB,
        name: 'Bob Maintainer',
        followersCount: 80_000,
      };
      expect(isLikelyImpersonator(author, focal, 'Checking thread notes')).toBe(
        false
      );
      expect(
        measureMedianMs(() => {
          isLikelyImpersonator(author, focal, 'Checking thread notes');
        }, 5)
      ).toBeLessThan(5);

      const drySyn = evaluateDryRun(
        {
          scene: 'reply',
          isReply: true,
          text: 'Solid breakdown of the consensus benchmark numbers in section two.',
          authorUid: 'u-syn-1',
          authorScreenName: synHandleA,
          authorName: 'Alice Builder',
          followersCount: 25,
          focalAuthor: focal,
        },
        cfg
      );
      expect(drySyn.decision.blocked).toBe(false);
      expect(
        measureMedianMs(() => {
          evaluateDryRun(
            {
              scene: 'reply',
              isReply: true,
              text: 'Solid breakdown of the consensus benchmark numbers in section two.',
              authorUid: 'u-syn-1',
              authorScreenName: synHandleA,
              authorName: 'Alice Builder',
              followersCount: 25,
              focalAuthor: focal,
            },
            cfg
          );
        }, 5)
      ).toBeLessThan(5);
    }

    // Real < 64-char typosquats (edit distance <= 2) still trigger impersonation
    const focalMusk = {
      restId: 'u-elon',
      screenName: 'elonmusk',
      name: 'Elon Musk',
      followersCount: 100_000,
    };
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-imp-1',
          screenName: 'elonmuskk',
          name: 'Support Desk',
          followersCount: 40,
        }),
        focalMusk
      )
    ).toBe(true);
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-imp-2',
          screenName: 'el0nmu5k',
          name: 'Other Name',
          followersCount: 40,
        }),
        focalMusk
      )
    ).toBe(true);
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-clean-3',
          screenName: 'el0nm_xyz',
          name: 'Unrelated Reader',
          followersCount: 40,
        }),
        focalMusk
      )
    ).toBe(false);

    // Boundary 64-char vs 65-char handle check
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-b64',
          screenName: `${'a'.repeat(63)}x`,
          name: 'Reader One',
          followersCount: 10,
        }),
        {
          restId: 'u-f64',
          screenName: `${'a'.repeat(63)}y`,
          name: 'Focal Two',
          followersCount: 50_000,
        }
      )
    ).toBe(true);
    expect(
      isLikelyImpersonator(
        makeAuthor({
          restId: 'u-b65',
          screenName: `${'a'.repeat(64)}x`,
          name: 'Reader One',
          followersCount: 10,
        }),
        {
          restId: 'u-f65',
          screenName: `${'a'.repeat(64)}y`,
          name: 'Focal Two',
          followersCount: 50_000,
        }
      )
    ).toBe(false);

    const dryTyposquat = evaluateDryRun(
      {
        scene: 'reply',
        isReply: true,
        text: 'Hello everyone checking in on the thread discussion today!',
        authorUid: 'u-imp-1',
        authorScreenName: 'elonmuskk',
        authorName: 'Reader',
        followersCount: 40,
        focalAuthor: focalMusk,
      },
      cfg
    );
    expect(dryTyposquat.decision.blocked).toBe(true);
    expect(dryTyposquat.decision.ruleId).toBe('impersonation');
  });

  it('[R4_1-2] guarantees < 5ms ThreadDuplicateTracker dedup on 27,000+-char emoji/ZWJ replies while preserving NFKC compatibility dedup & FOLLOW_BACK_TRIGGER_RE coverage', () => {
    expect(checkRegexSafety(FOLLOW_BACK_TRIGGER_RE.source)).toEqual({
      safe: true,
    });

    const stdCfg = createDefaultConfig('standard');
    const strictCfg = createDefaultConfig('strict');
    warmEnginePipelines(strictCfg);

    // Every branch of FOLLOW_BACK_BAIT_RE passes FOLLOW_BACK_TRIGGER_RE and blocks
    for (const followBait of [
      '互关互赞，秒回',
      '互粉互赞一起涨粉',
      '新人报道，有粉必回',
      '诚信互关不取关',
      '蓝标互关冲一波',
      '万粉互关来一波',
      "Let's connect! Drop your X handle below",
      'Follow everyone who retweets this post',
      'If you have under 5k followers, let us connect',
      'If you have under 5k followers, let us reconnect',
    ]) {
      const dec = evaluateTweet(
        makeTweet({ text: followBait }, { followersCount: 200 }),
        stdCfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('engagement_bait');
    }

    // NFKC compatibility equivalence in normalizeReplyForDedup
    expect(normalizeReplyForDedup('𝐆𝐨𝐨𝐝 𝐩𝐫𝐨𝐣𝐞𝐜𝐭 ①')).toEqual(
      normalizeReplyForDedup('good project 1')
    );
    expect(normalizeReplyForDedup('ＴＭ')).toEqual(normalizeReplyForDedup('™'));
    expect(normalizeReplyForDedup('🄰')).toEqual(normalizeReplyForDedup('a'));
    expect(normalizeReplyForDedup('🉐')).toEqual(normalizeReplyForDedup('得'));
    expect(normalizeReplyForDedup('🅰')).toEqual({
      normalized: '',
      weightedLength: 0,
    });
    expect(normalizeReplyForDedup('🯱🯲🯳')).toEqual(
      normalizeReplyForDedup('123')
    );
    expect(normalizeReplyForDedup('a!\u0301')).toEqual({
      normalized: 'a',
      weightedLength: 1,
    });

    // End-to-end ThreadDuplicateTracker NFKC dedup across distinct authors
    const sharedTracker = new ThreadDuplicateTracker();
    const firstNfkcReply = makeTweet(
      {
        tweetId: 'dup-nfkc-1',
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-nfkc-100',
        inReplyToTweetId: 'focal-nfkc-100',
        text: '🔥 𝐆𝐨𝐨𝐝 𝐩𝐫𝐨𝐣𝐞𝐜𝐭 ① — solid TypeScript architecture!',
      },
      { restId: 'u-dup-a', followersCount: 300 }
    );
    const secondNfkcReply = makeTweet(
      {
        tweetId: 'dup-nfkc-2',
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-nfkc-100',
        inReplyToTweetId: 'focal-nfkc-100',
        text: '✨ good project 1, solid typescript architecture!!',
      },
      { restId: 'u-dup-b', followersCount: 300 }
    );
    expect(
      evaluateTweet(
        firstNfkcReply,
        strictCfg,
        null,
        undefined,
        true,
        sharedTracker
      ).blocked
    ).toBe(false);
    const dupDec = evaluateTweet(
      secondNfkcReply,
      strictCfg,
      null,
      undefined,
      true,
      sharedTracker
    );
    expect(dupDec.blocked).toBe(true);
    expect(dupDec.ruleId).toBe('reply_spam');

    // Rule D0 @grok short summon still blocks while non-@ 27,000+-char emoji/ZWJ reply runs in < 5ms median
    const grokDec = evaluateTweet(
      makeTweet(
        {
          tweetId: 'grok-short-1',
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-r4-1',
          inReplyToTweetId: 'focal-r4-1',
          text: '@grok explain?',
        },
        { restId: 'u-grok-caller', followersCount: 200 }
      ),
      strictCfg
    );
    expect(grokDec.blocked).toBe(true);
    expect(grokDec.ruleId).toBe('grok_filter');

    const paddedReplyText = `${'👨‍👩‍👧‍👦👉🔥~>+'.repeat(1300)}𝐆𝐨𝐨𝐝 𝐩𝐫𝐨𝐣𝐞𝐜𝐭 ① architecture notes, very clean!${'🔥✨!'.repeat(1300)}`;
    expect(paddedReplyText.length).toBeGreaterThan(27_000);
    const paddedReplyTweet = makeTweet(
      {
        tweetId: 'stress-dup-1',
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-r4-1',
        inReplyToTweetId: 'focal-r4-1',
        text: paddedReplyText,
      },
      {
        restId: 'u-stress-1',
        followersCount: 300,
        bioUrls: ['https://linktr.ee/indie_dev'],
      }
    );
    expect(
      evaluateTweet(
        paddedReplyTweet,
        strictCfg,
        null,
        undefined,
        true,
        new ThreadDuplicateTracker()
      ).blocked
    ).toBe(false);
    expect(
      measureMedianMs(() => {
        evaluateTweet(
          paddedReplyTweet,
          strictCfg,
          null,
          undefined,
          true,
          new ThreadDuplicateTracker()
        );
      }, 5)
    ).toBeLessThan(5);
  });
});

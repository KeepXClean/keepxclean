import { describe, expect, it } from 'vitest';
import {
  computeAuthorContentDiet,
  createDefaultConfig,
  CURRENT_PRESET_VERSION,
  evaluateDryRun,
  evaluateTweet,
  evaluateTweetXRay,
  extractAboutAccountFromGraphql,
  getPostXRayMessages,
  inspectExternalUrl,
  processGraphqlResponsePayload,
  pruneExpiredTopSignals,
  SessionCopypastaTracker,
  SUPPORTED_LOCALES,
  toTopSignalEntry,
  upsertAboutAccountCache,
  upsertTopSignalEntries,
  type ExtractedAuthor,
  type ExtractedTweet,
} from '../src';

function makeSnowflakeId(timestampMs: number, seq = 0n): string {
  const TWITTER_EPOCH = 1288834974657n;
  const delta = BigInt(Math.max(1, Math.floor(timestampMs))) - TWITTER_EPOCH;
  return String((delta << 22n) | seq);
}

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '10001',
    screenName: 'indie_maker',
    name: 'Indie Maker',
    bio: 'Building local-first tools',
    bioUrls: [],
    createdAt: '2021-05-01T00:00:00Z',
    accountAgeDays: 1800,
    statusesCount: 600,
    dailyTweetRate: 0.33,
    followersCount: 1500,
    friendsCount: 300,
    followRatio: 0.2,
    mediaCount: 80,
    favouritesCount: 1200,
    isBlueVerified: true,
    following: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(overrides: Partial<ExtractedTweet> = {}): ExtractedTweet {
  const now = 1_764_640_000_000;
  return {
    tweetId: makeSnowflakeId(now - 20 * 60_000),
    createdAtMs: now - 20 * 60_000,
    text: 'Just open-sourced our pure-local TypeScript streaming engine with zero dependencies.',
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 18,
    favoriteCount: 180,
    viewCount: 22_000,
    bookmarkCount: 96,
    quoteCount: 14,
    retweetCount: 35,
    scene: 'timeline',
    timelineFeed: 'for_you',
    author: makeAuthor(),
    ...overrides,
  };
}

describe('Engine v6 (v0.6.0) — Post X-Ray, Velocity Strip, Sniper/Copypasta Defense & Feed Cleaner', () => {
  const NOW = 1_764_640_000_000;

  it('computes velocity 3-pack, Early Breakout, Bookmark Gem, and switches slow old posts to /h', () => {
    expect(CURRENT_PRESET_VERSION).toBeGreaterThanOrEqual(6);

    const breakoutGem = makeTweet();
    const report = evaluateTweetXRay(breakoutGem, {
      locale: 'zh-CN',
      nowMs: NOW,
      sensitivity: 'strict',
    });

    expect(report.isEarlyBreakout).toBe(true);
    expect(report.isBookmarkGem).toBe(true);
    expect(report.velocityDisplay).toBe('1.1k/分');
    expect(report.reachDisplay).toBe('14.7x');
    expect(report.bookmarkRatioDisplay).toBe('53%');
    expect(report.inlineSignals.map((s) => s.id)).toEqual([
      'early_breakout',
      'bookmark_gem',
    ]);

    // Old slow post (2 days old, 480 views -> 0.16/m -> 10/h) smoothly formats per hour
    const slowOld = makeTweet({
      createdAtMs: NOW - 48 * 3_600_000,
      viewCount: 480,
      favoriteCount: 8,
      bookmarkCount: 1,
      replyCount: 0,
      quoteCount: 0,
    });
    const slowReport = evaluateTweetXRay(slowOld, {
      locale: 'zh-CN',
      nowMs: NOW,
    });
    expect(slowReport.velocityDisplay).toBe('10/时');
    expect(slowReport.isEarlyBreakout).toBe(false);
    expect(slowReport.isBookmarkGem).toBe(false);
  });

  it('vetoes Early Breakout on Hollow Likes & Rage-Bait, and uses original Snowflake age on pure Retweets', () => {
    // 1. Hollow botted likes: 600 views, 450 likes, 0 bookmarks, 0 replies -> vetoed!
    const hollow = makeTweet({
      viewCount: 2500,
      favoriteCount: 900,
      bookmarkCount: 0,
      replyCount: 1,
      quoteCount: 0,
    });
    const hollowReport = evaluateTweetXRay(hollow, { locale: 'en', nowMs: NOW });
    expect(hollowReport.isEarlyBreakout).toBe(false);
    expect(hollowReport.inlineSignals.some((s) => s.id === 'hollow_likes')).toBe(
      true
    );

    // 2. Rage-bait / Ratioed: 50k views, 80 likes, 320 replies + 90 quotes, 1 bookmark -> vetoed!
    const rage = makeTweet({
      viewCount: 50_000,
      favoriteCount: 80,
      replyCount: 320,
      quoteCount: 90,
      bookmarkCount: 1,
    });
    const rageReport = evaluateTweetXRay(rage, { locale: 'en', nowMs: NOW });
    expect(rageReport.isEarlyBreakout).toBe(false);
    expect(rageReport.inlineSignals.some((s) => s.id === 'rage_bait')).toBe(
      true
    );

    // 3. Pure Retweet posted 2 mins ago of a 2-year-old viral post -> NOT Early Breakout, flags Old Post!
    const twoYearsAgo = NOW - 2 * 370 * 86_400_000;
    const oldRt = makeTweet({
      createdAtMs: NOW - 2 * 60_000,
      author: makeAuthor({ followersCount: 80 }),
      retweetedText: 'Historic thread from two years ago',
      retweetedCreatedAtMs: twoYearsAgo,
      retweetedAuthor: makeAuthor({
        restId: '999',
        screenName: 'big_creator',
        followersCount: 200_000,
      }),
      retweetedViewCount: 500_000,
      retweetedFavoriteCount: 8000,
      retweetedBookmarkCount: 4000,
    });
    const rtReport = evaluateTweetXRay(oldRt, { locale: 'zh-CN', nowMs: NOW });
    expect(rtReport.isEarlyBreakout).toBe(false);
    expect(rtReport.isBookmarkGem).toBe(true);
    expect(rtReport.oldPostYears).toBe(2);
    expect(rtReport.inlineSignals.some((s) => s.id === 'old_post')).toBe(true);
  });

  it('unmasks affiliate parameters while exempting GitHub/GitLab branch ?ref=, plus reply restrictions & edit rules', () => {
    expect(
      inspectExternalUrl('https://github.com/org/repo/blob/main/README.md?ref=main')
    ).toEqual({
      url: 'https://github.com/org/repo/blob/main/README.md?ref=main',
      domain: 'github.com',
      isAffiliate: false,
    });

    expect(
      inspectExternalUrl('https://cool-ai-tool.io/pricing?via=shill_kol')
    ).toEqual({
      url: 'https://cool-ai-tool.io/pricing?via=shill_kol',
      domain: 'cool-ai-tool.io',
      isAffiliate: true,
      affiliateHint: 'via=shill_kol',
    });

    // Single typo edit without external links stays out of inlineSignals (only in full signals)
    const typoEdited = makeTweet({
      viewCount: 300,
      favoriteCount: 5,
      bookmarkCount: 0,
      editCount: 1,
      replyRestriction: 'following',
    });
    const typoRep = evaluateTweetXRay(typoEdited, { locale: 'zh-CN', nowMs: NOW });
    expect(typoRep.signals.some((s) => s.id === 'edited_post')).toBe(true);
    expect(typoRep.inlineSignals.some((s) => s.id === 'edited_post')).toBe(
      false
    );
    expect(typoRep.inlineSignals.some((s) => s.id === 'reply_restricted')).toBe(
      true
    );

    // Edited post WITH external affiliate link shows both inline!
    const stealthAdEdited = makeTweet({
      viewCount: 300,
      favoriteCount: 5,
      bookmarkCount: 0,
      editCount: 1,
      urls: ['https://binance.com/en/activity/referral-entry/CPA?ref=CPA_123'],
    });
    const stealthRep = evaluateTweetXRay(stealthAdEdited, {
      locale: 'zh-CN',
      nowMs: NOW,
    });
    expect(stealthRep.inlineSignals.map((s) => s.id)).toEqual([
      'affiliate_link',
      'edited_post',
    ]);
  });

  it('intercepts <5s Snowflake sniper bot replies and cross-thread copypasta while exempting self-threads & followed users', () => {
    const config = createDefaultConfig('standard');
    const copypasta = new SessionCopypastaTracker();

    const focalTs = NOW - 60_000;
    const focalId = makeSnowflakeId(focalTs);
    const sniperId = makeSnowflakeId(focalTs + 2_200); // 2.2s after focal post!

    const sniperReply = makeTweet({
      tweetId: sniperId,
      createdAtMs: focalTs + 2_200,
      text: 'This is such a profound perspective on decentralized infrastructure and future scalability!',
      scene: 'reply',
      isReply: true,
      favoriteCount: 0,
      bookmarkCount: 0,
      viewCount: 12,
      focalTweetId: focalId,
      inReplyToTweetId: focalId,
      inReplyToUserId: '55555',
      focalAuthor: {
        restId: '55555',
        screenName: 'op_user',
        name: 'OP',
        followersCount: 50_000,
      },
      author: makeAuthor({
        restId: '77777',
        screenName: 'llm_sniper',
        followersCount: 400,
        following: false,
      }),
    });

    const sniperDecision = evaluateTweet(
      sniperReply,
      config,
      null,
      undefined,
      true,
      undefined,
      { nowMs: NOW, copypastaTracker: copypasta }
    );
    expect(sniperDecision.blocked).toBe(true);
    expect(sniperDecision.ruleId).toBe('reply_spam');

    // Author's own self-thread continuation at 1.5s is NEVER blocked
    const selfThreadReply = makeTweet({
      ...sniperReply,
      tweetId: makeSnowflakeId(focalTs + 1_500),
      createdAtMs: focalTs + 1_500,
      inReplyToUserId: '55555',
      author: makeAuthor({
        restId: '55555',
        screenName: 'op_user',
        followersCount: 400,
      }),
    });
    expect(evaluateTweet(selfThreadReply, config).blocked).toBe(false);

    // Cross-thread copypasta reply across two DIFFERENT focal threads
    const replyThreadA = makeTweet({
      tweetId: makeSnowflakeId(focalTs + 30_000),
      createdAtMs: focalTs + 30_000,
      text: 'Check out how institutional liquidity cycles always precede retail capitulation waves in Q4.',
      scene: 'reply',
      isReply: true,
      favoriteCount: 1,
      bookmarkCount: 0,
      viewCount: 40,
      focalTweetId: makeSnowflakeId(focalTs - 120_000),
      inReplyToTweetId: makeSnowflakeId(focalTs - 120_000),
      author: makeAuthor({ restId: '80001', screenName: 'first_commenter' }),
    });
    expect(
      evaluateTweet(replyThreadA, config, null, undefined, true, undefined, {
        copypastaTracker: copypasta,
      }).blocked
    ).toBe(false);

    const replyThreadB = makeTweet({
      ...replyThreadA,
      tweetId: makeSnowflakeId(focalTs + 90_000),
      createdAtMs: focalTs + 90_000,
      focalTweetId: makeSnowflakeId(focalTs - 60_000),
      inReplyToTweetId: makeSnowflakeId(focalTs - 60_000),
      author: makeAuthor({ restId: '80002', screenName: 'copy_bot_b' }),
    });
    const crossDecision = evaluateTweet(
      replyThreadB,
      config,
      null,
      undefined,
      true,
      undefined,
      { copypastaTracker: copypasta }
    );
    expect(crossDecision.blocked).toBe(true);
    expect(crossDecision.ruleId).toBe('reply_spam');
  });

  it('strips Discover More, Who to Follow, Communities & Premium Upsells in GraphQL while exposing read-only focalTweet', () => {
    const config = createDefaultConfig('standard');
    const focalId = makeSnowflakeId(NOW - 10 * 60_000);
    const replyId = makeSnowflakeId(NOW - 5 * 60_000);
    const discoverTweetId = makeSnowflakeId(NOW - 3_600_000);

    const makeRawTweetNode = (id: string, uid: string, sn: string, text: string) => ({
      __typename: 'Tweet',
      rest_id: id,
      core: {
        user_results: {
          result: {
            __typename: 'User',
            rest_id: uid,
            legacy: {
              screen_name: sn,
              name: sn,
              followers_count: 1000,
              friends_count: 100,
              statuses_count: 200,
            },
          },
        },
      },
      views: { count: '15000' },
      legacy: {
        id_str: id,
        full_text: text,
        favorite_count: 120,
        bookmark_count: 68,
        reply_count: 12,
        retweet_count: 20,
        quote_count: 5,
        conversation_control: { policy: 'Community' },
      },
      edit_control: {
        edit_tweet_ids: ['100', id],
      },
    });

    const detailPayload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: `tweet-${focalId}`,
                  content: {
                    itemContent: {
                      tweet_results: {
                        result: makeRawTweetNode(
                          focalId,
                          '2001',
                          'focal_op',
                          'Main focal post with restricted replies'
                        ),
                      },
                    },
                  },
                },
                {
                  entryId: `tweet-${replyId}`,
                  content: {
                    itemContent: {
                      tweet_results: {
                        result: makeRawTweetNode(
                          replyId,
                          '2002',
                          'reader_a',
                          'Substantive thoughtful reply to the main thread!'
                        ),
                      },
                    },
                  },
                },
                {
                  entryId: 'cursor-bottom-1',
                  content: { value: 'cursor_tok' },
                },
                {
                  entryId: 'label-discover-1',
                  content: {
                    itemContent: {
                      __typename: 'TimelineLabel',
                      text: 'Discover more',
                    },
                  },
                },
                {
                  entryId: `tweet-${discoverTweetId}`,
                  content: {
                    itemContent: {
                      tweet_results: {
                        result: makeRawTweetNode(
                          discoverTweetId,
                          '2099',
                          'unrelated_algo',
                          'Algorithmic rabbit hole post after Discover more'
                        ),
                      },
                    },
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const res = processGraphqlResponsePayload(
      detailPayload,
      `https://x.com/i/api/graphql/abc/TweetDetail?variables=%7B%22focalTweetId%22%3A%22${focalId}%22%7D`,
      `/focal_op/status/${focalId}`,
      config
    );

    expect(res.modified).toBe(true);
    expect(res.clutterStrippedCount).toBe(2);
    // Focal tweet exposed for telemetry strip, NOT added to decisionsByTweetId!
    expect(res.focalTweet?.tweetId).toBe(focalId);
    expect(res.focalTweet?.isFocalTweet).toBe(true);
    expect(res.focalTweet?.replyRestriction).toBe('following');
    expect(res.focalTweet?.editCount).toBe(1);
    expect(res.focalTweet?.retweetCount).toBe(20);
    expect(res.decisionsByTweetId[focalId]).toBeUndefined();
    expect(res.decisionsByTweetId[replyId]?.decision.blocked).toBe(false);
    expect(res.decisionsByTweetId[discoverTweetId]).toBeUndefined();

    const remainingIds =
      detailPayload.data.threaded_conversation_with_injections_v2.instructions[0]!.entries.map(
        (e) => e.entryId
      );
    expect(remainingIds).toEqual([
      `tweet-${focalId}`,
      `tweet-${replyId}`,
      'cursor-bottom-1',
    ]);

    // Home timeline module stripping (who-to-follow, communities-to-join, premium-upsell)
    const homePayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  { entryId: 'who-to-follow-123', content: { items: [] } },
                  { entryId: 'communities-to-join-456', content: { items: [] } },
                  { entryId: 'premium-upsell-789', content: { itemContent: {} } },
                  { entryId: 'cursor-bottom-home', content: { value: 'tok' } },
                ],
              },
            ],
          },
        },
      },
    };
    const homeRes = processGraphqlResponsePayload(
      homePayload,
      'https://x.com/i/api/graphql/xyz/HomeTimeline',
      '/home',
      config
    );
    expect(homeRes.modified).toBe(true);
    expect(homeRes.clutterStrippedCount).toBe(3);
    expect(
      homePayload.data.home.home_timeline_urt.instructions[0]!.entries.map(
        (e) => e.entryId
      )
    ).toEqual(['cursor-bottom-home']);
  });

  it('manages Top Signal TTL/pinning, Author Content Diet, AboutAccount takeover detection, DryRun & all 10 locales', () => {
    // Top Signals
    const gemTweet = makeTweet({ tweetId: '9001' });
    const gemRep = evaluateTweetXRay(gemTweet, { nowMs: NOW });
    const entry1 = toTopSignalEntry(gemTweet, gemRep, NOW - 50 * 3_600_000)!;
    const pinnedEntry = {
      ...toTopSignalEntry(
        makeTweet({ tweetId: '9002' }),
        gemRep,
        NOW - 72 * 3_600_000
      )!,
      pinned: true,
    };
    const freshEntry = toTopSignalEntry(
      makeTweet({ tweetId: '9003' }),
      gemRep,
      NOW - 2 * 3_600_000
    )!;

    const merged = upsertTopSignalEntries([], [entry1, pinnedEntry, freshEntry], NOW);
    // entry1 (50h old unpinned) pruned; pinnedEntry (72h old pinned) + freshEntry kept!
    expect(merged.map((e) => e.tweetId)).toEqual(['9002', '9003']);
    expect(pruneExpiredTopSignals(merged, NOW)).toHaveLength(2);

    // Author Content Diet
    const dietSamples = [
      makeTweet({ tweetId: '1', urls: ['https://example.com'] }),
      makeTweet({ tweetId: '2', retweetedText: 'rt' }),
      makeTweet({ tweetId: '3', isReply: true, inReplyToUserId: '99999' }),
      makeTweet({ tweetId: '4' }),
    ];
    const diet = computeAuthorContentDiet('10001', dietSamples);
    expect(diet).toEqual({
      sampleCount: 4,
      originalPct: 50,
      retweetPct: 25,
      replyPct: 25,
      externalLinkPct: 25,
    });

    // AboutAccount dormant takeover detection (10y old account + verified 3 days ago + 7 username changes)
    const aboutPayload = {
      data: {
        user_result_by_rest_id: {
          result: {
            rest_id: '445566',
            legacy: { screen_name: 'crypto_whale_vip' },
            about_profile: {
              account_based_in: 'Nigeria',
              created_country: 'United States',
              username_changes: {
                count: 7,
                last_changed_at_msec: NOW - 2 * 86_400_000,
              },
              verification_info: {
                verified_since_msec: NOW - 3 * 86_400_000,
              },
            },
          },
        },
      },
    };
    const about = extractAboutAccountFromGraphql(
      aboutPayload,
      '445566',
      'crypto_whale_vip',
      3650,
      NOW
    );
    expect(about).not.toBeNull();
    expect(about?.basedIn).toBe('Nigeria');
    expect(about?.usernameChangeCount).toBe(7);
    expect(about?.isDormantTakeoverSuspect).toBe(true);
    const cache = upsertAboutAccountCache({}, about!, NOW);
    expect(cache['445566']?.basedIn).toBe('Nigeria');

    // Dry-run sandbox returns postXRay
    const dry = evaluateDryRun(
      {
        text: 'Open source guide https://tool.dev?ref=aff1',
        viewCount: 15_000,
        favoriteCount: 100,
        bookmarkCount: 60,
        followersCount: 800,
        createdAtMs: NOW - 25 * 60_000,
        nowMs: NOW,
      },
      createDefaultConfig('standard')
    );
    expect(dry.postXRay.isEarlyBreakout).toBe(true);
    expect(dry.postXRay.isBookmarkGem).toBe(true);
    expect(dry.postXRay.affiliateParams).toEqual(['ref=aff1']);

    // All 10 locales provide non-empty PostXRayMessages & plain-language explanations
    for (const loc of SUPPORTED_LOCALES) {
      const m = getPostXRayMessages(loc);
      expect(m.justNow.length).toBeGreaterThan(0);
      expect(m.velocityLabel(m.perMin('1.1k')).length).toBeGreaterThan(0);
      expect(m.earlyBreakout('10x').length).toBeGreaterThan(0);
      expect(m.bookmarkGem('50%').length).toBeGreaterThan(0);
      expect(m.lowReplyViral(4).length).toBeGreaterThan(0);
      expect(m.lateCopypasta('alice', m.deltaMinutes(25)).length).toBeGreaterThan(0);
      expect(m.explainEarlyBreakout(20, '10x').length).toBeGreaterThan(0);
      expect(m.explainBookmarkGem('50', '100', '50%').length).toBeGreaterThan(0);
      expect(m.explainLowReplyViral('28k', 4).length).toBeGreaterThan(0);
      expect(m.explainHollowLikes('900', '2.5k', '0').length).toBeGreaterThan(0);
      expect(m.replySniperReason('2.1').length).toBeGreaterThan(0);
    }
  });

  it('detects 🎯 High-Traffic Low-Reply main posts, captures them in Top Signal, and vetoes locked/promoted/reply posts', () => {
    // 1. Calm high-reach main post (3 hours old, 28k views, 95 likes, 12 bookmarks, 4 replies) -> hits low_reply_viral!
    const lowReplyPost = makeTweet({
      tweetId: makeSnowflakeId(NOW - 180 * 60_000),
      createdAtMs: NOW - 180 * 60_000,
      viewCount: 28_000,
      favoriteCount: 95,
      bookmarkCount: 12,
      replyCount: 4,
      quoteCount: 2,
    });
    const zhReport = evaluateTweetXRay(lowReplyPost, {
      locale: 'zh-CN',
      nowMs: NOW,
      sensitivity: 'strict',
    });
    expect(zhReport.isEarlyBreakout).toBe(false);
    expect(zhReport.isBookmarkGem).toBe(false);
    expect(zhReport.isLowReplyViral).toBe(true);
    expect(zhReport.inlineSignals.map((s) => s.id)).toEqual([
      'low_reply_viral',
    ]);
    expect(zhReport.inlineSignals[0]?.label).toBe('🎯 高流低评 4评');

    const enReport = evaluateTweetXRay(lowReplyPost, {
      locale: 'en',
      nowMs: NOW,
      sensitivity: 'strict',
    });
    expect(enReport.inlineSignals[0]?.label).toBe('🎯 High views · 4 replies');

    // Captured into Top Signal Radar even when neither Breakout nor Bookmark Gem
    const entry = toTopSignalEntry(lowReplyPost, zhReport, NOW);
    expect(entry).not.toBeNull();
    expect(entry?.isLowReplyViral).toBe(true);
    expect(entry?.replyCount).toBe(4);
    const merged = upsertTopSignalEntries([], [entry!], NOW);
    expect(merged[0]?.isLowReplyViral).toBe(true);
    expect(merged[0]?.replyCount).toBe(4);

    // 2. Strictly vetoed when author locked replies (conversation_control)
    const lockedPost = makeTweet({
      ...lowReplyPost,
      replyRestriction: 'mentioned',
    });
    const lockedReport = evaluateTweetXRay(lockedPost, {
      locale: 'zh-CN',
      nowMs: NOW,
    });
    expect(lockedReport.isLowReplyViral).toBe(false);
    expect(
      lockedReport.inlineSignals.some((s) => s.id === 'reply_restricted')
    ).toBe(true);

    // 3. Strictly vetoed on promoted ads & ordinary replies
    const adReport = evaluateTweetXRay(
      makeTweet({ ...lowReplyPost, isPromoted: true }),
      { locale: 'en', nowMs: NOW }
    );
    expect(adReport.isLowReplyViral).toBe(false);

    const replyReport = evaluateTweetXRay(
      makeTweet({ ...lowReplyPost, scene: 'reply', isReply: true }),
      { locale: 'en', nowMs: NOW }
    );
    expect(replyReport.isLowReplyViral).toBe(false);
  });
});

/**
 * KeepXClean v0.3.0 — Tier 4 Realistic End-to-End User Workloads (`T4-V3-01` .. `T4-V3-12`)
 *
 * 12 multi-step opaque-box user journeys exercising full session lifecycles across
 * `packages/shared`, `apps/server` (SQLite D1), `apps/extension` (Background, MAIN/ISOLATED,
 * React Options UI), and `apps/web` (`keepxclean.com`).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as Shared from '@keepxclean/shared';
import { describe, expect, it, setTestTier } from './harness';
import {
  applyServerMigrations,
  bootBackgroundHarness,
  bootV030PageInterceptorHarness,
  buildAddToModulePayload,
  buildBookmarksTimelinePayload,
  buildConversationThreadDetailPayload,
  buildListTimelinePayload,
  buildUserArticlesPayload,
  buildV030GraphqlTweetEntry,
  collectRecursiveKeys,
  createLegacyV020ConfigFixture,
  createSqliteD1Adapter,
  encodeSnowflakeTweetId,
  findDryRunSandboxPanel,
  findKeywordExcludeWordsControl,
  findSuspectedFpChip,
  makeV030Author,
  makeV030Tweet,
  mountExtensionComponent,
  reconstructCloudSyncPayload,
  REPO_ROOT,
  requireFile,
  requireModule,
  setReactInputValue,
  V030_GRAPHQL_URLS,
  validateBrandLogoSvg,
  validateBrandTokens,
} from './fixtures/v030-helpers';
import { CWS_EXTENSION_ID } from './fixtures/data';

setTestTier(4);

describe('Tier 4: KeepXClean v0.3.0 Realistic End-to-End User Workloads', () => {
  // -------------------------------------------------------------------------
  // T4-V3-01: Multi-Year Historical SearchTimeline Archive Session vs Live Burst
  // -------------------------------------------------------------------------
  it('T4-V3-01: Multi-year historical SearchTimeline archive session (20 tweets across 2021–2026 in <2s) vs real 1-hour bot burst', async () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.interceptionMode = 'strip';
    const pi = await bootV030PageInterceptorHarness({
      url: 'https://x.com/search?q=from%3Arust_historian',
      config: cfg,
    });
    try {
      const archiveAuthor = {
        restId: 'rust-historian-1',
        screenName: 'rust_historian',
        followersCount: 1500,
        dailyTweetRate: 18,
        accountAgeDays: 2000,
      };

      // 20 archive tweets spanning 2021..2026 arrive in <2s exposure time
      const archiveEntries = Array.from({ length: 20 }, (_, i) => {
        const ts = Date.UTC(2021 + Math.floor(i / 4), (i * 3) % 12, 10, 14, 0, 0);
        return buildV030GraphqlTweetEntry({
          tweetId: encodeSnowflakeTweetId(ts, i),
          tweetCreatedAt: new Date(ts).toUTCString(),
          text: `Historical compiler design thread from ${new Date(ts).getUTCFullYear()} (#${i + 1})`,
          author: archiveAuthor,
        });
      });

      const resArchive = await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.search, {
        data: {
          search_by_raw_query: {
            search_timeline: {
              timeline: {
                instructions: [{ type: 'TimelineAddEntries', entries: archiveEntries }],
              },
            },
          },
        },
      });
      const parsedArchive = JSON.parse(resArchive.text);
      expect(
        parsedArchive.data.search_by_raw_query.search_timeline.timeline.instructions[0].entries
      ).toHaveLength(20);

      // Now a spam bot floods 10 tweets within 15 minutes in the same search stream
      const floodBase = Date.UTC(2026, 10, 28, 12, 0, 0);
      const floodEntries = Array.from({ length: 10 }, (_, i) => {
        const ts = floodBase + i * 60_000;
        return buildV030GraphqlTweetEntry({
          tweetId: encodeSnowflakeTweetId(ts, 500 + i),
          tweetCreatedAt: new Date(ts).toUTCString(),
          text: `Spam search flood message #${i + 1}`,
          author: {
            restId: 'search-flood-bot',
            screenName: 'flood_bot',
            followersCount: 40,
            dailyTweetRate: 30,
          },
        });
      });

      const resFlood = await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.search, {
        data: {
          search_by_raw_query: {
            search_timeline: {
              timeline: {
                instructions: [{ type: 'TimelineAddEntries', entries: floodEntries }],
              },
            },
          },
        },
      });
      const parsedFlood = JSON.parse(resFlood.text);
      // Standard slidingWindowMaxTweets = 8 -> first 8 kept, #9 and #10 stripped!
      expect(
        parsedFlood.data.search_by_raw_query.search_timeline.timeline.instructions[0].entries
      ).toHaveLength(8);
    } finally {
      pi.cleanup();
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-02: Multi-Branch TweetDetail Discussion (OP/Viewer/Followed Trust + Pagination + Self-Thread + Nested + Top-Level Cap)
  // -------------------------------------------------------------------------
  it('T4-V3-02: Multi-branch TweetDetail discussion with trusted branch, pagination, Self-Thread, nested sub-replies, top-level flooder (#5), and hard scammer', () => {
    const cfg = Shared.createDefaultConfig('standard'); // maxTopLevelRepliesPerAuthor: 4
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
    cfg.interceptionMode = 'collapse';
    const dupTracker = new Shared.ThreadDuplicateTracker();
    const winTracker = new Shared.SlidingWindowTracker();
    const viewerUid = '777402';

    const focal = {
      tweetId: '2120779465236025353',
      text: '今天聊聊如何系统性解决评论区误屏蔽正常讨论的问题。',
      author: {
        restId: 'op-linheitu',
        screenName: 'linheitu',
        name: 'Lin Heitu',
        followersCount: 15_000,
      },
    };

    const page1 = buildConversationThreadDetailPayload(
      focal,
      [
        // Branch 1: OP participates -> trusted branch
        {
          moduleId: 'mod-op-discussion',
          items: [
            {
              tweetId: '2001',
              text: '补充一张架构草图 2/',
              inReplyToTweetId: '2120779465236025353',
              inReplyToUserId: 'op-linheitu',
              hasMedia: true,
              author: focal.author,
            },
            {
              tweetId: '2002',
              text: '期待！', // short reply by young reader inside OP-trusted branch -> ALLOWED
              inReplyToTweetId: '2001',
              inReplyToUserId: 'op-linheitu',
              author: {
                restId: 'reader-young',
                screenName: 'young_reader',
                accountAgeDays: 3,
                followersCount: 18,
              },
            },
            {
              tweetId: '2003',
              text: '冲土狗 pump.fun/scam2003 百倍金狗', // hard crypto scam inside trusted branch -> STILL BLOCKED!
              inReplyToTweetId: '2001',
              inReplyToUserId: 'op-linheitu',
              author: {
                restId: 'scam-intruder',
                screenName: 'scam_intruder',
                followersCount: 50,
              },
            },
          ],
        },
        // Branch 2: Untrusted branch with nested sub-reply + prolific veteran chatter
        {
          moduleId: 'mod-nested-peer',
          items: [
            {
              tweetId: '2004',
              text: '历史终身日均对老用户确实不太友好，用真实时间戳滑窗合理多了。',
              inReplyToTweetId: '2120779465236025353',
              inReplyToUserId: 'op-linheitu',
              author: {
                restId: 'veteran-user',
                screenName: 'veteran_2012',
                dailyTweetRate: 185, // > 150, but exempted in replies!
                statusesCount: 370_000,
                accountAgeDays: 2000,
                followersCount: 900,
              },
            },
            {
              tweetId: '2005',
              text: '同意', // nested sub-reply to 2004 (!== focalTweetId) -> ALLOWED
              inReplyToTweetId: '2004',
              inReplyToUserId: 'veteran-user',
              author: {
                restId: 'nested-peer',
                screenName: 'nested_peer',
                followersCount: 60,
              },
            },
          ],
        },
      ],
      // 5 independent top-level replies from same unfollowed flooder -> #1..#4 allowed, #5 blocked
      Array.from({ length: 5 }, (_, idx) => ({
        tweetId: `201${idx + 1}`,
        text: `Independent top-level spam reply #${idx + 1} with enough length to pass short filter.`,
        inReplyToTweetId: '2120779465236025353',
        inReplyToUserId: 'op-linheitu',
        author: {
          restId: 'top-flooder-9',
          screenName: 'top_flooder',
          followersCount: 200,
        },
      }))
    );

    const res1 = Shared.processGraphqlResponsePayload(
      page1,
      V030_GRAPHQL_URLS.tweetDetail,
      '/linheitu/status/2120779465236025353',
      cfg,
      null,
      winTracker,
      dupTracker,
      { viewerUid }
    );

    expect(res1.decisionsByTweetId['2001']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2002']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2003']?.decision.blocked).toBe(true);
    expect(res1.decisionsByTweetId['2003']?.decision.ruleId).toBe('cloud_keyword');
    expect(res1.decisionsByTweetId['2004']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2005']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2011']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2014']?.decision.blocked).toBe(false);
    expect(res1.decisionsByTweetId['2015']?.decision.blocked).toBe(true);
    expect(res1.decisionsByTweetId['2015']?.decision.ruleId).toBe('high_frequency_window');

    // Pagination ("Show more replies") on mod-op-discussion inherits trust
    const page2 = buildAddToModulePayload('mod-op-discussion', [
      {
        tweetId: '2020',
        text: '+1',
        inReplyToTweetId: '2120779465236025353',
        inReplyToUserId: 'op-linheitu',
        author: { restId: 'paginated-reader', screenName: 'pag_r', followersCount: 30 },
      },
    ]);
    const res2 = Shared.processGraphqlResponsePayload(
      page2,
      V030_GRAPHQL_URLS.tweetDetail,
      '/linheitu/status/2120779465236025353',
      cfg,
      null,
      winTracker,
      dupTracker,
      { viewerUid }
    );
    expect(res2.decisionsByTweetId['2020']?.decision.blocked).toBe(false);
  });

  // -------------------------------------------------------------------------
  // T4-V3-03: Own-Post Author Session (twid + /Viewer -> page-interceptor -> DomController)
  // -------------------------------------------------------------------------
  it('T4-V3-03: Own-post author session protects reader praise, emojis, screenshots, and follower replies while collapsing funnel bots', async () => {
    const { DomController } = await requireModule<{ DomController: any }>(
      'apps/extension/src/content/dom-controller.ts',
      'DomController'
    );
    const cfg = Shared.createDefaultConfig('strict');
    cfg.interceptionMode = 'collapse';

    const pi = await bootV030PageInterceptorHarness({
      url: 'https://x.com/indie_me/status/40300',
      config: cfg,
      viewerUid: '777403',
    });
    try {
      pi.browser.document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="cell-40301"><article data-testid="tweet"><a href="/u1/status/40301">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="cell-40302"><article data-testid="tweet"><a href="/u2/status/40302">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="cell-40303"><article data-testid="tweet"><a href="/u3/status/40303">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="cell-40304"><article data-testid="tweet"><a href="/u4/status/40304">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="cell-40305"><article data-testid="tweet"><a href="/u5/status/40305">1m</a></article></div>
      `;
      const controller = new DomController();
      controller.start();
      controller.update(cfg, Shared.createDefaultCrowdSnapshot());

      const payload = buildConversationThreadDetailPayload(
        {
          tweetId: '40300',
          text: '发布了新版本，欢迎大家反馈体验！',
          author: { restId: '777403', screenName: 'indie_me', followersCount: 1200 },
        },
        [],
        [
          {
            tweetId: '40301',
            text: '好使！',
            inReplyToTweetId: '40300',
            inReplyToUserId: '777403',
            author: { restId: '84001', screenName: 'u1', followersCount: 25, defaultProfileImage: true },
          },
          {
            tweetId: '40302',
            text: '🎉👏',
            inReplyToTweetId: '40300',
            inReplyToUserId: '777403',
            author: { restId: '84002', screenName: 'u2', followersCount: 40 },
          },
          {
            tweetId: '40303',
            text: '',
            hasMedia: true,
            inReplyToTweetId: '40300',
            inReplyToUserId: '777403',
            author: { restId: '84003', screenName: 'u3', followersCount: 60 },
          },
          {
            tweetId: '40304',
            text: 'Check https://wa.me/15559998888 for VIP signals',
            urls: ['https://wa.me/15559998888'],
            inReplyToTweetId: '40300',
            inReplyToUserId: '777403',
            author: {
              restId: '84004',
              screenName: 'u4',
              followersCount: 50,
              bioUrls: ['https://wa.me/15559998888'],
            },
          },
          {
            tweetId: '40305',
            text: 'Click link in bio 💕',
            inReplyToTweetId: '40300',
            inReplyToUserId: '777403',
            author: {
              restId: '84005',
              screenName: 'u5',
              followersCount: 120,
              bioUrls: ['https://onlyfans.com/funnel_u5'],
            },
          },
        ]
      );

      await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.tweetDetail, payload);
      const evt = pi.processedEvents[pi.processedEvents.length - 1] as any;
      expect(evt.viewerUid).toBe('777403');
      controller.setViewer(evt.viewerUid!);
      controller.ingest(evt.decisionsByTweetId, evt.authorsByScreenName);

      expect(pi.browser.document.querySelector('#cell-40301 article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#cell-40302 article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#cell-40303 article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#cell-40304 article')?.getAttribute('data-kxc-hidden')).toBe('true');
      expect(pi.browser.document.querySelector('#cell-40305 article')?.getAttribute('data-kxc-hidden')).toBe('true');
      controller.dispose?.();
    } finally {
      pi.cleanup();
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-04: Creator Bio Split, 25k-Follower Commentator, Quoted Citation & High-Like Reply vs Slop Farm
  // -------------------------------------------------------------------------
  it('T4-V3-04: Creator bio split, 25k-follower cliche exemption, quoted-citation discussion, and high-like reply vs funnel & slop bots', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

    // 1. Indie artist with linktr.ee + thoughtful reply -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-404',
          inReplyToTweetId: 'f-404',
          text: 'We used SDF font rendering to keep glyph edges crisp at arbitrary zoom levels.',
          author: makeV030Author({
            followersCount: 340,
            bioUrls: ['https://linktr.ee/sdf_artist'],
          }),
        }),
        cfg
      ).blocked
    ).toBe(false);

    // 2. 25,000-follower tech columnist using cliche opener -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '冷知识：TCP TIME_WAIT 状态在高并发短连接网关下的演进方案。',
          author: makeV030Author({ followersCount: 25_000 }),
        }),
        cfg
      ).blocked
    ).toBe(false);

    // 3. Low-follower reader critiquing cliche inside 「…」 -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-404',
          inReplyToTweetId: 'f-404',
          text: '每次看到「熬夜整理」这四个字就知道大概率是搬运贴。',
          author: makeV030Author({ followersCount: 150 }),
        }),
        cfg
      ).blocked
    ).toBe(false);

    // 4. Viral 120-like 2-char reply -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-404',
          inReplyToTweetId: 'f-404',
          text: '精辟',
          favoriteCount: 120,
          viewCount: 8_000,
          author: makeV030Author({ followersCount: 90 }),
        }),
        cfg
      ).blocked
    ).toBe(false);

    // 5. Low-follower cliche farm (500 followers) on timeline -> BLOCKED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '冷知识：99%的人都不知道这个赚钱秘密！',
          author: makeV030Author({ followersCount: 500 }),
        }),
        cfg
      ).blocked
    ).toBe(true);
  });

  // -------------------------------------------------------------------------
  // T4-V3-05: Protected-Author Quote Tweet Debunking Wave
  // -------------------------------------------------------------------------
  it('T4-V3-05: Protected-author Quote Tweet debunking wave allows substantive QTs while blocking pure RTs, emoji QTs, local_blocklist & custom domains', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.interceptionMode = 'strip';
    cfg.whitelistUids['wl-auditor'] = { uid: 'wl-auditor', screenName: 'auditor', addedAt: 1 };
    cfg.localBlocklistUids['manual-scam-9'] = { uid: 'manual-scam-9', screenName: 'ms9', addedAt: 1 };
    cfg.rules.domainFilter.items = [
      { id: 'dom-5', domain: 'drainer-link.xyz', enabled: true },
    ];
    const snap: Shared.CrowdBlockSnapshot = {
      counts: { 'crowd-scam-5': { c: 9, t: 'scam' } },
      updatedAt: 1,
    };

    const spamQuoted = {
      tweetId: '5000',
      text: 'Comment "CLAIM" and I will DM you free tokens! Must be following me',
      author: { restId: 'crowd-scam-5', screenName: 'scam5', followersCount: 40 },
    };
    const followedSec = {
      restId: 'followed-sec',
      screenName: 'sec_lead',
      following: true,
      followersCount: 8000,
    };

    const payload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  // 1. Followed substantive QT -> KEEP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5001',
                    text: 'Security alert: this account is running a fake airdrop phishing campaign.',
                    author: followedSec,
                    quotedTweet: spamQuoted,
                  }),
                  // 2. Whitelisted substantive QT -> KEEP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5002',
                    text: 'Confirmed wallet drainer contract in their bio link.',
                    author: { restId: 'wl-auditor', screenName: 'auditor', following: false },
                    quotedTweet: spamQuoted,
                  }),
                  // 3. Followed single-emoji QT -> STRIP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5003',
                    text: '👀',
                    author: followedSec,
                    quotedTweet: spamQuoted,
                  }),
                  // 4. Followed pure RT -> STRIP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5004',
                    text: 'RT @scam5: Comment "CLAIM" and I will DM you!',
                    author: followedSec,
                    retweetedTweet: spamQuoted,
                  }),
                  // 5. Followed substantive QT of manual local_blocklist -> STRIP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5005',
                    text: 'Even substantive QTs of manually blocked accounts stay hidden.',
                    author: followedSec,
                    quotedTweet: {
                      tweetId: '5005-q',
                      text: 'Hello',
                      author: { restId: 'manual-scam-9', screenName: 'ms9' },
                    },
                  }),
                  // 6. Followed substantive QT of user custom domainFilter -> STRIP
                  buildV030GraphqlTweetEntry({
                    tweetId: '5006',
                    text: 'Quoting a post containing user-muted external domain.',
                    author: followedSec,
                    quotedTweet: {
                      tweetId: '5006-q',
                      text: 'Visit site',
                      urls: ['https://drainer-link.xyz/claim'],
                      author: { restId: 'clean-u6', screenName: 'cu6' },
                    },
                  }),
                ],
              },
            ],
          },
        },
      },
    };

    const res = Shared.processGraphqlResponsePayload(
      payload,
      V030_GRAPHQL_URLS.forYou,
      '/home',
      cfg,
      snap
    );
    const keptIds = (payload.data.home.home_timeline_urt.instructions[0] as any).entries.map(
      (e: any) => e.entryId
    );
    expect(keptIds).toEqual(['tweet-5001', 'tweet-5002']);
    expect(res.interceptedLogs).toHaveLength(4);
  });

  // -------------------------------------------------------------------------
  // T4-V3-06: Institutional Breaking News + zh/ja Script Correction + Tightened Impersonator
  // -------------------------------------------------------------------------
  it('T4-V3-06: Institutional Business/Government breaking thread + zh/ja Kanji script correction + tightened impersonator check', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh', 'en'],
    };
    const winTracker = new Shared.SlidingWindowTracker();
    const t0 = Date.UTC(2026, 10, 28, 8, 0, 0);

    // 10 rapid bulletins from grey-badge Government agency -> ALL allowed
    for (let i = 1; i <= 10; i++) {
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(t0 + i * 15_000, i),
          createdAtMs: t0 + i * 15_000,
          lang: 'ja', // Chinese Kanji bulletin mislabeled as 'ja' by X
          text: `【气象预警更新第 ${i} 号】沿海阵风减弱，轨道交通恢复正常运行。`,
          author: makeV030Author({
            restId: 'gov-agency-6',
            verifiedType: 'Government',
            accountAgeDays: 4,
            dailyTweetRate: 300,
            followersCount: 200,
          }),
        }),
        cfg,
        null,
        winTracker
      );
      expect(dec.blocked).toBe(false);
    }

    // Ordinary reader sharing display name with famous OP -> allowed; young lookalike -> blocked
    const focalAuthor = {
      restId: 'op-kevin',
      screenName: 'kevin_zhang_ai',
      name: 'Kevin Zhang',
      followersCount: 120_000,
    };
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-6',
          inReplyToTweetId: 'f-6',
          focalAuthor,
          text: 'Very helpful breakdown of KV-cache quantization, thanks!',
          author: makeV030Author({
            restId: 'real-kevin-dev',
            screenName: 'rust_systems_kz',
            name: 'Kevin Zhang',
            accountAgeDays: 900,
            followersCount: 410,
          }),
        }),
        cfg
      ).blocked
    ).toBe(false);

    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-6',
          inReplyToTweetId: 'f-6',
          focalAuthor,
          text: 'DM me on Telegram for private group access!',
          author: makeV030Author({
            restId: 'fake-kevin-bot',
            screenName: 'kevin_zhang_a1',
            name: 'Kevin Zhang',
            accountAgeDays: 3,
            followersCount: 12,
          }),
        }),
        cfg
      ).ruleId
    ).toBe('impersonation');
  });

  // -------------------------------------------------------------------------
  // T4-V3-07: /i/bookmarks + /i/lists/* + /<user>/articles Multi-Scene Navigation Session
  // -------------------------------------------------------------------------
  it('T4-V3-07: Multi-scene session across /i/bookmarks (ad-only), /i/lists/* (bypass -> collapse -> strip), and /<user>/articles (badge_only)', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.interceptionMode = 'strip';
    cfg.rules.keywords.items = [
      { id: 'kw-7', pattern: 'saved-alpha', isRegex: false, scopes: ['text'], enabled: true },
    ];

    // Step 1: /i/bookmarks -> saved-alpha kept, promoted ad stripped
    const bmPayload = buildBookmarksTimelinePayload([
      {
        tweetId: '701',
        text: 'My bookmarked note with saved-alpha and #a #b #c #d #e',
        hashtags: ['a', 'b', 'c', 'd', 'e'],
        author: { restId: 'u-701', screenName: 'u701', followersCount: 30 },
      },
      {
        tweetId: '702',
        text: 'Bookmark ad',
        isPromoted: true,
        author: { restId: 'u-702', screenName: 'u702', followersCount: 50000 },
      },
    ]);
    const bmRes = Shared.processGraphqlResponsePayload(
      bmPayload,
      V030_GRAPHQL_URLS.bookmarks,
      '/i/bookmarks',
      cfg
    );
    expect(bmRes.decisionsByTweetId['701']?.decision.blocked).toBe(false);
    expect(bmRes.decisionsByTweetId['702']?.decision.action).toBe('strip');

    // Step 2: /i/lists/99 -> bypass -> collapse -> strip
    const makeListSample = () =>
      buildListTimelinePayload([
        {
          tweetId: '710',
          text: 'Comment "FREE" and I will DM you the secret bundle! Must be following me',
          author: { restId: 'u-710', screenName: 'u710', followersCount: 80 },
        },
      ]);

    cfg.sceneModes!.lists = 'bypass';
    const rBypass = Shared.processGraphqlResponsePayload(
      makeListSample(),
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/99',
      cfg
    );
    expect(rBypass.decisionsByTweetId['710']?.decision.blocked).toBe(false);

    cfg.sceneModes!.lists = 'collapse';
    const rCollapse = Shared.processGraphqlResponsePayload(
      makeListSample(),
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/99',
      cfg
    );
    expect(rCollapse.decisionsByTweetId['710']?.decision.action).toBe('collapse');
    expect(rCollapse.modified).toBe(false);

    cfg.sceneModes!.lists = 'strip';
    const rStrip = Shared.processGraphqlResponsePayload(
      makeListSample(),
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/99',
      cfg
    );
    expect(rStrip.decisionsByTweetId['710']?.decision.action).toBe('strip');
    expect(rStrip.modified).toBe(true);

    // Step 3: /linheitu/articles -> profile badge_only
    const artRes = Shared.processGraphqlResponsePayload(
      buildUserArticlesPayload([
        {
          tweetId: '720',
          text: 'Article with saved-alpha keyword',
          author: { restId: 'u-720', screenName: 'linheitu', followersCount: 5000 },
        },
      ]),
      V030_GRAPHQL_URLS.userArticles,
      '/linheitu/articles',
      cfg
    );
    expect(artRes.decisionsByTweetId['720']?.decision.blocked).toBe(false);
    expect(artRes.decisionsByTweetId['720']?.decision.action).toBe('badge_only');
  });

  // -------------------------------------------------------------------------
  // T4-V3-08: Server + Client crowdBlock Ecosystem (50-UID Batch Import + Subjective Debate vs Objective Scam)
  // -------------------------------------------------------------------------
  it('T4-V3-08: Server + Client crowdBlock ecosystem filters 50-UID batch-import & subjective "other" noise while enforcing objective scam/spam tags', async () => {
    const d1 = createSqliteD1Adapter();
    try {
      await applyServerMigrations(d1, { requireMigration0004: true });
      const { app } = await requireModule<{ app: any }>(
        'apps/server/src/index.ts',
        'server Hono app'
      );

      // 4 users batch-import 50 private numeric blocklist UIDs (including '8010001')
      const batchUids = [
        '8010001',
        ...Array.from({ length: 49 }, (_, i) => String(8_100_010 + i)),
      ];
      for (let u = 1; u <= 4; u++) {
        const res = await app.request(
          'https://api.keepxclean.com/v1/blocks/batch-import',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'CF-Connecting-IP': `198.51.140.${u}`,
            },
            body: JSON.stringify({
              reporterUidHash: `w8_batch_${u}_0123456789abcdef`,
              reporterAccountAgeDays: 400,
              targetUids: batchUids,
            }),
          },
          { DB: d1 }
        );
        expect(res.status).toBe(200);
      }

      // 3 users also manually report '8010001' as 'other'
      for (let u = 1; u <= 3; u++) {
        await app.request(
          'https://api.keepxclean.com/v1/blocks/report',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'CF-Connecting-IP': `198.51.141.${u}`,
            },
            body: JSON.stringify({
              reporterUidHash: `w8_other_${u}_0123456789abcdef`,
              reporterAccountAgeDays: 400,
              targetUid: '8010001',
              targetScreenName: 'tech_debater',
              tag: 'other',
            }),
          },
          { DB: d1 }
        );
      }

      // 4 users report '8020002' as 'scam' and 3 users report '8030003' as 'bot'
      for (let u = 1; u <= 4; u++) {
        await app.request(
          'https://api.keepxclean.com/v1/blocks/report',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'CF-Connecting-IP': `198.51.142.${u}`,
            },
            body: JSON.stringify({
              reporterUidHash: `w8_scam_${u}_0123456789abcdef`,
              reporterAccountAgeDays: 400,
              targetUid: '8020002',
              targetScreenName: 'wallet_drainer',
              tag: 'scam',
            }),
          },
          { DB: d1 }
        );
      }
      for (let u = 1; u <= 3; u++) {
        await app.request(
          'https://api.keepxclean.com/v1/blocks/report',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'CF-Connecting-IP': `198.51.143.${u}`,
            },
            body: JSON.stringify({
              reporterUidHash: `w8_bot_${u}_0123456789abcdef`,
              reporterAccountAgeDays: 400,
              targetUid: '8030003',
              targetScreenName: 'spam_bot_803',
              tag: 'bot',
            }),
          },
          { DB: d1 }
        );
      }

      const snapRes = await app.request(
        'https://api.keepxclean.com/v1/snapshot.json?fresh=1',
        { method: 'GET' },
        { DB: d1 }
      );
      const snap = (await snapRes.json()) as Shared.CrowdBlockSnapshot;
      expect(snap.counts['8010001']).toBeUndefined();
      expect(snap.counts['8100010']).toBeUndefined();
      expect(snap.counts['8020002']).toMatchObject({ c: 4, t: 'scam' });
      expect(snap.counts['8030003']).toMatchObject({ c: 3, t: 'bot' });

      const statsRes = await app.request(
        'https://api.keepxclean.com/v1/stats',
        { method: 'GET' },
        { DB: d1 }
      );
      const stats = (await statsRes.json()) as Record<string, any>;
      expect(stats.activeCrowdBlocked).toBe(2);
      expect(stats.totalFlaggedAccounts).toBe(52);

      // Client evaluation against the live D1 snapshot
      const cfg = Shared.createDefaultConfig('standard');
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ author: makeV030Author({ restId: '8010001', followersCount: 400 }) }),
          cfg,
          snap
        ).blocked
      ).toBe(false);
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ author: makeV030Author({ restId: '8020002', followersCount: 400 }) }),
          cfg,
          snap
        ).ruleId
      ).toBe('crowd_block');
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ author: makeV030Author({ restId: '8030003', followersCount: 400 }) }),
          cfg,
          snap
        ).ruleId
      ).toBe('crowd_block');
    } finally {
      d1.close();
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-09: Legacy v0.2.0 -> v0.3.0 Upgrade Across Presets vs Custom + Backup + Multi-Device Sync
  // -------------------------------------------------------------------------
  it('T4-V3-09: v0.2.0 -> v0.3.0 upgrade across light/standard/strict vs custom with backup preservation and chrome.storage.sync', async () => {
    for (const preset of ['light', 'standard', 'strict'] as const) {
      const bg = await bootBackgroundHarness({
        local: { [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture(preset) },
      });
      try {
        const stateRes = await bg.sendCommand({ type: 'state.get' });
        expect(stateRes.ok).toBe(true);
        const cfg = (stateRes as any).data.config as Shared.FilterConfig;
        expect(cfg.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(cfg.preset).toBe(preset);
        expect(cfg.rules.highFrequency.maxDailyTweets).toBe(
          preset === 'light' ? 200 : preset === 'standard' ? 150 : 80
        );
        expect(cfg.whitelistUids['8800222']).toBeDefined();
        expect(cfg.localBlocklistUids['9900111']).toBeDefined();
        expect(cfg.rules.keywords.items[0]!.id).toBe('legacy-custom-kw-1');

        const backup = bg.chromeEnv.localStore.kxc_pre_ui_config_backup as
          | { savedAt?: number; config?: Record<string, any> }
          | undefined;
        expect(backup).toBeDefined();
        expect(typeof backup?.savedAt).toBe('number');
        expect(backup?.config?.rules?.highFrequency?.maxDailyTweets).toBe(
          preset === 'light' ? 80 : preset === 'standard' ? 45 : 25
        );

        await bg.sendCommand({ type: 'cloudSync.enable' });
        const { config: synced } = reconstructCloudSyncPayload(bg.chromeEnv.syncStore);
        expect(synced.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      } finally {
        await bg.cleanup();
      }
    }

    const bgCustom = await bootBackgroundHarness({
      local: { [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture('custom') },
    });
    try {
      const customStateRes = await bgCustom.sendCommand({ type: 'state.get' });
      expect(customStateRes.ok).toBe(true);
      const cfg = bgCustom.chromeEnv.localStore[
        Shared.STORAGE_KEYS.CONFIG
      ] as Shared.FilterConfig;
      expect(cfg.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      expect(cfg.preset).toBe('custom');
      expect(cfg.rules.highFrequency.maxDailyTweets).toBe(37);
      const customBackup = bgCustom.chromeEnv.localStore.kxc_pre_ui_config_backup as
        | { savedAt?: number; config?: Record<string, any> }
        | undefined;
      expect(customBackup?.config?.rules?.highFrequency?.maxDailyTweets).toBe(37);
    } finally {
      await bgCustom.cleanup();
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-10: False-Positive Recovery Loop (#/history Suspected FP -> Allowlist + ExcludeWords + Dry-Run Backtest)
  // -------------------------------------------------------------------------
  it('T4-V3-10: False-positive recovery loop — #/history Suspected FP triage -> Allowlist + #/keywords excludeWords + #/rules Dry-Run verification', async () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.rules.keywords.items = [
      {
        id: 'kw-broad-drop',
        pattern: 'drop',
        isRegex: false,
        scopes: ['text'],
        enabled: true,
      },
    ];

    // Step 1: High-follower follower gets caught by broad 'drop' keyword
    const fpTweet = makeV030Tweet({
      tweetId: '1001',
      scene: 'reply',
      isReply: true,
      focalTweetId: 'f-10',
      inReplyToTweetId: 'f-10',
      text: 'Frame drop fixed in v2.4!',
      favoriteCount: 95,
      viewCount: 4000,
      author: makeV030Author({
        restId: '9400101',
        screenName: 'gamedev_friend',
        name: 'GameDev Friend',
        followersCount: 14_000,
        followedBy: true,
      }),
    });
    const initialDec = Shared.evaluateTweet(fpTweet, cfg);
    expect(initialDec.blocked).toBe(true);
    expect(initialDec.suspectedFalsePositive).toBe(true);

    // Step 2: Review in #/history Suspected False Positives view & 1-click Allowlist
    const uiState = {
      config: cfg,
      stats: { todayBlocked: 2, totalBlocked: 2, byRule: { keyword: 2 }, dailyHistory: [] },
      logs: [
        {
          id: 'log-1000',
          tweetId: '1000',
          authorUid: '9400999',
          authorScreenName: 'airdrop_spam_bot',
          authorName: 'Airdrop Spam Bot',
          tweetSnippet: 'Claim free token drop now!',
          scene: 'timeline' as const,
          ruleId: 'keyword' as const,
          reasonText: initialDec.reasonText ?? 'Keyword',
          timestamp: Date.now() - 1000,
          suspectedFalsePositive: false,
        },
        {
          id: 'log-1001',
          tweetId: '1001',
          authorUid: '9400101',
          authorScreenName: 'gamedev_friend',
          authorName: 'GameDev Friend',
          tweetSnippet: fpTweet.text,
          scene: 'reply' as const,
          ruleId: 'keyword' as const,
          reasonText: initialDec.reasonText ?? 'Keyword',
          timestamp: Date.now(),
          suspectedFalsePositive: true,
          suspectedSignals: initialDec.suspectedSignals,
        },
      ],
      snapshot: Shared.createDefaultCrowdSnapshot(),
      operations: [],
      health: { status: 'ok', consecutiveZeroCount: 0 },
    };

    const mountedHist = await mountExtensionComponent(
      async () =>
        (
          await requireModule<{ HistoryPage: any }>(
            'apps/extension/src/features/history/HistoryPage.tsx',
            'HistoryPage'
          )
        ).HistoryPage,
      uiState,
      {
        url: 'chrome-extension://kxc-e2e-extension/options.html#/history',
        onCommand: (action, cur) => {
          if (action.type === 'account.save' && action.list === 'white' && action.entry) {
            const entry = action.entry as Shared.AccountListEntry;
            (cur.config as any).whitelistUids[entry.uid] = entry;
            cfg.whitelistUids[entry.uid] = entry;
          }
        },
      }
    );
    try {
      const chip = findSuspectedFpChip(mountedHist.document);
      expect(chip).not.toBeNull();
      expect(mountedHist.document.querySelectorAll('tbody tr')).toHaveLength(2);
      await mountedHist.click(chip!);
      expect(mountedHist.document.querySelectorAll('tbody tr')).toHaveLength(1);
      const allowBtn = Array.from(
        mountedHist.document.querySelectorAll<HTMLButtonElement>('tbody tr button')
      ).find((b) => /allow|白名单|放行/i.test(b.textContent ?? ''));
      expect(allowBtn).toBeDefined();
      await mountedHist.click(allowBtn!);
      expect(cfg.whitelistUids['9400101']).toBeDefined();
      expect(cfg.whitelistUids['9400999']).toBeUndefined();
    } finally {
      await mountedHist.cleanup();
    }

    // Step 3: Add excludeWords: ['frame drop'] & verify in Dry-Run Sandbox on #/rules
    cfg.rules.keywords.items[0]!.excludeWords = ['frame drop'];
    uiState.config = cfg;
    const mountedRules = await mountExtensionComponent(
      async () =>
        (
          await requireModule<{ RulesPage: any }>(
            'apps/extension/src/features/rules/RulesPage.tsx',
            'RulesPage'
          )
        ).RulesPage,
      uiState,
      {
        url: 'chrome-extension://kxc-e2e-extension/options.html#/rules',
      }
    );
    try {
      const panel = findDryRunSandboxPanel(mountedRules.document);
      expect(panel).not.toBeNull();

      const input = panel!.querySelector<HTMLTextAreaElement | HTMLInputElement>(
        '[data-kxc-sandbox-text="true"], textarea, input[type="text"]'
      )!;
      await mountedRules.act(() => {
        setReactInputValue(mountedRules.window, input, 'Frame drop fixed in v2.4!');
      });
      expect(/allowed|passes|放行|通过/i.test(panel!.textContent ?? '')).toBe(true);
    } finally {
      await mountedRules.cleanup();
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-11: 10-Locale End-to-End Localization Switch Across Engine, Options UI & CWS _locales
  // -------------------------------------------------------------------------
  it('T4-V3-11: 10-locale end-to-end localization switch across Shared Engine, Extension Options UI (#/rules, #/history) & _locales', async () => {
    const i18nMod = await requireModule<{
      setActiveLocaleSetting: (s: string) => void;
    }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

    for (const loc of Shared.SUPPORTED_LOCALES) {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.locale = loc;
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: '#a #b #c #d #e #f',
          hashtagCount: 6,
          author: makeV030Author({ followersCount: 50 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect((dec.reasonText ?? '').trim().length).toBeGreaterThan(0);
    }

    // Mount RulesPage in zh-CN and ja to verify live UI rendering without missing keys
    for (const uiLoc of ['zh-CN', 'ja'] as const) {
      i18nMod.setActiveLocaleSetting(uiLoc);
      const cfg = Shared.createDefaultConfig('standard');
      cfg.locale = uiLoc;
      const mounted = await mountExtensionComponent(
        async () =>
          (
            await requireModule<{ RulesPage: any }>(
              'apps/extension/src/features/rules/RulesPage.tsx',
              'RulesPage'
            )
          ).RulesPage,
        {
          config: cfg,
          stats: { todayBlocked: 0, totalBlocked: 0, byRule: {}, dailyHistory: [] },
          logs: [],
          snapshot: Shared.createDefaultCrowdSnapshot(),
          operations: [],
          health: { status: 'ok', consecutiveZeroCount: 0 },
        },
        { url: 'chrome-extension://kxc-e2e-extension/options.html#/rules' }
      );
      try {
        expect((mounted.document.body.textContent ?? '').trim().length).toBeGreaterThan(100);
        expect(findDryRunSandboxPanel(mounted.document)).not.toBeNull();
      } finally {
        i18nMod.setActiveLocaleSetting('auto');
        await mounted.cleanup();
      }
    }
  });

  // -------------------------------------------------------------------------
  // T4-V3-12: keepxclean.com (apps/web) v0.3.0 Visitor & Auditor Journey
  // -------------------------------------------------------------------------
  it('T4-V3-12: keepxclean.com visitor & CWS auditor journey across 10 locales, HeroSandbox, BentoGrid, ArchitectureFlow, FAQ & CHANGELOG', async () => {
    const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
    for (const pkgRel of [
      'package.json',
      'packages/shared/package.json',
      'apps/extension/package.json',
      'apps/server/package.json',
      'apps/web/package.json',
    ]) {
      const pkg = JSON.parse(requireFile(pkgRel)) as { version: string };
      expect({ pkgRel, version: pkg.version }).toEqual({ pkgRel, version: rootVer });
    }

    const webCfg = await requireModule<{ CURRENT_VERSION: string }>(
      'apps/web/src/config.ts',
      'web config'
    );
    expect(webCfg.CURRENT_VERSION).toBe(`v${rootVer}`);

    const webLocales = await requireModule<{
      getDictionary: (loc: string) => Record<string, any>;
    }>('apps/web/src/locales/index.ts', 'web locales');
    const { getSandboxData } = await requireModule<{ getSandboxData: (loc: string) => any }>(
      'apps/web/src/components/HeroSandbox/sampleData.ts',
      'HeroSandbox sampleData'
    );
    const { isTweetIntercepted } = await requireModule<{
      isTweetIntercepted: (tweet: any, state: any) => boolean;
    }>('apps/web/src/components/HeroSandbox/types.ts', 'HeroSandbox types');

    const enDict = webLocales.getDictionary('en');
    const enKeys = collectRecursiveKeys(enDict);
    for (const loc of Shared.SUPPORTED_LOCALES) {
      const d = webLocales.getDictionary(loc);
      expect(collectRecursiveKeys(d)).toEqual(enKeys);
      expect(String(d.nav?.downloadCta ?? '')).toContain(rootVer);
      expect(String(d.install?.readyStatus ?? '')).toContain(rootVer);
      expect(String(d.footer?.releaseZip ?? '')).toContain(rootVer);
    }

    // HeroSandbox visitor interaction (10 replies = 7 noisy + 3 clean; 2/5/7/1 preset & scene counts)
    const sandbox = getSandboxData('en');
    expect(sandbox.originalPost.content).toContain(`v${rootVer}`);
    expect(sandbox.replies).toHaveLength(10);
    const noisyReplies = sandbox.replies.filter((r: any) => Boolean(r.filterReason));
    const cleanReplies = sandbox.replies.filter((r: any) => !r.filterReason);
    expect(noisyReplies).toHaveLength(7);
    expect(cleanReplies).toHaveLength(3);

    const allSandboxCategories = {
      impersonator: true,
      ads: true,
      giveaway: true,
      crypto: true,
      duplicate_reply: true,
      grok_summon: true,
      short_reply: true,
    };
    const countIntercepted = (
      preset: 'mild' | 'standard' | 'extreme',
      scene: 'for_you' | 'following'
    ) =>
      sandbox.replies.filter((r: any) =>
        isTweetIntercepted(r, {
          masterEnabled: true,
          preset,
          displayMode: 'folded',
          scene,
          categories: allSandboxCategories,
          whitelistedHandles: new Set(),
          manuallyBlockedIds: new Set(),
          restoredTweetIds: new Set(),
        })
      ).length;

    expect(countIntercepted('mild', 'for_you')).toBe(2);
    expect(countIntercepted('standard', 'for_you')).toBe(5);
    expect(countIntercepted('extreme', 'for_you')).toBe(7);
    expect(countIntercepted('extreme', 'following')).toBe(1);

    const adReply = sandbox.replies.find((r: any) => r.filterReason?.category === 'ads');
    expect(adReply).toBeDefined();
    expect(
      isTweetIntercepted(adReply, {
        masterEnabled: true,
        preset: 'standard',
        displayMode: 'folded',
        scene: 'following',
        categories: allSandboxCategories,
        whitelistedHandles: new Set(),
        manuallyBlockedIds: new Set(),
        restoredTweetIds: new Set(),
      })
    ).toBe(true);

    // BentoGrid preserves v0.2.0 testid + v0.3.0 highlights; FAQ keeps CWS ID; CHANGELOG has [0.3.0]
    expect(requireFile('apps/web/src/components/BentoGrid/BentoGrid.tsx')).toContain(
      'bento-v020-highlights'
    );
    expect(JSON.stringify(enDict.faq?.items?.[2])).toContain(CWS_EXTENSION_ID);
    expect(requireFile('CHANGELOG.md')).toContain(`## [${rootVer}]`);
    expect(requireFile('release/chrome-web-store/SUBMISSION_GUIDE.md')).toContain(rootVer);

    // Brand & permissions compliance
    expect(validateBrandLogoSvg(requireFile('apps/web/public/logo.svg')).valid).toBe(true);
    expect(validateBrandTokens(requireFile('apps/web/src/styles/tokens.css')).valid).toBe(true);
    const wxt = fs.readFileSync(path.join(REPO_ROOT, 'apps/extension/wxt.config.ts'), 'utf8');
    expect(wxt).toContain('keepxclean@keepxclean.com');
  });
});

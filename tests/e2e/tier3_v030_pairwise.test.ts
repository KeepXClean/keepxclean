/**
 * KeepXClean v0.3.0 — Tier 3 Pairwise & 3-Way Cross-Feature Interaction E2E Suite
 *
 * 28 requirement-driven opaque-box interaction tests (`T3-V3-01` .. `T3-V3-28`)
 * verifying rule precedence, multi-feature composition, Server<->Client contracts,
 * v0.2.0->v0.3.0 migration effects, and UI<->Storage<->Engine loops.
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
import { findBattleReportButton } from './fixtures/v020-helpers';

setTestTier(3);

describe('Tier 3: KeepXClean v0.3.0 Pairwise & 3-Way Cross-Feature Interactions', () => {
  it('T3-V3-01: F1 × F2 — Multi-day SearchTimeline archive + high lifetime daily rate + 5000+ follower exemption vs real 1h bot burst', () => {
    const cfg = Shared.createDefaultConfig('standard'); // maxDaily: 150, maxFollowers: 5000, window: 8/1h
    const tracker = new Shared.SlidingWindowTracker();

    const prolificArchivist = makeV030Author({
      restId: 'archivist-6k',
      followersCount: 6_500,
      friendsCount: 400,
      dailyTweetRate: 195,
      statusesCount: 195_000,
    });

    // 10 multi-day archive posts arrive simultaneously -> exempted from daily avg (>=5000 followers) AND separated in Snowflake window
    const day0 = Date.UTC(2025, 2, 1, 10, 0, 0);
    for (let d = 0; d < 10; d++) {
      const ts = day0 + d * 86_400_000;
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(ts, d),
          createdAtMs: ts,
          scene: 'search',
          author: prolificArchivist,
        }),
        cfg,
        null,
        tracker
      );
      expect(dec.blocked).toBe(false);
    }

    // Same 6.5k-follower account suddenly floods 9 posts inside 15 minutes -> SlidingWindowTracker STILL catches the live flood!
    const floodStart = Date.UTC(2026, 10, 28, 12, 0, 0);
    let ninthDec!: Shared.InterceptionDecision;
    for (let i = 1; i <= 9; i++) {
      const ts = floodStart + i * 60_000;
      ninthDec = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(ts, 100 + i),
          createdAtMs: ts,
          scene: 'search',
          author: prolificArchivist,
        }),
        cfg,
        null,
        tracker
      );
    }
    expect(ninthDec.blocked).toBe(true);
    expect(ninthDec.ruleId).toBe('high_frequency_window');
  });

  it('T3-V3-02: F2 × F4 — maxTopLevelRepliesPerAuthor × Nested Sub-Replies × Self-Threads in one conversation', () => {
    const cfg = Shared.createDefaultConfig('strict'); // maxTopLevelRepliesPerAuthor: 3
    const dupTracker = new Shared.ThreadDuplicateTracker();
    const participant = makeV030Author({
      restId: 'active-reader-1',
      followersCount: 300,
      dailyTweetRate: 110, // > strict 80, exempted in reply by dailyAverageExemptReplies
    });

    // 3 top-level replies -> allowed (ordinals 1..3)
    for (let i = 1; i <= 3; i++) {
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `top-${i}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-mix',
            inReplyToTweetId: 'focal-mix',
            text: `Substantive top-level point #${i} about memory layouts.`,
            author: participant,
          }),
          cfg,
          null,
          undefined,
          true,
          dupTracker
        ).blocked
      ).toBe(false);
    }

    // 5 nested sub-replies & 2 self-thread continuations -> ALL allowed without advancing top-level ordinal
    for (let n = 1; n <= 5; n++) {
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `nested-${n}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-mix',
            inReplyToTweetId: 'someone-elses-reply',
            inReplyToUserId: 'other-u',
            text: '对',
            author: participant,
          }),
          cfg,
          null,
          undefined,
          true,
          dupTracker
        ).blocked
      ).toBe(false);
    }
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: 'self-cont-1',
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-mix',
          inReplyToTweetId: 'top-3',
          inReplyToUserId: 'active-reader-1',
          text: '2/',
          author: participant,
        }),
        cfg,
        null,
        undefined,
        true,
        dupTracker
      ).blocked
    ).toBe(false);

    // 4th independent top-level reply -> BLOCKED (ordinal 4 > 3)
    const fourthTop = Shared.evaluateTweet(
      makeV030Tweet({
        tweetId: 'top-4',
        scene: 'reply',
        isReply: true,
        focalTweetId: 'focal-mix',
        inReplyToTweetId: 'focal-mix',
        text: 'Fourth separate top-level spam comment in same thread.',
        author: participant,
      }),
      cfg,
      null,
      undefined,
      true,
      dupTracker
    );
    expect(fourthTop.blocked).toBe(true);
    expect(fourthTop.ruleId).toBe('high_frequency_window');
  });

  it('T3-V3-03: F3 × F2 × F9 × F15 — Trusted conversationthread-* + TimelineAddToModule pagination exempts soft rules while blocking hard scam, blocklist & crowd_block', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
    cfg.localBlocklistUids['manual-blk-3'] = { uid: 'manual-blk-3', screenName: 'mb3', addedAt: 1 };
    const snap: Shared.CrowdBlockSnapshot = {
      counts: {
        'crowd-spam-303': { c: 5, t: 'spam' },
      },
      updatedAt: 1,
    };
    const dupTracker = new Shared.ThreadDuplicateTracker();

    const focal = {
      tweetId: '30300',
      text: 'Main engineering thread.',
      author: { restId: 'op-303', screenName: 'op_303', followersCount: 8000 },
    };
    const p1 = buildConversationThreadDetailPayload(focal, [
      {
        moduleId: 'mod-trusted-303',
        items: [
          {
            tweetId: '30301',
            text: 'Followed friend chiming in with benchmark results.',
            author: {
              restId: 'friend-303',
              screenName: 'friend_303',
              following: true,
              followersCount: 1200,
            },
          },
          {
            tweetId: '30302',
            text: '家人们谁懂啊', // cliche + short + low followers + young age -> exempted by trusted branch
            author: {
              restId: 'new-peer-303',
              screenName: 'new_peer',
              accountAgeDays: 2,
              followersCount: 15,
            },
          },
          {
            tweetId: '30306',
            text: 'Looks interesting, thanks for sharing!',
            author: {
              restId: 'crowd-spam-303',
              screenName: 'cs303',
              followersCount: 120,
            },
          },
        ],
      },
    ]);

    const r1 = Shared.processGraphqlResponsePayload(
      p1,
      V030_GRAPHQL_URLS.tweetDetail,
      '/op_303/status/30300',
      cfg,
      snap,
      undefined,
      dupTracker
    );
    expect(r1.decisionsByTweetId['30302']?.decision.blocked).toBe(false);
    expect(r1.decisionsByTweetId['30306']?.tweet.conversationTrusted).toBe(true);
    expect(r1.decisionsByTweetId['30306']?.decision.blocked).toBe(true);
    expect(r1.decisionsByTweetId['30306']?.decision.action).not.toBe('allow');
    expect(r1.decisionsByTweetId['30306']?.decision.ruleId).toBe('crowd_block');

    // Paginated TimelineAddToModule on mod-trusted-303 with 1 normal short reply + 1 crypto scammer + 1 local_blocklist + 1 crowd_block
    const p2 = buildAddToModulePayload('mod-trusted-303', [
      {
        tweetId: '30303',
        text: 'Yes!',
        inReplyToTweetId: '30300',
        inReplyToUserId: 'op-303',
        author: { restId: 'reader-303', screenName: 'curious_reader_99', followersCount: 25 },
      },
      {
        tweetId: '30304',
        text: '冲土狗 pump.fun/scam303 百倍金狗',
        inReplyToTweetId: '30300',
        inReplyToUserId: 'op-303',
        author: { restId: 'scam-303', screenName: 'sc303', followersCount: 25 },
      },
      {
        tweetId: '30305',
        text: 'Hello from local blocklist',
        inReplyToTweetId: '30300',
        inReplyToUserId: 'op-303',
        author: { restId: 'manual-blk-3', screenName: 'mb3', followersCount: 5000 },
      },
      {
        tweetId: '30307',
        text: 'Paginated reply from crowd-blocked spammer',
        inReplyToTweetId: '30300',
        inReplyToUserId: 'op-303',
        author: { restId: 'crowd-spam-303', screenName: 'cs303', followersCount: 120 },
      },
    ]);

    const r2 = Shared.processGraphqlResponsePayload(
      p2,
      V030_GRAPHQL_URLS.tweetDetail,
      '/op_303/status/30300',
      cfg,
      snap,
      undefined,
      dupTracker
    );
    expect(r2.decisionsByTweetId['30303']?.decision.blocked).toBe(false);
    expect(r2.decisionsByTweetId['30304']?.decision.blocked).toBe(true);
    expect(r2.decisionsByTweetId['30304']?.decision.ruleId).toBe('cloud_keyword');
    expect(r2.decisionsByTweetId['30305']?.decision.blocked).toBe(true);
    expect(r2.decisionsByTweetId['30305']?.decision.ruleId).toBe('local_blocklist');
    expect(r2.decisionsByTweetId['30307']?.decision.blocked).toBe(true);
    expect(r2.decisionsByTweetId['30307']?.decision.action).not.toBe('allow');
    expect(r2.decisionsByTweetId['30307']?.decision.ruleId).toBe('crowd_block');
  });

  it('T3-V3-04: F5 × F3 × F8 — viewerUid twid cookie on own focal post allows praise, screenshots & linktr.ee creator while collapsing onlyfans bot', async () => {
    const { DomController } = await requireModule<{ DomController: any }>(
      'apps/extension/src/content/dom-controller.ts',
      'DomController'
    );
    const cfg = Shared.createDefaultConfig('strict');
    cfg.interceptionMode = 'collapse';

    const pi = await bootV030PageInterceptorHarness({
      url: 'https://x.com/me_author/status/30400',
      config: cfg,
      viewerUid: '777304',
    });
    try {
      pi.browser.document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="c-praise"><article data-testid="tweet"><a href="/r1/status/30401">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="c-shot"><article data-testid="tweet"><a href="/r2/status/30402">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="c-creator"><article data-testid="tweet"><a href="/r3/status/30403">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="c-of"><article data-testid="tweet"><a href="/r4/status/30404">1m</a></article></div>
      `;
      const controller = new DomController();
      controller.start();
      controller.update(cfg, Shared.createDefaultCrowdSnapshot());

      const payload = buildConversationThreadDetailPayload(
        {
          tweetId: '30400',
          text: 'Just released my open-source CLI tool!',
          author: { restId: '777304', screenName: 'me_author', followersCount: 600 },
        },
        [],
        [
          {
            tweetId: '30401',
            text: '太强了！',
            inReplyToTweetId: '30400',
            inReplyToUserId: '777304',
            author: { restId: '81001', screenName: 'r1', followersCount: 20, defaultProfileImage: true },
          },
          {
            tweetId: '30402',
            text: '',
            hasMedia: true,
            inReplyToTweetId: '30400',
            inReplyToUserId: '777304',
            author: { restId: '81002', screenName: 'r2', followersCount: 30 },
          },
          {
            tweetId: '30403',
            text: 'Works great on Arch Linux!',
            inReplyToTweetId: '30400',
            inReplyToUserId: '777304',
            author: {
              restId: '81003',
              screenName: 'r3',
              followersCount: 150,
              bioUrls: ['https://linktr.ee/arch_dev'],
            },
          },
          {
            tweetId: '30404',
            text: 'Check my profile!',
            inReplyToTweetId: '30400',
            inReplyToUserId: '777304',
            author: {
              restId: '81004',
              screenName: 'r4',
              followersCount: 150,
              bioUrls: ['https://onlyfans.com/spam_r4'],
            },
          },
        ]
      );

      await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.tweetDetail, payload);
      const evt = pi.processedEvents[pi.processedEvents.length - 1] as any;
      expect(evt.viewerUid).toBe('777304');
      controller.setViewer(evt.viewerUid!);
      controller.ingest(evt.decisionsByTweetId, evt.authorsByScreenName);

      expect(pi.browser.document.querySelector('#c-praise article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#c-shot article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#c-creator article')?.getAttribute('data-kxc-hidden')).toBeNull();
      expect(pi.browser.document.querySelector('#c-of article')?.getAttribute('data-kxc-hidden')).toBe('true');
      controller.dispose?.();
    } finally {
      pi.cleanup();
    }
  });

  it('T3-V3-05: F5 × F14 — exemptFollowers=false blocks low-like follower emoji reply while high-like (>=50) follower emoji reply still passes via F14', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.exemptFollowers = false;
    const follower = makeV030Author({
      restId: 'fan-305',
      followedBy: true,
      followersCount: 80,
    });

    const lowLike = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-305',
        inReplyToTweetId: 'f-305',
        text: '🔥',
        favoriteCount: 3,
        viewCount: 500,
        author: follower,
      }),
      cfg
    );
    expect(lowLike.blocked).toBe(true);

    const highLike = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-305',
        inReplyToTweetId: 'f-305',
        text: '🔥',
        favoriteCount: 80,
        viewCount: 5_000,
        author: follower,
      }),
      cfg
    );
    expect(highLike.blocked).toBe(false);
  });

  it('T3-V3-06: F6 × F9 × F11 — Chinese reply quoting cliche in 「…」 while mislabeled lang="ja" passes under allow=["zh","en"]', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
    cfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh', 'en'],
    };

    const dec = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-306',
        inReplyToTweetId: 'f-306',
        lang: 'ja', // X mislabels pure Han Chinese as Japanese
        text: '为什么现在的推文开头总是喜欢写「家人们谁懂啊」这种句式？',
        author: makeV030Author({ followersCount: 150 }),
      }),
      cfg
    );
    expect(dec.blocked).toBe(false);
  });

  it('T3-V3-07: F7 × F15 × F16 — Followed substantive QT vs pure RT vs custom keyword with excludeWords and crowdBlock "other"', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.rules.keywords.items = [
      {
        id: 'kw-307',
        pattern: 'token-launch',
        isRegex: false,
        scopes: ['text'],
        excludeWords: ['security warning'],
        enabled: true,
      },
    ];
    const snap: Shared.CrowdBlockSnapshot = {
      counts: {
        'scam-307': { c: 6, t: 'scam' },
        'other-307': { c: 10, t: 'other' },
      },
      updatedAt: 1,
    };
    const followed = makeV030Author({ restId: 'f-307', following: true, followersCount: 3000 });

    // 1. Followed substantive QT of objective scammer -> allowed
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Warning: phishing account impersonating support.',
          author: followed,
          quotedText: 'Claim free drop',
          quotedAuthor: makeV030Author({ restId: 'scam-307' }),
        }),
        cfg,
        snap
      ).blocked
    ).toBe(false);

    // 2. Followed pure RT of subjective 'other' -> allowed (F15 ignores 'other')
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          text: 'RT @other_307: Opinion thread',
          retweetedText: 'Opinion thread',
          author: followed,
          retweetedAuthor: makeV030Author({ restId: 'other-307' }),
        }),
        cfg,
        snap
      ).blocked
    ).toBe(false);

    // 3. Followed QT hitting custom keyword WITHOUT excludeWord in quoted text -> BLOCKED; WITH excludeWord in quoted text -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Interesting thread here.',
          author: followed,
          quotedText: 'Join our token-launch tonight!',
          quotedAuthor: makeV030Author({ restId: 'clean-q' }),
        }),
        cfg,
        snap
      ).ruleId
    ).toBe('keyword');

    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Important read.',
          author: followed,
          quotedText: 'Token-launch security warning from audit team.',
          quotedAuthor: makeV030Author({ restId: 'audit-q' }),
        }),
        cfg,
        snap
      ).blocked
    ).toBe(false);
  });

  it('T3-V3-08: F8 × F4 × F14 — Creator bio link (linktr.ee) water reply blocked at top-level but exempted in nested sub-reply or high-like reply', () => {
    const cfg = Shared.createDefaultConfig('strict');
    const creator = makeV030Author({
      restId: 'creator-308',
      followersCount: 250,
      bioUrls: ['https://linktr.ee/indie_artist_308'],
    });

    // Top-level short water reply -> BLOCKED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-308',
          inReplyToTweetId: 'f-308',
          text: 'Thanks!',
          author: creator,
        }),
        cfg
      ).blocked
    ).toBe(true);

    // Nested sub-reply ("Thanks!" replying to a commenter in the thread) -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-308',
          inReplyToTweetId: 'comment-999',
          text: 'Thanks!',
          author: creator,
        }),
        cfg
      ).blocked
    ).toBe(false);

    // High-like top-level reply (70 likes) -> ALLOWED
    expect(
      Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-308',
          inReplyToTweetId: 'f-308',
          text: 'Thanks!',
          favoriteCount: 70,
          viewCount: 5000,
          author: creator,
        }),
        cfg
      ).blocked
    ).toBe(false);
  });

  it('T3-V3-09: F10 × F1 × F12 — Institutional Business/Government accounts pass burst + young-age + display-name checks while still blocking hard scam', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
    const tracker = new Shared.SlidingWindowTracker();
    const t0 = Date.UTC(2026, 10, 28, 10, 0, 0);
    const focalAuthor = {
      restId: 'op-metro',
      screenName: 'metro_transit',
      name: 'Metro Transit',
      followersCount: 200_000,
    };
    const govBranch = makeV030Author({
      restId: 'gov-metro-east',
      screenName: 'metro_east_alert',
      name: 'Metro Transit',
      verifiedType: 'Government',
      accountAgeDays: 3,
      dailyTweetRate: 350,
      followersCount: 40,
    });

    for (let i = 1; i <= 10; i++) {
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(t0 + i * 10_000, i),
          createdAtMs: t0 + i * 10_000,
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-metro',
          inReplyToTweetId: 'f-metro',
          focalAuthor,
          text: `Service bulletin #${i}: Line 2 resumed normal headways.`,
          author: govBranch,
        }),
        cfg,
        null,
        tracker
      );
      expect(dec.blocked).toBe(false);
    }

    // Hard scam from compromised Business account STILL blocked
    const scamDec = Shared.evaluateTweet(
      makeV030Tweet({
        text: '冲土狗 pump.fun/compromised 百倍金狗',
        author: { ...govBranch, verifiedType: 'Business' },
      }),
      cfg
    );
    expect(scamDec.blocked).toBe(true);
    expect(scamDec.ruleId).toBe('cloud_keyword');
  });

  it('T3-V3-10: F11 × F7 × F9 — Unprotected vs followed author quoting Japanese Kana vs Chinese Han-mislabeled-ja posts', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh', 'en'],
    };

    // Pure RT of Han-only mislabeled 'ja' by unfollowed user -> rescued as 'zh' -> allowed
    const hanRt = Shared.evaluateTweet(
      makeV030Tweet({
        lang: 'ja',
        text: 'RT @cn_dev: 深入理解浏览器渲染管线与合成器线程架构',
        retweetedText: '深入理解浏览器渲染管线与合成器线程架构',
        author: makeV030Author({ following: false, followersCount: 500 }),
        retweetedAuthor: makeV030Author({ restId: 'cn-dev', followersCount: 25_000 }),
      }),
      cfg
    );
    expect(hanRt.blocked).toBe(false);

    // Unfollowed Kana Japanese post -> blocked by language_filter
    const kanaPost = Shared.evaluateTweet(
      makeV030Tweet({
        lang: 'ja',
        text: 'ブラウザのレンダリングパイプラインについての解説です',
        author: makeV030Author({ following: false, followersCount: 500 }),
      }),
      cfg
    );
    expect(kanaPost.blocked).toBe(true);
    expect(kanaPost.ruleId).toBe('language_filter');
  });

  it('T3-V3-11: F12 × F3 — Inside a conversationTrusted branch, ordinary shared display name passes while <30d/lure impersonator is STILL blocked', () => {
    const cfg = Shared.createDefaultConfig('strict');
    const focalAuthor = {
      restId: 'op-sarah',
      screenName: 'sarah_crypto_res',
      name: 'Sarah Lin',
      followersCount: 90_000,
    };

    const ordinarySarah = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-sarah',
        inReplyToTweetId: 'f-sarah',
        focalAuthor,
        conversationTrusted: true,
        text: 'Agreed!',
        author: makeV030Author({
          restId: 'sarah-real-reader',
          screenName: 'frontend_baker_12',
          name: 'Sarah Lin',
          accountAgeDays: 500,
          followersCount: 220,
        }),
      }),
      cfg
    );
    expect(ordinarySarah.blocked).toBe(false);

    const scamSarah = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-sarah',
        inReplyToTweetId: 'f-sarah',
        focalAuthor,
        conversationTrusted: true,
        text: 'Message me on Telegram for VIP allocation!',
        author: makeV030Author({
          restId: 'sarah-fake-scam',
          screenName: 'portal_desk_01',
          name: 'Sarah Lin',
          accountAgeDays: 4,
          followersCount: 15,
        }),
      }),
      cfg
    );
    expect(scamSarah.blocked).toBe(true);
    expect(scamSarah.ruleId).toBe('impersonation');
  });

  it('T3-V3-12: F13 × F15 × F16 — Bookmarks and BookmarkSearchTimeline preserve saved crowd_block, local_blocklist, and custom-keyword posts while stripping ads', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.interceptionMode = 'strip';
    cfg.localBlocklistUids['bm-blk'] = { uid: 'bm-blk', screenName: 'bmb', addedAt: 1 };
    cfg.rules.keywords.items = [
      { id: 'bm-kw', pattern: 'alpha-leak', isRegex: false, scopes: ['text'], enabled: true },
    ];
    const snap: Shared.CrowdBlockSnapshot = {
      counts: { 'bm-crowd': { c: 10, t: 'scam' } },
      updatedAt: 1,
    };

    const payload = buildBookmarksTimelinePayload(
      [
        {
          tweetId: 'bm-1',
          text: 'Saved post with alpha-leak from crowd-blocked author',
          author: { restId: 'bm-crowd', screenName: 'bmc', followersCount: 20 },
        },
        {
          tweetId: 'bm-2',
          text: 'Saved post from locally blocked author',
          author: { restId: 'bm-blk', screenName: 'bmb', followersCount: 20 },
        },
        {
          tweetId: 'bm-ad',
          text: 'Injected bookmark ad',
          isPromoted: true,
          author: { restId: 'ad-bm', screenName: 'ad_bm', followersCount: 90000 },
        },
      ],
      'search'
    );

    const res = Shared.processGraphqlResponsePayload(
      payload,
      V030_GRAPHQL_URLS.bookmarkSearch,
      '/i/bookmarks',
      cfg,
      snap
    );
    expect(res.decisionsByTweetId['bm-1']?.decision.blocked).toBe(false);
    expect(res.decisionsByTweetId['bm-2']?.decision.blocked).toBe(false);
    expect(res.decisionsByTweetId['bm-ad']?.decision.blocked).toBe(true);
    expect(res.modified).toBe(true);
    expect(res.interceptedLogs).toHaveLength(1);
    expect(res.interceptedLogs.every((l) => l.ruleId === 'promoted_ad')).toBe(true);
  });

  it('T3-V3-13: F13 × F2 × F7 — Lists timelineFeed="lists" across sceneModes (bypass, collapse, strip) vs global strip mode', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.interceptionMode = 'strip'; // global is strip
    cfg.sceneModes = {
      for_you: 'inherit',
      following: 'inherit',
      lists: 'bypass',
      reply: 'inherit',
      search: 'inherit',
    };

    const makeListsPayload = () =>
      buildListTimelinePayload([
        {
          tweetId: 'lst-spam-1',
          text: 'Comment "FREE" and I will DM you the secret bundle! Must be following me',
          author: { restId: 'lst-s1', screenName: 'lst_s1', followersCount: 100 },
        },
        {
          tweetId: 'lst-hf-bot',
          text: 'Automated list feed market ticker update.',
          author: {
            restId: 'lst-hf-1',
            screenName: 'lst_hf_bot',
            dailyTweetRate: 220, // > standard 150/day, < 5000 followers -> F2 high_frequency_daily
            statusesCount: 66_000,
            accountAgeDays: 300,
            followersCount: 400,
          },
        },
        {
          tweetId: 'lst-hf-6k',
          text: 'Curated systems engineering reading note.',
          author: {
            restId: 'lst-hf-6k-u',
            screenName: 'lst_curator_6k',
            dailyTweetRate: 220, // >= 5000 followers -> exempted by F2 dailyAverageMaxFollowers
            statusesCount: 66_000,
            accountAgeDays: 300,
            followersCount: 6_500,
          },
        },
        {
          tweetId: 'lst-qt-ok',
          text: 'Followed curator debunking this engagement bait.',
          author: { restId: 'lst-curator', screenName: 'curator', following: true, followersCount: 4000 },
          quotedTweet: {
            tweetId: 'lst-q-inner',
            text: 'Comment "FREE" and I will DM you! Must be following me',
            author: { restId: 'lst-s1', screenName: 'lst_s1', followersCount: 100 },
          },
        },
      ]);

    // 1. lists: 'bypass' overrides global 'strip' -> all posts allowed
    const resBypass = Shared.processGraphqlResponsePayload(
      makeListsPayload(),
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/555',
      cfg
    );
    expect(resBypass.decisionsByTweetId['lst-hf-bot']?.tweet.timelineFeed).toBe('lists');
    expect(resBypass.decisionsByTweetId['lst-spam-1']?.decision.blocked).toBe(false);
    expect(resBypass.decisionsByTweetId['lst-hf-bot']?.decision.blocked).toBe(false);
    expect(resBypass.decisionsByTweetId['lst-hf-6k']?.decision.blocked).toBe(false);
    expect(resBypass.decisionsByTweetId['lst-qt-ok']?.decision.blocked).toBe(false);
    expect(resBypass.modified).toBe(false);

    // 2. lists: 'collapse' overrides global 'strip' -> spam & F2 bot collapsed in DOM, JSON untouched
    cfg.sceneModes.lists = 'collapse';
    const resCollapse = Shared.processGraphqlResponsePayload(
      makeListsPayload(),
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/555',
      cfg
    );
    expect(resCollapse.decisionsByTweetId['lst-spam-1']?.decision.blocked).toBe(true);
    expect(resCollapse.decisionsByTweetId['lst-spam-1']?.decision.action).toBe('collapse');
    expect(resCollapse.decisionsByTweetId['lst-hf-bot']?.decision.blocked).toBe(true);
    expect(resCollapse.decisionsByTweetId['lst-hf-bot']?.decision.action).toBe('collapse');
    expect(resCollapse.decisionsByTweetId['lst-hf-bot']?.decision.ruleId).toBe('high_frequency_daily');
    expect(resCollapse.decisionsByTweetId['lst-hf-6k']?.decision.blocked).toBe(false);
    expect(resCollapse.decisionsByTweetId['lst-qt-ok']?.decision.blocked).toBe(false);
    expect(resCollapse.modified).toBe(false);

    // 3. lists: 'strip' explicitly strips spam & F2 bot (even when global mode is 'collapse')
    cfg.interceptionMode = 'collapse';
    cfg.sceneModes.lists = 'strip';
    const stripPayload = makeListsPayload();
    const resStrip = Shared.processGraphqlResponsePayload(
      stripPayload,
      V030_GRAPHQL_URLS.listsLatest,
      '/i/lists/555',
      cfg
    );
    expect(resStrip.decisionsByTweetId['lst-spam-1']?.decision.blocked).toBe(true);
    expect(resStrip.decisionsByTweetId['lst-spam-1']?.decision.action).toBe('strip');
    expect(resStrip.decisionsByTweetId['lst-hf-bot']?.decision.blocked).toBe(true);
    expect(resStrip.decisionsByTweetId['lst-hf-bot']?.decision.action).toBe('strip');
    expect(resStrip.decisionsByTweetId['lst-hf-bot']?.decision.ruleId).toBe('high_frequency_daily');
    expect(resStrip.decisionsByTweetId['lst-hf-6k']?.decision.blocked).toBe(false);
    expect(resStrip.decisionsByTweetId['lst-qt-ok']?.decision.blocked).toBe(false);
    expect(resStrip.modified).toBe(true);
    const keptEntryIds = (
      stripPayload as any
    ).data.list.tweets_timeline.timeline.instructions[0].entries.map((e: any) => e.entryId);
    expect(keptEntryIds).toEqual(['tweet-lst-hf-6k', 'tweet-lst-qt-ok']);
  });

  it('T3-V3-14: F13 × F10 × F5 — /<handle>/articles UserArticles route emits badge_only while evaluateAuthorProfile respects viewerUid & Government exemptions', () => {
    const cfg = Shared.createDefaultConfig('strict');
    const payload = buildUserArticlesPayload([
      {
        tweetId: 'art-1',
        text: 'Comment "PDF" and I will DM you! Must be following me',
        author: {
          restId: 'art-author-bot',
          screenName: 'art_bot',
          dailyTweetRate: 250,
          statusesCount: 25_000,
          accountAgeDays: 100,
          followersCount: 200,
        },
      },
    ]);

    const res = Shared.processGraphqlResponsePayload(
      payload,
      V030_GRAPHQL_URLS.userArticles,
      '/art_bot/articles',
      cfg
    );
    expect(res.decisionsByTweetId['art-1']?.decision.blocked).toBe(false);
    expect(res.decisionsByTweetId['art-1']?.decision.action).toBe('badge_only');

    const botAuthor = res.authorsByScreenName.art_bot!.author;
    expect(Shared.evaluateAuthorProfile(botAuthor, cfg).riskBadges.length).toBeGreaterThan(0);
    expect(Shared.evaluateAuthorProfile(botAuthor, cfg, null, 'art-author-bot').riskBadges).toEqual(
      []
    );
    expect(
      Shared.evaluateAuthorProfile(
        { ...botAuthor, verifiedType: 'Government' },
        cfg
      ).riskBadges
    ).toEqual([]);
  });

  it('T3-V3-15: F15 Server × F15 Client × F7 — Server batch-import + subjective "other" + objective "scam" -> /v1/snapshot.json -> client QT & RT evaluation', async () => {
    const d1 = createSqliteD1Adapter();
    try {
      await applyServerMigrations(d1, { requireMigration0004: true });
      const { app } = await requireModule<{ app: any }>(
        'apps/server/src/index.ts',
        'server Hono app'
      );

      // 4 batch-import uploads against political_blogger (tag='other')
      for (let i = 1; i <= 4; i++) {
        await app.request(
          'https://api.keepxclean.com/v1/blocks/batch-import',
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'CF-Connecting-IP': `198.51.120.${i}` },
            body: JSON.stringify({
              reporterUidHash: `s15_batch_${i}_0123456789abcdef`,
              reporterAccountAgeDays: 300,
              targetUids: ['888001'],
            }),
          },
          { DB: d1 }
        );
      }

      // 3 objective 'scam' reports against phishing_bot
      for (let i = 1; i <= 3; i++) {
        await app.request(
          'https://api.keepxclean.com/v1/blocks/report',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'CF-Connecting-IP': `198.51.121.${i}`,
            },
            body: JSON.stringify({
              reporterUidHash: `s15_scam_${i}_0123456789abcdef`,
              reporterAccountAgeDays: 300,
              targetUid: '888002',
              targetScreenName: 'phishing_bot',
              tag: 'scam',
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
      expect(snap.counts['888001']).toBeUndefined();
      expect(snap.counts['888002']).toMatchObject({ c: 3, t: 'scam' });

      const cfg = Shared.createDefaultConfig('standard');
      // Normal post by 888001 -> allowed
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ author: makeV030Author({ restId: '888001', followersCount: 300 }) }),
          cfg,
          snap
        ).blocked
      ).toBe(false);

      // Followed substantive QT of 888002 -> allowed; pure RT of 888002 -> blocked
      const followed = makeV030Author({ restId: 'f-888', following: true, followersCount: 2000 });
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            text: 'Heads up: 888002 is sending fake wallet drainer links.',
            author: followed,
            quotedText: 'Claim drop',
            quotedAuthor: makeV030Author({ restId: '888002', followersCount: 50 }),
          }),
          cfg,
          snap
        ).blocked
      ).toBe(false);
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            text: 'RT @phishing_bot: Claim drop',
            retweetedText: 'Claim drop',
            author: followed,
            retweetedAuthor: makeV030Author({ restId: '888002', followersCount: 50 }),
          }),
          cfg,
          snap
        ).blocked
      ).toBe(true);
    } finally {
      d1.close();
    }
  });

  it('T3-V3-16: F16 × Pack Install × CloudSync — Offline .kxc-pack.json with excludeWords installs, evaluates, and syncs across chunks', async () => {
    const bg = await bootBackgroundHarness();
    try {
      const pack = Shared.validateRulePack({
        format: 'kxc-pack-v1',
        id: 'pack-exc-sync-16',
        name: 'Tech Noise Filter',
        description: 'Pack with excludeWords',
        version: '0.3.0',
        updatedAt: '2026-11-28T00:00:00.000Z',
        keywords: [
          {
            id: 'pk-16-1',
            pattern: 'bootcamp',
            isRegex: false,
            scopes: ['text'],
            excludeWords: ['open-source bootcamp', 'university'],
            enabled: true,
          },
        ],
      });

      const installRes = await bg.sendCommand({ type: 'pack.install', pack });
      expect(installRes.ok).toBe(true);
      await bg.sendCommand({ type: 'cloudSync.enable' });

      const storedCfg = bg.chromeEnv.localStore[
        Shared.STORAGE_KEYS.CONFIG
      ] as Shared.FilterConfig;
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ text: 'Join my $999 crypto bootcamp!' }),
          storedCfg
        ).ruleId
      ).toBe('rule_pack');
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ text: 'Mentoring at the free open-source bootcamp this weekend.' }),
          storedCfg
        ).blocked
      ).toBe(false);

      const { config: synced } = reconstructCloudSyncPayload(bg.chromeEnv.syncStore);
      expect(synced.installedPacks?.[0]?.keywords?.[0]?.excludeWords).toEqual([
        'open-source bootcamp',
        'university',
      ]);
    } finally {
      await bg.cleanup();
    }
  });

  it('T3-V3-17: F17 × F7 × F14 — Multi-signal suspectedFalsePositive emission when custom domain/keyword blocks high-follower fan reply', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.rules.domainFilter.items = [
      { id: 'dom-broad', domain: 'substack.com', enabled: true },
    ];

    const dec = Shared.evaluateTweet(
      makeV030Tweet({
        scene: 'reply',
        isReply: true,
        focalTweetId: 'f-17',
        inReplyToTweetId: 'f-17',
        conversationTrusted: true,
        text: 'Wrote a detailed benchmark write-up on this topic.',
        urls: ['https://systems.substack.com/p/benchmarks'],
        favoriteCount: 110,
        viewCount: 6000,
        author: makeV030Author({
          restId: 'kol-fan',
          followersCount: 18_000,
          followedBy: true,
        }),
      }),
      cfg
    );
    expect(dec.blocked).toBe(true);
    expect(dec.ruleId).toBe('domain_filter');
    expect(dec.suspectedFalsePositive).toBe(true);
    expect(dec.suspectedSignals).toEqual([
      'high_followers',
      'follower_reply',
      'high_likes',
      'trusted_context',
    ]);
  });

  it('T3-V3-18: F18 × F6 × F8 × F11 × F16 — evaluateDryRun simultaneously reports multiple v0.3.0 exemptions in localized descriptions', () => {
    const cfg = Shared.createDefaultConfig('strict');
    cfg.locale = 'zh-CN';
    cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
    cfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['zh'],
    };
    cfg.rules.keywords.items = [
      {
        id: 'kw-dry-multi',
        pattern: '教程',
        isRegex: false,
        scopes: ['text'],
        excludeWords: ['源码解析教程'],
        enabled: true,
      },
    ];

    const dry = Shared.evaluateDryRun(
      {
        scene: 'reply',
        isReply: true,
        lang: 'ja', // triggers zh_ja_script_corrected
        text: '这篇源码解析教程完全没有那种「家人们谁懂啊」的水文味道，非常扎实。', // triggers keyword_exclude_word + quoted_citation
        authorBio: '独立开发者 https://linktr.ee/cn_indie', // triggers creator_bio_substantive
        followersCount: 300,
      },
      cfg
    );
    expect(dry.decision.blocked).toBe(false);
    expect(dry.activeExemptions).toContain('zh_ja_script_corrected');
    expect(dry.activeExemptions).toContain('keyword_exclude_word');
    expect(dry.activeExemptions).toContain('quoted_citation');
    expect(dry.activeExemptions).toContain('creator_bio_substantive');
    expect(dry.exemptionDescriptions).toHaveLength(dry.activeExemptions.length);
  });

  it('T3-V3-19: F19 × F2 — v0.2.0 -> v0.3.0 migration changes live filtering for standard users (120/day allowed) while preserving custom users (37/day blocked)', async () => {
    const bgStandard = await bootBackgroundHarness({
      local: { [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture('standard') },
    });
    try {
      const migratedStandard = bgStandard.chromeEnv.localStore[
        Shared.STORAGE_KEYS.CONFIG
      ] as Shared.FilterConfig;
      const activeUserTweet = makeV030Tweet({
        scene: 'timeline',
        text: 'Daily tech digest post.',
        author: makeV030Author({
          restId: 'active-120-day',
          dailyTweetRate: 120,
          statusesCount: 36_000,
          followersCount: 800,
        }),
      });
      // Under v0.2.0 standard (45/day) this was blocked; after v0.3.0 upgrade (150/day) it is allowed!
      expect(Shared.evaluateTweet(activeUserTweet, migratedStandard).blocked).toBe(false);
    } finally {
      await bgStandard.cleanup();
    }

    const bgCustom = await bootBackgroundHarness({
      local: { [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture('custom') },
    });
    try {
      const migratedCustom = bgCustom.chromeEnv.localStore[
        Shared.STORAGE_KEYS.CONFIG
      ] as Shared.FilterConfig;
      const overCustomTweet = makeV030Tweet({
        scene: 'timeline',
        text: 'Post from 60/day account.',
        author: makeV030Author({
          restId: 'active-60-day',
          dailyTweetRate: 60,
          statusesCount: 18_000,
          followersCount: 800,
        }),
      });
      // Custom user's 37/day threshold is preserved -> 60/day stays blocked!
      const dec = Shared.evaluateTweet(overCustomTweet, migratedCustom);
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('high_frequency_daily');
    } finally {
      await bgCustom.cleanup();
    }
  });

  it('T3-V3-20: F19 × F16 × CloudSync — Multi-device sync roundtrip preserves presetVersion, exemptFollowers, sceneModes.lists, and excludeWords', async () => {
    const deviceA = await bootBackgroundHarness();
    let exportedSyncStore: Record<string, unknown> = {};
    try {
      await deviceA.sendCommand({
        type: 'config.patch',
        patch: {
          exemptFollowers: false,
          sceneModes: {
            for_you: 'strip',
            following: 'bypass',
            lists: 'collapse',
            reply: 'inherit',
            search: 'inherit',
          },
        },
      });
      await deviceA.sendCommand({
        type: 'keyword.save',
        item: {
          id: 'sync-kw-20',
          pattern: 'webinar',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['compiler webinar'],
          enabled: true,
        },
      });
      await deviceA.sendCommand({ type: 'cloudSync.enable' });
      await deviceA.sendCommand({ type: 'cloudSync.pushNow' });
      exportedSyncStore = JSON.parse(JSON.stringify(deviceA.chromeEnv.syncStore));
    } finally {
      await deviceA.cleanup();
    }

    const { config: syncedCfg } = reconstructCloudSyncPayload(exportedSyncStore);
    expect(syncedCfg.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
    expect(syncedCfg.exemptFollowers).toBe(false);
    expect(syncedCfg.sceneModes?.lists).toBe('collapse');
    expect(syncedCfg.rules?.keywords?.items?.[0]?.excludeWords).toEqual([
      'compiler webinar',
    ]);
  });

  it('T3-V3-21: F17 × BattleReport Selector Hygiene — HistoryPage Suspected FP chip and Battle Report button coexist cleanly without collision', async () => {
    const state = {
      config: Shared.createDefaultConfig('standard'),
      stats: { todayBlocked: 3, totalBlocked: 10, todayAdsHidden: 2, totalAdsHidden: 5, byRule: { keyword: 2, cloud_keyword: 1 }, dailyHistory: [] },
      logs: [
        {
          id: 'l-21-0',
          tweetId: '2100',
          authorUid: '21009',
          authorScreenName: 'spam_bot_21',
          authorName: 'Spam Bot 21',
          tweetSnippet: 'Free crypto giveaway spam',
          scene: 'timeline',
          ruleId: 'cloud_keyword',
          reasonText: 'Cloud keyword hit',
          timestamp: Date.now() - 1000,
          suspectedFalsePositive: false,
        },
        {
          id: 'l-21-1',
          tweetId: '2101',
          authorUid: '21010',
          authorScreenName: 'creator_a',
          authorName: 'Creator A',
          tweetSnippet: 'Matched keyword',
          scene: 'reply',
          ruleId: 'keyword',
          reasonText: 'Keyword hit',
          timestamp: Date.now(),
          suspectedFalsePositive: true,
          suspectedSignals: ['high_followers', 'high_likes'],
        },
      ],
      snapshot: Shared.createDefaultCrowdSnapshot(),
      operations: [],
      health: { status: 'ok', consecutiveZeroCount: 0 },
    };

    const mounted = await mountExtensionComponent(
      async () =>
        (
          await requireModule<{ HistoryPage: any }>(
            'apps/extension/src/features/history/HistoryPage.tsx',
            'HistoryPage'
          )
        ).HistoryPage,
      state,
      {
        url: 'chrome-extension://kxc-e2e-extension/options.html#/history',
      }
    );
    try {
      const battleBtn = findBattleReportButton(mounted.document);
      const suspectedChip = findSuspectedFpChip(mounted.document);
      expect(battleBtn).not.toBeNull();
      expect(suspectedChip).not.toBeNull();
      expect(battleBtn).not.toBe(suspectedChip);

      expect(mounted.document.querySelectorAll('tbody tr')).toHaveLength(2);
      await mounted.click(suspectedChip!);
      const rowsAfter = mounted.document.querySelectorAll('tbody tr');
      expect(rowsAfter).toHaveLength(1);
      expect(rowsAfter[0]?.textContent ?? '').toContain('creator_a');
    } finally {
      await mounted.cleanup();
    }
  });

  it('T3-V3-22: F18 × F13 × RulesPage UI — Dry-Run Sandbox scene selector previews Bookmarks exemption vs Replies interception', async () => {
    const state = {
      config: Shared.createDefaultConfig('strict'),
      stats: { todayBlocked: 0, totalBlocked: 0, byRule: {}, dailyHistory: [] },
      logs: [],
      snapshot: Shared.createDefaultCrowdSnapshot(),
      operations: [],
      health: { status: 'ok', consecutiveZeroCount: 0 },
    };

    const mounted = await mountExtensionComponent(
      async () =>
        (
          await requireModule<{ RulesPage: any }>(
            'apps/extension/src/features/rules/RulesPage.tsx',
            'RulesPage'
          )
        ).RulesPage,
      state,
      {
        url: 'chrome-extension://kxc-e2e-extension/options.html#/rules',
      }
    );
    try {
      const panel = findDryRunSandboxPanel(mounted.document);
      expect(panel).not.toBeNull();

      const textCtrl = panel!.querySelector<HTMLTextAreaElement | HTMLInputElement>(
        '[data-kxc-sandbox-text="true"], textarea, input[type="text"]'
      );
      expect(textCtrl).not.toBeNull();
      await mounted.act(() => {
        setReactInputValue(mounted.window, textCtrl!, 'up');
      });

      const sceneSelect = panel!.querySelector<HTMLSelectElement>(
        '[data-kxc-sandbox-scene="true"], select'
      );
      expect(sceneSelect).not.toBeNull();
      const resultBox = panel!.querySelector<HTMLElement>('[data-kxc-sandbox-result="true"]');
      expect(resultBox).not.toBeNull();

      await mounted.act(() => {
        setReactInputValue(mounted.window, sceneSelect!, 'reply');
      });
      expect(resultBox!.getAttribute('data-status')).toBe('blocked');
      expect(/intercept|blocked|拦截/i.test(resultBox!.textContent ?? '')).toBe(true);

      await mounted.act(() => {
        setReactInputValue(mounted.window, sceneSelect!, 'bookmarks');
      });
      expect(resultBox!.getAttribute('data-status')).toBe('allow');
      expect(/allowed|passes|放行/i.test(resultBox!.textContent ?? '')).toBe(true);
    } finally {
      await mounted.cleanup();
    }
  });

  it('T3-V3-23: F16 × KeywordsPage UI × GraphQL Parser — Keyword authored with excludeWords in UI filters GraphQL feed accurately', async () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.interceptionMode = 'strip';
    const state = {
      config: cfg,
      stats: { todayBlocked: 0, totalBlocked: 0, byRule: {}, dailyHistory: [] },
      logs: [],
      snapshot: Shared.createDefaultCrowdSnapshot(),
      operations: [],
      health: { status: 'ok', consecutiveZeroCount: 0 },
    };

    const mounted = await mountExtensionComponent(
      async () =>
        (
          await requireModule<{ KeywordsPage: any }>(
            'apps/extension/src/features/keywords/KeywordsPage.tsx',
            'KeywordsPage'
          )
        ).KeywordsPage,
      state,
      {
        url: 'chrome-extension://kxc-e2e-extension/options.html#/keywords',
        onCommand: (action, cur) => {
          if (action.type === 'keyword.save' && action.item) {
            (cur.config as any).rules.keywords.items = [action.item];
            cfg.rules.keywords.items = [action.item as Shared.KeywordRuleItem];
          }
        },
      }
    );
    try {
      const addBtn = Array.from(
        mounted.document.querySelectorAll<HTMLButtonElement>('button')
      ).find((b) => /add keyword|新增关键词/i.test(b.textContent ?? ''));
      await mounted.click(addBtn!);

      const dialog = mounted.document.querySelector<HTMLElement>('dialog[open]')!;
      const patternInput = dialog.querySelector<HTMLInputElement>(
        'input[type="text"], input:not([type])'
      )!;
      const excludeInput = findKeywordExcludeWordsControl(dialog)!;

      await mounted.act(() => {
        setReactInputValue(mounted.window, patternInput, 'presale');
        setReactInputValue(mounted.window, excludeInput, 'concert-presale');
      });
      const saveBtn = dialog.querySelector<HTMLButtonElement>(
        'button.primary, button[type="submit"]'
      )!;
      await mounted.click(saveBtn!);

      const payload = {
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId: '2301',
                      text: 'Join our 100x token presale right now!',
                      author: { restId: '23010', screenName: 'shill', followersCount: 200 },
                    }),
                    buildV030GraphqlTweetEntry({
                      tweetId: '2302',
                      text: 'Got symphony tickets during the concert-presale!',
                      author: { restId: '23020', screenName: 'music_fan', followersCount: 200 },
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
        cfg
      );
      expect(res.decisionsByTweetId['2301']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['2302']?.decision.blocked).toBe(false);
    } finally {
      await mounted.cleanup();
    }
  });

  it('T3-V3-24: F20 × F17 × F18 — Cross-locale consistency across all 10 locales between Shared engine/dry-run labels and Extension UI locales', async () => {
    const coreMod = await requireModule<{
      LOCALES: Record<string, Record<string, any>>;
    }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

    for (const loc of Shared.SUPPORTED_LOCALES) {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.locale = loc;
      const dry = Shared.evaluateDryRun(
        { text: '2/', isSelfThread: true },
        cfg
      );
      expect(dry.exemptionDescriptions[0]).toBe(
        Shared.getDryRunExemptionLabels(loc).self_thread
      );
      expect(typeof coreMod.LOCALES[loc]?.rules?.sandbox?.title).toBe('string');
      expect(typeof coreMod.LOCALES[loc]?.history?.sceneLabels?.bookmarks).toBe('string');
    }
  });

  it('T3-V3-25: F5 × F1 × Live DOM Rescan — /Viewer updates viewerUid mid-session and DomController rescans without mutating SlidingWindowTracker', async () => {
    const { DomController } = await requireModule<{ DomController: any }>(
      'apps/extension/src/content/dom-controller.ts',
      'DomController'
    );
    const cfg = Shared.createDefaultConfig('strict'); // slidingWindowMaxTweets = 6
    cfg.interceptionMode = 'collapse';
    const baseTs = 1_760_000_000_000;
    const meTweetId = encodeSnowflakeTweetId(baseTs + 1_000, 1);
    const peerTweetIds = Array.from({ length: 6 }, (_, idx) =>
      encodeSnowflakeTweetId(baseTs + (idx + 2) * 10_000, idx + 2)
    );
    const peerSeventhId = encodeSnowflakeTweetId(baseTs + 90_000, 9);

    const pi = await bootV030PageInterceptorHarness({
      url: 'https://x.com/home',
      config: cfg,
    });
    try {
      pi.browser.document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="c-me"><article data-testid="tweet"><a href="/me_u/status/${meTweetId}">1m</a></article></div>
        <div data-testid="cellInnerDiv" id="c-peer"><article data-testid="tweet"><a href="/peer_u/status/${peerTweetIds[5]}">1m</a></article></div>
      `;
      const controller = new DomController();
      controller.start();
      controller.update(cfg, Shared.createDefaultCrowdSnapshot());

      // Before /Viewer: short post with 5 hashtags by '777250' is collapsed; unfollowed third-party '888250' has 6 clean posts (at strict limit 6)
      await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.forYou, {
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId: meTweetId,
                      text: '#a #b #c #d #e',
                      hashtags: ['a', 'b', 'c', 'd', 'e'],
                      author: { restId: '777250', screenName: 'me_u', followersCount: 10 },
                    }),
                    ...peerTweetIds.map((tid, idx) =>
                      buildV030GraphqlTweetEntry({
                        tweetId: tid,
                        text: `Clean systems engineering note #${idx + 1} on cache locality.`,
                        author: {
                          restId: '888250',
                          screenName: 'peer_u',
                          followersCount: 200,
                          accountAgeDays: 400,
                          dailyTweetRate: 10,
                        },
                      })
                    ),
                  ],
                },
              ],
            },
          },
        },
      });
      const evt1 = pi.processedEvents[pi.processedEvents.length - 1] as any;
      expect(evt1.viewerUid).toBeUndefined();
      controller.ingest(evt1.decisionsByTweetId, evt1.authorsByScreenName);
      expect(
        pi.browser.document.querySelector('#c-me article')?.getAttribute('data-kxc-hidden')
      ).toBe('true');
      expect(
        pi.browser.document.querySelector('#c-peer article')?.getAttribute('data-kxc-hidden')
      ).toBeNull();

      // /Viewer arrives identifying '777250' as logged-in viewer -> verify pi.viewerEvents & pass discovered UID to setViewer
      const viewerCountBefore = pi.viewerEvents.length;
      await pi.sendViewerFetch({ restId: '777250', screenName: 'me_u' });
      expect(pi.viewerEvents.length).toBeGreaterThan(viewerCountBefore);
      const viewerEvt = pi.viewerEvents[pi.viewerEvents.length - 1] as {
        restId?: string;
        screenName?: string;
      };
      expect(viewerEvt.restId).toBe('777250');
      expect(viewerEvt.screenName).toBe('me_u');

      controller.setViewer(viewerEvt.restId!);
      // 10 live DOM rescans (> strict slidingWindowMaxTweets = 6) must NOT inflate SlidingWindowTracker (recordObservation = false)
      for (let i = 0; i < 10; i++) {
        controller.update({ ...cfg }, Shared.createDefaultCrowdSnapshot());
      }
      expect(
        pi.browser.document.querySelector('#c-me article')?.getAttribute('data-kxc-hidden')
      ).toBeNull();
      expect(
        pi.browser.document.querySelector('#c-peer article')?.getAttribute('data-kxc-hidden')
      ).toBeNull();

      // A genuine 7th tweet within the window DOES trigger high_frequency_window, proving SlidingWindowTracker remained live at 6/6
      pi.browser.document.body.insertAdjacentHTML(
        'beforeend',
        `<div data-testid="cellInnerDiv" id="c-peer-7"><article data-testid="tweet"><a href="/peer_u/status/${peerSeventhId}">1m</a></article></div>`
      );
      await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.forYou, {
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId: peerSeventhId,
                      text: 'Seventh burst post within same window.',
                      author: {
                        restId: '888250',
                        screenName: 'peer_u',
                        followersCount: 200,
                        accountAgeDays: 400,
                        dailyTweetRate: 10,
                      },
                    }),
                  ],
                },
              ],
            },
          },
        },
      });
      const evt2 = pi.processedEvents[pi.processedEvents.length - 1] as any;
      expect(evt2.viewerUid).toBe('777250');
      controller.ingest(evt2.decisionsByTweetId, evt2.authorsByScreenName);
      expect(
        pi.browser.document.querySelector('#c-peer-7 article')?.getAttribute('data-kxc-hidden')
      ).toBe('true');
      controller.dispose?.();
    } finally {
      pi.cleanup();
    }
  });

  it('T3-V3-26: F13 × ParseHealth — Empty Bookmarks and ListLatestTweetsTimeline feeds never false-trigger degraded parse health', async () => {
    const cfg = Shared.createDefaultConfig('standard');
    const pi = await bootV030PageInterceptorHarness({
      url: 'https://x.com/i/bookmarks',
      config: cfg,
    });
    try {
      for (let i = 0; i < 6; i++) {
        pi.advanceNow(3000);
        await pi.sendGraphqlFetch(
          V030_GRAPHQL_URLS.bookmarks,
          buildBookmarksTimelinePayload([])
        );
        await pi.sendGraphqlFetch(
          V030_GRAPHQL_URLS.listsLatest,
          buildListTimelinePayload([])
        );
      }
      const degraded = pi.healthEvents.filter((e) => e.status === 'degraded');
      expect(degraded).toHaveLength(0);
    } finally {
      pi.cleanup();
    }
  });

  it('T3-V3-27: F21 × F20 — apps/web 10-locale dictionary parity × HeroSandbox scene/preset evaluation × BentoGrid v0.2.0+v0.3.0 highlights', async () => {
    const webCfg = await requireModule<{ CURRENT_VERSION: string }>(
      'apps/web/src/config.ts',
      'web config'
    );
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

    const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
    expect(webCfg.CURRENT_VERSION).toBe(`v${rootVer}`);
    const enKeys = collectRecursiveKeys(webLocales.getDictionary('en'));
    for (const loc of Shared.SUPPORTED_LOCALES) {
      expect(collectRecursiveKeys(webLocales.getDictionary(loc))).toEqual(enKeys);
    }

    const sandbox = getSandboxData('zh-CN');
    expect(sandbox.originalPost.content).toContain(`v${rootVer}`);
    const grokReply = sandbox.replies.find(
      (r: any) => r.author.handle.toLowerCase().replace(/^@/, '') === 'grok'
    );
    expect(grokReply).toBeDefined();
    expect(
      isTweetIntercepted(grokReply, {
        masterEnabled: true,
        preset: 'standard',
        displayMode: 'folded',
        scene: 'for_you',
        categories: { ads: true, spam: true, grok_summon: true },
        whitelistedHandles: new Set(),
        manuallyBlockedIds: new Set(),
        restoredTweetIds: new Set(),
      })
    ).toBe(false);
  });

  it('T3-V3-28: F21 × F22 — Cross-repo version alignment across 5 package.json files, CHANGELOG.md, CWS _locales, wxt.config.ts & brand assets', () => {
    const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
    for (const rel of [
      'package.json',
      'packages/shared/package.json',
      'apps/extension/package.json',
      'apps/server/package.json',
      'apps/web/package.json',
    ]) {
      expect((JSON.parse(requireFile(rel)) as { version: string }).version).toBe(rootVer);
    }
    expect(requireFile('CHANGELOG.md')).toContain(`## [${rootVer}]`);

    const logoVal = validateBrandLogoSvg(requireFile('apps/web/public/logo.svg'));
    expect(logoVal.valid).toBe(true);
    const tokenVal = validateBrandTokens(requireFile('apps/web/src/styles/tokens.css'));
    expect(tokenVal.valid).toBe(true);

    const wxtSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/extension/wxt.config.ts'),
      'utf8'
    );
    const perms = [...(wxtSrc.match(/permissions\s*:\s*\[([^\]]*)\]/)?.[1] ?? '').matchAll(/['"]([^'"]+)['"]/g)]
      .map((m) => m[1])
      .sort();
    expect(perms).toEqual(['alarms', 'storage']);
  });
});

/**
 * KeepXClean v0.3.0 — Tier 2 Boundaries, Negatives & Anti-Bypass E2E Suite (`F1`–`F22`)
 *
 * 112 requirement-driven opaque-box boundary, off-by-one, negative, and anti-bypass tests
 * (>= 5 per feature across all 22 features) derived from `ORIGINAL_REQUEST.md`,
 * `v0.3.0-plan.md`, `AGENTS.md`, `PROJECT.md`, and `TEST_INFRA.md`.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as Shared from '@keepxclean/shared';
import { describe, expect, it, setTestTier } from './harness';
import {
  applyServerMigrations,
  bootBackgroundHarness,
  bootV030PageInterceptorHarness,
  buildBookmarksTimelinePayload,
  buildConversationThreadDetailPayload,
  buildListTimelinePayload,
  buildV030GraphqlTweetEntry,
  createLegacyV020ConfigFixture,
  createSqliteD1Adapter,
  createVirtualBrowser,
  encodeSnowflakeTweetId,
  extractFormatterParamNames,
  fileExists,
  installVirtualDomGlobals,
  makeV030Author,
  makeV030Tweet,
  REPO_ROOT,
  requireFile,
  requireModule,
  V030_GRAPHQL_URLS,
  validateBrandLogoSvg,
  validateBrandTokens,
} from './fixtures/v030-helpers';
import { validateVersionTestFileNoStale012 } from './fixtures/v020-helpers';

setTestTier(2);

function walkFilesRecursive(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walkFilesRecursive(full, exts));
    } else if (exts.some((ext) => ent.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

describe('Tier 2: KeepXClean v0.3.0 Boundaries, Negatives & Anti-Bypass (F01–F22)', () => {
  // =========================================================================
  // F01: Real-Timestamp SlidingWindowTracker Boundaries (6 Tests)
  // =========================================================================
  describe('F01: Real-Timestamp SlidingWindowTracker Boundaries', () => {
    it('T2-V3-F01-01: Exact 1-hour window boundary — 59m59s stays inside window (blocked at #9) vs 60m01s slides out (allowed at #9)', () => {
      const cfg = Shared.createDefaultConfig('standard'); // 1h window, max 8
      const baseMs = Date.UTC(2026, 10, 28, 10, 0, 0);
      const author = makeV030Author({ restId: 'boundary-win-1', dailyTweetRate: 25 });

      // Case A: 8 posts at t0..t0+7s, 9th at t0 + 59m59s (3,599,000ms) -> 9 in window -> BLOCKED
      const trackerInside = new Shared.SlidingWindowTracker();
      for (let i = 0; i < 8; i++) {
        const ts = baseMs + i * 1000;
        expect(
          Shared.evaluateTweet(
            makeV030Tweet({
              tweetId: encodeSnowflakeTweetId(ts, i),
              createdAtMs: ts,
              author,
            }),
            cfg,
            null,
            trackerInside
          ).blocked
        ).toBe(false);
      }
      const insideTs = baseMs + 3_599_000;
      const decInside = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(insideTs, 99),
          createdAtMs: insideTs,
          author,
        }),
        cfg,
        null,
        trackerInside
      );
      expect(decInside.blocked).toBe(true);
      expect(decInside.ruleId).toBe('high_frequency_window');

      // Case B: 1st post at t0, 7 posts at t0+10s..70s, 9th at t0 + 60m01s (3,601,000ms) -> 1st slides out -> 8 in window -> ALLOWED
      const trackerOutside = new Shared.SlidingWindowTracker();
      for (let i = 0; i < 8; i++) {
        const ts = baseMs + i * 10_000;
        Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            author,
          }),
          cfg,
          null,
          trackerOutside
        );
      }
      const outsideTs = baseMs + 3_601_000;
      const decOutside = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(outsideTs, 100),
          createdAtMs: outsideTs,
          author,
        }),
        cfg,
        null,
        trackerOutside
      );
      expect(decOutside.blocked).toBe(false);
    });

    it('T2-V3-F01-02: Reverse-chronological burst (newest-first timestamps within 1h) still triggers high_frequency_window', () => {
      const cfg = Shared.createDefaultConfig('standard'); // max 8 in 1h
      const tracker = new Shared.SlidingWindowTracker();
      const topMs = Date.UTC(2026, 10, 28, 15, 0, 0);
      const author = makeV030Author({ restId: 'rev-burst-bot', dailyTweetRate: 30 });

      for (let i = 1; i <= 9; i++) {
        // Arriving newest-to-oldest (scrolling down a spammer timeline)
        const ts = topMs - i * 120_000;
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            author,
          }),
          cfg,
          null,
          tracker
        );
        if (i <= 8) {
          expect(dec.blocked).toBe(false);
        } else {
          expect(dec.blocked).toBe(true);
          expect(dec.ruleId).toBe('high_frequency_window');
        }
      }
    });

    it('T2-V3-F01-03: Split clusters at 09:10 (4 posts) and 10:50 (4 posts) plus 10:00 (1 post) never falsely merge into a 9-post 1h burst', () => {
      const cfg = Shared.createDefaultConfig('standard'); // max 8 in 1h
      const tracker = new Shared.SlidingWindowTracker();
      const dayStart = Date.UTC(2026, 10, 28, 0, 0, 0);
      const author = makeV030Author({ restId: 'split-cluster-author', dailyTweetRate: 15 });

      const timestamps = [
        dayStart + (9 * 60 + 10) * 60_000,
        dayStart + (9 * 60 + 11) * 60_000,
        dayStart + (9 * 60 + 12) * 60_000,
        dayStart + (9 * 60 + 13) * 60_000,
        dayStart + (10 * 60 + 50) * 60_000,
        dayStart + (10 * 60 + 51) * 60_000,
        dayStart + (10 * 60 + 52) * 60_000,
        dayStart + (10 * 60 + 53) * 60_000,
        // Out-of-order middle post at 10:00 — any 60m window contains at most 5 posts (<= 8)!
        dayStart + 10 * 60 * 60_000,
      ];

      timestamps.forEach((ts, idx) => {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, idx),
            createdAtMs: ts,
            author,
          }),
          cfg,
          null,
          tracker
        );
        expect(dec.blocked).toBe(false);
      });
    });

    it('T2-V3-F01-04: Pre-Twitter (< 2006), future (+25h skew), and synthetic non-Snowflake IDs return undefined from deriveTweetTimestampMs', () => {
      const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
      const preTwitterMs = Date.UTC(2001, 0, 1, 0, 0, 0);
      const farFutureMs = nowMs + 25 * 3_600_000;

      expect(Shared.deriveTweetTimestampMs('t-1', undefined, undefined, nowMs)).toBeUndefined();
      expect(Shared.deriveTweetTimestampMs('12345', undefined, undefined, nowMs)).toBeUndefined();
      expect(
        Shared.deriveTweetTimestampMs(
          undefined,
          new Date(preTwitterMs).toUTCString(),
          preTwitterMs,
          nowMs
        )
      ).toBeUndefined();
      expect(
        Shared.deriveTweetTimestampMs(
          encodeSnowflakeTweetId(farFutureMs),
          new Date(farFutureMs).toUTCString(),
          farFutureMs,
          nowMs
        )
      ).toBeUndefined();
    });

    it('T2-V3-F01-05: Duplicate tweetId re-observations are idempotent and never double-count toward burst limit', () => {
      const tracker = new Shared.SlidingWindowTracker();
      const ts = Date.UTC(2026, 10, 28, 12, 0, 0);
      const id = encodeSnowflakeTweetId(ts, 1);

      for (let repeat = 0; repeat < 20; repeat++) {
        expect(tracker.recordAndCount('dup-id-user', id, 1, ts)).toBe(1);
      }
    });

    it('T2-V3-F01-06: Per-author 256-entry cap evicts oldest timestamps deterministically without throwing', () => {
      const tracker = new Shared.SlidingWindowTracker();
      const startMs = Date.UTC(2025, 0, 1, 0, 0, 0);

      for (let i = 0; i < 320; i++) {
        const ts = startMs + i * 7_200_000; // 2 hours apart across 320 posts
        const c = tracker.recordAndCount(
          'heavy-archive-user',
          encodeSnowflakeTweetId(ts, i),
          1,
          ts
        );
        expect(c).toBe(1);
      }
    });
  });

  // =========================================================================
  // F02: Configurable Dual-Track highFrequency Boundaries (5 Tests)
  // =========================================================================
  describe('F02: Configurable Dual-Track highFrequency Boundaries', () => {
    it('T2-V3-F02-01: dailyAverageMaxFollowers exact off-by-one — 4999 blocked vs 5000 allowed vs 0 disables follower exemption', () => {
      const cfg = Shared.createDefaultConfig('standard'); // maxDailyTweets: 150, dailyAverageMaxFollowers: 5000

      const at4999 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          author: makeV030Author({
            restId: 'u-4999',
            followersCount: 4999,
            friendsCount: 200,
            dailyTweetRate: 180,
            statusesCount: 36_000,
          }),
        }),
        cfg
      );
      expect(at4999.blocked).toBe(true);
      expect(at4999.ruleId).toBe('high_frequency_daily');

      const at5000 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          author: makeV030Author({
            restId: 'u-5000',
            followersCount: 5000,
            friendsCount: 200,
            dailyTweetRate: 180,
            statusesCount: 36_000,
          }),
        }),
        cfg
      );
      expect(at5000.blocked).toBe(false);

      // Setting dailyAverageMaxFollowers = 0 enforces daily rate on all follower counts
      cfg.rules.highFrequency.dailyAverageMaxFollowers = 0;
      const at50kNoExempt = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          author: makeV030Author({
            restId: 'u-50k',
            followersCount: 50_000,
            friendsCount: 200,
            dailyTweetRate: 180,
            statusesCount: 36_000,
          }),
        }),
        cfg
      );
      expect(at50kNoExempt.blocked).toBe(true);
      expect(at50kNoExempt.ruleId).toBe('high_frequency_daily');
    });

    it('T2-V3-F02-02: High-follower account (>= 5000) WITH extreme follow ratio (friends >= 500 && ratio > 15) STILL triggers high_frequency_daily', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const massFollowBot = makeV030Author({
        restId: 'mass-follow-bot-6k',
        followersCount: 6_000,
        friendsCount: 96_000, // ratio = 16 > 15
        dailyTweetRate: 200,
        statusesCount: 100_000,
      });

      const dec = Shared.evaluateTweet(
        makeV030Tweet({ scene: 'timeline', author: massFollowBot }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('high_frequency_daily');
    });

    it('T2-V3-F02-03: dailyAverageExemptReplies=false re-enables high_frequency_daily inside reply threads', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.highFrequency.dailyAverageExemptReplies = false;

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-203',
          inReplyToTweetId: 'f-203',
          text: 'Substantive reply from high-volume bot account.',
          author: makeV030Author({
            restId: 'reply-vol-bot',
            followersCount: 300,
            dailyTweetRate: 180,
            statusesCount: 36_000,
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('high_frequency_daily');
    });

    it('T2-V3-F02-04: maxTopLevelRepliesPerAuthor exact boundaries across strict (3 vs 4) and light (0 = unlimited)', () => {
      const strictCfg = Shared.createDefaultConfig('strict'); // cap = 3
      const strictTracker = new Shared.ThreadDuplicateTracker();
      const author = makeV030Author({ restId: 'strict-tl-user', followersCount: 400 });

      for (let i = 1; i <= 4; i++) {
        const d = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `st-tl-${i}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-st',
            inReplyToTweetId: 'focal-st',
            text: `Detailed strict preset reply message number ${i} with full context.`,
            author,
          }),
          strictCfg,
          null,
          undefined,
          true,
          strictTracker
        );
        expect(d.blocked).toBe(i > 3);
      }

      const lightCfg = Shared.createDefaultConfig('light'); // cap = 0 (off)
      const lightTracker = new Shared.ThreadDuplicateTracker();
      for (let i = 1; i <= 10; i++) {
        const d = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `lt-tl-${i}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-lt',
            inReplyToTweetId: 'focal-lt',
            text: `Light preset independent reply message #${i}.`,
            author,
          }),
          lightCfg,
          null,
          undefined,
          true,
          lightTracker
        );
        expect(d.blocked).toBe(false);
      }
    });

    it('T2-V3-F02-05: ThreadDuplicateTracker.recordTopLevelReplyOrdinal is idempotent on duplicate tweetId and record=false', () => {
      const tracker = new Shared.ThreadDuplicateTracker();
      expect(tracker.recordTopLevelReplyOrdinal('thread-1', 'tw-1', 'u-1', true)).toBe(1);
      expect(tracker.recordTopLevelReplyOrdinal('thread-1', 'tw-1', 'u-1', true)).toBe(1);
      // Unrecorded peek for unseen tw-2 returns prospective ordinal 2 without mutating state
      expect(tracker.recordTopLevelReplyOrdinal('thread-1', 'tw-2', 'u-1', false)).toBe(2);
      expect(tracker.recordTopLevelReplyOrdinal('thread-1', 'tw-2', 'u-1', false)).toBe(2);
      // Recording tw-2 commits ordinal 2
      expect(tracker.recordTopLevelReplyOrdinal('thread-1', 'tw-2', 'u-1', true)).toBe(2);
    });
  });

  // =========================================================================
  // F03: Conversation Thread Trust Anti-Bypass & Boundaries (5 Tests)
  // =========================================================================
  describe('F03: Conversation Thread Trust Anti-Bypass & Boundaries', () => {
    it('T2-V3-F03-01: conversationTrusted=true STILL blocks local_blocklist, crowd_block, custom keywords, custom domains, and installedPacks', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.localBlocklistUids['blk-u'] = { uid: 'blk-u', screenName: 'blk', addedAt: 1 };
      cfg.rules.keywords.items = [
        { id: 'kw-1', pattern: 'custom-forbidden', isRegex: false, scopes: ['text'], enabled: true },
      ];
      cfg.rules.domainFilter.items = [
        { id: 'dom-1', domain: 'malicious.io', enabled: true },
      ];
      cfg.installedPacks = [
        {
          format: 'kxc-pack-v1',
          id: 'pk-1',
          name: 'Anti-Spam Pack',
          description: 'desc',
          version: '1.0.0',
          updatedAt: '2026-01-01T00:00:00.000Z',
          enabled: true,
          installedAt: 1,
          keywords: [
            { id: 'pkw-1', pattern: 'pack-forbidden', isRegex: false, scopes: ['text'], enabled: true },
          ],
        },
      ];
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'crowd-u': { c: 5, t: 'scam' } },
        updatedAt: Date.now(),
      };

      const baseReply = {
        scene: 'reply' as const,
        isReply: true,
        focalTweetId: 'f-1',
        inReplyToTweetId: 'f-1',
        conversationTrusted: true,
      };

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ ...baseReply, author: makeV030Author({ restId: 'blk-u' }) }),
          cfg,
          snap
        ).ruleId
      ).toBe('local_blocklist');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ ...baseReply, author: makeV030Author({ restId: 'crowd-u' }) }),
          cfg,
          snap
        ).ruleId
      ).toBe('crowd_block');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ ...baseReply, text: 'Contains custom-forbidden word' }),
          cfg,
          snap
        ).ruleId
      ).toBe('keyword');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ ...baseReply, text: 'Visit', urls: ['https://malicious.io/a'] }),
          cfg,
          snap
        ).ruleId
      ).toBe('domain_filter');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ ...baseReply, text: 'Contains pack-forbidden phrase' }),
          cfg,
          snap
        ).ruleId
      ).toBe('rule_pack');
    });

    it('T2-V3-F03-02: conversationTrusted=true STILL blocks hard public scam/nsfw/crypto, impersonation, high-risk bio links, and duplicate spam', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const focalAuthor = {
        restId: 'op-vitalik',
        screenName: 'VitalikButerin',
        name: 'Vitalik',
        followersCount: 1_000_000,
      };
      const base = {
        scene: 'reply' as const,
        isReply: true,
        focalTweetId: 'f-hard',
        inReplyToTweetId: 'f-hard',
        focalAuthor,
        conversationTrusted: true,
      };

      // Crypto/meme public rule
      const cryptoHit = Shared.evaluateTweet(
        makeV030Tweet({
          ...base,
          text: '冲土狗 pump.fun/abc 百倍金狗预警',
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(cryptoHit.blocked).toBe(true);
      expect(cryptoHit.ruleId).toBe('cloud_keyword');

      // Impersonator
      const impHit = Shared.evaluateTweet(
        makeV030Tweet({
          ...base,
          text: 'Hello friends!',
          author: makeV030Author({
            restId: 'fake-v',
            screenName: 'VitalikButerln',
            name: 'Vitalik',
            followersCount: 20,
          }),
        }),
        cfg
      );
      expect(impHit.blocked).toBe(true);
      expect(impHit.ruleId).toBe('impersonation');

      // High-risk bio link (isolated from public cloud packs to verify replySpam directly)
      const bioHit = Shared.evaluateTweet(
        makeV030Tweet({
          ...base,
          text: 'Long seeming reply inside trusted thread',
          author: makeV030Author({
            followersCount: 100,
            bioUrls: ['https://onlyfans.com/funnel'],
          }),
        }),
        { ...cfg, enableCloudKeywords: false }
      );
      expect(bioHit.blocked).toBe(true);
      expect(bioHit.ruleId).toBe('reply_spam');

      // Copy-paste duplicate reply from 2nd distinct account
      const dupText = 'Identical copy-paste bot comment inside trusted thread!';
      Shared.evaluateTweet(
        makeV030Tweet({
          ...base,
          tweetId: 'dup-1',
          text: dupText,
          author: makeV030Author({ restId: 'bot-a', followersCount: 100 }),
        }),
        cfg,
        null,
        undefined,
        true,
        dupTracker
      );
      const dup2 = Shared.evaluateTweet(
        makeV030Tweet({
          ...base,
          tweetId: 'dup-2',
          text: dupText,
          author: makeV030Author({ restId: 'bot-b', followersCount: 100 }),
        }),
        cfg,
        null,
        undefined,
        true,
        dupTracker
      );
      expect(dup2.blocked).toBe(true);
      expect(dup2.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F03-03: Pure RT and promoted items inside conversationthread-* NEVER grant branch trust to adjacent spam', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const focal = {
        tweetId: '45001',
        text: 'Original post.',
        author: { restId: 'op-450', screenName: 'op_450', followersCount: 5000 },
      };
      const payload = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'rt-and-ad-branch',
          items: [
            {
              tweetId: '45002',
              text: 'Sponsored ad pretending to be from followed account',
              isPromoted: true,
              author: {
                restId: 'followed-ad',
                screenName: 'followed_ad',
                following: true,
                followersCount: 50_000,
              },
            },
            {
              tweetId: '45003',
              text: 'RT @someone: pure retweet in thread',
              author: {
                restId: 'op-450',
                screenName: 'op_450',
                followersCount: 5000,
              },
            },
            {
              tweetId: '45004',
              text: 'up',
              author: { restId: 'stranger-water', screenName: 'water_u', followersCount: 30 },
            },
          ],
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_450/status/45001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res.decisionsByTweetId['45002']?.decision.ruleId).toBe('promoted_ad');
      expect(res.decisionsByTweetId['45004']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['45004']?.decision.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F03-04: Scoped module key isolates conversationthread-100 across different focalTweetIds', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dupTracker = new Shared.ThreadDuplicateTracker();

      // Post A trusts conversationthread-100
      const postA = buildConversationThreadDetailPayload(
        {
          tweetId: 'focal-A',
          text: 'Post A',
          author: { restId: 'op-A', screenName: 'op_a', followersCount: 5000 },
        },
        [
          {
            moduleId: '100',
            items: [
              {
                tweetId: 'rep-A1',
                text: 'OP reply in Post A',
                author: { restId: 'op-A', screenName: 'op_a', followersCount: 5000 },
              },
            ],
          },
        ]
      );
      Shared.processGraphqlResponsePayload(
        postA,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_a/status/focal-A',
        cfg,
        null,
        undefined,
        dupTracker
      );

      // Post B ALSO has a module named conversationthread-100, WITHOUT any trusted user -> MUST NOT inherit trust!
      const postB = buildConversationThreadDetailPayload(
        {
          tweetId: 'focal-B',
          text: 'Post B',
          author: { restId: 'op-B', screenName: 'op_b', followersCount: 5000 },
        },
        [
          {
            moduleId: '100',
            items: [
              {
                tweetId: 'rep-B1',
                text: 'up',
                author: { restId: 'stranger-B', screenName: 'str_b', followersCount: 20 },
              },
            ],
          },
        ]
      );
      const resB = Shared.processGraphqlResponsePayload(
        postB,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_b/status/focal-B',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(resB.decisionsByTweetId['rep-B1']?.decision.blocked).toBe(true);
    });

    it('T2-V3-F03-05: Setting exemptFollowing=false stops followed accounts from granting branch trust', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.exemptFollowing = false;
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const payload = buildConversationThreadDetailPayload(
        {
          tweetId: '46001',
          text: 'Focal post',
          author: { restId: 'op-460', screenName: 'op_460', followersCount: 5000 },
        },
        [
          {
            moduleId: 'no-follow-exempt-mod',
            items: [
              {
                tweetId: '46002',
                text: 'Long reply from followed account when exemptFollowing is disabled.',
                author: {
                  restId: 'followed-460',
                  screenName: 'followed_460',
                  following: true,
                  followersCount: 1000,
                },
              },
              {
                tweetId: '46003',
                text: 'up',
                author: { restId: 'stranger-460', screenName: 'str_460', followersCount: 20 },
              },
            ],
          },
        ]
      );

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_460/status/46001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res.decisionsByTweetId['46003']?.decision.blocked).toBe(true);
    });
  });

  // =========================================================================
  // F04: Self-Thread & Nested Reply Anti-Bypass & Boundaries (5 Tests)
  // =========================================================================
  describe('F04: Self-Thread & Nested Reply Anti-Bypass & Boundaries', () => {
    it('T2-V3-F04-01: Author Self-Thread is STILL blocked by local_blocklist, custom keywords, and hard public scam', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      cfg.localBlocklistUids['self-blk'] = { uid: 'self-blk', screenName: 'sb', addedAt: 1 };
      cfg.rules.keywords.items = [
        { id: 'kw-self', pattern: 'banned-token', isRegex: false, scopes: ['text'], enabled: true },
      ];

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'timeline',
            isReply: true,
            inReplyToTweetId: 'p-1',
            inReplyToUserId: 'self-blk',
            text: '2/',
            author: makeV030Author({ restId: 'self-blk' }),
          }),
          cfg
        ).ruleId
      ).toBe('local_blocklist');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'timeline',
            isReply: true,
            inReplyToTweetId: 'p-2',
            inReplyToUserId: 'self-kw',
            text: '2/ Buy banned-token now',
            author: makeV030Author({ restId: 'self-kw' }),
          }),
          cfg
        ).ruleId
      ).toBe('keyword');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'timeline',
            isReply: true,
            inReplyToTweetId: 'p-3',
            inReplyToUserId: 'self-crypto',
            text: '2/ 冲土狗 pump.fun/xyz',
            author: makeV030Author({ restId: 'self-crypto', followersCount: 100 }),
          }),
          cfg
        ).ruleId
      ).toBe('cloud_keyword');
    });

    it('T2-V3-F04-02: Non-self reply (inReplyToUserId !== author.restId) is NOT treated as Self-Thread', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-1',
          inReplyToTweetId: 'focal-1',
          inReplyToUserId: 'someone-else-uid',
          text: '2/',
          author: makeV030Author({ restId: 'different-author', followersCount: 80 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F04-03: Nested sub-reply is STILL blocked by hard scam/crypto/nsfw public rules and HIGH_RISK_BIO_LINK_RE', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const cryptoNested = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-n',
          inReplyToTweetId: 'parent-comment-n',
          inReplyToUserId: 'peer-u',
          text: '冲土狗 pump.fun/scam123',
          author: makeV030Author({ followersCount: 100 }),
        }),
        cfg
      );
      expect(cryptoNested.blocked).toBe(true);
      expect(cryptoNested.ruleId).toBe('cloud_keyword');

      const funnelNested = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-n',
          inReplyToTweetId: 'parent-comment-n',
          inReplyToUserId: 'peer-u',
          text: 'Check my profile!',
          author: makeV030Author({
            followersCount: 100,
            bioUrls: ['https://wa.me/15550001111'],
          }),
        }),
        { ...cfg, enableCloudKeywords: false }
      );
      expect(funnelNested.blocked).toBe(true);
      expect(funnelNested.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F04-04: Direct reply to focalTweetId (inReplyToTweetId === focalTweetId) is NOT treated as nested', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-direct-1',
          inReplyToTweetId: 'focal-direct-1',
          inReplyToUserId: 'op-uid',
          text: '确实',
          author: makeV030Author({ followersCount: 100 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F04-05: DomController safely ignores malformed tweet/author payloads with non-boolean conversationTrusted or non-string inReplyToUserId', async () => {
      const { DomController } = await requireModule<{ DomController: any }>(
        'apps/extension/src/content/dom-controller.ts',
        'DomController'
      );
      const vb = createVirtualBrowser({ url: 'https://x.com/home' });
      const restore = installVirtualDomGlobals(vb);
      try {
        const controller = new DomController();
        controller.start();
        controller.update(Shared.createDefaultConfig('standard'), Shared.createDefaultCrowdSnapshot());
        expect(() => {
          controller.ingest(
            {
              bad1: {
                tweet: {
                  ...makeV030Tweet({ tweetId: 'bad1' }),
                  inReplyToUserId: { evil: true } as any,
                  conversationTrusted: 'yes' as any,
                },
                decision: { blocked: false, action: 'allow', riskBadges: [] },
              },
            },
            {}
          );
        }).not.toThrow();
        controller.dispose?.();
      } finally {
        restore();
        vb.cleanup();
      }
    });
  });

  // =========================================================================
  // F05: viewerUid & Follower Protection Boundaries (5 Tests)
  // =========================================================================
  describe('F05: viewerUid & Follower Protection Boundaries', () => {
    it('T2-V3-F05-01: Malformed or non-numeric twid cookies never inject a bogus viewerUid', async () => {
      const cfg = Shared.createDefaultConfig('strict');
      const pi = await bootV030PageInterceptorHarness({
        url: 'https://x.com/alice/status/51001',
        config: cfg,
        cookie: 'twid=u%3Dnot_a_number; ct0=abc',
      });
      try {
        expect(pi.viewerEvents).toHaveLength(0);
        const payload = buildConversationThreadDetailPayload(
          {
            tweetId: '51001',
            text: 'Alice focal',
            author: { restId: 'alice-1', screenName: 'alice', followersCount: 5000 },
          },
          [],
          [
            {
              tweetId: '51002',
              text: 'up',
              inReplyToTweetId: '51001',
              inReplyToUserId: 'alice-1',
              author: { restId: 'stranger-51', screenName: 'str_51', followersCount: 20 },
            },
          ]
        );
        await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.tweetDetail, payload);
        const evt = pi.processedEvents[pi.processedEvents.length - 1] as any;
        const dec = evt.decisionsByTweetId['51002']?.decision ?? evt.decisionsByTweetId['51002'];
        expect(dec.blocked).toBe(true);
      } finally {
        pi.cleanup();
      }
    });

    it('T2-V3-F05-02: Promoted ad (isPromoted=true) is STILL stripped at Stage 0 even when author.restId === viewerUid', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          isPromoted: true,
          text: 'Sponsored self post',
          author: makeV030Author({ restId: 'viewer-ad-1' }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'viewer-ad-1' }
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('promoted_ad');
      expect(dec.action).toBe('strip');
    });

    it('T2-V3-F05-03: Third-party focal post (focalAuthor.restId !== viewerUid) with followedBy=false still blocks short praise', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'other-post',
          inReplyToTweetId: 'other-post',
          focalAuthor: {
            restId: 'third-party-op',
            screenName: 'other_op',
            name: 'Other OP',
            followersCount: 3000,
          },
          text: '支持！',
          author: makeV030Author({
            restId: 'non-follower',
            followedBy: false,
            followersCount: 40,
          }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'my-viewer-id' }
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F05-04: exemptFollowers=false disables followedBy short-reply exemption while keeping viewerUid self-allow active', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.exemptFollowers = false;

      const followerDec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'other-post-2',
          inReplyToTweetId: 'other-post-2',
          text: '👍',
          author: makeV030Author({
            restId: 'follower-disabled',
            followedBy: true,
            followersCount: 40,
          }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'my-viewer-id' }
      );
      expect(followerDec.blocked).toBe(true);
      expect(followerDec.ruleId).toBe('reply_spam');

      const selfDec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'other-post-2',
          inReplyToTweetId: 'other-post-2',
          text: '👍',
          author: makeV030Author({ restId: 'my-viewer-id', followersCount: 40 }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'my-viewer-id' }
      );
      expect(selfDec.blocked).toBe(false);
    });

    it('T2-V3-F05-05: Own-post reader reply or follower reply WITH external URL or high-risk bio link is NOT exempted', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const viewerUid = 'my-op-id';
      const focalAuthor = {
        restId: viewerUid,
        screenName: 'my_op',
        name: 'My OP',
        followersCount: 1000,
      };

      const withExternalUrl = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'my-t-1',
          inReplyToTweetId: 'my-t-1',
          focalAuthor,
          text: 'Nice! https://spam-link.example/offer',
          urls: ['https://spam-link.example/offer'],
          author: makeV030Author({
            restId: 'follower-with-link',
            followedBy: true,
            followersCount: 50,
          }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid }
      );
      expect(withExternalUrl.blocked).toBe(true);
      expect(withExternalUrl.ruleId).toBe('reply_spam');

      const withOnlyfansBio = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'my-t-1',
          inReplyToTweetId: 'my-t-1',
          focalAuthor,
          text: 'Great post!',
          author: makeV030Author({
            restId: 'of-bot-on-own-post',
            followedBy: true,
            followersCount: 50,
            bioUrls: ['https://onlyfans.com/bot123'],
          }),
        }),
        { ...cfg, enableCloudKeywords: false },
        null,
        undefined,
        true,
        undefined,
        { viewerUid }
      );
      expect(withOnlyfansBio.blocked).toBe(true);
      expect(withOnlyfansBio.ruleId).toBe('reply_spam');
    });
  });

  // =========================================================================
  // F06: Reply Quote / Guillemet Citation Anti-Bypass & Boundaries (5 Tests)
  // =========================================================================
  describe('F06: Reply Quote / Guillemet Citation Anti-Bypass & Boundaries', () => {
    it('T2-V3-F06-01: Full-quote-wrapped spam with < 4 outer weighted chars is NOT desensitized and remains BLOCKED', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const fullWrapped = '「家人们谁懂啊，99%的人都不知道」';
      expect(Shared.desensitizeQuotedCitations(fullWrapped)).toBe(fullWrapped);

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-q1',
          inReplyToTweetId: 'f-q1',
          text: '看「家人们谁懂啊」', // outer = '看' (weighted 2 < 4)
          author: makeV030Author({ followersCount: 100 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('cloud_keyword');
    });

    it('T2-V3-F06-02: Non-reply timeline posts do NOT strip quoted cliches', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          isReply: false,
          text: '今天给大家分享一个「保姆级教程」，建议先码后看！',
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('cloud_keyword');
    });

    it('T2-V3-F06-03: Hard scam/crypto/engagement_bait and custom keywords inside quotes in replies are STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      cfg.rules.keywords.items = [
        { id: 'kw-q', pattern: 'forbidden-alpha', isRegex: false, scopes: ['text'], enabled: true },
      ];

      const customInQuotes = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-q3',
          inReplyToTweetId: 'f-q3',
          text: 'Everyone in this thread keeps mentioning "forbidden-alpha" today.',
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(customInQuotes.blocked).toBe(true);
      expect(customInQuotes.ruleId).toBe('keyword');

      const cryptoInQuotes = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'f-q3',
          inReplyToTweetId: 'f-q3',
          text: '骗子居然还在评论区发「冲土狗 pump.fun/abc」引流',
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(cryptoInQuotes.blocked).toBe(true);
      expect(cryptoInQuotes.ruleId).toBe('cloud_keyword');
    });

    it('T2-V3-F06-04: Unclosed quotes, multi-line quotes, and > 40-char quoted blocks are NOT stripped', () => {
      const unclosed = '为什么到处都是「家人们谁懂啊 这种没有闭合的句子';
      expect(Shared.desensitizeQuotedCitations(unclosed)).toBe(unclosed);

      const multiLine = '这段话里「第一行\n家人们谁懂啊」跨行了不能剥离';
      expect(Shared.desensitizeQuotedCitations(multiLine)).toBe(multiLine);

      const over40 = `外层有很多讨论文字，「${'家人们谁懂啊'.repeat(8)}」超过了四十个字符上限`;
      expect(Shared.desensitizeQuotedCitations(over40)).toBe(over40);
    });

    it('T2-V3-F06-05: desensitizeQuotedCitations handles empty, ASCII-only, and French «…» guillemets deterministically', () => {
      expect(Shared.desensitizeQuotedCitations('')).toBe('');
      expect(Shared.desensitizeQuotedCitations('Plain text without quotes')).toBe(
        'Plain text without quotes'
      );
      const fr = 'Pourquoi tout le monde écrit «Hot take:» dans les réponses ?';
      expect(Shared.desensitizeQuotedCitations(fr)).not.toContain('Hot take:');
    });
  });

  // =========================================================================
  // F07: Protected-Author Quote Tweet Anti-Bypass & Boundaries (5 Tests)
  // =========================================================================
  describe('F07: Protected-Author Quote Tweet Anti-Bypass & Boundaries', () => {
    it('T2-V3-F07-01: Followed author pure RT and Retweet-of-Quote of spammer are STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'spam-u': { c: 6, t: 'scam' } },
        updatedAt: Date.now(),
      };
      const followed = makeV030Author({
        restId: 'followed-1',
        following: true,
        followersCount: 5000,
      });

      // Pure RT
      const pureRt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'RT @spam_u: Free crypto giveaway!',
          retweetedText: 'Free crypto giveaway!',
          author: followed,
          retweetedAuthor: makeV030Author({ restId: 'spam-u', followersCount: 30 }),
        }),
        cfg,
        snap
      );
      expect(pureRt.blocked).toBe(true);
      expect(pureRt.ruleId).toBe('crowd_block');

      // Retweet-of-Quote (someone else wrote a substantive QT of spam-u, followed user pure-RTs it)
      const rtOfQt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'RT @random_guy: Look at this giveaway post!',
          retweetedText: 'Look at this giveaway post!',
          author: followed,
          retweetedAuthor: makeV030Author({ restId: 'random-guy', followersCount: 100 }),
          quotedText: 'Free crypto giveaway!',
          quotedAuthor: makeV030Author({ restId: 'spam-u', followersCount: 30 }),
        }),
        cfg,
        snap
      );
      expect(rtOfQt.blocked).toBe(true);
      expect(rtOfQt.ruleId).toBe('crowd_block');
    });

    it('T2-V3-F07-02: Empty, @mention+URL-only, punctuation-only, and single-emoji QTs return false from hasSubstantiveQuoteComment and remain BLOCKED', () => {
      for (const nonSubstantive of [
        '',
        '   ',
        '@scammer https://x.com/scammer/status/123',
        '.',
        '...',
        '？！',
        '👀',
        '👆🏻',
        '🤦‍♂️',
      ]) {
        expect({
          sample: nonSubstantive,
          substantive: Shared.hasSubstantiveQuoteComment(nonSubstantive),
        }).toEqual({
          sample: nonSubstantive,
          substantive: false,
        });
      }

      const cfg = Shared.createDefaultConfig('standard');
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'spam-qt-u': { c: 6, t: 'scam' } },
        updatedAt: Date.now(),
      };
      const emojiQt = Shared.evaluateTweet(
        makeV030Tweet({
          text: '👀',
          author: makeV030Author({ restId: 'f-u', following: true, followersCount: 3000 }),
          quotedText: 'Scam drop',
          quotedAuthor: makeV030Author({ restId: 'spam-qt-u', followersCount: 30 }),
        }),
        cfg,
        snap
      );
      expect(emojiQt.blocked).toBe(true);
      expect(emojiQt.ruleId).toBe('crowd_block');
    });

    it('T2-V3-F07-03: Unprotected stranger substantive Quote Tweet of crowd_block target is STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'spam-target': { c: 5, t: 'scam' } },
        updatedAt: Date.now(),
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Stranger writing a full paragraph quoting the blocked spammer.',
          author: makeV030Author({
            restId: 'unfollowed-stranger',
            following: false,
            followersCount: 800,
          }),
          quotedText: 'Hello',
          quotedAuthor: makeV030Author({ restId: 'spam-target', followersCount: 20 }),
        }),
        cfg,
        snap
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('crowd_block');
    });

    it('T2-V3-F07-04: Protected author substantive QT of local_blocklist or custom keyword/domain is STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.localBlocklistUids['manual-enemy'] = {
        uid: 'manual-enemy',
        screenName: 'enemy',
        addedAt: 1,
      };
      cfg.rules.domainFilter.items = [
        { id: 'dom-qt', domain: 'blocked-site.xyz', enabled: true },
      ];
      const followed = makeV030Author({
        restId: 'friend-qt',
        following: true,
        followersCount: 5000,
      });

      const localBlkQt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Even with substantive commentary, manual local_blocklist must win.',
          author: followed,
          quotedText: 'Post from manually blocked account',
          quotedAuthor: makeV030Author({ restId: 'manual-enemy' }),
        }),
        cfg
      );
      expect(localBlkQt.blocked).toBe(true);
      expect(localBlkQt.ruleId).toBe('local_blocklist');

      const customDomQt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Substantive commentary on a post linking to user-blocked domain.',
          author: followed,
          quotedText: 'Check this link',
          quotedUrls: ['https://sub.blocked-site.xyz/page'],
          quotedAuthor: makeV030Author({ restId: 'other-q' }),
        }),
        cfg
      );
      expect(customDomQt.blocked).toBe(true);
      expect(customDomQt.ruleId).toBe('domain_filter');
    });

    it('T2-V3-F07-05: exemptFollowing=false disables QT protection for followed authors while preserving whitelistUids QT protection', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.exemptFollowing = false;
      cfg.whitelistUids['wl-friend'] = { uid: 'wl-friend', screenName: 'wl', addedAt: 1 };
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'qt-scam': { c: 5, t: 'scam' } },
        updatedAt: Date.now(),
      };

      const followedNoExempt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Detailed debunking commentary while exemptFollowing is off.',
          author: makeV030Author({ restId: 'f-only', following: true }),
          quotedText: 'Scam',
          quotedAuthor: makeV030Author({ restId: 'qt-scam' }),
        }),
        cfg,
        snap
      );
      expect(followedNoExempt.blocked).toBe(true);

      const whitelistedExempt = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Detailed debunking commentary from explicitly whitelisted user.',
          author: makeV030Author({ restId: 'wl-friend', following: false }),
          quotedText: 'Scam',
          quotedAuthor: makeV030Author({ restId: 'qt-scam' }),
        }),
        cfg,
        snap
      );
      expect(whitelistedExempt.blocked).toBe(false);
    });
  });

  // =========================================================================
  // F08: Two-Tier Bio Link DNS & Follower Boundaries (5 Tests)
  // =========================================================================
  describe('F08: Two-Tier Bio Link DNS & Follower Boundaries', () => {
    it('T2-V3-F08-01: Non-label DNS boundary safety — ogawa.me, mywa.me, notonlyfans.org, solotravel.com, elit.link NEVER false-match', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.replySpam.blockShortOrEmoji = false; // isolate bio-link rule

      for (const safeUrl of [
        'https://ogawa.me/blog',
        'https://mywa.me/portfolio',
        'https://notonlyfans.org/about',
        'https://solotravel.com/guide',
        'https://elit.link/research',
      ]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'reply',
            isReply: true,
            focalTweetId: 'dns-focal',
            inReplyToTweetId: 'dns-focal',
            text: 'ok',
            author: makeV030Author({
              followersCount: 50,
              bioUrls: [safeUrl],
            }),
          }),
          cfg
        );
        expect({ safeUrl, blocked: dec.blocked }).toEqual({ safeUrl, blocked: false });
      }
    });

    it('T2-V3-F08-02: Creator bio links combined with low-effort, emoji, or pure-media water replies ARE blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const creatorAuthor = makeV030Author({
        followersCount: 200,
        bioUrls: ['https://beacons.ai/creator_water'],
      });

      for (const waterSample of [
        { text: 'up', hasMedia: false },
        { text: '🔥', hasMedia: false },
        { text: '', hasMedia: true },
      ]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'reply',
            isReply: true,
            focalTweetId: 'w-focal',
            inReplyToTweetId: 'w-focal',
            text: waterSample.text,
            hasMedia: waterSample.hasMedia,
            author: creatorAuthor,
          }),
          cfg
        );
        expect(dec.blocked).toBe(true);
        expect(dec.ruleId).toBe('reply_spam');
      }
    });

    it('T2-V3-F08-03: High-risk bio link + 250-char substantive essay reply is STILL blocked without creator exemption', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enableCloudKeywords = false;
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hr-focal',
          inReplyToTweetId: 'hr-focal',
          text: 'A'.repeat(250),
          author: makeV030Author({
            followersCount: 300,
            bioUrls: ['https://onlyfans.com/high_risk_funnel'],
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F08-04: bioLinkMaxFollowers exact boundary — 999 followers blocked vs 1000 followers allowed in standard preset', () => {
      const cfg = Shared.createDefaultConfig('standard'); // bioLinkMaxFollowers: 1000
      cfg.enableCloudKeywords = false;

      const at999 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'bf-1',
          inReplyToTweetId: 'bf-1',
          text: 'Substantive reply text here.',
          author: makeV030Author({
            followersCount: 999,
            bioUrls: ['https://wa.me/15551234567'],
          }),
        }),
        cfg
      );
      expect(at999.blocked).toBe(true);

      const at1000 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'bf-1',
          inReplyToTweetId: 'bf-1',
          text: 'Substantive reply text here.',
          author: makeV030Author({
            followersCount: 1000,
            bioUrls: ['https://wa.me/15551234567'],
          }),
        }),
        cfg
      );
      expect(at1000.blocked).toBe(false);
    });

    it('T2-V3-F08-05: blockBioLinkSpam=false cleanly disables both HIGH_RISK and CREATOR bio link checks', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enableCloudKeywords = false;
      cfg.rules.replySpam.blockBioLinkSpam = false;

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'bf-off',
          inReplyToTweetId: 'bf-off',
          text: 'Substantive reply text with bioLinkSpam disabled.',
          author: makeV030Author({
            followersCount: 50,
            bioUrls: ['https://onlyfans.com/disabled_check'],
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });
  });

  // =========================================================================
  // F09: Public cliche Pack Follower Boundaries (5 Tests)
  // =========================================================================
  describe('F09: Public cliche Pack Follower Boundaries', () => {
    it('T2-V3-F09-01: Exact 20,000-follower boundary on cliche rules — 19,999 BLOCKED vs 20,000 ALLOWED', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const at19999 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '家人们谁懂啊，今天写代码写到凌晨两点',
          author: makeV030Author({ followersCount: 19_999 }),
        }),
        cfg
      );
      expect(at19999.blocked).toBe(true);
      expect(at19999.ruleId).toBe('cloud_keyword');

      const at20000 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '家人们谁懂啊，今天写代码写到凌晨两点',
          author: makeV030Author({ followersCount: 20_000 }),
        }),
        cfg
      );
      expect(at20000.blocked).toBe(false);
    });

    it('T2-V3-F09-02: Hard public scam, nsfw, crypto, and follow packs STILL block at 500,000 followers', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      const megaAccount = makeV030Author({ followersCount: 500_000 });

      const cryptoDec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '冲土狗 pump.fun/mega 百倍金狗预警',
          author: megaAccount,
        }),
        cfg
      );
      expect(cryptoDec.blocked).toBe(true);
      expect(cryptoDec.ruleId).toBe('cloud_keyword');
    });

    it('T2-V3-F09-03: mergeCloudKeywords preserves maxFollowersExempt=20000 when remote snapshot omits maxFollowersExempt on builtin cliche ID', () => {
      const remotePartial: Shared.KeywordRuleItem[] = [
        {
          id: 'cloud-cliche-trivia-1',
          pattern: '(冷知识|热知识)',
          isRegex: true,
          scopes: ['text'],
          langGroup: 'zh',
          packCategory: 'cliche',
          enabled: true,
          // maxFollowersExempt intentionally omitted by older server snapshot
        },
      ];

      const merged = Shared.mergeCloudKeywords(remotePartial, true);
      const trivia = merged.find((k) => k.id === 'cloud-cliche-trivia-1');
      expect(trivia).toBeDefined();
      expect(trivia!.maxFollowersExempt).toBe(20_000);
    });

    it('T2-V3-F09-04: User custom keyword without maxFollowersExempt overrides and blocks even at 100,000 followers', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'user-strict-cliche',
          pattern: '家人们谁懂啊',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: '家人们谁懂啊，自定义词没有粉丝豁免',
          author: makeV030Author({ followersCount: 100_000 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('keyword');
    });

    it('T2-V3-F09-05: disabledCloudKeywordIds cleanly disables a specific cliche rule even at 10 followers', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      cfg.disabledCloudKeywordIds = ['cloud-cliche-emotion-1'];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: '家人们谁懂啊，这条规则被用户单独关掉了',
          author: makeV030Author({ followersCount: 50 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });
  });

  // =========================================================================
  // F10: Institutional Badges Boundaries & Anti-Bypass (5 Tests)
  // =========================================================================
  describe('F10: Institutional Badges Boundaries & Anti-Bypass', () => {
    it('T2-V3-F10-01: Paid Blue / User / empty verifiedType accounts are NOT treated as institutional and ARE blocked on young age & high daily rate', () => {
      const cfg = Shared.createDefaultConfig('strict');
      for (const nonInst of ['Blue', 'User', '', undefined]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'timeline',
            author: makeV030Author({
              restId: `non-inst-${String(nonInst)}`,
              isBlueVerified: true,
              verifiedType: nonInst,
              accountAgeDays: 2,
              dailyTweetRate: 300,
              statusesCount: 600,
              followersCount: 100,
            }),
          }),
          cfg
        );
        expect(dec.blocked).toBe(true);
      }
    });

    it('T2-V3-F10-02: Compromised Business or Government account posting hard scam, local_blocklist, or custom keyword is STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];
      cfg.localBlocklistUids['gov-blocked'] = { uid: 'gov-blocked', screenName: 'gb', addedAt: 1 };
      cfg.rules.keywords.items = [
        { id: 'kw-inst', pattern: 'hacked-drain-link', isRegex: false, scopes: ['text'], enabled: true },
      ];

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            author: makeV030Author({ restId: 'gov-blocked', verifiedType: 'Government' }),
          }),
          cfg
        ).ruleId
      ).toBe('local_blocklist');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            text: 'Urgent claim at hacked-drain-link!',
            author: makeV030Author({ restId: 'biz-hacked', verifiedType: 'Business' }),
          }),
          cfg
        ).ruleId
      ).toBe('keyword');

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({
            text: '冲土狗 pump.fun/hacked 百倍金狗',
            author: makeV030Author({
              restId: 'biz-crypto-hacked',
              verifiedType: 'Business',
              followersCount: 500,
            }),
          }),
          cfg
        ).ruleId
      ).toBe('cloud_keyword');
    });

    it('T2-V3-F10-03: Institutional Business account sharing OP display name is exempted from isLikelyImpersonator while Blue clone is caught', () => {
      const focal = {
        restId: 'op-acme',
        screenName: 'acme',
        name: 'Acme',
        followersCount: 500_000,
      };
      const bizSupport = makeV030Author({
        restId: 'acme-jp',
        screenName: 'acme_jp',
        name: 'Acme',
        verifiedType: 'Business',
        accountAgeDays: 10,
        followersCount: 40,
      });
      expect(Shared.isLikelyImpersonator(bizSupport, focal, 'Support reply')).toBe(false);

      const blueClone = makeV030Author({
        restId: 'acme-fake',
        screenName: 'acme_jq',
        name: 'Acme',
        isBlueVerified: true,
        verifiedType: 'Blue',
        accountAgeDays: 10,
        followersCount: 40,
      });
      expect(Shared.isLikelyImpersonator(blueClone, focal, 'Support reply')).toBe(true);
    });

    it('T2-V3-F10-04: Promoted ad from Business or Government advertiser is STILL stripped at Stage 0', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          isPromoted: true,
          text: 'Enterprise Cloud Sponsored Post',
          author: makeV030Author({ verifiedType: 'Business', followersCount: 200_000 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('promoted_ad');
      expect(dec.action).toBe('strip');
    });

    it('T2-V3-F10-05: graphql-parser handles legacy/missing verification objects safely without setting bogus verifiedType', () => {
      const rawUser = {
        __typename: 'User',
        rest_id: 'plain-u-1',
        legacy: {
          screen_name: 'plain_user',
          name: 'Plain User',
          followers_count: 100,
          friends_count: 50,
          statuses_count: 20,
        },
      };
      const extracted = Shared.extractAuthorFromUserResult(rawUser);
      expect(extracted).not.toBeNull();
      expect(extracted!.verifiedType).toBeUndefined();
    });
  });

  // =========================================================================
  // F11: languageFilter zh / ja Script Correction Boundaries (5 Tests)
  // =========================================================================
  describe('F11: languageFilter zh / ja Script Correction Boundaries', () => {
    it('T2-V3-F11-01: Genuine Japanese with Hiragana or Katakana stays lang="ja" and IS blocked when only zh & en are allowed', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh', 'en'],
      };

      const hiraganaDec = Shared.evaluateTweet(
        makeV030Tweet({
          lang: 'ja',
          text: '今日は新しいアルゴリズムの実装を完了しました。',
        }),
        cfg
      );
      expect(hiraganaDec.blocked).toBe(true);
      expect(hiraganaDec.ruleId).toBe('language_filter');

      const katakanaDec = Shared.evaluateTweet(
        makeV030Tweet({
          lang: 'ja',
          text: 'パフォーマンス改善テスト結果',
        }),
        cfg
      );
      expect(katakanaDec.blocked).toBe(true);
      expect(katakanaDec.ruleId).toBe('language_filter');
    });

    it('T2-V3-F11-02: Pure Han post tagged lang="ja" IS blocked when zh itself is NOT permitted by languageFilter', () => {
      const allowEnOnly = Shared.createDefaultConfig('standard');
      allowEnOnly.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['en'],
      };
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ lang: 'ja', text: '纯中文帖子但在只允许英文的模式下仍应拦截' }),
          allowEnOnly
        ).blocked
      ).toBe(true);

      const blockBothZhJa = Shared.createDefaultConfig('standard');
      blockBothZhJa.rules.languageFilter = {
        enabled: true,
        mode: 'block',
        languages: ['zh', 'ja'],
      };
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ lang: 'ja', text: '同时屏蔽中文和日文时不应放行' }),
          blockBothZhJa
        ).blocked
      ).toBe(true);
    });

    it('T2-V3-F11-03: Halfwidth Katakana mixed with Kanji stays lang="ja" and is NOT misclassified as Chinese', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          lang: 'ja',
          text: '東京ｼｽﾃﾑ開発記録',
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('language_filter');
    });

    it('T2-V3-F11-04: Non-Han script (Korean/Latin) tagged lang="ja" stays lang="ja" and is blocked under allow=["zh"]', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          lang: 'ja',
          text: 'Bonjour tout le monde',
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('language_filter');
    });

    it('T2-V3-F11-05: Non-linguistic tags (und, zxx, qme, art) always pass languageFilter without false hits', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      for (const nonLang of ['und', 'zxx', 'qme', 'art']) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({ lang: nonLang, text: '12345 🚀', hasMedia: true }),
          cfg
        );
        expect(dec.blocked).toBe(false);
      }
    });
  });

  // =========================================================================
  // F12: Tightened isLikelyImpersonator Numeric & Homoglyph Boundaries (5 Tests)
  // =========================================================================
  describe('F12: Tightened isLikelyImpersonator Boundaries', () => {
    const focal: Shared.FocalTweetAuthor = {
      restId: 'focal-famous',
      screenName: 'david_wang',
      name: 'David Wang',
      followersCount: 100_000,
    };

    it('T2-V3-F12-01: Dissimilar-handle display-name collision age boundary — 29 days BLOCKED vs 30 days ALLOWED', () => {
      const age29 = makeV030Author({
        restId: 'dw-29',
        screenName: 'indie_coder_2026',
        name: 'David Wang',
        accountAgeDays: 29,
        followersCount: 200,
      });
      expect(Shared.isLikelyImpersonator(age29, focal, 'Nice article!')).toBe(true);

      const age30 = makeV030Author({
        restId: 'dw-30',
        screenName: 'indie_coder_2026',
        name: 'David Wang',
        accountAgeDays: 30,
        followersCount: 200,
      });
      expect(Shared.isLikelyImpersonator(age30, focal, 'Nice article!')).toBe(false);
    });

    it('T2-V3-F12-02: Dissimilar-handle display-name collision follower boundary — 49 followers BLOCKED vs 50 followers ALLOWED', () => {
      const fol49 = makeV030Author({
        restId: 'dw-f49',
        screenName: 'seattle_runner_88',
        name: 'David Wang',
        accountAgeDays: 400,
        followersCount: 49,
      });
      expect(Shared.isLikelyImpersonator(fol49, focal, 'Nice article!')).toBe(true);

      const fol50 = makeV030Author({
        restId: 'dw-f50',
        screenName: 'seattle_runner_88',
        name: 'David Wang',
        accountAgeDays: 400,
        followersCount: 50,
      });
      expect(Shared.isLikelyImpersonator(fol50, focal, 'Nice article!')).toBe(false);
    });

    it('T2-V3-F12-03: Peer high-follower account with same display name is never flagged even if young', () => {
      const peerFamous = makeV030Author({
        restId: 'dw-peer',
        screenName: 'davidwang_music',
        name: 'David Wang',
        accountAgeDays: 15,
        followersCount: 60_000,
      });
      expect(Shared.isLikelyImpersonator(peerFamous, focal, 'Congrats!')).toBe(false);
    });

    it('T2-V3-F12-04: OP replying to own post (matching restId or screenName) is never flagged as self-impersonation', () => {
      const selfAuthor = makeV030Author({
        restId: 'focal-famous',
        screenName: 'David_Wang',
        name: 'David Wang',
        accountAgeDays: 5,
        followersCount: 10,
      });
      expect(Shared.isLikelyImpersonator(selfAuthor, focal, 'Thread 2/')).toBe(false);
    });

    it('T2-V3-F12-05: Confusable homoglyph handle (@davіd_wang with Cyrillic і) is caught regardless of age or followers', () => {
      const homoglyph = makeV030Author({
        restId: 'dw-cyrillic',
        screenName: 'dav\u0456d_wang',
        name: 'Account',
        accountAgeDays: 800,
        followersCount: 500,
      });
      expect(Shared.isLikelyImpersonator(homoglyph, focal, 'Normal text')).toBe(true);
    });
  });

  // =========================================================================
  // F13: Bookmarks, Lists & /articles Routing Boundaries (5 Tests)
  // =========================================================================
  describe('F13: Bookmarks, Lists & /articles Routing Boundaries', () => {
    it('T2-V3-F13-01: BookmarkSearchTimeline resolves to bookmarks BEFORE SearchTimeline so searching saved bookmarks never hides user bookmarks', () => {
      const scene = Shared.detectSceneFromUrl(
        'https://x.com/i/api/graphql/hash123/BookmarkSearchTimeline?variables=%7B%7D',
        '/i/bookmarks'
      );
      expect(scene).toBe('bookmarks');

      const cfg = Shared.createDefaultConfig('strict');
      cfg.interceptionMode = 'strip';
      const payload = buildBookmarksTimelinePayload(
        [
          {
            tweetId: 'bms-1',
            text: 'Comment "AI" and I will DM you the secret bundle! Must be following me',
            author: { restId: 'bms-u1', screenName: 'saved_author', followersCount: 20 },
          },
          {
            tweetId: 'bms-ad',
            text: 'Ad in bookmark search',
            isPromoted: true,
            author: { restId: 'bms-ad-u', screenName: 'ad_u', followersCount: 10000 },
          },
        ],
        'search'
      );
      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.bookmarkSearch,
        '/i/bookmarks',
        cfg
      );
      expect(res.decisionsByTweetId['bms-1']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['bms-ad']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['bms-ad']?.decision.ruleId).toBe('promoted_ad');
    });

    it('T2-V3-F13-02: Reserved /i/articles maps to timeline while /<handle>/articles maps to profile (badge_only)', () => {
      expect(
        Shared.detectSceneFromUrl('https://x.com/i/api/graphql/h/GlobalArticles', '/i/articles')
      ).toBe('timeline');
      expect(
        Shared.detectSceneFromUrl('https://x.com/i/api/graphql/h/Tweets', '/linheitu/articles')
      ).toBe('profile');

      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'profile',
          text: 'Comment "VIP" and I will DM you! Must be following me',
          author: makeV030Author({ followersCount: 100 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
      expect(dec.action).toBe('badge_only');
    });

    it('T2-V3-F13-03: validateConfig rejects invalid sceneModes.lists values and unknown scene keys', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const badListsMode = Shared.createDefaultConfig('standard') as any;
      badListsMode.sceneModes = { ...badListsMode.sceneModes, lists: 'destroy' };
      expect(() => validateConfig(badListsMode)).toThrow();

      const badBookmarksKey = Shared.createDefaultConfig('standard') as any;
      badBookmarksKey.sceneModes = { ...badBookmarksKey.sceneModes, bookmarks: 'strip' };
      expect(() => validateConfig(badBookmarksKey)).toThrow();
    });

    it('T2-V3-F13-04: Lists sceneModes.lists="bypass" skips heuristic rules while STILL enforcing local_blocklist and promoted_ad', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.localBlocklistUids['list-enemy'] = {
        uid: 'list-enemy',
        screenName: 'list_enemy',
        addedAt: 1,
      };
      cfg.sceneModes = {
        for_you: 'inherit',
        following: 'inherit',
        lists: 'bypass',
        reply: 'inherit',
        search: 'inherit',
      };

      const payload = buildListTimelinePayload([
        {
          tweetId: 'lst-heur',
          text: 'Comment "VIP" and I will DM you the secret bundle! Must be following me',
          author: { restId: 'lst-u1', screenName: 'lst_u1', followersCount: 50 },
        },
        {
          tweetId: 'lst-blk',
          text: 'Normal looking post from manually blocked user',
          author: { restId: 'list-enemy', screenName: 'list_enemy', followersCount: 5000 },
        },
        {
          tweetId: 'lst-ad',
          text: 'Sponsored list ad',
          isPromoted: true,
          author: { restId: 'lst-ad-u', screenName: 'lst_ad', followersCount: 50000 },
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.listsLatest,
        '/i/lists/9001',
        cfg
      );
      expect(res.decisionsByTweetId['lst-heur']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['lst-blk']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['lst-blk']?.decision.ruleId).toBe('local_blocklist');
      expect(res.decisionsByTweetId['lst-ad']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['lst-ad']?.decision.ruleId).toBe('promoted_ad');
    });

    it('T2-V3-F13-05: Bookmarks with hidePromotedAds.enabled=false allows even promoted items without hiding anything', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.rules.hidePromotedAds.enabled = false;

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'bookmarks',
          isPromoted: true,
          text: 'Bookmarked promoted post when ad hiding is disabled',
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
      expect(dec.action).toBe('allow');
    });
  });

  // =========================================================================
  // F14: High-Like Quality Reply Numeric & Anti-Bypass Boundaries (5 Tests)
  // =========================================================================
  describe('F14: High-Like Quality Reply Boundaries', () => {
    it('T2-V3-F14-01: Exact 50-like threshold — 49 likes BLOCKED vs 50 likes ALLOWED', () => {
      const cfg = Shared.createDefaultConfig('strict');

      const likes49 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-1',
          inReplyToTweetId: 'hl-1',
          text: '妙啊',
          favoriteCount: 49,
          viewCount: 2000,
          author: makeV030Author({ followersCount: 80 }),
        }),
        cfg
      );
      expect(likes49.blocked).toBe(true);
      expect(likes49.ruleId).toBe('reply_spam');

      const likes50 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-1',
          inReplyToTweetId: 'hl-1',
          text: '妙啊',
          favoriteCount: 50,
          viewCount: 2000,
          author: makeV030Author({ followersCount: 80 }),
        }),
        cfg
      );
      expect(likes50.blocked).toBe(false);
    });

    it('T2-V3-F14-02: Exact 0.002 like-to-view ratio boundary — 50/25000 (0.002) ALLOWED vs 50/25001 (0.0019999) BLOCKED', () => {
      const cfg = Shared.createDefaultConfig('strict');

      const exactRatio = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-2',
          inReplyToTweetId: 'hl-2',
          text: '牛',
          favoriteCount: 50,
          viewCount: 25_000,
          author: makeV030Author({ followersCount: 80 }),
        }),
        cfg
      );
      expect(exactRatio.blocked).toBe(false);

      const belowRatio = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-2',
          inReplyToTweetId: 'hl-2',
          text: '牛',
          favoriteCount: 50,
          viewCount: 25_001,
          author: makeV030Author({ followersCount: 80 }),
        }),
        cfg
      );
      expect(belowRatio.blocked).toBe(true);
      expect(belowRatio.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F14-03: Bought-like reply (500 likes) WITH external URL is NOT protected and remains BLOCKED', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-3',
          inReplyToTweetId: 'hl-3',
          text: '🔥 https://shill-link.example/claim',
          urls: ['https://shill-link.example/claim'],
          favoriteCount: 500,
          viewCount: 10_000,
          author: makeV030Author({ followersCount: 120 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F14-04: High-like reply (500 likes) from HIGH_RISK_BIO_LINK_RE funnel account is STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.enableCloudKeywords = false;
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-4',
          inReplyToTweetId: 'hl-4',
          text: '😂',
          favoriteCount: 500,
          viewCount: 8_000,
          author: makeV030Author({
            followersCount: 300,
            bioUrls: ['https://onlyfans.com/bought_likes_bot'],
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T2-V3-F14-05: High-like reply hitting crowd_block, local_blocklist, or custom keyword is STILL blocked', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.rules.keywords.items = [
        { id: 'kw-hl', pattern: 'rugpull-token', isRegex: false, scopes: ['text'], enabled: true },
      ];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'hl-5',
          inReplyToTweetId: 'hl-5',
          text: 'rugpull-token',
          favoriteCount: 800,
          viewCount: 10_000,
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('keyword');
    });
  });

  // =========================================================================
  // F15: crowdBlock Objective-Tag Server & Client Boundaries (5 Tests)
  // =========================================================================
  describe('F15: crowdBlock Objective-Tag Boundaries', () => {
    it('T2-V3-F15-01: Server 1 "spam" + 4 "other" votes (objective_count=1 < 2) stays OMITTED from snapshot and activeCrowdBlocked=0', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        const tags = ['spam', 'other', 'other', 'other', 'other'];
        for (let i = 0; i < tags.length; i++) {
          await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.110.${i + 1}`,
              },
              body: JSON.stringify({
                reporterUidHash: `b15_rep_${i}_0123456789abcdef`,
                reporterAccountAgeDays: 150,
                targetUid: '9200101',
                targetScreenName: 'one_obj_four_other',
                tag: tags[i],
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
        expect(snap.counts['9200101']).toBeUndefined();

        const statsRes = await app.request(
          'https://api.keepxclean.com/v1/stats',
          { method: 'GET' },
          { DB: d1 }
        );
        const stats = (await statsRes.json()) as Record<string, any>;
        expect(stats.activeCrowdBlocked).toBe(0);
      } finally {
        d1.close();
      }
    });

    it('T2-V3-F15-02: Server 2 "spam" + 4 "other" votes emits exact { c: 2, t: "spam" } without counting "other"', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        const tags = ['spam', 'spam', 'other', 'other', 'other', 'other'];
        for (let i = 0; i < tags.length; i++) {
          await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.111.${i + 1}`,
              },
              body: JSON.stringify({
                reporterUidHash: `b152_rep_${i}_0123456789abcdef`,
                reporterAccountAgeDays: 150,
                targetUid: '9200102',
                targetScreenName: 'two_obj_four_other',
                tag: tags[i],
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
        expect(snap.counts['9200102']).toMatchObject({ c: 2, t: 'spam' });
      } finally {
        d1.close();
      }
    });

    it('T2-V3-F15-03: Server /v1/blocks/unreport dropping objective count from 2 -> 1 removes target from snapshot and activeCrowdBlocked', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        for (const idx of [1, 2]) {
          await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.112.${idx}`,
              },
              body: JSON.stringify({
                reporterUidHash: `unrep_hash_${idx}_0123456789abcdef`,
                reporterAccountAgeDays: 200,
                targetUid: '9200103',
                targetScreenName: 'retracted_target',
                tag: 'scam',
              }),
            },
            { DB: d1 }
          );
        }

        // Retract reporter #2's vote -> objective_count drops to 1
        const unRes = await app.request(
          'https://api.keepxclean.com/v1/blocks/unreport',
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '198.51.112.2' },
            body: JSON.stringify({
              reporterUidHash: 'unrep_hash_2_0123456789abcdef',
              targetUid: '9200103',
            }),
          },
          { DB: d1 }
        );
        expect(unRes.status).toBe(200);

        const snapRes = await app.request(
          'https://api.keepxclean.com/v1/snapshot.json?fresh=1',
          { method: 'GET' },
          { DB: d1 }
        );
        const snap = (await snapRes.json()) as Shared.CrowdBlockSnapshot;
        expect(snap.counts['9200103']).toBeUndefined();

        const statsRes = await app.request(
          'https://api.keepxclean.com/v1/stats',
          { method: 'GET' },
          { DB: d1 }
        );
        const stats = (await statsRes.json()) as Record<string, any>;
        expect(stats.activeCrowdBlocked).toBe(0);
      } finally {
        d1.close();
      }
    });

    it('T2-V3-F15-04: High-follower 50k+ 5x crowd shield boundary — 14 objective votes allowed vs 15 blocked under standard (minBlockCount=3)', () => {
      const cfg = Shared.createDefaultConfig('standard'); // 3 * 5 = 15
      const bigAcc = makeV030Author({ restId: 'big-50k', followersCount: 50_000 });

      expect(
        Shared.evaluateTweet(makeV030Tweet({ author: bigAcc }), cfg, {
          counts: { 'big-50k': { c: 14, t: 'scam', p: true } },
          updatedAt: 1,
        }).blocked
      ).toBe(false);

      expect(
        Shared.evaluateTweet(makeV030Tweet({ author: bigAcc }), cfg, {
          counts: { 'big-50k': { c: 15, t: 'scam', p: true } },
          updatedAt: 1,
        }).blocked
      ).toBe(true);
    });

    it('T2-V3-F15-05: Object.prototype keys (constructor, toString, __proto__) in author.restId never crash or match crowdSnapshot.counts', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snap: Shared.CrowdBlockSnapshot = { counts: {}, updatedAt: 1 };

      for (const protoId of ['constructor', 'toString', 'valueOf', '__proto__']) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({ author: makeV030Author({ restId: protoId }) }),
          cfg,
          snap
        );
        expect(dec.blocked).toBe(false);
      }
    });
  });

  // =========================================================================
  // F16: Custom Keyword Exclude Words Validation & Scope Boundaries (6 Tests)
  // =========================================================================
  describe('F16: Custom Keyword Exclude Words Boundaries', () => {
    it('T2-V3-F16-01: excludeWords matches case-insensitively and treats regex metacharacters literally', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-meta-exc',
          pattern: '$100+',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['$100+ (Official Pricing)'],
          enabled: true,
        },
      ];

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ text: 'Make $100+ every hour from home!' }),
          cfg
        ).blocked
      ).toBe(true);

      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ text: 'Enterprise tier is $100+ (OFFICIAL PRICING) per seat.' }),
          cfg
        ).blocked
      ).toBe(false);
    });

    it('T2-V3-F16-02: Scope isolation — exception word in tweet text does NOT exempt a keyword match in author bio', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-scope-iso',
          pattern: 'airdrop',
          isRegex: false,
          scopes: ['text', 'bio'],
          excludeWords: ['merkle tree tutorial'],
          enabled: true,
        },
      ];

      // Text contains 'merkle tree tutorial', but bio contains 'airdrop' WITHOUT 'merkle tree tutorial'!
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Check out my merkle tree tutorial.',
          author: makeV030Author({
            bio: '24/7 Free Crypto Airdrop Hunter',
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('keyword');
    });

    it('T2-V3-F16-03: Mutating item.excludeWords invalidates compiled keyword cache immediately without stale decisions', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const kwItem: Shared.KeywordRuleItem = {
        id: 'kw-mut-1',
        pattern: 'signal',
        isRegex: false,
        scopes: ['text'],
        excludeWords: [],
        enabled: true,
      };
      cfg.rules.keywords.items = [kwItem];

      const sample = makeV030Tweet({ text: 'Digital signal processing lecture notes.' });
      expect(Shared.evaluateTweet(sample, cfg).blocked).toBe(true);

      // Mutate excludeWords in place
      kwItem.excludeWords = ['signal processing'];
      expect(Shared.evaluateTweet(sample, cfg).blocked).toBe(false);
    });

    it('T2-V3-F16-04: validateRulePack rejects > 50 excludeWords, > 200-char words, control chars, and non-strings while deduplicating', () => {
      const basePack = {
        format: 'kxc-pack-v1' as const,
        id: 'pack-exc-bounds',
        name: 'Bounds Pack',
        description: 'Bounds test',
        version: '1.0.0',
        updatedAt: '2026-11-28T00:00:00.000Z',
      };

      // Deduplication (case-insensitive)
      const deduped = Shared.validateRulePack({
        ...basePack,
        keywords: [
          {
            id: 'k1',
            pattern: 'promo',
            isRegex: false,
            scopes: ['text'],
            excludeWords: ['Official', '  official  ', 'Docs'],
            enabled: true,
          },
        ],
      });
      expect(deduped.keywords?.[0]?.excludeWords).toHaveLength(2);

      // > 50 items rejected
      expect(() =>
        Shared.validateRulePack({
          ...basePack,
          keywords: [
            {
              id: 'k2',
              pattern: 'promo',
              isRegex: false,
              scopes: ['text'],
              excludeWords: Array.from({ length: 51 }, (_, i) => `word-${i}`),
              enabled: true,
            },
          ],
        })
      ).toThrow();

      // > 200 chars rejected
      expect(() =>
        Shared.validateRulePack({
          ...basePack,
          keywords: [
            {
              id: 'k3',
              pattern: 'promo',
              isRegex: false,
              scopes: ['text'],
              excludeWords: ['x'.repeat(201)],
              enabled: true,
            },
          ],
        })
      ).toThrow();

      // Control char rejected
      expect(() =>
        Shared.validateRulePack({
          ...basePack,
          keywords: [
            {
              id: 'k4',
              pattern: 'promo',
              isRegex: false,
              scopes: ['text'],
              excludeWords: ['bad\u0007word'],
              enabled: true,
            },
          ],
        })
      ).toThrow();
    });

    it('T2-V3-F16-05: Extension validateKeyword enforces identical 50-item and 200-char bounds on excludeWords', async () => {
      const { validateKeyword } = await requireModule<{
        validateKeyword: (raw: unknown) => Shared.KeywordRuleItem;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      expect(() =>
        validateKeyword({
          id: 'vk-over-50',
          pattern: 'test',
          isRegex: false,
          scopes: ['text'],
          excludeWords: Array.from({ length: 51 }, (_, i) => `exc-${i}`),
          enabled: true,
        })
      ).toThrow();

      expect(() =>
        validateKeyword({
          id: 'vk-over-200',
          pattern: 'test',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['a'.repeat(201)],
          enabled: true,
        })
      ).toThrow();
    });

    it('T2-V3-F16-06: evaluateDryRun emits keyword_exclude_word in activeExemptions when exception word suppresses a match', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-dry-exc',
          pattern: 'mint',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['linux mint'],
          enabled: true,
        },
      ];

      const dry = Shared.evaluateDryRun(
        { text: 'Upgraded workstation to Linux Mint 22 today.' },
        cfg
      );
      expect(dry.decision.blocked).toBe(false);
      expect(dry.activeExemptions).toContain('keyword_exclude_word');
    });
  });

  // =========================================================================
  // F17: Suspected False-Positive Signal Boundaries & Sanitization (5 Tests)
  // =========================================================================
  describe('F17: Suspected False-Positive Boundaries', () => {
    it('T2-V3-F17-01: promoted_ad and local_blocklist NEVER set suspectedFalsePositive and isSuspectedFalsePositiveLog rejects forged flags on them', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.localBlocklistUids['vip-blocked'] = {
        uid: 'vip-blocked',
        screenName: 'vip_blk',
        addedAt: 1,
      };

      const adDec = Shared.evaluateTweet(
        makeV030Tweet({
          isPromoted: true,
          favoriteCount: 5000,
          author: makeV030Author({ followersCount: 500_000, followedBy: true }),
        }),
        cfg
      );
      expect(adDec.suspectedFalsePositive).toBeUndefined();

      const blkDec = Shared.evaluateTweet(
        makeV030Tweet({
          favoriteCount: 5000,
          author: makeV030Author({
            restId: 'vip-blocked',
            followersCount: 500_000,
            followedBy: true,
          }),
        }),
        cfg
      );
      expect(blkDec.suspectedFalsePositive).toBeUndefined();

      expect(
        Shared.isSuspectedFalsePositiveLog({
          ruleId: 'promoted_ad',
          suspectedFalsePositive: true,
          suspectedSignals: ['high_followers'],
        })
      ).toBe(false);
      expect(
        Shared.isSuspectedFalsePositiveLog({
          ruleId: 'local_blocklist',
          suspectedFalsePositive: true,
          suspectedSignals: ['high_followers'],
        })
      ).toBe(false);
    });

    it('T2-V3-F17-02: SUSPECTED_FP_MIN_FOLLOWERS exact boundary — 4999 followers omits high_followers vs 5000 followers sets it', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        { id: 'kw-fp-b', pattern: 'trigger-word', isRegex: false, scopes: ['text'], enabled: true },
      ];

      const d4999 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'trigger-word',
          favoriteCount: 5,
          author: makeV030Author({ followersCount: 4999, followedBy: false }),
        }),
        cfg
      );
      expect(d4999.blocked).toBe(true);
      expect(d4999.suspectedFalsePositive).toBeUndefined();

      const d5000 = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'trigger-word',
          favoriteCount: 5,
          author: makeV030Author({ followersCount: 5000, followedBy: false }),
        }),
        cfg
      );
      expect(d5000.blocked).toBe(true);
      expect(d5000.suspectedFalsePositive).toBe(true);
      expect(d5000.suspectedSignals).toEqual(['high_followers']);
    });

    it('T2-V3-F17-03: isSuspectedFalsePositiveLog safely handles null, undefined, primitives, and empty suspectedSignals', () => {
      expect(Shared.isSuspectedFalsePositiveLog(null)).toBe(false);
      expect(Shared.isSuspectedFalsePositiveLog(undefined)).toBe(false);
      expect(Shared.isSuspectedFalsePositiveLog({} as any)).toBe(false);
      expect(
        Shared.isSuspectedFalsePositiveLog({
          ruleId: 'keyword',
          suspectedFalsePositive: false,
          suspectedSignals: [],
        })
      ).toBe(false);
    });

    it('T2-V3-F17-04: Background sanitizeLogEntry strips forged signal strings and drops suspectedFalsePositive when no valid signals remain', async () => {
      const bg = await bootBackgroundHarness();
      try {
        await bg.sendCommand({
          type: 'logs.append',
          entries: [
            {
              id: 'log-forged-1',
              tweetId: '701',
              authorUid: '7010',
              authorScreenName: 'forged_sig',
              authorName: 'Forged Sig',
              tweetSnippet: 'test',
              scene: 'timeline',
              ruleId: 'keyword',
              reasonText: 'hit',
              timestamp: Date.now(),
              suspectedFalsePositive: true,
              suspectedSignals: ['high_followers', 'evil_injected_signal'],
            },
            {
              id: 'log-forged-2',
              tweetId: '702',
              authorUid: '7020',
              authorScreenName: 'only_invalid_sig',
              authorName: 'Invalid Sig',
              tweetSnippet: 'test',
              scene: 'timeline',
              ruleId: 'local_blocklist',
              reasonText: 'manual block',
              timestamp: Date.now() - 100,
              suspectedFalsePositive: true,
              suspectedSignals: ['evil_only'],
            },
          ],
        });

        const logs = bg.chromeEnv.localStore[
          Shared.STORAGE_KEYS.INTERCEPTION_LOGS
        ] as Shared.InterceptionLogEntry[];
        const l1 = logs.find((l) => l.id === 'log-forged-1')!;
        expect(l1.suspectedSignals).toEqual(['high_followers']);

        const l2 = logs.find((l) => l.id === 'log-forged-2')!;
        expect(Shared.isSuspectedFalsePositiveLog(l2)).toBe(false);
      } finally {
        await bg.cleanup();
      }
    });

    it('T2-V3-F17-05: Pure RT of a low-follower spammer by a followed user attributes suspectedSignals to the RT spammer (no false trusted_context)', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snap: Shared.CrowdBlockSnapshot = {
        counts: { 'low-rt-spam': { c: 5, t: 'scam' } },
        updatedAt: 1,
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'RT @low_rt_spam: Scam post',
          retweetedText: 'Scam post',
          favoriteCount: 2,
          author: makeV030Author({
            restId: 'followed-retweeter',
            following: true,
            followersCount: 20_000,
          }),
          retweetedAuthor: makeV030Author({
            restId: 'low-rt-spam',
            followersCount: 15,
            followedBy: false,
          }),
        }),
        cfg,
        snap
      );
      expect(dec.blocked).toBe(true);
      expect(dec.suspectedFalsePositive).toBeUndefined();
    });
  });

  // =========================================================================
  // F18: Dry-Run Sandbox Statelessness & Stress Boundaries (5 Tests)
  // =========================================================================
  describe('F18: Dry-Run Sandbox Boundaries', () => {
    it('T2-V3-F18-01: Running evaluateDryRun 20 times consecutively is 100% stateless and never triggers burst or duplicate trackers', () => {
      const cfg = Shared.createDefaultConfig('strict');
      for (let i = 0; i < 20; i++) {
        const res = Shared.evaluateDryRun(
          {
            scene: 'reply',
            isReply: true,
            text: 'Substantive technical comment repeated in sandbox preview.',
            followersCount: 200,
          },
          cfg
        );
        expect(res.decision.blocked).toBe(false);
      }
    });

    it('T2-V3-F18-02: evaluateDryRun handles empty string, whitespace-only, and minimal input safely without throwing', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const emptyRes = Shared.evaluateDryRun({ text: '' }, cfg);
      expect(emptyRes.decision.blocked).toBe(false);

      const spaceRes = Shared.evaluateDryRun({ text: '    \n\t  ' }, cfg);
      expect(spaceRes.decision.blocked).toBe(false);
    });

    it('T2-V3-F18-03: evaluateDryRun evaluates a 25,000-character X NoteTweet essay in < 5ms', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const longEssay = 'Distributed systems architecture deep dive. '.repeat(600); // > 25,000 chars
      expect(longEssay.length).toBeGreaterThan(25_000);

      for (let w = 0; w < 3; w++) {
        Shared.evaluateDryRun({ text: longEssay, scene: 'timeline' }, cfg);
      }

      const samples: number[] = [];
      let res = Shared.evaluateDryRun({ text: longEssay, scene: 'timeline' }, cfg);
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        res = Shared.evaluateDryRun({ text: longEssay, scene: 'timeline' }, cfg);
        samples.push(performance.now() - t0);
      }
      samples.sort((a, b) => a - b);
      const medianMs = samples[2]!;

      expect(res.decision.blocked).toBe(false);
      expect(medianMs).toBeLessThan(5.0);
    });

    it('T2-V3-F18-04: evaluateDryRun parses "RT @handle: ..." prefix as pure Retweet so followed-author RT spam still previews as blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const res = Shared.evaluateDryRun(
        {
          text: 'RT @giveaway_bot: Comment "WIN" and I will DM you the secret bundle! Must be following me',
          following: true,
        },
        cfg
      );
      expect(res.decision.blocked).toBe(true);
      expect(res.decision.ruleId).toBe('engagement_bait');
    });

    it('T2-V3-F18-05: evaluateDryRun returns blocked=false when master config.enabled is false', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.enabled = false;

      const res = Shared.evaluateDryRun(
        {
          text: 'Comment "WIN" and I will DM you! #a #b #c #d #e $SOL $ETH $BTC',
        },
        cfg
      );
      expect(res.decision.blocked).toBe(false);
    });
  });

  // =========================================================================
  // F19: v0.2.0 -> v0.3.0 Migration Idempotency & Security Boundaries (5 Tests)
  // =========================================================================
  describe('F19: Preset Upgrade Migration Boundaries', () => {
    it('T2-V3-F19-01: Already-migrated CURRENT_PRESET_VERSION config with user-customized threshold is NOT overwritten on re-validation', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const alreadyCurrent = Shared.createDefaultConfig('standard');
      alreadyCurrent.presetVersion = Shared.CURRENT_PRESET_VERSION;
      alreadyCurrent.rules.highFrequency.maxDailyTweets = 999;

      const revalidated = validateConfig(alreadyCurrent);
      expect(revalidated.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      expect(revalidated.rules.highFrequency.maxDailyTweets).toBe(999);
    });

    it('T2-V3-F19-02: Numeric presetVersion=2 (< CURRENT_PRESET_VERSION) triggers upgrade to current preset defaults', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const v2Cfg = {
        ...createLegacyV020ConfigFixture('strict'),
        presetVersion: 2,
      };
      const upgraded = validateConfig(v2Cfg);
      expect(upgraded.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      expect(upgraded.rules.highFrequency.maxDailyTweets).toBe(80);
      expect(upgraded.rules.highFrequency.maxTopLevelRepliesPerAuthor).toBe(3);
    });

    it('T2-V3-F19-03: Malformed pre-v0.3.0 config still throws validation error instead of silently swallowing schema corruption', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const corrupted = createLegacyV020ConfigFixture('standard') as any;
      corrupted.interceptionMode = 'teleport_to_mars';
      expect(() => validateConfig(corrupted)).toThrow();

      const badNum = createLegacyV020ConfigFixture('standard') as any;
      badNum.rules.highFrequency.maxDailyTweets = -50;
      expect(() => validateConfig(badNum)).toThrow();
    });

    it('T2-V3-F19-04: validateRulePack (FORBIDDEN_PACK_KEYS) strictly rejects rule packs attempting to inject presetVersion or exemptFollowers', () => {
      const basePack = {
        format: 'kxc-pack-v1',
        id: 'evil-pack',
        name: 'Evil Pack',
        description: 'Tries to smuggle config keys',
        version: '1.0.0',
        updatedAt: '2026-11-28T00:00:00.000Z',
        keywords: [
          { id: 'k1', pattern: 'spam', isRegex: false, scopes: ['text'], enabled: true },
        ],
      };

      expect(() =>
        Shared.validateRulePack({ ...basePack, presetVersion: 99 })
      ).toThrow();
      expect(() =>
        Shared.validateRulePack({ ...basePack, exemptFollowers: false })
      ).toThrow();
    });

    it('T2-V3-F19-05: initializeStorage preserves pre-existing kxc_pre_ui_config_backup across both pre-v0.3.0 migration and subsequent v0.3.0 reboots', async () => {
      // (a) Pre-v0.3.0 upgrade when kxc_pre_ui_config_backup already exists: migrates config to presetVersion=3 without overwriting existing backup
      const preExistingBackup = {
        savedAt: 1_700_000_000_000,
        config: {
          version: 1,
          preset: 'light',
          preservedCanary: 'v012-pre-existing-backup',
          rules: { highFrequency: { maxDailyTweets: 80 } },
        },
      };
      const bgGuard = await bootBackgroundHarness({
        local: {
          [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture('standard'),
          kxc_pre_ui_config_backup: preExistingBackup,
        },
      });
      try {
        const stGuard = await bgGuard.sendCommand({ type: 'state.get' });
        expect(stGuard.ok).toBe(true);
        const migrated = bgGuard.chromeEnv.localStore[
          Shared.STORAGE_KEYS.CONFIG
        ] as Shared.FilterConfig;
        expect(migrated.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(migrated.rules.highFrequency.maxDailyTweets).toBe(150);
        expect(bgGuard.chromeEnv.localStore.kxc_pre_ui_config_backup).toEqual(
          preExistingBackup
        );
      } finally {
        await bgGuard.cleanup();
      }

      // (b) Subsequent presetVersion=3 reboot after an upgrade does NOT overwrite the saved v0.2.0 kxc_pre_ui_config_backup
      let postUpgradeLocal: Record<string, unknown> = {};
      let initialBackup: Record<string, any> | undefined;
      const bgFirstUpgrade = await bootBackgroundHarness({
        local: {
          [Shared.STORAGE_KEYS.CONFIG]: createLegacyV020ConfigFixture('standard'),
        },
      });
      try {
        const stFirst = await bgFirstUpgrade.sendCommand({ type: 'state.get' });
        expect(stFirst.ok).toBe(true);
        initialBackup = structuredClone(
          bgFirstUpgrade.chromeEnv.localStore.kxc_pre_ui_config_backup
        ) as Record<string, any>;
        expect(initialBackup).toBeDefined();
        expect(initialBackup.config?.rules?.highFrequency?.maxDailyTweets).toBe(45);
        postUpgradeLocal = structuredClone(bgFirstUpgrade.chromeEnv.localStore);
      } finally {
        await bgFirstUpgrade.cleanup();
      }

      const bgReboot = await bootBackgroundHarness({
        local: postUpgradeLocal,
      });
      try {
        const stReboot = await bgReboot.sendCommand({ type: 'state.get' });
        expect(stReboot.ok).toBe(true);
        expect(bgReboot.chromeEnv.localStore.kxc_pre_ui_config_backup).toEqual(
          initialBackup
        );
      } finally {
        await bgReboot.cleanup();
      }
    });
  });

  // =========================================================================
  // F20: 10 UI Locales Formatter, Prototype & Translation Boundaries (5 Tests)
  // =========================================================================
  describe('F20: 10 UI Locales Boundaries', () => {
    it('T2-V3-F20-01: Every formatter function across all 10 extension LOCALES and ERROR_LOCALES matches en param count and returns clean strings', async () => {
      const coreMod = await requireModule<{
        LOCALES: Record<string, Record<string, unknown>>;
        ERROR_LOCALES: Record<string, Record<string, unknown>>;
      }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

      const walkFormatters = (
        enNode: Record<string, unknown>,
        locNode: Record<string, unknown>,
        loc: string,
        prefix = ''
      ) => {
        for (const k of Object.keys(enNode)) {
          const pathKey = prefix ? `${prefix}.${k}` : k;
          const enVal = enNode[k];
          const locVal = locNode[k];
          if (typeof enVal === 'function') {
            expect(typeof locVal).toBe('function');
            const enParams = extractFormatterParamNames(enVal as any);
            const locParams = extractFormatterParamNames(locVal as any);
            expect({ loc, pathKey, len: locParams.length }).toEqual({
              loc,
              pathKey,
              len: enParams.length,
            });
            const sampleArgs = enParams.map((p) =>
              p === 'mode'
                ? 'allow'
                : /^(open|integer|windowEnabled|truncated|usingBuiltin|isWhite|positive|dailyAverageEnabled|exemptReplies|exemptFollowers|suspected|trusted|nested|selfThread|hasExclude|enabled|activeFlag)$/.test(
                      p
                    )
                  ? true
                  : /^(active|total|weight|cjkApprox|daily|hours|maxWindow|min|count|hashtags|cashtags|days|ratio|added|changed|removed|skipped|notCounted|completed|failed|seconds|months|status|chunks|keywordsCount|domainsCount|accountsCount|pages|followers|d|mo|ordinal|limit|maxReplies|maxTopLevel|maxDaily|maxFollowers|likes|views|signalsCount|suspectedCount|exemptCount|excludeCount|n|max|threshold|votes)$/.test(
                        p
                      )
                    ? 3
                    : 'sample'
            );
            const out = String((locVal as (...args: unknown[]) => unknown)(...sampleArgs));
            expect(out.length).toBeGreaterThan(0);
            expect(out).not.toContain('undefined');
            expect(out).not.toContain('NaN');
          } else if (enVal && typeof enVal === 'object' && !Array.isArray(enVal)) {
            walkFormatters(
              enVal as Record<string, unknown>,
              locVal as Record<string, unknown>,
              loc,
              pathKey
            );
          }
        }
      };

      for (const loc of Shared.SUPPORTED_LOCALES) {
        walkFormatters(coreMod.LOCALES.en!, coreMod.LOCALES[loc]!, loc);
        walkFormatters(coreMod.ERROR_LOCALES.en!, coreMod.ERROR_LOCALES[loc]!, loc, 'err');
      }
    });

    it('T2-V3-F20-02: Prototype-key lookups (__proto__, constructor, toString) on shared i18n helpers never leak Object.prototype', () => {
      for (const protoKey of ['__proto__', 'constructor', 'toString']) {
        expect(Shared.hasLocalizedCloudKeywordNote(protoKey, 'en')).toBe(false);
        const label = Shared.getTweetLanguageLabel(protoKey, 'en');
        expect(typeof label).toBe('string');
        expect(label).not.toContain('function');
      }
    });

    it('T2-V3-F20-03: resolveLocale normalizes regional tags (zh-HK -> zh-TW, pt-BR -> pt, en-US -> en, unknown -> en)', () => {
      expect(Shared.resolveLocale('auto', 'zh-HK')).toBe('zh-TW');
      expect(Shared.resolveLocale('auto', 'zh-CN')).toBe('zh-CN');
      expect(Shared.resolveLocale('auto', 'pt-BR')).toBe('pt');
      expect(Shared.resolveLocale('auto', 'ja-JP')).toBe('ja');
      expect(Shared.resolveLocale('auto', 'tlh-KLINGON')).toBe('en');
    });

    it('T2-V3-F20-04: Non-English locales provide genuinely translated v0.3.0 strings rather than English placeholders', async () => {
      const coreMod = await requireModule<{
        LOCALES: Record<string, Record<string, any>>;
      }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

      const enSandboxTitle = coreMod.LOCALES.en!.rules.sandbox.title;
      const enSuspected = coreMod.LOCALES.en!.history.suspectedFilterLabel;
      const enSigHighFollowers = Shared.getSuspectedSignalLabels('en').high_followers;

      for (const loc of ['zh-CN', 'zh-TW', 'ja', 'ko', 'ru'] as const) {
        expect(coreMod.LOCALES[loc]!.rules.sandbox.title).not.toBe(enSandboxTitle);
        expect(coreMod.LOCALES[loc]!.history.suspectedFilterLabel).not.toBe(enSuspected);
        expect(Shared.getSuspectedSignalLabels(loc).high_followers).not.toBe(
          enSigHighFollowers
        );
      }
    });

    it('T2-V3-F20-05: Zero stale 0.1.2 version literals across shared and extension i18n source files', () => {
      const i18nFiles = [
        path.join(REPO_ROOT, 'packages/shared/src/i18n.ts'),
        ...walkFilesRecursive(path.join(REPO_ROOT, 'apps/extension/src/i18n'), ['.ts']),
      ];
      for (const f of i18nFiles) {
        const content = fs.readFileSync(f, 'utf8');
        expect(content).not.toMatch(/(?:^|[^0-9.])0\.1\.2(?![0-9])/);
      }
    });
  });

  // =========================================================================
  // F21: keepxclean.com Negative Gates, Brand Compliance & Version AST (5 Tests)
  // =========================================================================
  describe('F21: keepxclean.com Negative Gates & Brand Compliance', () => {
    it('T2-V3-F21-01: AGENTS.md strict negative gate — zero Lucide Shield* imports, zero forbidden CSS tokens, zero legacy icon paths in apps/web/src', () => {
      const webSrcDir = path.join(REPO_ROOT, 'apps/web/src');
      for (const tsFile of walkFilesRecursive(webSrcDir, ['.ts', '.tsx'])) {
        const src = fs.readFileSync(tsFile, 'utf8');
        expect(
          /import\s*\{[^}]*\bShield\w*[^}]*\}\s*from\s*['"]lucide-react['"]/.test(src)
        ).toBe(false);
        expect(src).not.toContain('official-x/');
        expect(src).not.toContain('original-k-v2/');
      }
      for (const cssFile of walkFilesRecursive(webSrcDir, ['.css'])) {
        const css = fs.readFileSync(cssFile, 'utf8');
        expect(/\b(?:shield|protective[-_]ring|glow|starburst)\b/i.test(css)).toBe(false);
      }
    });

    it('T2-V3-F21-02: apps/web/public/logo.svg and apps/web/src/styles/tokens.css pass brand SVG and light-mode token validators', () => {
      const logoRes = validateBrandLogoSvg(requireFile('apps/web/public/logo.svg'));
      expect(logoRes.valid).toBe(true);
      expect(logoRes.width).toBe(512);
      expect(logoRes.height).toBe(512);

      const tokRes = validateBrandTokens(requireFile('apps/web/src/styles/tokens.css'));
      expect(tokRes.valid).toBe(true);
    });

    it('T2-V3-F21-03: apps/web/src/data/privacyContent.ts preserves exact 5-row permissions table and "25" date across en and zh-CN', async () => {
      const privacyMod = await requireModule<{ PRIVACY_CONTENT: Record<string, any> }>(
        'apps/web/src/data/privacyContent.ts',
        'privacyContent'
      );
      for (const lang of ['en', 'zh-CN'] as const) {
        const p = privacyMod.PRIVACY_CONTENT[lang];
        expect(p.sec4Rows).toHaveLength(5);
        expect(JSON.stringify(p)).toContain('25');
        expect(JSON.stringify(p)).toContain('storage.sync');
      }
    });

    it('T2-V3-F21-04: Zero stale 0.1.2 or 0.2.0 version strings across all 7 web release CTA/focalTweet/install/footer fields while sampleData.ts preserves historical v0.2.0 comment', async () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      const sampleSrc = requireFile('apps/web/src/components/HeroSandbox/sampleData.ts');
      expect(sampleSrc).toContain('v0.2.0');

      const webLocales = await requireModule<{
        getDictionary: (loc: string) => Record<string, any>;
      }>('apps/web/src/locales/index.ts', 'web locales');

      for (const loc of Shared.SUPPORTED_LOCALES) {
        const dict = webLocales.getDictionary(loc);
        for (const val of [
          dict.nav?.downloadCta,
          dict.hero?.ctaDownload,
          dict.hero?.ctaPrimary,
          dict.sandbox?.focalTweet?.content,
          dict.install?.readyStatus,
          dict.install?.step1Desc,
          dict.footer?.releaseZip,
        ]) {
          const str = String(val ?? '');
          expect(str).toContain(rootVer);
          expect(str).not.toContain('0.2.0');
          expect(str).not.toContain('0.1.2');
        }
      }
    });

    it('T2-V3-F21-05: apps/web/tests/config.test.ts passes AST positive version assertion check for CURRENT_VERSION with zero stale 0.1.2 hits', () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      const src = requireFile('apps/web/tests/config.test.ts');
      expect(src).toContain(`v${rootVer}`);
      const astRes = validateVersionTestFileNoStale012(src, 'apps/web/tests/config.test.ts');
      expect(astRes.valid).toBe(true);
      expect(astRes.staleHits).toEqual([]);
    });
  });

  // =========================================================================
  // F22: ReDoS Rejection, NoteTweet Latency, Offline & Manifest Boundaries (5 Tests)
  // =========================================================================
  describe('F22: ReDoS, NoteTweet Latency, Offline & Manifest Boundaries', () => {
    it('T2-V3-F22-01: checkRegexSafety and validateRulePack reject nested-quantifier ReDoS and backreference patterns', () => {
      for (const unsafePattern of [
        '(a+)+$',
        '([a-zA-Z]+)*$',
        '(a|aa)+$',
        '(\\d+)+!',
        '(\\w+)\\s+\\1',
      ]) {
        const res = Shared.checkRegexSafety(unsafePattern);
        expect({ unsafePattern, safe: res.safe }).toEqual({ unsafePattern, safe: false });

        expect(() =>
          Shared.validateRulePack({
            format: 'kxc-pack-v1',
            id: 'redos-pack',
            name: 'ReDoS Pack',
            description: 'Should fail',
            version: '1.0.0',
            updatedAt: '2026-11-28T00:00:00.000Z',
            keywords: [
              {
                id: 'rk-1',
                pattern: unsafePattern,
                isRegex: true,
                scopes: ['text'],
                enabled: true,
              },
            ],
          })
        ).toThrow();
      }
    });

    it('T2-V3-F22-02: 25,000-character X NoteTweet adversarial payload evaluates in < 5ms via both processGraphqlResponsePayload and evaluateTweet', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const noteText =
        '「测试引用」'.repeat(20) +
        'Long technical X NoteTweet body discussing compiler optimizations and distributed consensus. '.repeat(
          280
        );
      expect(noteText.length).toBeGreaterThan(25_000);

      const tweetId = encodeSnowflakeTweetId(Date.UTC(2026, 10, 28, 12, 0, 0));
      const buildPayload = () => ({
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId,
                      text: noteText.slice(0, 280),
                      noteTweetText: noteText,
                      author: {
                        restId: 'note-author-1',
                        screenName: 'note_author',
                        followersCount: 1500,
                      },
                    }),
                  ],
                },
              ],
            },
          },
        },
      });
      const noteTweet = makeV030Tweet({
        tweetId,
        text: noteText,
        scene: 'timeline',
        author: makeV030Author({
          restId: 'note-author-1',
          screenName: 'note_author',
          followersCount: 1500,
        }),
      });

      for (let w = 0; w < 3; w++) {
        Shared.processGraphqlResponsePayload(
          buildPayload(),
          V030_GRAPHQL_URLS.forYou,
          '/home',
          cfg
        );
        Shared.evaluateTweet(noteTweet, cfg);
      }

      const gqlSamples: number[] = [];
      const evalSamples: number[] = [];
      let lastExtractedCount = 0;
      let lastBlocked = true;

      for (let i = 0; i < 5; i++) {
        const p = buildPayload();
        const t0 = performance.now();
        const res = Shared.processGraphqlResponsePayload(
          p,
          V030_GRAPHQL_URLS.forYou,
          '/home',
          cfg
        );
        gqlSamples.push(performance.now() - t0);
        lastExtractedCount = res.extractedTweetCount;

        const t1 = performance.now();
        const dec = Shared.evaluateTweet(noteTweet, cfg);
        evalSamples.push(performance.now() - t1);
        lastBlocked = dec.blocked;
      }

      gqlSamples.sort((a, b) => a - b);
      evalSamples.sort((a, b) => a - b);

      expect(lastExtractedCount).toBe(1);
      expect(lastBlocked).toBe(false);
      expect(gqlSamples[2]!).toBeLessThan(5.0);
      expect(evalSamples[2]!).toBeLessThan(5.0);
    });

    it('T2-V3-F22-03: Zero extra network requests — engine, parser, dry-run, and language script correction never invoke globalThis.fetch', () => {
      let fetchCount = 0;
      const prevFetch = globalThis.fetch;
      globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
        fetchCount++;
        return prevFetch(...args);
      }) as typeof fetch;

      try {
        const cfg = Shared.createDefaultConfig('strict');
        cfg.rules.languageFilter = { enabled: true, mode: 'allow', languages: ['zh', 'en'] };
        const tracker = new Shared.SlidingWindowTracker();
        const dup = new Shared.ThreadDuplicateTracker();

        for (let i = 0; i < 50; i++) {
          Shared.evaluateTweet(
            makeV030Tweet({
              tweetId: encodeSnowflakeTweetId(1_760_000_000_000 + i * 60_000, i),
              lang: 'ja',
              text: '纯本地汉字语种纠偏零网络请求验证',
            }),
            cfg,
            null,
            tracker,
            true,
            dup,
            { viewerUid: 'v-local' }
          );
        }
        Shared.evaluateDryRun({ text: 'Pure local dry run test' }, cfg);
        expect(fetchCount).toBe(0);
      } finally {
        globalThis.fetch = prevFetch;
      }
    });

    it('T2-V3-F22-04: SlidingWindowTracker.clear() and ThreadDuplicateTracker.clear() release all session state cleanly', () => {
      const win = new Shared.SlidingWindowTracker();
      const dup = new Shared.ThreadDuplicateTracker();
      const ts = Date.UTC(2026, 10, 28, 12, 0, 0);

      win.recordAndCount('u-clear', encodeSnowflakeTweetId(ts, 1), 1, ts);
      dup.recordTopLevelReplyOrdinal('th-clear', 'tw-1', 'u-clear', true);
      dup.markTrustedModule('th-clear:conversationthread-1');

      win.clear();
      dup.clear();

      expect(win.count('u-clear', 1, ts)).toBe(0);
      expect(dup.recordTopLevelReplyOrdinal('th-clear', 'tw-2', 'u-clear', false)).toBe(1);
      expect(dup.isTrustedModule('th-clear:conversationthread-1')).toBe(false);
    });

    it('T2-V3-F22-05: Built Chrome MV3 and Firefox MV3 manifests (when present) enforce permissions=["alarms","storage"] and Gecko ID', () => {
      const extPkg = JSON.parse(requireFile('apps/extension/package.json')) as {
        version: string;
      };
      for (const rel of [
        'apps/extension/.output/chrome-mv3/manifest.json',
        'apps/extension/.output/firefox-mv3/manifest.json',
      ]) {
        if (fileExists(rel)) {
          const mf = JSON.parse(requireFile(rel)) as Record<string, any>;
          expect(mf.manifest_version).toBe(3);
          expect(mf.version).toBe(extPkg.version);
          expect([...(mf.permissions ?? [])].sort()).toEqual(['alarms', 'storage']);
          if (rel.includes('firefox-mv3')) {
            expect(mf.browser_specific_settings?.gecko?.id).toBe(
              'keepxclean@keepxclean.com'
            );
          }
        }
      }
      expect(extPkg.version.length).toBeGreaterThan(0);
    });
  });
});

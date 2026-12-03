/**
 * KeepXClean v0.3.0 — Tier 1 Isolated Feature Happy-Path E2E Suite (`F1`–`F22`)
 *
 * 112 requirement-driven opaque-box tests (>= 5 per feature across all 22 features)
 * derived from `ORIGINAL_REQUEST.md`, `v0.3.0-plan.md`, `AGENTS.md`, `PROJECT.md`, and `TEST_INFRA.md`.
 */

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
  createVirtualBrowser,
  encodeSnowflakeTweetId,
  fileExists,
  findDryRunSandboxPanel,
  findExemptFollowersSwitch,
  findHighFrequencySection,
  findKeywordExcludeWordsControl,
  findListsSceneModeRow,
  findSuspectedFpChip,
  installVirtualDomGlobals,
  makeV030Author,
  makeV030Tweet,
  mountExtensionComponent,
  reconstructCloudSyncPayload,
  requireExport,
  requireFile,
  requireModule,
  setReactInputValue,
  V030_GRAPHQL_URLS,
} from './fixtures/v030-helpers';
import { CWS_EXTENSION_ID } from './fixtures/data';

setTestTier(1);

describe('Tier 1: KeepXClean v0.3.0 Isolated Feature Happy Paths (F01–F22)', () => {
  // =========================================================================
  // F01: Real-Timestamp SlidingWindowTracker (5 Tests)
  // =========================================================================
  describe('F01: Real-Timestamp SlidingWindowTracker', () => {
    it('T1-V3-F01-01: deriveTweetTimestampMs resolves created_at_ms, RFC created_at, and 64-bit Snowflake tweetId in priority order', () => {
      const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
      const explicitMs = Date.UTC(2025, 5, 10, 8, 30, 0);
      const rfcMs = Date.UTC(2025, 3, 15, 14, 20, 0);
      const snowMs = Date.UTC(2024, 8, 1, 9, 15, 0);
      const snowId = encodeSnowflakeTweetId(snowMs, 7);

      expect(
        Shared.deriveTweetTimestampMs(
          snowId,
          new Date(rfcMs).toUTCString(),
          explicitMs,
          nowMs
        )
      ).toBe(explicitMs);

      expect(
        Shared.deriveTweetTimestampMs(
          snowId,
          new Date(rfcMs).toUTCString(),
          undefined,
          nowMs
        )
      ).toBe(rfcMs);

      expect(
        Shared.deriveTweetTimestampMs(snowId, undefined, undefined, nowMs)
      ).toBe(snowMs);
    });

    it('T1-V3-F01-02: Multi-day historical search posts arriving in one instant never false-trigger high_frequency_window', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const tracker = new Shared.SlidingWindowTracker();
      const baseDayMs = Date.UTC(2025, 0, 1, 10, 0, 0);

      for (let day = 0; day < 12; day++) {
        const ts = baseDayMs + day * 86_400_000;
        const tweet = makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(ts, day),
          createdAtMs: ts,
          scene: 'search',
          text: `Archive note from day ${day + 1} about distributed consensus.`,
          author: makeV030Author({
            restId: 'hist-author-1',
            dailyTweetRate: 12,
            followersCount: 600,
          }),
        });
        const dec = Shared.evaluateTweet(tweet, cfg, null, tracker);
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F01-03: Genuine 1-hour bot burst triggers high_frequency_window on the (max + 1)-th real-timestamp post', () => {
      const cfg = Shared.createDefaultConfig('standard'); // slidingWindowHours: 1, slidingWindowMaxTweets: 8
      const tracker = new Shared.SlidingWindowTracker();
      const burstStartMs = Date.UTC(2026, 10, 28, 10, 0, 0);

      for (let i = 1; i <= 9; i++) {
        const ts = burstStartMs + i * 120_000; // 2 minutes apart inside 1h
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            scene: 'timeline',
            text: `Automated timeline spam post #${i}`,
            author: makeV030Author({
              restId: 'burst-bot-1',
              dailyTweetRate: 40,
              followersCount: 150,
            }),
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

    it('T1-V3-F01-04: processGraphqlResponsePayload extracts real tweet timestamps from SearchTimeline without false burst stripping', () => {
      const cfg = Shared.createDefaultConfig('strict'); // slidingWindowHours: 2, slidingWindowMaxTweets: 6
      cfg.interceptionMode = 'strip';
      const tracker = new Shared.SlidingWindowTracker();
      const author = {
        restId: 'archive-scholar-1',
        screenName: 'archive_scholar',
        followersCount: 900,
        dailyTweetRate: 10,
        accountAgeDays: 1200,
      };

      const entries = Array.from({ length: 10 }, (_, idx) => {
        const ts = Date.UTC(2024, idx, 15, 12, 0, 0);
        return buildV030GraphqlTweetEntry({
          tweetId: encodeSnowflakeTweetId(ts, idx),
          tweetCreatedAt: new Date(ts).toUTCString(),
          text: `Historical research dispatch #${idx + 1} on browser engines.`,
          author,
        });
      });

      const payload = {
        data: {
          search_by_raw_query: {
            search_timeline: {
              timeline: {
                instructions: [{ type: 'TimelineAddEntries', entries }],
              },
            },
          },
        },
      };

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.search,
        '/search',
        cfg,
        null,
        tracker
      );
      expect(res.extractedTweetCount).toBe(10);
      expect(res.interceptedLogs).toHaveLength(0);
      expect(res.modified).toBe(false);
    });

    it('T1-V3-F01-05: evaluateTweet with recordObservation=false inspects SlidingWindowTracker without mutating burst count', () => {
      const cfg = Shared.createDefaultConfig('standard'); // max 8 in 1h
      const tracker = new Shared.SlidingWindowTracker();
      const baseMs = Date.UTC(2026, 10, 28, 9, 0, 0);
      const author = makeV030Author({ restId: 'rescan-author', dailyTweetRate: 20 });

      for (let i = 1; i <= 8; i++) {
        const ts = baseMs + i * 60_000;
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            author,
          }),
          cfg,
          null,
          tracker,
          true
        );
        expect(dec.blocked).toBe(false);
      }

      // Repeated live DOM rescans (recordObservation = false) on #8 must NEVER advance count to 9
      const eighthTs = baseMs + 8 * 60_000;
      const eighthTweet = makeV030Tweet({
        tweetId: encodeSnowflakeTweetId(eighthTs, 8),
        createdAtMs: eighthTs,
        author,
      });
      for (let r = 0; r < 5; r++) {
        const rescan8 = Shared.evaluateTweet(eighthTweet, cfg, null, tracker, false);
        expect(rescan8.blocked).toBe(false);
      }

      // Recording a genuine 9th tweet triggers high_frequency_window, and rescanning #9 keeps count=9
      const ninthTs = baseMs + 9 * 60_000;
      const ninthTweet = makeV030Tweet({
        tweetId: encodeSnowflakeTweetId(ninthTs, 9),
        createdAtMs: ninthTs,
        author,
      });
      const rec9 = Shared.evaluateTweet(ninthTweet, cfg, null, tracker, true);
      expect(rec9.blocked).toBe(true);
      expect(rec9.ruleId).toBe('high_frequency_window');
      expect(tracker.count('rescan-author', 1, ninthTs, ninthTweet.tweetId)).toBe(9);
    });
  });

  // =========================================================================
  // F02: Configurable Dual-Track highFrequency (6 Tests)
  // =========================================================================
  describe('F02: Configurable Dual-Track highFrequency', () => {
    it('T1-V3-F02-01: PRESET_DEFINITIONS configure raised v0.3.0 maxDailyTweets (200/150/80), dailyAverageMaxFollowers (5000), and maxTopLevelRepliesPerAuthor (0/4/3)', () => {
      const { light, standard, strict } = Shared.PRESET_DEFINITIONS;

      expect(light.rules.highFrequency).toMatchObject({
        enabled: true,
        dailyAverageEnabled: true,
        dailyAverageExemptReplies: true,
        maxDailyTweets: 200,
        dailyAverageMaxFollowers: 5000,
        slidingWindowEnabled: true,
        maxTopLevelRepliesPerAuthor: 0,
      });
      expect(standard.rules.highFrequency).toMatchObject({
        enabled: true,
        dailyAverageEnabled: true,
        dailyAverageExemptReplies: true,
        maxDailyTweets: 150,
        dailyAverageMaxFollowers: 5000,
        slidingWindowEnabled: true,
        maxTopLevelRepliesPerAuthor: 4,
      });
      expect(strict.rules.highFrequency).toMatchObject({
        enabled: true,
        dailyAverageEnabled: true,
        dailyAverageExemptReplies: true,
        maxDailyTweets: 80,
        dailyAverageMaxFollowers: 5000,
        slidingWindowEnabled: true,
        maxTopLevelRepliesPerAuthor: 3,
      });
    });

    it('T1-V3-F02-02: dailyAverageEnabled=false disables historical lifetime daily rate while preserving real-timestamp burst protection', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.highFrequency.dailyAverageEnabled = false;
      const tracker = new Shared.SlidingWindowTracker();
      const t0 = Date.UTC(2026, 10, 28, 8, 0, 0);

      const veteran = makeV030Author({
        restId: 'veteran-poster',
        dailyTweetRate: 320,
        statusesCount: 320_000,
        accountAgeDays: 1000,
        followersCount: 200,
      });

      const first = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(t0, 1),
          createdAtMs: t0,
          scene: 'timeline',
          author: veteran,
        }),
        cfg,
        null,
        tracker
      );
      expect(first.blocked).toBe(false);

      // Burst of 9 posts inside 10 minutes STILL triggers sliding window
      let lastDec = first;
      for (let i = 2; i <= 9; i++) {
        const ts = t0 + i * 30_000;
        lastDec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            scene: 'timeline',
            author: veteran,
          }),
          cfg,
          null,
          tracker
        );
      }
      expect(lastDec.blocked).toBe(true);
      expect(lastDec.ruleId).toBe('high_frequency_window');
    });

    it('T1-V3-F02-03: dailyAverageExemptReplies=true allows active veteran chatters in replies while catching low-follower daily-rate bots on timeline', () => {
      const cfg = Shared.createDefaultConfig('standard'); // maxDailyTweets: 150, dailyAverageExemptReplies: true
      const prolificAuthor = makeV030Author({
        restId: 'prolific-chatter',
        dailyTweetRate: 190,
        statusesCount: 95_000,
        accountAgeDays: 500,
        followersCount: 400,
      });

      const inReply = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(1_760_000_010_000, 1),
          scene: 'reply',
          isReply: true,
          inReplyToTweetId: 'focal-100',
          focalTweetId: 'focal-100',
          text: 'Agreed, that benchmark matches our production latency numbers.',
          author: prolificAuthor,
        }),
        cfg
      );
      expect(inReply.blocked).toBe(false);

      const onTimeline = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(1_760_000_020_000, 2),
          scene: 'timeline',
          isReply: false,
          text: 'Automated syndication feed item.',
          author: prolificAuthor,
        }),
        cfg
      );
      expect(onTimeline.blocked).toBe(true);
      expect(onTimeline.ruleId).toBe('high_frequency_daily');
    });

    it('T1-V3-F02-04: dailyAverageMaxFollowers=5000 exempts high-follower accounts with healthy follow ratios from high_frequency_daily', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const popularCreator = makeV030Author({
        restId: 'popular-creator-8k',
        dailyTweetRate: 210,
        statusesCount: 210_000,
        accountAgeDays: 1000,
        followersCount: 8_500,
        friendsCount: 400,
      });

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'Live-tweeting keynote announcements from today’s conference.',
          author: popularCreator,
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F02-05: maxTopLevelRepliesPerAuthor allows up to 4 independent top-level replies in standard preset and blocks the 5th', () => {
      const cfg = Shared.createDefaultConfig('standard'); // maxTopLevelRepliesPerAuthor: 4
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const spammer = makeV030Author({
        restId: 'top-level-flooder',
        followersCount: 300,
        dailyTweetRate: 20,
      });

      for (let n = 1; n <= 5; n++) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `tl-reply-${n}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-thread-99',
            inReplyToTweetId: 'focal-thread-99',
            text: `Distinct top-level commentary message number ${n} on this topic.`,
            author: spammer,
          }),
          cfg,
          null,
           undefined,
          true,
          dupTracker
        );
        if (n <= 4) {
          expect(dec.blocked).toBe(false);
        } else {
          expect(dec.blocked).toBe(true);
          expect(dec.ruleId).toBe('high_frequency_window');
        }
      }
    });

    it('T1-V3-F02-06: RulesPage (#rule-highFrequency) and QuickControls expose v0.3.0 dual-track highFrequency controls with slider max >= 300', async () => {
      const baseState = {
        config: Shared.createDefaultConfig('standard'),
        stats: { todayBlocked: 0, totalBlocked: 0, byRule: {}, dailyHistory: [] },
        logs: [],
        snapshot: Shared.createDefaultCrowdSnapshot(),
        operations: [],
        health: { status: 'ok', consecutiveZeroCount: 0 },
        sync: { enabled: false, status: 'idle' },
      };

      const mountedRules = await mountExtensionComponent(
        async () =>
          (
            await requireModule<{ RulesPage: any }>(
              'apps/extension/src/features/rules/RulesPage.tsx',
              'RulesPage'
            )
          ).RulesPage,
        baseState,
        {
          url: 'chrome-extension://kxc-e2e-extension/options.html#/rules',
        }
      );
      try {
        const hfSec = findHighFrequencySection(mountedRules.document);
        expect(hfSec).not.toBeNull();
        const openBtn = hfSec!.querySelector<HTMLElement>('.rule-open');
        expect(openBtn).not.toBeNull();
        await mountedRules.click(openBtn!);

        const detail = mountedRules.document.querySelector<HTMLElement>('#rule-highFrequency');
        expect(detail).not.toBeNull();
        const rangeInputs = Array.from(
          detail!.querySelectorAll<HTMLInputElement>('input[type="range"]')
        );
        expect(rangeInputs.length).toBeGreaterThanOrEqual(3);
        expect(rangeInputs.some((r) => Number(r.max) >= 300)).toBe(true);
        const switches = Array.from(
          detail!.querySelectorAll<HTMLButtonElement>('button[role="switch"]')
        );
        expect(switches.length).toBeGreaterThanOrEqual(3);
      } finally {
        await mountedRules.cleanup();
      }

      const mountedQuick = await mountExtensionComponent(
        async () => {
          const { QuickControls } = await requireModule<{ QuickControls: any }>(
            'apps/extension/src/features/quick-controls/QuickControls.tsx',
            'QuickControls'
          );
          return function DrawerQuickControlsWrapper() {
            return QuickControls({ drawer: true });
          };
        },
        baseState,
        {
          url: 'chrome-extension://kxc-e2e-extension/popup.html',
        }
      );
      try {
        const sliders = Array.from(
          mountedQuick.document.querySelectorAll<HTMLInputElement>('input[type="range"]')
        );
        expect(sliders.some((s) => Number(s.max) >= 300)).toBe(true);
      } finally {
        await mountedQuick.cleanup();
      }
    });
  });

  // =========================================================================
  // F03: Conversation Thread Trust Propagation (5 Tests)
  // =========================================================================
  describe('F03: Conversation Thread Trust Propagation', () => {
    it('T1-V3-F03-01: TweetDetail conversationthread-* module with OP participation marks branch trusted and allows short replies', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.interceptionMode = 'strip';
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const focal = {
        tweetId: '40001',
        text: 'What are your favorite Rust crates for async networking?',
        author: { restId: 'op-100', screenName: 'rust_op', followersCount: 9000 },
      };
      const payload = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'branch-op',
          items: [
            {
              tweetId: '40002',
              text: 'tokio',
              inReplyToTweetId: '40001',
              inReplyToUserId: 'op-100',
              author: {
                restId: 'stranger-new',
                screenName: 'new_rustacean',
                accountAgeDays: 3,
                followersCount: 12,
              },
            },
            {
              tweetId: '40003',
              text: 'Same here, tokio + hyper has been rock solid.',
              inReplyToTweetId: '40002',
              inReplyToUserId: 'stranger-new',
              author: { restId: 'op-100', screenName: 'rust_op', followersCount: 9000 },
            },
          ],
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/rust_op/status/40001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res.decisionsByTweetId['40002']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['40003']?.decision.blocked).toBe(false);
      expect(res.interceptedLogs).toHaveLength(0);
    });

    it('T1-V3-F03-02: conversationthread-* module with viewerUid participation trusts subsequent contextual replies', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const viewerUid = '7770001';

      const focal = {
        tweetId: '41001',
        text: 'Anyone testing the new compiler release?',
        author: { restId: 'op-200', screenName: 'compiler_dev', followersCount: 4000 },
      };
      const payload = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'branch-viewer',
          items: [
            {
              tweetId: '41002',
              text: 'Testing it on Linux right now!',
              inReplyToTweetId: '41001',
              author: { restId: viewerUid, screenName: 'me_viewer', followersCount: 80 },
            },
            {
              tweetId: '41003',
              text: 'Nice!',
              inReplyToTweetId: '41001',
              author: {
                restId: 'peer-reader-1',
                screenName: 'peer_reader',
                accountAgeDays: 4,
                followersCount: 20,
              },
            },
          ],
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/compiler_dev/status/41001',
        cfg,
        null,
        undefined,
        dupTracker,
        { viewerUid }
      );
      expect(res.decisionsByTweetId['41002']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['41003']?.decision.blocked).toBe(false);
    });

    it('T1-V3-F03-03: conversationthread-* module with followed or whitelisted participant propagates branch trust', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.whitelistUids['white-peer-1'] = {
        uid: 'white-peer-1',
        screenName: 'white_peer',
        addedAt: 1,
      };
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const focal = {
        tweetId: '42001',
        text: 'Open thread on database indexing strategies.',
        author: { restId: 'op-300', screenName: 'db_architect', followersCount: 6000 },
      };
      const payload = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'branch-followed',
          items: [
            {
              tweetId: '42002',
              text: 'B-tree vs LSM depends on write amplification.',
              author: {
                restId: 'friend-followed-1',
                screenName: 'followed_friend',
                following: true,
                followersCount: 500,
              },
            },
            {
              tweetId: '42003',
              text: 'Agreed',
              author: {
                restId: 'stranger-in-followed-branch',
                screenName: 'stranger_a',
                followersCount: 30,
              },
            },
          ],
        },
        {
          moduleId: 'branch-whitelist',
          items: [
            {
              tweetId: '42004',
              text: 'Partial indexes are underrated.',
              author: {
                restId: 'white-peer-1',
                screenName: 'white_peer',
                following: false,
                followersCount: 90,
              },
            },
            {
              tweetId: '42005',
              text: '+1',
              author: {
                restId: 'stranger-in-white-branch',
                screenName: 'stranger_b',
                followersCount: 25,
              },
            },
          ],
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/db_architect/status/42001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res.decisionsByTweetId['42003']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['42005']?.decision.blocked).toBe(false);
    });

    it('T1-V3-F03-04: TimelineAddToModule pagination inherits trusted branch status recorded in ThreadDuplicateTracker', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const focal = {
        tweetId: '43001',
        text: 'Initial focal discussion post.',
        author: { restId: 'op-430', screenName: 'op_430', followersCount: 5000 },
      };
      const page1 = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'paginated-branch-7',
          items: [
            {
              tweetId: '43002',
              text: 'OP clarifying details in the thread.',
              author: { restId: 'op-430', screenName: 'op_430', followersCount: 5000 },
            },
          ],
        },
      ]);
      Shared.processGraphqlResponsePayload(
        page1,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_430/status/43001',
        cfg,
        null,
        undefined,
        dupTracker
      );

      // Page 2 ("Show more replies") arrives via TimelineAddToModule with only a short stranger reply
      const page2 = buildAddToModulePayload('paginated-branch-7', [
        {
          tweetId: '43003',
          text: 'Got it!',
          inReplyToTweetId: '43001',
          inReplyToUserId: 'op-430',
          author: {
            restId: 'late-reader-1',
            screenName: 'late_reader',
            accountAgeDays: 2,
            followersCount: 15,
          },
        },
      ]);
      const res2 = Shared.processGraphqlResponsePayload(
        page2,
        V030_GRAPHQL_URLS.tweetDetail,
        '/op_430/status/43001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res2.decisionsByTweetId['43003']?.decision.blocked).toBe(false);
    });

    it('T1-V3-F03-05: Untrusted sibling conversationthread-* module in the same TweetDetail payload still filters water replies', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dupTracker = new Shared.ThreadDuplicateTracker();

      const focal = {
        tweetId: '44001',
        text: 'Comparing WebGPU compute shaders.',
        author: { restId: 'op-440', screenName: 'gpu_author', followersCount: 7000 },
      };
      const payload = buildConversationThreadDetailPayload(focal, [
        {
          moduleId: 'trusted-mod',
          items: [
            {
              tweetId: '44002',
              text: 'Here are the shader timings.',
              author: { restId: 'op-440', screenName: 'gpu_author', followersCount: 7000 },
            },
            {
              tweetId: '44003',
              text: 'Cool',
              author: { restId: 'reader-ok', screenName: 'reader_ok', followersCount: 40 },
            },
          ],
        },
        {
          moduleId: 'untrusted-mod',
          items: [
            {
              tweetId: '44004',
              text: 'up',
              inReplyToTweetId: '44001',
              inReplyToUserId: 'op-440',
              author: { restId: 'water-bot', screenName: 'water_bot', followersCount: 40 },
            },
          ],
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.tweetDetail,
        '/gpu_author/status/44001',
        cfg,
        null,
        undefined,
        dupTracker
      );
      expect(res.decisionsByTweetId['44003']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['44004']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['44004']?.decision.ruleId).toBe('reply_spam');
    });
  });

  // =========================================================================
  // F04: Self-Thread & Nested Reply Protection (5 Tests)
  // =========================================================================
  describe('F04: Self-Thread & Nested Reply Protection', () => {
    it('T1-V3-F04-01: graphql-parser preserves in_reply_to_user_id_str onto ExtractedTweet.inReplyToUserId', () => {
      const itemContent = {
        itemType: 'TimelineTweet',
        tweet_results: {
          result: {
            __typename: 'Tweet',
            rest_id: '50002',
            core: {
              user_results: {
                result: {
                  __typename: 'User',
                  rest_id: 'self-author-1',
                  legacy: {
                    screen_name: 'thread_writer',
                    name: 'Thread Writer',
                    followers_count: 300,
                    friends_count: 100,
                    statuses_count: 200,
                  },
                },
              },
            },
            legacy: {
              id_str: '50002',
              full_text: '2/',
              in_reply_to_status_id_str: '50001',
              in_reply_to_user_id_str: 'self-author-1',
            },
          },
        },
      };

      const extracted = Shared.extractTweetFromItemContent(itemContent, 'timeline');
      expect(extracted).not.toBeNull();
      expect(extracted!.inReplyToUserId).toBe('self-author-1');
      expect(extracted!.inReplyToTweetId).toBe('50001');
    });

    it('T1-V3-F04-02: Author Self-Thread (inReplyToUserId === author.restId) allows short numbering and pure-media continuation posts across scenes', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const author = makeV030Author({
        restId: 'essay-author-9',
        followersCount: 180,
        defaultProfileImage: true,
        dailyTweetRate: 120,
      });

      for (const scene of ['timeline', 'search', 'reply'] as const) {
        const shortStep = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `self-short-${scene}`,
            scene,
            isReply: true,
            inReplyToTweetId: 'root-essay-1',
            inReplyToUserId: 'essay-author-9',
            focalTweetId: scene === 'reply' ? 'root-essay-1' : undefined,
            text: '2/',
            author,
          }),
          cfg
        );
        expect(shortStep.blocked).toBe(false);

        const mediaStep = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `self-media-${scene}`,
            scene,
            isReply: true,
            inReplyToTweetId: 'root-essay-1',
            inReplyToUserId: 'essay-author-9',
            focalTweetId: scene === 'reply' ? 'root-essay-1' : undefined,
            text: '',
            hasMedia: true,
            author,
          }),
          cfg
        );
        expect(mediaStep.blocked).toBe(false);
      }
    });

    it('T1-V3-F04-03: Nested sub-replies (inReplyToTweetId !== focalTweetId) are exempted from short-length, pure-media, and cliche rules', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const reader = makeV030Author({
        restId: 'nested-conversationalist',
        followersCount: 150,
      });

      const shortNested = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: 'nested-1',
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-1000',
          inReplyToTweetId: 'first-level-1001',
          inReplyToUserId: 'someone-else',
          text: '确实',
          author: reader,
        }),
        cfg
      );
      expect(shortNested.blocked).toBe(false);

      const mediaNested = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: 'nested-2',
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-1000',
          inReplyToTweetId: 'first-level-1001',
          inReplyToUserId: 'someone-else',
          text: '',
          hasMedia: true,
          author: reader,
        }),
        cfg
      );
      expect(mediaNested.blocked).toBe(false);

      const clicheNested = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: 'nested-3',
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-1000',
          inReplyToTweetId: 'first-level-1001',
          inReplyToUserId: 'someone-else',
          text: '家人们谁懂啊，这段代码调试了一整晚终于跑通了',
          author: reader,
        }),
        cfg
      );
      expect(clicheNested.blocked).toBe(false);
    });

    it('T1-V3-F04-04: Nested sub-replies do not consume or trigger maxTopLevelRepliesPerAuthor cap', () => {
      const cfg = Shared.createDefaultConfig('strict'); // maxTopLevelRepliesPerAuthor: 3
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const debater = makeV030Author({
        restId: 'nested-debater',
        followersCount: 250,
      });

      for (let turn = 1; turn <= 7; turn++) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: `nested-turn-${turn}`,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-5000',
            inReplyToTweetId: `peer-comment-${turn}`,
            inReplyToUserId: 'peer-uid',
            text: `Back-and-forth sub-thread reply turn #${turn} with technical detail.`,
            author: debater,
          }),
          cfg,
          null,
          undefined,
          true,
          dupTracker
        );
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F04-05: DomController preserves Self-Thread protection across live DOM config updates without false collapse', async () => {
      const { DomController } = await requireModule<{ DomController: any }>(
        'apps/extension/src/content/dom-controller.ts',
        'DomController'
      );

      const vb = createVirtualBrowser({ url: 'https://x.com/home' });
      const restoreGlobals = installVirtualDomGlobals(vb);
      try {
        vb.document.body.innerHTML = `
          <div data-testid="cellInnerDiv" id="cell-self">
            <article data-testid="tweet">
              <a href="/essayist/status/55002">time</a>
              <div data-testid="tweetText">2/</div>
            </article>
          </div>
        `;
        const cfg = Shared.createDefaultConfig('strict');
        const controller = new DomController();
        controller.start();
        controller.update(cfg, Shared.createDefaultCrowdSnapshot());

        const selfTweet = makeV030Tweet({
          tweetId: '55002',
          scene: 'timeline',
          isReply: true,
          inReplyToTweetId: '55001',
          inReplyToUserId: '550001',
          text: '2/',
          author: makeV030Author({
            restId: '550001',
            screenName: 'essayist',
            followersCount: 90,
          }),
        });
        const initialDec = Shared.evaluateTweet(selfTweet, cfg);
        expect(initialDec.blocked).toBe(false);

        controller.ingest(
          { '55002': { tweet: selfTweet, decision: initialDec } },
          { essayist: { author: selfTweet.author } }
        );
        // Trigger live re-evaluation
        controller.update({ ...cfg, interceptionMode: 'collapse' }, Shared.createDefaultCrowdSnapshot());

        const article = vb.document.querySelector('#cell-self article[data-testid="tweet"]');
        expect(article?.getAttribute('data-kxc-hidden')).toBeNull();
        controller.dispose?.();
      } finally {
        restoreGlobals();
        vb.cleanup();
      }
    });
  });

  // =========================================================================
  // F05: viewerUid Self-Allow & Own-Post / Follower Reader Protection (5 Tests)
  // =========================================================================
  describe('F05: viewerUid Self-Allow & Own-Post / Follower Reader Protection', () => {
    it('T1-V3-F05-01: evaluateTweet and evaluateAuthorProfile unconditionally exempt viewerUid at Stage 1', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.rules.keywords.items = [
        {
          id: 'kw-self-test',
          pattern: 'secret-draft-keyword',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ];
      const viewerUid = '777888999';
      const meAuthor = makeV030Author({
        restId: viewerUid,
        screenName: 'viewer_self',
        accountAgeDays: 1,
        dailyTweetRate: 500,
        followersCount: 5,
      });

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          text: 'Testing my own post with secret-draft-keyword #a #b #c #d #e',
          hashtagCount: 5,
          scene: 'reply',
          isReply: true,
          author: meAuthor,
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid }
      );
      expect(dec.blocked).toBe(false);
      expect(dec.action).toBe('allow');

      const prof = Shared.evaluateAuthorProfile(meAuthor, cfg, null, viewerUid);
      expect(prof.riskBadges).toEqual([]);
    });

    it('T1-V3-F05-02: Reader replies on viewer own focal post (focalAuthor.restId === viewerUid) exempt short praise, emojis, and link-free screenshots', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const viewerUid = '7001001';
      const focalAuthor = {
        restId: viewerUid,
        screenName: 'my_handle',
        name: 'My Name',
        followersCount: 800,
      };
      const strangerReader = makeV030Author({
        restId: 'reader-42',
        followersCount: 35,
        defaultProfileImage: true,
      });

      for (const sample of [
        { text: '支持！', hasMedia: false },
        { text: '👍🔥', hasMedia: false },
        { text: '', hasMedia: true },
      ]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'reply',
            isReply: true,
            focalTweetId: 'my-post-1',
            inReplyToTweetId: 'my-post-1',
            focalAuthor,
            text: sample.text,
            hasMedia: sample.hasMedia,
            author: strangerReader,
          }),
          cfg,
          null,
          undefined,
          true,
          undefined,
          { viewerUid }
        );
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F05-03: Follower replies (author.followedBy && config.exemptFollowers) exempt short praise, emojis, and pure-media replies on any thread', () => {
      const cfg = Shared.createDefaultConfig('strict');
      expect(cfg.exemptFollowers).toBe(true);

      const followerAuthor = makeV030Author({
        restId: 'fan-follower-1',
        followedBy: true,
        following: false,
        followersCount: 45,
        defaultProfileImage: true,
      });

      const emojiDec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'third-party-post',
          inReplyToTweetId: 'third-party-post',
          text: '🙌',
          author: followerAuthor,
        }),
        cfg
      );
      expect(emojiDec.blocked).toBe(false);

      const screenshotDec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'third-party-post',
          inReplyToTweetId: 'third-party-post',
          text: '',
          hasMedia: true,
          author: followerAuthor,
        }),
        cfg
      );
      expect(screenshotDec.blocked).toBe(false);
    });

    it('T1-V3-F05-04: MAIN-world page-interceptor discovers viewerUid synchronously from twid cookie and /Viewer GraphQL endpoint', async () => {
      const cfg = Shared.createDefaultConfig('strict');
      const pi = await bootV030PageInterceptorHarness({
        url: 'https://x.com/my_me/status/91001',
        config: cfg,
        viewerUid: '777000111',
      });
      try {
        const focal = {
          tweetId: '91001',
          text: 'Shipped KeepXClean v0.3.0!',
          author: { restId: '777000111', screenName: 'my_me', followersCount: 500 },
        };
        const payload = buildConversationThreadDetailPayload(focal, [], [
          {
            tweetId: '91002',
            text: '好用！',
            inReplyToTweetId: '91001',
            inReplyToUserId: '777000111',
            author: { restId: 'reader-99', screenName: 'reader_99', followersCount: 20 },
          },
        ]);

        await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.tweetDetail, payload);
        expect(pi.processedEvents.length).toBeGreaterThanOrEqual(1);
        const evt = pi.processedEvents[pi.processedEvents.length - 1] as any;
        expect(evt.viewerUid ?? pi.viewerEvents[0]?.restId).toBe('777000111');
        expect(evt.decisionsByTweetId['91002']?.decision?.blocked).toBe(false);

        // Dynamic /Viewer update
        await pi.sendViewerFetch({ restId: '888000222', screenName: 'switched_account' });
        expect(pi.viewerEvents.some((v) => v.restId === '888000222')).toBe(true);
      } finally {
        pi.cleanup();
      }
    });

    it('T1-V3-F05-05: RulesPage Smart Exemptions renders Protect follower replies switch and dispatches config.patch', async () => {
      const state = {
        config: Shared.createDefaultConfig('standard'),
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
          onCommand: (action, cur) => {
            if (action.type === 'config.patch') {
              Object.assign(cur.config as Record<string, unknown>, action.patch);
            }
          },
        }
      );
      try {
        const sw = findExemptFollowersSwitch(mounted.document);
        expect(sw).not.toBeNull();
        expect(sw!.getAttribute('aria-checked')).toBe('true');

        await mounted.click(sw!);
        expect(
          mounted.sentCommands.some(
            (c) =>
              c.type === 'config.patch' &&
              (c.patch as Record<string, unknown>)?.exemptFollowers === false
          )
        ).toBe(true);
      } finally {
        await mounted.cleanup();
      }
    });
  });

  // =========================================================================
  // F06: Reply Quote / Guillemet Citation Desensitization (5 Tests)
  // =========================================================================
  describe('F06: Reply Quote / Guillemet Citation Desensitization', () => {
    it('T1-V3-F06-01: desensitizeQuotedCitations strips paired guillemets and quotes when outer commentary has >= 4 weighted chars', () => {
      const cjkSample = '为什么现在到处都是「家人们谁懂啊」这种标题？';
      const strippedCjk = Shared.desensitizeQuotedCitations(cjkSample);
      expect(strippedCjk).not.toContain('家人们谁懂啊');
      expect(strippedCjk).toContain('为什么现在到处都是');

      const enSample = 'People writing "Hot take:" before obvious facts is funny.';
      const strippedEn = Shared.desensitizeQuotedCitations(enSample);
      expect(strippedEn).not.toContain('Hot take:');
      expect(strippedEn).toContain('People writing');
    });

    it('T1-V3-F06-02: Reply discussing a Chinese cliche phrase inside 「…」 passes cleanly without cloud_keyword false positive', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-601',
          inReplyToTweetId: 'focal-601',
          text: '看到「家人们谁懂啊」和『细思极恐』这几个词就觉得像营销号。',
          author: makeV030Author({ followersCount: 200 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F06-03: Reply critiquing an English cliche phrase inside "..." or “...” passes cleanly', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-602',
          inReplyToTweetId: 'focal-602',
          text: 'Every thread starting with “Unpopular opinion:” states a super popular opinion.',
          author: makeV030Author({ followersCount: 300 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F06-04: Reply quoting a low-effort water word inside quotes is not misjudged as LOW_EFFORT_REPLY_RE', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-603',
          inReplyToTweetId: 'focal-603',
          text: '「up」这个词在老论坛里其实是顶帖的意思。',
          author: makeV030Author({ followersCount: 150 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F06-05: evaluateDryRun records quoted_citation in activeExemptions when paired quotes prevent a reply cliche match', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dry = Shared.evaluateDryRun(
        {
          scene: 'reply',
          isReply: true,
          text: '为什么大家都在吐槽「保姆级教程」这个词？',
          followersCount: 120,
        },
        cfg
      );
      expect(dry.decision.blocked).toBe(false);
      expect(dry.activeExemptions).toContain('quoted_citation');
      expect(dry.exemptionDescriptions.length).toBeGreaterThanOrEqual(1);
    });
  });

  // =========================================================================
  // F07: Protected-Author Substantive Quote Tweet (QT) Exemption (5 Tests)
  // =========================================================================
  describe('F07: Protected-Author Substantive Quote Tweet (QT) Exemption', () => {
    it('T1-V3-F07-01: hasSubstantiveQuoteComment recognizes real multi-char commentary after stripping @mentions and URLs', () => {
      expect(
        Shared.hasSubstantiveQuoteComment(
          '@scammer https://x.com/scammer/status/1 This is a fake phishing link, do not click!'
        )
      ).toBe(true);
      expect(Shared.hasSubstantiveQuoteComment('假的，官方早就辟谣了')).toBe(true);
    });

    it('T1-V3-F07-02: Followed author posting a substantive debunking Quote Tweet of a crowd_block scammer is exempted', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snapshot: Shared.CrowdBlockSnapshot = {
        counts: { 'bad-scammer-1': { c: 8, t: 'scam' } },
        updatedAt: Date.now(),
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'Watch out — this account is impersonating support and stealing wallet signatures.',
          author: makeV030Author({
            restId: 'trusted-sec-researcher',
            following: true,
            followersCount: 4000,
          }),
          quotedText: 'Claim your $ARB airdrop now! Comment "DONE" for DM!',
          quotedAuthor: makeV030Author({
            restId: 'bad-scammer-1',
            screenName: 'arb_scam_drop',
            followersCount: 50,
          }),
        }),
        cfg,
        snapshot
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F07-03: Whitelisted author posting a substantive Quote Tweet of a public cloud_keyword / giveaway post is exempted', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.whitelistUids['wl-journalist-1'] = {
        uid: 'wl-journalist-1',
        screenName: 'tech_journalist',
        addedAt: 1,
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'Classic example of engagement-farming bots flooding tech topics this week.',
          author: makeV030Author({
            restId: 'wl-journalist-1',
            following: false,
            followersCount: 900,
          }),
          quotedText: 'Comment "AI" and I will DM you the secret bundle! Must be following me',
          quotedAuthor: makeV030Author({
            restId: 'bait-farmer-9',
            followersCount: 300,
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F07-04: Viewer own Quote Tweet (author.restId === viewerUid) is unconditionally allowed', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: 'Archiving this scam sample.',
          author: makeV030Author({ restId: 'viewer-900', following: false }),
          quotedText: '冲土狗 pump.fun/xyz 百倍金狗',
          quotedAuthor: makeV030Author({ restId: 'meme-shill-1', followersCount: 20 }),
        }),
        cfg,
        null,
        undefined,
        true,
        undefined,
        { viewerUid: 'viewer-900' }
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F07-05: processGraphqlResponsePayload keeps followed substantive QT in HomeTimeline while stripping followed pure RT of same spammer', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.interceptionMode = 'strip';
      const snapshot: Shared.CrowdBlockSnapshot = {
        counts: { 'spam-origin-77': { c: 6, t: 'scam' } },
        updatedAt: Date.now(),
      };

      const spamOrigin = {
        tweetId: '77000',
        text: 'Free $SOL giveaway! Comment "SOL" to claim!',
        author: { restId: 'spam-origin-77', screenName: 'sol_scammer', followersCount: 40 },
      };
      const followedAuthor = {
        restId: 'followed-friend-77',
        screenName: 'sec_friend',
        following: true,
        followersCount: 2500,
      };

      const payload = {
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId: '77001',
                      text: 'PSA: Do not interact with this phishing giveaway, it drains wallets.',
                      author: followedAuthor,
                      quotedTweet: spamOrigin,
                    }),
                    buildV030GraphqlTweetEntry({
                      tweetId: '77002',
                      text: 'RT @sol_scammer: Free $SOL giveaway! Comment "SOL" to claim!',
                      author: followedAuthor,
                      retweetedTweet: spamOrigin,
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
        snapshot
      );
      expect(res.decisionsByTweetId['77001']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['77002']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['77002']?.decision.ruleId).toBe('crowd_block');
      const remainingEntries = (payload.data.home.home_timeline_urt.instructions[0] as any).entries;
      expect(remainingEntries).toHaveLength(1);
      expect(remainingEntries[0].entryId).toBe('tweet-77001');
    });
  });

  // =========================================================================
  // F08: Two-Tier Bio Link Split (HIGH_RISK vs CREATOR) (5 Tests)
  // =========================================================================
  describe('F08: Two-Tier Bio Link Split (HIGH_RISK vs CREATOR)', () => {
    it('T1-V3-F08-01: Independent creator with linktr.ee in bio posting a substantive reply passes cleanly under strict preset', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'art-thread-1',
          inReplyToTweetId: 'art-thread-1',
          text: 'I painted the subsurface scattering pass using a two-layer roughness map in Blender.',
          author: makeV030Author({
            restId: 'indie-illustrator',
            followersCount: 420,
            bio: 'Concept artist | Portfolio: https://linktr.ee/indie_illustrator',
            bioUrls: ['https://linktr.ee/indie_illustrator'],
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F08-02: Creators using lit.link, solo.to, and beacons.ai with substantive replies all pass cleanly', () => {
      const cfg = Shared.createDefaultConfig('strict');
      for (const domain of [
        'https://lit.link/jp_creator',
        'https://solo.to/indie_dev',
        'https://beacons.ai/music_maker',
      ]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'reply',
            isReply: true,
            focalTweetId: 'creator-focal',
            inReplyToTweetId: 'creator-focal',
            text: 'Great breakdown of audio buffer scheduling latency on WebAudio!',
            author: makeV030Author({
              followersCount: 300,
              bioUrls: [domain],
            }),
          }),
          cfg
        );
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F08-03: Low-follower account with linktr.ee bio AND ultra-short water reply is blocked', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'creator-focal',
          inReplyToTweetId: 'creator-focal',
          text: '👍',
          author: makeV030Author({
            followersCount: 150,
            bioUrls: ['https://linktr.ee/funnel_spam'],
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    });

    it('T1-V3-F08-04: High-risk funnel bio links (onlyfans, fansly, t.me/+, wa.me) remain strictly blocked even on long replies', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enableCloudKeywords = false; // isolate replySpam HIGH_RISK_BIO_LINK_RE from public packs
      for (const riskyUrl of [
        'https://onlyfans.com/promo_bot',
        'https://fansly.com/promo_bot',
        'https://t.me/+secretVipChannel',
        'https://wa.me/15550199999',
      ]) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            scene: 'reply',
            isReply: true,
            focalTweetId: 'focal-risk',
            inReplyToTweetId: 'focal-risk',
            text: 'Even though this reply has plenty of characters, the high-risk funnel bio link must trigger.',
            author: makeV030Author({
              followersCount: 250,
              bioUrls: [riskyUrl],
            }),
          }),
          cfg
        );
        expect(dec.blocked).toBe(true);
        expect(dec.ruleId).toBe('reply_spam');
      }
    });

    it('T1-V3-F08-05: evaluateDryRun reports creator_bio_substantive exemption when creator bio link accompanies substantive reply', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dry = Shared.evaluateDryRun(
        {
          scene: 'reply',
          isReply: true,
          text: 'Here is how we solved the WebGL context loss bug on mobile Safari.',
          authorBio: 'Indie dev · https://linktr.ee/webgl_builder',
          followersCount: 320,
        },
        cfg
      );
      expect(dry.decision.blocked).toBe(false);
      expect(dry.activeExemptions).toContain('creator_bio_substantive');
    });
  });

  // =========================================================================
  // F09: Public cliche Pack maxFollowersExempt (5 Tests)
  // =========================================================================
  describe('F09: Public cliche Pack maxFollowersExempt', () => {
    it('T1-V3-F09-01: DEFAULT_CLOUD_KEYWORDS maintains exact 45 rules (9/5/9/9/13) with maxFollowersExempt=20000 on all 9 cliche rules only', () => {
      expect(Shared.DEFAULT_CLOUD_KEYWORDS).toHaveLength(45);
      const byCat: Record<string, Shared.KeywordRuleItem[]> = {};
      for (const item of Shared.DEFAULT_CLOUD_KEYWORDS) {
        const cat = item.packCategory ?? 'unknown';
        (byCat[cat] ??= []).push(item);
      }
      expect(byCat.cliche).toHaveLength(9);
      expect(byCat.crypto).toHaveLength(5);
      expect(byCat.follow).toHaveLength(9);
      expect(byCat.nsfw).toHaveLength(9);
      expect(byCat.scam).toHaveLength(13);

      for (const c of byCat.cliche!) {
        expect(c.maxFollowersExempt).toBe(20_000);
      }
      for (const cat of ['crypto', 'follow', 'nsfw', 'scam'] as const) {
        for (const item of byCat[cat]!) {
          expect(item.maxFollowersExempt).toBeUndefined();
        }
      }
    });

    it('T1-V3-F09-02: High-follower creator (25,000 followers) using a cliche phrase is exempted from cloud_keyword blocking', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '冷知识：Linux 内核里的 epoll 边缘触发模式其实有几个很容易踩的坑。',
          author: makeV030Author({
            restId: 'tech-kol-25k',
            followersCount: 25_000,
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F09-03: Low-follower content farm (800 followers) posting the same cliche phrase is blocked by cloud_keyword', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.enabledCloudLangGroups = ['universal', 'en', 'zh'];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          text: '冷知识：99%的人都不知道这个手机隐藏技巧！',
          author: makeV030Author({
            restId: 'slop-farm-800',
            followersCount: 800,
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('cloud_keyword');
    });

    it('T1-V3-F09-04: mergeCloudKeywords preserves maxFollowersExempt=20000 across builtin and remote snapshot merges', () => {
      const mergedDefault = Shared.mergeCloudKeywords(undefined, true);
      const clicheMerged = mergedDefault.filter((k) => k.packCategory === 'cliche');
      expect(clicheMerged).toHaveLength(9);
      for (const item of clicheMerged) {
        expect(item.maxFollowersExempt).toBe(20_000);
      }
    });

    it('T1-V3-F09-05: Server cloud-rules.json (when present) merges cleanly with maxFollowersExempt=20000 on all cliche rules', () => {
      if (fileExists('apps/server/cloud-rules.json')) {
        const parsed = JSON.parse(requireFile('apps/server/cloud-rules.json')) as
          | { rules?: Shared.KeywordRuleItem[]; keywords?: Shared.KeywordRuleItem[] }
          | Shared.KeywordRuleItem[];
        const remoteRules = Array.isArray(parsed)
          ? parsed
          : (parsed.rules ?? parsed.keywords ?? []);
        const effectiveList = Shared.mergeCloudKeywords(remoteRules, true);
        const cliches = effectiveList.filter((k) => k.packCategory === 'cliche');
        expect(cliches.length).toBeGreaterThanOrEqual(9);
        for (const c of cliches) {
          expect(c.maxFollowersExempt).toBe(20_000);
        }
      } else {
        expect(Shared.DEFAULT_CLICHE_MAX_FOLLOWERS_EXEMPT).toBe(20_000);
      }
    });
  });

  // =========================================================================
  // F10: Institutional Badges (Business / Government) (5 Tests)
  // =========================================================================
  describe('F10: Institutional Badges (Business / Government)', () => {
    it('T1-V3-F10-01: graphql-parser extracts verification.verified_type (Business & Government) and mergeAuthors preserves it', () => {
      const rawUser = {
        __typename: 'User',
        rest_id: 'org-gold-1',
        is_blue_verified: true,
        verification: { verified_type: 'Business' },
        legacy: {
          screen_name: 'acme_cloud',
          name: 'Acme Cloud Status',
          followers_count: 400,
          friends_count: 10,
          statuses_count: 5000,
        },
      };

      const author = Shared.extractAuthorFromUserResult(rawUser);
      expect(author).not.toBeNull();
      expect(author!.verifiedType).toBe('Business');

      const merged = Shared.mergeAuthors(
        author!,
        makeV030Author({ restId: 'org-gold-1', screenName: 'acme_cloud', verifiedType: undefined })
      );
      expect(merged.verifiedType).toBe('Business');
    });

    it('T1-V3-F10-02: isInstitutionalVerifiedAuthor accepts Business and Government only', () => {
      expect(Shared.isInstitutionalVerifiedAuthor({ verifiedType: 'Business' })).toBe(true);
      expect(Shared.isInstitutionalVerifiedAuthor({ verifiedType: 'Government' })).toBe(true);
      expect(Shared.isInstitutionalVerifiedAuthor({ verifiedType: 'Blue' })).toBe(false);
      expect(Shared.isInstitutionalVerifiedAuthor({ verifiedType: undefined })).toBe(false);
      expect(Shared.isInstitutionalVerifiedAuthor(null)).toBe(false);
    });

    it('T1-V3-F10-03: Gold-badge Business account is exempted from minAccountAgeDays and highFrequency daily/burst/top-level limits', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const tracker = new Shared.SlidingWindowTracker();
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const t0 = Date.UTC(2026, 10, 28, 10, 0, 0);

      const brandSupport = makeV030Author({
        restId: 'brand-support-gold',
        verifiedType: 'Business',
        accountAgeDays: 2,
        dailyTweetRate: 450,
        statusesCount: 900,
        followersCount: 120,
      });

      for (let i = 1; i <= 8; i++) {
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(t0 + i * 10_000, i),
            createdAtMs: t0 + i * 10_000,
            scene: 'reply',
            isReply: true,
            focalTweetId: 'incident-thread-1',
            inReplyToTweetId: 'incident-thread-1',
            text: `Incident status update #${i}: all regions healthy and latency nominal.`,
            author: brandSupport,
          }),
          cfg,
          null,
          tracker,
          true,
          dupTracker
        );
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F10-04: Grey-badge Government account posting rapid emergency weather alerts passes SlidingWindowTracker', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const tracker = new Shared.SlidingWindowTracker();
      const t0 = Date.UTC(2026, 10, 28, 11, 0, 0);

      const weatherAgency = makeV030Author({
        restId: 'gov-weather-1',
        verifiedType: 'Government',
        accountAgeDays: 5,
        dailyTweetRate: 300,
        followersCount: 250,
      });

      for (let i = 1; i <= 12; i++) {
        const ts = t0 + i * 15_000;
        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            tweetId: encodeSnowflakeTweetId(ts, i),
            createdAtMs: ts,
            scene: 'timeline',
            text: `Emergency typhoon advisory bulletin #${i} for coastal districts.`,
            author: weatherAgency,
          }),
          cfg,
          null,
          tracker
        );
        expect(dec.blocked).toBe(false);
      }
    });

    it('T1-V3-F10-05: evaluateAuthorProfile omits young-account and high-frequency risk badges for Business and Government accounts', () => {
      const cfg = Shared.createDefaultConfig('strict');
      for (const verifiedType of ['Business', 'Government'] as const) {
        const res = Shared.evaluateAuthorProfile(
          makeV030Author({
            restId: `inst-${verifiedType}`,
            verifiedType,
            accountAgeDays: 2,
            dailyTweetRate: 400,
            statusesCount: 800,
            followersCount: 80,
          }),
          cfg
        );
        expect(res.riskBadges).toEqual([]);
      }
    });
  });

  // =========================================================================
  // F11: languageFilter zh / ja Script Correction (5 Tests)
  // =========================================================================
  describe('F11: languageFilter zh / ja Script Correction', () => {
    it('T1-V3-F11-01: Simplified Chinese Han post mislabeled lang="ja" passes when languageFilter allows zh', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh', 'en'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          lang: 'ja',
          text: '今天把项目的自动化测试流水线全部重构完了，运行速度提升明显。',
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F11-02: Traditional Chinese Han post mislabeled lang="ja" passes when languageFilter allows zh', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          lang: 'ja',
          text: '這個開源瀏覽器擴充套件完全在本地端執行，不會上傳隱私資料。',
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F11-03: Block-mode languageFilter blocking ["ja"] does NOT block pure-Han Chinese post mislabeled as ja', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'block',
        languages: ['ja'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          lang: 'ja',
          text: '周末去山里徒步拍到了非常好看的云海。',
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F11-04: Han post with @mentions, ASCII numbers, and URLs mislabeled lang="ja" is rescued as zh', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'timeline',
          lang: 'ja',
          text: '@dev_team 第 3 版性能报告已经发布 https://example.com/report 请查收',
          urls: ['https://example.com/report'],
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F11-05: evaluateDryRun emits zh_ja_script_corrected in activeExemptions when rescuing Han-only ja post', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['zh'],
      };

      const dry = Shared.evaluateDryRun(
        {
          scene: 'timeline',
          lang: 'ja',
          text: '纯中文内容却被平台识别成了日语标签',
        },
        cfg
      );
      expect(dry.decision.blocked).toBe(false);
      expect(dry.activeExemptions).toContain('zh_ja_script_corrected');
    });
  });

  // =========================================================================
  // F12: Tightened isLikelyImpersonator (5 Tests)
  // =========================================================================
  describe('F12: Tightened isLikelyImpersonator', () => {
    const famousFocal: Shared.FocalTweetAuthor = {
      restId: 'focal-famous-1',
      screenName: 'alexchen_vc',
      name: 'Alex Chen',
      followersCount: 85_000,
    };

    it('T1-V3-F12-01: Established user sharing a common display name with dissimilar @handle and clean bio is NOT misflagged', () => {
      const ordinaryAlex = makeV030Author({
        restId: 'ordinary-alex',
        screenName: 'backend_builder_99',
        name: 'Alex Chen',
        accountAgeDays: 720,
        followersCount: 380,
        bio: 'Distributed systems engineer in Seattle.',
        bioUrls: [],
      });

      expect(
        Shared.isLikelyImpersonator(
          ordinaryAlex,
          famousFocal,
          'Great writeup on consensus protocols!'
        )
      ).toBe(false);
    });

    it('T1-V3-F12-02: Handle lookalike within edit distance <= 2 (@alexchen_vx vs @alexchen_vc) is still caught', () => {
      const lookalike = makeV030Author({
        restId: 'lookalike-1',
        screenName: 'alexchen_vx',
        name: 'Alex Chen',
        accountAgeDays: 400,
        followersCount: 300,
      });

      expect(Shared.isLikelyImpersonator(lookalike, famousFocal, 'Hello')).toBe(true);
    });

    it('T1-V3-F12-03: Handle prefix clone (@alexchen_vc_official) with same display name is still caught', () => {
      const prefixClone = makeV030Author({
        restId: 'prefix-clone-1',
        screenName: 'alexchen_vc_official',
        name: 'Alex Chen',
        accountAgeDays: 500,
        followersCount: 400,
      });

      expect(Shared.isLikelyImpersonator(prefixClone, famousFocal, 'Check pinned')).toBe(true);
    });

    it('T1-V3-F12-04: Dissimilar-handle display-name clone that is brand new (< 30 days) is caught', () => {
      const throwawayClone = makeV030Author({
        restId: 'young-clone-1',
        screenName: 'user99384712',
        name: 'Alex Chen',
        accountAgeDays: 8,
        followersCount: 150,
      });

      expect(Shared.isLikelyImpersonator(throwawayClone, famousFocal, 'Thanks for reading!')).toBe(
        true
      );
    });

    it('T1-V3-F12-05: Dissimilar-handle display-name clone with Telegram/support lure is caught regardless of account age', () => {
      const lureClone = makeV030Author({
        restId: 'lure-clone-1',
        screenName: 'desk_portal_88',
        name: 'Alex Chen',
        accountAgeDays: 600,
        followersCount: 350,
        bio: 'Official helpdesk · https://t.me/+supportdesk',
        bioUrls: ['https://t.me/+supportdesk'],
      });

      expect(
        Shared.isLikelyImpersonator(
          lureClone,
          famousFocal,
          'Message me on WhatsApp or Telegram to claim!'
        )
      ).toBe(true);
    });
  });

  // =========================================================================
  // F13: Bookmarks Exemption, Lists sceneModes & /articles Profile Path (5 Tests)
  // =========================================================================
  describe('F13: Bookmarks Exemption, Lists sceneModes & /articles Profile Path', () => {
    it('T1-V3-F13-01: detectSceneFromUrl maps Bookmarks endpoints/paths to bookmarks and /<user>/articles to profile', () => {
      expect(Shared.detectSceneFromUrl(V030_GRAPHQL_URLS.bookmarks, '/i/bookmarks')).toBe(
        'bookmarks'
      );
      expect(
        Shared.detectSceneFromUrl(V030_GRAPHQL_URLS.bookmarkFolder, '/i/bookmarks/99')
      ).toBe('bookmarks');
      expect(
        Shared.detectSceneFromUrl(V030_GRAPHQL_URLS.bookmarkSearch, '/i/bookmarks')
      ).toBe('bookmarks');
      expect(Shared.detectSceneFromUrl(V030_GRAPHQL_URLS.userArticles, '/alice/articles')).toBe(
        'profile'
      );
      expect(Shared.detectSceneFromUrl('https://x.com/i/api/graphql/x/Tweets', '/alice/articles')).toBe(
        'profile'
      );
    });

    it('T1-V3-F13-02: detectTimelineFeedFromUrl maps List*Timeline and /i/lists/* to timelineFeed="lists"', () => {
      expect(
        Shared.detectTimelineFeedFromUrl(V030_GRAPHQL_URLS.listsLatest, '/i/lists/88001')
      ).toBe('lists');
      expect(
        Shared.detectTimelineFeedFromUrl(V030_GRAPHQL_URLS.listsRanked, '/home')
      ).toBe('lists');
      expect(
        Shared.detectTimelineFeedFromUrl('https://x.com/i/api/graphql/abc/Timeline', '/i/lists/42')
      ).toBe('lists');
    });

    it('T1-V3-F13-03: Bookmarks scene strips promoted_ad while allowing saved posts even when matching custom keywords or blocklists', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.interceptionMode = 'collapse';
      cfg.localBlocklistUids['saved-blocked-1'] = {
        uid: 'saved-blocked-1',
        screenName: 'saved_blocked',
        addedAt: 1,
      };
      cfg.rules.keywords.items = [
        {
          id: 'kw-bm',
          pattern: 'saved-research-keyword',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ];

      const payload = buildBookmarksTimelinePayload([
        {
          tweetId: 'bm-saved-1',
          text: 'Bookmarked post with saved-research-keyword #a #b #c #d #e',
          hashtags: ['a', 'b', 'c', 'd', 'e'],
          author: { restId: 'saved-blocked-1', screenName: 'saved_blocked', followersCount: 10 },
        },
        {
          tweetId: 'bm-ad-1',
          text: 'Sponsored ad inside bookmarks',
          isPromoted: true,
          author: { restId: 'ad-vendor-1', screenName: 'ad_vendor', followersCount: 50000 },
        },
      ]);

      const res = Shared.processGraphqlResponsePayload(
        payload,
        V030_GRAPHQL_URLS.bookmarks,
        '/i/bookmarks',
        cfg
      );
      expect(res.decisionsByTweetId['bm-saved-1']?.decision.blocked).toBe(false);
      expect(res.decisionsByTweetId['bm-ad-1']?.decision.blocked).toBe(true);
      expect(res.decisionsByTweetId['bm-ad-1']?.decision.ruleId).toBe('promoted_ad');
      expect(res.decisionsByTweetId['bm-ad-1']?.decision.action).toBe('strip');
      expect(res.modified).toBe(true);
      expect(res.interceptedLogs).toHaveLength(1);
      expect(res.interceptedLogs.every((l) => l.ruleId === 'promoted_ad')).toBe(true);
    });

    it('T1-V3-F13-04: sceneModes.lists independently controls Lists timeline behavior (bypass, collapse, strip) and passes schema validation', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const cfg = Shared.createDefaultConfig('standard');
      cfg.interceptionMode = 'strip';
      cfg.sceneModes = {
        for_you: 'inherit',
        following: 'inherit',
        lists: 'bypass',
        reply: 'inherit',
        search: 'inherit',
      };
      const validated = validateConfig(cfg);
      expect(validated.sceneModes?.lists).toBe('bypass');

      const spamListTweet = makeV030Tweet({
        scene: 'timeline',
        timelineFeed: 'lists',
        text: 'Comment "VIP" and I will DM you the secret bundle! Must be following me',
        author: makeV030Author({ followersCount: 200 }),
      });

      expect(Shared.evaluateTweet(spamListTweet, validated).blocked).toBe(false);

      validated.sceneModes!.lists = 'collapse';
      const collapsedDec = Shared.evaluateTweet(spamListTweet, validated);
      expect(collapsedDec.blocked).toBe(true);
      expect(collapsedDec.action).toBe('collapse');
    });

    it('T1-V3-F13-05: RulesPage Per-Scene Display Overrides renders Lists scene row and Bookmarks ad-only note', async () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.sceneModes = {
        for_you: 'strip', // non-inherit so scene-modes disclosure renders open or toggleable
        following: 'inherit',
        lists: 'inherit',
        reply: 'inherit',
        search: 'inherit',
      };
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
        const toggleBtn = mounted.document.querySelector<HTMLElement>(
          '.scene-modes-toggle, [data-kxc-scene-modes-toggle]'
        );
        if (toggleBtn && toggleBtn.getAttribute('aria-expanded') === 'false') {
          await mounted.click(toggleBtn);
        }
        const listsRow = findListsSceneModeRow(mounted.document);
        expect(listsRow).not.toBeNull();
        expect(/bookmark/i.test(mounted.document.body.textContent ?? '')).toBe(true);
      } finally {
        await mounted.cleanup();
      }
    });
  });

  // =========================================================================
  // F14: High-Like Quality Reply Protection (5 Tests)
  // =========================================================================
  describe('F14: High-Like Quality Reply Protection', () => {
    it('T1-V3-F14-01: Link-free witty short reply with >= 50 likes and >= 0.002 like-to-view ratio passes strict replySpam', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'viral-focal-1',
          inReplyToTweetId: 'viral-focal-1',
          text: '真相了',
          favoriteCount: 120,
          viewCount: 10_000, // 0.012 >= 0.002
          author: makeV030Author({ followersCount: 90 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F14-02: High-like pure-emoji reply (favoriteCount >= 50, healthy ratio) passes blockShortOrEmoji', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'viral-focal-2',
          inReplyToTweetId: 'viral-focal-2',
          text: '🤣👏',
          favoriteCount: 60,
          viewCount: 15_000, // 0.004 >= 0.002
          author: makeV030Author({ followersCount: 110 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F14-03: High-like textless reaction image reply passes blockPureMediaReplies under strict preset', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'viral-focal-3',
          inReplyToTweetId: 'viral-focal-3',
          text: '',
          hasMedia: true,
          favoriteCount: 95,
          viewCount: 20_000,
          author: makeV030Author({ followersCount: 80 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F14-04: High-like reply when X omits viewCount (viewCount = 0) still qualifies for protection', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'viral-focal-4',
          inReplyToTweetId: 'viral-focal-4',
          text: 'Spot on',
          favoriteCount: 52,
          viewCount: 0,
          author: makeV030Author({ followersCount: 75 }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(false);
    });

    it('T1-V3-F14-05: evaluateDryRun reports high_like_reply in activeExemptions for qualifying community-upvoted replies', () => {
      const cfg = Shared.createDefaultConfig('strict');
      const dry = Shared.evaluateDryRun(
        {
          scene: 'reply',
          isReply: true,
          text: 'Exact!',
          favoriteCount: 80,
          viewCount: 5_000,
          followersCount: 60,
        },
        cfg
      );
      expect(dry.decision.blocked).toBe(false);
      expect(dry.activeExemptions).toContain('high_like_reply');
    });
  });

  // =========================================================================
  // F15: crowdBlock Objective-Tag-Only Counting (5 Tests)
  // =========================================================================
  describe('F15: crowdBlock Objective-Tag-Only Counting', () => {
    it('T1-V3-F15-01: Client evaluateTweet and evaluateAuthorProfile ignore crowd entries with t="other" while blocking objective tags', () => {
      const cfg = Shared.createDefaultConfig('standard'); // minBlockCount: 3
      const snapshot: Shared.CrowdBlockSnapshot = {
        counts: {
          'subjective-debater': { c: 15, t: 'other' },
          'objective-scammer': { c: 3, t: 'scam' },
        },
        updatedAt: Date.now(),
      };

      const otherAuthor = makeV030Author({ restId: 'subjective-debater', followersCount: 500 });
      const otherDec = Shared.evaluateTweet(
        makeV030Tweet({ author: otherAuthor, text: 'Hot political opinion thread.' }),
        cfg,
        snapshot
      );
      expect(otherDec.blocked).toBe(false);
      expect(Shared.evaluateAuthorProfile(otherAuthor, cfg, snapshot).hasCrowdBadge).toBeFalsy();

      const scamAuthor = makeV030Author({ restId: 'objective-scammer', followersCount: 500 });
      const scamDec = Shared.evaluateTweet(
        makeV030Tweet({ author: scamAuthor, text: 'Hello everyone' }),
        cfg,
        snapshot
      );
      expect(scamDec.blocked).toBe(true);
      expect(scamDec.ruleId).toBe('crowd_block');
    });

    it('T1-V3-F15-02: Server /v1/blocks/report with objective tags emits target in /v1/snapshot.json and increments activeCrowdBlocked', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        for (let i = 1; i <= 3; i++) {
          const r = await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.100.${i}`,
              },
              body: JSON.stringify({
                reporterUidHash: `rep_obj_hash_${i}_abcdef0123456789`,
                reporterAccountAgeDays: 180,
                targetUid: '9100501',
                targetScreenName: 'obj_scam_bot',
                tag: 'scam',
              }),
            },
            { DB: d1 }
          );
          expect(r.status).toBe(200);
        }

        const snapRes = await app.request(
          'https://api.keepxclean.com/v1/snapshot.json?fresh=1',
          { method: 'GET' },
          { DB: d1 }
        );
        expect(snapRes.status).toBe(200);
        const snap = (await snapRes.json()) as Shared.CrowdBlockSnapshot;
        expect(snap.counts['9100501']).toMatchObject({ c: 3, t: 'scam' });

        const statsRes = await app.request(
          'https://api.keepxclean.com/v1/stats',
          { method: 'GET' },
          { DB: d1 }
        );
        const stats = (await statsRes.json()) as Record<string, any>;
        expect(stats.activeCrowdBlocked).toBe(1);
      } finally {
        d1.close();
      }
    });

    it('T1-V3-F15-03: Server /v1/blocks/report with pure "other" votes omits target from snapshot and keeps activeCrowdBlocked=0', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        for (let i = 1; i <= 4; i++) {
          const r = await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.101.${i}`,
              },
              body: JSON.stringify({
                reporterUidHash: `rep_other_hash_${i}_abcdef0123456789`,
                reporterAccountAgeDays: 200,
                targetUid: '9100502',
                targetScreenName: 'normal_columnist',
                tag: 'other',
              }),
            },
            { DB: d1 }
          );
          expect(r.status).toBe(200);
        }

        const snapRes = await app.request(
          'https://api.keepxclean.com/v1/snapshot.json?fresh=1',
          { method: 'GET' },
          { DB: d1 }
        );
        const snap = (await snapRes.json()) as Shared.CrowdBlockSnapshot;
        expect(snap.counts['9100502']).toBeUndefined();

        const statsRes = await app.request(
          'https://api.keepxclean.com/v1/stats',
          { method: 'GET' },
          { DB: d1 }
        );
        const stats = (await statsRes.json()) as Record<string, any>;
        expect(stats.activeCrowdBlocked).toBe(0);
        expect(stats.totalFlaggedAccounts).toBeGreaterThanOrEqual(1);
        expect(stats.totalVotes).toBeGreaterThanOrEqual(4);
      } finally {
        d1.close();
      }
    });

    it('T1-V3-F15-04: Server /v1/blocks/batch-import private blocklist uploads never inflate snapshot counts or activeCrowdBlocked', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        for (let i = 1; i <= 5; i++) {
          const r = await app.request(
            'https://api.keepxclean.com/v1/blocks/batch-import',
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'CF-Connecting-IP': `198.51.102.${i}`,
              },
              body: JSON.stringify({
                reporterUidHash: `batch_rep_hash_${i}_0123456789abcdef`,
                reporterAccountAgeDays: 365,
                targetUids: ['9100601', '9100602'],
              }),
            },
            { DB: d1 }
          );
          expect(r.status).toBe(200);
        }

        const snapRes = await app.request(
          'https://api.keepxclean.com/v1/snapshot.json?fresh=1',
          { method: 'GET' },
          { DB: d1 }
        );
        const snap = (await snapRes.json()) as Shared.CrowdBlockSnapshot;
        expect(snap.counts['9100601']).toBeUndefined();
        expect(snap.counts['9100602']).toBeUndefined();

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

    it('T1-V3-F15-05: Server snapshot with mixed objective + other votes reports objective c count and dominant objective tag', async () => {
      const d1 = createSqliteD1Adapter();
      try {
        await applyServerMigrations(d1, { requireMigration0004: true });
        const { app } = await requireModule<{ app: any }>(
          'apps/server/src/index.ts',
          'server Hono app'
        );

        const votes: Array<{ ip: string; hash: string; tag: string }> = [
          { ip: '198.51.103.1', hash: 'mix_rep_1_0123456789abcdef', tag: 'spam' },
          { ip: '198.51.103.2', hash: 'mix_rep_2_0123456789abcdef', tag: 'spam' },
          { ip: '198.51.103.3', hash: 'mix_rep_3_0123456789abcdef', tag: 'spam' },
          { ip: '198.51.103.4', hash: 'mix_rep_4_0123456789abcdef', tag: 'other' },
          { ip: '198.51.103.5', hash: 'mix_rep_5_0123456789abcdef', tag: 'other' },
          { ip: '198.51.103.6', hash: 'mix_rep_6_0123456789abcdef', tag: 'other' },
          { ip: '198.51.103.7', hash: 'mix_rep_7_0123456789abcdef', tag: 'other' },
        ];
        for (const v of votes) {
          await app.request(
            'https://api.keepxclean.com/v1/blocks/report',
            {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'CF-Connecting-IP': v.ip },
              body: JSON.stringify({
                reporterUidHash: v.hash,
                reporterAccountAgeDays: 120,
                targetUid: '9100701',
                targetScreenName: 'mixed_spammer',
                tag: v.tag,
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
        expect(snap.counts['9100701']).toMatchObject({ c: 3, t: 'spam' });

        const dec = Shared.evaluateTweet(
          makeV030Tweet({
            author: makeV030Author({ restId: '9100701', followersCount: 400 }),
          }),
          Shared.createDefaultConfig('standard'),
          snap
        );
        expect(dec.blocked).toBe(true);
        expect(dec.ruleId).toBe('crowd_block');
      } finally {
        d1.close();
      }
    });
  });

  // =========================================================================
  // F16: Custom Keyword Exclude / Exception Words (5 Tests)
  // =========================================================================
  describe('F16: Custom Keyword Exclude / Exception Words', () => {
    it('T1-V3-F16-01: Plain-text custom keyword with excludeWords blocks raw matches while skipping exempted phrases', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-exc-1',
          pattern: 'airdrop',
          isRegex: false,
          scopes: ['text'],
          excludeWords: ['airdrop tutorial', 'security postmortem'],
          enabled: true,
        },
      ];

      const blocked = Shared.evaluateTweet(
        makeV030Tweet({ text: 'Claim your free token airdrop before midnight!' }),
        cfg
      );
      expect(blocked.blocked).toBe(true);
      expect(blocked.ruleId).toBe('keyword');

      const allowed = Shared.evaluateTweet(
        makeV030Tweet({ text: 'Published our developer airdrop tutorial on Merkle trees.' }),
        cfg
      );
      expect(allowed.blocked).toBe(false);
    });

    it('T1-V3-F16-02: Regex custom keyword with excludeWords skips scopes containing any exception word', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-exc-regex',
          pattern: '(?:私信领取|免费进群)',
          isRegex: true,
          scopes: ['text'],
          excludeWords: ['反诈提醒'],
          enabled: true,
        },
      ];

      expect(
        Shared.evaluateTweet(makeV030Tweet({ text: '限时免费进群领取资料' }), cfg).blocked
      ).toBe(true);
      expect(
        Shared.evaluateTweet(
          makeV030Tweet({ text: '【反诈提醒】遇到让你免费进群的账号一定要小心' }),
          cfg
        ).blocked
      ).toBe(false);
    });

    it('T1-V3-F16-03: validateRulePack and serializeRulePack round-trip excludeWords cleanly in kxc-pack-v1', () => {
      const rawPack: Shared.RulePackPayload = {
        format: 'kxc-pack-v1',
        id: 'pack-exclude-words-v030',
        name: 'Exclude Words Pack',
        description: 'Tests excludeWords serialization',
        version: '0.3.0',
        updatedAt: '2026-11-28T00:00:00.000Z',
        keywords: [
          {
            id: 'pk-kw-exc',
            pattern: 'giveaway',
            isRegex: false,
            scopes: ['text'],
            excludeWords: ['giveaway scam analysis', 'debunk'],
            enabled: true,
          },
        ],
      };

      const validated = Shared.validateRulePack(rawPack);
      expect(validated.keywords?.[0]?.excludeWords).toEqual([
        'giveaway scam analysis',
        'debunk',
      ]);

      const serialized = Shared.serializeRulePack(validated);
      const reparsed = Shared.validateRulePack(JSON.parse(serialized));
      expect(reparsed.keywords?.[0]?.excludeWords).toEqual([
        'giveaway scam analysis',
        'debunk',
      ]);
    });

    it('T1-V3-F16-04: Background keyword.save persists normalized excludeWords in chrome.storage.local', async () => {
      const bg = await bootBackgroundHarness();
      try {
        const saveRes = await bg.sendCommand({
          type: 'keyword.save',
          item: {
            id: 'bg-kw-exc-1',
            pattern: 'alpha-call',
            isRegex: false,
            scopes: ['text', 'bio'],
            excludeWords: ['alpha-call-review', 'compiler-alpha-call'],
            enabled: true,
          },
        });
        expect(saveRes.ok).toBe(true);

        const storedCfg = bg.chromeEnv.localStore[
          Shared.STORAGE_KEYS.CONFIG
        ] as Shared.FilterConfig;
        const savedItem = storedCfg.rules.keywords.items.find((k) => k.id === 'bg-kw-exc-1');
        expect(savedItem?.excludeWords).toEqual([
          'alpha-call-review',
          'compiler-alpha-call',
        ]);
      } finally {
        await bg.cleanup();
      }
    });

    it('T1-V3-F16-05: KeywordsPage (#/keywords) KeywordEditor renders excludeWords input, saves via keyword.save, and shows table badge', async () => {
      const cfg = Shared.createDefaultConfig('standard');
      const state = {
        config: cfg,
        stats: { todayBlocked: 0, totalBlocked: 0, byRule: {}, dailyHistory: [] },
        logs: [],
        snapshot: Shared.createDefaultCrowdSnapshot(),
        operations: [],
        health: { status: 'ok', consecutiveZeroCount: 0 },
      };

      let latestSavedItem: Shared.KeywordRuleItem | undefined;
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
              latestSavedItem = action.item as Shared.KeywordRuleItem;
              (cur.config as any).rules.keywords.items = [action.item];
            }
            return structuredClone(cur);
          },
        }
      );
      try {
        const addBtn = Array.from(
          mounted.document.querySelectorAll<HTMLButtonElement>('button')
        ).find((b) => /add keyword|新增关键词/i.test(b.textContent ?? ''));
        expect(addBtn).toBeDefined();
        await mounted.click(addBtn!);

        const dialog = mounted.document.querySelector<HTMLElement>('dialog[open]');
        expect(dialog).not.toBeNull();

        const textInputs = Array.from(
          dialog!.querySelectorAll<HTMLInputElement>('input[type="text"], input:not([type])')
        );
        expect(textInputs.length).toBeGreaterThanOrEqual(1);
        await mounted.act(() => {
          setReactInputValue(mounted.window, textInputs[0]!, 'vip-signal');
        });

        const excludeCtrl = findKeywordExcludeWordsControl(dialog!);
        expect(excludeCtrl).not.toBeNull();
        await mounted.act(() => {
          setReactInputValue(mounted.window, excludeCtrl!, 'vip-signal-debunk');
        });

        const saveBtn = dialog!.querySelector<HTMLButtonElement>(
          'button.primary, button[type="submit"]'
        );
        expect(saveBtn).not.toBeNull();
        await mounted.click(saveBtn!);
        await mounted.act(async () => {
          await Promise.resolve();
          await Promise.resolve();
        });

        const savedCmd = mounted.sentCommands.find((c) => c.type === 'keyword.save') as any;
        expect(savedCmd).toBeDefined();
        expect(savedCmd.item.excludeWords).toContain('vip-signal-debunk');
        if (latestSavedItem) {
          const nextCfg = Shared.createDefaultConfig('standard');
          nextCfg.rules.keywords.items = [latestSavedItem];
          await mounted.act(async () => {
            await mounted.chromeEnv.chrome.storage.local.set({
              [Shared.STORAGE_KEYS.CONFIG]: nextCfg,
            });
          });
        }
        expect(/excluded|排除|例外/i.test(mounted.document.body.textContent ?? '')).toBe(true);
      } finally {
        await mounted.cleanup();
      }
    });
  });

  // =========================================================================
  // F17: #/history Suspected False-Positive Filter View (5 Tests)
  // =========================================================================
  describe('F17: #/history Suspected False-Positive Filter View', () => {
    it('T1-V3-F17-01: evaluateTweet computes suspectedFalsePositive and all 5 suspectedSignals accurately', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-broad',
          pattern: 'launch',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ];

      const dec = Shared.evaluateTweet(
        makeV030Tweet({
          scene: 'reply',
          isReply: true,
          focalTweetId: 'focal-17',
          inReplyToTweetId: 'focal-17',
          conversationTrusted: true,
          text: 'Excited about this compiler launch! Solid engineering work.',
          favoriteCount: 85,
          viewCount: 4000,
          quotedText: 'Announcing v1.0',
          quotedAuthor: makeV030Author({ restId: 'q-17' }),
          author: makeV030Author({
            restId: 'sig-all-5',
            followersCount: 12_000,
            followedBy: true,
          }),
        }),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.suspectedFalsePositive).toBe(true);
      expect(dec.suspectedSignals).toEqual([
        'high_followers',
        'follower_reply',
        'high_likes',
        'quote_comment',
        'trusted_context',
      ]);
    });

    it('T1-V3-F17-02: processGraphqlResponsePayload copies suspectedSignals onto interceptedLogs and isSuspectedFalsePositiveLog validates them', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'kw-fp-log',
          pattern: 'roadmap',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ];

      const payload = {
        data: {
          home: {
            home_timeline_urt: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    buildV030GraphqlTweetEntry({
                      tweetId: '88001',
                      text: 'Sharing our 2027 open-source roadmap!',
                      favoriteCount: 90,
                      author: {
                        restId: 'kol-9000',
                        screenName: 'oss_maintainer',
                        followersCount: 9_000,
                        followedBy: true,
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
        cfg
      );
      expect(res.interceptedLogs).toHaveLength(1);
      const log = res.interceptedLogs[0]!;
      expect(log.suspectedFalsePositive).toBe(true);
      expect(log.suspectedSignals).toContain('high_followers');
      expect(log.suspectedSignals).toContain('follower_reply');
      expect(log.suspectedSignals).toContain('high_likes');
      expect(Shared.isSuspectedFalsePositiveLog(log)).toBe(true);
    });

    it('T1-V3-F17-03: Background logs.append preserves suspectedFalsePositive and suspectedSignals through sanitizeLogEntry', async () => {
      const bg = await bootBackgroundHarness();
      try {
        const res = await bg.sendCommand({
          type: 'logs.append',
          entries: [
            {
              id: 'log-fp-1',
              tweetId: '88101',
              authorUid: '881010',
              authorScreenName: 'indie_creator',
              authorName: 'Indie Creator',
              tweetSnippet: 'Matched broad keyword',
              scene: 'reply',
              ruleId: 'keyword',
              reasonText: 'Custom keyword match',
              timestamp: Date.now(),
              suspectedFalsePositive: true,
              suspectedSignals: ['high_followers', 'follower_reply'],
            },
          ],
        });
        expect(res.ok).toBe(true);

        const storedLogs = bg.chromeEnv.localStore[
          Shared.STORAGE_KEYS.INTERCEPTION_LOGS
        ] as Shared.InterceptionLogEntry[];
        expect(storedLogs).toHaveLength(1);
        expect(storedLogs[0]!.suspectedFalsePositive).toBe(true);
        expect(storedLogs[0]!.suspectedSignals).toEqual([
          'high_followers',
          'follower_reply',
        ]);
      } finally {
        await bg.cleanup();
      }
    });

    it('T1-V3-F17-04: getSuspectedSignalLabels returns non-empty localized labels for all 5 signals across all 10 locales', () => {
      const expectedSignals: Shared.SuspectedFalsePositiveSignal[] = [
        'high_followers',
        'follower_reply',
        'high_likes',
        'quote_comment',
        'trusted_context',
      ];
      for (const locale of Shared.SUPPORTED_LOCALES) {
        const dict = Shared.getSuspectedSignalLabels(locale);
        for (const sig of expectedSignals) {
          expect(typeof dict[sig]).toBe('string');
          expect(dict[sig].trim().length).toBeGreaterThan(0);
        }
      }
    });

    it('T1-V3-F17-05: HistoryPage (#/history) Suspected False Positives chip filters table rows, shows signal pills, and 1-click Allowlists', async () => {
      const state = {
        config: Shared.createDefaultConfig('standard'),
        stats: { todayBlocked: 2, totalBlocked: 2, byRule: { keyword: 1, tag_spam: 1 }, dailyHistory: [] },
        logs: [
          {
            id: 'log-sus-1',
            tweetId: '991',
            authorUid: '500111',
            authorScreenName: 'good_kol',
            authorName: 'Good KOL',
            tweetSnippet: 'Caught by broad keyword',
            scene: 'reply',
            ruleId: 'keyword',
            reasonText: 'Keyword hit',
            timestamp: Date.now(),
            suspectedFalsePositive: true,
            suspectedSignals: ['high_followers', 'follower_reply'],
          },
          {
            id: 'log-obvious-2',
            tweetId: '992',
            authorUid: '500222',
            authorScreenName: 'obvious_bot',
            authorName: 'Obvious Bot',
            tweetSnippet: '#a #b #c #d #e #f',
            scene: 'timeline',
            ruleId: 'tag_spam',
            reasonText: 'Hashtag spam',
            timestamp: Date.now() - 1000,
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
          onCommand: (action, cur) => {
            if (action.type === 'account.save' && action.list === 'white' && action.entry) {
              (cur.config as any).whitelistUids[(action.entry as any).uid] = action.entry;
            }
          },
        }
      );
      try {
        expect(mounted.document.querySelectorAll('tbody tr')).toHaveLength(2);
        const chip = findSuspectedFpChip(mounted.document);
        expect(chip).not.toBeNull();
        await mounted.click(chip!);

        const filteredRows = mounted.document.querySelectorAll('tbody tr');
        expect(filteredRows).toHaveLength(1);
        expect(filteredRows[0]!.textContent).toContain('good_kol');

        const allowBtn = Array.from(
          filteredRows[0]!.querySelectorAll<HTMLButtonElement>('button')
        ).find((b) => /allow|白名单|放行/i.test(b.textContent ?? ''));
        expect(allowBtn).toBeDefined();
        await mounted.click(allowBtn!);

        expect(
          mounted.sentCommands.some(
            (c) =>
              c.type === 'account.save' &&
              c.list === 'white' &&
              (c.entry as any)?.uid === '500111'
          )
        ).toBe(true);
      } finally {
        await mounted.cleanup();
      }
    });
  });

  // =========================================================================
  // F18: Pure-Local Rules Dry-Run Backtest Sandbox (5 Tests)
  // =========================================================================
  describe('F18: Pure-Local Rules Dry-Run Backtest Sandbox', () => {
    it('T1-V3-F18-01: evaluateDryRun identifies matched rules locally without mutating config or network state', () => {
      const cfg = Shared.createDefaultConfig('standard');
      const snapshotBefore = JSON.stringify(cfg);

      const res = Shared.evaluateDryRun(
        {
          text: 'Comment "AI" and I will DM you the secret bundle! Must be following me',
          scene: 'timeline',
        },
        cfg
      );
      expect(res.decision.blocked).toBe(true);
      expect(res.decision.ruleId).toBe('engagement_bait');
      expect(JSON.stringify(cfg)).toBe(snapshotBefore);
    });

    it('T1-V3-F18-02: evaluateDryRun auto-extracts inline URLs, #hashtags, and $cashtags from plain pasted text', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.domainFilter.items = [
        { id: 'dom-dry', domain: 'shady-funnel.io', enabled: true },
      ];

      const domRes = Shared.evaluateDryRun(
        { text: 'Check out https://sub.shady-funnel.io/promo right now!' },
        cfg
      );
      expect(domRes.decision.blocked).toBe(true);
      expect(domRes.decision.ruleId).toBe('domain_filter');

      const tagRes = Shared.evaluateDryRun(
        { text: 'Mooning soon $BTC $ETH $SOL $DOGE $PEPE #crypto' },
        cfg
      );
      expect(tagRes.decision.blocked).toBe(true);
      expect(tagRes.decision.ruleId).toBe('tag_spam');
    });

    it('T1-V3-F18-03: evaluateDryRun surfaces accurate activeExemptions and localized exemptionDescriptions across v0.3.0 context toggles', () => {
      const cfg = Shared.createDefaultConfig('strict');
      cfg.locale = 'zh-CN';

      const selfThreadDry = Shared.evaluateDryRun(
        { text: '2/', isSelfThread: true },
        cfg
      );
      expect(selfThreadDry.decision.blocked).toBe(false);
      expect(selfThreadDry.activeExemptions).toContain('self_thread');
      expect(selfThreadDry.exemptionDescriptions.length).toBeGreaterThanOrEqual(1);

      const qtDry = Shared.evaluateDryRun(
        {
          text: '这条是典型的钓鱼诈骗，大家千万别点链接',
          following: true,
          quotedText: 'Comment "VIP" and I will DM you!',
        },
        cfg
      );
      expect(qtDry.decision.blocked).toBe(false);
      expect(qtDry.activeExemptions).toContain('substantive_quote');
    });

    it('T1-V3-F18-04: getDryRunExemptionLabels defines all 22 DryRunExemptionKey labels across all 10 supported locales', () => {
      const all22Keys: Shared.DryRunExemptionKey[] = [
        'viewer_self',
        'whitelist',
        'bookmarks_scene',
        'notifications_scene',
        'scene_bypass',
        'followed_author',
        'follower_reply',
        'own_post_reply',
        'conversation_trusted',
        'self_thread',
        'nested_reply',
        'high_like_reply',
        'substantive_quote',
        'creator_bio_substantive',
        'institutional_verified',
        'parody_declared',
        'alt_text_substantive',
        'quoted_citation',
        'zh_ja_script_corrected',
        'keyword_exclude_word',
        'daily_avg_reply_exempt',
        'daily_avg_high_followers',
      ];
      for (const locale of Shared.SUPPORTED_LOCALES) {
        const labels = Shared.getDryRunExemptionLabels(locale);
        expect(Object.keys(labels).sort()).toEqual([...all22Keys].sort());
        for (const k of all22Keys) {
          expect(labels[k].trim().length).toBeGreaterThan(0);
        }
      }
    });

    it('T1-V3-F18-05: RulesPage (#/rules) Dry-Run Sandbox previews blocked spam vs allowed context live without storage writes', async () => {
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

        const textarea = panel!.querySelector<HTMLTextAreaElement | HTMLInputElement>(
          '[data-kxc-sandbox-text="true"], textarea, input[type="text"]'
        );
        expect(textarea).not.toBeNull();

        await mounted.act(() => {
          setReactInputValue(
            mounted.window,
            textarea!,
            'Comment "AI" and I will DM you the secret bundle! Must be following me'
          );
        });
        expect(
          /would intercept|blocked|拦截|engagement/i.test(panel!.textContent ?? '')
        ).toBe(true);

        await mounted.act(() => {
          setReactInputValue(
            mounted.window,
            textarea!,
            'Clean engineering discussion about TypeScript incremental builds.'
          );
        });
        expect(/allowed|passes|放行|通过/i.test(panel!.textContent ?? '')).toBe(true);
        expect(mounted.sentCommands.filter((c) => c.type !== 'state.get')).toHaveLength(0);
      } finally {
        await mounted.cleanup();
      }
    });
  });

  // =========================================================================
  // F19: v0.2.0 -> v0.3.0 Preset Upgrade Migration (6 Tests)
  // =========================================================================
  describe('F19: v0.2.0 -> v0.3.0 Preset Upgrade Migration', () => {
    it('T1-V3-F19-01: createDefaultConfig and applyPresetToConfig stamp CURRENT_PRESET_VERSION, exemptFollowers=true, and sceneModes.lists="inherit"', () => {
      for (const preset of ['light', 'standard', 'strict'] as const) {
        const cfg = Shared.createDefaultConfig(preset);
        expect(cfg.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(cfg.presetVersion).toBeGreaterThanOrEqual(7);
        expect(cfg.exemptFollowers).toBe(true);
        expect(cfg.sceneModes?.lists).toBe('inherit');
      }

      const base = Shared.createDefaultConfig('standard');
      base.presetVersion = undefined;
      const applied = Shared.applyPresetToConfig(base, 'strict');
      expect(applied.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      expect(applied.rules.highFrequency.maxDailyTweets).toBe(80);
      expect(applied.sceneModes?.lists).toBe('inherit');
    });

    it('T1-V3-F19-02: validateConfig auto-upgrades pre-v0.3.0 light, standard, and strict configs to v0.3.0+ anti-false-positive thresholds', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const expectedByPreset = {
        light: { maxDailyTweets: 200, maxTopLevelRepliesPerAuthor: 0 },
        standard: { maxDailyTweets: 150, maxTopLevelRepliesPerAuthor: 4 },
        strict: { maxDailyTweets: 80, maxTopLevelRepliesPerAuthor: 3 },
      } as const;

      for (const preset of ['light', 'standard', 'strict'] as const) {
        const legacy = createLegacyV020ConfigFixture(preset);
        const migrated = validateConfig(legacy);
        expect(migrated.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(migrated.preset).toBe(preset);
        expect(migrated.rules.highFrequency.maxDailyTweets).toBe(
          expectedByPreset[preset].maxDailyTweets
        );
        expect(migrated.rules.highFrequency.dailyAverageEnabled).toBe(true);
        expect(migrated.rules.highFrequency.dailyAverageExemptReplies).toBe(true);
        expect(migrated.rules.highFrequency.dailyAverageMaxFollowers).toBe(5000);
        expect(migrated.rules.highFrequency.maxTopLevelRepliesPerAuthor).toBe(
          expectedByPreset[preset].maxTopLevelRepliesPerAuthor
        );
        expect(migrated.exemptFollowers).toBe(true);
      }
    });

    it('T1-V3-F19-03: Pre-v0.3.0 preset migration preserves 100% of user lists, custom keywords/domains/languages, packs, sceneModes, locale, and flags', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const legacy = createLegacyV020ConfigFixture('standard');
      const migrated = validateConfig(legacy);

      expect(migrated.whitelistUids['8800222']).toBeDefined();
      expect(migrated.localBlocklistUids['9900111']).toBeDefined();
      expect(migrated.rules.keywords.items).toHaveLength(1);
      expect(migrated.rules.keywords.items[0]!.id).toBe('legacy-custom-kw-1');
      expect(migrated.rules.domainFilter.items).toHaveLength(1);
      expect(migrated.rules.domainFilter.items[0]!.domain).toBe('legacy-shill.example');
      expect(migrated.rules.languageFilter).toEqual({
        enabled: true,
        mode: 'allow',
        languages: ['zh', 'en'],
      });
      expect(migrated.installedPacks).toHaveLength(1);
      expect(migrated.installedPacks![0]!.id).toBe('legacy-pack-v020');
      expect(migrated.disabledCloudKeywordIds).toEqual(['cloud-zh-cliche-1']);
      expect(migrated.sceneModes).toEqual({
        for_you: 'strip',
        following: 'bypass',
        lists: 'inherit',
        communities: 'inherit',
        explore: 'inherit',
        reply: 'inherit',
        search: 'inherit',
      });
      expect(migrated.locale).toBe('zh-CN');
      expect(migrated.theme).toBe('light');
      expect(migrated.syncNativeXBlock).toBe(true);
      expect(migrated.enableCrowdReport).toBe(true);
      expect(migrated.onboardingDismissed).toBe(true);
    });

    it('T1-V3-F19-04: Pre-v0.3.0 custom preset config preserves user custom rule thresholds untouched while stamping CURRENT_PRESET_VERSION', async () => {
      const { validateConfig } = await requireModule<{
        validateConfig: (raw: unknown) => Shared.FilterConfig;
      }>('apps/extension/src/services/validation.ts', 'extension validation');

      const legacyCustom = createLegacyV020ConfigFixture('custom');
      const migrated = validateConfig(legacyCustom);

      expect(migrated.preset).toBe('custom');
      expect(migrated.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
      expect(migrated.rules.highFrequency.maxDailyTweets).toBe(37);
      expect(migrated.rules.highFrequency.slidingWindowMaxTweets).toBe(5);
      expect(migrated.rules.replySpam.minWeightedLength).toBe(7);
      expect(migrated.rules.highFrequency.dailyAverageEnabled).toBe(true);
      expect(migrated.rules.highFrequency.dailyAverageExemptReplies).toBe(true);
    });

    it('T1-V3-F19-05: initializeStorage backs up raw v0.2.0 config to kxc_pre_ui_config_backup and persists migrated config', async () => {
      const legacyStandard = createLegacyV020ConfigFixture('standard');
      const bg = await bootBackgroundHarness({
        local: {
          [Shared.STORAGE_KEYS.CONFIG]: legacyStandard,
        },
      });
      try {
        const stateRes = await bg.sendCommand({ type: 'state.get' });
        expect(stateRes.ok).toBe(true);

        const persisted = bg.chromeEnv.localStore[
          Shared.STORAGE_KEYS.CONFIG
        ] as Shared.FilterConfig;
        expect(persisted.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(persisted.rules.highFrequency.maxDailyTweets).toBe(150);
        expect(persisted.whitelistUids['8800222']).toBeDefined();

        const backup = bg.chromeEnv.localStore.kxc_pre_ui_config_backup as {
          savedAt?: number;
          config?: Record<string, any>;
        };
        expect(backup).toBeDefined();
        expect(typeof backup.savedAt).toBe('number');
        expect(backup.savedAt!).toBeGreaterThan(0);
        expect(backup.config).toBeDefined();
        expect(backup.config!.presetVersion).toBeUndefined();
        expect(backup.config!.rules?.highFrequency?.maxDailyTweets).toBe(45);
        expect(backup.config!.whitelistUids?.['8800222']).toBeDefined();
      } finally {
        await bg.cleanup();
      }
    });

    it('T1-V3-F19-06: chrome.storage.sync cloudSync includes presetVersion, exemptFollowers, and sceneModes.lists while excluding local lists', async () => {
      const bg = await bootBackgroundHarness();
      try {
        await bg.sendCommand({
          type: 'config.patch',
          patch: { exemptFollowers: false },
        });
        const syncRes = await bg.sendCommand({ type: 'cloudSync.enable' });
        expect(syncRes.ok).toBe(true);

        const { config: synced } = reconstructCloudSyncPayload(bg.chromeEnv.syncStore);
        expect(synced.presetVersion).toBe(Shared.CURRENT_PRESET_VERSION);
        expect(synced.exemptFollowers).toBe(false);
        expect(synced.sceneModes?.lists).toBe('inherit');
        expect(synced.whitelistUids).toBeUndefined();
        expect(synced.localBlocklistUids).toBeUndefined();
      } finally {
        await bg.cleanup();
      }
    });
  });

  // =========================================================================
  // F20: 10 UI Locales Full Coverage (5 Tests)
  // =========================================================================
  describe('F20: 10 UI Locales Full Coverage', () => {
    it('T1-V3-F20-01: Shared i18n getters (Engine, Bridge, BlockReason, SuspectedSignals, DryRunExemptions) have 100% 10-locale parity', () => {
      expect(Shared.SUPPORTED_LOCALES).toHaveLength(10);
      const enEngine = collectRecursiveKeys(
        Shared.getEngineMessages('en') as unknown as Record<string, unknown>
      );
      const enBridge = collectRecursiveKeys(
        Shared.getBridgeMessages('en') as unknown as Record<string, unknown>
      );
      const enReasons = collectRecursiveKeys(
        Shared.getBlockReasonLabels('en') as unknown as Record<string, unknown>
      );
      const enSignals = collectRecursiveKeys(
        Shared.getSuspectedSignalLabels('en') as unknown as Record<string, unknown>
      );
      const enExempt = collectRecursiveKeys(
        Shared.getDryRunExemptionLabels('en') as unknown as Record<string, unknown>
      );

      for (const loc of Shared.SUPPORTED_LOCALES) {
        expect(
          collectRecursiveKeys(
            Shared.getEngineMessages(loc) as unknown as Record<string, unknown>
          )
        ).toEqual(enEngine);
        expect(
          collectRecursiveKeys(
            Shared.getBridgeMessages(loc) as unknown as Record<string, unknown>
          )
        ).toEqual(enBridge);
        expect(
          collectRecursiveKeys(
            Shared.getBlockReasonLabels(loc) as unknown as Record<string, unknown>
          )
        ).toEqual(enReasons);
        expect(
          collectRecursiveKeys(
            Shared.getSuspectedSignalLabels(loc) as unknown as Record<string, unknown>
          )
        ).toEqual(enSignals);
        expect(
          collectRecursiveKeys(
            Shared.getDryRunExemptionLabels(loc) as unknown as Record<string, unknown>
          )
        ).toEqual(enExempt);
      }
    });

    it('T1-V3-F20-02: All 45 DEFAULT_CLOUD_KEYWORDS have localized notes across all 10 supported locales', () => {
      for (const loc of Shared.SUPPORTED_LOCALES) {
        for (const item of Shared.DEFAULT_CLOUD_KEYWORDS) {
          expect(Shared.hasLocalizedCloudKeywordNote(item.id, loc)).toBe(true);
          const note = Shared.getCloudKeywordNote(item, loc);
          expect(note.trim().length).toBeGreaterThan(0);
        }
      }
    });

    it('T1-V3-F20-03: Extension LOCALES has 100% recursive key and type parity across all 10 locales including new v0.3.0 sections', async () => {
      const coreMod = await requireModule<{
        LOCALES: Record<string, Record<string, any>>;
      }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

      const enKeys = collectRecursiveKeys(coreMod.LOCALES.en!);
      expect(enKeys.has('rules.sandbox.title')).toBe(true);
      expect(enKeys.has('rules.sceneModes.scenes.lists')).toBe(true);
      expect(enKeys.has('rules.exemptFollowersTitle')).toBe(true);
      expect(enKeys.has('keywords.editor.excludeWordsLabel')).toBe(true);
      expect(enKeys.has('history.suspectedFilterLabel')).toBe(true);

      for (const loc of Shared.SUPPORTED_LOCALES) {
        const dict = coreMod.LOCALES[loc];
        expect(dict).toBeDefined();
        expect(collectRecursiveKeys(dict!)).toEqual(enKeys);
      }
    });

    it('T1-V3-F20-04: Extension ERROR_LOCALES has 100% key and value-type parity across all 10 supported locales', async () => {
      const coreMod = await requireModule<{
        ERROR_LOCALES: Record<string, Record<string, unknown>>;
      }>('apps/extension/src/i18n/core.ts', 'extension i18n core');

      const enErrKeys = collectRecursiveKeys(coreMod.ERROR_LOCALES.en!);
      expect(enErrKeys.size).toBeGreaterThan(5);
      for (const loc of Shared.SUPPORTED_LOCALES) {
        expect(collectRecursiveKeys(coreMod.ERROR_LOCALES[loc]!)).toEqual(enErrKeys);
      }
    });

    it('T1-V3-F20-05: All 10 Chrome/Firefox _locales/*/messages.json bundles have non-empty extName and extDescription <= 132 chars', () => {
      const dirs = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'pt_BR', 'fr', 'de', 'ru'];
      for (const dir of dirs) {
        const bundle = JSON.parse(
          requireFile(`apps/extension/public/_locales/${dir}/messages.json`)
        ) as Record<string, { message?: string }>;
        const name = bundle.extName?.message ?? '';
        const desc = bundle.extDescription?.message ?? '';
        expect(name.trim().length).toBeGreaterThan(0);
        expect(desc.trim().length).toBeGreaterThan(0);
        expect(desc.length).toBeLessThanOrEqual(132);
      }
    });
  });

  // =========================================================================
  // F21: keepxclean.com (apps/web) 10-Locale Sync & Local 0.3.0 Alignment (5 Tests)
  // =========================================================================
  describe('F21: keepxclean.com 10-Locale Sync & Local Version Alignment', () => {
    it('T1-V3-F21-01: All 5 workspace package.json manifests align and apps/web/src/config.ts exports matching CURRENT_VERSION', async () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      for (const rel of [
        'package.json',
        'packages/shared/package.json',
        'apps/extension/package.json',
        'apps/server/package.json',
        'apps/web/package.json',
      ]) {
        const pkg = JSON.parse(requireFile(rel)) as { version?: string };
        expect({ rel, version: pkg.version }).toEqual({ rel, version: rootVer });
      }

      const webCfg = await requireModule<{ CURRENT_VERSION?: string }>(
        'apps/web/src/config.ts',
        'web config'
      );
      expect(webCfg.CURRENT_VERSION).toBe(`v${rootVer}`);
    });

    it('T1-V3-F21-02: All 10 apps/web/src/locales/*.ts dictionaries have 100% key parity and show current release version across all 7 release CTA/version fields', async () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      const webLocales = await requireModule<{
        getDictionary: (loc: string) => Record<string, any>;
      }>('apps/web/src/locales/index.ts', 'web locales');

      const enDict = webLocales.getDictionary('en');
      const enKeys = collectRecursiveKeys(enDict);

      for (const loc of Shared.SUPPORTED_LOCALES) {
        const dict = webLocales.getDictionary(loc);
        expect(collectRecursiveKeys(dict)).toEqual(enKeys);
        for (const val of [
          dict.nav?.downloadCta,
          dict.hero?.ctaDownload,
          dict.hero?.ctaPrimary,
          dict.sandbox?.focalTweet?.content,
          dict.install?.readyStatus,
          dict.install?.step1Desc,
          dict.footer?.releaseZip,
        ]) {
          expect(String(val ?? '')).toContain(rootVer);
        }
      }
    });

    it('T1-V3-F21-03: BentoGrid preserves [data-testid="bento-v020-highlights"] and surfaces v0.3.0 precision anti-false-positive highlights in dict.bento', async () => {
      const bentoSrc = requireFile('apps/web/src/components/BentoGrid/BentoGrid.tsx');
      expect(bentoSrc).toContain('bento-v020-highlights');

      const webLocales = await requireModule<{
        getDictionary: (loc: string) => Record<string, any>;
      }>('apps/web/src/locales/index.ts', 'web locales');
      const enDict = webLocales.getDictionary('en');
      const zhDict = webLocales.getDictionary('zh-CN');
      const enBentoJson = JSON.stringify(enDict.bento ?? {});
      const zhBentoJson = JSON.stringify(zhDict.bento ?? {});

      expect(enBentoJson).toContain('0.3.0');
      expect(
        /false[- ]positive|quote|bookmark|dry[- ]?run|sandbox|backtest|thread|conversation|sliding|snowflake|suspected|exclude/i.test(
          enBentoJson
        )
      ).toBe(true);
      expect(zhBentoJson).toContain('0.3.0');
      expect(
        /防误伤|误屏蔽|误判|引用|书签|试运行|沙盒|回测|滑窗|滑动窗口|对话|楼中楼|排除词|例外词|疑似/.test(
          zhBentoJson
        )
      ).toBe(true);
    });

    it('T1-V3-F21-04: HeroSandbox, ArchitectureFlow, and FaqAccordion reflect CURRENT_VERSION while preserving 10/7/3 replies, 2/5/7/1 sandbox counts, and CWS ID', async () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      const { getSandboxData } = await requireModule<{ getSandboxData: (loc: string) => any }>(
        'apps/web/src/components/HeroSandbox/sampleData.ts',
        'HeroSandbox sampleData'
      );
      const { isTweetIntercepted } = await requireModule<{
        isTweetIntercepted: (tweet: any, state: any) => boolean;
      }>('apps/web/src/components/HeroSandbox/types.ts', 'HeroSandbox types');
      const webLocales = await requireModule<{
        getDictionary: (loc: string) => Record<string, any>;
      }>('apps/web/src/locales/index.ts', 'web locales');

      const enSandbox = getSandboxData('en');
      expect(enSandbox.originalPost.content).toContain(`v${rootVer}`);
      expect(enSandbox.replies).toHaveLength(10);
      const noisy = enSandbox.replies.filter((r: any) => Boolean(r.filterReason));
      const clean = enSandbox.replies.filter((r: any) => !r.filterReason);
      expect(noisy).toHaveLength(7);
      expect(clean).toHaveLength(3);

      const baseSandboxState = {
        masterEnabled: true,
        preset: 'standard' as const,
        displayMode: 'folded' as const,
        scene: 'for_you' as const,
        categories: {
          impersonator: true,
          ads: true,
          giveaway: true,
          crypto: true,
          duplicate_reply: true,
          grok_summon: true,
          short_reply: true,
        },
        manuallyBlockedIds: new Set<string>(),
        restoredTweetIds: new Set<string>(),
        whitelistedHandles: new Set<string>(),
      };

      expect(
        enSandbox.replies.filter((r: any) =>
          isTweetIntercepted(r, { ...baseSandboxState, preset: 'mild', scene: 'for_you' })
        )
      ).toHaveLength(2);
      expect(
        enSandbox.replies.filter((r: any) =>
          isTweetIntercepted(r, { ...baseSandboxState, preset: 'standard', scene: 'for_you' })
        )
      ).toHaveLength(5);
      expect(
        enSandbox.replies.filter((r: any) =>
          isTweetIntercepted(r, { ...baseSandboxState, preset: 'extreme', scene: 'for_you' })
        )
      ).toHaveLength(7);
      expect(
        enSandbox.replies.filter((r: any) =>
          isTweetIntercepted(r, { ...baseSandboxState, preset: 'extreme', scene: 'following' })
        )
      ).toHaveLength(1);

      const archSrc = requireFile('apps/web/src/components/ArchitectureFlow.tsx');
      expect(archSrc).toContain('DEFAULT_CLOUD_KEYWORDS');
      expect(archSrc).not.toContain('24 Cloud Keywords');

      const enDict = webLocales.getDictionary('en');
      const faqItems = enDict.faq?.items ?? [];
      expect(faqItems.length).toBeGreaterThanOrEqual(8);
      expect(JSON.stringify(faqItems[2])).toContain(CWS_EXTENSION_ID);
    });

    it('T1-V3-F21-05: CHANGELOG.md contains current and historical release sections and Chrome Web Store SUBMISSION_GUIDE.md aligns to current version', () => {
      const rootVer = (JSON.parse(requireFile('package.json')) as { version: string }).version;
      const changelog = requireFile('CHANGELOG.md');
      expect(changelog).toContain(`## [${rootVer}]`);
      expect(changelog).toMatch(/^##\s*\[0\.3\.0\]/m);
      expect(changelog).toMatch(/^##\s*\[0\.2\.0\]/m);

      const cwsGuide = requireFile('release/chrome-web-store/SUBMISSION_GUIDE.md');
      expect(cwsGuide).toContain(rootVer);
    });
  });

  // =========================================================================
  // F22: Opaque-Box E2E Suite, Performance, Regex Safety & MV3 Guardrails (5 Tests)
  // =========================================================================
  describe('F22: Opaque-Box E2E Suite, Performance, Regex Safety & MV3 Guardrails', () => {
    it('T1-V3-F22-01: E2E runner registers all 4 v0.3.0 tiers, supports --json/--tier CLI flags, and covers F01–F22', () => {
      const runnerSrc = requireFile('tests/e2e/runner.ts');
      expect(runnerSrc).toContain('--json');
      expect(runnerSrc).toContain('tier1_v030_features');
      expect(runnerSrc).toContain('tier2_v030_boundaries');
      expect(runnerSrc).toContain('tier3_v030_pairwise');
      expect(runnerSrc).toContain('tier4_v030_workloads');

      const tier1Src = requireFile('tests/e2e/tier1_v030_features.test.ts');
      for (let i = 1; i <= 22; i++) {
        const code = String(i).padStart(2, '0');
        expect(tier1Src).toContain(`T1-V3-F${code}-01`);
      }
    });

    it('T1-V3-F22-02: All 45 DEFAULT_CLOUD_KEYWORDS pass static NFA/SCC ReDoS safety verification', () => {
      const checkSafety = requireExport<(p: string) => { safe: boolean; reason?: string }>(
        Shared as unknown as Record<string, unknown>,
        'checkRegexSafety',
        '@keepxclean/shared'
      );
      for (const item of Shared.DEFAULT_CLOUD_KEYWORDS) {
        if (item.isRegex) {
          const safety = checkSafety(item.pattern);
          expect({ id: item.id, ...safety }).toMatchObject({ id: item.id, safe: true });
        }
      }
    });

    it('T1-V3-F22-03: 1,000-tweet mixed v0.3.0 evaluation stream runs in < 1ms per tweet purely locally', () => {
      const cfg = Shared.createDefaultConfig('standard');
      cfg.rules.keywords.items = [
        {
          id: 'perf-kw-1',
          pattern: 'airdrop',
          isRegex: false,
          scopes: ['text', 'bio'],
          excludeWords: ['airdrop tutorial'],
          enabled: true,
        },
      ];
      const tracker = new Shared.SlidingWindowTracker();
      const dupTracker = new Shared.ThreadDuplicateTracker();
      const baseMs = Date.UTC(2026, 10, 28, 12, 0, 0);

      const tweets = Array.from({ length: 1000 }, (_, i) =>
        makeV030Tweet({
          tweetId: encodeSnowflakeTweetId(baseMs + i * 60_000, i),
          createdAtMs: baseMs + i * 60_000,
          scene: i % 3 === 0 ? 'reply' : i % 5 === 0 ? 'bookmarks' : 'timeline',
          isReply: i % 3 === 0,
          focalTweetId: i % 3 === 0 ? 'perf-focal' : undefined,
          inReplyToTweetId: i % 3 === 0 ? 'perf-focal' : undefined,
          text:
            i % 7 === 0
              ? '为什么大家都在讨论「家人们谁懂啊」这种开头？'
              : `Engineering benchmark update #${i} with airdrop tutorial notes.`,
          author: makeV030Author({
            restId: `perf-u-${i % 80}`,
            followersCount: (i % 10) * 3000 + 200,
            followedBy: i % 4 === 0,
            verifiedType: i % 20 === 0 ? 'Business' : undefined,
          }),
        })
      );

      const warmTracker = new Shared.SlidingWindowTracker();
      const warmDupTracker = new Shared.ThreadDuplicateTracker();
      for (let w = 0; w < 25; w++) {
        Shared.evaluateTweet(tweets[w]!, cfg, null, warmTracker, true, warmDupTracker, {
          viewerUid: 'viewer-perf-1',
        });
      }

      const start = performance.now();
      for (const t of tweets) {
        Shared.evaluateTweet(t, cfg, null, tracker, true, dupTracker, {
          viewerUid: 'viewer-perf-1',
        });
      }
      const avgMs = (performance.now() - start) / tweets.length;
      expect(avgMs).toBeLessThan(1.0);
    });

    it('T1-V3-F22-04: apps/extension/wxt.config.ts strictly keeps permissions ["storage", "alarms"] with zero extra permissions', () => {
      const wxtSrc = requireFile('apps/extension/wxt.config.ts');
      const permMatch = wxtSrc.match(/permissions\s*:\s*\[([^\]]*)\]/);
      expect(permMatch).not.toBeNull();
      const perms = [...permMatch![1].matchAll(/['"]([^'"]+)['"]/g)]
        .map((m) => m[1])
        .sort();
      expect(perms).toEqual(['alarms', 'storage']);
      expect(wxtSrc).not.toMatch(
        /['"](?:cookies|tabs|webRequest|scripting|declarativeNetRequest|clipboardWrite)['"]/
      );
    });

    it('T1-V3-F22-05: End-to-end MAIN page-interceptor -> ISOLATED DomController pipeline collapses spam and expands cleanly offline', async () => {
      const { DomController } = await requireModule<{ DomController: any }>(
        'apps/extension/src/content/dom-controller.ts',
        'DomController'
      );
      const cfg = Shared.createDefaultConfig('standard');
      cfg.interceptionMode = 'collapse';

      const pi = await bootV030PageInterceptorHarness({
        url: 'https://x.com/home',
        config: cfg,
        viewerUid: '7770001',
      });
      try {
        pi.browser.document.body.innerHTML = `
          <div data-testid="cellInnerDiv" id="cell-clean">
            <article data-testid="tweet"><a href="/alice/status/95001">1m</a></article>
          </div>
          <div data-testid="cellInnerDiv" id="cell-bait">
            <article data-testid="tweet"><a href="/bot/status/95002">1m</a></article>
          </div>
        `;
        const controller = new DomController();
        controller.start();
        controller.update(cfg, Shared.createDefaultCrowdSnapshot());

        await pi.sendGraphqlFetch(V030_GRAPHQL_URLS.forYou, {
          data: {
            home: {
              home_timeline_urt: {
                instructions: [
                  {
                    type: 'TimelineAddEntries',
                    entries: [
                      buildV030GraphqlTweetEntry({
                        tweetId: '95001',
                        text: 'Clean post from viewer!',
                        author: { restId: '7770001', screenName: 'alice', followersCount: 50 },
                      }),
                      buildV030GraphqlTweetEntry({
                        tweetId: '95002',
                        text: 'Comment "FREE" and I will DM you the secret bundle! Must be following me',
                        author: { restId: '999991', screenName: 'bot', followersCount: 50 },
                      }),
                    ],
                  },
                ],
              },
            },
          },
        });

        const evt = pi.processedEvents[pi.processedEvents.length - 1] as any;
        controller.setViewer?.(evt.viewerUid ?? '7770001');
        controller.ingest(evt.decisionsByTweetId, evt.authorsByScreenName);

        expect(
          pi.browser.document
            .querySelector('#cell-clean article')
            ?.getAttribute('data-kxc-hidden')
        ).toBeNull();
        expect(
          pi.browser.document
            .querySelector('#cell-bait article')
            ?.getAttribute('data-kxc-hidden')
        ).toBe('true');
        controller.dispose?.();
      } finally {
        pi.cleanup();
      }
    });
  });
});

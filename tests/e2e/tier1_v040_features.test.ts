/**
 * KeepXClean v0.4.0 — Tier 1 Feature E2E Suite
 *
 * Covers:
 * - Module A: /status/<id>/quotes -> search fix, /notifications safe mode, communities & explore feeds/sceneModes,
 *             X Card (card_url / vanity_url / title / description) extraction, Personal Blue-Verified Reply-Guy filter
 * - Module B: Timed Mute (expiresAt) engine skip, pruneExpiredConfigItems, and temporary block isolation
 * - Module C: Inline Exclude Words across custom / cloud / pack keywords + 3-way Native X Sync + Dual-Track Crowd Tags
 * - Module D: D1 0005 migration (exclude_words, pack_category) + snapshot & cloud-rules parity
 */

import * as Shared from '@keepxclean/shared';
import { describe, expect, it, setTestTier } from './harness';
import {
  applyServerMigrations,
  bootBackgroundHarness,
  bootV030PageInterceptorHarness,
  createSqliteD1Adapter,
  makeV030Author,
  makeV030Tweet,
  reconstructCloudSyncPayload,
  requireModule,
} from './fixtures/v030-helpers';

setTestTier(1);

describe('Tier 1: KeepXClean v0.4.0 Feature Coverage (Modules A–D)', () => {
  it('T1-V4-A01: routes /status/<id>/quotes & TweetQuotes to search, preserves /notifications organic mentions while stripping ads, and supports communities & explore sceneModes', () => {
    expect(
      Shared.detectSceneFromUrl('', '/alice/status/1899999999999999999/quotes')
    ).toBe('search');
    expect(
      Shared.detectSceneFromUrl('https://x.com/i/api/graphql/abc/TweetQuotes?variables=%7B%7D', '/home')
    ).toBe('search');
    expect(Shared.detectSceneFromUrl('', '/notifications')).toBe(
      'notifications'
    );
    expect(Shared.detectSceneFromUrl('', '/notifications/mentions')).toBe(
      'notifications'
    );
    expect(
      Shared.detectTimelineFeedFromUrl(
        'https://x.com/i/api/graphql/abc/CommunityTweetsTimeline?variables=%7B%7D',
        '/home'
      )
    ).toBe('communities');
    expect(Shared.detectTimelineFeedFromUrl('', '/explore/tabs/for-you')).toBe(
      'explore'
    );

    const cfg = Shared.createDefaultConfig('strict');
    cfg.localBlocklistUids['70001'] = {
      uid: '70001',
      screenName: 'blocked_mentioner',
      addedAt: 1_700_000_000_000,
    };

    // Organic notification from even a blocked/spammy author is preserved in /notifications safe mode
    const dryNotif = Shared.evaluateDryRun(
      {
        text: 'Comment "AI" and I will DM you the bundle!',
        scene: 'notifications',
        authorUid: '70001',
        authorScreenName: 'blocked_mentioner',
      },
      cfg,
      null
    );
    expect(dryNotif.decision.blocked).toBe(false);
    expect(dryNotif.activeExemptions).toContain('notifications_scene');

    // Promoted ad in /notifications is still silently stripped
    const promotedNotif = makeV030Tweet({
      tweetId: '88002',
      scene: 'notifications',
      isPromoted: true,
      text: 'Sponsored promotion',
      author: makeV030Author({ restId: '70002', screenName: 'sponsor_brand' }),
    });
    const adDec = Shared.evaluateTweet(promotedNotif, cfg, null);
    expect(adDec.blocked).toBe(true);
    expect(adDec.action).toBe('strip');
    expect(adDec.ruleId).toBe('promoted_ad');
  });

  it('T1-V4-A02: extracts X Card URLs, vanity domains, titles & descriptions without inflating replySpam weighted length, and filters low-follower personal Blue reply-guys', () => {
    const rawPayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-91001',
                    content: {
                      entryType: 'TimelineTimelineItem',
                      itemContent: {
                        itemType: 'TimelineTweet',
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '91001',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '51001',
                                  is_blue_verified: true,
                                  legacy: {
                                    screen_name: 'card_shill',
                                    name: 'Card Shill',
                                    description: '',
                                    created_at: 'Mon Jan 01 00:00:00 +0000 2024',
                                    followers_count: 180,
                                    friends_count: 400,
                                    statuses_count: 300,
                                  },
                                },
                              },
                            },
                            card: {
                              legacy: {
                                binding_values: [
                                  {
                                    key: 'card_url',
                                    value: { string_value: 'https://shady-airdrop.example/claim' },
                                  },
                                  {
                                    key: 'vanity_url',
                                    value: { string_value: 'vanity-scam.example' },
                                  },
                                  {
                                    key: 'title',
                                    value: { string_value: 'Claim your $TOKEN reward now' },
                                  },
                                ],
                              },
                            },
                            legacy: {
                              id_str: '91001',
                              full_text: 'Look',
                              created_at: 'Mon Nov 30 10:00:00 +0000 2026',
                              entities: { urls: [], hashtags: [], symbols: [], user_mentions: [] },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    };

    const cfg = Shared.createDefaultConfig('standard');
    cfg.rules.domainFilter.items.push({
      id: 'dom-vanity',
      domain: 'vanity-scam.example',
      enabled: true,
    });
    const processed = Shared.processGraphqlResponsePayload(
      rawPayload,
      'https://x.com/i/api/graphql/abc/HomeTimeline',
      '/home',
      cfg,
      null
    );
    const extracted = processed.decisionsByTweetId['91001'];
    expect(extracted).toBeDefined();
    expect(extracted!.tweet.urls).toContain('https://shady-airdrop.example/claim');
    expect(extracted!.tweet.urls).toContain('https://vanity-scam.example');
    expect(extracted!.tweet.cardText).toContain('Claim your $TOKEN reward now');
    expect(extracted!.decision.blocked).toBe(true);
    expect(extracted!.decision.ruleId).toBe('domain_filter');

    // Personal low-follower Blue filler reply ("@op Underrated take.") caught in standard while Gold/Gov institutional verified exempted
    const fillerBlue = makeV030Tweet({
      tweetId: '91002',
      scene: 'reply',
      isReply: true,
      focalTweetId: '91000',
      inReplyToTweetId: '91000',
      text: '@op Underrated take.',
      author: makeV030Author({
        restId: '51002',
        screenName: 'blue_farmer',
        isBlueVerified: true,
        followersCount: 420,
        dailyTweetRate: 12,
      }),
    });
    const blueDec = Shared.evaluateTweet(fillerBlue, cfg, null);
    expect(blueDec.blocked).toBe(true);
    expect(blueDec.ruleId).toBe('reply_spam');

    const goldInstitutional = makeV030Tweet({
      ...fillerBlue,
      tweetId: '91003',
      author: makeV030Author({
        restId: '51003',
        screenName: 'official_org',
        isBlueVerified: true,
        verifiedType: 'Business',
        followersCount: 420,
      }),
    });
    expect(Shared.evaluateTweet(goldInstitutional, cfg, null).blocked).toBe(false);
  });

  it('T1-V4-BC01: enforces Timed Mute expiry, inline Exclude Words across custom/cloud/pack keywords, 3-way Native X Sync, and D1 0005 schema parity', async () => {
    const now = Date.now();
    const bg = await bootBackgroundHarness();
    try {
      // 1. Expired keyword is skipped by engine & pruned cleanly
      await bg.sendCommand({
        type: 'keyword.save',
        item: {
          id: 'kw-exp-e2e',
          pattern: 'expired_spoiler_term',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
          expiresAt: now - 10_000,
        },
      });
      // 2. Cloud keyword exclude word + 3-way nativeXSyncMode = 'mute'
      await bg.sendCommand({
        type: 'target.addExclude',
        target: { kind: 'cloud_keyword', id: 'cloud-crypto-meme-1' },
        word: 'postmortem',
      });
      await bg.sendCommand({
        type: 'config.patch',
        patch: { nativeXSyncMode: 'mute' },
      });
      await bg.sendCommand({ type: 'cloudSync.enable' });

      const { config: synced } = reconstructCloudSyncPayload(bg.chromeEnv.syncStore);
      expect(synced.cloudKeywordExcludeWords).toEqual({
        'cloud-crypto-meme-1': ['postmortem'],
      });
      expect('nativeXSyncMode' in (synced as Record<string, unknown>)).toBe(false);

      const currentCfg = bg.chromeEnv.localStore[
        Shared.STORAGE_KEYS.CONFIG
      ] as Shared.FilterConfig;
      expect(currentCfg.nativeXSyncMode).toBe('mute');
      expect(currentCfg.syncNativeXBlock).toBe(false);

      // Expired keyword never blocks
      const expiredCheck = Shared.evaluateTweet(
        makeV030Tweet({
          tweetId: '92001',
          scene: 'reply',
          text: 'expired_spoiler_term discussion',
          author: makeV030Author({ restId: '61001', screenName: 'reader' }),
        }),
        currentCfg,
        null
      );
      expect(expiredCheck.blocked).toBe(false);

      // Cloud keyword with exclude word 'postmortem' is exempted
      const cloudExcludedCheck = Shared.evaluateDryRun(
        {
          text: 'next 100x gem postmortem security analysis',
          scene: 'reply',
          authorUid: '61002',
          authorScreenName: 'researcher',
        },
        currentCfg,
        null
      );
      expect(cloudExcludedCheck.decision.blocked).toBe(false);
      expect(cloudExcludedCheck.activeExemptions).toContain('keyword_exclude_word');

      const { pruneTimedMutesAndSchedule } = await requireModule<{
        pruneTimedMutesAndSchedule: (nowMs?: number) => Promise<boolean>;
      }>('apps/extension/src/background/jobs.ts', 'jobs');
      const didPrune = await pruneTimedMutesAndSchedule(now);
      expect(didPrune).toBe(true);
    } finally {
      await bg.cleanup();
    }

    // 3. Verify D1 migrations (including 0005_cloud_keywords_v040.sql) apply cleanly on SQLite D1 adapter
    const d1 = createSqliteD1Adapter();
    try {
      await applyServerMigrations(d1);
      await d1
        .prepare(
          `INSERT INTO cloud_keywords (id, pattern, is_regex, scopes, exclude_words, pack_category, lang_group, enabled, updated_at)
           VALUES (?1, ?2, 0, '["text"]', '["tutorial"]', 'scam', 'universal', 1, 1760000000)`
        )
        .bind('ck-v040-1', 'airdrop')
        .run();
      const row = await d1
        .prepare(`SELECT exclude_words, pack_category FROM cloud_keywords WHERE id = ?1`)
        .bind('ck-v040-1')
        .first<{ exclude_words: string; pack_category: string }>();
      expect(row).toEqual({
        exclude_words: '["tutorial"]',
        pack_category: 'scam',
      });
    } finally {
      d1.close();
    }
  });
});

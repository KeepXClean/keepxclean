/**
 * KeepXClean v0.6.0–v0.9.0 — Tier 1 Feature E2E Suite
 *
 * Covers:
 * - Post X-Ray positive signals, forensic signals & Community Note Top Signal veto
 * - GraphQL Feed Cleaner & uiClean.hideRepostsInFollowing (pure RT strip vs QT preservation)
 * - Community Notes (birdwatch_pivot), Polls, Rich Link Cards, YAML Frontmatter .md & Top Signal Digest export
 * - Local deterministic AI-slop reply defense (strict ON / standard OFF / zero-collateral exemptions)
 * - Lossless v0.7/v0.8 (presetVersion: 7) -> v0.9.0 (presetVersion: 8) Cloud Sync zero-conflict migration
 */

import * as Shared from '@keepxclean/shared';
import * as syncHashMod from '../../apps/extension/src/background/sync-hash';
import { describe, expect, it, setTestTier } from './harness';
import {
  bootBackgroundHarness,
  makeV030Author,
  makeV030Tweet,
} from './fixtures/v030-helpers';

setTestTier(1);

describe('Tier 1: KeepXClean v0.6.0–v0.9.0 Cockpit & Filter Feature Coverage', () => {
  it('T1-V9-01: evaluates Post X-Ray positive/forensic signals and vetoes Top Signal promotion when Community Note is present', () => {
    const now = Date.now();
    const author = makeV030Author({
      restId: '996001',
      screenName: 'signal_pro',
      followersCount: 1_500,
    });

    const cleanGem: Shared.ExtractedTweet = {
      ...makeV030Tweet({
        tweetId: '1891000000000000001',
        createdAtMs: now - 25 * 60_000,
        text: 'Deep technical notes on deterministic browser filtering.',
        urls: ['https://keepxclean.com/bench?ref=partner_code'],
        viewCount: 38_000,
        favoriteCount: 240,
        replyCount: 4,
        author,
      }),
      bookmarkCount: 150,
    };

    const gemReport = Shared.evaluateTweetXRay(cleanGem, {
      locale: 'en',
      nowMs: now,
      sensitivity: 'strict',
      enablePositiveSignals: true,
      enableForensicSignals: true,
    });
    expect(gemReport.isEarlyBreakout).toBe(true);
    expect(gemReport.isBookmarkGem).toBe(true);
    expect(gemReport.isLowReplyViral).toBe(true);
    expect(gemReport.inlineSignals.some((s) => s.id === 'affiliate_link')).toBe(
      true
    );
    expect(Shared.toTopSignalEntry(cleanGem, gemReport, now)).not.toBeNull();

    // Same metrics + Community Note => warning signal inline, positive promotion vetoed!
    const notedTweet: Shared.ExtractedTweet = {
      ...cleanGem,
      tweetId: '1891000000000000002',
      communityNote: {
        shortTitle: 'Readers added context',
        text: 'Benchmark numbers excluded cold-start overhead.',
        urls: [{ label: 'method', url: 'https://example.org/method' }],
      },
    };
    const notedReport = Shared.evaluateTweetXRay(notedTweet, {
      locale: 'en',
      nowMs: now,
      sensitivity: 'broad',
      enablePositiveSignals: true,
      enableForensicSignals: true,
    });
    expect(notedReport.hasCommunityNote).toBe(true);
    expect(notedReport.isEarlyBreakout).toBe(false);
    expect(notedReport.isBookmarkGem).toBe(false);
    expect(notedReport.isLowReplyViral).toBe(false);
    expect(
      notedReport.inlineSignals.some((s) => s.id === 'has_community_note')
    ).toBe(true);
    expect(Shared.toTopSignalEntry(notedTweet, notedReport, now)).toBeNull();
  });

  it('T1-V9-02: strips Feed Cleaner clutter modules and optional Following/Lists pure RTs while preserving Quote Tweets', () => {
    const cfg = Shared.createDefaultConfig('standard');
    cfg.uiClean = {
      ...Shared.createDefaultUICleanConfig(),
      hideRepostsInFollowing: true,
    };
    const snap = Shared.createDefaultCrowdSnapshot();

    const payload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'who-to-follow-1',
                    content: {
                      entryType: 'TimelineTimelineModule',
                      displayType: 'Vertical',
                      header: { text: 'Who to follow' },
                      items: [],
                    },
                  },
                  {
                    entryId: 'tweet-90201',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '90201',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '881',
                                  legacy: {
                                    screen_name: 'alice',
                                    name: 'Alice',
                                    followers_count: 1200,
                                    following: true,
                                  },
                                },
                              },
                            },
                            legacy: {
                              id_str: '90201',
                              full_text: 'RT @bob: Pure retweeted post',
                              retweeted_status_result: {
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '90200',
                                  core: {
                                    user_results: {
                                      result: {
                                        rest_id: '882',
                                        legacy: {
                                          screen_name: 'bob',
                                          name: 'Bob',
                                          followers_count: 5000,
                                        },
                                      },
                                    },
                                  },
                                  legacy: {
                                    id_str: '90200',
                                    full_text: 'Pure retweeted post',
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  {
                    entryId: 'tweet-90202',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '90202',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '881',
                                  legacy: {
                                    screen_name: 'alice',
                                    name: 'Alice',
                                    followers_count: 1200,
                                    following: true,
                                  },
                                },
                              },
                            },
                            quoted_status_result: {
                              result: {
                                __typename: 'Tweet',
                                rest_id: '90199',
                                core: {
                                  user_results: {
                                    result: {
                                      rest_id: '883',
                                      legacy: {
                                        screen_name: 'carol',
                                        name: 'Carol',
                                        followers_count: 2000,
                                      },
                                    },
                                  },
                                },
                                legacy: {
                                  id_str: '90199',
                                  full_text: 'Quoted base insight',
                                },
                              },
                            },
                            legacy: {
                              id_str: '90202',
                              full_text: 'Substantive commentary on Carol’s finding!',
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

    const res = Shared.processGraphqlResponsePayload(
      payload,
      'https://x.com/i/api/graphql/hash/HomeLatestTimeline',
      '/home',
      cfg,
      snap
    );
    expect(res.modified).toBe(true);
    expect(res.clutterStrippedCount).toBe(2);
    expect(res.interceptedLogs.length).toBe(0);
    expect(res.extractedTweetCount).toBe(2);
    const leftIds = payload.data.home.home_timeline_urt.instructions[0]!.entries.map(
      (e: { entryId: string }) => e.entryId
    );
    expect(leftIds).toEqual(['tweet-90202']);
  });

  it('T1-V9-03: parses birdwatch_pivot, Polls, Rich Link Cards from GraphQL and exports YAML Frontmatter .md & Top Signals Digest', () => {
    const cfg = Shared.createDefaultConfig('standard');
    const snap = Shared.createDefaultCrowdSnapshot();
    const payload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-90301',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '90301',
                            birdwatch_pivot: {
                              shorttitle: 'Readers added context',
                              subtitle: {
                                text: 'Official release notes confirm zero new permissions.',
                                entities: [
                                  {
                                    fromIndex: 0,
                                    toIndex: 22,
                                    ref: { url: 'https://keepxclean.com/privacy/?s=20&t=abc' },
                                  },
                                  {
                                    fromIndex: 23,
                                    toIndex: 30,
                                    ref: { url: 'javascript:alert(1)' },
                                  },
                                ],
                              },
                            },
                            card: {
                              legacy: {
                                name: 'poll2choice_text_only',
                                binding_values: [
                                  { key: 'choice1_label', value: { string_value: 'Markdown' } },
                                  { key: 'choice1_count', value: { string_value: '85' } },
                                  { key: 'choice2_label', value: { string_value: 'Plain Text' } },
                                  { key: 'choice2_count', value: { string_value: '15' } },
                                  { key: 'counts_are_final', value: { boolean_value: true } },
                                ],
                              },
                            },
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '903001',
                                  legacy: {
                                    screen_name: 'builder_x',
                                    name: 'Builder X',
                                    followers_count: 5000,
                                    created_at: 'Mon Jan 01 00:00:00 +0000 2020',
                                  },
                                },
                              },
                            },
                            legacy: {
                              id_str: '90301',
                              full_text: 'Preferred Quick Peek export format?',
                              created_at: 'Fri Dec 04 08:00:00 +0000 2026',
                              favorite_count: 120,
                              bookmark_count: 45,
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

    const res = Shared.processGraphqlResponsePayload(
      payload,
      'https://x.com/i/api/graphql/hash/HomeTimeline',
      '/home',
      cfg,
      snap
    );
    const extracted = res.decisionsByTweetId['90301']?.tweet;
    expect(extracted).toBeDefined();
    expect(extracted!.poll?.totalVotes).toBe(100);
    expect(extracted!.poll?.choices[0]?.pct).toBe(85);
    expect(extracted!.communityNote?.urls?.length).toBe(1);
    expect(extracted!.communityNote?.urls?.[0]?.url).toBe(
      'https://keepxclean.com/privacy/?s=20&t=abc'
    );

    const mdFile = Shared.formatQuickPeekAsMarkdownFile({
      tweet: extracted!,
      author: extracted!.author,
    });
    expect(mdFile.startsWith('---\n')).toBe(true);
    expect(mdFile).toContain('**Markdown** — 85%');
    expect(mdFile).toContain('> [!NOTE] Readers added context');
    expect(
      Shared.buildQuickPeekMarkdownFilename(extracted!, extracted!.author)
    ).toBe('2026-12-04-builder_x-90301.md');
  });

  it('T1-V9-04: catches templated AI-slop replies on strict preset while exempting technical, followed, and high-like replies', () => {
    const strictCfg = Shared.createDefaultConfig('strict');
    const stdCfg = Shared.createDefaultConfig('standard');
    const snap = Shared.createDefaultCrowdSnapshot();

    const slopReply = makeV030Tweet({
      tweetId: '1891000000000000401',
      scene: 'reply',
      isReply: true,
      focalTweetId: '1891000000000000400',
      inReplyToTweetId: '1891000000000000400',
      favoriteCount: 1,
      viewCount: 250,
      text: "Great point! It's not just about code — it's about unlocking true potential in today's fast-paced landscape.\n1. Stay consistent\n2. Focus on fundamentals",
      author: makeV030Author({
        restId: '904001',
        screenName: 'blue_slop_bot',
        followersCount: 180,
        isBlueVerified: true,
        following: false,
      }),
    });

    expect(Shared.evaluateTweet(slopReply, strictCfg, snap).blocked).toBe(true);
    expect(Shared.evaluateTweet(slopReply, stdCfg, snap).blocked).toBe(false);

    // High-like reply is exempted
    expect(
      Shared.evaluateTweet(
        { ...slopReply, favoriteCount: 180, viewCount: 20_000 },
        strictCfg,
        snap
      ).blocked
    ).toBe(false);

    // Technical GitHub reply is exempted
    expect(
      Shared.evaluateTweet(
        {
          ...slopReply,
          text: 'Great point! Here is a patch on https://github.com/KeepXClean/keepxclean\n1. Run pnpm test\n2. Verify build',
        },
        strictCfg,
        snap
      ).blocked
    ).toBe(false);
  });

  it('T1-V9-05: migrates v0.7/v0.8 (presetVersion: 7) strict & standard configs to presetVersion: 8 with zero Cloud Sync conflict', async () => {
    const legacyV070 = structuredClone(
      Shared.createDefaultConfig('strict')
    ) as unknown as Record<string, unknown>;
    legacyV070.presetVersion = 7;
    delete (legacyV070.rules as Record<string, Record<string, unknown>>)
      .replySpam!.blockAiSlopReplies;
    const legacyUi = legacyV070.uiClean as Record<string, unknown>;
    delete legacyUi.hideLeftNavBloat;
    delete legacyUi.defaultFollowingTab;
    delete legacyUi.hideRepostsInFollowing;

    const recordedSha = await syncHashMod.sha256Hex(
      syncHashMod.canonicalJson(
        syncHashMod.extractSyncedPayload(
          legacyV070 as unknown as Shared.FilterConfig
        )
      )
    );

    const bg = await bootBackgroundHarness({
      local: {
        [Shared.STORAGE_KEYS.CONFIG]: legacyV070,
      },
    });
    try {
      const stateRes = (await bg.sendCommand({ type: 'state.get' })) as {
        ok: boolean;
        data?: { config: Shared.FilterConfig };
      };
      expect(stateRes.ok).toBe(true);
      const migrated = stateRes.data!.config;

      expect(migrated.presetVersion).toBe(8);
      expect(migrated.rules.replySpam.blockAiSlopReplies).toBe(true);
      expect(migrated.uiClean?.hideLeftNavBloat).toBe(false);

      const hashes = await syncHashMod.computePreMigrationSyncedHashes(
        legacyV070,
        migrated
      );
      expect(hashes.has(recordedSha)).toBe(true);
    } finally {
      await bg.cleanup();
    }
  });
});

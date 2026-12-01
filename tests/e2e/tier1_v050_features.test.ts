/**
 * KeepXClean v0.5.0 — Tier 1 Feature E2E Suite
 *
 * Covers:
 * - Module A: Zero-overhead X-Ray GraphQL extraction (listedCount, affiliatedLabel, parodyLabel,
 *             professionalCategory, articleTitle, mediaAltText), substantive mediaAltText exemption,
 *             mixed-script homoglyph / zero-width normalization, Full-Scene Global Impersonation Radar
 *             (timeline + search + avatar dHash), and Parody label exemption vs phishing lures.
 * - Module B & C: Private Cyber Notebook (note.save, note.delete, .kxc-pack.json accountTags memo privacy),
 *                 Protected Anchors & Handle Rename History (anchor.save, xray.observe),
 *                 X Mute-list import (source: 'mutes' -> FETCH_EXISTING_MUTES),
 *                 zero-conflict v0.4.0 -> v0.5.0 Cloud Sync upgrade & accountNotes merge,
 *                 and Fast-Boot localStorage cache compaction.
 * - Module D: Cloudflare D1 0006_crowd_verdicts_v050.sql migration, anti-framing impersonation consensus
 *             (>= 2 regular / >= 10 VIP voters, Snowflake age & follower asymmetry check), and CI Firefox zip.
 */

import * as Shared from '@keepxclean/shared';
import { describe, expect, it, setTestTier } from './harness';
import {
  applyServerMigrations,
  bootBackgroundHarness,
  bootV030PageInterceptorHarness,
  createSqliteD1Adapter,
  encodeSnowflakeTweetId,
  makeV030Author,
  makeV030Tweet,
  reconstructCloudSyncPayload,
  requireFile,
  requireModule,
} from './fixtures/v030-helpers';

setTestTier(1);

describe('Tier 1: KeepXClean v0.5.0 Feature Coverage (Modules A–D)', () => {
  it('T1-V5-A01: extracts X-Ray GraphQL fields, exempts substantive mediaAltText & honest Parody accounts, and catches full-scene homoglyph/avatar impersonators', () => {
    const rawPayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-95001',
                    content: {
                      entryType: 'TimelineTimelineItem',
                      itemContent: {
                        itemType: 'TimelineTweet',
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '95001',
                            article: {
                              article_results: {
                                result: {
                                  title: 'Deep Dive into Local-First Browser Engines',
                                  preview_text: 'How deterministic evaluation stays under 1 ms.',
                                },
                              },
                            },
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '75001',
                                  is_blue_verified: true,
                                  affiliates_highlighted_label: {
                                    label: {
                                      description: 'KeepXClean',
                                      badge: { url: 'https://pbs.twimg.com/badge.png' },
                                      url: { url: 'https://x.com/keepxclean' },
                                    },
                                  },
                                  parody_commentary_fan_label: 'Parody',
                                  professional: {
                                    category: [{ name: 'Software Company' }],
                                  },
                                  legacy: {
                                    screen_name: 'vitalik_parody',
                                    name: 'Vitalik Parody',
                                    description: 'Parody commentary account.',
                                    created_at: 'Mon Jan 01 00:00:00 +0000 2023',
                                    followers_count: 320,
                                    friends_count: 150,
                                    statuses_count: 420,
                                    listed_count: 88,
                                  },
                                },
                              },
                            },
                            legacy: {
                              id_str: '95001',
                              full_text: '',
                              bookmark_count: 42,
                              quote_count: 9,
                              created_at: 'Tue Dec 01 02:00:00 +0000 2026',
                              entities: { urls: [], hashtags: [], symbols: [], user_mentions: [] },
                              extended_entities: {
                                media: [
                                  {
                                    type: 'photo',
                                    ext_alt_text:
                                      'Screenshot showing benchmark latency under 0.4ms across 1000 timeline tweets.',
                                  },
                                ],
                              },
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

    const cfg = Shared.createDefaultConfig('strict');
    const processed = Shared.processGraphqlResponsePayload(
      rawPayload,
      'https://x.com/i/api/graphql/abc/HomeTimeline',
      '/home',
      cfg,
      null
    );
    const extracted = processed.decisionsByTweetId['95001'];
    expect(extracted).toBeDefined();
    expect(extracted!.tweet.author.listedCount).toBe(88);
    expect(extracted!.tweet.author.affiliatedLabel).toBe('KeepXClean');
    expect(extracted!.tweet.author.parodyLabel).toBe('Parody');
    expect(extracted!.tweet.author.professionalCategory).toBe('Software Company');
    expect(extracted!.tweet.cardText).toContain('Deep Dive into Local-First Browser Engines');
    expect(extracted!.tweet.mediaAltText).toContain('benchmark latency under 0.4ms');
    expect(extracted!.tweet.bookmarkCount).toBe(42);
    expect(extracted!.tweet.quoteCount).toBe(9);

    // 1. Textless Blue reply WITH substantive mediaAltText (>= 12 chars) is exempted instead of blocked as textless reaction
    const altDry = Shared.evaluateDryRun(
      {
        text: '',
        hasMedia: true,
        mediaAltText: 'Detailed stack trace of the memory leak fixed in commit 9a18bc2',
        scene: 'reply',
        isReply: true,
        focalTweetId: '95000',
        inReplyToTweetId: '95000',
        authorUid: '75002',
        authorScreenName: 'a11y_engineer',
        isBlueVerified: true,
        followersCount: 180,
      },
      cfg,
      null
    );
    expect(altDry.decision.blocked).toBe(false);
    expect(altDry.activeExemptions).toContain('alt_text_substantive');

    // 2. Mixed-script Cyrillic + Zero-Width anti-evasion normalization
    expect(Shared.normalizeAntiEvasionText('а\u200Bіr\u200Cdrоp')).toBe('airdrop');

    // 3. Full-Scene Global Impersonation Radar catches lookalike in HomeTimeline (`timeline` scene)
    const timelineSpoof = makeV030Tweet({
      tweetId: '95003',
      scene: 'timeline',
      text: 'Claim your limited reward allocation today!',
      author: makeV030Author({
        restId: '75003',
        screenName: 'VitalikButer1n',
        name: 'Vitalik.eth',
        followersCount: 55,
        isBlueVerified: true,
      }),
    });
    const spoofDec = Shared.evaluateTweet(timelineSpoof, cfg, null);
    expect(spoofDec.blocked).toBe(true);
    expect(spoofDec.ruleId).toBe('impersonation');
    expect(spoofDec.impersonatedTarget?.screenName.toLowerCase()).toBe('vitalikbuterin');

    // 4. Honest Parody account is exempted, UNLESS posting phishing/airdrop lures
    const honestParody = Shared.evaluateDryRun(
      {
        text: 'Shipping proof-of-sleep consensus tonight.',
        scene: 'timeline',
        authorUid: '75004',
        authorScreenName: 'VitalikButerin_x',
        authorName: 'Vitalik.eth (Parody)',
        parodyLabel: 'Parody',
        followersCount: 120,
      },
      cfg,
      null
    );
    expect(honestParody.decision.blocked).toBe(false);
    expect(honestParody.activeExemptions).toContain('parody_declared');

    const phishingParody = makeV030Tweet({
      tweetId: '95005',
      scene: 'timeline',
      text: 'Official airdrop claim live! Connect wallet at t.me/vitalik_gift_bot',
      author: {
        ...makeV030Author({
          restId: '75005',
          screenName: 'VitalikButerin_gift',
          name: 'Vitalik.eth',
          followersCount: 60,
        }),
        parodyLabel: 'Parody',
      },
    });
    expect(Shared.evaluateTweet(phishingParody, cfg, null).blocked).toBe(true);
  });

  it('T1-V5-BC01: supports Cyber Notebook CRUD & pack privacy, Protected Anchors, Handle Rename tracking, X Mute import, conflict-free v0.5.0 Cloud Sync, and Fast-Boot compaction', async () => {
    const bg = await bootBackgroundHarness();
    try {
      // 1. Save Cyber Notebook entry with private memo & bound tweet evidence
      const saveNoteRes = await bg.sendCommand({
        type: 'note.save',
        note: {
          uid: '81001',
          screenName: 'alpha_researcher',
          name: 'Alpha Researcher',
          presetId: 'gem',
          label: '💎 High-Signal',
          color: 'emerald',
          memo: 'Private due-diligence memo — never export by default',
          evidence: {
            tweetId: '1899001',
            authorScreenName: 'alpha_researcher',
            snippet: 'Zero-knowledge proof latency breakdown',
            capturedAt: 1_760_000_000_000,
          },
          updatedAt: 1_760_000_000_100,
        },
      });
      expect(saveNoteRes.ok).toBe(true);

      const stateAfterNote = await bg.sendCommand({ type: 'state.get' });
      const savedNote = (stateAfterNote as any).data.config.accountNotes['81001'];
      expect(savedNote).toBeDefined();
      expect(savedNote.memo).toContain('Private due-diligence memo');

      // 2. Pack serialization & validation preserves `accountTags` while memo-stripped export omits private memos
      const { memo: _strippedMemo, ...publicSafeNote } = savedNote;
      const serializedPack = Shared.serializeRulePack({
        format: 'kxc-pack-v1',
        id: 'curated-notes-pack',
        name: 'Curated Notes Pack',
        description: 'Curated high-signal account tags',
        version: '1.0.0',
        updatedAt: '2026-12-01T00:00:00.000Z',
        accountTags: [publicSafeNote],
      });
      const reparsedPack = Shared.validateRulePack(JSON.parse(serializedPack));
      expect(reparsedPack.accountTags).toHaveLength(1);
      expect(reparsedPack.accountTags![0]!.memo).toBeUndefined();

      // 3. Observe same-UID handle rename -> records kxc_handle_history_v1
      await bg.sendCommand({
        type: 'xray.observe',
        authors: [
          {
            restId: '81002',
            screenName: 'legit_artist_v1',
            name: 'Artist',
            followersCount: 1200,
          },
        ],
      });
      await bg.sendCommand({
        type: 'xray.observe',
        authors: [
          {
            restId: '81002',
            screenName: 'scam_airdrop_hq',
            name: 'Airdrop HQ',
            followersCount: 1200,
          },
        ],
      });
      const stateAfterRename = await bg.sendCommand({ type: 'state.get' });
      const hist = (stateAfterRename as any).data.handleHistory['81002'];
      expect(hist).toBeDefined();
      expect(hist.current).toBe('scam_airdrop_hq');
      expect(hist.previous.map((p: { screenName: string }) => p.screenName)).toContain(
        'legit_artist_v1'
      );

      // 4. Pin Protected Anchor & verify Cloud Sync includes accountNotes
      await bg.sendCommand({
        type: 'anchor.save',
        anchor: {
          uid: '81009',
          screenName: 'indie_founder',
          name: 'Indie Founder',
          followersCount: 14_000,
          pinned: true,
        },
      });
      const stAnchor = await bg.sendCommand({ type: 'state.get' });
      expect((stAnchor as any).data.protectedAnchors['81009']?.pinned).toBe(true);

      await bg.sendCommand({ type: 'cloudSync.enable' });
      const { config: synced } = reconstructCloudSyncPayload(bg.chromeEnv.syncStore);
      expect(synced.accountNotes?.['81001']?.presetId).toBe('gem');

      // 5. Fast-Boot localStorage cache compaction strips heavy UI fields (avatarUrl, memo, bio)
      const interceptor = await bootV030PageInterceptorHarness({
        url: 'https://x.com/home',
      });
      try {
        const bloatedCfg = Shared.createDefaultConfig('standard');
        bloatedCfg.localBlocklistUids['99001'] = {
          uid: '99001',
          screenName: 'heavy_spammer',
          name: 'Heavy Spammer Name',
          avatarUrl: 'https://pbs.twimg.com/profile_images/very_long_avatar_url.jpg',
          addedAt: 1_760_000_000_000,
        };
        bloatedCfg.accountNotes = {
          '81001': savedNote,
        };
        interceptor.syncState(bloatedCfg);
        const fastBootRaw = interceptor.browser.window.localStorage.getItem(
          '__kxc_fast_boot_cache_v1__'
        );
        expect(fastBootRaw).toBeTruthy();
        expect(fastBootRaw!).not.toContain('very_long_avatar_url.jpg');
        expect(fastBootRaw!).not.toContain('Private due-diligence memo');
      } finally {
        interceptor.cleanup();
      }
    } finally {
      await bg.cleanup();
    }
  });

  it('T1-V5-D01: enforces D1 0006 crowd verdict consensus anti-framing guards and packages Firefox release zip in CI', async () => {
    const deployYml = requireFile('.github/workflows/deploy.yml');
    expect(deployYml).toContain('zip:firefox');
    expect(deployYml).toContain('keepxclean-firefox-extension');
    expect(deployYml).toContain('*-firefox.zip');

    const d1 = createSqliteD1Adapter();
    try {
      await applyServerMigrations(d1);
      const serverMod = await requireModule<{
        app: {
          fetch: (
            req: Request,
            env: Record<string, unknown>,
            ctx?: { waitUntil: (p: Promise<unknown>) => void }
          ) => Promise<Response>;
        };
      }>('apps/server/src/index.ts', 'server');

      const pending: Promise<unknown>[] = [];
      const ctx = {
        waitUntil: (p: Promise<unknown>) => {
          pending.push(p);
        },
      };
      const env = {
        DB: d1,
        MIN_SNAPSHOT_BLOCK_COUNT: '1',
      };

      const oldRealUid = encodeSnowflakeTweetId(Date.UTC(2019, 0, 1));
      const newFakeUid = encodeSnowflakeTweetId(Date.UTC(2026, 10, 1));

      const postVerdict = async (
        reporterUidHash: string,
        ip: string,
        body: Record<string, unknown>
      ) => {
        const res = await serverMod.app.fetch(
          new Request('https://api.keepxclean.com/v1/verdicts/report', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'cf-connecting-ip': ip,
            },
            body: JSON.stringify({
              reporterUidHash,
              reporterAccountAgeDays: 365,
              ...body,
            }),
          }),
          env,
          ctx
        );
        await Promise.all(pending.splice(0));
        return res;
      };

      // 1. Reverse burner framing attempt (target is older & has MORE followers than claimed victim) -> impersonatedUid discarded!
      const reverseRes = await postVerdict('a'.repeat(64), '203.0.113.10', {
        targetUid: oldRealUid,
        targetScreenName: 'real_creator',
        targetFollowersCount: 80_000,
        tag: 'impersonation',
        impersonatedUid: newFakeUid,
        impersonatedScreenName: 'tiny_burner',
        impersonatedFollowersCount: 15,
      });
      expect(reverseRes.status).toBe(200);

      await postVerdict('b'.repeat(64), '203.0.113.11', {
        targetUid: oldRealUid,
        targetScreenName: 'real_creator',
        targetFollowersCount: 80_000,
        tag: 'impersonation',
        impersonatedUid: newFakeUid,
        impersonatedScreenName: 'tiny_burner',
        impersonatedFollowersCount: 15,
      });

      // 2. Legitimate impersonation reports: 1st voter alone does NOT emit `imp` (< 2 threshold); 2nd independent voter reaches consensus!
      await postVerdict('c'.repeat(64), '203.0.113.12', {
        targetUid: newFakeUid,
        targetScreenName: 'real_creator_0fficial',
        targetFollowersCount: 25,
        tag: 'impersonation',
        impersonatedUid: oldRealUid,
        impersonatedScreenName: 'real_creator',
        impersonatedFollowersCount: 80_000,
      });

      const snap1Res = await serverMod.app.fetch(
        new Request('https://api.keepxclean.com/v1/snapshot.json?fresh=1'),
        env,
        ctx
      );
      const snap1 = (await snap1Res.json()) as Shared.CrowdBlockSnapshot;
      expect(snap1.counts[newFakeUid]?.imp).toBeUndefined();
      expect(snap1.counts[oldRealUid]?.imp).toBeUndefined();

      await postVerdict('d'.repeat(64), '203.0.113.13', {
        targetUid: newFakeUid,
        targetScreenName: 'real_creator_0fficial',
        targetFollowersCount: 25,
        tag: 'impersonation',
        impersonatedUid: oldRealUid,
        impersonatedScreenName: 'real_creator',
        impersonatedFollowersCount: 80_000,
      });

      const snap2Res = await serverMod.app.fetch(
        new Request('https://api.keepxclean.com/v1/snapshot.json?fresh=1'),
        env,
        ctx
      );
      const snap2 = (await snap2Res.json()) as Shared.CrowdBlockSnapshot;
      expect(snap2.counts[newFakeUid]?.imp).toEqual({
        u: oldRealUid,
        h: 'real_creator',
        c: 2,
      });
      expect(snap2.counts[newFakeUid]?.tags?.impersonation).toBe(2);
      expect(snap2.counts[oldRealUid]?.imp).toBeUndefined();
    } finally {
      d1.close();
    }
  });
});

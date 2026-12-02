import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PROTECTED_ANCHORS,
  BUILTIN_STARTER_PACKS,
  CURRENT_PRESET_VERSION,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  detectGlobalImpersonation,
  evaluateAuthorProfile,
  evaluateAuthorXRay,
  evaluateDryRun,
  evaluateTweet,
  getAccountNotePresetLabels,
  getBlockReasonLabels,
  getDryRunExemptionLabels,
  getXRayMessages,
  hammingDistance64Hex,
  inferObjectiveBlockTag,
  maybeUpsertProtectedAnchor,
  normalizeAntiEvasionText,
  processGraphqlResponsePayload,
  recordHandleObservation,
  serializeRulePack,
  skeletonizeHandle,
  SUPPORTED_LOCALES,
  validateRulePack,
  type ExtractedAuthor,
  type ExtractedTweet,
  type HandleHistoryRecord,
  type ProtectedAnchor,
} from '../src';

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '1850000000000000001',
    screenName: 'normal_user',
    name: 'Normal User',
    bio: '',
    bioUrls: [],
    createdAt: '2022-01-01T00:00:00.000Z',
    accountAgeDays: 800,
    statusesCount: 400,
    dailyTweetRate: 0.5,
    followersCount: 600,
    friendsCount: 300,
    followRatio: 0.5,
    mediaCount: 50,
    favouritesCount: 1200,
    isBlueVerified: false,
    following: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(
  overrides: Partial<ExtractedTweet> = {},
  authorOverrides: Partial<ExtractedAuthor> = {}
): ExtractedTweet {
  return {
    tweetId: '1890000000000000001',
    text: 'Genuine developer commentary on distributed systems.',
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 3,
    favoriteCount: 12,
    viewCount: 1000,
    scene: 'timeline',
    author: makeAuthor(authorOverrides),
    ...overrides,
  };
}

describe('Engine v5 (v0.5.0) — X-Ray Extraction, Anti-Evasion, Global Impersonation Radar & Account Tags', () => {
  it('strips zero-width evasion, folds confusable dots & mixed-script lookalikes while preserving pure Russian Cyrillic rules', () => {
    expect(CURRENT_PRESET_VERSION).toBeGreaterThanOrEqual(5);

    // Zero-width spaces/joiners stripped
    expect(normalizeAntiEvasionText('诚信互\u200B关\u200C必\uFEFF回')).toBe(
      '诚信互关必回'
    );
    // Mathematical bold & confusable dot leaders folded
    expect(normalizeAntiEvasionText('𝐨𝐧𝐥𝐲𝐟𝐚𝐧𝐬﹒com / t․me/+abc')).toBe(
      'onlyfans.com / t.me/+abc'
    );
    // Mixed-script Latin + Cyrillic 'а'/'о' folded to Latin
    expect(normalizeAntiEvasionText('Visit оnlyfаns.com now')).toBe(
      'Visit onlyfans.com now'
    );
    // Pure Russian Cyrillic words remain untouched so Russian cloud rules keep matching
    expect(normalizeAntiEvasionText('гарантированный доход без вложений')).toBe(
      'гарантированный доход без вложений'
    );

    const cfg = createDefaultConfig('standard');
    cfg.locale = 'ru';
    cfg.enabledCloudLangGroups = ['universal', 'zh', 'en', 'ru'];
    const snap = createDefaultCrowdSnapshot();

    // Evaded Chinese mutual-follow post caught
    const evadedZh = evaluateTweet(
      makeTweet({ text: '蓝标互\u200B关，有\u2060粉必回！' }),
      cfg,
      snap
    );
    expect(evadedZh.blocked).toBe(true);
    expect(evadedZh.ruleId).toBe('cloud_keyword');

    // Pure Russian scam post still caught by Russian cloud rule
    const ruScam = evaluateTweet(
      makeTweet({ text: 'Гарантированный доход без вложений, пиши в лс' }),
      cfg,
      snap
    );
    expect(ruScam.blocked).toBe(true);
    expect(ruScam.ruleId).toBe('cloud_keyword');
  });

  it('extracts X-Ray fields (listedCount, affiliatedLabel, parodyLabel, X Article, mediaAltText) and respects alt_text_substantive exemption', () => {
    const payload = {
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
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '95001',
                            article: {
                              article_results: {
                                result: {
                                  title: '诚信互关涨粉秘籍',
                                  preview_text: '有粉必回 100% 蓝标互助',
                                },
                              },
                            },
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '85001',
                                  affiliates_highlighted_label: {
                                    label: { description: 'Acme Corp' },
                                  },
                                  parody_commentary_fan_label: 'Commentary',
                                  professional: {
                                    category: [{ name: 'Software Engineer' }],
                                  },
                                  legacy: {
                                    screen_name: 'article_author',
                                    name: 'Article Author',
                                    description: 'Builder',
                                    created_at: 'Mon Jan 01 00:00:00 +0000 2018',
                                    followers_count: 1500,
                                    friends_count: 300,
                                    statuses_count: 900,
                                    listed_count: 142,
                                  },
                                },
                              },
                            },
                            counts: {
                              reply_count: 4,
                              favorite_count: 88,
                              bookmark_count: 31,
                              quote_count: 7,
                            },
                            legacy: {
                              id_str: '95001',
                              full_text: 'https://t.co/articlelink',
                              extended_entities: {
                                media: [
                                  {
                                    ext_alt_text:
                                      'Architecture diagram of Raft consensus state machine',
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

    const cfg = createDefaultConfig('standard');
    cfg.locale = 'zh-CN';
    const res = processGraphqlResponsePayload(
      payload,
      'https://x.com/i/api/graphql/abc/HomeTimeline',
      '/home',
      cfg,
      createDefaultCrowdSnapshot()
    );
    const entry = res.decisionsByTweetId['95001'];
    expect(entry).toBeDefined();
    expect(entry!.tweet.author.listedCount).toBe(142);
    expect(entry!.tweet.author.affiliatedLabel).toBe('Acme Corp');
    expect(entry!.tweet.author.parodyLabel).toBe('Commentary');
    expect(entry!.tweet.author.professionalCategory).toBe('Software Engineer');
    expect(entry!.tweet.bookmarkCount).toBe(31);
    expect(entry!.tweet.quoteCount).toBe(7);
    expect(entry!.tweet.mediaAltText).toContain('Architecture diagram of Raft');
    expect(entry!.tweet.cardText).toContain('诚信互关涨粉秘籍');
    expect(entry!.decision.blocked).toBe(true);
    expect(entry!.decision.ruleId).toBe('cloud_keyword');

    // Pure media reply with substantive accessibility alt-text is exempted in strict mode
    const strictCfg = createDefaultConfig('strict');
    const altExemptRes = evaluateDryRun(
      {
        text: '@op',
        scene: 'reply',
        hasMedia: true,
        mediaAltText:
          'Screenshot of Chrome DevTools flamegraph showing <0.4ms GraphQL parse time',
        followersCount: 150,
        isBlueVerified: true,
      },
      strictCfg,
      null
    );
    expect(altExemptRes.decision.blocked).toBe(false);
    expect(altExemptRes.activeExemptions).toContain('alt_text_substantive');

    // Hidden scam handle inside image alt-text is caught by keyword/cloud rules
    const altScamRes = evaluateDryRun(
      {
        text: '',
        scene: 'reply',
        hasMedia: true,
        mediaAltText: '联系客服提交工单恢复钱包 metamask support ticket',
        followersCount: 150,
      },
      strictCfg,
      createDefaultCrowdSnapshot()
    );
    expect(altScamRes.decision.blocked).toBe(true);
    expect(altScamRes.decision.ruleId).toBe('cloud_keyword');
  });

  it('detects full-scene impersonators across Timeline, Search, third-party Replies, avatar dHash & crowd consensus while respecting Parody exemptions', () => {
    expect(skeletonizeHandle('OpenAI')).toBe(skeletonizeHandle('OpenAl'));
    expect(skeletonizeHandle('VitalikButerin')).toBe(
      skeletonizeHandle('VitaIikButerin')
    );
    expect(skeletonizeHandle('coinbase')).toBe(skeletonizeHandle('c0inbase'));
    expect(skeletonizeHandle('elonmusk')).toBe(skeletonizeHandle('elonrnusk'));
    expect(BUILTIN_PROTECTED_ANCHORS.length).toBeGreaterThanOrEqual(10);

    const cfg = createDefaultConfig('standard');
    const snap = createDefaultCrowdSnapshot();

    // 1. Visual skeleton spoof @OpenAl in For You timeline (outside any focal reply thread!)
    const timelineClone = evaluateTweet(
      makeTweet(
        {
          scene: 'timeline',
          timelineFeed: 'for_you',
          text: 'Excited to announce our new API tier for builders.',
        },
        {
          restId: '999000111',
          screenName: 'OpenAl',
          name: 'OpenAI',
          followersCount: 42,
          accountAgeDays: 12,
        }
      ),
      cfg,
      snap
    );
    expect(timelineClone.blocked).toBe(true);
    expect(timelineClone.ruleId).toBe('impersonation');
    expect(timelineClone.impersonatedTarget?.screenName).toBe('OpenAI');
    expect(inferObjectiveBlockTag(timelineClone, snap, cfg)).toBe('impersonation');

    // 2. Fake @MetaMask_Support replying under a random user's thread (focalAuthor is NOT MetaMask!)
    const thirdPartyReplyClone = evaluateTweet(
      makeTweet(
        {
          scene: 'reply',
          isReply: true,
          focalTweetId: '777',
          focalAuthor: {
            restId: '123456',
            screenName: 'confused_alice',
            name: 'Alice',
            followersCount: 300,
          },
          text: '@confused_alice Please reach out to our help desk to restore access.',
        },
        {
          restId: '999000222',
          screenName: 'MetaMask_Desk',
          name: 'MetaMask Help',
          followersCount: 15,
          accountAgeDays: 5,
        }
      ),
      cfg,
      snap
    );
    expect(thirdPartyReplyClone.blocked).toBe(true);
    expect(thirdPartyReplyClone.ruleId).toBe('impersonation');
    expect(thirdPartyReplyClone.impersonatedTarget?.screenName).toBe('MetaMask');

    // 3. Dynamic Protected Anchor + 64-bit avatar dHash clone with random handle
    const anchors: ProtectedAnchor[] = [
      {
        uid: '5550001',
        screenName: 'karpathy',
        name: 'Andrej Karpathy',
        followersCount: 1_100_000,
        avatarDhash: 'f0e1d2c3b4a59687',
      },
    ];
    expect(hammingDistance64Hex('f0e1d2c3b4a59687', 'f0e1d2c3b4a59686')).toBe(1);

    const avatarClone = evaluateTweet(
      makeTweet(
        { scene: 'search', text: 'Interesting lecture notes on LLM tokenizers.' },
        {
          restId: '999000333',
          screenName: 'ak_notes_x92',
          name: 'Andrej Karpathy',
          followersCount: 28,
          avatarDhash: 'f0e1d2c3b4a59686',
        }
      ),
      cfg,
      snap,
      undefined,
      false,
      undefined,
      { protectedAnchors: anchors }
    );
    expect(avatarClone.blocked).toBe(true);
    expect(avatarClone.ruleId).toBe('impersonation');
    expect(avatarClone.impersonatedTarget?.signal).toBe('avatar_clone');
    expect(avatarClone.impersonatedTarget?.screenName).toBe('karpathy');

    // 4. Declared Parody account WITHOUT phishing lures is exempted; WITH phishing lure is still caught!
    const honestParody = evaluateDryRun(
      {
        text: 'We just trained GPT-99 on cat memes alone.',
        scene: 'timeline',
        authorUid: '999000444',
        authorScreenName: 'OpenAl',
        authorName: 'OpenAI (Parody)',
        followersCount: 300,
        parodyLabel: 'Parody',
      },
      cfg,
      snap
    );
    expect(honestParody.decision.blocked).toBe(false);
    expect(honestParody.activeExemptions).toContain('parody_declared');

    const phishingParody = evaluateDryRun(
      {
        text: 'DM me or join https://t.me/openai_claim to claim your token!',
        scene: 'timeline',
        authorUid: '999000445',
        authorScreenName: 'OpenAl',
        authorName: 'OpenAI (Parody)',
        followersCount: 30,
        parodyLabel: 'Parody',
      },
      cfg,
      snap
    );
    expect(phishingParody.decision.blocked).toBe(true);
    expect(phishingParody.decision.ruleId).toBe('impersonation');

    // 5. Crowd consensus impersonation (`counts[uid].imp`)
    snap.counts['999000555'] = {
      c: 4,
      t: 'impersonation',
      imp: { u: '295218901', h: 'VitalikButerin', c: 3 },
    };
    const crowdImp = detectGlobalImpersonation(
      makeAuthor({
        restId: '999000555',
        screenName: 'totally_unrelated_xyz',
        name: 'Builder',
        followersCount: 120,
      }),
      { crowdSnapshot: snap, crowdEnabled: true, minCrowdBlockCount: 3 }
    );
    expect(crowdImp?.source).toBe('crowd_consensus');
    expect(crowdImp?.screenName).toBe('VitalikButerin');

    const profileRes = evaluateAuthorProfile(
      makeAuthor({
        restId: '999000111',
        screenName: 'OpenAl',
        name: 'OpenAI',
        followersCount: 40,
      }),
      cfg,
      snap
    );
    expect(profileRes.primaryRuleId).toBe('impersonation');
    expect(profileRes.impersonatedTarget?.screenName).toBe('OpenAI');
  });

  it('tracks handle rename history, builds X-Ray reports, validates starter & accountTags packs, and covers all 10 locales', () => {
    const historyStore: Record<string, HandleHistoryRecord> = {};
    expect(
      recordHandleObservation(historyStore, '7001', 'AlphaBuilder', 1000).updated
    ).toBe(true);
    // Case-only change does NOT trigger rename warning
    expect(
      recordHandleObservation(historyStore, '7001', 'alphabuilder', 2000)
        .renamedFrom
    ).toBeUndefined();
    // Real handle swap records previous handle
    const swap = recordHandleObservation(
      historyStore,
      '7001',
       'SolanaRugShill',
      3000
    );
    expect(swap.renamedFrom).toBe('alphabuilder');
    expect(historyStore['7001']!.previous[0]!.screenName).toBe('alphabuilder');

    const anchorStore: Record<string, ProtectedAnchor> = {};
    expect(
      maybeUpsertProtectedAnchor(
        anchorStore,
        makeAuthor({
          restId: '8001',
          screenName: 'followed_dev',
          following: true,
          followersCount: 1200,
        })
      )
    ).toBe(true);
    expect(anchorStore['8001']?.screenName).toBe('followed_dev');

    const xray = evaluateAuthorXRay(
      makeAuthor({
        restId: '7001',
        screenName: 'SolanaRugShill',
        accountAgeDays: 4,
        listedCount: 88,
        isBlueVerified: true,
        affiliatedLabel: 'Example Labs',
      }),
      {
        locale: 'zh-CN',
        handleHistory: historyStore['7001'],
      }
    );
    expect(xray.previousHandles).toEqual(['alphabuilder']);
    expect(xray.badges.map((b) => b.id)).toEqual(
      expect.arrayContaining([
        'renamed_handle',
        'young_account',
        'high_listed',
        'blue_paid',
        'affiliated_org',
      ])
    );

    // Starter packs & accountTags pack round-trip validation
    for (const starter of BUILTIN_STARTER_PACKS) {
      const validated = validateRulePack(starter);
      expect(validated.id).toBe(starter.id);
    }

    const tagPackJson = serializeRulePack({
      format: 'kxc-pack-v1',
      id: 'ai-signal-list',
      name: 'AI High-Signal Researchers',
      description: 'Curated high-signal researchers with evidence links',
      version: '1.0.0',
      updatedAt: '2026-12-01T00:00:00Z',
      accountTags: [
        {
          uid: '123456789',
          screenName: 'researcher_one',
          name: 'Researcher One',
          presetId: 'gem',
          color: 'emerald',
          label: '💎 优质信源',
          memo: 'Great systems papers',
          evidence: {
            tweetId: '1890000000000000123',
            authorScreenName: 'researcher_one',
            snippet: 'Deep dive into KV cache quantization',
            capturedAt: 1764500000000,
          },
          updatedAt: 1764500000000,
        },
      ],
    });
    const parsedTagPack = validateRulePack(tagPackJson);
    expect(parsedTagPack.accountTags).toHaveLength(1);
    expect(parsedTagPack.accountTags![0]!.label).toBe('💎 优质信源');

    for (const loc of SUPPORTED_LOCALES) {
      const reasons = getBlockReasonLabels(loc);
      expect(reasons.impersonation.length).toBeGreaterThan(2);
      expect(reasons.ai_slop.length).toBeGreaterThan(2);
      expect(reasons.crypto_shill.length).toBeGreaterThan(2);
      const presets = getAccountNotePresetLabels(loc);
      expect(presets.gem.length).toBeGreaterThan(2);
      expect(presets.clown.length).toBeGreaterThan(2);
      const xm = getXRayMessages(loc);
      expect(xm.highListed(50).length).toBeGreaterThan(2);
      expect(xm.renamedFrom('old').length).toBeGreaterThan(2);
      expect(getDryRunExemptionLabels(loc).parody_declared.length).toBeGreaterThan(2);
      expect(getDryRunExemptionLabels(loc).alt_text_substantive.length).toBeGreaterThan(2);
    }
  });
});

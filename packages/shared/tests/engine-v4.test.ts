import { describe, expect, it } from 'vitest';
import {
  CURRENT_PRESET_VERSION,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  detectSceneFromUrl,
  detectTimelineFeedFromUrl,
  evaluateAuthorProfile,
  evaluateDryRun,
  evaluateTweet,
  getBridgeMessages,
  getDryRunExemptionLabels,
  getEngineMessages,
  inferObjectiveBlockTag,
  mergeCloudKeywords,
  processGraphqlResponsePayload,
  pruneExpiredConfigItems,
  resolveNativeXSyncMode,
  SUPPORTED_LOCALES,
  TIMED_MUTE_DURATIONS_MS,
  validateRulePack,
  type ExtractedAuthor,
  type ExtractedTweet,
} from '../src';

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '1750000000000000001',
    screenName: 'sample_user',
    name: 'Sample User',
    bio: '',
    bioUrls: [],
    createdAt: '2023-01-01T00:00:00.000Z',
    accountAgeDays: 400,
    statusesCount: 300,
    dailyTweetRate: 0.75,
    followersCount: 400,
    friendsCount: 200,
    followRatio: 0.5,
    mediaCount: 20,
    favouritesCount: 500,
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
    tweetId: '1860000000000000099',
    text: 'This is a normal substantive discussion post on X.',
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 2,
    favoriteCount: 5,
    viewCount: 500,
    scene: 'timeline',
    author: makeAuthor(authorOverrides),
    ...overrides,
  };
}

describe('Engine v4 (v0.4.0) — Scenes, Quotes Fix, Notifications Safe Mode & Card Extraction', () => {
  it('routes /status/<id>/quotes to search (not reply) and protects Notifications while stripping ads', () => {
    expect(CURRENT_PRESET_VERSION).toBeGreaterThanOrEqual(4);

    // /quotes must NOT be misclassified as reply
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/abc/SearchTimeline?variables=%7B%22rawQuery%22%3A%22quoted_tweet_id%3A12345%22%7D',
        '/alice/status/12345/quotes'
      )
    ).toBe('search');
    expect(detectSceneFromUrl('SSR_RELAY', '/alice/status/12345/quotes')).toBe(
      'search'
    );
    expect(
      detectSceneFromUrl('https://x.com/i/api/graphql/abc/TweetQuotes', '/home')
    ).toBe('search');
    // Actual status thread remains reply
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/abc/TweetDetail',
        '/alice/status/12345'
      )
    ).toBe('reply');

    // GraphQL Quote Tweet on /status/<id>/quotes is evaluated as timeline/search non-reply
    const cfg = createDefaultConfig('standard');
    const quotesPayload = {
      data: {
        search_by_raw_query: {
          search_timeline: {
            timeline: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    {
                      entryId: 'tweet-9001',
                      content: {
                        itemContent: {
                          tweet_results: {
                            result: {
                              rest_id: '9001',
                              core: {
                                user_results: {
                                  result: {
                                    rest_id: '2001',
                                    legacy: {
                                      screen_name: 'quoter',
                                      name: 'Quoter',
                                      followers_count: 150,
                                      statuses_count: 80,
                                    },
                                  },
                                },
                              },
                              legacy: {
                                full_text: '好文！',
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
      },
    };
    const processedQuotes = processGraphqlResponsePayload(
      quotesPayload,
      'https://x.com/i/api/graphql/abc/SearchTimeline',
      '/alice/status/12345/quotes',
      cfg
    );
    expect(processedQuotes.decisionsByTweetId['9001']?.tweet.scene).toBe(
      'search'
    );
    expect(processedQuotes.decisionsByTweetId['9001']?.tweet.isReply).toBe(
      false
    );
    expect(processedQuotes.decisionsByTweetId['9001']?.decision.blocked).toBe(
      false
    );

    // Notifications scene strips promoted ads only and preserves @mentions
    expect(
      detectSceneFromUrl(
        'https://x.com/i/api/graphql/abc/NotificationsTimeline',
        '/notifications'
      )
    ).toBe('notifications');
    expect(
      detectSceneFromUrl('SSR_RELAY', '/notifications/mentions')
    ).toBe('notifications');

    const shortMentionInNotifications = makeTweet(
      {
        scene: 'notifications',
        isReply: true,
        inReplyToTweetId: '777',
        text: '@me 顶！',
      },
      { followersCount: 10 }
    );
    expect(evaluateTweet(shortMentionInNotifications, cfg).blocked).toBe(false);

    const promotedInNotifications = makeTweet({
      scene: 'notifications',
      isPromoted: true,
      text: 'Sponsored notification ad',
    });
    const promoRes = evaluateTweet(promotedInNotifications, cfg);
    expect(promoRes.blocked).toBe(true);
    expect(promoRes.action).toBe('strip');
    expect(promoRes.ruleId).toBe('promoted_ad');

    const dryNotif = evaluateDryRun(
      { scene: 'notifications', text: '谢谢分享' },
      cfg
    );
    expect(dryNotif.decision.blocked).toBe(false);
    expect(dryNotif.activeExemptions).toContain('notifications_scene');
  });

  it('detects communities and explore feeds and enforces per-scene presentation overrides', () => {
    expect(
      detectTimelineFeedFromUrl(
        'https://x.com/i/api/graphql/1/CommunityTweetsTimeline',
        '/i/communities/12345'
      )
    ).toBe('communities');
    expect(detectTimelineFeedFromUrl('SSR_RELAY', '/i/communities/999')).toBe(
      'communities'
    );
    expect(
      detectTimelineFeedFromUrl(
        'https://x.com/i/api/graphql/1/ExplorePage',
        '/explore'
      )
    ).toBe('explore');
    expect(
      detectTimelineFeedFromUrl('SSR_RELAY', '/explore/tabs/trending')
    ).toBe('explore');

    const cfg = createDefaultConfig('standard');
    cfg.locale = 'zh-CN';
    cfg.sceneModes = {
      ...cfg.sceneModes,
      communities: 'bypass',
      explore: 'strip',
    };
    const spamText = '震惊！99%的人不知道的搞钱思维，熬夜整理保姆级喂饭教程！';
    const commTweet = makeTweet({
      scene: 'timeline',
      timelineFeed: 'communities',
      text: spamText,
    });
    expect(evaluateTweet(commTweet, cfg).blocked).toBe(false);

    const exploreTweet = makeTweet({
      scene: 'timeline',
      timelineFeed: 'explore',
      text: spamText,
    });
    const expDecision = evaluateTweet(exploreTweet, cfg);
    expect(expDecision.blocked).toBe(true);
    expect(expDecision.action).toBe('strip');
  });

  it('extracts X Card URLs, vanity domains, and titles without inflating short-reply text length', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.domainFilter.items.push({
      id: 'dom-1',
      domain: 'shill-portal.io',
      enabled: true,
    });
    cfg.rules.keywords.items.push({
      id: 'kw-card',
      pattern: 'Secret Alpha Portal',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });

    const payload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-card-dom',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            rest_id: '5001',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '3001',
                                  legacy: {
                                    screen_name: 'card_spammer',
                                    name: 'Card Spammer',
                                    followers_count: 800,
                                  },
                                },
                              },
                            },
                            legacy: {
                              full_text: 'Check this out https://t.co/short123',
                            },
                            card: {
                              legacy: {
                                binding_values: [
                                  {
                                    key: 'card_url',
                                    value: { string_value: 'https://t.co/short123' },
                                  },
                                  {
                                    key: 'vanity_url',
                                    value: { string_value: 'sub.shill-portal.io' },
                                  },
                                  {
                                    key: 'title',
                                    value: {
                                      string_value:
                                        'Long Card Headline That Must Not Inflate Reply Length',
                                    },
                                  },
                                ],
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  {
                    entryId: 'tweet-unified-card',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            rest_id: '5002',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '3002',
                                  legacy: {
                                    screen_name: 'uc_spammer',
                                    name: 'UC Spammer',
                                    followers_count: 800,
                                  },
                                },
                              },
                            },
                            legacy: {
                              full_text: 'Look here',
                            },
                            card: {
                              binding_values: {
                                unified_card: {
                                  string_value: JSON.stringify({
                                    destination_objects: {
                                      d1: {
                                        data: {
                                          url_data: {
                                            url: 'https://example.org/landing',
                                            vanity_url: 'example.org',
                                          },
                                        },
                                      },
                                    },
                                    component_objects: {
                                      c1: {
                                        data: {
                                          title: 'Join Secret Alpha Portal Today',
                                        },
                                      },
                                    },
                                  }),
                                },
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

    const res = processGraphqlResponsePayload(
      payload,
      'https://x.com/i/api/graphql/1/HomeTimeline',
      '/home',
      cfg
    );
    expect(res.decisionsByTweetId['5001']?.decision.blocked).toBe(true);
    expect(res.decisionsByTweetId['5001']?.decision.ruleId).toBe(
      'domain_filter'
    );
    expect(res.decisionsByTweetId['5002']?.decision.blocked).toBe(true);
    expect(res.decisionsByTweetId['5002']?.decision.ruleId).toBe('keyword');

    // Empty reply with a verbose card title still has 0 substantive reply length
    const emptyReplyWithCard = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@op',
        cardText: 'Very Long Article Title Inside Link Card Preview',
        urls: ['https://clean-news.org/story'],
      },
      { followersCount: 200 }
    );
    const replyDec = evaluateTweet(emptyReplyWithCard, createDefaultConfig('standard'));
    expect(replyDec.blocked).toBe(true);
    expect(replyDec.ruleId).toBe('reply_spam');
  });
});

describe('Engine v4 (v0.4.0) — Blue-Verified Impression-Farming Reply Defense', () => {
  it('catches low-follower personal Blue media/filler/high-rate replies while preserving genuine & protected contexts', () => {
    const cfg = createDefaultConfig('standard');
    expect(cfg.rules.replySpam.blockBlueReplySpam).toBe(true);
    expect(cfg.rules.replySpam.blueReplyMaxFollowers).toBe(2000);
    expect(cfg.rules.replySpam.blockAllLowFollowerBlueReplies).toBe(false);

    // 1. Textless media reaction from low-follower personal Blue user in standard (where blockPureMediaReplies is false)
    const blueMediaReply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@op',
        hasMedia: true,
      },
      { isBlueVerified: true, followersCount: 650 }
    );
    const mediaDec = evaluateTweet(blueMediaReply, cfg);
    expect(mediaDec.blocked).toBe(true);
    expect(mediaDec.ruleId).toBe('reply_spam');

    // Unverified normal user posting a meme in standard is STILL allowed
    const normalMediaReply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@op',
        hasMedia: true,
      },
      { isBlueVerified: false, followersCount: 650 }
    );
    expect(evaluateTweet(normalMediaReply, cfg).blocked).toBe(false);

    // 2. Canned impression-farming one-liner & 3-CJK filler from low-follower Blue
    for (const filler of [
      '@op Couldn’t agree more!',
      '@op Underrated take.',
      '@op 前排围观',
      '@op 太真实',
    ]) {
      const dec = evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: filler },
          { isBlueVerified: true, followersCount: 900 }
        ),
        cfg
      );
      expect(dec.blocked).toBe(true);
      expect(dec.ruleId).toBe('reply_spam');
    }

    // 3. Chronic high-rate Blue reply-guy (exempted from highFrequency in replies, caught here)
    const chronicBlueReply = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@op I think this perspective overlooks the macro liquidity cycle in Q4.',
      },
      {
        isBlueVerified: true,
        followersCount: 800,
        statusesCount: 12_000,
        dailyTweetRate: 75,
      }
    );
    const rateDec = evaluateTweet(chronicBlueReply, cfg);
    expect(rateDec.blocked).toBe(true);
    expect(rateDec.ruleId).toBe('reply_spam');

    // 4. Genuine thoughtful or concise Blue reply with normal posting rate is ALLOWED
    const genuineBlue = makeTweet(
      {
        scene: 'reply',
        isReply: true,
        text: '@op 这个方案兼顾了本地延迟和隐私边界，非常值得参考。',
      },
      { isBlueVerified: true, followersCount: 420, dailyTweetRate: 3 }
    );
    expect(evaluateTweet(genuineBlue, cfg).blocked).toBe(false);

    // 5. Institutional Business/Government, nested replies, followers, trusted threads & high-like replies are EXEMPTED
    expect(
      evaluateTweet(
        makeTweet(
          { scene: 'reply', isReply: true, text: '@op', hasMedia: true },
          {
            isBlueVerified: true,
            verifiedType: 'Business',
            followersCount: 500,
          }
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
            inReplyToTweetId: '200', // nested floor-in-floor
            text: '@someone',
            hasMedia: true,
          },
          { isBlueVerified: true, followersCount: 300 }
        ),
        cfg
      ).blocked
    ).toBe(false);

    // 6. Opt-in strict switch folds all unfollowed low-follower personal Blue top-level replies
    const strictBlueCfg = structuredClone(cfg);
    strictBlueCfg.rules.replySpam.blockAllLowFollowerBlueReplies = true;
    expect(evaluateTweet(genuineBlue, strictBlueCfg).blocked).toBe(true);
    // Followed or high-follower (>= 2000) Blue still passes
    expect(
      evaluateTweet(
        makeTweet(
          {
            scene: 'reply',
            isReply: true,
            text: '@op 这个方案兼顾了本地延迟和隐私边界，非常值得参考。',
          },
          { isBlueVerified: true, followersCount: 2500 }
        ),
        strictBlueCfg
      ).blocked
    ).toBe(false);
  });
});

describe('Engine v4 (v0.4.0) — Timed Mute (expiresAt), 3-Source excludeWords & Objective Crowd Tag Inference', () => {
  it('rechecks a cloud keyword when only its expiration changes in place', () => {
    const config = createDefaultConfig();
    config.enableCloudKeywords = true;
    const snapshot = createDefaultCrowdSnapshot();
    const nowMs = 1_800_000_000_000;
    const tweet = makeTweet({ text: 'ShortlivedTopic' });
    snapshot.cloudKeywords = [
      {
        id: 'timed-topic',
        pattern: tweet.text,
        isRegex: false,
        scopes: ['text'],
        enabled: true,
        expiresAt: nowMs + 1000,
      },
    ];
    const check = () =>
      evaluateTweet(tweet, config, snapshot, undefined, false, undefined, {
        nowMs,
      }).blocked;
    expect(check()).toBe(true);
    snapshot.cloudKeywords[0]!.expiresAt = nowMs;
    expect(check()).toBe(false);
    delete snapshot.cloudKeywords[0]!.expiresAt;
    expect(check()).toBe(true);
  });

  it('enforces real-time expiresAt across keywords, domains, local blocklist, profile badges, and prunes cleanly', () => {
    const t0 = 1_800_000_000_000;
    const cfg = createDefaultConfig('standard');
    cfg.rules.keywords.items.push({
      id: 'kw-spoiler',
      pattern: '决赛比分',
      isRegex: false,
      scopes: ['text'],
      expiresAt: t0 + TIMED_MUTE_DURATIONS_MS['24h'],
      enabled: true,
    });
    cfg.rules.domainFilter.items.push({
      id: 'dom-temp',
      domain: 'event-live.example',
      expiresAt: t0 + TIMED_MUTE_DURATIONS_MS['7d'],
      enabled: true,
    });
    cfg.localBlocklistUids['88888'] = {
      uid: '88888',
      screenName: 'noisy_pal',
      addedAt: t0,
      expiresAt: t0 + TIMED_MUTE_DURATIONS_MS['24h'],
    };

    const kwTweet = makeTweet({ text: '今晚决赛比分太刺激了' });
    const domTweet = makeTweet({
      text: 'Live stream',
      urls: ['https://sub.event-live.example/watch'],
    });
    const accTweet = makeTweet({}, { restId: '88888', screenName: 'noisy_pal' });

    // Before expiry -> all blocked
    expect(evaluateTweet(kwTweet, cfg, null, undefined, false, undefined, { nowMs: t0 + 1000 }).blocked).toBe(true);
    expect(evaluateTweet(domTweet, cfg, null, undefined, false, undefined, { nowMs: t0 + 1000 }).blocked).toBe(true);
    expect(evaluateTweet(accTweet, cfg, null, undefined, false, undefined, { nowMs: t0 + 1000 }).blocked).toBe(true);
    expect(evaluateAuthorProfile(accTweet.author, cfg, null, undefined, t0 + 1000).primaryRuleId).toBe('local_blocklist');

    // After 24h expiry -> kw & acc immediately allow at millisecond boundary; 7d domain remains active
    const after24h = t0 + TIMED_MUTE_DURATIONS_MS['24h'];
    expect(evaluateTweet(kwTweet, cfg, null, undefined, false, undefined, { nowMs: after24h }).blocked).toBe(false);
    expect(evaluateTweet(accTweet, cfg, null, undefined, false, undefined, { nowMs: after24h }).blocked).toBe(false);
    expect(evaluateAuthorProfile(accTweet.author, cfg, null, undefined, after24h).primaryRuleId).toBeUndefined();
    expect(evaluateTweet(domTweet, cfg, null, undefined, false, undefined, { nowMs: after24h }).blocked).toBe(true);

    // Prune helper removes the 2 expired items and reports next expiry
    const pruned = pruneExpiredConfigItems(cfg, after24h);
    expect(pruned.prunedCount).toBe(2);
    expect(pruned.nextConfig.rules.keywords.items).toHaveLength(0);
    expect(pruned.nextConfig.localBlocklistUids['88888']).toBeUndefined();
    expect(pruned.nextConfig.rules.domainFilter.items).toHaveLength(1);
    expect(pruned.earliestNextExpiry).toBe(t0 + TIMED_MUTE_DURATIONS_MS['7d']);
  });

  it('supports excludeWords across public cloud keywords, installed rule packs, and remote D1 cloud merges', () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'zh-CN';
    const snap = createDefaultCrowdSnapshot();

    // Public cloud keyword `cloud-crypto-trading-1` matches "大饼突破"
    const bakingPost = makeTweet({ text: '今天在厨房烤的山东大饼突破了历史厚度' });
    const initialHit = evaluateTweet(bakingPost, cfg, snap);
    expect(initialHit.blocked).toBe(true);
    expect(initialHit.ruleId).toBe('cloud_keyword');
    expect(initialHit.matchedTarget).toEqual({
      kind: 'cloud_keyword',
      id: 'cloud-crypto-trading-1',
    });

    // User adds inline excludeWord for public cloud rule -> post is immediately allowed while real crypto post stays blocked
    cfg.cloudKeywordExcludeWords = {
      'cloud-crypto-trading-1': ['山东大饼'],
    };
    expect(evaluateTweet(bakingPost, cfg, snap).blocked).toBe(false);
    expect(
      evaluateTweet(makeTweet({ text: '今晚大饼突破十万刀，合约爆仓' }), cfg, snap)
        .blocked
    ).toBe(true);

    // Remote D1 cloud hotfix excludeWords also merge onto built-in cloud IDs
    const mergedCloud = mergeCloudKeywords([
      {
        id: 'cloud-cliche-trivia-1',
        pattern: '(冷知识)',
        isRegex: true,
        scopes: ['text'],
        excludeWords: ['气象冷知识档案馆'],
        langGroup: 'zh',
        packCategory: 'cliche',
        enabled: true,
      },
    ]);
    const triviaRule = mergedCloud.find((r) => r.id === 'cloud-cliche-trivia-1');
    expect(triviaRule?.excludeWords).toContain('气象冷知识档案馆');

    // Installed rule pack local keywordExcludeWords override
    const validPack = validateRulePack({
      format: 'kxc-pack-v1',
      id: 'cinema-spoilers',
      name: 'Cinema Spoilers',
      description: 'Blocks movie spoilers',
      version: '1.0.0',
      updatedAt: '2026-11-30T00:00:00Z',
      keywords: [
        {
          id: 'pk-1',
          pattern: '大结局',
          isRegex: false,
          scopes: ['text'],
          enabled: true,
        },
      ],
    });
    cfg.installedPacks = [
      {
        ...validPack,
        enabled: true,
        installedAt: Date.now(),
        keywordExcludeWords: { 'pk-1': ['赛事大结局回顾'] },
      },
    ];
    expect(
      evaluateTweet(makeTweet({ text: '这部剧的大结局太刀了' }), cfg, snap).blocked
    ).toBe(true);
    expect(
      evaluateTweet(makeTweet({ text: '2024赛季赛事大结局回顾' }), cfg, snap).blocked
    ).toBe(false);
  });

  it('infers objective crowd tags accurately while keeping language_filter & unflagged posts as other, and covers all 10 locales', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.languageFilter = {
      enabled: true,
      mode: 'allow',
      languages: ['en'],
    };
    const snap = createDefaultCrowdSnapshot();

    expect(inferObjectiveBlockTag(undefined, snap, cfg)).toBe('other');
    expect(
      inferObjectiveBlockTag(
        { blocked: false, action: 'allow', riskBadges: [] },
        snap,
        cfg
      )
    ).toBe('other');

    // Language filter hit must NEVER infer spam/bot
    const esTweet = makeTweet({ lang: 'es', text: 'Buenos días amigos del mundo' });
    const langDec = evaluateTweet(esTweet, cfg, snap);
    expect(langDec.ruleId).toBe('language_filter');
    expect(inferObjectiveBlockTag(langDec, snap, cfg)).toBe('other');

    // Impersonation -> scam, NSFW cloud rule -> nsfw, high frequency -> bot
    const nsfwDec = evaluateTweet(
      makeTweet({ text: 'Check out https://onlyfans.com/promo', urls: ['https://onlyfans.com/promo'] }),
      createDefaultConfig('standard'),
      snap
    );
    expect(inferObjectiveBlockTag(nsfwDec, snap, cfg)).toBe('nsfw');

    const scamDec = evaluateTweet(
      makeTweet({ text: 'Claim your $SOL free mint wallet airdrop claim now' }),
      createDefaultConfig('standard'),
      snap
    );
    expect(inferObjectiveBlockTag(scamDec, snap, cfg)).toBe('scam');

    const hfDec = evaluateTweet(
      makeTweet({}, { statusesCount: 50_000, accountAgeDays: 100, dailyTweetRate: 500 }),
      createDefaultConfig('standard'),
      snap
    );
    expect(inferObjectiveBlockTag(hfDec, snap, cfg)).toBe('bot');

    // Native X sync mode backward compatibility
    expect(resolveNativeXSyncMode({ syncNativeXBlock: false })).toBe('none');
    expect(resolveNativeXSyncMode({ syncNativeXBlock: true })).toBe('block');
    expect(
      resolveNativeXSyncMode({ syncNativeXBlock: false, nativeXSyncMode: 'mute' })
    ).toBe('mute');

    // Verify all 10 locales define v0.4.0 engine, exemption & bridge messages
    for (const loc of SUPPORTED_LOCALES) {
      const em = getEngineMessages(loc);
      expect(em.replyBlueMediaReason.length).toBeGreaterThan(2);
      expect(em.replyBlueWaterReason.length).toBeGreaterThan(2);
      expect(em.replyBlueHighRateReason(60).length).toBeGreaterThan(2);
      expect(em.replyBlueStrictReason.length).toBeGreaterThan(2);
      expect(em.evidence.blueFollowersThreshold.length).toBeGreaterThan(2);
      expect(getDryRunExemptionLabels(loc).notifications_scene.length).toBeGreaterThan(2);
      expect(getBridgeMessages(loc).muteUnconfirmed.length).toBeGreaterThan(2);
    }
  });
});

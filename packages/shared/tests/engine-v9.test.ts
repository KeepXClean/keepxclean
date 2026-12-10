import { describe, expect, it } from 'vitest';
import {
  buildQuickPeekMarkdownFilename,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  createDefaultUICleanConfig,
  CURRENT_PRESET_VERSION,
  detectAiSlopReply,
  evaluateDryRun,
  evaluateTweet,
  evaluateTweetXRay,
  extractCommunityNote,
  extractLinkCard,
  extractPoll,
  extractQuickPeekThreadFromGraphql,
  formatQuickPeekAsMarkdown,
  formatQuickPeekAsMarkdownFile,
  formatQuickPeekAsPlainText,
  formatTopSignalsDigestMarkdown,
  isDefaultQuickPeekConfig,
  processGraphqlResponsePayload,
  SessionCopypastaTracker,
  SlidingWindowTracker,
  stripXTrackingParams,
  toTopSignalEntry,
  type ExtractedAuthor,
  type ExtractedTweet,
  type TopSignalEntry,
} from '../src';

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '9001001',
    screenName: 'signal_author',
    name: 'Signal Author',
    bio: 'Systems engineer writing about browsers',
    bioUrls: [],
    createdAt: 'Mon Jan 01 00:00:00 +0000 2020',
    accountAgeDays: 2000,
    statusesCount: 400,
    dailyTweetRate: 0.2,
    followersCount: 1200,
    friendsCount: 250,
    followRatio: 0.2,
    mediaCount: 40,
    favouritesCount: 800,
    isBlueVerified: false,
    following: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(overrides: Partial<ExtractedTweet> = {}): ExtractedTweet {
  return {
    tweetId: '1880000000000000001',
    createdAtMs: Date.now() - 25 * 60_000,
    text: 'A high-signal deep dive into browser internals.',
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 3,
    favoriteCount: 220,
    viewCount: 35_000,
    bookmarkCount: 140,
    quoteCount: 2,
    scene: 'timeline',
    author: makeAuthor(),
    ...overrides,
  };
}

describe('KeepXClean v0.9.0 shared engine, parser & export', () => {
  it('bumps CURRENT_PRESET_VERSION to 8 and enables blockAiSlopReplies strictly on strict preset', () => {
    expect(CURRENT_PRESET_VERSION).toBe(8);
    expect(createDefaultConfig('light').rules.replySpam.blockAiSlopReplies).toBe(false);
    expect(createDefaultConfig('standard').rules.replySpam.blockAiSlopReplies).toBe(false);
    expect(createDefaultConfig('strict').rules.replySpam.blockAiSlopReplies).toBe(true);
    expect(createDefaultUICleanConfig()).toEqual({
      hideSidebarTrends: false,
      hideSidebarWhoToFollow: false,
      hideFloatingGrok: false,
      hideLeftNavBloat: false,
      defaultFollowingTab: false,
      hideRepostsInFollowing: false,
    });
    expect(isDefaultQuickPeekConfig({ enabled: true, replyLoadMode: 'on_demand' })).toBe(true);
    expect(
      isDefaultQuickPeekConfig({
        enabled: true,
        replyLoadMode: 'on_demand',
        enableShortcuts: false,
      })
    ).toBe(false);
    expect(
      isDefaultQuickPeekConfig({
        enabled: true,
        replyLoadMode: 'on_demand',
        playbackRate: 1.5,
      })
    ).toBe(false);
  });

  it('strips X tracking query parameters while leaving non-X URLs untouched', () => {
    expect(
      stripXTrackingParams('https://x.com/linheitu/status/12345?s=20&t=AbCdEf&foo=1')
    ).toBe('https://x.com/linheitu/status/12345?foo=1');
    expect(
      stripXTrackingParams('https://twitter.com/alice?ref_src=twsrc&t=xyz&s=09')
    ).toBe('https://twitter.com/alice');
    expect(
      stripXTrackingParams('https://example.com/article?s=20&t=keep')
    ).toBe('https://example.com/article?s=20&t=keep');
  });

  it('extracts Community Notes safely and filters unsafe URLs', () => {
    const note = extractCommunityNote({
      birdwatch_pivot: {
        shorttitle: 'Readers added context',
        subtitle: {
          text: 'The chart omits 2024 data. Source: official report and bad link.',
          entities: [
            {
              fromIndex: 35,
              toIndex: 50,
              ref: { url: 'https://example.org/report?id=1' },
            },
            {
              fromIndex: 55,
              toIndex: 63,
              ref: { url: 'javascript:alert(1)' },
            },
            {
              fromIndex: 0,
              toIndex: 3,
              ref: { url: 'https://user:pass@evil.example/leak' },
            },
          ],
        },
      },
    });
    expect(note).toBeDefined();
    expect(note?.shortTitle).toBe('Readers added context');
    expect(note?.urls).toEqual([
      { label: 'official report', url: 'https://example.org/report?id=1' },
    ]);
  });

  it('extracts 2–4 choice Polls with percentages and final flag', () => {
    const poll = extractPoll({
      card: {
        legacy: {
          name: 'poll3choice_text_only',
          binding_values: [
            { key: 'choice1_label', value: { string_value: 'Rust' } },
            { key: 'choice1_count', value: { string_value: '600' } },
            { key: 'choice2_label', value: { string_value: 'TypeScript' } },
            { key: 'choice2_count', value: { string_value: '300' } },
            { key: 'choice3_label', value: { string_value: 'Go' } },
            { key: 'choice3_count', value: { string_value: '100' } },
            { key: 'counts_are_final', value: { boolean_value: true } },
            {
              key: 'end_datetime_utc',
              value: { string_value: '2026-12-04T12:00:00Z' },
            },
          ],
        },
      },
    });
    expect(poll).toBeDefined();
    expect(poll?.totalVotes).toBe(1000);
    expect(poll?.isFinal).toBe(true);
    expect(poll?.choices).toEqual([
      { label: 'Rust', count: 600, pct: 60 },
      { label: 'TypeScript', count: 300, pct: 30 },
      { label: 'Go', count: 100, pct: 10 },
    ]);
    expect(poll?.endAtMs).toBe(Date.parse('2026-12-04T12:00:00Z'));
  });

  it('extracts structured Link Cards and strips unsafe/non-twimg thumbnails', () => {
    const card = extractLinkCard(
      { 'https://t.co/abc123': 'https://keepxclean.com/docs/v09' },
      {
        card: {
          legacy: {
            name: 'summary_large_image',
            binding_values: [
              { key: 'title', value: { string_value: 'KeepXClean v0.9 Architecture' } },
              {
                key: 'description',
                value: { string_value: 'Zero-permission GraphQL reader and filter.' },
              },
              { key: 'card_url', value: { string_value: 'https://t.co/abc123' } },
              { key: 'vanity_url', value: { string_value: 'keepxclean.com' } },
              {
                key: 'summary_photo_image_large',
                value: {
                  image_value: {
                    url: 'https://pbs.twimg.com/card_img/12345/thumb?format=jpg',
                    alt: 'Preview',
                  },
                },
              },
            ],
          },
        },
      }
    );
    expect(card).toEqual({
      url: 'https://keepxclean.com/docs/v09',
      domain: 'keepxclean.com',
      title: 'KeepXClean v0.9 Architecture',
      description: 'Zero-permission GraphQL reader and filter.',
      imageUrl: 'https://pbs.twimg.com/card_img/12345/thumb?format=jpg',
      imageAlt: 'Preview',
      cardType: 'summary_large_image',
    });

    const unsafeThumbCard = extractLinkCard(undefined, {
      card: {
        legacy: {
          name: 'summary',
          binding_values: [
            { key: 'title', value: { string_value: 'Safe Title' } },
            { key: 'card_url', value: { string_value: 'https://example.com/p' } },
            {
              key: 'thumbnail_image',
              value: { image_value: { url: 'https://evil.example/pixel.png' } },
            },
          ],
        },
      },
    });
    expect(unsafeThumbCard?.imageUrl).toBeUndefined();
  });

  it('surfaces has_community_note in Post X-Ray and vetoes Top Signal positive promotion', () => {
    const now = Date.now();
    const viralWithNote = makeTweet({
      createdAtMs: now - 20 * 60_000,
      viewCount: 50_000,
      favoriteCount: 300,
      bookmarkCount: 200,
      replyCount: 4,
      communityNote: {
        text: 'This viral claim misquotes the original study.',
        shortTitle: 'Readers added context',
      },
    });
    const report = evaluateTweetXRay(viralWithNote, {
      locale: 'en',
      nowMs: now,
      sensitivity: 'broad',
      enablePositiveSignals: true,
      enableForensicSignals: true,
    });
    expect(report.hasCommunityNote).toBe(true);
    expect(report.isEarlyBreakout).toBe(false);
    expect(report.isBookmarkGem).toBe(false);
    expect(report.isLowReplyViral).toBe(false);
    expect(report.inlineSignals.some((s) => s.id === 'has_community_note')).toBe(
      true
    );
    expect(toTopSignalEntry(viralWithNote, report, now)).toBeNull();
  });

  it('detects templated AI-slop replies without false positives on substantive technical replies', () => {
    const slopEn = detectAiSlopReply(
      "Great point! It's not just about speed — it's about unlocking true potential in today's fast-paced landscape.\n1. Focus on clarity\n2. Ship consistently",
      { followersCount: 180, isBlueVerified: true, replyLatencyMs: 12_000 }
    );
    expect(slopEn.matched).toBe(true);

    const slopZh = detectAiSlopReply(
      '说得太好了！这不仅仅是效率问题，更是底层逻辑在于长期复利：\n- 第一，保持专注\n- 第二，持续输出',
      { followersCount: 120, isBlueVerified: true, replyLatencyMs: 15_000 }
    );
    expect(slopZh.matched).toBe(true);

    const promptLeak = detectAiSlopReply(
      "Certainly! Here's a thoughtful reply to the tweet: I think you raise a good point.",
      { followersCount: 4000, isBlueVerified: false }
    );
    expect(promptLeak.matched).toBe(true);
    expect(promptLeak.signal).toBe('prompt_leak');

    // Legitimate technical reply with code/GitHub link should NEVER match
    const legitTech = detectAiSlopReply(
      "Great point! Here's a quick benchmark fix:\n1. Check https://github.com/KeepXClean/keepxclean\n2. Run `pnpm test`",
      { followersCount: 120, isBlueVerified: true, replyLatencyMs: 10_000 }
    );
    expect(legitTech.matched).toBe(false);

    // High-follower or followed accounts are protected in evaluateTweet
    const strictCfg = createDefaultConfig('strict');
    const snap = createDefaultCrowdSnapshot();
    const replyTweet = makeTweet({
      scene: 'reply',
      isReply: true,
      favoriteCount: 1,
      viewCount: 300,
      focalTweetId: '1880000000000000000',
      inReplyToTweetId: '1880000000000000000',
      text: "Great point! It's not just about tools — it's about mindset in today's fast-paced landscape.\n- Keep learning\n- Stay consistent",
      author: makeAuthor({
        restId: '777777',
        screenName: 'slop_bot',
        followersCount: 150,
        isBlueVerified: true,
        following: false,
      }),
    });
    const decisionStrict = evaluateTweet(replyTweet, strictCfg, snap);
    expect(decisionStrict.blocked).toBe(true);
    expect(decisionStrict.ruleId).toBe('reply_spam');

    // High-like reply is protected by existing exemption pipeline
    const highLikeReply = { ...replyTweet, favoriteCount: 220, viewCount: 35_000 };
    expect(evaluateTweet(highLikeReply, strictCfg, snap).blocked).toBe(false);

    const standardCfg = createDefaultConfig('standard');
    const decisionStandard = evaluateTweet(replyTweet, standardCfg, snap);
    expect(decisionStandard.blocked).toBe(false);

    // DryRun preserves communityNote veto too
    const dryRes = evaluateDryRun(
      {
        text: 'Viral claim with community note',
        viewCount: 80_000,
        favoriteCount: 400,
        bookmarkCount: 250,
        communityNote: { text: 'Actually false.' },
      },
      standardCfg,
      snap
    );
    expect(dryRes.postXRay.hasCommunityNote).toBe(true);
    expect(dryRes.postXRay.isBookmarkGem).toBe(false);
  });

  it('strips pure reposts in Following/Lists when uiClean.hideRepostsInFollowing is enabled while preserving Quote Tweets', () => {
    const cfg = createDefaultConfig('standard');
    cfg.uiClean = {
      ...createDefaultUICleanConfig(),
      hideRepostsInFollowing: true,
    };
    const snap = createDefaultCrowdSnapshot();
    const payload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-101',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '101',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '11',
                                  legacy: {
                                    screen_name: 'friend_a',
                                    name: 'Friend A',
                                    followers_count: 500,
                                    following: true,
                                  },
                                },
                              },
                            },
                            legacy: {
                              id_str: '101',
                              full_text: 'RT @other: Pure repost',
                              retweeted_status_result: {
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '99',
                                  core: {
                                    user_results: {
                                      result: {
                                        rest_id: '22',
                                        legacy: {
                                          screen_name: 'other',
                                          name: 'Other',
                                          followers_count: 1000,
                                        },
                                      },
                                    },
                                  },
                                  legacy: {
                                    id_str: '99',
                                    full_text: 'Pure repost',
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
                    entryId: 'tweet-102',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '102',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '11',
                                  legacy: {
                                    screen_name: 'friend_a',
                                    name: 'Friend A',
                                    followers_count: 500,
                                    following: true,
                                  },
                                },
                              },
                            },
                            quoted_status_result: {
                              result: {
                                __typename: 'Tweet',
                                rest_id: '98',
                                core: {
                                  user_results: {
                                    result: {
                                      rest_id: '33',
                                      legacy: {
                                        screen_name: 'quoted_u',
                                        name: 'Quoted U',
                                        followers_count: 1000,
                                      },
                                    },
                                  },
                                },
                                legacy: {
                                  id_str: '98',
                                  full_text: 'Original thought',
                                },
                              },
                            },
                            legacy: {
                              id_str: '102',
                              full_text: 'Adding my own commentary on this quote tweet!',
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
      'https://x.com/i/api/graphql/abc/HomeLatestTimeline',
      '/home',
      cfg,
      snap
    );
    expect(res.modified).toBe(true);
    expect(res.clutterStrippedCount).toBe(1);
    expect(res.interceptedLogs).toHaveLength(0);
    expect(res.extractedTweetCount).toBe(2);
    const remainingIds =
      payload.data.home.home_timeline_urt.instructions[0]!.entries.map(
        (e: { entryId: string }) => e.entryId
      );
    expect(remainingIds).toEqual(['tweet-102']);
  });

  it('exports Community Notes, Polls, Link Cards, YAML Frontmatter .md files, and Top Signals Digests', () => {
    const author = makeAuthor({ screenName: 'alice_dev', name: 'Alice "Dev"' });
    const tweet = makeTweet({
      tweetId: '1880000000000000099',
      createdAtMs: Date.parse('2026-12-04T08:00:00Z'),
      text: 'Which engine should we optimize first?',
      poll: {
        choices: [
          { label: 'Parser', count: 80, pct: 80 },
          { label: 'DOM', count: 20, pct: 20 },
        ],
        totalVotes: 100,
        isFinal: true,
      },
      linkCard: {
        url: 'https://keepxclean.com/benchmarks',
        domain: 'keepxclean.com',
        title: 'Benchmarks',
        description: 'Sub-millisecond evaluation details.',
      },
      communityNote: {
        text: 'Benchmarks were run on Node 22.',
        shortTitle: 'Readers added context',
        urls: [{ label: 'repo', url: 'https://github.com/KeepXClean/keepxclean' }],
      },
      author,
    });

    const md = formatQuickPeekAsMarkdown({ tweet, author });
    expect(md).toContain('**Parser** — 80%');
    expect(md).toContain('**[Benchmarks](https://keepxclean.com/benchmarks)**');
    expect(md).toContain('> [!NOTE] Readers added context');
    expect(md).toContain('Sources: [repo](https://github.com/KeepXClean/keepxclean)');

    const plain = formatQuickPeekAsPlainText({ tweet, author });
    expect(plain).toContain('Poll (100 votes):');
    expect(plain).toContain('[Community Note] Benchmarks were run on Node 22.');

    const mdFile = formatQuickPeekAsMarkdownFile({ tweet, author });
    expect(mdFile.startsWith('---\n')).toBe(true);
    expect(mdFile).toContain('author: "Alice \\"Dev\\""');
    expect(mdFile).toContain('handle: "@alice_dev"');
    expect(mdFile).toContain('source: "x.com"');
    expect(buildQuickPeekMarkdownFilename(tweet, author)).toBe(
      '2026-12-04-alice_dev-1880000000000000099.md'
    );

    const signalEntry: TopSignalEntry = {
      tweetId: tweet.tweetId,
      authorUid: author.restId,
      authorScreenName: author.screenName,
      authorName: 'Alice',
      authorFollowers: 1200,
      textSnippet: 'High-signal engineering writeup',
      publishedAtMs: Date.parse('2026-12-04T08:00:00Z'),
      capturedAtMs: Date.parse('2026-12-04T08:30:00Z'),
      updatedAtMs: Date.parse('2026-12-04T08:30:00Z'),
      scene: 'timeline',
      isEarlyBreakout: true,
      isBookmarkGem: true,
      reachRatio: 12.5,
      bookmarkToLikeRatio: 0.65,
      viewsPerMinute: 120,
      viewCount: 35000,
      favoriteCount: 220,
      bookmarkCount: 140,
      primaryDomain: 'keepxclean.com',
      pinned: true,
    };
    const digest = formatTopSignalsDigestMarkdown([signalEntry], {
      title: 'Daily Signals',
      generatedAtMs: Date.parse('2026-12-04T09:00:00Z'),
    });
    expect(digest).toContain('# Daily Signals');
    expect(digest).toContain('📌 Pinned · 🚀 Rising Hit · 💎 High-Save');
    expect(digest).toContain('https://x.com/alice_dev/status/1880000000000000099');
  });

  it('CR regression: exempts GitHub/arXiv URLs in tweet.urls from AI-slop, supports manual forcePin with Community Note, strips pure RT of QT, and escapes YAML/Markdown edge chars', () => {
    const strictCfg = createDefaultConfig('strict');
    const snap = createDefaultCrowdSnapshot();

    // P0 #2: Real X GraphQL reply has t.co in text and expanded github.com in tweet.urls
    const githubReply = makeTweet({
      scene: 'reply',
      isReply: true,
      focalTweetId: '1880000000000000000',
      inReplyToTweetId: '1880000000000000000',
      favoriteCount: 1,
      viewCount: 120,
      text: "Great point! It's not just about latency — it's about unlocking true potential https://t.co/xyz123\n- Benchmark 1\n- Benchmark 2",
      urls: ['https://github.com/KeepXClean/keepxclean/pull/42'],
      author: makeAuthor({
        restId: '777001',
        screenName: 'oss_dev',
        followersCount: 150,
        isBlueVerified: true,
        following: false,
      }),
    });
    expect(evaluateTweet(githubReply, strictCfg, snap).blocked).toBe(false);

    // P0 #3: Community Note vetoes auto-capture, but explicit forcePin succeeds
    const notedTweet = makeTweet({
      communityNote: { shortTitle: 'Readers added context', text: 'Note text.' },
    });
    const notedReport = evaluateTweetXRay(notedTweet, {
      locale: 'en',
      sensitivity: 'broad',
      enablePositiveSignals: true,
    });
    expect(toTopSignalEntry(notedTweet, notedReport, Date.now())).toBeNull();
    const forced = toTopSignalEntry(
      notedTweet,
      { ...notedReport, isBookmarkGem: true },
      Date.now(),
      undefined,
      { forcePin: true }
    );
    expect(forced).not.toBeNull();
    expect(forced!.pinned).toBe(true);

    // P1 #4: Pure RT of a Quote Tweet is still stripped by hideRepostsInFollowing
    const rtCfg = createDefaultConfig('standard');
    rtCfg.uiClean = { ...createDefaultUICleanConfig(), hideRepostsInFollowing: true };
    const rtOfQtPayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries: [
                  {
                    entryId: 'tweet-rt-qt',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            __typename: 'Tweet',
                            rest_id: '501',
                            core: {
                              user_results: {
                                result: {
                                  rest_id: '51',
                                  legacy: { screen_name: 'friend', name: 'Friend', following: true },
                                },
                              },
                            },
                            legacy: {
                              id_str: '501',
                              full_text: 'RT @alice: commenting on bob',
                              retweeted_status_result: {
                                result: {
                                  __typename: 'Tweet',
                                  rest_id: '500',
                                  core: {
                                    user_results: {
                                      result: {
                                        rest_id: '52',
                                        legacy: { screen_name: 'alice', name: 'Alice' },
                                      },
                                    },
                                  },
                                  quoted_status_result: {
                                    result: {
                                      __typename: 'Tweet',
                                      rest_id: '499',
                                      core: {
                                        user_results: {
                                          result: {
                                            rest_id: '53',
                                            legacy: { screen_name: 'bob', name: 'Bob' },
                                          },
                                        },
                                      },
                                      legacy: { id_str: '499', full_text: 'Original bob post' },
                                    },
                                  },
                                  legacy: { id_str: '500', full_text: 'commenting on bob' },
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
    const rtRes = processGraphqlResponsePayload(
      rtOfQtPayload,
      'https://x.com/i/api/graphql/hash/HomeLatestTimeline',
      '/home',
      rtCfg,
      snap
    );
    expect(rtRes.clutterStrippedCount).toBe(1);
    expect(rtOfQtPayload.data.home.home_timeline_urt.instructions[0]!.entries).toHaveLength(0);

    // P1 #8: YAML control-char / Unicode line sep / parens URL escaping
    const trickyAuthor = makeAuthor({ name: 'Alice\u0007\u2028Dev' });
    const trickyTweet = makeTweet({
      tweetId: '1880"bad\nid',
      createdAtMs: 9e18, // out of Date range -> must not throw
      text: 'Title\u0000with\rctrl',
      author: trickyAuthor,
      linkCard: {
        url: 'https://en.wikipedia.org/wiki/Foo_(bar)',
        domain: 'en.wikipedia.org',
        title: 'Foo (bar)',
      },
    });
    const safeMd = formatQuickPeekAsMarkdownFile({ tweet: trickyTweet, author: trickyAuthor });
    expect(safeMd).not.toContain('\u0000');
    expect(safeMd).not.toContain('\u0007');
    expect(safeMd).not.toContain('\u2028');
    expect(safeMd).toContain('https://en.wikipedia.org/wiki/Foo_%28bar%29');
    expect(() => buildQuickPeekMarkdownFilename(trickyTweet, trickyAuthor)).not.toThrow();
  });

  it('supports x-web Relay snake_case fields (entry_id, client_event_info, module_items), viewer_v2, and TweetResultByRestId', () => {
    const cfg = createDefaultConfig('standard');
    cfg.rules.feedCleaner = {
      enabled: true,
      stripWhoToFollow: true,
      stripDiscoverMore: true,
      stripCommunitiesToJoin: true,
      stripPremiumUpsells: true,
    };
    cfg.interceptionMode = 'strip';
    cfg.localBlocklistUids = {
      '990011': { uid: '990011', screenName: 'spam_xweb', addedAt: Date.now() },
    };
    const snap = createDefaultCrowdSnapshot();

    // 1. x-web timeline with snake_case entry_id & client_event_info + module_items + viewer_v2
    const xwebReplyPayload = {
      data: {
        viewer_v2: {
          user_results: {
            result: {
              __typename: 'User',
              rest_id: '555001',
              core: { screen_name: 'viewer_xweb', name: 'Viewer XWeb', created_at_ms: 1577836800000 },
              relationship_counts: { followers: 120, following: 50 },
              tweet_counts: { tweets: 42 },
            },
          },
        },
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              __typename: 'TimelineAddEntries',
              entries: [
                {
                  entry_id: 'who-to-follow-1',
                  content: {
                    __typename: 'TimelineTimelineModule',
                    client_event_info: { component: 'suggest_who_to_follow' },
                    items: [],
                  },
                },
                {
                  entry_id: 'tweet-70001',
                  content: {
                    __typename: 'TimelineTimelineItem',
                    content: {
                      __typename: 'TimelineTweet',
                      tweet_results: {
                        rest_id: '70001',
                        result: {
                          __typename: 'Tweet',
                          rest_id: '70001',
                          details: { full_text: 'Focal post', created_at_ms: 1796843315000 },
                          counts: { favorite_count: 100, reply_count: 5, retweet_count: 10, bookmark_count: 8 },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: '7001',
                                core: { name: 'OP', screen_name: 'op_user' },
                                relationship_counts: { followers: 1000, following: 100 },
                                tweet_counts: { tweets: 500 },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
                {
                  entry_id: 'label-discover-1',
                  content: {
                    __typename: 'TimelineTimelineItem',
                    client_event_info: { component: 'related_tweets' },
                    content: {
                      __typename: 'TimelineLabel',
                      label_text: 'Discover more',
                    },
                  },
                },
                {
                  entry_id: 'tweet-70099',
                  content: {
                    __typename: 'TimelineTimelineItem',
                    content: {
                      __typename: 'TimelineTweet',
                      tweet_results: {
                        rest_id: '70099',
                        result: {
                          __typename: 'Tweet',
                          rest_id: '70099',
                          details: { full_text: 'Unrelated discover tweet', created_at_ms: 1796843315000 },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: '7099',
                                core: { name: 'Other', screen_name: 'other_user' },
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
            {
              __typename: 'TimelineAddToModule',
              module_entry_id: 'conversationthread-70002',
              module_items: [
                {
                  entry_id: 'conversationthread-70002-tweet-70002',
                  item: {
                    content: {
                      __typename: 'TimelineTweet',
                      tweet_results: {
                        rest_id: '70002',
                        result: {
                          __typename: 'Tweet',
                          rest_id: '70002',
                          details: { full_text: 'Blocked reply in module_items', created_at_ms: 1796843399000 },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: '990011',
                                core: { name: 'Spam', screen_name: 'spam_xweb' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
                {
                  entry_id: 'conversationthread-70002-tweet-70003',
                  item: {
                    content: {
                      __typename: 'TimelineTweet',
                      tweet_results: {
                        rest_id: '70003',
                        result: {
                          __typename: 'Tweet',
                          rest_id: '70003',
                          details: { full_text: 'Clean reply in module_items', created_at_ms: 1796843405000 },
                          core: {
                            user_results: {
                              result: {
                                __typename: 'User',
                                rest_id: '7003',
                                core: { name: 'Clean', screen_name: 'clean_reply' },
                                relationship_counts: { followers: 900, following: 100 },
                                tweet_counts: { tweets: 200 },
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
    };

    const res = processGraphqlResponsePayload(
      structuredClone(xwebReplyPayload),
      'https://api.x.com/graphql/qid1234567890/TweetDetail?variables=%7B%22focal_tweet_id%22%3A%2270001%22%7D',
      '/op_user/status/70001',
      cfg,
      snap
    );
    expect(res.modified).toBe(true);
    expect(res.clutterStrippedCount).toBe(3); // who-to-follow + discover label + discover tweet
    expect(res.authorsByScreenName.viewer_xweb?.author.restId).toBe('555001');
    expect(res.decisionsByTweetId['70002']?.decision.blocked).toBe(true);
    expect(res.decisionsByTweetId['70003']?.decision.blocked).toBe(false);

    // Quick Peek extractor also handles snake_case entry_id + module_items and ignores Discover More
    const qp = extractQuickPeekThreadFromGraphql(
      xwebReplyPayload,
      '70001',
      cfg,
      snap
    );
    expect(qp.focalTweet?.tweetId).toBe('70001');
    expect(qp.cleanReplies.map((r) => r.tweetId)).toEqual(['70003']);
    expect(qp.hiddenReplies.map((r) => r.tweet.tweetId)).toEqual(['70002']);

    // 2. Single-tweet x-web TweetResultByRestId response (no instructions array):
    //    must hydrate metadata/decisions read-only without mutating trackers or emitting logs
    const singleTweetPayload = {
      data: {
        tweet_result_by_rest_id: {
          rest_id: '88001',
          result: {
            __typename: 'Tweet',
            rest_id: '88001',
            details: { full_text: 'Single Relay post', created_at_ms: 1796843315000 },
            core: {
              user_results: {
                result: {
                  __typename: 'User',
                  rest_id: '990011',
                  core: { name: 'Single Author', screen_name: 'spam_xweb' },
                  relationship_counts: { followers: 500, following: 50 },
                  tweet_counts: { tweets: 100 },
                },
              },
            },
          },
        },
      },
    };
    const windowTracker = new SlidingWindowTracker();
    const copypastaTracker = new SessionCopypastaTracker();
    const singleRes = processGraphqlResponsePayload(
      singleTweetPayload,
      'https://api.x.com/graphql/qid1234567890/TweetResultByRestId',
      '/home',
      cfg,
      snap,
      windowTracker,
      undefined,
      { copypastaTracker }
    );
    expect(singleRes.extractedTweetCount).toBe(1);
    expect(singleRes.decisionsByTweetId['88001']?.tweet.text).toBe('Single Relay post');
    expect(singleRes.decisionsByTweetId['88001']?.decision.blocked).toBe(true);
    expect(singleRes.interceptedLogs).toEqual([]);
    expect(singleRes.authorsByScreenName.spam_xweb?.author.restId).toBe('990011');
    expect(windowTracker.count('990011', 24, 1796843315000)).toBe(0);

    // 3. `recordInWindow: false` evaluates without polluting SlidingWindowTracker
    const timelinePayload = {
      data: {
        home: {
          home_timeline_urt: {
            instructions: [
              {
                __typename: 'TimelineAddEntries',
                entries: [
                  {
                    entry_id: 'tweet-88002',
                    content: {
                      __typename: 'TimelineTimelineItem',
                      content: {
                        __typename: 'TimelineTweet',
                        tweet_results: {
                          rest_id: '88002',
                          result: {
                            __typename: 'Tweet',
                            rest_id: '88002',
                            details: { full_text: 'Pre-sync SSR post', created_at_ms: 1796843315000 },
                            core: {
                              user_results: {
                                result: {
                                  __typename: 'User',
                                  rest_id: '8802',
                                  core: { name: 'Window User', screen_name: 'window_user' },
                                  relationship_counts: { followers: 500, following: 50 },
                                  tweet_counts: { tweets: 100 },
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
    const windowCfg = structuredClone(cfg);
    windowCfg.rules.highFrequency = {
      ...windowCfg.rules.highFrequency,
      enabled: true,
      slidingWindowEnabled: true,
      slidingWindowHours: 24,
      slidingWindowMaxTweets: 5,
    };
    processGraphqlResponsePayload(
      timelinePayload,
      'SSR_RELAY',
      '/home',
      windowCfg,
      snap,
      windowTracker,
      undefined,
      { copypastaTracker, recordInWindow: false }
    );
    expect(windowTracker.count('8802', 24, 1796843315000)).toBe(0);
    processGraphqlResponsePayload(
      timelinePayload,
      'SSR_RELAY',
      '/home',
      windowCfg,
      snap,
      windowTracker,
      undefined,
      { copypastaTracker, recordInWindow: true }
    );
    expect(windowTracker.count('8802', 24, 1796843315000)).toBe(1);
  });
});

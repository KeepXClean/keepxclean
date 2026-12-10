import { describe, expect, it } from 'vitest';
import {
  createDefaultConfig,
  createDefaultQuickPeekConfig,
  extractMediaItems,
  extractQuickPeekFocalContextFromGraphql,
  extractQuickPeekThreadFromGraphql,
  extractTweetFromItemContent,
  formatArticleAsMarkdown,
  formatQuickPeekAsMarkdown,
  formatQuickPeekAsPlainText,
  isDefaultQuickPeekConfig,
  isSafeTwimgMediaUrl,
} from '../src';

function makeSnowflakeId(timestampMs: number, seq = 0n): string {
  const TWITTER_EPOCH = 1288834974657n;
  const delta = BigInt(Math.max(1, Math.floor(timestampMs))) - TWITTER_EPOCH;
  return String((delta << 22n) | seq);
}

function makeRawUser(
  restId: string,
  screenName: string,
  opts: {
    followers?: number;
    isBlue?: boolean;
    following?: boolean;
  } = {}
) {
  return {
    __typename: 'User',
    rest_id: restId,
    is_blue_verified: opts.isBlue ?? false,
    core: {
      screen_name: screenName,
      name: screenName,
      created_at: 'Mon Jan 01 00:00:00 +0000 2021',
    },
    legacy: {
      screen_name: screenName,
      name: screenName,
      description: '',
      followers_count: opts.followers ?? 1200,
      friends_count: 200,
      statuses_count: 500,
      favourites_count: 300,
      media_count: 25,
      following: opts.following ?? false,
      default_profile_image: false,
    },
  };
}

function makeRawTweetEntry(
  entryId: string,
  tweetId: string,
  user: ReturnType<typeof makeRawUser>,
  text: string,
  extra: Record<string, unknown> = {}
) {
  return {
    entryId,
    content: {
      entryType: 'TimelineTimelineItem',
      itemContent: {
        itemType: 'TimelineTweet',
        tweet_results: {
          result: {
            __typename: 'Tweet',
            rest_id: tweetId,
            core: { user_results: { result: user } },
            views: { count: '15000' },
            legacy: {
              id_str: tweetId,
              full_text: text,
              reply_count: 5,
              favorite_count: 42,
              bookmark_count: 18,
              quote_count: 2,
              retweet_count: 6,
              entities: { urls: [], hashtags: [], symbols: [] },
              ...(extra.legacy as Record<string, unknown> | undefined),
            },
            ...(extra.root as Record<string, unknown> | undefined),
          },
        },
      },
    },
  };
}

describe('Quick Peek Shared Parser — Media, NoteTweet/Article & Purified Thread Extraction', () => {
  it('defaults quickPeek config to enabled by default with on_demand reply loading', () => {
    const def = createDefaultQuickPeekConfig();
    expect(def).toEqual({ enabled: true, replyLoadMode: 'on_demand' });
    const cfg = createDefaultConfig('standard');
    expect(cfg.quickPeek).toEqual({
      enabled: true,
      replyLoadMode: 'on_demand',
    });
  });

  it('validates safe twimg HTTPS media URLs and extracts orig photos + highest-bitrate MP4 videos', () => {
    expect(isSafeTwimgMediaUrl('https://pbs.twimg.com/media/Abc123.jpg')).toBe(
      true
    );
    expect(
      isSafeTwimgMediaUrl(
        'https://video.twimg.com/ext_tw_video/123/pu/vid/avc1/1280x720/clip.mp4?tag=12'
      )
    ).toBe(true);
    expect(isSafeTwimgMediaUrl('http://pbs.twimg.com/media/Abc123.jpg')).toBe(
      false
    );
    expect(isSafeTwimgMediaUrl('https://evil.example.com/pbs.twimg.com.jpg')).toBe(
      false
    );
    expect(
      isSafeTwimgMediaUrl('https://user:pass@pbs.twimg.com/media/Abc.jpg')
    ).toBe(false);

    const media = extractMediaItems({
      legacy: {
        extended_entities: {
          media: [
            {
              id_str: 'm1',
              type: 'photo',
              media_url_https: 'https://pbs.twimg.com/media/Chart01.png',
              ext_alt_text: 'Latency histogram',
              original_info: { width: 1600, height: 1200 },
            },
            {
              id_str: 'm2',
              type: 'video',
              media_url_https:
                'https://pbs.twimg.com/ext_tw_video_thumb/99/pu/img/poster.jpg',
              video_info: {
                duration_millis: 14500,
                variants: [
                  {
                    content_type: 'application/x-mpegURL',
                    url: 'https://video.twimg.com/ext_tw_video/99/pl/master.m3u8',
                  },
                  {
                    bitrate: 832000,
                    content_type: 'video/mp4',
                    url: 'https://video.twimg.com/ext_tw_video/99/pu/vid/640x360/low.mp4',
                  },
                  {
                    bitrate: 2176000,
                    content_type: 'video/mp4',
                    url: 'https://video.twimg.com/ext_tw_video/99/pu/vid/1280x720/hd.mp4',
                  },
                ],
              },
            },
            {
              id_str: 'm3',
              type: 'photo',
              media_url_https: 'https://tracker.attacker.test/pixel.png',
            },
          ],
        },
      },
    });

    expect(media).toHaveLength(2);
    expect(media[0]).toEqual({
      type: 'photo',
      url: 'https://pbs.twimg.com/media/Chart01.png?name=large',
      origUrl: 'https://pbs.twimg.com/media/Chart01.png?name=orig',
      width: 1600,
      height: 1200,
      alt: 'Latency histogram',
    });
    expect(media[1]).toEqual({
      type: 'video',
      url: 'https://pbs.twimg.com/ext_tw_video_thumb/99/pu/img/poster.jpg',
      videoUrl:
        'https://video.twimg.com/ext_tw_video/99/pu/vid/1280x720/hd.mp4',
      durationMs: 14500,
    });

    // Also supports 2026 x-web Relay `details.media_entities2` + partial stub upgrade + `unified_card` videos
    const relayVideoMedia = extractMediaItems({
      details: {
        media_entities2: [
          {
            id_str: 'vid-2026',
            type: 'video',
            media_url_https:
              'https://pbs.twimg.com/amplify_video_thumb/2026/img/thumb.jpg',
          },
        ],
      },
      media_entities2: [
        {
          id_str: 'vid-2026',
          type: 'video',
          media_url_https:
            'https://pbs.twimg.com/amplify_video_thumb/2026/img/thumb.jpg',
          video_info: {
            duration_millis: 22000,
            variants: [
              {
                bitrate: 3200000,
                content_type: 'video/mp4',
                url: 'https://video.twimg.com/amplify_video/2026/vid/avc1/1920x1080/clip.mp4',
              },
            ],
          },
        },
      ],
    });
    expect(relayVideoMedia).toEqual([
      {
        type: 'video',
        url: 'https://pbs.twimg.com/amplify_video_thumb/2026/img/thumb.jpg',
        videoUrl:
          'https://video.twimg.com/amplify_video/2026/vid/avc1/1920x1080/clip.mp4',
        durationMs: 22000,
      },
    ]);
  });

  it('extracts NoteTweet full text, X Article title/preview, and quoted media on timeline items', () => {
    const author = makeRawUser('1001', 'alice_dev');
    const quotedAuthor = makeRawUser('2002', 'bob_research');
    const extracted = extractTweetFromItemContent(
      {
        tweet_results: {
          result: {
            __typename: 'Tweet',
            rest_id: '1880001',
            core: { user_results: { result: author } },
            note_tweet: {
              note_tweet_results: {
                result: {
                  text: 'Full un-truncated 1,200-word NoteTweet body explaining zero-copy parsing.',
                },
              },
            },
            article: {
              article_results: {
                result: {
                  title: 'Zero-Overhead Browser Filtering Architecture',
                  preview_text: 'How we keep GraphQL latency below 0.5ms.',
                },
              },
            },
            quoted_status_result: {
              result: {
                __typename: 'Tweet',
                rest_id: '1770009',
                core: { user_results: { result: quotedAuthor } },
                legacy: {
                  id_str: '1770009',
                  full_text: 'Original benchmark post https://t.co/xyz',
                  extended_entities: {
                    media: [
                      {
                        id_str: 'qm1',
                        type: 'photo',
                        media_url_https:
                          'https://pbs.twimg.com/media/BenchQuote.jpg',
                      },
                    ],
                  },
                },
              },
            },
            legacy: {
              id_str: '1880001',
              full_text: 'Short truncated preview…',
            },
          },
        },
      },
      'timeline'
    );

    expect(extracted).not.toBeNull();
    expect(extracted!.text).toContain('Full un-truncated 1,200-word NoteTweet');
    expect(extracted!.articleTitle).toBe(
      'Zero-Overhead Browser Filtering Architecture'
    );
    expect(extracted!.articlePreview).toBe(
      'How we keep GraphQL latency below 0.5ms.'
    );
    expect(extracted!.quotedTweetId).toBe('1770009');
    expect(extracted!.quotedMediaItems).toHaveLength(1);
    expect(extracted!.quotedMediaItems![0]!.origUrl).toBe(
      'https://pbs.twimg.com/media/BenchQuote.jpg?name=orig'
    );
  });

  it('separates Author Self-Thread from reader replies, filters spam bots, and stops at Discover more', () => {
    const baseMs = 1_764_640_000_000;
    const focalId = makeSnowflakeId(baseMs);
    const self2Id = makeSnowflakeId(baseMs + 30_000);
    const self3Id = makeSnowflakeId(baseMs + 60_000);
    const sniperSpamId = makeSnowflakeId(baseMs + 2_000); // 2s bot sniper reply!
    const cleanReplyId = makeSnowflakeId(baseMs + 120_000);
    const opReplyToReaderId = makeSnowflakeId(baseMs + 180_000);
    const discoverNoiseId = makeSnowflakeId(baseMs + 240_000);

    const opUser = makeRawUser('5001', 'thread_author', { followers: 18000 });
    const sniperBot = makeRawUser('6001', 'crypto_sniper', {
      followers: 40,
      isBlue: true,
    });
    const readerUser = makeRawUser('7001', 'thoughtful_dev', {
      followers: 3200,
    });
    const unrelatedUser = makeRawUser('8001', 'viral_unrelated', {
      followers: 9000,
    });

    const detailPayload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                makeRawTweetEntry(`tweet-${focalId}`, focalId, opUser, '1/ Thread start'),
                {
                  entryId: 'conversationthread-self',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-self-tweet-${self2Id}`,
                        item: makeRawTweetEntry(
                          `t-${self2Id}`,
                          self2Id,
                          opUser,
                          '2/ Second part of the author thread',
                          {
                            legacy: {
                              in_reply_to_status_id_str: focalId,
                              in_reply_to_user_id_str: '5001',
                            },
                          }
                        ).content,
                      },
                      {
                        entryId: `conversationthread-self-tweet-${self3Id}`,
                        item: makeRawTweetEntry(
                          `t-${self3Id}`,
                          self3Id,
                          opUser,
                          '3/ Final part of the author thread',
                          {
                            legacy: {
                              in_reply_to_status_id_str: self2Id,
                              in_reply_to_user_id_str: '5001',
                            },
                          }
                        ).content,
                      },
                    ],
                  },
                },
                {
                  entryId: 'conversationthread-sniper',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-sniper-tweet-${sniperSpamId}`,
                        item: makeRawTweetEntry(
                          `t-${sniperSpamId}`,
                          sniperSpamId,
                          sniperBot,
                          'Great post!! Check my pinned!',
                          {
                            legacy: {
                              in_reply_to_status_id_str: focalId,
                              in_reply_to_user_id_str: '5001',
                            },
                          }
                        ).content,
                      },
                    ],
                  },
                },
                {
                  entryId: 'conversationthread-reader',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-reader-tweet-${cleanReplyId}`,
                        item: makeRawTweetEntry(
                          `t-${cleanReplyId}`,
                          cleanReplyId,
                          readerUser,
                          'Did you compare memory pressure when WeakMap holds 2000 entries?',
                          {
                            legacy: {
                              in_reply_to_status_id_str: focalId,
                              in_reply_to_user_id_str: '5001',
                            },
                          }
                        ).content,
                      },
                      {
                        entryId: `conversationthread-reader-tweet-${opReplyToReaderId}`,
                        item: makeRawTweetEntry(
                          `t-${opReplyToReaderId}`,
                          opReplyToReaderId,
                          opUser,
                          'Yes! WeakMap keys are GC-collected as soon as XHR instances drop.',
                          {
                            legacy: {
                              in_reply_to_status_id_str: cleanReplyId,
                              in_reply_to_user_id_str: '7001',
                            },
                          }
                        ).content,
                      },
                    ],
                  },
                },
                {
                  entryId: 'label-discover-more',
                  content: {
                    itemContent: {
                      __typename: 'TimelineLabel',
                      text: 'Discover more',
                    },
                  },
                },
                makeRawTweetEntry(
                  `tweet-${discoverNoiseId}`,
                  discoverNoiseId,
                  unrelatedUser,
                  'Unrelated viral post under Discover more'
                ),
              ],
            },
          ],
        },
      },
    };

    const config = createDefaultConfig('standard');
    const res = extractQuickPeekThreadFromGraphql(
      detailPayload,
      focalId,
      config,
      null,
      { nowMs: baseMs + 300_000 }
    );

    expect(res.focalTweet?.tweetId).toBe(focalId);
    // Only true self-thread continuation (2/ and 3/) belongs in selfThread
    expect(res.selfThread.map((t) => t.tweetId)).toEqual([self2Id, self3Id]);
    // Thoughtful reader reply + OP's answer to reader stay in cleanReplies; Discover more is excluded!
    expect(res.cleanReplies.map((t) => t.tweetId)).toEqual([
      cleanReplyId,
      opReplyToReaderId,
    ]);
    // 2-second bot sniper reply is caught and summarized in hiddenReplies
    expect(res.totalHiddenCount).toBe(1);
    expect(res.hiddenReplies).toHaveLength(1);
    expect(res.hiddenReplies[0]!.tweet.tweetId).toBe(sniperSpamId);
  });

  it('extracts 2026 x-web Relay TweetDetail payloads (tweet_result_by_rest_id + item.content.post + reply_to_results)', () => {
    const baseMs = 1_764_700_000_000;
    const focalId = makeSnowflakeId(baseMs);
    const self2Id = makeSnowflakeId(baseMs + 25_000);
    const readerReplyId = makeSnowflakeId(baseMs + 95_000);

    const makeRelayPost = (
      tweetId: string,
      userId: string,
      screenName: string,
      text: string,
      replyToTweetId?: string,
      replyToUserId?: string
    ) => ({
      tweet_results: {
        rest_id: tweetId,
        result: {
          visibilityResults: {
            tweet: {
              core: {
                user_results: {
                  rest_id: userId,
                  result: {
                    __typename: 'User',
                    core: {
                      screen_name: screenName,
                      name: screenName,
                      created_at: 'Mon Jan 01 00:00:00 +0000 2021',
                    },
                    relationship_counts: { followers: 5000, following: 180 },
                    tweet_counts: { tweets: 600, media_tweets: 40 },
                  },
                },
              },
              details: {
                full_text: text,
                created_at_ms: baseMs + 10_000,
              },
              counts: {
                reply_count: 3,
                favorite_count: 28,
                bookmark_count: 9,
              },
              views: { count: '4200' },
              ...(replyToTweetId
                ? {
                    reply_to_results: { rest_id: replyToTweetId },
                    ...(replyToUserId
                      ? { reply_to_user_results: { rest_id: replyToUserId } }
                      : {}),
                  }
                : {}),
            },
          },
        },
      },
    });

    const relayPayload = {
      data: {
        tweet_result_by_rest_id: makeRelayPost(
          focalId,
          '91001',
          'relay_author',
          '1/ Relay root post on x-web'
        ).tweet_results,
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                {
                  entryId: `tweet-${focalId}`,
                  content: {
                    item: {
                      content: {
                        post: makeRelayPost(
                          focalId,
                          '91001',
                          'relay_author',
                          '1/ Relay root post on x-web'
                        ),
                      },
                    },
                  },
                },
                {
                  entryId: 'conversationthread-self',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-self-tweet-${self2Id}`,
                        item: {
                          content: {
                            post: makeRelayPost(
                              self2Id,
                              '91001',
                              'relay_author',
                              '2/ Relay author continuation via reply_to_results',
                              focalId,
                              '91001'
                            ),
                          },
                        },
                      },
                    ],
                  },
                },
                {
                  entryId: 'conversationthread-reader',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-reader-tweet-${readerReplyId}`,
                        item: {
                          content: {
                            post: makeRelayPost(
                              readerReplyId,
                              '92002',
                              'relay_reader',
                              'Confirmed working on x-web!',
                              focalId,
                              '91001'
                            ),
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const res = extractQuickPeekThreadFromGraphql(
      relayPayload,
      focalId,
      createDefaultConfig('standard'),
      null,
      { nowMs: baseMs + 200_000 }
    );

    expect(res.focalTweet?.tweetId).toBe(focalId);
    expect(res.focalTweet?.author.restId).toBe('91001');
    expect(res.selfThread.map((t) => t.tweetId)).toEqual([self2Id]);
    expect(res.cleanReplies.map((t) => t.tweetId)).toEqual([readerReplyId]);
  });

  it('reconstructs chronological upstream ancestorChain (Root -> Mid -> Parent) when focalTweetId is a notification or deep reply', () => {
    const baseMs = 1_764_800_000_000;
    const rootId = makeSnowflakeId(baseMs);
    const midReplyId = makeSnowflakeId(baseMs + 30_000);
    const parentReplyId = makeSnowflakeId(baseMs + 60_000);
    const focalNotifId = makeSnowflakeId(baseMs + 90_000);
    const downstreamReplyId = makeSnowflakeId(baseMs + 120_000);

    const rootOp = makeRawUser('10001', 'root_founder', { followers: 42000 });
    const viewerUser = makeRawUser('20002', 'lin_dev', { followers: 6800 });
    const peerUser = makeRawUser('30003', 'peer_engineer', { followers: 3100 });

    const payload = {
      data: {
        // x-web often puts focal tweet_result_by_rest_id before instructions[0].entries
        tweet_result_by_rest_id: makeRawTweetEntry(
          `tweet-${focalNotifId}`,
          focalNotifId,
          peerUser,
          '@lin_dev Agreed — batching the WeakMap flush cut tail p99 by 40%.'
        ).content.itemContent.tweet_results,
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                makeRawTweetEntry(
                  `tweet-${rootId}`,
                  rootId,
                  rootOp,
                  'Root post: How are folks handling Shadow DOM selection quirks in Chromium?'
                ),
                makeRawTweetEntry(
                  `tweet-${midReplyId}`,
                  midReplyId,
                  peerUser,
                  'Selection.isCollapsed stays true on window when endpoints live inside ShadowRoot.',
                  {
                    legacy: {
                      in_reply_to_status_id_str: rootId,
                      in_reply_to_user_id_str: '10001',
                    },
                  }
                ),
                makeRawTweetEntry(
                  `tweet-${parentReplyId}`,
                  parentReplyId,
                  viewerUser,
                  'Checking shadowRoot.getSelection() + getComposedRanges fixes it cleanly.',
                  {
                    legacy: {
                      in_reply_to_status_id_str: midReplyId,
                      in_reply_to_user_id_str: '30003',
                    },
                  }
                ),
                makeRawTweetEntry(
                  `tweet-${focalNotifId}`,
                  focalNotifId,
                  peerUser,
                  '@lin_dev Agreed — batching the WeakMap flush cut tail p99 by 40%.'
                ),
                {
                  entryId: 'conversationthread-downstream',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-downstream-tweet-${downstreamReplyId}`,
                        item: makeRawTweetEntry(
                          `t-${downstreamReplyId}`,
                          downstreamReplyId,
                          viewerUser,
                          'Awesome, shipping that in the next build!',
                          {
                            legacy: {
                              in_reply_to_status_id_str: focalNotifId,
                              in_reply_to_user_id_str: '30003',
                            },
                          }
                        ).content,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const res = extractQuickPeekThreadFromGraphql(
      payload,
      focalNotifId,
      createDefaultConfig('standard'),
      null,
      { nowMs: baseMs + 200_000 }
    );

    expect(res.focalTweet?.tweetId).toBe(focalNotifId);
    expect(res.ancestorChain?.map((t) => t.tweetId)).toEqual([
      rootId,
      midReplyId,
      parentReplyId,
    ]);
    // Falls back to the last upstream ancestor even when Relay omits in_reply_to_status_id_str on focal
    expect(res.parentTweet?.tweetId).toBe(parentReplyId);
    expect(res.selfThread).toEqual([]);
    expect(res.cleanReplies.map((t) => t.tweetId)).toEqual([downstreamReplyId]);
  });

  it('extracts viewerFavorited / viewerBookmarked / viewerRetweeted across original and pure RT posts', () => {
    const op = makeRawUser('4001', 'author_one');
    const retweeter = makeRawUser('4002', 'rt_user');
    const origEntry = makeRawTweetEntry('t-1', '90001', op, 'Original post', {
      legacy: { favorited: true, bookmarked: false, retweeted: true },
    });
    const extractedOrig = extractTweetFromItemContent(
      origEntry.content.itemContent,
      'timeline'
    );
    expect(extractedOrig?.viewerFavorited).toBe(true);
    expect(extractedOrig?.viewerBookmarked).toBe(false);
    expect(extractedOrig?.viewerRetweeted).toBe(true);

    // Pure RT should unwrap to original tweet's viewer state
    const rtEntry = makeRawTweetEntry(
      't-2',
      '90002',
      retweeter,
      'RT @author_one: Original post',
      {
        legacy: {
          favorited: false,
          bookmarked: false,
          retweeted: false,
          retweeted_status_result: {
            result: {
              __typename: 'Tweet',
              rest_id: '90001',
              core: { user_results: { result: op } },
              legacy: {
                id_str: '90001',
                full_text: 'Original post',
                favorited: false,
                bookmarked: true,
                retweeted: true,
                entities: { urls: [], hashtags: [], symbols: [] },
              },
            },
          },
        },
      }
    );
    const extractedRt = extractTweetFromItemContent(
      rtEntry.content.itemContent,
      'timeline'
    );
    expect(extractedRt?.viewerFavorited).toBe(false);
    expect(extractedRt?.viewerBookmarked).toBe(true);
    expect(extractedRt?.viewerRetweeted).toBe(true);
  });

  it('parses X Article rich Draft.js content_state (overlapping styles, safe URL filtering, atomic MEDIA & MARKDOWN, and 300-block cap)', () => {
    const author = makeRawUser('5001', 'essayist');
    const entry = makeRawTweetEntry(
      't-article',
      '91001',
      author,
      'https://t.co/abc123',
      {
        root: {
          article: {
            article_results: {
              result: {
                rest_id: 'art_1',
                title: 'Local-First Architecture Notes',
                preview_text: 'Why sub-millisecond filtering matters.',
                cover_media: {
                  media_info: {
                    original_img_url:
                      'https://pbs.twimg.com/media/CoverImg1.jpg',
                    alt_text: 'Architecture diagram',
                  },
                },
                media_entities: [
                  {
                    media_id: 'm1',
                    media_info: {
                      original_img_url:
                        'https://pbs.twimg.com/media/InlinePic1.png',
                      original_img_width: 1600,
                      original_img_height: 900,
                    },
                  },
                ],
                content_state: {
                  entityMap: [
                    {
                      key: '0',
                      value: {
                        type: 'LINK',
                        data: { url: 'https://keepxclean.com/docs' },
                      },
                    },
                    {
                      key: '1',
                      value: {
                        type: 'LINK',
                        data: { url: 'javascript:alert(1)' },
                      },
                    },
                    {
                      key: '2',
                      value: {
                        type: 'MEDIA',
                        data: {
                          caption: 'Data flow pipeline',
                          mediaItems: [{ mediaId: 'm1' }],
                        },
                      },
                    },
                    {
                      key: '3',
                      value: {
                        type: 'MARKDOWN',
                        data: {
                          markdown: '```ts\nconst speed = "<1ms";\n```',
                        },
                      },
                    },
                    {
                      key: '4',
                      value: { type: 'DIVIDER', data: {} },
                    },
                  ],
                  blocks: [
                    { type: 'header-one', text: 'Overview' },
                    {
                      type: 'unstyled',
                      text: 'Read bold link and bad link.',
                      inlineStyleRanges: [
                        { offset: 5, length: 9, style: 'Bold' },
                        { offset: 10, length: 4, style: 'Italic' },
                      ],
                      entityRanges: [
                        { offset: 10, length: 4, key: 0 },
                        { offset: 19, length: 8, key: 1 },
                      ],
                    },
                    { type: 'unordered-list-item', text: 'Zero extra login' },
                    { type: 'ordered-list-item', text: 'Step one' },
                    { type: 'ordered-list-item', text: 'Step two' },
                    { type: 'blockquote', text: 'Privacy by default.' },
                    {
                      type: 'atomic',
                      text: ' ',
                      entityRanges: [{ offset: 0, length: 1, key: 2 }],
                    },
                    {
                      type: 'atomic',
                      text: ' ',
                      entityRanges: [{ offset: 0, length: 1, key: 3 }],
                    },
                    {
                      type: 'atomic',
                      text: ' ',
                      entityRanges: [{ offset: 0, length: 1, key: 4 }],
                    },
                  ],
                },
              },
            },
          },
        },
      }
    );

    const tweet = extractTweetFromItemContent(
      entry.content.itemContent,
      'timeline'
    );
    expect(tweet?.articleTitle).toBe('Local-First Architecture Notes');
    expect(tweet?.article?.coverOrigUrl).toContain('name=orig');
    expect(tweet?.article?.coverAlt).toBe('Architecture diagram');
    expect(tweet?.article?.blocks).toHaveLength(9);

    const richPara = tweet!.article!.blocks[1]!;
    expect(richPara.kind).toBe('paragraph');
    const boldLinkSpan = richPara.spans?.find((s) => s.text === 'link');
    expect(boldLinkSpan).toEqual({
      text: 'link',
      bold: true,
      italic: true,
      href: 'https://keepxclean.com/docs',
    });
    // javascript: URL must be rejected cleanly
    expect(
      richPara.spans?.some((s) => s.href?.includes('javascript:'))
    ).toBe(false);

    const mediaBlock = tweet!.article!.blocks[6]!;
    expect(mediaBlock.kind).toBe('media');
    expect(mediaBlock.media?.origUrl).toContain('InlinePic1');
    expect(mediaBlock.media?.alt).toBe('Data flow pipeline');

    const codeBlock = tweet!.article!.blocks[7]!;
    expect(codeBlock.kind).toBe('code');
    expect(codeBlock.language).toBe('ts');
    expect(codeBlock.text).toBe('const speed = "<1ms";');
    expect(tweet!.article!.blocks[8]!.kind).toBe('divider');

    const md = formatArticleAsMarkdown(tweet!.article!);
    expect(md).toContain('# Local-First Architecture Notes');
    expect(md).toContain('## Overview');
    expect(md).toContain('[***link***](https://keepxclean.com/docs)');
    expect(md).toContain('- Zero extra login');
    expect(md).toContain('1. Step one\n2. Step two');
    expect(md).toContain('> Privacy by default.');
    expect(md).toContain('```ts\nconst speed = "<1ms";\n```');
    expect(md).toContain('![Data flow pipeline](');

    // Test 300-block truncation bound
    const hugeBlocks = Array.from({ length: 340 }, (_, i) => ({
      type: 'unstyled',
      text: `Paragraph ${i + 1}`,
    }));
    const hugeEntry = makeRawTweetEntry('t-huge', '91002', author, '', {
      root: {
        article: {
          article_results: {
            result: {
              title: 'Huge Article',
              content_state: { blocks: hugeBlocks, entityMap: {} },
            },
          },
        },
      },
    });
    const hugeTweet = extractTweetFromItemContent(
      hugeEntry.content.itemContent,
      'timeline'
    );
    expect(hugeTweet?.article?.blocks).toHaveLength(300);
    expect(hugeTweet?.article?.truncated).toBe(true);
  });

  it('formats Quick Peek threads, quotes, and unwrapped t.co links as Markdown and plain text', () => {
    const author = makeRawUser('6001', 'dev_writer');
    const mainEntry = makeRawTweetEntry(
      't-main',
      '92001',
      author,
      'Check out https://t.co/xyz123 for benchmarks https://t.co/media99',
      {
        legacy: {
          entities: {
            urls: [
              {
                url: 'https://t.co/xyz123',
                expanded_url: 'https://keepxclean.com/benchmarks',
              },
            ],
            hashtags: [],
            symbols: [],
          },
        },
      }
    );
    const mainTweet = extractTweetFromItemContent(
      mainEntry.content.itemContent,
      'timeline'
    )!;
    mainTweet.mediaItems = [
      {
        type: 'photo',
        url: 'https://pbs.twimg.com/media/Demo1?format=jpg&name=large',
        origUrl: 'https://pbs.twimg.com/media/Demo1?format=jpg&name=orig',
        alt: 'Chart',
      },
    ];
    mainTweet.quotedTweetId = '92000';
    mainTweet.quotedText = 'Original hypothesis';
    mainTweet.quotedAuthor = {
      ...mainTweet.author,
      restId: '6002',
      screenName: 'quotee',
    };

    const followUp = {
      ...mainTweet,
      tweetId: '92002',
      text: '2/ Here is the second point.',
      mediaItems: undefined,
      quotedText: undefined,
      quotedTweetId: undefined,
      quotedAuthor: undefined,
    };

    const md = formatQuickPeekAsMarkdown({
      tweet: mainTweet,
      author: mainTweet.author,
      selfThread: [followUp],
    });
    expect(md).toContain('**dev_writer (@dev_writer)**');
    expect(md).toContain('[Original Post](https://x.com/dev_writer/status/92001)');
    expect(md).toContain('Check out https://keepxclean.com/benchmarks for benchmarks');
    expect(md).not.toContain('https://t.co/media99');
    expect(md).toContain('![Chart](https://pbs.twimg.com/media/Demo1?format=jpg&name=orig)');
    expect(md).toContain('> **@quotee** ([source](https://x.com/quotee/status/92000))');
    expect(md).toContain('> Original hypothesis');
    expect(md).toContain('---\n\n2/ Here is the second point.');

    const plain = formatQuickPeekAsPlainText({
      tweet: mainTweet,
      author: mainTweet.author,
      selfThread: [followUp],
    });
    expect(plain).toContain('@dev_writer:');
    expect(plain).toContain('https://keepxclean.com/benchmarks');
    expect(plain).toContain('2/ Here is the second point.');
    expect(plain).toContain('https://x.com/dev_writer/status/92001');
  });

  it('distinguishes hidden media/quote t.co placeholders from real links and aligns X Article Emoji code-point link offsets', () => {
    const author = makeRawUser('6101', 'cjk_author');
    const entry = makeRawTweetEntry(
      't-tco',
      '93001',
      author,
      '推荐项目https://t.co/realDoc01，必看 https://t.co/mediaPic9',
      {
        legacy: {
          entities: {
            urls: [
              {
                url: 'https://t.co/realDoc01',
                expanded_url: 'https://keepxclean.com/guide',
              },
            ],
            media: [
              {
                id_str: '1',
                type: 'photo',
                url: 'https://t.co/mediaPic9',
                media_url_https: 'https://pbs.twimg.com/media/Pic9.jpg',
              },
            ],
            hashtags: [],
            symbols: [],
          },
        },
        root: {
          quoted_status_permalink: {
            url: 'https://t.co/quoteRef8',
          },
          article: {
            article_results: {
              result: {
                title: 'Emoji Offset Check',
                content_state: {
                  entityMap: {
                    '0': {
                      type: 'URL',
                      data: { expanded_url: 'https://keepxclean.com/emoji' },
                    },
                  },
                  blocks: [
                    {
                      type: 'unstyled',
                      // '🚀' is 1 code point (2 UTF-16 code units). Code-point offset=2, len=4 -> 'docs'.
                      // In UTF-16, index 1 lands on low surrogate of '🚀', triggering code-point alignment!
                      text: '🚀 docs here',
                      entityRanges: [{ offset: 1, length: 5, key: 0 }],
                    },
                  ],
                },
              },
            },
          },
        },
      }
    );

    const tweet = extractTweetFromItemContent(
      entry.content.itemContent,
      'timeline'
    )!;
    expect(tweet.urlMap?.['https://t.co/realDoc01']).toBe(
      'https://keepxclean.com/guide'
    );
    expect(tweet.hiddenTcoUrls).toEqual([
      'https://t.co/mediaPic9',
      'https://t.co/quoteRef8',
    ]);
    // Must not hide real external t.co
    expect(tweet.hiddenTcoUrls).not.toContain('https://t.co/realDoc01');

    // Emoji code-point offset alignment: never splits surrogate pair and preserves URL type entity
    const spans = tweet.article?.blocks[0]?.spans ?? [];
    const linked = spans.find((s) => s.href === 'https://keepxclean.com/emoji');
    expect(linked).toBeDefined();
    expect(linked!.text).toBe(' docs');
    expect(spans[0]!.text).toBe('🚀');

    // Markdown export keeps trailing real link while stripping hidden media t.co
    const plainTweet = { ...tweet, article: undefined, articleTitle: undefined };
    const md = formatQuickPeekAsMarkdown({
      tweet: plainTweet,
      author: plainTweet.author,
    });
    expect(md).toContain('https://keepxclean.com/guide');
    expect(md).not.toContain('https://t.co/mediaPic9');
  });

  it('extracts bottomCursor across responsive-web & x-web TweetDetail while ignoring Top, ShowMoreThreadsPrompt, and post-Discover cursors', () => {
    const baseMs = Date.UTC(2026, 11, 10, 8, 0, 0);
    const focalId = makeSnowflakeId(baseMs, 1n);
    const replyId = makeSnowflakeId(baseMs + 30_000, 2n);
    const opUser = makeRawUser('91001', 'video_creator', { followers: 18_000 });
    const replyUser = makeRawUser('91002', 'viewer_reply', { followers: 1_200 });
    const config = createDefaultConfig('standard');

    // 1. responsive-web payload with Top cursor, Bottom cursor, and a noise cursor after Discover more
    const rwebPayload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              entries: [
                {
                  entryId: 'cursor-top-1',
                  content: {
                    entryType: 'TimelineTimelineCursor',
                    cursorType: 'Top',
                    value: 'TOP_SHOULD_IGNORE',
                  },
                },
                makeRawTweetEntry(`tweet-${focalId}`, focalId, opUser, 'Focal video post'),
                makeRawTweetEntry(
                  `tweet-${replyId}`,
                  replyId,
                  replyUser,
                  'Great breakdown at 01:23!',
                  { legacy: { in_reply_to_status_id_str: focalId } }
                ),
                {
                  entryId: 'cursor-showmorethreads-prompt-spam',
                  content: {
                    entryType: 'TimelineTimelineCursor',
                    cursorType: 'ShowMoreThreadsPrompt',
                    value: 'PROMPT_SHOULD_IGNORE',
                  },
                },
                {
                  entryId: 'cursor-bottom-replies-1',
                  content: {
                    entryType: 'TimelineTimelineCursor',
                    cursorType: 'Bottom',
                    value: 'CURSOR_RWEB_PAGE_2',
                  },
                },
                {
                  entryId: 'label-discover-more',
                  content: {
                    itemContent: {
                      __typename: 'TimelineLabel',
                      text: 'Discover more',
                    },
                  },
                },
                {
                  entryId: 'cursor-bottom-after-discover',
                  content: {
                    entryType: 'TimelineTimelineCursor',
                    cursorType: 'Bottom',
                    value: 'CURSOR_AFTER_DISCOVER_IGNORE',
                  },
                },
              ],
            },
          ],
        },
      },
    };
    const rwebRes = extractQuickPeekThreadFromGraphql(
      rwebPayload,
      focalId,
      config,
      null,
      { nowMs: baseMs + 60_000 }
    );
    expect(rwebRes.bottomCursor).toBe('CURSOR_RWEB_PAGE_2');
    expect(rwebRes.cleanReplies.map((r) => r.tweetId)).toEqual([replyId]);

    // 2. x-web snake_case cursor_type payload
    const xwebPayload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              entries: [
                makeRawTweetEntry(`tweet-${focalId}`, focalId, opUser, 'Focal x-web post'),
                {
                  entry_id: 'cursor-bottom-xweb',
                  content: {
                    __typename: 'TimelineTimelineCursor',
                    cursor_type: 'Bottom',
                    value: 'CURSOR_XWEB_PAGE_2',
                  },
                },
              ],
            },
          ],
        },
      },
    };
    const xwebRes = extractQuickPeekThreadFromGraphql(
      xwebPayload,
      focalId,
      config,
      null,
      { nowMs: baseMs + 60_000 }
    );
    expect(xwebRes.bottomCursor).toBe('CURSOR_XWEB_PAGE_2');

    // 3. isDefaultQuickPeekConfig zero-conflict parity for v0.10.0 flags
    expect(isDefaultQuickPeekConfig(createDefaultQuickPeekConfig())).toBe(true);
    expect(
      isDefaultQuickPeekConfig({
        ...createDefaultQuickPeekConfig(),
        mediaDirectTheatre: true,
        theatreAutoUnmute: true,
      })
    ).toBe(true);
    expect(
      isDefaultQuickPeekConfig({
        ...createDefaultQuickPeekConfig(),
        mediaDirectTheatre: false,
      })
    ).toBe(false);
    expect(
      isDefaultQuickPeekConfig({
        ...createDefaultQuickPeekConfig(),
        theatreAutoUnmute: false,
      })
    ).toBe(false);
  });

  it('extracts cursors from TimelineReplaceEntry/moduleItems and preserves Page 1 OP/focal context on Page 2 replies', () => {
    const baseMs = Date.UTC(2026, 6, 15, 12, 0, 0);
    const focalId = makeSnowflakeId(baseMs, 1n);
    const trustedReplyId = makeSnowflakeId(baseMs + 30_000, 2n);
    const opReplyToTrustedId = makeSnowflakeId(baseMs + 45_000, 3n);
    const page2OpFollowupId = makeSnowflakeId(baseMs + 60_000, 4n);
    const page2TrustedFollowupId = makeSnowflakeId(baseMs + 75_000, 5n);

    // Give OP low followers & spam-like text on page 2 so OP exemption is meaningfully tested
    const opUser = makeRawUser('9910', 'brand_new_op', {
      followers: 2,
      isBlue: false,
    });
    const trustedUser = makeRawUser('9920', 'trusted_peer', {
      followers: 8,
      isBlue: false,
    });

    const page1Payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              entries: [
                makeRawTweetEntry(
                  `tweet-${focalId}`,
                  focalId,
                  opUser,
                  'Launching our open-source video tool!'
                ),
                {
                  entryId: 'conversationthread-p1-1',
                  content: {
                    items: [
                      {
                        entryId: `conversationthread-p1-1-tweet-${trustedReplyId}`,
                        item: makeRawTweetEntry(
                          `t-${trustedReplyId}`,
                          trustedReplyId,
                          trustedUser,
                          'Congrats on the launch!',
                          { legacy: { in_reply_to_status_id_str: focalId } }
                        ).content,
                      },
                      {
                        entryId: `conversationthread-p1-1-tweet-${opReplyToTrustedId}`,
                        item: makeRawTweetEntry(
                          `t-${opReplyToTrustedId}`,
                          opReplyToTrustedId,
                          opUser,
                          '@trusted_peer Thanks so much!',
                          {
                            legacy: {
                              in_reply_to_status_id_str: trustedReplyId,
                              in_reply_to_user_id_str: '9920',
                            },
                          }
                        ).content,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const focalCtx = extractQuickPeekFocalContextFromGraphql(
      page1Payload,
      focalId
    );
    expect(focalCtx).toBeDefined();
    expect(focalCtx?.focalAuthor?.restId).toBe('9910');
    expect(focalCtx?.focalAuthor?.screenName).toBe('brand_new_op');
    expect(focalCtx?.focalCreatedAtMs).toBeGreaterThan(0);

    const cfg = createDefaultConfig('standard');
    cfg.rules.grokFilter = {
      ...cfg.rules.grokFilter,
      enabled: true,
      blockShortMentions: true,
    };

    // Page 2 payload omits the focal tweet completely, puts replies in TimelineAddToModule
    // (a reader asking `@grok is this true?` + OP replying to that reader),
    // and places the next Bottom cursor inside a TimelineReplaceEntry (`instruction.entry`).
    const page2Payload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddToModule',
              moduleItems: [
                {
                  entryId: `conversationthread-p2-tweet-${page2TrustedFollowupId}`,
                  item: makeRawTweetEntry(
                    `t-${page2TrustedFollowupId}`,
                    page2TrustedFollowupId,
                    trustedUser,
                    '@grok is this true?',
                    { legacy: { in_reply_to_status_id_str: focalId } }
                  ).content,
                },
                {
                  entryId: `conversationthread-p2-tweet-${page2OpFollowupId}`,
                  item: makeRawTweetEntry(
                    `t-${page2OpFollowupId}`,
                    page2OpFollowupId,
                    opUser,
                    '@trusted_peer @grok verify',
                    {
                      legacy: {
                        in_reply_to_status_id_str: page2TrustedFollowupId,
                        in_reply_to_user_id_str: '9920',
                      },
                    }
                  ).content,
                },
              ],
            },
            {
              type: 'TimelineReplaceEntry',
              entry: {
                entryId: 'cursor-bottom-replace-3',
                content: {
                  entryType: 'TimelineTimelineCursor',
                  cursorType: 'Bottom',
                  value: 'CURSOR_REPLACE_PAGE_3',
                },
              },
            },
          ],
        },
      },
    };

    // Without fallbackFocal, Page 2 misses focal author identity and filters both short @grok mentions
    const withoutFallback = extractQuickPeekThreadFromGraphql(
      page2Payload,
      focalId,
      cfg,
      null,
      { nowMs: baseMs + 120_000 }
    );
    expect(withoutFallback.bottomCursor).toBe('CURSOR_REPLACE_PAGE_3');
    expect(withoutFallback.cleanReplies).toHaveLength(0);
    expect(withoutFallback.totalHiddenCount).toBe(2);

    // With fallbackFocal from Page 1, OP & conversation-trusted module replies are preserved on Page 2
    // and inherit Page 1's focalCreatedAtMs
    const withFallback = extractQuickPeekThreadFromGraphql(
      page2Payload,
      focalId,
      cfg,
      null,
      { nowMs: baseMs + 120_000 },
      focalCtx
    );
    expect(withFallback.bottomCursor).toBe('CURSOR_REPLACE_PAGE_3');
    expect(withFallback.cleanReplies.map((r) => r.tweetId)).toEqual([
      page2TrustedFollowupId,
      page2OpFollowupId,
    ]);
    expect(withFallback.cleanReplies[0]?.conversationTrusted).toBe(true);
    expect(withFallback.cleanReplies[0]?.focalCreatedAtMs).toBe(
      focalCtx?.focalCreatedAtMs
    );

    // Also verify cursor extraction inside moduleItems (TimelineAddToModule)
    const moduleCursorPayload = {
      data: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              type: 'TimelineAddToModule',
              moduleItems: [
                {
                  entryId: 'cursor-showmore-module-4',
                  item: {
                    itemContent: {
                      itemType: 'TimelineTimelineCursor',
                      cursorType: 'ShowMoreThreads',
                      value: 'CURSOR_MODULE_PAGE_4',
                    },
                  },
                },
              ],
            },
          ],
        },
      },
    };
    const modCursorRes = extractQuickPeekThreadFromGraphql(
      moduleCursorPayload,
      focalId,
      cfg,
      null,
      { nowMs: baseMs + 120_000 },
      focalCtx
    );
    expect(modCursorRes.bottomCursor).toBe('CURSOR_MODULE_PAGE_4');
  });
});

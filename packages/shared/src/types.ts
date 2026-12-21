export type FilterPresetId = 'light' | 'standard' | 'strict' | 'custom';

export type SupportedLocale =
  | 'en'
  | 'zh-CN'
  | 'zh-TW'
  | 'ja'
  | 'ko'
  | 'es'
  | 'pt'
  | 'fr'
  | 'de'
  | 'ru';

export type UILocaleSetting = 'auto' | SupportedLocale;

export type UIThemeSetting = 'light' | 'dark' | 'system';

export type InterceptionMode = 'strip' | 'collapse';

export type NativeXSyncMode = 'none' | 'mute' | 'block';

export type TimedMutePreset = 'permanent' | '24h' | '7d' | '30d';

export type CloudKeywordPackCategory =
  | 'cliche'
  | 'crypto'
  | 'follow'
  | 'nsfw'
  | 'scam';

export type TweetScene =
  | 'timeline'
  | 'reply'
  | 'search'
  | 'profile'
  | 'bookmarks'
  | 'notifications';

export type TimelineFeed =
  | 'for_you'
  | 'following'
  | 'lists'
  | 'communities'
  | 'explore';

export type SceneModeKey =
  | 'for_you'
  | 'following'
  | 'lists'
  | 'communities'
  | 'explore'
  | 'reply'
  | 'search';

export type SceneModeOverride = 'inherit' | 'collapse' | 'strip' | 'bypass';

export type KeywordMatchScope = 'text' | 'bio' | 'name' | 'url';

export type LanguageFilterMode = 'allow' | 'block';

export type BlockReasonTag =
  | 'spam'
  | 'nsfw'
  | 'scam'
  | 'ad'
  | 'bot'
  | 'impersonation'
  | 'ai_slop'
  | 'crypto_shill'
  | 'other';

export type ObjectiveBlockReasonTag = Exclude<BlockReasonTag, 'other'>;

export const OBJECTIVE_BLOCK_REASON_TAGS: readonly ObjectiveBlockReasonTag[] = [
  'spam',
  'nsfw',
  'scam',
  'ad',
  'bot',
  'impersonation',
  'ai_slop',
  'crypto_shill',
] as const;

export type AccountNoteColor = 'emerald' | 'amber' | 'violet' | 'sky' | 'rose';

export const ACCOUNT_NOTE_COLORS: readonly AccountNoteColor[] = [
  'emerald',
  'amber',
  'violet',
  'sky',
  'rose',
] as const;

export type AccountNotePresetId =
  | 'gem'
  | 'clown'
  | 'ai_matrix'
  | 'marketing'
  | 'watch'
  | 'custom';

export const ACCOUNT_NOTE_PRESET_IDS: readonly AccountNotePresetId[] = [
  'gem',
  'clown',
  'ai_matrix',
  'marketing',
  'watch',
  'custom',
] as const;

export interface AccountNoteEvidence {
  tweetId: string;
  authorScreenName: string;
  snippet: string;
  capturedAt: number;
}

export interface AccountNoteEntry {
  uid: string;
  screenName: string;
  name?: string;
  avatarUrl?: string;
  presetId: AccountNotePresetId;
  label: string;
  color: AccountNoteColor;
  memo?: string;
  evidence?: AccountNoteEvidence;
  updatedAt: number;
}

export interface ProtectedAnchor {
  uid: string;
  screenName: string;
  name: string;
  followersCount: number;
  avatarUrl?: string;
  avatarDhash?: string;
  pinned?: boolean;
  updatedAt?: number;
}

export interface HandleHistoryRecord {
  current: string;
  previous: Array<{ screenName: string; seenAt: number }>;
  updatedAt: number;
}

export type ImpersonationSignalKind =
  | 'handle_confusable'
  | 'handle_affix'
  | 'name_lure'
  | 'avatar_clone'
  | 'crowd_consensus';

export interface ImpersonatedTargetInfo {
  uid: string;
  screenName: string;
  name?: string;
  followersCount?: number;
  source: 'local_radar' | 'crowd_consensus';
  signal?: ImpersonationSignalKind;
}

export type ParodyDeclarationLabel = 'Parody' | 'Commentary' | 'Fan';

export type AuthorXRayBadgeKind = 'positive' | 'neutral' | 'warning' | 'danger';

export type AuthorXRayBadgeId =
  | 'high_listed'
  | 'veteran_account'
  | 'young_account'
  | 'renamed_handle'
  | 'hyper_poster'
  | 'mutual_farm'
  | 'blue_paid'
  | 'org_verified'
  | 'parody_declared'
  | 'affiliated_org'
  | 'impersonation_risk';

export interface AuthorXRayBadge {
  id: AuthorXRayBadgeId;
  label: string;
  kind: AuthorXRayBadgeKind;
  detail?: string;
}

export interface AuthorXRayReport {
  badges: AuthorXRayBadge[];
  previousHandles: string[];
  impersonatedTarget?: ImpersonatedTargetInfo;
  listedCount: number;
  verificationSummary: 'business' | 'government' | 'blue_paid' | 'none';
}

export type PostSignalSensitivity = 'strict' | 'balanced' | 'broad';

export type TelemetryStripMode = 'always_main' | 'signals_only' | 'off';

export type ReplyRestrictionKind =
  | 'following'
  | 'mentioned'
  | 'subscribers'
  | 'verified'
  | 'community';

export type PostXRaySignalId =
  | 'early_breakout'
  | 'bookmark_gem'
  | 'low_reply_viral'
  | 'has_community_note'
  | 'sniper_reply'
  | 'late_copypasta'
  | 'rage_bait'
  | 'hollow_likes'
  | 'affiliate_link'
  | 'reply_restricted'
  | 'old_post'
  | 'edited_post';

export type PostXRaySegmentTone = 'positive' | 'warning' | 'danger' | 'neutral';

export interface PostXRaySignalItem {
  id: PostXRaySignalId;
  label: string;
  tone: PostXRaySegmentTone;
  detail?: string;
  inline: boolean;
}

export interface UnwoundUrlInfo {
  url: string;
  domain: string;
  isAffiliate: boolean;
  affiliateHint?: string;
}

export interface CopypastaSourceInfo {
  screenName: string;
  tweetId: string;
  deltaMinutes: number;
}

export interface PostXRayReport {
  ageMs: number;
  ageMinutes: number;
  viewsPerMinute: number;
  velocityDisplay: string;
  reachRatio: number;
  reachDisplay: string;
  bookmarkToLikeRatio: number;
  bookmarkRatioDisplay: string;
  engagementRate: number;
  engagementRateDisplay: string;
  primaryDomain?: string;
  affiliateParams?: string[];
  unwoundUrls: UnwoundUrlInfo[];
  signals: PostXRaySignalItem[];
  inlineSignals: PostXRaySignalItem[];
  isEarlyBreakout: boolean;
  isBookmarkGem: boolean;
  isLowReplyViral: boolean;
  hasCommunityNote?: boolean;
  editCount?: number;
  replyRestriction?: ReplyRestrictionKind;
  oldPostYears?: number;
  isQuotedOldPost?: boolean;
  replyLatencyMs?: number;
  copypastaSource?: CopypastaSourceInfo;
}

export interface TopSignalEntry {
  tweetId: string;
  authorUid: string;
  authorScreenName: string;
  authorName: string;
  authorAvatar?: string;
  authorFollowers: number;
  textSnippet: string;
  publishedAtMs: number;
  capturedAtMs: number;
  updatedAtMs: number;
  scene: TweetScene;
  isEarlyBreakout: boolean;
  isBookmarkGem: boolean;
  isLowReplyViral?: boolean;
  reachRatio: number;
  bookmarkToLikeRatio: number;
  viewsPerMinute: number;
  viewCount: number;
  favoriteCount: number;
  bookmarkCount: number;
  replyCount?: number;
  primaryDomain?: string;
  pinned?: boolean;
}

export interface AboutAccountRecord {
  uid: string;
  screenName: string;
  basedIn?: string;
  createdCountry?: string;
  usernameChangeCount?: number;
  lastUsernameChangedAt?: string;
  verifiedSince?: string;
  verifiedSinceMs?: number;
  isDormantTakeoverSuspect?: boolean;
  fetchedAt: number;
}

export interface AuthorContentDiet {
  sampleCount: number;
  originalPct: number;
  retweetPct: number;
  replyPct: number;
  externalLinkPct: number;
}

export interface PostXRayConfig {
  telemetryMode: TelemetryStripMode;
  enablePositiveSignals: boolean;
  sensitivity: PostSignalSensitivity;
  enableForensicSignals: boolean;
  captureTopSignals: boolean;
}

export interface UICleanConfig {
  hideSidebarTrends: boolean;
  hideSidebarWhoToFollow: boolean;
  hideFloatingGrok: boolean;
  hideLeftNavBloat?: boolean;
  defaultFollowingTab?: boolean;
  hideRepostsInFollowing?: boolean;
  /** Hides the right-sidebar "Subscribe to Premium" / Verified upsell card. Omitted = off. */
  hideSidebarPremium?: boolean;
  /** Native left-rail entries to hide individually. Omitted or empty = show all. */
  hiddenLeftNavItems?: LeftNavItemId[];
}

export const LEFT_NAV_ITEM_IDS = [
  'home',
  'explore',
  'notifications',
  'messages',
  'calls',
  'history',
  'creatorStudio',
  'articles',
  'profile',
  'more',
  'postButton',
] as const;

export type LeftNavItemId = (typeof LEFT_NAV_ITEM_IDS)[number];

export type QuickPeekReplyLoadMode = 'on_demand' | 'auto';

export type QuickPeekCopyFormat = 'markdown' | 'plain';

export type QuickPeekPlaybackRate = 0.75 | 1 | 1.25 | 1.5 | 2;

export type NativeTweetActionKind =
  | 'favorite'
  | 'unfavorite'
  | 'bookmark'
  | 'unbookmark'
  | 'retweet'
  | 'unretweet';

export interface QuickPeekConfig {
  enabled: boolean;
  replyLoadMode: QuickPeekReplyLoadMode;
  copyFormat?: QuickPeekCopyFormat;
  enableShortcuts?: boolean;
  playbackRate?: QuickPeekPlaybackRate;
  mediaDirectTheatre?: boolean;
  theatreAutoUnmute?: boolean;
  closeOnRightClick?: boolean;
  closeOnSpace?: boolean;
  closeOnMidOrDblClick?: boolean;
  closeOnMouseLeave?: boolean;
  dismissedIntroTip?: boolean;
}

export interface ExtractedCommunityNoteUrl {
  label: string;
  url: string;
}

export interface ExtractedCommunityNote {
  text: string;
  shortTitle?: string;
  subtitle?: string;
  urls?: ExtractedCommunityNoteUrl[];
}

export interface ExtractedPollChoice {
  label: string;
  count: number;
  pct: number;
}

export interface ExtractedPoll {
  choices: ExtractedPollChoice[];
  totalVotes: number;
  isFinal: boolean;
  endAtMs?: number;
}

export interface ExtractedLinkCard {
  url: string;
  domain: string;
  title: string;
  description?: string;
  imageUrl?: string;
  imageAlt?: string;
  cardType?: 'summary' | 'summary_large_image' | 'player' | 'unified';
}

export type ExtractedMediaType = 'photo' | 'video' | 'animated_gif';

export interface ExtractedMediaItem {
  type: ExtractedMediaType;
  url: string;
  origUrl?: string;
  videoUrl?: string;
  durationMs?: number;
  width?: number;
  height?: number;
  alt?: string;
}

export interface ExtractedArticleSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strikethrough?: boolean;
  href?: string;
}

export type ExtractedArticleBlockKind =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'blockquote'
  | 'ul'
  | 'ol'
  | 'code'
  | 'divider'
  | 'media';

export interface ExtractedArticleBlock {
  kind: ExtractedArticleBlockKind;
  text?: string;
  spans?: ExtractedArticleSpan[];
  media?: ExtractedMediaItem;
  language?: string;
}

export interface ExtractedArticle {
  id?: string;
  title: string;
  previewText?: string;
  coverImageUrl?: string;
  coverOrigUrl?: string;
  coverAlt?: string;
  blocks: ExtractedArticleBlock[];
  truncated?: boolean;
}

export interface FeedCleanerRuleConfig {
  enabled: boolean;
  stripDiscoverMore: boolean;
  stripWhoToFollow: boolean;
  stripCommunitiesToJoin: boolean;
  stripPremiumUpsells: boolean;
}

export type SuspectedFalsePositiveSignal =
  | 'high_followers'
  | 'follower_reply'
  | 'high_likes'
  | 'quote_comment'
  | 'trusted_context';

export type CloudKeywordLangGroup =
  | 'universal'
  | 'zh'
  | 'en'
  | 'ja'
  | 'ko'
  | 'es'
  | 'pt'
  | 'fr'
  | 'de'
  | 'ru';

export const CLOUD_KEYWORD_LANG_GROUPS: readonly CloudKeywordLangGroup[] = [
  'universal',
  'zh',
  'en',
  'ja',
  'ko',
  'es',
  'pt',
  'fr',
  'de',
  'ru',
] as const;

export const TWEET_LANGUAGE_CODES = [
  'zh',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'pt',
  'ru',
  'ar',
  'hi',
  'th',
  'vi',
  'id',
  'tr',
] as const;

export interface KeywordRuleItem {
  id: string;
  pattern: string;
  isRegex: boolean;
  scopes: KeywordMatchScope[];
  /**
   * Optional: Only evaluate this keyword in reply / TweetDetail contexts
   */
  onlyInReplies?: boolean;
  /**
   * Optional: Exempt authors whose followers exceed this count
   * (prevents accidentally blocking normal discussions by established creators)
   */
  maxFollowersExempt?: number;
  /**
   * Optional: Case-insensitive exception substrings that suppress a match in the same scope
   */
  excludeWords?: string[];
  /**
   * Optional: Unix timestamp (ms) when a timed mute expires and is auto-pruned
   */
  expiresAt?: number;
  langGroup?: CloudKeywordLangGroup;
  packCategory?: string;
  note?: string;
  enabled: boolean;
}

export interface DomainRuleItem {
  id: string;
  domain: string;
  onlyInReplies?: boolean;
  maxFollowersExempt?: number;
  expiresAt?: number;
  note?: string;
  enabled: boolean;
}

export interface AccountListEntry {
  uid: string;
  screenName: string;
  name?: string;
  avatarUrl?: string;
  tag?: BlockReasonTag;
  reason?: string;
  addedAt: number;
  expiresAt?: number;
}

export const RULE_PACK_FORMAT = 'kxc-pack-v1' as const;

export interface RulePackPayload {
  format: typeof RULE_PACK_FORMAT;
  id: string;
  name: string;
  description: string;
  author?: string;
  version: string;
  locale?: SupportedLocale | 'universal';
  updatedAt: string;
  keywords?: KeywordRuleItem[];
  domains?: DomainRuleItem[];
  blockedUids?: AccountListEntry[];
  accountTags?: AccountNoteEntry[];
}

export interface InstalledRulePack extends RulePackPayload {
  enabled: boolean;
  installedAt: number;
  disabledItemIds?: string[];
  keywordExcludeWords?: Record<string, string[]>;
}

export interface FilterRulesConfig {
  /**
   * 1. 评论区水评与高仿过滤 (Behavior-based reply spam, impersonators & Blue-verified impression farming)
   */
  replySpam: {
    enabled: boolean;
    blockShortOrEmoji: boolean;
    minWeightedLength: number;
    detectImpersonation: boolean;
    blockBioLinkSpam: boolean;
    bioLinkMaxFollowers: number;
    blockPureMediaReplies: boolean;
    blockDuplicateReplies: boolean;
    blockBlueReplySpam?: boolean;
    blueReplyMaxFollowers?: number;
    blockAllLowFollowerBlueReplies?: boolean;
    blockSniperReplies?: boolean;
    sniperMaxLatencySeconds?: number;
    blockCrossThreadDuplicates?: boolean;
    blockAiSlopReplies?: boolean;
  };
  /**
   * 2. 诱导互动与口令引流过滤 (DM-keyword bait, RT+Follow giveaways, follow-for-follow)
   */
  engagementBait: {
    enabled: boolean;
    blockCommentGiveaway: boolean;
    blockFollowBack: boolean;
  };
  /**
   * 3. 高频发内容账号拦截 (Dual-track: configurable historical daily avg + real-timestamp sliding window + per-thread top-level reply cap)
   */
  highFrequency: HighFrequencyRuleConfig;
  /**
   * 4. 众包被拉黑人数超过 N 个的人 (Cloudflare Crowd-sourced Blocklist)
   */
  crowdBlock: {
    enabled: boolean;
    minBlockCount: number;
  };
  /**
   * 5. 多维关键词与正则屏蔽 (Tweet text, Author bio, Display name/handle, Expanded URLs)
   */
  keywords: {
    enabled: boolean;
    items: KeywordRuleItem[];
  };
  /**
   * 6. 币圈/标签刷屏过滤 (#Hashtag / $Cashtag spam)
   */
  tagSpam: {
    enabled: boolean;
    maxHashtags: number;
    maxCashtags: number;
  };
  /**
   * 7. 账号质量门槛 (New account age, default avatar, extreme follow/follower ratio)
   */
  accountQuality: {
    enabled: boolean;
    minAccountAgeDays: number;
    blockDefaultAvatarInReplies: boolean;
    maxFollowRatio: number;
    minFollowingForRatioCheck: number;
  };
  /**
   * 8. 推文语种过滤 (Native X lang code allowlist / blocklist)
   */
  languageFilter: {
    enabled: boolean;
    mode: LanguageFilterMode;
    languages: string[];
  };
  /**
   * 9. 原生广告与推广贴静默抹除 (Promoted tweets)
   */
  hidePromotedAds: {
    enabled: boolean;
  };
  /**
   * 10. Grok 互动控制 (Protect official @grok, filter short @grok summons, optionally hide @grok replies)
   */
  grokFilter: {
    enabled: boolean;
    protectOfficialGrok: boolean;
    blockShortMentions: boolean;
    maxMentionWeightedLength: number;
    hideGrokReplies: boolean;
  };
  /**
   * 11. 结构化外链域名过滤 (Root domain & subdomain matching across tweet URLs, quoted URLs, and bio URLs)
   */
  domainFilter: {
    enabled: boolean;
    items: DomainRuleItem[];
  };
  /**
   * 12. 信息流非推文噪音模块净化 (Discover more, Who to follow, Communities to join, Premium upsell cards)
   */
  feedCleaner?: FeedCleanerRuleConfig;
}

export interface HighFrequencyRuleConfig {
  enabled: boolean;
  dailyAverageEnabled: boolean;
  dailyAverageExemptReplies: boolean;
  maxDailyTweets: number;
  dailyAverageMaxFollowers: number;
  slidingWindowEnabled: boolean;
  slidingWindowHours: number;
  slidingWindowMaxTweets: number;
  maxTopLevelRepliesPerAuthor: number;
}

export interface FilterConfig {
  version: number;
  enabled: boolean;
  locale: UILocaleSetting;
  theme: UIThemeSetting;
  preset: FilterPresetId;
  presetVersion?: number;
  interceptionMode: InterceptionMode;
  /**
   * Per-Scene Presentation Overrides (for_you, following, lists, reply, search)
   */
  sceneModes?: Partial<Record<SceneModeKey, SceneModeOverride>>;
  /**
   * Smart Scene Exemptions
   */
  exemptFollowing: boolean;
  exemptFollowers: boolean;
  profileSceneBadgeOnly: boolean;
  showInlineXRayPills?: boolean;
  showSidebarNavEntry?: boolean;
  postXRay?: PostXRayConfig;
  uiClean?: UICleanConfig;
  quickPeek?: QuickPeekConfig;
  /**
   * Action & Cloud Privacy Settings
   */
  syncNativeXBlock: boolean;
  nativeXSyncMode?: NativeXSyncMode;
  enableCrowdReport: boolean;
  enableCloudKeywords: boolean;
  disabledCloudKeywordIds: string[];
  cloudKeywordExcludeWords?: Record<string, string[]>;
  enabledCloudLangGroups?: CloudKeywordLangGroup[];
  customApiBaseUrl?: string;
  onboardingDismissed?: boolean;
  /**
   * Rule Configurations
   */
  rules: FilterRulesConfig;
  /**
   * Offline Shareable Topic Rule Packs (kxc-pack-v1)
   */
  installedPacks?: InstalledRulePack[];
  /**
   * Private Account Notes & Cyber Notebook Tags keyed by immutable numeric X rest_id
   */
  accountNotes?: Record<string, AccountNoteEntry>;
  /**
   * Local Whitelist & Blocklist keyed by immutable numeric X rest_id
   */
  whitelistUids: Record<string, AccountListEntry>;
  localBlocklistUids: Record<string, AccountListEntry>;
}

export interface ExtractedAuthor {
  restId: string;
  screenName: string;
  name: string;
  bio: string;
  bioUrls: string[];
  createdAt: string;
  accountAgeDays: number;
  statusesCount: number;
  dailyTweetRate: number;
  followersCount: number;
  friendsCount: number;
  followRatio: number;
  mediaCount: number;
  favouritesCount: number;
  listedCount?: number;
  isBlueVerified: boolean;
  following: boolean;
  followedBy?: boolean;
  verifiedType?: 'Business' | 'Government' | string;
  affiliatedLabel?: string;
  parodyLabel?: ParodyDeclarationLabel;
  professionalCategory?: string;
  defaultProfileImage: boolean;
  avatarUrl?: string;
  avatarDhash?: string;
}

export interface FocalTweetAuthor {
  restId: string;
  screenName: string;
  name: string;
  followersCount: number;
}

export interface ExtractedTweet {
  tweetId: string;
  createdAtMs?: number;
  text: string;
  cardText?: string;
  articleTitle?: string;
  articlePreview?: string;
  article?: ExtractedArticle;
  communityNote?: ExtractedCommunityNote;
  quotedCommunityNote?: ExtractedCommunityNote;
  poll?: ExtractedPoll;
  quotedPoll?: ExtractedPoll;
  linkCard?: ExtractedLinkCard;
  quotedLinkCard?: ExtractedLinkCard;
  mediaAltText?: string;
  mediaItems?: ExtractedMediaItem[];
  viewerFavorited?: boolean;
  viewerBookmarked?: boolean;
  viewerRetweeted?: boolean;
  retweetedTweetId?: string;
  retweetedText?: string;
  retweetedCardText?: string;
  retweetedCreatedAtMs?: number;
  retweetedViewCount?: number;
  retweetedFavoriteCount?: number;
  retweetedBookmarkCount?: number;
  retweetedQuoteCount?: number;
  retweetedReplyCount?: number;
  retweetedRetweetCount?: number;
  quotedTweetId?: string;
  quotedText?: string;
  quotedCardText?: string;
  quotedCreatedAtMs?: number;
  quotedMediaItems?: ExtractedMediaItem[];
  lang?: string;
  hasMedia?: boolean;
  urls: string[];
  urlMap?: Record<string, string>;
  hiddenTcoUrls?: string[];
  retweetedUrls?: string[];
  quotedUrls?: string[];
  hashtagCount: number;
  cashtagCount: number;
  isPromoted: boolean;
  isReply: boolean;
  isFocalTweet?: boolean;
  inReplyToTweetId?: string;
  inReplyToUserId?: string;
  focalTweetId?: string;
  focalCreatedAtMs?: number;
  parentCreatedAtMs?: number;
  conversationTrusted?: boolean;
  replyCount: number;
  favoriteCount: number;
  viewCount: number;
  retweetCount?: number;
  bookmarkCount?: number;
  quoteCount?: number;
  editCount?: number;
  replyRestriction?: ReplyRestrictionKind;
  scene: TweetScene;
  timelineFeed?: TimelineFeed;
  author: ExtractedAuthor;
  retweetedAuthor?: ExtractedAuthor;
  quotedAuthor?: ExtractedAuthor;
  focalAuthor?: FocalTweetAuthor;
}

export type TriggeredRuleId =
  | 'local_blocklist'
  | 'crowd_block'
  | 'high_frequency_daily'
  | 'high_frequency_window'
  | 'keyword'
  | 'cloud_keyword'
  | 'reply_spam'
  | 'impersonation'
  | 'engagement_bait'
  | 'tag_spam'
  | 'account_quality'
  | 'language_filter'
  | 'promoted_ad'
  | 'grok_filter'
  | 'domain_filter'
  | 'rule_pack';

export type MatchedTargetKind =
  | 'rule'
  | 'keyword'
  | 'cloud_keyword'
  | 'domain'
  | 'pack_item';

export interface MatchedTarget {
  kind: MatchedTargetKind;
  id: string;
  packId?: string;
}

export interface InterceptionDecision {
  blocked: boolean;
  action: 'allow' | 'strip' | 'collapse' | 'badge_only';
  ruleId?: TriggeredRuleId;
  reasonText?: string;
  riskBadges: string[];
  evidence?: RuleEvidence[];
  matchedTarget?: MatchedTarget;
  impersonatedTarget?: ImpersonatedTargetInfo;
  suspectedFalsePositive?: boolean;
  suspectedSignals?: SuspectedFalsePositiveSignal[];
}

export interface QuickPeekHiddenReplyItem {
  tweet: ExtractedTweet;
  reasonText: string;
  ruleId?: TriggeredRuleId;
}

export interface QuickPeekThreadResult {
  focalTweetId: string;
  focalTweet?: ExtractedTweet;
  parentTweet?: ExtractedTweet;
  ancestorChain?: ExtractedTweet[];
  selfThread: ExtractedTweet[];
  cleanReplies: ExtractedTweet[];
  hiddenReplies: QuickPeekHiddenReplyItem[];
  totalHiddenCount: number;
  bottomCursor?: string;
  fetchedAt: number;
}

/** Values captured at decision time, never reconstructed from today's settings. */
export interface RuleEvidence {
  key?: string;
  label: string;
  value: string | number | boolean;
}

export interface InterceptionLogEntry {
  id: string;
  tweetId: string;
  authorUid: string;
  authorScreenName: string;
  authorName: string;
  authorAvatar?: string;
  authorFollowers?: number;
  authorDailyRate?: number;
  authorIsBlue?: boolean;
  authorBio?: string;
  favoriteCount?: number;
  isReply?: boolean;
  tweetSnippet: string;
  scene: TweetScene;
  ruleId: TriggeredRuleId;
  reasonText: string;
  timestamp: number;
  evidence?: RuleEvidence[];
  impersonatedTarget?: ImpersonatedTargetInfo;
  suspectedFalsePositive?: boolean;
  suspectedSignals?: SuspectedFalsePositiveSignal[];
}

export interface CrowdImpersonationConsensus {
  /** Verified real target numeric rest_id */
  u: string;
  /** Real target @screenName (if known) */
  h?: string;
  /** Number of independent >=30d voters agreeing on this impersonated target */
  c: number;
}

export interface CrowdAccountEntry {
  /** Number of unique verified reporters who blocked this account */
  c: number;
  /** Dominant reason tag */
  t?: BlockReasonTag;
  /** True if target has >= 50,000 followers (requires higher threshold to auto-block) */
  p?: boolean;
  /** Objective verdict breakdown across tags */
  tags?: Partial<Record<ObjectiveBlockReasonTag, number>>;
  /** Consensus impersonated target when >= threshold independent voters agree */
  imp?: CrowdImpersonationConsensus;
}

export interface CrowdBlockSnapshot {
  version: number;
  updatedAt: string;
  domain: string;
  totalAccounts: number;
  totalReports: number;
  counts: Record<string, CrowdAccountEntry>;
  cloudKeywords: KeywordRuleItem[];
}

export interface ViewerProfile {
  restId: string;
  screenName: string;
  accountAgeDays: number;
  followersCount: number;
  reporterHash: string;
}

export interface BlockReportPayload {
  targetUid: string;
  targetScreenName?: string;
  targetName?: string;
  targetFollowersCount?: number;
  tag?: BlockReasonTag;
  impersonatedUid?: string;
  impersonatedScreenName?: string;
  impersonatedFollowersCount?: number;
  reporterUidHash: string;
  reporterAccountAgeDays: number;
  reporterFollowersCount?: number;
}

export interface BatchBlockImportPayload {
  targetUids: string[];
  reporterUidHash: string;
  reporterAccountAgeDays: number;
}

export interface CopypastaTrackerLike {
  observe(
    tweet: ExtractedTweet,
    recordState?: boolean
  ): {
    isCrossThreadReplyDuplicate: boolean;
    lateSource?: CopypastaSourceInfo;
    originAuthorScreenName?: string;
    originAuthorUid?: string;
  };
}

export interface EvaluateTweetOptions {
  viewerUid?: string;
  nowMs?: number;
  protectedAnchors?: readonly ProtectedAnchor[];
  copypastaTracker?: CopypastaTrackerLike;
}

export type DryRunExemptionKey =
  | 'viewer_self'
  | 'whitelist'
  | 'bookmarks_scene'
  | 'notifications_scene'
  | 'scene_bypass'
  | 'followed_author'
  | 'follower_reply'
  | 'own_post_reply'
  | 'conversation_trusted'
  | 'self_thread'
  | 'nested_reply'
  | 'high_like_reply'
  | 'substantive_quote'
  | 'creator_bio_substantive'
  | 'institutional_verified'
  | 'parody_declared'
  | 'alt_text_substantive'
  | 'quoted_citation'
  | 'zh_ja_script_corrected'
  | 'keyword_exclude_word'
  | 'daily_avg_reply_exempt'
  | 'daily_avg_high_followers';

export type DryRunExemptionId = DryRunExemptionKey;

export interface DryRunInput {
  text: string;
  cardText?: string;
  mediaAltText?: string;
  communityNote?: ExtractedCommunityNote;
  poll?: ExtractedPoll;
  linkCard?: ExtractedLinkCard;
  tweetId?: string;
  createdAtMs?: number;
  nowMs?: number;
  scene?: TweetScene;
  timelineFeed?: TimelineFeed;
  lang?: string;
  hasMedia?: boolean;
  urls?: string[];
  hashtagCount?: number;
  cashtagCount?: number;
  favoriteCount?: number;
  replyCount?: number;
  viewCount?: number;
  bookmarkCount?: number;
  quoteCount?: number;
  retweetCount?: number;
  editCount?: number;
  replyRestriction?: ReplyRestrictionKind;
  quotedCreatedAtMs?: number;
  focalCreatedAtMs?: number;
  parentCreatedAtMs?: number;
  isPromoted?: boolean;
  isReply?: boolean;
  isSelfThread?: boolean;
  isNestedReply?: boolean;
  isOwnFocalPost?: boolean;
  conversationTrusted?: boolean;
  author?: Partial<ExtractedAuthor>;
  authorUid?: string;
  authorScreenName?: string;
  authorName?: string;
  authorBio?: string;
  authorBioUrls?: string[];
  followersCount?: number;
  friendsCount?: number;
  accountAgeDays?: number;
  statusesCount?: number;
  dailyTweetRate?: number;
  following?: boolean;
  followedBy?: boolean;
  isBlueVerified?: boolean;
  verifiedType?: 'Business' | 'Government' | string;
  parodyLabel?: ParodyDeclarationLabel;
  defaultProfileImage?: boolean;
  inReplyToTweetId?: string;
  inReplyToUserId?: string;
  focalTweetId?: string;
  focalAuthor?: Partial<FocalTweetAuthor>;
  quotedText?: string;
  quotedCardText?: string;
  quotedUrls?: string[];
  quotedAuthor?: Partial<ExtractedAuthor>;
  retweetedText?: string;
  retweetedCardText?: string;
  retweetedUrls?: string[];
  retweetedAuthor?: Partial<ExtractedAuthor>;
  viewerUid?: string;
  protectedAnchors?: readonly ProtectedAnchor[];
}

export interface DryRunResult {
  decision: InterceptionDecision;
  extractedTweet: ExtractedTweet;
  postXRay: PostXRayReport;
  activeExemptions: DryRunExemptionKey[];
  exemptionDescriptions: string[];
}


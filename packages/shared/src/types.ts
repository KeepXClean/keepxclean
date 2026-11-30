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

export type BlockReasonTag = 'spam' | 'nsfw' | 'scam' | 'ad' | 'bot' | 'other';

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
  isBlueVerified: boolean;
  following: boolean;
  followedBy?: boolean;
  verifiedType?: 'Business' | 'Government' | string;
  defaultProfileImage: boolean;
  avatarUrl?: string;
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
  retweetedText?: string;
  retweetedCardText?: string;
  quotedText?: string;
  quotedCardText?: string;
  lang?: string;
  hasMedia?: boolean;
  urls: string[];
  retweetedUrls?: string[];
  quotedUrls?: string[];
  hashtagCount: number;
  cashtagCount: number;
  isPromoted: boolean;
  isReply: boolean;
  inReplyToTweetId?: string;
  inReplyToUserId?: string;
  focalTweetId?: string;
  conversationTrusted?: boolean;
  replyCount: number;
  favoriteCount: number;
  viewCount: number;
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
  suspectedFalsePositive?: boolean;
  suspectedSignals?: SuspectedFalsePositiveSignal[];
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
  tweetSnippet: string;
  scene: TweetScene;
  ruleId: TriggeredRuleId;
  reasonText: string;
  timestamp: number;
  evidence?: RuleEvidence[];
  suspectedFalsePositive?: boolean;
  suspectedSignals?: SuspectedFalsePositiveSignal[];
}

export interface CrowdAccountEntry {
  /** Number of unique verified reporters who blocked this account */
  c: number;
  /** Dominant reason tag */
  t?: BlockReasonTag;
  /** True if target has >= 50,000 followers (requires higher threshold to auto-block) */
  p?: boolean;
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
  reporterUidHash: string;
  reporterAccountAgeDays: number;
  reporterFollowersCount?: number;
}

export interface BatchBlockImportPayload {
  targetUids: string[];
  reporterUidHash: string;
  reporterAccountAgeDays: number;
}

export interface EvaluateTweetOptions {
  viewerUid?: string;
  nowMs?: number;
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
  | 'quoted_citation'
  | 'zh_ja_script_corrected'
  | 'keyword_exclude_word'
  | 'daily_avg_reply_exempt'
  | 'daily_avg_high_followers';

export type DryRunExemptionId = DryRunExemptionKey;

export interface DryRunInput {
  text: string;
  cardText?: string;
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
}

export interface DryRunResult {
  decision: InterceptionDecision;
  extractedTweet: ExtractedTweet;
  activeExemptions: DryRunExemptionKey[];
  exemptionDescriptions: string[];
}


export const SITE_DOMAIN = 'keepxclean.com';
export const SITE_URL = 'https://keepxclean.com';
export const API_BASE_URL = 'https://api.keepxclean.com';
export const CDN_SNAPSHOT_URL = 'https://cdn.keepxclean.com/v1/snapshot.json';
export const DEV_API_BASE_URL = 'http://localhost:8787';

/**
 * Anti-abuse & High-Follower Protection Constants
 */
export const MIN_REPORTER_ACCOUNT_AGE_DAYS = 30;
export const HIGH_FOLLOWER_PROTECT_THRESHOLD = 50_000;
export const HIGH_FOLLOWER_VOTE_MULTIPLIER = 5;

/**
 * Storage Keys for Browser Extension
 */
export const STORAGE_KEYS = {
  CONFIG: 'kxc_filter_config_v1',
  CROWD_SNAPSHOT: 'kxc_crowd_snapshot_v1',
  INTERCEPTION_LOGS: 'kxc_interception_logs_v1',
  STATS: 'kxc_stats_v1',
  VIEWER_PROFILE: 'kxc_viewer_profile_v1',
  HANDLE_HISTORY: 'kxc_handle_history_v1',
  PROTECTED_ANCHORS: 'kxc_protected_anchors_v1',
  TOP_SIGNALS: 'kxc_top_signals_v1',
  ABOUT_ACCOUNTS: 'kxc_about_accounts_v1',
} as const;

export const MAX_INTERCEPTION_LOGS = 200;

/**
 * Official @grok Account & Engine v2 Rule Constants
 */
export const OFFICIAL_GROK_UID = '1720665183188922368';
export const OFFICIAL_GROK_SCREEN_NAME = 'grok';
export const DEFAULT_GROK_MAX_MENTION_WEIGHTED_LENGTH = 16;
export const MIN_DUPLICATE_REPLY_WEIGHTED_LENGTH = 12;

/**
 * Offline Rule Pack (kxc-pack-v1) Security Limits
 */
export const MAX_RULE_PACK_BYTES = 2 * 1024 * 1024;
export const MAX_RULE_PACK_KEYWORDS = 200;
export const MAX_RULE_PACK_DOMAINS = 200;
export const MAX_RULE_PACK_BLOCKED_UIDS = 2000;
export const MAX_RULE_PACK_ACCOUNT_TAGS = 500;
export const MAX_RULE_PACK_REGEX_LENGTH = 500;

/**
 * Preset Upgrade Migration & Engine v3/v4/v5/v6/v9 Anti-False-Positive Constants
 */
export const CURRENT_PRESET_VERSION = 8;
export const DEFAULT_CLICHE_MAX_FOLLOWERS_EXEMPT = 20_000;
export const HIGH_LIKE_REPLY_MIN_FAVORITES = 50;
export const HIGH_LIKE_REPLY_MIN_RATIO = 0.002;
export const SUSPECTED_FP_MIN_FOLLOWERS = 5_000;
export const MAX_KEYWORD_EXCLUDE_WORDS = 50;
export const MAX_KEYWORD_EXCLUDE_WORD_LENGTH = 200;

/**
 * Engine v4: Timed Mute Durations, Cloud Rule Categories & Blue Reply-Spam Thresholds
 */
export const TIMED_MUTE_DURATIONS_MS = {
  '24h': 86_400_000,
  '7d': 7 * 86_400_000,
  '30d': 30 * 86_400_000,
} as const;

export const CLOUD_KEYWORD_PACK_CATEGORIES = [
  'cliche',
  'crypto',
  'follow',
  'nsfw',
  'scam',
] as const;

export const BLUE_REPLY_SPAM_MIN_STATUSES_FOR_RATE = 500;
export const BLUE_REPLY_SPAM_DAILY_RATE_THRESHOLD = 50;
export const BLUE_REPLY_SPAM_SHORT_EXTRA_WEIGHT = 2;
export const BLUE_REPLY_SPAM_SHORT_MIN_FLOOR = 8;

/**
 * Engine v5: X-Ray HUD, Account Notes, Handle History & Impersonation Radar Constants
 */
export const MAX_ACCOUNT_NOTES = 500;
export const MAX_ACCOUNT_NOTE_LABEL_LENGTH = 24;
export const MAX_ACCOUNT_NOTE_MEMO_LENGTH = 160;
export const MAX_ACCOUNT_NOTE_SNIPPET_LENGTH = 140;
export const MAX_PROTECTED_ANCHORS = 2000;
export const MAX_HANDLE_HISTORY_ENTRIES = 5000;
export const MAX_HANDLE_HISTORY_PER_UID = 3;
export const MIN_IMPERSONATION_CONSENSUS_VOTES = 2;
export const HIGH_FOLLOWER_IMPERSONATION_VOTES = 10;
export const INLINE_NEWBIE_MAX_AGE_DAYS = 7;
export const SUBSTANTIVE_ALT_TEXT_MIN_WEIGHT = 12;

/**
 * Engine v6: Post X-Ray, Velocity Strip, Sniper Reply, Session Copypasta & Top Signal Constants
 */
export const DEFAULT_SNIPER_MAX_LATENCY_SECONDS = 5;
export const MIN_CROSS_THREAD_DEDUP_WEIGHTED_LENGTH = 16;
export const MAX_SESSION_COPYPASTA_ENTRIES = 1500;
export const MAX_TOP_SIGNAL_ENTRIES = 100;
export const TOP_SIGNAL_TTL_MS = 48 * 3_600_000;
export const MAX_ABOUT_ACCOUNT_CACHE_ENTRIES = 1000;
export const ABOUT_ACCOUNT_CACHE_TTL_MS = 7 * 86_400_000;
export const OLD_POST_ALERT_MIN_DAYS = 365;
export const EARLY_BREAKOUT_MAX_AGE_MINUTES = 90;
export const DORMANT_TAKEOVER_MIN_AGE_DAYS = 365 * 3;
export const DORMANT_TAKEOVER_RECENT_BLUE_DAYS = 30;

/**
 * Engine v9: Quick Peek 2.5 Playback Rates & Local Deterministic AI-Slop Reply Guard
 */
export const QUICK_PEEK_PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const AI_SLOP_REPLY_MAX_FOLLOWERS = 5_000;
export const AI_SLOP_REPLY_FAST_LATENCY_SECONDS = 45;



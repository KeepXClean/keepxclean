import {
  BLUE_REPLY_SPAM_DAILY_RATE_THRESHOLD,
  BLUE_REPLY_SPAM_MIN_STATUSES_FOR_RATE,
  BLUE_REPLY_SPAM_SHORT_EXTRA_WEIGHT,
  BLUE_REPLY_SPAM_SHORT_MIN_FLOOR,
  DEFAULT_GROK_MAX_MENTION_WEIGHTED_LENGTH,
  DEFAULT_SNIPER_MAX_LATENCY_SECONDS,
  HIGH_FOLLOWER_PROTECT_THRESHOLD,
  HIGH_FOLLOWER_VOTE_MULTIPLIER,
  HIGH_LIKE_REPLY_MIN_FAVORITES,
  HIGH_LIKE_REPLY_MIN_RATIO,
  MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
  MAX_KEYWORD_EXCLUDE_WORDS,
  MIN_DUPLICATE_REPLY_WEIGHTED_LENGTH,
  OFFICIAL_GROK_SCREEN_NAME,
  OFFICIAL_GROK_UID,
  SUBSTANTIVE_ALT_TEXT_MIN_WEIGHT,
  SUSPECTED_FP_MIN_FOLLOWERS,
} from './constants';
import {
  getBlockReasonLabels,
  getCloudKeywordNote,
  getDryRunExemptionLabels,
  getEngineMessages,
  getPostXRayMessages,
  getTweetLanguageLabel,
  resolveLocale,
  type EngineMessages,
} from './i18n';
import {
  DEFAULT_CLOUD_KEYWORDS,
  localeToCloudLangGroup,
  mergeCloudKeywords,
  resolveEnabledCloudLangGroups,
} from './presets';
import {
  OBJECTIVE_BLOCK_REASON_TAGS,
  type AccountListEntry,
  type BlockReasonTag,
  type CloudKeywordLangGroup,
  type CrowdBlockSnapshot,
  type DomainRuleItem,
  type DryRunExemptionKey,
  type DryRunInput,
  type DryRunResult,
  type EvaluateTweetOptions,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type FocalTweetAuthor,
  type ImpersonatedTargetInfo,
  type InterceptionDecision,
  type InterceptionLogEntry,
  type InterceptionMode,
  type KeywordMatchScope,
  type KeywordRuleItem,
  type MatchedTarget,
  type ProtectedAnchor,
  type RuleEvidence,
  type SceneModeKey,
  type SceneModeOverride,
  type SupportedLocale,
  type SuspectedFalsePositiveSignal,
  type TriggeredRuleId,
} from './types';
import {
  detectGlobalImpersonation,
  normalizeAntiEvasionText,
} from './xray';
import { computeReplyLatencyMs, evaluateTweetXRay } from './post-xray';

const MAX_REGEX_CACHE_ENTRIES = 2000;
const MAX_DOMAIN_CACHE_ENTRIES = 2000;
const regexCache = new Map<string, RegExp | null>();
const validDomainRuleCache = new Map<string, string | null>();
const hostnameCache = new Map<string, string | null>();

interface CachedBlockedUidIndex {
  refs: AccountListEntry[];
  uids: string[];
  map: Map<string, AccountListEntry>;
}
const packBlockedUidIndexCache = new WeakMap<
  AccountListEntry[],
  CachedBlockedUidIndex
>();

interface CachedStringSet {
  snapshot: string[];
  set: Set<string>;
}
const stringSetCache = new WeakMap<string[], CachedStringSet>();

const defaultLangGroupSetByLocale = new Map<
  SupportedLocale,
  Set<CloudKeywordLangGroup>
>();

interface CachedLangGroupSet {
  snapshot: unknown[];
  set: Set<CloudKeywordLangGroup>;
}
const enabledLangGroupSetCache = new WeakMap<
  CloudKeywordLangGroup[],
  CachedLangGroupSet
>();

interface CachedMergedCloudSnapshot {
  ref: KeywordRuleItem;
  id: string;
  enabled: boolean;
  pattern: string;
  isRegex: boolean;
  langGroup: CloudKeywordLangGroup | undefined;
  packCategory: string | undefined;
  note: string | undefined;
  scopesRef: KeywordMatchScope[];
  scopesTuple: KeywordMatchScope[];
  excludeWordsRef: string[] | undefined;
  excludeWordsTuple: string[] | undefined;
  onlyInReplies: boolean;
  maxFollowersExempt: number;
}
interface CachedMergedCloud {
  snapshots: CachedMergedCloudSnapshot[];
  merged: KeywordRuleItem[];
}
const mergedCloudKeywordsCache = new WeakMap<
  KeywordRuleItem[],
  CachedMergedCloud
>();

const SCOPE_INDEX: Record<KeywordMatchScope, number> = {
  text: 0,
  bio: 1,
  name: 2,
  url: 3,
};
const ALL_SCOPES: readonly KeywordMatchScope[] = ['text', 'bio', 'name', 'url'];
const COMBINED_CHUNK_MAX_PATTERNS = 48;
const COMBINED_CHUNK_MAX_CHARS = 4096;
const COMBINED_PREFILTER_MIN_ACTIVE = 7;

function hasRegexBackrefOrNamedGroup(pattern: string): boolean {
  const len = pattern.length;
  for (let i = 0; i < len; i++) {
    const ch = pattern.charCodeAt(i);
    if (ch === 0x5c /* '\\' */) {
      if (i + 1 >= len) break;
      const next = pattern.charCodeAt(i + 1);
      if (next >= 0x31 && next <= 0x39) return true;
      if (next === 0x6b /* 'k' */ && pattern.charCodeAt(i + 2) === 0x3c /* '<' */) {
        return true;
      }
      i++;
      continue;
    }
    if (
      ch === 0x28 /* '(' */ &&
      pattern.charCodeAt(i + 1) === 0x3f /* '?' */ &&
      pattern.charCodeAt(i + 2) === 0x3c /* '<' */
    ) {
      const afterLt = pattern.charCodeAt(i + 3);
      if (afterLt !== 0x3d /* '=' */ && afterLt !== 0x21 /* '!' */) {
        return true;
      }
    }
  }
  return false;
}

interface CompiledKeywordEntry {
  itemRef: KeywordRuleItem;
  id: string;
  rawPattern: string;
  trimmedPattern: string;
  isRegex: boolean;
  regex: RegExp | null;
  enabled: boolean;
  scopesRef: KeywordMatchScope[];
  rawScopesTuple: KeywordMatchScope[];
  scopesTuple: KeywordMatchScope[];
  onlyInReplies: boolean;
  maxFollowersExempt: number;
  expiresAt: number;
  langGroup: CloudKeywordLangGroup;
  packCategory: string | undefined;
  excludeWordsRef: string[] | undefined;
  rawExcludeWordsTuple: string[] | undefined;
  excludeRegex: RegExp | null;
  chunkIdByScope: [number, number, number, number];
}

interface KeywordPreFilterChunk {
  id: number;
  scopeIdx: number;
  langGroup: CloudKeywordLangGroup | null;
  regex: RegExp;
}

interface CompiledKeywordList {
  entries: CompiledKeywordEntry[];
  activeEntries: CompiledKeywordEntry[];
  chunksByScope: [
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
  ];
  totalChunks: number;
  hasDirectOnly: boolean;
  usePreFilter: boolean;
}

const compiledKeywordListCache = new WeakMap<
  KeywordRuleItem[],
  CompiledKeywordList
>();

interface CompiledDomainEntry {
  index: number;
  itemRef: DomainRuleItem;
  id: string;
  rawDomain: string;
  ruleDomain: string | null;
  enabled: boolean;
  onlyInReplies: boolean;
  maxFollowersExempt: number;
  expiresAt: number;
}

interface CompiledDomainIndex {
  entries: CompiledDomainEntry[];
  byDomain: Map<string, CompiledDomainEntry[]>;
  activeCount: number;
}

const compiledDomainIndexCache = new WeakMap<
  DomainRuleItem[],
  CompiledDomainIndex
>();

const NON_LINGUISTIC_LANGS = new Set([
  '',
  'und',
  'qme',
  'qam',
  'qht',
  'qct',
  'zxx',
  'art',
]);

const CJK_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const HAN_SCRIPT_RE = /\p{Script=Han}/u;
const KANA_SCRIPT_RE = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const ALNUM_CHAR_RE = /[\p{L}\p{N}]/u;

export const NON_REPLY_DECORATION_CHAR_RE = /[^\p{P}\p{S}\s\uFE0E\uFE0F\u200D]/u;
export const LOW_EFFORT_REPLY_PREFIX_RE =
  /^(?:this|so\s+true|true|agreed|facts|real|nice|great\s+post|great|good\s+project|lfg|gm|gn|bullish|interesting|wow|amazing|100%|exactly|exact|well\s+said|spot\s+on|沙发|顶|好贴|好文|太强了|牛逼|支持|码住|mark|插眼|同感|确实|学到了)/i;

const BLUE_IMPRESSION_FILLER_RE =
  /^(?:couldn['’]?t\s+agree\s+more|underrated\s+(?:take|post|thread)|this\s+right\s+here|louder\s+for\s+the\s+people(?:\s+in\s+the\s+back)?|bookmarking\s+this|thanks\s+for\s+sharing(?:\s+this)?|big\s+w|huge\s+w|so\s+based|based\s+take|real\s+af|facts\s+only|先赞后看|前排围观|前排插眼|火钳刘明|说得太好了支持|强烈赞同)[.!！。~～\s]*$/i;

const HIGH_RISK_BIO_LINK_RE =
  /(?:^|[^a-z0-9-])(?:t\.me\/|telegram\.me\/|wa\.me\/|whatsapp\.com\/|allmylinks\.com\/|onlyfans\.com|fansly\.com|mym\.fans|candfans|fantia\.jp\/fanclubs|stripchat|chaturbate|line\.me\/ti\/)/i;

const CREATOR_BIO_LINK_RE =
  /(?:^|[^a-z0-9-])(?:linktr\.ee\/|lit\.link\/|solo\.to\/|beacons\.ai\/)/i;

const IMPERSONATOR_LURE_RE =
  /(?:telegram|(?:^|[^a-z0-9-])(?:t\.me\/|wa\.me\/)|whatsapp|signal\b|dm\s+me|message\s+me|send\s+(?:a\s+)?dm|official\s+support|help\s*desk|customer\s+(?:care|service|support)|私信我|看私信|加我\s*(?:v|vx|微信|tg|电报)|联系客服|助理)/i;

export const RT_TEXT_PREFIX_RE = /^\s*RT\s+@([a-zA-Z0-9_]{1,15}):\s*/i;

const FREE_TEXT_URL_EXTRACT_RE =
  /https?:\/\/[^\s"'<>“”‘’，。；！？、：（）【】「」『』《》«»〔〕]+/gi;

const MENTION_TOKEN_RE = /(?<![a-zA-Z0-9_])@[a-zA-Z0-9_@]+/gi;

const NON_SUBSTANTIVE_NOISE_RE =
  /(?:[\p{P}\p{Cc}\s]|(?!\p{Emoji_Modifier})[\p{Sm}\p{Sc}\p{Sk}]|(?!\u200D|[\u{E0020}-\u{E007F}])\p{Cf})+/gu;

const PURE_EMOJI_MODIFIERS_OR_MARKS_RE =
  /^(?:\u200D|[\uFE0E\uFE0F\p{Emoji_Modifier}\p{M}]|[\u{E0020}-\u{E007F}])+$/u;

const SINGLE_EMOJI_OR_SYMBOL_GRAPHEME_RE =
  /^(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{1,2}|[\p{Extended_Pictographic}\p{So}](?:[\uFE0E\uFE0F\p{Emoji_Modifier}]|[\u{E0020}-\u{E007F}]|\u200D[\p{Extended_Pictographic}\p{So}])*)$/u;

const QUICK_QUOTE_CHAR_RE = /["“「『《«]/;
const CITED_SNIPPET_RE =
  /「[^「」\n]{1,40}」|『[^『』\n]{1,40}』|“[^“”\n]{1,40}”|"[^"\n]{1,40}"|《[^《》\n]{1,40}》|«[^«»\n]{1,40}»/g;

const SKIP_PRIMARY_CLOUD_CATS_NESTED: ReadonlySet<string> = new Set(['cliche']);
const SKIP_PRIMARY_CLOUD_CATS_TRUSTED: ReadonlySet<string> = new Set([
  'cliche',
  'follow',
]);

const TWITTER_SNOWFLAKE_EPOCH = 1288834974657n;
const MAX_SNOWFLAKE_BIGINT = (1n << 63n) - 1n;
const TWITTER_FOUNDING_MS = 1142908800000; // March 2006
const TWITTER_SNOWFLAKE_START_MS = 1288834974657; // Nov 2010
const MAX_TWEET_FUTURE_SKEW_MS = 86_400_000; // 24h local clock skew tolerance

/**
 * Derives a tweet's real creation timestamp in milliseconds from explicit GraphQL
 * `created_at_ms` / `created_at` fields or its 64-bit X Snowflake `tweetId`.
 * Returns `undefined` for non-Snowflake synthetic IDs or out-of-range dates.
 */
export function deriveTweetTimestampMs(
  tweetId?: string,
  createdAtStr?: string,
  createdAtMs?: number,
  nowMs = Date.now()
): number | undefined {
  const maxAllowedMs = nowMs + MAX_TWEET_FUTURE_SKEW_MS;
  if (
    typeof createdAtMs === 'number' &&
    Number.isFinite(createdAtMs) &&
    createdAtMs >= TWITTER_FOUNDING_MS &&
    createdAtMs <= maxAllowedMs
  ) {
    return Math.floor(createdAtMs);
  }
  if (typeof createdAtStr === 'string' && createdAtStr.trim()) {
    const parsed = Date.parse(createdAtStr);
    if (
      Number.isFinite(parsed) &&
      parsed >= TWITTER_FOUNDING_MS &&
      parsed <= maxAllowedMs
    ) {
      return parsed;
    }
  }
  if (typeof tweetId === 'string' && /^\d+$/.test(tweetId)) {
    try {
      const idBig = BigInt(tweetId);
      if (idBig >= 100_000_000_000_000n && idBig <= MAX_SNOWFLAKE_BIGINT) {
        const snowMs = Number((idBig >> 22n) + TWITTER_SNOWFLAKE_EPOCH);
        if (
          Number.isFinite(snowMs) &&
          snowMs >= TWITTER_SNOWFLAKE_START_MS &&
          snowMs <= maxAllowedMs
        ) {
          return snowMs;
        }
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const COMMENT_GIVEAWAY_TRIGGER_RE =
  /(?:\b(?:comment|reply|drop|must\s+be\s+following)\b|\b(?:like|rt|retweet)|回复|评论|扣|留|打|转赞评|转发|点赞)/i;
const COMMENT_GIVEAWAY_EN_TRIGGER_RE = /\b(?:comment|reply|drop)\s/i;
const COMMENT_GIVEAWAY_EN_OPEN_QUOTE_RE = /["'“「『【]/;
const COMMENT_GIVEAWAY_RT_TRIGGER_RE =
  /(?:\b(?:like|rt|retweet|must\s+be\s+following)|转赞评|转发|点赞)/i;
const COMMENT_GIVEAWAY_ZH_TRIGGER_RE = /(?:回复|评论|扣|留|打)/;
const COMMENT_GIVEAWAY_ZH_OPEN_QUOTE_RE = /[「『“"【]/;

const COMMENT_GIVEAWAY_EN_UNQUOTED_RE =
  /\b(?:comment|reply|drop)\s+[a-z0-9_+-]{1,15}["'”」』】\s]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i;
const COMMENT_GIVEAWAY_EN_QUOTED_PATTERNS: readonly RegExp[] = [
  /\b(?:comment|reply)\s+["'“「『【]\s*[a-z0-9_+-]{1,15}["'”」』】\s]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i,
  /\bdrop\s+["'“「『【]\s*[a-z0-9_+-]{1,15}["'”」』】\s]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i,
  /\bcomment\s+["'“「『【]\s*[a-z0-9_+-]{1,15}\s\s*["'”」』】]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i,
  /\breply\s+["'“「『【]\s*[a-z0-9_+-]{1,15}\s\s*["'”」』】]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i,
  /\bdrop\s+["'“「『【]\s*[a-z0-9_+-]{1,15}\s\s*["'”」』】]\s*(?:(?:(?:and|to)\s|&)\s*)?(?:(?:(?:i|we)['’]?ll|i\s+will)\s+)?(?:send|dm|share)\b/i,
];
const COMMENT_GIVEAWAY_EN_RT_RE =
  /(?:\b(?:like\s*(?:&|and|\+)\s*(?:rt|retweet)|(?:rt|retweet)\s*(?:&|and|\+)\s*(?:follow|like|reply)).{0,45}\b(?:dm|send|giveaway|win|airdrop|free)\b|\bmust\s+be\s+following\s+(?:me\s+)?(?:so\s+i\s+can\s+dm|to\s+receive)\b)/i;
const COMMENT_GIVEAWAY_ZH_UNQUOTED_RE =
  /(?:回复|评论|扣|留|打)\s*[a-z0-9\u4e00-\u9fa5]{1,10}\s*(?:[」』”"】]\s*)?(?:即可|免费|自动|我?发你|私信发|领取|送你|打包发)/i;
const COMMENT_GIVEAWAY_ZH_QUOTED_PATTERNS: readonly RegExp[] = [
  /(?:回复|评论)\s*[「『“"【]\s*[a-z0-9\u4e00-\u9fa5]{1,10}\s*(?:[」』”"】]\s*)?(?:即可|免费|自动|我?发你|私信发|领取|送你|打包发)/i,
  /(?:扣|留)\s*[「『“"【]\s*[a-z0-9\u4e00-\u9fa5]{1,10}\s*(?:[」』”"】]\s*)?(?:即可|免费|自动|我?发你|私信发|领取|送你|打包发)/i,
  /打\s*[「『“"【]\s*[a-z0-9\u4e00-\u9fa5]{1,10}\s*(?:[」』”"】]\s*)?(?:即可|免费|自动|我?发你|私信发|领取|送你|打包发)/i,
];
const COMMENT_GIVEAWAY_ZH_RT_RE =
  /(?:转赞评|转发\s*[+＋与和及]\s*关注|点赞\s*[+＋与和及]\s*转发).{0,25}(?:抽\s*\d+|送出?|瓜分|领\s*\d+|空投)/i;

export const COMMENT_GIVEAWAY_BAIT_PATTERNS: readonly RegExp[] = [
  COMMENT_GIVEAWAY_EN_UNQUOTED_RE,
  ...COMMENT_GIVEAWAY_EN_QUOTED_PATTERNS,
  COMMENT_GIVEAWAY_EN_RT_RE,
  COMMENT_GIVEAWAY_ZH_UNQUOTED_RE,
  ...COMMENT_GIVEAWAY_ZH_QUOTED_PATTERNS,
  COMMENT_GIVEAWAY_ZH_RT_RE,
];

/**
 * Checks whether free text matches English or Chinese comment-keyword / RT-follow giveaway bait in O(N) linear time.
 */
export function isCommentGiveawayBait(text: string): boolean {
  if (!text || !COMMENT_GIVEAWAY_TRIGGER_RE.test(text)) return false;
  if (COMMENT_GIVEAWAY_EN_TRIGGER_RE.test(text)) {
    if (COMMENT_GIVEAWAY_EN_UNQUOTED_RE.test(text)) return true;
    if (COMMENT_GIVEAWAY_EN_OPEN_QUOTE_RE.test(text)) {
      for (let i = 0; i < COMMENT_GIVEAWAY_EN_QUOTED_PATTERNS.length; i++) {
        if (COMMENT_GIVEAWAY_EN_QUOTED_PATTERNS[i]!.test(text)) return true;
      }
    }
  }
  if (COMMENT_GIVEAWAY_RT_TRIGGER_RE.test(text)) {
    if (
      COMMENT_GIVEAWAY_EN_RT_RE.test(text) ||
      COMMENT_GIVEAWAY_ZH_RT_RE.test(text)
    ) {
      return true;
    }
  }
  if (COMMENT_GIVEAWAY_ZH_TRIGGER_RE.test(text)) {
    if (COMMENT_GIVEAWAY_ZH_UNQUOTED_RE.test(text)) return true;
    if (COMMENT_GIVEAWAY_ZH_OPEN_QUOTE_RE.test(text)) {
      for (let i = 0; i < COMMENT_GIVEAWAY_ZH_QUOTED_PATTERNS.length; i++) {
        if (COMMENT_GIVEAWAY_ZH_QUOTED_PATTERNS[i]!.test(text)) return true;
      }
    }
  }
  return false;
}

export const FOLLOW_BACK_TRIGGER_RE =
  /(?:互关|互粉|必回|connect\b|\bfollow\s+everyone\b)/i;
const FOLLOW_BACK_BAIT_RE =
  /(?:互关互赞|互粉互赞|有粉必回|诚信互关|蓝标互关|万粉互关|\blet['’]?s\s+connect\b[\s\S]{0,45}\bdrop\s+your\s+(?:x\s+|twitter\s+)?(?:handle|profile|account)\b|\bfollow\s+everyone\s+who\s+(?:likes|retweets|replies)\b|\bif\s+you\s+have\s+under\s+\d+k?\s+followers.{0,45}connect\b)/i;

const GROK_MENTION_RE = /(?:^|[^\w.+/-])@grok(?![\w]|\.[a-z]{2,}\b)/i;
const STRIP_GROK_MENTION_RE = /(?:^|([^\w.+/-]))@grok(?![\w]|\.[a-z]{2,}\b)/gi;

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DOMAIN_TLD_RE = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;
const DOUBLE_TRAILING_DOT_RE = /[.。\uFF0E\uFF61]{2}$/;
const EXPLICIT_NON_HTTP_SCHEME_RE =
  /^(?:mailto|javascript|data|vbscript|file|blob|ftp|ftps|tel|about|ws|wss|chrome|edge|moz-extension|view-source|intent|sms|urn|magnet|geo|sip|sips|xmpp|irc|ircs|ssh|git|svn|news|nntp):/i;
export const SCHEMELESS_HOST_PORT_RE =
  /^[^/?#\\:@.]+\.[^/?#\\:@]+:\d+(?:[/?#\\]|$)/;
export const SCHEMELESS_USERINFO_HOST_RE =
  /^[^/?#\\@:]+:[^/?#\\@]*@[^/?#\\:@.]+\.[^/?#\\:@]+(?:[:/?#\\]|$)/;

const DEFAULT_RULE_TARGET_ID: Record<TriggeredRuleId, string> = {
  local_blocklist: 'local_blocklist',
  crowd_block: 'crowdBlock',
  high_frequency_daily: 'highFrequency',
  high_frequency_window: 'highFrequency',
  keyword: 'keywords',
  cloud_keyword: 'keywords',
  reply_spam: 'replySpam',
  impersonation: 'replySpam',
  engagement_bait: 'engagementBait',
  tag_spam: 'tagSpam',
  account_quality: 'accountQuality',
  language_filter: 'languageFilter',
  promoted_ad: 'hidePromotedAds',
  grok_filter: 'grokFilter',
  domain_filter: 'domainFilter',
  rule_pack: 'rule_pack',
};

function hasOwn(
  obj: object | null | undefined,
  key: string | undefined
): boolean {
  return Boolean(
    obj &&
      typeof key === 'string' &&
      Object.prototype.hasOwnProperty.call(obj, key)
  );
}

function getOwnValue<T extends object>(
  record: T | null | undefined,
  key: string | undefined
): T[keyof T] | undefined {
  if (!hasOwn(record, key)) return undefined;
  return (record as Record<string, T[keyof T]>)[key!];
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchEngagementBaitReason(
  text: string,
  blockCommentGiveaway: boolean,
  blockFollowBack: boolean,
  msg: EngineMessages
): string | undefined {
  if (blockCommentGiveaway && isCommentGiveawayBait(text)) {
    return msg.engagementGiveawayReason;
  }
  if (
    blockFollowBack &&
    FOLLOW_BACK_TRIGGER_RE.test(text) &&
    FOLLOW_BACK_BAIT_RE.test(text)
  ) {
    return msg.engagementFollowReason;
  }
  return undefined;
}

function getCompiledRegex(pattern: string, isRegex: boolean): RegExp | null {
  const key = `${isRegex ? 'R' : 'L'}:${pattern}`;
  if (regexCache.has(key)) {
    return regexCache.get(key) ?? null;
  }
  try {
    const escaped = isRegex ? pattern : escapeRegExpLiteral(pattern);
    const regex = new RegExp(escaped, 'i');
    if (regexCache.size >= MAX_REGEX_CACHE_ENTRIES) {
      const oldestKey = regexCache.keys().next().value;
      if (oldestKey !== undefined) {
        regexCache.delete(oldestKey);
      }
    }
    regexCache.set(key, regex);
    return regex;
  } catch {
    if (regexCache.size >= MAX_REGEX_CACHE_ENTRIES) {
      const oldestKey = regexCache.keys().next().value;
      if (oldestKey !== undefined) {
        regexCache.delete(oldestKey);
      }
    }
    regexCache.set(key, null);
    return null;
  }
}

function getPackBlockedUidMap(
  entries: AccountListEntry[]
): Map<string, AccountListEntry> {
  const cached = packBlockedUidIndexCache.get(entries);
  if (cached && cached.refs.length === entries.length) {
    let valid = true;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry !== cached.refs[i] || (entry?.uid ?? '') !== cached.uids[i]) {
        valid = false;
        break;
      }
    }
    if (valid) return cached.map;
  }

  const len = entries.length;
  const refs = new Array<AccountListEntry>(len);
  const uids = new Array<string>(len);
  const map = new Map<string, AccountListEntry>();
  for (let i = 0; i < len; i++) {
    const entry = entries[i];
    refs[i] = entry!;
    const uid = entry?.uid ?? '';
    uids[i] = uid;
    if (uid) {
      map.set(uid, entry!);
    }
  }
  packBlockedUidIndexCache.set(entries, { refs, uids, map });
  return map;
}

function getCachedStringSet(arr?: string[]): Set<string> | null {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const cached = stringSetCache.get(arr);
  if (cached && cached.snapshot.length === arr.length) {
    let valid = true;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] !== cached.snapshot[i]) {
        valid = false;
        break;
      }
    }
    if (valid) return cached.set;
  }
  const snapshot = arr.slice();
  const set = new Set<string>(snapshot);
  stringSetCache.set(arr, { snapshot, set });
  return set;
}

function getEnabledCloudLangGroupSet(
  config: FilterConfig,
  locale: SupportedLocale
): Set<CloudKeywordLangGroup> {
  if (Array.isArray(config.enabledCloudLangGroups)) {
    const arr = config.enabledCloudLangGroups;
    const cached = enabledLangGroupSetCache.get(arr);
    if (cached && cached.snapshot.length === arr.length) {
      let valid = true;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] !== cached.snapshot[i]) {
          valid = false;
          break;
        }
      }
      if (valid) return cached.set;
    }
    const resolved = resolveEnabledCloudLangGroups(config);
    const set = new Set<CloudKeywordLangGroup>(resolved);
    enabledLangGroupSetCache.set(arr, { snapshot: arr.slice(), set });
    return set;
  }

  let defaultSet = defaultLangGroupSetByLocale.get(locale);
  if (!defaultSet) {
    const uiGroup = localeToCloudLangGroup(locale);
    defaultSet = new Set<CloudKeywordLangGroup>(['universal', 'en', uiGroup]);
    defaultLangGroupSetByLocale.set(locale, defaultSet);
  }
  return defaultSet;
}

function scopesEqual(
  a: KeywordMatchScope[] | undefined,
  b: KeywordMatchScope[]
): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function stringArraysEqual(
  a: string[] | undefined,
  b: string[] | undefined
): boolean {
  if (a === undefined && b === undefined) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function compileExcludeWordsRegex(excludeWords?: string[]): RegExp | null {
  if (!Array.isArray(excludeWords) || excludeWords.length === 0) return null;
  const parts: string[] = [];
  const seen = new Set<string>();
  const limit = Math.min(excludeWords.length, MAX_KEYWORD_EXCLUDE_WORDS);
  for (let i = 0; i < limit; i++) {
    const raw = excludeWords[i];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > MAX_KEYWORD_EXCLUDE_WORD_LENGTH) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    parts.push(escapeRegExpLiteral(trimmed));
  }
  if (parts.length === 0) return null;
  const combinedSource =
    parts.length === 1 ? parts[0]! : `(?:${parts.join('|')})`;
  const cacheKey = `EX:${combinedSource}`;
  if (regexCache.has(cacheKey)) {
    return regexCache.get(cacheKey) ?? null;
  }
  try {
    const regex = new RegExp(combinedSource, 'i');
    if (regexCache.size >= MAX_REGEX_CACHE_ENTRIES) {
      const oldestKey = regexCache.keys().next().value;
      if (oldestKey !== undefined) {
        regexCache.delete(oldestKey);
      }
    }
    regexCache.set(cacheKey, regex);
    return regex;
  } catch {
    return null;
  }
}

function getMergedCloudKeywords(
  remoteKeywords?: KeywordRuleItem[]
): KeywordRuleItem[] {
  if (!Array.isArray(remoteKeywords) || remoteKeywords.length === 0) {
    return DEFAULT_CLOUD_KEYWORDS;
  }
  const cached = mergedCloudKeywordsCache.get(remoteKeywords);
  if (cached && cached.snapshots.length === remoteKeywords.length) {
    let valid = true;
    for (let i = 0; i < remoteKeywords.length; i++) {
      const item = remoteKeywords[i];
      const s = cached.snapshots[i]!;
      if (
        !item ||
        item !== s.ref ||
        item.id !== s.id ||
        item.enabled !== s.enabled ||
        item.pattern !== s.pattern ||
        item.isRegex !== s.isRegex ||
        item.langGroup !== s.langGroup ||
        item.packCategory !== s.packCategory ||
        item.note !== s.note ||
        item.scopes !== s.scopesRef ||
        !scopesEqual(item.scopes, s.scopesTuple) ||
        item.excludeWords !== s.excludeWordsRef ||
        !stringArraysEqual(item.excludeWords, s.excludeWordsTuple) ||
        Boolean(item.onlyInReplies) !== s.onlyInReplies ||
        (item.maxFollowersExempt ?? 0) !== s.maxFollowersExempt
      ) {
        valid = false;
        break;
      }
    }
    if (valid) return cached.merged;
  }

  const merged = mergeCloudKeywords(remoteKeywords, false);
  const snapshots: CachedMergedCloudSnapshot[] = new Array(remoteKeywords.length);
  for (let i = 0; i < remoteKeywords.length; i++) {
    const item = remoteKeywords[i]!;
    snapshots[i] = {
      ref: item,
      id: item?.id ?? '',
      enabled: Boolean(item?.enabled),
      pattern: item?.pattern ?? '',
      isRegex: Boolean(item?.isRegex),
      langGroup: item?.langGroup,
      packCategory: item?.packCategory,
      note: item?.note,
      scopesRef: item?.scopes,
      scopesTuple: Array.isArray(item?.scopes) ? item.scopes.slice() : [],
      excludeWordsRef: item?.excludeWords,
      excludeWordsTuple: Array.isArray(item?.excludeWords)
        ? item.excludeWords.slice()
        : undefined,
      onlyInReplies: Boolean(item?.onlyInReplies),
      maxFollowersExempt: item?.maxFollowersExempt ?? 0,
    };
  }
  mergedCloudKeywordsCache.set(remoteKeywords, { snapshots, merged });
  return merged;
}

function getCompiledKeywordList(items: KeywordRuleItem[]): CompiledKeywordList {
  const cached = compiledKeywordListCache.get(items);
  if (cached && cached.entries.length === items.length) {
    let valid = true;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const e = cached.entries[i]!;
      if (
        !item ||
        item !== e.itemRef ||
        item.enabled !== e.enabled ||
        item.pattern !== e.rawPattern ||
        item.isRegex !== e.isRegex ||
        item.id !== e.id ||
        item.scopes !== e.scopesRef ||
        !scopesEqual(item.scopes, e.rawScopesTuple) ||
        Boolean(item.onlyInReplies) !== e.onlyInReplies ||
        (item.maxFollowersExempt ?? 0) !== e.maxFollowersExempt ||
        (item.expiresAt ?? 0) !== e.expiresAt ||
        (item.langGroup ?? 'universal') !== e.langGroup ||
        item.packCategory !== e.packCategory ||
        item.excludeWords !== e.excludeWordsRef ||
        !stringArraysEqual(item.excludeWords, e.rawExcludeWordsTuple)
      ) {
        valid = false;
        break;
      }
    }
    if (valid) return cached;
  }

  const entries: CompiledKeywordEntry[] = new Array(items.length);
  const activeEntries: CompiledKeywordEntry[] = [];
  const distinctLangGroups = new Set<CloudKeywordLangGroup>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const rawPattern = typeof item?.pattern === 'string' ? item.pattern : '';
    const trimmedPattern = rawPattern.trim();
    const enabled = Boolean(item?.enabled);
    const isRegex = Boolean(item?.isRegex);
    const rawScopesTuple = Array.isArray(item?.scopes)
      ? item.scopes.slice()
      : [];
    const scopesTuple: KeywordMatchScope[] = [];
    for (let s = 0; s < rawScopesTuple.length; s++) {
      const scope = rawScopesTuple[s];
      if (hasOwn(SCOPE_INDEX, scope) && !scopesTuple.includes(scope)) {
        scopesTuple.push(scope);
      }
    }
    const langGroup: CloudKeywordLangGroup = item?.langGroup ?? 'universal';
    const rawExcludeWordsTuple = Array.isArray(item?.excludeWords)
      ? item.excludeWords.slice()
      : undefined;
    const regex =
      enabled && trimmedPattern
        ? getCompiledRegex(trimmedPattern, isRegex)
        : null;
    const excludeRegex =
      enabled && regex ? compileExcludeWordsRegex(item?.excludeWords) : null;

    const entry: CompiledKeywordEntry = {
      itemRef: item,
      id: item?.id ?? '',
      rawPattern,
      trimmedPattern,
      isRegex,
      regex,
      enabled,
      scopesRef: item?.scopes,
      rawScopesTuple,
      scopesTuple,
      onlyInReplies: Boolean(item?.onlyInReplies),
      maxFollowersExempt: item?.maxFollowersExempt ?? 0,
      expiresAt:
        typeof item?.expiresAt === 'number' && Number.isFinite(item.expiresAt)
          ? item.expiresAt
          : 0,
      langGroup,
      packCategory: item?.packCategory,
      excludeWordsRef: item?.excludeWords,
      rawExcludeWordsTuple,
      excludeRegex,
      chunkIdByScope: [-2, -2, -2, -2],
    };
    entries[i] = entry;
    if (enabled && regex && scopesTuple.length > 0) {
      activeEntries.push(entry);
      distinctLangGroups.add(langGroup);
    }
  }

  const chunksByScope: [
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
    KeywordPreFilterChunk[],
  ] = [[], [], [], []];
  let totalChunks = 0;
  let hasDirectOnly = false;
  const groupByLang = distinctLangGroups.size >= 2;

  if (activeEntries.length >= COMBINED_PREFILTER_MIN_ACTIVE) {
    type BucketItem = { entry: CompiledKeywordEntry; wrapped: string };
    const bucketsByScope: Array<Map<string, BucketItem[]>> = [
      new Map(),
      new Map(),
      new Map(),
      new Map(),
    ];

    for (const entry of activeEntries) {
      const canCombine =
        !entry.isRegex || !hasRegexBackrefOrNamedGroup(entry.trimmedPattern);
      const source = entry.isRegex
        ? entry.trimmedPattern
        : escapeRegExpLiteral(entry.trimmedPattern);
      const wrapped = `(?:${source})`;
      const bucketKey = groupByLang ? entry.langGroup : '__all__';

      for (const scope of entry.scopesTuple) {
        const sIdx = getOwnValue(SCOPE_INDEX, scope);
        if (sIdx === undefined) continue;
        if (!canCombine || wrapped.length > COMBINED_CHUNK_MAX_CHARS) {
          entry.chunkIdByScope[sIdx] = -1;
          hasDirectOnly = true;
          continue;
        }
        const scopeMap = bucketsByScope[sIdx]!;
        let bucket = scopeMap.get(bucketKey);
        if (!bucket) {
          bucket = [];
          scopeMap.set(bucketKey, bucket);
        }
        bucket.push({ entry, wrapped });
      }
    }

    const flushChunk = (
      scopeIdx: number,
      langGroup: CloudKeywordLangGroup | null,
      group: BucketItem[]
    ) => {
      if (group.length === 0) return;
      try {
        const combined = new RegExp(
          group.map((g) => g.wrapped).join('|'),
          'i'
        );
        const id = totalChunks++;
        for (const g of group) {
          g.entry.chunkIdByScope[scopeIdx] = id;
        }
        chunksByScope[scopeIdx]!.push({
          id,
          scopeIdx,
          langGroup,
          regex: combined,
        });
      } catch {
        for (const g of group) {
          g.entry.chunkIdByScope[scopeIdx] = -1;
        }
        hasDirectOnly = true;
      }
    };

    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const scopeMap = bucketsByScope[sIdx]!;
      for (const [bucketKey, bucketItems] of scopeMap.entries()) {
        const chunkLang = groupByLang
          ? (bucketKey as CloudKeywordLangGroup)
          : null;
        let currentGroup: BucketItem[] = [];
        let currentChars = 0;
        for (const bi of bucketItems) {
          if (
            currentGroup.length > 0 &&
            (currentGroup.length >= COMBINED_CHUNK_MAX_PATTERNS ||
              currentChars + bi.wrapped.length + 1 > COMBINED_CHUNK_MAX_CHARS)
          ) {
            flushChunk(sIdx, chunkLang, currentGroup);
            currentGroup = [];
            currentChars = 0;
          }
          currentGroup.push(bi);
          currentChars += bi.wrapped.length + 1;
        }
        flushChunk(sIdx, chunkLang, currentGroup);
      }
    }
  }

  const compiled: CompiledKeywordList = {
    entries,
    activeEntries,
    chunksByScope,
    totalChunks,
    hasDirectOnly,
    usePreFilter:
      activeEntries.length >= COMBINED_PREFILTER_MIN_ACTIVE && totalChunks > 0,
  };
  compiledKeywordListCache.set(items, compiled);
  return compiled;
}

function getCompiledDomainIndex(items: DomainRuleItem[]): CompiledDomainIndex {
  const cached = compiledDomainIndexCache.get(items);
  if (cached && cached.entries.length === items.length) {
    let valid = true;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const e = cached.entries[i]!;
      if (
        !item ||
        item !== e.itemRef ||
        item.enabled !== e.enabled ||
        item.domain !== e.rawDomain ||
        item.id !== e.id ||
        Boolean(item.onlyInReplies) !== e.onlyInReplies ||
        (item.maxFollowersExempt ?? 0) !== e.maxFollowersExempt ||
        (item.expiresAt ?? 0) !== e.expiresAt
      ) {
        valid = false;
        break;
      }
    }
    if (valid) return cached;
  }

  const entries: CompiledDomainEntry[] = new Array(items.length);
  const byDomain = new Map<string, CompiledDomainEntry[]>();
  let activeCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const rawDomain = typeof item?.domain === 'string' ? item.domain : '';
    const enabled = Boolean(item?.enabled);
    const ruleDomain = enabled ? getValidNormalizedDomain(rawDomain) : null;
    const entry: CompiledDomainEntry = {
      index: i,
      itemRef: item,
      id: item?.id ?? '',
      rawDomain,
      ruleDomain,
      enabled,
      onlyInReplies: Boolean(item?.onlyInReplies),
      maxFollowersExempt: item?.maxFollowersExempt ?? 0,
      expiresAt:
        typeof item?.expiresAt === 'number' && Number.isFinite(item.expiresAt)
          ? item.expiresAt
          : 0,
    };
    entries[i] = entry;
    if (enabled && ruleDomain) {
      activeCount++;
      let bucket = byDomain.get(ruleDomain);
      if (!bucket) {
        bucket = [];
        byDomain.set(ruleDomain, bucket);
      }
      bucket.push(entry);
    }
  }

  const compiled: CompiledDomainIndex = { entries, byDomain, activeCount };
  compiledDomainIndexCache.set(items, compiled);
  return compiled;
}

/**
 * Identifies the official @grok account strictly by immutable restId or exact case-insensitive handle.
 * Display names and lookalike handles (e.g. @grok_bot, @grok123) are never treated as official.
 */
export function isOfficialGrokAuthor(
  author?: Pick<ExtractedAuthor, 'restId' | 'screenName'> | null
): boolean {
  if (!author) return false;
  if (author.restId === OFFICIAL_GROK_UID) return true;
  return (author.screenName ?? '').toLowerCase() === OFFICIAL_GROK_SCREEN_NAME;
}

function isProtectedOfficialGrok(
  author: Pick<ExtractedAuthor, 'restId' | 'screenName'>,
  config: FilterConfig
): boolean {
  if (!isOfficialGrokAuthor(author)) return false;
  const grokCfg = config.rules.grokFilter;
  return grokCfg ? Boolean(grokCfg.enabled && grokCfg.protectOfficialGrok) : true;
}

/**
 * Checks whether an account carries X's institutional gold ('Business') or grey ('Government') verification badge.
 */
export function isInstitutionalVerifiedAuthor(
  author?: Pick<ExtractedAuthor, 'verifiedType'> | null
): boolean {
  if (!author) return false;
  return (
    author.verifiedType === 'Business' || author.verifiedType === 'Government'
  );
}

function shouldCheckDailyAverageRate(
  author: ExtractedAuthor,
  config: FilterConfig
): boolean {
  const hf = config.rules.highFrequency;
  if (!(hf.dailyAverageEnabled ?? true)) return false;
  const maxFlw = hf.dailyAverageMaxFollowers ?? 5000;
  if (maxFlw <= 0) return true;
  if (author.followersCount < maxFlw) return true;
  const aq = config.rules.accountQuality;
  const minFollowing = aq?.minFollowingForRatioCheck ?? 500;
  const maxRatio = aq?.maxFollowRatio ?? 15;
  return author.friendsCount >= minFollowing && author.followRatio > maxRatio;
}

function hasNonAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 0x7f) return true;
  }
  return false;
}

/**
 * Normalizes a user-supplied domain rule (strips scheme, auth, port, path, query, fragment, leading `*./www.`, trailing dots, and converts IDN to ASCII punycode).
 */
export function normalizeDomainRule(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (!s) return '';
  if (EXPLICIT_NON_HTTP_SCHEME_RE.test(s)) {
    return '';
  }
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/\//, '');
  const cut = s.search(/[/?#\\]/);
  if (cut !== -1) s = s.slice(0, cut);
  const atIdx = s.lastIndexOf('@');
  if (atIdx !== -1) s = s.slice(atIdx + 1);
  if (!s.startsWith('[')) {
    const colonIdx = s.indexOf(':');
    if (colonIdx !== -1) s = s.slice(0, colonIdx);
  }
  s = s.replace(/^(?:\*\.)+/, '').replace(/^\.+/, '');
  if (DOUBLE_TRAILING_DOT_RE.test(s)) {
    return s;
  }
  if (hasNonAscii(s)) {
    try {
      const parsed = new URL(`https://${s}`);
      if (
        parsed.pathname !== '/' ||
        parsed.search ||
        parsed.hash ||
        parsed.port ||
        parsed.username ||
        parsed.password
      ) {
        return s;
      }
      s = parsed.hostname.toLowerCase();
    } catch {
      return s;
    }
  }
  s = s.replace(/\.$/, '');
  if (s.endsWith('.')) {
    return s;
  }
  if (s.startsWith('www.') && s.indexOf('.', 4) > 4) {
    s = s.slice(4);
  }
  return s;
}

/**
 * Validates a normalized hostname rule (requires >= 2 DNS labels, valid ASCII/punycode TLD, rejects IPs/localhost/wildcards).
 */
export function isValidDomainRule(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) return false;
  }
  return DOMAIN_TLD_RE.test(labels[labels.length - 1]!);
}

function getValidNormalizedDomain(rawDomain: string): string | null {
  if (validDomainRuleCache.has(rawDomain)) {
    return validDomainRuleCache.get(rawDomain) ?? null;
  }
  const normalized = normalizeDomainRule(rawDomain);
  const valid = isValidDomainRule(normalized) ? normalized : null;
  if (validDomainRuleCache.size >= MAX_DOMAIN_CACHE_ENTRIES) {
    const oldestKey = validDomainRuleCache.keys().next().value;
    if (oldestKey !== undefined) {
      validDomainRuleCache.delete(oldestKey);
    }
  }
  validDomainRuleCache.set(rawDomain, valid);
  return valid;
}

/**
 * Extracts lowercase hostname (without trailing dot) from an http(s) or scheme-less URL.
 * Rejects non-http(s) schemes (javascript:, mailto:, data:, etc.) and malformed double trailing dots.
 */
export function extractHostnameFromUrl(rawUrl: string): string | null {
  if (hostnameCache.has(rawUrl)) {
    return hostnameCache.get(rawUrl) ?? null;
  }
  const trimmed = rawUrl.trim();
  let result: string | null = null;
  if (trimmed && !/\s/.test(trimmed)) {
    let candidate: string | null = null;
    if (/^https?:\/\//i.test(trimmed)) {
      candidate = trimmed;
    } else if (/^\/\//.test(trimmed)) {
      candidate = `https:${trimmed}`;
    } else if (
      /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ||
      EXPLICIT_NON_HTTP_SCHEME_RE.test(trimmed)
    ) {
      candidate = null;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      if (
        SCHEMELESS_HOST_PORT_RE.test(trimmed) ||
        SCHEMELESS_USERINFO_HOST_RE.test(trimmed)
      ) {
        candidate = `https://${trimmed}`;
      }
    } else if (trimmed.includes('.')) {
      candidate = `https://${trimmed}`;
    }
    if (candidate) {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
          result = host && !host.endsWith('.') ? host : null;
        }
      } catch {
        result = null;
      }
    }
  }
  if (hostnameCache.size >= MAX_DOMAIN_CACHE_ENTRIES) {
    const oldestKey = hostnameCache.keys().next().value;
    if (oldestKey !== undefined) {
      hostnameCache.delete(oldestKey);
    }
  }
  hostnameCache.set(rawUrl, result);
  return result;
}

/**
 * Matches a hostname strictly against an exact root domain or its subdomains (never arbitrary substring matches).
 */
export function matchesDomainRule(host: string, ruleDomain: string): boolean {
  if (!host || /[/?#\\@:\s]/.test(host) || DOUBLE_TRAILING_DOT_RE.test(host)) {
    return false;
  }
  let h = host.toLowerCase();
  if (hasNonAscii(h)) {
    try {
      const parsed = new URL(`https://${h}`);
      if (
        parsed.pathname !== '/' ||
        parsed.search ||
        parsed.hash ||
        parsed.port ||
        parsed.username ||
        parsed.password
      ) {
        return false;
      }
      h = parsed.hostname.toLowerCase();
    } catch {
      return false;
    }
  }
  h = h.replace(/\.$/, '');
  const d = getValidNormalizedDomain(ruleDomain);
  if (!h || h.startsWith('.') || h.endsWith('.') || h.includes('..') || !d) {
    return false;
  }
  return h === d || h.endsWith(`.${d}`);
}

const MAX_TRACKED_WINDOW_AUTHORS = 3000;
const MAX_TWEETS_PER_AUTHOR = 256;

/**
 * Tracks how many distinct tweets by each author were published within a configurable
 * real-timestamp sliding window (e.g. 1h), safely handling out-of-order and multi-day search/profile feeds.
 */
export class SlidingWindowTracker {
  private history = new Map<string, Map<string, number>>();

  private countInWindow(
    authorTweets: Map<string, number>,
    effectiveTs: number,
    windowMs: number
  ): number {
    const near: number[] = [];
    for (const ts of authorTweets.values()) {
      if (Math.abs(ts - effectiveTs) <= windowMs) {
        near.push(ts);
      }
    }
    if (near.length <= 1) return near.length;
    near.sort((a, b) => a - b);
    let left = 0;
    let best = 1;
    for (let right = 0; right < near.length; right++) {
      while (near[right]! - near[left]! > windowMs) {
        left++;
      }
      const spanCount = right - left + 1;
      if (spanCount > best) {
        best = spanCount;
      }
    }
    return best;
  }

  public recordAndCount(
    authorUid: string,
    tweetId: string,
    windowHours: number,
    now = Date.now()
  ): number {
    if (!authorUid || !tweetId) return 1;
    const safeHours = Number.isFinite(windowHours)
      ? Math.max(0.1, windowHours)
      : 1;
    const windowMs = safeHours * 3600_000;
    const safeNow = Number.isFinite(now) ? now : Date.now();

    let authorTweets = this.history.get(authorUid);
    if (authorTweets) {
      this.history.delete(authorUid);
      this.history.set(authorUid, authorTweets);
    } else {
      if (this.history.size >= MAX_TRACKED_WINDOW_AUTHORS) {
        const oldestAuthor = this.history.keys().next().value;
        if (oldestAuthor !== undefined) {
          this.history.delete(oldestAuthor);
        }
      }
      authorTweets = new Map<string, number>();
      this.history.set(authorUid, authorTweets);
    }

    const existingTs = authorTweets.get(tweetId);
    if (existingTs !== undefined) {
      authorTweets.delete(tweetId);
      authorTweets.set(tweetId, existingTs);
      return this.countInWindow(authorTweets, existingTs, windowMs);
    }

    if (authorTweets.size >= MAX_TWEETS_PER_AUTHOR) {
      const oldestTweetId = authorTweets.keys().next().value;
      if (oldestTweetId !== undefined) {
        authorTweets.delete(oldestTweetId);
      }
    }
    authorTweets.set(tweetId, safeNow);
    return this.countInWindow(authorTweets, safeNow, windowMs);
  }

  public clear(): void {
    this.history.clear();
  }

  public count(
    authorUid: string,
    windowHours: number,
    now = Date.now(),
    tweetId?: string
  ): number {
    if (!authorUid) return 0;
    const authorTweets = this.history.get(authorUid);
    if (!authorTweets || authorTweets.size === 0) return 0;
    const safeHours = Number.isFinite(windowHours)
      ? Math.max(0.1, windowHours)
      : 1;
    const windowMs = safeHours * 3600_000;
    const recordedTs = tweetId ? authorTweets.get(tweetId) : undefined;
    const effectiveTs =
      recordedTs !== undefined
        ? recordedTs
        : Number.isFinite(now)
          ? now
          : Date.now();
    return this.countInWindow(authorTweets, effectiveTs, windowMs);
  }
}

interface DuplicateOrigin {
  firstTweetId: string;
  firstAuthorUid: string;
  seenTweetIds: Set<string>;
}

const MAX_TRACKED_THREADS = 200;
const MAX_SIGNATURES_PER_THREAD = 500;
const MAX_SEEN_TWEETS_PER_SIGNATURE = 1000;
const MAX_TOP_LEVEL_AUTHORS_PER_THREAD = 500;
const MAX_TOP_LEVEL_TWEETS_PER_AUTHOR = 256;
const MAX_TRUSTED_MODULES = 500;

/**
 * Bounded-memory tracker detecting identical copy-paste replies, per-author top-level reply ordinals,
 * and trusted conversation thread module persistence across paginated TweetDetail responses.
 */
export class ThreadDuplicateTracker {
  private threads = new Map<string, Map<string, DuplicateOrigin>>();
  private topLevelByThread = new Map<string, Map<string, string[]>>();
  private trustedModules = new Set<string>();
  private focalAuthors = new Map<string, FocalTweetAuthor>();

  public recordAndCheck(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    normalized: string
  ): boolean {
    if (!threadKey || !tweetId || !authorUid || !normalized) return false;

    let sigs = this.threads.get(threadKey);
    if (sigs) {
      // Touch for LRU recency so the active thread is not evicted
      this.threads.delete(threadKey);
      this.threads.set(threadKey, sigs);
    } else {
      if (this.threads.size >= MAX_TRACKED_THREADS) {
        const oldestKey = this.threads.keys().next().value;
        if (oldestKey !== undefined) this.threads.delete(oldestKey);
      }
      sigs = new Map<string, DuplicateOrigin>();
      this.threads.set(threadKey, sigs);
    }

    const existing = sigs.get(normalized);
    if (!existing) {
      if (sigs.size >= MAX_SIGNATURES_PER_THREAD) {
        const oldestSig = sigs.keys().next().value;
        if (oldestSig !== undefined) sigs.delete(oldestSig);
      }
      sigs.set(normalized, {
        firstTweetId: tweetId,
        firstAuthorUid: authorUid,
        seenTweetIds: new Set([tweetId]),
      });
      return false;
    }

    // Touch for LRU recency so actively repeating spam templates stay tracked under viral-thread churn
    sigs.delete(normalized);
    sigs.set(normalized, existing);

    if (existing.firstTweetId === tweetId) return false;
    if (existing.firstAuthorUid === authorUid) return false;

    if (existing.seenTweetIds.size < MAX_SEEN_TWEETS_PER_SIGNATURE) {
      existing.seenTweetIds.add(tweetId);
    }
    return true;
  }

  public isDuplicate(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    normalized: string
  ): boolean {
    if (!threadKey || !tweetId || !authorUid || !normalized) return false;
    const existing = this.threads.get(threadKey)?.get(normalized);
    if (!existing || existing.firstTweetId === tweetId) return false;
    return existing.firstAuthorUid !== authorUid;
  }

  public getDuplicateCount(threadKey: string, normalized: string): number {
    if (!threadKey || !normalized) return 0;
    const existing = this.threads.get(threadKey)?.get(normalized);
    return existing ? existing.seenTweetIds.size : 0;
  }

  public recordTopLevelReplyOrdinal(
    threadKey: string,
    tweetId: string,
    authorUid: string,
    record = true
  ): number {
    if (!threadKey || !tweetId || !authorUid) return 1;

    let byAuthor = this.topLevelByThread.get(threadKey);
    if (!byAuthor) {
      if (!record) return 1;
      if (this.topLevelByThread.size >= MAX_TRACKED_THREADS) {
        const oldestThread = this.topLevelByThread.keys().next().value;
        if (oldestThread !== undefined) {
          this.topLevelByThread.delete(oldestThread);
        }
      }
      byAuthor = new Map<string, string[]>();
      this.topLevelByThread.set(threadKey, byAuthor);
    } else if (record) {
      this.topLevelByThread.delete(threadKey);
      this.topLevelByThread.set(threadKey, byAuthor);
    }

    const orderedIds = byAuthor.get(authorUid);
    if (!orderedIds) {
      if (!record) return 1;
      if (byAuthor.size >= MAX_TOP_LEVEL_AUTHORS_PER_THREAD) {
        const oldestAuthor = byAuthor.keys().next().value;
        if (oldestAuthor !== undefined) {
          byAuthor.delete(oldestAuthor);
        }
      }
      byAuthor.set(authorUid, [tweetId]);
      return 1;
    }

    const existingIdx = orderedIds.indexOf(tweetId);
    if (existingIdx !== -1) {
      if (record) {
        byAuthor.delete(authorUid);
        byAuthor.set(authorUid, orderedIds);
      }
      return existingIdx + 1;
    }

    if (!record) {
      return orderedIds.length + 1;
    }

    byAuthor.delete(authorUid);
    byAuthor.set(authorUid, orderedIds);
    if (orderedIds.length < MAX_TOP_LEVEL_TWEETS_PER_AUTHOR) {
      orderedIds.push(tweetId);
      return orderedIds.length;
    }
    return orderedIds.length + 1;
  }

  public markTrustedModule(entryId: string): void {
    if (!entryId) return;
    if (this.trustedModules.has(entryId)) {
      this.trustedModules.delete(entryId);
    } else if (this.trustedModules.size >= MAX_TRUSTED_MODULES) {
      const oldest = this.trustedModules.values().next().value;
      if (oldest !== undefined) {
        this.trustedModules.delete(oldest);
      }
    }
    this.trustedModules.add(entryId);
  }

  public isTrustedModule(entryId: string): boolean {
    if (!entryId) return false;
    return this.trustedModules.has(entryId);
  }

  public recordFocalAuthor(
    focalTweetId: string,
    focalAuthor: FocalTweetAuthor
  ): void {
    if (!focalTweetId || !focalAuthor?.restId) return;
    if (this.focalAuthors.has(focalTweetId)) {
      this.focalAuthors.delete(focalTweetId);
    } else if (this.focalAuthors.size >= MAX_TRACKED_THREADS) {
      const oldest = this.focalAuthors.keys().next().value;
      if (oldest !== undefined) {
        this.focalAuthors.delete(oldest);
      }
    }
    this.focalAuthors.set(focalTweetId, focalAuthor);
  }

  public getFocalAuthor(focalTweetId: string): FocalTweetAuthor | undefined {
    if (!focalTweetId) return undefined;
    return this.focalAuthors.get(focalTweetId);
  }

  public clear(): void {
    this.threads.clear();
    this.topLevelByThread.clear();
    this.trustedModules.clear();
    this.focalAuthors.clear();
  }
}

interface KeywordCandidate {
  slot: AuthorSlot;
  author: ExtractedAuthor;
  targets: Record<KeywordMatchScope, string>;
}

interface DomainCandidate {
  slot: AuthorSlot;
  author: ExtractedAuthor;
  hosts: Array<{ host: string; scope: 'url' | 'bio' }>;
}

type AuthorSlot = 'primary' | 'rt' | 'qt';

function isTrailingAsciiUrlPunct(code: number): boolean {
  return (
    code === 46 || // .
    code === 44 || // ,
    code === 59 || // ;
    code === 58 || // :
    code === 33 || // !
    code === 63 || // ?
    code === 41 || // )
    code === 93 // ]
  );
}

function extractFreeTextUrls(raw: string): string[] {
  if (!raw || !raw.includes('://')) return [];
  const matches = raw.match(FREE_TEXT_URL_EXTRACT_RE);
  if (!matches) return [];
  const out: string[] = [];
  for (let i = 0; i < matches.length; i++) {
    const rawMatch = matches[i]!;
    let end = rawMatch.length;
    while (end > 0 && isTrailingAsciiUrlPunct(rawMatch.charCodeAt(end - 1))) {
      end--;
    }
    if (end > 8) {
      out.push(end === rawMatch.length ? rawMatch : rawMatch.slice(0, end));
    }
  }
  return out;
}

function makeVirtualSecondaryAuthor(screenName = ''): ExtractedAuthor {
  return {
    restId: '',
    screenName,
    name: screenName,
    bio: '',
    bioUrls: [],
    createdAt: '',
    accountAgeDays: 0,
    statusesCount: 0,
    dailyTweetRate: 0,
    followersCount: 0,
    friendsCount: 0,
    followRatio: 0,
    mediaCount: 0,
    favouritesCount: 0,
    isBlueVerified: false,
    following: false,
    defaultProfileImage: false,
  };
}

function extractCandidateHosts(
  urlList: string[],
  bioUrlList: string[]
): Array<{ host: string; scope: 'url' | 'bio' }> {
  if (urlList.length === 0 && bioUrlList.length === 0) return [];
  const hosts: Array<{ host: string; scope: 'url' | 'bio' }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < urlList.length; i++) {
    const host = extractHostnameFromUrl(urlList[i]!);
    if (host && !seen.has(`u:${host}`)) {
      seen.add(`u:${host}`);
      hosts.push({ host, scope: 'url' });
    }
  }
  for (let i = 0; i < bioUrlList.length; i++) {
    const host = extractHostnameFromUrl(bioUrlList[i]!);
    if (host && !seen.has(`b:${host}`)) {
      seen.add(`b:${host}`);
      hosts.push({ host, scope: 'bio' });
    }
  }
  return hosts;
}

class TweetMatchContext {
  public readonly isThirdPartyReplyContext: boolean;
  private readonly rtPrefixMatch: RegExpMatchArray | null;
  private readonly isPureRtText: boolean;
  private readonly hasVirtualRt: boolean;
  private readonly hasVirtualQt: boolean;
  private kwPrimary?: KeywordCandidate;
  private kwRt?: KeywordCandidate | null;
  private kwQt?: KeywordCandidate | null;
  private domPrimary?: DomainCandidate | null;
  private domRt?: DomainCandidate | null;
  private domQt?: DomainCandidate | null;

  constructor(private readonly tweet: ExtractedTweet) {
    const isAuthorSelfReplyOutsideForeignThread =
      Boolean(
        tweet.inReplyToUserId &&
          tweet.author.restId &&
          tweet.inReplyToUserId === tweet.author.restId
      ) &&
      !tweet.focalAuthor?.restId &&
      (!tweet.focalTweetId ||
        !tweet.inReplyToTweetId ||
        tweet.inReplyToTweetId === tweet.focalTweetId);
    this.isThirdPartyReplyContext =
      (tweet.scene === 'reply' || tweet.isReply) &&
      !isAuthorSelfReplyOutsideForeignThread &&
      !(
        tweet.focalAuthor?.restId &&
        tweet.author.restId === tweet.focalAuthor.restId
      );
    this.rtPrefixMatch = (tweet.text ?? '').match(RT_TEXT_PREFIX_RE);
    this.isPureRtText = Boolean(
      tweet.retweetedAuthor ||
        tweet.retweetedText !== undefined ||
        (tweet.retweetedUrls && tweet.retweetedUrls.length > 0) ||
        this.rtPrefixMatch
    );
    this.hasVirtualRt =
      !tweet.retweetedAuthor &&
      Boolean(
        tweet.retweetedText !== undefined ||
          (tweet.retweetedUrls && tweet.retweetedUrls.length > 0) ||
          this.rtPrefixMatch
      );
    this.hasVirtualQt =
      !tweet.quotedAuthor &&
      Boolean(
        tweet.quotedText !== undefined ||
          (tweet.quotedUrls && tweet.quotedUrls.length > 0)
      );
  }

  public getEffectiveRtText(): string {
    const { tweet } = this;
    if (tweet.retweetedText !== undefined) return tweet.retweetedText;
    if (this.rtPrefixMatch) {
      return (tweet.text ?? '').slice(this.rtPrefixMatch[0].length);
    }
    if (tweet.retweetedAuthor) {
      if (!tweet.quotedAuthor && tweet.quotedText) return tweet.quotedText;
      return tweet.text ?? '';
    }
    return '';
  }

  public getResolvedRtAuthor(): ExtractedAuthor | null {
    if (this.tweet.retweetedAuthor) return this.tweet.retweetedAuthor;
    if (this.hasVirtualRt) {
      return makeVirtualSecondaryAuthor(this.rtPrefixMatch?.[1] ?? '');
    }
    return null;
  }

  public getResolvedQtAuthor(): ExtractedAuthor | null {
    if (this.tweet.quotedAuthor) return this.tweet.quotedAuthor;
    if (this.hasVirtualQt) {
      return makeVirtualSecondaryAuthor('');
    }
    return null;
  }

  private getPrimaryUrls(): string[] {
    const { tweet } = this;
    if (this.isPureRtText && tweet.retweetedUrls === undefined) {
      return [];
    }
    return Array.isArray(tweet.urls) ? tweet.urls : [];
  }

  private getRtUrls(): string[] {
    const { tweet } = this;
    const explicitUrls =
      tweet.retweetedUrls !== undefined
        ? tweet.retweetedUrls
        : Array.isArray(tweet.urls)
          ? tweet.urls
          : [];
    if (!tweet.retweetedAuthor) {
      const rtBody = this.getEffectiveRtText();
      if (rtBody) {
        const extracted = extractFreeTextUrls(rtBody);
        if (extracted.length > 0) {
          return explicitUrls.length > 0
            ? [...explicitUrls, ...extracted]
            : extracted;
        }
      }
    }
    return explicitUrls;
  }

  private getQtUrls(): string[] {
    const { tweet } = this;
    const explicitUrls = tweet.quotedUrls ?? [];
    if (!tweet.quotedAuthor && tweet.quotedText) {
      const extracted = extractFreeTextUrls(tweet.quotedText);
      if (extracted.length > 0) {
        return explicitUrls.length > 0
          ? [...explicitUrls, ...extracted]
          : extracted;
      }
    }
    return explicitUrls;
  }

  public getKeywordCandidate(slot: AuthorSlot): KeywordCandidate | null {
    const { tweet } = this;
    if (slot === 'primary') {
      if (!this.kwPrimary) {
        const { author } = tweet;
        const authorBioUrls = Array.isArray(author.bioUrls)
          ? author.bioUrls
          : [];
        const baseText = this.isPureRtText ? '' : (tweet.text ?? '');
        const cardText = this.isPureRtText ? '' : (tweet.cardText ?? '');
        const altText = this.isPureRtText ? '' : (tweet.mediaAltText ?? '');
        const extraMeta =
          cardText && altText
            ? `${cardText}\n${altText}`
            : cardText || altText;
        const rawCombinedText = extraMeta
          ? baseText
            ? `${baseText}\n${extraMeta}`
            : extraMeta
          : baseText;
        const primaryUrls = this.getPrimaryUrls();
        const urlStr =
          primaryUrls.length === 0 && authorBioUrls.length === 0
            ? ''
            : [...primaryUrls, ...authorBioUrls].join(' ');
        this.kwPrimary = {
          slot: 'primary',
          author,
          targets: {
            text: normalizeAntiEvasionText(rawCombinedText),
            bio: normalizeAntiEvasionText(author.bio ?? ''),
            name: normalizeAntiEvasionText(
              `${author.name ?? ''} @${author.screenName ?? ''}`
            ),
            url: normalizeAntiEvasionText(urlStr),
          },
        };
      }
      return this.kwPrimary;
    }

    if (slot === 'rt') {
      if (this.kwRt === undefined) {
        const rt = this.getResolvedRtAuthor();
        if (!rt) {
          this.kwRt = null;
        } else {
          const rtBioUrls = Array.isArray(rt.bioUrls) ? rt.bioUrls : [];
          const baseRtText = this.getEffectiveRtText();
          const rtCardText = tweet.retweetedCardText ?? '';
          const rtText = rtCardText
            ? baseRtText
              ? `${baseRtText}\n${rtCardText}`
              : rtCardText
            : baseRtText;
          const rtUrls = this.getRtUrls();
          const urlStr =
            rtUrls.length === 0 && rtBioUrls.length === 0
              ? ''
              : [...rtUrls, ...rtBioUrls].join(' ');
          const nameTarget =
            rt.name || rt.screenName
              ? `${rt.name ?? ''} @${rt.screenName ?? ''}`
              : '';
          this.kwRt = {
            slot: 'rt',
            author: rt,
            targets: {
              text: normalizeAntiEvasionText(rtText),
              bio: normalizeAntiEvasionText(rt.bio ?? ''),
              name: normalizeAntiEvasionText(nameTarget),
              url: normalizeAntiEvasionText(urlStr),
            },
          };
        }
      }
      return this.kwRt;
    }

    if (this.kwQt === undefined) {
      const qt = this.getResolvedQtAuthor();
      if (!qt) {
        this.kwQt = null;
      } else {
        const qtBioUrls = Array.isArray(qt.bioUrls) ? qt.bioUrls : [];
        const qtUrls = this.getQtUrls();
        const urlStr =
          qtUrls.length === 0 && qtBioUrls.length === 0
            ? ''
            : [...qtUrls, ...qtBioUrls].join(' ');
        const nameTarget =
          qt.name || qt.screenName
            ? `${qt.name ?? ''} @${qt.screenName ?? ''}`
            : '';
        const baseQtText = tweet.quotedText ?? '';
        const qtCardText = tweet.quotedCardText ?? '';
        const qtText = qtCardText
          ? baseQtText
            ? `${baseQtText}\n${qtCardText}`
            : qtCardText
          : baseQtText;
        this.kwQt = {
          slot: 'qt',
          author: qt,
          targets: {
            text: normalizeAntiEvasionText(qtText),
            bio: normalizeAntiEvasionText(qt.bio ?? ''),
            name: normalizeAntiEvasionText(nameTarget),
            url: normalizeAntiEvasionText(urlStr),
          },
        };
      }
    }
    return this.kwQt;
  }

  public getDomainCandidate(slot: AuthorSlot): DomainCandidate | null {
    const { tweet } = this;
    if (slot === 'primary') {
      if (this.domPrimary === undefined) {
        const hosts = extractCandidateHosts(
          this.getPrimaryUrls(),
          Array.isArray(tweet.author.bioUrls) ? tweet.author.bioUrls : []
        );
        this.domPrimary =
          hosts.length > 0
            ? { slot: 'primary', author: tweet.author, hosts }
            : null;
      }
      return this.domPrimary;
    }

    if (slot === 'rt') {
      if (this.domRt === undefined) {
        const rt = this.getResolvedRtAuthor();
        if (!rt) {
          this.domRt = null;
        } else {
          const hosts = extractCandidateHosts(
            this.getRtUrls(),
            Array.isArray(rt.bioUrls) ? rt.bioUrls : []
          );
          this.domRt =
            hosts.length > 0 ? { slot: 'rt', author: rt, hosts } : null;
        }
      }
      return this.domRt;
    }

    if (this.domQt === undefined) {
      const qt = this.getResolvedQtAuthor();
      if (!qt) {
        this.domQt = null;
      } else {
        const hosts = extractCandidateHosts(
          this.getQtUrls(),
          Array.isArray(qt.bioUrls) ? qt.bioUrls : []
        );
        this.domQt =
          hosts.length > 0 ? { slot: 'qt', author: qt, hosts } : null;
      }
    }
    return this.domQt;
  }

  public getKeywordCandidates(
    includePrimary: boolean,
    includeRt: boolean,
    includeQt: boolean
  ): KeywordCandidate[] {
    const out: KeywordCandidate[] = [];
    if (includePrimary) {
      const c = this.getKeywordCandidate('primary');
      if (c) out.push(c);
    }
    if (includeRt) {
      const c = this.getKeywordCandidate('rt');
      if (c) out.push(c);
    }
    if (includeQt) {
      const c = this.getKeywordCandidate('qt');
      if (c) out.push(c);
    }
    return out;
  }

  public getDomainCandidates(
    includePrimary: boolean,
    includeRt: boolean,
    includeQt: boolean
  ): DomainCandidate[] {
    const out: DomainCandidate[] = [];
    if (includePrimary) {
      const c = this.getDomainCandidate('primary');
      if (c) out.push(c);
    }
    if (includeRt) {
      const c = this.getDomainCandidate('rt');
      if (c) out.push(c);
    }
    if (includeQt) {
      const c = this.getDomainCandidate('qt');
      if (c) out.push(c);
    }
    return out;
  }
}

interface MatchListOptions {
  includePrimary: boolean;
  includeRt: boolean;
  includeQt: boolean;
  disabledIds?: Set<string> | null;
  enabledLangGroups?: Set<CloudKeywordLangGroup> | null;
  skipPrimaryPackCategories?: ReadonlySet<string> | null;
  primaryClicheDesensitizedText?: string;
  extraExcludeWordsById?: Record<string, string[]> | null;
  nowMs?: number;
  onExcludeWordPrevented?: () => void;
}

function matchKeywordList(
  items: KeywordRuleItem[],
  ctx: TweetMatchContext,
  options: MatchListOptions
): {
  item: KeywordRuleItem;
  matchedScope: KeywordMatchScope;
  matchedAuthor: ExtractedAuthor;
  matchedSlot: AuthorSlot;
} | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const candidates = ctx.getKeywordCandidates(
    options.includePrimary,
    options.includeRt,
    options.includeQt
  );
  if (candidates.length === 0) return null;

  const compiled = getCompiledKeywordList(items);
  const activeEntries = compiled.activeEntries;
  if (activeEntries.length === 0) return null;

  const {
    disabledIds,
    enabledLangGroups,
    skipPrimaryPackCategories,
    primaryClicheDesensitizedText,
    extraExcludeWordsById,
    nowMs = Date.now(),
    onExcludeWordPrevented,
  } = options;
  const isThirdPartyReplyContext = ctx.isThirdPartyReplyContext;
  const hasExtraExcludeMatch = (entryId: string, rawTarget: string): boolean => {
    if (!extraExcludeWordsById) return false;
    const extraWords = getOwnValue(extraExcludeWordsById, entryId);
    if (!Array.isArray(extraWords) || extraWords.length === 0) return false;
    const extraRe = compileExcludeWordsRegex(extraWords);
    return Boolean(extraRe && extraRe.test(rawTarget));
  };

  if (compiled.usePreFilter) {
    const hitChunks = new Uint8Array(compiled.totalChunks);
    let anyChunkHit = false;

    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const scopeChunks = compiled.chunksByScope[sIdx]!;
      if (scopeChunks.length === 0) continue;
      const scope = ALL_SCOPES[sIdx]!;

      let hasNonEmptyTarget = false;
      for (let c = 0; c < candidates.length; c++) {
        if (candidates[c]!.targets[scope]) {
          hasNonEmptyTarget = true;
          break;
        }
      }
      if (!hasNonEmptyTarget) continue;

      for (let k = 0; k < scopeChunks.length; k++) {
        const chunk = scopeChunks[k]!;
        if (
          enabledLangGroups &&
          chunk.langGroup !== null &&
          !enabledLangGroups.has(chunk.langGroup)
        ) {
          continue;
        }
        for (let c = 0; c < candidates.length; c++) {
          const target = candidates[c]!.targets[scope];
          if (target && chunk.regex.test(target)) {
            hitChunks[chunk.id] = 1;
            anyChunkHit = true;
            break;
          }
        }
      }
    }

    if (!anyChunkHit && !compiled.hasDirectOnly) {
      return null;
    }

    for (let i = 0; i < activeEntries.length; i++) {
      const entry = activeEntries[i]!;
      if (entry.expiresAt > 0 && entry.expiresAt <= nowMs) continue;
      if (disabledIds?.has(entry.id)) continue;
      if (enabledLangGroups && !enabledLangGroups.has(entry.langGroup)) continue;
      if (entry.onlyInReplies && !isThirdPartyReplyContext) continue;

      let entryMayMatch = false;
      for (let s = 0; s < entry.scopesTuple.length; s++) {
        const sIdx = getOwnValue(SCOPE_INDEX, entry.scopesTuple[s]);
        if (sIdx === undefined) continue;
        const cid = entry.chunkIdByScope[sIdx];
        if (cid === -1 || (cid >= 0 && hitChunks[cid] === 1)) {
          entryMayMatch = true;
          break;
        }
      }
      if (!entryMayMatch) continue;

      for (let c = 0; c < candidates.length; c++) {
        const cand = candidates[c]!;
        if (
          cand.slot === 'primary' &&
          skipPrimaryPackCategories &&
          entry.packCategory &&
          skipPrimaryPackCategories.has(entry.packCategory)
        ) {
          continue;
        }
        if (
          entry.maxFollowersExempt &&
          cand.author.followersCount >= entry.maxFollowersExempt
        ) {
          continue;
        }
        for (let s = 0; s < entry.scopesTuple.length; s++) {
          const scope = entry.scopesTuple[s]!;
          const sIdx = getOwnValue(SCOPE_INDEX, scope);
          if (sIdx === undefined) continue;
          const cid = entry.chunkIdByScope[sIdx];
          if (cid >= 0 && hitChunks[cid] === 0) continue;
          const rawTarget = getOwnValue(cand.targets, scope);
          if (!rawTarget || !entry.regex!.test(rawTarget)) continue;
          if (
            scope === 'text' &&
            cand.slot === 'primary' &&
            entry.packCategory === 'cliche' &&
            primaryClicheDesensitizedText !== undefined &&
            !entry.regex!.test(primaryClicheDesensitizedText)
          ) {
            continue;
          }
          if (
            (entry.excludeRegex && entry.excludeRegex.test(rawTarget)) ||
            hasExtraExcludeMatch(entry.id, rawTarget)
          ) {
            onExcludeWordPrevented?.();
            continue;
          }
          return {
            item: entry.itemRef,
            matchedScope: scope,
            matchedAuthor: cand.author,
            matchedSlot: cand.slot,
          };
        }
      }
    }
    return null;
  }

  for (let i = 0; i < activeEntries.length; i++) {
    const entry = activeEntries[i]!;
    if (entry.expiresAt > 0 && entry.expiresAt <= nowMs) continue;
    if (disabledIds?.has(entry.id)) continue;
    if (enabledLangGroups && !enabledLangGroups.has(entry.langGroup)) continue;
    if (entry.onlyInReplies && !isThirdPartyReplyContext) continue;

    for (let c = 0; c < candidates.length; c++) {
      const cand = candidates[c]!;
      if (
        cand.slot === 'primary' &&
        skipPrimaryPackCategories &&
        entry.packCategory &&
        skipPrimaryPackCategories.has(entry.packCategory)
      ) {
        continue;
      }
      if (
        entry.maxFollowersExempt &&
        cand.author.followersCount >= entry.maxFollowersExempt
      ) {
        continue;
      }
      for (let s = 0; s < entry.scopesTuple.length; s++) {
        const scope = entry.scopesTuple[s]!;
        const rawTarget = getOwnValue(cand.targets, scope);
        if (!rawTarget || !entry.regex!.test(rawTarget)) continue;
        if (
          scope === 'text' &&
          cand.slot === 'primary' &&
          entry.packCategory === 'cliche' &&
          primaryClicheDesensitizedText !== undefined &&
          !entry.regex!.test(primaryClicheDesensitizedText)
        ) {
          continue;
        }
        if (
          (entry.excludeRegex && entry.excludeRegex.test(rawTarget)) ||
          hasExtraExcludeMatch(entry.id, rawTarget)
        ) {
          onExcludeWordPrevented?.();
          continue;
        }
        return {
          item: entry.itemRef,
          matchedScope: scope,
          matchedAuthor: cand.author,
          matchedSlot: cand.slot,
        };
      }
    }
  }
  return null;
}

function matchDomainList(
  items: DomainRuleItem[],
  ctx: TweetMatchContext,
  options: MatchListOptions
): {
  item: DomainRuleItem;
  ruleDomain: string;
  matchedHost: string;
  matchedScope: 'url' | 'bio';
  matchedAuthor: ExtractedAuthor;
  matchedSlot: AuthorSlot;
} | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const candidates = ctx.getDomainCandidates(
    options.includePrimary,
    options.includeRt,
    options.includeQt
  );
  if (candidates.length === 0) return null;

  const compiled = getCompiledDomainIndex(items);
  if (compiled.activeCount === 0) return null;

  const { disabledIds, nowMs = Date.now() } = options;
  const isThirdPartyReplyContext = ctx.isThirdPartyReplyContext;

  let best: {
    itemIndex: number;
    item: DomainRuleItem;
    ruleDomain: string;
    matchedHost: string;
    matchedScope: 'url' | 'bio';
    matchedAuthor: ExtractedAuthor;
    matchedSlot: AuthorSlot;
  } | null = null;

  for (let c = 0; c < candidates.length; c++) {
    const cand = candidates[c]!;
    const hosts = cand.hosts;
    for (let h = 0; h < hosts.length; h++) {
      const hostEntry = hosts[h]!;
      let suffix = hostEntry.host;
      if (suffix.length > 253) {
        const cutDot = suffix.indexOf('.', suffix.length - 254);
        if (cutDot === -1) continue;
        suffix = suffix.slice(cutDot + 1);
      }
      while (true) {
        const bucket = compiled.byDomain.get(suffix);
        if (bucket) {
          for (let b = 0; b < bucket.length; b++) {
            const rule = bucket[b]!;
            if (best && rule.index >= best.itemIndex) break;
            if (rule.expiresAt > 0 && rule.expiresAt <= nowMs) continue;
            if (disabledIds?.has(rule.id)) continue;
            if (rule.onlyInReplies && !isThirdPartyReplyContext) continue;
            if (
              rule.maxFollowersExempt &&
              cand.author.followersCount >= rule.maxFollowersExempt
            ) {
              continue;
            }
            best = {
              itemIndex: rule.index,
              item: rule.itemRef,
              ruleDomain: rule.ruleDomain!,
              matchedHost: hostEntry.host,
              matchedScope: hostEntry.scope,
              matchedAuthor: cand.author,
              matchedSlot: cand.slot,
            };
            break;
          }
        }
        const dotIdx = suffix.indexOf('.');
        if (dotIdx === -1) break;
        suffix = suffix.slice(dotIdx + 1);
      }
    }
  }

  if (!best) return null;
  return {
    item: best.item,
    ruleDomain: best.ruleDomain,
    matchedHost: best.matchedHost,
    matchedScope: best.matchedScope,
    matchedAuthor: best.matchedAuthor,
    matchedSlot: best.matchedSlot,
  };
}

/**
 * Strips leading/inline @mentions, URLs, and whitespace from a tweet to inspect its substantive text.
 */
export function stripMentionsAndUrls(rawText: string): string {
  if (!rawText) return '';
  let s = rawText.includes('://')
    ? rawText.replace(FREE_TEXT_URL_EXTRACT_RE, ' ')
    : rawText;
  if (s.includes('@')) {
    s = s.replace(MENTION_TOKEN_RE, ' ');
  }
  return s.trim();
}

function isAsciiReplyDecoration(c: number): boolean {
  if (c === 32 || (c >= 9 && c <= 13)) return true;
  return (
    (c >= 33 && c <= 47) ||
    (c >= 58 && c <= 64) ||
    (c >= 91 && c <= 96) ||
    (c >= 123 && c <= 126)
  );
}

function isGuaranteedReplyDecorationNonAscii(cp: number): boolean {
  return (
    cp === 0x200d ||
    cp === 0xfe0e ||
    cp === 0xfe0f ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    (cp >= 0x2010 && cp <= 0x2029) ||
    (cp >= 0x202f && cp <= 0x205f) ||
    (cp >= 0x2190 && cp <= 0x23ff) ||
    (cp >= 0x2500 && cp <= 0x2775) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f680 && cp <= 0x1f6d7) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff)
  );
}

function findFirstNonReplyDecorationIndex(
  text: string,
  fromIdx = 0
): number {
  const len = text.length;
  for (let i = fromIdx; i < len; i++) {
    const c = text.charCodeAt(i);
    if (c < 128) {
      if (isAsciiReplyDecoration(c)) continue;
      return i;
    }
    let cp = c;
    let step = 1;
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < len) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = ((c - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
        step = 2;
      }
    }
    if (isGuaranteedReplyDecorationNonAscii(cp)) {
      i += step - 1;
      continue;
    }
    const ch = step === 2 ? text.slice(i, i + 2) : text[i]!;
    if (NON_REPLY_DECORATION_CHAR_RE.test(ch)) {
      return i;
    }
    i += step - 1;
  }
  return -1;
}

function isPureEmojiOrSymbolFrom(
  cleanedText: string,
  fromIdx = 0
): boolean {
  const len = cleanedText.length;
  if (len === 0) return false;
  for (let i = fromIdx; i < len; i++) {
    const c = cleanedText.charCodeAt(i);
    if (c < 128) {
      if (
        (c >= 48 && c <= 57) ||
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122)
      ) {
        return false;
      }
      continue;
    }
    let cp = c;
    let step = 1;
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < len) {
      const lo = cleanedText.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = ((c - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
        step = 2;
      }
    }
    if (isGuaranteedReplyDecorationNonAscii(cp)) {
      i += step - 1;
      continue;
    }
    if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xac00 && cp <= 0xd7a3)) {
      return false;
    }
    const ch = step === 2 ? cleanedText.slice(i, i + 2) : cleanedText[i]!;
    if (ALNUM_CHAR_RE.test(ch)) {
      return false;
    }
    i += step - 1;
  }
  return true;
}

/**
 * Checks whether a non-empty string consists strictly of emojis, symbols, or punctuation with no letters/CJK/numbers.
 */
export function isPureEmojiOrSymbol(cleanedText: string): boolean {
  return isPureEmojiOrSymbolFrom(cleanedText, 0);
}

function isLowEffortReplyFrom(
  cleanedText: string,
  knownFirstIdx?: number
): boolean {
  if (!cleanedText) return false;
  const firstIdx =
    knownFirstIdx !== undefined
      ? knownFirstIdx
      : findFirstNonReplyDecorationIndex(cleanedText, 0);
  if (firstIdx === -1) return false;
  const rest =
    firstIdx === 0 ? cleanedText : cleanedText.slice(firstIdx);
  const match = LOW_EFFORT_REPLY_PREFIX_RE.exec(rest);
  if (!match) return false;
  return findFirstNonReplyDecorationIndex(rest, match[0].length) === -1;
}

/**
 * Checks whether a reply (after stripping @mentions/URLs and optional citation desensitization)
 * consists solely of a single low-effort water phrase wrapped in symmetric leading/trailing
 * punctuation, symbols, emojis, variation selectors, or ZWJ characters in O(N) linear time.
 */
export function isLowEffortReply(cleanedText: string): boolean {
  return isLowEffortReplyFrom(cleanedText);
}

function isZeroWeightFastRange(cp: number): boolean {
  if (cp >= 0x2000 && cp <= 0x206f) return true;
  if (
    cp >= 0x2190 &&
    cp <= 0x2bff &&
    !(cp >= 0x2460 && cp <= 0x24ff) &&
    !(cp >= 0x2776 && cp <= 0x2793)
  ) {
    return true;
  }
  if (cp >= 0xfe00 && cp <= 0xfe0f) return true;
  return cp >= 0x1f300 && cp <= 0x1faff;
}

function computeWeightedTextLengthBounded(
  cleanedText: string,
  maxNeeded: number,
  fromIdx = 0
): number {
  let weight = 0;
  const len = cleanedText.length;
  for (let i = fromIdx; i < len; i++) {
    if (weight >= maxNeeded) return weight;
    const c = cleanedText.charCodeAt(i);
    if (c < 128) {
      if (
        (c >= 48 && c <= 57) ||
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122)
      ) {
        weight += 1;
      }
      continue;
    }
    let cp = c;
    let step = 1;
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < len) {
      const lo = cleanedText.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = ((c - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
        step = 2;
      }
    }
    if (isZeroWeightFastRange(cp)) {
      i += step - 1;
      continue;
    }
    if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xac00 && cp <= 0xd7a3)) {
      weight += 2;
      i += step - 1;
      continue;
    }
    const ch = step === 2 ? cleanedText.slice(i, i + 2) : cleanedText[i]!;
    if (CJK_CHAR_RE.test(ch)) {
      weight += 2;
    } else if (ALNUM_CHAR_RE.test(ch)) {
      weight += 1;
    }
    i += step - 1;
  }
  return weight;
}

/**
 * Computes information-weighted text length:
 * - CJK / Hiragana / Katakana / Hangul characters count as 2
 * - Other letters and digits count as 1
 * - Punctuation, spaces, and emojis count as 0
 */
export function computeWeightedTextLength(cleanedText: string): number {
  return computeWeightedTextLengthBounded(cleanedText, Infinity);
}

function isBmpNfkcInertNonAlnum(c: number): boolean {
  if (c < 0x80) {
    return !(
      (c >= 0x30 && c <= 0x39) ||
      (c >= 0x41 && c <= 0x5a) ||
      (c >= 0x61 && c <= 0x7a)
    );
  }
  return (
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x2600 && c <= 0x2775) ||
    (c >= 0xfe00 && c <= 0xfe0f)
  );
}

function compactNfkcInertNonAlnum(text: string): string {
  const len = text.length;
  let out = '';
  let keepStart = 0;
  let lastWasSep = false;
  let i = 0;
  while (i < len) {
    const c = text.charCodeAt(i);
    let inertStep = 0;
    if (isBmpNfkcInertNonAlnum(c)) {
      inertStep = 1;
    } else if (c >= 0xd83c && c <= 0xd83e && i + 1 < len) {
      const lo = text.charCodeAt(i + 1);
      if (
        (c === 0xd83c && lo >= 0xdf00 && lo <= 0xdfff) ||
        (c === 0xd83d && lo >= 0xdc00 && lo <= 0xdfff) ||
        (c === 0xd83e && lo >= 0xdc00 && lo <= 0xdeff)
      ) {
        inertStep = 2;
      }
    }
    if (inertStep > 0) {
      if (keepStart < i) {
        out += text.slice(keepStart, i);
        lastWasSep = false;
      }
      if (!lastWasSep) {
        out += '\n';
        lastWasSep = true;
      }
      i += inertStep;
      keepStart = i;
    } else {
      lastWasSep = false;
      i += 1;
    }
  }
  if (keepStart === 0) return text;
  if (keepStart < len) out += text.slice(keepStart);
  return out;
}

/**
 * Normalizes a reply for deterministic exact duplicate matching:
 * strips @mentions and URLs, NFKC-lowercases and removes punctuation/whitespace, then computes NFKC-invariant weighted length.
 */
export function normalizeReplyForDedup(rawText: string): {
  normalized: string;
  weightedLength: number;
} {
  const stripped = stripMentionsAndUrls(rawText);
  const compacted = compactNfkcInertNonAlnum(stripped);
  if (!hasNonAscii(compacted)) {
    const normalized = compacted.toLowerCase().replace(/[^a-z0-9]+/g, '');
    return { normalized, weightedLength: normalized.length };
  }
  const normalized = compacted
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
  const weightedLength = computeWeightedTextLength(normalized);
  return { normalized, weightedLength };
}

/**
 * Checks whether a Quote Tweet's outer commentary has substantive content
 * (non-empty and not a single emoji/symbol or pure punctuation after stripping @mentions and URLs).
 */
export function hasSubstantiveQuoteComment(rawText: string): boolean {
  if (typeof rawText !== 'string') return false;
  const cleaned = stripMentionsAndUrls(rawText);
  if (!cleaned) return false;
  const stripped = cleaned.replace(NON_SUBSTANTIVE_NOISE_RE, '');
  if (!stripped) return false;
  let start = 0;
  let end = stripped.length;
  while (start < end && stripped.charCodeAt(start) === 0x200d) {
    start++;
  }
  while (end > start && stripped.charCodeAt(end - 1) === 0x200d) {
    end--;
  }
  if (start >= end) return false;
  const core =
    start > 0 || end < stripped.length ? stripped.slice(start, end) : stripped;
  if (PURE_EMOJI_MODIFIERS_OR_MARKS_RE.test(core)) return false;
  return !SINGLE_EMOJI_OR_SYMBOL_GRAPHEME_RE.test(core);
}

/**
 * Strips short quoted/guillemet snippets in reply meta-discussions when the surrounding
 * unquoted commentary has >= 4 weighted characters, preventing false hits when discussing cliché words.
 */
export function desensitizeQuotedCitations(rawText: string): string {
  if (!rawText || !QUICK_QUOTE_CHAR_RE.test(rawText)) return rawText;
  const stripped = rawText.replace(CITED_SNIPPET_RE, ' ');
  if (stripped === rawText) return rawText;
  if (computeWeightedTextLength(stripMentionsAndUrls(stripped)) < 4) {
    return rawText;
  }
  return stripped;
}

function editDistanceAtMost2(a: string, b: string): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  const diff = m - n;
  if (diff < -2 || diff > 2) return 3;
  if (n === 0) return m;
  if (m === 0) return n;

  // Ukkonen exact k = 2 diagonal band (offsets d = j - i in [-2, -1, 0, +1, +2]; INF = 4 > 2)
  let b0 = 4;
  let b1 = 4;
  let b2 = 0;
  let b3 = m >= 1 ? 1 : 4;
  let b4 = m >= 2 ? 2 : 4;

  for (let i = 1; i <= n; i++) {
    const ca = a.charCodeAt(i - 1);

    const j0 = i - 2;
    let n0 = 4;
    if (j0 === 0) {
      n0 = i;
    } else if (j0 > 0 && j0 <= m) {
      const diag = b0 + (ca === b.charCodeAt(j0 - 1) ? 0 : 1);
      const top = b1 + 1;
      n0 = diag < top ? diag : top;
    }

    const j1 = i - 1;
    let n1 = 4;
    if (j1 === 0) {
      n1 = i;
    } else if (j1 <= m) {
      const diag = b1 + (ca === b.charCodeAt(j1 - 1) ? 0 : 1);
      const top = b2 + 1;
      const left = n0 + 1;
      n1 = diag < top ? (diag < left ? diag : left) : top < left ? top : left;
    }

    let n2 = 4;
    if (i <= m) {
      const diag = b2 + (ca === b.charCodeAt(i - 1) ? 0 : 1);
      const top = b3 + 1;
      const left = n1 + 1;
      n2 = diag < top ? (diag < left ? diag : left) : top < left ? top : left;
    }

    const j3 = i + 1;
    let n3 = 4;
    if (j3 <= m) {
      const diag = b3 + (ca === b.charCodeAt(j3 - 1) ? 0 : 1);
      const top = b4 + 1;
      const left = n2 + 1;
      n3 = diag < top ? (diag < left ? diag : left) : top < left ? top : left;
    }

    const j4 = i + 2;
    let n4 = 4;
    if (j4 <= m) {
      const diag = b4 + (ca === b.charCodeAt(j4 - 1) ? 0 : 1);
      const left = n3 + 1;
      n4 = diag < left ? diag : left;
    }

    if (n0 > 2 && n1 > 2 && n2 > 2 && n3 > 2 && n4 > 2) {
      return 3;
    }
    b0 = n0;
    b1 = n1;
    b2 = n2;
    b3 = n3;
    b4 = n4;
  }

  const ans =
    diff === -2 ? b0 : diff === -1 ? b1 : diff === 0 ? b2 : diff === 1 ? b3 : b4;
  return ans > 2 ? 3 : ans;
}

function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i++;
  return i;
}

export function isLikelyImpersonator(
  author: ExtractedAuthor,
  focal: FocalTweetAuthor,
  replyText = ''
): boolean {
  if (!author.restId || !focal.restId || author.restId === focal.restId) {
    return false;
  }
  if (isInstitutionalVerifiedAuthor(author)) {
    return false;
  }
  if (author.following || focal.followersCount < 1000) {
    return false;
  }
  if (author.followersCount >= Math.max(1000, focal.followersCount * 0.08)) {
    return false;
  }

  const aHandle = (author.screenName ?? '').toLowerCase().replace(/_/g, '');
  const fHandle = (focal.screenName ?? '').toLowerCase().replace(/_/g, '');
  if (
    fHandle.length >= 4 &&
    aHandle.length >= 4 &&
    aHandle.length <= 64 &&
    fHandle.length <= 64 &&
    author.followersCount < focal.followersCount * 0.05 &&
    (editDistanceAtMost2(aHandle, fHandle) <= 2 ||
      (aHandle.includes(fHandle) && aHandle.length <= fHandle.length + 5))
  ) {
    return true;
  }

  const normName = (s: string) =>
    (s ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  const aName = normName(author.name);
  const fName = normName(focal.name);
  if (
    aName.length >= 2 &&
    aName === fName &&
    author.followersCount < Math.max(500, focal.followersCount * 0.02)
  ) {
    if (fHandle.length >= 4 && commonPrefixLength(aHandle, fHandle) >= 4) {
      return true;
    }
    const bioUrlsJoined = Array.isArray(author.bioUrls)
      ? author.bioUrls.join(' ')
      : '';
    const bioAndReply = `${author.bio ?? ''} ${bioUrlsJoined} ${replyText}`;
    if (
      (author.accountAgeDays > 0 && author.accountAgeDays < 30) ||
      author.followersCount < 50 ||
      HIGH_RISK_BIO_LINK_RE.test(bioAndReply) ||
      IMPERSONATOR_LURE_RE.test(bioAndReply)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Evaluates an author's profile to generate risk badges (used on User Profile pages and tooltips).
 */
export function evaluateAuthorProfile(
  author: ExtractedAuthor,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  viewerUid?: string,
  nowMs?: number,
  protectedAnchors?: readonly ProtectedAnchor[]
): {
  riskBadges: string[];
  primaryReason?: string;
  primaryRuleId?: TriggeredRuleId;
  hasCrowdBadge?: boolean;
  impersonatedTarget?: ImpersonatedTargetInfo;
} {
  const riskBadges: string[] = [];
  let primaryReason: string | undefined;
  let primaryRuleId: TriggeredRuleId | undefined;
  let hasCrowdBadge = false;
  let impersonatedTarget: ImpersonatedTargetInfo | undefined;

  const resolvedViewerUid =
    typeof viewerUid === 'string' && viewerUid.length > 0
      ? viewerUid
      : undefined;

  const recordRisk = (ruleId: TriggeredRuleId, badge: string) => {
    riskBadges.push(badge);
    if (!primaryReason) {
      primaryReason = badge;
      primaryRuleId = ruleId;
    }
  };

  if (
    !config.enabled ||
    (resolvedViewerUid && author.restId === resolvedViewerUid) ||
    (author.restId && getOwnValue(config.whitelistUids, author.restId))
  ) {
    return { riskBadges: [], hasCrowdBadge: false };
  }

  const locale = resolveLocale(config.locale);
  const msg = getEngineMessages(locale);
  const reasonLabels = getBlockReasonLabels(locale);

  const effectiveNowMs =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();

  // 1. Local blocklist (skip expired timed mutes)
  const localEntry = author.restId
    ? getOwnValue(config.localBlocklistUids, author.restId)
    : undefined;
  if (localEntry && (!localEntry.expiresAt || localEntry.expiresAt > effectiveNowMs)) {
    const tagLabel = localEntry.tag
      ? getOwnValue(reasonLabels, localEntry.tag)
      : undefined;
    recordRisk('local_blocklist', msg.localBlockBadge(tagLabel));
  }

  // 2. Crowd-sourced block count (objective spam/scam/nsfw/ad/bot tags only; ignore subjective 'other')
  const crowdEntry = author.restId
    ? getOwnValue(crowdSnapshot?.counts, author.restId)
    : undefined;
  if (
    config.rules.crowdBlock.enabled &&
    crowdEntry &&
    crowdEntry.c > 0 &&
    crowdEntry.t !== 'other'
  ) {
    const isHighFollower =
      crowdEntry.p === true ||
      author.followersCount >= HIGH_FOLLOWER_PROTECT_THRESHOLD;
    const minRequired = isHighFollower
      ? config.rules.crowdBlock.minBlockCount * HIGH_FOLLOWER_VOTE_MULTIPLIER
      : config.rules.crowdBlock.minBlockCount;
    const tagLabel = crowdEntry.t
      ? getOwnValue(reasonLabels, crowdEntry.t)
      : undefined;
    if (crowdEntry.c >= minRequired) {
      hasCrowdBadge = true;
      recordRisk('crowd_block', msg.crowdBadge(crowdEntry.c, tagLabel));
    } else if (crowdEntry.c >= 2) {
      hasCrowdBadge = true;
      riskBadges.push(msg.crowdBadge(crowdEntry.c, tagLabel));
    }
  }

  // 3. High-frequency daily posting (official @grok & institutional Business/Government accounts exempted)
  const grokProtected = isProtectedOfficialGrok(author, config);
  const institutionalVerified = isInstitutionalVerifiedAuthor(author);

  if (
    !grokProtected &&
    !institutionalVerified &&
    config.rules.highFrequency.enabled &&
    shouldCheckDailyAverageRate(author, config) &&
    author.statusesCount >= 30 &&
    author.dailyTweetRate > config.rules.highFrequency.maxDailyTweets
  ) {
    recordRisk(
      'high_frequency_daily',
      msg.highFreqDailyBadge(Math.round(author.dailyTweetRate))
    );
  }

  if (
    !grokProtected &&
    !institutionalVerified &&
    config.rules.replySpam.enabled &&
    config.rules.replySpam.detectImpersonation
  ) {
    impersonatedTarget = detectGlobalImpersonation(author, {
      protectedAnchors,
      crowdSnapshot,
      minCrowdBlockCount: config.rules.crowdBlock.minBlockCount,
      crowdEnabled: config.rules.crowdBlock.enabled,
      viewerUid: resolvedViewerUid,
      whitelistUids: config.whitelistUids,
    });
    if (impersonatedTarget) {
      recordRisk(
        'impersonation',
        msg.impersonationReason(impersonatedTarget.screenName)
      );
    }
  }

  // 4. Account quality risks
  if (
    !institutionalVerified &&
    config.rules.accountQuality.enabled &&
    config.rules.accountQuality.minAccountAgeDays > 0 &&
    author.accountAgeDays > 0 &&
    author.accountAgeDays < config.rules.accountQuality.minAccountAgeDays &&
    author.followersCount < 500
  ) {
    recordRisk(
      'account_quality',
      msg.youngAccountBadge(Math.max(1, Math.floor(author.accountAgeDays)))
    );
  }

  if (
    config.rules.accountQuality.enabled &&
    author.followersCount < 1000 &&
    author.friendsCount >=
      config.rules.accountQuality.minFollowingForRatioCheck &&
    author.followRatio > config.rules.accountQuality.maxFollowRatio
  ) {
    recordRisk(
      'account_quality',
      msg.followRatioBadge(author.friendsCount, author.followersCount)
    );
  }

  return {
    riskBadges,
    primaryReason,
    primaryRuleId,
    hasCrowdBadge,
    ...(impersonatedTarget ? { impersonatedTarget } : {}),
  };
}

function resolveSceneModeKey(tweet: ExtractedTweet): SceneModeKey | undefined {
  if (tweet.scene === 'reply') return 'reply';
  if (tweet.scene === 'search') return 'search';
  if (tweet.scene === 'timeline') {
    if (
      tweet.timelineFeed === 'for_you' ||
      tweet.timelineFeed === 'following' ||
      tweet.timelineFeed === 'lists' ||
      tweet.timelineFeed === 'communities' ||
      tweet.timelineFeed === 'explore'
    ) {
      return tweet.timelineFeed;
    }
  }
  return undefined;
}

function evaluateTweetCore(
  tweet: ExtractedTweet,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  windowTracker?: SlidingWindowTracker,
  recordObservation = true,
  duplicateTracker?: ThreadDuplicateTracker,
  options?: EvaluateTweetOptions,
  exemptionSink?: Set<DryRunExemptionKey>
): InterceptionDecision {
  if (!config.enabled || tweet.isFocalTweet) {
    return { blocked: false, action: 'allow', riskBadges: [] };
  }

  if (
    recordObservation &&
    options?.copypastaTracker &&
    tweet.scene !== 'reply' &&
    !tweet.isPromoted
  ) {
    options.copypastaTracker.observe(tweet, true);
  }

  const locale = resolveLocale(config.locale);
  const msg = getEngineMessages(locale);
  const reasonLabels = getBlockReasonLabels(locale);
  const { author } = tweet;

  const viewerUid =
    typeof options?.viewerUid === 'string' && options.viewerUid.length > 0
      ? options.viewerUid
      : undefined;
  const nowMs =
    typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? options.nowMs
      : Date.now();

  const sceneKey = resolveSceneModeKey(tweet);
  const sceneOverride: SceneModeOverride = sceneKey
    ? (getOwnValue(config.sceneModes, sceneKey) ?? 'inherit')
    : 'inherit';
  const effectiveAction: InterceptionMode =
    sceneOverride === 'collapse' || sceneOverride === 'strip'
      ? sceneOverride
      : config.interceptionMode;

  // 0. Always strip Promoted Ads silently (never leave collapsed ad placeholders; always enforced even on Bookmarks / Notifications / scene bypass)
  if (tweet.isPromoted && config.rules.hidePromotedAds.enabled) {
    return {
      blocked: true,
      action: 'strip',
      ruleId: 'promoted_ad',
      reasonText: msg.promotedAdReason,
      riskBadges: [msg.promotedAdBadge],
      matchedTarget: { kind: 'rule', id: 'hidePromotedAds' },
    };
  }

  // 0.5 Bookmarks & Notifications scenes: never hide or collapse saved posts or @mentions (ads already stripped above)
  if (tweet.scene === 'bookmarks') {
    exemptionSink?.add('bookmarks_scene');
    return { blocked: false, action: 'allow', riskBadges: [] };
  }
  if (tweet.scene === 'notifications') {
    exemptionSink?.add('notifications_scene');
    return { blocked: false, action: 'allow', riskBadges: [] };
  }

  // 1. Viewer's own tweets & Explicit Whitelist override all rules
  const isSelfAuthor = Boolean(viewerUid && author.restId === viewerUid);
  const isWhitelistedAuthor = Boolean(
    author.restId && getOwnValue(config.whitelistUids, author.restId)
  );
  if (isSelfAuthor) {
    if (exemptionSink) {
      exemptionSink.add('viewer_self');
      if (
        tweet.inReplyToUserId &&
        author.restId &&
        tweet.inReplyToUserId === author.restId &&
        (tweet.focalAuthor?.restId
          ? tweet.focalAuthor.restId === author.restId
          : !tweet.focalTweetId ||
            !tweet.inReplyToTweetId ||
            tweet.inReplyToTweetId === tweet.focalTweetId)
      ) {
        exemptionSink.add('self_thread');
      }
      if (
        (tweet.scene === 'reply' || tweet.isReply) &&
        tweet.inReplyToTweetId &&
        tweet.focalTweetId &&
        tweet.inReplyToTweetId !== tweet.focalTweetId
      ) {
        exemptionSink.add('nested_reply');
      }
    }
    return { blocked: false, action: 'allow', riskBadges: [] };
  }
  if (isWhitelistedAuthor) {
    exemptionSink?.add('whitelist');
    return { blocked: false, action: 'allow', riskBadges: [] };
  }

  // 2. Explicit Local Blocklist overrides "exemptFollowing" and scene bypass (checks author, retweetedAuthor, and quotedAuthor; skips expired timed mutes)
  const localCandidates = [author, tweet.retweetedAuthor, tweet.quotedAuthor];
  const blockedLocalTarget = localCandidates.find((u) => {
    if (!u?.restId) return false;
    if (
      u !== author &&
      (getOwnValue(config.whitelistUids, u.restId) || u.restId === viewerUid)
    ) {
      return false;
    }
    const localEntry = getOwnValue(config.localBlocklistUids, u.restId);
    return Boolean(
      localEntry && (!localEntry.expiresAt || localEntry.expiresAt > nowMs)
    );
  });

  if (blockedLocalTarget) {
    const entry = getOwnValue(
      config.localBlocklistUids,
      blockedLocalTarget.restId
    )!;
    const tagLabel = entry.tag
      ? getOwnValue(reasonLabels, entry.tag)
      : undefined;
    const reasonText = msg.localBlockReason(tagLabel);
    const evidence: RuleEvidence[] = [
      {
        key: 'hit_uid',
        label: msg.evidence.matchedUid,
        value: blockedLocalTarget.restId,
      },
    ];
    const matchedTarget: MatchedTarget = {
      kind: 'rule',
      id: 'local_blocklist',
    };
    if (tweet.scene === 'profile' && config.profileSceneBadgeOnly) {
      return {
        blocked: false,
        action: 'badge_only',
        ruleId: 'local_blocklist',
        reasonText,
        riskBadges: [reasonText],
        evidence,
        matchedTarget,
      };
    }
    return {
      blocked: true,
      action: effectiveAction,
      ruleId: 'local_blocklist',
      reasonText,
      riskBadges: [reasonText],
      evidence,
      matchedTarget,
    };
  }

  // 3. Scene bypass: skips all automatic, keyword, domain, cloud, pack, and Grok rules while respecting Rules 0–2
  if (sceneOverride === 'bypass') {
    exemptionSink?.add('scene_bypass');
    return { blocked: false, action: 'allow', riskBadges: [] };
  }

  const isFollowedAuthor = Boolean(config.exemptFollowing && author.following);
  const isFocalThreadAuthor = Boolean(
    tweet.focalAuthor?.restId && author.restId === tweet.focalAuthor.restId
  );
  const isReplyContext = tweet.scene === 'reply' || tweet.isReply;
  const isOfficialGrok = isOfficialGrokAuthor(author);
  const grokProtected = isProtectedOfficialGrok(author, config);
  const institutionalVerified = isInstitutionalVerifiedAuthor(author);

  const isSelfThread =
    Boolean(
      tweet.inReplyToUserId &&
        author.restId &&
        tweet.inReplyToUserId === author.restId
    ) &&
    (tweet.focalAuthor?.restId
      ? tweet.focalAuthor.restId === author.restId
      : !tweet.focalTweetId ||
        !tweet.inReplyToTweetId ||
        tweet.inReplyToTweetId === tweet.focalTweetId);
  const isNestedReply = Boolean(
    isReplyContext &&
      tweet.inReplyToTweetId &&
      tweet.focalTweetId &&
      tweet.inReplyToTweetId !== tweet.focalTweetId
  );
  const isTrustedThread = Boolean(tweet.conversationTrusted);
  const isOwnFocalPost = Boolean(
    viewerUid &&
      tweet.focalAuthor?.restId &&
      tweet.focalAuthor.restId === viewerUid
  );
  const isExemptFollowerReply = Boolean(
    (config.exemptFollowers ?? true) && author.followedBy
  );

  const tweetUrls = Array.isArray(tweet.urls) ? tweet.urls : [];
  const authorBioUrls = Array.isArray(author.bioUrls) ? author.bioUrls : [];
  const bioTarget =
    authorBioUrls.length > 0
      ? `${author.bio ?? ''} ${authorBioUrls.join(' ')}`
      : (author.bio ?? '');
  const hasHighRiskBioLink = Boolean(
    bioTarget && HIGH_RISK_BIO_LINK_RE.test(bioTarget)
  );

  const isProtectedReaderReply = Boolean(
    isReplyContext &&
      (isOwnFocalPost || isExemptFollowerReply) &&
      tweetUrls.length === 0 &&
      !hasHighRiskBioLink
  );
  const favCount =
    typeof tweet.favoriteCount === 'number' &&
    Number.isFinite(tweet.favoriteCount) &&
    tweet.favoriteCount >= 0
      ? tweet.favoriteCount
      : 0;
  const viewsCount =
    typeof tweet.viewCount === 'number' &&
    Number.isFinite(tweet.viewCount) &&
    tweet.viewCount >= 0
      ? tweet.viewCount
      : 0;
  const isHighLikeQualityReply = Boolean(
    isReplyContext &&
      favCount >= HIGH_LIKE_REPLY_MIN_FAVORITES &&
      tweetUrls.length === 0 &&
      (viewsCount <= 0 || favCount / viewsCount >= HIGH_LIKE_REPLY_MIN_RATIO) &&
      !hasHighRiskBioLink
  );

  const isSeparatedOrTextRetweet = Boolean(
    tweet.retweetedAuthor ||
      tweet.retweetedText !== undefined ||
      (tweet.retweetedUrls && tweet.retweetedUrls.length > 0) ||
      RT_TEXT_PREFIX_RE.test(tweet.text ?? '')
  );
  const hasQtPayload = Boolean(
    tweet.quotedAuthor ||
      tweet.quotedText !== undefined ||
      (tweet.quotedUrls && tweet.quotedUrls.length > 0)
  );
  const isDirectQuoteTweet = !isSeparatedOrTextRetweet && hasQtPayload;
  const hasQuoteComment =
    isDirectQuoteTweet && hasSubstantiveQuoteComment(tweet.text ?? '');
  const isProtectedSubstantiveQt =
    (isFollowedAuthor || isWhitelistedAuthor || isSelfAuthor) && hasQuoteComment;

  if (exemptionSink) {
    if (isFollowedAuthor) exemptionSink.add('followed_author');
    if (institutionalVerified) exemptionSink.add('institutional_verified');
    if (isSelfThread) exemptionSink.add('self_thread');
    if (isNestedReply) exemptionSink.add('nested_reply');
    if (isTrustedThread) exemptionSink.add('conversation_trusted');
    if (isProtectedReaderReply) {
      if (isOwnFocalPost) exemptionSink.add('own_post_reply');
      if (isExemptFollowerReply) exemptionSink.add('follower_reply');
    }
    if (isHighLikeQualityReply) exemptionSink.add('high_like_reply');
    if (isProtectedSubstantiveQt) exemptionSink.add('substantive_quote');
  }

  const includeCustomRt = Boolean(
    isSeparatedOrTextRetweet &&
      (!tweet.retweetedAuthor?.restId ||
        (!getOwnValue(config.whitelistUids, tweet.retweetedAuthor.restId) &&
          tweet.retweetedAuthor.restId !== viewerUid))
  );
  const includeCustomQt = Boolean(
    hasQtPayload &&
      (!tweet.quotedAuthor?.restId ||
        (!getOwnValue(config.whitelistUids, tweet.quotedAuthor.restId) &&
          tweet.quotedAuthor.restId !== viewerUid))
  );
  const includeAutoRt = Boolean(
    includeCustomRt &&
      !(config.exemptFollowing && tweet.retweetedAuthor?.following)
  );
  const includeAutoQt = Boolean(
    includeCustomQt &&
      !isProtectedSubstantiveQt &&
      !(config.exemptFollowing && tweet.quotedAuthor?.following)
  );

  const secondaryCandidates: Array<{ slot: AuthorSlot; author: ExtractedAuthor }> = [];
  if (includeAutoRt && tweet.retweetedAuthor?.restId) {
    secondaryCandidates.push({ slot: 'rt', author: tweet.retweetedAuthor });
  }
  if (includeAutoQt && tweet.quotedAuthor?.restId) {
    secondaryCandidates.push({ slot: 'qt', author: tweet.quotedAuthor });
  }

  const matchCtx = new TweetMatchContext(tweet);

  const profileEval = isFollowedAuthor
    ? { riskBadges: [] as string[] }
    : evaluateAuthorProfile(
        author,
        config,
        crowdSnapshot,
        viewerUid,
        nowMs,
        options?.protectedAnchors
      );
  const riskBadges = [...profileEval.riskBadges];

  let triggeredRuleId: TriggeredRuleId | undefined;
  let reasonText: string | undefined;
  let evidence: RuleEvidence[] = [];
  let matchedTarget: MatchedTarget | undefined;
  let triggeredImpersonatedTarget: ImpersonatedTargetInfo | undefined;
  let triggeredHitContext:
    | { slot: AuthorSlot; author: ExtractedAuthor }
    | undefined;

  const trigger = (
    ruleId: TriggeredRuleId,
    reason: string,
    values?: RuleEvidence[],
    target?: MatchedTarget,
    hitContext?: { slot: AuthorSlot; author: ExtractedAuthor }
  ) => {
    if (!triggeredRuleId) {
      triggeredRuleId = ruleId;
      reasonText = reason;
      evidence = values ?? [{ label: msg.evidence.matchedReason, value: reason }];
      matchedTarget = target ?? {
        kind: 'rule',
        id: getOwnValue(DEFAULT_RULE_TARGET_ID, ruleId) ?? ruleId,
      };
      triggeredHitContext = hitContext;
    }
    if (!riskBadges.includes(reason)) {
      riskBadges.push(reason);
    }
  };

  // Rule G0: Opt-in Hide Official @grok Replies (overrides protectOfficialGrok in reply context)
  if (
    !triggeredRuleId &&
    config.rules.grokFilter?.enabled &&
    config.rules.grokFilter.hideGrokReplies &&
    isOfficialGrok &&
    isReplyContext &&
    !isFocalThreadAuthor
  ) {
    trigger('grok_filter', msg.grokHiddenReplyReason, undefined, {
      kind: 'rule',
      id: 'grokFilter',
    });
  }

  // Rule A: Crowd-sourced Blocklist (objective spam/scam/nsfw/ad/bot tags only; penetrates unfollowed RTs & non-substantive QTs)
  if (!triggeredRuleId && config.rules.crowdBlock.enabled) {
    const candidates: Array<{ slot: AuthorSlot; author: ExtractedAuthor }> =
      isFollowedAuthor
        ? secondaryCandidates
        : [{ slot: 'primary', author }, ...secondaryCandidates];
    for (const entryCand of candidates) {
      const cand = entryCand.author;
      if (!cand.restId) continue;
      const crowdEntry = getOwnValue(crowdSnapshot?.counts, cand.restId);
      if (crowdEntry && crowdEntry.c > 0 && crowdEntry.t !== 'other') {
        const isHighFollower =
          crowdEntry.p === true ||
          cand.followersCount >= HIGH_FOLLOWER_PROTECT_THRESHOLD;
        const requiredCount = isHighFollower
          ? config.rules.crowdBlock.minBlockCount *
            HIGH_FOLLOWER_VOTE_MULTIPLIER
          : config.rules.crowdBlock.minBlockCount;

        if (crowdEntry.c >= requiredCount) {
          const tagLabel = crowdEntry.t
            ? getOwnValue(reasonLabels, crowdEntry.t)
            : undefined;
          trigger(
            'crowd_block',
            msg.crowdReason(crowdEntry.c, tagLabel),
            [
              {
                key: 'hit_uid',
                label: msg.evidence.matchedUid,
                value: cand.restId,
              },
              { label: msg.evidence.crowdCount, value: crowdEntry.c },
              { label: msg.evidence.effectiveThreshold, value: requiredCount },
              {
                label: msg.evidence.highFollowerProtect,
                value: isHighFollower
                  ? msg.evidence.highFollowerEnabled
                  : msg.evidence.highFollowerNotTriggered,
              },
            ],
            undefined,
            entryCand
          );
          break;
        }
      }
    }
  }

  // Rule B: Dual-Track High-Frequency Posting (Configurable historical daily avg + real-timestamp sliding window + per-thread top-level reply cap)
  if (
    !triggeredRuleId &&
    !isFollowedAuthor &&
    !grokProtected &&
    !institutionalVerified &&
    !isTrustedThread &&
    config.rules.highFrequency.enabled
  ) {
    const hf = config.rules.highFrequency;
    const exemptDailyInReply =
      isReplyContext && (hf.dailyAverageExemptReplies ?? true);
    const dailyRateExceeds =
      !isFocalThreadAuthor &&
      !isSelfThread &&
      author.statusesCount >= 30 &&
      author.dailyTweetRate > hf.maxDailyTweets;

    if (exemptionSink && dailyRateExceeds) {
      if (exemptDailyInReply) {
        exemptionSink.add('daily_avg_reply_exempt');
      } else if (
        (hf.dailyAverageEnabled ?? true) &&
        !shouldCheckDailyAverageRate(author, config)
      ) {
        exemptionSink.add('daily_avg_high_followers');
      }
    }

    if (
      !exemptDailyInReply &&
      dailyRateExceeds &&
      shouldCheckDailyAverageRate(author, config)
    ) {
      trigger(
        'high_frequency_daily',
        msg.highFreqDailyReason(
          Math.round(author.dailyTweetRate),
          hf.maxDailyTweets
        ),
        [
          {
            label: msg.evidence.dailyRate,
            value: Math.round(author.dailyTweetRate * 10) / 10,
          },
          {
            label: msg.evidence.dailyMax,
            value: hf.maxDailyTweets,
          },
          { label: msg.evidence.totalTweets, value: author.statusesCount },
        ]
      );
    } else if (
      (hf.slidingWindowEnabled ?? true) &&
      windowTracker &&
      (tweet.scene === 'timeline' || tweet.scene === 'search') &&
      author.restId &&
      tweet.tweetId
    ) {
      const tweetTimestampMs =
        (typeof tweet.createdAtMs === 'number' &&
        Number.isFinite(tweet.createdAtMs) &&
        tweet.createdAtMs > 0
          ? tweet.createdAtMs
          : undefined) ??
        deriveTweetTimestampMs(tweet.tweetId) ??
        Date.now();

      const seenCount = recordObservation
        ? windowTracker.recordAndCount(
            author.restId,
            tweet.tweetId,
            hf.slidingWindowHours,
            tweetTimestampMs
          )
        : windowTracker.count(
            author.restId,
            hf.slidingWindowHours,
            tweetTimestampMs,
            tweet.tweetId
          );
      if (seenCount > hf.slidingWindowMaxTweets) {
        trigger(
          'high_frequency_window',
          msg.highFreqWindowReason(hf.slidingWindowHours, seenCount),
          [
            {
              label: msg.evidence.windowHours,
              value: hf.slidingWindowHours,
            },
            { label: msg.evidence.windowSeen, value: seenCount },
            {
              label: msg.evidence.windowMax,
              value: hf.slidingWindowMaxTweets,
            },
          ]
        );
      }
    } else if (
      tweet.scene === 'reply' &&
      duplicateTracker &&
      !isFocalThreadAuthor &&
      !isSelfThread &&
      !isNestedReply &&
      (hf.maxTopLevelRepliesPerAuthor ?? 0) > 0 &&
      author.restId &&
      tweet.tweetId
    ) {
      const threadKey = tweet.focalTweetId || tweet.inReplyToTweetId;
      if (threadKey) {
        const maxTopLevel = hf.maxTopLevelRepliesPerAuthor ?? 0;
        const ordinal = duplicateTracker.recordTopLevelReplyOrdinal(
          threadKey,
          tweet.tweetId,
          author.restId,
          recordObservation
        );
        if (ordinal > maxTopLevel) {
          trigger(
            'high_frequency_window',
            msg.highFreqTopLevelReplyReason(ordinal, maxTopLevel),
            [
              { label: msg.evidence.topLevelReplies, value: ordinal },
              { label: msg.evidence.topLevelLimit, value: maxTopLevel },
            ]
          );
        }
      }
    }
  }

  const onExcludeWordPrevented = exemptionSink
    ? () => {
        exemptionSink.add('keyword_exclude_word');
      }
    : undefined;

  // Rule C: Multi-scope Keywords & Regex
  // 1) User's explicit custom keywords ALWAYS apply (even to followed authors, unless exempted by follower count or excludeWords)
  if (
    !triggeredRuleId &&
    config.rules.keywords.enabled &&
    Array.isArray(config.rules.keywords.items) &&
    config.rules.keywords.items.length > 0
  ) {
    const userHit = matchKeywordList(config.rules.keywords.items, matchCtx, {
      includePrimary: true,
      includeRt: includeCustomRt,
      includeQt: includeCustomQt,
      nowMs,
      onExcludeWordPrevented,
    });
    if (userHit) {
      const displayPattern =
        userHit.item.pattern.length > 18
          ? `${userHit.item.pattern.slice(0, 18)}…`
          : userHit.item.pattern;
      const scopeLabel =
        getOwnValue(msg.scopes, userHit.matchedScope) ?? msg.scopes.text;
      const secondaryHit =
        userHit.matchedAuthor.restId &&
        userHit.matchedAuthor.restId !== author.restId
          ? userHit.matchedAuthor
          : undefined;
      trigger(
        'keyword',
        msg.keywordReason(scopeLabel, displayPattern),
        secondaryHit
          ? [
              {
                key: 'hit_uid',
                label: msg.evidence.matchedUid,
                value: secondaryHit.restId,
              },
              { label: msg.evidence.matchedScope, value: scopeLabel },
            ]
          : undefined,
        { kind: 'keyword', id: userHit.item.id },
        { slot: userHit.matchedSlot, author: userHit.matchedAuthor }
      );
    }
  }

  // 1.5) Structured External Domain Filter (user's explicit domain rules always apply, with RT/QT & bio URL penetration)
  if (
    !triggeredRuleId &&
    config.rules.domainFilter?.enabled &&
    Array.isArray(config.rules.domainFilter.items) &&
    config.rules.domainFilter.items.length > 0
  ) {
    const domainHit = matchDomainList(
      config.rules.domainFilter.items,
      matchCtx,
      {
        includePrimary: true,
        includeRt: includeCustomRt,
        includeQt: includeCustomQt,
        nowMs,
      }
    );
    if (domainHit) {
      const scopeLabel =
        getOwnValue(msg.scopes, domainHit.matchedScope) ?? msg.scopes.url;
      const secondaryHit =
        domainHit.matchedAuthor.restId &&
        domainHit.matchedAuthor.restId !== author.restId
          ? domainHit.matchedAuthor
          : undefined;
      const domainEvidence: RuleEvidence[] = [
        ...(secondaryHit
          ? [
              {
                key: 'hit_uid',
                label: msg.evidence.matchedUid,
                value: secondaryHit.restId,
              },
            ]
          : []),
        { label: msg.evidence.matchedDomain, value: domainHit.ruleDomain },
        { label: msg.evidence.matchedHost, value: domainHit.matchedHost },
      ];
      trigger(
        'domain_filter',
        msg.domainFilterReason(scopeLabel, domainHit.ruleDomain),
        domainEvidence,
        { kind: 'domain', id: domainHit.item.id },
        { slot: domainHit.matchedSlot, author: domainHit.matchedAuthor }
      );
    }
  }

  // 2) Engagement Bait & Comment-Keyword Giveaways (checked before public keyword packs so dedicated rule attribution stays accurate)
  if (!triggeredRuleId && config.rules.engagementBait.enabled) {
    const { blockCommentGiveaway, blockFollowBack } =
      config.rules.engagementBait;
    const effectiveRtText = matchCtx.getEffectiveRtText();
    let matchedBaitReason: string | undefined;
    let matchedBaitHitUid: string | undefined;
    let matchedBaitHitCtx:
      | { slot: AuthorSlot; author: ExtractedAuthor }
      | undefined;

    if (
      !isSeparatedOrTextRetweet &&
      !isFollowedAuthor &&
      author.followersCount < 100_000
    ) {
      const primaryBaitText = tweet.text ?? '';
      if (primaryBaitText) {
        matchedBaitReason = matchEngagementBaitReason(
          primaryBaitText,
          blockCommentGiveaway,
          blockFollowBack && !isTrustedThread,
          msg
        );
        if (matchedBaitReason) {
          matchedBaitHitCtx = { slot: 'primary', author };
        }
      }
    }
    if (
      !matchedBaitReason &&
      effectiveRtText &&
      includeAutoRt &&
      (tweet.retweetedAuthor?.followersCount ?? 0) < 100_000
    ) {
      matchedBaitReason = matchEngagementBaitReason(
        effectiveRtText,
        blockCommentGiveaway,
        blockFollowBack,
        msg
      );
      if (matchedBaitReason) {
        const rtAuthor = matchCtx.getResolvedRtAuthor() ?? makeVirtualSecondaryAuthor();
        const rtUid = rtAuthor.restId;
        matchedBaitHitUid = rtUid && rtUid !== author.restId ? rtUid : undefined;
        matchedBaitHitCtx = { slot: 'rt', author: rtAuthor };
      }
    }
    if (
      !matchedBaitReason &&
      tweet.quotedText &&
      includeAutoQt &&
      (tweet.quotedAuthor?.followersCount ?? 0) < 100_000
    ) {
      matchedBaitReason = matchEngagementBaitReason(
        tweet.quotedText,
        blockCommentGiveaway,
        blockFollowBack,
        msg
      );
      if (matchedBaitReason) {
        const qtAuthor = matchCtx.getResolvedQtAuthor() ?? makeVirtualSecondaryAuthor();
        const qtUid = qtAuthor.restId;
        matchedBaitHitUid = qtUid && qtUid !== author.restId ? qtUid : undefined;
        matchedBaitHitCtx = { slot: 'qt', author: qtAuthor };
      }
    }
    if (matchedBaitReason) {
      const baitEvidence: RuleEvidence[] | undefined = matchedBaitHitUid
        ? [
            {
              key: 'hit_uid',
              label: msg.evidence.matchedUid,
              value: matchedBaitHitUid,
            },
            {
              label: msg.evidence.matchedReason,
              value: matchedBaitReason,
            },
          ]
        : undefined;
      trigger(
        'engagement_bait',
        matchedBaitReason,
        baitEvidence,
        undefined,
        matchedBaitHitCtx
      );
    }
  }

  const hasAutoTargets = !isFollowedAuthor || includeAutoRt || includeAutoQt;

  // 2.5) Installed Offline Shareable Rule Packs (respects whitelistUids, exemptFollowing & protected substantive QT)
  if (
    !triggeredRuleId &&
    Array.isArray(config.installedPacks) &&
    config.installedPacks.length > 0 &&
    hasAutoTargets
  ) {
    const packAccountCandidates: Array<{ slot: AuthorSlot; author: ExtractedAuthor }> =
      isFollowedAuthor
        ? secondaryCandidates
        : [{ slot: 'primary', author }, ...secondaryCandidates];

    for (let pIdx = 0; pIdx < config.installedPacks.length; pIdx++) {
      const pack = config.installedPacks[pIdx]!;
      if (!pack.enabled) continue;
      const disabledSet = getCachedStringSet(pack.disabledItemIds);

      // 2.5a) Pack blockedUids (mutation-safe O(1) lookup via WeakMap)
      if (Array.isArray(pack.blockedUids) && pack.blockedUids.length > 0) {
        const uidMap = getPackBlockedUidMap(pack.blockedUids);
        for (let c = 0; c < packAccountCandidates.length; c++) {
          const entryCand = packAccountCandidates[c]!;
          const cand = entryCand.author;
          if (!cand.restId) continue;
          const entry = uidMap.get(cand.restId);
          if (
            entry &&
            !disabledSet?.has(entry.uid) &&
            (!entry.expiresAt || entry.expiresAt > nowMs)
          ) {
            trigger(
              'rule_pack',
              msg.rulePackAccountReason(pack.name),
              [
                {
                  key: 'hit_uid',
                  label: msg.evidence.matchedUid,
                  value: cand.restId,
                },
                { label: msg.evidence.rulePack, value: pack.name },
              ],
              { kind: 'pack_item', id: entry.uid, packId: pack.id },
              entryCand
            );
            break;
          }
        }
        if (triggeredRuleId) break;
      }

      // 2.5b) Pack domains
      if (Array.isArray(pack.domains) && pack.domains.length > 0) {
        const packDomainHit = matchDomainList(pack.domains, matchCtx, {
          includePrimary: !isFollowedAuthor,
          includeRt: includeAutoRt,
          includeQt: includeAutoQt,
          disabledIds: disabledSet,
          nowMs,
        });
        if (packDomainHit) {
          const scopeLabel =
            getOwnValue(msg.scopes, packDomainHit.matchedScope) ??
            msg.scopes.url;
          const secondaryHit =
            packDomainHit.matchedAuthor.restId &&
            packDomainHit.matchedAuthor.restId !== author.restId
              ? packDomainHit.matchedAuthor
              : undefined;
          trigger(
            'rule_pack',
            msg.rulePackDomainReason(
              pack.name,
              scopeLabel,
              packDomainHit.ruleDomain
            ),
            [
              ...(secondaryHit
                ? [
                    {
                      key: 'hit_uid',
                      label: msg.evidence.matchedUid,
                      value: secondaryHit.restId,
                    },
                  ]
                : []),
              { label: msg.evidence.rulePack, value: pack.name },
              {
                label: msg.evidence.matchedDomain,
                value: packDomainHit.ruleDomain,
              },
              {
                label: msg.evidence.matchedHost,
                value: packDomainHit.matchedHost,
              },
            ],
            { kind: 'pack_item', id: packDomainHit.item.id, packId: pack.id },
            {
              slot: packDomainHit.matchedSlot,
              author: packDomainHit.matchedAuthor,
            }
          );
          break;
        }
      }

      // 2.5c) Pack keywords
      if (Array.isArray(pack.keywords) && pack.keywords.length > 0) {
        const packKwHit = matchKeywordList(pack.keywords, matchCtx, {
          includePrimary: !isFollowedAuthor,
          includeRt: includeAutoRt,
          includeQt: includeAutoQt,
          disabledIds: disabledSet,
          extraExcludeWordsById: pack.keywordExcludeWords ?? null,
          nowMs,
          onExcludeWordPrevented,
        });
        if (packKwHit) {
          const displayPattern =
            packKwHit.item.pattern.length > 18
              ? `${packKwHit.item.pattern.slice(0, 18)}…`
              : packKwHit.item.pattern;
          const scopeLabel =
            getOwnValue(msg.scopes, packKwHit.matchedScope) ?? msg.scopes.text;
          const secondaryHit =
            packKwHit.matchedAuthor.restId &&
            packKwHit.matchedAuthor.restId !== author.restId
              ? packKwHit.matchedAuthor
              : undefined;
          trigger(
            'rule_pack',
            msg.rulePackKeywordReason(pack.name, scopeLabel, displayPattern),
            [
              ...(secondaryHit
                ? [
                    {
                      key: 'hit_uid',
                      label: msg.evidence.matchedUid,
                      value: secondaryHit.restId,
                    },
                  ]
                : []),
              { label: msg.evidence.rulePack, value: pack.name },
              { label: msg.evidence.matchedScope, value: scopeLabel },
            ],
            { kind: 'pack_item', id: packKwHit.item.id, packId: pack.id },
            { slot: packKwHit.matchedSlot, author: packKwHit.matchedAuthor }
          );
          break;
        }
      }
    }
  }

  // 3) Official Public Keyword Packs (filtered by enabled language packs, disabledCloudKeywordIds, context exemptions & citation desensitization)
  if (!triggeredRuleId && config.enableCloudKeywords && hasAutoTargets) {
    const enabledLangGroups = getEnabledCloudLangGroupSet(config, locale);
    if (enabledLangGroups.size > 0) {
      const mergedCloudList = getMergedCloudKeywords(
        crowdSnapshot?.cloudKeywords
      );
      const disabledCloudIds = getCachedStringSet(
        config.disabledCloudKeywordIds
      );
      const skipPrimaryPackCategories = isTrustedThread
        ? SKIP_PRIMARY_CLOUD_CATS_TRUSTED
        : isNestedReply
          ? SKIP_PRIMARY_CLOUD_CATS_NESTED
          : null;
      let primaryClicheDesensitizedText: string | undefined;
      if (!isFollowedAuthor && isReplyContext && !skipPrimaryPackCategories) {
        const primaryCand = matchCtx.getKeywordCandidate('primary');
        if (primaryCand?.targets.text) {
          const desensitized = desensitizeQuotedCitations(
            primaryCand.targets.text
          );
          if (desensitized !== primaryCand.targets.text) {
            primaryClicheDesensitizedText = desensitized;
            exemptionSink?.add('quoted_citation');
          }
        }
      }
      const cloudHit = matchKeywordList(mergedCloudList, matchCtx, {
        includePrimary: !isFollowedAuthor,
        includeRt: includeAutoRt,
        includeQt: includeAutoQt,
        disabledIds: disabledCloudIds,
        enabledLangGroups,
        skipPrimaryPackCategories,
        primaryClicheDesensitizedText,
        extraExcludeWordsById: config.cloudKeywordExcludeWords ?? null,
        nowMs,
        onExcludeWordPrevented,
      });
      if (cloudHit) {
        const secondaryHit =
          cloudHit.matchedAuthor.restId &&
          cloudHit.matchedAuthor.restId !== author.restId
            ? cloudHit.matchedAuthor
            : undefined;
        const scopeLabel =
          getOwnValue(msg.scopes, cloudHit.matchedScope) ?? msg.scopes.text;
        const packLabel = getCloudKeywordNote(cloudHit.item, locale);
        trigger(
          'cloud_keyword',
          msg.cloudKeywordReason(scopeLabel, packLabel),
          secondaryHit
            ? [
                {
                  key: 'hit_uid',
                  label: msg.evidence.matchedUid,
                  value: secondaryHit.restId,
                },
                { label: msg.evidence.matchedScope, value: scopeLabel },
              ]
            : undefined,
          { kind: 'cloud_keyword', id: cloudHit.item.id },
          { slot: cloudHit.matchedSlot, author: cloudHit.matchedAuthor }
        );
      }
    }
  }

  // Rule D0: Short @grok Summon Replies (evaluated BEFORE replySpam so attribution stays 'grok_filter')
  if (
    !triggeredRuleId &&
    !isFollowedAuthor &&
    !isFocalThreadAuthor &&
    !isOfficialGrok &&
    !isSelfThread &&
    !isTrustedThread &&
    isReplyContext &&
    config.rules.grokFilter?.enabled &&
    config.rules.grokFilter.blockShortMentions
  ) {
    const rawGrokText = tweet.text ?? '';
    if (rawGrokText.includes('@')) {
      const textWithoutUrls = rawGrokText.replace(
        FREE_TEXT_URL_EXTRACT_RE,
        ' '
      );
      if (GROK_MENTION_RE.test(textWithoutUrls)) {
        const cleaned = stripMentionsAndUrls(rawGrokText)
          .replace(STRIP_GROK_MENTION_RE, '$1 ')
          .trim();
        const weightedLen = computeWeightedTextLength(cleaned);
        const maxLen =
          config.rules.grokFilter.maxMentionWeightedLength ??
          DEFAULT_GROK_MAX_MENTION_WEIGHTED_LENGTH;
        if (weightedLen <= maxLen) {
          trigger(
            'grok_filter',
            msg.grokShortMentionReason,
            [
              { label: msg.evidence.weightedLength, value: weightedLen },
              { label: msg.evidence.maxThreshold, value: maxLen },
            ],
            { kind: 'rule', id: 'grokFilter' }
          );
        }
      }
    }
  }

  // Rule D-Imp: Global Full-Scene Impersonation Radar (covers Timeline, Search, Quotes, Replies & Profile)
  if (
    !triggeredRuleId &&
    config.rules.replySpam.enabled &&
    config.rules.replySpam.detectImpersonation &&
    hasAutoTargets
  ) {
    const onParodyExempted = exemptionSink
      ? () => {
          exemptionSink.add('parody_declared');
        }
      : undefined;

    if (!isFollowedAuthor && !isFocalThreadAuthor && !grokProtected) {
      const impHit = detectGlobalImpersonation(author, {
        focalAuthor: tweet.focalAuthor,
        protectedAnchors: options?.protectedAnchors,
        crowdSnapshot,
        minCrowdBlockCount: config.rules.crowdBlock.minBlockCount,
        crowdEnabled: config.rules.crowdBlock.enabled,
        tweetAndUrlText: `${tweet.text ?? ''} ${tweetUrls.join(' ')}`,
        isReplyContext,
        viewerUid,
        whitelistUids: config.whitelistUids,
        onParodyExempted,
      });
      if (impHit) {
        triggeredImpersonatedTarget = impHit;
        trigger(
          'impersonation',
          msg.impersonationReason(impHit.screenName),
          [
            {
              label: msg.evidence.focalAuthor,
              value: impHit.name
                ? `${impHit.name} (@${impHit.screenName})`
                : `@${impHit.screenName}`,
            },
            { label: msg.evidence.authorFollowers, value: author.followersCount },
          ],
          { kind: 'rule', id: 'replySpam' }
        );
      }
    }

    if (!triggeredRuleId && secondaryCandidates.length > 0) {
      for (const secCand of secondaryCandidates) {
        const sec = secCand.author;
        if (isProtectedOfficialGrok(sec, config)) continue;
        const secText =
          secCand.slot === 'rt'
            ? matchCtx.getEffectiveRtText()
            : (tweet.quotedText ?? '');
        const secImp = detectGlobalImpersonation(sec, {
          protectedAnchors: options?.protectedAnchors,
          crowdSnapshot,
          minCrowdBlockCount: config.rules.crowdBlock.minBlockCount,
          crowdEnabled: config.rules.crowdBlock.enabled,
          tweetAndUrlText: secText,
          isReplyContext: false,
          viewerUid,
          whitelistUids: config.whitelistUids,
        });
        if (secImp) {
          triggeredImpersonatedTarget = secImp;
          trigger(
            'impersonation',
            msg.impersonationReason(secImp.screenName),
            [
              {
                key: 'hit_uid',
                label: msg.evidence.matchedUid,
                value: sec.restId,
              },
              {
                label: msg.evidence.focalAuthor,
                value: secImp.name
                  ? `${secImp.name} (@${secImp.screenName})`
                  : `@${secImp.screenName}`,
              },
              { label: msg.evidence.authorFollowers, value: sec.followersCount },
            ],
            { kind: 'rule', id: 'replySpam' },
            secCand
          );
          break;
        }
      }
    }
  }

  const hasSubstantiveSafeAltText = (() => {
    const rawAlt = tweet.mediaAltText;
    if (!rawAlt || !rawAlt.trim()) return false;
    const normAlt = normalizeAntiEvasionText(rawAlt);
    if (
      HIGH_RISK_BIO_LINK_RE.test(normAlt) ||
      IMPERSONATOR_LURE_RE.test(normAlt)
    ) {
      return false;
    }
    return (
      computeWeightedTextLength(stripMentionsAndUrls(normAlt)) >=
      SUBSTANTIVE_ALT_TEXT_MIN_WEIGHT
    );
  })();

  // Rule D: Behavior-based Reply Spam & Impersonator Detection
  if (
    !triggeredRuleId &&
    !isFollowedAuthor &&
    !isFocalThreadAuthor &&
    !grokProtected &&
    isReplyContext &&
    config.rules.replySpam.enabled
  ) {
    const r = config.rules.replySpam;
    const cleanedReply = stripMentionsAndUrls(tweet.text ?? '');
    const softReplyExempt =
      isSelfThread ||
      isNestedReply ||
      isTrustedThread ||
      isProtectedReaderReply ||
      isHighLikeQualityReply;

    let cachedDesensitizedReply: string | undefined;
    const getDesensitizedReply = (): string => {
      if (cachedDesensitizedReply === undefined) {
        cachedDesensitizedReply = desensitizeQuotedCitations(cleanedReply);
        if (cachedDesensitizedReply !== cleanedReply) {
          exemptionSink?.add('quoted_citation');
        }
      }
      return cachedDesensitizedReply;
    };
    let cachedFirstNonDecorIdx: number | undefined;
    const getFirstNonDecorIdx = (): number => {
      if (cachedFirstNonDecorIdx === undefined) {
        cachedFirstNonDecorIdx = findFirstNonReplyDecorationIndex(
          cleanedReply,
          0
        );
      }
      return cachedFirstNonDecorIdx;
    };
    const maxShortCap = Math.max(r.minWeightedLength, 10);
    let cachedBoundedWeightedLen: number | undefined;
    const getBoundedWeightedLen = (): number => {
      if (cachedBoundedWeightedLen === undefined) {
        const startIdx = getFirstNonDecorIdx();
        cachedBoundedWeightedLen =
          startIdx === -1
            ? 0
            : computeWeightedTextLengthBounded(
                cleanedReply,
                maxShortCap,
                startIdx
              );
      }
      return cachedBoundedWeightedLen;
    };
    let cachedIsPureEmoji: boolean | undefined;
    const getIsPureEmoji = (): boolean => {
      if (cachedIsPureEmoji === undefined) {
        if (!cleanedReply) {
          cachedIsPureEmoji = false;
        } else {
          const startIdx = getFirstNonDecorIdx();
          cachedIsPureEmoji =
            startIdx === -1
              ? true
              : isPureEmojiOrSymbolFrom(cleanedReply, startIdx);
        }
      }
      return cachedIsPureEmoji;
    };
    let cachedIsLowEffort: boolean | undefined;
    const getIsLowEffort = (): boolean => {
      if (cachedIsLowEffort === undefined) {
        const des = getDesensitizedReply();
        cachedIsLowEffort =
          des === cleanedReply
            ? isLowEffortReplyFrom(des, getFirstNonDecorIdx())
            : isLowEffortReplyFrom(des);
      }
      return cachedIsLowEffort;
    };

    if (r.blockBioLinkSpam && author.followersCount < r.bioLinkMaxFollowers) {
      if (hasHighRiskBioLink) {
        trigger('reply_spam', msg.replyBioLinkReason, [
          { label: msg.evidence.followers, value: author.followersCount },
          { label: msg.evidence.bioLinkThreshold, value: r.bioLinkMaxFollowers },
        ]);
      } else if (bioTarget && CREATOR_BIO_LINK_RE.test(bioTarget)) {
        const isCreatorWaterReply =
          cleanedReply.length === 0 ||
          getIsPureEmoji() ||
          getIsLowEffort() ||
          getBoundedWeightedLen() < maxShortCap;
        if (!softReplyExempt && isCreatorWaterReply) {
          trigger('reply_spam', msg.replyCreatorBioWaterReason, [
            { label: msg.evidence.followers, value: author.followersCount },
            {
              label: msg.evidence.bioLinkThreshold,
              value: r.bioLinkMaxFollowers,
            },
          ]);
        } else {
          exemptionSink?.add('creator_bio_substantive');
        }
      }
    }

    if (
      !triggeredRuleId &&
      !softReplyExempt &&
      r.blockPureMediaReplies &&
      cleanedReply.length === 0 &&
      Boolean(tweet.hasMedia) &&
      tweetUrls.length === 0 &&
      author.followersCount < 2000
    ) {
      if (hasSubstantiveSafeAltText) {
        exemptionSink?.add('alt_text_substantive');
      } else {
        trigger('reply_spam', msg.replyPureMediaReason);
      }
    }

    if (
      !triggeredRuleId &&
      !softReplyExempt &&
      !institutionalVerified &&
      Boolean(r.blockSniperReplies) &&
      author.followersCount < 20_000
    ) {
      const replyLatencyMs = computeReplyLatencyMs(tweet, nowMs);
      const maxSec = Math.max(
        1,
        r.sniperMaxLatencySeconds ?? DEFAULT_SNIPER_MAX_LATENCY_SECONDS
      );
      if (
        replyLatencyMs !== undefined &&
        replyLatencyMs >= 200 &&
        replyLatencyMs < maxSec * 1000
      ) {
        const postMsg = getPostXRayMessages(locale);
        const secStr = (replyLatencyMs / 1000).toFixed(1).replace(/\.0$/, '');
        trigger('reply_spam', postMsg.replySniperReason(secStr), [
          { label: postMsg.evidenceSniperSec, value: Number(secStr) },
          { label: postMsg.evidenceSniperMaxSec, value: maxSec },
        ]);
      }
    }

    if (
      !triggeredRuleId &&
      tweet.scene === 'reply' &&
      Boolean(r.blockDuplicateReplies) &&
      duplicateTracker
    ) {
      const threadKey = tweet.focalTweetId || tweet.inReplyToTweetId;
      if (threadKey) {
        const dedup = normalizeReplyForDedup(tweet.text ?? '');
        if (
          dedup.weightedLength >= MIN_DUPLICATE_REPLY_WEIGHTED_LENGTH &&
          dedup.normalized
        ) {
          const isDup = recordObservation
            ? duplicateTracker.recordAndCheck(
                threadKey,
                tweet.tweetId,
                author.restId,
                dedup.normalized
              )
            : duplicateTracker.isDuplicate(
                threadKey,
                tweet.tweetId,
                author.restId,
                dedup.normalized
              );
          if (isDup) {
            const dupCount = Math.max(
              2,
              duplicateTracker.getDuplicateCount(threadKey, dedup.normalized)
            );
            trigger('reply_spam', msg.replyDuplicateReason, [
              { label: msg.evidence.duplicateCount, value: dupCount },
              {
                label: msg.evidence.weightedLength,
                value: dedup.weightedLength,
              },
            ]);
          }
        }
      }
    }

    if (
      !triggeredRuleId &&
      !softReplyExempt &&
      tweet.scene === 'reply' &&
      options?.copypastaTracker
    ) {
      const cp = options.copypastaTracker.observe(tweet, recordObservation);
      if (cp.isCrossThreadReplyDuplicate && Boolean(r.blockCrossThreadDuplicates)) {
        const postMsg = getPostXRayMessages(locale);
        trigger(
          'reply_spam',
          postMsg.replyCrossThreadReason(cp.originAuthorScreenName),
          cp.originAuthorScreenName
            ? [
                {
                  label: postMsg.evidenceCrossThreadOrigin,
                  value: `@${cp.originAuthorScreenName}`,
                },
              ]
            : undefined
        );
      }
    } else if (
      tweet.scene === 'reply' &&
      recordObservation &&
      options?.copypastaTracker
    ) {
      options.copypastaTracker.observe(tweet, true);
    }

    if (
      !triggeredRuleId &&
      !softReplyExempt &&
      r.blockShortOrEmoji &&
      (cleanedReply.length > 0 || tweetUrls.length > 0)
    ) {
      if (getIsPureEmoji() && author.followersCount < 10_000) {
        trigger('reply_spam', msg.replyEmojiReason);
      } else if (author.followersCount < 5000) {
        const boundedLen = getBoundedWeightedLen();
        if (boundedLen < r.minWeightedLength || getIsLowEffort()) {
          const exactWeightedLen =
            boundedLen < maxShortCap
              ? boundedLen
              : computeWeightedTextLength(cleanedReply);
          trigger('reply_spam', msg.replyShortReason, [
            { label: msg.evidence.weightedLength, value: exactWeightedLen },
            { label: msg.evidence.minThreshold, value: r.minWeightedLength },
          ]);
        }
      }
    }

    // Personal Blue-Verified Impression-Farming Reply Defense (strictly top-level, non-institutional, non-exempted)
    const blueMaxFollowers = r.blueReplyMaxFollowers ?? 2000;
    if (
      !triggeredRuleId &&
      !softReplyExempt &&
      !institutionalVerified &&
      Boolean(author.isBlueVerified) &&
      blueMaxFollowers > 0 &&
      author.followersCount < blueMaxFollowers
    ) {
      if (r.blockAllLowFollowerBlueReplies) {
        trigger('reply_spam', msg.replyBlueStrictReason, [
          { label: msg.evidence.followers, value: author.followersCount },
          {
            label: msg.evidence.blueFollowersThreshold,
            value: blueMaxFollowers,
          },
        ]);
      } else if (r.blockBlueReplySpam) {
        const blueShortMin = Math.max(
          r.minWeightedLength + BLUE_REPLY_SPAM_SHORT_EXTRA_WEIGHT,
          BLUE_REPLY_SPAM_SHORT_MIN_FLOOR
        );
        if (
          cleanedReply.length === 0 &&
          Boolean(tweet.hasMedia) &&
          tweetUrls.length === 0
        ) {
          if (hasSubstantiveSafeAltText) {
            exemptionSink?.add('alt_text_substantive');
          } else {
            trigger('reply_spam', msg.replyBlueMediaReason, [
              { label: msg.evidence.followers, value: author.followersCount },
              {
                label: msg.evidence.blueFollowersThreshold,
                value: blueMaxFollowers,
              },
            ]);
          }
        } else if (cleanedReply.length > 0 || tweetUrls.length > 0) {
          const startIdx = getFirstNonDecorIdx();
          const blueBoundedLen =
            startIdx === -1
              ? 0
              : computeWeightedTextLengthBounded(
                  cleanedReply,
                  blueShortMin,
                  startIdx
                );
          if (
            getIsPureEmoji() ||
            getIsLowEffort() ||
            blueBoundedLen < blueShortMin ||
            (cleanedReply.length <= 48 &&
              BLUE_IMPRESSION_FILLER_RE.test(getDesensitizedReply().trim()))
          ) {
            trigger('reply_spam', msg.replyBlueWaterReason, [
              { label: msg.evidence.followers, value: author.followersCount },
              {
                label: msg.evidence.blueFollowersThreshold,
                value: blueMaxFollowers,
              },
              { label: msg.evidence.weightedLength, value: blueBoundedLen },
              { label: msg.evidence.minThreshold, value: blueShortMin },
            ]);
          }
        }
        if (
          !triggeredRuleId &&
          author.statusesCount >= BLUE_REPLY_SPAM_MIN_STATUSES_FOR_RATE &&
          author.dailyTweetRate >= BLUE_REPLY_SPAM_DAILY_RATE_THRESHOLD
        ) {
          trigger(
            'reply_spam',
            msg.replyBlueHighRateReason(Math.round(author.dailyTweetRate)),
            [
              { label: msg.evidence.followers, value: author.followersCount },
              {
                label: msg.evidence.dailyRate,
                value: Math.round(author.dailyTweetRate * 10) / 10,
              },
              { label: msg.evidence.totalTweets, value: author.statusesCount },
            ]
          );
        }
      }
    }
  }

  // Rule F: Hashtag / Crypto Cashtag Spam
  const shouldEvalTagSpam = isSeparatedOrTextRetweet
    ? includeAutoRt
    : !isFollowedAuthor;
  if (!triggeredRuleId && shouldEvalTagSpam && config.rules.tagSpam.enabled) {
    const rtTarget = isSeparatedOrTextRetweet
      ? (matchCtx.getResolvedRtAuthor() ?? makeVirtualSecondaryAuthor())
      : undefined;
    const tagHitCtx: { slot: AuthorSlot; author: ExtractedAuthor } | undefined =
      rtTarget ? { slot: 'rt', author: rtTarget } : undefined;
    const tagEvidence: RuleEvidence[] | undefined =
      rtTarget?.restId && rtTarget.restId !== author.restId
        ? [
            {
              key: 'hit_uid',
              label: msg.evidence.matchedUid,
              value: rtTarget.restId,
            },
          ]
        : undefined;
    if ((tweet.hashtagCount ?? 0) > config.rules.tagSpam.maxHashtags) {
      trigger(
        'tag_spam',
        msg.hashtagSpamReason(tweet.hashtagCount),
        tagEvidence,
        undefined,
        tagHitCtx
      );
    } else if ((tweet.cashtagCount ?? 0) > config.rules.tagSpam.maxCashtags) {
      trigger(
        'tag_spam',
        msg.cashtagSpamReason(tweet.cashtagCount),
        tagEvidence,
        undefined,
        tagHitCtx
      );
    }
  }

  // Rule G: Account Quality Thresholds
  if (
    !triggeredRuleId &&
    !isFollowedAuthor &&
    !isFocalThreadAuthor &&
    !isTrustedThread &&
    config.rules.accountQuality.enabled
  ) {
    const q = config.rules.accountQuality;
    if (
      !institutionalVerified &&
      q.minAccountAgeDays > 0 &&
      author.accountAgeDays > 0 &&
      author.accountAgeDays < q.minAccountAgeDays &&
      author.followersCount < 500
    ) {
      trigger(
        'account_quality',
        msg.youngAccountReason(Math.max(1, Math.floor(author.accountAgeDays)))
      );
    } else if (
      !isSelfThread &&
      !isProtectedReaderReply &&
      q.blockDefaultAvatarInReplies &&
      isReplyContext &&
      author.defaultProfileImage &&
      author.followersCount < 200
    ) {
      trigger('account_quality', msg.defaultAvatarReplyReason);
    } else if (
      author.followersCount < 1000 &&
      author.friendsCount >= (q.minFollowingForRatioCheck ?? 500) &&
      author.followRatio > (q.maxFollowRatio ?? 15)
    ) {
      trigger(
        'account_quality',
        msg.followRatioReason(author.friendsCount, author.followersCount)
      );
    }
  }

  // Rule H: Tweet Language Filter (with Han-without-Kana zh/ja script correction when zh is permitted)
  if (
    !triggeredRuleId &&
    !isFollowedAuthor &&
    !isFocalThreadAuthor &&
    config.rules.languageFilter.enabled &&
    config.rules.languageFilter.languages.length > 0
  ) {
    const rawLang = (tweet.lang ?? '').toLowerCase().trim();
    if (rawLang && !NON_LINGUISTIC_LANGS.has(rawLang)) {
      const selected = config.rules.languageFilter.languages;
      const mode = config.rules.languageFilter.mode;
      const zhPermitted =
        mode === 'allow'
          ? selected.includes('zh')
          : !selected.includes('zh');
      let effectiveLang = rawLang;
      if (rawLang === 'ja' && zhPermitted) {
        const sample = stripMentionsAndUrls(
          tweet.retweetedText || tweet.text || ''
        );
        if (HAN_SCRIPT_RE.test(sample) && !KANA_SCRIPT_RE.test(sample)) {
          effectiveLang = 'zh';
          exemptionSink?.add('zh_ja_script_corrected');
        }
      }
      const langLabel = getTweetLanguageLabel(effectiveLang, locale);
      if (mode === 'allow' && !selected.includes(effectiveLang)) {
        trigger('language_filter', msg.langAllowReason(langLabel));
      } else if (mode === 'block' && selected.includes(effectiveLang)) {
        trigger('language_filter', msg.langBlockReason(langLabel));
      }
    }
  }

  if (!triggeredRuleId || !reasonText) {
    return {
      blocked: false,
      action: 'allow',
      riskBadges,
    };
  }

  // Smart Profile Scene Exemption: when visiting someone's profile page, only show risk badge instead of hiding their tweets
  if (tweet.scene === 'profile' && config.profileSceneBadgeOnly) {
    return {
      blocked: false,
      action: 'badge_only',
      ruleId: triggeredRuleId,
      reasonText,
      riskBadges,
      evidence,
      matchedTarget,
      ...(triggeredImpersonatedTarget
        ? { impersonatedTarget: triggeredImpersonatedTarget }
        : {}),
    };
  }

  const isUnsubstantiatedSecondaryHit = Boolean(
    triggeredHitContext &&
      triggeredHitContext.slot !== 'primary' &&
      (triggeredHitContext.slot === 'rt' || !hasQuoteComment)
  );
  const signalAuthor = isUnsubstantiatedSecondaryHit
    ? triggeredHitContext!.author
    : author;
  const signalFollowers =
    typeof signalAuthor.followersCount === 'number' &&
    Number.isFinite(signalAuthor.followersCount)
      ? signalAuthor.followersCount
      : 0;
  const signalFollowed = isUnsubstantiatedSecondaryHit
    ? Boolean(config.exemptFollowing && signalAuthor.following)
    : isFollowedAuthor;
  const signalInstitutional = isUnsubstantiatedSecondaryHit
    ? isInstitutionalVerifiedAuthor(signalAuthor)
    : institutionalVerified;

  const suspectedSignals: SuspectedFalsePositiveSignal[] = [];
  if (signalFollowers >= SUSPECTED_FP_MIN_FOLLOWERS) {
    suspectedSignals.push('high_followers');
  }
  if (signalAuthor.followedBy) {
    suspectedSignals.push('follower_reply');
  }
  if (favCount >= HIGH_LIKE_REPLY_MIN_FAVORITES) {
    suspectedSignals.push('high_likes');
  }
  if (hasQuoteComment) {
    suspectedSignals.push('quote_comment');
  }
  if (
    isTrustedThread ||
    isOwnFocalPost ||
    (!isUnsubstantiatedSecondaryHit && (isSelfThread || isNestedReply)) ||
    signalFollowed ||
    signalInstitutional
  ) {
    suspectedSignals.push('trusted_context');
  }

  return {
    blocked: true,
    action: effectiveAction,
    ruleId: triggeredRuleId,
    reasonText,
    riskBadges,
    evidence,
    matchedTarget,
    ...(triggeredImpersonatedTarget
      ? { impersonatedTarget: triggeredImpersonatedTarget }
      : {}),
    ...(suspectedSignals.length > 0
      ? {
          suspectedFalsePositive: true,
          suspectedSignals,
        }
      : {}),
  };
}

/**
 * Evaluates a single tweet against all active rules in FilterConfig.
 */
export function evaluateTweet(
  tweet: ExtractedTweet,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  windowTracker?: SlidingWindowTracker,
  recordObservation = true,
  duplicateTracker?: ThreadDuplicateTracker,
  options?: EvaluateTweetOptions
): InterceptionDecision {
  return evaluateTweetCore(
    tweet,
    config,
    crowdSnapshot,
    windowTracker,
    recordObservation,
    duplicateTracker,
    options
  );
}

/**
 * Checks whether an interception log entry carries suspected false-positive review signals
 * (excluding promoted_ad and explicit local_blocklist entries).
 */
export function isSuspectedFalsePositiveLog(
  entry?: Partial<InterceptionLogEntry> | null
): boolean {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.ruleId === 'promoted_ad' || entry.ruleId === 'local_blocklist') {
    return false;
  }
  if (entry.suspectedFalsePositive === true) return true;
  return (
    Array.isArray(entry.suspectedSignals) && entry.suspectedSignals.length > 0
  );
}

function normalizePartialAuthor(
  partial: Partial<ExtractedAuthor> | undefined,
  fallbackId: string,
  fallbackScreenName: string
): ExtractedAuthor {
  const restId = String(partial?.restId ?? fallbackId);
  const screenName = String(partial?.screenName ?? fallbackScreenName);
  const name = String(partial?.name ?? screenName);
  const bio = String(partial?.bio ?? '');
  const bioUrls = Array.isArray(partial?.bioUrls)
    ? [...partial.bioUrls]
    : extractFreeTextUrls(bio);
  const accountAgeDays = partial?.accountAgeDays ?? 365;
  const statusesCount = partial?.statusesCount ?? 200;
  const followersCount = partial?.followersCount ?? 120;
  const friendsCount = partial?.friendsCount ?? 150;
  return {
    restId,
    screenName,
    name,
    bio,
    bioUrls,
    createdAt: partial?.createdAt ?? '',
    accountAgeDays,
    statusesCount,
    dailyTweetRate:
      partial?.dailyTweetRate ?? statusesCount / Math.max(1, accountAgeDays),
    followersCount,
    friendsCount,
    followRatio:
      partial?.followRatio ?? friendsCount / Math.max(1, followersCount),
    mediaCount: partial?.mediaCount ?? 0,
    favouritesCount: partial?.favouritesCount ?? 0,
    isBlueVerified: Boolean(partial?.isBlueVerified ?? false),
    following: Boolean(partial?.following ?? false),
    ...(partial?.followedBy !== undefined
      ? { followedBy: Boolean(partial.followedBy) }
      : {}),
    ...(partial?.verifiedType ? { verifiedType: partial.verifiedType } : {}),
    defaultProfileImage: Boolean(partial?.defaultProfileImage ?? false),
    ...(partial?.avatarUrl ? { avatarUrl: partial.avatarUrl } : {}),
  };
}

/**
 * Stateless pure-local Dry-Run backtest evaluator for the Rules Sandbox.
 * Constructs a normalized ExtractedTweet from text & optional context toggles, runs evaluateTweet
 * without mutating any session trackers, and returns both the decision and active v0.3.0 exemptions.
 */
export function evaluateDryRun(
  input: DryRunInput,
  config: FilterConfig,
  crowdSnapshot?: CrowdBlockSnapshot | null
): DryRunResult {
  const text = typeof input?.text === 'string' ? input.text : '';
  const rtPrefixMatch = text.match(RT_TEXT_PREFIX_RE);
  const effectiveRetweetedText =
    input?.retweetedText !== undefined
      ? input.retweetedText
      : rtPrefixMatch
        ? text.slice(rtPrefixMatch[0].length)
        : undefined;
  const isPureRtInput = Boolean(
    input?.retweetedAuthor ||
      effectiveRetweetedText !== undefined ||
      (Array.isArray(input?.retweetedUrls) &&
        input.retweetedUrls.length > 0) ||
      rtPrefixMatch
  );
  const urls = Array.isArray(input?.urls)
    ? [...input.urls]
    : isPureRtInput
      ? []
      : extractFreeTextUrls(text);
  const retweetedUrls = Array.isArray(input?.retweetedUrls)
    ? [...input.retweetedUrls]
    : effectiveRetweetedText !== undefined
      ? extractFreeTextUrls(effectiveRetweetedText)
      : input?.retweetedAuthor && !Array.isArray(input?.urls)
        ? extractFreeTextUrls(text)
        : undefined;
  const quotedUrls = Array.isArray(input?.quotedUrls)
    ? [...input.quotedUrls]
    : typeof input?.quotedText === 'string'
      ? extractFreeTextUrls(input.quotedText)
      : undefined;
  const countMatches = (
    src: string,
    marker: string,
    re: RegExp
  ): number => (src && src.includes(marker) ? (src.match(re) ?? []).length : 0);
  const hashtagCount =
    typeof input?.hashtagCount === 'number'
      ? input.hashtagCount
      : Math.max(
          countMatches(text, '#', /#[\p{L}\p{N}_]+/gu),
          countMatches(effectiveRetweetedText ?? '', '#', /#[\p{L}\p{N}_]+/gu)
        );
  const cashtagCount =
    typeof input?.cashtagCount === 'number'
      ? input.cashtagCount
      : Math.max(
          countMatches(text, '$', /\$[A-Za-z]{2,10}\b/g),
          countMatches(effectiveRetweetedText ?? '', '$', /\$[A-Za-z]{2,10}\b/g)
        );

  const baseAuthor = input?.author ?? {};
  const authorRestId = String(
    input?.authorUid ?? baseAuthor.restId ?? 'dry-run-author'
  );
  const authorScreenName = String(
    input?.authorScreenName ?? baseAuthor.screenName ?? 'dryrun_user'
  );
  const authorBio = String(input?.authorBio ?? baseAuthor.bio ?? '');
  const explicitBioUrls = input?.authorBioUrls ?? baseAuthor.bioUrls;
  const authorBioUrls = Array.isArray(explicitBioUrls)
    ? [...explicitBioUrls]
    : extractFreeTextUrls(authorBio);
  const accountAgeDays =
    input?.accountAgeDays ?? baseAuthor.accountAgeDays ?? 365;
  const statusesCount =
    input?.statusesCount ?? baseAuthor.statusesCount ?? 200;
  const followersCount =
    input?.followersCount ?? baseAuthor.followersCount ?? 120;
  const friendsCount = input?.friendsCount ?? baseAuthor.friendsCount ?? 150;
  const followedBy = input?.followedBy ?? baseAuthor.followedBy;
  const verifiedType = input?.verifiedType ?? baseAuthor.verifiedType;
  const parodyLabel = input?.parodyLabel ?? baseAuthor.parodyLabel;

  const author: ExtractedAuthor = {
    restId: authorRestId,
    screenName: authorScreenName,
    name: String(input?.authorName ?? baseAuthor.name ?? authorScreenName),
    bio: authorBio,
    bioUrls: authorBioUrls,
    createdAt: baseAuthor.createdAt ?? '',
    accountAgeDays,
    statusesCount,
    dailyTweetRate:
      input?.dailyTweetRate ??
      baseAuthor.dailyTweetRate ??
      statusesCount / Math.max(1, accountAgeDays),
    followersCount,
    friendsCount,
    followRatio:
      baseAuthor.followRatio ?? friendsCount / Math.max(1, followersCount),
    mediaCount: baseAuthor.mediaCount ?? 0,
    favouritesCount: baseAuthor.favouritesCount ?? 0,
    ...(baseAuthor.listedCount !== undefined
      ? { listedCount: baseAuthor.listedCount }
      : {}),
    isBlueVerified: Boolean(
      input?.isBlueVerified ?? baseAuthor.isBlueVerified ?? false
    ),
    following: Boolean(input?.following ?? baseAuthor.following ?? false),
    ...(followedBy !== undefined ? { followedBy: Boolean(followedBy) } : {}),
    ...(verifiedType ? { verifiedType } : {}),
    ...(baseAuthor.affiliatedLabel
      ? { affiliatedLabel: baseAuthor.affiliatedLabel }
      : {}),
    ...(parodyLabel ? { parodyLabel } : {}),
    ...(baseAuthor.professionalCategory
      ? { professionalCategory: baseAuthor.professionalCategory }
      : {}),
    defaultProfileImage: Boolean(
      input?.defaultProfileImage ?? baseAuthor.defaultProfileImage ?? false
    ),
    ...(baseAuthor.avatarUrl ? { avatarUrl: baseAuthor.avatarUrl } : {}),
    ...(baseAuthor.avatarDhash ? { avatarDhash: baseAuthor.avatarDhash } : {}),
  };

  const viewerUid =
    typeof input?.viewerUid === 'string' && input.viewerUid.length > 0
      ? input.viewerUid
      : input?.isSelfThread &&
          input?.isOwnFocalPost &&
          !input?.authorUid &&
          !input?.author?.restId
        ? authorRestId
        : input?.isOwnFocalPost
          ? 'dry-run-viewer'
          : undefined;

  const scene =
    input?.scene ??
    (input?.isNestedReply ||
    input?.isOwnFocalPost ||
    input?.conversationTrusted ||
    input?.isReply
      ? 'reply'
      : 'timeline');

  const isReply = Boolean(
    input?.isReply ??
      (scene === 'reply' ||
        input?.isSelfThread ||
        input?.isNestedReply ||
        input?.isOwnFocalPost ||
        input?.inReplyToTweetId)
  );

  const focalTweetId =
    input?.focalTweetId ??
    (scene === 'reply' || input?.isNestedReply || input?.isOwnFocalPost
      ? 'dry-run-focal'
      : undefined);

  const inReplyToTweetId =
    input?.inReplyToTweetId ??
    (input?.isNestedReply
      ? 'dry-run-nested-parent'
      : isReply
        ? (focalTweetId ?? 'dry-run-parent')
        : undefined);

  const inReplyToUserId =
    input?.inReplyToUserId ?? (input?.isSelfThread ? authorRestId : undefined);

  const focalAuthor: FocalTweetAuthor | undefined =
    input?.focalAuthor || input?.isOwnFocalPost
      ? {
          restId: String(
            input?.focalAuthor?.restId ??
              (input?.isOwnFocalPost && viewerUid
                ? viewerUid
                : 'dry-run-focal-author')
          ),
          screenName: String(
            input?.focalAuthor?.screenName ??
              (viewerUid === authorRestId ? authorScreenName : 'focal_author')
          ),
          name: String(
            input?.focalAuthor?.name ??
              (viewerUid === authorRestId ? author.name : 'Focal Author')
          ),
          followersCount:
            input?.focalAuthor?.followersCount ??
            (viewerUid === authorRestId ? followersCount : 5000),
        }
      : input?.isSelfThread && focalTweetId
        ? {
            restId: authorRestId,
            screenName: authorScreenName,
            name: author.name,
            followersCount,
          }
        : undefined;

  const hasQtInput = Boolean(
    input?.quotedAuthor ||
      input?.quotedText !== undefined ||
      (quotedUrls && quotedUrls.length > 0)
  );
  const quotedAuthor = hasQtInput
    ? normalizePartialAuthor(
        input?.quotedAuthor,
        'dry-run-quoted-author',
        'quoted_user'
      )
    : undefined;

  const hasRtInput = Boolean(
    input?.retweetedAuthor ||
      effectiveRetweetedText !== undefined ||
      (retweetedUrls && retweetedUrls.length > 0)
  );
  const retweetedAuthor = hasRtInput
    ? normalizePartialAuthor(
        input?.retweetedAuthor,
        'dry-run-rt-author',
        rtPrefixMatch?.[1] ?? 'retweeted_user'
      )
    : undefined;

  const extractedTweet: ExtractedTweet = {
    tweetId: input?.tweetId ?? 'dry-run-tweet',
    ...(input?.createdAtMs !== undefined
      ? { createdAtMs: input.createdAtMs }
      : {}),
    text,
    ...(input?.cardText ? { cardText: input.cardText } : {}),
    ...(input?.mediaAltText ? { mediaAltText: input.mediaAltText } : {}),
    ...(effectiveRetweetedText !== undefined
      ? { retweetedText: effectiveRetweetedText }
      : {}),
    ...(input?.retweetedCardText
      ? { retweetedCardText: input.retweetedCardText }
      : {}),
    ...(input?.quotedText !== undefined
      ? { quotedText: input.quotedText }
      : {}),
    ...(input?.quotedCardText ? { quotedCardText: input.quotedCardText } : {}),
    ...(input?.lang ? { lang: input.lang } : {}),
    hasMedia: Boolean(input?.hasMedia ?? false),
    urls,
    ...(retweetedUrls && retweetedUrls.length > 0 ? { retweetedUrls } : {}),
    ...(quotedUrls && quotedUrls.length > 0 ? { quotedUrls } : {}),
    hashtagCount,
    cashtagCount,
    isPromoted: Boolean(input?.isPromoted ?? false),
    isReply,
    ...(inReplyToTweetId ? { inReplyToTweetId } : {}),
    ...(inReplyToUserId ? { inReplyToUserId } : {}),
    ...(focalTweetId ? { focalTweetId } : {}),
    ...(input?.conversationTrusted ? { conversationTrusted: true } : {}),
    replyCount: input?.replyCount ?? 0,
    favoriteCount: input?.favoriteCount ?? 0,
    viewCount: input?.viewCount ?? 0,
    ...(input?.bookmarkCount !== undefined
      ? { bookmarkCount: input.bookmarkCount }
      : {}),
    ...(input?.quoteCount !== undefined
      ? { quoteCount: input.quoteCount }
      : {}),
    ...(input?.retweetCount !== undefined
      ? { retweetCount: input.retweetCount }
      : {}),
    ...(input?.editCount !== undefined ? { editCount: input.editCount } : {}),
    ...(input?.replyRestriction
      ? { replyRestriction: input.replyRestriction }
      : {}),
    ...(input?.quotedCreatedAtMs !== undefined
      ? { quotedCreatedAtMs: input.quotedCreatedAtMs }
      : {}),
    ...(input?.focalCreatedAtMs !== undefined
      ? { focalCreatedAtMs: input.focalCreatedAtMs }
      : {}),
    ...(input?.parentCreatedAtMs !== undefined
      ? { parentCreatedAtMs: input.parentCreatedAtMs }
      : {}),
    scene,
    ...(input?.timelineFeed ? { timelineFeed: input.timelineFeed } : {}),
    author,
    ...(retweetedAuthor ? { retweetedAuthor } : {}),
    ...(quotedAuthor ? { quotedAuthor } : {}),
    ...(focalAuthor ? { focalAuthor } : {}),
  };

  const exemptionSet = new Set<DryRunExemptionKey>();
  const decision = evaluateTweetCore(
    extractedTweet,
    config,
    crowdSnapshot,
    undefined,
    false,
    undefined,
    {
      viewerUid,
      ...(input?.nowMs !== undefined ? { nowMs: input.nowMs } : {}),
      ...(input?.protectedAnchors
        ? { protectedAnchors: input.protectedAnchors }
        : {}),
    },
    exemptionSet
  );

  const locale = resolveLocale(config?.locale);
  const postXRay = evaluateTweetXRay(extractedTweet, {
    locale,
    nowMs: input?.nowMs,
    sensitivity: config?.postXRay?.sensitivity ?? 'strict',
    enablePositiveSignals: config?.postXRay?.enablePositiveSignals !== false,
    enableForensicSignals: config?.postXRay?.enableForensicSignals !== false,
    sniperMaxLatencySeconds:
      config?.rules?.replySpam?.sniperMaxLatencySeconds ??
      DEFAULT_SNIPER_MAX_LATENCY_SECONDS,
  });
  const labels = getDryRunExemptionLabels(locale);
  const activeExemptions = [...exemptionSet];
  const exemptionDescriptions = activeExemptions.map(
    (key) => getOwnValue(labels, key) ?? key
  );

  return {
    decision,
    extractedTweet,
    postXRay,
    activeExemptions,
    exemptionDescriptions,
  };
}

const OBJECTIVE_CROWD_TAGS = new Set<BlockReasonTag>(
  OBJECTIVE_BLOCK_REASON_TAGS
);

function mapCategoryOrIdToObjectiveTag(
  packCategory?: string,
  itemId?: string
): BlockReasonTag {
  const cat = (packCategory ?? '').toLowerCase();
  const idLower = (itemId ?? '').toLowerCase();
  if (cat === 'scam' || idLower.includes('scam') || idLower.includes('trojan') || idLower.includes('gambling') || idLower.includes('blackmarket')) {
    return 'scam';
  }
  if (cat === 'nsfw' || idLower.includes('nsfw')) {
    return 'nsfw';
  }
  if (cat === 'crypto') {
    return 'crypto_shill';
  }
  if (idLower.includes('aislop') || idLower.includes('ai-reply')) {
    return 'ai_slop';
  }
  return 'spam';
}

/**
 * Dual-track objective tag inference for v0.4.0/v0.5.0 crowd reporting:
 * - Returns an objective tag (`impersonation` / `scam` / `nsfw` / `crypto_shill` / `ai_slop` / `bot` / `spam` / `ad`) ONLY when an item was caught by an objective rule;
 * - Returns `'other'` for un-intercepted posts, `local_blocklist`, and `language_filter` so subjective/language preferences never pollute `crowdBlock`.
 */
export function inferObjectiveBlockTag(
  decision?: InterceptionDecision | null,
  crowdSnapshot?: CrowdBlockSnapshot | null,
  config?: FilterConfig | null
): BlockReasonTag {
  if (
    !decision ||
    (!decision.blocked && decision.action !== 'badge_only') ||
    !decision.ruleId
  ) {
    return 'other';
  }

  switch (decision.ruleId) {
    case 'local_blocklist':
    case 'language_filter':
      return 'other';
    case 'impersonation':
      return 'impersonation';
    case 'promoted_ad':
      return 'ad';
    case 'high_frequency_daily':
    case 'high_frequency_window':
    case 'account_quality':
    case 'grok_filter':
      return 'bot';
    case 'reply_spam':
    case 'engagement_bait':
    case 'tag_spam':
    case 'domain_filter':
      return 'spam';
    case 'crowd_block': {
      const hitUid = decision.evidence?.find((ev) => ev.key === 'hit_uid')?.value;
      const uidStr = hitUid !== undefined ? String(hitUid) : '';
      const entry = uidStr
        ? getOwnValue(crowdSnapshot?.counts, uidStr)
        : undefined;
      if (entry?.t && OBJECTIVE_CROWD_TAGS.has(entry.t)) {
        return entry.t;
      }
      return 'spam';
    }
    case 'cloud_keyword': {
      const targetId = decision.matchedTarget?.id;
      const list = getMergedCloudKeywords(crowdSnapshot?.cloudKeywords);
      const item = targetId ? list.find((k) => k.id === targetId) : undefined;
      return mapCategoryOrIdToObjectiveTag(item?.packCategory, targetId);
    }
    case 'keyword': {
      const targetId = decision.matchedTarget?.id;
      const item = targetId
        ? config?.rules?.keywords?.items?.find((k) => k.id === targetId)
        : undefined;
      return mapCategoryOrIdToObjectiveTag(item?.packCategory, targetId);
    }
    case 'rule_pack': {
      const packId = decision.matchedTarget?.packId;
      const itemId = decision.matchedTarget?.id;
      const pack = packId
        ? config?.installedPacks?.find((p) => p.id === packId)
        : undefined;
      const kw = itemId
        ? pack?.keywords?.find((k) => k.id === itemId)
        : undefined;
      if (kw) {
        return mapCategoryOrIdToObjectiveTag(kw.packCategory, itemId);
      }
      const blockedAcc = itemId
        ? pack?.blockedUids?.find((u) => u.uid === itemId)
        : undefined;
      if (blockedAcc?.tag && OBJECTIVE_CROWD_TAGS.has(blockedAcc.tag)) {
        return blockedAcc.tag;
      }
      return 'spam';
    }
    default:
      return 'other';
  }
}

/**
 * Pure helper that removes expired Timed Mute entries (`expiresAt <= nowMs`) across
 * custom keywords, custom domains, and `localBlocklistUids`.
 */
export function pruneExpiredConfigItems(
  config: FilterConfig,
  nowMs = Date.now()
): { nextConfig: FilterConfig; prunedCount: number; earliestNextExpiry?: number } {
  let prunedCount = 0;
  let earliestNextExpiry: number | undefined;

  const trackNext = (expiresAt?: number) => {
    if (
      typeof expiresAt === 'number' &&
      Number.isFinite(expiresAt) &&
      expiresAt > nowMs
    ) {
      if (earliestNextExpiry === undefined || expiresAt < earliestNextExpiry) {
        earliestNextExpiry = expiresAt;
      }
    }
  };

  const origKeywords = config.rules.keywords.items;
  const nextKeywords = origKeywords.filter((item) => {
    if (
      typeof item.expiresAt === 'number' &&
      Number.isFinite(item.expiresAt) &&
      item.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      return false;
    }
    trackNext(item.expiresAt);
    return true;
  });

  const origDomains = config.rules.domainFilter.items;
  const nextDomains = origDomains.filter((item) => {
    if (
      typeof item.expiresAt === 'number' &&
      Number.isFinite(item.expiresAt) &&
      item.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      return false;
    }
    trackNext(item.expiresAt);
    return true;
  });

  const origBlack = config.localBlocklistUids;
  const nextBlack: Record<string, AccountListEntry> = {};
  for (const uid of Object.keys(origBlack)) {
    const entry = getOwnValue(origBlack, uid);
    if (!entry) continue;
    if (
      typeof entry.expiresAt === 'number' &&
      Number.isFinite(entry.expiresAt) &&
      entry.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      continue;
    }
    trackNext(entry.expiresAt);
    nextBlack[uid] = entry;
  }

  if (prunedCount === 0) {
    return { nextConfig: config, prunedCount: 0, earliestNextExpiry };
  }

  return {
    nextConfig: {
      ...config,
      localBlocklistUids: nextBlack,
      rules: {
        ...config.rules,
        keywords: {
          ...config.rules.keywords,
          items: nextKeywords,
        },
        domainFilter: {
          ...config.rules.domainFilter,
          items: nextDomains,
        },
      },
    },
    prunedCount,
    earliestNextExpiry,
  };
}

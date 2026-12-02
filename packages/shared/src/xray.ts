import {
  HIGH_FOLLOWER_IMPERSONATION_VOTES,
  HIGH_FOLLOWER_PROTECT_THRESHOLD,
  INLINE_NEWBIE_MAX_AGE_DAYS,
  MAX_HANDLE_HISTORY_ENTRIES,
  MAX_HANDLE_HISTORY_PER_UID,
  MAX_PROTECTED_ANCHORS,
  MIN_IMPERSONATION_CONSENSUS_VOTES,
  OFFICIAL_GROK_UID,
} from './constants';
import { getXRayMessages, resolveLocale } from './i18n';
import {
  RULE_PACK_FORMAT,
  type AccountNoteColor,
  type AccountNotePresetId,
  type AuthorXRayBadge,
  type AuthorXRayReport,
  type CrowdAccountEntry,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type FilterConfig,
  type FocalTweetAuthor,
  type HandleHistoryRecord,
  type ImpersonatedTargetInfo,
  type ProtectedAnchor,
  type RulePackPayload,
  type SupportedLocale,
} from './types';

const ZERO_WIDTH_TEST_RE =
  /(?:\u00AD|\u034F|\u061C|\u180E|\u200B|\u200C|\u200E|\u200F|[\u202A-\u202E]|[\u2060-\u2069]|\uFEFF)/;
const ZERO_WIDTH_FORMAT_RE =
  /(?:\u00AD|\u034F|\u061C|\u180E|\u200B|\u200C|\u200E|\u200F|[\u202A-\u202E]|[\u2060-\u2069]|\uFEFF)+/g;

const CONFUSABLE_DOT_TEST_RE = /[\u2024\uFE52\uFF0E\u3002\uFF61]/;
const CONFUSABLE_DOT_BETWEEN_ALNUM_RE =
  /([a-zA-Z0-9])[\u2024\uFE52\uFF0E\u3002\uFF61]([a-zA-Z0-9])/g;

const NEEDS_NFKC_FOLD_RE = /[\uFF01-\uFF5E]|[\uD835][\uDC00-\uDFFF]/;
const NFKC_EVASION_RUN_RE = /[\uFF01-\uFF5E]+|(?:[\uD835][\uDC00-\uDFFF])+/g;

const MIXED_TOKEN_RE = /[\p{L}\p{N}_.-]{2,64}/gu;
const HAS_ASCII_ALPHA_RE = /[a-zA-Z]/;
const HAS_CYRILLIC_OR_GREEK_RE = /[\u0370-\u03FF\u0400-\u04FF]/;

const CONFUSABLE_CHAR_MAP: Readonly<Record<string, string>> = {
  // Cyrillic uppercase & lowercase lookalikes
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Х: 'X',
  І: 'I',
  Ј: 'J',
  Ѕ: 'S',
  а: 'a',
  е: 'e',
  і: 'i',
  ј: 'j',
  о: 'o',
  р: 'p',
  с: 'c',
  у: 'y',
  х: 'x',
  ѕ: 's',
  ԁ: 'd',
  ԛ: 'q',
  ԝ: 'w',
  // Greek uppercase & lowercase lookalikes
  Α: 'A',
  Β: 'B',
  Ε: 'E',
  Ζ: 'Z',
  Η: 'H',
  Ι: 'I',
  Κ: 'K',
  Μ: 'M',
  Ν: 'N',
  Ο: 'O',
  Ρ: 'P',
  Τ: 'T',
  Υ: 'Y',
  Χ: 'X',
  α: 'a',
  ο: 'o',
  ν: 'v',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
};

const HIGH_RISK_BIO_OR_LURE_RE =
  /(?:^|[^a-z0-9-])(?:t\.me\/|telegram\.me\/|wa\.me\/|whatsapp\.com\/|allmylinks\.com\/|onlyfans\.com|fansly\.com|mym\.fans|candfans|fantia\.jp\/fanclubs|stripchat|chaturbate|line\.me\/ti\/)|(?:telegram|whatsapp|signal\b|dm\s+me|message\s+me|send\s+(?:a\s+)?dm|official\s+support|help\s*desk|customer\s+(?:care|service|support)|recovery\s+form|claim\s+your|airdrop|私信我|看私信|加我\s*(?:v|vx|微信|tg|电报)|联系客服|提交工单)/i;

const IMPERSONATOR_HANDLE_AFFIX_RE =
  /^(?:real|the|official|ask|its|iam)_+|_+(?:official|support|help|desk|care|service|team|giveaway|airdrop|claim|vip|eth|sol|btc|x|ai|hq|bot|verify|admin)$/gi;

/**
 * Built-in high-target official accounts frequently targeted by phishing / giveaway impersonators.
 * Exact case-insensitive `@screenName` equality is never flagged against static anchors because X handles are globally unique.
 */
export const BUILTIN_PROTECTED_ANCHORS: readonly ProtectedAnchor[] = [
  {
    uid: OFFICIAL_GROK_UID,
    screenName: 'grok',
    name: 'Grok',
    followersCount: 4_500_000,
    pinned: true,
  },
  {
    uid: '44196397',
    screenName: 'elonmusk',
    name: 'Elon Musk',
    followersCount: 200_000_000,
    pinned: true,
  },
  {
    uid: '295218901',
    screenName: 'VitalikButerin',
    name: 'vitalik.eth',
    followersCount: 5_500_000,
    pinned: true,
  },
  {
    uid: '4398626122',
    screenName: 'OpenAI',
    name: 'OpenAI',
    followersCount: 4_000_000,
    pinned: true,
  },
  {
    uid: '1353836358901501952',
    screenName: 'AnthropicAI',
    name: 'Anthropic',
    followersCount: 1_200_000,
    pinned: true,
  },
  {
    uid: '3314675432',
    screenName: 'MetaMask',
    name: 'MetaMask',
    followersCount: 1_200_000,
    pinned: true,
  },
  {
    uid: '1351979029755113473',
    screenName: 'phantom',
    name: 'Phantom',
    followersCount: 950_000,
    pinned: true,
  },
  {
    uid: '2687990063',
    screenName: 'Ledger',
    name: 'Ledger',
    followersCount: 1_400_000,
    pinned: true,
  },
  {
    uid: '574032254',
    screenName: 'coinbase',
    name: 'Coinbase',
    followersCount: 6_200_000,
    pinned: true,
  },
  {
    uid: '877807935493033984',
    screenName: 'binance',
    name: 'Binance',
    followersCount: 14_000_000,
    pinned: true,
  },
  {
    uid: '902926941413453824',
    screenName: 'cz_binance',
    name: 'CZ BNB',
    followersCount: 9_500_000,
    pinned: true,
  },
  {
    uid: '951329744804392960',
    screenName: 'solana',
    name: 'Solana',
    followersCount: 3_100_000,
    pinned: true,
  },
  {
    uid: '2312333412',
    screenName: 'ethereum',
    name: 'Ethereum',
    followersCount: 3_600_000,
    pinned: true,
  },
  {
    uid: '982651117761867776',
    screenName: 'Uniswap',
    name: 'Uniswap Labs',
    followersCount: 1_300_000,
    pinned: true,
  },
] as const;

export const ACCOUNT_NOTE_PRESETS: ReadonlyArray<{
  id: Exclude<AccountNotePresetId, 'custom'>;
  color: AccountNoteColor;
}> = [
  { id: 'gem', color: 'emerald' },
  { id: 'clown', color: 'amber' },
  { id: 'ai_matrix', color: 'violet' },
  { id: 'marketing', color: 'sky' },
  { id: 'watch', color: 'rose' },
] as const;

/**
 * Curated pure-offline starter rule packs bundled locally for 1-click installation in `#/keywords?tab=packs`.
 */
export const BUILTIN_STARTER_PACKS: readonly RulePackPayload[] = [
  {
    format: RULE_PACK_FORMAT,
    id: 'official-crypto-zero',
    name: 'Web3 & Meme Shill Zero-Tolerance',
    description:
      'Blocks pump.fun / DEX contract shilling, presale wallet drops, high-leverage signal rooms, and fee-rebate spam.',
    author: 'KeepXClean Official',
    version: '1.0.0',
    locale: 'universal',
    updatedAt: '2026-12-01T00:00:00Z',
    domains: [
      { id: 'cz-dom-pump', domain: 'pump.fun', enabled: true },
      { id: 'cz-dom-gmgn', domain: 'gmgn.ai', enabled: true },
      { id: 'cz-dom-dexs', domain: 'dexscreener.com', enabled: true },
      { id: 'cz-dom-dext', domain: 'dextools.io', enabled: true },
      { id: 'cz-dom-bullx', domain: 'bullx.io', enabled: true },
    ],
    keywords: [
      {
        id: 'cz-kw-presale',
        pattern:
          '(\\bpresale\\s+is\\s+live\\b|\\bsend\\s+sol\\s+to\\b|\\bminimum\\s+buy\\b.{0,20}\\bsol\\b|私募打款|内盘发射|金狗预警)',
        isRegex: true,
        scopes: ['text', 'bio'],
        enabled: true,
      },
      {
        id: 'cz-kw-vip-signal',
        pattern:
          '(\\bvip\\s+(?:crypto|futures|perp)\\s+signals?\\b|合约带单群|胜率\\s*9\\d%|翻仓计划)',
        isRegex: true,
        scopes: ['text', 'bio', 'name'],
        enabled: true,
      },
    ],
  },
  {
    format: RULE_PACK_FORMAT,
    id: 'official-ai-slop-shield',
    name: 'AI Slop & Engagement-Pod Shield',
    description:
      'Cleans up engagement-farming hooks, ChatGPT prompt-leak replies, thread-compilation clichés, and mutual-boost rings.',
    author: 'KeepXClean Official',
    version: '1.0.0',
    locale: 'universal',
    updatedAt: '2026-12-01T00:00:00Z',
    keywords: [
      {
        id: 'ai-kw-hooks',
        pattern:
          "(\\b99%\\s+of\\s+people\\s+still\\s+don['’]?t\\s+know\\b|\\bthis\\s+ai\\s+tool\\s+just\\s+killed\\b|刚发现一个逆天\\s*AI\\s*神器|熬夜整理了\\s*\\d+\\s*个\\s*AI)",
        isRegex: true,
        scopes: ['text'],
        maxFollowersExempt: 30000,
        enabled: true,
      },
      {
        id: 'ai-kw-pods',
        pattern:
          '(\\blet[’\']?s\\s+grow\\s+together\\s+on\\s+x\\b|\\balgorithm\\s+connect\\s+me\\b|蓝标互助抱团|算法把我推给)',
        isRegex: true,
        scopes: ['text', 'bio'],
        enabled: true,
      },
    ],
  },
  {
    format: RULE_PACK_FORMAT,
    id: 'official-phishing-guard',
    name: 'Fake Support & Phishing Guard',
    description:
      'Intercepts fake wallet recovery tickets, Telegram localization trojans, and off-platform support lures in replies.',
    author: 'KeepXClean Official',
    version: '1.0.0',
    locale: 'universal',
    updatedAt: '2026-12-01T00:00:00Z',
    keywords: [
      {
        id: 'ph-kw-ticket',
        pattern:
          '(\\bopen\\s+a\\s+support\\s+ticket\\b|\\bvalidate\\s+your\\s+wallet\\b|\\bsynchronize\\s+dapp\\b|联系官方人工客服|钱包异常恢复工单)',
        isRegex: true,
        scopes: ['text', 'bio'],
        onlyInReplies: true,
        enabled: true,
      },
      {
        id: 'ph-kw-zh-pack',
        pattern: '(电报简体中文包|飞机汉化包安装|telegram中文版下载)',
        isRegex: true,
        scopes: ['text', 'bio', 'name'],
        enabled: true,
      },
    ],
  },
  {
    format: RULE_PACK_FORMAT,
    id: 'official-spoiler-quiet',
    name: 'Cinema & Match Spoiler Quiet Template',
    description:
      'Starter template for muting finale/leak spoilers; customize or add your own show titles and exclude words.',
    author: 'KeepXClean Official',
    version: '1.0.0',
    locale: 'universal',
    updatedAt: '2026-12-01T00:00:00Z',
    keywords: [
      {
        id: 'sp-kw-leaks',
        pattern:
          '(\\bfull\\s+ending\\s+leaked\\b|\\bpost[-\\s]?credits\\s+scene\\s+spoiler\\b|偷跑剧透|大结局剧透慎入)',
        isRegex: true,
        scopes: ['text'],
        enabled: true,
      },
    ],
  },
] as const;

/**
 * Fast O(N) anti-evasion text normalizer for keyword/regex matching:
 * 1. Returns pure printable ASCII strings untouched in a single scan with zero allocation.
 * 2. Strips zero-width & format characters (`互\u200B关` -> `互关`, `o\u200Bnlyfans` -> `onlyfans`).
 * 3. Folds fullwidth ASCII & Mathematical Alphanumeric Symbols (`𝐨𝐧𝐥𝐲𝐟𝐚𝐧𝐬` -> `onlyfans`).
 * 4. Folds confusable dot leaders between ASCII alphanumerics (`t․me` / `t﹒me` -> `t.me`).
 * 5. Folds Cyrillic/Greek lookalike characters strictly inside mixed-script Latin tokens
 *    (`MеtаMаsk` -> `MetaMask`) while leaving pure Cyrillic words (`заработок`) untouched.
 */
export function normalizeAntiEvasionText(raw: string): string {
  if (!raw) return raw;
  const len = raw.length;
  let hasNonAscii = false;
  for (let i = 0; i < len; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 0x80) {
      hasNonAscii = true;
      break;
    }
  }
  if (!hasNonAscii) return raw;

  let out = ZERO_WIDTH_TEST_RE.test(raw)
    ? raw.replace(ZERO_WIDTH_FORMAT_RE, '')
    : raw;
  if (NEEDS_NFKC_FOLD_RE.test(out)) {
    out = out.replace(NFKC_EVASION_RUN_RE, (m) => m.normalize('NFKC'));
  }
  if (CONFUSABLE_DOT_TEST_RE.test(out)) {
    out = out.replace(CONFUSABLE_DOT_BETWEEN_ALNUM_RE, '$1.$2');
  }

  if (HAS_ASCII_ALPHA_RE.test(out) && HAS_CYRILLIC_OR_GREEK_RE.test(out)) {
    out = out.replace(MIXED_TOKEN_RE, (token) => {
      if (
        !HAS_ASCII_ALPHA_RE.test(token) ||
        !HAS_CYRILLIC_OR_GREEK_RE.test(token)
      ) {
        return token;
      }
      let folded = '';
      for (const ch of token) {
        folded += Object.prototype.hasOwnProperty.call(CONFUSABLE_CHAR_MAP, ch)
          ? CONFUSABLE_CHAR_MAP[ch]!
          : ch;
      }
      return folded;
    });
  }

  return out;
}

/**
 * Converts an X `@screenName` into a visual confusable skeleton so lookalike handles
 * (`@OpenAl` vs `@OpenAI`, `@VitaIikButerin` vs `@VitalikButerin`, `@c0inbase` vs `@coinbase`, `@elonrnusk` vs `@elonmusk`)
 * map to identical or near-identical skeletons.
 */
export function skeletonizeHandle(rawHandle: string): string {
  if (!rawHandle || rawHandle.length > 80) return '';
  let s = '';
  for (let i = 0; i < rawHandle.length; i++) {
    const ch = rawHandle[i]!;
    if (ch === '_' || ch === '-' || ch === '.') continue;
    if (ch === 'I' || ch === 'l' || ch === '1' || ch === '|') {
      s += 'l';
    } else if (ch === '0' || ch === 'O' || ch === 'o') {
      s += 'o';
    } else {
      s += ch.toLowerCase();
    }
  }
  return s.replace(/rn/g, 'm').replace(/vv/g, 'w');
}

export function stripImpersonatorAffixes(rawHandle: string): string {
  if (!rawHandle || rawHandle.length > 80) return '';
  const trimmed = rawHandle.trim().toLowerCase();
  const stripped = trimmed
    .replace(IMPERSONATOR_HANDLE_AFFIX_RE, '')
    .replace(IMPERSONATOR_HANDLE_AFFIX_RE, '')
    .replace(/_/g, '');
  return stripped || trimmed.replace(/_/g, '');
}

export function normalizeDisplayNameForCompare(rawName: string): string {
  if (!rawName) return '';
  const clean = normalizeAntiEvasionText(rawName);
  let folded = '';
  for (const ch of clean) {
    folded += Object.prototype.hasOwnProperty.call(CONFUSABLE_CHAR_MAP, ch)
      ? CONFUSABLE_CHAR_MAP[ch]!
      : ch;
  }
  return folded
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const NIBBLE_POPCOUNT = new Uint8Array([
  0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4,
]);

function hexVal(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  if (code >= 65 && code <= 70) return code - 55;
  return -1;
}

/**
 * Computes Hamming distance (0..64) between two 64-bit hex dHash strings (16 hex chars).
 * Returns 64 when either hash is missing or malformed.
 */
export function hammingDistance64Hex(a?: string, b?: string): number {
  if (!a || !b || a.length !== 16 || b.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const va = hexVal(a.charCodeAt(i));
    const vb = hexVal(b.charCodeAt(i));
    if (va < 0 || vb < 0) return 64;
    dist += NIBBLE_POPCOUNT[va ^ vb]!;
  }
  return dist;
}

function editDistanceBounded2(a: string, b: string): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  const diff = m - n;
  if (diff < -2 || diff > 2) return 3;
  if (n === 0) return m;
  if (m === 0) return n;

  let b0 = 4;
  let b1 = 4;
  let b2 = 0;
  let b3 = m >= 1 ? 1 : 4;
  let b4 = m >= 2 ? 2 : 4;

  for (let i = 1; i <= n; i++) {
    const ca = a.charCodeAt(i - 1);
    const j0 = i - 2;
    let n0 = 4;
    if (j0 === 0) n0 = i;
    else if (j0 > 0 && j0 <= m) {
      const diag = b0 + (ca === b.charCodeAt(j0 - 1) ? 0 : 1);
      const top = b1 + 1;
      n0 = diag < top ? diag : top;
    }

    const j1 = i - 1;
    let n1 = 4;
    if (j1 === 0) n1 = i;
    else if (j1 <= m) {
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

    if (n0 > 2 && n1 > 2 && n2 > 2 && n3 > 2 && n4 > 2) return 3;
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

function commonPrefixLen(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i++;
  return i;
}

export interface GlobalImpersonationContext {
  focalAuthor?: FocalTweetAuthor;
  protectedAnchors?: readonly ProtectedAnchor[];
  crowdSnapshot?: CrowdBlockSnapshot | null;
  minCrowdBlockCount?: number;
  crowdEnabled?: boolean;
  tweetAndUrlText?: string;
  isReplyContext?: boolean;
  viewerUid?: string;
  whitelistUids?: FilterConfig['whitelistUids'];
  onParodyExempted?: () => void;
}

/**
 * Full-scene impersonation detector combining:
 * 1. Crowd-sourced consensus (`crowdEntry.imp`)
 * 2. Focal thread OP comparison (`focalAuthor`)
 * 3. Built-in high-target official anchors + user's dynamic protected anchors (followed / whitelist / VIPs)
 * 4. Visual confusable handle skeletons, scam affixes, display-name lures, and optional 64-bit avatar dHash
 */
export function detectGlobalImpersonation(
  author: ExtractedAuthor,
  ctx: GlobalImpersonationContext = {}
): ImpersonatedTargetInfo | undefined {
  if (!author?.restId || !author.screenName) return undefined;
  if (ctx.viewerUid && author.restId === ctx.viewerUid) return undefined;
  if (author.following) return undefined;
  if (
    author.verifiedType === 'Business' ||
    author.verifiedType === 'Government'
  ) {
    return undefined;
  }
  if (
    ctx.whitelistUids &&
    Object.prototype.hasOwnProperty.call(ctx.whitelistUids, author.restId)
  ) {
    return undefined;
  }

  let cachedHasLure: boolean | undefined;
  const getHasPhishingOrLure = (): boolean => {
    if (cachedHasLure !== undefined) return cachedHasLure;
    const bioUrlsJoined = Array.isArray(author.bioUrls)
      ? author.bioUrls.slice(0, 10).map((u) => u.slice(0, 512)).join(' ')
      : '';
    const boundedTweetText = (ctx.tweetAndUrlText ?? '').slice(0, 4096);
    const combinedContextText = normalizeAntiEvasionText(
      `${(author.bio ?? '').slice(0, 600)} ${bioUrlsJoined} ${boundedTweetText}`
    );
    cachedHasLure = HIGH_RISK_BIO_OR_LURE_RE.test(combinedContextText);
    return cachedHasLure;
  };

  // Respect X's official Parody / Commentary / Fan label unless the account carries phishing/DM lures
  if (author.parodyLabel && !getHasPhishingOrLure()) {
    ctx.onParodyExempted?.();
    return undefined;
  }

  // 1. Check Crowd Consensus Impersonation (`counts[uid].imp`)
  if (ctx.crowdEnabled !== false && ctx.crowdSnapshot?.counts) {
    const crowdEntry: CrowdAccountEntry | undefined =
      Object.prototype.hasOwnProperty.call(
        ctx.crowdSnapshot.counts,
        author.restId
      )
        ? ctx.crowdSnapshot.counts[author.restId]
        : undefined;
    if (
      crowdEntry?.imp &&
      crowdEntry.imp.u &&
      crowdEntry.imp.u !== author.restId
    ) {
      const isHighFollower =
        crowdEntry.p === true ||
        author.followersCount >= HIGH_FOLLOWER_PROTECT_THRESHOLD;
      const reqVotes = isHighFollower
        ? Math.max(
            HIGH_FOLLOWER_IMPERSONATION_VOTES,
            (ctx.minCrowdBlockCount ?? 3) * 3
          )
        : Math.max(MIN_IMPERSONATION_CONSENSUS_VOTES, 2);
      if (crowdEntry.imp.c >= reqVotes) {
        return {
          uid: crowdEntry.imp.u,
          screenName: crowdEntry.imp.h || `uid:${crowdEntry.imp.u}`,
          source: 'crowd_consensus',
          signal: 'crowd_consensus',
        };
      }
    }
  }

  const authorHandleRaw = author.screenName.trim();
  const authorLower =
    authorHandleRaw.length <= 80 ? authorHandleRaw.toLowerCase() : '';
  const authorNoUnderscore =
    authorLower.length > 0 ? authorLower.replace(/_/g, '') : '';
  const authorHandleWithinBound =
    authorNoUnderscore.length > 0 && authorNoUnderscore.length <= 64;
  const authorSkeleton = authorHandleWithinBound
    ? skeletonizeHandle(authorHandleRaw)
    : '';
  const authorStrippedAffix = authorHandleWithinBound
    ? stripImpersonatorAffixes(authorHandleRaw)
    : '';
  const authorNormName = normalizeDisplayNameForCompare(
    (author.name ?? '').slice(0, 200)
  );

  const checkCandidate = (
    anchor: {
      uid: string;
      screenName: string;
      name: string;
      followersCount: number;
      avatarDhash?: string;
    },
    isFocal: boolean,
    _isStaticBuiltin: boolean
  ): ImpersonatedTargetInfo | undefined => {
    if (!anchor.uid || !anchor.screenName) return undefined;
    if (author.restId === anchor.uid) return undefined;

    const anchorRaw = anchor.screenName.trim();
    const anchorLower = anchorRaw.length <= 80 ? anchorRaw.toLowerCase() : '';
    if (authorLower && anchorLower && authorLower === anchorLower) {
      return undefined;
    }

    const anchorFollowers = anchor.followersCount ?? 0;
    if (anchorFollowers < (isFocal ? 1000 : 500)) return undefined;
    if (author.followersCount >= Math.max(1000, anchorFollowers * 0.08)) {
      return undefined;
    }

    const anchorNoUnderscore = anchorLower
      ? anchorLower.replace(/_/g, '')
      : '';
    const bothHandlesBounded =
      authorHandleWithinBound &&
      anchorNoUnderscore.length >= 4 &&
      anchorNoUnderscore.length <= 64;
    const anchorSkeleton = bothHandlesBounded
      ? skeletonizeHandle(anchorRaw)
      : '';
    const anchorNormName = normalizeDisplayNameForCompare(
      (anchor.name ?? '').slice(0, 200)
    );
    const sameOrCloseName =
      anchorNormName.length >= 3 &&
      authorNormName.length >= 3 &&
      (authorNormName === anchorNormName ||
        (anchorNormName.length >= 5 &&
          authorNormName.includes(anchorNormName)));

    // Signal A: Perceptual 64-bit avatar dHash clone + name/handle similarity
    if (
      author.avatarDhash &&
      anchor.avatarDhash &&
      hammingDistance64Hex(author.avatarDhash, anchor.avatarDhash) <= 4 &&
      author.followersCount < Math.max(500, anchorFollowers * 0.02) &&
      (sameOrCloseName ||
        (bothHandlesBounded &&
          anchorSkeleton.length >= 4 &&
          editDistanceBounded2(authorSkeleton, anchorSkeleton) <= 2))
    ) {
      return {
        uid: anchor.uid,
        screenName: anchor.screenName,
        name: anchor.name,
        followersCount: anchorFollowers,
        source: 'local_radar',
        signal: 'avatar_clone',
      };
    }

    // Signal B: Exact visual confusable skeleton match (e.g. @OpenAl vs @OpenAI, @VitaIikButerin, @c0inbase, @elonrnusk)
    if (
      bothHandlesBounded &&
      anchorSkeleton.length >= 4 &&
      authorSkeleton === anchorSkeleton &&
      author.followersCount < anchorFollowers * 0.05
    ) {
      return {
        uid: anchor.uid,
        screenName: anchor.screenName,
        name: anchor.name,
        followersCount: anchorFollowers,
        source: 'local_radar',
        signal: 'handle_confusable',
      };
    }

    // Signal C: Scam affix handle clone (e.g. @MetaMask_Support, @Phantom_Help, @official_openai)
    if (
      bothHandlesBounded &&
      authorStrippedAffix !== authorNoUnderscore &&
      (authorStrippedAffix === anchorNoUnderscore ||
        skeletonizeHandle(authorStrippedAffix) === anchorSkeleton) &&
      author.followersCount < Math.max(1000, anchorFollowers * 0.02) &&
      (isFocal ||
        sameOrCloseName ||
        getHasPhishingOrLure() ||
        (author.accountAgeDays > 0 && author.accountAgeDays < 90) ||
        author.followersCount < 300)
    ) {
      return {
        uid: anchor.uid,
        screenName: anchor.screenName,
        name: anchor.name,
        followersCount: anchorFollowers,
        source: 'local_radar',
        signal: 'handle_affix',
      };
    }

    // Signal D: Handle edit distance / substring clone
    if (
      bothHandlesBounded &&
      authorNoUnderscore.length >= 4 &&
      author.followersCount < anchorFollowers * 0.05
    ) {
      const dist = editDistanceBounded2(authorNoUnderscore, anchorNoUnderscore);
      const skelDist = editDistanceBounded2(authorSkeleton, anchorSkeleton);
      const isSubstringClone =
        authorNoUnderscore.includes(anchorNoUnderscore) &&
        authorNoUnderscore.length <= anchorNoUnderscore.length + 5;

      if (isFocal) {
        if (dist <= 2 || skelDist <= 2 || isSubstringClone) {
          return {
            uid: anchor.uid,
            screenName: anchor.screenName,
            name: anchor.name,
            followersCount: anchorFollowers,
            source: 'local_radar',
            signal: 'handle_confusable',
          };
        }
      } else {
        // Outside focal thread, require slightly tighter similarity to avoid short random English word collisions
        const tightHandleHit =
          (anchorNoUnderscore.length >= 7 && (dist <= 1 || skelDist <= 1)) ||
          (anchorNoUnderscore.length >= 9 && (dist <= 2 || skelDist <= 2)) ||
          (anchorNoUnderscore.length >= 6 &&
            isSubstringClone &&
            (sameOrCloseName || getHasPhishingOrLure()));
        if (
          tightHandleHit &&
          (sameOrCloseName ||
            getHasPhishingOrLure() ||
            author.followersCount < Math.min(500, anchorFollowers * 0.005))
        ) {
          return {
            uid: anchor.uid,
            screenName: anchor.screenName,
            name: anchor.name,
            followersCount: anchorFollowers,
            source: 'local_radar',
            signal: 'handle_confusable',
          };
        }
      }
    }

    // Signal E: Exact Display Name clone + prefix or phishing lure / fresh micro-account
    if (
      anchorNormName.length >= (isFocal ? 2 : 5) &&
      authorNormName === anchorNormName &&
      author.followersCount < Math.max(500, anchorFollowers * 0.02)
    ) {
      if (
        anchorNoUnderscore.length >= 4 &&
        commonPrefixLen(authorNoUnderscore, anchorNoUnderscore) >= 4
      ) {
        return {
          uid: anchor.uid,
          screenName: anchor.screenName,
          name: anchor.name,
          followersCount: anchorFollowers,
          source: 'local_radar',
          signal: 'name_lure',
        };
      }
      if (
        getHasPhishingOrLure() ||
        (isFocal &&
          ((author.accountAgeDays > 0 && author.accountAgeDays < 30) ||
            author.followersCount < 50)) ||
        (!isFocal &&
          ctx.isReplyContext &&
          anchorFollowers >= 50_000 &&
          author.followersCount < 50 &&
          author.accountAgeDays > 0 &&
          author.accountAgeDays < 14)
      ) {
        return {
          uid: anchor.uid,
          screenName: anchor.screenName,
          name: anchor.name,
          followersCount: anchorFollowers,
          source: 'local_radar',
          signal: 'name_lure',
        };
      }
    }

    return undefined;
  };

  // 2. Focal thread author (highest contextual priority)
  if (ctx.focalAuthor?.restId && ctx.focalAuthor.screenName) {
    const focalHit = checkCandidate(
      {
        uid: ctx.focalAuthor.restId,
        screenName: ctx.focalAuthor.screenName,
        name: ctx.focalAuthor.name,
        followersCount: ctx.focalAuthor.followersCount,
      },
      true,
      false
    );
    if (focalHit) return focalHit;
  }

  // 3. Dynamic user-protected anchors (followed creators, allowlist, observed VIPs)
  if (Array.isArray(ctx.protectedAnchors) && ctx.protectedAnchors.length > 0) {
    for (let i = 0; i < ctx.protectedAnchors.length; i++) {
      const anchor = ctx.protectedAnchors[i];
      if (!anchor) continue;
      const hit = checkCandidate(anchor, false, false);
      if (hit) return hit;
    }
  }

  // 4. Built-in high-target official anchors
  for (let i = 0; i < BUILTIN_PROTECTED_ANCHORS.length; i++) {
    const anchor = BUILTIN_PROTECTED_ANCHORS[i]!;
    const hit = checkCandidate(anchor, false, true);
    if (hit) return hit;
  }

  return undefined;
}

/**
 * Updates bounded handle-change history (`restId -> HandleHistoryRecord`) when observing an author.
 * Case-only changes (`@Alice` -> `@alice`) update `current` display casing without recording a rename.
 */
export function recordHandleObservation(
  store: Record<string, HandleHistoryRecord>,
  uid: string,
  screenName: string,
  nowMs = Date.now()
): { updated: boolean; renamedFrom?: string } {
  if (!uid || !/^\d{1,25}$/.test(uid)) return { updated: false };
  const cleanHandle = screenName.trim();
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(cleanHandle)) return { updated: false };

  const existing = Object.prototype.hasOwnProperty.call(store, uid)
    ? store[uid]
    : undefined;

  if (!existing) {
    const keys = Object.keys(store);
    if (keys.length >= MAX_HANDLE_HISTORY_ENTRIES) {
      let oldestKey: string | undefined;
      let oldestTs = Infinity;
      for (const k of keys) {
        const rec = store[k];
        const ts = rec?.updatedAt ?? 0;
        if (ts < oldestTs) {
          oldestTs = ts;
          oldestKey = k;
        }
      }
      if (oldestKey) delete store[oldestKey];
    }
    store[uid] = {
      current: cleanHandle,
      previous: [],
      updatedAt: nowMs,
    };
    return { updated: true };
  }

  if (existing.current.toLowerCase() === cleanHandle.toLowerCase()) {
    if (existing.current !== cleanHandle) {
      existing.current = cleanHandle;
      existing.updatedAt = nowMs;
      return { updated: true };
    }
    return { updated: false };
  }

  const oldHandle = existing.current;
  const filteredPrev = existing.previous.filter(
    (p) =>
      p.screenName.toLowerCase() !== cleanHandle.toLowerCase() &&
      p.screenName.toLowerCase() !== oldHandle.toLowerCase()
  );
  const nextPrev = [
    { screenName: oldHandle, seenAt: existing.updatedAt || nowMs },
    ...filteredPrev,
  ].slice(0, MAX_HANDLE_HISTORY_PER_UID);

  store[uid] = {
    current: cleanHandle,
    previous: nextPrev,
    updatedAt: nowMs,
  };
  return { updated: true, renamedFrom: oldHandle };
}

/**
 * Automatically determines whether an observed author qualifies for the user's dynamic Protected Anchor index,
 * and inserts/refreshes their anchor metadata within `MAX_PROTECTED_ANCHORS`.
 */
export function maybeUpsertProtectedAnchor(
  store: Record<string, ProtectedAnchor>,
  author: ExtractedAuthor,
  isWhitelisted = false,
  nowMs = Date.now()
): boolean {
  if (!author?.restId || !/^\d{1,25}$/.test(author.restId)) return false;
  if (!author.screenName || !/^[a-zA-Z0-9_]{1,15}$/.test(author.screenName)) {
    return false;
  }

  const existing = Object.prototype.hasOwnProperty.call(store, author.restId)
    ? store[author.restId]
    : undefined;

  const isInstitutional =
    author.verifiedType === 'Business' || author.verifiedType === 'Government';
  const qualifies =
    Boolean(existing?.pinned) ||
    isWhitelisted ||
    (author.following && author.followersCount >= 200) ||
    isInstitutional ||
    author.followersCount >= HIGH_FOLLOWER_PROTECT_THRESHOLD;

  if (!qualifies) return false;

  const nextEntry: ProtectedAnchor = {
    uid: author.restId,
    screenName: author.screenName,
    name: author.name || author.screenName,
    followersCount: Math.max(
      author.followersCount ?? 0,
      existing?.followersCount ?? 0
    ),
    ...(author.avatarUrl || existing?.avatarUrl
      ? { avatarUrl: author.avatarUrl || existing?.avatarUrl }
      : {}),
    ...(author.avatarDhash || existing?.avatarDhash
      ? {
          avatarDhash:
            author.avatarUrl &&
            existing?.avatarUrl &&
            author.avatarUrl !== existing.avatarUrl &&
            !author.avatarDhash
              ? undefined
              : author.avatarDhash || existing?.avatarDhash,
        }
      : {}),
    ...(existing?.pinned ? { pinned: true } : {}),
    updatedAt: nowMs,
  };

  if (
    existing &&
    existing.screenName === nextEntry.screenName &&
    existing.name === nextEntry.name &&
    existing.followersCount === nextEntry.followersCount &&
    existing.avatarUrl === nextEntry.avatarUrl &&
    existing.avatarDhash === nextEntry.avatarDhash
  ) {
    return false;
  }

  if (!existing) {
    const keys = Object.keys(store);
    if (keys.length >= MAX_PROTECTED_ANCHORS) {
      let evictKey: string | undefined;
      let oldestTs = Infinity;
      for (const k of keys) {
        const item = store[k];
        if (item?.pinned) continue;
        const ts = item?.updatedAt ?? 0;
        if (ts < oldestTs) {
          oldestTs = ts;
          evictKey = k;
        }
      }
      if (evictKey) delete store[evictKey];
      else return false;
    }
  }

  store[author.restId] = nextEntry;
  return true;
}

/**
 * Generates deterministic X-Ray intelligence badges and summary metrics for an X account
 * with zero network calls and zero cold-start dependency.
 */
export function evaluateAuthorXRay(
  author: ExtractedAuthor,
  options: {
    locale?: SupportedLocale;
    handleHistory?: HandleHistoryRecord;
    crowdSnapshot?: CrowdBlockSnapshot | null;
    crowdEnabled?: boolean;
    minCrowdBlockCount?: number;
    protectedAnchors?: readonly ProtectedAnchor[];
    viewerUid?: string;
    whitelistUids?: FilterConfig['whitelistUids'];
  } = {}
): AuthorXRayReport {
  const locale = options.locale ?? resolveLocale('auto');
  const xm = getXRayMessages(locale);
  const badges: AuthorXRayBadge[] = [];

  const listedCount =
    typeof author.listedCount === 'number' &&
    Number.isFinite(author.listedCount) &&
    author.listedCount > 0
      ? Math.floor(author.listedCount)
      : 0;

  const verificationSummary: AuthorXRayReport['verificationSummary'] =
    author.verifiedType === 'Business'
      ? 'business'
      : author.verifiedType === 'Government'
        ? 'government'
        : author.isBlueVerified
          ? 'blue_paid'
          : 'none';

  const impersonatedTarget = detectGlobalImpersonation(author, {
    protectedAnchors: options.protectedAnchors,
    crowdSnapshot: options.crowdSnapshot,
    crowdEnabled: options.crowdEnabled,
    minCrowdBlockCount: options.minCrowdBlockCount,
    viewerUid: options.viewerUid,
    whitelistUids: options.whitelistUids,
  });

  if (impersonatedTarget) {
    badges.push({
      id: 'impersonation_risk',
      label: xm.impersonating(impersonatedTarget.screenName),
      kind: 'danger',
    });
  }

  const previousHandles = (options.handleHistory?.previous ?? [])
    .map((p) => p.screenName)
    .filter(
      (h) => h && h.toLowerCase() !== (author.screenName ?? '').toLowerCase()
    );

  if (previousHandles.length > 0) {
    badges.push({
      id: 'renamed_handle',
      label: xm.renamedFrom(previousHandles[0]!),
      kind: 'warning',
      detail: previousHandles.map((h) => `@${h}`).join(', '),
    });
  }

  if (
    author.accountAgeDays > 0 &&
    author.accountAgeDays < INLINE_NEWBIE_MAX_AGE_DAYS
  ) {
    badges.push({
      id: 'young_account',
      label: xm.youngDays(Math.max(1, Math.floor(author.accountAgeDays))),
      kind: 'warning',
    });
  } else if (author.accountAgeDays >= 365 * 5) {
    const years = (author.accountAgeDays / 365).toFixed(1).replace(/\.0$/, '');
    badges.push({
      id: 'veteran_account',
      label: xm.veteranYears(years),
      kind: 'neutral',
    });
  }

  if (listedCount >= 50) {
    badges.push({
      id: 'high_listed',
      label: xm.highListed(listedCount),
      kind: 'positive',
    });
  }

  if (verificationSummary === 'business') {
    badges.push({
      id: 'org_verified',
      label: xm.orgBusiness,
      kind: 'positive',
    });
  } else if (verificationSummary === 'government') {
    badges.push({
      id: 'org_verified',
      label: xm.orgGovernment,
      kind: 'positive',
    });
  } else if (verificationSummary === 'blue_paid') {
    badges.push({
      id: 'blue_paid',
      label: xm.bluePaid,
      kind: 'neutral',
    });
  }

  if (author.affiliatedLabel) {
    badges.push({
      id: 'affiliated_org',
      label: xm.affiliatedTo(author.affiliatedLabel),
      kind: 'positive',
    });
  }

  if (author.parodyLabel) {
    badges.push({
      id: 'parody_declared',
      label: xm.parodyDeclared(author.parodyLabel),
      kind: 'neutral',
    });
  }

  if (
    verificationSummary !== 'business' &&
    verificationSummary !== 'government' &&
    author.statusesCount >= 100 &&
    author.dailyTweetRate >= 100
  ) {
    badges.push({
      id: 'hyper_poster',
      label: xm.hyperPoster(Math.round(author.dailyTweetRate)),
      kind: 'warning',
    });
  }

  if (
    author.friendsCount >= 2000 &&
    author.followRatio >= 0.75 &&
    author.followRatio <= 1.35 &&
    listedCount < 5
  ) {
    badges.push({
      id: 'mutual_farm',
      label: xm.mutualFarm(author.friendsCount, author.followersCount),
      kind: 'warning',
    });
  }

  return {
    badges,
    previousHandles,
    ...(impersonatedTarget ? { impersonatedTarget } : {}),
    listedCount,
    verificationSummary,
  };
}

import { FREE_TEXT_URL_EXTRACT_RE, hasNonAscii } from './domain-utils';

const CJK_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const ALNUM_CHAR_RE = /[\p{L}\p{N}]/u;

export const NON_REPLY_DECORATION_CHAR_RE = /[^\p{P}\p{S}\s\uFE0E\uFE0F\u200D]/u;
export const LOW_EFFORT_REPLY_PREFIX_RE =
  /^(?:this|so\s+true|true|agreed|facts|real|nice|great\s+post|great|good\s+project|lfg|gm|gn|bullish|interesting|wow|amazing|100%|exactly|exact|well\s+said|spot\s+on|沙发|顶|好贴|好文|太强了|牛逼|支持|码住|mark|插眼|同感|确实|学到了)/i;

export const RT_TEXT_PREFIX_RE = /^\s*RT\s+@([a-zA-Z0-9_]{1,15}):\s*/i;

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

export function findFirstNonReplyDecorationIndex(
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

export function isPureEmojiOrSymbolFrom(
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

export function isLowEffortReplyFrom(
  cleanedText: string,
  knownFirstIdx?: number
): boolean {
  if (!cleanedText) return false;
  const firstIdx =
    knownFirstIdx !== undefined
      ? knownFirstIdx
      : findFirstNonReplyDecorationIndex(cleanedText, 0);
  if (firstIdx === -1) return false;
  const rest = firstIdx === 0 ? cleanedText : cleanedText.slice(firstIdx);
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

export function computeWeightedTextLengthBounded(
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

export function editDistanceAtMost2(a: string, b: string): number {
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

export function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i++;
  return i;
}

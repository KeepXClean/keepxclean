import {
  AI_SLOP_REPLY_FAST_LATENCY_SECONDS,
  AI_SLOP_REPLY_MAX_FOLLOWERS,
} from '../constants';

export interface AiSlopDetectionResult {
  matched: boolean;
  signal?: string;
}

const PROMPT_LEAK_RE =
  /(?:^|\b)(?:as an ai(?: language)? model|certainly!\s+here(?:'|’)?s\s+(?:a|an|your)\s+(?:reply|response|comment|tweet)|sure!\s+here(?:'|’)?s\s+(?:a|an|your)\s+(?:reply|response|comment|tweet)|here(?:'|’)?s\s+a\s+(?:thoughtful|engaging|concise)\s+(?:reply|response|comment)|i\s+cannot\s+fulfill\s+this\s+request)\b|(?:作为一个人工智能(?:语言)?模型|以下是(?:一条|为您生成的)(?:回复|评论)|请提供你需要我回复的推文)/i;

const EN_SYCOPHANTIC_OPENER_RE =
  /^(?:(?:this|that)\s+is\s+(?:so\s+true|spot[- ]?on|such\s+a\s+(?:great|important|crucial|valid)\s+point|absolutely\s+(?:right|true))|(?:great|brilliant|excellent|fantastic|spot[- ]?on|incredible|powerful|insightful)\s+(?:point|take|post|thread|perspective|insight|breakdown)|(?:100%|totally|completely|couldn(?:'|’)?t)\s+agree(?:\s+more)?|love\s+this\s+(?:perspective|take|post|breakdown)|well\s+said|nail(?:ed)?\s+it)[!.,:\s—–-]/i;

const ZH_SYCOPHANTIC_OPENER_RE =
  /^(?:说得太(?:好了|对|在理)|非常赞同|完全同意|深以为然|太精准了|一针见血|很有启发|确实如此|讲得太透彻了|总结得太好了)[！!，,。.\s：:—–-]/;

const LLM_CONTRAST_CLICHE_RE =
  /\b(?:it(?:'|’)?s\s+not\s+(?:just|only|merely)\s+about\b.{2,60}\bit(?:'|’)?s\s+about\b|isn(?:'|’)?t\s+just\b.{2,60}[—–-]\s*it(?:'|’)?s\b|game[- ]changer|paradigm\s+shift|delve\s+(?:deep(?:er)?\s+)?into|testament\s+to|in\s+today(?:'|’)?s\s+fast[- ]paced|ever[- ]evolving\s+landscape|unlock(?:ing)?\s+(?:new\s+|true\s+)?potential|resonates?\s+deeply)\b|(?:不仅仅?是.{2,24}更是|归根结底.{0,12}(?:在于|还是)|核心痛点在于|底层逻辑在于)/i;

const BULLET_LINE_RE =
  /(?:^|\n)[ \t]*(?:[-•▸*]|👉|✅|🔹|▪️|\d{1,2}[.)])[ \t]+\S/gu;

const TECH_EXEMPT_RE =
  /```|https?:\/\/(?:github\.com|gitlab\.com|arxiv\.org|stackoverflow\.com|developer\.mozilla\.org)\//i;

export interface AiSlopContext {
  followersCount: number;
  isBlueVerified: boolean;
  replyLatencyMs?: number;
  urls?: readonly string[];
  rawText?: string;
}

/**
 * Pure local deterministic AI-slop reply detector (<0.1ms, zero network, ReDoS-safe).
 * Requires either unmistakable prompt leakage, or low-follower Blue/fast-reply
 * combined with BOTH a sycophantic LLM opener AND structured template/cliché markers.
 */
export function detectAiSlopReply(
  cleanedText: string,
  ctx: AiSlopContext
): AiSlopDetectionResult {
  if (!cleanedText) return { matched: false };
  const sample = cleanedText.trim().slice(0, 1200);
  if (sample.length < 24) return { matched: false };
  if (
    TECH_EXEMPT_RE.test(sample) ||
    (ctx.rawText && TECH_EXEMPT_RE.test(ctx.rawText.slice(0, 1200))) ||
    ctx.urls?.some((u) => typeof u === 'string' && TECH_EXEMPT_RE.test(u))
  ) {
    return { matched: false };
  }

  if (PROMPT_LEAK_RE.test(sample)) {
    return { matched: true, signal: 'prompt_leak' };
  }

  if (sample.length < 45) return { matched: false };
  if (ctx.followersCount >= AI_SLOP_REPLY_MAX_FOLLOWERS) {
    return { matched: false };
  }

  const isFastReply =
    ctx.replyLatencyMs !== undefined &&
    ctx.replyLatencyMs >= 200 &&
    ctx.replyLatencyMs <= AI_SLOP_REPLY_FAST_LATENCY_SECONDS * 1000;

  if (!ctx.isBlueVerified && !isFastReply) {
    return { matched: false };
  }

  const hasSycophanticOpener =
    EN_SYCOPHANTIC_OPENER_RE.test(sample) ||
    ZH_SYCOPHANTIC_OPENER_RE.test(sample);
  if (!hasSycophanticOpener) {
    return { matched: false };
  }

  const hasLlmCliche = LLM_CONTRAST_CLICHE_RE.test(sample);
  const bulletMatches = sample.match(BULLET_LINE_RE);
  const hasTemplatedBullets = Boolean(bulletMatches && bulletMatches.length >= 2);
  const emDashCount = (sample.match(/—/g) ?? []).length;

  if (hasTemplatedBullets && (hasLlmCliche || emDashCount >= 1 || sample.length >= 120)) {
    return { matched: true, signal: 'opener_bullets' };
  }
  if (hasLlmCliche && (emDashCount >= 1 || isFastReply || sample.length >= 90)) {
    return { matched: true, signal: 'opener_cliche' };
  }
  if (emDashCount >= 2 && sample.length >= 90) {
    return { matched: true, signal: 'opener_emdash' };
  }

  return { matched: false };
}

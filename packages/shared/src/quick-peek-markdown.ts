import type {
  ExtractedArticle,
  ExtractedArticleBlock,
  ExtractedArticleSpan,
  ExtractedAuthor,
  ExtractedMediaItem,
  ExtractedTweet,
} from './types';

export interface QuickPeekExportInput {
  tweet: ExtractedTweet;
  author: ExtractedAuthor;
  selfThread?: ExtractedTweet[];
}

function buildExportTweetUrl(
  screenName: string | undefined,
  tweetId: string
): string {
  const safeHandle =
    screenName && /^[a-zA-Z0-9_]{1,15}$/.test(screenName) ? screenName : 'i';
  return `https://x.com/${safeHandle}/status/${tweetId}`;
}

function isSafeExportUrl(raw: string | undefined): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function lookupTcoUrl(
  tcoUrl: string,
  urlMap?: Record<string, string>
): string | undefined {
  if (!urlMap) return undefined;
  if (Object.prototype.hasOwnProperty.call(urlMap, tcoUrl)) {
    return urlMap[tcoUrl];
  }
  const httpsVariant = tcoUrl.replace(/^http:\/\//i, 'https://');
  if (Object.prototype.hasOwnProperty.call(urlMap, httpsVariant)) {
    return urlMap[httpsVariant];
  }
  return undefined;
}

function unwindTextTcoLinks(
  text: string,
  urlMap?: Record<string, string>,
  stripTrailingMediaTco = false,
  hiddenTcoUrls?: string[]
): string {
  if (!text) return '';
  let result = text;
  if (hiddenTcoUrls && hiddenTcoUrls.length > 0) {
    const hiddenSet = new Set(
      hiddenTcoUrls.map((u) => u.replace(/^http:\/\//i, 'https://'))
    );
    result = result.replace(/\s*https?:\/\/t\.co\/[a-zA-Z0-9]+/gi, (match) => {
      const bare = match.trim().replace(/^http:\/\//i, 'https://');
      return hiddenSet.has(bare) ? '' : match;
    });
  } else if (stripTrailingMediaTco) {
    // Only strip trailing t.co placeholders that are NOT real links in urlMap
    let prev: string;
    do {
      prev = result;
      result = result.replace(
        /\s*(https?:\/\/t\.co\/[a-zA-Z0-9]+)\s*$/i,
        (full, tco: string) => (lookupTcoUrl(tco, urlMap) ? full : '')
      );
    } while (result !== prev);
  }
  if (urlMap) {
    result = result.replace(/https?:\/\/t\.co\/[a-zA-Z0-9]+/gi, (match) => {
      const mapped = lookupTcoUrl(match, urlMap);
      return isSafeExportUrl(mapped) ? mapped : match;
    });
  }
  return result.trim();
}

function formatUtcIsoDate(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  } catch {
    return '';
  }
}

function escapeMarkdownLinkLabel(label: string): string {
  return label.replace(/([[\]\\])/g, '\\$1');
}

function renderSpanMarkdown(span: ExtractedArticleSpan): string {
  if (!span.text) return '';
  let out = span.text;
  if (span.code) {
    const safeTick = out.includes('`') ? '``' : '`';
    const padded = out.startsWith('`') || out.endsWith('`') ? ` ${out} ` : out;
    out = `${safeTick}${padded}${safeTick}`;
  } else {
    if (span.bold) out = `**${out}**`;
    if (span.italic) out = `*${out}*`;
    if (span.strikethrough) out = `~~${out}~~`;
  }
  if (span.href && isSafeExportUrl(span.href)) {
    return `[${escapeMarkdownLinkLabel(out)}](${span.href})`;
  }
  return out;
}

function renderBlockInlineMarkdown(block: ExtractedArticleBlock): string {
  if (block.spans && block.spans.length > 0) {
    return block.spans.map(renderSpanMarkdown).join('');
  }
  return block.text ?? '';
}

function renderBlockInlinePlain(block: ExtractedArticleBlock): string {
  if (block.spans && block.spans.length > 0) {
    return block.spans
      .map((s) =>
        s.href && isSafeExportUrl(s.href) && !s.text.includes(s.href)
          ? `${s.text} (${s.href})`
          : s.text
      )
      .join('');
  }
  return block.text ?? '';
}

export function formatArticleAsMarkdown(article: ExtractedArticle): string {
  const parts: string[] = [];
  if (article.title) {
    parts.push(`# ${article.title}`);
  }
  if (article.coverOrigUrl || article.coverImageUrl) {
    const cover = article.coverOrigUrl || article.coverImageUrl!;
    if (isSafeExportUrl(cover)) {
      const alt = escapeMarkdownLinkLabel(article.coverAlt || article.title || 'cover');
      parts.push(`![${alt}](${cover})`);
    }
  }
  if (article.blocks.length === 0) {
    if (article.previewText) parts.push(article.previewText);
    return parts.join('\n\n').trim();
  }

  let orderedCounter = 0;
  let currentListLines: string[] = [];
  const flushList = () => {
    if (currentListLines.length > 0) {
      parts.push(currentListLines.join('\n'));
      currentListLines = [];
    }
  };

  for (const block of article.blocks) {
    if (block.kind === 'ul') {
      orderedCounter = 0;
      const line = renderBlockInlineMarkdown(block).trim();
      if (line) currentListLines.push(`- ${line}`);
      continue;
    }
    if (block.kind === 'ol') {
      orderedCounter += 1;
      const line = renderBlockInlineMarkdown(block).trim();
      if (line) currentListLines.push(`${orderedCounter}. ${line}`);
      continue;
    }
    flushList();
    orderedCounter = 0;

    if (block.kind === 'divider') {
      parts.push('---');
      continue;
    }
    if (block.kind === 'media' && block.media) {
      const mediaUrl = block.media.origUrl || block.media.url;
      if (isSafeExportUrl(mediaUrl)) {
        const alt = escapeMarkdownLinkLabel(block.media.alt || 'image');
        parts.push(`![${alt}](${mediaUrl})`);
      }
      continue;
    }
    if (block.kind === 'code') {
      const lang = (block.language ?? '').replace(/[^a-zA-Z0-9_+-]/g, '');
      const codeText = block.text ?? '';
      const fence = codeText.includes('```') ? '~~~~' : '```';
      parts.push(`${fence}${lang}\n${codeText}\n${fence}`);
      continue;
    }

    const body = renderBlockInlineMarkdown(block).trim();
    if (!body) continue;
    if (block.kind === 'h1') {
      parts.push(`## ${body}`);
    } else if (block.kind === 'h2') {
      parts.push(`### ${body}`);
    } else if (block.kind === 'h3') {
      parts.push(`#### ${body}`);
    } else if (block.kind === 'blockquote') {
      parts.push(
        body
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      );
    } else {
      parts.push(body);
    }
  }
  flushList();

  return parts.join('\n\n').trim();
}

export function formatArticleAsPlainText(article: ExtractedArticle): string {
  const parts: string[] = [];
  if (article.title) parts.push(article.title);
  if (article.blocks.length === 0) {
    if (article.previewText) parts.push(article.previewText);
    return parts.join('\n\n').trim();
  }
  let olCount = 0;
  for (const block of article.blocks) {
    if (block.kind === 'divider') {
      olCount = 0;
      parts.push('---');
      continue;
    }
    if (block.kind === 'media' && block.media) {
      olCount = 0;
      const u = block.media.origUrl || block.media.url;
      if (isSafeExportUrl(u)) parts.push(`[Media] ${u}`);
      continue;
    }
    const line = renderBlockInlinePlain(block).trim();
    if (!line) continue;
    if (block.kind === 'ul') {
      olCount = 0;
      parts.push(`• ${line}`);
    } else if (block.kind === 'ol') {
      olCount += 1;
      parts.push(`${olCount}. ${line}`);
    } else if (block.kind === 'blockquote') {
      olCount = 0;
      parts.push(`> ${line}`);
    } else {
      olCount = 0;
      parts.push(line);
    }
  }
  return parts.join('\n\n').trim();
}

function formatMediaLinesMarkdown(items: ExtractedMediaItem[] | undefined): string[] {
  if (!items || items.length === 0) return [];
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of items) {
    const primary = item.origUrl || item.url;
    if (!isSafeExportUrl(primary) || seen.has(primary)) continue;
    seen.add(primary);
    if (item.type === 'photo') {
      const alt = escapeMarkdownLinkLabel(item.alt || 'image');
      lines.push(`![${alt}](${primary})`);
    } else {
      const vidUrl = isSafeExportUrl(item.videoUrl) ? item.videoUrl : primary;
      lines.push(`[${item.type === 'animated_gif' ? 'GIF' : 'Video'}](${vidUrl})`);
    }
  }
  return lines;
}

export function formatQuickPeekAsMarkdown({
  tweet,
  author,
  selfThread = [],
}: QuickPeekExportInput): string {
  const isPureRetweet = tweet.retweetedText !== undefined;
  const effectiveAuthor =
    isPureRetweet && tweet.retweetedAuthor ? tweet.retweetedAuthor : author;
  const effectiveTweetId =
    isPureRetweet && tweet.retweetedTweetId
      ? tweet.retweetedTweetId
      : tweet.tweetId;
  const effectiveCreatedAt =
    isPureRetweet && tweet.retweetedCreatedAtMs
      ? tweet.retweetedCreatedAtMs
      : tweet.createdAtMs;
  const rawMainText = isPureRetweet ? (tweet.retweetedText ?? '') : tweet.text;

  const tweetUrl = buildExportTweetUrl(
    effectiveAuthor.screenName,
    effectiveTweetId
  );
  const displayName = effectiveAuthor.name?.trim()
    ? `${effectiveAuthor.name.trim()} (@${effectiveAuthor.screenName})`
    : `@${effectiveAuthor.screenName}`;
  const dateStr = formatUtcIsoDate(effectiveCreatedAt);

  const sections: string[] = [];
  const headerMeta = dateStr
    ? `**${displayName}** · ${dateStr} · [Original Post](${tweetUrl})`
    : `**${displayName}** · [Original Post](${tweetUrl})`;
  sections.push(headerMeta);

  if (tweet.article && (tweet.article.blocks.length > 0 || tweet.article.title)) {
    sections.push(formatArticleAsMarkdown(tweet.article));
  } else {
    const mainBody = unwindTextTcoLinks(
      rawMainText,
      tweet.urlMap,
      Boolean(tweet.mediaItems?.length || tweet.quotedText || tweet.articleTitle),
      tweet.hiddenTcoUrls
    );
    if (mainBody) sections.push(mainBody);
    if (tweet.articleTitle) {
      sections.push(
        `### ${tweet.articleTitle}${tweet.articlePreview ? `\n\n${tweet.articlePreview}` : ''}`
      );
    }
    const mediaLines = formatMediaLinesMarkdown(tweet.mediaItems);
    if (mediaLines.length > 0) sections.push(mediaLines.join('\n'));
  }

  if (tweet.quotedText || tweet.quotedCardText) {
    const qHandle = tweet.quotedAuthor?.screenName
      ? `@${tweet.quotedAuthor.screenName}`
      : 'Quoted Post';
    const qUrl = tweet.quotedTweetId
      ? buildExportTweetUrl(tweet.quotedAuthor?.screenName, tweet.quotedTweetId)
      : '';
    const qText = unwindTextTcoLinks(
      tweet.quotedText ?? tweet.quotedCardText ?? '',
      tweet.urlMap,
      Boolean(tweet.quotedMediaItems?.length),
      tweet.hiddenTcoUrls
    );
    const quoteHeader = qUrl ? `> **${qHandle}** ([source](${qUrl}))` : `> **${qHandle}**`;
    const quotedLines = qText
      ? qText
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      : '';
    sections.push(quotedLines ? `${quoteHeader}\n>\n${quotedLines}` : quoteHeader);
  }

  for (let i = 0; i < selfThread.length; i++) {
    const st = selfThread[i]!;
    const stBody = unwindTextTcoLinks(
      st.text,
      st.urlMap,
      Boolean(st.mediaItems?.length),
      st.hiddenTcoUrls
    );
    const stMedia = formatMediaLinesMarkdown(st.mediaItems);
    const chunk = [stBody, ...stMedia].filter(Boolean).join('\n\n');
    if (chunk) {
      sections.push(`---\n\n${chunk}`);
    }
  }

  return sections.filter(Boolean).join('\n\n').trim();
}

export function formatQuickPeekAsPlainText({
  tweet,
  author,
  selfThread = [],
}: QuickPeekExportInput): string {
  const isPureRetweet = tweet.retweetedText !== undefined;
  const effectiveAuthor =
    isPureRetweet && tweet.retweetedAuthor ? tweet.retweetedAuthor : author;
  const effectiveTweetId =
    isPureRetweet && tweet.retweetedTweetId
      ? tweet.retweetedTweetId
      : tweet.tweetId;
  const rawMainText = isPureRetweet ? (tweet.retweetedText ?? '') : tweet.text;
  const tweetUrl = buildExportTweetUrl(
    effectiveAuthor.screenName,
    effectiveTweetId
  );

  const parts: string[] = [];
  if (tweet.article && (tweet.article.blocks.length > 0 || tweet.article.title)) {
    parts.push(formatArticleAsPlainText(tweet.article));
  } else {
    const mainBody = unwindTextTcoLinks(
      rawMainText,
      tweet.urlMap,
      Boolean(tweet.mediaItems?.length || tweet.quotedText || tweet.articleTitle),
      tweet.hiddenTcoUrls
    );
    if (mainBody) parts.push(mainBody);
  }

  for (const st of selfThread) {
    const stBody = unwindTextTcoLinks(
      st.text,
      st.urlMap,
      Boolean(st.mediaItems?.length),
      st.hiddenTcoUrls
    );
    if (stBody) parts.push(stBody);
  }

  return `@${effectiveAuthor.screenName}:\n\n${parts.join('\n\n---\n\n')}\n\n${tweetUrl}`;
}

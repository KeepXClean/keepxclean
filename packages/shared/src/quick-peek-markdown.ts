import type {
  ExtractedArticle,
  ExtractedArticleBlock,
  ExtractedArticleSpan,
  ExtractedAuthor,
  ExtractedCommunityNote,
  ExtractedLinkCard,
  ExtractedMediaItem,
  ExtractedPoll,
  ExtractedTweet,
  TopSignalEntry,
} from './types';
import { stripXTrackingParams } from './graphql-parser';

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
  const trimmedId = String(tweetId ?? '').trim();
  const safeId = /^[a-zA-Z0-9_-]{1,64}$/.test(trimmedId)
    ? trimmedId
    : encodeURIComponent(trimmedId || '0');
  return `https://x.com/${safeHandle}/status/${safeId}`;
}

function escapeMarkdownLinkUrl(raw: string): string {
  return raw
    .trim()
    .replace(/[\r\n\t ]+/g, '')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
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

function formatCommunityNoteMarkdown(
  note: ExtractedCommunityNote | undefined,
  prefix = ''
): string {
  if (!note?.text?.trim()) return '';
  const heading =
    note.shortTitle?.replace(/[\r\n]+/g, ' ').trim() || 'Community Note';
  const lines: string[] = [`${prefix}> [!NOTE] ${heading}`];
  for (const l of note.text.trim().split(/\r?\n/)) {
    lines.push(`${prefix}> ${l}`);
  }
  if (note.urls && note.urls.length > 0) {
    const safeLinks = note.urls
      .filter((u) => isSafeExportUrl(u.url))
      .map(
        (u) =>
          `[${escapeMarkdownLinkLabel((u.label || u.url).replace(/[\r\n]+/g, ' ').trim())}](${escapeMarkdownLinkUrl(u.url)})`
      );
    if (safeLinks.length > 0) {
      lines.push(`${prefix}>`);
      lines.push(`${prefix}> Sources: ${safeLinks.join(' · ')}`);
    }
  }
  return lines.join('\n');
}

function formatPollMarkdown(
  poll: ExtractedPoll | undefined,
  prefix = ''
): string {
  if (!poll || poll.choices.length < 2) return '';
  const maxPct = Math.max(...poll.choices.map((c) => c.pct));
  const lines: string[] = [];
  for (const c of poll.choices) {
    const isLeader = poll.totalVotes > 0 && c.pct === maxPct;
    const label = isLeader ? `**${c.label}**` : c.label;
    lines.push(`${prefix}- ${label} — ${c.pct}% (${c.count.toLocaleString('en-US')})`);
  }
  const footer = poll.isFinal
    ? `${poll.totalVotes.toLocaleString('en-US')} votes · Final results`
    : `${poll.totalVotes.toLocaleString('en-US')} votes`;
  lines.push(`${prefix}*${footer}*`);
  return lines.join('\n');
}

function formatLinkCardMarkdown(
  card: ExtractedLinkCard | undefined,
  prefix = ''
): string {
  if (!card || !isSafeExportUrl(card.url)) return '';
  const cleanUrl = stripXTrackingParams(card.url);
  const title = escapeMarkdownLinkLabel(
    (card.title || card.domain || cleanUrl).replace(/[\r\n]+/g, ' ').trim()
  );
  const safeDomain = card.domain.replace(/[\r\n]+/g, ' ').trim();
  const head = `${prefix}> **[${title}](${escapeMarkdownLinkUrl(cleanUrl)})** (${safeDomain})`;
  if (!card.description) return head;
  return `${head}\n${prefix}> ${card.description.replace(/\s+/g, ' ').trim()}`;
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
      Boolean(
        tweet.mediaItems?.length ||
          tweet.quotedText ||
          tweet.articleTitle ||
          tweet.linkCard
      ),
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

  const pollMd = formatPollMarkdown(tweet.poll);
  if (pollMd) sections.push(pollMd);

  const linkCardMd = formatLinkCardMarkdown(tweet.linkCard);
  if (linkCardMd) sections.push(linkCardMd);

  const noteMd = formatCommunityNoteMarkdown(tweet.communityNote);
  if (noteMd) sections.push(noteMd);

  if (
    tweet.quotedText ||
    tweet.quotedCardText ||
    tweet.quotedPoll ||
    tweet.quotedLinkCard ||
    tweet.quotedCommunityNote
  ) {
    const qHandle = tweet.quotedAuthor?.screenName
      ? `@${tweet.quotedAuthor.screenName}`
      : 'Quoted Post';
    const qUrl = tweet.quotedTweetId
      ? buildExportTweetUrl(tweet.quotedAuthor?.screenName, tweet.quotedTweetId)
      : '';
    const qText = unwindTextTcoLinks(
      tweet.quotedText ?? tweet.quotedCardText ?? '',
      tweet.urlMap,
      Boolean(tweet.quotedMediaItems?.length || tweet.quotedLinkCard),
      tweet.hiddenTcoUrls
    );
    const quoteHeader = qUrl ? `> **${qHandle}** ([source](${qUrl}))` : `> **${qHandle}**`;
    const quotedParts: string[] = [quoteHeader];
    if (qText) {
      quotedParts.push(
        qText
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      );
    }
    const qPollMd = formatPollMarkdown(tweet.quotedPoll, '> ');
    if (qPollMd) quotedParts.push(qPollMd);
    const qCardMd = formatLinkCardMarkdown(tweet.quotedLinkCard, '> ');
    if (qCardMd) quotedParts.push(qCardMd);
    const qNoteMd = formatCommunityNoteMarkdown(tweet.quotedCommunityNote, '> ');
    if (qNoteMd) quotedParts.push(qNoteMd);
    sections.push(quotedParts.join('\n>\n'));
  }

  for (let i = 0; i < selfThread.length; i++) {
    const st = selfThread[i]!;
    const stBody = unwindTextTcoLinks(
      st.text,
      st.urlMap,
      Boolean(st.mediaItems?.length || st.linkCard),
      st.hiddenTcoUrls
    );
    const stMedia = formatMediaLinesMarkdown(st.mediaItems);
    const stPoll = formatPollMarkdown(st.poll);
    const stCard = formatLinkCardMarkdown(st.linkCard);
    const stNote = formatCommunityNoteMarkdown(st.communityNote);
    const chunk = [stBody, ...stMedia, stPoll, stCard, stNote]
      .filter(Boolean)
      .join('\n\n');
    if (chunk) {
      sections.push(`---\n\n${chunk}`);
    }
  }

  return sections
    .filter(Boolean)
    .join('\n\n')
    .replace(/\r\n?|\u0085|\u2028|\u2029/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
}

function escapeYamlDoubleQuoted(raw: string): string {
  return raw
    .replace(/[\r\n\u0085\u2028\u2029]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .trim();
}

export function buildQuickPeekMarkdownFilename(
  tweet: ExtractedTweet,
  author: ExtractedAuthor
): string {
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
  let datePrefix = '';
  if (effectiveCreatedAt && Number.isFinite(effectiveCreatedAt)) {
    try {
      datePrefix = new Date(effectiveCreatedAt).toISOString().slice(0, 10);
    } catch {
      datePrefix = '';
    }
  }
  if (!datePrefix) {
    datePrefix = new Date().toISOString().slice(0, 10);
  }
  const safeHandle = (effectiveAuthor.screenName || 'x_post')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 32) || 'x_post';
  const safeId = (effectiveTweetId || 'post')
    .replace(/[^0-9a-zA-Z_-]/g, '')
    .slice(0, 32) || 'post';
  return `${datePrefix}-${safeHandle}-${safeId}.md`;
}

export function formatQuickPeekAsMarkdownFile(
  input: QuickPeekExportInput
): string {
  const { tweet, author } = input;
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
  const tweetUrl = buildExportTweetUrl(
    effectiveAuthor.screenName,
    effectiveTweetId
  );
  const rawTitle =
    tweet.article?.title ||
    tweet.articleTitle ||
    (isPureRetweet ? tweet.retweetedText : tweet.text) ||
    `Post by @${effectiveAuthor.screenName}`;
  const cleanTitle = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 100);
  const dateStr = formatUtcIsoDate(effectiveCreatedAt);
  const views = isPureRetweet
    ? Math.max(tweet.retweetedViewCount ?? 0, tweet.viewCount ?? 0)
    : (tweet.viewCount ?? 0);
  const likes = isPureRetweet
    ? Math.max(tweet.retweetedFavoriteCount ?? 0, tweet.favoriteCount ?? 0)
    : (tweet.favoriteCount ?? 0);
  const bookmarks = isPureRetweet
    ? Math.max(tweet.retweetedBookmarkCount ?? 0, tweet.bookmarkCount ?? 0)
    : (tweet.bookmarkCount ?? 0);

  const safeInt = (n: number): number =>
    Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;

  const frontmatter: string[] = [
    '---',
    `title: "${escapeYamlDoubleQuoted(cleanTitle)}"`,
    `author: "${escapeYamlDoubleQuoted(effectiveAuthor.name || effectiveAuthor.screenName)}"`,
    `handle: "@${escapeYamlDoubleQuoted(effectiveAuthor.screenName)}"`,
    `url: "${escapeYamlDoubleQuoted(tweetUrl)}"`,
    ...(dateStr ? [`published: "${dateStr}"`] : []),
    `views: ${safeInt(views)}`,
    `likes: ${safeInt(likes)}`,
    `bookmarks: ${safeInt(bookmarks)}`,
    'source: "x.com"',
    'clipped_with: "KeepXClean"',
    '---',
  ];

  const body = formatQuickPeekAsMarkdown(input);
  return `${frontmatter.join('\n')}\n\n${body}\n`;
}

export function formatTopSignalsDigestMarkdown(
  entries: readonly TopSignalEntry[],
  options: { title?: string; generatedAtMs?: number } = {}
): string {
  const nowIso = formatUtcIsoDate(options.generatedAtMs ?? Date.now());
  const title =
    options.title?.replace(/[\r\n]+/g, ' ').trim() ||
    'KeepXClean Top Signals Digest';
  const lines: string[] = [
    `# ${title}`,
    '',
    `> Generated ${nowIso} · ${entries.length} ${entries.length === 1 ? 'post' : 'posts'}`,
    '',
  ];
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i]!;
    const url = buildExportTweetUrl(item.authorScreenName, item.tweetId);
    const badges: string[] = [];
    if (item.pinned) badges.push('📌 Pinned');
    if (item.isEarlyBreakout) badges.push('🚀 Rising Hit');
    if (item.isBookmarkGem) badges.push('💎 High-Save');
    if (item.isLowReplyViral) badges.push('🎯 Low-Reply Viral');
    const pub = formatUtcIsoDate(item.publishedAtMs);
    const safeAuthorName = (item.authorName || item.authorScreenName)
      .replace(/[\r\n]+/g, ' ')
      .trim();
    const safeHandle = item.authorScreenName.replace(/[\r\n]+/g, '').trim();
    lines.push(`## ${i + 1}. ${safeAuthorName} (@${safeHandle})`);
    lines.push(
      `${badges.join(' · ')}${badges.length ? ' · ' : ''}${pub ? `${pub} · ` : ''}[Original Post](${escapeMarkdownLinkUrl(url)})`
    );
    lines.push('');
    if (item.textSnippet) {
      lines.push(item.textSnippet);
      lines.push('');
    }
    const stats = [
      `Views: ${item.viewCount.toLocaleString('en-US')}`,
      `Likes: ${item.favoriteCount.toLocaleString('en-US')}`,
      `Bookmarks: ${item.bookmarkCount.toLocaleString('en-US')}`,
      ...(item.primaryDomain ? [`Link: \`${item.primaryDomain}\``] : []),
    ];
    lines.push(`*${stats.join(' · ')}*`);
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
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
      Boolean(
        tweet.mediaItems?.length ||
          tweet.quotedText ||
          tweet.articleTitle ||
          tweet.linkCard
      ),
      tweet.hiddenTcoUrls
    );
    if (mainBody) parts.push(mainBody);
  }

  if (tweet.poll && tweet.poll.choices.length >= 2) {
    const pollLines = tweet.poll.choices.map(
      (c) => `- ${c.label}: ${c.pct}% (${c.count})`
    );
    parts.push(`Poll (${tweet.poll.totalVotes} votes):\n${pollLines.join('\n')}`);
  }
  if (tweet.linkCard && isSafeExportUrl(tweet.linkCard.url)) {
    parts.push(
      `${tweet.linkCard.title} (${tweet.linkCard.domain}) — ${stripXTrackingParams(tweet.linkCard.url)}`
    );
  }
  if (tweet.communityNote?.text) {
    parts.push(`[Community Note] ${tweet.communityNote.text}`);
  }

  for (const st of selfThread) {
    const stBody = unwindTextTcoLinks(
      st.text,
      st.urlMap,
      Boolean(st.mediaItems?.length || st.linkCard),
      st.hiddenTcoUrls
    );
    if (stBody) parts.push(stBody);
  }

  return `@${effectiveAuthor.screenName}:\n\n${parts.join('\n\n---\n\n')}\n\n${tweetUrl}`;
}

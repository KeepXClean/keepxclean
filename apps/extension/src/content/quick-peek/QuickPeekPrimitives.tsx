import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  formatReadableUrlLabel,
  hasNonEmptyTextSelection,
  isSafeHttpsAvatarUrl,
  lookupTcoInMap,
  parseVideoTimestampToSeconds,
  splitBalancedTrailingPunctuation,
  toCrispAvatarUrl,
} from './utils';

export function UserAvatar({
  author,
  cachedSrc,
  size = 36,
  className = '',
}: {
  author?: { name?: string; screenName?: string; avatarUrl?: string };
  cachedSrc?: string;
  size?: number;
  className?: string;
}) {
  const safeCached = isSafeHttpsAvatarUrl(cachedSrc) ? cachedSrc.trim() : '';
  const safeRaw = isSafeHttpsAvatarUrl(author?.avatarUrl)
    ? author!.avatarUrl!.trim()
    : safeCached;
  const crispUrl = safeRaw ? toCrispAvatarUrl(safeRaw) : '';
  const [upgradedReady, setUpgradedReady] = useState(false);
  const [stage, setStage] = useState<'crisp' | 'raw' | 'fallback'>('crisp');

  useEffect(() => {
    setUpgradedReady(false);
    if (
      !safeCached ||
      !crispUrl ||
      safeCached === crispUrl ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }
    let cancelled = false;
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = crispUrl;
    const done = () => {
      if (!cancelled) setUpgradedReady(true);
    };
    if (typeof pre.decode === 'function') {
      pre.decode().then(done).catch(() => undefined);
    } else {
      pre.onload = done;
    }
    return () => {
      cancelled = true;
    };
  }, [safeCached, crispUrl]);

  const primarySrc = safeCached && !upgradedReady ? safeCached : crispUrl;
  const src =
    stage === 'crisp' ? primarySrc : stage === 'raw' ? safeRaw : '';

  const initial = (author?.name || author?.screenName || 'X')
    .replace(/^@/, '')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  const dimStyle = {
    width: `${size}px`,
    height: `${size}px`,
    fontSize: `${Math.max(10, Math.round(size * 0.38))}px`,
  } as const;

  if (!src) {
    return (
      <div
        className={`kxc-qp-avatar fallback ${className}`.trim()}
        style={dimStyle}
        aria-hidden="true"
      >
        {initial || 'X'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt=""
      loading={safeCached ? 'eager' : 'lazy'}
      className={`kxc-qp-avatar ${className}`.trim()}
      style={dimStyle}
      onError={() => {
        if (stage === 'crisp' && safeRaw && safeRaw !== primarySrc) {
          setStage('raw');
        } else {
          setStage('fallback');
        }
      }}
    />
  );
}

const RICH_ENTITY_TOKEN_RE =
  /(https?:\/\/t\.co\/[A-Za-z0-9]+|https?:\/\/[^\s<>"'，。！？；：、（）【】《》「」『』“”‘’]+|@[a-zA-Z0-9_]{1,15}\b|#[\p{L}\p{N}_]+|\$[A-Za-z]{2,10}\b|\b(?:\d{1,2}:)?[0-5]?\d:[0-5]\d\b)/gu;

export function RichTweetText({
  text,
  urlMap,
  hiddenTcoUrls,
  fallbackUrls,
  onOpenUrl,
  onSeekVideoTimestamp,
  maxVideoDurationSec,
}: {
  text: string;
  urlMap?: Record<string, string>;
  hiddenTcoUrls?: string[];
  fallbackUrls?: string[];
  onOpenUrl: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void;
  onSeekVideoTimestamp?: (seconds: number) => void;
  maxVideoDurationSec?: number;
}) {
  if (!text) return null;
  const nonTcoFallbacks = (fallbackUrls ?? []).filter(
    (u) => /^https?:\/\//i.test(u) && !/^https?:\/\/t\.co\//i.test(u)
  );
  const hiddenTcoSet = new Set(
    (hiddenTcoUrls ?? []).map((u) => u.replace(/^http:\/\//i, 'https://'))
  );
  let fallbackCursor = 0;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let keySeq = 0;

  const handleEntityClick = (
    e: ReactMouseEvent<HTMLAnchorElement>,
    url: string
  ) => {
    e.stopPropagation();
    if (hasNonEmptyTextSelection(e.currentTarget)) {
      e.preventDefault();
      return;
    }
    onOpenUrl(url, e);
  };

  for (const match of text.matchAll(RICH_ENTITY_TOKEN_RE)) {
    const rawToken = match[0];
    const startIdx = match.index ?? 0;
    const prevChar = startIdx > 0 ? text[startIdx - 1]! : '';

    // Require word/whitespace/punctuation boundary before @ / # / $ so emails or identifiers stay plain text
    if (
      (rawToken.startsWith('@') ||
        rawToken.startsWith('#') ||
        rawToken.startsWith('$')) &&
      prevChar &&
      /[\p{L}\p{N}_/]/u.test(prevChar)
    ) {
      continue;
    }

    if (startIdx > lastIndex) {
      nodes.push(text.slice(lastIndex, startIdx));
    }

    if (/^https?:\/\//i.test(rawToken)) {
      const { cleanUrl: cleanRawUrl, trailing } =
        splitBalancedTrailingPunctuation(rawToken);
      const normalizedTco = cleanRawUrl.replace(/^http:\/\//i, 'https://');
      if (hiddenTcoSet.has(normalizedTco)) {
        if (trailing) {
          nodes.push(trailing);
        }
        lastIndex = startIdx + rawToken.length;
        continue;
      }

      let targetUrl = cleanRawUrl;
      if (/^https?:\/\/t\.co\/[a-zA-Z0-9]+$/i.test(cleanRawUrl)) {
        const mapped =
          lookupTcoInMap(cleanRawUrl, urlMap) ??
          nonTcoFallbacks[fallbackCursor++];
        if (mapped && /^https?:\/\//i.test(mapped)) {
          targetUrl = mapped;
        }
      }

      const label = formatReadableUrlLabel(targetUrl);
      nodes.push(
        <a
          key={`ent-${keySeq++}`}
          href={targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-entity-link"
          data-kxc-qp-entity="url"
          title={targetUrl}
          onClick={(e) => handleEntityClick(e, targetUrl)}
        >
          {label} ↗
        </a>
      );
      if (trailing) {
        nodes.push(trailing);
      }
    } else if (rawToken.startsWith('@')) {
      const handle = rawToken.slice(1);
      const profileUrl = `https://x.com/${handle}`;
      nodes.push(
        <a
          key={`ent-${keySeq++}`}
          href={profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-entity-link"
          data-kxc-qp-entity="mention"
          onClick={(e) => handleEntityClick(e, profileUrl)}
        >
          {rawToken}
        </a>
      );
    } else if (rawToken.startsWith('#')) {
      const hashtagUrl = `https://x.com/hashtag/${encodeURIComponent(rawToken.slice(1))}`;
      nodes.push(
        <a
          key={`ent-${keySeq++}`}
          href={hashtagUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-entity-link"
          data-kxc-qp-entity="hashtag"
          onClick={(e) => handleEntityClick(e, hashtagUrl)}
        >
          {rawToken}
        </a>
      );
    } else if (rawToken.startsWith('$')) {
      const searchUrl = `https://x.com/search?q=${encodeURIComponent(rawToken)}`;
      nodes.push(
        <a
          key={`ent-${keySeq++}`}
          href={searchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-entity-link"
          data-kxc-qp-entity="cashtag"
          onClick={(e) => handleEntityClick(e, searchUrl)}
        >
          {rawToken}
        </a>
      );
    } else {
      // Video timestamp candidate (e.g. 01:23 or 1:05:30)
      const nextChar = text[startIdx + rawToken.length] ?? '';
      const sec =
        onSeekVideoTimestamp &&
        !(prevChar && /[\d.:/-]/.test(prevChar)) &&
        !(nextChar && /[\d.:/]/.test(nextChar))
          ? parseVideoTimestampToSeconds(rawToken, maxVideoDurationSec)
          : null;
      if (sec !== null && onSeekVideoTimestamp) {
        nodes.push(
          <button
            key={`ts-${keySeq++}`}
            type="button"
            className="kxc-qp-timestamp-chip"
            data-kxc-qp-timestamp-sec={String(sec)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSeekVideoTimestamp(sec);
            }}
          >
            ▶ {rawToken}
          </button>
        );
      } else {
        nodes.push(rawToken);
      }
    }

    lastIndex = startIdx + rawToken.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes.length > 0 ? nodes : text}</>;
}

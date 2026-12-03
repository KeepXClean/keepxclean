import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  Link2,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Pause,
  Pin,
  Play,
  PowerOff,
  ShieldAlert,
  Sparkles,
  Tag,
  UserRoundCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  inferObjectiveBlockTag,
  TIMED_MUTE_DURATIONS_MS,
  toTopSignalEntry,
  type AuthorXRayReport,
  type ExtractedAuthor,
  type ExtractedMediaItem,
  type ExtractedTweet,
  type InterceptionDecision,
  type MatchedTarget,
  type PostXRayReport,
  type QuickPeekConfig,
  type QuickPeekReplyLoadMode,
  type QuickPeekThreadResult,
} from '@keepxclean/shared';
import {
  formatCount,
  useI18n,
  usePostXRayUiI18n,
  useQuickPeekUiI18n,
} from '../i18n';
import { command } from '../services/client';
import { UID } from '../services/validation';
import { mutate, useApp } from '../state/store';
import { Button, perform, Pill } from '../ui/components';
import {
  resolveEffectiveAccountNote,
  type QuickTagRequest,
} from './QuickTagPopover';
import {
  extractTwimgMediaId,
  type QuickPeekPhotoCacheEntry,
  type QuickPeekVideoHandoff,
} from './dom-controller';
import {
  QuickPeekMediaLightbox,
  type LightboxPhotoSlide,
  type QuickPeekLightboxState,
} from './QuickPeekLightbox';

export interface QuickPeekRequest {
  openSeq: number;
  cursorX: number;
  cursorY: number;
  tweet: ExtractedTweet;
  author: ExtractedAuthor;
  decision?: InterceptionDecision;
  xray?: AuthorXRayReport;
  postXRay: PostXRayReport;
  isSelf: boolean;
  isCollapsedBar: boolean;
  cachedAvatarUrl?: string;
  photoCache?: QuickPeekPhotoCacheEntry[];
  quotedPhotoCache?: QuickPeekPhotoCacheEntry[];
  videoHandoff?: QuickPeekVideoHandoff;
  videoHandoffs?: QuickPeekVideoHandoff[];
  quotedVideoHandoff?: QuickPeekVideoHandoff;
  quotedVideoHandoffs?: QuickPeekVideoHandoff[];
  savedScrollTop?: number;
}

function isSafeHttpsAvatarUrl(raw: string | undefined): raw is string {
  if (!raw || typeof raw !== 'string' || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function hasNonEmptyTextSelection(contextNode?: Node | null): boolean {
  if (typeof window === 'undefined') return false;

  const root = contextNode?.getRootNode?.();
  if (
    root &&
    typeof ShadowRoot !== 'undefined' &&
    root instanceof ShadowRoot
  ) {
    const srSel = (
      root as ShadowRoot & { getSelection?: () => Selection | null }
    ).getSelection?.();
    if (srSel && !srSel.isCollapsed && srSel.toString().trim().length > 0) {
      return true;
    }
  }

  // In Chromium Shadow DOM, window.getSelection().isCollapsed is true (clamped to shadow host)
  // even when window.getSelection().toString() contains the selected shadow text!
  const winSel =
    typeof window.getSelection === 'function' ? window.getSelection() : null;
  if (!winSel) return false;
  if (winSel.toString().trim().length > 0) {
    return true;
  }

  if (
    root &&
    typeof ShadowRoot !== 'undefined' &&
    root instanceof ShadowRoot &&
    typeof (
      winSel as Selection & {
        getComposedRanges?: (opts: {
          shadowRoots: ShadowRoot[];
        }) => StaticRange[];
      }
    ).getComposedRanges === 'function'
  ) {
    try {
      const ranges = (
        winSel as Selection & {
          getComposedRanges: (opts: {
            shadowRoots: ShadowRoot[];
          }) => StaticRange[];
        }
      ).getComposedRanges({ shadowRoots: [root] });
      if (ranges.some((r) => !r.collapsed)) {
        return true;
      }
    } catch {
      // Ignore signature mismatch
    }
  }

  return false;
}

function toCrispAvatarUrl(raw: string): string {
  if (raw.includes('pbs.twimg.com/profile_images/')) {
    return raw.replace(/_normal(\.[a-zA-Z0-9]+(?:\?.*)?)$/, '_bigger$1');
  }
  return raw;
}

function UserAvatar({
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

  const primarySrc =
    safeCached && !upgradedReady ? safeCached : crispUrl;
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

function formatAgeShort(ageMinutes: number, locale: string): string {
  const isCjk =
    locale.startsWith('zh') || locale === 'ja' || locale === 'ko';
  if (!Number.isFinite(ageMinutes) || ageMinutes < 1) {
    return isCjk ? '1分钟' : '1m';
  }
  if (ageMinutes < 60) {
    const m = Math.round(ageMinutes);
    return isCjk ? `${m}分钟` : `${m}m`;
  }
  const hours = ageMinutes / 60;
  if (hours < 24) {
    const h = Math.round(hours * 10) / 10;
    const hStr =
      h >= 10 ? String(Math.round(h)) : String(h).replace(/\.0$/, '');
    return isCjk ? `${hStr}小时` : `${hStr}h`;
  }
  const days = Math.round(hours / 24);
  if (days < 365) {
    return isCjk ? `${days}天` : `${days}d`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return isCjk ? `${years}年` : `${years}y`;
}

function formatTimestampAge(
  createdAtMs: number | undefined,
  locale: string
): string {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) return '';
  const ageMin = Math.max(0.5, (Date.now() - createdAtMs) / 60_000);
  return formatAgeShort(ageMin, locale);
}

function stripTrailingTcoNoise(
  rawText: string,
  hasRichAttachment: boolean
): string {
  if (!rawText) return '';
  const cleaned = hasRichAttachment
    ? rawText.replace(/(?:\s*https?:\/\/t\.co\/[a-zA-Z0-9]+)+\s*$/i, '')
    : rawText;
  return cleaned.trim() || rawText.trim();
}

export function buildCleanTweetUrl(
  screenName: string | undefined,
  tweetId: string
): string {
  const safeHandle =
    screenName && /^[a-zA-Z0-9_]{1,15}$/.test(screenName)
      ? screenName
      : 'i';
  return `https://x.com/${safeHandle}/status/${tweetId}`;
}

function formatReadableUrlLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host.toLowerCase() === 't.co') return rawUrl;
    const pathAndQuery =
      (parsed.pathname === '/' ? '' : parsed.pathname) +
      (parsed.search ? parsed.search : '');
    const compact = `${host}${pathAndQuery}`;
    return compact.length > 46 ? `${compact.slice(0, 44)}…` : compact;
  } catch {
    return rawUrl.length > 48 ? `${rawUrl.slice(0, 46)}…` : rawUrl;
  }
}

const RICH_ENTITY_TOKEN_RE =
  /(https?:\/\/[^\s<>"]+|@[a-zA-Z0-9_]{1,15}\b|#[\p{L}\p{N}_]+|\$[A-Za-z]{2,10}\b)/gu;

function RichTweetText({
  text,
  urlMap,
  fallbackUrls,
  onOpenUrl,
}: {
  text: string;
  urlMap?: Record<string, string>;
  fallbackUrls?: string[];
  onOpenUrl: (url: string) => void;
}) {
  if (!text) return null;
  const nonTcoFallbacks = (fallbackUrls ?? []).filter(
    (u) => /^https?:\/\//i.test(u) && !/^https?:\/\/t\.co\//i.test(u)
  );
  let fallbackCursor = 0;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let keySeq = 0;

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
      const trailingMatch = rawToken.match(/[.,;:!?)\]}'"”’]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanRawUrl = trailing
        ? rawToken.slice(0, -trailing.length)
        : rawToken;

      let targetUrl = cleanRawUrl;
      if (/^https?:\/\/t\.co\/[a-zA-Z0-9]+$/i.test(cleanRawUrl)) {
        const mapped =
          urlMap && Object.prototype.hasOwnProperty.call(urlMap, cleanRawUrl)
            ? urlMap[cleanRawUrl]
            : nonTcoFallbacks[fallbackCursor++];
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
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (hasNonEmptyTextSelection(e.currentTarget)) return;
            onOpenUrl(targetUrl);
          }}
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
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (hasNonEmptyTextSelection(e.currentTarget)) return;
            onOpenUrl(profileUrl);
          }}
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
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (hasNonEmptyTextSelection(e.currentTarget)) return;
            onOpenUrl(hashtagUrl);
          }}
        >
          {rawToken}
        </a>
      );
    } else {
      const searchUrl = `https://x.com/search?q=${encodeURIComponent(rawToken)}`;
      nodes.push(
        <a
          key={`ent-${keySeq++}`}
          href={searchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-entity-link"
          data-kxc-qp-entity="cashtag"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (hasNonEmptyTextSelection(e.currentTarget)) return;
            onOpenUrl(searchUrl);
          }}
        >
          {rawToken}
        </a>
      );
    }

    lastIndex = startIdx + rawToken.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes.length > 0 ? nodes : text}</>;
}

async function triggerMediaDownload(
  url: string,
  filename: string
): Promise<void> {
  try {
    const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
  } catch {
    await command({ type: 'tabs.openBackground', url }).catch(() => {
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  }
}

function canLiveCaptureVideo(
  el: HTMLVideoElement | undefined
): el is HTMLVideoElement & { captureStream: () => MediaStream } {
  if (!el || !el.isConnected) return false;
  const cap = (el as HTMLVideoElement & { captureStream?: unknown })
    .captureStream;
  if (typeof cap !== 'function') return false;
  if (el.readyState < 2 || el.videoWidth <= 0) return false;
  const rawSrc = el.currentSrc || el.src || '';
  if (rawSrc && !rawSrc.startsWith('blob:') && !el.crossOrigin) {
    try {
      const parsed = new URL(
        rawSrc,
        typeof window !== 'undefined' ? window.location.href : 'https://x.com'
      );
      if (
        typeof window !== 'undefined' &&
        parsed.origin !== window.location.origin
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function formatMediaClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${secs}`;
  }
  return `${mins}:${secs}`;
}

function mergeStableMediaItems(
  initial: ExtractedMediaItem[] | undefined,
  hydrated: ExtractedMediaItem[] | undefined
): ExtractedMediaItem[] | undefined {
  if (!hydrated || hydrated.length === 0) return initial;
  if (!initial || initial.length === 0) return hydrated;
  return hydrated.map((item, idx) => {
    const prev = initial[idx];
    if (prev && prev.videoUrl && item.videoUrl && prev.type === item.type) {
      return {
        ...item,
        videoUrl: prev.videoUrl,
      };
    }
    return item;
  });
}

function buildProgressiveHdPhotoUrl(
  cachedEntry: QuickPeekPhotoCacheEntry | undefined,
  fallbackUrl: string
): string | null {
  if (!cachedEntry?.cachedUrl) return null;
  if (
    cachedEntry.naturalWidth !== undefined &&
    cachedEntry.naturalWidth >= 1200
  ) {
    return null;
  }
  try {
    const parsed = new URL(cachedEntry.cachedUrl);
    if (parsed.hostname.toLowerCase() === 'pbs.twimg.com') {
      const curName = (parsed.searchParams.get('name') ?? '').toLowerCase();
      if (
        curName === 'large' ||
        curName === 'orig' ||
        curName === '4096x4096'
      ) {
        return null;
      }
      parsed.searchParams.set('name', 'large');
      const upgraded = parsed.toString();
      return upgraded !== cachedEntry.cachedUrl ? upgraded : null;
    }
  } catch {
    // Fall back to GraphQL preview URL
  }
  return fallbackUrl && fallbackUrl !== cachedEntry.cachedUrl
    ? fallbackUrl
    : null;
}

function ExpandedPhotoItem({
  item,
  index,
  totalCount,
  cachedEntry,
  qp,
  downloadPrefix,
  onDownloadToast,
  onOpenLightbox,
}: {
  item: ExtractedMediaItem;
  index: number;
  totalCount: number;
  cachedEntry?: QuickPeekPhotoCacheEntry;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  downloadPrefix?: string;
  onDownloadToast?: () => void;
  onOpenLightbox?: (seedSrc: string) => void;
}) {
  const initialSrc = cachedEntry?.cachedUrl || item.url;
  const [displaySrc, setDisplaySrc] = useState(initialSrc);
  const prevInitialRef = useRef(initialSrc);
  if (prevInitialRef.current !== initialSrc) {
    prevInitialRef.current = initialSrc;
    setDisplaySrc(initialSrc);
  }

  // Silently upgrade smaller cached timeline thumbnails (e.g. 360x360 / small / medium) to HD `name=large`
  // only AFTER decoding in memory so frame 1 paints at 0ms with zero flicker!
  useEffect(() => {
    const hdTarget = buildProgressiveHdPhotoUrl(cachedEntry, item.url);
    if (
      !hdTarget ||
      hdTarget === initialSrc ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }
    let cancelled = false;
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = hdTarget;
    const commit = () => {
      if (!cancelled) setDisplaySrc(hdTarget);
    };
    if (typeof pre.decode === 'function') {
      pre.decode().then(commit).catch(() => undefined);
    } else {
      pre.onload = commit;
    }
    return () => {
      cancelled = true;
    };
  }, [cachedEntry, item.url, initialSrc]);

  const resolvedW = item.width || cachedEntry?.naturalWidth;
  const resolvedH = item.height || cachedEntry?.naturalHeight;
  const isSmallIntrinsic = Boolean(resolvedW && resolvedW < 560);
  const origTarget = item.origUrl || item.url;

  return (
    <div className="kxc-qp-media-item" data-kxc-qp-media-kind="photo">
      <div className="kxc-qp-media-stage photo">
        <a
          href={origTarget}
          target="_blank"
          rel="noopener noreferrer"
          className="kxc-qp-photo-link"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (onOpenLightbox) {
              onOpenLightbox(displaySrc);
              return;
            }
            void mutate({ type: 'tabs.openBackground', url: origTarget }).catch(
              () => {
                window.open(origTarget, '_blank', 'noopener,noreferrer');
              }
            );
          }}
        >
          <img
            src={displaySrc}
            alt={item.alt || ''}
            loading={cachedEntry ? 'eager' : 'lazy'}
            data-kxc-qp-reused={cachedEntry ? 'true' : undefined}
            className={`kxc-qp-photo${isSmallIntrinsic ? ' intrinsic-sm' : ''}`}
            style={
              resolvedW && resolvedH
                ? { aspectRatio: `${resolvedW} / ${resolvedH}` }
                : undefined
            }
          />
        </a>
        {totalCount > 1 && (
          <span className="kxc-qp-media-counter">
            {qp.mediaCounter(index + 1, totalCount)}
          </span>
        )}
        {downloadPrefix && (
          <button
            type="button"
            className="kxc-qp-photo-save-btn"
            data-kxc-qp-photo-save="true"
            title={qp.downloadImage}
            aria-label={qp.downloadImage}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDownloadToast?.();
              const suffix = totalCount > 1 ? `-${index + 1}` : '';
              void triggerMediaDownload(
                origTarget,
                `${downloadPrefix}${suffix}.jpg`
              );
            }}
          >
            <Download size={13} />
          </button>
        )}
      </div>
      {item.alt && <div className="kxc-qp-media-alt">ALT · {item.alt}</div>}
    </div>
  );
}

function ExpandedVideoItem({
  item,
  index,
  totalCount,
  qp,
  shouldAutoPlay,
  handoff,
  closeOnRightClick = true,
  onCinemaChange,
  onSyncExternalTime,
}: {
  item: ExtractedMediaItem;
  index: number;
  totalCount: number;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  shouldAutoPlay: boolean;
  handoff?: QuickPeekVideoHandoff;
  closeOnRightClick?: boolean;
  onCinemaChange?: (active: boolean, exitFn?: () => void) => void;
  onSyncExternalTime?: (el: HTMLVideoElement, currentTime: number) => void;
}) {
  const [cinema, setCinema] = useState(false);
  const [bridgeLost, setBridgeLost] = useState(false);
  const [bridgePaused, setBridgePaused] = useState(false);
  const [bridgeMuted, setBridgeMuted] = useState(
    () => handoff?.initialMuted ?? true
  );
  const [bridgeTime, setBridgeTime] = useState(
    () => handoff?.initialTime ?? 0
  );
  const [bridgeDuration, setBridgeDuration] = useState(() =>
    handoff?.element && Number.isFinite(handoff.element.duration)
      ? handoff.element.duration
      : 0
  );

  const videoWrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const userPausedRef = useRef(false);
  const fallbackStartTimeRef = useRef<number | undefined>(undefined);
  const appliedInitialSeekRef = useRef(false);
  const onSyncExternalTimeRef = useRef(onSyncExternalTime);
  onSyncExternalTimeRef.current = onSyncExternalTime;

  const bridgeActive = Boolean(
    !bridgeLost && canLiveCaptureVideo(handoff?.element)
  );
  const effectiveAutoPlay = Boolean(
    (bridgeActive || Boolean(item.videoUrl)) &&
      (shouldAutoPlay || item.type === 'animated_gif')
  );

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Path A: Zero-reload live MediaStream bridge directly from X's already-buffered timeline <video>
  useEffect(() => {
    if (!bridgeActive || !handoff?.element) return;
    const srcEl = handoff.element;
    const mirrorEl = videoRef.current;
    if (!mirrorEl || !canLiveCaptureVideo(srcEl)) {
      setBridgeLost(true);
      return;
    }

    let stream: MediaStream;
    try {
      stream = srcEl.captureStream();
    } catch {
      setBridgeLost(true);
      return;
    }
    const videoTracks = stream?.getVideoTracks?.() ?? [];
    if (
      !stream ||
      videoTracks.length === 0 ||
      videoTracks.every((t) => t.readyState === 'ended')
    ) {
      setBridgeLost(true);
      return;
    }

    let unmounting = false;
    let lastKnownTime = Number.isFinite(srcEl.currentTime)
      ? srcEl.currentTime
      : handoff.initialTime;
    const autoResumeStamps: number[] = [];

    mirrorEl.defaultMuted = true;
    mirrorEl.muted = true;
    try {
      mirrorEl.srcObject = stream;
      const mp = mirrorEl.play();
      if (mp && typeof mp.catch === 'function') {
        mp.catch(() => undefined);
      }
    } catch {
      setBridgeLost(true);
      return;
    }

    if (effectiveAutoPlay && srcEl.paused) {
      userPausedRef.current = false;
      try {
        const sp = srcEl.play();
        if (sp && typeof sp.catch === 'function') {
          sp.catch(() => undefined);
        }
      } catch {
        // Ignore play rejection
      }
    }

    const syncFromSource = () => {
      if (!srcEl.isConnected) {
        fallbackStartTimeRef.current = lastKnownTime;
        setBridgeLost(true);
        return;
      }
      if (Number.isFinite(srcEl.currentTime)) {
        lastKnownTime = srcEl.currentTime;
        setBridgeTime(srcEl.currentTime);
      }
      if (Number.isFinite(srcEl.duration) && srcEl.duration > 0) {
        setBridgeDuration(srcEl.duration);
      }
      setBridgePaused(srcEl.paused);
      setBridgeMuted(srcEl.muted || srcEl.volume === 0);
    };

    const onSourcePause = () => {
      if (unmounting) return;
      if (!srcEl.isConnected) {
        fallbackStartTimeRef.current = lastKnownTime;
        setBridgeLost(true);
        return;
      }
      if (
        !userPausedRef.current &&
        effectiveAutoPlay &&
        !srcEl.ended &&
        (typeof document === 'undefined' ||
          document.visibilityState !== 'hidden')
      ) {
        const now = Date.now();
        while (autoResumeStamps.length > 0 && now - autoResumeStamps[0]! > 1200) {
          autoResumeStamps.shift();
        }
        if (autoResumeStamps.length < 4) {
          autoResumeStamps.push(now);
          try {
            const p = srcEl.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => setBridgePaused(true));
            }
            return;
          } catch {
            // Fall through to update paused UI
          }
        }
      }
      setBridgePaused(true);
    };

    const onSourceEnded = () => {
      if (unmounting || !srcEl.isConnected) return;
      try {
        srcEl.currentTime = 0;
        const p = srcEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => undefined);
        }
      } catch {
        // Ignore loop error
      }
    };

    const onTrackEnded = () => {
      if (unmounting) return;
      if (!srcEl.isConnected) {
        fallbackStartTimeRef.current = lastKnownTime;
        setBridgeLost(true);
      }
    };

    syncFromSource();
    srcEl.addEventListener('timeupdate', syncFromSource);
    srcEl.addEventListener('play', syncFromSource);
    srcEl.addEventListener('playing', syncFromSource);
    srcEl.addEventListener('volumechange', syncFromSource);
    srcEl.addEventListener('durationchange', syncFromSource);
    srcEl.addEventListener('loadedmetadata', syncFromSource);
    srcEl.addEventListener('pause', onSourcePause);
    srcEl.addEventListener('ended', onSourceEnded);
    for (const vt of videoTracks) {
      vt.addEventListener('ended', onTrackEnded);
    }

    return () => {
      unmounting = true;
      srcEl.removeEventListener('timeupdate', syncFromSource);
      srcEl.removeEventListener('play', syncFromSource);
      srcEl.removeEventListener('playing', syncFromSource);
      srcEl.removeEventListener('volumechange', syncFromSource);
      srcEl.removeEventListener('durationchange', syncFromSource);
      srcEl.removeEventListener('loadedmetadata', syncFromSource);
      srcEl.removeEventListener('pause', onSourcePause);
      srcEl.removeEventListener('ended', onSourceEnded);
      for (const vt of videoTracks) {
        vt.removeEventListener('ended', onTrackEnded);
      }
      try {
        mirrorEl.srcObject = null;
      } catch {
        // Ignore cleanup error
      }
      if (srcEl.isConnected) {
        if (handoff.initialMuted && !srcEl.muted) {
          srcEl.muted = true;
        }
        if (isMountedRef.current) {
          if (!srcEl.paused) {
            try {
              srcEl.pause();
            } catch {
              // Ignore pause error
            }
          }
        } else if (!handoff.wasPlaying && !srcEl.paused) {
          try {
            srcEl.pause();
          } catch {
            // Ignore pause error
          }
        }
      }
    };
  }, [bridgeActive, handoff, effectiveAutoPlay]);

  // Path B: Fallback MP4 playback with seamless currentTime continuation & reverse sync
  useEffect(() => {
    if (bridgeActive) return;
    const el = videoRef.current;
    if (!el || !effectiveAutoPlay || !item.videoUrl) return;
    const wantUnmuted = Boolean(handoff && !handoff.initialMuted);
    el.defaultMuted = !wantUnmuted;
    el.muted = !wantUnmuted;
    if (wantUnmuted && handoff) {
      el.volume = handoff.initialVolume;
    }
    if (handoff?.initialPlaybackRate && handoff.initialPlaybackRate !== 1) {
      el.playbackRate = handoff.initialPlaybackRate;
    }
    const startAt = fallbackStartTimeRef.current ?? handoff?.initialTime ?? 0;
    if (!appliedInitialSeekRef.current && startAt > 0.08) {
      try {
        el.currentTime = startAt;
        appliedInitialSeekRef.current = true;
      } catch {
        // Will retry in onLoadedMetadata once duration is known
      }
    }
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (!el.muted) {
            el.defaultMuted = true;
            el.muted = true;
            try {
              void el.play()?.catch?.(() => undefined);
            } catch {
              // Ignore retry rejection
            }
          }
        });
      }
    } catch {
      // Ignore play rejection in non-media test environments
    }
  }, [bridgeActive, item.videoUrl, effectiveAutoPlay, handoff]);

  const toggleBridgePlayPause = () => {
    const srcEl = handoff?.element;
    if (!srcEl || !srcEl.isConnected) return;
    if (srcEl.paused) {
      userPausedRef.current = false;
      setBridgePaused(false);
      try {
        void srcEl.play()?.catch?.(() => setBridgePaused(true));
      } catch {
        setBridgePaused(true);
      }
    } else {
      userPausedRef.current = true;
      setBridgePaused(true);
      try {
        srcEl.pause();
      } catch {
        // Ignore pause error
      }
    }
  };

  const toggleBridgeMute = () => {
    const srcEl = handoff?.element;
    if (!srcEl || !srcEl.isConnected) return;
    const nextMuted = !(srcEl.muted || srcEl.volume === 0);
    srcEl.muted = nextMuted;
    if (!nextMuted && srcEl.volume === 0) {
      srcEl.volume = handoff?.initialVolume || 1;
    }
    setBridgeMuted(nextMuted);
  };

  const onCinemaChangeRef = useRef(onCinemaChange);
  onCinemaChangeRef.current = onCinemaChange;

  useEffect(() => {
    if (!cinema) {
      onCinemaChangeRef.current?.(false);
      return;
    }
    onCinemaChangeRef.current?.(true, () => setCinema(false));
    const wrapEl = videoWrapRef.current;
    const stopWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    wrapEl?.addEventListener('wheel', stopWheel, { passive: false });
    return () => {
      wrapEl?.removeEventListener('wheel', stopWheel);
      onCinemaChangeRef.current?.(false);
    };
  }, [cinema]);

  const toggleCinema = () => {
    setCinema((v) => !v);
  };

  const posterForFallback =
    handoff?.snapshotPosterUrl ||
    (item.url && item.url !== item.videoUrl ? item.url : undefined);
  const hasBottomVideoControls =
    item.type === 'video' && (bridgeActive || Boolean(item.videoUrl));

  return (
    <div className="kxc-qp-media-item" data-kxc-qp-media-kind={item.type}>
      <div className="kxc-qp-media-stage video">
        {bridgeActive ? (
          <div
            ref={videoWrapRef}
            className={`kxc-qp-video-wrap${cinema ? ' cinema' : ''}`}
            data-kxc-qp-video-bridge="true"
            data-kxc-qp-cinema={String(cinema)}
            onClick={(e) => {
              if (cinema && e.target === e.currentTarget) {
                e.stopPropagation();
                setCinema(false);
              }
            }}
            onContextMenu={(e) => {
              if (!cinema) return;
              e.stopPropagation();
              const t = e.target as HTMLElement | null;
              if (t?.closest?.('video, a[href], input')) return;
              if (t?.closest?.('button')) {
                e.preventDefault();
                return;
              }
              if (!closeOnRightClick || e.shiftKey) return;
              e.preventDefault();
              setCinema(false);
            }}
          >
            {cinema && (
              <button
                type="button"
                className="kxc-qp-cinema-close"
                data-kxc-qp-cinema-exit="true"
                title={qp.cinemaExit}
                aria-label={qp.cinemaExit}
                onClick={(e) => {
                  e.stopPropagation();
                  setCinema(false);
                }}
              >
                <X size={18} />
              </button>
            )}
            <video
              ref={videoRef}
              key="live-stream-bridge"
              autoPlay
              muted
              playsInline
              className="kxc-qp-video"
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                if (item.type === 'video') {
                  toggleBridgePlayPause();
                } else {
                  toggleCinema();
                }
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCinema();
              }}
            />
            {item.type === 'animated_gif' && (
              <span className="kxc-qp-gif-badge">{qp.gifBadge}</span>
            )}
            {item.type === 'video' && (
              <div
                className="kxc-qp-bridge-controls"
                data-kxc-qp-bridge-controls="true"
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="kxc-qp-bridge-btn"
                  data-kxc-qp-bridge-action="play-pause"
                  aria-label={bridgePaused ? 'Play' : 'Pause'}
                  onClick={toggleBridgePlayPause}
                >
                  {bridgePaused ? <Play size={14} /> : <Pause size={14} />}
                </button>
                <span className="kxc-qp-bridge-time">
                  {formatMediaClock(bridgeTime)}
                  {bridgeDuration > 0
                    ? ` / ${formatMediaClock(bridgeDuration)}`
                    : ''}
                </span>
                <input
                  type="range"
                  className="kxc-qp-bridge-scrubber"
                  data-kxc-qp-bridge-action="seek"
                  aria-label="Seek video"
                  min={0}
                  max={bridgeDuration > 0 ? bridgeDuration : 1}
                  step={0.05}
                  value={
                    bridgeDuration > 0
                      ? Math.min(bridgeTime, bridgeDuration)
                      : 0
                  }
                  onChange={(e) => {
                    const nextTime = Number.parseFloat(e.currentTarget.value);
                    if (
                      Number.isFinite(nextTime) &&
                      handoff?.element?.isConnected
                    ) {
                      handoff.element.currentTime = nextTime;
                      setBridgeTime(nextTime);
                    }
                  }}
                />
                <button
                  type="button"
                  className="kxc-qp-bridge-btn"
                  data-kxc-qp-bridge-action="mute"
                  aria-label={bridgeMuted ? 'Unmute' : 'Mute'}
                  onClick={toggleBridgeMute}
                >
                  {bridgeMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <button
                  type="button"
                  className="kxc-qp-bridge-btn"
                  data-kxc-qp-bridge-action="cinema"
                  title={cinema ? qp.cinemaExit : qp.cinemaExpand}
                  aria-label={cinema ? qp.cinemaExit : qp.cinemaExpand}
                  onClick={toggleCinema}
                >
                  {cinema ? (
                    <Minimize2 size={13.5} />
                  ) : (
                    <Maximize2 size={13.5} />
                  )}
                </button>
              </div>
            )}
          </div>
        ) : item.videoUrl ? (
          <div
            ref={videoWrapRef}
            className={`kxc-qp-video-wrap${cinema ? ' cinema' : ''}`}
            data-kxc-qp-cinema={String(cinema)}
            onClick={(e) => {
              if (cinema && e.target === e.currentTarget) {
                e.stopPropagation();
                setCinema(false);
              }
            }}
            onContextMenu={(e) => {
              if (!cinema) return;
              e.stopPropagation();
              const t = e.target as HTMLElement | null;
              if (t?.closest?.('video, a[href], input')) return;
              if (t?.closest?.('button')) {
                e.preventDefault();
                return;
              }
              if (!closeOnRightClick || e.shiftKey) return;
              e.preventDefault();
              setCinema(false);
            }}
          >
            {cinema ? (
              <button
                type="button"
                className="kxc-qp-cinema-close"
                data-kxc-qp-cinema-exit="true"
                title={qp.cinemaExit}
                aria-label={qp.cinemaExit}
                onClick={(e) => {
                  e.stopPropagation();
                  setCinema(false);
                }}
              >
                <X size={18} />
              </button>
            ) : (
              <button
                type="button"
                className="kxc-qp-video-cinema-btn"
                data-kxc-qp-video-cinema-btn="true"
                title={qp.cinemaExpand}
                aria-label={qp.cinemaExpand}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCinema(true);
                }}
              >
                <Maximize2 size={13.5} />
              </button>
            )}
            <video
              ref={videoRef}
              key={item.videoUrl}
              src={item.videoUrl}
              poster={posterForFallback}
              controls={item.type === 'video'}
              autoPlay={effectiveAutoPlay}
              loop
              muted={!(handoff && !handoff.initialMuted)}
              playsInline
              preload={effectiveAutoPlay ? 'auto' : 'metadata'}
              className="kxc-qp-video"
              onClick={(e) => {
                if (item.type === 'animated_gif') {
                  e.stopPropagation();
                  toggleCinema();
                }
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCinema();
              }}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                const startAt =
                  fallbackStartTimeRef.current ?? handoff?.initialTime ?? 0;
                if (!appliedInitialSeekRef.current && startAt > 0.08) {
                  if (
                    !Number.isFinite(el.duration) ||
                    startAt < el.duration - 0.15
                  ) {
                    try {
                      el.currentTime = startAt;
                    } catch {
                      // Ignore seek range error
                    }
                  }
                  appliedInitialSeekRef.current = true;
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (handoff?.element && Number.isFinite(t) && t > 0) {
                  onSyncExternalTimeRef.current?.(handoff.element, t);
                }
              }}
            />
            {item.type === 'animated_gif' && (
              <span className="kxc-qp-gif-badge">{qp.gifBadge}</span>
            )}
          </div>
        ) : item.url ? (
          <img
            src={item.url}
            alt={item.alt || ''}
            loading="lazy"
            className="kxc-qp-photo"
          />
        ) : null}
        {totalCount > 1 && (
          <span
            className={`kxc-qp-media-counter${hasBottomVideoControls ? ' above-controls' : ''}`}
          >
            {qp.mediaCounter(index + 1, totalCount)}
          </span>
        )}
      </div>
      {item.alt && <div className="kxc-qp-media-alt">ALT · {item.alt}</div>}
    </div>
  );
}

function MediaGallery({
  items,
  qp,
  autoPlayMedia = false,
  photoCache,
  handoff,
  videoHandoffs,
  downloadPrefix,
  closeOnRightClick = true,
  onDownloadToast,
  onOpenLightbox,
  onCinemaChange,
  onSyncExternalTime,
}: {
  items: ExtractedMediaItem[];
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  autoPlayMedia?: boolean;
  photoCache?: QuickPeekPhotoCacheEntry[];
  handoff?: QuickPeekVideoHandoff;
  videoHandoffs?: QuickPeekVideoHandoff[];
  downloadPrefix?: string;
  closeOnRightClick?: boolean;
  onDownloadToast?: () => void;
  onOpenLightbox?: (state: QuickPeekLightboxState) => void;
  onCinemaChange?: (active: boolean, exitFn?: () => void) => void;
  onSyncExternalTime?: (el: HTMLVideoElement, currentTime: number) => void;
}) {
  if (items.length === 0) return null;

  const resolvedVideoHandoffs =
    videoHandoffs && videoHandoffs.length > 0
      ? videoHandoffs
      : handoff
        ? [handoff]
        : [];
  const activePlayingVideoOrd = resolvedVideoHandoffs.findIndex(
    (h) => h.wasPlaying
  );
  const preferredAutoPlayOrd =
    activePlayingVideoOrd >= 0 ? activePlayingVideoOrd : 0;

  // Build ordered photo slides + cache matches for Lightbox filmstrip
  const photoEntries: Array<{
    itemIdx: number;
    photoOrd: number;
    item: ExtractedMediaItem;
    matchedCache?: QuickPeekPhotoCacheEntry;
  }> = [];
  let scanPhotoOrd = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    if (it.type !== 'photo') continue;
    const ord = scanPhotoOrd++;
    const targetId = extractTwimgMediaId(it.url);
    const matchedCache =
      (targetId
        ? photoCache?.find((c) => c.mediaId && c.mediaId === targetId)
        : undefined) ??
      (photoCache?.[ord] &&
      (!targetId ||
        !photoCache[ord]!.mediaId ||
        photoCache[ord]!.mediaId === targetId)
        ? photoCache[ord]
        : undefined);
    photoEntries.push({ itemIdx: i, photoOrd: ord, item: it, matchedCache });
  }

  const basePhotoSlides: LightboxPhotoSlide[] = photoEntries.map((pe) => ({
    item: pe.item,
    seedSrc: pe.matchedCache?.cachedUrl || pe.item.url,
    width: pe.item.width || pe.matchedCache?.naturalWidth,
    height: pe.item.height || pe.matchedCache?.naturalHeight,
  }));

  let videoOrd = 0;
  let renderPhotoCursor = 0;

  return (
    <div
      className="kxc-qp-media kxc-qp-media-list"
      data-kxc-qp-media="true"
      data-media-count={String(items.length)}
    >
      {items.map((item, idx) => {
        if (item.type === 'photo') {
          const pe = photoEntries[renderPhotoCursor++]!;
          return (
            <ExpandedPhotoItem
              key={`photo-${idx}-${item.url}`}
              item={item}
              index={idx}
              totalCount={items.length}
              cachedEntry={pe.matchedCache}
              qp={qp}
              downloadPrefix={downloadPrefix}
              onDownloadToast={onDownloadToast}
              onOpenLightbox={
                onOpenLightbox
                  ? (liveSeedSrc) => {
                      const slides = basePhotoSlides.map((s, sIdx) =>
                        sIdx === pe.photoOrd
                          ? { ...s, seedSrc: liveSeedSrc }
                          : s
                      );
                      onOpenLightbox({
                        slides,
                        index: pe.photoOrd,
                        downloadPrefix,
                      });
                    }
                  : undefined
              }
            />
          );
        }

        const curVideoOrd = videoOrd++;
        const matchedVideoHandoff = resolvedVideoHandoffs[curVideoOrd];
        const shouldAutoPlayItem =
          autoPlayMedia &&
          (item.type === 'animated_gif' ||
            curVideoOrd === preferredAutoPlayOrd);

        return (
          <ExpandedVideoItem
            key={`video-${idx}-${item.videoUrl || item.url}`}
            item={item}
            index={idx}
            totalCount={items.length}
            qp={qp}
            shouldAutoPlay={shouldAutoPlayItem}
            handoff={matchedVideoHandoff}
            closeOnRightClick={closeOnRightClick}
            onCinemaChange={onCinemaChange}
            onSyncExternalTime={onSyncExternalTime}
          />
        );
      })}
    </div>
  );
}

export function QuickPeekPopover({
  request,
  canGoBack = false,
  hasSubPopover = false,
  onDismissSubPopover,
  onGoBack,
  onNavigateTweet,
  onQueryTweetDetail,
  onOpenQuickTag,
  onDisableTarget,
  onReplaySandbox,
  onClose,
  onToast,
}: {
  request: QuickPeekRequest;
  canGoBack?: boolean;
  hasSubPopover?: boolean;
  onDismissSubPopover?: () => void;
  onGoBack?: () => void;
  onNavigateTweet?: (nextTweet: ExtractedTweet, savedScrollTop?: number) => void;
  onQueryTweetDetail?: (
    focalTweetId: string,
    loadMode: 'auto' | 'manual',
    screenName?: string
  ) => Promise<QuickPeekThreadResult>;
  onOpenQuickTag: (req: QuickTagRequest) => void;
  onDisableTarget?: (target: MatchedTarget) => void;
  onReplaySandbox: (tweet: ExtractedTweet) => void;
  onClose: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const px = usePostXRayUiI18n();
  const qp = useQuickPeekUiI18n();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const focalAnchorRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [pinned, setPinned] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [lightbox, setLightbox] = useState<QuickPeekLightboxState | null>(null);
  const [cinemaActive, setCinemaActive] = useState(false);
  const cinemaExitRef = useRef<(() => void) | null>(null);
  const [threadResult, setThreadResult] =
    useState<QuickPeekThreadResult | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [rateLimitedAuto, setRateLimitedAuto] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [showHiddenSpam, setShowHiddenSpam] = useState(false);

  const replyLoadMode: QuickPeekReplyLoadMode =
    data?.config.quickPeek?.replyLoadMode ?? 'on_demand';
  const closeOnRightClick =
    data?.config.quickPeek?.closeOnRightClick ?? true;
  const closeOnSpace = Boolean(data?.config.quickPeek?.closeOnSpace);
  const closeOnMidOrDblClick = Boolean(
    data?.config.quickPeek?.closeOnMidOrDblClick
  );
  const closeOnMouseLeave = Boolean(
    data?.config.quickPeek?.closeOnMouseLeave
  );
  const dismissedIntroTip = Boolean(
    data?.config.quickPeek?.dismissedIntroTip
  );

  const hasEnteredWinRef = useRef(false);
  const mouseLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  const clearMouseLeaveTimer = () => {
    if (mouseLeaveTimerRef.current !== undefined) {
      clearTimeout(mouseLeaveTimerRef.current);
      mouseLeaveTimerRef.current = undefined;
    }
  };

  // Reset per-tweet thread state and invalidate in-flight requests when switching to a different tweet
  const baseTweetId = request.tweet.tweetId;
  const prevTweetIdRef = useRef(baseTweetId);
  const threadReqSeqRef = useRef(0);
  if (prevTweetIdRef.current !== baseTweetId) {
    prevTweetIdRef.current = baseTweetId;
    threadReqSeqRef.current += 1;
    setThreadResult(null);
    setLoadingThread(false);
    setRateLimitedAuto(false);
    setThreadError('');
    setShowHiddenSpam(false);
    setMoreOpen(false);
    setLightbox(null);
    setCinemaActive(false);
    cinemaExitRef.current = null;
  }

  const baseEffectiveTweetId =
    request.tweet.retweetedText !== undefined && request.tweet.retweetedTweetId
      ? request.tweet.retweetedTweetId
      : request.tweet.tweetId;

  const liveTweet: ExtractedTweet = useMemo(() => {
    const ft = threadResult?.focalTweet;
    if (
      !ft ||
      (ft.tweetId !== request.tweet.tweetId &&
        ft.tweetId !== baseEffectiveTweetId)
    ) {
      return request.tweet;
    }
    const hydratedOriginalForRetweet =
      request.tweet.retweetedText !== undefined &&
      ft.tweetId === request.tweet.retweetedTweetId;
    return {
      ...request.tweet,
      ...ft,
      tweetId: request.tweet.tweetId,
      ...(hydratedOriginalForRetweet && ft.text
        ? {
            retweetedText: ft.text.trim()
              ? ft.text
              : request.tweet.retweetedText,
            retweetedAuthor: ft.author?.screenName
              ? ft.author
              : request.tweet.retweetedAuthor,
          }
        : {}),
      mediaItems: mergeStableMediaItems(
        request.tweet.mediaItems,
        ft.mediaItems
      ),
      quotedMediaItems: mergeStableMediaItems(
        request.tweet.quotedMediaItems,
        ft.quotedMediaItems
      ),
    };
  }, [request.tweet, threadResult, baseEffectiveTweetId]);

  const isPureRetweet = liveTweet.retweetedText !== undefined;
  const effectiveAuthor =
    isPureRetweet && liveTweet.retweetedAuthor
      ? liveTweet.retweetedAuthor
      : liveTweet.author?.screenName
        ? liveTweet.author
        : request.author;
  const effectiveTweetId =
    isPureRetweet && liveTweet.retweetedTweetId
      ? liveTweet.retweetedTweetId
      : liveTweet.tweetId;

  const rawMainText = isPureRetweet
    ? (liveTweet.retweetedText ?? '')
    : liveTweet.text;
  const mediaItems = liveTweet.mediaItems ?? [];
  const hasRichAttachment =
    mediaItems.length > 0 ||
    Boolean(liveTweet.quotedText) ||
    Boolean(liveTweet.articleTitle) ||
    request.postXRay.unwoundUrls.length > 0;
  const displayMainText = stripTrailingTcoNoise(rawMainText, hasRichAttachment);

  const effectiveViews = isPureRetweet
    ? Math.max(liveTweet.retweetedViewCount ?? 0, liveTweet.viewCount ?? 0)
    : (liveTweet.viewCount ?? 0);
  const effectiveLikes = isPureRetweet
    ? Math.max(
        liveTweet.retweetedFavoriteCount ?? 0,
        liveTweet.favoriteCount ?? 0
      )
    : (liveTweet.favoriteCount ?? 0);
  const effectiveBookmarks = isPureRetweet
    ? Math.max(
        liveTweet.retweetedBookmarkCount ?? 0,
        liveTweet.bookmarkCount ?? 0
      )
    : (liveTweet.bookmarkCount ?? 0);
  const effectiveReplies = isPureRetweet
    ? Math.max(liveTweet.retweetedReplyCount ?? 0, liveTweet.replyCount ?? 0)
    : (liveTweet.replyCount ?? 0);

  const cleanTweetUrl = buildCleanTweetUrl(
    effectiveAuthor.screenName,
    effectiveTweetId
  );

  const isAlreadyOnThisFocalPage =
    typeof window !== 'undefined' &&
    new RegExp(`/status/${effectiveTweetId}(?:\\b|/)`).test(
      window.location.pathname
    );

  useEffect(() => clearMouseLeaveTimer, []);

  // Detect whether cursor started inside centered window for closeOnMouseLeave
  useEffect(() => {
    clearMouseLeaveTimer();
    const el = rootRef.current;
    if (!el) {
      hasEnteredWinRef.current = false;
      return;
    }
    const rect = el.getBoundingClientRect();
    hasEnteredWinRef.current =
      rect.width > 0 &&
      request.cursorX >= rect.left &&
      request.cursorX <= rect.right &&
      request.cursorY >= rect.top &&
      request.cursorY <= rect.bottom;
  }, [request.openSeq, request.cursorX, request.cursorY]);

  const handleCinemaChange = (active: boolean, exitFn?: () => void) => {
    setCinemaActive(active);
    cinemaExitRef.current = active && exitFn ? exitFn : null;
  };

  const onDismissSubRef = useRef(onDismissSubPopover);
  onDismissSubRef.current = onDismissSubPopover;
  const onGoBackRef = useRef(onGoBack);
  onGoBackRef.current = onGoBack;

  // Close on Escape/Spacebar (layered: SubPopover -> Cinema -> Lightbox -> More -> Quick Peek)
  // and route keyboard vertical scroll (↑ / ↓ / PageUp / PageDown / Home / End) into `.kxc-qp-body`
  useEffect(() => {
    const isEditableInPath = (e: KeyboardEvent): boolean => {
      const path =
        typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      return path.some((node) => {
        if (!node || typeof node !== 'object' || !('tagName' in node)) {
          return false;
        }
        const el = node as HTMLElement;
        const tag = el.tagName?.toLowerCase?.() ?? '';
        return (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          tag === 'video' ||
          el.isContentEditable ||
          el.getAttribute?.('contenteditable') === 'true' ||
          el.getAttribute?.('role') === 'textbox' ||
          el.classList?.contains?.('kxc-quick-tag-popover')
        );
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (hasSubPopover && onDismissSubRef.current) {
          e.preventDefault();
          onDismissSubRef.current();
          return;
        }
        if (cinemaExitRef.current) {
          e.preventDefault();
          cinemaExitRef.current();
          return;
        }
        if (lightbox) {
          e.preventDefault();
          setLightbox(null);
          return;
        }
        if (moreOpen) {
          setMoreOpen(false);
          return;
        }
        onCloseRef.current();
        return;
      }

      if (
        canGoBack &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.key === 'ArrowLeft' &&
        !hasSubPopover &&
        !cinemaExitRef.current &&
        !lightbox
      ) {
        e.preventDefault();
        e.stopPropagation();
        onGoBackRef.current?.();
        return;
      }

      if (
        closeOnSpace &&
        (e.key === ' ' || e.code === 'Space') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if (hasSubPopover && onDismissSubRef.current) {
          return;
        }
        if (cinemaExitRef.current) {
          e.preventDefault();
          e.stopPropagation();
          cinemaExitRef.current();
          return;
        }
        if (lightbox) {
          e.preventDefault();
          e.stopPropagation();
          setLightbox(null);
          return;
        }
        if (!isEditableInPath(e)) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      // Route vertical reading keys directly to `.kxc-qp-body` so they never scroll X underneath
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !hasSubPopover &&
        !cinemaExitRef.current &&
        !lightbox &&
        !moreOpen &&
        bodyRef.current &&
        !isEditableInPath(e)
      ) {
        const bodyEl = bodyRef.current;
        const pageStep = Math.max(160, Math.round(bodyEl.clientHeight * 0.82));
        switch (e.key) {
          case 'ArrowDown':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop += 72;
            break;
          case 'ArrowUp':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop -= 72;
            break;
          case 'PageDown':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop += pageStep;
            break;
          case 'PageUp':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop -= pageStep;
            break;
          case 'Home':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop = 0;
            break;
          case 'End':
            e.preventDefault();
            e.stopPropagation();
            bodyEl.scrollTop = bodyEl.scrollHeight;
            break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [moreOpen, closeOnSpace, lightbox, hasSubPopover, canGoBack]);

  const syncedExternalTimeRef = useRef<Map<HTMLVideoElement, number>>(
    new Map()
  );
  const recordExternalVideoTime = (
    el: HTMLVideoElement,
    currentTime: number
  ) => {
    syncedExternalTimeRef.current.set(el, currentTime);
  };

  const mainHasAnyVideo = mediaItems.some(
    (it) => it.type === 'video' || it.type === 'animated_gif'
  );
  const quotedHasAnyVideo = Boolean(
    liveTweet.quotedMediaItems?.some(
      (it) => it.type === 'video' || it.type === 'animated_gif'
    )
  );

  const bridgedSourceEls = useMemo(() => {
    const out = new Set<HTMLVideoElement>();
    if (mainHasAnyVideo) {
      const candidates = request.videoHandoffs?.length
        ? request.videoHandoffs
        : request.videoHandoff
          ? [request.videoHandoff]
          : [];
      for (const h of candidates) {
        if (canLiveCaptureVideo(h.element)) {
          out.add(h.element);
        }
      }
    } else if (quotedHasAnyVideo) {
      const candidates = request.quotedVideoHandoffs?.length
        ? request.quotedVideoHandoffs
        : request.quotedVideoHandoff
          ? [request.quotedVideoHandoff]
          : [];
      for (const h of candidates) {
        if (canLiveCaptureVideo(h.element)) {
          out.add(h.element);
        }
      }
    }
    return out;
  }, [
    mainHasAnyVideo,
    quotedHasAnyVideo,
    request.videoHandoff,
    request.videoHandoffs,
    request.quotedVideoHandoff,
    request.quotedVideoHandoffs,
  ]);

  // Pause all other playing external X page videos while Quick Peek is open (leaving our live-bridged sources active), and resume them on close
  useEffect(() => {
    const syncedMap = syncedExternalTimeRef.current;
    syncedMap.clear();
    const pausedByUs = new Set<HTMLVideoElement>();
    for (const v of Array.from(document.querySelectorAll('video'))) {
      if (rootRef.current?.contains(v)) continue;
      if (bridgedSourceEls.has(v)) continue;
      if (!v.paused && !v.ended) {
        try {
          v.pause();
          pausedByUs.add(v);
        } catch {
          // Ignore pause error
        }
      }
    }

    const onDocumentPlay = (e: Event) => {
      if (pinned) return;
      const target = e.target;
      if (!(target instanceof HTMLVideoElement)) return;
      if (bridgedSourceEls.has(target)) return;
      const path =
        typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (
        rootRef.current &&
        (rootRef.current.contains(target) || path.includes(rootRef.current))
      ) {
        return;
      }
      try {
        target.pause();
        pausedByUs.add(target);
      } catch {
        // Ignore pause error
      }
    };

    document.addEventListener('play', onDocumentPlay, true);
    return () => {
      document.removeEventListener('play', onDocumentPlay, true);
      for (const [el, nextTime] of syncedMap.entries()) {
        if (el.isConnected && Number.isFinite(nextTime) && nextTime > 0) {
          try {
            el.currentTime = nextTime;
          } catch {
            // Ignore seek error
          }
        }
      }
      syncedMap.clear();
      for (const v of pausedByUs) {
        if (v.isConnected && v.paused) {
          try {
            const p = v.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => undefined);
            }
          } catch {
            // Ignore resume error
          }
        }
      }
      pausedByUs.clear();
    };
  }, [pinned, request.openSeq, bridgedSourceEls]);

  // Strict wheel/scroll containment so scrolling NEVER passes through to X's background timeline
  useEffect(() => {
    const winEl = rootRef.current;
    const backdropEl = backdropRef.current;

    const handleWindowWheel = (e: WheelEvent) => {
      e.stopPropagation();
      const bodyEl = bodyRef.current;
      if (!bodyEl) {
        e.preventDefault();
        return;
      }
      const target = e.target as Node | null;
      const insideBody = Boolean(target && bodyEl.contains(target));
      const canScrollVert = bodyEl.scrollHeight > bodyEl.clientHeight + 1;

      if (!insideBody) {
        e.preventDefault();
        if (canScrollVert && e.deltaY !== 0) {
          bodyEl.scrollTop += e.deltaY;
        }
        return;
      }

      if (!canScrollVert) {
        e.preventDefault();
        return;
      }

      const atTop = bodyEl.scrollTop <= 0 && e.deltaY < 0;
      const atBottom =
        bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1 &&
        e.deltaY > 0;
      if (atTop || atBottom) {
        e.preventDefault();
      }
    };

    const handleBackdropWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const bodyEl = bodyRef.current;
      if (
        bodyEl &&
        bodyEl.scrollHeight > bodyEl.clientHeight + 1 &&
        e.deltaY !== 0
      ) {
        bodyEl.scrollTop += e.deltaY;
      }
    };

    winEl?.addEventListener('wheel', handleWindowWheel, { passive: false });
    backdropEl?.addEventListener('wheel', handleBackdropWheel, {
      passive: false,
    });
    return () => {
      winEl?.removeEventListener('wheel', handleWindowWheel);
      backdropEl?.removeEventListener('wheel', handleBackdropWheel);
    };
  }, [pinned]);

  const loadThread = async (mode: 'auto' | 'manual') => {
    if (!onQueryTweetDetail || loadingThread) return;
    const reqSeq = ++threadReqSeqRef.current;
    const targetId = effectiveTweetId;
    setLoadingThread(true);
    setThreadError('');
    if (mode === 'manual') setRateLimitedAuto(false);
    try {
      const res = await onQueryTweetDetail(
        targetId,
        mode,
        effectiveAuthor.screenName || undefined
      );
      if (reqSeq !== threadReqSeqRef.current) return;
      setThreadResult(res);
    } catch (err) {
      if (reqSeq !== threadReqSeqRef.current) return;
      const code = (err as Error & { code?: string })?.code;
      if (code === 'RATE_LIMITED') {
        setRateLimitedAuto(true);
      } else {
        setThreadError((err as Error).message || 'Failed');
      }
    } finally {
      if (reqSeq === threadReqSeqRef.current) {
        setLoadingThread(false);
      }
    }
  };

  const hasQueryTweetDetail = Boolean(onQueryTweetDetail);
  const needsVideoHydration = mediaItems.some(
    (it) => (it.type === 'video' || it.type === 'animated_gif') && !it.videoUrl
  );
  const isNotificationOrReplyContext =
    (typeof window !== 'undefined' &&
      /^\/(?:i\/)?notifications(?:\/|$)/i.test(window.location.pathname)) ||
    liveTweet.scene === 'notifications' ||
    Boolean(liveTweet.isReply) ||
    Boolean(liveTweet.inReplyToTweetId);

  const ancestors = useMemo(
    () =>
      threadResult?.ancestorChain?.length
        ? threadResult.ancestorChain
        : threadResult?.parentTweet
          ? [threadResult.parentTweet]
          : [],
    [threadResult]
  );

  const needsQuotedDrillHydration =
    Boolean(canGoBack) &&
    effectiveViews === 0 &&
    effectiveLikes === 0 &&
    effectiveReplies === 0;

  // Auto-load thread when configured, when viewing Notifications / Reply cards (for upstream context), when drilling into an unhydrated quote, or when cold SSR video needs hydration
  useEffect(() => {
    const shouldAutoFetch =
      needsVideoHydration ||
      ((replyLoadMode === 'auto' ||
        isNotificationOrReplyContext ||
        needsQuotedDrillHydration) &&
        !isAlreadyOnThisFocalPage);
    if (
      !shouldAutoFetch ||
      !hasQueryTweetDetail ||
      threadResult ||
      loadingThread ||
      rateLimitedAuto ||
      threadError
    ) {
      return;
    }
    const delayMs = needsVideoHydration
      ? 0
      : isNotificationOrReplyContext || needsQuotedDrillHydration
        ? 80
        : 220;
    const timer = setTimeout(() => {
      void loadThread(needsVideoHydration ? 'manual' : 'auto');
    }, delayMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveTweetId,
    replyLoadMode,
    isAlreadyOnThisFocalPage,
    hasQueryTweetDetail,
    needsVideoHydration,
    isNotificationOrReplyContext,
    needsQuotedDrillHydration,
  ]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = request.savedScrollTop ?? 0;
    }
  }, [baseTweetId, request.savedScrollTop]);

  // If a deep ancestor chain is taller than half the window (and not restoring a saved history scroll), keep both the immediate parent & focal post visible
  useEffect(() => {
    if (ancestors.length === 0 || request.savedScrollTop !== undefined) return;
    const bodyEl = bodyRef.current;
    const focalEl = focalAnchorRef.current;
    if (!bodyEl || !focalEl) return;
    const offsetTop = focalEl.offsetTop;
    if (bodyEl.clientHeight > 0 && offsetTop > bodyEl.clientHeight * 0.55) {
      bodyEl.scrollTop = Math.max(
        0,
        offsetTop - Math.round(bodyEl.clientHeight * 0.34)
      );
    }
  }, [ancestors.length, effectiveTweetId, request.savedScrollTop]);

  // Fixed viewport-centered Quick Look layout (fixed 756px width × fixed 85vh / 920px height — zero resize jump)
  const popoverStyle = (() => {
    const width = 756;
    if (typeof window === 'undefined') {
      return {
        width: `${width}px`,
        height: '860px',
      } as const;
    }
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const actualW = Math.min(width, vw - 32);
    const fixedH = Math.min(Math.round(vh * 0.85), 920);
    return {
      width: `${actualW}px`,
      height: `${fixedH}px`,
    } as const;
  })();

  const hasValidUid = UID.test(effectiveAuthor.restId);
  const topSignalEntry = data?.topSignals?.find(
    (s) => s.tweetId === effectiveTweetId || s.tweetId === liveTweet.tweetId
  );
  const isPinnedSignal = Boolean(topSignalEntry?.pinned);
  const effectiveNote =
    hasValidUid && data?.config
      ? resolveEffectiveAccountNote(data.config, effectiveAuthor.restId)
      : undefined;
  const domainAlreadyBlocked = Boolean(
    request.postXRay.primaryDomain &&
      data?.config.rules.domainFilter.items.some(
        (d) => d.enabled && d.domain === request.postXRay.primaryDomain
      )
  );
  const isWhitelisted = Boolean(
    hasValidUid &&
      data?.config.whitelistUids &&
      Object.prototype.hasOwnProperty.call(
        data.config.whitelistUids,
        effectiveAuthor.restId
      )
  );

  const primaryPhoto = mediaItems.find((it) => it.type === 'photo');
  const primaryVideo = mediaItems.find(
    (it) => (it.type === 'video' || it.type === 'animated_gif') && it.videoUrl
  );
  const primaryUnwound = request.postXRay.unwoundUrls[0];

  async function handleOpenBackground(url: string, showToast = false) {
    try {
      await command({ type: 'tabs.openBackground', url });
      if (showToast) onToast('success', qp.openedBgTabToast);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async function handleCopyCleanUrl() {
    try {
      await navigator.clipboard.writeText(cleanTweetUrl);
      onToast('success', qp.copiedCleanLinkToast);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleCopyFullText() {
    try {
      const parts = [
        liveTweet.articleTitle ? `${liveTweet.articleTitle}\n` : '',
        displayMainText || rawMainText,
        liveTweet.articlePreview ? `\n${liveTweet.articlePreview}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .trim();
      await navigator.clipboard.writeText(parts || cleanTweetUrl);
      onToast('success', qp.copiedFullTextToast);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleCopyAuthorThread() {
    if (!threadResult?.selfThread.length) return;
    try {
      const headPart = [
        liveTweet.articleTitle ? `${liveTweet.articleTitle}\n` : '',
        displayMainText || rawMainText,
      ]
        .filter(Boolean)
        .join('\n')
        .trim();
      const allPosts = [
        headPart,
        ...threadResult.selfThread.map((st) =>
          stripTrailingTcoNoise(st.text, Boolean(st.mediaItems?.length))
        ),
      ].filter(Boolean);
      const formatted = allPosts
        .map((txt, idx) =>
          /^\s*\d+\s*[/.)]/.test(txt) ? txt : `${idx + 1}/ ${txt}`
        )
        .join('\n\n');
      await navigator.clipboard.writeText(formatted || cleanTweetUrl);
      onToast('success', qp.copiedThreadToast);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  function navigateToTweetInPlace(target: ExtractedTweet) {
    if (!onNavigateTweet || !target.tweetId) return;
    onNavigateTweet(target, bodyRef.current?.scrollTop ?? 0);
  }

  function buildQuotedTweetForPeek(): ExtractedTweet | null {
    if (!liveTweet.quotedTweetId) return null;
    const fallbackAuthor: ExtractedAuthor = liveTweet.quotedAuthor ?? {
      restId: '',
      screenName: '',
      name: 'X',
      bio: '',
      bioUrls: [],
      createdAt: '',
      accountAgeDays: 365,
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
    return {
      tweetId: liveTweet.quotedTweetId,
      ...(liveTweet.quotedCreatedAtMs
        ? { createdAtMs: liveTweet.quotedCreatedAtMs }
        : {}),
      text: liveTweet.quotedText ?? '',
      ...(liveTweet.quotedCardText ? { cardText: liveTweet.quotedCardText } : {}),
      ...(liveTweet.quotedMediaItems?.length
        ? { hasMedia: true, mediaItems: liveTweet.quotedMediaItems }
        : {}),
      urls: liveTweet.quotedUrls ?? [],
      ...(liveTweet.urlMap ? { urlMap: liveTweet.urlMap } : {}),
      hashtagCount: 0,
      cashtagCount: 0,
      isPromoted: false,
      isReply: false,
      replyCount: 0,
      favoriteCount: 0,
      viewCount: 0,
      scene: 'timeline',
      author: fallbackAuthor,
    };
  }

  async function handlePinTopSignal() {
    try {
      if (topSignalEntry) {
        await mutate({
          type: 'topSignal.pin',
          tweetId: topSignalEntry.tweetId,
          pinned: !isPinnedSignal,
        });
      } else {
        const syntheticReport: PostXRayReport = {
          ...request.postXRay,
          isBookmarkGem:
            request.postXRay.isBookmarkGem ||
            (!request.postXRay.isEarlyBreakout &&
              !request.postXRay.isLowReplyViral),
        };
        const canonicalTweet: ExtractedTweet = isPureRetweet
          ? {
              ...liveTweet,
              tweetId: effectiveTweetId,
              author: effectiveAuthor,
              text: rawMainText,
            }
          : liveTweet;
        const created = toTopSignalEntry(
          canonicalTweet,
          syntheticReport,
          Date.now()
        );
        if (created) {
          await mutate({
            type: 'topSignal.upsert',
            entries: [{ ...created, pinned: true }],
          });
        }
      }
      if (!isPinnedSignal) {
        onToast('success', px.pinnedSignalToast);
      }
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleMute24h() {
    if (!hasValidUid) return;
    setMoreOpen(false);
    try {
      await mutate({
        type: 'account.save',
        list: 'black',
        entry: {
          uid: effectiveAuthor.restId,
          screenName: effectiveAuthor.screenName,
          name: effectiveAuthor.name,
          avatarUrl: effectiveAuthor.avatarUrl,
          tag: 'other',
          addedAt: Date.now(),
          expiresAt: Date.now() + TIMED_MUTE_DURATIONS_MS['24h'],
        },
      });
      onToast('success', px.muted24hToast(effectiveAuthor.screenName));
      if (!pinned) onClose();
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  function handleBlockPermanent() {
    if (!hasValidUid) return;
    setMoreOpen(false);
    const tag = request.decision
      ? inferObjectiveBlockTag(request.decision)
      : 'other';
    perform({
      type: 'block.start',
      entry: {
        uid: effectiveAuthor.restId,
        screenName: effectiveAuthor.screenName,
        name: effectiveAuthor.name,
        avatarUrl: effectiveAuthor.avatarUrl,
        tag,
        addedAt: Date.now(),
      },
      followers: effectiveAuthor.followersCount,
      ...(request.decision?.impersonatedTarget
        ? {
            impersonatedUid: request.decision.impersonatedTarget.uid,
            impersonatedScreenName:
              request.decision.impersonatedTarget.screenName,
            impersonatedFollowers:
              request.decision.impersonatedTarget.followersCount,
          }
        : {}),
    });
    if (!pinned) onClose();
  }

  async function handleBlockDomain(domain: string) {
    setMoreOpen(false);
    try {
      await mutate({
        type: 'domain.save',
        item: {
          id: crypto.randomUUID(),
          domain,
          enabled: true,
        },
      });
      onToast('success', px.blockedDomainToast(domain));
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleAllowlistAuthor() {
    if (!hasValidUid) return;
    try {
      await mutate({
        type: 'account.save',
        list: 'white',
        entry: {
          uid: effectiveAuthor.restId,
          screenName: effectiveAuthor.screenName,
          name: effectiveAuthor.name,
          avatarUrl: effectiveAuthor.avatarUrl,
          addedAt: Date.now(),
        },
      });
      onToast('success', qp.allowlistedToast(effectiveAuthor.screenName));
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  function patchQuickPeek(partial: Partial<QuickPeekConfig>) {
    const cur = data?.config.quickPeek;
    perform({
      type: 'config.patch',
      patch: {
        quickPeek: {
          enabled: cur?.enabled ?? true,
          replyLoadMode: cur?.replyLoadMode ?? 'on_demand',
          ...(cur?.closeOnRightClick !== undefined
            ? { closeOnRightClick: cur.closeOnRightClick }
            : {}),
          ...(cur?.closeOnSpace !== undefined
            ? { closeOnSpace: cur.closeOnSpace }
            : {}),
          ...(cur?.closeOnMidOrDblClick !== undefined
            ? { closeOnMidOrDblClick: cur.closeOnMidOrDblClick }
            : {}),
          ...(cur?.closeOnMouseLeave !== undefined
            ? { closeOnMouseLeave: cur.closeOnMouseLeave }
            : {}),
          ...(cur?.dismissedIntroTip !== undefined
            ? { dismissedIntroTip: cur.dismissedIntroTip }
            : {}),
          ...partial,
        },
      },
    });
  }

  function handleDisableQuickPeek() {
    setMoreOpen(false);
    patchQuickPeek({ enabled: false, dismissedIntroTip: true });
    onToast('success', qp.disabledQuickPeekToast);
    onClose();
  }

  function toggleReplyLoadMode() {
    const nextMode: QuickPeekReplyLoadMode =
      replyLoadMode === 'auto' ? 'on_demand' : 'auto';
    patchQuickPeek({ replyLoadMode: nextMode });
  }

  const activeCloseHints: string[] = [];
  if (closeOnRightClick) activeCloseHints.push(qp.hintRightClick);
  if (closeOnSpace) activeCloseHints.push(qp.hintSpace);
  if (closeOnMidOrDblClick) activeCloseHints.push(qp.hintMidDbl);
  if (closeOnMouseLeave && !pinned) activeCloseHints.push(qp.hintMouseLeave);

  return (
    <>
      {!pinned && (
        <div
          ref={backdropRef}
          className="kxc-qp-backdrop"
          data-kxc-qp-backdrop="true"
          onPointerDown={(e) => {
            if (e.button === 2) return;
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
          onMouseDown={(e) => {
            if (e.button === 2) return;
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
        />
      )}

      <div className="kxc-qp-stage">
        <div
          ref={rootRef}
          className="kxc-quick-peek-window"
          data-kxc-quick-peek="true"
          data-pinned={String(pinned)}
          data-cinema={String(cinemaActive)}
          role="dialog"
          aria-label={qp.windowTitle}
          style={popoverStyle}
          onMouseEnter={() => {
            hasEnteredWinRef.current = true;
            clearMouseLeaveTimer();
          }}
          onMouseLeave={(e) => {
            const rel = e.relatedTarget as HTMLElement | null;
            if (
              !closeOnMouseLeave ||
              pinned ||
              moreOpen ||
              hasSubPopover ||
              Boolean(lightbox) ||
              cinemaActive ||
              !hasEnteredWinRef.current ||
              Boolean(rel?.closest?.('.toast-region, .kxc-quick-tag-popover'))
            ) {
              return;
            }
            clearMouseLeaveTimer();
            mouseLeaveTimerRef.current = setTimeout(() => {
              mouseLeaveTimerRef.current = undefined;
              onCloseRef.current();
            }, 240);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (
              moreOpen &&
              moreWrapRef.current &&
              !moreWrapRef.current.contains(e.target as Node)
            ) {
              setMoreOpen(false);
            }
            if (closeOnMidOrDblClick && e.button === 1) {
              const t = e.target as HTMLElement | null;
              if (!t?.closest?.('a, button, video, input, textarea, select')) {
                e.preventDefault();
                onClose();
              }
            }
          }}
          onAuxClick={(e) => {
            if (!closeOnMidOrDblClick || e.button !== 1) return;
            const t = e.target as HTMLElement | null;
            if (!t?.closest?.('a, button, video, input, textarea, select')) {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
          onDoubleClick={(e) => {
            if (!closeOnMidOrDblClick) return;
            const t = e.target as HTMLElement | null;
            if (
              t?.closest?.(
                'button, a, video, input, textarea, select, [role="button"], [role="menuitem"], [role="menuitemcheckbox"]'
              )
            ) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            window.getSelection?.()?.removeAllRanges?.();
            onClose();
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.stopPropagation();
            if (e.shiftKey || hasNonEmptyTextSelection(rootRef.current)) {
              return;
            }
            const t = e.target as HTMLElement | null;
            if (
              t &&
              typeof t.closest === 'function' &&
              t.closest(
                'a[href], img, video, audio, canvas, input, textarea, select, [contenteditable="true"]'
              )
            ) {
              return;
            }
            if (
              t &&
              typeof t.closest === 'function' &&
              t.closest(
                'button, [role="button"], [role="menuitem"], [role="menuitemcheckbox"]'
              )
            ) {
              e.preventDefault();
              return;
            }
            if (!closeOnRightClick) return;
            e.preventDefault();
            onClose();
          }}
        >
        {/* 1. Clean Author Identity Header & Minimal Window Controls */}
        <div className="kxc-qp-header">
          <div className="kxc-qp-author-row">
            {canGoBack && onGoBack && (
              <button
                type="button"
                className="kxc-qp-back-btn"
                data-kxc-qp-action="nav-back"
                title={`${qp.backPrevPost} (Alt + ←)`}
                onClick={onGoBack}
              >
                <ArrowLeft size={13.5} />
                <span>{qp.backPrevPost}</span>
              </button>
            )}
            {effectiveAuthor.screenName ? (
              <a
                href={`https://x.com/${effectiveAuthor.screenName}`}
                target="_blank"
                rel="noopener noreferrer"
                className="kxc-qp-avatar-btn"
                data-kxc-qp-action="author-profile"
                title={`@${effectiveAuthor.screenName}`}
                onClick={(e) => {
                  e.preventDefault();
                  void handleOpenBackground(
                    `https://x.com/${effectiveAuthor.screenName}`,
                    false
                  );
                }}
              >
                <UserAvatar
                  author={effectiveAuthor}
                  cachedSrc={
                    !isPureRetweet ? request.cachedAvatarUrl : undefined
                  }
                  size={42}
                />
              </a>
            ) : (
              <UserAvatar
                author={effectiveAuthor}
                cachedSrc={!isPureRetweet ? request.cachedAvatarUrl : undefined}
                size={42}
              />
            )}
            <div className="kxc-qp-author-meta">
              {isPureRetweet && request.author.screenName && (
                <div className="kxc-qp-repost-line">
                  🔁 {qp.retweetedBy(request.author.screenName)}
                </div>
              )}
              <div className="kxc-qp-name-line">
                {effectiveAuthor.screenName ? (
                  <a
                    href={`https://x.com/${effectiveAuthor.screenName}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kxc-qp-author-link"
                    onClick={(e) => {
                      e.preventDefault();
                      void handleOpenBackground(
                        `https://x.com/${effectiveAuthor.screenName}`,
                        false
                      );
                    }}
                  >
                    <strong className="kxc-qp-name ellipsis">
                      {effectiveAuthor.name || `@${effectiveAuthor.screenName}`}
                    </strong>
                    {effectiveAuthor.verifiedType === 'Business' ||
                    effectiveAuthor.verifiedType === 'Government' ? (
                      <Pill kind="neutral">🏛️</Pill>
                    ) : effectiveAuthor.isBlueVerified ? (
                      <span className="kxc-qp-blue-dot" title="X Blue">
                        ✓
                      </span>
                    ) : null}
                    <span className="kxc-qp-handle ellipsis">
                      @{effectiveAuthor.screenName}
                    </span>
                  </a>
                ) : (
                  <>
                    <strong className="kxc-qp-name ellipsis">
                      {effectiveAuthor.name || `@${effectiveAuthor.screenName}`}
                    </strong>
                    {effectiveAuthor.verifiedType === 'Business' ||
                    effectiveAuthor.verifiedType === 'Government' ? (
                      <Pill kind="neutral">🏛️</Pill>
                    ) : effectiveAuthor.isBlueVerified ? (
                      <span className="kxc-qp-blue-dot" title="X Blue">
                        ✓
                      </span>
                    ) : null}
                    {effectiveAuthor.restId && (
                      <span className="kxc-qp-handle ellipsis">
                        @{effectiveAuthor.restId}
                      </span>
                    )}
                  </>
                )}
                {(effectiveAuthor.screenName || effectiveAuthor.restId) && (
                  <span className="kxc-qp-dot">·</span>
                )}
                <span className="kxc-qp-age">
                  {formatTimestampAge(liveTweet.createdAtMs, locale) ||
                    formatAgeShort(request.postXRay.ageMinutes, locale)}
                </span>
                {effectiveNote && (
                  <span
                    className="kxc-note-pill"
                    data-kxc-note-pill={effectiveNote.note.color}
                  >
                    {effectiveNote.note.label}
                  </span>
                )}
              </div>
              {effectiveAuthor.followersCount > 0 && (
                <div className="kxc-qp-sub-line">
                  <span>
                    {qp.followersLabel(
                      formatCount(effectiveAuthor.followersCount, locale)
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="kxc-qp-win-controls">
            <button
              type="button"
              className="kxc-qp-icon-btn"
              aria-pressed={pinned}
              title={pinned ? qp.unpinWindow : qp.pinWindow}
              aria-label={pinned ? qp.unpinWindow : qp.pinWindow}
              onClick={() => setPinned((p) => !p)}
            >
              <Pin size={15} />
            </button>
            <button
              type="button"
              className="kxc-qp-icon-btn"
              title={qp.closeWindow}
              aria-label={qp.closeWindow}
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* 2. Sleek Single-Row Action Bar (Left: Read/Copy/Save · Right: Curate/Moderate/More) */}
        <div
          className="kxc-qp-toolbar"
          role="toolbar"
          aria-label={qp.windowTitle}
        >
          <div className="kxc-qp-tool-group">
            <button
              type="button"
              className="kxc-qp-tool-btn primary"
              data-kxc-qp-action="open-bg"
              onClick={() => void handleOpenBackground(cleanTweetUrl, true)}
            >
              <ArrowUpRight size={14} />
              <span>{qp.openBgTab}</span>
            </button>
            <button
              type="button"
              className="kxc-qp-tool-btn"
              data-kxc-qp-action="copy-url"
              onClick={() => void handleCopyCleanUrl()}
            >
              <Link2 size={14} />
              <span>{qp.copyCleanLink}</span>
            </button>
            <button
              type="button"
              className="kxc-qp-tool-btn"
              data-kxc-qp-action="copy-text"
              onClick={() => void handleCopyFullText()}
            >
              <Copy size={13.5} />
              <span>{qp.copyFullText}</span>
            </button>
            {primaryPhoto && (
              <button
                type="button"
                className="kxc-qp-tool-btn"
                data-kxc-qp-action="save-image"
                onClick={() => {
                  onToast('success', qp.downloadingToast);
                  const orig = primaryPhoto.origUrl || primaryPhoto.url;
                  void triggerMediaDownload(
                    orig,
                    `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.jpg`
                  );
                }}
              >
                <Download size={13.5} />
                <span>{qp.downloadImage}</span>
              </button>
            )}
            {!primaryPhoto && primaryVideo?.videoUrl && (
              <button
                type="button"
                className="kxc-qp-tool-btn"
                data-kxc-qp-action="save-video"
                onClick={() => {
                  onToast('success', qp.downloadingToast);
                  void triggerMediaDownload(
                    primaryVideo.videoUrl!,
                    `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.mp4`
                  );
                }}
              >
                <Download size={13.5} />
                <span>{qp.downloadVideo}</span>
              </button>
            )}
          </div>

          <div className="kxc-qp-tool-group">
            <button
              type="button"
              className="kxc-qp-tool-btn accent"
              data-kxc-qp-action="pin-signal"
              aria-pressed={isPinnedSignal}
              onClick={() => void handlePinTopSignal()}
            >
              <Bookmark size={13.5} />
              <span>
                {isPinnedSignal ? qp.pinnedSignalShort : qp.pinSignalShort}
              </span>
            </button>
            {!request.isSelf && hasValidUid && (
              <>
                <button
                  type="button"
                  className="kxc-qp-tool-btn"
                  data-kxc-qp-action="quick-tag"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onOpenQuickTag({
                      author: effectiveAuthor,
                      tweet: liveTweet,
                      anchorRect: {
                        top: rect.top,
                        left: rect.left,
                        bottom: rect.bottom,
                        right: rect.right,
                      },
                    });
                  }}
                >
                  <Tag size={13.5} />
                  <span>{qp.tagAuthor}</span>
                </button>
                <button
                  type="button"
                  className="kxc-qp-tool-btn danger"
                  data-kxc-qp-action="block-author"
                  onClick={handleBlockPermanent}
                >
                  <Ban size={13.5} />
                  <span>{qp.blockAuthor}</span>
                </button>
              </>
            )}

            <div className="kxc-qp-more-wrap" ref={moreWrapRef}>
              <button
                type="button"
                className="kxc-qp-tool-btn icon-only"
                data-kxc-qp-action="more-menu"
                aria-expanded={moreOpen}
                aria-label={qp.moreActions}
                title={qp.moreActions}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <MoreHorizontal size={15} />
              </button>
              {moreOpen && (
                <div className="kxc-qp-more-menu" role="menu">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={replyLoadMode === 'auto'}
                    className="kxc-qp-more-item"
                    onClick={() => {
                      toggleReplyLoadMode();
                      setMoreOpen(false);
                    }}
                  >
                    <Sparkles size={14} />
                    <span>{qp.modeToggleAuto}</span>
                    {replyLoadMode === 'auto' && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>

                  {primaryPhoto && primaryVideo?.videoUrl && (
                    <button
                      type="button"
                      role="menuitem"
                      className="kxc-qp-more-item"
                      data-kxc-qp-action="save-video"
                      onClick={() => {
                        setMoreOpen(false);
                        onToast('success', qp.downloadingToast);
                        void triggerMediaDownload(
                          primaryVideo.videoUrl!,
                          `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.mp4`
                        );
                      }}
                    >
                      <Download size={14} />
                      <span>{qp.downloadVideo}</span>
                    </button>
                  )}

                  {primaryUnwound && (
                    <button
                      type="button"
                      role="menuitem"
                      className="kxc-qp-more-item"
                      data-kxc-qp-action="open-dest"
                      onClick={() => {
                        setMoreOpen(false);
                        void handleOpenBackground(primaryUnwound.url, false);
                      }}
                    >
                      <ExternalLink size={14} />
                      <span className="ellipsis">
                        {qp.openDestLink(primaryUnwound.domain)}
                      </span>
                    </button>
                  )}

                  {!request.isSelf && hasValidUid && (
                    <button
                      type="button"
                      role="menuitem"
                      className="kxc-qp-more-item"
                      data-kxc-qp-action="mute-24h"
                      onClick={() => void handleMute24h()}
                    >
                      <VolumeX size={14} />
                      <span>{qp.mute24hLabel}</span>
                    </button>
                  )}

                  {!request.isSelf &&
                    request.postXRay.primaryDomain &&
                    !domainAlreadyBlocked && (
                      <button
                        type="button"
                        role="menuitem"
                        className="kxc-qp-more-item danger"
                        data-kxc-qp-action="block-domain"
                        onClick={() =>
                          void handleBlockDomain(
                            request.postXRay.primaryDomain!
                          )
                        }
                      >
                        <ShieldAlert size={14} />
                        <span className="ellipsis">
                          {px.actionBlockDomain(request.postXRay.primaryDomain)}
                        </span>
                      </button>
                    )}

                  <div className="kxc-qp-more-sep" role="separator" />
                  <div className="kxc-qp-more-label">
                    {qp.prefCloseSchemesTitle}
                  </div>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={closeOnRightClick}
                    data-kxc-qp-close-opt="right-click"
                    className="kxc-qp-more-item"
                    onClick={() =>
                      patchQuickPeek({ closeOnRightClick: !closeOnRightClick })
                    }
                  >
                    <span>{qp.closeSchemeRightClick}</span>
                    {closeOnRightClick && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={closeOnSpace}
                    data-kxc-qp-close-opt="space"
                    className="kxc-qp-more-item"
                    onClick={() =>
                      patchQuickPeek({ closeOnSpace: !closeOnSpace })
                    }
                  >
                    <span>{qp.closeSchemeSpace}</span>
                    {closeOnSpace && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={closeOnMidOrDblClick}
                    data-kxc-qp-close-opt="mid-dbl"
                    className="kxc-qp-more-item"
                    onClick={() =>
                      patchQuickPeek({
                        closeOnMidOrDblClick: !closeOnMidOrDblClick,
                      })
                    }
                  >
                    <span>{qp.closeSchemeMidOrDbl}</span>
                    {closeOnMidOrDblClick && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={closeOnMouseLeave}
                    data-kxc-qp-close-opt="mouse-leave"
                    className="kxc-qp-more-item"
                    onClick={() =>
                      patchQuickPeek({ closeOnMouseLeave: !closeOnMouseLeave })
                    }
                  >
                    <span>{qp.closeSchemeMouseLeave}</span>
                    {closeOnMouseLeave && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>

                  <div className="kxc-qp-more-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="kxc-qp-more-item danger"
                    data-kxc-qp-action="disable-quick-peek-menu"
                    onClick={handleDisableQuickPeek}
                  >
                    <PowerOff size={14} />
                    <span>{qp.disableQuickPeekBtn}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Optional One-Time Lightweight First-Run Tip Bar */}
        {!dismissedIntroTip && (
          <div className="kxc-qp-intro-tip" data-kxc-qp-intro-tip="true">
            <span className="kxc-qp-intro-text">✨ {qp.introTipText}</span>
            <div className="kxc-qp-intro-actions">
              <button
                type="button"
                className="kxc-qp-intro-btn subtle"
                data-kxc-qp-action="disable-quick-peek"
                onClick={handleDisableQuickPeek}
              >
                {qp.disableQuickPeekBtn}
              </button>
              <button
                type="button"
                className="kxc-qp-intro-btn primary"
                data-kxc-qp-action="dismiss-intro"
                onClick={() => patchQuickPeek({ dismissedIntroTip: true })}
              >
                {qp.introTipDismissBtn}
              </button>
            </div>
          </div>
        )}

        {/* 3. Contained Scrollable Content Body */}
        <div ref={bodyRef} className="kxc-qp-body">
          {/* Intercepted / CollapseBar Diagnostics Banner */}
          {request.decision?.blocked && request.decision.reasonText && (
            <div
              className="kxc-qp-intercept-banner"
              data-kxc-qp-intercept="true"
            >
              <div className="kxc-qp-intercept-head">
                <ShieldAlert size={15} />
                <strong>
                  {qp.interceptedBannerTitle(request.decision.reasonText)}
                </strong>
              </div>
              <div className="kxc-qp-intercept-actions">
                {hasValidUid && !isWhitelisted && (
                  <Button
                    variant="sm"
                    onClick={() => void handleAllowlistAuthor()}
                  >
                    <UserRoundCheck size={12} />
                    {qp.allowlistAuthor}
                  </Button>
                )}
                {request.decision.matchedTarget && onDisableTarget && (
                  <Button
                    variant="sm"
                    onClick={() =>
                      onDisableTarget(request.decision!.matchedTarget!)
                    }
                  >
                    {m.content.disableItemBtn}
                  </Button>
                )}
                <Button
                  variant="sm"
                  onClick={() => onReplaySandbox(liveTweet)}
                >
                  <FlaskConical size={12} />
                  {qp.replayInSandbox}
                </Button>
              </div>
            </div>
          )}

          {/* X-Ray & Forensic Signal Pills */}
          {((request.xray?.previousHandles.length ?? 0) > 0 ||
            Boolean(request.xray?.impersonatedTarget) ||
            request.postXRay.signals.length > 0) && (
            <div className="kxc-qp-signals-strip">
              {request.xray?.impersonatedTarget && (
                <Pill kind="danger">
                  ⚠️ @{request.xray.impersonatedTarget.screenName}
                </Pill>
              )}
              {request.xray && request.xray.previousHandles.length > 0 && (
                <Pill kind="warning">
                  🔄 @{request.xray.previousHandles[0]}
                </Pill>
              )}
              {request.postXRay.signals.map((sig) => (
                <Pill
                  key={sig.id}
                  kind={
                    sig.tone === 'danger'
                      ? 'danger'
                      : sig.tone === 'warning'
                        ? 'warning'
                        : sig.tone === 'neutral'
                          ? 'neutral'
                          : undefined
                  }
                  title={sig.detail}
                >
                  {sig.label}
                </Pill>
              ))}
            </div>
          )}

          {/* Upstream Context Loading Hint on Notifications / Replies */}
          {isNotificationOrReplyContext &&
            loadingThread &&
            ancestors.length === 0 && (
              <div className="kxc-qp-context-loading">
                🧵 {qp.loadingContext}
              </div>
            )}

          {/* Full Upstream Ancestor Conversation Chain (Root Post -> ... -> Direct Parent) */}
          {ancestors.length > 0 && (
            <div className="kxc-qp-ancestors" data-kxc-qp-ancestors="true">
              <div className="kxc-qp-section-title">
                🧵 {qp.ancestorThreadHeading(ancestors.length)}
              </div>
              <div className="kxc-qp-ancestor-list">
                {ancestors.map((anc, idx) => (
                  <div key={anc.tweetId} className="kxc-qp-ancestor-item">
                    <div className="kxc-qp-rail-col">
                      <UserAvatar author={anc.author} size={34} />
                      <span className="kxc-qp-rail-line" aria-hidden="true" />
                    </div>
                    <div className="kxc-qp-reply-col">
                      <div className="kxc-qp-reply-meta">
                        {idx === 0 && (
                          <span className="kxc-qp-origin-badge">
                            {qp.rootPostBadge}
                          </span>
                        )}
                        <strong>
                          {anc.author.name || `@${anc.author.screenName}`}
                        </strong>
                        {anc.author.isBlueVerified && (
                          <span className="kxc-qp-blue-dot sm" title="X Blue">
                            ✓
                          </span>
                        )}
                        <span className="muted">@{anc.author.screenName}</span>
                        {anc.createdAtMs && (
                          <span className="muted">
                            · {formatTimestampAge(anc.createdAtMs, locale)}
                          </span>
                        )}
                        {onNavigateTweet && (
                          <button
                            type="button"
                            className="kxc-qp-peek-chip"
                            data-kxc-qp-action="peek-ancestor"
                            style={{ marginLeft: 'auto' }}
                            onClick={() => navigateToTweetInPlace(anc)}
                          >
                            {qp.peekInsideBtn}
                          </button>
                        )}
                        <a
                          href={buildCleanTweetUrl(
                            anc.author.screenName,
                            anc.tweetId
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="kxc-qp-inline-link"
                          style={onNavigateTweet ? { marginLeft: 4 } : undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            void handleOpenBackground(
                              buildCleanTweetUrl(
                                anc.author.screenName,
                                anc.tweetId
                              ),
                              true
                            );
                          }}
                        >
                          ↗
                        </a>
                      </div>
                      {anc.text && (
                        <div className="kxc-qp-sub-text">
                          <RichTweetText
                            text={stripTrailingTcoNoise(
                              anc.text,
                              Boolean(anc.mediaItems?.length)
                            )}
                            urlMap={anc.urlMap}
                            fallbackUrls={anc.urls}
                            onOpenUrl={(url) =>
                              void handleOpenBackground(url, false)
                            }
                          />
                        </div>
                      )}
                      {anc.mediaItems && anc.mediaItems.length > 0 && (
                        <MediaGallery
                          items={anc.mediaItems}
                          qp={qp}
                          downloadPrefix={`${anc.author.screenName || 'x'}-${anc.tweetId}`}
                          closeOnRightClick={closeOnRightClick}
                          onDownloadToast={() =>
                            onToast('success', qp.downloadingToast)
                          }
                          onOpenLightbox={setLightbox}
                          onCinemaChange={handleCinemaChange}
                        />
                      )}
                      {anc.quotedText && (
                        <div className="kxc-qp-ancestor-quote">
                          <span className="muted">
                            {qp.quotedPostLabel}{' '}
                            {anc.quotedAuthor?.screenName
                              ? `@${anc.quotedAuthor.screenName}: `
                              : ''}
                          </span>
                          {anc.quotedText.slice(0, 220)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Focal Post Content Block (highlighted when preceded by upstream ancestors) */}
          <div
            ref={focalAnchorRef}
            className={
              ancestors.length > 0 ? 'kxc-qp-focal-focus' : 'kxc-qp-focal-plain'
            }
          >
            {ancestors.length > 0 && (
              <div className="kxc-qp-focal-badge-row">
                <span className="kxc-qp-current-badge">
                  🎯 {qp.currentPostBadge}
                </span>
                {(effectiveAuthor.screenName || effectiveAuthor.restId) && (
                  <span className="muted">
                    @{effectiveAuthor.screenName || effectiveAuthor.restId}
                  </span>
                )}
              </div>
            )}

          {/* X Longform Article Card */}
          {liveTweet.articleTitle && (
            <div className="kxc-qp-article-card">
              <Pill kind="neutral">📄 {qp.articleBadge}</Pill>
              <div className="kxc-qp-article-title">
                {liveTweet.articleTitle}
              </div>
              {liveTweet.articlePreview && (
                <div className="kxc-qp-article-preview">
                  {liveTweet.articlePreview}
                </div>
              )}
            </div>
          )}

          {/* Full Un-truncated Tweet Copy */}
          {displayMainText && (
            <div className="kxc-qp-text" data-kxc-qp-text="true">
              <RichTweetText
                text={displayMainText}
                urlMap={liveTweet.urlMap}
                fallbackUrls={
                  isPureRetweet
                    ? (liveTweet.retweetedUrls ?? liveTweet.urls)
                    : liveTweet.urls
                }
                onOpenUrl={(url) => void handleOpenBackground(url, false)}
              />
            </div>
          )}

          {/* Fully Expanded Media Stack (0ms DOM Photo Reuse + Live Video Bridge) */}
          {mediaItems.length > 0 && (
            <MediaGallery
              key={effectiveTweetId}
              items={mediaItems}
              qp={qp}
              autoPlayMedia
              photoCache={request.photoCache}
              handoff={request.videoHandoff}
              videoHandoffs={request.videoHandoffs}
              downloadPrefix={`${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}`}
              closeOnRightClick={closeOnRightClick}
              onDownloadToast={() => onToast('success', qp.downloadingToast)}
              onOpenLightbox={setLightbox}
              onCinemaChange={handleCinemaChange}
              onSyncExternalTime={recordExternalVideoTime}
            />
          )}

          {/* Unwound Destination URLs */}
          {request.postXRay.unwoundUrls.length > 0 && (
            <div className="kxc-unwound-list" style={{ marginTop: 2 }}>
              {request.postXRay.unwoundUrls.slice(0, 3).map((u) => (
                <div key={u.url} className="kxc-unwound-item">
                  <a
                    href={u.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kxc-unwound-link"
                    onClick={(e) => {
                      e.preventDefault();
                      void handleOpenBackground(u.url, false);
                    }}
                  >
                    <ExternalLink size={11} style={{ flexShrink: 0 }} />
                    <span className="ellipsis">{u.url}</span>
                  </a>
                  {u.isAffiliate && u.affiliateHint && (
                    <span className="kxc-unwound-tag affiliate">
                      ⚠️ {px.affiliateParamTag(u.affiliateHint)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          </div>

          {/* Quoted Post Full Card */}
          {(liveTweet.quotedText ||
            liveTweet.quotedCardText ||
            (liveTweet.quotedMediaItems?.length ?? 0) > 0) && (
            <div
              className={`kxc-qp-quote-card${liveTweet.quotedTweetId && onNavigateTweet ? ' interactive' : ''}`}
              data-kxc-qp-quote="true"
              onClick={(e) => {
                if (!liveTweet.quotedTweetId || !onNavigateTweet) return;
                const t = e.target as HTMLElement | null;
                if (
                  t?.closest?.(
                    'a, button, video, input, [data-kxc-qp-media="true"]'
                  )
                ) {
                  return;
                }
                if (hasNonEmptyTextSelection(rootRef.current)) return;
                const qt = buildQuotedTweetForPeek();
                if (qt) navigateToTweetInPlace(qt);
              }}
            >
              <div className="kxc-qp-sub-head">
                {liveTweet.quotedAuthor && (
                  <UserAvatar author={liveTweet.quotedAuthor} size={20} />
                )}
                <span>{qp.quotedPostLabel}</span>
                {liveTweet.quotedAuthor?.screenName && (
                  <strong>@{liveTweet.quotedAuthor.screenName}</strong>
                )}
                {liveTweet.quotedTweetId && onNavigateTweet && (
                  <button
                    type="button"
                    className="kxc-qp-peek-chip"
                    data-kxc-qp-action="peek-quote"
                    style={{ marginLeft: 'auto' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const qt = buildQuotedTweetForPeek();
                      if (qt) navigateToTweetInPlace(qt);
                    }}
                  >
                    {qp.peekInsideBtn}
                  </button>
                )}
                {liveTweet.quotedTweetId && (
                  <a
                    href={buildCleanTweetUrl(
                      liveTweet.quotedAuthor?.screenName,
                      liveTweet.quotedTweetId
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kxc-qp-inline-link"
                    style={
                      onNavigateTweet ? { marginLeft: 4 } : undefined
                    }
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void handleOpenBackground(
                        buildCleanTweetUrl(
                          liveTweet.quotedAuthor?.screenName,
                          liveTweet.quotedTweetId!
                        ),
                        true
                      );
                    }}
                  >
                    ↗
                  </a>
                )}
              </div>
              {liveTweet.quotedText && (
                <div className="kxc-qp-sub-text">
                  <RichTweetText
                    text={stripTrailingTcoNoise(
                      liveTweet.quotedText,
                      Boolean(liveTweet.quotedMediaItems?.length)
                    )}
                    urlMap={liveTweet.urlMap}
                    fallbackUrls={liveTweet.quotedUrls}
                    onOpenUrl={(url) => void handleOpenBackground(url, false)}
                  />
                </div>
              )}
              {liveTweet.quotedMediaItems &&
                liveTweet.quotedMediaItems.length > 0 && (
                  <MediaGallery
                    key={`quote-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    items={liveTweet.quotedMediaItems}
                    qp={qp}
                    autoPlayMedia={!mainHasAnyVideo}
                    photoCache={request.quotedPhotoCache}
                    handoff={request.quotedVideoHandoff}
                    videoHandoffs={request.quotedVideoHandoffs}
                    downloadPrefix={`${liveTweet.quotedAuthor?.screenName || 'quote'}-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    closeOnRightClick={closeOnRightClick}
                    onDownloadToast={() =>
                      onToast('success', qp.downloadingToast)
                    }
                    onOpenLightbox={setLightbox}
                    onCinemaChange={handleCinemaChange}
                    onSyncExternalTime={recordExternalVideoTime}
                  />
                )}
            </div>
          )}

          {/* Compact Telemetry Strip */}
          <div className="kxc-qp-telemetry-row">
            <span>👁 {formatCount(effectiveViews, locale)}</span>
            <span>·</span>
            <span>❤️ {formatCount(effectiveLikes, locale)}</span>
            <span>·</span>
            <span>
              🔖 {formatCount(effectiveBookmarks, locale)} (
              {request.postXRay.bookmarkRatioDisplay})
            </span>
            <span>·</span>
            <span>💬 {formatCount(effectiveReplies, locale)}</span>
            <span>·</span>
            <span>⚡ {request.postXRay.velocityDisplay}</span>
            <span>·</span>
            <span>📈 {request.postXRay.reachDisplay}</span>
          </div>

          {/* Layer 2: Author Self-Thread & Purified Replies (with User Avatars) */}
          {!isAlreadyOnThisFocalPage && onQueryTweetDetail && (
            <div className="kxc-qp-thread-section" data-kxc-qp-thread="true">
              {!threadResult && !loadingThread && !threadError && (
                <>
                  {rateLimitedAuto && (
                    <div className="kxc-qp-rate-note">
                      {qp.rateLimitedNotice}
                    </div>
                  )}
                  <button
                    type="button"
                    className="kxc-qp-load-btn"
                    data-kxc-qp-action="load-thread"
                    onClick={() => void loadThread('manual')}
                  >
                    <MessageSquare size={14} />
                    <span>{qp.loadThreadBtn(effectiveReplies)}</span>
                  </button>
                </>
              )}

              {loadingThread && (
                <div className="kxc-qp-loading">{qp.loadingThread}</div>
              )}

              {threadError && !loadingThread && (
                <div className="kxc-qp-error-row">
                  <span>{qp.loadFailed(threadError)}</span>
                  <Button
                    variant="sm"
                    onClick={() => void loadThread('manual')}
                  >
                    {qp.retryBtn}
                  </Button>
                </div>
              )}

              {threadResult && (
                <div className="kxc-qp-thread-results">
                  {/* Author Self-Thread */}
                  {threadResult.selfThread.length > 0 && (
                    <div className="kxc-qp-thread-group">
                      <div className="kxc-qp-section-head">
                        <span className="kxc-qp-section-title">
                          🧵 {qp.selfThreadHeading(threadResult.selfThread.length)}
                        </span>
                        <button
                          type="button"
                          className="kxc-qp-peek-chip"
                          data-kxc-qp-action="copy-thread"
                          onClick={() => void handleCopyAuthorThread()}
                        >
                          <Copy size={11.5} />
                          <span>{qp.copyThreadBtn}</span>
                        </button>
                      </div>
                      {threadResult.selfThread.map((st, idx) => (
                        <div
                          key={st.tweetId}
                          className="kxc-qp-thread-item self"
                        >
                          <UserAvatar author={st.author} size={34} />
                          <div className="kxc-qp-reply-col">
                            <div className="kxc-qp-reply-meta">
                              <span className="kxc-qp-thread-step">
                                #{idx + 2}
                              </span>
                              <strong>
                                {st.author.name || `@${st.author.screenName}`}
                              </strong>
                              <span className="muted">
                                @{st.author.screenName}
                              </span>
                              {st.createdAtMs && (
                                <span className="muted">
                                  · {formatTimestampAge(st.createdAtMs, locale)}
                                </span>
                              )}
                            </div>
                            <div className="kxc-qp-reply-text">
                              <RichTweetText
                                text={stripTrailingTcoNoise(
                                  st.text,
                                  Boolean(st.mediaItems?.length)
                                )}
                                urlMap={st.urlMap}
                                fallbackUrls={st.urls}
                                onOpenUrl={(url) =>
                                  void handleOpenBackground(url, false)
                                }
                              />
                            </div>
                            {st.mediaItems && st.mediaItems.length > 0 && (
                              <MediaGallery
                                items={st.mediaItems}
                                qp={qp}
                                downloadPrefix={`${st.author.screenName || 'x'}-${st.tweetId}`}
                                closeOnRightClick={closeOnRightClick}
                                onDownloadToast={() =>
                                  onToast('success', qp.downloadingToast)
                                }
                                onOpenLightbox={setLightbox}
                                onCinemaChange={handleCinemaChange}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Purified Reader Replies */}
                  <div className="kxc-qp-thread-group">
                    <div className="kxc-qp-section-head">
                      <span className="kxc-qp-section-title">
                        💬 {qp.cleanRepliesHeading(threadResult.cleanReplies.length)}
                      </span>
                      <button
                        type="button"
                        className="kxc-qp-mode-chip"
                        data-active={String(replyLoadMode === 'auto')}
                        onClick={toggleReplyLoadMode}
                      >
                        <Sparkles size={11} />
                        <span>
                          {replyLoadMode === 'auto'
                            ? qp.modeToggleAuto
                            : qp.modeToggleOnDemand}
                        </span>
                      </button>
                    </div>
                    {threadResult.cleanReplies.length === 0 ? (
                      <div className="kxc-qp-empty-replies">
                        {qp.noCleanReplies}
                      </div>
                    ) : (
                      threadResult.cleanReplies.map((rep) => (
                        <div key={rep.tweetId} className="kxc-qp-thread-item">
                          <UserAvatar author={rep.author} size={36} />
                          <div className="kxc-qp-reply-col">
                            <div className="kxc-qp-reply-meta">
                              <strong>
                                {rep.author.name || `@${rep.author.screenName}`}
                              </strong>
                              {rep.author.isBlueVerified && (
                                <span
                                  className="kxc-qp-blue-dot sm"
                                  title="X Blue"
                                >
                                  ✓
                                </span>
                              )}
                              <span className="muted">
                                @{rep.author.screenName}
                              </span>
                              {rep.author.followersCount > 0 && (
                                <span className="muted">
                                  ·{' '}
                                  {formatCount(
                                    rep.author.followersCount,
                                    locale
                                  )}
                                </span>
                              )}
                              {rep.createdAtMs && (
                                <span className="muted">
                                  ·{' '}
                                  {formatTimestampAge(rep.createdAtMs, locale)}
                                </span>
                              )}
                              {rep.favoriteCount > 0 && (
                                <span className="kxc-qp-reply-likes">
                                  ❤️ {formatCount(rep.favoriteCount, locale)}
                                </span>
                              )}
                              {onNavigateTweet && (
                                <button
                                  type="button"
                                  className="kxc-qp-peek-chip"
                                  data-kxc-qp-action="peek-reply"
                                  style={
                                    rep.favoriteCount > 0
                                      ? { marginLeft: 4 }
                                      : { marginLeft: 'auto' }
                                  }
                                  onClick={() => navigateToTweetInPlace(rep)}
                                >
                                  {qp.peekInsideBtn}
                                </button>
                              )}
                            </div>
                            <div className="kxc-qp-reply-text">
                              <RichTweetText
                                text={stripTrailingTcoNoise(
                                  rep.text,
                                  Boolean(rep.mediaItems?.length)
                                )}
                                urlMap={rep.urlMap}
                                fallbackUrls={rep.urls}
                                onOpenUrl={(url) =>
                                  void handleOpenBackground(url, false)
                                }
                              />
                            </div>
                            {rep.mediaItems && rep.mediaItems.length > 0 && (
                              <MediaGallery
                                items={rep.mediaItems}
                                qp={qp}
                                downloadPrefix={`${rep.author.screenName || 'x'}-${rep.tweetId}`}
                                closeOnRightClick={closeOnRightClick}
                                onDownloadToast={() =>
                                  onToast('success', qp.downloadingToast)
                                }
                                onOpenLightbox={setLightbox}
                                onCinemaChange={handleCinemaChange}
                              />
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Aggregated Filtered Spam Summary */}
                  {threadResult.totalHiddenCount > 0 && (
                    <div className="kxc-qp-spam-summary">
                      <button
                        type="button"
                        className="kxc-qp-spam-toggle"
                        aria-expanded={showHiddenSpam}
                        onClick={() => setShowHiddenSpam((v) => !v)}
                      >
                        {qp.hiddenSpamSummary(
                          threadResult.totalHiddenCount,
                          showHiddenSpam
                        )}
                      </button>
                      {showHiddenSpam && (
                        <div className="kxc-qp-spam-list">
                          {threadResult.hiddenReplies.map((hr) => (
                            <div
                              key={hr.tweet.tweetId}
                              className="kxc-qp-spam-row"
                            >
                              <UserAvatar author={hr.tweet.author} size={26} />
                              <div className="kxc-qp-reply-col">
                                <div className="kxc-qp-reply-meta">
                                  <strong>
                                    @{hr.tweet.author.screenName}
                                  </strong>
                                  {hr.reasonText && (
                                    <Pill kind="neutral">{hr.reasonText}</Pill>
                                  )}
                                </div>
                                <div className="kxc-qp-spam-snippet">
                                  {hr.tweet.text.slice(0, 180)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <a
                    href={cleanTweetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kxc-qp-view-all-link"
                    onClick={(e) => {
                      e.preventDefault();
                      void handleOpenBackground(cleanTweetUrl, true);
                    }}
                  >
                    {qp.viewAllOnX}
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4. Active Close Shortcuts & Native Menu Escape Hint Footer */}
        <div className="kxc-qp-footer">
          <span>{qp.footerCloseHint(activeCloseHints)}</span>
          <span>{qp.nativeMenuHint}</span>
        </div>
        </div>
      </div>

      {lightbox && (
        <QuickPeekMediaLightbox
          state={lightbox}
          qp={qp}
          closeOnRightClick={closeOnRightClick}
          closeOnMidOrDblClick={closeOnMidOrDblClick}
          onSelectIndex={(nextIdx) =>
            setLightbox((prev) =>
              prev ? { ...prev, index: nextIdx } : null
            )
          }
          onDownloadMedia={(url, filename) => {
            void triggerMediaDownload(url, filename);
          }}
          onClose={() => setLightbox(null)}
          onToast={onToast}
        />
      )}
    </>
  );
}

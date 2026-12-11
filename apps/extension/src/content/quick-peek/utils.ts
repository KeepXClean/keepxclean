import {
  isSafeTwimgMediaUrl,
  type ExtractedMediaItem,
} from '@keepxclean/shared';
import { command } from '../../services/client';
import type { QuickPeekPhotoCacheEntry } from '../dom-controller';

export function isSafeHttpsAvatarUrl(raw: string | undefined): raw is string {
  if (!raw || typeof raw !== 'string' || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isSafeHttpUrl(raw: string | undefined): raw is string {
  if (!raw || typeof raw !== 'string' || raw.length > 2048) return false;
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

export function toCrispAvatarUrl(raw: string): string {
  if (raw.includes('pbs.twimg.com/profile_images/')) {
    return raw.replace(/_normal(\.[a-zA-Z0-9]+(?:\?.*)?)$/, '_bigger$1');
  }
  return raw;
}

export function formatAgeShort(ageMinutes: number, locale: string): string {
  const units =
    locale === 'zh-TW'
      ? { m: '分鐘', h: '小時', d: '天', y: '年' }
      : locale.startsWith('zh')
        ? { m: '分钟', h: '小时', d: '天', y: '年' }
        : locale === 'ja'
          ? { m: '分', h: '時間', d: '日', y: '年' }
          : locale === 'ko'
            ? { m: '분', h: '시간', d: '일', y: '년' }
            : { m: 'm', h: 'h', d: 'd', y: 'y' };
  if (!Number.isFinite(ageMinutes) || ageMinutes < 1) {
    return `1${units.m}`;
  }
  if (ageMinutes < 60) {
    const m = Math.round(ageMinutes);
    return `${m}${units.m}`;
  }
  const hours = ageMinutes / 60;
  if (hours < 24) {
    const h = Math.round(hours * 10) / 10;
    const hStr =
      h >= 10 ? String(Math.round(h)) : String(h).replace(/\.0$/, '');
    return `${hStr}${units.h}`;
  }
  const days = Math.round(hours / 24);
  if (days < 365) {
    return `${days}${units.d}`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years}${units.y}`;
}

export function formatTimestampAge(
  createdAtMs: number | undefined,
  locale: string
): string {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) return '';
  const ageMin = Math.max(0.5, (Date.now() - createdAtMs) / 60_000);
  return formatAgeShort(ageMin, locale);
}

export function lookupTcoInMap(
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
  const httpVariant = tcoUrl.replace(/^https:\/\//i, 'http://');
  if (Object.prototype.hasOwnProperty.call(urlMap, httpVariant)) {
    return urlMap[httpVariant];
  }
  return undefined;
}

export function splitBalancedTrailingPunctuation(rawUrl: string): {
  cleanUrl: string;
  trailing: string;
} {
  let clean = rawUrl;
  let trailing = '';
  const closingPairs: Record<string, string> = {
    ')': '(',
    ']': '[',
    '}': '{',
  };
  while (clean.length > 0) {
    const last = clean[clean.length - 1]!;
    if (/[.,;:!?'"”’`~，。！？；：、（）【】《》「」『』]/.test(last)) {
      trailing = last + trailing;
      clean = clean.slice(0, -1);
      continue;
    }
    const opener = closingPairs[last];
    if (opener) {
      let openCount = 0;
      let closeCount = 0;
      for (const ch of clean) {
        if (ch === opener) openCount += 1;
        else if (ch === last) closeCount += 1;
      }
      if (closeCount > openCount) {
        trailing = last + trailing;
        clean = clean.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return { cleanUrl: clean, trailing };
}

export function stripTrailingTcoNoise(
  rawText: string,
  hasMediaOrQuoteOrArticle: boolean,
  urlMap?: Record<string, string>,
  hiddenTcoUrls?: string[]
): string {
  if (!rawText) return '';
  let cleaned = rawText;

  if (hiddenTcoUrls && hiddenTcoUrls.length > 0) {
    const hiddenSet = new Set(
      hiddenTcoUrls.map((u) => u.replace(/^http:\/\//i, 'https://'))
    );
    cleaned = cleaned.replace(
      /\s*https?:\/\/t\.co\/[a-zA-Z0-9]+/gi,
      (match) => {
        const bare = match.trim().replace(/^http:\/\//i, 'https://');
        return hiddenSet.has(bare) ? '' : match;
      }
    );
  } else if (hasMediaOrQuoteOrArticle) {
    // Strip only trailing t.co placeholders that are NOT mapped to real external links in urlMap
    let prev: string;
    do {
      prev = cleaned;
      cleaned = cleaned.replace(
        /\s*(https?:\/\/t\.co\/[a-zA-Z0-9]+)\s*$/i,
        (full, tco: string) => (lookupTcoInMap(tco, urlMap) ? full : '')
      );
    } while (cleaned !== prev);
  }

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
  const trimmedId = String(tweetId ?? '').trim();
  const safeId = /^[a-zA-Z0-9_-]{1,64}$/.test(trimmedId)
    ? trimmedId
    : encodeURIComponent(trimmedId || '0');
  return `https://x.com/${safeHandle}/status/${safeId}`;
}

export function formatReadableUrlLabel(rawUrl: string): string {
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

export function triggerTextFileDownload(
  content: string,
  filename: string,
  mimeType = 'text/markdown;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
}

export async function triggerMediaDownload(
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

const activeVideoMuteGuards = new WeakMap<HTMLVideoElement, () => void>();

export function disarmVideoMuteGuard(el: HTMLVideoElement | undefined): void {
  if (!el) return;
  const prev = activeVideoMuteGuards.get(el);
  if (prev) {
    activeVideoMuteGuards.delete(el);
    prev();
  }
}

export function guardVideoMuteAfterClose(
  el: HTMLVideoElement,
  restoreZeroVolume = false,
  durationMs = 340
): void {
  if (typeof window === 'undefined' || !el.isConnected) return;
  disarmVideoMuteGuard(el);
  try {
    el.muted = true;
    if (restoreZeroVolume) {
      el.volume = 0;
    }
  } catch {
    return;
  }

  const nowMs = () =>
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const armedAt = nowMs();
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cleanup = () => {
    if (!active) return;
    active = false;
    if (activeVideoMuteGuards.get(el) === cleanup) {
      activeVideoMuteGuards.delete(el);
    }
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    el.removeEventListener('volumechange', enforceMute, true);
    window.removeEventListener('pointerdown', onFreshUserIntent, true);
    window.removeEventListener('keydown', onFreshUserIntent, true);
  };

  const enforceMute = () => {
    if (!active || !el.isConnected) return;
    if (!el.muted) {
      try {
        el.muted = true;
      } catch {
        // Ignore read-only media error
      }
    }
    if (restoreZeroVolume && el.volume !== 0) {
      try {
        el.volume = 0;
      } catch {
        // Ignore read-only media error
      }
    }
  };

  const onFreshUserIntent = (e: Event) => {
    if (e.isTrusted && nowMs() - armedAt < 70) return;
    cleanup();
  };

  activeVideoMuteGuards.set(el, cleanup);
  el.addEventListener('volumechange', enforceMute, true);
  window.addEventListener('pointerdown', onFreshUserIntent, true);
  window.addEventListener('keydown', onFreshUserIntent, true);
  timer = setTimeout(cleanup, durationMs);
}

export function canLiveCaptureVideo(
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

export function formatMediaClock(sec: number): string {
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

export function mergeStableMediaItems(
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

export function buildProgressiveHdPhotoUrl(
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

const SPLIT_RIGHT_FRACTION_KEY = 'kxc_qp_split_right_frac_v1';

export function readStoredSplitRightFraction(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(SPLIT_RIGHT_FRACTION_KEY);
    if (!raw) return null;
    const num = Number.parseFloat(raw);
    if (!Number.isFinite(num)) return null;
    return Math.min(0.65, Math.max(0.08, num));
  } catch {
    return null;
  }
}

export function writeStoredSplitRightFraction(fraction: number | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (fraction === null) {
      window.localStorage?.removeItem(SPLIT_RIGHT_FRACTION_KEY);
    } else {
      const clamped = Math.min(0.65, Math.max(0.08, fraction));
      window.localStorage?.setItem(
        SPLIT_RIGHT_FRACTION_KEY,
        clamped.toFixed(4)
      );
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function parseVideoTimestampToSeconds(
  raw: string,
  maxDurationSec?: number
): number | null {
  const m = raw.match(/^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)$/);
  if (!m) return null;
  const hrs = m[1] !== undefined ? Number.parseInt(m[1], 10) : 0;
  const mins = Number.parseInt(m[2]!, 10);
  const secs = Number.parseInt(m[3]!, 10);
  if (
    !Number.isFinite(hrs) ||
    !Number.isFinite(mins) ||
    !Number.isFinite(secs) ||
    hrs > 12 ||
    mins > 59 ||
    secs > 59
  ) {
    return null;
  }
  // When hours are present, require two-digit minutes (e.g. 1:05:20) to avoid matching version numbers or ratios
  if (m[1] !== undefined && m[2]!.length < 2) {
    return null;
  }
  const totalSec = hrs * 3600 + mins * 60 + secs;
  if (
    typeof maxDurationSec === 'number' &&
    Number.isFinite(maxDurationSec) &&
    maxDurationSec > 0 &&
    totalSec > Math.ceil(maxDurationSec)
  ) {
    return null;
  }
  return totalSec;
}

export async function copyVideoFrameToClipboard(
  videoEl: HTMLVideoElement
): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    throw new Error('Clipboard image API unavailable');
  }
  const w = videoEl.videoWidth;
  const h = videoEl.videoHeight;
  if (!w || !h) {
    throw new Error('Video frame not ready');
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }
  ctx.drawImage(videoEl, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error('Frame encode failed'));
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export async function copyImageUrlsToClipboard(urls: string[]): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    throw new Error('Clipboard image API unavailable');
  }
  let fetchedBlob: Blob | null = null;
  for (const url of urls) {
    if (!url || !isSafeTwimgMediaUrl(url)) continue;
    try {
      const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (resp.ok) {
        fetchedBlob = await resp.blob();
        break;
      }
    } catch {
      // Try next URL candidate
    }
  }
  if (!fetchedBlob) {
    throw new Error('Failed to fetch image');
  }
  if (fetchedBlob.type === 'image/png') {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': fetchedBlob }),
    ]);
    return;
  }
  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    const objUrl = URL.createObjectURL(fetchedBlob!);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth || img.width);
      canvas.height = Math.max(1, img.naturalHeight || img.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error('PNG conversion failed'));
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objUrl;
  });
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': pngBlob }),
  ]);
}

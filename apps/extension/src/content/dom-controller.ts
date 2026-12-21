import {
  computeAuthorContentDiet,
  DEFAULT_SNIPER_MAX_LATENCY_SECONDS,
  evaluateAuthorProfile,
  evaluateAuthorXRay,
  evaluateTweet,
  evaluateTweetXRay,
  INLINE_NEWBIE_MAX_AGE_DAYS,
  isSafeTwimgMediaUrl,
  mergeAuthors,
  RESERVED_X_PATHS,
  resolveLocale,
  SessionCopypastaTracker,
  SlidingWindowTracker,
  ThreadDuplicateTracker,
  toTopSignalEntry,
  type AuthorContentDiet,
  type AuthorXRayReport,
  type CopypastaSourceInfo,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedCommunityNote,
  type ExtractedLinkCard,
  type ExtractedMediaItem,
  type ExtractedPoll,
  type ExtractedTweet,
  type FilterConfig,
  type FocalTweetAuthor,
  type HandleHistoryRecord,
  type InterceptionDecision,
  type NativeTweetActionKind,
  type PostXRayReport,
  type ProtectedAnchor,
  type TopSignalEntry,
} from '@keepxclean/shared';
import { resolveEffectiveAccountNote } from './QuickTagPopover';
import { detectXPageDark } from '../ui/theme';
import {
  buildLeftNavHideCss,
  buildSidebarPremiumHideCss,
  leftNavHideAttr,
  tagLeftNavProfileLink,
} from './ui-clean-css';

export interface InlineItem {
  id: string;
  container: HTMLElement;
  kind: 'quick' | 'collapse' | 'profile' | 'nav' | 'badge' | 'hovercard';
  author?: ExtractedAuthor;
  tweet?: ExtractedTweet;
  decision?: InterceptionDecision;
  xray?: AuthorXRayReport;
  postXRay?: PostXRayReport;
  diet?: AuthorContentDiet;
  showBaseTelemetry?: boolean;
  expanded?: boolean;
  badges?: string[];
  hasCrowdBadge?: boolean;
  isSelf?: boolean;
  hasGrokGap?: boolean;
  toggle?: () => void;
}

export interface QuickPeekVideoHandoff {
  element: HTMLVideoElement;
  initialTime: number;
  initialMuted: boolean;
  initialVolume: number;
  initialPlaybackRate: number;
  wasPlaying: boolean;
  snapshotPosterUrl?: string;
}

export interface QuickPeekPhotoCacheEntry {
  cachedUrl: string;
  mediaId: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

export function extractTwimgMediaId(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  const m = rawUrl.match(/pbs\.twimg\.com\/media\/([A-Za-z0-9_-]{3,64})/i);
  return m?.[1] ?? '';
}

export interface QuickPeekMediaTrigger {
  kind: 'video' | 'photo';
  scope: 'focal' | 'quote';
  index: number;
  autoUnmute?: boolean;
}

export interface QuickPeekTargetInfo {
  tweet: ExtractedTweet;
  author: ExtractedAuthor;
  decision?: InterceptionDecision;
  xray?: AuthorXRayReport;
  postXRay?: PostXRayReport;
  isSelf: boolean;
  isCollapsedBar: boolean;
  toggleCollapse?: () => void;
  cachedAvatarUrl?: string;
  photoCache?: QuickPeekPhotoCacheEntry[];
  quotedPhotoCache?: QuickPeekPhotoCacheEntry[];
  videoHandoff?: QuickPeekVideoHandoff;
  videoHandoffs?: QuickPeekVideoHandoff[];
  quotedVideoHandoff?: QuickPeekVideoHandoff;
  quotedVideoHandoffs?: QuickPeekVideoHandoff[];
  mediaTrigger?: QuickPeekMediaTrigger;
}

function captureDomVideoHandoff(
  videoEl: HTMLVideoElement | undefined
): QuickPeekVideoHandoff | undefined {
  if (!videoEl) return undefined;
  const initialTime =
    Number.isFinite(videoEl.currentTime) && videoEl.currentTime > 0
      ? videoEl.currentTime
      : 0;
  const initialVolume = Number.isFinite(videoEl.volume)
    ? Math.min(1, Math.max(0, videoEl.volume))
    : 1;
  const initialMuted = Boolean(videoEl.muted || initialVolume === 0);
  const initialPlaybackRate =
    Number.isFinite(videoEl.playbackRate) && videoEl.playbackRate > 0
      ? videoEl.playbackRate
      : 1;
  const wasPlaying = !videoEl.paused && !videoEl.ended;

  let snapshotPosterUrl: string | undefined;
  const hasDirectCaptureStream =
    typeof (videoEl as HTMLVideoElement & { captureStream?: unknown })
      .captureStream === 'function' &&
    (videoEl.currentSrc || videoEl.src || '').startsWith('blob:');
  if (
    !hasDirectCaptureStream &&
    videoEl.readyState >= 2 &&
    videoEl.videoWidth > 0 &&
    videoEl.videoHeight > 0 &&
    initialTime > 0.05 &&
    typeof document !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    try {
      const scale = Math.min(1, 640 / videoEl.videoWidth);
      const w = Math.max(1, Math.round(videoEl.videoWidth * scale));
      const h = Math.max(1, Math.round(videoEl.videoHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoEl, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.startsWith('data:image/')) {
          snapshotPosterUrl = dataUrl;
        }
      }
    } catch {
      // Ignore cross-origin tainted canvas errors
    }
  }

  return {
    element: videoEl,
    initialTime,
    initialMuted,
    initialVolume,
    initialPlaybackRate,
    wasPlaying,
    ...(snapshotPosterUrl ? { snapshotPosterUrl } : {}),
  };
}

const NON_QUOTE_ROLE_LINK_ANCESTORS =
  '[data-testid="card.wrapper"], [data-testid="birdwatch-pivot"], [data-testid="cardPoll"]';

function findEnclosingQuoteContainer(
  el: Element,
  article: HTMLElement
): HTMLElement | null {
  const closestArt = el.closest('article');
  if (closestArt && closestArt !== article) {
    return closestArt;
  }
  let cur: Element | null = el.closest('div[role="link"]');
  while (cur && cur !== article && article.contains(cur)) {
    const nonQuoteCard = cur.closest(NON_QUOTE_ROLE_LINK_ANCESTORS);
    if (
      nonQuoteCard &&
      article.contains(nonQuoteCard) &&
      (nonQuoteCard === cur || nonQuoteCard.contains(cur))
    ) {
      cur = nonQuoteCard.parentElement?.closest('div[role="link"]') ?? null;
      continue;
    }
    return cur as HTMLElement;
  }
  return null;
}

function isInsideQuotedTweet(el: Element, article: HTMLElement): boolean {
  return findEnclosingQuoteContainer(el, article) !== null;
}

function getDetailPageFocalTweetId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const m = window.location.pathname.match(/\/status\/(\d+)(?:\/|$)/i);
  return m?.[1];
}

function findEventQuoteContainer(
  rawPath: EventTarget[],
  target: EventTarget | null,
  article: HTMLElement
): HTMLElement | null {
  for (const node of rawPath) {
    if (node === article) break;
    if (node instanceof Element) {
      const container = findEnclosingQuoteContainer(node, article);
      if (container) return container;
    }
  }
  if (target instanceof Element) {
    return findEnclosingQuoteContainer(target, article);
  }
  return null;
}

function isPointInsideElementRect(
  el: Element,
  clientX: number,
  clientY: number
): boolean {
  if (clientX === 0 && clientY === 0) return false;
  if (typeof el.getBoundingClientRect !== 'function') return false;
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    clientX >= r.left &&
    clientX <= r.right &&
    clientY >= r.top &&
    clientY <= r.bottom
  );
}

function detectClickedMediaTrigger(
  event: MouseEvent | undefined,
  targetArticle: HTMLElement,
  primaryDomVideos: HTMLVideoElement[],
  quotedDomVideos: HTMLVideoElement[],
  primaryPhotoImgs: HTMLImageElement[],
  quotedPhotoImgs: HTMLImageElement[],
  tweet: ExtractedTweet,
  autoUnmuteEnabled: boolean
): QuickPeekMediaTrigger | undefined {
  if (!event) return undefined;
  const rawPath =
    typeof event.composedPath === 'function'
      ? event.composedPath()
      : event.target
        ? [event.target]
        : [];

  const resolveVideoTrigger = (
    videoEl: HTMLVideoElement,
    scope: 'focal' | 'quote',
    domList: HTMLVideoElement[]
  ): QuickPeekMediaTrigger => {
    const domIdx = Math.max(0, domList.indexOf(videoEl));
    const scopeItems =
      scope === 'quote'
        ? (tweet.quotedMediaItems ?? [])
        : (tweet.mediaItems ?? []);
    const videoItems = scopeItems.filter(
      (it) => it.type === 'video' || it.type === 'animated_gif'
    );
    const matchedItem = videoItems[domIdx] ?? videoItems[0];
    const isGif =
      matchedItem?.type === 'animated_gif' ||
      (videoEl.currentSrc || videoEl.src || '').includes('/tweet_video/');
    return {
      kind: 'video',
      scope,
      index: matchedItem ? Math.min(domIdx, Math.max(0, videoItems.length - 1)) : domIdx,
      ...(autoUnmuteEnabled && !isGif ? { autoUnmute: true } : {}),
    };
  };

  const resolvePhotoTrigger = (
    imgEl: HTMLImageElement,
    scope: 'focal' | 'quote',
    domList: HTMLImageElement[]
  ): QuickPeekMediaTrigger => {
    const domIdx = Math.max(0, domList.indexOf(imgEl));
    const scopeItems =
      scope === 'quote'
        ? (tweet.quotedMediaItems ?? [])
        : (tweet.mediaItems ?? []);
    const photoItems = scopeItems.filter((it) => it.type === 'photo');
    const clickedMediaId = extractTwimgMediaId(imgEl.currentSrc || imgEl.src);
    let resolvedIdx = domIdx;
    if (clickedMediaId && photoItems.length > 0) {
      const idIdx = photoItems.findIndex(
        (it) => extractTwimgMediaId(it.url) === clickedMediaId
      );
      if (idIdx >= 0) resolvedIdx = idIdx;
    } else if (photoItems.length > 0) {
      resolvedIdx = Math.min(domIdx, photoItems.length - 1);
    }
    return {
      kind: 'photo',
      scope,
      index: resolvedIdx,
    };
  };

  // 1. Direct DOM path match (responsive-web + x-web)
  for (const node of rawPath) {
    if (node === targetArticle) break;
    if (!(node instanceof Element)) continue;
    const tag = node.tagName.toLowerCase();
    const testId = node.getAttribute('data-testid');

    if (tag === 'video') {
      const vid = node as HTMLVideoElement;
      if (quotedDomVideos.includes(vid)) {
        return resolveVideoTrigger(vid, 'quote', quotedDomVideos);
      }
      if (primaryDomVideos.includes(vid)) {
        return resolveVideoTrigger(vid, 'focal', primaryDomVideos);
      }
    }

    if (testId === 'videoPlayer' || testId === 'videoComponent') {
      const innerVid = node.querySelector<HTMLVideoElement>('video');
      if (innerVid) {
        if (quotedDomVideos.includes(innerVid)) {
          return resolveVideoTrigger(innerVid, 'quote', quotedDomVideos);
        }
        if (primaryDomVideos.includes(innerVid)) {
          return resolveVideoTrigger(innerVid, 'focal', primaryDomVideos);
        }
      }
      // Video wrapper matched before <video> hydrated in DOM: fall back to scope ordinal 0
      const scope: 'focal' | 'quote' = isInsideQuotedTweet(node, targetArticle)
        ? 'quote'
        : 'focal';
      const scopeItems =
        scope === 'quote'
          ? (tweet.quotedMediaItems ?? [])
          : (tweet.mediaItems ?? []);
      const firstVid = scopeItems.find(
        (it) => it.type === 'video' || it.type === 'animated_gif'
      );
      if (firstVid) {
        return {
          kind: 'video',
          scope,
          index: 0,
          ...(autoUnmuteEnabled && firstVid.type === 'video'
            ? { autoUnmute: true }
            : {}),
        };
      }
    }

    if (tag === 'img') {
      const img = node as HTMLImageElement;
      if (quotedPhotoImgs.includes(img)) {
        return resolvePhotoTrigger(img, 'quote', quotedPhotoImgs);
      }
      if (primaryPhotoImgs.includes(img)) {
        return resolvePhotoTrigger(img, 'focal', primaryPhotoImgs);
      }
    }

    if (testId === 'tweetPhoto') {
      const innerImg = node.querySelector<HTMLImageElement>('img');
      if (innerImg) {
        if (quotedPhotoImgs.includes(innerImg)) {
          return resolvePhotoTrigger(innerImg, 'quote', quotedPhotoImgs);
        }
        if (primaryPhotoImgs.includes(innerImg)) {
          return resolvePhotoTrigger(innerImg, 'focal', primaryPhotoImgs);
        }
      }
      const scope: 'focal' | 'quote' = isInsideQuotedTweet(node, targetArticle)
        ? 'quote'
        : 'focal';
      const scopePhotos = (
        scope === 'quote'
          ? (tweet.quotedMediaItems ?? [])
          : (tweet.mediaItems ?? [])
      ).filter((it) => it.type === 'photo');
      if (scopePhotos.length > 0) {
        return { kind: 'photo', scope, index: 0 };
      }
    }
  }

  // 2. Coordinate rect fallback (handles x-web transparent overlay divs above <video> / <img>)
  const cx = event.clientX;
  const cy = event.clientY;
  for (const v of quotedDomVideos) {
    if (isPointInsideElementRect(v, cx, cy)) {
      return resolveVideoTrigger(v, 'quote', quotedDomVideos);
    }
  }
  for (const v of primaryDomVideos) {
    if (isPointInsideElementRect(v, cx, cy)) {
      return resolveVideoTrigger(v, 'focal', primaryDomVideos);
    }
  }
  for (const img of quotedPhotoImgs) {
    if (isPointInsideElementRect(img, cx, cy)) {
      return resolvePhotoTrigger(img, 'quote', quotedPhotoImgs);
    }
  }
  for (const img of primaryPhotoImgs) {
    if (isPointInsideElementRect(img, cx, cy)) {
      return resolvePhotoTrigger(img, 'focal', primaryPhotoImgs);
    }
  }
  return undefined;
}

function isTweetArticle(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.tagName !== 'ARTICLE') return false;
  const testId = el.getAttribute('data-testid');
  if (testId === 'tweet') return true;
  if (testId !== null) return false;
  // In x-web, quoted tweets are nested <article> elements inside the outer tweet <article>
  if (el.parentElement?.closest('article')) return false;
  if (el.parentElement?.getAttribute('data-href')?.includes('/status/')) {
    return true;
  }
  if (el.querySelector('[data-post-avatar]')) return true;
  const statusLinks = el.querySelectorAll<HTMLAnchorElement>(
    'a[href*="/status/"]'
  );
  for (const a of statusLinks) {
    if (a.closest('article') === el) return true;
  }
  return false;
}

function isQuickPeekCardArticle(
  el: Element | null | undefined
): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.tagName !== 'ARTICLE') return false;
  if (el.getAttribute('data-testid') === 'notification') return true;
  return isTweetArticle(el);
}

function queryAllTweetArticles(root: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  const candidates = root.querySelectorAll<HTMLElement>('article');
  for (const el of candidates) {
    if (isTweetArticle(el)) out.push(el);
  }
  return out;
}

function findClosestTweetArticle(node: Element | null): HTMLElement | null {
  let cur: Element | null = node?.closest('article') ?? null;
  while (cur) {
    if (isTweetArticle(cur)) return cur;
    cur = cur.parentElement?.closest('article') ?? null;
  }
  return null;
}

function extractArticleStatusHref(article: HTMLElement): string | undefined {
  const ownLinks = Array.from(
    article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')
  ).filter((a) => !isInsideQuotedTweet(a, article));
  const timeLink = ownLinks.find((a) => Boolean(a.querySelector('time')));
  if (timeLink) {
    const href = timeLink.getAttribute('href') ?? undefined;
    if (href && /\/[a-zA-Z0-9_]{1,15}\/status\/\d+/.test(href)) return href;
  }
  const parentDataHref = article.parentElement?.getAttribute('data-href');
  if (
    parentDataHref &&
    /\/[a-zA-Z0-9_]{1,15}\/status\/\d+/.test(parentDataHref)
  ) {
    return parentDataHref;
  }
  const visibleOwnLink = ownLinks.find((a) =>
    Boolean((a.textContent ?? '').trim())
  );
  if (visibleOwnLink) {
    return visibleOwnLink.getAttribute('href') ?? undefined;
  }
  return ownLinks[0]?.getAttribute('href') ?? undefined;
}

function hasSvgIcon(el: Element, iconNames: readonly string[]): boolean {
  const uses = el.querySelectorAll('use');
  for (const u of uses) {
    const href = u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? '';
    for (const name of iconNames) {
      if (href === `#${name}`) return true;
    }
  }
  const svgs = el.querySelectorAll('svg[data-icon]');
  for (const s of svgs) {
    const icon = s.getAttribute('data-icon') ?? '';
    if (iconNames.includes(icon)) return true;
  }
  return false;
}

function findOwnArticleButtonByIcon(
  article: HTMLElement,
  iconNames: readonly string[]
): HTMLElement | null {
  const buttons = article.querySelectorAll<HTMLElement>(
    'button, [role="button"]'
  );
  for (const btn of buttons) {
    if (isInsideQuotedTweet(btn, article)) continue;
    if (hasSvgIcon(btn, iconNames)) return btn;
  }
  return null;
}

function findPrimaryNavElement(): HTMLElement | null {
  const legacy = document.querySelector<HTMLElement>(
    'header nav[role="navigation"]'
  );
  if (legacy) return legacy;
  const navs = document.querySelectorAll<HTMLElement>('nav');
  for (const nav of navs) {
    if (
      nav.querySelector('a[href="/home"]') &&
      (nav.querySelector('a[href="/explore"]') ||
        nav.querySelector('a[href="/notifications"]'))
    ) {
      return nav;
    }
  }
  return null;
}

function isElementVisibleWithin(
  el: HTMLElement,
  boundary: HTMLElement
): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    if (
      cur.hidden ||
      cur.style.display === 'none' ||
      cur.style.visibility === 'hidden'
    ) {
      return false;
    }
    if (typeof getComputedStyle === 'function') {
      try {
        const cs = getComputedStyle(cur);
        if (
          cs.display === 'none' ||
          cs.visibility === 'hidden' ||
          (cs as CSSStyleDeclaration & { contentVisibility?: string })
            .contentVisibility === 'hidden'
        ) {
          return false;
        }
      } catch {
        // Ignore detached or cross-realm computed style errors
      }
    }
    if (cur === boundary) break;
    cur = cur.parentElement;
  }
  return true;
}

function normalizeXPathname(href: string): string {
  const trimmed = href.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.split(/[?#]/)[0]!.toLowerCase().replace(/\/+$/, '');
  }
  try {
    const parsed = new URL(trimmed, 'https://x.com');
    const host = parsed.hostname.toLowerCase().replace(/^(?:www|mobile)\./, '');
    if (host !== 'x.com' && host !== 'twitter.com') return '';
    return parsed.pathname.toLowerCase().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function findXWebProfileAnchor(
  mainEl: HTMLElement,
  handle: string,
  author: ExtractedAuthor
): HTMLElement | undefined {
  const lowerHandle = handle.toLowerCase();
  const isCandidate = (el: HTMLElement): boolean =>
    !el.closest('article') &&
    !el.closest('[data-kxc-ui]') &&
    !el.closest('[role="tablist"]') &&
    isElementVisibleWithin(el, mainEl);

  const statsPaths = new Set([
    `/${lowerHandle}/following`,
    `/${lowerHandle}/followers`,
    `/${lowerHandle}/verified_followers`,
  ]);
  const photoPath = `/${lowerHandle}/photo`;
  let avatarPhotoLink: HTMLElement | undefined;
  for (const a of mainEl.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const path = normalizeXPathname(a.getAttribute('href') ?? '');
    if (statsPaths.has(path)) {
      if (isCandidate(a)) return a;
    } else if (!avatarPhotoLink && path === photoPath) {
      if (isCandidate(a)) avatarPhotoLink = a;
    }
  }

  const expectedAt = `@${lowerHandle}`;
  const maxAtLen = expectedAt.length + 16;
  for (const el of mainEl.querySelectorAll<HTMLElement>('span, div, p, a')) {
    if (el.children.length > 0) continue;
    const rawText = el.textContent;
    if (!rawText || rawText.length > maxAtLen) continue;
    if (rawText.trim().toLowerCase() !== expectedAt) continue;
    if (isCandidate(el)) return el;
  }

  if (avatarPhotoLink) return avatarPhotoLink;

  const expectedName = author.name.trim().toLowerCase();
  for (const h1 of mainEl.querySelectorAll<HTMLElement>('h1')) {
    if (
      h1.classList.contains('sr-only') ||
      h1.closest('.sr-only, header, [data-page-header]')
    ) {
      continue;
    }
    const text = (h1.textContent ?? '').trim().toLowerCase();
    const matchesName =
      expectedName.length >= 3
        ? text.includes(expectedName)
        : expectedName.length > 0 && text === expectedName;
    if (
      text &&
      (text === lowerHandle || text === expectedAt || matchesName) &&
      isCandidate(h1)
    ) {
      return h1;
    }
  }

  return undefined;
}

function resolveXWebProfileMount(
  mainEl: HTMLElement,
  handle: string,
  author: ExtractedAuthor
): { targetParent: HTMLElement; beforeNode: HTMLElement } | undefined {
  const profileAnchor = findXWebProfileAnchor(mainEl, handle, author);
  if (!profileAnchor) return undefined;

  const isFollowingAnchor = (el: HTMLElement): boolean =>
    Boolean(
      profileAnchor.compareDocumentPosition(el) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ) &&
    !el.contains(profileAnchor) &&
    !profileAnchor.contains(el);

  const profileTablist = Array.from(
    mainEl.querySelectorAll<HTMLElement>('[role="tablist"]')
  ).find(
    (el) =>
      !el.closest('article') &&
      !el.closest('[data-kxc-ui]') &&
      isFollowingAnchor(el) &&
      isElementVisibleWithin(el, mainEl)
  );

  const mountTarget =
    profileTablist ??
    Array.from(
      mainEl.querySelectorAll<HTMLElement>('.outline-focus, section')
    ).find(
      (el) =>
        !el.closest('article') &&
        !el.closest('[data-kxc-ui]') &&
        isFollowingAnchor(el) &&
        isElementVisibleWithin(el, mainEl)
    );

  if (!mountTarget) return undefined;

  // Walk up from the profile tablist/timeline container and stop at the lowest
  // common ancestor shared with profileAnchor so we never overshoot an outer
  // route wrapper <div> and mount above the sticky profile top header.
  let tabWrapper: HTMLElement = mountTarget;
  while (
    tabWrapper.parentElement &&
    tabWrapper.parentElement !== mainEl &&
    !tabWrapper.parentElement.contains(profileAnchor)
  ) {
    tabWrapper = tabWrapper.parentElement;
  }

  const targetParent = tabWrapper.parentElement;
  if (
    !targetParent ||
    !mainEl.contains(targetParent) ||
    tabWrapper.contains(profileAnchor)
  ) {
    return undefined;
  }

  return { targetParent, beforeNode: tabWrapper };
}

function isExternalTimelineAnchor(anchor: HTMLAnchorElement): boolean {
  if (
    anchor.closest(
      '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="videoComponent"]'
    ) ||
    anchor.querySelector('img[src*="pbs.twimg.com/media/"], video')
  ) {
    return false;
  }
  const rawHref = anchor.getAttribute('href')?.trim() ?? '';
  if (!rawHref || rawHref.startsWith('/') || rawHref.startsWith('#')) {
    return false;
  }
  if (/^mailto:/i.test(rawHref)) {
    return true;
  }
  try {
    const parsed = new URL(rawHref, 'https://x.com');
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^(?:www|mobile)\./, '');
    return host !== 'x.com' && host !== 'twitter.com';
  } catch {
    return false;
  }
}

function captureDomPhotoEntries(
  imgs: HTMLImageElement[]
): QuickPeekPhotoCacheEntry[] {
  const out: QuickPeekPhotoCacheEntry[] = [];
  const seenUrls = new Set<string>();
  for (const img of imgs) {
    const rawSrc = (img.currentSrc || img.src || '').trim();
    if (!rawSrc || !isSafeTwimgMediaUrl(rawSrc) || seenUrls.has(rawSrc)) {
      continue;
    }
    if (
      rawSrc.includes('/profile_images/') ||
      rawSrc.includes('/emoji/') ||
      img.closest('[data-testid="Tweet-User-Avatar"], .x-avatar')
    ) {
      continue;
    }
    seenUrls.add(rawSrc);
    const nw =
      Number.isFinite(img.naturalWidth) && img.naturalWidth > 0
        ? Math.round(img.naturalWidth)
        : undefined;
    const nh =
      Number.isFinite(img.naturalHeight) && img.naturalHeight > 0
        ? Math.round(img.naturalHeight)
        : undefined;
    out.push({
      cachedUrl: rawSrc,
      mediaId: extractTwimgMediaId(rawSrc),
      ...(nw ? { naturalWidth: nw } : {}),
      ...(nh ? { naturalHeight: nh } : {}),
    });
  }
  return out;
}

const NUMERIC_UID_RE = /^\d{1,25}$/;
const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return false;
  }
  return Object.prototype.toString.call(value) === '[object Object]';
}

function hasOnlyOwnDataProps(obj: object): boolean {
  if (Object.getOwnPropertySymbols(obj).length > 0) return false;
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (PROTO_POLLUTION_KEYS.has(key)) {
      return false;
    }
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (desc && (desc.get !== undefined || desc.set !== undefined)) {
      return false;
    }
  }
  return true;
}

function readOwnData(
  obj: object,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (desc === undefined) return { ok: true, value: undefined };
  if (desc.get !== undefined || desc.set !== undefined || !('value' in desc)) {
    return { ok: false };
  }
  return { ok: true, value: desc.value };
}

function safeObjectKeys(obj: object): string[] {
  try {
    return Object.keys(obj);
  } catch {
    return [];
  }
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isOptionalNumber(value: unknown): boolean {
  return (
    value === undefined || (typeof value === 'number' && Number.isFinite(value))
  );
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

const VALID_TWEET_SCENES = new Set<string>([
  'timeline',
  'reply',
  'search',
  'profile',
  'bookmarks',
  'notifications',
]);
const VALID_TIMELINE_FEEDS = new Set<string>([
  'for_you',
  'following',
  'lists',
  'communities',
  'explore',
]);

function isStringArray(value: unknown): value is string[] {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    !hasOnlyOwnDataProps(value)
  ) {
    return false;
  }
  for (let i = 0; i < value.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(value, i);
    if (!desc || !('value' in desc) || typeof desc.value !== 'string') {
      return false;
    }
  }
  return true;
}

function isValidFocalAuthor(value: unknown): value is FocalTweetAuthor {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  return (
    typeof value.restId === 'string' &&
    /^[a-zA-Z0-9_-]{1,64}$/.test(value.restId) &&
    !(value.restId in Object.prototype) &&
    value.restId !== 'prototype' &&
    typeof value.screenName === 'string' &&
    typeof value.name === 'string' &&
    (value.followersCount === undefined ||
      (typeof value.followersCount === 'number' &&
        Number.isFinite(value.followersCount)))
  );
}

function isValidAuthor(value: unknown): value is ExtractedAuthor {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  return (
    typeof value.restId === 'string' &&
    /^[a-zA-Z0-9_-]{1,64}$/.test(value.restId) &&
    !(value.restId in Object.prototype) &&
    value.restId !== 'prototype' &&
    typeof value.screenName === 'string' &&
    typeof value.name === 'string' &&
    typeof value.bio === 'string' &&
    isStringArray(value.bioUrls) &&
    isOptionalString(value.avatarUrl) &&
    isOptionalString(value.createdAt) &&
    isOptionalNumber(value.followersCount) &&
    isOptionalNumber(value.friendsCount) &&
    isOptionalNumber(value.statusesCount) &&
    isOptionalNumber(value.dailyTweetRate) &&
    isOptionalNumber(value.accountAgeDays) &&
    isOptionalNumber(value.followRatio) &&
    isOptionalNumber(value.mediaCount) &&
    isOptionalNumber(value.favouritesCount) &&
    isOptionalBoolean(value.isBlueVerified) &&
    isOptionalBoolean(value.following) &&
    isOptionalBoolean(value.followedBy) &&
    isOptionalString(value.verifiedType) &&
    isOptionalBoolean(value.defaultProfileImage) &&
    isOptionalNumber(value.listedCount) &&
    isOptionalString(value.affiliatedLabel) &&
    isOptionalString(value.parodyLabel) &&
    isOptionalString(value.professionalCategory) &&
    isOptionalString(value.avatarDhash)
  );
}

function isValidMediaArray(value: unknown): value is ExtractedMediaItem[] {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    !hasOnlyOwnDataProps(value) ||
    value.length > 16
  ) {
    return false;
  }
  for (let i = 0; i < value.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(value, i);
    if (!desc || !('value' in desc)) return false;
    const item = desc.value;
    if (!isPlainObject(item) || !hasOnlyOwnDataProps(item)) return false;
    if (
      (item.type !== 'photo' &&
        item.type !== 'video' &&
        item.type !== 'animated_gif') ||
      !isSafeTwimgMediaUrl(item.url) ||
      (item.origUrl !== undefined && !isSafeTwimgMediaUrl(item.origUrl)) ||
      (item.videoUrl !== undefined && !isSafeTwimgMediaUrl(item.videoUrl)) ||
      !isOptionalNumber(item.durationMs) ||
      !isOptionalNumber(item.width) ||
      !isOptionalNumber(item.height) ||
      !isOptionalString(item.alt)
    ) {
      return false;
    }
  }
  return true;
}

function isValidUrlMap(value: unknown): value is Record<string, string> {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  const keys = safeObjectKeys(value);
  if (keys.length > 40) return false;
  for (const k of keys) {
    const v = value[k];
    if (
      typeof v !== 'string' ||
      v.length > 2048 ||
      !/^https?:\/\//i.test(k) ||
      !/^https?:\/\//i.test(v)
    ) {
      return false;
    }
  }
  return true;
}

function isSafeExternalHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
    return false;
  }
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

function isValidCommunityNote(value: unknown): value is ExtractedCommunityNote {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  if (
    typeof value.text !== 'string' ||
    value.text.length === 0 ||
    value.text.length > 4000 ||
    !isOptionalString(value.shortTitle) ||
    !isOptionalString(value.subtitle)
  ) {
    return false;
  }
  if (value.urls !== undefined) {
    if (
      !Array.isArray(value.urls) ||
      Object.getPrototypeOf(value.urls) !== Array.prototype ||
      !hasOnlyOwnDataProps(value.urls) ||
      value.urls.length > 10
    ) {
      return false;
    }
    for (let i = 0; i < value.urls.length; i++) {
      const desc = Object.getOwnPropertyDescriptor(value.urls, i);
      if (!desc || !('value' in desc)) return false;
      const u = desc.value;
      if (
        !isPlainObject(u) ||
        !hasOnlyOwnDataProps(u) ||
        typeof u.label !== 'string' ||
        u.label.length > 300 ||
        !isSafeExternalHttpUrl(u.url)
      ) {
        return false;
      }
    }
  }
  return true;
}

function isValidPoll(value: unknown): value is ExtractedPoll {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  if (
    !Array.isArray(value.choices) ||
    Object.getPrototypeOf(value.choices) !== Array.prototype ||
    !hasOnlyOwnDataProps(value.choices) ||
    value.choices.length < 2 ||
    value.choices.length > 6 ||
    typeof value.totalVotes !== 'number' ||
    !Number.isFinite(value.totalVotes) ||
    value.totalVotes < 0 ||
    typeof value.isFinal !== 'boolean' ||
    !isOptionalNumber(value.endAtMs)
  ) {
    return false;
  }
  for (let i = 0; i < value.choices.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(value.choices, i);
    if (!desc || !('value' in desc)) return false;
    const c = desc.value;
    if (
      !isPlainObject(c) ||
      !hasOnlyOwnDataProps(c) ||
      typeof c.label !== 'string' ||
      c.label.length > 200 ||
      typeof c.count !== 'number' ||
      !Number.isFinite(c.count) ||
      c.count < 0 ||
      typeof c.pct !== 'number' ||
      !Number.isFinite(c.pct) ||
      c.pct < 0 ||
      c.pct > 100
    ) {
      return false;
    }
  }
  return true;
}

const VALID_LINK_CARD_TYPES = new Set([
  'summary',
  'summary_large_image',
  'unified',
]);

function isValidLinkCard(value: unknown): value is ExtractedLinkCard {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  return (
    isSafeExternalHttpUrl(value.url) &&
    typeof value.domain === 'string' &&
    value.domain.length > 0 &&
    value.domain.length <= 200 &&
    typeof value.title === 'string' &&
    value.title.length > 0 &&
    value.title.length <= 500 &&
    isOptionalString(value.description) &&
    (value.imageUrl === undefined || isSafeTwimgMediaUrl(value.imageUrl)) &&
    isOptionalString(value.imageAlt) &&
    (value.cardType === undefined ||
      (typeof value.cardType === 'string' &&
        VALID_LINK_CARD_TYPES.has(value.cardType)))
  );
}

function isValidTweet(value: unknown): value is ExtractedTweet {
  if (!isPlainObject(value) || !hasOnlyOwnDataProps(value)) {
    return false;
  }
  return (
    isOptionalString(value.tweetId) &&
    isOptionalNumber(value.createdAtMs) &&
    typeof value.text === 'string' &&
    isOptionalString(value.cardText) &&
    isOptionalString(value.retweetedTweetId) &&
    isOptionalString(value.retweetedText) &&
    isOptionalString(value.retweetedCardText) &&
    isOptionalNumber(value.retweetedCreatedAtMs) &&
    isOptionalNumber(value.retweetedViewCount) &&
    isOptionalNumber(value.retweetedFavoriteCount) &&
    isOptionalNumber(value.retweetedBookmarkCount) &&
    isOptionalNumber(value.retweetedQuoteCount) &&
    isOptionalNumber(value.retweetedReplyCount) &&
    isOptionalNumber(value.retweetedRetweetCount) &&
    isOptionalString(value.quotedTweetId) &&
    isOptionalString(value.quotedText) &&
    isOptionalString(value.quotedCardText) &&
    isOptionalNumber(value.quotedCreatedAtMs) &&
    (value.mediaItems === undefined || isValidMediaArray(value.mediaItems)) &&
    (value.quotedMediaItems === undefined ||
      isValidMediaArray(value.quotedMediaItems)) &&
    (value.communityNote === undefined ||
      isValidCommunityNote(value.communityNote)) &&
    (value.quotedCommunityNote === undefined ||
      isValidCommunityNote(value.quotedCommunityNote)) &&
    (value.poll === undefined || isValidPoll(value.poll)) &&
    (value.quotedPoll === undefined || isValidPoll(value.quotedPoll)) &&
    (value.linkCard === undefined || isValidLinkCard(value.linkCard)) &&
    (value.quotedLinkCard === undefined ||
      isValidLinkCard(value.quotedLinkCard)) &&
    isOptionalString(value.lang) &&
    isOptionalBoolean(value.hasMedia) &&
    isOptionalBoolean(value.isPromoted) &&
    isOptionalBoolean(value.isReply) &&
    isOptionalBoolean(value.isFocalTweet) &&
    isOptionalString(value.inReplyToTweetId) &&
    isOptionalString(value.inReplyToUserId) &&
    isOptionalString(value.focalTweetId) &&
    isOptionalNumber(value.focalCreatedAtMs) &&
    isOptionalNumber(value.parentCreatedAtMs) &&
    isOptionalBoolean(value.conversationTrusted) &&
    isOptionalNumber(value.replyCount) &&
    isOptionalNumber(value.favoriteCount) &&
    isOptionalNumber(value.viewCount) &&
    isOptionalNumber(value.retweetCount) &&
    isOptionalNumber(value.bookmarkCount) &&
    isOptionalNumber(value.quoteCount) &&
    isOptionalNumber(value.editCount) &&
    isOptionalString(value.replyRestriction) &&
    isOptionalString(value.mediaAltText) &&
    isOptionalString(value.articleTitle) &&
    isOptionalString(value.articlePreview) &&
    (value.scene === undefined ||
      (typeof value.scene === 'string' && VALID_TWEET_SCENES.has(value.scene))) &&
    (value.timelineFeed === undefined ||
      (typeof value.timelineFeed === 'string' &&
        VALID_TIMELINE_FEEDS.has(value.timelineFeed))) &&
    isStringArray(value.urls) &&
    (value.urlMap === undefined || isValidUrlMap(value.urlMap)) &&
    (value.quotedUrls === undefined || isStringArray(value.quotedUrls)) &&
    (value.retweetedUrls === undefined || isStringArray(value.retweetedUrls)) &&
    isOptionalNumber(value.hashtagCount) &&
    isOptionalNumber(value.cashtagCount) &&
    isValidAuthor(value.author) &&
    (value.retweetedAuthor === undefined ||
      isValidAuthor(value.retweetedAuthor)) &&
    (value.quotedAuthor === undefined || isValidAuthor(value.quotedAuthor)) &&
    (value.focalAuthor === undefined || isValidFocalAuthor(value.focalAuthor))
  );
}

function resolveQuickAnchor(article: HTMLElement):
  | {
      parent: HTMLElement;
      before: HTMLElement;
      hasGrokGap: boolean;
    }
  | undefined {
  const caret =
    article.querySelector<HTMLElement>('[data-testid="caret"]') ??
    findOwnArticleButtonByIcon(article, ['icon-more-dots-hor']);
  if (!caret?.parentElement || isInsideQuotedTweet(caret, article)) {
    return undefined;
  }

  let caretBranch: HTMLElement = caret;
  let cur: HTMLElement | null = caret.parentElement;
  for (let depth = 0; depth < 6 && cur && cur !== article; depth++) {
    if (
      cur.querySelector('[data-testid="User-Name"]') ||
      cur.querySelector('time') ||
      cur.querySelector('[data-post-avatar]') ||
      cur.querySelector('a[href*="/status/"]')
    ) {
      break;
    }
    let grokBtn = cur.querySelector<HTMLElement>(
      'button[aria-label*="grok" i], [role="button"][aria-label*="grok" i], [data-testid*="grok" i]'
    );
    if (!grokBtn) {
      for (const b of cur.querySelectorAll<HTMLElement>(
        'button, [role="button"]'
      )) {
        if (hasSvgIcon(b, ['icon-logo-grok'])) {
          grokBtn = b;
          break;
        }
      }
    }
    if (grokBtn && grokBtn !== caret && !caretBranch.contains(grokBtn)) {
      let grokBranch: HTMLElement = grokBtn;
      while (grokBranch.parentElement && grokBranch.parentElement !== cur) {
        grokBranch = grokBranch.parentElement;
      }
      if (grokBranch.parentElement === cur) {
        return { parent: cur, before: grokBranch, hasGrokGap: true };
      }
    }
    caretBranch = cur;
    cur = cur.parentElement;
  }
  return { parent: caret.parentElement, before: caret, hasGrokGap: false };
}

function isHorizontalFlexBox(el: HTMLElement): boolean {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return false;
  }
  const style = getComputedStyle(el);
  return (
    (style.display === 'flex' || style.display === 'inline-flex') &&
    style.flexDirection.startsWith('row')
  );
}

function nextNonKxcSibling(el: HTMLElement): HTMLElement | null {
  let next = el.nextElementSibling as HTMLElement | null;
  while (next && next.tagName.toLowerCase() === 'kxc-inline') {
    next = next.nextElementSibling as HTMLElement | null;
  }
  return next;
}

function resolveSubHeaderAnchor(article: HTMLElement):
  | {
      parent: HTMLElement;
      before: HTMLElement | null;
      tightStack: boolean;
      pullUpPx: number;
    }
  | undefined {
  const userName = article.querySelector<HTMLElement>(
    '[data-testid="User-Name"]'
  );
  if (!userName?.parentElement) {
    // x-web fallback: locate the header row (e.g. `@container/post` flex row) that contains
    // both the author link / timestamp and the More button without enclosing tweet body or avatar rail.
    const moreBtn = findOwnArticleButtonByIcon(article, ['icon-more-dots-hor']);
    const ownStatusLink = Array.from(
      article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')
    ).find(
      (a) =>
        !isInsideQuotedTweet(a, article) && Boolean((a.textContent ?? '').trim())
    );
    const seed = ownStatusLink ?? moreBtn;
    if (!seed?.parentElement) return undefined;

    const enclosesTweetBody = (el: HTMLElement): boolean =>
      Boolean(
        el.querySelector('[data-post-avatar]') ||
          el.querySelector('video') ||
          el.querySelector('img[src*="pbs.twimg.com/media/"]') ||
          el.querySelector('div[lang]') ||
          el.querySelector('article') ||
          hasSvgIcon(el, ['icon-reply', 'icon-repost', 'icon-heart'])
      );

    let headerRow: HTMLElement | undefined;
    let cur: HTMLElement | null = seed.parentElement;
    for (let depth = 0; depth < 7 && cur && cur !== article; depth++) {
      if (enclosesTweetBody(cur)) break;
      const hasAuthorProfileLink = Array.from(
        cur.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')
      ).some((a) => /^\/[a-zA-Z0-9_]{1,15}\/?$/.test(a.getAttribute('href') ?? ''));
      if (hasAuthorProfileLink) {
        headerRow = cur;
        if (moreBtn && cur.contains(moreBtn)) {
          break;
        }
      }
      cur = cur.parentElement;
    }
    if (!headerRow?.parentElement || headerRow.parentElement === article) {
      return undefined;
    }
    return {
      parent: headerRow.parentElement,
      before: nextNonKxcSibling(headerRow),
      tightStack: true,
      pullUpPx: 0,
    };
  }

  let headerRow: HTMLElement = userName;
  let cur: HTMLElement | null = userName.parentElement;
  for (let depth = 0; depth < 4 && cur && cur !== article; depth++) {
    if (
      cur.querySelector('[data-testid="Tweet-User-Avatar"]') ||
      cur.querySelector('[data-testid="tweetText"]') ||
      cur.querySelector('[data-testid="tweetPhoto"]') ||
      cur.querySelector('[data-testid="videoPlayer"]') ||
      cur.querySelector('[data-testid="card.wrapper"]') ||
      cur.querySelector('[role="group"]') ||
      cur.querySelector('p')
    ) {
      break;
    }
    headerRow = cur;
    cur = cur.parentElement;
  }

  let parent = headerRow.parentElement;
  let tightStack = false;
  // On TweetDetail Focal Tweet (or horizontal avatar header rows), step back inside
  // the author's vertical name/@handle column so the strip hugs @handle directly.
  if (
    parent &&
    (parent.querySelector('[data-testid="Tweet-User-Avatar"]') ||
      isHorizontalFlexBox(parent))
  ) {
    const immediateParent = userName.parentElement;
    if (
      immediateParent &&
      !immediateParent.querySelector('[data-testid="Tweet-User-Avatar"]') &&
      !isHorizontalFlexBox(immediateParent)
    ) {
      headerRow = userName;
      parent = immediateParent;
      tightStack = true;
    } else if (!isHorizontalFlexBox(userName)) {
      return { parent: userName, before: null, tightStack: true, pullUpPx: 0 };
    }
  }

  if (!parent) return undefined;
  let pullUpPx = 1.5;
  if (!tightStack && typeof userName.getBoundingClientRect === 'function') {
    const uRect = userName.getBoundingClientRect();
    const hRect = headerRow.getBoundingClientRect();
    if (uRect.height > 0 && hRect.height > 0 && hRect.bottom > uRect.bottom) {
      pullUpPx = Math.min(
        12,
        Math.max(1.5, Math.round((hRect.bottom - uRect.bottom) * 10) / 10)
      );
    }
  }
  return {
    parent,
    before: nextNonKxcSibling(headerRow),
    tightStack,
    pullUpPx,
  };
}
interface ArticleRecord {
  tweetId: string;
  article: HTMLElement;
  cell: HTMLElement;
  collapseTarget: HTMLElement;
  quick?: InlineItem;
  badge?: InlineItem;
  collapse?: InlineItem;
  expanded: boolean;
}
const MAX_CACHED_TWEETS = 3000;
const MAX_CACHED_AUTHORS = 3000;
const MAX_TRACKED_REPLY_THREADS = 200;
const MAX_REPLY_HISTORY = 3000;

export class DomController {
  private tweets = new Map<string, ExtractedTweet>();
  private authors = new Map<string, ExtractedAuthor>();
  private articles = new Map<HTMLElement, ArticleRecord>();
  private items: InlineItem[] = [];
  private listeners = new Set<() => void>();
  private tracker = new SlidingWindowTracker();
  private earlyWindowTweets: ExtractedTweet[] = [];
  private duplicateTracker = new ThreadDuplicateTracker();
  private copypastaTracker = new SessionCopypastaTracker();
  private copypastaLateSources = new Map<string, CopypastaSourceInfo>();
  private pendingTopSignals: TopSignalEntry[] = [];
  private capturedTopSignalFingerprints = new Map<string, string>();
  private replyThreads = new Map<string, Map<string, ExtractedTweet>>();
  private replyHistoryCount = 0;
  private observer?: MutationObserver;
  private frame = 0;
  private dirty = new Set<HTMLElement>();
  private config?: FilterConfig;
  private snapshot?: CrowdBlockSnapshot;
  private handleHistory: Record<string, HandleHistoryRecord> = {};
  private protectedAnchors: Record<string, ProtectedAnchor> = {};
  private viewerUid?: string;
  private nav?: InlineItem;
  private navResize?: ResizeObserver;
  private navAppearanceObserver?: MutationObserver;
  private navScrollContainer?: HTMLElement;
  private navObservedScrollChildren = new Set<HTMLElement>();
  private navOverflowHidden = false;
  private navLastHeight = 0;
  private navHiddenSignature = '';
  private navSyncRaf = 0;
  private themeObserver?: MutationObserver;
  private themeListeners = new Set<() => void>();
  private pageDark = false;
  private profile?: InlineItem;
  private hovercard?: InlineItem;
  private path = location.pathname;
  private appliedDefaultFollowingOnce = false;
  private style = document.createElement('style');
  constructor(
    private css = '',
    private isAlive?: () => boolean
  ) {
    this.style.textContent = [
      '[data-kxc-hidden="true"]{display:none!important}',
      'article[data-testid="tweet"] kxc-inline[data-kxc-kind="quick"],article[data-kxc-tweet="true"] kxc-inline[data-kxc-kind="quick"]{opacity:0;pointer-events:none;transition:opacity .14s ease}',
      'article[data-testid="tweet"]:hover kxc-inline[data-kxc-kind="quick"],article[data-testid="tweet"]:focus-within kxc-inline[data-kxc-kind="quick"],article[data-kxc-tweet="true"]:hover kxc-inline[data-kxc-kind="quick"],article[data-kxc-tweet="true"]:focus-within kxc-inline[data-kxc-kind="quick"]{opacity:1;pointer-events:auto}',
      '@media (hover:none){article[data-testid="tweet"] kxc-inline[data-kxc-kind="quick"],article[data-kxc-tweet="true"] kxc-inline[data-kxc-kind="quick"]{opacity:.85;pointer-events:auto}}',
      'article[data-testid="tweet"][data-kxc-expanded="true"],article[data-kxc-tweet="true"][data-kxc-expanded="true"]{background-color:#f4f7f5!important;box-shadow:inset 3px 0 0 #b8cbc0!important;transition:background-color .15s ease}',
      'article[data-testid="tweet"][data-kxc-expanded="true"]:hover,article[data-kxc-tweet="true"][data-kxc-expanded="true"]:hover{background-color:#eef3f0!important}',
      'html[style*="color-scheme: dark"] article[data-testid="tweet"][data-kxc-expanded="true"],html[data-kxc-x-dark="true"] article[data-testid="tweet"][data-kxc-expanded="true"],html[style*="color-scheme: dark"] article[data-kxc-tweet="true"][data-kxc-expanded="true"],html[data-kxc-x-dark="true"] article[data-kxc-tweet="true"][data-kxc-expanded="true"]{background-color:rgba(184,203,192,.08)!important;box-shadow:inset 3px 0 0 #4f6b5c!important}',
      'html[style*="color-scheme: dark"] article[data-testid="tweet"][data-kxc-expanded="true"]:hover,html[data-kxc-x-dark="true"] article[data-testid="tweet"][data-kxc-expanded="true"]:hover,html[style*="color-scheme: dark"] article[data-kxc-tweet="true"][data-kxc-expanded="true"]:hover,html[data-kxc-x-dark="true"] article[data-kxc-tweet="true"][data-kxc-expanded="true"]:hover{background-color:rgba(184,203,192,.12)!important}',
      'html[data-kxc-hide-trends="true"] [data-testid="sidebarColumn"] [aria-label*="Trending" i],html[data-kxc-hide-trends="true"] [data-testid="sidebarColumn"] section:has([data-testid="trend"]),html[data-kxc-hide-trends="true"] aside section:has(a[href*="/i/trends"]),html[data-kxc-hide-trends="true"] aside section:has(a[href*="/i/trending/"]),html[data-kxc-hide-trends="true"] aside section:has(a[href^="/explore"]),html[data-kxc-hide-trends="true"] aside section:has(a[href^="/search?"]):not(:has([data-who-to-follow])):not(:has(a[href^="/i/connect_people"])){display:none!important}',
      'html[data-kxc-hide-wtf="true"] [data-testid="sidebarColumn"] aside:has([data-testid="UserCell"]),html[data-kxc-hide-wtf="true"] aside section:has([data-who-to-follow]),html[data-kxc-hide-wtf="true"] aside section:has(a[href^="/i/connect_people"]){display:none!important}',
      'html[data-kxc-hide-grok-fab="true"] [data-testid="GrokDrawer"],html[data-kxc-hide-grok-fab="true"] [data-testid="grokDrawer"],html[data-kxc-hide-grok-fab="true"] div[style*="position: fixed"]:has([aria-label*="Grok" i]),html[data-kxc-hide-grok-fab="true"] div[role="region"][aria-label*="Grok" i],html[data-kxc-hide-grok-fab="true"] div[aria-label*="Grok" i]:has(> button[aria-label*="Grok" i]),html[data-kxc-hide-grok-fab="true"] button[aria-label="Expand Grok"],html[data-kxc-hide-grok-fab="true"] div:has(> button[aria-label="Expand Grok"]){display:none!important}',
      'html[data-kxc-hide-left-nav-bloat="true"] nav a[href="/i/grok"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/i/grok?"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href="/i/premium"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/i/premium?"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/i/premium_sign_up"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/i/premium-business"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/i/verified-orgs-signup"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href="/jobs"],html[data-kxc-hide-left-nav-bloat="true"] nav a[href^="/jobs?"],html[data-kxc-hide-left-nav-bloat="true"] nav a[data-testid="premium-signup-tab"]{display:none!important}',
      buildSidebarPremiumHideCss(),
      buildLeftNavHideCss(),
    ].join('\n');
    document.documentElement.append(this.style);
    this.syncPageTheme(true);
  }
  subscribeTheme = (fn: () => void) => {
    this.themeListeners.add(fn);
    return () => {
      this.themeListeners.delete(fn);
    };
  };
  isPageDark = () => this.pageDark;
  private syncPageTheme = (force = false) => {
    if (this.isAlive && !this.isAlive()) return;
    const nextDark = detectXPageDark();
    const changed = force || nextDark !== this.pageDark;
    this.pageDark = nextDark;
    document.documentElement.dataset.kxcXDark = String(nextDark);
    const themeAttr = nextDark ? 'dark' : 'light';
    for (const record of this.articles.values()) {
      if (record.quick) record.quick.container.dataset.theme = themeAttr;
      if (record.badge) record.badge.container.dataset.theme = themeAttr;
      if (record.collapse) record.collapse.container.dataset.theme = themeAttr;
    }
    if (this.nav) this.nav.container.dataset.theme = themeAttr;
    if (this.profile) this.profile.container.dataset.theme = themeAttr;
    if (this.hovercard) this.hovercard.container.dataset.theme = themeAttr;
    if (changed) {
      this.syncNavAppearance();
      this.themeListeners.forEach((fn) => fn());
    }
  };
  private computeXRay(author: ExtractedAuthor): AuthorXRayReport {
    return evaluateAuthorXRay(author, {
      locale: resolveLocale(this.config?.locale ?? 'auto'),
      handleHistory: this.handleHistory[author.restId],
      crowdSnapshot: this.snapshot,
      crowdEnabled: this.config?.rules.crowdBlock.enabled,
      minCrowdBlockCount: this.config?.rules.crowdBlock.minBlockCount,
      protectedAnchors: Object.values(this.protectedAnchors),
      viewerUid: this.viewerUid,
      whitelistUids: this.config?.whitelistUids,
    });
  }
  applyAvatarDhash(uid: string, dhash: string) {
    if (!uid || !/^[0-9a-f]{16}$/i.test(dhash)) return;
    const normalized = dhash.toLowerCase();
    let changed = false;
    for (const author of this.authors.values()) {
      if (author.restId === uid && author.avatarDhash !== normalized) {
        author.avatarDhash = normalized;
        changed = true;
      }
    }
    for (const tweet of this.tweets.values()) {
      if (tweet.author.restId === uid && tweet.author.avatarDhash !== normalized) {
        tweet.author.avatarDhash = normalized;
        changed = true;
      }
    }
    if (changed) {
      this.scan();
    }
  }
  private computePostXRay(tweet: ExtractedTweet): PostXRayReport {
    const px = this.config?.postXRay;
    return evaluateTweetXRay(tweet, {
      locale: resolveLocale(this.config?.locale ?? 'auto'),
      sensitivity: px?.sensitivity ?? 'strict',
      enablePositiveSignals: px?.enablePositiveSignals !== false,
      enableForensicSignals: px?.enableForensicSignals !== false,
      sniperMaxLatencySeconds:
        this.config?.rules.replySpam.sniperMaxLatencySeconds ??
        DEFAULT_SNIPER_MAX_LATENCY_SECONDS,
      copypastaSource: this.copypastaLateSources.get(tweet.tweetId),
    });
  }
  drainPendingTopSignals(): TopSignalEntry[] {
    if (this.pendingTopSignals.length === 0) return [];
    const batch = this.pendingTopSignals;
    this.pendingTopSignals = [];
    return batch;
  }
  private maybeCaptureTopSignal(tweet: ExtractedTweet) {
    if (
      !this.config?.enabled ||
      this.config.postXRay?.captureTopSignals === false
    ) {
      return;
    }
    const pxReport = this.computePostXRay(tweet);
    if (
      !pxReport.isEarlyBreakout &&
      !pxReport.isBookmarkGem &&
      !pxReport.isLowReplyViral
    ) {
      return;
    }
    const sigFp = `${pxReport.isEarlyBreakout ? 1 : 0}:${pxReport.isBookmarkGem ? 1 : 0}:${pxReport.isLowReplyViral ? 1 : 0}:${tweet.favoriteCount}:${tweet.bookmarkCount ?? 0}:${tweet.replyCount}`;
    if (this.capturedTopSignalFingerprints.get(tweet.tweetId) === sigFp) {
      return;
    }
    this.capturedTopSignalFingerprints.set(tweet.tweetId, sigFp);
    if (this.capturedTopSignalFingerprints.size > 1000) {
      this.capturedTopSignalFingerprints.delete(
        this.capturedTopSignalFingerprints.keys().next().value!
      );
    }
    const topEntry = toTopSignalEntry(tweet, pxReport);
    if (topEntry) {
      this.pendingTopSignals.push(topEntry);
    }
  }
  private syncUiCleanFlags() {
    const uc = this.config?.enabled ? this.config.uiClean : undefined;
    const root = document.documentElement;
    if (uc?.hideSidebarTrends) root.dataset.kxcHideTrends = 'true';
    else root.removeAttribute('data-kxc-hide-trends');
    if (uc?.hideSidebarWhoToFollow) root.dataset.kxcHideWtf = 'true';
    else root.removeAttribute('data-kxc-hide-wtf');
    const onGrokRoute = /^\/(?:i\/)?grok(?:\/|$)/i.test(location.pathname);
    if (uc?.hideFloatingGrok && !onGrokRoute) root.dataset.kxcHideGrokFab = 'true';
    else root.removeAttribute('data-kxc-hide-grok-fab');
    if (uc?.hideLeftNavBloat) root.dataset.kxcHideLeftNavBloat = 'true';
    else root.removeAttribute('data-kxc-hide-left-nav-bloat');
    if (uc?.hideSidebarPremium) root.dataset.kxcHideSidebarPremium = 'true';
    else root.removeAttribute('data-kxc-hide-sidebar-premium');
    const hiddenNav = leftNavHideAttr(uc?.hiddenLeftNavItems);
    if (hiddenNav) {
      if (root.dataset.kxcHideNav !== hiddenNav) root.dataset.kxcHideNav = hiddenNav;
      if (uc?.hiddenLeftNavItems?.includes('profile')) {
        tagLeftNavProfileLink(findPrimaryNavElement());
      }
    } else root.removeAttribute('data-kxc-hide-nav');
    this.maybeSwitchToFollowingTab();
  }
  private maybeSwitchToFollowingTab() {
    if (this.appliedDefaultFollowingOnce) return;
    if (!this.config?.enabled || !this.config.uiClean?.defaultFollowingTab) {
      return;
    }
    if (location.pathname !== '/home' && location.pathname !== '/') {
      return;
    }
    const primary =
      document.querySelector<HTMLElement>('[data-testid="primaryColumn"]') ??
      document.querySelector<HTMLElement>('main');
    const tablist = primary?.querySelector<HTMLElement>('[role="tablist"]');
    const tabs = tablist?.querySelectorAll<HTMLElement>('[role="tab"]');
    if (!tabs || tabs.length < 2) return;
    const firstTab = tabs[0]!;
    const secondTab = tabs[1]!;
    // If Following or any pinned List tab (index >= 1) is already selected, never hijack later
    for (let i = 1; i < tabs.length; i++) {
      if (tabs[i]!.getAttribute('aria-selected') === 'true') {
        this.appliedDefaultFollowingOnce = true;
        return;
      }
    }
    if (firstTab.getAttribute('aria-selected') === 'true') {
      this.appliedDefaultFollowingOnce = true;
      secondTab.click();
    }
  }
  private evalOptions() {
    const anchorList = Object.values(this.protectedAnchors);
    return {
      ...(this.viewerUid ? { viewerUid: this.viewerUid } : {}),
      ...(anchorList.length > 0 ? { protectedAnchors: anchorList } : {}),
      copypastaTracker: this.copypastaTracker,
    };
  }
  setViewer(uid?: string) {
    const normalized =
      typeof uid === 'string' && NUMERIC_UID_RE.test(uid) ? uid : undefined;
    if (normalized === this.viewerUid) return;
    const hadPrevViewer = this.viewerUid !== undefined;
    this.viewerUid = normalized;
    if (hadPrevViewer) {
      this.tracker.clear();
      if (this.config) {
        const opts = this.evalOptions();
        for (const tweet of this.tweets.values()) {
          if (tweet.scene === 'timeline' || tweet.scene === 'search') {
            evaluateTweet(
              tweet,
              this.config,
              this.snapshot,
              this.tracker,
              true,
              undefined,
              opts
            );
          }
        }
      }
    }
    this.rebuildDuplicateTracker();
    this.scan();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.items;
  private emit() {
    this.items = [...this.articles.values()]
      .flatMap(
        (r) => [r.quick, r.badge, r.collapse].filter(Boolean) as InlineItem[]
      )
      .concat(
        [this.nav, this.profile, this.hovercard].filter(Boolean) as InlineItem[]
      );
    this.listeners.forEach((fn) => fn());
  }
  private create(
    kind: InlineItem['kind'],
    parent: HTMLElement,
    before?: HTMLElement
  ): InlineItem {
    const host = document.createElement('kxc-inline');
    host.dataset.kxcUi = 'true';
    host.dataset.kxcKind = kind;
    host.style.display = kind === 'quick' ? 'inline-flex' : 'block';
    if (kind === 'quick') {
      host.style.alignItems = 'center';
      host.style.marginBlock = '-3px';
      host.style.lineHeight = '1';
    }
    if (kind === 'badge') {
      host.style.width = '100%';
      host.style.lineHeight = '1';
    }
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = this.css;
    const container = document.createElement('div');
    container.className =
      kind === 'badge' || kind === 'quick'
        ? 'kxc-root kxc-inline-root'
        : 'kxc-root';
    container.dataset.theme = this.pageDark ? 'dark' : 'light';
    container.style.background = 'transparent';
    shadow.append(style, container);
    parent.insertBefore(host, before || null);
    return { id: crypto.randomUUID(), container, kind };
  }
  private remove(item?: InlineItem) {
    if (item) (item.container.getRootNode() as ShadowRoot).host.remove();
  }
  private restore(record: ArticleRecord) {
    record.cell.removeAttribute('data-kxc-hidden');
    record.collapseTarget.removeAttribute('data-kxc-hidden');
    record.article.removeAttribute('data-kxc-hidden');
    record.article.removeAttribute('data-kxc-expanded');
    this.remove(record.collapse);
    record.collapse = undefined;
  }
  private recordReply(id: string, tweet: ExtractedTweet): boolean {
    const threadKey = tweet.focalTweetId || tweet.inReplyToTweetId;
    const replyId =
      typeof tweet.tweetId === 'string' && /^\d+$/.test(tweet.tweetId)
        ? tweet.tweetId
        : id;
    if (!threadKey || !replyId) return false;

    let threadMap = this.replyThreads.get(threadKey);
    if (threadMap) {
      // Touch thread for LRU recency (mirrors ThreadDuplicateTracker)
      this.replyThreads.delete(threadKey);
      this.replyThreads.set(threadKey, threadMap);
    } else {
      threadMap = new Map<string, ExtractedTweet>();
      this.replyThreads.set(threadKey, threadMap);
    }

    if (threadMap.has(replyId)) {
      // Update in place — preserves first-seen arrival order within the thread
      threadMap.set(replyId, tweet);
      return true;
    }

    if (threadMap.size < MAX_REPLY_HISTORY) {
      threadMap.set(replyId, tweet);
      this.replyHistoryCount++;
    }

    while (
      this.replyThreads.size > MAX_TRACKED_REPLY_THREADS ||
      (this.replyHistoryCount > MAX_REPLY_HISTORY &&
        this.replyThreads.size > 1)
    ) {
      const oldest = this.replyThreads.entries().next().value;
      if (!oldest) break;
      this.replyThreads.delete(oldest[0]);
      this.replyHistoryCount -= oldest[1].size;
    }

    return true;
  }
  ingest(
    decisions: Record<string, { tweet: ExtractedTweet }>,
    authors: Record<string, { author: ExtractedAuthor }>,
    focalTweet?: ExtractedTweet
  ) {
    let hasChanges = false;
    if (focalTweet && isValidTweet(focalTweet) && focalTweet.tweetId) {
      hasChanges = true;
      this.tweets.set(focalTweet.tweetId, focalTweet);
      if (focalTweet.author?.screenName) {
        this.authors.set(
          focalTweet.author.screenName.toLowerCase(),
          focalTweet.author
        );
      }
    }
    if (decisions && typeof decisions === 'object' && !Array.isArray(decisions)) {
      for (const id of safeObjectKeys(decisions)) {
        try {
          if (!/^\d+$/.test(id)) continue;
          const infoProp = readOwnData(decisions, id);
          if (!infoProp.ok || !isPlainObject(infoProp.value)) continue;
          const tweetProp = readOwnData(infoProp.value, 'tweet');
          if (!tweetProp.ok || !isValidTweet(tweetProp.value)) continue;
          const tweet = tweetProp.value;
          hasChanges = true;
          const prior = this.tweets.get(id);
          if (tweet.scene === 'timeline' || tweet.scene === 'search') {
            const cpObs = this.copypastaTracker.observe(tweet, true);
            if (cpObs.lateSource) {
              this.copypastaLateSources.set(tweet.tweetId, cpObs.lateSource);
              if (this.copypastaLateSources.size > MAX_CACHED_TWEETS) {
                this.copypastaLateSources.delete(
                  this.copypastaLateSources.keys().next().value!
                );
              }
            }
            if (this.config) {
              const dec = evaluateTweet(
                tweet,
                this.config,
                this.snapshot,
                this.tracker,
                true,
                undefined,
                this.evalOptions()
              );
              if (!dec.blocked) {
                this.maybeCaptureTopSignal(tweet);
              }
            } else {
              if (this.earlyWindowTweets.length >= MAX_CACHED_TWEETS) {
                this.earlyWindowTweets.shift();
              }
              this.earlyWindowTweets.push(tweet);
            }
          } else if (tweet.scene === 'reply') {
            if (this.recordReply(id, tweet) && this.config) {
              evaluateTweet(
                tweet,
                this.config,
                this.snapshot,
                undefined,
                true,
                this.duplicateTracker,
                this.evalOptions()
              );
            }
          }
          if (prior) this.tweets.delete(id);
          this.tweets.set(id, tweet);
          this.authors.set(tweet.author.screenName.toLowerCase(), tweet.author);
        } catch {
          continue;
        }
      }
    }
    if (authors && typeof authors === 'object' && !Array.isArray(authors)) {
      for (const handle of safeObjectKeys(authors)) {
        try {
          if (PROTO_POLLUTION_KEYS.has(handle)) continue;
          const infoProp = readOwnData(authors, handle);
          if (!infoProp.ok || !isPlainObject(infoProp.value)) continue;
          const authorProp = readOwnData(infoProp.value, 'author');
          if (!authorProp.ok || !isValidAuthor(authorProp.value)) continue;
          const author = authorProp.value;
          const key = handle.toLowerCase();
          if (PROTO_POLLUTION_KEYS.has(key)) continue;
          hasChanges = true;
          const prior = this.authors.get(key);
          this.authors.set(key, prior ? mergeAuthors(prior, author) : author);
        } catch {
          continue;
        }
      }
    }
    if (!hasChanges) return;
    while (this.tweets.size > MAX_CACHED_TWEETS)
      this.tweets.delete(this.tweets.keys().next().value!);
    while (this.authors.size > MAX_CACHED_AUTHORS)
      this.authors.delete(this.authors.keys().next().value!);
    this.scan();
  }
  private rebuildDuplicateTracker() {
    this.duplicateTracker.clear();
    this.copypastaTracker.clear();
    if (!this.config) return;
    const opts = this.evalOptions();
    for (const t of this.tweets.values()) {
      if (t.scene !== 'reply' && !t.isPromoted) {
        this.copypastaTracker.observe(t, true);
      }
    }
    for (const threadMap of this.replyThreads.values()) {
      for (const tweet of threadMap.values()) {
        evaluateTweet(
          tweet,
          this.config,
          this.snapshot,
          undefined,
          true,
          this.duplicateTracker,
          opts
        );
      }
    }
  }
  findAuthor(uid: string) {
    return [...this.authors.values()].find((a) => a.restId === uid);
  }
  update(
    config: FilterConfig,
    snapshot: CrowdBlockSnapshot,
    handleHistory?: Record<string, HandleHistoryRecord>,
    protectedAnchors?: Record<string, ProtectedAnchor>
  ) {
    this.config = config;
    this.snapshot = snapshot;
    if (handleHistory !== undefined) this.handleHistory = handleHistory;
    if (protectedAnchors !== undefined)
      this.protectedAnchors = protectedAnchors;
    this.syncUiCleanFlags();
    if (this.earlyWindowTweets.length > 0) {
      const buffered = this.earlyWindowTweets;
      this.earlyWindowTweets = [];
      const opts = this.evalOptions();
      for (const tweet of buffered) {
        const dec = evaluateTweet(
          tweet,
          this.config,
          this.snapshot,
          this.tracker,
          true,
          undefined,
          opts
        );
        if (
          !dec.blocked &&
          (tweet.scene === 'timeline' || tweet.scene === 'search')
        ) {
          this.maybeCaptureTopSignal(tweet);
        }
      }
    }
    for (const record of this.articles.values()) record.expanded = false;
    this.rebuildDuplicateTracker();
    this.scan();
  }
  private process(article: HTMLElement) {
    if (!this.config) return;
    const statusHref = extractArticleStatusHref(article);
    const match = statusHref?.match(/\/([\w]+)\/status\/(\d+)/);
    if (!match) {
      article.removeAttribute('data-kxc-tweet');
      const obsolete = this.articles.get(article);
      if (obsolete) {
        this.restore(obsolete);
        this.remove(obsolete.quick);
        this.remove(obsolete.badge);
        this.articles.delete(article);
      }
      return;
    }
    article.dataset.kxcTweet = 'true';
    const [, handle, id] = match;
    let record = this.articles.get(article);
    if (
      record &&
      (record.tweetId !== id ||
        !record.cell.isConnected ||
        !record.collapseTarget.isConnected)
    ) {
      this.restore(record);
      this.remove(record.quick);
      this.remove(record.badge);
      this.articles.delete(article);
      record = undefined;
    }
    if (!record) {
      const legacyCell = article.closest<HTMLElement>(
        '[data-testid="cellInnerDiv"]'
      );
      const xwebWrapper =
        !legacyCell &&
        article.parentElement?.matches('[role="link"][data-href]') &&
        article.parentElement.parentElement
          ? article.parentElement
          : undefined;
      const collapseTarget = xwebWrapper ?? article;
      const cell =
        legacyCell ??
        (xwebWrapper?.parentElement?.tagName === 'LI'
          ? xwebWrapper.parentElement
          : collapseTarget);
      record = {
        tweetId: id,
        article,
        cell,
        collapseTarget,
        expanded: false,
      };
      this.articles.set(article, record);
    }
    const tweet = this.tweets.get(id),
      author = tweet?.author || this.authors.get(handle.toLowerCase());
    const decision = tweet
      ? evaluateTweet(
          tweet,
          this.config,
          this.snapshot,
          this.tracker,
          false,
          this.duplicateTracker,
          this.evalOptions()
        )
      : undefined;
    if (!this.config.enabled || !decision?.blocked) this.restore(record);
    else if (decision.action === 'strip') {
      this.restore(record);
      record.cell.dataset.kxcHidden = 'true';
    } else if (decision.action === 'collapse') {
      record.cell.removeAttribute('data-kxc-hidden');
      const collapseParent = record.collapseTarget.parentElement;
      if (
        collapseParent &&
        (!record.collapse ||
          !(record.collapse.container.getRootNode() as ShadowRoot).host
            .isConnected)
      )
        record.collapse = this.create(
          'collapse',
          collapseParent,
          record.collapseTarget
        );
      if (record.collapse) {
        record.collapse = {
          ...record.collapse,
          author,
          tweet,
          decision,
          expanded: record.expanded,
          toggle: () => {
            const current = this.articles.get(article);
            if (current) {
              current.expanded = !current.expanded;
              this.process(article);
              this.emit();
            }
          },
        };
      }
      if (record.expanded) {
        record.collapseTarget.removeAttribute('data-kxc-hidden');
        article.removeAttribute('data-kxc-hidden');
        article.dataset.kxcExpanded = 'true';
      } else {
        record.collapseTarget.dataset.kxcHidden = 'true';
        article.removeAttribute('data-kxc-expanded');
      }
    }
    const quickAnchor = resolveQuickAnchor(article);
    const existingBlockEntry =
      author &&
      this.config &&
      Object.prototype.hasOwnProperty.call(
        this.config.localBlocklistUids,
        author.restId
      )
        ? this.config.localBlocklistUids[author.restId]
        : undefined;
    const isActivelyBlocked = Boolean(
      existingBlockEntry &&
        (existingBlockEntry.expiresAt === undefined ||
          existingBlockEntry.expiresAt > Date.now())
    );
    const canQuickBlock = Boolean(
      this.config.enabled &&
        !decision?.blocked &&
        quickAnchor &&
        author &&
        typeof author.restId === 'string' &&
        /^\d{1,25}$/.test(author.restId) &&
        author.restId !== this.viewerUid &&
        !this.config.whitelistUids[author.restId] &&
        !isActivelyBlocked
    );
    if (!canQuickBlock || !quickAnchor) {
      if (record.quick) {
        this.remove(record.quick);
        record.quick = undefined;
      }
    } else {
      const existingHost = record.quick
        ? ((record.quick.container.getRootNode() as ShadowRoot)
            .host as HTMLElement)
        : undefined;
      if (!record.quick || !existingHost?.isConnected) {
        record.quick = this.create(
          'quick',
          quickAnchor.parent,
          quickAnchor.before
        );
      } else if (
        existingHost.parentElement !== quickAnchor.parent ||
        existingHost.nextElementSibling !== quickAnchor.before
      ) {
        quickAnchor.parent.insertBefore(existingHost, quickAnchor.before);
      }
      record.quick = {
        ...record.quick,
        author,
        tweet,
        hasGrokGap: quickAnchor.hasGrokGap,
      };
    }

    // Dedicated sub-header row right beneath author name row (and above tweet text)
    const subHeaderAnchor = resolveSubHeaderAnchor(article);
    const hasAuthorId = Boolean(
      author &&
        typeof author.restId === 'string' &&
        NUMERIC_UID_RE.test(author.restId)
    );
    const effectiveNote =
      hasAuthorId && this.config
        ? resolveEffectiveAccountNote(this.config, author!.restId)
        : undefined;
    const xray =
      hasAuthorId && this.config?.enabled
        ? this.computeXRay(author!)
        : undefined;
    const postXRay =
      tweet && this.config?.enabled ? this.computePostXRay(tweet) : undefined;
    const telemetryMode =
      this.config?.postXRay?.telemetryMode ?? 'signals_only';
    const isMainFeedOrFocal = Boolean(
      tweet && (tweet.scene !== 'reply' || tweet.isFocalTweet === true)
    );
    const showBaseTelemetry = Boolean(
      telemetryMode === 'always_main' && isMainFeedOrFocal
    );
    const showHighSignalAuthorXRay =
      this.config?.showInlineXRayPills !== false &&
      Boolean(
        xray &&
          (xray.previousHandles.length > 0 ||
            Boolean(xray.impersonatedTarget) ||
            (tweet?.scene === 'reply' &&
              author!.accountAgeDays > 0 &&
              author!.accountAgeDays < INLINE_NEWBIE_MAX_AGE_DAYS))
      );
    const hasPostInlineSignals =
      telemetryMode !== 'off' &&
      Boolean(postXRay && postXRay.inlineSignals.length > 0);
    const shouldMountBadge = Boolean(
      this.config?.enabled &&
        !decision?.blocked &&
        subHeaderAnchor &&
        hasAuthorId &&
        (effectiveNote ||
          showBaseTelemetry ||
          showHighSignalAuthorXRay ||
          hasPostInlineSignals)
    );
    if (!shouldMountBadge || !subHeaderAnchor || !author) {
      if (record.badge) {
        this.remove(record.badge);
        record.badge = undefined;
      }
    } else {
      const existingBadgeHost = record.badge
        ? ((record.badge.container.getRootNode() as ShadowRoot)
            .host as HTMLElement)
        : undefined;
      if (
        !record.badge ||
        !existingBadgeHost?.isConnected ||
        existingBadgeHost.parentElement !== subHeaderAnchor.parent
      ) {
        this.remove(record.badge);
        record.badge = this.create(
          'badge',
          subHeaderAnchor.parent,
          subHeaderAnchor.before ?? undefined
        );
      } else if (
        existingBadgeHost.nextElementSibling !==
        (subHeaderAnchor.before ?? null)
      ) {
        subHeaderAnchor.parent.insertBefore(
          existingBadgeHost,
          subHeaderAnchor.before
        );
      }
      const badgeHost = (record.badge.container.getRootNode() as ShadowRoot)
        .host as HTMLElement;
      badgeHost.style.margin = subHeaderAnchor.tightStack
        ? '2.5px 0 2px 0'
        : `-${subHeaderAnchor.pullUpPx}px 0 5px 0`;
      record.badge = {
        ...record.badge,
        author,
        tweet,
        xray,
        postXRay,
        showBaseTelemetry,
        isSelf: Boolean(this.viewerUid && author.restId === this.viewerUid),
      };
    }
  }
  private teardownNav() {
    this.remove(this.nav);
    this.nav = undefined;
    this.navResize?.disconnect();
    this.navResize = undefined;
    this.navAppearanceObserver?.disconnect();
    this.navAppearanceObserver = undefined;
    this.navScrollContainer = undefined;
    this.navObservedScrollChildren.clear();
    this.navOverflowHidden = false;
    this.navLastHeight = 0;
    this.navHiddenSignature = '';
    if (this.navSyncRaf) {
      cancelAnimationFrame(this.navSyncRaf);
      this.navSyncRaf = 0;
    }
  }
  private findNavScrollContainer(nav: HTMLElement): HTMLElement | undefined {
    const header = nav.closest('header');
    let el = nav.parentElement;
    let depth = 0;
    while (
      el &&
      el !== document.body &&
      el !== document.documentElement &&
      depth < 12
    ) {
      const oy = getComputedStyle(el).overflowY || el.style.overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') {
        return el;
      }
      if (header && el === header) break;
      el = el.parentElement;
      depth += 1;
    }
    return undefined;
  }
  private getNavOverflowSignature(sc: HTMLElement, nav: HTMLElement): string {
    const visibleNativeCount = [...nav.children].filter((child) => {
      if (!(child instanceof HTMLElement) || child.matches('[data-kxc-ui]')) {
        return false;
      }
      if (child.hidden) return false;
      return getComputedStyle(child).display !== 'none';
    }).length;
    const navH = Math.round(nav.getBoundingClientRect().height || nav.offsetHeight);
    const hideBloat =
      document.documentElement.dataset.kxcHideLeftNavBloat === 'true' ? 1 : 0;
    const hiddenNav = document.documentElement.dataset.kxcHideNav ?? '';
    return `${sc.clientHeight}:${sc.scrollHeight}:${navH}:${visibleNativeCount}:${hideBloat}:${hiddenNav}`;
  }
  private estimateNavScrollFreeSpace(sc: HTMLElement): number | undefined {
    const clientH = sc.clientHeight;
    if (clientH <= 0) return undefined;
    let container: HTMLElement = sc;
    let availH = clientH;
    for (let depth = 0; depth < 4; depth++) {
      const children = [...container.children].filter((el): el is HTMLElement => {
        if (!(el instanceof HTMLElement) || el.hidden) return false;
        return getComputedStyle(el).display !== 'none';
      });
      if (children.length === 0) return undefined;
      const cs = getComputedStyle(container);
      const padY =
        (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      if (children.length === 1) {
        const only = children[0]!;
        const onlyH = only.getBoundingClientRect().height || only.offsetHeight;
        if (onlyH === 0) return undefined;
        const innerAvail = availH - padY;
        if (
          onlyH >= innerAvail - 1 &&
          only.tagName !== 'NAV' &&
          only.children.length > 0
        ) {
          container = only;
          availH = innerAvail;
          continue;
        }
        const onlyStyle = getComputedStyle(only);
        const margins =
          (parseFloat(onlyStyle.marginTop) || 0) +
          (parseFloat(onlyStyle.marginBottom) || 0);
        return innerAvail - (onlyH + margins);
      }
      const isFlex = cs.display.includes('flex');
      const rowGap = isFlex
        ? (parseFloat(cs.rowGap) || 0) * (children.length - 1)
        : 0;
      const growChildren = isFlex
        ? children.filter(
            (child) => (parseFloat(getComputedStyle(child).flexGrow) || 0) > 0
          )
        : [];
      if (growChildren.length > 1) return undefined;
      if (growChildren.length === 1) {
        const growChild = growChildren[0]!;
        if (growChild.tagName === 'NAV' || growChild.children.length === 0) {
          return undefined;
        }
        let fixedSiblings = 0;
        let measuredFixed = false;
        for (const child of children) {
          if (child === growChild) continue;
          const h = child.getBoundingClientRect().height || child.offsetHeight;
          if (h > 0) measuredFixed = true;
          const childStyle = getComputedStyle(child);
          const margins =
            (parseFloat(childStyle.marginTop) || 0) +
            (parseFloat(childStyle.marginBottom) || 0);
          fixedSiblings += h + margins;
        }
        if (!measuredFixed) return undefined;
        const growStyle = getComputedStyle(growChild);
        const growMargins =
          (parseFloat(growStyle.marginTop) || 0) +
          (parseFloat(growStyle.marginBottom) || 0);
        container = growChild;
        availH = availH - (fixedSiblings + padY + rowGap + growMargins);
        continue;
      }
      let childrenTotal = 0;
      let measuredAny = false;
      for (const child of children) {
        const h = child.getBoundingClientRect().height || child.offsetHeight;
        if (h > 0) measuredAny = true;
        const childStyle = getComputedStyle(child);
        const margins =
          (parseFloat(childStyle.marginTop) || 0) +
          (parseFloat(childStyle.marginBottom) || 0);
        childrenTotal += h + margins;
      }
      if (!measuredAny) return undefined;
      return availH - (childrenTotal + padY + rowGap);
    }
    return undefined;
  }
  private syncNavScrollObservers(sc: HTMLElement | undefined) {
    if (!this.navResize) {
      this.navScrollContainer = sc;
      return;
    }
    if (sc !== this.navScrollContainer) {
      if (this.navScrollContainer) {
        this.navResize.unobserve(this.navScrollContainer);
      }
      for (const child of this.navObservedScrollChildren) {
        this.navResize.unobserve(child);
      }
      this.navObservedScrollChildren.clear();
      this.navScrollContainer = sc;
      if (sc) {
        this.navResize.observe(sc);
      }
    }
    if (!sc) return;
    const nextChildren = new Set<HTMLElement>();
    for (const child of sc.children) {
      if (child instanceof HTMLElement) {
        nextChildren.add(child);
        if (!this.navObservedScrollChildren.has(child)) {
          this.navResize.observe(child);
          this.navObservedScrollChildren.add(child);
        }
      }
    }
    for (const prev of [...this.navObservedScrollChildren]) {
      if (!nextChildren.has(prev)) {
        this.navResize.unobserve(prev);
        this.navObservedScrollChildren.delete(prev);
      }
    }
  }
  private syncNavOverflow(nav: HTMLElement, host: HTMLElement) {
    const sc = this.findNavScrollContainer(nav);
    this.syncNavScrollObservers(sc);
    if (!sc || sc.clientHeight <= 0) {
      if (this.navOverflowHidden) {
        this.navOverflowHidden = false;
        this.navHiddenSignature = '';
        host.style.display = 'block';
        delete host.dataset.kxcNavOverflowHidden;
      }
      return;
    }
    if (!this.navOverflowHidden) {
      const measured = host.getBoundingClientRect().height || host.offsetHeight;
      if (measured > 0) this.navLastHeight = measured;
      if (sc.scrollHeight > sc.clientHeight) {
        this.navOverflowHidden = true;
        host.style.display = 'none';
        host.dataset.kxcNavOverflowHidden = 'true';
        this.navHiddenSignature = this.getNavOverflowSignature(sc, nav);
      }
      return;
    }
    if (sc.scrollHeight > sc.clientHeight) {
      this.navHiddenSignature = this.getNavOverflowSignature(sc, nav);
      return;
    }
    const neededHeight = (this.navLastHeight || 52) + 2;
    const freeSpace = this.estimateNavScrollFreeSpace(sc);
    const sig = this.getNavOverflowSignature(sc, nav);
    if (
      freeSpace !== undefined &&
      freeSpace < neededHeight - 4 &&
      sc.clientHeight - sc.scrollHeight < neededHeight
    ) {
      this.navHiddenSignature = sig;
      return;
    }
    const hasKnownRoom =
      (freeSpace !== undefined && freeSpace >= neededHeight) ||
      sc.clientHeight - sc.scrollHeight >= neededHeight;
    if (!hasKnownRoom && sig === this.navHiddenSignature) {
      return;
    }
    host.style.display = 'block';
    delete host.dataset.kxcNavOverflowHidden;
    const measured = host.getBoundingClientRect().height || host.offsetHeight;
    if (measured > 0) this.navLastHeight = measured;
    if (sc.scrollHeight > sc.clientHeight) {
      host.style.display = 'none';
      host.dataset.kxcNavOverflowHidden = 'true';
      this.navOverflowHidden = true;
      this.navHiddenSignature = this.getNavOverflowSignature(sc, nav);
    } else {
      this.navOverflowHidden = false;
      this.navHiddenSignature = '';
    }
  }
  private globals() {
    const shouldShowNav = this.config?.showSidebarNavEntry !== false;
    const nav = shouldShowNav ? findPrimaryNavElement() : null;
    if (
      this.nav &&
      (!nav ||
        (this.nav.container.getRootNode() as ShadowRoot).host.parentElement !==
          nav)
    ) {
      this.teardownNav();
    }
    if (nav && !this.nav) {
      this.nav = this.create('nav', nav);
      this.nav.container.classList.add('kxc-nav-root');
      const host = (this.nav.container.getRootNode() as ShadowRoot)
        .host as HTMLElement;
      host.style.width = '100%';
      if (typeof ResizeObserver !== 'undefined') {
        this.navResize = new ResizeObserver(this.syncNavAppearance);
        this.navResize.observe(nav);
        this.navResize.observe(host);
      }
      this.navAppearanceObserver = new MutationObserver((records) => {
        const hasExternal = records.some((record) => {
          const root =
            record.target instanceof HTMLElement
              ? record.target
              : record.target.parentElement;
          if (!root || root.closest('[data-kxc-ui]')) return false;
          if (record.type === 'attributes') return true;
          return (
            Array.from(record.addedNodes).some(
              (n) => !(n instanceof HTMLElement && n.matches('[data-kxc-ui]'))
            ) ||
            Array.from(record.removedNodes).some(
              (n) => !(n instanceof HTMLElement && n.matches('[data-kxc-ui]'))
            )
          );
        });
        if (hasExternal) this.syncNavAppearance();
      });
      this.navAppearanceObserver.observe(nav, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: ['class', 'style', 'hidden'],
      });
      for (let node = nav.parentElement; node; node = node.parentElement) {
        this.navAppearanceObserver.observe(node, {
          attributes: true,
          attributeFilter: ['class', 'style'],
        });
      }
      if (typeof requestAnimationFrame === 'function') {
        this.navSyncRaf = requestAnimationFrame(() => {
          this.navSyncRaf = 0;
          if (this.isAlive && !this.isAlive()) return;
          this.syncNavAppearance();
        });
      }
    }
    this.syncNavAppearance();
    const rawHandle = location.pathname
      .match(
        /^\/([a-zA-Z0-9_]{1,15})(?:\/(?:with_replies|replies|reposts|media|highlights|likes|articles))?\/?$/
      )?.[1]
      ?.toLowerCase();
    const handle =
      rawHandle && !RESERVED_X_PATHS.has(rawHandle) ? rawHandle : undefined;
    const author = handle ? this.authors.get(handle) : undefined;
    const findHeaderEl = (testId: string) =>
      [
        ...document.querySelectorAll<HTMLElement>(
          `[data-testid="primaryColumn"] [data-testid="${testId}"]`
        ),
      ].find((el) => !el.closest('article'));
    const rawAfter =
      findHeaderEl('UserProfileHeader_Items') ??
      findHeaderEl('UserDescription');
    const nameHeader = findHeaderEl('UserName');
    let targetParent: HTMLElement | undefined;
    let beforeNode: HTMLElement | undefined;
    let isXWebProfileMount = false;
    if (
      nameHeader?.parentElement &&
      nameHeader.parentElement.tagName !== 'MAIN'
    ) {
      targetParent = nameHeader.parentElement;
      let anchorChild: HTMLElement = rawAfter ?? nameHeader;
      while (
        anchorChild.parentElement &&
        anchorChild.parentElement !== targetParent
      ) {
        anchorChild = anchorChild.parentElement;
      }
      if (anchorChild.parentElement === targetParent) {
        const next = anchorChild.nextElementSibling as HTMLElement | null;
        beforeNode =
          next && next.tagName.toLowerCase() !== 'kxc-inline'
            ? next
            : (next?.nextElementSibling as HTMLElement | null) ?? undefined;
      }
    } else if (rawAfter?.parentElement) {
      targetParent = rawAfter.parentElement;
      beforeNode =
        (rawAfter.nextElementSibling as HTMLElement | null) ?? undefined;
    } else if (nameHeader) {
      targetParent = nameHeader;
    } else if (
      handle &&
      author &&
      !document.querySelector('[data-testid="primaryColumn"]')
    ) {
      // x-web profile layout: anchor below the visible profile header/bio and
      // right before the visible Posts/Replies/Media tablist container.
      const mainEl = Array.from(
        document.querySelectorAll<HTMLElement>('main')
      ).find((el) => isElementVisibleWithin(el, document.body ?? el));
      const resolved = mainEl
        ? resolveXWebProfileMount(mainEl, handle, author)
        : undefined;
      if (resolved) {
        targetParent = resolved.targetParent;
        beforeNode = resolved.beforeNode;
        isXWebProfileMount = true;
      }
    }

    const profileEval =
      author && this.config?.enabled
        ? evaluateAuthorProfile(
            author,
            this.config,
            this.snapshot,
            this.viewerUid,
            undefined,
            Object.values(this.protectedAnchors)
          )
        : undefined;
    const badges = profileEval?.riskBadges ?? [];
    const hasCrowdBadge = profileEval?.hasCrowdBadge ?? false;
    const shouldShowProfile = Boolean(
      targetParent && author && this.config?.enabled
    );

    if (!shouldShowProfile || !targetParent || !author) {
      this.remove(this.profile);
      this.profile = undefined;
    } else {
      const currentHost = this.profile
        ? ((this.profile.container.getRootNode() as ShadowRoot)
            .host as HTMLElement)
        : undefined;
      if (!this.profile || currentHost?.parentElement !== targetParent) {
        this.remove(this.profile);
        this.profile = this.create('profile', targetParent, beforeNode);
      } else if (currentHost.nextElementSibling !== (beforeNode ?? null)) {
        targetParent.insertBefore(currentHost, beforeNode ?? null);
      }
      const profileHost = (this.profile.container.getRootNode() as ShadowRoot)
        .host as HTMLElement;
      let needsXWebInset = isXWebProfileMount;
      let needsXWebTopGap = isXWebProfileMount;
      if (isXWebProfileMount && typeof getComputedStyle === 'function') {
        try {
          const padLeft =
            parseFloat(getComputedStyle(targetParent).paddingLeft) || 0;
          if (padLeft >= 12) needsXWebInset = false;
          let prev = profileHost.previousElementSibling;
          while (
            prev instanceof HTMLElement &&
            !isElementVisibleWithin(prev, targetParent)
          ) {
            prev = prev.previousElementSibling;
          }
          if (prev instanceof HTMLElement) {
            const prevCs = getComputedStyle(prev);
            let prevBottomGap =
              (parseFloat(prevCs.marginBottom) || 0) +
              (parseFloat(prevCs.paddingBottom) || 0);
            if (
              prevBottomGap < 10 &&
              prev.lastElementChild instanceof HTMLElement &&
              isElementVisibleWithin(prev.lastElementChild, prev)
            ) {
              const childCs = getComputedStyle(prev.lastElementChild);
              prevBottomGap +=
                (parseFloat(childCs.marginBottom) || 0) +
                (parseFloat(childCs.paddingBottom) || 0);
            }
            if (prevBottomGap >= 10) needsXWebTopGap = false;
          }
        } catch {
          // Keep default 16px inset and 12px top gap
        }
      }
      const nextPadding = needsXWebInset ? '0 16px' : '';
      const nextMarginTop = needsXWebTopGap ? '12px' : '';
      const nextBoxSizing = needsXWebInset ? 'border-box' : '';
      if (profileHost.style.padding !== nextPadding) {
        profileHost.style.padding = nextPadding;
      }
      if (profileHost.style.marginTop !== nextMarginTop) {
        profileHost.style.marginTop = nextMarginTop;
      }
      if (profileHost.style.boxSizing !== nextBoxSizing) {
        profileHost.style.boxSizing = nextBoxSizing;
      }
      this.profile = {
        ...this.profile,
        author,
        xray: this.computeXRay(author),
        diet: computeAuthorContentDiet(author.restId, this.tweets.values()),
        badges,
        hasCrowdBadge,
        isSelf: Boolean(this.viewerUid && author.restId === this.viewerUid),
      };
    }

    // Native X HoverCard bottom X-Ray Dock (legacy #layers [data-testid="HoverCard"] + x-web Base UI portal)
    let hoverCardEl = document.querySelector<HTMLElement>(
      '[data-testid="HoverCard"]'
    );
    let hoverAuthor: ExtractedAuthor | undefined;
    const findAuthorInHoverCard = (
      el: HTMLElement
    ): ExtractedAuthor | undefined => {
      const links = el.querySelectorAll<HTMLAnchorElement>('a[href]');
      for (const a of links) {
        const href = a.getAttribute('href') ?? '';
        const m = href.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/);
        if (!m) continue;
        const candidateHandle = m[1]!.toLowerCase();
        if (RESERVED_X_PATHS.has(candidateHandle)) continue;
        const found = this.authors.get(candidateHandle);
        if (found) return found;
      }
      return undefined;
    };
    if (hoverCardEl && this.config?.enabled) {
      hoverAuthor = findAuthorInHoverCard(hoverCardEl);
    } else if (!hoverCardEl && this.config?.enabled) {
      const portalPopups = document.querySelectorAll<HTMLElement>(
        '[data-base-ui-portal] [data-open][data-side]'
      );
      for (const popup of portalPopups) {
        const role = popup.getAttribute('role');
        if (
          role === 'presentation' ||
          role === 'menu' ||
          role === 'tooltip' ||
          role === 'dialog' ||
          role === 'alertdialog' ||
          role === 'listbox' ||
          role === 'combobox'
        ) {
          continue;
        }
        if (popup.querySelector('article, form, input, textarea, select')) {
          continue;
        }
        if (!popup.querySelector('img[src*="/profile_images/"]')) continue;
        const candAuthor = findAuthorInHoverCard(popup);
        if (candAuthor) {
          hoverCardEl = popup;
          hoverAuthor = candAuthor;
          break;
        }
      }
    }
    if (!hoverCardEl || !hoverAuthor || !this.config?.enabled) {
      if (this.hovercard) {
        this.remove(this.hovercard);
        this.hovercard = undefined;
      }
    } else {
      const existingHoverHost = this.hovercard
        ? ((this.hovercard.container.getRootNode() as ShadowRoot)
            .host as HTMLElement)
        : undefined;
      if (
        !this.hovercard ||
        !existingHoverHost?.isConnected ||
        existingHoverHost.parentElement !== hoverCardEl
      ) {
        this.remove(this.hovercard);
        this.hovercard = this.create('hovercard', hoverCardEl);
      }
      const hoverHost = (this.hovercard.container.getRootNode() as ShadowRoot)
        .host as HTMLElement;
      const hcStyle = getComputedStyle(hoverCardEl);
      const parentStyle = hoverCardEl.parentElement
        ? getComputedStyle(hoverCardEl.parentElement)
        : undefined;
      const padL = parseFloat(hcStyle.paddingLeft) || 0;
      const padR = parseFloat(hcStyle.paddingRight) || 0;
      const padB = parseFloat(hcStyle.paddingBottom) || 0;
      const ownRad = hcStyle.borderBottomLeftRadius;
      const parentRad = parentStyle?.borderBottomLeftRadius;
      const radB =
        ownRad && ownRad !== '0px'
          ? ownRad
          : parentRad && parentRad !== '0px'
            ? parentRad
            : '16px';
      hoverHost.style.display = 'block';
      hoverHost.style.width = 'auto';
      hoverHost.style.margin =
        padL > 0 || padR > 0 || padB > 0
          ? `12px -${padR}px -${padB}px -${padL}px`
          : '0';
      this.hovercard.container.style.setProperty('--kxc-hc-radius-b', radB);
      this.hovercard.container.style.setProperty(
        '--kxc-hc-pad-x',
        padL >= 12 ? `${padL}px` : '16px'
      );
      this.hovercard = {
        ...this.hovercard,
        author: hoverAuthor,
        xray: this.computeXRay(hoverAuthor),
        diet: computeAuthorContentDiet(
          hoverAuthor.restId,
          this.tweets.values()
        ),
        isSelf: Boolean(
          this.viewerUid && hoverAuthor.restId === this.viewerUid
        ),
      };
    }
  }
  private syncNavAppearance = () => {
    if ((this.isAlive && !this.isAlive()) || !this.nav) return;
    const container = this.nav.container;
    const host = (container.getRootNode() as ShadowRoot).host as HTMLElement;
    const nav = host.parentElement;
    if (!nav) return;
    // Read the native navigation, including X's text-size and compact-layout preferences.
    const links = [...nav.querySelectorAll<HTMLElement>('a[href]')].filter(
      (link) => link.querySelector('svg')
    );
    const reference =
      links.find(
        (link) =>
          !link.hasAttribute('aria-current') && link.getClientRects().length
      ) ??
      links.find((link) => !link.hasAttribute('aria-current')) ??
      links[0];
    const label =
      reference &&
      [...reference.querySelectorAll<HTMLElement>('span, div')].find((el) => {
        if (el.children.length || el.getAttribute('aria-hidden') === 'true') {
          return false;
        }
        const txt = el.textContent?.trim() ?? '';
        return Boolean(txt) && !/^\d+\+?$/.test(txt);
      });
    const labelRect = label?.getBoundingClientRect();
    const compact = Boolean(
      reference && (!labelRect || !labelRect.width || !labelRect.height)
    );
    container.dataset.compact = String(compact);
    const appearance = getComputedStyle(label || reference || nav);
    const iconEl = reference?.querySelector('svg');
    const icon = iconEl?.getBoundingClientRect();
    const gap =
      labelRect && icon && !compact ? labelRect.left - icon.right : 20;
    let innerStyle: CSSStyleDeclaration | undefined;
    if (reference) {
      for (
        let el: HTMLElement | null = iconEl?.parentElement ?? null;
        el && el !== reference;
        el = el.parentElement
      ) {
        const cs = getComputedStyle(el);
        const pt = parseFloat(cs.paddingTop);
        if (Number.isFinite(pt) && pt >= 4 && pt <= 16) {
          innerStyle = cs;
          break;
        }
      }
      if (!innerStyle && reference.firstElementChild instanceof HTMLElement) {
        innerStyle = getComputedStyle(reference.firstElementChild);
      }
    }
    const refPadTop = innerStyle ? parseFloat(innerStyle.paddingTop) : NaN;
    const refPadBottom = innerStyle
      ? parseFloat(innerStyle.paddingBottom)
      : NaN;
    const refPadLeft = innerStyle ? parseFloat(innerStyle.paddingLeft) : NaN;
    const padTop =
      Number.isFinite(refPadTop) && refPadTop >= 4 && refPadTop <= 16
        ? refPadTop
        : 12;
    const padBottom =
      Number.isFinite(refPadBottom) && refPadBottom >= 4 && refPadBottom <= 16
        ? refPadBottom
        : padTop;
    const padX =
      Number.isFinite(refPadLeft) && refPadLeft >= 4 && refPadLeft <= 16
        ? refPadLeft
        : 12;
    const properties = {
      '--kxc-nav-color': appearance.color,
      '--kxc-nav-font-family': appearance.fontFamily,
      '--kxc-nav-font-size': label ? appearance.fontSize : '20px',
      '--kxc-nav-line-height': label ? appearance.lineHeight : '26px',
      '--kxc-nav-font-weight': reference?.hasAttribute('aria-current')
        ? '400'
        : label
          ? appearance.fontWeight
          : '400',
      '--kxc-nav-gap': `${gap >= 0 && gap <= 48 ? gap : 20}px`,
      '--kxc-nav-icon-size': `${icon?.width || 26}px`,
      '--kxc-nav-pad-top': `${padTop}px`,
      '--kxc-nav-pad-bottom': `${padBottom}px`,
      '--kxc-nav-pad-x': `${padX}px`,
    };
    for (const [key, value] of Object.entries(properties))
      container.style.setProperty(key, value);
    this.syncNavOverflow(nav, host);
  };
  scan = () => {
    if (this.isAlive && !this.isAlive()) return;
    this.syncPageTheme();
    this.syncUiCleanFlags();
    for (const [article, record] of this.articles)
      if (!article.isConnected) {
        this.restore(record);
        this.remove(record.quick);
        this.remove(record.badge);
        article.removeAttribute('data-kxc-tweet');
        this.articles.delete(article);
      }
    queryAllTweetArticles().forEach((article) => this.process(article));
    this.globals();
    this.emit();
  };
  start() {
    this.scan();
    window.addEventListener('resize', this.syncNavAppearance);
    this.themeObserver = new MutationObserver(() => this.syncPageTheme());
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class', 'data-theme'],
    });
    if (document.body) {
      this.themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['style', 'class', 'data-theme'],
      });
    }
    this.observer = new MutationObserver((records) => {
      if (
        typeof HTMLElement === 'undefined' ||
        (this.isAlive && !this.isAlive())
      ) {
        return;
      }
      let hasExternalMutation = false;
      for (const mutation of records) {
        const root =
          mutation.target instanceof HTMLElement
            ? mutation.target
            : mutation.target.parentElement;
        if (!root || root.closest('[data-kxc-ui]')) continue;
        const nonKxcAdded =
          mutation.addedNodes.length === 0 ||
          Array.from(mutation.addedNodes).some(
            (n) => !(n instanceof HTMLElement && n.matches('[data-kxc-ui]'))
          );
        const nonKxcRemoved =
          mutation.removedNodes.length === 0 ||
          Array.from(mutation.removedNodes).some(
            (n) => !(n instanceof HTMLElement && n.matches('[data-kxc-ui]'))
          );
        if (!nonKxcAdded && !nonKxcRemoved) continue;
        hasExternalMutation = true;
        const article = findClosestTweetArticle(root);
        if (article) this.dirty.add(article);
        else if (
          mutation.type === 'attributes' &&
          mutation.attributeName === 'data-href'
        ) {
          queryAllTweetArticles(root).forEach((a) => this.dirty.add(a));
        }
        for (const node of mutation.addedNodes)
          if (node instanceof HTMLElement && !node.matches('[data-kxc-ui]')) {
            if (isTweetArticle(node)) this.dirty.add(node);
            queryAllTweetArticles(node).forEach((a) => this.dirty.add(a));
          }
      }
      if (hasExternalMutation && !this.frame)
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          if (
            typeof HTMLElement === 'undefined' ||
            (this.isAlive && !this.isAlive())
          ) {
            return;
          }
          if (location.pathname !== this.path) {
            this.path = location.pathname;
            this.scan();
          } else {
            for (const [article, record] of this.articles)
              if (!article.isConnected) {
                this.restore(record);
                this.remove(record.quick);
                this.remove(record.badge);
                article.removeAttribute('data-kxc-tweet');
                this.articles.delete(article);
              }
            this.dirty.forEach((article) => {
              if (article.isConnected) this.process(article);
            });
            this.globals();
            this.emit();
          }
          this.dirty.clear();
        });
    });
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'data-href'],
    });
  }
  upsertTweet(tweet: ExtractedTweet) {
    if (!isValidTweet(tweet) || !tweet.tweetId) return;
    const prior = this.tweets.get(tweet.tweetId);
    if (prior) this.tweets.delete(tweet.tweetId);
    this.tweets.set(tweet.tweetId, tweet);
    if (tweet.author?.screenName) {
      const handleKey = tweet.author.screenName.toLowerCase();
      const prevAuthor = this.authors.get(handleKey);
      this.authors.set(
        handleKey,
        prevAuthor ? mergeAuthors(prevAuthor, tweet.author) : tweet.author
      );
    }
    while (this.tweets.size > MAX_CACHED_TWEETS) {
      this.tweets.delete(this.tweets.keys().next().value!);
    }
  }
  canInterceptRightClick(event: MouseEvent): boolean {
    if (!this.config?.enabled || this.config.quickPeek?.enabled === false) {
      return false;
    }
    if (event.shiftKey) {
      return false;
    }
    const sel =
      typeof window !== 'undefined' && typeof window.getSelection === 'function'
        ? window.getSelection()
        : null;
    if (sel && sel.toString().trim().length > 0) {
      return false;
    }
    const rawPath =
      typeof event.composedPath === 'function'
        ? event.composedPath()
        : event.target
          ? [event.target]
          : [];
    let collapseHost: HTMLElement | undefined;
    let articleEl: HTMLElement | undefined;
    for (const node of rawPath) {
      if (!node || typeof node !== 'object' || !('tagName' in node)) continue;
      const el = node as HTMLElement;
      const tag = el.tagName?.toLowerCase?.() ?? '';
      if (
        tag === 'kxc-main-ui' ||
        el.dataset?.kxcQuickPeek === 'true' ||
        el.dataset?.kxcQpBackdrop === 'true'
      ) {
        return false;
      }
      if (
        tag === 'a' &&
        isExternalTimelineAnchor(el as HTMLAnchorElement)
      ) {
        return false;
      }
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        el.isContentEditable ||
        el.getAttribute?.('contenteditable') === 'true' ||
        el.getAttribute?.('role') === 'textbox'
      ) {
        return false;
      }
      if (
        !collapseHost &&
        tag === 'kxc-inline' &&
        el.dataset?.kxcKind === 'collapse'
      ) {
        collapseHost = el;
      }
      if (!articleEl && isQuickPeekCardArticle(el)) {
        articleEl = el;
      }
    }
    if (!collapseHost && !articleEl && event.target instanceof Element) {
      articleEl =
        findClosestTweetArticle(event.target) ??
        event.target.closest<HTMLElement>('article[data-testid="notification"]') ??
        undefined;
    }
    if (!collapseHost && !articleEl) {
      return false;
    }
    const detailFocalId = getDetailPageFocalTweetId();
    if (detailFocalId && !collapseHost && articleEl) {
      const record = this.articles.get(articleEl);
      const artId = this.extractArticleTweetId(articleEl, record);
      if (!artId || artId === detailFocalId) {
        // On /status/:id, do NOT intercept the focal tweet itself, EXCEPT when right-clicking a quoted post inside it
        const quoteContainer = findEventQuoteContainer(
          rawPath,
          event.target,
          articleEl
        );
        if (!quoteContainer) {
          return false;
        }
        const cachedFocal = artId ? this.tweets.get(artId) : undefined;
        const linkWrap = quoteContainer.closest(
          'div[role="link"][data-href*="/status/"]'
        );
        const hasQuotedInfo = Boolean(
          cachedFocal?.quotedTweetId ||
            (linkWrap && articleEl.contains(linkWrap)) ||
            quoteContainer.querySelector('a[href*="/status/"]') ||
            (quoteContainer.tagName.toLowerCase() === 'article' &&
              quoteContainer !== articleEl)
        );
        return hasQuotedInfo;
      }
    }
    return true;
  }
  resolveQuickPeekTarget(event: MouseEvent): QuickPeekTargetInfo | null {
    if (!this.config?.enabled || this.config.quickPeek?.enabled === false) {
      return null;
    }
    if (event.shiftKey) {
      return null;
    }
    const sel =
      typeof window !== 'undefined' && typeof window.getSelection === 'function'
        ? window.getSelection()
        : null;
    if (sel && sel.toString().trim().length > 0) {
      return null;
    }

    const rawPath =
      typeof event.composedPath === 'function'
        ? event.composedPath()
        : event.target
          ? [event.target]
          : [];

    let collapseHost: HTMLElement | undefined;
    let articleEl: HTMLElement | undefined;

    for (const node of rawPath) {
      if (!node || typeof node !== 'object' || !('tagName' in node)) continue;
      const el = node as HTMLElement;
      const tag = el.tagName?.toLowerCase?.() ?? '';
      if (
        tag === 'kxc-main-ui' ||
        el.dataset?.kxcQuickPeek === 'true' ||
        el.dataset?.kxcQpBackdrop === 'true'
      ) {
        return null;
      }
      if (
        tag === 'a' &&
        isExternalTimelineAnchor(el as HTMLAnchorElement)
      ) {
        return null;
      }
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        el.isContentEditable ||
        el.getAttribute?.('contenteditable') === 'true' ||
        el.getAttribute?.('role') === 'textbox'
      ) {
        return null;
      }
      if (
        !collapseHost &&
        tag === 'kxc-inline' &&
        el.dataset?.kxcKind === 'collapse'
      ) {
        collapseHost = el;
      }
      if (!articleEl && isQuickPeekCardArticle(el)) {
        articleEl = el;
      }
    }

    if (!collapseHost && !articleEl && event.target instanceof Element) {
      const closestArticle =
        findClosestTweetArticle(event.target) ??
        event.target.closest<HTMLElement>('article[data-testid="notification"]');
      if (closestArticle) articleEl = closestArticle;
    }

    let record: ArticleRecord | undefined;
    let isCollapsedBar = false;

    if (collapseHost) {
      for (const cand of this.articles.values()) {
        const host = cand.collapse
          ? ((cand.collapse.container.getRootNode() as ShadowRoot)
              .host as HTMLElement)
          : undefined;
        if (host === collapseHost) {
          record = cand;
          isCollapsedBar = true;
          break;
        }
      }
    }

    if (!record && articleEl && isTweetArticle(articleEl)) {
      if (!this.articles.has(articleEl)) {
        this.process(articleEl);
      }
      record = this.articles.get(articleEl);
    }

    const targetArticle = record?.article ?? articleEl;
    if (!targetArticle) return null;

    const detailFocalId = getDetailPageFocalTweetId();
    if (detailFocalId && !isCollapsedBar) {
      const artId = this.extractArticleTweetId(targetArticle, record);
      if (!artId || artId === detailFocalId) {
        const quoteContainer = findEventQuoteContainer(
          rawPath,
          event.target,
          targetArticle
        );
        if (!quoteContainer) {
          return null;
        }
        return this.buildQuotedTargetFromFocalArticle(
          targetArticle,
          record,
          event,
          quoteContainer
        );
      }
    }

    return this.buildQuickPeekTargetFromArticle(
      targetArticle,
      record,
      isCollapsedBar,
      isCollapsedBar ? undefined : event
    );
  }
  private buildQuotedTargetFromFocalArticle(
    focalArticle: HTMLElement,
    record: ArticleRecord | undefined,
    event: MouseEvent,
    quoteContainer?: HTMLElement
  ): QuickPeekTargetInfo | null {
    const outer = this.buildQuickPeekTargetFromArticle(
      focalArticle,
      record,
      false,
      event
    );
    if (!outer) return null;
    const outerTweet = outer.tweet;
    let quotedId = outerTweet.quotedTweetId;
    let quotedHandle = outerTweet.quotedAuthor?.screenName ?? '';
    if (!quotedId) {
      const linkWrap = quoteContainer?.closest<HTMLElement>(
        'div[role="link"][data-href*="/status/"]'
      );
      const safeLinkWrap =
        linkWrap && focalArticle.contains(linkWrap) ? linkWrap : null;
      const quoteLink =
        safeLinkWrap ??
        quoteContainer?.querySelector<HTMLElement>('a[href*="/status/"]') ??
        focalArticle.querySelector<HTMLElement>(
          'div[role="link"][data-href*="/status/"], article article a[href*="/status/"]'
        );
      const rawHref =
        quoteLink?.getAttribute('data-href') ??
        quoteLink?.getAttribute('href') ??
        '';
      const m = rawHref.match(/\/([a-zA-Z0-9_]{1,15})\/status\/(\d+)/);
      if (m) {
        quotedHandle = m[1]!.toLowerCase() === 'i' ? '' : m[1]!;
        quotedId = m[2];
      }
    }
    if (!quotedId || !/^\d{1,30}$/.test(quotedId)) return null;
    let fallbackQuoteText = outerTweet.quotedText ?? '';
    if (!fallbackQuoteText) {
      const searchRoot =
        quoteContainer ??
        focalArticle.querySelector<HTMLElement>(
          'article article, div[role="link"][data-href*="/status/"]'
        );
      if (searchRoot) {
        const textNodes = Array.from(
          searchRoot.querySelectorAll<HTMLElement>(
            '[data-testid="tweetText"], div[lang]'
          )
        );
        const picked = textNodes
          .map((n) => (n.textContent ?? '').trim())
          .filter((t) => t.length > 0);
        if (picked.length > 0) {
          fallbackQuoteText = picked.join('\n');
        }
      }
    }
    const fallbackAuthor: ExtractedAuthor = outerTweet.quotedAuthor ?? {
      restId: '',
      screenName: quotedHandle,
      name: quotedHandle || 'X',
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
    const quotedRaw: ExtractedTweet = {
      tweetId: quotedId,
      ...(outerTweet.quotedCreatedAtMs
        ? { createdAtMs: outerTweet.quotedCreatedAtMs }
        : {}),
      text: fallbackQuoteText,
      ...(outerTweet.quotedCardText ? { cardText: outerTweet.quotedCardText } : {}),
      ...(outerTweet.quotedMediaItems?.length
        ? { hasMedia: true, mediaItems: outerTweet.quotedMediaItems }
        : {}),
      ...(outerTweet.quotedCommunityNote
        ? { communityNote: outerTweet.quotedCommunityNote }
        : {}),
      ...(outerTweet.quotedPoll ? { poll: outerTweet.quotedPoll } : {}),
      ...(outerTweet.quotedLinkCard
        ? { linkCard: outerTweet.quotedLinkCard }
        : {}),
      urls: outerTweet.quotedUrls ?? [],
      ...(outerTweet.urlMap ? { urlMap: outerTweet.urlMap } : {}),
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
    const built = this.buildQuickPeekTargetFromTweet(quotedRaw);
    const remappedTrigger: QuickPeekMediaTrigger | undefined =
      outer.mediaTrigger && outer.mediaTrigger.scope === 'quote'
        ? { ...outer.mediaTrigger, scope: 'focal' }
        : undefined;
    return {
      ...built,
      ...(outer.quotedPhotoCache?.length
        ? { photoCache: outer.quotedPhotoCache }
        : {}),
      ...(outer.quotedVideoHandoff
        ? { videoHandoff: outer.quotedVideoHandoff }
        : {}),
      ...(outer.quotedVideoHandoffs?.length
        ? { videoHandoffs: outer.quotedVideoHandoffs }
        : {}),
      ...(remappedTrigger ? { mediaTrigger: remappedTrigger } : {}),
    };
  }
  private buildQuickPeekTargetFromArticle(
    targetArticle: HTMLElement,
    record?: ArticleRecord,
    isCollapsedBar = false,
    sourceEvent?: MouseEvent
  ): QuickPeekTargetInfo | null {
    const statusHref = extractArticleStatusHref(targetArticle);
    const match = statusHref?.match(/\/([a-zA-Z0-9_]{1,15})\/status\/(\d+)/);
    const tweetId = record?.tweetId ?? match?.[2];
    const rawHandle = match?.[1] ?? '';
    const domHandle = rawHandle.toLowerCase() === 'i' ? '' : rawHandle;
    if (!tweetId || !/^\d{1,30}$/.test(tweetId)) return null;

    let tweet = this.tweets.get(tweetId);
    let author =
      tweet?.author ??
      (domHandle ? this.authors.get(domHandle.toLowerCase()) : undefined);

    const findOwnAvatarImg = (): HTMLImageElement | null => {
      const legacy = targetArticle.querySelector<HTMLImageElement>(
        '[data-testid="Tweet-User-Avatar"] img'
      );
      if (legacy && !isInsideQuotedTweet(legacy, targetArticle)) return legacy;
      const xwebAvatar = Array.from(
        targetArticle.querySelectorAll<HTMLImageElement>(
          '.x-avatar img, img[src*="/profile_images/"]'
        )
      ).find((img) => !isInsideQuotedTweet(img, targetArticle));
      return xwebAvatar ?? null;
    };

    if (!author) {
      const nameBlock = targetArticle.querySelector('[data-testid="User-Name"]');
      const xwebNameText =
        !nameBlock && domHandle
          ? Array.from(
              targetArticle.querySelectorAll<HTMLAnchorElement>(
                `a[href="/${domHandle}" i]`
              )
            )
              .filter((a) => !isInsideQuotedTweet(a, targetArticle))
              .map((a) => a.textContent?.trim() ?? '')
              .find((t) => t.length > 0 && !t.startsWith('@'))
          : undefined;
      const rawDisplayName =
        nameBlock?.querySelector('span')?.textContent?.trim() ||
        xwebNameText ||
        domHandle ||
        'X';
      const avatarImg = findOwnAvatarImg();
      const safeAvatar =
        avatarImg?.src && isSafeTwimgMediaUrl(avatarImg.src)
          ? avatarImg.src
          : undefined;
      author = {
        restId: '',
        screenName: domHandle,
        name: rawDisplayName,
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
        ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
      };
    }

    if (!tweet) {
      const legacyTextEl = targetArticle.querySelector(
        '[data-testid="tweetText"]'
      );
      const isOwnTextCandidate = (el: HTMLElement): boolean =>
        !isInsideQuotedTweet(el, targetArticle) &&
        !el.closest('a[href]') &&
        !el.closest('button, [role="button"]') &&
        Boolean(el.textContent?.trim());
      const xwebTextEl = !legacyTextEl
        ? (Array.from(
            targetArticle.querySelectorAll<HTMLElement>('div[lang][dir="auto"]')
          ).find(isOwnTextCandidate) ??
            Array.from(
              targetArticle.querySelectorAll<HTMLElement>('div[dir="auto"]')
            ).find(
              (el) =>
                isOwnTextCandidate(el) &&
                (el.textContent?.trim() ?? '') !== author?.name
            ) ??
            null)
        : null;
      const textEl = legacyTextEl ?? xwebTextEl;
      const domUrls: string[] = [];
      const domUrlMap: Record<string, string> = {};
      const extractDomTextAndUrls = (root: Element | null): string => {
        if (!root) return '';
        let buf = '';
        const walk = (node: Node) => {
          if (node.nodeType === Node.TEXT_NODE) {
            buf += node.textContent ?? '';
            return;
          }
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          const el = node as HTMLElement;
          const tag = el.tagName.toLowerCase();
          if (tag === 'img') {
            const alt = el.getAttribute('alt');
            if (alt) buf += alt;
            return;
          }
          if (tag === 'br') {
            buf += '\n';
            return;
          }
          if (tag === 'a') {
            const visibleText = (el.textContent ?? '').trim();
            const rawHref = (el.getAttribute('href') ?? '').trim();
            // Keep @mentions, #hashtags, $cashtags verbatim for RichTweetText
            if (
              visibleText.startsWith('@') ||
              visibleText.startsWith('#') ||
              visibleText.startsWith('$')
            ) {
              buf += el.textContent ?? '';
              return;
            }
            if (/^https?:\/\//i.test(rawHref) && rawHref.length <= 2048) {
              if (/^https?:\/\/t\.co\/[a-zA-Z0-9]+$/i.test(rawHref)) {
                const candidate = visibleText.replace(/…$/, '').trim();
                const isTruncated = visibleText.endsWith('…') || visibleText.endsWith('...');
                if (
                  !isTruncated &&
                  /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(
                    candidate
                  )
                ) {
                  const full = /^https?:\/\//i.test(candidate)
                    ? candidate
                    : `https://${candidate}`;
                  try {
                    const parsed = new URL(full);
                    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                      domUrlMap[rawHref] = parsed.toString();
                      if (!domUrls.includes(parsed.toString())) {
                        domUrls.push(parsed.toString());
                      }
                    }
                  } catch {
                    // Ignore malformed display URL
                  }
                }
                buf += rawHref;
                return;
              }
              if (!domUrls.includes(rawHref)) {
                domUrls.push(rawHref);
              }
              buf += rawHref;
              return;
            }
          }
          for (const child of Array.from(el.childNodes)) {
            walk(child);
          }
        };
        walk(root);
        return buf;
      };
      const domText = extractDomTextAndUrls(textEl);
      const timeEl = targetArticle.querySelector('time[datetime]');
      const parsedTime = timeEl?.getAttribute('datetime')
        ? Date.parse(timeEl.getAttribute('datetime')!)
        : NaN;
      const domPhotos: ExtractedMediaItem[] = [];
      for (const v of Array.from(
        targetArticle.querySelectorAll<HTMLVideoElement>(
          '[data-testid="videoPlayer"] video, [data-testid="videoComponent"] video, video'
        )
      )) {
        if (domPhotos.length >= 8 || isInsideQuotedTweet(v, targetArticle))
          continue;
        const rawSrc = v.currentSrc || v.src || '';
        const directMp4 = isSafeTwimgMediaUrl(rawSrc)
          ? rawSrc.trim()
          : undefined;
        const safePoster = isSafeTwimgMediaUrl(v.poster)
          ? v.poster.trim()
          : undefined;
        domPhotos.push({
          type: directMp4?.includes('/tweet_video/') ? 'animated_gif' : 'video',
          url: safePoster || directMp4 || '',
          ...(directMp4 ? { videoUrl: directMp4 } : {}),
        });
      }
      for (const img of Array.from(
        targetArticle.querySelectorAll<HTMLImageElement>(
          '[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]'
        )
      )) {
        if (
          domPhotos.length >= 8 ||
          isInsideQuotedTweet(img, targetArticle) ||
          !isSafeTwimgMediaUrl(img.currentSrc || img.src)
        ) {
          continue;
        }
        const liveImgSrc = (img.currentSrc || img.src).trim();
        try {
          const orig = new URL(liveImgSrc);
          if (orig.hostname.toLowerCase() === 'pbs.twimg.com') {
            orig.searchParams.set('name', 'orig');
          }
          domPhotos.push({
            type: 'photo',
            url: liveImgSrc,
            origUrl: orig.toString(),
            ...(img.alt?.trim() ? { alt: img.alt.trim().slice(0, 500) } : {}),
          });
        } catch {
          // Ignore malformed img src
        }
      }
      tweet = {
        tweetId,
        ...(Number.isFinite(parsedTime) ? { createdAtMs: parsedTime } : {}),
        text: domText,
        ...(domPhotos.length > 0
          ? { hasMedia: true, mediaItems: domPhotos }
          : {}),
        urls: domUrls,
        ...(Object.keys(domUrlMap).length > 0 ? { urlMap: domUrlMap } : {}),
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 0,
        favoriteCount: 0,
        viewCount: 0,
        scene:
          typeof window !== 'undefined' &&
          /^\/(?:i\/)?notifications(?:\/|$)/i.test(window.location.pathname)
            ? 'notifications'
            : 'timeline',
        author,
      };
    } else if (!tweet.mediaItems || tweet.mediaItems.length === 0) {
      const domVideo = Array.from(
        targetArticle.querySelectorAll<HTMLVideoElement>(
          '[data-testid="videoPlayer"] video, [data-testid="videoComponent"] video, video'
        )
      ).find((v) => !isInsideQuotedTweet(v, targetArticle));
      if (domVideo) {
        const rawSrc = domVideo.currentSrc || domVideo.src || '';
        const directMp4 = isSafeTwimgMediaUrl(rawSrc)
          ? rawSrc.trim()
          : undefined;
        const safePoster = isSafeTwimgMediaUrl(domVideo.poster)
          ? domVideo.poster.trim()
          : undefined;
        tweet = {
          ...tweet,
          hasMedia: true,
          mediaItems: [
            {
              type: directMp4?.includes('/tweet_video/')
                ? 'animated_gif'
                : 'video',
              url: safePoster || directMp4 || '',
              ...(directMp4 ? { videoUrl: directMp4 } : {}),
            },
          ],
        };
      }
    }

    const xwebLikeBtn = findOwnArticleButtonByIcon(targetArticle, [
      'icon-heart',
      'icon-heart-fill',
    ]);
    const xwebBookmarkBtn = findOwnArticleButtonByIcon(targetArticle, [
      'icon-bookmark',
      'icon-bookmark-fill',
    ]);
    const xwebRepostBtn = findOwnArticleButtonByIcon(targetArticle, [
      'icon-repost',
      'icon-repost-fill',
    ]);
    const domLiked =
      Boolean(targetArticle.querySelector('[data-testid="unlike"]')) ||
      Boolean(
        xwebLikeBtn &&
          (xwebLikeBtn.getAttribute('aria-pressed') === 'true' ||
            hasSvgIcon(xwebLikeBtn, ['icon-heart-fill']))
      );
    const domUnliked =
      Boolean(targetArticle.querySelector('[data-testid="like"]')) ||
      Boolean(
        xwebLikeBtn &&
          xwebLikeBtn.getAttribute('aria-pressed') === 'false' &&
          !hasSvgIcon(xwebLikeBtn, ['icon-heart-fill'])
      );
    const domBookmarked =
      Boolean(targetArticle.querySelector('[data-testid="removeBookmark"]')) ||
      Boolean(
        xwebBookmarkBtn &&
          (xwebBookmarkBtn.getAttribute('aria-pressed') === 'true' ||
            hasSvgIcon(xwebBookmarkBtn, ['icon-bookmark-fill']))
      );
    const domUnbookmarked =
      Boolean(targetArticle.querySelector('[data-testid="bookmark"]')) ||
      Boolean(
        xwebBookmarkBtn &&
          xwebBookmarkBtn.getAttribute('aria-pressed') === 'false' &&
          !hasSvgIcon(xwebBookmarkBtn, ['icon-bookmark-fill'])
      );
    const domRetweeted =
      Boolean(targetArticle.querySelector('[data-testid="unretweet"]')) ||
      Boolean(
        xwebRepostBtn && xwebRepostBtn.getAttribute('aria-pressed') === 'true'
      );
    const domUnretweeted =
      Boolean(targetArticle.querySelector('[data-testid="retweet"]')) ||
      Boolean(
        xwebRepostBtn && xwebRepostBtn.getAttribute('aria-pressed') === 'false'
      );
    if (
      domLiked ||
      domUnliked ||
      domBookmarked ||
      domUnbookmarked ||
      domRetweeted ||
      domUnretweeted
    ) {
      tweet = {
        ...tweet,
        ...(domLiked
          ? { viewerFavorited: true }
          : domUnliked
            ? { viewerFavorited: false }
            : {}),
        ...(domBookmarked
          ? { viewerBookmarked: true }
          : domUnbookmarked
            ? { viewerBookmarked: false }
            : {}),
        ...(domRetweeted
          ? { viewerRetweeted: true }
          : domUnretweeted
            ? { viewerRetweeted: false }
            : {}),
      };
    }

    const domAvatarEl = findOwnAvatarImg();
    const rawAvatarSrc = (domAvatarEl?.currentSrc || domAvatarEl?.src || '').trim();
    const cachedAvatarUrl = isSafeTwimgMediaUrl(rawAvatarSrc)
      ? rawAvatarSrc
      : undefined;

    const allArticlePhotoImgs = Array.from(
      targetArticle.querySelectorAll<HTMLImageElement>(
        '[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]'
      )
    );
    const primaryPhotoImgs = allArticlePhotoImgs.filter(
      (img) => !isInsideQuotedTweet(img, targetArticle)
    );
    const quotedPhotoImgs = allArticlePhotoImgs.filter((img) =>
      isInsideQuotedTweet(img, targetArticle)
    );
    const photoCache = captureDomPhotoEntries(primaryPhotoImgs);
    const quotedPhotoCache = captureDomPhotoEntries(quotedPhotoImgs);

    const allArticleVideos = Array.from(
      targetArticle.querySelectorAll<HTMLVideoElement>(
        '[data-testid="videoPlayer"] video, [data-testid="videoComponent"] video, video'
      )
    );
    const primaryDomVideos = allArticleVideos.filter(
      (v) => !isInsideQuotedTweet(v, targetArticle)
    );
    const quotedDomVideos = allArticleVideos.filter((v) =>
      isInsideQuotedTweet(v, targetArticle)
    );
    const videoHandoffs = primaryDomVideos
      .map((v) => captureDomVideoHandoff(v))
      .filter((h): h is QuickPeekVideoHandoff => Boolean(h));
    const quotedVideoHandoffs = quotedDomVideos
      .map((v) => captureDomVideoHandoff(v))
      .filter((h): h is QuickPeekVideoHandoff => Boolean(h));
    const videoHandoff = videoHandoffs[0];
    const quotedVideoHandoff = quotedVideoHandoffs[0];
    if (
      (!tweet.quotedMediaItems || tweet.quotedMediaItems.length === 0) &&
      (quotedDomVideos.length > 0 || quotedPhotoImgs.length > 0)
    ) {
      const domQuotedMedia: ExtractedMediaItem[] = [];
      for (const v of quotedDomVideos) {
        if (domQuotedMedia.length >= 8) break;
        const rawSrc = v.currentSrc || v.src || '';
        const directMp4 = isSafeTwimgMediaUrl(rawSrc)
          ? rawSrc.trim()
          : undefined;
        const safePoster = isSafeTwimgMediaUrl(v.poster)
          ? v.poster.trim()
          : undefined;
        domQuotedMedia.push({
          type: directMp4?.includes('/tweet_video/') ? 'animated_gif' : 'video',
          url: safePoster || directMp4 || '',
          ...(directMp4 ? { videoUrl: directMp4 } : {}),
        });
      }
      for (const img of quotedPhotoImgs) {
        if (domQuotedMedia.length >= 8) break;
        const liveImgSrc = (img.currentSrc || img.src || '').trim();
        if (!isSafeTwimgMediaUrl(liveImgSrc)) continue;
        try {
          const orig = new URL(liveImgSrc);
          if (orig.hostname.toLowerCase() === 'pbs.twimg.com') {
            orig.searchParams.set('name', 'orig');
          }
          domQuotedMedia.push({
            type: 'photo',
            url: liveImgSrc,
            origUrl: orig.toString(),
            ...(img.alt?.trim() ? { alt: img.alt.trim().slice(0, 500) } : {}),
          });
        } catch {
          // Ignore malformed img src
        }
      }
      if (domQuotedMedia.length > 0) {
        tweet = {
          ...tweet,
          quotedMediaItems: domQuotedMedia,
        };
      }
    }
    const mediaDirectEnabled =
      this.config?.quickPeek?.mediaDirectTheatre !== false;
    const autoUnmuteEnabled =
      this.config?.quickPeek?.theatreAutoUnmute !== false;
    const mediaTrigger =
      mediaDirectEnabled && sourceEvent && !isCollapsedBar
        ? detectClickedMediaTrigger(
            sourceEvent,
            targetArticle,
            primaryDomVideos,
            quotedDomVideos,
            primaryPhotoImgs,
            quotedPhotoImgs,
            tweet,
            autoUnmuteEnabled
          )
        : undefined;

    const decision =
      record?.collapse?.decision ??
      (this.config && this.tweets.has(tweetId)
        ? evaluateTweet(
            tweet,
            this.config,
            this.snapshot,
            this.tracker,
            false,
            this.duplicateTracker,
            this.evalOptions()
          )
        : undefined);
    const hasValidUid =
      typeof author.restId === 'string' && NUMERIC_UID_RE.test(author.restId);
    const xray = hasValidUid ? this.computeXRay(author) : undefined;
    const postXRay = this.computePostXRay(tweet);
    const isSelf = Boolean(
      this.viewerUid && hasValidUid && author.restId === this.viewerUid
    );

    return {
      tweet,
      author,
      decision,
      xray,
      postXRay,
      isSelf,
      isCollapsedBar: isCollapsedBar || Boolean(decision?.blocked),
      ...(record?.collapse?.toggle
        ? { toggleCollapse: record.collapse.toggle }
        : {}),
      ...(cachedAvatarUrl ? { cachedAvatarUrl } : {}),
      ...(photoCache.length > 0 ? { photoCache } : {}),
      ...(quotedPhotoCache.length > 0 ? { quotedPhotoCache } : {}),
      ...(videoHandoff ? { videoHandoff } : {}),
      ...(videoHandoffs.length > 0 ? { videoHandoffs } : {}),
      ...(quotedVideoHandoff ? { quotedVideoHandoff } : {}),
      ...(quotedVideoHandoffs.length > 0 ? { quotedVideoHandoffs } : {}),
      ...(mediaTrigger ? { mediaTrigger } : {}),
    };
  }
  private extractArticleTweetId(
    article: HTMLElement,
    record?: ArticleRecord
  ): string | undefined {
    if (record?.tweetId && /^\d{1,30}$/.test(record.tweetId)) {
      return record.tweetId;
    }
    const statusHref = extractArticleStatusHref(article);
    const match = statusHref?.match(/\/([a-zA-Z0-9_]{1,15})\/status\/(\d+)/);
    return match?.[2];
  }
  private isArticleVisiblyNavigable(
    article: HTMLElement,
    record?: ArticleRecord
  ): boolean {
    if (!article.isConnected) return false;
    if (
      article.getAttribute('data-kxc-hidden') === 'true' ||
      article.closest('[data-kxc-hidden="true"]')
    ) {
      return false;
    }
    if (record?.collapse && !record.expanded) return false;
    const tweetId = this.extractArticleTweetId(article, record);
    if (!tweetId) return false;
    if (record?.collapse) return false;
    const cachedTweet = this.tweets.get(tweetId);
    if (cachedTweet?.isPromoted) return false;
    return true;
  }
  private listNavigableQuickPeekArticles(): Array<{
    article: HTMLElement;
    record?: ArticleRecord;
    tweetId: string;
    effectiveTweetId: string;
  }> {
    const nodes = queryAllTweetArticles();
    const seen = new Set<string>();
    const list: Array<{
      article: HTMLElement;
      record?: ArticleRecord;
      tweetId: string;
      effectiveTweetId: string;
    }> = [];
    for (const el of nodes) {
      if (!this.articles.has(el)) {
        this.process(el);
      }
      const record = this.articles.get(el);
      if (!this.isArticleVisiblyNavigable(el, record)) continue;
      const tweetId = this.extractArticleTweetId(el, record);
      if (!tweetId || seen.has(tweetId)) continue;
      seen.add(tweetId);
      const cached = this.tweets.get(tweetId);
      const effectiveTweetId = cached?.retweetedTweetId || tweetId;
      list.push({ article: el, record, tweetId, effectiveTweetId });
    }
    return list;
  }
  getQuickPeekNeighborsInfo(currentTweetId: string): {
    hasPrev: boolean;
    hasNext: boolean;
  } {
    if (!currentTweetId) return { hasPrev: false, hasNext: false };
    const list = this.listNavigableQuickPeekArticles();
    const idx = list.findIndex(
      (item) =>
        item.tweetId === currentTweetId ||
        item.effectiveTweetId === currentTweetId
    );
    if (idx < 0) return { hasPrev: false, hasNext: false };
    return {
      hasPrev: idx > 0,
      hasNext: idx < list.length - 1,
    };
  }
  resolveAdjacentQuickPeekTarget(
    currentTweetId: string,
    direction: 'next' | 'prev'
  ): {
    target: QuickPeekTargetInfo;
    hasPrev: boolean;
    hasNext: boolean;
  } | null {
    if (!currentTweetId) return null;
    const list = this.listNavigableQuickPeekArticles();
    const idx = list.findIndex(
      (item) =>
        item.tweetId === currentTweetId ||
        item.effectiveTweetId === currentTweetId
    );
    if (idx < 0) return null;
    const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
    const entry = list[nextIdx];
    if (!entry) return null;
    try {
      entry.article.scrollIntoView?.({
        block: 'center',
        behavior: 'instant',
      });
    } catch {
      try {
        entry.article.scrollIntoView?.({ block: 'center' });
      } catch {
        // Ignore jsdom / unsupported scrollIntoView options
      }
    }
    const target = this.buildQuickPeekTargetFromArticle(
      entry.article,
      entry.record,
      false
    );
    if (!target) return null;
    return {
      target,
      hasPrev: nextIdx > 0,
      hasNext: nextIdx < list.length - 1,
    };
  }
  findConnectedArticleByTweetId(tweetId: string): HTMLElement | null {
    if (!tweetId || !/^\d{1,30}$/.test(tweetId)) return null;
    for (const [article, record] of this.articles.entries()) {
      if (
        !article.isConnected ||
        article.getAttribute('data-kxc-hidden') === 'true' ||
        article.closest('[data-kxc-hidden="true"]')
      ) {
        continue;
      }
      const recTweet = record.tweetId
        ? this.tweets.get(record.tweetId)
        : undefined;
      if (
        record.tweetId === tweetId ||
        recTweet?.retweetedTweetId === tweetId
      ) {
        return article;
      }
    }
    for (const el of queryAllTweetArticles()) {
      if (
        !el.isConnected ||
        el.getAttribute('data-kxc-hidden') === 'true' ||
        el.closest('[data-kxc-hidden="true"]')
      ) {
        continue;
      }
      const extractedId = this.extractArticleTweetId(el);
      if (extractedId === tweetId) {
        return el;
      }
    }
    return null;
  }
  async tryNativeDomTweetAction(
    tweetId: string,
    action: NativeTweetActionKind
  ): Promise<boolean> {
    const article = this.findConnectedArticleByTweetId(tweetId);
    if (!article) return false;
    const isBtnEnabled = (el: HTMLElement | null): el is HTMLElement =>
      Boolean(
        el &&
          el.isConnected &&
          el.getAttribute('aria-disabled') !== 'true' &&
          !(el as HTMLButtonElement).disabled
      );

    if (action === 'favorite' || action === 'unfavorite') {
      const targetSel =
        action === 'favorite'
          ? '[data-testid="like"]'
          : '[data-testid="unlike"]';
      const alreadySel =
        action === 'favorite'
          ? '[data-testid="unlike"]'
          : '[data-testid="like"]';
      const legacyBtn = article.querySelector<HTMLElement>(targetSel);
      if (isBtnEnabled(legacyBtn)) {
        legacyBtn.click();
        return true;
      }
      if (article.querySelector(alreadySel)) return true;

      const xwebBtn = findOwnArticleButtonByIcon(article, [
        'icon-heart',
        'icon-heart-fill',
      ]);
      if (xwebBtn) {
        const isActive =
          xwebBtn.getAttribute('aria-pressed') === 'true' ||
          hasSvgIcon(xwebBtn, ['icon-heart-fill']);
        const wantActive = action === 'favorite';
        if (isActive === wantActive) return true;
        if (isBtnEnabled(xwebBtn)) {
          xwebBtn.click();
          return true;
        }
      }
      return false;
    }

    if (action === 'bookmark' || action === 'unbookmark') {
      const targetSel =
        action === 'bookmark'
          ? '[data-testid="bookmark"]'
          : '[data-testid="removeBookmark"]';
      const alreadySel =
        action === 'bookmark'
          ? '[data-testid="removeBookmark"]'
          : '[data-testid="bookmark"]';
      const legacyBtn = article.querySelector<HTMLElement>(targetSel);
      if (isBtnEnabled(legacyBtn)) {
        legacyBtn.click();
        return true;
      }
      if (article.querySelector(alreadySel)) return true;

      const xwebBtn = findOwnArticleButtonByIcon(article, [
        'icon-bookmark',
        'icon-bookmark-fill',
      ]);
      if (xwebBtn) {
        const isActive =
          xwebBtn.getAttribute('aria-pressed') === 'true' ||
          hasSvgIcon(xwebBtn, ['icon-bookmark-fill']);
        const wantActive = action === 'bookmark';
        if (isActive === wantActive) return true;
        if (isBtnEnabled(xwebBtn)) {
          xwebBtn.click();
          return true;
        }
      }
      return false;
    }

    if (action === 'retweet' || action === 'unretweet') {
      const targetSel =
        action === 'retweet'
          ? '[data-testid="retweet"]'
          : '[data-testid="unretweet"]';
      const alreadySel =
        action === 'retweet'
          ? '[data-testid="unretweet"]'
          : '[data-testid="retweet"]';
      const confirmSel =
        action === 'retweet'
          ? '[data-testid="retweetConfirm"]'
          : '[data-testid="unretweetConfirm"]';
      let btn = article.querySelector<HTMLElement>(targetSel);
      if (!btn) {
        if (article.querySelector(alreadySel)) return true;
        const xwebBtn = findOwnArticleButtonByIcon(article, [
          'icon-repost',
          'icon-repost-fill',
        ]);
        if (xwebBtn) {
          const isActive = xwebBtn.getAttribute('aria-pressed') === 'true';
          const wantActive = action === 'retweet';
          if (isActive === wantActive) return true;
          btn = xwebBtn;
        }
      }
      if (!isBtnEnabled(btn)) {
        return false;
      }
      const isVisibleMenuItem = (el: HTMLElement): boolean => {
        if (
          el.hidden ||
          el.getAttribute('aria-hidden') === 'true' ||
          el.closest('[hidden], [data-closed], [aria-hidden="true"]')
        ) {
          return false;
        }
        try {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
          const menu = el.closest<HTMLElement>('[role="menu"]');
          if (menu) {
            const mcs = getComputedStyle(menu);
            if (mcs.display === 'none' || mcs.visibility === 'hidden') {
              return false;
            }
          }
        } catch {
          // Ignore computed style errors in detached trees
        }
        return true;
      };
      btn.click();
      const deadline = Date.now() + 360;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 24));
        const confirmBtn =
          document.querySelector<HTMLElement>(confirmSel) ??
          Array.from(
            document.querySelectorAll<HTMLElement>(
              '[role="menu"] [role="menuitem"]'
            )
          ).find(
            (item) =>
              isVisibleMenuItem(item) &&
              hasSvgIcon(item, ['icon-repost', 'icon-repost-fill'])
          ) ??
          null;
        if (isBtnEnabled(confirmBtn)) {
          confirmBtn.click();
          return true;
        }
      }
      // Clean up any open retweet dropdown menu before falling back to Channel 2
      if (article.isConnected) {
        try {
          window.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
          );
        } catch {
          // Ignore synthetic key event errors
        }
      }
      return false;
    }

    return false;
  }
  tryTriggerNativeReplyModal(tweetId: string): boolean {
    const article = this.findConnectedArticleByTweetId(tweetId);
    if (!article) return false;
    const replyBtn =
      article.querySelector<HTMLElement>('[data-testid="reply"]') ??
      findOwnArticleButtonByIcon(article, ['icon-reply']);
    if (
      !replyBtn ||
      !replyBtn.isConnected ||
      replyBtn.getAttribute('aria-disabled') === 'true' ||
      (replyBtn as HTMLButtonElement).disabled
    ) {
      return false;
    }
    replyBtn.click();
    return true;
  }
  applySessionTweetInteraction(
    tweetId: string,
    patch: {
      favorited?: boolean;
      bookmarked?: boolean;
      retweeted?: boolean;
      favDelta?: number;
      rtDelta?: number;
      bmDelta?: number;
    }
  ): void {
    const applyTo = (tw: ExtractedTweet): ExtractedTweet => {
      const isRtMatch = tw.retweetedTweetId === tweetId;
      return {
        ...tw,
        ...(patch.favorited !== undefined
          ? { viewerFavorited: patch.favorited }
          : {}),
        ...(patch.bookmarked !== undefined
          ? { viewerBookmarked: patch.bookmarked }
          : {}),
        ...(patch.retweeted !== undefined
          ? { viewerRetweeted: patch.retweeted }
          : {}),
        ...(patch.favDelta
          ? isRtMatch
            ? {
                retweetedFavoriteCount: Math.max(
                  0,
                  (tw.retweetedFavoriteCount ?? tw.favoriteCount ?? 0) +
                    patch.favDelta
                ),
              }
            : {
                favoriteCount: Math.max(
                  0,
                  (tw.favoriteCount ?? 0) + patch.favDelta
                ),
              }
          : {}),
        ...(patch.rtDelta
          ? isRtMatch
            ? {
                retweetedRetweetCount: Math.max(
                  0,
                  (tw.retweetedRetweetCount ?? tw.retweetCount ?? 0) +
                    patch.rtDelta
                ),
              }
            : {
                retweetCount: Math.max(
                  0,
                  (tw.retweetCount ?? 0) + patch.rtDelta
                ),
              }
          : {}),
        ...(patch.bmDelta
          ? isRtMatch
            ? {
                retweetedBookmarkCount: Math.max(
                  0,
                  (tw.retweetedBookmarkCount ?? tw.bookmarkCount ?? 0) +
                    patch.bmDelta
                ),
              }
            : {
                bookmarkCount: Math.max(
                  0,
                  (tw.bookmarkCount ?? 0) + patch.bmDelta
                ),
              }
          : {}),
      };
    };
    const direct = this.tweets.get(tweetId);
    if (direct) {
      this.tweets.set(tweetId, applyTo(direct));
    }
    for (const [key, tw] of this.tweets.entries()) {
      if (tw.retweetedTweetId === tweetId) {
        this.tweets.set(key, applyTo(tw));
      }
    }
  }
  applySessionAuthorFollow(uid: string, following: boolean): void {
    if (!uid) return;
    for (const [handle, author] of this.authors.entries()) {
      if (author.restId === uid) {
        this.authors.set(handle, { ...author, following });
      }
    }
    for (const [id, tw] of this.tweets.entries()) {
      let changed = false;
      let next = tw;
      if (tw.author?.restId === uid && tw.author.following !== following) {
        next = { ...next, author: { ...tw.author, following } };
        changed = true;
      }
      if (
        tw.retweetedAuthor?.restId === uid &&
        tw.retweetedAuthor.following !== following
      ) {
        next = {
          ...next,
          retweetedAuthor: { ...tw.retweetedAuthor, following },
        };
        changed = true;
      }
      if (
        tw.quotedAuthor?.restId === uid &&
        tw.quotedAuthor.following !== following
      ) {
        next = { ...next, quotedAuthor: { ...tw.quotedAuthor, following } };
        changed = true;
      }
      if (changed) this.tweets.set(id, next);
    }
  }
  buildQuickPeekTargetFromTweet(rawTweet: ExtractedTweet): QuickPeekTargetInfo {
    const cached = rawTweet.tweetId
      ? this.tweets.get(rawTweet.tweetId)
      : undefined;
    const tweet: ExtractedTweet = cached
      ? {
          ...rawTweet,
          ...cached,
          mediaItems: cached.mediaItems?.length
            ? cached.mediaItems
            : rawTweet.mediaItems,
          urlMap: cached.urlMap ?? rawTweet.urlMap,
        }
      : rawTweet;
    if (tweet.tweetId && isValidTweet(tweet)) {
      this.upsertTweet(tweet);
    }
    const author =
      tweet.author?.screenName &&
      this.authors.get(tweet.author.screenName.toLowerCase())
        ? {
            ...this.authors.get(tweet.author.screenName.toLowerCase())!,
            ...tweet.author,
          }
        : tweet.author;
    const decision =
      this.config && tweet.tweetId
        ? evaluateTweet(
            tweet,
            this.config,
            this.snapshot,
            this.tracker,
            false,
            this.duplicateTracker,
            this.evalOptions()
          )
        : undefined;
    const hasValidUid =
      typeof author.restId === 'string' && NUMERIC_UID_RE.test(author.restId);
    const xray = hasValidUid ? this.computeXRay(author) : undefined;
    const postXRay = this.computePostXRay(tweet);
    const isSelf = Boolean(
      this.viewerUid && hasValidUid && author.restId === this.viewerUid
    );
    return {
      tweet,
      author,
      decision,
      xray,
      postXRay,
      isSelf,
      isCollapsedBar: Boolean(decision?.blocked),
    };
  }
  getViewerUid(): string | undefined {
    return this.viewerUid;
  }
  stop() {
    this.dispose();
  }
  dispose() {
    this.observer?.disconnect();
    this.teardownNav();
    this.themeObserver?.disconnect();
    window.removeEventListener('resize', this.syncNavAppearance);
    cancelAnimationFrame(this.frame);
    for (const record of this.articles.values()) {
      this.restore(record);
      this.remove(record.quick);
      this.remove(record.badge);
      record.article.removeAttribute('data-kxc-tweet');
    }
    this.remove(this.profile);
    this.remove(this.hovercard);
    this.style.remove();
    document.documentElement.removeAttribute('data-kxc-x-dark');
    document.documentElement.removeAttribute('data-kxc-hide-trends');
    document.documentElement.removeAttribute('data-kxc-hide-wtf');
    document.documentElement.removeAttribute('data-kxc-hide-grok-fab');
    document.documentElement.removeAttribute('data-kxc-hide-left-nav-bloat');
    document.documentElement.removeAttribute('data-kxc-hide-sidebar-premium');
    document.documentElement.removeAttribute('data-kxc-hide-nav');
    this.earlyWindowTweets = [];
    this.duplicateTracker.clear();
    this.copypastaTracker.clear();
    this.copypastaLateSources.clear();
    this.pendingTopSignals = [];
    this.capturedTopSignalFingerprints.clear();
    this.replyThreads.clear();
    this.replyHistoryCount = 0;
    this.articles.clear();
    this.listeners.clear();
    this.themeListeners.clear();
  }
}

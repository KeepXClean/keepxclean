import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FlaskConical,
  Pin,
  ShieldAlert,
  UserRoundCheck,
  X,
} from 'lucide-react';
import {
  buildQuickPeekMarkdownFilename,
  formatQuickPeekAsMarkdown,
  formatQuickPeekAsMarkdownFile,
  formatQuickPeekAsPlainText,
  inferObjectiveBlockTag,
  inspectExternalUrl,
  TIMED_MUTE_DURATIONS_MS,
  toTopSignalEntry,
  type ExtractedArticle,
  type ExtractedAuthor,
  type ExtractedTweet,
  type MatchedTarget,
  type NativeTweetActionKind,
  type PostXRayReport,
  type QuickPeekConfig,
  type QuickPeekCopyFormat,
  type QuickPeekPlaybackRate,
  type QuickPeekReplyLoadMode,
  type QuickPeekThreadResult,
  type UnwoundUrlInfo,
} from '@keepxclean/shared';
import {
  formatCount,
  useI18n,
  usePostXRayUiI18n,
  useQuickPeekUiI18n,
} from '../i18n';
import { command, isExtensionContextValid } from '../services/client';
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
} from './dom-controller';
import {
  armPointerReleaseShield,
  disarmPointerReleaseShield,
  QuickPeekMediaLightbox,
  type LightboxPhotoSlide,
  type QuickPeekLightboxState,
} from './QuickPeekLightbox';
import { QuickPeekActionsBar } from './quick-peek/QuickPeekActionsBar';
import { QuickPeekArticleView } from './quick-peek/QuickPeekArticleView';
import {
  QuickPeekCommunityNote,
  QuickPeekLinkCard,
  QuickPeekPollCard,
} from './quick-peek/QuickPeekCardSection';
import { MediaGallery } from './quick-peek/QuickPeekMedia';
import { QuickPeekPhotoTheatre } from './quick-peek/QuickPeekPhotoTheatre';
import { RichTweetText, UserAvatar } from './quick-peek/QuickPeekPrimitives';
import { QuickPeekShortcutHelp } from './quick-peek/QuickPeekShortcutHelp';
import { QuickPeekThreadSection } from './quick-peek/QuickPeekThreadSection';
import { QuickPeekToolbar } from './quick-peek/QuickPeekToolbar';
import type {
  QuickPeekPhotoTheatreState,
  QuickPeekReplyFilter,
  QuickPeekRequest,
  QuickPeekVideoCoordinator,
  QuickPeekVideoHandle,
} from './quick-peek/types';
import {
  buildCleanTweetUrl,
  canLiveCaptureVideo,
  disarmVideoMuteGuard,
  formatAgeShort,
  formatTimestampAge,
  guardVideoMuteAfterClose,
  hasNonEmptyTextSelection,
  isSafeHttpUrl,
  mergeStableMediaItems,
  readStoredSplitRightFraction,
  stripTrailingTcoNoise,
  triggerMediaDownload,
  triggerTextFileDownload,
  writeStoredSplitRightFraction,
} from './quick-peek/utils';

function buildPhotoTheatreSlidesForScope(
  items: ExtractedTweet['mediaItems'],
  photoCache: QuickPeekPhotoCacheEntry[] | undefined,
  scopeKey: string,
  downloadPrefix: string | undefined,
  initialIndex = 0
): QuickPeekPhotoTheatreState | null {
  if (!items || items.length === 0) return null;
  const slides: LightboxPhotoSlide[] = [];
  let ord = 0;
  for (const it of items) {
    if (it.type !== 'photo') continue;
    const curOrd = ord++;
    const targetId = extractTwimgMediaId(it.url);
    const matchedCache =
      (targetId
        ? photoCache?.find((c) => c.mediaId && c.mediaId === targetId)
        : undefined) ??
      (photoCache?.[curOrd] &&
      (!targetId ||
        !photoCache[curOrd]!.mediaId ||
        photoCache[curOrd]!.mediaId === targetId)
        ? photoCache[curOrd]
        : undefined);
    slides.push({
      item: it,
      seedSrc: matchedCache?.cachedUrl || it.url,
      width: it.width || matchedCache?.naturalWidth,
      height: it.height || matchedCache?.naturalHeight,
    });
  }
  if (slides.length === 0) return null;
  const safeIdx = Math.min(Math.max(0, initialIndex), slides.length - 1);
  return {
    scopeKey,
    slides,
    index: safeIdx,
    ...(downloadPrefix ? { downloadPrefix } : {}),
  };
}

function resolveInitialMediaTheatre(
  req: QuickPeekRequest,
  mediaDirectTheatre: boolean
): {
  stickyVideoId: string | null;
  pipLarge: boolean;
  photoTheatre: QuickPeekPhotoTheatreState | null;
  preferredVideoScope: 'focal' | 'quote' | null;
  preferredVideoOrd: number | undefined;
  autoUnmuteScope: 'focal' | 'quote' | null;
  autoUnmuteOrd: number | undefined;
  initialAspect: number | undefined;
} {
  const empty = {
    stickyVideoId: null,
    pipLarge: false,
    photoTheatre: null,
    preferredVideoScope: null,
    preferredVideoOrd: undefined,
    autoUnmuteScope: null,
    autoUnmuteOrd: undefined,
    initialAspect: undefined,
  };
  if (!mediaDirectTheatre || !req.mediaTrigger) return empty;
  const trigger = req.mediaTrigger;
  const isPureRt = req.tweet.retweetedText !== undefined;
  const effTweetId =
    isPureRt && req.tweet.retweetedTweetId
      ? req.tweet.retweetedTweetId
      : req.tweet.tweetId;
  const effAuthor =
    isPureRt && req.tweet.retweetedAuthor
      ? req.tweet.retweetedAuthor
      : req.tweet.author?.screenName
        ? req.tweet.author
        : req.author;
  const isQuote = trigger.scope === 'quote';
  const scopeItems = isQuote
    ? (req.tweet.quotedMediaItems ?? [])
    : (req.tweet.mediaItems ?? []);
  const scopeKey = isQuote
    ? `quote-${req.tweet.tweetId}`
    : `focal-${req.tweet.tweetId}`;

  if (trigger.kind === 'video') {
    const videoEntries: Array<{ idx: number; ord: number; item: NonNullable<ExtractedTweet['mediaItems']>[number] }> = [];
    let ord = 0;
    for (let i = 0; i < scopeItems.length; i++) {
      const it = scopeItems[i]!;
      if (it.type === 'video' || it.type === 'animated_gif') {
        videoEntries.push({ idx: i, ord: ord++, item: it });
      }
    }
    if (videoEntries.length === 0) return empty;
    const chosen =
      videoEntries[
        Math.min(Math.max(0, trigger.index), videoEntries.length - 1)
      ]!;
    const handoffs = isQuote
      ? (req.quotedVideoHandoffs ??
        (req.quotedVideoHandoff ? [req.quotedVideoHandoff] : []))
      : (req.videoHandoffs ?? (req.videoHandoff ? [req.videoHandoff] : []));
    const matchedHandoff = handoffs[chosen.ord] ?? handoffs[0];
    let aspect: number | undefined;
    if (chosen.item.width && chosen.item.height && chosen.item.height > 0) {
      aspect = chosen.item.width / chosen.item.height;
    } else if (
      matchedHandoff?.element &&
      matchedHandoff.element.videoWidth > 0 &&
      matchedHandoff.element.videoHeight > 0
    ) {
      aspect =
        matchedHandoff.element.videoWidth / matchedHandoff.element.videoHeight;
    }
    return {
      stickyVideoId: `${scopeKey}:video:${chosen.ord}`,
      pipLarge: true,
      photoTheatre: null,
      preferredVideoScope: trigger.scope,
      preferredVideoOrd: chosen.ord,
      autoUnmuteScope:
        trigger.autoUnmute && chosen.item.type === 'video'
          ? trigger.scope
          : null,
      autoUnmuteOrd:
        trigger.autoUnmute && chosen.item.type === 'video'
          ? chosen.ord
          : undefined,
      initialAspect: aspect,
    };
  }

  const photoCache = isQuote ? req.quotedPhotoCache : req.photoCache;
  const downloadPrefix = isQuote
    ? `${req.tweet.quotedAuthor?.screenName || 'quote'}-${req.tweet.quotedTweetId || effTweetId}`
    : `${effAuthor.screenName || 'x'}-${effTweetId}`;
  const pt = buildPhotoTheatreSlidesForScope(
    scopeItems,
    photoCache,
    scopeKey,
    downloadPrefix,
    trigger.index
  );
  if (!pt) return empty;
  const activeSlide = pt.slides[pt.index];
  const aspect =
    activeSlide?.width && activeSlide?.height && activeSlide.height > 0
      ? activeSlide.width / activeSlide.height
      : undefined;
  return {
    stickyVideoId: null,
    pipLarge: false,
    photoTheatre: pt,
    preferredVideoScope: null,
    preferredVideoOrd: undefined,
    autoUnmuteScope: null,
    autoUnmuteOrd: undefined,
    initialAspect: aspect,
  };
}

export type { QuickPeekRequest };
export { buildCleanTweetUrl, hasNonEmptyTextSelection };

export function QuickPeekPopover({
  request,
  viewerUid,
  canGoBack = false,
  canStepPrev = false,
  canStepNext = false,
  hasSubPopover = false,
  onDismissSubPopover,
  onGoBack,
  onStepTimeline,
  onNavigateTweet,
  onQueryTweetDetail,
  onNativeTweetAction,
  onNativeFollowUser,
  onTriggerNativeReply,
  onSyncTweetInteraction,
  onSyncAuthorFollow,
  onOpenQuickTag,
  onDisableTarget,
  onReplaySandbox,
  onClose,
  onToast,
}: {
  request: QuickPeekRequest;
  viewerUid?: string;
  canGoBack?: boolean;
  canStepPrev?: boolean;
  canStepNext?: boolean;
  hasSubPopover?: boolean;
  onDismissSubPopover?: () => void;
  onGoBack?: () => void;
  onStepTimeline?: (
    direction: 'prev' | 'next',
    preserveTheatre?: boolean
  ) => boolean;
  onNavigateTweet?: (nextTweet: ExtractedTweet, savedScrollTop?: number) => void;
  onQueryTweetDetail?: (
    focalTweetId: string,
    loadMode: 'auto' | 'manual',
    screenName?: string,
    cursor?: string
  ) => Promise<QuickPeekThreadResult>;
  onNativeTweetAction?: (
    tweetId: string,
    action: NativeTweetActionKind
  ) => Promise<
    | { ok: true; channel: 'dom' | 'api' }
    | { ok: false; code?: string; error: string }
  >;
  onNativeFollowUser?: (
    targetUid: string,
    follow: boolean
  ) => Promise<{ ok: true } | { ok: false; code?: string; error: string }>;
  onTriggerNativeReply?: (tweetId: string) => 'modal' | 'intent';
  onSyncTweetInteraction?: (
    tweetId: string,
    patch: {
      favorited?: boolean;
      bookmarked?: boolean;
      retweeted?: boolean;
      favDelta?: number;
      rtDelta?: number;
      bmDelta?: number;
    }
  ) => void;
  onSyncAuthorFollow?: (uid: string, following: boolean) => void;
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

  const mediaDirectTheatre =
    data?.config.quickPeek?.mediaDirectTheatre !== false;
  const mediaDirectTheatreRef = useRef(mediaDirectTheatre);
  mediaDirectTheatreRef.current = mediaDirectTheatre;
  const theatreAutoUnmute =
    data?.config.quickPeek?.theatreAutoUnmute !== false;

  const initialTheatreSeed = useMemo(
    () => resolveInitialMediaTheatre(request, mediaDirectTheatre),
    // Seeded only on initial mount; subsequent switches handled synchronously on openSeq / tweetId transition
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [pinned, setPinned] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [lightbox, setLightbox] = useState<QuickPeekLightboxState | null>(null);
  const [cinemaActive, setCinemaActive] = useState(false);
  const cinemaExitRef = useRef<(() => void) | null>(null);
  const [stickyVideoId, setStickyVideoId] = useState<string | null>(
    () => initialTheatreSeed.stickyVideoId
  );
  const [stickySlotHeight, setStickySlotHeight] = useState<number>(240);
  const [stickyCompactPlaceholder, setStickyCompactPlaceholder] = useState(
    () => Boolean(initialTheatreSeed.stickyVideoId && initialTheatreSeed.pipLarge)
  );
  const [pipLarge, setPipLarge] = useState(() => initialTheatreSeed.pipLarge);
  const [photoTheatre, setPhotoTheatre] =
    useState<QuickPeekPhotoTheatreState | null>(
      () => initialTheatreSeed.photoTheatre
    );
  const [preferredVideoTarget, setPreferredVideoTarget] = useState<{
    scope: 'focal' | 'quote' | null;
    ord: number | undefined;
  }>(() => ({
    scope: initialTheatreSeed.preferredVideoScope,
    ord: initialTheatreSeed.preferredVideoOrd,
  }));
  const [autoUnmuteTarget, setAutoUnmuteTarget] = useState<{
    scope: 'focal' | 'quote' | null;
    ord: number | undefined;
  }>(() => ({
    scope: initialTheatreSeed.autoUnmuteScope,
    ord: initialTheatreSeed.autoUnmuteOrd,
  }));
  const [theatreAspect, setTheatreAspect] = useState<number | undefined>(
    () => initialTheatreSeed.initialAspect
  );
  const [activeVideoDurationSec, setActiveVideoDurationSec] = useState<
    number | undefined
  >(undefined);
  const [customSplitRightFrac, setCustomSplitRightFrac] = useState<
    number | null
  >(() => readStoredSplitRightFraction());
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitDragCleanupRef = useRef<(() => void) | null>(null);
  const [viewportDims, setViewportDims] = useState<{ vw: number; vh: number }>(
    () =>
      typeof window === 'undefined'
        ? { vw: 1440, vh: 900 }
        : {
            vw: window.innerWidth || 1440,
            vh: window.innerHeight || 900,
          }
  );
  const [pipResizing, setPipResizing] = useState(false);
  const [popSettled, setPopSettled] = useState(() =>
    Boolean(initialTheatreSeed.stickyVideoId || initialTheatreSeed.photoTheatre)
  );
  const pipResizeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  useEffect(() => {
    const t = setTimeout(() => setPopSettled(true), 160);
    return () => {
      clearTimeout(t);
      if (pipResizeTimerRef.current !== undefined) {
        clearTimeout(pipResizeTimerRef.current);
      }
      splitDragCleanupRef.current?.();
      splitDragCleanupRef.current = null;
    };
  }, []);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVp = () => {
      setViewportDims({
        vw: window.innerWidth || 1440,
        vh: window.innerHeight || 900,
      });
    };
    syncVp();
    window.addEventListener('resize', syncVp);
    return () => window.removeEventListener('resize', syncVp);
  }, []);
  const stickyVideoIdRef = useRef<string | null>(
    initialTheatreSeed.stickyVideoId
  );
  const activePlayingVideoIdRef = useRef<string | null>(
    initialTheatreSeed.stickyVideoId
  );
  const dismissedStickyVideoIdRef = useRef<string | null>(null);
  const seenVideosInViewRef = useRef<Set<string>>(new Set());
  const lastVideoRelTopRef = useRef<Map<string, number>>(new Map());
  const programmaticScrollRef = useRef(0);
  const osPipSourceElsRef = useRef<Set<HTMLVideoElement>>(new Set());
  const videoRegistryRef = useRef(new Map<string, QuickPeekVideoHandle>());
  const videoDurationMapRef = useRef(new Map<string, number>());
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [threadResult, setThreadResult] =
    useState<QuickPeekThreadResult | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingMoreReplies, setLoadingMoreReplies] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const [replyFilter, setReplyFilter] = useState<QuickPeekReplyFilter>('all');
  const [replyLikedMap, setReplyLikedMap] = useState<Record<string, boolean>>(
    {}
  );
  const [replyLikeBusyMap, setReplyLikeBusyMap] = useState<
    Record<string, boolean>
  >({});
  const [blockedReplyUids, setBlockedReplyUids] = useState<Set<string>>(
    () => new Set()
  );
  const [rateLimitedAuto, setRateLimitedAuto] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [showHiddenSpam, setShowHiddenSpam] = useState(false);
  const [articleWide, setArticleWide] = useState(false);
  const [busyNativeActions, setBusyNativeActions] = useState<
    Partial<Record<'like' | 'bookmark' | 'retweet' | 'follow', boolean>>
  >({});
  const busyNativeActionsRef = useRef(busyNativeActions);
  busyNativeActionsRef.current = busyNativeActions;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [nativeOverlay, setNativeOverlay] = useState<{
    tweetId: string;
    favorited?: boolean;
    bookmarked?: boolean;
    retweeted?: boolean;
    favDelta: number;
    bmDelta: number;
    rtDelta: number;
  } | null>(null);
  const [followOverlay, setFollowOverlay] = useState<{
    uid: string;
    following: boolean;
  } | null>(null);

  const replyLoadMode: QuickPeekReplyLoadMode =
    data?.config.quickPeek?.replyLoadMode ?? 'on_demand';
  const copyFormat: QuickPeekCopyFormat =
    data?.config.quickPeek?.copyFormat ?? 'markdown';
  const enableShortcuts = data?.config.quickPeek?.enableShortcuts !== false;
  const playbackRate: QuickPeekPlaybackRate =
    data?.config.quickPeek?.playbackRate ?? 1;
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

  const pipLargeRef = useRef(pipLarge);
  pipLargeRef.current = pipLarge;

  const startPipLayoutTransition = () => {
    if (pipResizeTimerRef.current !== undefined) {
      clearTimeout(pipResizeTimerRef.current);
    }
    setPipResizing(true);
    pipResizeTimerRef.current = setTimeout(() => {
      pipResizeTimerRef.current = undefined;
      setPipResizing(false);
    }, 240);
  };

  // Reset per-tweet thread & media theatre state when switching tweets or re-opening on media
  const baseTweetId = request.tweet.tweetId;
  const prevTweetIdRef = useRef(baseTweetId);
  const prevOpenSeqRef = useRef(request.openSeq);
  const threadReqSeqRef = useRef(0);
  if (
    prevTweetIdRef.current !== baseTweetId ||
    prevOpenSeqRef.current !== request.openSeq
  ) {
    const tweetChanged = prevTweetIdRef.current !== baseTweetId;
    prevTweetIdRef.current = baseTweetId;
    prevOpenSeqRef.current = request.openSeq;
    const nextSeed = resolveInitialMediaTheatre(request, mediaDirectTheatre);
    if (tweetChanged) {
      threadReqSeqRef.current += 1;
      setThreadResult(null);
      setLoadingThread(false);
      setLoadingMoreReplies(false);
      setLoadMoreError('');
      setReplyFilter('all');
      setReplyLikedMap({});
      setReplyLikeBusyMap({});
      setBlockedReplyUids(new Set());
      videoDurationMapRef.current.clear();
      setActiveVideoDurationSec(undefined);
      setRateLimitedAuto(false);
      setThreadError('');
      setShowHiddenSpam(false);
      setBusyNativeActions({});
      setNativeOverlay(null);
      setFollowOverlay(null);
    }
    setMoreOpen(false);
    setShortcutHelpOpen(false);
    setLightbox(null);
    setCinemaActive(false);
    cinemaExitRef.current = null;
    stickyVideoIdRef.current = nextSeed.stickyVideoId;
    activePlayingVideoIdRef.current = nextSeed.stickyVideoId;
    dismissedStickyVideoIdRef.current = null;
    seenVideosInViewRef.current.clear();
    lastVideoRelTopRef.current.clear();
    programmaticScrollRef.current = 0;
    pipLargeRef.current = nextSeed.pipLarge;
    setStickyVideoId(nextSeed.stickyVideoId);
    setStickyCompactPlaceholder(
      Boolean(nextSeed.stickyVideoId && nextSeed.pipLarge)
    );
    setPipLarge(nextSeed.pipLarge);
    setPhotoTheatre(nextSeed.photoTheatre);
    setPreferredVideoTarget({
      scope: nextSeed.preferredVideoScope,
      ord: nextSeed.preferredVideoOrd,
    });
    setAutoUnmuteTarget({
      scope: nextSeed.autoUnmuteScope,
      ord: nextSeed.autoUnmuteOrd,
    });
    setTheatreAspect(nextSeed.initialAspect);
    setPipResizing(false);
    setArticleWide(false);
  }

  const cinemaActiveRef = useRef(cinemaActive);
  cinemaActiveRef.current = cinemaActive;
  const lightboxOpenRef = useRef(Boolean(lightbox));
  lightboxOpenRef.current = Boolean(lightbox);
  const photoTheatreRef = useRef(photoTheatre);
  photoTheatreRef.current = photoTheatre;

  const setStickyVideoIfChanged = (
    nextId: string | null,
    measuredHeight?: number
  ) => {
    if (measuredHeight && measuredHeight > 40) {
      setStickySlotHeight(Math.round(measuredHeight));
    }
    if (stickyVideoIdRef.current !== nextId) {
      stickyVideoIdRef.current = nextId;
      setStickyVideoId(nextId);
      setStickyCompactPlaceholder(false);
    }
  };

  const evaluateStickyVideoRef = useRef<(allowEnter?: boolean) => void>(
    () => undefined
  );
  evaluateStickyVideoRef.current = (allowEnter = false) => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      return;
    }
    const bodyEl = bodyRef.current;
    if (
      !bodyEl ||
      cinemaActiveRef.current ||
      lightboxOpenRef.current ||
      photoTheatreRef.current
    ) {
      setStickyVideoIfChanged(null);
      return;
    }

    const curStickyId = stickyVideoIdRef.current;
    if (curStickyId) {
      const curHandle = videoRegistryRef.current.get(curStickyId);
      const stageEl = curHandle?.getStageEl();
      if (!curHandle || !stageEl) {
        setStickyVideoIfChanged(null);
      }
      // Once floating, latch steadily so scrolling up or down never auto-docks or flickers.
      return;
    }

    const activeId = activePlayingVideoIdRef.current;
    if (!activeId) return;
    const handle = videoRegistryRef.current.get(activeId);
    const stageEl = handle?.getStageEl();
    if (!handle || !stageEl || handle.isGif) return;

    const bodyRect = bodyEl.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();
    if (stageRect.height <= 0 || bodyRect.height <= 0) return;

    const relTop = stageRect.top - bodyRect.top;
    const prevRelTop = lastVideoRelTopRef.current.get(activeId);
    lastVideoRelTopRef.current.set(activeId, relTop);

    const visiblePx = Math.max(
      0,
      Math.min(stageRect.bottom, bodyRect.bottom) -
        Math.max(stageRect.top, bodyRect.top)
    );
    const visibleRatio = visiblePx / stageRect.height;

    if (visibleRatio >= 0.22 || visiblePx >= 72) {
      seenVideosInViewRef.current.add(activeId);
    }

    if (visibleRatio >= 0.55 && dismissedStickyVideoIdRef.current === activeId) {
      dismissedStickyVideoIdRef.current = null;
    }

    if (!allowEnter || handle.isPaused()) return;
    if (dismissedStickyVideoIdRef.current === activeId) return;

    const wasInViewBefore =
      seenVideosInViewRef.current.has(activeId) ||
      (prevRelTop !== undefined &&
        prevRelTop >= -24 &&
        prevRelTop < bodyRect.height - 24);
    if (!wasInViewBefore) return;

    const scrollingDown =
      prevRelTop !== undefined && relTop < prevRelTop - 0.5;
    if (!scrollingDown) return;

    // Float promptly once >32% of the video has scrolled ABOVE the top edge of .kxc-qp-body
    // (still strictly top-edge only — never triggers when the video is below the fold).
    const belowTopPx = Math.max(0, stageRect.bottom - bodyRect.top);
    const belowTopRatio = belowTopPx / stageRect.height;
    if (relTop < -24 && belowTopRatio < 0.68) {
      setStickyVideoIfChanged(activeId, stageRect.height);
    }
  };

  useEffect(() => {
    const bodyEl = bodyRef.current;
    if (!bodyEl) return;
    const onBodyScroll = () => {
      if (programmaticScrollRef.current > 0) {
        programmaticScrollRef.current = Math.max(
          0,
          programmaticScrollRef.current - 1
        );
        evaluateStickyVideoRef.current(false);
        return;
      }
      evaluateStickyVideoRef.current(true);
    };
    const onWindowResize = () => {
      evaluateStickyVideoRef.current(false);
    };
    bodyEl.addEventListener('scroll', onBodyScroll, { passive: true });
    window.addEventListener('resize', onWindowResize);
    evaluateStickyVideoRef.current(false);
    return () => {
      bodyEl.removeEventListener('scroll', onBodyScroll);
      window.removeEventListener('resize', onWindowResize);
    };
  }, [baseTweetId, cinemaActive, lightbox]);

  const splitLayout: 'side' | 'stacked' =
    viewportDims.vw < 1024 ? 'stacked' : 'side';

  const syncActiveVideoDuration = () => {
    const map = videoDurationMapRef.current;
    const preferredId =
      activePlayingVideoIdRef.current ?? stickyVideoIdRef.current;
    let resolved: number | undefined;
    if (preferredId && map.has(preferredId)) {
      resolved = map.get(preferredId);
    } else {
      for (const [id, dur] of map.entries()) {
        if (id.startsWith('focal-') || id.startsWith('quote-')) {
          resolved = dur;
          break;
        }
      }
      if (resolved === undefined && map.size > 0) {
        resolved = map.values().next().value;
      }
    }
    setActiveVideoDurationSec((prev) => (prev === resolved ? prev : resolved));
  };

  const videoCoordinator: QuickPeekVideoCoordinator = useMemo(
    () => ({
      stickyVideoId,
      stickySlotHeight,
      stickyCompactPlaceholder,
      pipLarge,
      pipResizing,
      splitLayout,
      togglePipLarge: () => {
        const nextLarge = !pipLargeRef.current;
        pipLargeRef.current = nextLarge;
        startPipLayoutTransition();
        setPipLarge(nextLarge);
      },
      enterVideoTheatre: (videoId) => {
        setPhotoTheatre(null);
        dismissedStickyVideoIdRef.current = null;
        activePlayingVideoIdRef.current = videoId;
        const handle = videoRegistryRef.current.get(videoId);
        const aspect = handle?.getAspectRatio?.();
        if (aspect !== undefined) {
          setTheatreAspect(aspect);
        }
        startPipLayoutTransition();
        stickyVideoIdRef.current = videoId;
        pipLargeRef.current = true;
        setStickyVideoId(videoId);
        setStickyCompactPlaceholder(true);
        setPipLarge(true);
        syncActiveVideoDuration();
      },
      reportMediaAspect: (aspect) => {
        if (aspect && Number.isFinite(aspect) && aspect > 0.1 && aspect < 10) {
          setTheatreAspect((prev) =>
            prev !== undefined && Math.abs(prev - aspect) < 0.01 ? prev : aspect
          );
        }
      },
      reportMediaDuration: (videoId, durationSec) => {
        if (videoId && Number.isFinite(durationSec) && durationSec > 0) {
          const rounded = Math.ceil(durationSec);
          videoDurationMapRef.current.set(videoId, rounded);
          syncActiveVideoDuration();
        }
      },
      onOsPipSourceChange: (el, active) => {
        if (active) osPipSourceElsRef.current.add(el);
        else osPipSourceElsRef.current.delete(el);
      },
      forwardWheelToBody: (deltaY) => {
        if (bodyRef.current) {
          bodyRef.current.scrollTop += deltaY;
        }
      },
      registerVideo: (videoId, handle) => {
        videoRegistryRef.current.set(videoId, handle);
        return () => {
          videoRegistryRef.current.delete(videoId);
          videoDurationMapRef.current.delete(videoId);
          if (activePlayingVideoIdRef.current === videoId) {
            activePlayingVideoIdRef.current = null;
          }
          if (stickyVideoIdRef.current === videoId) {
            stickyVideoIdRef.current = null;
            setStickyVideoId(null);
          }
          if (mountedRef.current) {
            syncActiveVideoDuration();
          }
        };
      },
      notifyVideoPlay: (videoId) => {
        for (const [otherId, handle] of videoRegistryRef.current.entries()) {
          if (otherId !== videoId) {
            handle.pause();
          }
        }
        const prevActive = activePlayingVideoIdRef.current;
        activePlayingVideoIdRef.current = videoId;
        if (prevActive !== videoId) {
          dismissedStickyVideoIdRef.current = null;
          if (stickyVideoIdRef.current && stickyVideoIdRef.current !== videoId) {
            if (pipLargeRef.current) {
              startPipLayoutTransition();
            }
            stickyVideoIdRef.current = null;
            setStickyVideoId(null);
          }
        } else if (dismissedStickyVideoIdRef.current === videoId) {
          dismissedStickyVideoIdRef.current = null;
        }
        syncActiveVideoDuration();
        evaluateStickyVideoRef.current(false);
      },
      dismissStickyVideo: (videoId) => {
        dismissedStickyVideoIdRef.current = videoId;
        if (pipLargeRef.current) {
          pipLargeRef.current = false;
          startPipLayoutTransition();
          setPipLarge(false);
        }
        if (stickyVideoIdRef.current === videoId) {
          stickyVideoIdRef.current = null;
          setStickyVideoId(null);
          setStickyCompactPlaceholder(false);
        }
      },
      scrollToVideoSlot: (videoId) => {
        const handle = videoRegistryRef.current.get(videoId);
        const stageEl = handle?.getStageEl();
        if (pipLargeRef.current) {
          pipLargeRef.current = false;
          startPipLayoutTransition();
          setPipLarge(false);
        }
        if (stickyVideoIdRef.current === videoId) {
          stickyVideoIdRef.current = null;
          setStickyVideoId(null);
          setStickyCompactPlaceholder(false);
        }
        stageEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      },
    }),
    [
      stickyVideoId,
      stickySlotHeight,
      stickyCompactPlaceholder,
      pipLarge,
      pipResizing,
      splitLayout,
    ]
  );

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
      ...(request.tweet.urlMap || ft.urlMap
        ? { urlMap: { ...request.tweet.urlMap, ...ft.urlMap } }
        : {}),
      ...(request.tweet.hiddenTcoUrls || ft.hiddenTcoUrls
        ? {
            hiddenTcoUrls: Array.from(
              new Set([
                ...(request.tweet.hiddenTcoUrls ?? []),
                ...(ft.hiddenTcoUrls ?? []),
              ])
            ),
          }
        : {}),
      ...(ft.article &&
      (ft.article.blocks.length > 0 || !request.tweet.article?.blocks.length)
        ? { article: ft.article }
        : request.tweet.article
          ? { article: request.tweet.article }
          : {}),
      ...(ft.communityNote || request.tweet.communityNote
        ? { communityNote: ft.communityNote ?? request.tweet.communityNote }
        : {}),
      ...(ft.quotedCommunityNote || request.tweet.quotedCommunityNote
        ? {
            quotedCommunityNote:
              ft.quotedCommunityNote ?? request.tweet.quotedCommunityNote,
          }
        : {}),
      ...(ft.poll || request.tweet.poll
        ? { poll: ft.poll ?? request.tweet.poll }
        : {}),
      ...(ft.quotedPoll || request.tweet.quotedPoll
        ? { quotedPoll: ft.quotedPoll ?? request.tweet.quotedPoll }
        : {}),
      ...(ft.linkCard || request.tweet.linkCard
        ? { linkCard: ft.linkCard ?? request.tweet.linkCard }
        : {}),
      ...(ft.quotedLinkCard || request.tweet.quotedLinkCard
        ? { quotedLinkCard: ft.quotedLinkCard ?? request.tweet.quotedLinkCard }
        : {}),
      ...(ft.viewerFavorited !== undefined
        ? { viewerFavorited: ft.viewerFavorited }
        : {}),
      ...(ft.viewerBookmarked !== undefined
        ? { viewerBookmarked: ft.viewerBookmarked }
        : {}),
      ...(ft.viewerRetweeted !== undefined
        ? { viewerRetweeted: ft.viewerRetweeted }
        : {}),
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
  const hasMediaOrQuoteOrArticle =
    mediaItems.length > 0 ||
    Boolean(liveTweet.quotedText) ||
    Boolean(liveTweet.articleTitle) ||
    Boolean(liveTweet.linkCard);
  const displayMainText = stripTrailingTcoNoise(
    rawMainText,
    hasMediaOrQuoteOrArticle,
    liveTweet.urlMap,
    liveTweet.hiddenTcoUrls
  );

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
  const effectiveRetweets = isPureRetweet
    ? Math.max(liveTweet.retweetedRetweetCount ?? 0, liveTweet.retweetCount ?? 0)
    : (liveTweet.retweetCount ?? 0);

  const activeNativeOverlay =
    nativeOverlay && nativeOverlay.tweetId === effectiveTweetId
      ? nativeOverlay
      : null;
  const effectiveFavorited =
    activeNativeOverlay?.favorited ?? Boolean(liveTweet.viewerFavorited);
  const effectiveBookmarked =
    activeNativeOverlay?.bookmarked ?? Boolean(liveTweet.viewerBookmarked);
  const effectiveRetweeted =
    activeNativeOverlay?.retweeted ?? Boolean(liveTweet.viewerRetweeted);
  const displayLikes = Math.max(
    0,
    effectiveLikes + (activeNativeOverlay?.favDelta ?? 0)
  );
  const displayBookmarks = Math.max(
    0,
    effectiveBookmarks + (activeNativeOverlay?.bmDelta ?? 0)
  );
  const displayRetweets = Math.max(
    0,
    effectiveRetweets + (activeNativeOverlay?.rtDelta ?? 0)
  );
  const effectiveFollowing =
    followOverlay && followOverlay.uid === effectiveAuthor.restId
      ? followOverlay.following
      : Boolean(effectiveAuthor.following);

  const effectiveArticle: ExtractedArticle | undefined = useMemo(() => {
    if (liveTweet.article) return liveTweet.article;
    if (liveTweet.articleTitle) {
      return {
        title: liveTweet.articleTitle,
        ...(liveTweet.articlePreview
          ? { previewText: liveTweet.articlePreview }
          : {}),
        blocks: [],
      };
    }
    return undefined;
  }, [liveTweet.article, liveTweet.articleTitle, liveTweet.articlePreview]);

  const hideRedundantArticleMainText = Boolean(
    effectiveArticle &&
      effectiveArticle.blocks.length > 0 &&
      (!displayMainText ||
        displayMainText.trim() === effectiveArticle.title.trim() ||
        /^https?:\/\/\S+$/i.test(displayMainText.trim()))
  );

  const cleanTweetUrl = buildCleanTweetUrl(
    effectiveAuthor.screenName,
    effectiveTweetId
  );

  const isAlreadyOnThisFocalPage =
    typeof window !== 'undefined' &&
    new RegExp(`/status/${effectiveTweetId}(?:\\b|/)`).test(
      window.location.pathname
    );

  useEffect(() => {
    disarmPointerReleaseShield();
  }, [request.openSeq]);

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
  const onStepTimelineRef = useRef(onStepTimeline);
  onStepTimelineRef.current = onStepTimeline;
  const qpRef = useRef(qp);
  qpRef.current = qp;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const triggerStepDirection = (direction: 'prev' | 'next') => {
    const fn = onStepTimelineRef.current;
    if (!fn) return;
    const moved = fn(direction, mediaDirectTheatreRef.current);
    if (!moved) {
      onToastRef.current(
        'success',
        direction === 'prev'
          ? qpRef.current.navBoundaryStartToast
          : qpRef.current.navBoundaryEndToast
      );
    }
  };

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
        if (typeof document !== 'undefined' && document.fullscreenElement) {
          return;
        }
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
        if (shortcutHelpOpen) {
          e.preventDefault();
          setShortcutHelpOpen(false);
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
        if (shortcutHelpOpen) {
          e.preventDefault();
          e.stopPropagation();
          setShortcutHelpOpen(false);
          return;
        }
        if (!isEditableInPath(e)) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      // Route vertical reading keys, J/K timeline stepping & v0.9 single-key cockpit shortcuts inside Quick Peek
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
        if (e.key === '?' && enableShortcuts) {
          e.preventDefault();
          e.stopPropagation();
          setShortcutHelpOpen((v) => !v);
          return;
        }
        if (shortcutHelpOpen) {
          return;
        }
        if (
          !e.shiftKey &&
          photoTheatreRef.current &&
          photoTheatreRef.current.slides.length > 1 &&
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        ) {
          e.preventDefault();
          e.stopPropagation();
          const delta = e.key === 'ArrowRight' ? 1 : -1;
          setPhotoTheatre((prev) => {
            if (!prev || prev.slides.length <= 1) return prev;
            return {
              ...prev,
              index:
                (prev.index + delta + prev.slides.length) % prev.slides.length,
            };
          });
          return;
        }
        if (
          enableShortcuts &&
          e.shiftKey &&
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        ) {
          const activeVid = getActiveVideoHandleRef.current();
          if (activeVid?.seekBy) {
            e.preventDefault();
            e.stopPropagation();
            activeVid.seekBy(e.key === 'ArrowRight' ? 5 : -5);
            return;
          }
        }
        if (
          onStepTimelineRef.current &&
          !e.shiftKey &&
          (e.key === 'j' || e.key === 'J' || e.key === 'k' || e.key === 'K')
        ) {
          e.preventDefault();
          e.stopPropagation();
          triggerStepDirection(
            e.key === 'j' || e.key === 'J' ? 'next' : 'prev'
          );
          return;
        }
        if (enableShortcuts && !e.shiftKey) {
          const lowerKey = e.key.toLowerCase();
          if (lowerKey === 'l' && shortcutActionsRef.current.canTweetAction) {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.toggleLike();
            return;
          }
          if (lowerKey === 'b' && shortcutActionsRef.current.canTweetAction) {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.toggleBookmark();
            return;
          }
          if (lowerKey === 't' && shortcutActionsRef.current.canTweetAction) {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.toggleRetweet();
            return;
          }
          if (lowerKey === 'r') {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.reply();
            return;
          }
          if (lowerKey === 'c') {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.copyFormatted();
            return;
          }
          if (lowerKey === 's') {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.pinSignal();
            return;
          }
          if (lowerKey === 'w') {
            e.preventDefault();
            e.stopPropagation();
            shortcutActionsRef.current.toggleWide();
            return;
          }
          if (lowerKey === 'm') {
            const activeVid = getActiveVideoHandleRef.current();
            if (activeVid?.toggleMute) {
              e.preventDefault();
              e.stopPropagation();
              activeVid.toggleMute();
              return;
            }
          }
          if (lowerKey === 'f') {
            const activeVid = getActiveVideoHandleRef.current();
            if (activeVid?.toggleFullscreen) {
              e.preventDefault();
              e.stopPropagation();
              activeVid.toggleFullscreen();
              return;
            }
          }
        }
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
  }, [
    moreOpen,
    shortcutHelpOpen,
    enableShortcuts,
    closeOnSpace,
    lightbox,
    hasSubPopover,
    canGoBack,
  ]);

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

  const allHandoffs = useMemo(
    () => [
      ...(request.videoHandoffs ??
        (request.videoHandoff ? [request.videoHandoff] : [])),
      ...(request.quotedVideoHandoffs ??
        (request.quotedVideoHandoff ? [request.quotedVideoHandoff] : [])),
    ],
    [
      request.videoHandoff,
      request.videoHandoffs,
      request.quotedVideoHandoff,
      request.quotedVideoHandoffs,
    ]
  );

  const bridgedSourceEls = useMemo(() => {
    const out = new Set<HTMLVideoElement>();
    for (const h of allHandoffs) {
      if (canLiveCaptureVideo(h.element)) {
        out.add(h.element);
      }
    }
    return out;
  }, [allHandoffs]);

  useEffect(() => {
    const capturedHandoffs = allHandoffs;
    const osPipSet = osPipSourceElsRef.current;
    for (const h of capturedHandoffs) {
      disarmVideoMuteGuard(h.element);
    }
    return () => {
      for (const h of capturedHandoffs) {
        if (
          h.initialMuted &&
          h.element?.isConnected &&
          !osPipSet.has(h.element)
        ) {
          guardVideoMuteAfterClose(h.element, h.initialVolume === 0);
        }
      }
    };
  }, [request.openSeq, allHandoffs]);

  // Pause all other playing external X page videos while Quick Peek is open (leaving our live-bridged sources & active OS PiP videos untouched), and resume them on close
  useEffect(() => {
    const syncedMap = syncedExternalTimeRef.current;
    syncedMap.clear();
    const osPipSet = osPipSourceElsRef.current;
    const isActiveOsPipVideo = (v: HTMLVideoElement): boolean => {
      if (osPipSet.has(v)) return true;
      if (typeof document === 'undefined') return false;
      const docPip = (
        document as Document & { pictureInPictureElement?: Element | null }
      ).pictureInPictureElement;
      return docPip === v;
    };
    const pausedByUs = new Set<HTMLVideoElement>();
    for (const v of Array.from(document.querySelectorAll('video'))) {
      if (rootRef.current?.contains(v)) continue;
      if (bridgedSourceEls.has(v)) continue;
      if (isActiveOsPipVideo(v)) continue;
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
      if (isActiveOsPipVideo(target)) return;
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

  const loadMoreReplies = async () => {
    const cursor = threadResult?.bottomCursor;
    if (!onQueryTweetDetail || !cursor || loadingMoreReplies || loadingThread) {
      return;
    }
    const reqSeq = threadReqSeqRef.current;
    const targetId = effectiveTweetId;
    setLoadingMoreReplies(true);
    setLoadMoreError('');
    try {
      const nextPage = await onQueryTweetDetail(
        targetId,
        'manual',
        effectiveAuthor.screenName || undefined,
        cursor
      );
      if (reqSeq !== threadReqSeqRef.current) return;
      setThreadResult((prev) => {
        if (!prev) return nextPage;
        const existingCleanIds = new Set(prev.cleanReplies.map((r) => r.tweetId));
        const addedClean = nextPage.cleanReplies.filter(
          (r) => !existingCleanIds.has(r.tweetId)
        );
        const existingHiddenIds = new Set(
          prev.hiddenReplies.map((h) => h.tweet.tweetId)
        );
        const addedHidden = nextPage.hiddenReplies.filter(
          (h) => !existingHiddenIds.has(h.tweet.tweetId)
        );
        const mergedClean = [...prev.cleanReplies, ...addedClean].slice(0, 200);
        const mergedHidden = [...prev.hiddenReplies, ...addedHidden].slice(0, 120);
        const nextCursor =
          nextPage.bottomCursor &&
          nextPage.bottomCursor !== cursor &&
          (addedClean.length > 0 || addedHidden.length > 0)
            ? nextPage.bottomCursor
            : undefined;
        return {
          ...prev,
          cleanReplies: mergedClean,
          hiddenReplies: mergedHidden,
          totalHiddenCount: prev.totalHiddenCount + nextPage.totalHiddenCount,
          ...(nextCursor ? { bottomCursor: nextCursor } : { bottomCursor: undefined }),
        };
      });
    } catch (err) {
      if (reqSeq !== threadReqSeqRef.current) return;
      const code = (err as Error & { code?: string })?.code;
      if (code === 'RATE_LIMITED') {
        setLoadMoreError(qp.actionRateLimitedToast);
      } else {
        setLoadMoreError((err as Error).message || 'Failed');
      }
    } finally {
      if (reqSeq === threadReqSeqRef.current) {
        setLoadingMoreReplies(false);
      }
    }
  };

  async function handleLikeReply(reply: ExtractedTweet) {
    if (!onNativeTweetAction || !/^\d{1,30}$/.test(reply.tweetId)) return;
    if (replyLikeBusyMap[reply.tweetId]) return;
    const parentTweetId = effectiveTweetId;
    const curLiked = Object.prototype.hasOwnProperty.call(
      replyLikedMap,
      reply.tweetId
    )
      ? Boolean(replyLikedMap[reply.tweetId])
      : Boolean(reply.viewerFavorited);
    const nextLiked = !curLiked;
    const action: NativeTweetActionKind = nextLiked ? 'favorite' : 'unfavorite';
    const targetReplyId = reply.tweetId;
    setReplyLikeBusyMap((cur) => ({ ...cur, [targetReplyId]: true }));
    setReplyLikedMap((cur) => ({ ...cur, [targetReplyId]: nextLiked }));
    try {
      const res = await onNativeTweetAction(targetReplyId, action);
      if (!res.ok) {
        if (
          mountedRef.current &&
          effectiveTweetIdRef.current === parentTweetId
        ) {
          setReplyLikedMap((cur) => ({ ...cur, [targetReplyId]: curLiked }));
          onToast(
            'error',
            res.code === 'ACTION_BLOCKED'
              ? qp.actionBlockedToast
              : res.code === 'RATE_LIMITED'
                ? qp.actionRateLimitedToast
                : qp.actionFailedToast(res.error)
          );
        }
        return;
      }
      if (mountedRef.current && effectiveTweetIdRef.current === parentTweetId) {
        onToast(
          'success',
          nextLiked ? qp.actionLikedToast : qp.actionUnlikedToast
        );
      }
    } catch (err) {
      if (mountedRef.current && effectiveTweetIdRef.current === parentTweetId) {
        setReplyLikedMap((cur) => ({ ...cur, [targetReplyId]: curLiked }));
        onToast('error', qp.actionFailedToast((err as Error).message));
      }
    } finally {
      if (mountedRef.current && effectiveTweetIdRef.current === parentTweetId) {
        setReplyLikeBusyMap((cur) => {
          if (!cur[targetReplyId]) return cur;
          const next = { ...cur };
          delete next[targetReplyId];
          return next;
        });
      }
    }
  }

  const storeBlockedUids = useMemo(() => {
    const out = new Set<string>();
    const map = data?.config.localBlocklistUids;
    if (!map) return out;
    const now = Date.now();
    for (const [uid, entry] of Object.entries(map)) {
      if (entry && (entry.expiresAt === undefined || entry.expiresAt > now)) {
        out.add(uid);
      }
    }
    return out;
  }, [data?.config.localBlocklistUids]);

  // Once a blocked UID is committed into store.localBlocklistUids, clear it from the optimistic set so Toast "Undo" restores the reply immediately!
  useEffect(() => {
    if (blockedReplyUids.size === 0) return;
    let changed = false;
    const next = new Set(blockedReplyUids);
    for (const uid of blockedReplyUids) {
      if (storeBlockedUids.has(uid)) {
        next.delete(uid);
        changed = true;
      }
    }
    if (changed) {
      setBlockedReplyUids(next);
    }
  }, [storeBlockedUids, blockedReplyUids]);

  const effectiveBlockedReplyUids = useMemo(() => {
    if (blockedReplyUids.size === 0) return storeBlockedUids;
    const merged = new Set(storeBlockedUids);
    for (const uid of blockedReplyUids) merged.add(uid);
    return merged;
  }, [storeBlockedUids, blockedReplyUids]);

  function handleTagReplyAuthor(reply: ExtractedTweet, anchorEl: HTMLElement) {
    if (!UID.test(reply.author.restId)) return;
    const rect = anchorEl.getBoundingClientRect();
    onOpenQuickTag({
      author: reply.author,
      tweet: reply,
      anchorRect: {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        right: rect.right,
      },
    });
  }

  function handleBlockReplyAuthor(reply: ExtractedTweet) {
    const uid = reply.author.restId;
    if (!UID.test(uid)) return;
    setBlockedReplyUids((prev) => {
      const next = new Set(prev);
      next.add(uid);
      return next;
    });
    perform({
      type: 'block.start',
      entry: {
        uid,
        screenName: reply.author.screenName,
        name: reply.author.name,
        avatarUrl: reply.author.avatarUrl,
        tag: 'other',
        addedAt: Date.now(),
      },
      followers: reply.author.followersCount,
    });
  }

  const handleSeekVideoTimestamp = (targetSec: number) => {
    const targetId =
      activePlayingVideoIdRef.current ??
      stickyVideoIdRef.current ??
      Array.from(videoRegistryRef.current.keys()).find(
        (k) => k.startsWith('focal-') || k.startsWith('quote-')
      ) ??
      videoRegistryRef.current.keys().next().value;
    if (!targetId) return;
    const handle = videoRegistryRef.current.get(targetId);
    if (!handle?.seekTo) return;
    handle.seekTo(targetSec);
    if (
      !stickyVideoIdRef.current &&
      !photoTheatreRef.current &&
      !cinemaActiveRef.current
    ) {
      videoCoordinator.enterVideoTheatre(targetId);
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

  const needsArticleHydration = Boolean(
    effectiveArticle && effectiveArticle.blocks.length === 0
  );

  // Auto-load thread when configured, when viewing Notifications / Reply cards (for upstream context), when drilling into an unhydrated quote, when opening an X Article summary, or when cold SSR video needs hydration
  useEffect(() => {
    const shouldAutoFetch =
      needsVideoHydration ||
      needsArticleHydration ||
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
      : isNotificationOrReplyContext ||
          needsQuotedDrillHydration ||
          needsArticleHydration
        ? 80
        : 220;
    const timer = setTimeout(() => {
      void loadThread(
        needsVideoHydration || needsArticleHydration ? 'manual' : 'auto'
      );
    }, delayMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveTweetId,
    replyLoadMode,
    isAlreadyOnThisFocalPage,
    hasQueryTweetDetail,
    needsVideoHydration,
    needsArticleHydration,
    isNotificationOrReplyContext,
    needsQuotedDrillHydration,
  ]);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    if (!bodyEl) return;
    const targetTop = request.savedScrollTop ?? 0;
    if (Math.abs(bodyEl.scrollTop - targetTop) > 1) {
      programmaticScrollRef.current += 1;
      bodyEl.scrollTop = targetTop;
      requestAnimationFrame(() => {
        programmaticScrollRef.current = 0;
      });
    } else {
      evaluateStickyVideoRef.current(false);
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
      const nextTop = Math.max(
        0,
        offsetTop - Math.round(bodyEl.clientHeight * 0.34)
      );
      if (Math.abs(bodyEl.scrollTop - nextTop) > 1) {
        programmaticScrollRef.current += 1;
        bodyEl.scrollTop = nextTop;
        requestAnimationFrame(() => {
          programmaticScrollRef.current = 0;
        });
      }
    }
  }, [ancestors.length, effectiveTweetId, request.savedScrollTop]);

  const isVideoSplit = Boolean(stickyVideoId && pipLarge && !cinemaActive);
  const isPhotoSplit = Boolean(photoTheatre && !lightbox && !cinemaActive);
  const isPipSplit = isVideoSplit || isPhotoSplit;
  const isNarrowSplit = isPipSplit && splitLayout === 'stacked';

  useEffect(() => {
    if (!isPipSplit || splitLayout !== 'side') {
      splitDragCleanupRef.current?.();
    }
  }, [isPipSplit, splitLayout]);

  // Responsive Quick Look layout: centered 756px/920px, or adaptive/draggable side Split-Theatre (>=1024px) & stacked Split-Theatre (<1024px)
  const popoverStyle: CSSProperties = (() => {
    const width = articleWide && !isPipSplit ? 920 : 756;
    const vw = viewportDims.vw || 1440;
    const vh = viewportDims.vh || 900;
    const actualW = Math.min(width, Math.max(320, vw - 40));
    const fixedH = Math.min(Math.round(vh * 0.85), 920);

    // Compute smart right-panel width for desktop side Split-Theatre
    const availableW = Math.max(640, vw - 40);
    const gap = 16;
    const minRightW = 340;
    const maxRightW = Math.min(760, Math.max(360, availableW - 360 - gap));
    let rightSplitPx: number;
    if (customSplitRightFrac !== null) {
      rightSplitPx = Math.min(
        maxRightW,
        Math.max(minRightW, Math.round(availableW * customSplitRightFrac))
      );
    } else if (theatreAspect !== undefined && theatreAspect < 0.92) {
      // Portrait 9:16 media: cap left stage to media aspect ratio & give freed width to comments
      const idealLeftW = Math.max(
        360,
        Math.min(
          Math.round(availableW * 0.48),
          Math.round((fixedH - 58) * theatreAspect + 48)
        )
      );
      rightSplitPx = Math.min(
        Math.min(740, maxRightW),
        Math.max(420, availableW - idealLeftW - gap)
      );
    } else {
      rightSplitPx = Math.min(
        Math.min(580, maxRightW),
        Math.max(400, Math.round(availableW * 0.35))
      );
    }

    // Compute stacked Split-Theatre geometry for narrow viewports (<1024px)
    const stackW = Math.min(756, Math.max(300, vw - 24));
    const stackTotalH = Math.min(Math.round(vh * 0.9), 920);
    const stackTop = Math.max(16, Math.round((vh - stackTotalH) / 2));
    const stackMediaH = Math.min(
      380,
      Math.max(220, Math.round(stackTotalH * 0.44))
    );
    const stackPanelH = Math.max(220, stackTotalH - stackMediaH);

    const vars = {
      '--kxc-qp-split-w': `${rightSplitPx}px`,
      '--kxc-qp-stack-w': `${stackW}px`,
      '--kxc-qp-stack-top': `${stackTop}px`,
      '--kxc-qp-stack-media-h': `${stackMediaH}px`,
      '--kxc-qp-stack-total-h': `${stackTotalH}px`,
    } as CSSProperties;

    if (isNarrowSplit) {
      return {
        ...vars,
        width: 'var(--kxc-qp-stack-w)',
        height: `${stackPanelH}px`,
      };
    }
    return {
      ...vars,
      width: isPipSplit ? 'var(--kxc-qp-split-w)' : `${actualW}px`,
      height: `${fixedH}px`,
    };
  })();

  const handleSplitDividerPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0 || splitLayout !== 'side') return;
    e.preventDefault();
    e.stopPropagation();
    clearMouseLeaveTimer();
    splitDragCleanupRef.current?.();
    const targetEl = e.currentTarget;
    const activePointerId = e.pointerId;
    const startX = e.clientX;
    const attachMouseFallback =
      e.pointerType !== 'touch' && e.pointerType !== 'pen';
    try {
      targetEl.setPointerCapture(activePointerId);
    } catch {
      // Ignore capture errors in non-pointer envs
    }
    setIsDraggingSplit(true);
    let finished = false;
    let hasMoved = false;
    let latestFrac: number | null = customSplitRightFrac;

    const matchesPointer = (ev: PointerEvent): boolean =>
      activePointerId === undefined ||
      ev.pointerId === undefined ||
      ev.pointerId === activePointerId;

    const cleanupDrag = (commit: boolean) => {
      if (finished) return;
      finished = true;
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      if (attachMouseFallback) {
        window.removeEventListener('mouseup', onMouseUp, true);
      }
      window.removeEventListener('blur', onBlur);
      targetEl.removeEventListener('lostpointercapture', onLostCapture);
      try {
        if (
          typeof targetEl.releasePointerCapture === 'function' &&
          (typeof targetEl.hasPointerCapture !== 'function' ||
            targetEl.hasPointerCapture(activePointerId))
        ) {
          targetEl.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore capture release errors in non-pointer envs
      }
      if (splitDragCleanupRef.current === forceCleanup) {
        splitDragCleanupRef.current = null;
      }
      if (mountedRef.current) {
        setIsDraggingSplit(false);
      }
      if (commit && hasMoved && latestFrac !== null) {
        writeStoredSplitRightFraction(latestFrac);
      }
    };
    const onMove = (ev: PointerEvent) => {
      if (!matchesPointer(ev)) return;
      if (
        ev.pointerType === 'mouse' &&
        typeof ev.buttons === 'number' &&
        ev.buttons === 0
      ) {
        cleanupDrag(true);
        return;
      }
      if (!hasMoved && Math.abs(ev.clientX - startX) < 3) {
        return;
      }
      const vw = window.innerWidth || 1440;
      const availableW = Math.max(640, vw - 40);
      const gap = 16;
      const minRightW = 340;
      const maxRightW = Math.min(760, Math.max(360, availableW - 360 - gap));
      const rightEdge = vw - 20;
      const desiredRight = Math.min(
        maxRightW,
        Math.max(minRightW, rightEdge - ev.clientX - 8)
      );
      const clampedFrac = Math.min(
        0.65,
        Math.max(0.08, desiredRight / availableW)
      );
      hasMoved = true;
      latestFrac = clampedFrac;
      setCustomSplitRightFrac(clampedFrac);
    };
    const onUp = (ev: PointerEvent) => {
      if (!matchesPointer(ev)) return;
      cleanupDrag(true);
    };
    const onMouseUp = (ev: MouseEvent) => {
      if (ev.button === 0) cleanupDrag(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (!matchesPointer(ev)) return;
      cleanupDrag(false);
    };
    const onLostCapture = (ev: Event) => {
      if (!matchesPointer(ev as PointerEvent)) return;
      cleanupDrag(hasMoved);
    };
    const onBlur = () => cleanupDrag(hasMoved);
    const forceCleanup = () => cleanupDrag(false);
    splitDragCleanupRef.current = forceCleanup;
    // Use capture phase on window so ancestor onPointerUp/onMouseUp stopPropagation()
    // inside the ShadowRoot dialog can never swallow release events when pointer capture is active.
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    if (attachMouseFallback) {
      window.addEventListener('mouseup', onMouseUp, true);
    }
    window.addEventListener('blur', onBlur);
    targetEl.addEventListener('lostpointercapture', onLostCapture);
  };

  const handleOpenPhotoTheatre = (pt: QuickPeekPhotoTheatreState) => {
    for (const handle of videoRegistryRef.current.values()) {
      handle.pause();
    }
    if (stickyVideoIdRef.current) {
      videoCoordinator.dismissStickyVideo(stickyVideoIdRef.current);
    }
    startPipLayoutTransition();
    setPhotoTheatre(pt);
  };

  const handleExitPhotoTheatre = () => {
    startPipLayoutTransition();
    setPhotoTheatre(null);
  };

  const hasValidUid = UID.test(effectiveAuthor.restId);
  const topSignalEntry = data?.topSignals?.find(
    (s) => s.tweetId === effectiveTweetId || s.tweetId === liveTweet.tweetId
  );
  const isPinnedSignal = Boolean(topSignalEntry?.pinned);
  const effectiveNote =
    hasValidUid && data?.config
      ? resolveEffectiveAccountNote(data.config, effectiveAuthor.restId)
      : undefined;
  const liveUnwoundUrls: UnwoundUrlInfo[] = useMemo(() => {
    if (liveTweet === request.tweet) {
      return request.postXRay.unwoundUrls;
    }
    const candidates = isPureRetweet
      ? [...(liveTweet.retweetedUrls ?? []), ...(liveTweet.quotedUrls ?? [])]
      : [...(liveTweet.urls ?? []), ...(liveTweet.quotedUrls ?? [])];
    const seen = new Set<string>();
    const out: UnwoundUrlInfo[] = [];
    for (const rawU of candidates) {
      if (!rawU || seen.has(rawU)) continue;
      seen.add(rawU);
      const info = inspectExternalUrl(rawU);
      if (info) out.push(info);
    }
    return out.length > 0 ? out : request.postXRay.unwoundUrls;
  }, [liveTweet, request.tweet, request.postXRay.unwoundUrls, isPureRetweet]);
  const renderedUnwoundUrls = useMemo(() => {
    const cardUrl = liveTweet.linkCard?.url;
    if (!cardUrl) return liveUnwoundUrls;
    const normCard = cardUrl.replace(/\/+$/, '').toLowerCase();
    return liveUnwoundUrls.filter(
      (u) => u.url.replace(/\/+$/, '').toLowerCase() !== normCard
    );
  }, [liveUnwoundUrls, liveTweet.linkCard?.url]);
  const primaryUnwound = liveUnwoundUrls[0];
  const effectivePrimaryDomain =
    liveUnwoundUrls[0]?.domain ?? request.postXRay.primaryDomain;

  const domainAlreadyBlocked = Boolean(
    effectivePrimaryDomain &&
      data?.config.rules.domainFilter.items.some(
        (d) => d.enabled && d.domain === effectivePrimaryDomain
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

  async function handleOpenBackground(
    url: string,
    showToast = false,
    active = false
  ) {
    try {
      await command({
        type: 'tabs.openBackground',
        url,
        ...(active ? { active: true } : {}),
      });
      if (showToast && !active) onToast('success', qp.openedBgTabToast);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function handleLinkClick(
    url: string,
    e?: ReactMouseEvent<HTMLAnchorElement>
  ) {
    if (!isSafeHttpUrl(url)) {
      e?.preventDefault();
      return;
    }
    if (e) {
      e.stopPropagation();
      // Respect browser native middle-click / Shift+click / Alt+click
      if (e.button !== 0 || e.shiftKey || e.altKey) {
        return;
      }
      // If extension context was invalidated mid-session, let native <a target="_blank"> navigate
      if (!isExtensionContextValid()) {
        return;
      }
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        void handleOpenBackground(url, true, false);
        return;
      }
    }
    void handleOpenBackground(url, false, true);
  }

  async function handleCopyCleanUrl() {
    try {
      await navigator.clipboard.writeText(cleanTweetUrl);
      onToast('success', qp.copiedCleanLinkToast);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleCopyFormatted(mode: QuickPeekCopyFormat) {
    try {
      const payload =
        mode === 'markdown'
          ? formatQuickPeekAsMarkdown({
              tweet: liveTweet,
              author: effectiveAuthor,
              selfThread: threadResult?.selfThread,
            })
          : formatQuickPeekAsPlainText({
              tweet: liveTweet,
              author: effectiveAuthor,
              selfThread: threadResult?.selfThread,
            });
      await navigator.clipboard.writeText(payload || cleanTweetUrl);
      onToast(
        'success',
        mode === 'markdown' ? qp.copiedMarkdownToast : qp.copiedFullTextToast
      );
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleCopyFullText() {
    await handleCopyFormatted(copyFormat);
  }

  function handleDownloadMarkdown() {
    try {
      const content = formatQuickPeekAsMarkdownFile({
        tweet: liveTweet,
        author: effectiveAuthor,
        selfThread: threadResult?.selfThread,
      });
      const filename = buildQuickPeekMarkdownFilename(
        liveTweet,
        effectiveAuthor
      );
      triggerTextFileDownload(content, filename);
      onToast('success', qp.downloadedMarkdownToast);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  function handleNativeQuote() {
    if (!/^\d{1,30}$/.test(effectiveTweetId)) return;
    const quoteUrl = `https://x.com/intent/post?url=${encodeURIComponent(cleanTweetUrl)}`;
    if (!isExtensionContextValid()) {
      window.open(quoteUrl, '_blank', 'noopener,noreferrer');
    } else {
      void handleOpenBackground(quoteUrl, false, true);
    }
    onToast('success', qp.actionQuoteIntentToast);
  }

  const effectiveTweetIdRef = useRef(effectiveTweetId);
  effectiveTweetIdRef.current = effectiveTweetId;
  const effectiveAuthorUidRef = useRef(effectiveAuthor.restId);
  effectiveAuthorUidRef.current = effectiveAuthor.restId;

  async function handleNativeTweetAction(action: NativeTweetActionKind) {
    const targetTweetId = effectiveTweetId;
    if (!onNativeTweetAction || !/^\d{1,30}$/.test(targetTweetId)) return;
    const slot: 'like' | 'bookmark' | 'retweet' =
      action === 'favorite' || action === 'unfavorite'
        ? 'like'
        : action === 'bookmark' || action === 'unbookmark'
          ? 'bookmark'
          : 'retweet';
    if (busyNativeActionsRef.current[slot]) return;

    const prevFieldVal =
      slot === 'like'
        ? effectiveFavorited
        : slot === 'bookmark'
          ? effectiveBookmarked
          : effectiveRetweeted;
    const delta =
      action === 'favorite' || action === 'bookmark' || action === 'retweet'
        ? 1
        : -1;
    const nextFieldVal = delta > 0;

    setBusyNativeActions((cur) => ({ ...cur, [slot]: true }));
    setNativeOverlay((cur) => {
      const base =
        cur && cur.tweetId === targetTweetId
          ? cur
          : { tweetId: targetTweetId, favDelta: 0, bmDelta: 0, rtDelta: 0 };
      if (slot === 'like') {
        return { ...base, favorited: nextFieldVal, favDelta: base.favDelta + delta };
      }
      if (slot === 'bookmark') {
        return { ...base, bookmarked: nextFieldVal, bmDelta: base.bmDelta + delta };
      }
      return { ...base, retweeted: nextFieldVal, rtDelta: base.rtDelta + delta };
    });

    const rollbackThisSlot = () => {
      if (!mountedRef.current || effectiveTweetIdRef.current !== targetTweetId) {
        return;
      }
      setNativeOverlay((cur) => {
        if (!cur || cur.tweetId !== targetTweetId) return cur;
        if (slot === 'like') {
          return { ...cur, favorited: prevFieldVal, favDelta: cur.favDelta - delta };
        }
        if (slot === 'bookmark') {
          return { ...cur, bookmarked: prevFieldVal, bmDelta: cur.bmDelta - delta };
        }
        return { ...cur, retweeted: prevFieldVal, rtDelta: cur.rtDelta - delta };
      });
    };

    try {
      const res = await onNativeTweetAction(targetTweetId, action);
      if (!res.ok) {
        rollbackThisSlot();
        if (mountedRef.current) {
          if (res.code === 'ACTION_BLOCKED') {
            onToast('error', qp.actionBlockedToast);
          } else if (res.code === 'RATE_LIMITED') {
            onToast('error', qp.actionRateLimitedToast);
          } else {
            onToast('error', qp.actionFailedToast(res.error));
          }
        }
        return;
      }
      onSyncTweetInteraction?.(targetTweetId, {
        ...(slot === 'like'
          ? { favorited: nextFieldVal, favDelta: delta }
          : slot === 'bookmark'
            ? { bookmarked: nextFieldVal, bmDelta: delta }
            : { retweeted: nextFieldVal, rtDelta: delta }),
      });
      if (mountedRef.current) {
        const successMap: Record<NativeTweetActionKind, string> = {
          favorite: qp.actionLikedToast,
          unfavorite: qp.actionUnlikedToast,
          bookmark: qp.actionBookmarkedToast,
          unbookmark: qp.actionUnbookmarkedToast,
          retweet: qp.actionRetweetedToast,
          unretweet: qp.actionUnretweetedToast,
        };
        onToast('success', successMap[action]);
      }
    } catch (err) {
      rollbackThisSlot();
      if (mountedRef.current) {
        onToast('error', qp.actionFailedToast((err as Error).message));
      }
    } finally {
      if (mountedRef.current && effectiveTweetIdRef.current === targetTweetId) {
        setBusyNativeActions((cur) => {
          if (!cur[slot]) return cur;
          const next = { ...cur };
          delete next[slot];
          return next;
        });
      }
    }
  }

  async function handleToggleFollow() {
    const targetUid = effectiveAuthor.restId;
    const handle = effectiveAuthor.screenName || targetUid;
    if (!onNativeFollowUser || !hasValidUid || request.isSelf) return;
    if (busyNativeActionsRef.current.follow) return;
    const prevFollowing = effectiveFollowing;
    const nextFollow = !prevFollowing;
    setBusyNativeActions((cur) => ({ ...cur, follow: true }));
    setFollowOverlay({ uid: targetUid, following: nextFollow });
    try {
      const res = await onNativeFollowUser(targetUid, nextFollow);
      if (!res.ok) {
        if (mountedRef.current && effectiveAuthorUidRef.current === targetUid) {
          setFollowOverlay({ uid: targetUid, following: prevFollowing });
        }
        if (mountedRef.current) {
          if (res.code === 'ACTION_BLOCKED') {
            onToast('error', qp.actionBlockedToast);
          } else if (res.code === 'RATE_LIMITED') {
            onToast('error', qp.actionRateLimitedToast);
          } else {
            onToast('error', qp.actionFailedToast(res.error));
          }
        }
        return;
      }
      onSyncAuthorFollow?.(targetUid, nextFollow);
      if (mountedRef.current) {
        onToast(
          'success',
          nextFollow
            ? qp.actionFollowedToast(handle)
            : qp.actionUnfollowedToast(handle)
        );
      }
    } catch (err) {
      if (mountedRef.current && effectiveAuthorUidRef.current === targetUid) {
        setFollowOverlay({ uid: targetUid, following: prevFollowing });
      }
      if (mountedRef.current) {
        onToast('error', qp.actionFailedToast((err as Error).message));
      }
    } finally {
      if (mountedRef.current && effectiveAuthorUidRef.current === targetUid) {
        setBusyNativeActions((cur) => {
          if (!cur.follow) return cur;
          const next = { ...cur };
          delete next.follow;
          return next;
        });
      }
    }
  }

  function handleNativeReply() {
    if (!onTriggerNativeReply || !/^\d{1,30}$/.test(effectiveTweetId)) {
      void handleOpenBackground(cleanTweetUrl, false, true);
      return;
    }
    const targetId = effectiveTweetId;
    armPointerReleaseShield(140, 30);
    onClose();
    setTimeout(() => {
      const mode = onTriggerNativeReply(targetId);
      if (mode === 'intent') {
        onToastRef.current('success', qpRef.current.actionReplyIntentToast);
      }
    }, 0);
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
          stripTrailingTcoNoise(
            st.text,
            Boolean(st.mediaItems?.length || st.linkCard),
            st.urlMap,
            st.hiddenTcoUrls
          )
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
      ...(liveTweet.quotedCommunityNote
        ? { communityNote: liveTweet.quotedCommunityNote }
        : {}),
      ...(liveTweet.quotedPoll ? { poll: liveTweet.quotedPoll } : {}),
      ...(liveTweet.quotedLinkCard
        ? { linkCard: liveTweet.quotedLinkCard }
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
      let saved = false;
      if (topSignalEntry) {
        await mutate({
          type: 'topSignal.pin',
          tweetId: topSignalEntry.tweetId,
          pinned: !isPinnedSignal,
        });
        saved = true;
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
          Date.now(),
          undefined,
          { forcePin: true }
        );
        if (created) {
          await mutate({
            type: 'topSignal.upsert',
            entries: [{ ...created, pinned: true }],
          });
          saved = true;
        }
      }
      if (saved && !isPinnedSignal) {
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
          ...(cur?.copyFormat !== undefined
            ? { copyFormat: cur.copyFormat }
            : {}),
          ...(cur?.enableShortcuts !== undefined
            ? { enableShortcuts: cur.enableShortcuts }
            : {}),
          ...(cur?.playbackRate !== undefined
            ? { playbackRate: cur.playbackRate }
            : {}),
          ...(cur?.mediaDirectTheatre !== undefined
            ? { mediaDirectTheatre: cur.mediaDirectTheatre }
            : {}),
          ...(cur?.theatreAutoUnmute !== undefined
            ? { theatreAutoUnmute: cur.theatreAutoUnmute }
            : {}),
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

  const getActiveVideoHandleRef = useRef<
    () => QuickPeekVideoHandle | undefined
  >(() => undefined);
  getActiveVideoHandleRef.current = () => {
    const activeId = activePlayingVideoIdRef.current ?? stickyVideoIdRef.current;
    if (activeId && videoRegistryRef.current.has(activeId)) {
      return videoRegistryRef.current.get(activeId);
    }
    const first = videoRegistryRef.current.values().next().value;
    return first;
  };

  const shortcutActionsRef = useRef({
    canTweetAction: false,
    toggleLike: () => undefined as void,
    toggleBookmark: () => undefined as void,
    toggleRetweet: () => undefined as void,
    reply: () => undefined as void,
    copyFormatted: () => undefined as void,
    pinSignal: () => undefined as void,
    toggleWide: () => undefined as void,
  });
  shortcutActionsRef.current = {
    canTweetAction: Boolean(onNativeTweetAction),
    toggleLike: () =>
      void handleNativeTweetAction(
        effectiveFavorited ? 'unfavorite' : 'favorite'
      ),
    toggleBookmark: () =>
      void handleNativeTweetAction(
        effectiveBookmarked ? 'unbookmark' : 'bookmark'
      ),
    toggleRetweet: () =>
      void handleNativeTweetAction(
        effectiveRetweeted ? 'unretweet' : 'retweet'
      ),
    reply: () => handleNativeReply(),
    copyFormatted: () => void handleCopyFullText(),
    pinSignal: () => void handlePinTopSignal(),
    toggleWide: () => {
      if (photoTheatreRef.current) {
        startPipLayoutTransition();
        setPhotoTheatre(null);
        return;
      }
      if (stickyVideoIdRef.current) {
        if (pipLargeRef.current) {
          videoCoordinator.dismissStickyVideo(stickyVideoIdRef.current);
        } else {
          videoCoordinator.togglePipLarge();
        }
        return;
      }
      const firstVideoId =
        activePlayingVideoIdRef.current ??
        videoRegistryRef.current.keys().next().value;
      if (firstVideoId) {
        videoCoordinator.enterVideoTheatre(firstVideoId);
        return;
      }
      const focalPhotos = buildPhotoTheatreSlidesForScope(
        mediaItems,
        request.photoCache,
        `focal-${baseTweetId}`,
        `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}`,
        0
      );
      if (focalPhotos) {
        startPipLayoutTransition();
        setPhotoTheatre(focalPhotos);
        return;
      }
      const quotePhotos = buildPhotoTheatreSlidesForScope(
        liveTweet.quotedMediaItems,
        request.quotedPhotoCache,
        `quote-${baseTweetId}`,
        `${liveTweet.quotedAuthor?.screenName || 'quote'}-${liveTweet.quotedTweetId || effectiveTweetId}`,
        0
      );
      if (quotePhotos) {
        startPipLayoutTransition();
        setPhotoTheatre(quotePhotos);
        return;
      }
      setArticleWide((v) => !v);
    },
  };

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
            e.stopPropagation();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onMouseUp={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            armPointerReleaseShield(220, 40);
            onClose();
          }}
          onAuxClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (closeOnMidOrDblClick && e.button === 1) {
              armPointerReleaseShield(280, 50);
              onClose();
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            armPointerReleaseShield(340, 70);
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
          data-pip={String(Boolean(stickyVideoId || photoTheatre))}
          data-pip-split={String(isPipSplit)}
          data-split-layout={isPipSplit ? splitLayout : undefined}
          data-split-dragging={isDraggingSplit ? 'true' : undefined}
          data-article-wide={String(articleWide && !isPipSplit)}
          data-pip-resizing={
            pipResizing && !isDraggingSplit ? 'true' : undefined
          }
          data-pop-settled={String(popSettled)}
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
              isDraggingSplit ||
              Boolean(splitDragCleanupRef.current) ||
              moreOpen ||
              shortcutHelpOpen ||
              hasSubPopover ||
              Boolean(lightbox) ||
              cinemaActive ||
              Boolean(
                typeof document !== 'undefined' && document.fullscreenElement
              ) ||
              !hasEnteredWinRef.current ||
              Boolean(
                rel?.closest?.(
                  '.toast-region, .kxc-quick-tag-popover, .kxc-qp-shortcut-backdrop'
                )
              )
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
              }
            }
          }}
          onPointerUp={(e) => e.stopPropagation()}
          onMouseDown={(e) => {
            e.stopPropagation();
            if (closeOnMidOrDblClick && e.button === 1) {
              const t = e.target as HTMLElement | null;
              if (!t?.closest?.('a, button, video, input, textarea, select')) {
                e.preventDefault();
              }
            }
          }}
          onMouseUp={(e) => e.stopPropagation()}
          onAuxClick={(e) => {
            e.stopPropagation();
            if (!closeOnMidOrDblClick || e.button !== 1) return;
            const t = e.target as HTMLElement | null;
            if (!t?.closest?.('a, button, video, input, textarea, select')) {
              e.preventDefault();
              armPointerReleaseShield(280, 50);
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
            armPointerReleaseShield(240, 40);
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
                'a[href]:not(.kxc-qp-photo-link), input:not([type="range"]), textarea, select, [contenteditable="true"]'
              )
            ) {
              return;
            }
            if (
              t &&
              typeof t.closest === 'function' &&
              t.closest(
                'button, [data-kxc-qp-pip-dock="true"], [data-kxc-qp-split-resizer="true"], [role="button"], [role="menuitem"], [role="menuitemcheckbox"]'
              )
            ) {
              e.preventDefault();
              return;
            }
            if (!closeOnRightClick) return;
            e.preventDefault();
            armPointerReleaseShield(340, 70);
            onClose();
          }}
        >
        {isPipSplit && splitLayout === 'side' && (
          <div
            className="kxc-qp-split-resizer"
            data-kxc-qp-split-resizer="true"
            role="separator"
            aria-orientation="vertical"
            aria-label={qp.splitResizerHint}
            title={qp.splitResizerHint}
            onPointerDown={handleSplitDividerPointerDown}
            onDoubleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startPipLayoutTransition();
              setCustomSplitRightFrac(null);
              writeStoredSplitRightFraction(null);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="kxc-qp-split-resizer-grip" aria-hidden="true" />
          </div>
        )}

        {photoTheatre && !lightbox && !cinemaActive && (
          <QuickPeekPhotoTheatre
            state={photoTheatre}
            qp={qp}
            splitLayout={splitLayout}
            pipResizing={pipResizing && !isDraggingSplit}
            closeOnRightClick={closeOnRightClick}
            onSelectIndex={(nextIdx) =>
              setPhotoTheatre((prev) =>
                prev ? { ...prev, index: nextIdx } : null
              )
            }
            onReportAspect={videoCoordinator.reportMediaAspect}
            onOpenFullscreenLightbox={(lb) => setLightbox(lb)}
            onShrink={() => {
              startPipLayoutTransition();
              setPhotoTheatre(null);
            }}
            onCloseWindow={onClose}
            onToast={onToast}
          />
        )}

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
                onClick={(e) =>
                  handleLinkClick(
                    `https://x.com/${effectiveAuthor.screenName}`,
                    e
                  )
                }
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
                    onClick={(e) =>
                      handleLinkClick(
                        `https://x.com/${effectiveAuthor.screenName}`,
                        e
                      )
                    }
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
            {onStepTimeline && (
              <div className="kxc-qp-step-group" data-kxc-qp-step-nav="true">
                <button
                  type="button"
                  className="kxc-qp-icon-btn"
                  data-kxc-qp-action="step-prev"
                  disabled={!canStepPrev}
                  title={qp.navPrevPost}
                  aria-label={qp.navPrevPost}
                  onClick={() => triggerStepDirection('prev')}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="kxc-qp-icon-btn"
                  data-kxc-qp-action="step-next"
                  disabled={!canStepNext}
                  title={qp.navNextPost}
                  aria-label={qp.navNextPost}
                  onClick={() => triggerStepDirection('next')}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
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
        <QuickPeekToolbar
          qp={qp}
          px={px}
          cleanTweetUrl={cleanTweetUrl}
          copyFormat={copyFormat}
          enableShortcuts={enableShortcuts}
          mediaDirectTheatre={mediaDirectTheatre}
          theatreAutoUnmute={theatreAutoUnmute}
          replyLoadMode={replyLoadMode}
          closeOnRightClick={closeOnRightClick}
          closeOnSpace={closeOnSpace}
          closeOnMidOrDblClick={closeOnMidOrDblClick}
          closeOnMouseLeave={closeOnMouseLeave}
          isSelf={request.isSelf}
          hasValidUid={hasValidUid}
          isPinnedSignal={isPinnedSignal}
          effectiveAuthor={effectiveAuthor}
          effectiveTweetId={effectiveTweetId}
          liveTweet={liveTweet}
          primaryPhoto={primaryPhoto}
          primaryVideo={primaryVideo}
          primaryUnwound={primaryUnwound}
          effectivePrimaryDomain={effectivePrimaryDomain}
          domainAlreadyBlocked={domainAlreadyBlocked}
          moreOpen={moreOpen}
          moreWrapRef={moreWrapRef}
          onSetMoreOpen={setMoreOpen}
          onOpenBackground={(url, notify, active) =>
            void handleOpenBackground(url, notify, active)
          }
          onCopyCleanUrl={() => void handleCopyCleanUrl()}
          onCopyFullText={() => void handleCopyFullText()}
          onCopyFormatted={(mode) => void handleCopyFormatted(mode)}
          onDownloadMarkdown={handleDownloadMarkdown}
          onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
          onPinTopSignal={() => void handlePinTopSignal()}
          onOpenQuickTag={onOpenQuickTag}
          onBlockPermanent={handleBlockPermanent}
          onMute24h={() => void handleMute24h()}
          onBlockDomain={(domain) => void handleBlockDomain(domain)}
          onToggleReplyLoadMode={toggleReplyLoadMode}
          onPatchQuickPeek={patchQuickPeek}
          onDisableQuickPeek={handleDisableQuickPeek}
          onToast={onToast}
        />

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

        {/* 3. Contained Scrollable Content Body (wrapped in positioned shell for 0ms sticky video PiP) */}
        <div className="kxc-qp-body-shell">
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
                          onClick={(e) =>
                            handleLinkClick(
                              buildCleanTweetUrl(
                                anc.author.screenName,
                                anc.tweetId
                              ),
                              e
                            )
                          }
                        >
                          ↗
                        </a>
                      </div>
                      {anc.text && (
                        <div className="kxc-qp-sub-text">
                          <RichTweetText
                            text={stripTrailingTcoNoise(
                              anc.text,
                              Boolean(anc.mediaItems?.length),
                              anc.urlMap,
                              anc.hiddenTcoUrls
                            )}
                            urlMap={anc.urlMap}
                            hiddenTcoUrls={anc.hiddenTcoUrls}
                            fallbackUrls={anc.urls}
                            onOpenUrl={(url, e) => handleLinkClick(url, e)}
                          />
                        </div>
                      )}
                      {anc.mediaItems && anc.mediaItems.length > 0 && (
                        <MediaGallery
                          scopeKey={`anc-${anc.tweetId}`}
                          items={anc.mediaItems}
                          qp={qp}
                          playbackRate={playbackRate}
                          onChangePlaybackRate={(nextRate) =>
                            patchQuickPeek({ playbackRate: nextRate })
                          }
                          downloadPrefix={`${anc.author.screenName || 'x'}-${anc.tweetId}`}
                          closeOnRightClick={closeOnRightClick}
                          videoCoordinator={videoCoordinator}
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

          {/* X Longform Article Rich Reader */}
          {effectiveArticle && (
            <QuickPeekArticleView
              article={effectiveArticle}
              qp={qp}
              articleWide={articleWide}
              loadingFull={loadingThread && effectiveArticle.blocks.length === 0}
              canLoadFull={Boolean(onQueryTweetDetail)}
              cleanTweetUrl={cleanTweetUrl}
              downloadPrefix={`${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}`}
              onToggleWide={() => setArticleWide((v) => !v)}
              onLoadFull={() => void loadThread('manual')}
              onOpenUrl={(url, e) => handleLinkClick(url, e)}
              onOpenLightbox={setLightbox}
            />
          )}

          {/* Full Un-truncated Tweet Copy */}
          {displayMainText && !hideRedundantArticleMainText && (
            <div className="kxc-qp-text" data-kxc-qp-text="true">
              <RichTweetText
                text={displayMainText}
                urlMap={liveTweet.urlMap}
                hiddenTcoUrls={liveTweet.hiddenTcoUrls}
                fallbackUrls={
                  isPureRetweet
                    ? (liveTweet.retweetedUrls ?? liveTweet.urls)
                    : liveTweet.urls
                }
                onOpenUrl={(url, e) => handleLinkClick(url, e)}
                onSeekVideoTimestamp={
                  mainHasAnyVideo ||
                  Boolean(
                    liveTweet.quotedMediaItems?.some((it) => it.type === 'video')
                  )
                    ? handleSeekVideoTimestamp
                    : undefined
                }
                maxVideoDurationSec={activeVideoDurationSec}
              />
            </div>
          )}

          {/* Fully Expanded Media Stack (0ms DOM Photo Reuse + Live Video Bridge) */}
          {mediaItems.length > 0 && (
            <MediaGallery
              key={`focal-${baseTweetId}`}
              scopeKey={`focal-${baseTweetId}`}
              items={mediaItems}
              qp={qp}
              autoPlayMedia={
                request.mediaTrigger?.kind !== 'photo' &&
                request.mediaTrigger?.scope !== 'quote'
              }
              preferredVideoOrd={
                preferredVideoTarget.scope === 'focal'
                  ? preferredVideoTarget.ord
                  : undefined
              }
              autoUnmuteVideoOrd={
                autoUnmuteTarget.scope === 'focal'
                  ? autoUnmuteTarget.ord
                  : undefined
              }
              photoTheatreActive={
                photoTheatre?.scopeKey === `focal-${baseTweetId}`
              }
              photoCache={request.photoCache}
              handoff={request.videoHandoff}
              videoHandoffs={request.videoHandoffs}
              playbackRate={playbackRate}
              onChangePlaybackRate={(nextRate) =>
                patchQuickPeek({ playbackRate: nextRate })
              }
              downloadPrefix={`${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}`}
              closeOnRightClick={closeOnRightClick}
              videoCoordinator={videoCoordinator}
              onDownloadToast={() => onToast('success', qp.downloadingToast)}
              onToast={onToast}
              onOpenLightbox={setLightbox}
              onOpenPhotoTheatre={handleOpenPhotoTheatre}
              onExitPhotoTheatre={handleExitPhotoTheatre}
              onCinemaChange={handleCinemaChange}
              onSyncExternalTime={recordExternalVideoTime}
            />
          )}

          {/* X Poll, Rich Link Card & Community Note (v0.9.0) */}
          {liveTweet.poll && (
            <QuickPeekPollCard poll={liveTweet.poll} locale={locale} qp={qp} />
          )}
          {liveTweet.linkCard && (
            <QuickPeekLinkCard
              card={liveTweet.linkCard}
              qp={qp}
              px={px}
              onOpenUrl={(url, e) => handleLinkClick(url, e)}
            />
          )}
          {liveTweet.communityNote && (
            <QuickPeekCommunityNote
              note={liveTweet.communityNote}
              qp={qp}
              onOpenUrl={(url, e) => handleLinkClick(url, e)}
            />
          )}

          {/* Unwound Destination URLs */}
          {renderedUnwoundUrls.length > 0 && (
            <div className="kxc-unwound-list" style={{ marginTop: 2 }}>
              {renderedUnwoundUrls.slice(0, 3).map((u) => (
                <div key={u.url} className="kxc-unwound-item">
                  <a
                    href={u.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kxc-unwound-link"
                    onClick={(e) => handleLinkClick(u.url, e)}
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
            liveTweet.quotedPoll ||
            liveTweet.quotedLinkCard ||
            liveTweet.quotedCommunityNote ||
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
                    onClick={(e) =>
                      handleLinkClick(
                        buildCleanTweetUrl(
                          liveTweet.quotedAuthor?.screenName,
                          liveTweet.quotedTweetId!
                        ),
                        e
                      )
                    }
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
                      Boolean(
                        liveTweet.quotedMediaItems?.length ||
                          liveTweet.quotedLinkCard
                      ),
                      liveTweet.urlMap,
                      liveTweet.hiddenTcoUrls
                    )}
                    urlMap={liveTweet.urlMap}
                    hiddenTcoUrls={liveTweet.hiddenTcoUrls}
                    fallbackUrls={liveTweet.quotedUrls}
                    onOpenUrl={(url, e) => handleLinkClick(url, e)}
                  />
                </div>
              )}
              {liveTweet.quotedMediaItems &&
                liveTweet.quotedMediaItems.length > 0 && (
                  <MediaGallery
                    key={`quote-${baseTweetId}`}
                    scopeKey={`quote-${baseTweetId}`}
                    items={liveTweet.quotedMediaItems}
                    qp={qp}
                    autoPlayMedia={
                      request.mediaTrigger?.kind !== 'photo' &&
                      (!mainHasAnyVideo ||
                        request.mediaTrigger?.scope === 'quote')
                    }
                    preferredVideoOrd={
                      preferredVideoTarget.scope === 'quote'
                        ? preferredVideoTarget.ord
                        : undefined
                    }
                    autoUnmuteVideoOrd={
                      autoUnmuteTarget.scope === 'quote'
                        ? autoUnmuteTarget.ord
                        : undefined
                    }
                    photoTheatreActive={
                      photoTheatre?.scopeKey === `quote-${baseTweetId}`
                    }
                    photoCache={request.quotedPhotoCache}
                    handoff={request.quotedVideoHandoff}
                    videoHandoffs={request.quotedVideoHandoffs}
                    playbackRate={playbackRate}
                    onChangePlaybackRate={(nextRate) =>
                      patchQuickPeek({ playbackRate: nextRate })
                    }
                    downloadPrefix={`${liveTweet.quotedAuthor?.screenName || 'quote'}-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    closeOnRightClick={closeOnRightClick}
                    videoCoordinator={videoCoordinator}
                    onDownloadToast={() =>
                      onToast('success', qp.downloadingToast)
                    }
                    onToast={onToast}
                    onOpenLightbox={setLightbox}
                    onOpenPhotoTheatre={handleOpenPhotoTheatre}
                    onExitPhotoTheatre={handleExitPhotoTheatre}
                    onCinemaChange={handleCinemaChange}
                    onSyncExternalTime={recordExternalVideoTime}
                  />
                )}
              {liveTweet.quotedPoll && (
                <QuickPeekPollCard
                  poll={liveTweet.quotedPoll}
                  locale={locale}
                  qp={qp}
                  compact
                />
              )}
              {liveTweet.quotedLinkCard && (
                <QuickPeekLinkCard
                  card={liveTweet.quotedLinkCard}
                  qp={qp}
                  px={px}
                  compact
                  onOpenUrl={(url, e) => handleLinkClick(url, e)}
                />
              )}
              {liveTweet.quotedCommunityNote && (
                <QuickPeekCommunityNote
                  note={liveTweet.quotedCommunityNote}
                  qp={qp}
                  compact
                  onOpenUrl={(url, e) => handleLinkClick(url, e)}
                />
              )}
            </div>
          )}

          {/* Native X Interactions Bar (Reply R1, Repost, Like, X Bookmark, Follow) */}
          {(onNativeTweetAction || onTriggerNativeReply) && (
            <QuickPeekActionsBar
              locale={locale}
              qp={qp}
              replyCount={effectiveReplies}
              retweetCount={displayRetweets}
              favoriteCount={displayLikes}
              bookmarkCount={displayBookmarks}
              favorited={effectiveFavorited}
              retweeted={effectiveRetweeted}
              bookmarked={effectiveBookmarked}
              following={effectiveFollowing}
              canFollow={Boolean(
                onNativeFollowUser && !request.isSelf && hasValidUid
              )}
              replyRestriction={liveTweet.replyRestriction}
              busyActions={busyNativeActions}
              onReply={handleNativeReply}
              onQuote={handleNativeQuote}
              onTweetAction={(act) => void handleNativeTweetAction(act)}
              onToggleFollow={() => void handleToggleFollow()}
            />
          )}

          {/* Compact Telemetry Strip */}
          <div className="kxc-qp-telemetry-row">
            <span>👁 {formatCount(effectiveViews, locale)}</span>
            <span>·</span>
            <span>❤️ {formatCount(displayLikes, locale)}</span>
            <span>·</span>
            <span>
              🔖 {formatCount(displayBookmarks, locale)} (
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
            <QuickPeekThreadSection
              locale={locale}
              qp={qp}
              effectiveReplies={effectiveReplies}
              cleanTweetUrl={cleanTweetUrl}
              focalAuthorUid={effectiveAuthor.restId}
              viewerUid={viewerUid}
              threadResult={threadResult}
              loadingThread={loadingThread}
              loadingMoreReplies={loadingMoreReplies}
              loadMoreError={loadMoreError}
              rateLimitedAuto={rateLimitedAuto}
              threadError={threadError}
              showHiddenSpam={showHiddenSpam}
              replyLoadMode={replyLoadMode}
              replyFilter={replyFilter}
              onChangeReplyFilter={setReplyFilter}
              playbackRate={playbackRate}
              onChangePlaybackRate={(nextRate) =>
                patchQuickPeek({ playbackRate: nextRate })
              }
              closeOnRightClick={closeOnRightClick}
              videoCoordinator={videoCoordinator}
              canNavigateTweet={Boolean(onNavigateTweet)}
              replyLikedMap={replyLikedMap}
              replyLikeBusyMap={replyLikeBusyMap}
              blockedAuthorUids={effectiveBlockedReplyUids}
              onLoadThread={(mode) => void loadThread(mode)}
              onLoadMoreReplies={() => void loadMoreReplies()}
              onLikeReply={
                onNativeTweetAction
                  ? (rep) => void handleLikeReply(rep)
                  : undefined
              }
              onTagReplyAuthor={handleTagReplyAuthor}
              onBlockReplyAuthor={handleBlockReplyAuthor}
              onSeekVideoTimestamp={
                mainHasAnyVideo ||
                Boolean(
                  liveTweet.quotedMediaItems?.some((it) => it.type === 'video')
                )
                  ? handleSeekVideoTimestamp
                  : undefined
              }
              maxVideoDurationSec={activeVideoDurationSec}
              activePhotoTheatreScopeKey={photoTheatre?.scopeKey}
              onOpenPhotoTheatre={handleOpenPhotoTheatre}
              onExitPhotoTheatre={handleExitPhotoTheatre}
              onCopyAuthorThread={() => void handleCopyAuthorThread()}
              onCopyAuthorThreadMarkdown={() =>
                void handleCopyFormatted('markdown')
              }
              onToggleReplyLoadMode={toggleReplyLoadMode}
              onToggleHiddenSpam={() => setShowHiddenSpam((v) => !v)}
              onNavigateTweetInPlace={navigateToTweetInPlace}
              onOpenLink={(url, e) => handleLinkClick(url, e)}
              onOpenLightbox={setLightbox}
              onCinemaChange={handleCinemaChange}
              onDownloadToast={() => onToast('success', qp.downloadingToast)}
              onToast={onToast}
            />
          )}
        </div>
        </div>

        {/* 4. Active Close Shortcuts & Native Menu Escape Hint Footer */}
        <div className="kxc-qp-footer">
          <span>
            {qp.footerCloseHint(activeCloseHints)}
            {onStepTimeline ? ` · ${qp.navStepHint}` : ''}
          </span>
          <span>{qp.nativeMenuHint}</span>
        </div>
        </div>
      </div>

      {shortcutHelpOpen && (
        <QuickPeekShortcutHelp
          qp={qp}
          onClose={() => setShortcutHelpOpen(false)}
        />
      )}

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

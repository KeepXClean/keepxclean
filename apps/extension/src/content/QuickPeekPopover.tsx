import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Link2,
  MoreHorizontal,
  Pin,
  PowerOff,
  ShieldAlert,
  Sparkles,
  Tag,
  UserRoundCheck,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatQuickPeekAsMarkdown,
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
  armPointerReleaseShield,
  disarmPointerReleaseShield,
  QuickPeekMediaLightbox,
  type QuickPeekLightboxState,
} from './QuickPeekLightbox';
import { QuickPeekActionsBar } from './quick-peek/QuickPeekActionsBar';
import { QuickPeekArticleView } from './quick-peek/QuickPeekArticleView';
import { MediaGallery } from './quick-peek/QuickPeekMedia';
import { RichTweetText, UserAvatar } from './quick-peek/QuickPeekPrimitives';
import { QuickPeekThreadSection } from './quick-peek/QuickPeekThreadSection';
import type {
  QuickPeekRequest,
  QuickPeekVideoCoordinator,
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
  stripTrailingTcoNoise,
  triggerMediaDownload,
} from './quick-peek/utils';

export type { QuickPeekRequest };
export { buildCleanTweetUrl, hasNonEmptyTextSelection };

export function QuickPeekPopover({
  request,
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
  canGoBack?: boolean;
  canStepPrev?: boolean;
  canStepNext?: boolean;
  hasSubPopover?: boolean;
  onDismissSubPopover?: () => void;
  onGoBack?: () => void;
  onStepTimeline?: (direction: 'prev' | 'next') => boolean;
  onNavigateTweet?: (nextTweet: ExtractedTweet, savedScrollTop?: number) => void;
  onQueryTweetDetail?: (
    focalTweetId: string,
    loadMode: 'auto' | 'manual',
    screenName?: string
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

  const [pinned, setPinned] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [lightbox, setLightbox] = useState<QuickPeekLightboxState | null>(null);
  const [cinemaActive, setCinemaActive] = useState(false);
  const cinemaExitRef = useRef<(() => void) | null>(null);
  const [stickyVideoId, setStickyVideoId] = useState<string | null>(null);
  const [stickySlotHeight, setStickySlotHeight] = useState<number>(240);
  const [pipLarge, setPipLarge] = useState(false);
  const [pipResizing, setPipResizing] = useState(false);
  const [popSettled, setPopSettled] = useState(false);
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
    };
  }, []);
  const stickyVideoIdRef = useRef<string | null>(null);
  const activePlayingVideoIdRef = useRef<string | null>(null);
  const dismissedStickyVideoIdRef = useRef<string | null>(null);
  const seenVideosInViewRef = useRef<Set<string>>(new Set());
  const lastVideoRelTopRef = useRef<Map<string, number>>(new Map());
  const programmaticScrollRef = useRef(0);
  const videoRegistryRef = useRef(
    new Map<
      string,
      {
        pause: () => void;
        getStageEl: () => HTMLElement | null;
        isPaused: () => boolean;
      }
    >()
  );
  const [threadResult, setThreadResult] =
    useState<QuickPeekThreadResult | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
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
    stickyVideoIdRef.current = null;
    activePlayingVideoIdRef.current = null;
    dismissedStickyVideoIdRef.current = null;
    seenVideosInViewRef.current.clear();
    lastVideoRelTopRef.current.clear();
    programmaticScrollRef.current = 0;
    pipLargeRef.current = false;
    setStickyVideoId(null);
    setPipLarge(false);
    setPipResizing(false);
    setArticleWide(false);
    setBusyNativeActions({});
    setNativeOverlay(null);
    setFollowOverlay(null);
  }

  const cinemaActiveRef = useRef(cinemaActive);
  cinemaActiveRef.current = cinemaActive;
  const lightboxOpenRef = useRef(Boolean(lightbox));
  lightboxOpenRef.current = Boolean(lightbox);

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
    if (!bodyEl || cinemaActiveRef.current || lightboxOpenRef.current) {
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
    if (!handle || !stageEl) return;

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

  const videoCoordinator: QuickPeekVideoCoordinator = useMemo(
    () => ({
      stickyVideoId,
      stickySlotHeight,
      pipLarge,
      pipResizing,
      togglePipLarge: () => {
        const nextLarge = !pipLargeRef.current;
        pipLargeRef.current = nextLarge;
        startPipLayoutTransition();
        setPipLarge(nextLarge);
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
          if (activePlayingVideoIdRef.current === videoId) {
            activePlayingVideoIdRef.current = null;
          }
          if (stickyVideoIdRef.current === videoId) {
            stickyVideoIdRef.current = null;
            setStickyVideoId(null);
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
        }
        stageEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      },
    }),
    [stickyVideoId, stickySlotHeight, pipLarge, pipResizing]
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
    Boolean(liveTweet.articleTitle);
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
    const moved = fn(direction);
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

      // Route vertical reading keys & J/K timeline stepping inside Quick Peek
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
    for (const h of capturedHandoffs) {
      disarmVideoMuteGuard(h.element);
    }
    return () => {
      for (const h of capturedHandoffs) {
        if (h.initialMuted && h.element?.isConnected) {
          guardVideoMuteAfterClose(h.element, h.initialVolume === 0);
        }
      }
    };
  }, [request.openSeq, allHandoffs]);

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

  const isPipSplit = Boolean(stickyVideoId && pipLarge && !cinemaActive);

  // Fixed viewport-centered Quick Look layout (fixed 756px width, or 920px in Wide Article mode, shifting right cleanly in Split-Theatre mode)
  const popoverStyle = (() => {
    const width = articleWide && !isPipSplit ? 920 : 756;
    if (typeof window === 'undefined') {
      return {
        width: isPipSplit ? 'var(--kxc-qp-split-w)' : `${width}px`,
        height: '860px',
      } as const;
    }
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const actualW = Math.min(width, vw - 40);
    const fixedH = Math.min(Math.round(vh * 0.85), 920);
    return {
      width: isPipSplit ? 'var(--kxc-qp-split-w)' : `${actualW}px`,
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
            Boolean(st.mediaItems?.length),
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
          ...(cur?.copyFormat !== undefined
            ? { copyFormat: cur.copyFormat }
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
          data-pip={String(Boolean(stickyVideoId))}
          data-pip-split={String(isPipSplit)}
          data-article-wide={String(articleWide && !isPipSplit)}
          data-pip-resizing={pipResizing ? 'true' : undefined}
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
              moreOpen ||
              hasSubPopover ||
              Boolean(lightbox) ||
              cinemaActive ||
              Boolean(
                typeof document !== 'undefined' && document.fullscreenElement
              ) ||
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
                'button, [data-kxc-qp-pip-dock="true"], [role="button"], [role="menuitem"], [role="menuitemcheckbox"]'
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
              data-copy-format={copyFormat}
              onClick={() => void handleCopyFullText()}
            >
              <Copy size={13.5} />
              <span>
                {copyFormat === 'markdown'
                  ? qp.copyMarkdownBtn
                  : qp.copyPlainBtn}
              </span>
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
                    role="menuitem"
                    className="kxc-qp-more-item"
                    data-kxc-qp-action={
                      copyFormat === 'markdown' ? 'copy-plain' : 'copy-markdown'
                    }
                    onClick={() => {
                      setMoreOpen(false);
                      void handleCopyFormatted(
                        copyFormat === 'markdown' ? 'plain' : 'markdown'
                      );
                    }}
                  >
                    <FileText size={14} />
                    <span>
                      {copyFormat === 'markdown'
                        ? qp.copyPlainBtn
                        : qp.copyMarkdownBtn}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={copyFormat === 'markdown'}
                    data-kxc-qp-copy-opt="markdown"
                    className="kxc-qp-more-item"
                    onClick={() =>
                      patchQuickPeek({
                        copyFormat:
                          copyFormat === 'markdown' ? 'plain' : 'markdown',
                      })
                    }
                  >
                    <Copy size={14} />
                    <span>{qp.copyMarkdownBtn}</span>
                    {copyFormat === 'markdown' && (
                      <Check size={14} className="kxc-qp-more-check" />
                    )}
                  </button>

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
                        void handleOpenBackground(
                          primaryUnwound.url,
                          false,
                          true
                        );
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
                    effectivePrimaryDomain &&
                    !domainAlreadyBlocked && (
                      <button
                        type="button"
                        role="menuitem"
                        className="kxc-qp-more-item danger"
                        data-kxc-qp-action="block-domain"
                        onClick={() =>
                          void handleBlockDomain(effectivePrimaryDomain)
                        }
                      >
                        <ShieldAlert size={14} />
                        <span className="ellipsis">
                          {px.actionBlockDomain(effectivePrimaryDomain)}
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
              />
            </div>
          )}

          {/* Fully Expanded Media Stack (0ms DOM Photo Reuse + Live Video Bridge) */}
          {mediaItems.length > 0 && (
            <MediaGallery
              key={effectiveTweetId}
              scopeKey={`focal-${effectiveTweetId}`}
              items={mediaItems}
              qp={qp}
              autoPlayMedia
              photoCache={request.photoCache}
              handoff={request.videoHandoff}
              videoHandoffs={request.videoHandoffs}
              downloadPrefix={`${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}`}
              closeOnRightClick={closeOnRightClick}
              videoCoordinator={videoCoordinator}
              onDownloadToast={() => onToast('success', qp.downloadingToast)}
              onOpenLightbox={setLightbox}
              onCinemaChange={handleCinemaChange}
              onSyncExternalTime={recordExternalVideoTime}
            />
          )}

          {/* Unwound Destination URLs */}
          {liveUnwoundUrls.length > 0 && (
            <div className="kxc-unwound-list" style={{ marginTop: 2 }}>
              {liveUnwoundUrls.slice(0, 3).map((u) => (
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
                      Boolean(liveTweet.quotedMediaItems?.length),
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
                    key={`quote-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    scopeKey={`quote-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    items={liveTweet.quotedMediaItems}
                    qp={qp}
                    autoPlayMedia={!mainHasAnyVideo}
                    photoCache={request.quotedPhotoCache}
                    handoff={request.quotedVideoHandoff}
                    videoHandoffs={request.quotedVideoHandoffs}
                    downloadPrefix={`${liveTweet.quotedAuthor?.screenName || 'quote'}-${liveTweet.quotedTweetId || effectiveTweetId}`}
                    closeOnRightClick={closeOnRightClick}
                    videoCoordinator={videoCoordinator}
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
              threadResult={threadResult}
              loadingThread={loadingThread}
              rateLimitedAuto={rateLimitedAuto}
              threadError={threadError}
              showHiddenSpam={showHiddenSpam}
              replyLoadMode={replyLoadMode}
              closeOnRightClick={closeOnRightClick}
              videoCoordinator={videoCoordinator}
              canNavigateTweet={Boolean(onNavigateTweet)}
              onLoadThread={(mode) => void loadThread(mode)}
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

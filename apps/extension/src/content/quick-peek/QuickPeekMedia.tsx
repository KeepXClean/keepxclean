import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Columns2,
  CornerUpLeft,
  Download,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ExtractedMediaItem,
  QuickPeekPlaybackRate,
} from '@keepxclean/shared';

const PLAYBACK_RATE_CYCLE: readonly QuickPeekPlaybackRate[] = [
  1, 1.25, 1.5, 2, 0.75,
];

function formatSpeedPillLabel(rate: number): string {
  return `${String(rate)}×`;
}
import type { useQuickPeekUiI18n } from '../../i18n';
import { mutate } from '../../state/store';
import {
  extractTwimgMediaId,
  type QuickPeekPhotoCacheEntry,
  type QuickPeekVideoHandoff,
} from '../dom-controller';
import {
  armPointerReleaseShield,
  type LightboxPhotoSlide,
  type QuickPeekLightboxState,
} from '../QuickPeekLightbox';
import type {
  QuickPeekPhotoTheatreState,
  QuickPeekVideoCoordinator,
} from './types';
import {
  buildProgressiveHdPhotoUrl,
  canLiveCaptureVideo,
  copyVideoFrameToClipboard,
  formatMediaClock,
  triggerMediaDownload,
} from './utils';

export function ExpandedPhotoItem({
  item,
  index,
  totalCount,
  cachedEntry,
  qp,
  downloadPrefix,
  onDownloadToast,
  onOpenLightbox,
  onOpenPhotoTheatre,
}: {
  item: ExtractedMediaItem;
  index: number;
  totalCount: number;
  cachedEntry?: QuickPeekPhotoCacheEntry;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  downloadPrefix?: string;
  onDownloadToast?: () => void;
  onOpenLightbox?: (seedSrc: string) => void;
  onOpenPhotoTheatre?: (seedSrc: string) => void;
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
        {(downloadPrefix || onOpenPhotoTheatre) && (
          <div className="kxc-qp-photo-overlay-actions">
            {onOpenPhotoTheatre && (
              <button
                type="button"
                className="kxc-qp-photo-save-btn"
                data-kxc-qp-photo-theatre="true"
                title={qp.enterSplitTheatre}
                aria-label={qp.enterSplitTheatre}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenPhotoTheatre(displaySrc);
                }}
              >
                <Columns2 size={13} />
              </button>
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
        )}
      </div>
      {item.alt && <div className="kxc-qp-media-alt">ALT · {item.alt}</div>}
    </div>
  );
}


export function ExpandedVideoItem({
  videoId,
  item,
  index,
  totalCount,
  qp,
  shouldAutoPlay,
  autoUnmuteOnOpen = false,
  handoff,
  playbackRate = 1,
  onChangePlaybackRate,
  closeOnRightClick = true,
  videoCoordinator,
  onCinemaChange,
  onSyncExternalTime,
  onToast,
}: {
  videoId?: string;
  item: ExtractedMediaItem;
  index: number;
  totalCount: number;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  shouldAutoPlay: boolean;
  autoUnmuteOnOpen?: boolean;
  handoff?: QuickPeekVideoHandoff;
  playbackRate?: QuickPeekPlaybackRate;
  onChangePlaybackRate?: (rate: QuickPeekPlaybackRate) => void;
  closeOnRightClick?: boolean;
  videoCoordinator?: QuickPeekVideoCoordinator;
  onCinemaChange?: (active: boolean, exitFn?: () => void) => void;
  onSyncExternalTime?: (el: HTMLVideoElement, currentTime: number) => void;
  onToast?: (kind: 'success' | 'error', text: string) => void;
}) {
  const [cinema, setCinema] = useState(false);
  const [bridgeLost, setBridgeLost] = useState(false);
  const [bridgePaused, setBridgePaused] = useState(false);
  const [bridgeMuted, setBridgeMuted] = useState(() =>
    autoUnmuteOnOpen && item.type === 'video'
      ? false
      : (handoff?.initialMuted ?? true)
  );
  const [activeVolume, setActiveVolume] = useState(() =>
    handoff && handoff.initialVolume > 0 ? handoff.initialVolume : 1
  );
  const [scrubberHover, setScrubberHover] = useState<{
    pct: number;
    sec: number;
  } | null>(null);
  const [bridgeTime, setBridgeTime] = useState(
    () => handoff?.initialTime ?? 0
  );
  const [bridgeDuration, setBridgeDuration] = useState(() =>
    handoff?.element && Number.isFinite(handoff.element.duration)
      ? handoff.element.duration
      : 0
  );
  const osPipActiveOnSourceRef = useRef(false);
  const appliedAutoUnmuteRef = useRef(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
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
  const [fallbackPaused, setFallbackPaused] = useState(() => !effectiveAutoPlay);
  const [fallbackMuted, setFallbackMuted] = useState(() =>
    autoUnmuteOnOpen && item.type === 'video'
      ? false
      : !(handoff && !handoff.initialMuted)
  );
  const [fallbackTime, setFallbackTime] = useState(
    () => handoff?.initialTime ?? 0
  );
  const [fallbackDuration, setFallbackDuration] = useState(() =>
    handoff?.element && Number.isFinite(handoff.element.duration)
      ? handoff.element.duration
      : 0
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mediaAspect, setMediaAspect] = useState<number | undefined>(() => {
    if (item.width && item.height && item.width > 0 && item.height > 0) {
      return item.width / item.height;
    }
    const el = handoff?.element;
    if (el && el.videoWidth > 0 && el.videoHeight > 0) {
      return el.videoWidth / el.videoHeight;
    }
    return undefined;
  });
  const [isPortraitVideo, setIsPortraitVideo] = useState(() => {
    if (item.width && item.height && item.width > 0) {
      return item.height > item.width * 1.08;
    }
    const el = handoff?.element;
    if (el && el.videoWidth > 0 && el.videoHeight > 0) {
      return el.videoHeight > el.videoWidth * 1.08;
    }
    return false;
  });
  const playingStateRef = useRef<boolean>(
    (item.type === 'video' || item.type === 'animated_gif') && effectiveAutoPlay
  );

  const canParticipateSticky =
    (item.type === 'video' || item.type === 'animated_gif') &&
    Boolean(videoId && videoCoordinator);
  const isStickyPip = Boolean(
    canParticipateSticky &&
      !cinema &&
      videoCoordinator?.stickyVideoId === videoId
  );
  const [justDocked, setJustDocked] = useState(false);
  const prevStickyRef = useRef(isStickyPip);
  if (prevStickyRef.current !== isStickyPip) {
    const wasSticky = prevStickyRef.current;
    prevStickyRef.current = isStickyPip;
    if (wasSticky && !isStickyPip) {
      setJustDocked(true);
    } else if (isStickyPip && justDocked) {
      setJustDocked(false);
    }
  }
  useEffect(() => {
    if (!justDocked) return;
    const timer = setTimeout(() => setJustDocked(false), 180);
    return () => clearTimeout(timer);
  }, [justDocked]);
  const coordinatorRef = useRef(videoCoordinator);
  coordinatorRef.current = videoCoordinator;
  const bridgeActiveRef = useRef(bridgeActive);
  bridgeActiveRef.current = bridgeActive;
  const handoffRef = useRef(handoff);
  handoffRef.current = handoff;

  const notifyCoordinatorPlay = () => {
    if (item.type !== 'video' || !videoId) return;
    coordinatorRef.current?.notifyVideoPlay(videoId);
  };
  const notifyCoordinatorPlayRef = useRef(notifyCoordinatorPlay);
  notifyCoordinatorPlayRef.current = notifyCoordinatorPlay;

  const toggleMuteActionRef = useRef<() => void>(() => undefined);
  const toggleFullscreenActionRef = useRef<() => void>(() => undefined);
  const seekByActionRef = useRef<(deltaSec: number) => void>(() => undefined);
  const seekToActionRef = useRef<(targetSec: number) => void>(() => undefined);
  const activeDurationRef = useRef(0);
  const mediaAspectRef = useRef<number | undefined>(mediaAspect);
  mediaAspectRef.current = mediaAspect;
  const itemTypeRef = useRef(item.type);
  itemTypeRef.current = item.type;

  useEffect(() => {
    if (isStickyPip && videoCoordinator?.pipLarge) {
      coordinatorRef.current?.reportMediaAspect(mediaAspect);
    }
  }, [isStickyPip, videoCoordinator?.pipLarge, mediaAspect]);

  useEffect(() => {
    if (!videoId || !coordinatorRef.current) {
      return;
    }
    return coordinatorRef.current.registerVideo(videoId, {
      pause: () => {
        userPausedRef.current = true;
        playingStateRef.current = false;
        if (bridgeActiveRef.current && handoffRef.current?.element?.isConnected) {
          setBridgePaused(true);
          try {
            handoffRef.current.element.pause();
          } catch {
            // Ignore pause error
          }
        } else {
          setFallbackPaused(true);
          try {
            videoRef.current?.pause();
          } catch {
            // Ignore pause error
          }
        }
      },
      getStageEl: () => stageRef.current,
      isPaused: () => !playingStateRef.current,
      get isGif() {
        return itemTypeRef.current === 'animated_gif';
      },
      toggleMute: () => toggleMuteActionRef.current(),
      toggleFullscreen: () => toggleFullscreenActionRef.current(),
      seekBy: (deltaSec: number) => seekByActionRef.current(deltaSec),
      seekTo: (targetSec: number) => seekToActionRef.current(targetSec),
      getDuration: () => activeDurationRef.current,
      getAspectRatio: () => mediaAspectRef.current,
    });
  }, [videoId]);

  const effectivePlaybackRate: QuickPeekPlaybackRate =
    item.type === 'video' ? playbackRate : 1;
  const effectivePlaybackRateRef = useRef(effectivePlaybackRate);
  effectivePlaybackRateRef.current = effectivePlaybackRate;

  useEffect(() => {
    if (item.type !== 'video') return;
    if (bridgeActive && handoff?.element?.isConnected) {
      try {
        handoff.element.playbackRate = effectivePlaybackRate;
      } catch {
        // Ignore playbackRate rejection
      }
      return () => {
        if (handoff.element.isConnected) {
          try {
            handoff.element.playbackRate = handoff.initialPlaybackRate || 1;
          } catch {
            // Ignore restore error
          }
        }
      };
    }
    const el = videoRef.current;
    if (el) {
      try {
        el.defaultPlaybackRate = effectivePlaybackRate;
        el.playbackRate = effectivePlaybackRate;
      } catch {
        // Ignore playbackRate rejection
      }
    }
    return undefined;
  }, [bridgeActive, effectivePlaybackRate, handoff, item.type]);

  const cyclePlaybackRate = () => {
    if (item.type !== 'video' || !onChangePlaybackRate) return;
    const idx = PLAYBACK_RATE_CYCLE.indexOf(effectivePlaybackRate);
    const next = PLAYBACK_RATE_CYCLE[(idx + 1) % PLAYBACK_RATE_CYCLE.length]!;
    onChangePlaybackRate(next);
  };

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

    if (
      autoUnmuteOnOpen &&
      item.type === 'video' &&
      !appliedAutoUnmuteRef.current
    ) {
      appliedAutoUnmuteRef.current = true;
      try {
        srcEl.muted = false;
        if (srcEl.volume === 0) {
          srcEl.volume = handoff.initialVolume > 0 ? handoff.initialVolume : 1;
        }
        setBridgeMuted(false);
        setActiveVolume(srcEl.volume > 0 ? srcEl.volume : 1);
      } catch {
        // Ignore unmute error
      }
    }

    if (effectiveAutoPlay) {
      if (srcEl.paused) {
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
      playingStateRef.current = true;
      notifyCoordinatorPlayRef.current();
    } else if (!srcEl.paused) {
      // Another video on the same post (e.g. quoted/second video) owns playback focus:
      // pause this background timeline source so trailing timeupdate events never steal Split-Theatre focus.
      userPausedRef.current = true;
      playingStateRef.current = false;
      setBridgePaused(true);
      try {
        srcEl.pause();
      } catch {
        // Ignore pause error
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
      if (srcEl.videoWidth > 0 && srcEl.videoHeight > 0) {
        setMediaAspect(srcEl.videoWidth / srcEl.videoHeight);
        setIsPortraitVideo(srcEl.videoHeight > srcEl.videoWidth * 1.08);
      }
      const nextPaused = srcEl.paused;
      if (
        !nextPaused &&
        userPausedRef.current &&
        !osPipActiveOnSourceRef.current
      ) {
        // Background X timeline tried to auto-resume a video that was paused or did not own focus:
        // re-pause silently and never steal Split-Theatre focus.
        playingStateRef.current = false;
        setBridgePaused(true);
        try {
          srcEl.pause();
        } catch {
          // Ignore pause error
        }
        return;
      }
      const wasPlaying = playingStateRef.current;
      playingStateRef.current = !nextPaused;
      setBridgePaused(nextPaused);
      setBridgeMuted(srcEl.muted || srcEl.volume === 0);
      if (Number.isFinite(srcEl.volume) && srcEl.volume > 0) {
        setActiveVolume(srcEl.volume);
      }
      if (!nextPaused && !wasPlaying) {
        notifyCoordinatorPlayRef.current();
      }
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
              p.catch(() => {
                playingStateRef.current = false;
                setBridgePaused(true);
              });
            }
            return;
          } catch {
            // Fall through to update paused UI
          }
        }
      }
      playingStateRef.current = false;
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
      if (srcEl.isConnected && !osPipActiveOnSourceRef.current) {
        if (handoff.initialMuted) {
          if (!srcEl.muted) {
            srcEl.muted = true;
          }
          if (handoff.initialVolume === 0 && srcEl.volume !== 0) {
            srcEl.volume = 0;
          }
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
  }, [bridgeActive, handoff, effectiveAutoPlay, autoUnmuteOnOpen, item.type]);

  // Path B: Fallback MP4 playback with seamless currentTime continuation & reverse sync
  useEffect(() => {
    if (bridgeActive) return;
    const el = videoRef.current;
    if (!el || !effectiveAutoPlay || !item.videoUrl) return;
    const wantUnmuted = Boolean(
      (autoUnmuteOnOpen && item.type === 'video') ||
        (handoff && !handoff.initialMuted)
    );
    el.defaultMuted = !wantUnmuted;
    el.muted = !wantUnmuted;
    setFallbackMuted(!wantUnmuted);
    if (wantUnmuted) {
      const targetVol =
        handoff && handoff.initialVolume > 0 ? handoff.initialVolume : 1;
      el.volume = targetVol;
      setActiveVolume(targetVol);
    }
    if (effectivePlaybackRateRef.current !== 1) {
      el.defaultPlaybackRate = effectivePlaybackRateRef.current;
      el.playbackRate = effectivePlaybackRateRef.current;
    } else if (handoff?.initialPlaybackRate && handoff.initialPlaybackRate !== 1) {
      el.defaultPlaybackRate = handoff.initialPlaybackRate;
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
    if (item.type === 'video') {
      playingStateRef.current = true;
      setFallbackPaused(false);
      notifyCoordinatorPlayRef.current();
    }
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (!el.muted) {
            el.defaultMuted = true;
            el.muted = true;
            setFallbackMuted(true);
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
  }, [bridgeActive, item.type, item.videoUrl, effectiveAutoPlay, handoff, autoUnmuteOnOpen]);

  const toggleBridgePlayPause = () => {
    const srcEl = handoff?.element;
    if (!srcEl || !srcEl.isConnected) return;
    if (srcEl.paused) {
      userPausedRef.current = false;
      playingStateRef.current = true;
      setBridgePaused(false);
      notifyCoordinatorPlayRef.current();
      try {
        void srcEl.play()?.catch?.(() => {
          playingStateRef.current = false;
          setBridgePaused(true);
        });
      } catch {
        playingStateRef.current = false;
        setBridgePaused(true);
      }
    } else {
      userPausedRef.current = true;
      playingStateRef.current = false;
      setBridgePaused(true);
      try {
        srcEl.pause();
      } catch {
        // Ignore pause error
      }
    }
  };

  const toggleFallbackPlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (playingStateRef.current) {
      userPausedRef.current = true;
      playingStateRef.current = false;
      setFallbackPaused(true);
      try {
        el.pause();
      } catch {
        // Ignore pause error
      }
    } else {
      userPausedRef.current = false;
      playingStateRef.current = true;
      setFallbackPaused(false);
      notifyCoordinatorPlayRef.current();
      try {
        void el.play()?.catch?.(() => undefined);
      } catch {
        // Ignore play rejection in non-media test environments
      }
    }
  };

  const toggleFallbackMute = () => {
    const el = videoRef.current;
    const nextMuted = !fallbackMuted;
    setFallbackMuted(nextMuted);
    if (el) {
      el.muted = nextMuted;
      if (!nextMuted && el.volume === 0) {
        el.volume = handoff?.initialVolume || 1;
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

  useEffect(() => {
    const wrapEl = videoWrapRef.current;
    if (!wrapEl || typeof document === 'undefined') return;
    const rootNode = wrapEl.getRootNode?.() as
      | (Node & { fullscreenElement?: Element | null })
      | undefined;
    const resolveIsThisFullscreen = (): boolean => {
      if (
        rootNode &&
        rootNode !== document &&
        'fullscreenElement' in rootNode &&
        rootNode.fullscreenElement
      ) {
        return rootNode.fullscreenElement === wrapEl;
      }
      return document.fullscreenElement === wrapEl;
    };
    const onFsChange = () => {
      setIsFullscreen(resolveIsThisFullscreen());
    };
    document.addEventListener('fullscreenchange', onFsChange);
    if (rootNode && rootNode !== document) {
      rootNode.addEventListener('fullscreenchange', onFsChange);
    }
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (rootNode && rootNode !== document) {
        rootNode.removeEventListener('fullscreenchange', onFsChange);
      }
    };
  }, [bridgeActive, item.videoUrl]);

  const exitVideoFullscreen = () => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        try {
          const p = document.exitFullscreen();
          if (p && typeof p.catch === 'function') {
            p.catch(() => undefined);
          }
        } catch {
          // Ignore exitFullscreen error
        }
      }
    }
    setIsFullscreen(false);
  };

  const toggleFullscreen = () => {
    const wrapEl = videoWrapRef.current;
    if (!wrapEl) return;
    if (isFullscreen) {
      exitVideoFullscreen();
      return;
    }
    if (typeof wrapEl.requestFullscreen === 'function') {
      try {
        const req = wrapEl.requestFullscreen();
        if (req && typeof req.then === 'function') {
          req.catch(() => {
            setCinema(true);
          });
        }
        return;
      } catch {
        // Fall back to cinema overlay if Fullscreen API throws
      }
    }
    setCinema((v) => !v);
  };

  const posterForFallback =
    handoff?.snapshotPosterUrl ||
    (item.url && item.url !== item.videoUrl ? item.url : undefined);
  const hasBottomVideoControls =
    item.type === 'video' && (bridgeActive || Boolean(item.videoUrl));

  useEffect(() => {
    if (!isStickyPip || isFullscreen) return;
    const wrapEl = videoWrapRef.current;
    if (!wrapEl) return;
    const onPipWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      coordinatorRef.current?.forwardWheelToBody(e.deltaY);
    };
    wrapEl.addEventListener('wheel', onPipWheel, { passive: false });
    return () => wrapEl.removeEventListener('wheel', onPipWheel);
  }, [isStickyPip, isFullscreen]);

  const pipLarge = Boolean(videoCoordinator?.pipLarge);
  const showIsolatedDock = isStickyPip || isFullscreen;
  const activePaused = bridgeActive ? bridgePaused : fallbackPaused;
  const activeMuted = bridgeActive ? bridgeMuted : fallbackMuted;
  const activeTime = bridgeActive ? bridgeTime : fallbackTime;
  const activeDuration = bridgeActive ? bridgeDuration : fallbackDuration;
  activeDurationRef.current = activeDuration;

  useEffect(() => {
    if (
      item.type === 'video' &&
      videoId &&
      Number.isFinite(activeDuration) &&
      activeDuration > 0
    ) {
      coordinatorRef.current?.reportMediaDuration?.(videoId, activeDuration);
    }
  }, [item.type, videoId, activeDuration]);

  const canUseOsPip =
    item.type === 'video' &&
    typeof document !== 'undefined' &&
    Boolean(document.pictureInPictureEnabled);

  const handleSetVolume = (nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol));
    setActiveVolume(clamped);
    const shouldMute = clamped <= 0.001;
    if (bridgeActive && handoff?.element?.isConnected) {
      try {
        handoff.element.volume = clamped;
        handoff.element.muted = shouldMute;
        setBridgeMuted(shouldMute);
      } catch {
        // Ignore volume error
      }
      return;
    }
    const el = videoRef.current;
    if (el) {
      try {
        el.volume = clamped;
        el.muted = shouldMute;
        setFallbackMuted(shouldMute);
      } catch {
        // Ignore volume error
      }
    }
  };

  const handleToggleOsPip = () => {
    if (!canUseOsPip) return;
    const doc = document as Document & {
      pictureInPictureElement?: Element | null;
      exitPictureInPicture?: () => Promise<void>;
    };
    const targetEl =
      bridgeActive && handoff?.element?.isConnected
        ? handoff.element
        : videoRef.current;
    if (!targetEl) return;
    const pipEl = targetEl as HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<unknown>;
    };
    if (doc.pictureInPictureElement === targetEl) {
      void doc.exitPictureInPicture?.().catch(() => undefined);
      return;
    }
    if (typeof pipEl.requestPictureInPicture !== 'function') return;
    const isSourceBridge = Boolean(
      bridgeActive && handoff?.element && targetEl === handoff.element
    );
    let onLeave: (() => void) | null = null;
    const cleanupSourceOsPip = () => {
      if (!isSourceBridge) return;
      osPipActiveOnSourceRef.current = false;
      coordinatorRef.current?.onOsPipSourceChange?.(targetEl, false);
      if (onLeave) {
        targetEl.removeEventListener('leavepictureinpicture', onLeave);
        onLeave = null;
      }
    };
    if (isSourceBridge) {
      osPipActiveOnSourceRef.current = true;
      coordinatorRef.current?.onOsPipSourceChange?.(targetEl, true);
      onLeave = () => {
        cleanupSourceOsPip();
      };
      targetEl.addEventListener('leavepictureinpicture', onLeave);
    }
    try {
      const req = pipEl.requestPictureInPicture();
      if (req && typeof (req as Promise<unknown>).catch === 'function') {
        void (req as Promise<unknown>).catch(() => {
          cleanupSourceOsPip();
          onToast?.('error', qp.osPipFailedToast);
        });
      }
    } catch {
      cleanupSourceOsPip();
      onToast?.('error', qp.osPipFailedToast);
    }
  };

  const handleCopyCurrentFrame = () => {
    const targetEl =
      bridgeActive && handoff?.element?.isConnected
        ? handoff.element
        : videoRef.current;
    if (!targetEl) {
      onToast?.('error', qp.copyFrameFailedToast);
      return;
    }
    void copyVideoFrameToClipboard(targetEl)
      .then(() => onToast?.('success', qp.copiedFrameToast))
      .catch(() => onToast?.('error', qp.copyFrameFailedToast));
  };

  toggleMuteActionRef.current = () => {
    if (bridgeActive) toggleBridgeMute();
    else toggleFallbackMute();
  };
  toggleFullscreenActionRef.current = () => {
    toggleFullscreen();
  };
  seekToActionRef.current = (targetSec: number) => {
    const clamped = Math.max(
      0,
      activeDuration > 0 ? Math.min(activeDuration, targetSec) : targetSec
    );
    if (bridgeActive && handoff?.element?.isConnected) {
      try {
        handoff.element.currentTime = clamped;
        setBridgeTime(clamped);
        if (handoff.element.paused) {
          userPausedRef.current = false;
          playingStateRef.current = true;
          setBridgePaused(false);
          notifyCoordinatorPlayRef.current();
          void handoff.element.play()?.catch?.(() => undefined);
        }
      } catch {
        // Ignore seek error
      }
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    try {
      el.currentTime = clamped;
      setFallbackTime(clamped);
      if (el.paused) {
        userPausedRef.current = false;
        playingStateRef.current = true;
        setFallbackPaused(false);
        notifyCoordinatorPlayRef.current();
        void el.play()?.catch?.(() => undefined);
      }
    } catch {
      // Ignore seek error
    }
  };
  seekByActionRef.current = (deltaSec: number) => {
    if (bridgeActive && handoff?.element?.isConnected) {
      const dur = Number.isFinite(handoff.element.duration)
        ? handoff.element.duration
        : activeDuration;
      const target = Math.max(
        0,
        Math.min(dur > 0 ? dur : Infinity, (handoff.element.currentTime || 0) + deltaSec)
      );
      try {
        handoff.element.currentTime = target;
        setBridgeTime(target);
      } catch {
        // Ignore seek error
      }
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) ? el.duration : activeDuration;
    const target = Math.max(
      0,
      Math.min(dur > 0 ? dur : Infinity, (el.currentTime || 0) + deltaSec)
    );
    try {
      el.currentTime = target;
      setFallbackTime(target);
    } catch {
      // Ignore seek error
    }
  };

  const speedLabel = formatSpeedPillLabel(effectivePlaybackRate);

  const pipDockPanel = showIsolatedDock && (
    <div
      className="kxc-qp-pip-dock"
      data-kxc-qp-pip-dock="true"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {item.type === 'video' && (
        <div
          className="kxc-qp-pip-scrubber-wrap"
          onMouseMove={(e) => {
            if (activeDuration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const ratio = Math.min(
              1,
              Math.max(0, (e.clientX - rect.left) / rect.width)
            );
            setScrubberHover({
              pct: ratio * 100,
              sec: ratio * activeDuration,
            });
          }}
          onMouseLeave={() => setScrubberHover(null)}
        >
          {scrubberHover && (
            <span
              className="kxc-qp-scrubber-tip"
              data-kxc-qp-scrubber-tip="true"
              style={{
                left: `${Math.min(96, Math.max(4, scrubberHover.pct))}%`,
              }}
            >
              {formatMediaClock(scrubberHover.sec)}
            </span>
          )}
          <input
            type="range"
            className="kxc-qp-pip-scrubber"
            data-kxc-qp-bridge-action="seek"
            aria-label="Seek video"
            min={0}
            max={activeDuration > 0 ? activeDuration : 1}
            step={0.05}
            value={activeDuration > 0 ? Math.min(activeTime, activeDuration) : 0}
            onChange={(e) => {
              const nextTime = Number.parseFloat(e.currentTarget.value);
              if (!Number.isFinite(nextTime)) return;
              if (bridgeActive && handoff?.element?.isConnected) {
                handoff.element.currentTime = nextTime;
                setBridgeTime(nextTime);
              } else if (videoRef.current) {
                try {
                  videoRef.current.currentTime = nextTime;
                } catch {
                  // Ignore seek range error
                }
                setFallbackTime(nextTime);
                if (handoff?.element && nextTime > 0) {
                  onSyncExternalTimeRef.current?.(handoff.element, nextTime);
                }
              }
            }}
          />
        </div>
      )}
      <div className="kxc-qp-pip-dock-row">
        <div className="kxc-qp-pip-dock-left">
          {item.type === 'video' ? (
            <>
              <button
                type="button"
                className="kxc-qp-pip-icon-btn"
                data-kxc-qp-bridge-action="play-pause"
                aria-label={activePaused ? 'Play' : 'Pause'}
                onClick={
                  bridgeActive ? toggleBridgePlayPause : toggleFallbackPlayPause
                }
              >
                {activePaused ? <Play size={13.5} /> : <Pause size={13.5} />}
              </button>
              <div className="kxc-qp-volume-wrap">
                <button
                  type="button"
                  className="kxc-qp-pip-icon-btn"
                  data-kxc-qp-bridge-action="mute"
                  aria-label={activeMuted ? 'Unmute' : 'Mute'}
                  onClick={bridgeActive ? toggleBridgeMute : toggleFallbackMute}
                >
                  {activeMuted ? (
                    <VolumeX size={13.5} />
                  ) : (
                    <Volume2 size={13.5} />
                  )}
                </button>
                <input
                  type="range"
                  className="kxc-qp-volume-slider"
                  data-kxc-qp-volume-slider="true"
                  aria-label={qp.volumeSliderAria}
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeMuted ? 0 : activeVolume}
                  onChange={(e) =>
                    handleSetVolume(Number.parseFloat(e.currentTarget.value))
                  }
                />
              </div>
              <span className="kxc-qp-bridge-time">
                {formatMediaClock(activeTime)}
                {activeDuration > 0
                  ? ` / ${formatMediaClock(activeDuration)}`
                  : ''}
              </span>
            </>
          ) : (
            <span className="kxc-qp-bridge-time">{qp.gifBadge}</span>
          )}
        </div>
        <div className="kxc-qp-pip-dock-right">
          {item.type === 'video' && onChangePlaybackRate && (
            <button
              type="button"
              className={`kxc-qp-pip-chip-btn kxc-qp-speed-btn${effectivePlaybackRate !== 1 ? ' active' : ''}`}
              data-kxc-qp-speed-btn="true"
              data-playback-rate={String(effectivePlaybackRate)}
              title={qp.playbackSpeedTitle(speedLabel)}
              aria-label={qp.playbackSpeedTitle(speedLabel)}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                cyclePlaybackRate();
              }}
            >
              <span>{speedLabel}</span>
            </button>
          )}
          <button
            type="button"
            className="kxc-qp-pip-icon-btn"
            data-kxc-qp-pip-action="copy-frame"
            title={qp.copyFrameTitle}
            aria-label={qp.copyFrameTitle}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleCopyCurrentFrame();
            }}
          >
            <Camera size={13.5} />
          </button>
          {canUseOsPip && (
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-pip-action="os-pip"
              title={qp.osPipTitle}
              aria-label={qp.osPipTitle}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleToggleOsPip();
              }}
            >
              <PictureInPicture2 size={13.5} />
            </button>
          )}
          {isStickyPip && !isFullscreen && videoCoordinator && (
            <button
              type="button"
              className="kxc-qp-pip-chip-btn"
              data-kxc-qp-pip-action="toggle-size"
              aria-pressed={pipLarge}
              title={pipLarge ? qp.pipShrinkSize : qp.pipExpandSize}
              aria-label={pipLarge ? qp.pipShrinkSize : qp.pipExpandSize}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                videoCoordinator.togglePipLarge();
              }}
            >
              {pipLarge ? <Minimize2 size={12.5} /> : <Columns2 size={12.5} />}
              <span>{pipLarge ? qp.pipShrinkShort : qp.pipExpandShort}</span>
            </button>
          )}
          <button
            type="button"
            className="kxc-qp-pip-icon-btn"
            data-kxc-qp-pip-action="fullscreen"
            title={isFullscreen ? qp.pipExitFullscreen : qp.pipFullscreen}
            aria-label={isFullscreen ? qp.pipExitFullscreen : qp.pipFullscreen}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleFullscreen();
            }}
          >
            {isFullscreen ? <Minimize size={13.5} /> : <Maximize size={13.5} />}
          </button>
          {isStickyPip && !isFullscreen && videoId && videoCoordinator && !pipLarge && (
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-pip-action="scroll-back"
              title={qp.pipScrollBack}
              aria-label={qp.pipScrollBack}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                videoCoordinator.scrollToVideoSlot(videoId);
              }}
            >
              <CornerUpLeft size={13.5} />
            </button>
          )}
          <button
            type="button"
            className="kxc-qp-pip-icon-btn"
            data-kxc-qp-pip-action="dismiss"
            title={isFullscreen ? qp.pipExitFullscreen : qp.pipDismiss}
            aria-label={isFullscreen ? qp.pipExitFullscreen : qp.pipDismiss}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isFullscreen) {
                exitVideoFullscreen();
              } else if (videoId && videoCoordinator) {
                videoCoordinator.dismissStickyVideo(videoId);
              }
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );

  const slotPlaceholderHeight = videoCoordinator?.stickySlotHeight || 240;
  const compactPlaceholder = Boolean(
    isStickyPip && pipLarge && videoCoordinator?.stickyCompactPlaceholder
  );

  return (
    <div className="kxc-qp-media-item" data-kxc-qp-media-kind={item.type}>
      <div
        ref={stageRef}
        className={`kxc-qp-media-stage video${isStickyPip ? ' sticky-pip-active' : ''}${compactPlaceholder ? ' compact-placeholder' : ''}`}
        style={
          isStickyPip && !compactPlaceholder
            ? {
                height: `${slotPlaceholderHeight}px`,
                minHeight: `${slotPlaceholderHeight}px`,
              }
            : undefined
        }
      >
        {isStickyPip && videoId && videoCoordinator && (
          <div
            className={`kxc-qp-pip-placeholder${compactPlaceholder ? ' compact' : ''}`}
            data-kxc-qp-pip-placeholder="true"
            data-placeholder-compact={compactPlaceholder ? 'true' : undefined}
          >
            <span>
              {compactPlaceholder
                ? `🎬 ${qp.theatrePlayingHere}`
                : `📺 ${qp.pipPlayingHere}`}
            </span>
            <button
              type="button"
              className="kxc-qp-pip-dock-link"
              onClick={() => videoCoordinator.dismissStickyVideo(videoId)}
            >
              {compactPlaceholder ? qp.theatreDockBack : qp.pipDismiss}
            </button>
          </div>
        )}
        {bridgeActive ? (
          <div
            ref={videoWrapRef}
            className={`kxc-qp-video-wrap${cinema ? ' cinema' : ''}${isStickyPip ? ' sticky-pip' : ''}${justDocked && !cinema ? ' dock-settle' : ''}`}
            data-kxc-qp-video-bridge="true"
            data-kxc-qp-cinema={String(cinema)}
            data-kxc-qp-pip={isStickyPip ? 'true' : undefined}
            data-pip-fullscreen={isFullscreen ? 'true' : undefined}
            data-pip-portrait={isStickyPip ? String(isPortraitVideo) : undefined}
            data-split-layout={
              isStickyPip && pipLarge ? videoCoordinator?.splitLayout : undefined
            }
            data-pip-resizing={
              isStickyPip && videoCoordinator?.pipResizing ? 'true' : undefined
            }
            data-pip-size={
              isStickyPip ? (pipLarge ? 'large' : 'standard') : undefined
            }
            onClick={(e) => {
              const t = e.target as HTMLElement | null;
              if (
                cinema &&
                (e.target === e.currentTarget ||
                  t?.classList?.contains('kxc-qp-video-screen'))
              ) {
                e.stopPropagation();
                armPointerReleaseShield(220, 40);
                setCinema(false);
              }
            }}
            onContextMenu={(e) => {
              if (!cinema && !isFullscreen) return;
              e.stopPropagation();
              const t = e.target as HTMLElement | null;
              if (t?.closest?.('a[href]')) return;
              if (
                t?.closest?.(
                  'button, [data-kxc-qp-pip-dock="true"], [data-kxc-qp-bridge-controls="true"]'
                )
              ) {
                e.preventDefault();
                return;
              }
              if (!closeOnRightClick || e.shiftKey) return;
              e.preventDefault();
              armPointerReleaseShield(280, 50);
              if (isFullscreen) {
                exitVideoFullscreen();
              } else {
                setCinema(false);
              }
            }}
          >
            <div className="kxc-qp-video-screen">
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
                  if (
                    item.type === 'video' &&
                    (isStickyPip || isFullscreen)
                  ) {
                    toggleFullscreen();
                  } else {
                    toggleCinema();
                  }
                }}
              />
              {item.type === 'animated_gif' && (
                <span className="kxc-qp-gif-badge">{qp.gifBadge}</span>
              )}
              {item.type === 'video' && !showIsolatedDock && (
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
                    {bridgeMuted ? (
                      <VolumeX size={14} />
                    ) : (
                      <Volume2 size={14} />
                    )}
                  </button>
                  {item.type === 'video' && onChangePlaybackRate && (
                    <button
                      type="button"
                      className={`kxc-qp-bridge-btn kxc-qp-speed-btn${effectivePlaybackRate !== 1 ? ' active' : ''}`}
                      data-kxc-qp-speed-btn="true"
                      data-playback-rate={String(effectivePlaybackRate)}
                      title={qp.playbackSpeedTitle(speedLabel)}
                      aria-label={qp.playbackSpeedTitle(speedLabel)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        cyclePlaybackRate();
                      }}
                    >
                      <span>{speedLabel}</span>
                    </button>
                  )}
                  {videoId && videoCoordinator && !cinema && (
                    <button
                      type="button"
                      className="kxc-qp-bridge-btn"
                      data-kxc-qp-video-theatre-btn="true"
                      title={qp.enterSplitTheatre}
                      aria-label={qp.enterSplitTheatre}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        videoCoordinator.enterVideoTheatre(videoId);
                      }}
                    >
                      <Columns2 size={13.5} />
                    </button>
                  )}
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
                  <button
                    type="button"
                    className="kxc-qp-bridge-btn"
                    data-kxc-qp-pip-action="fullscreen"
                    title={isFullscreen ? qp.pipExitFullscreen : qp.pipFullscreen}
                    aria-label={
                      isFullscreen ? qp.pipExitFullscreen : qp.pipFullscreen
                    }
                    onClick={toggleFullscreen}
                  >
                    <Maximize size={13.5} />
                  </button>
                </div>
              )}
            </div>
            {pipDockPanel}
          </div>
        ) : item.videoUrl ? (
          <div
            ref={videoWrapRef}
            className={`kxc-qp-video-wrap${cinema ? ' cinema' : ''}${isStickyPip ? ' sticky-pip' : ''}${justDocked && !cinema ? ' dock-settle' : ''}`}
            data-kxc-qp-cinema={String(cinema)}
            data-kxc-qp-pip={isStickyPip ? 'true' : undefined}
            data-pip-fullscreen={isFullscreen ? 'true' : undefined}
            data-pip-portrait={isStickyPip ? String(isPortraitVideo) : undefined}
            data-split-layout={
              isStickyPip && pipLarge ? videoCoordinator?.splitLayout : undefined
            }
            data-pip-resizing={
              isStickyPip && videoCoordinator?.pipResizing ? 'true' : undefined
            }
            data-pip-size={
              isStickyPip ? (pipLarge ? 'large' : 'standard') : undefined
            }
            onClick={(e) => {
              const t = e.target as HTMLElement | null;
              if (
                cinema &&
                (e.target === e.currentTarget ||
                  t?.classList?.contains('kxc-qp-video-screen'))
              ) {
                e.stopPropagation();
                armPointerReleaseShield(220, 40);
                setCinema(false);
              }
            }}
            onContextMenu={(e) => {
              if (!cinema && !isFullscreen) return;
              e.stopPropagation();
              const t = e.target as HTMLElement | null;
              if (t?.closest?.('a[href]')) return;
              if (
                t?.closest?.(
                  'button, [data-kxc-qp-pip-dock="true"], [data-kxc-qp-bridge-controls="true"]'
                )
              ) {
                e.preventDefault();
                return;
              }
              if (!closeOnRightClick || e.shiftKey) return;
              e.preventDefault();
              armPointerReleaseShield(280, 50);
              if (isFullscreen) {
                exitVideoFullscreen();
              } else {
                setCinema(false);
              }
            }}
          >
            <div className="kxc-qp-video-screen">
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
              ) : !showIsolatedDock ? (
                <div className="kxc-qp-video-top-actions">
                  {item.type === 'video' && onChangePlaybackRate && (
                    <button
                      type="button"
                      className={`kxc-qp-video-speed-btn${effectivePlaybackRate !== 1 ? ' active' : ''}`}
                      data-kxc-qp-speed-btn="true"
                      data-playback-rate={String(effectivePlaybackRate)}
                      title={qp.playbackSpeedTitle(speedLabel)}
                      aria-label={qp.playbackSpeedTitle(speedLabel)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        cyclePlaybackRate();
                      }}
                    >
                      {speedLabel}
                    </button>
                  )}
                  {videoId && videoCoordinator && (
                    <button
                      type="button"
                      className="kxc-qp-video-theatre-btn"
                      data-kxc-qp-video-theatre-btn="true"
                      title={qp.enterSplitTheatre}
                      aria-label={qp.enterSplitTheatre}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        videoCoordinator.enterVideoTheatre(videoId);
                      }}
                    >
                      <Columns2 size={13.5} />
                    </button>
                  )}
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
                </div>
              ) : null}
              <video
                ref={videoRef}
                key={item.videoUrl}
                src={item.videoUrl}
                poster={posterForFallback}
                controls={!showIsolatedDock && item.type === 'video'}
                autoPlay={effectiveAutoPlay}
                loop
                muted={fallbackMuted}
                playsInline
                preload={effectiveAutoPlay ? 'auto' : 'metadata'}
                className="kxc-qp-video"
                style={showIsolatedDock ? { cursor: 'pointer' } : undefined}
                onClick={(e) => {
                  if (item.type === 'animated_gif') {
                    e.stopPropagation();
                    toggleCinema();
                  } else if (showIsolatedDock) {
                    e.stopPropagation();
                    toggleFallbackPlayPause();
                  }
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (
                    item.type === 'video' &&
                    (isStickyPip || isFullscreen)
                  ) {
                    toggleFullscreen();
                  } else {
                    toggleCinema();
                  }
                }}
                onPlay={() => {
                  if (item.type !== 'video') return;
                  userPausedRef.current = false;
                  playingStateRef.current = true;
                  setFallbackPaused(false);
                  notifyCoordinatorPlayRef.current();
                }}
                onPause={(e) => {
                  if (item.type !== 'video') return;
                  if (!e.currentTarget.ended) {
                    playingStateRef.current = false;
                    setFallbackPaused(true);
                  }
                }}
                onVolumeChange={(e) => {
                  const el = e.currentTarget;
                  setFallbackMuted(el.muted || el.volume === 0);
                  if (Number.isFinite(el.volume) && el.volume > 0) {
                    setActiveVolume(el.volume);
                  }
                }}
                onDurationChange={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    setFallbackDuration(d);
                  }
                }}
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (el.videoWidth > 0 && el.videoHeight > 0) {
                    setMediaAspect(el.videoWidth / el.videoHeight);
                    setIsPortraitVideo(el.videoHeight > el.videoWidth * 1.08);
                  }
                  if (Number.isFinite(el.duration) && el.duration > 0) {
                    setFallbackDuration(el.duration);
                  }
                  if (item.type === 'video') {
                    try {
                      el.defaultPlaybackRate = effectivePlaybackRateRef.current;
                      el.playbackRate = effectivePlaybackRateRef.current;
                    } catch {
                      // Ignore playbackRate rejection
                    }
                  }
                  const startAt =
                    fallbackStartTimeRef.current ?? handoff?.initialTime ?? 0;
                  if (!appliedInitialSeekRef.current && startAt > 0.08) {
                    if (
                      !Number.isFinite(el.duration) ||
                      startAt < el.duration - 0.15
                    ) {
                      try {
                        el.currentTime = startAt;
                        setFallbackTime(startAt);
                      } catch {
                        // Ignore seek range error
                      }
                    }
                    appliedInitialSeekRef.current = true;
                  }
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  if (Number.isFinite(t)) {
                    setFallbackTime(t);
                  }
                  if (handoff?.element && Number.isFinite(t) && t > 0) {
                    onSyncExternalTimeRef.current?.(handoff.element, t);
                  }
                }}
              />
              {item.type === 'animated_gif' && (
                <span className="kxc-qp-gif-badge">{qp.gifBadge}</span>
              )}
            </div>
            {pipDockPanel}
          </div>
        ) : isStickyPip ? (
          <div
            ref={videoWrapRef}
            className={`kxc-qp-video-wrap${cinema ? ' cinema' : ''} sticky-pip`}
            data-kxc-qp-cinema={String(cinema)}
            data-kxc-qp-pip="true"
            data-pip-portrait={String(isPortraitVideo)}
            data-split-layout={
              pipLarge ? videoCoordinator?.splitLayout : undefined
            }
            data-pip-resizing={
              videoCoordinator?.pipResizing ? 'true' : undefined
            }
            data-pip-size={pipLarge ? 'large' : 'standard'}
          >
            <div className="kxc-qp-video-screen">
              {posterForFallback || item.url ? (
                <img
                  src={posterForFallback || item.url}
                  alt={item.alt || ''}
                  className="kxc-qp-video"
                />
              ) : null}
            </div>
            {pipDockPanel}
          </div>
        ) : item.url ? (
          <img
            src={item.url}
            alt={item.alt || ''}
            loading="lazy"
            className="kxc-qp-photo"
          />
        ) : null}
        {!isStickyPip && totalCount > 1 && (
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

export function MediaGallery({
  scopeKey,
  items,
  qp,
  autoPlayMedia = false,
  preferredVideoOrd,
  autoUnmuteVideoOrd,
  photoTheatreActive = false,
  photoCache,
  handoff,
  videoHandoffs,
  playbackRate = 1,
  onChangePlaybackRate,
  downloadPrefix,
  closeOnRightClick = true,
  videoCoordinator,
  onDownloadToast,
  onToast,
  onOpenLightbox,
  onOpenPhotoTheatre,
  onExitPhotoTheatre,
  onCinemaChange,
  onSyncExternalTime,
}: {
  scopeKey?: string;
  items: ExtractedMediaItem[];
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  autoPlayMedia?: boolean;
  preferredVideoOrd?: number;
  autoUnmuteVideoOrd?: number;
  photoTheatreActive?: boolean;
  photoCache?: QuickPeekPhotoCacheEntry[];
  handoff?: QuickPeekVideoHandoff;
  videoHandoffs?: QuickPeekVideoHandoff[];
  playbackRate?: QuickPeekPlaybackRate;
  onChangePlaybackRate?: (rate: QuickPeekPlaybackRate) => void;
  downloadPrefix?: string;
  closeOnRightClick?: boolean;
  videoCoordinator?: QuickPeekVideoCoordinator;
  onDownloadToast?: () => void;
  onToast?: (kind: 'success' | 'error', text: string) => void;
  onOpenLightbox?: (state: QuickPeekLightboxState) => void;
  onOpenPhotoTheatre?: (state: QuickPeekPhotoTheatreState) => void;
  onExitPhotoTheatre?: () => void;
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
    preferredVideoOrd !== undefined
      ? preferredVideoOrd
      : autoUnmuteVideoOrd !== undefined
        ? autoUnmuteVideoOrd
        : activePlayingVideoOrd >= 0
          ? activePlayingVideoOrd
          : 0;

  // Build ordered photo slides + cache matches for Lightbox / Split-Theatre filmstrip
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
  let renderedPhotoPlaceholder = false;

  return (
    <div
      className="kxc-qp-media kxc-qp-media-list"
      data-kxc-qp-media="true"
      data-media-count={String(items.length)}
    >
      {items.map((item, idx) => {
        if (item.type === 'photo') {
          const pe = photoEntries[renderPhotoCursor++]!;
          if (photoTheatreActive) {
            if (renderedPhotoPlaceholder) return null;
            renderedPhotoPlaceholder = true;
            return (
              <div
                key={`photo-theatre-placeholder-${scopeKey || idx}`}
                className="kxc-qp-media-stage video sticky-pip-active compact-placeholder"
              >
                <div
                  className="kxc-qp-pip-placeholder compact"
                  data-kxc-qp-photo-theatre-placeholder="true"
                >
                  <span>🖼️ {qp.photoTheatreViewingHere}</span>
                  {onExitPhotoTheatre && (
                    <button
                      type="button"
                      className="kxc-qp-pip-dock-link"
                      onClick={onExitPhotoTheatre}
                    >
                      {qp.theatreDockBack}
                    </button>
                  )}
                </div>
              </div>
            );
          }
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
              onOpenPhotoTheatre={
                onOpenPhotoTheatre && scopeKey
                  ? (liveSeedSrc) => {
                      const slides = basePhotoSlides.map((s, sIdx) =>
                        sIdx === pe.photoOrd
                          ? { ...s, seedSrc: liveSeedSrc }
                          : s
                      );
                      onOpenPhotoTheatre({
                        scopeKey,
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

        const itemVideoId = scopeKey
          ? `${scopeKey}:video:${curVideoOrd}`
          : undefined;

        return (
          <ExpandedVideoItem
            key={itemVideoId || `video-${curVideoOrd}`}
            videoId={itemVideoId}
            item={item}
            index={idx}
            totalCount={items.length}
            qp={qp}
            shouldAutoPlay={shouldAutoPlayItem}
            autoUnmuteOnOpen={
              autoUnmuteVideoOrd !== undefined &&
              curVideoOrd === autoUnmuteVideoOrd
            }
            handoff={matchedVideoHandoff}
            playbackRate={playbackRate}
            onChangePlaybackRate={onChangePlaybackRate}
            closeOnRightClick={closeOnRightClick}
            videoCoordinator={videoCoordinator}
            onCinemaChange={onCinemaChange}
            onSyncExternalTime={onSyncExternalTime}
            onToast={onToast}
          />
        );
      })}
    </div>
  );
}


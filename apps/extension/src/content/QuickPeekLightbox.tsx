import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  isSafeTwimgMediaUrl,
  type ExtractedMediaItem,
} from '@keepxclean/shared';
import type { useQuickPeekUiI18n } from '../i18n';
import { command } from '../services/client';

export interface LightboxPhotoSlide {
  item: ExtractedMediaItem;
  seedSrc: string;
  width?: number;
  height?: number;
}

export interface QuickPeekLightboxState {
  slides: LightboxPhotoSlide[];
  index: number;
  downloadPrefix?: string;
}

let activePointerShieldCleanup: (() => void) | null = null;

export function disarmPointerReleaseShield(): void {
  activePointerShieldCleanup?.();
}

/**
 * Absorbs trailing pointer/mouse/click/auxclick/touchend events after an overlay
 * closes synchronously during `contextmenu`, `dblclick`, or `auxclick`, preventing
 * finger-release events (on macOS trackpad / right-click / Ctrl+click) from bleeding
 * through onto X's underlying feed video player (which would toggle mute or navigate).
 */
export function armPointerReleaseShield(
  windowMs = 340,
  graceLockMs = 70
): void {
  if (typeof window === 'undefined') return;
  activePointerShieldCleanup?.();

  const nowMs = () =>
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const armedAt = nowMs();
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cleanup = () => {
    if (!active) return;
    active = false;
    if (activePointerShieldCleanup === cleanup) {
      activePointerShieldCleanup = null;
    }
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    window.removeEventListener('pointerdown', onPressStart, true);
    window.removeEventListener('mousedown', onPressStart, true);
    window.removeEventListener('touchstart', onPressStart, true);
    window.removeEventListener('pointerup', onReleaseOrClick, true);
    window.removeEventListener('mouseup', onReleaseOrClick, true);
    window.removeEventListener('click', onReleaseOrClick, true);
    window.removeEventListener('auxclick', onReleaseOrClick, true);
    window.removeEventListener('touchend', onReleaseOrClick, true);
  };

  const onPressStart = (e: Event) => {
    if (!active) return;
    if (graceLockMs > 0 && e.isTrusted && nowMs() - armedAt < graceLockMs) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      return;
    }
    cleanup();
  };

  const onReleaseOrClick = (e: Event) => {
    if (!active) return;
    // Allow synthetic programmatic `.click()` calls (`!isTrusted && detail === 0`) on unrelated UI
    if (
      !e.isTrusted &&
      e.type === 'click' &&
      (e as MouseEvent).button === 0 &&
      (e as MouseEvent).detail === 0
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  activePointerShieldCleanup = cleanup;
  window.addEventListener('pointerdown', onPressStart, true);
  window.addEventListener('mousedown', onPressStart, true);
  window.addEventListener('touchstart', onPressStart, true);
  window.addEventListener('pointerup', onReleaseOrClick, true);
  window.addEventListener('mouseup', onReleaseOrClick, true);
  window.addEventListener('click', onReleaseOrClick, true);
  window.addEventListener('auxclick', onReleaseOrClick, true);
  window.addEventListener('touchend', onReleaseOrClick, true);
  timer = setTimeout(cleanup, windowMs);
}

async function copyImageUrlToClipboard(urls: string[]): Promise<void> {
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

  // Convert JPEG/WebP to universally supported image/png for ClipboardItem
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

export function QuickPeekMediaLightbox({
  state,
  qp,
  closeOnRightClick,
  closeOnMidOrDblClick,
  onSelectIndex,
  onDownloadMedia,
  onClose,
  onToast,
}: {
  state: QuickPeekLightboxState;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  closeOnRightClick: boolean;
  closeOnMidOrDblClick: boolean;
  onSelectIndex: (nextIdx: number) => void;
  onDownloadMedia: (url: string, filename: string) => void;
  onClose: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const safeIdx =
    state.index >= 0 && state.index < state.slides.length ? state.index : 0;
  const activeSlide = state.slides[safeIdx];

  const stageRef = useRef<HTMLDivElement | null>(null);
  const suppressBackdropClickRef = useRef(false);
  const swipeCooldownRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  } | null>(null);

  const [displaySrc, setDisplaySrc] = useState(activeSlide?.seedSrc ?? '');
  const [naturalDims, setNaturalDims] = useState<{
    w: number;
    h: number;
  } | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [fitWidth, setFitWidth] = useState(false);
  const [dragging, setDragging] = useState(false);

  const slideKey = `${safeIdx}:${activeSlide?.seedSrc ?? ''}`;
  const prevSlideKeyRef = useRef(slideKey);
  if (prevSlideKeyRef.current !== slideKey) {
    prevSlideKeyRef.current = slideKey;
    setDisplaySrc(activeSlide?.seedSrc ?? '');
    setNaturalDims(null);
    setScale(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setFitWidth(false);
    setDragging(false);
  }

  // Silently upgrade seed image to lossless `?name=orig` (up to 4K) once decoded in RAM
  useEffect(() => {
    if (!activeSlide) return;
    const origUrl = activeSlide.item.origUrl || activeSlide.item.url;
    if (
      !origUrl ||
      origUrl === activeSlide.seedSrc ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }
    let cancelled = false;
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = origUrl;
    const commit = () => {
      if (cancelled) return;
      if (pre.naturalWidth > 0 && pre.naturalHeight > 0) {
        setNaturalDims({ w: pre.naturalWidth, h: pre.naturalHeight });
      }
      setDisplaySrc(origUrl);
    };
    if (typeof pre.decode === 'function') {
      pre.decode().then(commit).catch(() => undefined);
    } else {
      pre.onload = commit;
    }
    return () => {
      cancelled = true;
    };
  }, [activeSlide]);

  const effW = naturalDims?.w || activeSlide?.width || activeSlide?.item.width || 0;
  const effH =
    naturalDims?.h || activeSlide?.height || activeSlide?.item.height || 0;
  const isLongVerticalImage = Boolean(
    effW > 0 && effH / effW > 2.15 && rotation % 180 === 0
  );

  const resetTransform = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setFitWidth(false);
  };

  const applyZoomStep = (factor: number, clientX?: number, clientY?: number) => {
    setFitWidth(false);
    setScale((prevScale) => {
      const nextScale = Math.min(5, Math.max(1, prevScale * factor));
      if (nextScale <= 1.02) {
        setPan({ x: 0, y: 0 });
        return 1;
      }
      const rect = stageRef.current?.getBoundingClientRect();
      if (
        rect &&
        rect.width > 0 &&
        clientX !== undefined &&
        clientY !== undefined
      ) {
        const cx = clientX - (rect.left + rect.width / 2);
        const cy = clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / prevScale;
        setPan((prevPan) => ({
          x: cx - (cx - prevPan.x) * ratio,
          y: cy - (cy - prevPan.y) * ratio,
        }));
      }
      return Math.round(nextScale * 1000) / 1000;
    });
  };

  // Keyboard navigation inside Lightbox (← / → / + / - / 0)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft' && state.slides.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onSelectIndex((safeIdx - 1 + state.slides.length) % state.slides.length);
      } else if (e.key === 'ArrowRight' && state.slides.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onSelectIndex((safeIdx + 1) % state.slides.length);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        e.stopPropagation();
        applyZoomStep(1.3);
      } else if (e.key === '-') {
        e.preventDefault();
        e.stopPropagation();
        applyZoomStep(1 / 1.3);
      } else if (e.key === '0') {
        e.preventDefault();
        e.stopPropagation();
        resetTransform();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [safeIdx, state.slides.length, onSelectIndex]);

  // Non-passive wheel handler for cursor-centered zoom, long-image scrolling, and horizontal swipe
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const onWheel = (e: WheelEvent) => {
      e.stopPropagation();
      if (fitWidth && scale <= 1.01) {
        const canScroll = stageEl.scrollHeight > stageEl.clientHeight + 1;
        if (!canScroll) {
          e.preventDefault();
          return;
        }
        const atTop = stageEl.scrollTop <= 0 && e.deltaY < 0;
        const atBottom =
          stageEl.scrollTop + stageEl.clientHeight >=
            stageEl.scrollHeight - 1 && e.deltaY > 0;
        if (atTop || atBottom) {
          e.preventDefault();
        }
        return;
      }

      e.preventDefault();
      if (
        scale <= 1.01 &&
        state.slides.length > 1 &&
        Math.abs(e.deltaX) > 28 &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.6
      ) {
        const now = Date.now();
        if (now - swipeCooldownRef.current > 280) {
          swipeCooldownRef.current = now;
          const dir = e.deltaX > 0 ? 1 : -1;
          onSelectIndex(
            (safeIdx + dir + state.slides.length) % state.slides.length
          );
        }
        return;
      }

      if (e.deltaY !== 0) {
        const factor = Math.exp(-e.deltaY * 0.0022);
        applyZoomStep(factor, e.clientX, e.clientY);
      }
    };
    stageEl.addEventListener('wheel', onWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onWheel);
  }, [fitWidth, scale, safeIdx, state.slides.length, onSelectIndex]);

  if (!activeSlide) return null;

  const origUrl = activeSlide.item.origUrl || activeSlide.item.url;
  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      className="kxc-qp-lightbox"
      data-kxc-qp-lightbox="true"
      role="dialog"
      aria-modal="true"
      aria-label={qp.viewOrigImage}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (suppressBackdropClickRef.current) {
          suppressBackdropClickRef.current = false;
          return;
        }
        if (e.target === e.currentTarget || e.target === stageRef.current) {
          armPointerReleaseShield(220, 40);
          onClose();
        }
      }}
      onAuxClick={(e) => {
        e.stopPropagation();
        if (closeOnMidOrDblClick && e.button === 1) {
          const t = e.target as HTMLElement | null;
          if (!t?.closest?.('button, a')) {
            e.preventDefault();
            armPointerReleaseShield(280, 50);
            onClose();
          }
        }
      }}
      onContextMenu={(e) => {
        e.stopPropagation();
        const t = e.target as HTMLElement | null;
        if (t?.closest?.('a[href]')) return;
        if (t?.closest?.('button')) {
          e.preventDefault();
          return;
        }
        if (!closeOnRightClick || e.shiftKey) return;
        e.preventDefault();
        armPointerReleaseShield(340, 70);
        onClose();
      }}
    >
      {/* Top-Right Layered Close Pill (Returns to Quick Peek) */}
      <div className="kxc-qp-lb-topbar" onClick={(e) => e.stopPropagation()}>
        {state.slides.length > 1 && (
          <span className="kxc-qp-lb-counter">
            {qp.mediaCounter(safeIdx + 1, state.slides.length)}
          </span>
        )}
        <button
          type="button"
          className="kxc-qp-lb-close"
          data-kxc-qp-lb-action="close"
          title={qp.lightboxClose}
          aria-label={qp.lightboxClose}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      {/* Previous / Next Side Arrows for Multi-Image Sets */}
      {state.slides.length > 1 && (
        <>
          <button
            type="button"
            className="kxc-qp-lb-nav prev"
            data-kxc-qp-lb-action="prev"
            aria-label="Previous image"
            onClick={(e) => {
              e.stopPropagation();
              onSelectIndex(
                (safeIdx - 1 + state.slides.length) % state.slides.length
              );
            }}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="kxc-qp-lb-nav next"
            data-kxc-qp-lb-action="next"
            aria-label="Next image"
            onClick={(e) => {
              e.stopPropagation();
              onSelectIndex((safeIdx + 1) % state.slides.length);
            }}
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      {/* Main Zoom / Pan / Long-Image Viewport Stage */}
      <div
        ref={stageRef}
        className={`kxc-qp-lb-stage${fitWidth ? ' fit-width' : ''}`}
        data-kxc-qp-lb-stage="true"
      >
        <img
          src={displaySrc}
          alt={activeSlide.item.alt || ''}
          draggable={false}
          data-kxc-qp-lb-img="true"
          data-scale={String(scale)}
          data-rotation={String(rotation)}
          className={`kxc-qp-lb-img${fitWidth ? ' fit-width' : ''}${scale > 1 ? ' zoomed' : ''}${dragging ? ' dragging' : ''}`}
          style={
            fitWidth && scale <= 1.01
              ? rotation !== 0
                ? { transform: `rotate(${rotation}deg)` }
                : undefined
              : {
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale}) rotate(${rotation}deg)`,
                }
          }
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressBackdropClickRef.current) {
              suppressBackdropClickRef.current = false;
            }
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (scale > 1.05 || fitWidth) {
              resetTransform();
            } else {
              applyZoomStep(2.25, e.clientX, e.clientY);
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || scale <= 1.01) return;
            e.preventDefault();
            e.stopPropagation();
            dragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              originPanX: pan.x,
              originPanY: pan.y,
              moved: false,
            };
            setDragging(true);
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              // Ignore synthetic pointer events in tests
            }
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d || d.pointerId !== e.pointerId) return;
            const dx = e.clientX - d.startX;
            const dy = e.clientY - d.startY;
            if (!d.moved && Math.hypot(dx, dy) > 4) {
              d.moved = true;
            }
            setPan({
              x: d.originPanX + dx,
              y: d.originPanY + dy,
            });
          }}
          onPointerUp={(e) => {
            const d = dragRef.current;
            if (!d || d.pointerId !== e.pointerId) return;
            if (d.moved) {
              suppressBackdropClickRef.current = true;
            }
            dragRef.current = null;
            setDragging(false);
            try {
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            } catch {
              // Ignore synthetic pointer events in tests
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setDragging(false);
          }}
        />
      </div>

      {/* Bottom Floating Capsule Dock + Multi-Image Filmstrip */}
      <div
        className="kxc-qp-lb-dock"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {state.slides.length > 1 && (
          <div
            className="kxc-qp-lb-filmstrip"
            data-kxc-qp-lb-filmstrip="true"
          >
            {state.slides.map((sl, idx) => (
              <button
                key={`thumb-${idx}-${sl.item.url}`}
                type="button"
                className="kxc-qp-lb-thumb"
                data-kxc-qp-lb-thumb={String(idx)}
                data-active={String(idx === safeIdx)}
                aria-label={qp.mediaCounter(idx + 1, state.slides.length)}
                onClick={() => onSelectIndex(idx)}
              >
                <img src={sl.seedSrc} alt="" />
              </button>
            ))}
          </div>
        )}

        <div className="kxc-qp-lb-toolbar" role="toolbar">
          <button
            type="button"
            className="kxc-qp-lb-btn icon"
            data-kxc-qp-lb-action="zoom-out"
            title={qp.lightboxZoomOut}
            aria-label={qp.lightboxZoomOut}
            disabled={scale <= 1.01}
            onClick={() => applyZoomStep(1 / 1.3)}
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            className="kxc-qp-lb-btn zoom-readout"
            data-kxc-qp-lb-action="reset-zoom"
            title={qp.lightboxResetZoom}
            onClick={resetTransform}
          >
            {fitWidth ? '100% W' : `${zoomPercent}%`}
          </button>
          <button
            type="button"
            className="kxc-qp-lb-btn icon"
            data-kxc-qp-lb-action="zoom-in"
            title={qp.lightboxZoomIn}
            aria-label={qp.lightboxZoomIn}
            disabled={scale >= 4.99}
            onClick={() => applyZoomStep(1.3)}
          >
            <ZoomIn size={15} />
          </button>

          {isLongVerticalImage && (
            <button
              type="button"
              className="kxc-qp-lb-btn"
              data-kxc-qp-lb-action="fit-width"
              aria-pressed={fitWidth}
              onClick={() => {
                setScale(1);
                setPan({ x: 0, y: 0 });
                setFitWidth((v) => !v);
              }}
            >
              <Columns size={14} />
              <span>{qp.lightboxFitWidth}</span>
            </button>
          )}

          {(scale > 1.01 || rotation !== 0) && !isLongVerticalImage && (
            <button
              type="button"
              className="kxc-qp-lb-btn icon"
              title={qp.lightboxResetZoom}
              aria-label={qp.lightboxResetZoom}
              onClick={() => {
                resetTransform();
                setRotation(0);
              }}
            >
              <Maximize2 size={14} />
            </button>
          )}

          <span className="kxc-qp-lb-sep" aria-hidden="true" />

          <button
            type="button"
            className="kxc-qp-lb-btn icon"
            data-kxc-qp-lb-action="rotate"
            title={qp.lightboxRotate}
            aria-label={qp.lightboxRotate}
            onClick={() => setRotation((r) => (r + 90) % 360)}
          >
            <RotateCw size={14.5} />
          </button>

          <button
            type="button"
            className="kxc-qp-lb-btn"
            data-kxc-qp-lb-action="copy-image"
            onClick={() => {
              void copyImageUrlToClipboard([origUrl, displaySrc])
                .then(() => onToast('success', qp.copiedImageToast))
                .catch(() => onToast('error', qp.copyImageFailedToast));
            }}
          >
            <Copy size={13.5} />
            <span>{qp.lightboxCopyImage}</span>
          </button>

          <button
            type="button"
            className="kxc-qp-lb-btn"
            data-kxc-qp-lb-action="save-image"
            onClick={() => {
              onToast('success', qp.downloadingToast);
              const prefix = state.downloadPrefix || 'x-photo';
              const suffix = state.slides.length > 1 ? `-${safeIdx + 1}` : '';
              onDownloadMedia(origUrl, `${prefix}${suffix}.jpg`);
            }}
          >
            <Download size={13.5} />
            <span>{qp.downloadImage}</span>
          </button>

          <button
            type="button"
            className="kxc-qp-lb-btn icon"
            data-kxc-qp-lb-action="open-orig-tab"
            title={qp.viewOrigImage}
            aria-label={qp.viewOrigImage}
            onClick={() => {
              void command({ type: 'tabs.openBackground', url: origUrl }).catch(
                () => {
                  window.open(origUrl, '_blank', 'noopener,noreferrer');
                }
              );
            }}
          >
            <ExternalLink size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

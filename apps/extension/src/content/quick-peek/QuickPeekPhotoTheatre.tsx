import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Maximize,
  Minimize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { useQuickPeekUiI18n } from '../../i18n';
import {
  armPointerReleaseShield,
  type QuickPeekLightboxState,
} from '../QuickPeekLightbox';
import type { QuickPeekPhotoTheatreState } from './types';
import {
  copyImageUrlsToClipboard,
  hasNonEmptyTextSelection,
  triggerMediaDownload,
} from './utils';

export function QuickPeekPhotoTheatre({
  state,
  qp,
  splitLayout,
  pipResizing,
  closeOnRightClick,
  onSelectIndex,
  onReportAspect,
  onOpenFullscreenLightbox,
  onShrink,
  onCloseWindow,
  onToast,
}: {
  state: QuickPeekPhotoTheatreState;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  splitLayout: 'side' | 'stacked';
  pipResizing: boolean;
  closeOnRightClick: boolean;
  onSelectIndex: (nextIdx: number) => void;
  onReportAspect: (aspect: number | undefined) => void;
  onOpenFullscreenLightbox: (lb: QuickPeekLightboxState) => void;
  onShrink: () => void;
  onCloseWindow: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const safeIdx =
    state.index >= 0 && state.index < state.slides.length ? state.index : 0;
  const activeSlide = state.slides[safeIdx];
  const total = state.slides.length;

  const [displaySrc, setDisplaySrc] = useState(activeSlide?.seedSrc ?? '');
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const panRef = useRef(pan);
  panRef.current = pan;
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const slideKey = `${state.scopeKey}:${safeIdx}:${activeSlide?.item.origUrl || activeSlide?.item.url || ''}`;
  const prevSlideKeyRef = useRef(slideKey);
  if (prevSlideKeyRef.current !== slideKey) {
    prevSlideKeyRef.current = slideKey;
    dragRef.current = null;
    setDisplaySrc(activeSlide?.seedSrc ?? activeSlide?.item.url ?? '');
    setScale(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setDragging(false);
  }

  // Report initial aspect ratio from metadata if available
  const onReportAspectRef = useRef(onReportAspect);
  onReportAspectRef.current = onReportAspect;
  useEffect(() => {
    if (activeSlide?.width && activeSlide?.height && activeSlide.height > 0) {
      onReportAspectRef.current(activeSlide.width / activeSlide.height);
    }
  }, [activeSlide?.width, activeSlide?.height, slideKey]);

  // Progressive 4K orig upgrade without flicker
  useEffect(() => {
    const origUrl = activeSlide?.item.origUrl || activeSlide?.item.url;
    if (
      !origUrl ||
      origUrl === activeSlide?.seedSrc ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }
    let cancelled = false;
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = origUrl;
    const commit = () => {
      if (!cancelled) {
        setDisplaySrc(origUrl);
        if (pre.naturalWidth > 0 && pre.naturalHeight > 0) {
          onReportAspectRef.current(pre.naturalWidth / pre.naturalHeight);
        }
      }
    };
    if (typeof pre.decode === 'function') {
      pre.decode().then(commit).catch(() => undefined);
    } else {
      pre.onload = commit;
    }
    return () => {
      cancelled = true;
    };
  }, [activeSlide?.item.origUrl, activeSlide?.item.url, activeSlide?.seedSrc]);

  const clampPanForScale = (
    rawX: number,
    rawY: number,
    forScale: number
  ): { x: number; y: number } => {
    if (forScale <= 1.01) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const maxPanX =
      rect && rect.width > 0
        ? Math.max(120, Math.round(rect.width * (forScale - 1) * 0.65))
        : 480;
    const maxPanY =
      rect && rect.height > 0
        ? Math.max(120, Math.round(rect.height * (forScale - 1) * 0.65))
        : 480;
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, rawX)),
      y: Math.max(-maxPanY, Math.min(maxPanY, rawY)),
    };
  };

  // Wheel zoom (1x -> 4x) over photo stage without leaking scroll to background timeline
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const onWheel = (e: WheelEvent) => {
      const altCaption = (e.target as HTMLElement | null)?.closest?.(
        '.kxc-qp-theatre-alt-caption'
      ) as HTMLElement | null;
      if (altCaption && altCaption.scrollHeight > altCaption.clientHeight + 1) {
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const curScale = scaleRef.current;
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      const nextScale = Math.min(4, Math.max(1, curScale * factor));
      if (nextScale <= 1.02) {
        setScale(1);
        setPan({ x: 0, y: 0 });
        return;
      }
      const rounded = Number(nextScale.toFixed(3));
      setScale(rounded);
      setPan((prev) => clampPanForScale(prev.x, prev.y, rounded));
    };
    stageEl.addEventListener('wheel', onWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onWheel);
  }, []);

  if (!activeSlide) return null;

  const origTarget = activeSlide.item.origUrl || activeSlide.item.url;
  const resetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };
  const stepZoom = (delta: number) => {
    const next = Math.min(4, Math.max(1, Number((scale + delta).toFixed(2))));
    setScale(next);
    if (next <= 1.01) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPanForScale(prev.x, prev.y, next));
    }
  };
  const goPrev = () => {
    if (total <= 1) return;
    onSelectIndex((safeIdx - 1 + total) % total);
  };
  const goNext = () => {
    if (total <= 1) return;
    onSelectIndex((safeIdx + 1) % total);
  };

  return (
    <div
      className="kxc-qp-photo-theatre"
      data-kxc-qp-photo-theatre-stage="true"
      data-split-layout={splitLayout}
      data-pip-resizing={pipResizing ? 'true' : undefined}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.stopPropagation();
        const t = e.target as HTMLElement | null;
        if (t?.closest?.('button, [data-kxc-qp-pip-dock="true"]')) {
          e.preventDefault();
          return;
        }
        if (hasNonEmptyTextSelection(e.currentTarget)) {
          return;
        }
        if (!closeOnRightClick || e.shiftKey) return;
        e.preventDefault();
        armPointerReleaseShield(340, 70);
        onCloseWindow();
      }}
    >
      <div
        ref={stageRef}
        className={`kxc-qp-photo-theatre-screen${scale > 1 ? ' zoomed' : ''}${dragging ? ' dragging' : ''}`}
        onDoubleClick={(e) => {
          if (
            (e.target as HTMLElement | null)?.closest?.(
              '.kxc-qp-theatre-alt-caption, button'
            )
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (scale > 1.05) {
            setScale(1);
            setPan({ x: 0, y: 0 });
          } else {
            setScale(2.2);
          }
        }}
        onPointerDown={(e) => {
          if (
            e.button !== 0 ||
            scale <= 1 ||
            (e.target as HTMLElement | null)?.closest?.(
              '.kxc-qp-theatre-alt-caption, button'
            )
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originPanX: panRef.current.x,
            originPanY: panRef.current.y,
          };
          setDragging(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore pointer capture errors
          }
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          setPan(
            clampPanForScale(
              d.originPanX + (e.clientX - d.startX),
              d.originPanY + (e.clientY - d.startY),
              scaleRef.current
            )
          );
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.pointerId === e.pointerId) {
            dragRef.current = null;
            setDragging(false);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragging(false);
        }}
      >
        {total > 1 && (
          <>
            <button
              type="button"
              className="kxc-qp-theatre-nav prev"
              data-kxc-qp-photo-nav="prev"
              aria-label={qp.navPrevPost}
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="kxc-qp-theatre-nav next"
              data-kxc-qp-photo-nav="next"
              aria-label={qp.navNextPost}
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
        <img
          src={displaySrc}
          alt={activeSlide.item.alt || ''}
          draggable={false}
          className="kxc-qp-photo-theatre-img"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale}) rotate(${rotation}deg)`,
          }}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              onReportAspectRef.current(img.naturalWidth / img.naturalHeight);
            }
          }}
        />
        {activeSlide.item.alt && (
          <div className="kxc-qp-theatre-alt-caption">
            ALT · {activeSlide.item.alt}
          </div>
        )}
        {total > 1 && (
          <div className="kxc-qp-theatre-dots" role="tablist">
            {state.slides.map((s, idx) => (
              <button
                key={`${s.item.url}-${idx}`}
                type="button"
                role="tab"
                aria-selected={idx === safeIdx}
                className={`kxc-qp-theatre-dot${idx === safeIdx ? ' active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIndex(idx);
                }}
              />
            ))}
          </div>
        )}
      </div>

      <div
        className="kxc-qp-pip-dock"
        data-kxc-qp-pip-dock="true"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="kxc-qp-pip-dock-row">
          <div className="kxc-qp-pip-dock-left">
            {total > 1 && (
              <span className="kxc-qp-bridge-time">
                {qp.mediaCounter(safeIdx + 1, total)}
              </span>
            )}
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="zoom-out"
              title={qp.lightboxZoomOut}
              aria-label={qp.lightboxZoomOut}
              disabled={scale <= 1}
              onClick={() => stepZoom(-0.5)}
            >
              <ZoomOut size={13.5} />
            </button>
            <button
              type="button"
              className="kxc-qp-pip-chip-btn"
              data-kxc-qp-photo-action="zoom-reset"
              title={qp.lightboxResetZoom}
              onClick={resetView}
            >
              <span>{Math.round(scale * 100)}%</span>
            </button>
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="zoom-in"
              title={qp.lightboxZoomIn}
              aria-label={qp.lightboxZoomIn}
              disabled={scale >= 4}
              onClick={() => stepZoom(0.5)}
            >
              <ZoomIn size={13.5} />
            </button>
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="rotate"
              title={qp.lightboxRotate}
              aria-label={qp.lightboxRotate}
              onClick={() => setRotation((r) => (r + 90) % 360)}
            >
              <RotateCw size={13.5} />
            </button>
          </div>
          <div className="kxc-qp-pip-dock-right">
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="copy"
              title={qp.lightboxCopyImage}
              aria-label={qp.lightboxCopyImage}
              onClick={() => {
                void copyImageUrlsToClipboard([origTarget, displaySrc])
                  .then(() => onToast('success', qp.copiedImageToast))
                  .catch(() => onToast('error', qp.copyImageFailedToast));
              }}
            >
              <Copy size={13.5} />
            </button>
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="download"
              title={qp.downloadImage}
              aria-label={qp.downloadImage}
              onClick={() => {
                onToast('success', qp.downloadingToast);
                const suffix = total > 1 ? `-${safeIdx + 1}` : '';
                void triggerMediaDownload(
                  origTarget,
                  `${state.downloadPrefix || 'x-photo'}${suffix}.jpg`
                );
              }}
            >
              <Download size={13.5} />
            </button>
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="fullscreen"
              title={qp.pipFullscreen}
              aria-label={qp.pipFullscreen}
              onClick={() =>
                onOpenFullscreenLightbox({
                  slides: state.slides,
                  index: safeIdx,
                  downloadPrefix: state.downloadPrefix,
                })
              }
            >
              <Maximize size={13.5} />
            </button>
            <button
              type="button"
              className="kxc-qp-pip-chip-btn"
              data-kxc-qp-photo-action="shrink"
              title={qp.pipShrinkSize}
              aria-label={qp.pipShrinkSize}
              onClick={onShrink}
            >
              <Minimize2 size={12.5} />
              <span>{qp.pipShrinkShort}</span>
            </button>
            <button
              type="button"
              className="kxc-qp-pip-icon-btn"
              data-kxc-qp-photo-action="close"
              title={qp.closeWindow}
              aria-label={qp.closeWindow}
              onClick={onCloseWindow}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

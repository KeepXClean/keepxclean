import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { C, Logo } from '../../brand';
import { CLAMP, easeInOutCubic, pop, ramp } from '../../timing';
import type { DemoCopy } from './i18n';
import { XFeedReplica } from './XFeedReplica';

export const V010_DEMO_DURATION = 1170; // 39.0s @ 30fps

// Chrome window dimensions inside 1920x1080 Screen Studio canvas
const BX = 40;
const BY = 28;
const BW = 1840;
const BH = 984;
const CHROME_H = 44;

const STAGE_TOP = CHROME_H + 22; // 66
const STAGE_H = 890; // ends at 956 inside 984 browser

const CircleAvatar: React.FC<{ bg: string; label: string; size?: number }> = ({ bg, label, size = 38 }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: 999,
      background: bg,
      color: '#ffffff',
      fontSize: Math.round(size * 0.42),
      fontWeight: 800,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}
  >
    {label}
  </div>
);

/** Crisp macOS-style cursor rendered INSIDE the camera container so zoom never drifts alignment. */
const DemoCursor: React.FC<{
  x: number;
  y: number;
  opacity: number;
  clickAt: number[];
  rightClickAt: number[];
  dragging?: boolean;
  label?: string;
}> = ({ x, y, opacity, clickAt, rightClickAt, dragging, label }) => {
  const frame = useCurrentFrame();
  if (opacity <= 0.01) return null;

  let press = 0;
  let rippleAge = -1;
  let rippleIsRight = false;

  for (const t of clickAt) {
    const a = frame - t;
    if (a >= 0 && a < 18) {
      rippleAge = a;
      rippleIsRight = false;
      press = Math.max(press, interpolate(a, [0, 2, 7], [1, 1, 0], CLAMP));
    }
  }
  for (const t of rightClickAt) {
    const a = frame - t;
    if (a >= 0 && a < 24) {
      rippleAge = a;
      rippleIsRight = true;
      press = Math.max(press, interpolate(a, [0, 3, 9], [1, 1, 0], CLAMP));
    }
  }

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        pointerEvents: 'none',
        opacity,
        zIndex: 120,
      }}
    >
      {rippleAge >= 0 ? (
        <div
          style={{
            position: 'absolute',
            left: -26,
            top: -26,
            width: 52,
            height: 52,
            borderRadius: 99,
            border: `3px solid ${rippleIsRight ? '#13865f' : '#2563eb'}`,
            background: rippleIsRight ? 'rgba(19, 134, 95, 0.18)' : 'rgba(37, 99, 235, 0.14)',
            transform: `scale(${0.28 + (rippleAge / 18) * 1.15})`,
            opacity: interpolate(rippleAge, [0, 18], [0.95, 0], CLAMP),
          }}
        />
      ) : null}

      {dragging ? (
        // Horizontal col-resize cursor when grabbing the center divider
        <div
          style={{
            position: 'absolute',
            left: -17,
            top: -17,
            width: 34,
            height: 34,
            borderRadius: 99,
            background: '#111916',
            border: '2px solid #ffffff',
            color: '#ffffff',
            fontSize: 16,
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 16px rgba(0,0,0,0.34)',
          }}
        >
          ↔
        </div>
      ) : (
        <svg
          width="30"
          height="34"
          viewBox="0 0 28 32"
          style={{
            transform: `translate(-3px, -2px) scale(${1 - 0.14 * press})`,
            filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.34))',
          }}
        >
          <path
            d="M3 2 L3 25 L9.5 19.2 L14.2 28.8 L18.2 26.8 L13.5 17.5 L22 17.5 Z"
            fill="#111916"
            stroke="#ffffff"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {label ? (
        <div
          style={{
            position: 'absolute',
            left: 24,
            top: -4,
            background: 'rgba(17, 25, 22, 0.92)',
            border: '1px solid rgba(255,255,255,0.18)',
            color: '#ffffff',
            fontSize: 13.5,
            fontWeight: 700,
            padding: '5px 11px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            boxShadow: '0 8px 20px rgba(0,0,0,0.28)',
          }}
        >
          {label}
        </div>
      ) : null}
    </div>
  );
};

/** Subtle macOS-style floating keycap pill shown briefly when pressing J or ->. */
const FloatingKeycap: React.FC<{ keyText: string; desc: string; age: number }> = ({ keyText, desc, age }) => {
  if (age < 0 || age > 38) return null;
  const p = pop(age, 0, { damping: 14, stiffness: 300 });
  const op = interpolate(age, [0, 4, 28, 38], [0, 1, 1, 0], CLAMP);
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: 86,
        transform: `translate(-50%, ${(1 - p) * -10}px) scale(${0.92 + 0.08 * p})`,
        opacity: op,
        background: 'rgba(15, 23, 19, 0.9)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
        backdropFilter: 'blur(10px)',
        borderRadius: 14,
        padding: '8px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: '0 16px 36px rgba(0,0,0,0.34)',
        zIndex: 95,
      }}
    >
      <span
        style={{
          minWidth: 32,
          height: 30,
          padding: '0 9px',
          borderRadius: 8,
          background: '#ffffff',
          color: '#111916',
          fontSize: 16,
          fontWeight: 900,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 2px 0 #cbd5e1',
        }}
      >
        {keyText}
      </span>
      <span style={{ color: '#f1f5f9', fontSize: 15.5, fontWeight: 650, whiteSpace: 'nowrap' }}>{desc}</span>
    </div>
  );
};

/**
 * Authentic 1:1 Screen-Studio-style KeepXClean v0.10.0 Quick Peek product demo.
 * Starts on Frame 0 directly on x.com/home with zero commercial hype intro.
 */
export const V010DemoScene: React.FC<{ copy: DemoCopy }> = ({ copy }) => {
  const frame = useCurrentFrame();

  // Exact action frame constants (locked 1:1 to scripts/make-demo-audio-v010.mjs!)
  const SCROLL_START = 10;
  const SCROLL_END = 48;
  const OPEN_AT = 86; // Right-click video on x.com/home -> Split-Theatre opens
  const REPLY_SCROLL_START = 176;
  const REPLY_SCROLL_PEAK = 216;
  const REPLY_SCROLL_END = 248;
  const DRAG_GRAB = 296;
  const DRAG_PEAK = 346;
  const DRAG_END = 384;
  const JUMP_TS_AT = 436; // Click 01:23 in reply -> video cuts to sunset skyline!
  const FILTER_TOP_AT = 556;
  const FILTER_OP_AT = 592;
  const FILTER_ALL_AT = 624;
  const LOAD_MORE_AT = 650;
  const LIKE_AT = 678;
  const BLOCK_AT = 706;
  const STEP_PHOTO_AT = 736; // Press J -> Kyoto 2-photo Split-Theatre
  const ZOOM_START = 786;
  const ZOOM_END = 836;
  const SLIDE2_AT = 854; // Press -> -> Kyoto moss garden 2/2
  const STEP_TEXT_AT = 918; // Press J -> Text-only post centered
  const STEP_GIF_AT = 966; // Press J -> Auto-resume rainy café GIF Split-Theatre
  const CLOSE_AT = 1030; // Right-click -> 1-step close back to x.com/home (0px lost)
  const END_CARD_AT = 1094; // Clean frosted signature card for final 2.5s

  // 1. Background X timeline scroll (scrolls once at beginning, NEVER moves while Quick Peek is open!)
  const feedScrollY =
    frame < SCROLL_START
      ? 24
      : frame < SCROLL_END
        ? 24 + 104 * easeInOutCubic(interpolate(frame, [SCROLL_START, SCROLL_END], [0, 1], CLAMP))
        : 128;

  // 2. Modal & Split-Theatre transitions
  const openP = frame >= OPEN_AT ? pop(frame, OPEN_AT, { damping: 16, stiffness: 250 }) : 0;
  const closeP = frame >= CLOSE_AT ? pop(frame, CLOSE_AT, { damping: 16, stiffness: 270 }) : 0;
  const modalVisible = openP * (1 - closeP);

  const mode: 'video' | 'photo' | 'text' | 'gif' =
    frame < STEP_PHOTO_AT
      ? 'video'
      : frame < STEP_TEXT_AT
        ? 'photo'
        : frame < STEP_GIF_AT
          ? 'text'
          : 'gif';

  const textDropP = frame >= STEP_TEXT_AT ? pop(frame, STEP_TEXT_AT, { damping: 16, stiffness: 240 }) : 0;
  const gifResumeP = frame >= STEP_GIF_AT ? pop(frame, STEP_GIF_AT, { damping: 16, stiffness: 250 }) : 0;
  const splitActiveP =
    frame < OPEN_AT
      ? 0
      : frame < STEP_TEXT_AT
        ? openP
        : frame < STEP_GIF_AT
          ? 1 - textDropP
          : gifResumeP;

  // 3. Draggable split divider width (left theatre stage)
  let leftW = 1010;
  if (frame >= DRAG_GRAB && frame < DRAG_PEAK) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_GRAB, DRAG_PEAK], [0, 1], CLAMP));
    leftW = 1010 + 138 * t;
  } else if (frame >= DRAG_PEAK && frame < DRAG_END) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_PEAK, DRAG_END], [0, 1], CLAMP));
    leftW = 1148 - 94 * t;
  } else if (frame >= DRAG_END) {
    leftW = 1054;
  }
  const isHoverDivider = frame >= DRAG_GRAB - 14 && frame <= DRAG_END + 6;
  const isDraggingDivider = frame >= DRAG_GRAB && frame <= DRAG_END;

  const rightSplitLeft = 26 + leftW + 18;
  const rightSplitW = BW - 26 - rightSplitLeft;

  const panelLeft = interpolate(splitActiveP, [0, 1], [540, rightSplitLeft], CLAMP);
  const panelWidth = interpolate(splitActiveP, [0, 1], [760, rightSplitW], CLAMP);

  // 4. Right replies subtle scroll while watching video (demonstrates independent scrolling!)
  let replyScrollY = 0;
  if (frame >= REPLY_SCROLL_START && frame < REPLY_SCROLL_PEAK) {
    replyScrollY = 48 * easeInOutCubic(interpolate(frame, [REPLY_SCROLL_START, REPLY_SCROLL_PEAK], [0, 1], CLAMP));
  } else if (frame >= REPLY_SCROLL_PEAK && frame < REPLY_SCROLL_END) {
    replyScrollY = 48 * (1 - easeInOutCubic(interpolate(frame, [REPLY_SCROLL_PEAK, REPLY_SCROLL_END], [0, 1], CLAMP)));
  }

  // 5. Video clock + chapter cut at 01:23
  const jumped0123 = frame >= JUMP_TS_AT;
  const videoClockSec = !jumped0123 ? 6 + frame / 30 : 83 + (frame - JUMP_TS_AT) / 30;
  const vMm = Math.floor(videoClockSec / 60);
  const vSs = String(Math.floor(videoClockSec) % 60).padStart(2, '0');
  const videoClockStr = `${vMm}:${vSs}`;
  const videoProgressPct = Math.min(96, (videoClockSec / 145) * 100);
  const jumpBadgeOp =
    frame >= JUMP_TS_AT && frame < JUMP_TS_AT + 36
      ? interpolate(frame, [JUMP_TS_AT, JUMP_TS_AT + 4, JUMP_TS_AT + 24, JUMP_TS_AT + 36], [0, 1, 1, 0], CLAMP)
      : 0;
  const unmuteToastOp =
    frame >= OPEN_AT + 4 && frame < OPEN_AT + 78
      ? interpolate(frame, [OPEN_AT + 4, OPEN_AT + 12, OPEN_AT + 62, OPEN_AT + 78], [0, 1, 1, 0], CLAMP)
      : 0;

  // 6. Photo zoom & slide state (smooth wheel zoom straight onto Kyoto pagoda!)
  const photoSlideIdx = frame >= SLIDE2_AT ? 1 : 0;
  const photoZoom =
    mode !== 'photo'
      ? 1
      : frame < ZOOM_START
        ? 1
        : frame < SLIDE2_AT
          ? interpolate(easeInOutCubic(interpolate(frame, [ZOOM_START, ZOOM_END], [0, 1], CLAMP)), [0, 1], [1, 2.2], CLAMP)
          : 1;

  // 7. Replies filter, pagination, like & block state
  const activeFilter: 'all' | 'top' | 'op' | 'media' | 'links' =
    frame < FILTER_TOP_AT
      ? 'all'
      : frame < FILTER_OP_AT
        ? 'top'
        : frame < FILTER_ALL_AT
          ? 'op'
          : 'all';
  const loadedPage2 = frame >= LOAD_MORE_AT;
  const likedR1 = frame >= LIKE_AT;
  const blockedR3 = frame >= BLOCK_AT;

  const visibleReplies = (() => {
    let list = copy.replies.filter((r) => (!r.isPaginated || loadedPage2) && !(r.id === 'r3' && blockedR3));
    if (activeFilter === 'op') list = list.filter((r) => r.isOp);
    if (activeFilter === 'top') list = [...list].sort((a, b) => b.likes - a.likes);
    return list;
  })();

  const blockToastOp =
    frame >= BLOCK_AT && frame < STEP_PHOTO_AT
      ? interpolate(frame, [BLOCK_AT, BLOCK_AT + 5, STEP_PHOTO_AT - 6, STEP_PHOTO_AT], [0, 1, 1, 0], CLAMP)
      : 0;

  // 8. Gentle Screen Studio Camera (smooth subtle focus without clipping browser controls)
  let camScale = 1;
  let camTx = 0;
  let camTy = 0;
  if (frame >= 54 && frame < 114) {
    const zIn = easeInOutCubic(interpolate(frame, [54, 82], [0, 1], CLAMP));
    const zOut = easeInOutCubic(interpolate(frame, [90, 114], [0, 1], CLAMP));
    const amt = zIn * (1 - zOut);
    camScale = 1 + 0.085 * amt;
    camTx = 14 * amt;
    camTy = 52 * amt;
  } else if (frame >= 412 && frame < 476) {
    const zIn = easeInOutCubic(interpolate(frame, [412, 434], [0, 1], CLAMP));
    const zOut = easeInOutCubic(interpolate(frame, [444, 476], [0, 1], CLAMP));
    const amt = zIn * (1 - zOut);
    camScale = 1 + 0.042 * amt;
    camTx = -26 * amt;
    camTy = 6 * amt;
  }

  // 9. Exact browser-local cursor trajectory (aligned to the exact pixel of every button!)
  // Right panel settled coords after divider drag (leftW = 1054 => rightSplitLeft = 1098, rightSplitW = 716)
  const settledRightLeft = 26 + 1054 + 18; // 1098
  const settledRightW = BW - 26 - settledRightLeft; // 716

  const videoCardX = 918;
  const videoCardY = 382;
  const replyScrollHoverX = 26 + 1010 + 18 + 340;
  const replyScrollHoverY = 580;
  const divX = 26 + leftW + 9;
  const divY = STAGE_TOP + STAGE_H / 2;

  const tsX = settledRightLeft + (copy.isZh ? 137 : 163);
  const tsY = 502;
  const filterY = 426;
  const topChipX = settledRightLeft + (copy.isZh ? 130 : 105);
  const opChipX = settledRightLeft + (copy.isZh ? 215 : 159);
  const allChipX = settledRightLeft + (copy.isZh ? 56 : 48);
  const loadMoreX = settledRightLeft + settledRightW / 2;
  const loadMoreY = 890;
  const likeX = settledRightLeft + settledRightW - 129; // exact center of ♡ 428 pill
  const likeY = 472;
  const blockX = settledRightLeft + settledRightW - 47; // exact center of 🚫 button on Reply #3
  const blockY = 640;

  let curX = 1140;
  let curY = 610;
  let curOpacity = ramp(frame, 4, 8) * (1 - ramp(frame, END_CARD_AT - 10, 12));
  let curLabel: string | undefined;

  if (frame < OPEN_AT + 24) {
    const t = easeInOutCubic(interpolate(frame, [46, OPEN_AT - 4], [0, 1], CLAMP));
    curX = 1140 + (videoCardX - 1140) * t;
    curY = 610 + (videoCardY - 610) * t;
    if (frame >= OPEN_AT - 14 && frame < OPEN_AT + 18) curLabel = copy.rightClickLabel;
  } else if (frame < REPLY_SCROLL_END + 14) {
    const t = easeInOutCubic(interpolate(frame, [146, REPLY_SCROLL_START - 4], [0, 1], CLAMP));
    curX = videoCardX + (replyScrollHoverX - videoCardX) * t;
    curY = videoCardY + (replyScrollHoverY - videoCardY) * t;
  } else if (frame < DRAG_END + 14) {
    const t = easeInOutCubic(interpolate(frame, [REPLY_SCROLL_END + 14, DRAG_GRAB - 6], [0, 1], CLAMP));
    const startDivX = 26 + 1010 + 9;
    curX = frame < DRAG_GRAB ? replyScrollHoverX + (startDivX - replyScrollHoverX) * t : divX;
    curY = frame < DRAG_GRAB ? replyScrollHoverY + (divY - replyScrollHoverY) * t : divY;
  } else if (frame < FILTER_TOP_AT - 20) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_END + 14, JUMP_TS_AT - 6], [0, 1], CLAMP));
    const fromX = 26 + 1054 + 9;
    curX = fromX + (tsX - fromX) * t;
    curY = divY + (tsY - divY) * t;
  } else if (frame < FILTER_OP_AT - 14) {
    const t = easeInOutCubic(interpolate(frame, [FILTER_TOP_AT - 20, FILTER_TOP_AT - 4], [0, 1], CLAMP));
    curX = tsX + (topChipX - tsX) * t;
    curY = tsY + (filterY - tsY) * t;
  } else if (frame < FILTER_ALL_AT - 14) {
    const t = easeInOutCubic(interpolate(frame, [FILTER_OP_AT - 14, FILTER_OP_AT - 4], [0, 1], CLAMP));
    curX = topChipX + (opChipX - topChipX) * t;
    curY = filterY;
  } else if (frame < LOAD_MORE_AT - 16) {
    const t = easeInOutCubic(interpolate(frame, [FILTER_ALL_AT - 14, FILTER_ALL_AT - 4], [0, 1], CLAMP));
    curX = opChipX + (allChipX - opChipX) * t;
    curY = filterY;
  } else if (frame < LIKE_AT - 18) {
    const t = easeInOutCubic(interpolate(frame, [LOAD_MORE_AT - 16, LOAD_MORE_AT - 4], [0, 1], CLAMP));
    curX = allChipX + (loadMoreX - allChipX) * t;
    curY = filterY + (loadMoreY - filterY) * t;
  } else if (frame < BLOCK_AT - 16) {
    const t = easeInOutCubic(interpolate(frame, [LIKE_AT - 18, LIKE_AT - 4], [0, 1], CLAMP));
    curX = loadMoreX + (likeX - loadMoreX) * t;
    curY = loadMoreY + (likeY - loadMoreY) * t;
  } else if (frame < STEP_PHOTO_AT) {
    const t = easeInOutCubic(interpolate(frame, [BLOCK_AT - 16, BLOCK_AT - 4], [0, 1], CLAMP));
    curX = likeX + (blockX - likeX) * t;
    curY = likeY + (blockY - likeY) * t;
  } else if (frame < SLIDE2_AT) {
    // Move cleanly onto the Kyoto pagoda for wheel zoom!
    const t = easeInOutCubic(interpolate(frame, [STEP_PHOTO_AT + 18, ZOOM_START - 4], [0, 1], CLAMP));
    curX = blockX + (560 - blockX) * t;
    curY = blockY + (365 - blockY) * t;
    if (frame >= ZOOM_START - 4 && frame < ZOOM_END + 6) curLabel = copy.wheelZoomLabel;
  } else if (frame < CLOSE_AT - 22) {
    // Hide cursor cleanly during pure J / -> keyboard gliding
    curX = 560;
    curY = 365;
    curOpacity *= 1 - ramp(frame, SLIDE2_AT, 8);
  } else {
    const t = easeInOutCubic(interpolate(frame, [CLOSE_AT - 22, CLOSE_AT - 4], [0, 1], CLAMP));
    curX = 820 + (730 - 820) * t;
    curY = 260 + (310 - 260) * t;
    curOpacity *= ramp(frame, CLOSE_AT - 22, 8);
    if (frame >= CLOSE_AT - 10 && frame < CLOSE_AT + 16) curLabel = copy.rightClickCloseLabel;
  }

  // 10. Current factual subtitle step index (0..7)
  const stepIdx =
    frame < OPEN_AT - 14
      ? 0
      : frame < DRAG_GRAB - 20
        ? 1
        : frame < JUMP_TS_AT - 28
          ? 2
          : frame < FILTER_TOP_AT - 16
            ? 3
            : frame < STEP_PHOTO_AT - 8
              ? 4
              : frame < STEP_TEXT_AT - 6
                ? 5
                : frame < CLOSE_AT - 12
                  ? 6
                  : 7;
  const stepStarts = [0, OPEN_AT - 14, DRAG_GRAB - 20, JUMP_TS_AT - 28, FILTER_TOP_AT - 16, STEP_PHOTO_AT - 8, STEP_TEXT_AT - 6, CLOSE_AT - 12];
  const subP = pop(frame, stepStarts[stepIdx]!, { damping: 16, stiffness: 280 });
  const endCardP = frame >= END_CARD_AT ? pop(frame, END_CARD_AT, { damping: 16, stiffness: 200 }) : 0;
  const subFadeOut = 1 - ramp(frame, END_CARD_AT - 8, 10);

  // Subtle Ken Burns motion for live video/GIF realism
  const videoMotionScale = 1.03 + 0.025 * Math.sin(frame * 0.016);
  const videoMotionX = Math.sin(frame * 0.011) * 8;
  const gifShimmer = 0.5 + 0.5 * Math.sin(frame * 0.11);

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(155deg, #edf2ef 0%, #dde6e1 100%)',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif',
      }}
    >
      {/* Screen Studio Smooth Camera Wrapper */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${camTx}px, ${camTy}px) scale(${camScale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Full-Bleed Realistic Chrome Browser Window */}
        <div
          style={{
            position: 'absolute',
            left: BX,
            top: BY,
            width: BW,
            height: BH,
            borderRadius: 16,
            background: '#ffffff',
            border: '1px solid rgba(15, 23, 20, 0.14)',
            boxShadow: '0 28px 70px -18px rgba(15, 28, 22, 0.28), 0 4px 16px rgba(15, 28, 22, 0.08)',
            overflow: 'hidden',
            filter: endCardP > 0.01 ? `blur(${endCardP * 5}px)` : undefined,
          }}
        >
          {/* Chrome Toolbar */}
          <div
            style={{
              height: CHROME_H,
              background: '#f1f3f4',
              borderBottom: '1px solid #dadce0',
              display: 'flex',
              alignItems: 'center',
              padding: '0 16px',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', gap: 7 }}>
              {['#ff5f57', '#febc2e', '#28c840'].map((col) => (
                <div key={col} style={{ width: 12, height: 12, borderRadius: 12, background: col }} />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, color: '#5f6368', fontSize: 15, fontWeight: 700, marginLeft: 4 }}>
              <span>←</span>
              <span style={{ opacity: 0.4 }}>→</span>
              <span>↻</span>
            </div>
            <div
              style={{
                flex: 1,
                maxWidth: 680,
                height: 29,
                borderRadius: 999,
                background: '#ffffff',
                border: '1px solid #dfe3e7',
                padding: '0 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13.5,
                color: '#5f6368',
              }}
            >
              <span style={{ fontSize: 11.5, opacity: 0.7 }}>🔒</span>
              <span>
                <strong style={{ color: '#202124', fontWeight: 600 }}>x.com</strong>/home
              </span>
            </div>
            {/* Pinned KeepXClean Extension Icon in Chrome Toolbar */}
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 9px 3px 5px',
                  borderRadius: 999,
                  background: modalVisible > 0.1 ? '#eaf6ef' : '#ffffff',
                  border: `1px solid ${modalVisible > 0.1 ? '#13865f' : '#dadce0'}`,
                }}
              >
                <Logo size={20} />
                <span style={{ fontSize: 12, fontWeight: 700, color: '#116b4b' }}>KeepXClean v0.10</span>
              </div>
            </div>
          </div>

          {/* Authentic 3-Column x.com/home Viewport */}
          <div style={{ position: 'absolute', top: CHROME_H, left: 0, right: 0, bottom: 0 }}>
            <XFeedReplica
              copy={copy}
              scrollY={feedScrollY}
              highlightVideo={(frame >= OPEN_AT - 18 && frame < OPEN_AT + 6) || (frame >= CLOSE_AT && frame < END_CARD_AT)}
              videoClockStr={`${videoClockStr} / 2:25`}
              videoChapter0123={jumped0123}
              frame={frame}
            />
          </div>

          {/* KeepXClean Quick Peek Dimmed Backdrop */}
          {modalVisible > 0.01 ? (
            <div
              style={{
                position: 'absolute',
                top: CHROME_H,
                left: 0,
                right: 0,
                bottom: 0,
                background: `rgba(10, 18, 14, ${0.44 * modalVisible})`,
                backdropFilter: modalVisible > 0.2 ? 'blur(3px)' : undefined,
                zIndex: 20,
              }}
            />
          ) : null}

          {/* LEFT SPLIT-THEATRE STAGE (1:1 .kxc-qp-photo-theatre / .kxc-qp-video-wrap.sticky-pip) */}
          {modalVisible > 0.01 && splitActiveP > 0.02 ? (
            <div
              style={{
                position: 'absolute',
                left: 26,
                top: STAGE_TOP,
                width: leftW,
                height: STAGE_H,
                borderRadius: 16,
                background: '#070b09',
                border: `1.5px solid ${isDraggingDivider ? '#2ecc8f' : 'rgba(19, 134, 95, 0.62)'}`,
                boxShadow: '0 24px 56px rgba(10, 20, 15, 0.42), 0 6px 18px rgba(10, 20, 15, 0.22)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                opacity: Math.min(1, modalVisible * splitActiveP * 1.6),
                transform: `scale(${0.96 + 0.04 * Math.min(1, modalVisible * splitActiveP)})`,
                zIndex: 30,
              }}
            >
              {/* Main Media Viewport */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#070b09',
                }}
              >
                {mode === 'photo' ? (
                  <>
                    <Img
                      src={staticFile(photoSlideIdx === 0 ? 'demo-media/photo-1.jpg' : 'demo-media/photo-2.jpg')}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        transform: `scale(${photoZoom})`,
                        transformOrigin: '52% 28%', // focuses cleanly onto Kyoto 5-story pagoda & lanterns!
                      }}
                    />
                    {/* Real .kxc-qp-theatre-nav prev/next chevrons */}
                    <div
                      style={{
                        position: 'absolute',
                        left: 14,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: 36,
                        height: 36,
                        borderRadius: 99,
                        border: '1px solid rgba(255,255,255,0.22)',
                        background: 'rgba(15, 24, 19, 0.72)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 18,
                      }}
                    >
                      ‹
                    </div>
                    <div
                      style={{
                        position: 'absolute',
                        right: 14,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: 36,
                        height: 36,
                        borderRadius: 99,
                        border: '1px solid rgba(255,255,255,0.22)',
                        background: frame >= SLIDE2_AT && frame < SLIDE2_AT + 12 ? 'rgba(19, 134, 95, 0.92)' : 'rgba(15, 24, 19, 0.72)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 18,
                      }}
                    >
                      ›
                    </div>
                    {/* Real .kxc-qp-theatre-alt-caption */}
                    <div
                      style={{
                        position: 'absolute',
                        left: 14,
                        right: 14,
                        bottom: 34,
                        padding: '6px 12px',
                        borderRadius: 8,
                        background: 'rgba(10, 16, 13, 0.8)',
                        border: '1px solid rgba(255,255,255,0.14)',
                        color: 'rgba(255,255,255,0.92)',
                        fontSize: 13,
                        fontWeight: 500,
                      }}
                    >
                      {photoSlideIdx === 0 ? copy.photoTweet.alt1 : copy.photoTweet.alt2}
                    </div>
                    {/* Real .kxc-qp-theatre-dots */}
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 10,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '4px 10px',
                        borderRadius: 999,
                        background: 'rgba(10, 16, 13, 0.65)',
                      }}
                    >
                      {[0, 1].map((d) => (
                        <div
                          key={d}
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: 99,
                            background: d === photoSlideIdx ? '#2ecc8f' : 'rgba(255,255,255,0.4)',
                            transform: d === photoSlideIdx ? 'scale(1.22)' : 'scale(1)',
                          }}
                        />
                      ))}
                    </div>
                  </>
                ) : mode === 'gif' ? (
                  <>
                    <Img
                      src={staticFile('demo-media/gif-rain.jpg')}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transform: `scale(${1.03 + 0.015 * gifShimmer}) translateY(${Math.sin(frame * 0.08) * 3}px)`,
                      }}
                    />
                    {/* Subtle animated raindrop bokeh sheen so it feels alive as a looping GIF */}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: `radial-gradient(circle at ${48 + Math.sin(frame * 0.07) * 6}% ${46 + Math.cos(frame * 0.06) * 5}%, rgba(46, 204, 143, ${0.08 + 0.06 * gifShimmer}), transparent 62%)`,
                        pointerEvents: 'none',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 16,
                        top: 16,
                        background: 'rgba(10, 16, 13, 0.76)',
                        border: '1px solid rgba(255,255,255,0.18)',
                        color: '#ffffff',
                        fontSize: 12.5,
                        fontWeight: 800,
                        padding: '4px 10px',
                        borderRadius: 7,
                      }}
                    >
                      GIF
                    </div>
                  </>
                ) : (
                  <>
                    {/* REAL VIDEO PLAYBACK: Morning desk (0:06..0:14) -> HARD CUT at 01:23 to Golden Hour Sunset Skyline! */}
                    <Img
                      src={staticFile(jumped0123 ? 'demo-media/video-0123.jpg' : 'demo-media/video-intro.jpg')}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transform: `translateX(${videoMotionX}px) scale(${videoMotionScale})`,
                      }}
                    />

                    {/* Subtle real auto-unmuted notification pill top-left */}
                    {unmuteToastOp > 0.02 ? (
                      <div
                        style={{
                          position: 'absolute',
                          left: 16,
                          top: 16,
                          opacity: unmuteToastOp,
                          background: 'rgba(12, 20, 16, 0.82)',
                          border: '1px solid rgba(126, 226, 184, 0.36)',
                          color: '#ecfdf5',
                          fontSize: 13,
                          fontWeight: 700,
                          padding: '5px 12px',
                          borderRadius: 999,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span>🔊</span>
                        <span>{copy.autoUnmuteToast}</span>
                      </div>
                    ) : null}

                    {/* Clean center seek feedback when clicking 01:23 */}
                    {jumpBadgeOp > 0.02 ? (
                      <div
                        style={{
                          position: 'absolute',
                          left: '50%',
                          top: '50%',
                          transform: `translate(-50%, -50%) scale(${0.9 + 0.1 * jumpBadgeOp})`,
                          opacity: jumpBadgeOp,
                          background: 'rgba(12, 20, 16, 0.88)',
                          border: '1.5px solid #2ecc8f',
                          color: '#ffffff',
                          fontSize: 26,
                          fontWeight: 800,
                          padding: '10px 24px',
                          borderRadius: 999,
                          fontVariantNumeric: 'tabular-nums',
                          boxShadow: '0 16px 40px rgba(0,0,0,0.45)',
                        }}
                      >
                        ▶ 01:23
                      </div>
                    ) : null}
                  </>
                )}
              </div>

              {/* Exact 1:1 Real .kxc-qp-pip-dock (#121a16 dark cinema bottom dock) */}
              <div
                style={{
                  flexShrink: 0,
                  background: '#121a16',
                  borderTop: '1px solid rgba(255, 255, 255, 0.12)',
                  padding: mode === 'photo' ? '10px 14px' : '8px 14px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  color: '#ffffff',
                }}
              >
                {/* Full-width green video/GIF scrubber */}
                {mode !== 'photo' ? (
                  <div style={{ width: '100%', height: 5, borderRadius: 99, background: 'rgba(255,255,255,0.2)', overflow: 'hidden', position: 'relative' }}>
                    <div
                      style={{
                        width: `${mode === 'gif' ? ((frame % 150) / 150) * 100 : videoProgressPct}%`,
                        height: '100%',
                        background: '#2ecc8f',
                        borderRadius: 99,
                      }}
                    />
                  </div>
                ) : null}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  {mode === 'photo' ? (
                    <>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            height: 28,
                            padding: '0 10px',
                            borderRadius: 7,
                            background: 'rgba(46, 204, 143, 0.16)',
                            border: '1px solid rgba(126, 226, 184, 0.36)',
                            color: '#7ee2b8',
                            fontSize: 13,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {photoSlideIdx + 1} / 2
                        </span>
                        <span
                          style={{
                            height: 28,
                            padding: '0 10px',
                            borderRadius: 7,
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            fontSize: 13,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <span style={{ opacity: 0.7 }}>−</span>
                          <span style={{ color: photoZoom > 1.05 ? '#7ee2b8' : '#fff' }}>{Math.round(photoZoom * 100)}%</span>
                          <span style={{ opacity: 0.7 }}>+</span>
                        </span>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 7,
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 14,
                          }}
                        >
                          ↻
                        </span>
                      </div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {[copy.dockCopyOrig, copy.dockFullscreen, copy.dockShrink].map((txt) => (
                          <span
                            key={txt}
                            style={{
                              height: 28,
                              padding: '0 10px',
                              borderRadius: 7,
                              background: 'rgba(255,255,255,0.08)',
                              border: '1px solid rgba(255,255,255,0.12)',
                              fontSize: 12.5,
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            {txt}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 7,
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                          }}
                        >
                          ❚❚
                        </span>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 7,
                              background: 'rgba(255,255,255,0.08)',
                              border: '1px solid rgba(255,255,255,0.12)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 13,
                            }}
                          >
                            🔊
                          </span>
                          <div style={{ width: 46, height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
                            <div style={{ width: '78%', height: '100%', background: '#2ecc8f' }} />
                          </div>
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.86)', fontVariantNumeric: 'tabular-nums', marginLeft: 4 }}>
                          {mode === 'gif' ? 'GIF' : `${videoClockStr} / 2:25`}
                        </span>
                      </div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            height: 28,
                            padding: '0 9px',
                            borderRadius: 7,
                            background: 'rgba(19, 134, 95, 0.25)',
                            border: '1px solid rgba(126, 226, 184, 0.48)',
                            color: '#7ee2b8',
                            fontSize: 12.5,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          1.0×
                        </span>
                        {[copy.dockCopyFrame, copy.dockOsPip, copy.dockFullscreen, copy.dockShrink].map((txt) => (
                          <span
                            key={txt}
                            style={{
                              height: 28,
                              padding: '0 10px',
                              borderRadius: 7,
                              background: 'rgba(255,255,255,0.08)',
                              border: '1px solid rgba(255,255,255,0.12)',
                              fontSize: 12.5,
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            {txt}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* EXACT 1:1 DRAGGABLE SPLIT RESIZER (.kxc-qp-split-resizer) */}
          {modalVisible > 0.01 && splitActiveP > 0.5 ? (
            <div
              style={{
                position: 'absolute',
                left: 26 + leftW,
                top: STAGE_TOP,
                width: 18,
                height: STAGE_H,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 35,
                opacity: Math.min(1, modalVisible * splitActiveP),
              }}
            >
              <div
                style={{
                  width: isHoverDivider ? 5 : 4,
                  height: isHoverDivider ? 68 : 46,
                  borderRadius: 999,
                  background: isHoverDivider ? '#13865f' : 'rgba(226, 232, 240, 0.65)',
                  boxShadow: isDraggingDivider ? '0 0 18px rgba(46, 204, 143, 0.85)' : '0 2px 8px rgba(0,0,0,0.28)',
                }}
              />
            </div>
          ) : null}

          {/* EXACT 1:1 RIGHT QUICK PEEK WINDOW (.kxc-quick-peek-window) */}
          {modalVisible > 0.01 ? (
            <div
              style={{
                position: 'absolute',
                left: panelLeft,
                top: STAGE_TOP,
                width: panelWidth,
                height: STAGE_H,
                borderRadius: 16,
                background: '#ffffff',
                border: '1px solid #d7e3dc',
                boxShadow: '0 24px 60px rgba(10, 22, 16, 0.34), 0 4px 16px rgba(10, 22, 16, 0.14)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                opacity: Math.min(1, modalVisible * 1.8),
                transform: `scale(${0.95 + 0.05 * modalVisible})`,
                zIndex: 28,
              }}
            >
              {/* Header (height: 48px) */}
              <div
                style={{
                  height: 48,
                  padding: '0 16px',
                  borderBottom: '1px solid #e9efec',
                  background: '#fafcfb',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  flexShrink: 0,
                }}
              >
                <Logo size={20} />
                <span style={{ fontSize: 15.5, fontWeight: 800, color: C.text }}>{copy.qpTitle}</span>
                <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 650,
                      color: C.muted,
                      background: '#ffffff',
                      border: '1px solid #dde6e1',
                      padding: '2px 8px',
                      borderRadius: 6,
                    }}
                  >
                    {copy.qpStepHint}
                  </span>
                  <span style={{ width: 26, height: 26, borderRadius: 7, background: '#f2f6f4', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: C.muted }}>
                    📌
                  </span>
                  <span style={{ width: 26, height: 26, borderRadius: 7, background: '#f2f6f4', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, color: C.muted }}>
                    ×
                  </span>
                </div>
              </div>

              {/* Real Quick Peek Action Toolbar (height: 42px) */}
              <div
                style={{
                  height: 42,
                  padding: '0 16px',
                  borderBottom: '1px solid #eef3f0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: '#116b4b',
                    background: '#eaf6ef',
                    border: '1px solid #c5e3d3',
                    padding: '4px 10px',
                    borderRadius: 8,
                  }}
                >
                  ↗ {copy.toolbarBgTab}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text, background: '#f5f8f6', border: '1px solid #e3ebe6', padding: '4px 10px', borderRadius: 8 }}>
                  🔗 {copy.toolbarCleanUrl}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text, background: '#f5f8f6', border: '1px solid #e3ebe6', padding: '4px 10px', borderRadius: 8 }}>
                  📋 {copy.toolbarCopyMd}
                </span>
                <span style={{ marginLeft: 'auto', fontSize: 14, color: C.muted, padding: '0 6px' }}>⋯</span>
              </div>

              {/* Body (starts at browser y = 66 + 48 + 42 = 156) */}
              <div
                style={{
                  flex: 1,
                  padding: '14px 20px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 11,
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                {/* Author + Fixed-Height Post Text */}
                {(() => {
                  const post =
                    mode === 'video'
                      ? copy.videoTweet
                      : mode === 'photo'
                        ? copy.photoTweet
                        : mode === 'text'
                          ? copy.textTweet
                          : copy.gifTweet;
                  return (
                    <>
                      <div style={{ height: 42, display: 'flex', alignItems: 'center', gap: 11, flexShrink: 0 }}>
                        <CircleAvatar bg={post.avatarBg} label={post.initials} size={40} />
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: C.text }}>{post.name}</div>
                          <div style={{ fontSize: 13, color: C.muted }}>
                            {post.handle} · {post.time}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          height: mode === 'text' ? 'auto' : 48,
                          fontSize: mode === 'text' ? 19 : 15.5,
                          lineHeight: 1.5,
                          color: C.text,
                          flexShrink: 0,
                        }}
                      >
                        {post.text}
                      </div>
                    </>
                  );
                })()}

                {/* Compact 1-line Media Placeholder (.kxc-qp-pip-placeholder.compact) */}
                {mode !== 'text' ? (
                  <div
                    style={{
                      height: 38,
                      borderRadius: 10,
                      border: '1px dashed #b7d9c7',
                      background: '#f2f9f5',
                      padding: '0 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexShrink: 0,
                    }}
                  >
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: '#116b4b' }}>
                      {mode === 'photo' ? `🖼️ ${copy.placeholderPhoto}` : `🎬 ${copy.placeholderVideo}`}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#13865f',
                        background: '#ffffff',
                        border: '1px solid #c5e3d3',
                        padding: '2px 9px',
                        borderRadius: 999,
                      }}
                    >
                      {copy.dockBackBtn}
                    </span>
                  </div>
                ) : (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '14px 16px',
                      borderRadius: 12,
                      background: '#f5f8f6',
                      border: '1px solid #e3ebe6',
                      fontSize: 14,
                      color: C.muted,
                      fontWeight: 600,
                    }}
                  >
                    {copy.textTweet.noteHint}
                  </div>
                )}

                {/* Engagement Bar (height: 26px) */}
                {(() => {
                  const st =
                    mode === 'video'
                      ? copy.videoTweet.stats
                      : mode === 'photo'
                        ? copy.photoTweet.stats
                        : mode === 'text'
                          ? copy.textTweet.stats
                          : copy.gifTweet.stats;
                  return (
                    <div
                      style={{
                        height: 26,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 24,
                        fontSize: 13,
                        color: C.muted,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      <span>💬 {st[0]}</span>
                      <span>🔁 {st[1]}</span>
                      <span>♡ {st[2]}</span>
                      <span>📊 {st[3]}</span>
                    </div>
                  );
                })()}

                {/* Purified Replies Section */}
                {mode === 'video' ? (
                  <div
                    style={{
                      flex: 1,
                      minHeight: 0,
                      borderTop: '1px solid #e9efec',
                      paddingTop: 11,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {/* Heading (height: 24px) */}
                    <div style={{ height: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{copy.repliesTitle}</span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 650,
                          color: '#116b4b',
                          background: '#eaf6ef',
                          padding: '2px 9px',
                          borderRadius: 999,
                        }}
                      >
                        {copy.hiddenSpamPill}
                      </span>
                    </div>

                    {/* Exact .kxc-qp-reply-filters (height: 28px, marginTop: 9px => y = 414..442) */}
                    <div style={{ marginTop: 9, height: 28, display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                      {copy.filters.map((f) => {
                        const active = f.key === activeFilter;
                        return (
                          <div
                            key={f.key}
                            style={{
                              height: 28,
                              padding: '0 11px',
                              borderRadius: 999,
                              border: `1px solid ${active ? '#13865f' : '#dde6e1'}`,
                              background: active ? '#eaf6ef' : '#f5f8f6',
                              color: active ? '#116b4b' : '#536471',
                              fontSize: 12.5,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span>{f.label}</span>
                            {f.count ? <span style={{ fontSize: 11, opacity: 0.78 }}>{f.count}</span> : null}
                          </div>
                        );
                      })}
                    </div>

                    {/* Scrollable Replies Viewport */}
                    <div style={{ flex: 1, minHeight: 0, marginTop: 10, overflow: 'hidden', position: 'relative' }}>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          transform: `translateY(${-replyScrollY}px)`,
                        }}
                      >
                        {visibleReplies.map((rep) => {
                          const isHoverLike = rep.id === 'r1' && frame >= LIKE_AT - 18 && frame < BLOCK_AT - 16;
                          const isHoverBlock = rep.id === 'r3' && frame >= BLOCK_AT - 16 && frame < BLOCK_AT;
                          const count = rep.likes + (rep.id === 'r1' && likedR1 ? 1 : 0);
                          const parts = rep.timestamp ? rep.text.split(rep.timestamp) : [rep.text];
                          return (
                            <div
                              key={rep.id}
                              style={{
                                height: 76,
                                boxSizing: 'border-box',
                                padding: '10px 13px',
                                borderRadius: 12,
                                background: isHoverLike || isHoverBlock ? '#f4faf6' : '#fafcfb',
                                border: `1px solid ${isHoverLike || isHoverBlock ? '#13865f' : '#e7eeea'}`,
                                display: 'flex',
                                gap: 10,
                                flexShrink: 0,
                              }}
                            >
                              <CircleAvatar bg={rep.avatarBg} label={rep.initials} size={34} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ height: 24, display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span style={{ fontSize: 14, fontWeight: 750, color: C.text }}>{rep.name}</span>
                                  {rep.isOp ? (
                                    <span style={{ fontSize: 11, fontWeight: 800, color: '#116b4b', background: '#eaf6ef', padding: '1px 6px', borderRadius: 99 }}>
                                      OP
                                    </span>
                                  ) : null}
                                  <span style={{ fontSize: 12, color: C.muted }}>{rep.time}</span>

                                  {/* Real Hover Quick Actions */}
                                  <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    <span
                                      style={{
                                        height: 22,
                                        padding: '0 7px',
                                        borderRadius: 999,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color: rep.id === 'r1' && likedR1 ? '#e11d48' : '#536471',
                                        background: rep.id === 'r1' && likedR1 ? '#ffe4e6' : '#ffffff',
                                        border: `1px solid ${rep.id === 'r1' && likedR1 ? '#fda4af' : '#e2eae6'}`,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 3,
                                        fontVariantNumeric: 'tabular-nums',
                                      }}
                                    >
                                      <span>{rep.id === 'r1' && likedR1 ? '❤️' : '♡'}</span>
                                      <span>{count}</span>
                                    </span>
                                    <span
                                      style={{
                                        width: 24,
                                        height: 22,
                                        borderRadius: 999,
                                        background: '#ffffff',
                                        border: '1px solid #e2eae6',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: 11,
                                      }}
                                    >
                                      🏷
                                    </span>
                                    <span
                                      style={{
                                        width: 24,
                                        height: 22,
                                        borderRadius: 999,
                                        background: isHoverBlock ? '#fee2e2' : '#ffffff',
                                        border: `1px solid ${isHoverBlock ? '#ef4444' : '#e2eae6'}`,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: 11,
                                      }}
                                    >
                                      🚫
                                    </span>
                                  </div>
                                </div>

                                <div style={{ fontSize: 14, lineHeight: 1.4, color: C.text, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {rep.timestamp && parts.length === 2 ? (
                                    <>
                                      {parts[0]}
                                      <span
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          padding: '0 7px',
                                          margin: '0 2px',
                                          borderRadius: 999,
                                          border: '1px solid #13865f',
                                          background: frame >= JUMP_TS_AT && frame < JUMP_TS_AT + 45 ? '#13865f' : '#eaf6ef',
                                          color: frame >= JUMP_TS_AT && frame < JUMP_TS_AT + 45 ? '#ffffff' : '#116b4b',
                                          fontSize: 13,
                                          fontWeight: 750,
                                          fontVariantNumeric: 'tabular-nums',
                                        }}
                                      >
                                        {rep.timestamp}
                                      </span>
                                      {parts[1]}
                                    </>
                                  ) : (
                                    rep.text
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Pagination Button (height: 36px, sits directly above footer!) */}
                    {!loadedPage2 && activeFilter === 'all' ? (
                      <div
                        style={{
                          height: 36,
                          marginTop: 8,
                          borderRadius: 10,
                          border: '1px solid #c5e3d3',
                          background: '#f2f9f5',
                          color: '#116b4b',
                          fontSize: 13.5,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        ↓ {copy.loadMoreBtn}
                      </div>
                    ) : null}
                  </div>
                ) : mode === 'photo' || mode === 'gif' ? (
                  <div style={{ flex: 1, borderTop: '1px solid #e9efec', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{copy.repliesTitle}</div>
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 11,
                        background: '#f2f9f5',
                        border: '1px solid #c5e3d3',
                        color: '#116b4b',
                        fontSize: 13.5,
                        fontWeight: 700,
                        textAlign: 'center',
                      }}
                    >
                      💬 {copy.onDemandReplyBtn}
                    </div>
                  </div>
                ) : null}

                {/* Inline Undo Toast after 1-click Block */}
                {blockToastOp > 0.02 ? (
                  <div
                    style={{
                      position: 'absolute',
                      left: 20,
                      right: 20,
                      bottom: 12,
                      opacity: blockToastOp,
                      background: '#17231e',
                      color: '#ffffff',
                      fontSize: 13.5,
                      fontWeight: 650,
                      padding: '9px 14px',
                      borderRadius: 10,
                      boxShadow: '0 10px 26px rgba(0,0,0,0.28)',
                    }}
                  >
                    🚫 {copy.blockUndoToast}
                  </div>
                ) : null}
              </div>

              {/* Real Footer Bar (height: 34px) */}
              <div
                style={{
                  height: 34,
                  padding: '0 16px',
                  borderTop: '1px solid #eef3f0',
                  background: '#fafcfb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: '#6b7c74',
                  flexShrink: 0,
                }}
              >
                <span>{copy.footerHint}</span>
                <span style={{ color: '#13865f', fontWeight: 700 }}>KeepXClean</span>
              </div>
            </div>
          ) : null}

          {/* Subtle Floating Keyboard Action Pills */}
          <FloatingKeycap keyText="J" desc={copy.keyJPhoto} age={frame - STEP_PHOTO_AT} />
          <FloatingKeycap keyText="→" desc={copy.keyRightSlide} age={frame - SLIDE2_AT} />
          <FloatingKeycap keyText="J" desc={copy.keyJText} age={frame - STEP_TEXT_AT} />
          <FloatingKeycap keyText="J" desc={copy.keyJGif} age={frame - STEP_GIF_AT} />

          {/* Cursor inside Chrome coordinates so camera zoom keeps 100% pixel lock! */}
          <DemoCursor
            x={curX}
            y={curY}
            opacity={curOpacity}
            clickAt={[JUMP_TS_AT, FILTER_TOP_AT, FILTER_OP_AT, FILTER_ALL_AT, LOAD_MORE_AT, LIKE_AT, BLOCK_AT]}
            rightClickAt={[OPEN_AT, CLOSE_AT]}
            dragging={isDraggingDivider}
            label={curLabel}
          />
        </div>
      </div>

      {/* Whisper-Quiet Screen Studio Single-Line Demo Subtitle Pill (outside browser bottom) */}
      {subFadeOut > 0.01 ? (
        <div
          key={stepIdx}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 14,
            transform: `translate(-50%, ${(1 - subP) * 8}px)`,
            opacity: Math.min(1, subP * 2) * subFadeOut,
            background: 'rgba(15, 23, 19, 0.88)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            borderRadius: 999,
            padding: '8px 20px 8px 10px',
            display: 'flex',
            alignItems: 'center',
            gap: 11,
            boxShadow: '0 12px 32px rgba(0,0,0,0.24)',
            zIndex: 130,
            whiteSpace: 'nowrap',
          }}
        >
          <span
            style={{
              background: '#13865f',
              color: '#ffffff',
              fontSize: 13.5,
              fontWeight: 800,
              padding: '3px 11px',
              borderRadius: 999,
            }}
          >
            {copy.steps[stepIdx]!.tag}
          </span>
          <span style={{ color: '#f8fafc', fontSize: 17.5, fontWeight: 600, letterSpacing: '-0.01em' }}>
            {copy.steps[stepIdx]!.text}
          </span>
        </div>
      ) : null}

      {/* Tasteful 2.5s Frosted Closing Signature Card over blurred X page */}
      {endCardP > 0.01 ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `rgba(244, 248, 246, ${0.52 * endCardP})`,
            zIndex: 140,
          }}
        >
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.94)',
              border: '1.5px solid #cde4d7',
              borderRadius: 24,
              padding: '44px 64px',
              boxShadow: '0 32px 80px -20px rgba(15, 35, 26, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
              opacity: endCardP,
              transform: `scale(${0.94 + 0.06 * endCardP})`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <Logo size={68} />
              <div style={{ fontSize: 54, fontWeight: 900, letterSpacing: '-0.035em', color: C.text, lineHeight: 1 }}>
                Keep<span style={{ color: C.green }}>X</span>Clean
              </div>
              <span
                style={{
                  background: '#eaf6ef',
                  color: '#116b4b',
                  border: '1.5px solid #c0e2d0',
                  fontSize: 20,
                  fontWeight: 800,
                  padding: '5px 14px',
                  borderRadius: 999,
                }}
              >
                v0.10
              </span>
            </div>

            <div style={{ fontSize: 24, fontWeight: 700, color: '#33463d' }}>{copy.endSubtitle}</div>

            <div
              style={{
                marginTop: 4,
                background: C.green,
                color: '#ffffff',
                fontSize: 21,
                fontWeight: 800,
                padding: '13px 34px',
                borderRadius: 999,
                boxShadow: '0 14px 32px -12px rgba(19, 134, 95, 0.7)',
              }}
            >
              {copy.endCta}
            </div>

            <div style={{ fontSize: 16, fontWeight: 600, color: '#5c7066', marginTop: 2 }}>{copy.endMeta}</div>
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

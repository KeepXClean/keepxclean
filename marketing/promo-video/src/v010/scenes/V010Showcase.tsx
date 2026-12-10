import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Cursor, Kicker, Logo } from '../../brand';
import { CLAMP, easeInOutCubic, pop, ramp } from '../../timing';
import { Avatar, TweetCard } from '../../tweet';
import type { V010Copy } from '../i18n';

const BX = 80;
const BY = 132;
const BW = 1760;
const BH = 904;
const CHROME_H = 52;

/** Continuously animated video/GIF viewport — frame-driven for true 0.0ms handoff & live timestamp seek. */
const LiveMediaViewport: React.FC<{
  frame: number;
  title: string;
  sub: string;
  clockSec: number;
  totalSec: number;
  isGif?: boolean;
  highlightJump?: number;
  compact?: boolean;
}> = ({ frame, title, sub, clockSec, totalSec, isGif, highlightJump = 0, compact }) => {
  const mm = Math.floor(clockSec / 60);
  const ss = String(Math.floor(clockSec) % 60).padStart(2, '0');
  const tmm = Math.floor(totalSec / 60);
  const tss = String(Math.floor(totalSec) % 60).padStart(2, '0');
  const progress = Math.min(0.97, clockSec / totalSec);
  const phase = frame * (isGif ? 0.16 : 0.11) + (clockSec > 60 ? 3.2 : 0);

  const barCount = compact ? 18 : 26;
  const bars = Array.from({ length: barCount }, (_, i) => {
    const base = isGif ? 30 : 22;
    const wave = 56 * (0.5 + 0.5 * Math.sin(phase + i * 0.45)) * (0.65 + 0.35 * Math.cos(phase * 0.65 - i * 0.28));
    return base + wave;
  });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: isGif
          ? 'linear-gradient(135deg, #0b2624 0%, #10493b 52%, #091d19 100%)'
          : 'linear-gradient(135deg, #0c221b 0%, #134131 48%, #091914 100%)',
        position: 'relative',
        isolation: 'isolate',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: compact ? 18 : 28,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(110, 231, 183, 0.22) 1.5px, transparent 1.5px)',
          backgroundSize: '28px 28px',
          transform: `translateX(${-(frame * 1.7) % 28}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: compact ? 240 : 440,
          height: compact ? 240 : 440,
          borderRadius: 999,
          background: isGif
            ? 'radial-gradient(circle, rgba(45,212,191,0.42) 0%, rgba(45,212,191,0) 70%)'
            : 'radial-gradient(circle, rgba(16,185,129,0.44) 0%, rgba(16,185,129,0) 70%)',
          left: `${50 + Math.sin(phase * 0.55) * 18}%`,
          top: `${48 + Math.cos(phase * 0.42) * 14}%`,
          transform: 'translate(-50%, -50%)',
        }}
      />

      {/* Top badge bar */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 11, height: 11, borderRadius: 99, background: '#34d399', boxShadow: '0 0 14px #34d399' }} />
          <span style={{ color: '#ecfdf5', fontSize: compact ? 16 : 22, fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</span>
        </div>
        <span
          style={{
            background: 'rgba(16, 185, 129, 0.22)',
            border: '1px solid rgba(110, 231, 183, 0.42)',
            color: '#a7f3d0',
            fontSize: compact ? 13 : 15,
            fontWeight: 800,
            padding: compact ? '4px 10px' : '6px 14px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
          }}
        >
          {isGif ? 'GIF · 60fps' : `${sub} · 60fps`}
        </span>
      </div>

      {/* Center visualizer / GIF kinetic rings */}
      {isGif ? (
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', height: compact ? 120 : 260 }}>
          {[0, 1, 2].map((ring) => {
            const p = ((frame * 0.04 + ring * 0.33) % 1);
            return (
              <div
                key={ring}
                style={{
                  position: 'absolute',
                  width: (compact ? 110 : 210) * (0.45 + p * 1.15),
                  height: (compact ? 110 : 210) * (0.45 + p * 1.15),
                  borderRadius: 999,
                  border: '3px solid #34d399',
                  opacity: (1 - p) * 0.78,
                }}
              />
            );
          })}
          <div
            style={{
              width: compact ? 68 : 112,
              height: compact ? 68 : 112,
              borderRadius: 28,
              background: 'linear-gradient(135deg, #34d399, #13865f)',
              boxShadow: '0 20px 44px rgba(16, 185, 129, 0.45)',
              transform: `rotate(${(frame * 2.4) % 360}deg) scale(${0.92 + 0.08 * Math.sin(phase)})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: compact ? 22 : 34,
              fontWeight: 900,
            }}
          >
            60
          </div>
        </div>
      ) : (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: compact ? 7 : 11,
            height: compact ? 92 : 210,
          }}
        >
          {bars.map((h, i) => (
            <div
              key={i}
              style={{
                width: compact ? 10 : 16,
                height: `${h}%`,
                borderRadius: 99,
                background: i % 3 === 0 ? '#34d399' : 'rgba(167, 243, 208, 0.75)',
                boxShadow: i % 3 === 0 ? '0 0 18px rgba(52,211,153,0.48)' : 'none',
              }}
            />
          ))}
        </div>
      )}

      {/* Timestamp jump pulse overlay */}
      {highlightJump > 0.02 ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: `translate(-50%, -50%) scale(${0.86 + 0.14 * highlightJump})`,
            opacity: highlightJump,
            background: 'rgba(12, 34, 27, 0.92)',
            border: '2px solid #34d399',
            color: '#ecfdf5',
            fontSize: 30,
            fontWeight: 850,
            padding: '12px 28px',
            borderRadius: 999,
            boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
            zIndex: 5,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}
        >
          ▶ 01:23
        </div>
      ) : null}

      {/* Bottom progress strip */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{ color: '#d1fae5', fontSize: compact ? 14 : 17, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
          {mm}:{ss} / {tmm}:{tss}
        </span>
        <div style={{ flex: 1, height: compact ? 5 : 7, background: 'rgba(255,255,255,0.2)', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ width: `${progress * 100}%`, height: '100%', background: '#34d399', borderRadius: 99 }} />
        </div>
      </div>
    </div>
  );
};

/** Crisp 4K vector diagram slides for Photo Split-Theatre zoom & slide-flip showcase. */
const PhotoDiagramSlide: React.FC<{
  slideIdx: number;
  title: string;
  subtitle: string;
  isZh: boolean;
}> = ({ slideIdx, title, subtitle, isZh }) => {
  const nodes =
    slideIdx === 0
      ? isZh
        ? [
            { tag: '01 · MAIN', label: 'GraphQL 拦截器', desc: '只读解析响应，0 额外请求', color: '#13865f' },
            { tag: '02 · ENGINE', label: '本地规则引擎', desc: '< 1 ms 判定 · 45 词条 + AI 过滤', color: '#0c583e' },
            { tag: '03 · SHADOW', label: 'Shadow DOM 隔离', desc: '样式零污染 · 仅 2 项基础权限', color: '#1d9bf0' },
          ]
        : [
            { tag: '01 · MAIN', label: 'GraphQL Interceptor', desc: 'Read-only stream, 0 extra requests', color: '#13865f' },
            { tag: '02 · ENGINE', label: 'Local Rule Engine', desc: '< 1 ms scoring · 45 rules + AI shield', color: '#0c583e' },
            { tag: '03 · SHADOW', label: 'Isolated Shadow DOM', desc: 'Zero CSS leaks · Only 2 permissions', color: '#1d9bf0' },
          ]
      : isZh
        ? [
            { tag: 'LEFT STAGE', label: '自适应媒体剧场', desc: '横屏 / 竖屏 9:16 自动配宽 · 支持滚轮 4K 缩放', color: '#13865f' },
            { tag: 'DIVIDER', label: '可拖拽分栏中缝', desc: '左右比例本地记忆 · 窄屏自动切上下分栏', color: '#6d28d9' },
            { tag: 'RIGHT FEED', label: '净化评论交互栏', desc: '0-API 筛选 · 分页加载 · 悬停点赞与拉黑', color: '#0c583e' },
          ]
        : [
            { tag: 'LEFT STAGE', label: 'Adaptive Media Theatre', desc: 'Auto landscape / 9:16 portrait width · 4K zoom', color: '#13865f' },
            { tag: 'DIVIDER', label: 'Draggable Split Divider', desc: 'Device-local ratio · Stacked narrow layout', color: '#6d28d9' },
            { tag: 'RIGHT FEED', label: 'Purified Comments', desc: '0-API filters · Cursor pagination · Hover actions', color: '#0c583e' },
          ];

  return (
    <div
      style={{
        width: 820,
        height: 520,
        borderRadius: 20,
        background: 'linear-gradient(145deg, #ffffff 0%, #f1f7f4 100%)',
        border: `2px solid ${C.selectedBorder}`,
        padding: '32px 36px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        boxShadow: '0 24px 60px rgba(0,0,0,0.38)',
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <span
            style={{
              background: C.selected,
              color: C.greenDeep,
              border: `1px solid ${C.selectedBorder}`,
              fontSize: 13,
              fontWeight: 850,
              padding: '4px 12px',
              borderRadius: 999,
            }}
          >
            KEEPXCLEAN v0.10 · ARCHITECTURE
          </span>
          <Logo size={28} />
        </div>
        <div style={{ fontSize: 30, fontWeight: 850, color: C.text, letterSpacing: '-0.02em' }}>{title}</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.muted, marginTop: 6 }}>{subtitle}</div>
      </div>

      <div style={{ display: 'flex', alignItems: 'stretch', gap: 16 }}>
        {nodes.map((n, idx) => (
          <React.Fragment key={n.tag}>
            <div
              style={{
                flex: 1,
                background: '#fff',
                borderRadius: 16,
                border: `1.5px solid ${C.border}`,
                padding: '18px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxShadow: '0 10px 24px -10px rgba(23,43,36,0.14)',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 850, color: n.color, letterSpacing: '0.06em' }}>{n.tag}</span>
              <span style={{ fontSize: 19, fontWeight: 850, color: C.text }}>{n.label}</span>
              <span style={{ fontSize: 13.5, lineHeight: 1.45, color: C.muted, fontWeight: 600 }}>{n.desc}</span>
            </div>
            {idx < nodes.length - 1 ? (
              <div style={{ display: 'flex', alignItems: 'center', fontSize: 24, fontWeight: 900, color: C.green }}>→</div>
            ) : null}
          </React.Fragment>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
        <span style={{ fontSize: 14, fontWeight: 750, color: C.greenDeep }}>✓ 0.0ms Live Handoff · Zero Tracking</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: C.muted }}>4096 × 2304 · PNG</span>
      </div>
    </div>
  );
};

/** Translucent floating keyboard keycap HUD for J / -> shortcuts. */
const KeycapBadge: React.FC<{ keyText: string; sub: string; age: number }> = ({ keyText, sub, age }) => {
  if (age < 0 || age > 34) return null;
  const p = pop(age, 0, { damping: 12, stiffness: 320 });
  const op = interpolate(age, [0, 4, 24, 34], [0, 1, 1, 0], CLAMP);
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 112,
        transform: `translate(-50%, ${(1 - p) * 20}px) scale(${0.86 + 0.14 * p})`,
        opacity: op,
        background: 'rgba(15, 29, 23, 0.9)',
        border: '1.5px solid rgba(52, 211, 153, 0.55)',
        borderRadius: 18,
        padding: '12px 22px',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        boxShadow: '0 24px 50px rgba(0,0,0,0.42)',
        zIndex: 60,
      }}
    >
      <div
        style={{
          minWidth: 44,
          height: 44,
          padding: '0 12px',
          borderRadius: 11,
          background: '#fff',
          color: C.text,
          fontSize: 24,
          fontWeight: 900,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 0 #cbd5e1',
        }}
      >
        {keyText}
      </div>
      <span style={{ color: '#ecfdf5', fontSize: 20, fontWeight: 800, whiteSpace: 'nowrap' }}>{sub}</span>
    </div>
  );
};

// Bars 3–13 (22 s, 660 frames): Continuous macOS browser showcase of all v0.10.0 Quick Peek upgrades!
export const V010ShowcaseScene: React.FC<{ copy: V010Copy }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const s = copy.showcase;

  // Beat-locked local frame markers (aligned 1:1 with scripts/make-music-v010.mjs!)
  const OPEN_AT = 28; // Right-click video directly into Split-Theatre
  const DRAG_START = 102;
  const DRAG_PEAK = 126;
  const DRAG_END = 148;
  const JUMP_TS_AT = 176; // Click 01:23 timestamp
  const FILTER_TOP_AT = 268;
  const FILTER_OP_AT = 312;
  const LOAD_MORE_AT = 344;
  const LIKE_AT = 382;
  const BLOCK_AT = 404;
  const STEP_PHOTO_AT = 432; // Press J -> Photo Split-Theatre
  const ZOOM_START = 478;
  const ZOOM_END = 504;
  const SLIDE2_AT = 516; // Press -> -> Slide 2/2
  const STEP_TEXT_AT = 552; // Press J -> Text-only centered Quick Peek
  const STEP_GIF_AT = 578; // Press J -> Auto-resume GIF Split-Theatre!
  const CLOSE_AT = 610; // 1-step Right-Click close -> 0px scroll lost

  const enter = pop(frame, 0, { damping: 15, stiffness: 200 });
  const openP = frame >= OPEN_AT ? pop(frame, OPEN_AT, { damping: 14, stiffness: 240 }) : 0;
  const closeP = frame >= CLOSE_AT ? pop(frame, CLOSE_AT, { damping: 15, stiffness: 260 }) : 0;
  const modalVisible = openP * (1 - closeP);

  // Active post mode inside Quick Peek: 'video' | 'photo' | 'text' | 'gif'
  const mode: 'video' | 'photo' | 'text' | 'gif' =
    frame < STEP_PHOTO_AT
      ? 'video'
      : frame < STEP_TEXT_AT
        ? 'photo'
        : frame < STEP_GIF_AT
          ? 'text'
          : 'gif';

  // Split-Theatre state smoothly transitions out on Text-only post and back in on GIF!
  const textDropP = frame >= STEP_TEXT_AT ? pop(frame, STEP_TEXT_AT, { damping: 15, stiffness: 230 }) : 0;
  const gifResumeP = frame >= STEP_GIF_AT ? pop(frame, STEP_GIF_AT, { damping: 14, stiffness: 240 }) : 0;
  const splitActiveP =
    frame < OPEN_AT
      ? 0
      : frame < STEP_TEXT_AT
        ? openP
        : frame < STEP_GIF_AT
          ? 1 - textDropP
          : gifResumeP;

  // Draggable vertical divider animation during Phase 2
  let leftW = 940;
  if (frame >= DRAG_START && frame < DRAG_PEAK) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_START, DRAG_PEAK], [0, 1], CLAMP));
    leftW = 940 + 136 * t;
  } else if (frame >= DRAG_PEAK && frame < DRAG_END) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_PEAK, DRAG_END], [0, 1], CLAMP));
    leftW = 1076 - 100 * t;
  } else if (frame >= DRAG_END) {
    leftW = 976;
  }
  const isDraggingDivider = frame >= DRAG_START && frame <= DRAG_END;

  const rightSplitLeft = 28 + leftW + 20;
  const rightSplitW = BW - 28 - rightSplitLeft;

  // Interpolate right panel between Split-Theatre position and Centered single-column position (on Text post)
  const panelLeft = interpolate(splitActiveP, [0, 1], [460, rightSplitLeft], CLAMP);
  const panelWidth = interpolate(splitActiveP, [0, 1], [840, rightSplitW], CLAMP);
  const panelTop = 74;
  const panelH = 804;

  // Video clock: jumps cleanly from ~0:19 -> 1:23 at JUMP_TS_AT!
  const videoClockSec = frame < JUMP_TS_AT ? 14 + frame / 30 : 83 + (frame - JUMP_TS_AT) / 30;
  const jumpPulse =
    frame >= JUMP_TS_AT && frame <= JUMP_TS_AT + 32
      ? interpolate(frame, [JUMP_TS_AT, JUMP_TS_AT + 5, JUMP_TS_AT + 22, JUMP_TS_AT + 32], [0, 1, 1, 0], CLAMP)
      : 0;

  // Photo zoom & slide state
  const photoSlideIdx = frame >= SLIDE2_AT ? 1 : 0;
  const photoZoom =
    mode !== 'photo'
      ? 1
      : frame < ZOOM_START
        ? 1
        : frame < SLIDE2_AT
          ? interpolate(easeInOutCubic(interpolate(frame, [ZOOM_START, ZOOM_END], [0, 1], CLAMP)), [0, 1], [1, 1.82], CLAMP)
          : 1;
  const photoPanX =
    mode === 'photo' && frame >= ZOOM_START && frame < SLIDE2_AT
      ? interpolate(easeInOutCubic(interpolate(frame, [ZOOM_START, ZOOM_END], [0, 1], CLAMP)), [0, 1], [0, -76], CLAMP)
      : 0;
  const photoPanY =
    mode === 'photo' && frame >= ZOOM_START && frame < SLIDE2_AT
      ? interpolate(easeInOutCubic(interpolate(frame, [ZOOM_START, ZOOM_END], [0, 1], CLAMP)), [0, 1], [0, -24], CLAMP)
      : 0;

  // Active comment filter chip
  const activeFilter: 'all' | 'top' | 'op' | 'media' | 'links' =
    frame < FILTER_TOP_AT
      ? 'all'
      : frame < FILTER_OP_AT
        ? 'top'
        : frame < LOAD_MORE_AT - 10
          ? 'op'
          : 'all';

  const loadedPage2 = frame >= LOAD_MORE_AT;
  const likedR1 = frame >= LIKE_AT;
  const blockedR3 = frame >= BLOCK_AT;

  const visibleReplies = (() => {
    let list = s.replies.filter((r) => (!r.isPaginated || loadedPage2) && !(r.id === 'r3' && blockedR3));
    if (activeFilter === 'op') list = list.filter((r) => r.isOp);
    if (activeFilter === 'top') list = [...list].sort((a, b) => b.likes - a.likes);
    return list;
  })();

  // Narrative caption index (0..6)
  const stepIdx =
    frame < OPEN_AT
      ? 0
      : frame < JUMP_TS_AT - 10
        ? 1
        : frame < FILTER_TOP_AT - 14
          ? 2
          : frame < STEP_PHOTO_AT
            ? 3
            : frame < STEP_TEXT_AT
              ? 4
              : frame < CLOSE_AT
                ? 5
                : 6;
  const stepStarts = [0, OPEN_AT, JUMP_TS_AT - 10, FILTER_TOP_AT - 14, STEP_PHOTO_AT, STEP_TEXT_AT, CLOSE_AT];
  const capP = pop(frame, stepStarts[stepIdx]!, { damping: 14, stiffness: 270 });

  // Cursor path (1920x1080 global coords) — pixel-aligned to ZH (1-line post) & EN (2-line post)
  const enY = copy.isZh ? 0 : 26;
  const tsX = BX + rightSplitLeft + (copy.isZh ? 159 : 187);
  const tsY = BY + 443 + enY;
  const topX = BX + rightSplitLeft + (copy.isZh ? 106 : 98);
  const filterY = BY + 365 + enY;
  const opX = BX + rightSplitLeft + (copy.isZh ? 178 : 150);
  const loadMoreX = BX + rightSplitLeft + 354;
  const loadMoreY = BY + 841;
  const likeX = BX + rightSplitLeft + 566;
  const likeY = BY + 415 + enY;
  const blockX = BX + rightSplitLeft + 654;
  const blockY = BY + 585 + enY;

  let curX = 1280;
  let curY = 740;
  let curOpacity = ramp(frame, 4, 8) * (1 - ramp(frame, 648, 10));
  if (frame < OPEN_AT + 24) {
    const t = easeInOutCubic(interpolate(frame, [4, OPEN_AT - 2], [0, 1], CLAMP));
    curX = 1280 + (960 - 1280) * t;
    curY = 740 + (565 - 740) * t;
  } else if (frame < DRAG_END + 10) {
    const t = easeInOutCubic(interpolate(frame, [74, DRAG_START - 2], [0, 1], CLAMP));
    const divX = BX + 28 + leftW + 10;
    const divY = BY + 476;
    curX = 960 + (divX - 960) * t;
    curY = 565 + (divY - 565) * t;
  } else if (frame < JUMP_TS_AT + 24) {
    const t = easeInOutCubic(interpolate(frame, [DRAG_END + 8, JUMP_TS_AT - 3], [0, 1], CLAMP));
    const fromX = BX + 28 + 976 + 10;
    curX = fromX + (tsX - fromX) * t;
    curY = BY + 476 + (tsY - (BY + 476)) * t;
  } else if (frame < FILTER_OP_AT - 14) {
    const t = easeInOutCubic(interpolate(frame, [242, FILTER_TOP_AT - 3], [0, 1], CLAMP));
    curX = tsX + (topX - tsX) * t;
    curY = tsY + (filterY - tsY) * t;
  } else if (frame < LOAD_MORE_AT - 16) {
    const t = easeInOutCubic(interpolate(frame, [FILTER_OP_AT - 14, FILTER_OP_AT - 2], [0, 1], CLAMP));
    curX = topX + (opX - topX) * t;
    curY = filterY;
  } else if (frame < LIKE_AT - 16) {
    const t = easeInOutCubic(interpolate(frame, [LOAD_MORE_AT - 16, LOAD_MORE_AT - 2], [0, 1], CLAMP));
    curX = opX + (loadMoreX - opX) * t;
    curY = filterY + (loadMoreY - filterY) * t;
  } else if (frame < BLOCK_AT - 12) {
    const t = easeInOutCubic(interpolate(frame, [LIKE_AT - 16, LIKE_AT - 2], [0, 1], CLAMP));
    curX = loadMoreX + (likeX - loadMoreX) * t;
    curY = loadMoreY + (likeY - loadMoreY) * t;
  } else if (frame < STEP_PHOTO_AT) {
    const t = easeInOutCubic(interpolate(frame, [BLOCK_AT - 12, BLOCK_AT - 2], [0, 1], CLAMP));
    curX = likeX + (blockX - likeX) * t;
    curY = likeY + (blockY - likeY) * t;
    curOpacity *= 1 - ramp(frame, STEP_PHOTO_AT - 6, 6);
  } else if (frame < CLOSE_AT - 18) {
    // Hide cursor cleanly during pure keyboard J / -> navigation so diagrams & GIF stay unobstructed
    curX = BX + 780;
    curY = BY + 290;
    curOpacity = 0;
  } else {
    const t = easeInOutCubic(interpolate(frame, [CLOSE_AT - 18, CLOSE_AT - 2], [0, 1], CLAMP));
    curX = BX + 780 + (BX + 700 - (BX + 780)) * t;
    curY = BY + 290 + (BY + 340 - (BY + 290)) * t;
    curOpacity *= ramp(frame, CLOSE_AT - 18, 7);
  }

  const toastP = frame >= CLOSE_AT + 6 ? pop(frame, CLOSE_AT + 6, { damping: 12, stiffness: 260 }) : 0;
  const blockToastP =
    frame >= BLOCK_AT && frame < STEP_PHOTO_AT
      ? interpolate(frame, [BLOCK_AT, BLOCK_AT + 5, STEP_PHOTO_AT - 6, STEP_PHOTO_AT], [0, 1, 1, 0], CLAMP)
      : 0;

  // Dock clock string
  const dockMm = Math.floor(videoClockSec / 60);
  const dockSs = String(Math.floor(videoClockSec) % 60).padStart(2, '0');
  const dockClock = `${dockMm}:${dockSs}`;
  const dockPct = Math.min(96, (videoClockSec / 145) * 100);

  const activeRightLabel = frame < 300 ? s.rightClickOpenHint : s.rightClickCloseHint;

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={1.06} />

      {/* Top narrative header */}
      <div
        style={{
          position: 'absolute',
          left: BX,
          right: BX,
          top: 26,
          height: 88,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <Kicker>{s.kicker}</Kicker>
          <div
            key={stepIdx}
            style={{
              fontSize: copy.isZh ? 38 : 34,
              fontWeight: 850,
              letterSpacing: copy.isZh ? '-0.02em' : '-0.025em',
              color: C.text,
              opacity: Math.min(1, capP * 2),
              transform: `translateY(${(1 - capP) * 12}px)`,
              whiteSpace: 'nowrap',
            }}
          >
            {s.captions[stepIdx]}
          </div>
        </div>

        <div
          key={`badge-${stepIdx}`}
          style={{
            background: stepIdx === 6 ? C.green : C.selected,
            color: stepIdx === 6 ? '#fff' : C.greenDeep,
            border: `2px solid ${stepIdx === 6 ? C.green : C.selectedBorder}`,
            fontSize: 21,
            fontWeight: 800,
            padding: '10px 22px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            boxShadow: '0 10px 26px -12px rgba(19,134,95,0.35)',
            transform: `scale(${0.88 + 0.12 * capP})`,
            flexShrink: 0,
          }}
        >
          {s.stepBadges[stepIdx]}
        </div>
      </div>

      {/* Main simulated macOS browser */}
      <div
        style={{
          position: 'absolute',
          left: BX,
          top: BY,
          width: BW,
          height: BH,
          borderRadius: 24,
          background: '#fff',
          border: `1.5px solid ${C.border}`,
          boxShadow: '0 48px 100px -28px rgba(23,43,36,0.35), 0 8px 24px rgba(23,43,36,0.08)',
          overflow: 'hidden',
          transform: `translateY(${(1 - enter) * 32}px) scale(${0.965 + 0.035 * enter})`,
        }}
      >
        {/* Browser chrome */}
        <div
          style={{
            height: CHROME_H,
            background: '#e8eeea',
            display: 'flex',
            alignItems: 'center',
            padding: '0 20px',
            gap: 16,
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            {['#ff5f57', '#febc2e', '#28c840'].map((col) => (
              <div key={col} style={{ width: 13, height: 13, borderRadius: 13, background: col }} />
            ))}
          </div>
          <div style={{ width: 500, height: 32, background: '#fff', borderRadius: 16, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 16, color: C.muted }}>
            <span style={{ color: C.text, fontWeight: 700 }}>x.com</span>/home
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                background: frame >= CLOSE_AT ? C.green : C.selected,
                color: frame >= CLOSE_AT ? '#fff' : C.greenDeep,
                border: `1.5px solid ${frame >= CLOSE_AT ? C.green : C.selectedBorder}`,
                fontSize: 15,
                fontWeight: 800,
                padding: '5px 14px',
                borderRadius: 999,
              }}
            >
              📌 {s.scrollIndicator}
            </div>
            <Logo size={30} />
          </div>
        </div>

        {/* Background X Home Timeline (NEVER MOVES 1px!) */}
        <div style={{ position: 'absolute', top: CHROME_H, left: 0, right: 0, bottom: 0, display: 'flex', justifyContent: 'center', background: '#fafcfb', zIndex: 1 }}>
          <div style={{ width: 780, background: '#fff', borderLeft: `1px solid ${C.border}`, borderRight: `1px solid ${C.border}`, padding: '18px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ paddingBottom: 14, borderBottom: `1px solid ${C.border}`, opacity: 0.55 }}>
              <TweetCard tw={s.timelineAbove} width={720} fontSize={18} lines={2} bare />
            </div>

            {/* Target Video Post #42 */}
            <div
              style={{
                padding: '18px 20px',
                borderRadius: 18,
                border: `2px solid ${frame >= 16 && frame < OPEN_AT + 8 ? C.green : frame >= CLOSE_AT ? C.green : C.border}`,
                background: frame >= CLOSE_AT ? C.selected : '#fff',
                boxShadow: frame >= 16 && frame < OPEN_AT + 8 ? `0 0 0 6px ${C.green}22` : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <Avatar a={s.videoPost.avatar} size={46} />
                <div>
                  <div style={{ fontSize: 19, fontWeight: 800, color: C.text }}>{s.videoPost.name}</div>
                  <div style={{ fontSize: 15, color: C.muted }}>
                    {s.videoPost.handle} · {s.videoPost.time}
                  </div>
                </div>
                <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 850, color: C.green, background: C.selected, padding: '4px 12px', borderRadius: 999 }}>
                  #42
                </span>
              </div>
              <div style={{ fontSize: 19, lineHeight: 1.42, color: C.text, marginBottom: 14 }}>{s.videoPost.text}</div>
              <div style={{ width: '100%', height: 320, borderRadius: 16, overflow: 'hidden' }}>
                <LiveMediaViewport frame={frame} title={s.videoTitle} sub={s.videoSub} clockSec={videoClockSec} totalSec={145} compact />
              </div>
            </div>

            <div style={{ paddingTop: 4, opacity: 0.52 }}>
              <TweetCard tw={s.timelineBelow} width={720} fontSize={18} lines={2} bare />
            </div>
          </div>
        </div>

        {/* Dimmed Backdrop */}
        {modalVisible > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              top: CHROME_H,
              left: 0,
              right: 0,
              bottom: 0,
              background: `rgba(14, 30, 24, ${0.52 * modalVisible})`,
              backdropFilter: modalVisible > 0.2 ? 'blur(4px)' : undefined,
              zIndex: 10,
            }}
          />
        ) : null}

        {/* LEFT SPLIT-THEATRE STAGE (Video / Photo / GIF) */}
        {modalVisible > 0.01 && splitActiveP > 0.02 ? (
          <div
            style={{
              position: 'absolute',
              left: 28,
              top: panelTop,
              width: leftW,
              height: panelH,
              borderRadius: 22,
              background: '#0b1914',
              border: `2px solid ${isDraggingDivider ? '#34d399' : C.green}`,
              boxShadow: '0 40px 90px -20px rgba(8, 22, 17, 0.62)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              opacity: Math.min(1, modalVisible * splitActiveP * 1.6),
              transform: `scale(${0.94 + 0.06 * Math.min(1, modalVisible * splitActiveP)})`,
              zIndex: 25,
            }}
          >
            {/* Theatre Top Pill Bar */}
            <div
              style={{
                height: 46,
                padding: '0 18px',
                background: 'rgba(11, 28, 22, 0.96)',
                borderBottom: '1px solid rgba(110, 231, 183, 0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Logo size={22} />
                <span style={{ fontSize: 15, fontWeight: 800, color: '#ecfdf5' }}>
                  {mode === 'photo'
                    ? s.photoSlides[photoSlideIdx]!.badge
                    : mode === 'gif'
                      ? s.gifTitle
                      : s.videoTitle}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {mode === 'video' ? (
                  <span
                    style={{
                      fontSize: 13.5,
                      fontWeight: 800,
                      color: '#ecfdf5',
                      background: 'rgba(19, 134, 95, 0.42)',
                      border: '1px solid rgba(52, 211, 153, 0.5)',
                      padding: '3px 11px',
                      borderRadius: 999,
                    }}
                  >
                    {s.autoUnmutePill}
                  </span>
                ) : null}
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: '#34d399',
                    background: 'rgba(52, 211, 153, 0.14)',
                    padding: '3px 10px',
                    borderRadius: 999,
                  }}
                >
                  {mode === 'photo' ? `${Math.round(photoZoom * 100)}%` : '● LIVE 0.0ms'}
                </span>
              </div>
            </div>

            {/* Theatre Viewport */}
            <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#07110d' }}>
              {mode === 'photo' ? (
                <>
                  <div
                    style={{
                      transform: `translate(${photoPanX}px, ${photoPanY}px) scale(${photoZoom})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <PhotoDiagramSlide
                      slideIdx={photoSlideIdx}
                      title={s.photoSlides[photoSlideIdx]!.title}
                      subtitle={s.photoSlides[photoSlideIdx]!.subtitle}
                      isZh={copy.isZh}
                    />
                  </div>
                  {/* Scrollable ALT caption overlay */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 18,
                      right: 18,
                      bottom: 34,
                      background: 'rgba(10, 20, 16, 0.84)',
                      border: '1px solid rgba(255,255,255,0.16)',
                      color: '#e6f5ee',
                      fontSize: 14,
                      fontWeight: 650,
                      padding: '8px 14px',
                      borderRadius: 10,
                    }}
                  >
                    {s.photoSlides[photoSlideIdx]!.alt}
                  </div>
                  {/* Slide dots */}
                  <div style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 8 }}>
                    {[0, 1].map((d) => (
                      <div
                        key={d}
                        style={{
                          width: d === photoSlideIdx ? 22 : 8,
                          height: 8,
                          borderRadius: 99,
                          background: d === photoSlideIdx ? '#34d399' : 'rgba(255,255,255,0.35)',
                        }}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <LiveMediaViewport
                  frame={frame}
                  title={mode === 'gif' ? s.gifTitle : s.videoTitle}
                  sub={s.videoSub}
                  clockSec={mode === 'gif' ? (frame % 180) / 30 : videoClockSec}
                  totalSec={mode === 'gif' ? 6 : 145}
                  isGif={mode === 'gif'}
                  highlightJump={mode === 'video' ? jumpPulse : 0}
                />
              )}
            </div>

            {/* Pro Bottom Control Dock */}
            <div
              style={{
                height: 66,
                padding: '0 16px',
                background: '#ffffff',
                borderTop: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexShrink: 0,
              }}
            >
              {mode === 'photo' ? (
                <>
                  <span style={{ fontSize: 14, fontWeight: 800, color: C.greenDeep, background: C.selected, padding: '6px 12px', borderRadius: 9 }}>
                    {photoSlideIdx + 1} / 2
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 800, color: C.text, background: C.subtle, padding: '6px 12px', borderRadius: 9, fontVariantNumeric: 'tabular-nums' }}>
                    🔍 {Math.round(photoZoom * 100)}%
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 750, color: C.muted, background: C.subtle, padding: '6px 11px', borderRadius: 9 }}>
                    ↻ 90°
                  </span>
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 750, color: C.text, background: C.subtle, border: `1px solid ${C.border}`, padding: '6px 12px', borderRadius: 9 }}>
                      📋 4K
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 750, color: C.text, background: C.subtle, border: `1px solid ${C.border}`, padding: '6px 12px', borderRadius: 9 }}>
                      ⛶ {s.dockFullscreen}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: C.greenDeep, background: C.selected, border: `1px solid ${C.selectedBorder}`, padding: '6px 12px', borderRadius: 9 }}>
                      ⤡ {s.dockShrink}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ width: 32, height: 32, borderRadius: 9, background: C.subtle, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 900, color: C.text }}>
                    ❚❚
                  </div>
                  {/* Volume slider visual */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.subtle, padding: '5px 10px', borderRadius: 9 }}>
                    <span style={{ fontSize: 14 }}>🔊</span>
                    <div style={{ width: 48, height: 5, background: C.border, borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{ width: '78%', height: '100%', background: C.green }} />
                    </div>
                  </div>
                  <div style={{ flex: 1, height: 6, background: C.border, borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${mode === 'gif' ? ((frame % 180) / 180) * 100 : dockPct}%`, height: '100%', background: C.green, borderRadius: 99 }} />
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 800, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>
                    {mode === 'gif' ? 'GIF' : `${dockClock} / 2:25`}
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: C.greenDeep, background: C.selected, padding: '6px 10px', borderRadius: 9 }}>
                    1.5×
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 750, color: C.text, background: C.subtle, border: `1px solid ${C.border}`, padding: '6px 10px', borderRadius: 9 }}>
                    📸 {s.dockCopyFrame}
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 750, color: C.text, background: C.subtle, border: `1px solid ${C.border}`, padding: '6px 10px', borderRadius: 9 }}>
                    ⧉ {s.dockOsPip}
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 750, color: C.text, background: C.subtle, border: `1px solid ${C.border}`, padding: '6px 10px', borderRadius: 9 }}>
                    ⛶ {s.dockFullscreen}
                  </span>
                </>
              )}
            </div>
          </div>
        ) : null}

        {/* DRAGGABLE VERTICAL SPLIT DIVIDER */}
        {modalVisible > 0.01 && splitActiveP > 0.5 ? (
          <div
            style={{
              position: 'absolute',
              left: 28 + leftW + 4,
              top: panelTop,
              width: 12,
              height: panelH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 28,
              opacity: Math.min(1, modalVisible * splitActiveP),
            }}
          >
            <div
              style={{
                width: isDraggingDivider ? 7 : 5,
                height: isDraggingDivider ? 112 : 76,
                borderRadius: 99,
                background: isDraggingDivider ? '#34d399' : 'rgba(255,255,255,0.72)',
                boxShadow: isDraggingDivider ? '0 0 22px rgba(52,211,153,0.9)' : '0 4px 12px rgba(0,0,0,0.28)',
              }}
            />
          </div>
        ) : null}

        {/* RIGHT QUICK PEEK COLUMN (or Centered Single-Column on Text Post) */}
        {modalVisible > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              left: panelLeft,
              top: panelTop,
              width: panelWidth,
              height: panelH,
              borderRadius: 22,
              background: '#fff',
              border: `1.5px solid ${C.selectedBorder}`,
              boxShadow: '0 40px 90px -20px rgba(14,32,25,0.45)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              opacity: Math.min(1, modalVisible * 1.8),
              transform: `scale(${0.92 + 0.08 * modalVisible})`,
              zIndex: 22,
            }}
          >
            {/* Header */}
            <div
              style={{
                height: 56,
                padding: '0 20px',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                background: '#fafcfb',
                flexShrink: 0,
              }}
            >
              <Logo size={24} />
              <span style={{ fontSize: 18, fontWeight: 850, color: C.text }}>{s.windowTitle}</span>
              <span style={{ background: C.selected, color: C.greenDeep, border: `1px solid ${C.selectedBorder}`, fontSize: 13, fontWeight: 800, padding: '3px 10px', borderRadius: 999 }}>
                {mode === 'video' ? '#42' : mode === 'photo' ? '#43' : mode === 'text' ? '#44' : '#45'}
              </span>
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 750, color: C.muted, background: '#fff', border: `1px solid ${C.border}`, padding: '3px 9px', borderRadius: 8 }}>
                  J / K
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 99, background: C.subtle, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: C.muted }}>
                  ×
                </div>
              </div>
            </div>

            {/* Body */}
            <div style={{ flex: 1, padding: '18px 22px', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 14, position: 'relative' }}>
              {/* Post Author + Body */}
              {(() => {
                const post =
                  mode === 'video'
                    ? s.videoPost
                    : mode === 'photo'
                      ? s.photoPost
                      : mode === 'text'
                        ? s.textPost
                        : s.gifPost;
                return (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Avatar a={post.avatar} size={44} />
                      <div>
                        <div style={{ fontSize: 18, fontWeight: 850, color: C.text }}>{post.name}</div>
                        <div style={{ fontSize: 14, color: C.muted }}>
                          {post.handle} · {post.time}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: mode === 'text' ? 23 : 18, lineHeight: 1.48, color: C.text, marginTop: 12, fontWeight: mode === 'text' ? 600 : 500 }}>
                      {post.text}
                    </div>
                  </div>
                );
              })()}

              {/* Compact 1-line media placeholder in Split-Theatre (puts replies immediately above fold!) */}
              {mode !== 'text' ? (
                <div
                  style={{
                    height: 44,
                    borderRadius: 12,
                    border: `1.5px dashed ${C.selectedBorder}`,
                    background: C.selected,
                    padding: '0 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ fontSize: 14.5, fontWeight: 800, color: C.greenDeep }}>
                    {mode === 'photo' ? s.photoPlaceholder : s.compactPlaceholder}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: C.green, background: '#fff', border: `1px solid ${C.selectedBorder}`, padding: '3px 10px', borderRadius: 999 }}>
                    {s.dockBackBtn}
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    marginTop: 14,
                    padding: '18px 20px',
                    borderRadius: 16,
                    background: C.subtle,
                    border: `1px solid ${C.border}`,
                    color: C.muted,
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  {copy.isZh
                    ? '✨ 纯文字帖自动回归居中阅读，再按 J 遇到媒体帖将自动切回分栏剧场'
                    : '✨ Text-only posts center cleanly — press J again and Split-Theatre resumes automatically'}
                </div>
              )}

              {/* Comments Section (Rich Interactive Demo on Video Mode, Clean Summary on Photo/GIF) */}
              {mode === 'video' ? (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${C.border}`, paddingTop: 12, minHeight: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 16.5, fontWeight: 850, color: C.text }}>{s.cleanRepliesTitle}</span>
                    <span style={{ fontSize: 13, fontWeight: 800, color: C.greenDeep, background: C.selected, padding: '4px 10px', borderRadius: 999 }}>
                      {s.hiddenSpamPill}
                    </span>
                  </div>

                  {/* 0-API Local Filter Chips */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {s.filters.map((f) => {
                      const active = f.key === activeFilter;
                      return (
                        <div
                          key={f.key}
                          style={{
                            fontSize: 13.5,
                            fontWeight: 800,
                            padding: '5px 12px',
                            borderRadius: 999,
                            background: active ? C.green : C.subtle,
                            color: active ? '#fff' : C.muted,
                            border: `1px solid ${active ? C.green : C.border}`,
                          }}
                        >
                          {f.label}
                        </div>
                      );
                    })}
                  </div>

                  {/* Replies List */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1, overflow: 'hidden' }}>
                    {visibleReplies.map((rep) => {
                      const isHoveredLike = rep.id === 'r1' && frame >= LIKE_AT - 18 && frame < BLOCK_AT - 8;
                      const isHoveredBlock = rep.id === 'r3' && frame >= BLOCK_AT - 14 && frame < BLOCK_AT;
                      const showQuickActions = isHoveredLike || isHoveredBlock || (rep.id === 'r1' && likedR1);
                      const count = rep.likes + (rep.id === 'r1' && likedR1 ? 1 : 0);
                      const parts = rep.timestamp ? rep.tw.text.split(rep.timestamp) : [rep.tw.text];
                      return (
                        <div
                          key={rep.id}
                          style={{
                            padding: '11px 14px',
                            borderRadius: 14,
                            background: isHoveredLike || isHoveredBlock ? C.selected : '#fafcfb',
                            border: `1.5px solid ${isHoveredLike || isHoveredBlock ? C.green : C.border}`,
                            display: 'flex',
                            gap: 11,
                          }}
                        >
                          <Avatar a={rep.tw.avatar} size={36} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 15, fontWeight: 800, color: C.text }}>{rep.tw.name}</span>
                              {rep.isOp ? (
                                <span style={{ fontSize: 11.5, fontWeight: 850, color: C.greenDeep, background: C.selected, padding: '1px 7px', borderRadius: 99 }}>
                                  OP
                                </span>
                              ) : null}
                              <span style={{ fontSize: 13, color: C.muted }}>{rep.tw.time}</span>

                              {/* Hover Quick Actions */}
                              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, opacity: showQuickActions ? 1 : 0.78 }}>
                                <span
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 800,
                                    color: rep.id === 'r1' && likedR1 ? '#e11d48' : C.muted,
                                    background: rep.id === 'r1' && likedR1 ? '#ffe4e6' : '#fff',
                                    border: `1px solid ${rep.id === 'r1' && likedR1 ? '#fda4af' : C.border}`,
                                    padding: '2px 8px',
                                    borderRadius: 99,
                                  }}
                                >
                                  {rep.id === 'r1' && likedR1 ? '❤️' : '🤍'} {count}
                                </span>
                                <span style={{ fontSize: 12.5, background: '#fff', border: `1px solid ${C.border}`, padding: '2px 7px', borderRadius: 99 }}>🏷️</span>
                                <span
                                  style={{
                                    fontSize: 12.5,
                                    background: isHoveredBlock ? C.dangerBg : '#fff',
                                    border: `1px solid ${isHoveredBlock ? C.danger : C.border}`,
                                    padding: '2px 7px',
                                    borderRadius: 99,
                                  }}
                                >
                                  🚫
                                </span>
                              </div>
                            </div>

                            <div style={{ fontSize: 15.5, lineHeight: 1.42, color: C.text, marginTop: 4 }}>
                              {rep.timestamp && parts.length === 2 ? (
                                <>
                                  {parts[0]}
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      background: frame >= JUMP_TS_AT && frame < JUMP_TS_AT + 45 ? C.green : C.selected,
                                      color: frame >= JUMP_TS_AT && frame < JUMP_TS_AT + 45 ? '#fff' : C.greenDeep,
                                      border: `1px solid ${C.green}`,
                                      fontSize: 14,
                                      fontWeight: 850,
                                      padding: '1px 9px',
                                      borderRadius: 8,
                                      margin: '0 3px',
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    ▶ {rep.timestamp}
                                  </span>
                                  {parts[1]}
                                </>
                              ) : (
                                rep.tw.text
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination button */}
                  {!loadedPage2 && activeFilter === 'all' ? (
                    <div
                      style={{
                        height: 38,
                        borderRadius: 11,
                        border: `1.5px solid ${C.selectedBorder}`,
                        background: C.selected,
                        color: C.greenDeep,
                        fontSize: 14,
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      ↓ {s.loadMoreBtn}
                    </div>
                  ) : null}
                </div>
              ) : mode === 'photo' || mode === 'gif' ? (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 16.5, fontWeight: 850, color: C.text }}>{s.cleanRepliesTitle}</span>
                    <span style={{ fontSize: 13, fontWeight: 800, color: C.greenDeep, background: C.selected, padding: '4px 10px', borderRadius: 999 }}>
                      {copy.isZh ? '按需加载 · 0 自动请求' : 'On-Demand · 0 Auto API'}
                    </span>
                  </div>
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: 14,
                      background: C.selected,
                      border: `1.5px solid ${C.selectedBorder}`,
                      color: C.greenDeep,
                      fontSize: 15,
                      fontWeight: 800,
                      textAlign: 'center',
                    }}
                  >
                    💬 {copy.isZh ? '点击加载净化评论（按需触发，绝不浪费配额）' : 'Click to load purified replies (strictly on-demand)'}
                  </div>
                </div>
              ) : null}

              {/* Inline Block + Undo Toast */}
              {blockToastP > 0.02 ? (
                <div
                  style={{
                    position: 'absolute',
                    left: 22,
                    right: 22,
                    bottom: 16,
                    background: C.text,
                    color: '#fff',
                    fontSize: 15,
                    fontWeight: 800,
                    padding: '10px 18px',
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    opacity: blockToastP,
                    boxShadow: '0 14px 30px rgba(0,0,0,0.32)',
                  }}
                >
                  <span>🚫 {s.blockUndoToast}</span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Keyboard Shortcut Keycap HUDs */}
        <KeycapBadge keyText="J" sub={copy.isZh ? '下一条 → 自动打开大图剧场' : 'Next Post → Auto Photo Theatre'} age={frame - STEP_PHOTO_AT} />
        <KeycapBadge keyText="→" sub={copy.isZh ? '切换第 2 张 4K 原图' : 'Next 4K Slide (2 / 2)'} age={frame - SLIDE2_AT} />
        <KeycapBadge keyText="J" sub={copy.isZh ? '纯文字帖 → 自动居中' : 'Text Post → Centered View'} age={frame - STEP_TEXT_AT} />
        <KeycapBadge keyText="J" sub={copy.isZh ? '遇到 GIF / 视频 → 自动续接分栏' : 'GIF / Video → Auto Split-Theatre'} age={frame - STEP_GIF_AT} />

        {/* Post-Close Confirmation Toast + 4 Trust Pills */}
        {toastP > 0.02 ? (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 28,
              transform: `translate(-50%, ${(1 - toastP) * 26}px) scale(${0.9 + 0.1 * toastP})`,
              opacity: Math.min(1, toastP * 2),
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
              zIndex: 45,
            }}
          >
            <div
              style={{
                background: C.green,
                color: '#fff',
                fontSize: 22,
                fontWeight: 850,
                padding: '13px 28px',
                borderRadius: 999,
                boxShadow: `0 22px 44px -12px ${C.green}99`,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                whiteSpace: 'nowrap',
              }}
            >
              <span>✓</span>
              {s.scrollPreservedToast}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {s.trustPills.map((tp) => (
                <span
                  key={tp}
                  style={{
                    background: '#fff',
                    color: C.text,
                    border: `1.5px solid ${C.selectedBorder}`,
                    fontSize: 16,
                    fontWeight: 800,
                    padding: '7px 15px',
                    borderRadius: 999,
                    boxShadow: '0 8px 20px rgba(23,43,36,0.12)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tp}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Animated Cursor */}
      <Cursor
        x={curX}
        y={curY}
        opacity={curOpacity}
        clickAt={[JUMP_TS_AT, FILTER_TOP_AT, FILTER_OP_AT, LOAD_MORE_AT, LIKE_AT, BLOCK_AT]}
        rightClickAt={[OPEN_AT, CLOSE_AT]}
        clickLabel={frame < 220 ? s.clickLabel : undefined}
        rightClickLabel={activeRightLabel}
      />
    </AbsoluteFill>
  );
};

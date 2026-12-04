import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Cursor, Kicker, Logo } from '../brand';
import type { CopyBundle } from '../i18n';
import { CLAMP, easeInOutCubic, pop, ramp } from '../timing';
import { Avatar, TweetCard } from '../tweet';

const BX = 80;
const BY = 132;
const BW = 1760;
const BH = 904;
const CHROME_H = 52;

/** Continuously animated mock video canvas — driven purely by scene frame so handoff is truly 0.0ms uninterrupted. */
const LiveVideoContent: React.FC<{
  frame: number;
  title: string;
  sub: string;
  compact?: boolean;
}> = ({ frame, title, sub, compact }) => {
  const secs = 14 + frame / 30;
  const whole = Math.floor(secs);
  const mm = Math.floor(whole / 60);
  const ss = String(whole % 60).padStart(2, '0');
  const progress = Math.min(0.95, 0.24 + (frame / 300) * 0.56);
  const phase = frame * 0.11;

  const bars = Array.from({ length: 22 }, (_, i) => {
    const h = 24 + 54 * (0.5 + 0.5 * Math.sin(phase + i * 0.48)) * (0.65 + 0.35 * Math.cos(phase * 0.6 - i * 0.3));
    return h;
  });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'linear-gradient(135deg, #0d241c 0%, #123b2c 48%, #0a1b16 100%)',
        position: 'relative',
        isolation: 'isolate',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: compact ? 16 : 24,
        boxSizing: 'border-box',
      }}
    >
      {/* Subtle animated radar grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(110, 231, 183, 0.22) 1.5px, transparent 1.5px)',
          backgroundSize: '28px 28px',
          transform: `translateX(${-(frame * 1.6) % 28}px)`,
        }}
      />
      {/* Glowing emerald orb moving smoothly */}
      <div
        style={{
          position: 'absolute',
          width: compact ? 220 : 380,
          height: compact ? 220 : 380,
          borderRadius: 999,
          background: 'radial-gradient(circle, rgba(20,184,129,0.42) 0%, rgba(20,184,129,0) 70%)',
          left: `${48 + Math.sin(phase * 0.5) * 18}%`,
          top: `${46 + Math.cos(phase * 0.4) * 14}%`,
          transform: 'translate(-50%, -50%)',
        }}
      />

      {/* Top overlay row */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: 99, background: '#34d399', boxShadow: '0 0 12px #34d399' }} />
          <span style={{ color: '#e6f7ef', fontSize: compact ? 15 : 20, fontWeight: 750, letterSpacing: '-0.01em' }}>{title}</span>
        </div>
        <span
          style={{
            background: 'rgba(16, 185, 129, 0.2)',
            border: '1px solid rgba(110, 231, 183, 0.4)',
            color: '#a7f3d0',
            fontSize: compact ? 12 : 15,
            fontWeight: 800,
            padding: compact ? '3px 9px' : '5px 12px',
            borderRadius: 999,
          }}
        >
          {sub} · 60fps
        </span>
      </div>

      {/* Animated waveform equalizer bars */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: compact ? 6 : 10,
          height: compact ? 86 : 160,
        }}
      >
        {bars.map((h, i) => (
          <div
            key={i}
            style={{
              width: compact ? 9 : 16,
              height: `${h}%`,
              borderRadius: 99,
              background: i % 3 === 0 ? '#34d399' : 'rgba(167, 243, 208, 0.72)',
              boxShadow: i % 3 === 0 ? '0 0 16px rgba(52,211,153,0.45)' : 'none',
            }}
          />
        ))}
      </div>

      {/* Bottom time + mini progress line */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ color: '#d1fae5', fontSize: compact ? 13 : 16, fontWeight: 750, fontVariantNumeric: 'tabular-nums' }}>
          {mm}:{ss} / 0:58
        </span>
        <div style={{ flex: 1, height: compact ? 5 : 7, background: 'rgba(255,255,255,0.18)', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ width: `${progress * 100}%`, height: '100%', background: '#34d399', borderRadius: 99 }} />
        </div>
      </div>
    </div>
  );
};

// Bars 11–15 (10 s, 300 f): CLIMAX — Right-Click Quick Peek → Scroll Replies → 0.0ms Left Floating PiP → Split-Theatre Expand → Right-Click Close (0px scroll lost).
export const QuickPeekScene: React.FC<{ copy: CopyBundle }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const q = copy.quickPeek;

  // Beat-synced key frames (aligned with scripts/make-music.mjs SFX!)
  const OPEN_AT = 33; // Bar 11 beat 2.2: Right-click opens Quick Peek
  const SCROLL_START = 104;
  const FLOAT_AT = 126; // Bar 13 beat 0.4: Inline video detaches & glides to left floating PiP
  const SCROLL_END = 160;
  const EXPAND_AT = 189; // Bar 14 beat 0.6: Click Expand → Split-Theatre
  const CLOSE_AT = 258; // Bar 15 beat 1.2: Right-click closes Quick Peek cleanly

  const enter = pop(frame, 0, { damping: 15, stiffness: 200 });
  const openP = frame >= OPEN_AT ? pop(frame, OPEN_AT, { damping: 14, stiffness: 250 }) : 0;
  const floatP = frame >= FLOAT_AT ? pop(frame, FLOAT_AT, { damping: 14, stiffness: 210 }) : 0;
  const expandP = frame >= EXPAND_AT ? pop(frame, EXPAND_AT, { damping: 14, stiffness: 200 }) : 0;
  const closeP = frame >= CLOSE_AT ? pop(frame, CLOSE_AT, { damping: 15, stiffness: 260 }) : 0;
  const toastP = frame >= CLOSE_AT + 6 ? pop(frame, CLOSE_AT + 6, { damping: 12, stiffness: 260 }) : 0;

  const modalVisible = openP * (1 - closeP);
  const scrollY = easeInOutCubic(interpolate(frame, [SCROLL_START, SCROLL_END], [0, 1], CLAMP)) * 370;

  // Step indicator (0..4)
  const stepIdx = frame < OPEN_AT ? 0 : frame < FLOAT_AT - 8 ? 1 : frame < EXPAND_AT - 4 ? 2 : frame < CLOSE_AT ? 3 : 4;
  const stepStart = [0, OPEN_AT, FLOAT_AT - 8, EXPAND_AT - 4, CLOSE_AT][stepIdx];
  const capP = pop(frame, stepStart, { damping: 14, stiffness: 270 });

  // Quick Peek modal geometry inside browser (1760 x 904)
  const modalLeftBase = interpolate(floatP, [0, 1], [460, 580], CLAMP);
  const modalLeft = interpolate(expandP, [0, 1], [modalLeftBase, 962], CLAMP);
  const modalWidth = interpolate(expandP, [0, 1], [840, 760], CLAMP);
  const modalTop = 74;
  const modalHeight = 804;

  // Detached Floating Video / Split-Theatre geometry inside browser (1760 x 904)
  // Starts right where the inline video sat inside the Quick Peek modal at FLOAT_AT, glides smoothly left, then expands to Split-Theatre!
  const pipX0 = 492;
  const pipY0 = 152;
  const pipW0 = 776;
  const pipH0 = 330;

  const pipX1 = 44;
  const pipY1 = 198;
  const pipW1 = 496;
  const pipH1 = 382;

  const pipX2 = 38;
  const pipY2 = 96;
  const pipW2 = 890;
  const pipH2 = 762;

  const pipX = interpolate(expandP, [0, 1], [interpolate(floatP, [0, 1], [pipX0, pipX1], CLAMP), pipX2], CLAMP);
  const pipY = interpolate(expandP, [0, 1], [interpolate(floatP, [0, 1], [pipY0, pipY1], CLAMP), pipY2], CLAMP);
  const pipW = interpolate(expandP, [0, 1], [interpolate(floatP, [0, 1], [pipW0, pipW1], CLAMP), pipW2], CLAMP);
  const pipH = interpolate(expandP, [0, 1], [interpolate(floatP, [0, 1], [pipH0, pipH1], CLAMP), pipH2], CLAMP);

  // Cursor path (full 1920x1080 coords)
  // 1. Move to timeline post center (960, 560) and right-click at OPEN_AT (33)
  // 2. Move into Quick Peek replies (1080, 680) during scroll (104..160)
  // 3. Move to Floating PiP's Expand button: BX + pipX1 + 318 = 80 + 44 + 318 = 442, BY + pipY1 + pipH1 - 36 = 132 + 198 + 346 = 676 → click at EXPAND_AT (189)
  // 4. Move onto expanded video (520, 520) and right-click at CLOSE_AT (258)
  const curOpacity = ramp(frame, 4, 8) * (1 - ramp(frame, 286, 12));
  let curX = 1280;
  let curY = 740;
  if (frame < OPEN_AT + 18) {
    const t = easeInOutCubic(interpolate(frame, [4, OPEN_AT - 3], [0, 1], CLAMP));
    curX = 1280 + (960 - 1280) * t;
    curY = 740 + (540 - 740) * t;
  } else if (frame < SCROLL_END) {
    const t = easeInOutCubic(interpolate(frame, [82, SCROLL_START], [0, 1], CLAMP));
    curX = 960 + (1120 - 960) * t;
    curY = 540 + (680 - 540) * t;
  } else if (frame < EXPAND_AT + 16) {
    const t = easeInOutCubic(interpolate(frame, [158, EXPAND_AT - 3], [0, 1], CLAMP));
    curX = 1120 + (454 - 1120) * t;
    curY = 680 + (678 - 680) * t;
  } else {
    const t = easeInOutCubic(interpolate(frame, [224, CLOSE_AT - 3], [0, 1], CLAMP));
    curX = 454 + (540 - 454) * t;
    curY = 678 + (510 - 678) * t;
  }

  const rightClickLabel = frame < 150 ? q.rightClickHint : q.rightClickCloseHint;
  const secs = 14 + frame / 30;
  const clockStr = `0:${String(Math.floor(secs)).padStart(2, '0')}`;
  const scrubberPct = Math.min(95, 24 + (frame / 300) * 56);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={1.05} />

      {/* Top narrative header strip (clean single-row, zero crowding) */}
      <div
        style={{
          position: 'absolute',
          left: BX,
          right: BX,
          top: 28,
          height: 86,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Kicker>{q.kicker}</Kicker>
          <div
            key={stepIdx}
            style={{
              fontSize: copy.isZh ? 40 : 37,
              fontWeight: 850,
              letterSpacing: copy.isZh ? '-0.02em' : '-0.03em',
              color: C.text,
              opacity: Math.min(1, capP * 2),
              transform: `translateY(${(1 - capP) * 14}px)`,
            }}
          >
            {q.captions[stepIdx]}
          </div>
        </div>

        {/* Active step pill */}
        <div
          key={`pill-${stepIdx}`}
          style={{
            background: C.selected,
            color: C.greenDeep,
            border: `2px solid ${C.selectedBorder}`,
            fontSize: 22,
            fontWeight: 800,
            padding: '10px 22px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            boxShadow: '0 10px 26px -12px rgba(19,134,95,0.35)',
            transform: `scale(${0.88 + 0.12 * capP})`,
          }}
        >
          {q.stepBadges[stepIdx]}
        </div>
      </div>

      {/* Main full-stage simulated macOS browser */}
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
          transform: `translateY(${(1 - enter) * 36}px) scale(${0.96 + 0.04 * enter})`,
        }}
      >
        {/* Browser chrome */}
        <div style={{ height: CHROME_H, background: '#e8eeea', display: 'flex', alignItems: 'center', padding: '0 20px', gap: 16, borderBottom: `1px solid ${C.border}` }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {['#ff5f57', '#febc2e', '#28c840'].map((col) => (
              <div key={col} style={{ width: 13, height: 13, borderRadius: 13, background: col }} />
            ))}
          </div>
          <div style={{ width: 520, height: 32, background: '#fff', borderRadius: 16, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 16, color: C.muted }}>
            <span style={{ color: C.text, fontWeight: 700 }}>x.com</span>/home
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 }}>
            {/* Locked Scroll Position Indicator */}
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
              📌 {q.scrollIndicator}
            </div>
            <Logo size={30} />
          </div>
        </div>

        {/* Background X Home Timeline (NEVER MOVES 1px!) */}
        <div style={{ position: 'absolute', top: CHROME_H, left: 0, right: 0, bottom: 0, display: 'flex', justifyContent: 'center', background: '#fafcfb', zIndex: 1, isolation: 'isolate' }}>
          {/* Center X timeline column */}
          <div style={{ width: 780, background: '#fff', borderLeft: `1px solid ${C.border}`, borderRight: `1px solid ${C.border}`, padding: '18px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Post above */}
            <div style={{ paddingBottom: 16, borderBottom: `1px solid ${C.border}`, opacity: 0.55 }}>
              <TweetCard tw={copy.xray.normalPost} width={720} fontSize={18} lines={2} bare />
            </div>

            {/* Target focal video post on timeline (#42) */}
            <div
              style={{
                padding: '18px 20px',
                borderRadius: 18,
                border: `2px solid ${frame >= 22 && frame < OPEN_AT + 8 ? C.green : C.border}`,
                background: frame >= CLOSE_AT ? C.selected : '#fff',
                boxShadow: frame >= 22 && frame < OPEN_AT + 8 ? `0 0 0 6px ${C.green}22` : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <Avatar a={q.postAuthor.avatar} size={46} />
                <div>
                  <div style={{ fontSize: 19, fontWeight: 800, color: C.text }}>{q.postAuthor.name}</div>
                  <div style={{ fontSize: 15, color: C.muted }}>{q.postAuthor.handle} · {q.postAuthor.time}</div>
                </div>
                <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 800, color: C.green, background: C.selected, padding: '4px 11px', borderRadius: 999 }}>
                  #42
                </span>
              </div>
              <div style={{ fontSize: 19, lineHeight: 1.42, color: C.text, marginBottom: 14 }}>{q.postAuthor.text}</div>
              <div style={{ width: '100%', height: 320, borderRadius: 16, overflow: 'hidden' }}>
                <LiveVideoContent frame={frame} title={q.videoTitle} sub={q.videoSub} compact />
              </div>
            </div>

            {/* Post below */}
            <div style={{ paddingTop: 4, opacity: 0.5 }}>
              <TweetCard tw={q.replies[0]} width={720} fontSize={18} lines={2} bare />
            </div>
          </div>
        </div>

        {/* Dimmed backdrop when Quick Peek is open */}
        {modalVisible > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              top: CHROME_H,
              left: 0,
              right: 0,
              bottom: 0,
              background: `rgba(18, 36, 29, ${0.46 * modalVisible})`,
              backdropFilter: modalVisible > 0.2 ? 'blur(3px)' : undefined,
              zIndex: 10,
            }}
          />
        ) : null}

        {/* Quick Peek Modal Window */}
        {modalVisible > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              left: modalLeft,
              top: modalTop,
              width: modalWidth,
              height: modalHeight,
              borderRadius: 22,
              background: '#fff',
              border: `1.5px solid ${C.selectedBorder}`,
              boxShadow: '0 40px 90px -20px rgba(14,32,25,0.45)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              opacity: Math.min(1, modalVisible * 1.8),
              transform: `scale(${0.9 + 0.1 * modalVisible})`,
              zIndex: 20,
              isolation: 'isolate',
            }}
          >
            {/* Quick Peek Header */}
            <div
              style={{
                height: 60,
                padding: '0 22px',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                background: '#fafcfb',
                flexShrink: 0,
                zIndex: 4,
              }}
            >
              <Logo size={26} />
              <span style={{ fontSize: 19, fontWeight: 800, color: C.text }}>{q.windowTitle}</span>
              <span
                style={{
                  background: C.selected,
                  color: C.greenDeep,
                  border: `1px solid ${C.selectedBorder}`,
                  fontSize: 14,
                  fontWeight: 800,
                  padding: '4px 11px',
                  borderRadius: 999,
                }}
              >
                ⚡ {q.zeroMsBadge}
              </span>
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 14, color: C.muted, fontWeight: 650 }}>ESC / Right-Click</span>
                <div style={{ width: 30, height: 30, borderRadius: 99, background: C.subtle, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: C.muted }}>
                  ×
                </div>
              </div>
            </div>

            {/* Scrollable Quick Peek body */}
            <div style={{ position: 'relative', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '20px 26px 36px', transform: `translateY(${-scrollY}px)` }}>
                {/* OP Author + Text */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar a={q.postAuthor.avatar} size={48} />
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: C.text }}>{q.postAuthor.name}</div>
                    <div style={{ fontSize: 16, color: C.muted }}>{q.postAuthor.handle} · {q.postAuthor.time}</div>
                  </div>
                </div>
                <div style={{ fontSize: 20, lineHeight: 1.46, color: C.text, marginTop: 12 }}>{q.postAuthor.text}</div>

                {/* Inline video slot (becomes equal-height placeholder once detached to left floating PiP!) */}
                <div
                  style={{
                    position: 'relative',
                    marginTop: 16,
                    width: '100%',
                    height: 332,
                    borderRadius: 16,
                    overflow: 'hidden',
                    border: frame >= FLOAT_AT ? `2px dashed ${C.selectedBorder}` : 'none',
                    background: frame >= FLOAT_AT ? C.selected : '#0d241c',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    paddingBottom: 28,
                    boxSizing: 'border-box',
                  }}
                >
                  {frame < FLOAT_AT ? (
                    <div style={{ position: 'absolute', inset: 0 }}>
                      <LiveVideoContent frame={frame} title={q.videoTitle} sub={q.videoSub} />
                    </div>
                  ) : (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: C.greenDeep, background: '#fff', border: `1px solid ${C.selectedBorder}`, padding: '8px 18px', borderRadius: 999 }}>
                      <span style={{ fontSize: 20, fontWeight: 800 }}>↙</span>
                      <span style={{ fontSize: 17, fontWeight: 800 }}>{q.pipPlayingHere}</span>
                    </div>
                  )}
                </div>

                {/* Purified Replies Section */}
                <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <span style={{ fontSize: 18, fontWeight: 850, color: C.text }}>{q.cleanRepliesTitle}</span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: C.greenDeep, background: C.selected, padding: '5px 12px', borderRadius: 999 }}>
                      {q.hiddenSpamBar}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {q.replies.map((rep, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '15px 18px',
                          borderRadius: 16,
                          background: '#fafcfb',
                          border: `1px solid ${C.border}`,
                        }}
                      >
                        <TweetCard tw={rep} width={modalWidth - 92} fontSize={18} lines={2} bare />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Sticky Floating Video Player → Expands into Split-Theatre Mode! */}
        {frame >= FLOAT_AT && modalVisible > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              left: pipX,
              top: pipY,
              width: pipW,
              height: pipH,
              borderRadius: 22,
              background: '#10201a',
              border: `2px solid ${expandP > 0.2 ? '#34d399' : C.green}`,
              boxShadow: '0 38px 86px -18px rgba(10, 28, 22, 0.58)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              opacity: Math.min(1, modalVisible * 1.8),
              zIndex: 30,
              isolation: 'isolate',
            }}
          >
            {/* Floating Header Pill (lights up brightly in Split-Theatre mode) */}
            <div
              style={{
                height: 44,
                padding: '0 16px',
                background: 'rgba(13, 36, 28, 0.96)',
                borderBottom: '1px solid rgba(110, 231, 183, 0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <Logo size={20} />
                <span style={{ fontSize: 14, fontWeight: 800, color: '#ecfdf5' }}>
                  {expandP > 0.4 ? q.splitTheatreTag : q.zeroMsBadge}
                </span>
              </div>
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
                ● LIVE 0.0ms
              </span>
            </div>

            {/* Uninterrupted video viewport */}
            <div style={{ flex: 1, minHeight: 0 }}>
              <LiveVideoContent frame={frame} title={q.videoTitle} sub={q.videoSub} compact={expandP < 0.3} />
            </div>

            {/* Physically Isolated Bottom Control Dock (v0.7.1 signature feature) */}
            <div
              style={{
                height: 68,
                padding: '0 16px',
                background: '#ffffff',
                borderTop: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flexShrink: 0,
              }}
            >
              <div style={{ width: 34, height: 34, borderRadius: 10, background: C.subtle, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800, color: C.text }}>
                ❚❚
              </div>
              <div style={{ flex: 1, height: 6, background: C.border, borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ width: `${scrubberPct}%`, height: '100%', background: C.green, borderRadius: 99 }} />
              </div>
              <span style={{ fontSize: 14, fontWeight: 750, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{clockStr}</span>

              {/* Expand / Restore Split-Theatre CTA button */}
              <div
                style={{
                  background: expandP > 0.3 ? C.selected : C.green,
                  color: expandP > 0.3 ? C.greenDeep : '#fff',
                  border: `1.5px solid ${C.green}`,
                  fontSize: 15,
                  fontWeight: 800,
                  padding: '8px 14px',
                  borderRadius: 10,
                  whiteSpace: 'nowrap',
                  boxShadow: expandP < 0.3 ? `0 8px 20px -6px ${C.green}88` : 'none',
                  transform: `scale(${frame >= EXPAND_AT && frame < EXPAND_AT + 8 ? 0.92 : 1})`,
                }}
              >
                ⤢ {expandP > 0.3 ? q.pipRestore : q.pipExpand}
              </div>

              <div
                style={{
                  background: C.subtle,
                  color: C.text,
                  border: `1px solid ${C.border}`,
                  fontSize: 14,
                  fontWeight: 750,
                  padding: '8px 11px',
                  borderRadius: 10,
                  whiteSpace: 'nowrap',
                }}
              >
                ⛶ {q.pipFullscreen}
              </div>
            </div>
          </div>
        ) : null}

        {/* Post-Close Confirmation Toast: 0px scroll lost! */}
        {toastP > 0.02 ? (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 34,
              transform: `translate(-50%, ${(1 - toastP) * 28}px) scale(${0.88 + 0.12 * toastP})`,
              opacity: Math.min(1, toastP * 2),
              background: C.green,
              color: '#fff',
              fontSize: 22,
              fontWeight: 800,
              padding: '14px 28px',
              borderRadius: 999,
              boxShadow: `0 22px 44px -12px ${C.green}99`,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              whiteSpace: 'nowrap',
              zIndex: 40,
            }}
          >
            <span>✓</span>
            {q.scrollPreservedToast}
          </div>
        ) : null}
      </div>

      {/* Animated Cursor showing Right-Click Open, Left-Click Expand, Right-Click Close */}
      <Cursor
        x={curX}
        y={curY}
        opacity={curOpacity}
        clickAt={[EXPAND_AT]}
        rightClickAt={[OPEN_AT, CLOSE_AT]}
        clickLabel={q.pipExpand}
        rightClickLabel={rightClickLabel}
      />
    </AbsoluteFill>
  );
};

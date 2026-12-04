import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { beatPulse, CLAMP, pop } from './timing';

export const C = {
  canvas: '#f7f9f8',
  surface: '#ffffff',
  subtle: '#f2f5f3',
  mutedSurface: '#eef3f0',
  border: '#e1e7e3',
  borderSubtle: '#edf1ee',
  text: '#172b24',
  muted: '#607168',
  green: '#13865f',
  greenDeep: '#0c583e',
  selected: '#eaf6ef',
  selectedBorder: '#bfe3cf',
  danger: '#b54747',
  dangerBg: '#fff0ee',
  dangerBorder: '#f8c9c4',
  warning: '#9b6816',
  warningBg: '#fff6df',
  warningBorder: '#edd3a4',
  blue: '#1d9bf0',
  blueBg: '#eef7fe',
  gold: '#e2b719',
  purple: '#6d28d9',
  purpleBg: '#f5f0ff',
};

export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/** Approved shield + geometric x brand from transparent master (AGENTS.md). */
export const Logo: React.FC<{ size: number; shine?: number; style?: React.CSSProperties }> = ({ size, style }) => (
  <Img src={staticFile('logo.svg')} style={{ width: size, height: size, display: 'block', ...style }} />
);

/** Light canvas with a subtle dot grid and breathing green radial glow. */
export const Background: React.FC<{ pulse?: boolean; glow?: number; tint?: string }> = ({ pulse = true, glow = 1, tint = C.green }) => {
  const frame = useCurrentFrame();
  const p = pulse ? beatPulse(frame, 5) : 0;
  return (
    <AbsoluteFill style={{ background: C.canvas }}>
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${C.border} 1.6px, transparent 1.6px)`,
          backgroundSize: '36px 36px',
          opacity: 0.9,
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(62% 56% at 50% 45%, ${tint}20 0%, ${tint}00 72%)`,
          opacity: (0.55 + 0.45 * p) * glow,
          transform: `scale(${1 + p * 0.04})`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Hard-cut entrance: quick zoom punch over the first frames of a section. */
export const Punch: React.FC<{ children: React.ReactNode; from?: number; strength?: number }> = ({ children, from = 0, strength = 0.06 }) => {
  const frame = useCurrentFrame();
  const s = interpolate(frame - from, [0, 9], [1 + strength, 1], { ...CLAMP, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const blur = interpolate(frame - from, [0, 4], [5, 0], CLAMP);
  return <AbsoluteFill style={{ transform: `scale(${s})`, filter: blur > 0.1 ? `blur(${blur}px)` : undefined }}>{children}</AbsoluteFill>;
};

/** White flash on impacts. */
export const Flash: React.FC<{ at?: number; dur?: number; color?: string; max?: number }> = ({ at = 0, dur = 9, color = '#fff', max = 1 }) => {
  const frame = useCurrentFrame();
  if (frame < at) return null;
  const o = interpolate(frame - at, [0, dur], [max, 0], CLAMP);
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: color, opacity: o, pointerEvents: 'none' }} />;
};

export const Kicker: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = C.green, style }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 11,
      fontSize: 22,
      fontWeight: 750,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      color,
      ...style,
    }}
  >
    <span style={{ width: 10, height: 10, borderRadius: 3, background: color, display: 'inline-block', flexShrink: 0 }} />
    {children}
  </div>
);

export const Check: React.FC<{ size?: number; color?: string; bg?: string }> = ({ size = 28, color = '#fff', bg = C.green }) => (
  <div style={{ width: size, height: size, borderRadius: size, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
      <path d="M5 12.5l4.2 4.2L19 7" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

/** Crisp vector pointer cursor with optional click ripple & action pill (Left/Right Click). */
export const Cursor: React.FC<{
  x: number;
  y: number;
  opacity?: number;
  clickAt?: number[];
  rightClickAt?: number[];
  clickLabel?: string;
  rightClickLabel?: string;
}> = ({ x, y, opacity = 1, clickAt = [], rightClickAt = [], clickLabel, rightClickLabel }) => {
  const frame = useCurrentFrame();
  if (opacity <= 0.01) return null;

  let pressScale = 1;
  const ripples: { age: number; isRight: boolean }[] = [];
  for (const t of clickAt) {
    const age = frame - t;
    if (age >= 0 && age <= 24) {
      ripples.push({ age, isRight: false });
      if (age < 7) pressScale = 0.84;
    }
  }
  for (const t of rightClickAt) {
    const age = frame - t;
    if (age >= 0 && age <= 28) {
      ripples.push({ age, isRight: true });
      if (age < 8) pressScale = 0.82;
    }
  }

  return (
    <div style={{ position: 'absolute', left: x, top: y, opacity, pointerEvents: 'none', zIndex: 100 }}>
      {ripples.map((r, idx) => {
        const p = Math.min(1, r.age / 22);
        const col = r.isRight ? C.green : C.blue;
        const label = r.isRight ? rightClickLabel : clickLabel;
        const lp = pop(frame, frame - r.age, { damping: 12, stiffness: 320 });
        return (
          <React.Fragment key={idx}>
            <div
              style={{
                position: 'absolute',
                left: -26,
                top: -26,
                width: 52,
                height: 52,
                borderRadius: 999,
                border: `4px solid ${col}`,
                background: `${col}22`,
                transform: `scale(${0.35 + p * 1.9})`,
                opacity: 1 - p,
              }}
            />
            {label && r.age < 26 ? (
              <div
                style={{
                  position: 'absolute',
                  left: 34,
                  top: -12,
                  background: r.isRight ? C.green : C.text,
                  color: '#fff',
                  fontSize: 18,
                  fontWeight: 750,
                  padding: '6px 14px',
                  borderRadius: 999,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 10px 24px rgba(23,43,36,0.28)',
                  opacity: interpolate(r.age, [0, 3, 20, 26], [0, 1, 1, 0], CLAMP),
                  transform: `translateY(${(1 - lp) * 10}px) scale(${0.85 + 0.15 * lp})`,
                }}
              >
                {label}
              </div>
            ) : null}
          </React.Fragment>
        );
      })}
      <svg
        width="40"
        height="46"
        viewBox="0 0 28 32"
        style={{
          transform: `translate(-4px, -3px) scale(${pressScale})`,
          filter: 'drop-shadow(0 8px 14px rgba(23,43,36,0.34))',
        }}
      >
        <path
          d="M4 2.5L4 25.5L9.8 20.2L14.2 29.2L18.1 27.3L13.7 18.4L21.5 18.4L4 2.5Z"
          fill="#172b24"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

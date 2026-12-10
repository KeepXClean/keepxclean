import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Flash, Logo } from '../../brand';
import { BAR, BEAT, CLAMP, pop, ramp } from '../../timing';
import type { V010Copy } from '../i18n';

// Bars 14–15 (4 s, 120 f): High-impact Outro CTA lockup (final frame doubles as X poster)
export const V010OutroScene: React.FC<{ copy: V010Copy }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const o = copy.outro;
  const lp = pop(frame, 0, { damping: 11, stiffness: 205 });
  const tp = pop(frame, BEAT, { damping: 14, stiffness: 260 });
  const cp = pop(frame, BEAT * 2, { damping: 10, stiffness: 280 });
  const hit = frame >= BAR ? 1 - pop(frame, BAR, { damping: 8, stiffness: 300 }) : 0;
  const ring = interpolate(frame, [BAR, BAR + 28], [0, 1], CLAMP);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={1.3} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        {frame >= BAR ? (
          <div
            style={{
              position: 'absolute',
              width: 720,
              height: 720,
              borderRadius: 999,
              border: `5px solid ${C.green}`,
              opacity: (1 - ring) * 0.35,
              transform: `scale(${0.5 + ring * 2.4})`,
            }}
          />
        ) : null}

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 30, transform: `scale(${0.65 + 0.35 * lp})`, opacity: Math.min(1, lp * 2) }}>
            <Logo size={148} style={{ filter: 'drop-shadow(0 24px 40px rgba(23,43,36,0.2))' }} />
            <div style={{ fontSize: 124, fontWeight: 850, letterSpacing: '-0.05em', color: C.text }}>
              Keep<span style={{ color: C.green }}>X</span>Clean
            </div>
            <div
              style={{
                background: C.selected,
                color: C.greenDeep,
                border: `2px solid ${C.selectedBorder}`,
                fontSize: 30,
                fontWeight: 850,
                padding: '9px 22px',
                borderRadius: 999,
              }}
            >
              v0.10
            </div>
          </div>

          <div
            style={{
              marginTop: 34,
              fontSize: copy.isZh ? 60 : 54,
              fontWeight: 800,
              letterSpacing: copy.isZh ? '-0.02em' : '-0.03em',
              color: C.text,
              opacity: Math.min(1, tp * 2),
              transform: `translateY(${(1 - tp) * 28}px)`,
              textAlign: 'center',
              maxWidth: 1600,
            }}
          >
            {o.headline}
          </div>

          <div
            style={{
              marginTop: 50,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              background: C.green,
              color: '#fff',
              fontSize: 38,
              fontWeight: 800,
              padding: '24px 48px',
              borderRadius: 999,
              boxShadow: `0 24px 52px -16px ${C.green}aa`,
              opacity: Math.min(1, cp * 2),
              transform: `scale(${(0.72 + 0.28 * cp) * (1 + hit * 0.11)})`,
            }}
          >
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none">
              <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" stroke="#fff" strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {o.cta}
          </div>

          <div
            style={{
              marginTop: 38,
              fontSize: 30,
              color: C.muted,
              fontWeight: 650,
              opacity: ramp(frame, BEAT * 3, 6),
              letterSpacing: '-0.01em',
              display: 'flex',
              alignItems: 'center',
              gap: 18,
            }}
          >
            <span style={{ color: C.text, fontWeight: 800 }}>{o.sublineLeft}</span>
            <span>·</span>
            <span>{o.sublineMid}</span>
            <span>·</span>
            <span>{o.sublineRight}</span>
          </div>
        </div>
      </AbsoluteFill>
      <Flash at={0} dur={10} />
      <Flash at={BAR} dur={8} max={0.5} />
    </AbsoluteFill>
  );
};

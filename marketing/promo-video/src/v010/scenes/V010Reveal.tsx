import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Flash, Logo } from '../../brand';
import { BEAT, CLAMP, pop } from '../../timing';
import type { V010Copy } from '../i18n';

const NAME = 'KeepXClean';

// Bar 2 (2 s, 60 f): Shockwave + shield-x-v1 logo slam + KeepXClean v0.10 + Quick Peek Split-Theatre tagline
export const V010RevealScene: React.FC<{ copy: V010Copy }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const lp = pop(frame, 0, { damping: 10, stiffness: 190, mass: 0.76 });
  const pillP = pop(frame, BEAT + 5, { damping: 12, stiffness: 280 });
  const out = interpolate(frame, [BEAT * 3 + 5, BEAT * 4], [0, 1], { ...CLAMP, easing: (t) => t * t * t });

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={1.25} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            width: 300,
            height: 300,
            borderRadius: 999,
            border: `6px solid ${C.green}`,
            opacity: interpolate(frame, [0, 22], [0.54, 0], CLAMP),
            transform: `scale(${interpolate(frame, [0, 22], [0.6, 6.2], CLAMP)})`,
          }}
        />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${1 + out * 4.6})`,
          opacity: 1 - interpolate(out, [0.58, 1], [0, 1], CLAMP),
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div
            style={{
              transform: `scale(${0.32 + 0.68 * lp}) rotate(${(1 - lp) * -20}deg)`,
              filter: 'drop-shadow(0 30px 50px rgba(23,43,36,0.2))',
            }}
          >
            <Logo size={226} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 32 }}>
            <div style={{ display: 'flex', fontSize: 126, fontWeight: 850, letterSpacing: '-0.05em', color: C.text, lineHeight: 1 }}>
              {NAME.split('').map((ch, i) => {
                const p = pop(frame, BEAT + i, { damping: 14, stiffness: 260 });
                return (
                  <span
                    key={i}
                    style={{
                      display: 'inline-block',
                      opacity: Math.min(1, p * 2),
                      transform: `translateY(${(1 - p) * 52}px)`,
                      color: i === 4 ? C.green : C.text,
                    }}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>
            <div
              style={{
                background: C.selected,
                color: C.greenDeep,
                border: `2px solid ${C.selectedBorder}`,
                fontSize: 28,
                fontWeight: 850,
                padding: '10px 22px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
                opacity: Math.min(1, pillP * 2),
                transform: `scale(${0.7 + 0.3 * pillP}) translateY(${(1 - pillP) * 14}px)`,
              }}
            >
              {copy.versionPill}
            </div>
          </div>

          <div
            style={{
              marginTop: 26,
              fontSize: copy.isZh ? 48 : 44,
              fontWeight: 800,
              color: C.text,
              letterSpacing: copy.isZh ? '-0.015em' : '-0.025em',
              opacity: interpolate(frame, [BEAT * 2 - 4, BEAT * 2 + 4], [0, 1], CLAMP),
              transform: `translateY(${interpolate(frame, [BEAT * 2 - 4, BEAT * 2 + 6], [20, 0], CLAMP)}px)`,
            }}
          >
            {copy.reveal.taglineTop}{' '}
            <span style={{ color: C.green }}>{copy.reveal.taglineAccent}</span>
          </div>

          <div
            style={{
              marginTop: 14,
              fontSize: copy.isZh ? 26 : 24,
              fontWeight: 650,
              color: C.muted,
              opacity: interpolate(frame, [BEAT * 2 + 2, BEAT * 2 + 10], [0, 1], CLAMP),
            }}
          >
            {copy.reveal.subline}
          </div>
        </div>
      </AbsoluteFill>
      <Flash at={0} dur={10} />
    </AbsoluteFill>
  );
};

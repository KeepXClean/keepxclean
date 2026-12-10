import React from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame } from 'remotion';
import { Background, C, Kicker } from '../../brand';
import { BEAT, CLAMP, beatPulse, pop } from '../../timing';
import { TweetCard } from '../../tweet';
import type { V010Copy } from '../i18n';

// Bars 0–1 (4 s, 120 f): X video/photo frustration cards pile up -> "够了。/ Enough."
export const V010HookScene: React.FC<{ copy: V010Copy }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const enough = frame >= BEAT * 6;
  const roll = interpolate(frame, [BEAT * 6, BEAT * 8], [0, 1], CLAMP);
  const shake = enough ? (random(`v10sx${frame}`) - 0.5) * 16 * roll : 0;
  const shakeY = enough ? (random(`v10sy${frame}`) - 0.5) * 12 * roll : 0;
  const zoom = interpolate(frame, [0, BEAT * 8], [1.02, 1.13]);

  const beat = Math.floor(frame / BEAT);
  const word = copy.hook.words[Math.min(beat, copy.hook.words.length - 1)];
  const wp = pop(frame, beat * BEAT, { damping: 11, stiffness: 320 });
  const kick = beatPulse(frame, 3);

  const positions = [
    { x: 64, y: 84, rot: -5.5 },
    { x: 1240, y: 92, rot: 4.8 },
    { x: 110, y: 690, rot: 4.2 },
    { x: 1210, y: 670, rot: -5.0 },
    { x: 670, y: 58, rot: 2.6 },
    { x: 660, y: 760, rot: -3.1 },
  ];

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={0.62} tint={C.danger} />
      <AbsoluteFill style={{ transform: `translate(${shake}px, ${shakeY}px) scale(${zoom})` }}>
        {copy.hook.cards.map((tw, i) => {
          const start = i < 2 ? -6 + i * 3 : Math.round((i - 1) * (BEAT * 0.85));
          if (frame < start) return null;
          const s = pop(frame, start, { damping: 12, stiffness: 320, mass: 0.55 });
          const pos = positions[i % positions.length]!;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                opacity: Math.min(1, s * 3),
                transform: `rotate(${pos.rot}deg) scale(${1.28 - 0.28 * s})`,
              }}
            >
              <TweetCard tw={tw} width={560} fontSize={21} lines={2} />
            </div>
          );
        })}
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          background: `rgba(247,249,248,${interpolate(frame, [0, 30, 90, 108], [0.16, 0.46, 0.56, 0.82], CLAMP)})`,
        }}
      />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translate(${shake * 0.6}px, ${shakeY * 0.6}px)`,
        }}
      >
        {!enough ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
            <Kicker
              color={C.danger}
              style={{
                background: '#fff',
                padding: '11px 26px',
                borderRadius: 999,
                border: `1.5px solid ${C.dangerBorder}`,
                boxShadow: '0 12px 30px rgba(23,43,36,0.12)',
              }}
            >
              {copy.hook.kicker}
            </Kicker>
            <div
              style={{
                background: C.text,
                color: '#fff',
                fontSize: copy.isZh ? 116 : 104,
                fontWeight: 850,
                letterSpacing: copy.isZh ? '-0.02em' : '-0.04em',
                padding: copy.isZh ? '18px 60px 24px' : '16px 54px 22px',
                borderRadius: 30,
                transform: `rotate(${beat % 2 ? 1.8 : -1.8}deg) scale(${1.24 - 0.24 * wp + kick * 0.02})`,
                boxShadow: '0 32px 64px -18px rgba(23,43,36,0.46)',
                whiteSpace: 'nowrap',
              }}
            >
              {word}
            </div>
          </div>
        ) : (
          <div
            style={{
              fontSize: copy.isZh ? 236 + roll * 34 : 240 + roll * 36,
              fontWeight: 900,
              letterSpacing: copy.isZh ? '-0.03em' : '-0.06em',
              color: C.text,
              transform: `scale(${1.3 - 0.3 * pop(frame, BEAT * 6, { damping: 9, stiffness: 300 })})`,
              textShadow: '0 20px 60px rgba(247,249,248,0.95)',
            }}
          >
            {copy.hook.enough}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

import React from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame } from 'remotion';
import { Background, C, Kicker } from '../brand';
import type { CopyBundle } from '../i18n';
import { BEAT, CLAMP, beatPulse, pop } from '../timing';
import { TweetCard } from '../tweet';

// Bars 0–1 (4 s, 120 f): X chaos piles up on every 8th note, punchy phrase flips on each beat → "够了 / Enough."
export const NoiseScene: React.FC<{ copy: CopyBundle }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const enough = frame >= BEAT * 6;
  const roll = interpolate(frame, [BEAT * 6, BEAT * 8], [0, 1], CLAMP);
  const shake = enough ? (random(`sx${frame}`) - 0.5) * 18 * roll : 0;
  const shakeY = enough ? (random(`sy${frame}`) - 0.5) * 14 * roll : 0;
  const zoom = interpolate(frame, [0, BEAT * 8], [1.03, 1.15]);

  const beat = Math.floor(frame / BEAT);
  const word = copy.noise.words[Math.min(beat, copy.noise.words.length - 1)];
  const wp = pop(frame, beat * BEAT, { damping: 11, stiffness: 320 });
  const kick = beatPulse(frame, 3);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background glow={0.65} tint={C.danger} />
      <AbsoluteFill style={{ transform: `translate(${shake}px, ${shakeY}px) scale(${zoom})` }}>
        {copy.noise.cards.map((tw, i) => {
          const start = i < 4 ? -8 + i * 2 : Math.round((i - 4) * (BEAT * 0.65));
          if (frame < start) return null;
          const s = pop(frame, start, { damping: 12, stiffness: 330, mass: 0.5 });
          const x = -40 + random(`nx${i}`) * 1380;
          const y = -20 + ((i * 0.618) % 1) * 860 + random(`ny${i}`) * 65;
          const rot = (random(`nr${i}`) - 0.5) * 14;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                opacity: Math.min(1, s * 3),
                transform: `rotate(${rot}deg) scale(${1.32 - 0.32 * s})`,
              }}
            >
              <TweetCard tw={tw} width={540} fontSize={22} lines={2} />
            </div>
          );
        })}
      </AbsoluteFill>

      {/* readability veil */}
      <AbsoluteFill style={{ background: `rgba(247,249,248,${interpolate(frame, [0, 30, 90, 108], [0.1, 0.42, 0.52, 0.8], CLAMP)})` }} />

      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translate(${shake * 0.6}px, ${shakeY * 0.6}px)` }}>
        {!enough ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
            <Kicker
              color={C.danger}
              style={{
                background: '#fff',
                padding: '11px 24px',
                borderRadius: 999,
                border: `1.5px solid ${C.dangerBorder}`,
                boxShadow: '0 10px 28px rgba(23,43,36,0.12)',
              }}
            >
              {copy.noise.kicker}
            </Kicker>
            <div
              style={{
                background: C.text,
                color: '#fff',
                fontSize: copy.isZh ? 124 : 120,
                fontWeight: 850,
                letterSpacing: copy.isZh ? '-0.02em' : '-0.045em',
                padding: copy.isZh ? '18px 60px 24px' : '14px 56px 22px',
                borderRadius: 30,
                transform: `rotate(${beat % 2 ? 2.1 : -2.1}deg) scale(${1.26 - 0.26 * wp + kick * 0.02})`,
                boxShadow: '0 30px 60px -18px rgba(23,43,36,0.45)',
                whiteSpace: 'nowrap',
              }}
            >
              {word}
            </div>
          </div>
        ) : (
          <div
            style={{
              fontSize: copy.isZh ? 240 + roll * 34 : 246 + roll * 38,
              fontWeight: 900,
              letterSpacing: copy.isZh ? '-0.03em' : '-0.06em',
              color: C.text,
              transform: `scale(${1.3 - 0.3 * pop(frame, BEAT * 6, { damping: 9, stiffness: 300 })})`,
              textShadow: '0 20px 60px rgba(247,249,248,0.95)',
            }}
          >
            {copy.noise.enough}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

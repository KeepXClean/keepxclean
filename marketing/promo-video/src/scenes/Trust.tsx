import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Check, Kicker } from '../brand';
import type { CopyBundle } from '../i18n';
import { BAR, BEAT, CLAMP, beatPulse, pop, ramp } from '../timing';

const COLS = [120, 560, 1000, 1440];
const CARD_H = 148;
const GAP = 34;
const SPEED = 32;
const SCAN_Y = 540;

const SkeletonLines: React.FC = () => (
  <div style={{ display: 'flex', gap: 16 }}>
    <div style={{ width: 50, height: 50, borderRadius: 50, background: '#dfe7e2', flexShrink: 0 }} />
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 11, paddingTop: 4 }}>
      <div style={{ width: '45%', height: 13, borderRadius: 7, background: '#cfd9d3' }} />
      <div style={{ width: '94%', height: 11, borderRadius: 6, background: '#e3e9e5' }} />
      <div style={{ width: '68%', height: 11, borderRadius: 6, background: '#e3e9e5' }} />
    </div>
  </div>
);

// Bars 16–18 (6 s, 180 f):
// Bar 16 (0..60): "<1 ms" racing scanline punch
// Bars 17–18 (60..180): 2×3 Bento Proof Grid ("3× power · Zero new permissions")
export const TrustScene: React.FC<{ copy: CopyBundle }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const t = copy.trust;
  const k = beatPulse(frame, 4);

  if (frame < BAR) {
    const big = pop(frame, 0, { damping: 10, stiffness: 260 });
    const subP = pop(frame, BEAT, { damping: 14, stiffness: 260 });
    return (
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        <Background />
        {/* Racing GraphQL stream cards */}
        <AbsoluteFill style={{ filter: 'blur(1.2px)', opacity: 0.72 }}>
          {COLS.map((x, ci) =>
            Array.from({ length: 9 }).map((_, ri) => {
              const span = (CARD_H + GAP) * 9;
              const y = (((ri * (CARD_H + GAP) - frame * SPEED * (1 + ci * 0.12) + ci * 77) % span) + span) % span - CARD_H;
              const spam = (ri * 7 + ci * 3) % 4 === 0;
              const passed = y + CARD_H / 2 < SCAN_Y;
              return (
                <div
                  key={`${ci}-${ri}`}
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    width: 380,
                    height: spam && passed ? 44 : CARD_H,
                    padding: spam && passed ? '0 18px' : 20,
                    boxSizing: 'border-box',
                    borderRadius: 16,
                    background: spam && passed ? '#eef2ef' : '#fff',
                    border: `1px solid ${C.border}`,
                    boxShadow: '0 10px 28px -14px rgba(23,43,36,0.22)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                  }}
                >
                  {spam && passed ? (
                    <div style={{ fontSize: 16, color: C.muted, fontWeight: 650 }}>{copy.isZh ? '已折叠 · 水军' : 'Filtered · spam'}</div>
                  ) : (
                    <>
                      <SkeletonLines />
                      {passed ? (
                        <div style={{ position: 'absolute', right: 14, top: 14 }}>
                          <Check size={24} />
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              );
            }),
          )}
        </AbsoluteFill>

        {/* Emerald scanline */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: SCAN_Y - 2,
            height: 4,
            background: `linear-gradient(90deg, transparent, ${C.green}, transparent)`,
            boxShadow: `0 0 40px 10px ${C.green}55`,
            opacity: 0.85 + 0.15 * k,
          }}
        />
        <AbsoluteFill style={{ background: 'radial-gradient(50% 48% at 50% 50%, rgba(247,249,248,0.97) 38%, rgba(247,249,248,0.0) 100%)' }} />

        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 34, fontWeight: 750, color: C.muted, marginBottom: 14, opacity: ramp(frame, 0, 6) }}>{t.speedLine1}</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                fontWeight: 900,
                letterSpacing: '-0.06em',
                lineHeight: 0.9,
                transform: `scale(${(2.1 - 1.1 * big) * (1 + k * 0.024)})`,
                color: C.text,
              }}
            >
              <span style={{ fontSize: 310 }}>&lt;1</span>
              <span style={{ fontSize: 190, color: C.green, marginLeft: 18 }}>ms</span>
            </div>
            <div
              style={{
                marginTop: 26,
                fontSize: 42,
                fontWeight: 750,
                color: C.greenDeep,
                opacity: Math.min(1, subP * 2),
                transform: `translateY(${(1 - subP) * 20}px)`,
              }}
            >
              {t.speedLine2}
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 24, opacity: Math.min(1, subP * 2) }}>
              {t.speedChips.map((chip, idx) => (
                <span
                  key={idx}
                  style={{
                    background: '#fff',
                    border: `1.5px solid ${C.selectedBorder}`,
                    color: C.greenDeep,
                    fontSize: 22,
                    fontWeight: 750,
                    padding: '9px 20px',
                    borderRadius: 999,
                    boxShadow: '0 10px 24px -14px rgba(19,134,95,0.28)',
                  }}
                >
                  ✓ {chip}
                </span>
              ))}
            </div>
          </div>
        </AbsoluteFill>
        <AbsoluteFill style={{ background: '#fff', opacity: interpolate(frame, [0, 8], [0.75, 0], CLAMP), pointerEvents: 'none' }} />
      </AbsoluteFill>
    );
  }

  // Bars 17–18 (local f = 0..120): 2×3 Bento Proof Grid
  const f = frame - BAR;
  const punchS = interpolate(f, [0, 8], [1.05, 1], { ...CLAMP, easing: (v) => 1 - Math.pow(1 - v, 3) });

  return (
    <AbsoluteFill style={{ overflow: 'hidden', transform: `scale(${punchS})` }}>
      <Background />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 40, padding: '0 96px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, opacity: ramp(f, 0, 6) }}>
          <Kicker>{t.gridKicker}</Kicker>
          <div style={{ fontSize: copy.isZh ? 74 : 70, fontWeight: 850, letterSpacing: copy.isZh ? '-0.02em' : '-0.04em', color: C.text }}>
            {t.gridHeadline} <span style={{ color: C.green }}>{t.gridAccent}</span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 540px)', gap: 26 }}>
          {t.tiles.map((tile, i) => {
            const start = i * BEAT;
            const p = f >= start ? pop(f, start, { damping: 11, stiffness: 300 }) : 0;
            const isNew = f >= start && f < start + BEAT;
            const hi = tile.highlight || isNew;
            return (
              <div
                key={i}
                style={{
                  height: 278,
                  borderRadius: 24,
                  background: hi ? C.selected : '#fff',
                  border: `2px solid ${hi ? C.green : C.border}`,
                  boxShadow: hi ? '0 24px 48px -20px rgba(19,134,95,0.28)' : '0 18px 38px -20px rgba(23,43,36,0.22)',
                  padding: '28px 32px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: Math.min(1, p * 2),
                  transform: `translateY(${(1 - p) * 52}px) scale(${(0.88 + 0.12 * p) * (f >= start ? 1 + k * 0.01 : 1)})`,
                }}
              >
                <div style={{ fontSize: copy.isZh ? 64 : 62, fontWeight: 900, letterSpacing: '-0.04em', color: C.green, lineHeight: 1.05 }}>
                  {tile.big}
                </div>
                <div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: C.text, lineHeight: 1.25 }}>{tile.title}</div>
                  <div style={{ fontSize: 20, fontWeight: 600, color: C.muted, lineHeight: 1.4, marginTop: 8 }}>{tile.sub}</div>
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

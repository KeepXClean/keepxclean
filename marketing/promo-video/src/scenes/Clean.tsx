import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Check, Kicker, Logo } from '../brand';
import type { CopyBundle } from '../i18n';
import { BEAT, CLAMP, pop, ramp } from '../timing';
import { Avatar, TweetCard } from '../tweet';

const BW = 1090;
const BH = 890;
const CHROME_H = 104;
const HEADER_H = 58;
const OP_H = 172;
const ROW_FULL = 110;
const ROW_FOLD = 56;
const ROW_FOLD_IMP = 94; // taller folded bar for side-by-side avatar dHash impersonator compare

// Bars 3–6 (8 s, 240 f): Precision Clean + Avatar dHash Impersonator Radar + Real-Reply Protections.
export const CleanScene: React.FC<{ copy: CopyBundle }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const c = copy.clean;

  // Interleaved thread: good[0], spam[0] (sniper), spam[1] (impersonator), good[1] (self-thread), spam[2] (blue), spam[3] (dup), good[2] (grok)
  const items: Array<
    | { kind: 'good'; goodIdx: number }
    | { kind: 'spam'; spamIdx: number; foldAt: number }
  > = [
    { kind: 'good', goodIdx: 0 },
    { kind: 'spam', spamIdx: 0, foldAt: Math.round(BEAT * 1.5) }, // 22
    { kind: 'spam', spamIdx: 1, foldAt: Math.round(BEAT * 2.75) }, // 41 (impersonator!)
    { kind: 'good', goodIdx: 1 },
    { kind: 'spam', spamIdx: 2, foldAt: Math.round(BEAT * 4.0) }, // 60
    { kind: 'spam', spamIdx: 3, foldAt: Math.round(BEAT * 5.25) }, // 79
    { kind: 'good', goodIdx: 2 },
  ];

  // Caption phase (3 phases across 4 bars)
  const capIdx = frame < 85 ? 0 : frame < 155 ? 1 : 2;
  const capStart = capIdx === 0 ? 0 : capIdx === 1 ? 85 : 155;
  const capP = pop(frame, capStart, { damping: 14, stiffness: 260 });
  const activeCap = c.captions[capIdx];

  // Impersonator highlight spotlight during phase 1 (frames 85..155)
  const impFocus = ramp(frame, 85, 10) * (1 - ramp(frame, 148, 10));
  // Good reply protection badges light up during phase 2 (frames 155..240)
  const protectP = pop(frame, 158, { damping: 13, stiffness: 250 });
  const feedCleanP = pop(frame, 186, { damping: 14, stiffness: 240 });

  let filteredCount = 0;
  let lastFoldFrame = -100;

  let y = 0;
  const layout = items.map((item, idx) => {
    if (item.kind === 'good') {
      const top = y;
      const h = ROW_FULL;
      y += h;
      return { ...item, idx, top, h, fold: 0, warn: 0, isImp: false };
    }
    const spam = c.spamRows[item.spamIdx];
    const isImp = spam.tagKind === 'impersonator';
    const t = item.foldAt;
    if (frame >= t) {
      filteredCount++;
      lastFoldFrame = Math.max(lastFoldFrame, t);
    }
    const warn = ramp(frame, t - 9, 4) * (1 - ramp(frame, t, 6));
    const fold = frame >= t ? pop(frame, t, { damping: 15, stiffness: 260 }) : 0;
    const targetFoldH = isImp ? ROW_FOLD_IMP : ROW_FOLD;
    const h = ROW_FULL - (ROW_FULL - targetFoldH) * fold;
    const top = y;
    y += h;
    return { ...item, idx, top, h, fold, warn, isImp };
  });

  const badgePop = filteredCount > 0 ? 1 + 0.42 * (1 - pop(frame, lastFoldFrame, { damping: 9, stiffness: 300 })) : 1;
  const enter = pop(frame, 0, { damping: 15, stiffness: 200 });
  const contentTop = CHROME_H + HEADER_H + OP_H;

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background />

      {/* Left narrative column */}
      <div
        style={{
          position: 'absolute',
          left: 72,
          top: 120,
          width: 640,
          bottom: 110,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
        }}
      >
        <Kicker style={{ opacity: ramp(frame, 0, 8), marginBottom: 26 }}>{c.kicker}</Kicker>

        <div
          key={capIdx}
          style={{
            opacity: Math.min(1, capP * 2),
            transform: `translateY(${(1 - capP) * 32}px)`,
          }}
        >
          <div
            style={{
              fontSize: copy.isZh ? 70 : 64,
              fontWeight: 850,
              letterSpacing: copy.isZh ? '-0.02em' : '-0.04em',
              lineHeight: 1.12,
              color: C.text,
            }}
          >
            {activeCap.headline}
            <br />
            <span style={{ color: C.green }}>{activeCap.accent}</span>
          </div>
          <div
            style={{
              marginTop: 22,
              fontSize: 27,
              fontWeight: 600,
              lineHeight: 1.48,
              color: C.muted,
            }}
          >
            {activeCap.sub}
          </div>
        </div>

        {/* Live counter + Feed Cleaner status */}
        <div style={{ marginTop: 48, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 14,
              alignSelf: 'flex-start',
              background: '#fff',
              border: `1.5px solid ${C.border}`,
              padding: '14px 22px',
              borderRadius: 18,
              boxShadow: '0 14px 30px -16px rgba(23,43,36,0.2)',
            }}
          >
            <Check size={32} />
            <span style={{ fontSize: 24, fontWeight: 700, color: C.text }}>
              {c.badgeLabel}: <span style={{ color: C.green, fontWeight: 850 }}>{128 + filteredCount}</span>
            </span>
          </div>

          {frame >= 184 ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                alignSelf: 'flex-start',
                background: C.selected,
                border: `1.5px solid ${C.selectedBorder}`,
                padding: '12px 20px',
                borderRadius: 16,
                opacity: Math.min(1, feedCleanP * 2),
                transform: `translateY(${(1 - feedCleanP) * 20}px)`,
              }}
            >
              <span style={{ fontSize: 19, fontWeight: 800, color: C.greenDeep, background: '#fff', padding: '4px 10px', borderRadius: 8 }}>
                {c.feedCleanerLabel}
              </span>
              <span style={{ fontSize: 20, fontWeight: 650, color: C.greenDeep }}>{c.feedCleanerStripped}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Right simulated light browser */}
      <div
        style={{
          position: 'absolute',
          right: 68,
          top: 95,
          transform: `translateY(${(1 - enter) * 44}px) scale(${0.95 + 0.05 * enter})`,
        }}
      >
        <div
          style={{
            width: BW,
            height: BH,
            borderRadius: 22,
            background: '#fff',
            overflow: 'hidden',
            position: 'relative',
            boxShadow: '0 48px 96px -28px rgba(23,43,36,0.34), 0 8px 24px rgba(23,43,36,0.08)',
            border: `1.5px solid ${C.border}`,
          }}
        >
          {/* title bar */}
          <div style={{ height: 50, background: '#e8eeea', display: 'flex', alignItems: 'flex-end', padding: '0 18px', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, alignSelf: 'center' }}>
              {['#ff5f57', '#febc2e', '#28c840'].map((col) => (
                <div key={col} style={{ width: 13, height: 13, borderRadius: 13, background: col }} />
              ))}
            </div>
            <div style={{ height: 38, width: 290, background: '#fff', borderRadius: '11px 11px 0 0', display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', fontSize: 17, color: C.text }}>
              <span style={{ fontWeight: 800 }}>𝕏</span>
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.tabTitle}</span>
            </div>
          </div>

          {/* toolbar */}
          <div style={{ height: 54, display: 'flex', alignItems: 'center', gap: 14, padding: '0 18px', borderBottom: `1px solid ${C.border}` }}>
            <span style={{ color: C.muted, fontSize: 22 }}>‹ ›</span>
            <div style={{ flex: 1, height: 34, background: C.subtle, borderRadius: 17, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 17, color: C.muted }}>
              <span style={{ color: C.text, fontWeight: 600 }}>x.com</span>/{c.op.handle.replace('@', '')}/status/19842071
            </div>
            <div style={{ position: 'relative', width: 34, height: 34, marginRight: 22 }}>
              <Logo size={34} />
              <div
                style={{
                  position: 'absolute',
                  right: -24,
                  bottom: -10,
                  background: C.green,
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: 8,
                  transform: `scale(${badgePop})`,
                  border: '2px solid #fff',
                }}
              >
                {128 + filteredCount}
              </div>
            </div>
          </div>

          {/* page content */}
          <div style={{ position: 'absolute', top: CHROME_H, left: 0, right: 0, bottom: 0, padding: '0 32px' }}>
            <div style={{ height: HEADER_H, display: 'flex', alignItems: 'center', gap: 18, fontSize: 24, fontWeight: 800, color: C.text }}>
              <span>←</span> {c.postHeader}
            </div>

            {/* OP tweet */}
            <div style={{ height: OP_H, borderBottom: `1px solid ${C.border}`, boxSizing: 'border-box', paddingTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <Avatar a={c.op.avatar} size={52} />
                <div>
                  <div style={{ fontSize: 21, fontWeight: 750, color: C.text }}>{c.op.name}</div>
                  <div style={{ fontSize: 17, color: C.muted }}>{c.op.handle} · {c.op.time}</div>
                </div>
              </div>
              <div style={{ fontSize: 22, lineHeight: 1.42, color: C.text, marginTop: 12 }}>{c.op.text}</div>
            </div>

            {/* replies */}
            <div style={{ position: 'relative' }}>
              {layout.map((row) => {
                if (row.kind === 'good') {
                  const good = c.goodRows[row.goodIdx];
                  const glowGreen = frame >= 155 ? protectP : 0;
                  return (
                    <div
                      key={row.idx}
                      style={{
                        position: 'absolute',
                        top: row.top,
                        left: -32,
                        right: -32,
                        height: row.h,
                        borderBottom: `1px solid ${C.border}`,
                        background: glowGreen > 0.01 ? `rgba(234,246,239,${0.48 * glowGreen})` : '#fff',
                        padding: '14px 32px',
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      {glowGreen > 0.01 ? (
                        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, background: C.green, opacity: glowGreen }} />
                      ) : null}
                      <TweetCard tw={good.tw} width={BW - 64} fontSize={19} lines={2} bare />
                      {glowGreen > 0.05 ? (
                        <div
                          style={{
                            position: 'absolute',
                            right: 26,
                            top: 12,
                            background: C.selected,
                            color: C.greenDeep,
                            border: `1.5px solid ${C.selectedBorder}`,
                            fontSize: 15,
                            fontWeight: 750,
                            padding: '4px 12px',
                            borderRadius: 999,
                            opacity: Math.min(1, glowGreen * 1.6),
                            transform: `scale(${0.8 + 0.2 * glowGreen})`,
                          }}
                        >
                          ✓ {good.protectBadge}
                        </div>
                      ) : null}
                    </div>
                  );
                }

                const spam = c.spamRows[row.spamIdx];
                const isImpHighlight = row.isImp && impFocus > 0.02;
                return (
                  <div
                    key={row.idx}
                    style={{
                      position: 'absolute',
                      top: row.top,
                      left: -32,
                      right: -32,
                      height: row.h,
                      overflow: 'hidden',
                      borderBottom: `1px solid ${C.border}`,
                      background:
                        row.warn > 0
                          ? `rgba(255,240,238,${row.warn})`
                          : isImpHighlight
                            ? `rgba(255,246,223,${0.65 * impFocus})`
                            : row.fold > 0.5
                              ? '#fafbfa'
                              : '#fff',
                    }}
                  >
                    {row.warn > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: C.danger, opacity: row.warn }} /> : null}
                    {isImpHighlight ? <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: C.danger, opacity: impFocus }} /> : null}

                    {/* Original spam card before folding */}
                    <div style={{ position: 'absolute', inset: 0, padding: '14px 32px', opacity: 1 - row.fold, transform: `translateY(${-row.fold * 18}px)` }}>
                      <TweetCard tw={spam.tw} width={BW - 64} fontSize={19} lines={2} bare />
                    </div>

                    {/* Warning pill right before fold */}
                    {row.warn > 0 && row.fold < 0.2 ? (
                      <div
                        style={{
                          position: 'absolute',
                          right: 28,
                          top: 14,
                          background: C.danger,
                          color: '#fff',
                          fontSize: 16,
                          fontWeight: 750,
                          padding: '5px 13px',
                          borderRadius: 999,
                          opacity: row.warn,
                          transform: `scale(${0.7 + 0.3 * row.warn})`,
                        }}
                      >
                        ⚠ {spam.label}
                      </div>
                    ) : null}

                    {/* Folded bar */}
                    {row.fold > 0.02 ? (
                      <div
                        style={{
                          position: 'absolute',
                          left: 32,
                          right: 32,
                          top: 0,
                          height: row.h,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          gap: 6,
                          opacity: row.fold,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 11, fontSize: 18, color: C.muted }}>
                          <Logo size={22} />
                          <span>
                            <b style={{ color: row.isImp ? C.danger : C.text, fontWeight: 700 }}>{c.filteredPrefix}</b> · {spam.label} · {spam.tw.handle}
                          </span>
                          <span style={{ marginLeft: 'auto', color: C.green, fontWeight: 700, fontSize: 17 }}>{c.showBtn}</span>
                        </div>

                        {/* Signature v0.5 side-by-side avatar dHash impersonator comparison strip */}
                        {row.isImp ? (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              background: '#fff',
                              border: `1.5px solid ${isImpHighlight ? C.danger : C.dangerBorder}`,
                              borderRadius: 12,
                              padding: '5px 12px',
                              fontSize: 15,
                              boxShadow: isImpHighlight ? '0 8px 20px -10px rgba(181,71,71,0.45)' : 'none',
                              transform: `scale(${1 + 0.015 * impFocus})`,
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: C.danger, fontWeight: 750 }}>
                              <Avatar a={spam.tw.avatar} size={22} />
                              {spam.tw.handle} (Fake)
                            </span>
                            <span style={{ color: C.muted, fontWeight: 700 }}>vs</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: C.greenDeep, fontWeight: 750 }}>
                              <Avatar a={c.op.avatar} size={22} />
                              {spam.compareReal} ✓
                            </span>
                            <span
                              style={{
                                marginLeft: 'auto',
                                background: C.dangerBg,
                                color: C.danger,
                                padding: '2px 10px',
                                borderRadius: 999,
                                fontWeight: 800,
                                fontSize: 14,
                              }}
                            >
                              dHash {spam.dhashScore} · {c.compareBtn}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Flying +1 particles to toolbar badge */}
          {layout.map((row) => {
            if (row.kind !== 'spam') return null;
            const p = interpolate(frame, [row.foldAt, row.foldAt + 12], [0, 1], CLAMP);
            if (p <= 0 || p >= 1) return null;
            const e = 1 - Math.pow(1 - p, 2);
            const x0 = BW - 180;
            const y0 = contentTop + row.top + 18;
            const x1 = BW - 64;
            const y1 = 72;
            return (
              <div
                key={`pt-${row.idx}`}
                style={{
                  position: 'absolute',
                  left: x0 + (x1 - x0) * e,
                  top: y0 + (y1 - y0) * e - Math.sin(p * Math.PI) * 55,
                  background: C.green,
                  color: '#fff',
                  fontSize: 15,
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: 999,
                  opacity: 1 - p * 0.65,
                  transform: `scale(${1 - p * 0.3})`,
                }}
              >
                +1
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

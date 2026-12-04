import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, C, Cursor, Kicker, Logo } from '../brand';
import type { CopyBundle } from '../i18n';
import { CLAMP, easeInOutCubic, pop, ramp } from '../timing';
import { Avatar } from '../tweet';

// Bars 7–10 (8 s, 240 f): Post X-Ray + 3-Pillar Top Signal Radar + Forensic Disclosures + Private Cyber Notebook.
export const XRayScene: React.FC<{ copy: CopyBundle }> = ({ copy }) => {
  const frame = useCurrentFrame();
  const x = copy.xray;

  // Timeline beats (local frames):
  // 0..64:   Normal post (0px clutter) + Gem post lights up 🚀 Rising / 💎 High-Save strip at f=33
  // 64..135: Cursor clicks strip at f=64 → PostXRayPopover opens with 2x2 metrics + Forensic ?via=promo / Rename / Location
  // 135..240: Cursor clicks [Tag Author] at f=135 → Private Cyber Notebook pops open, selects 💎 Gem, saves at f=165 → badge pins on author + 48h Radar appears!

  const SIGNAL_AT = 30;
  const CLICK_STRIP_AT = 64;
  const CLICK_TAG_AT = 135;
  const SAVE_NOTE_AT = 168;

  const capIdx = frame < CLICK_STRIP_AT - 4 ? 0 : frame < CLICK_TAG_AT - 4 ? 1 : 2;
  const capStart = capIdx === 0 ? 0 : capIdx === 1 ? CLICK_STRIP_AT - 4 : CLICK_TAG_AT - 4;
  const capP = pop(frame, capStart, { damping: 14, stiffness: 260 });
  const activeCap = x.captions[capIdx];

  const signalP = frame >= SIGNAL_AT ? pop(frame, SIGNAL_AT, { damping: 12, stiffness: 280 }) : 0;
  const popoverP = frame >= CLICK_STRIP_AT ? pop(frame, CLICK_STRIP_AT, { damping: 14, stiffness: 260 }) : 0;
  const notebookP = frame >= CLICK_TAG_AT ? pop(frame, CLICK_TAG_AT, { damping: 13, stiffness: 270 }) : 0;
  const savedP = frame >= SAVE_NOTE_AT ? pop(frame, SAVE_NOTE_AT, { damping: 11, stiffness: 300 }) : 0;
  const radarP = frame >= 152 ? pop(frame, 152, { damping: 14, stiffness: 220 }) : 0;
  const enter = pop(frame, 0, { damping: 15, stiffness: 200 });

  // Cursor path (relative to full 1920x1080 canvas)
  // 1. Sub-header strip pill center ≈ (1065, 336)
  // 2. Tag Author button inside PostXRayPopover ≈ (1270, 868)
  // 3. Save Note button inside Cyber Notebook ≈ (1748, 762)
  const curOpacity = ramp(frame, 36, 8) * (1 - ramp(frame, 198, 12));
  let curX = 1480;
  let curY = 520;
  if (frame < CLICK_STRIP_AT) {
    const t = easeInOutCubic(interpolate(frame, [38, CLICK_STRIP_AT - 3], [0, 1], CLAMP));
    curX = 1480 + (1065 - 1480) * t;
    curY = 520 + (336 - 520) * t;
  } else if (frame < CLICK_TAG_AT) {
    const t = easeInOutCubic(interpolate(frame, [104, CLICK_TAG_AT - 3], [0, 1], CLAMP));
    curX = 1065 + (1270 - 1065) * t;
    curY = 336 + (868 - 336) * t;
  } else {
    const t = easeInOutCubic(interpolate(frame, [145, SAVE_NOTE_AT - 3], [0, 1], CLAMP));
    curX = 1270 + (1748 - 1270) * t;
    curY = 868 + (762 - 868) * t;
  }

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Background />

      {/* Left narrative column + 48h Local Signal Radar preview */}
      <div
        style={{
          position: 'absolute',
          left: 72,
          top: 96,
          width: 620,
          bottom: 84,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <Kicker style={{ opacity: ramp(frame, 0, 8), marginBottom: 22 }}>{x.kicker}</Kicker>

          <div
            key={capIdx}
            style={{
              opacity: Math.min(1, capP * 2),
              transform: `translateY(${(1 - capP) * 28}px)`,
            }}
          >
            <div
              style={{
                fontSize: copy.isZh ? 62 : 56,
                fontWeight: 850,
                letterSpacing: copy.isZh ? '-0.02em' : '-0.04em',
                lineHeight: 1.14,
                color: C.text,
              }}
            >
              {activeCap.headline}
              <br />
              <span style={{ color: C.green }}>{activeCap.accent}</span>
            </div>
            <div style={{ marginTop: 18, fontSize: 25, fontWeight: 600, lineHeight: 1.48, color: C.muted }}>
              {activeCap.sub}
            </div>
          </div>
        </div>

        {/* 48h Local Top Signal Radar card slides in cleanly at bottom-left */}
        <div
          style={{
            background: '#fff',
            borderRadius: 22,
            border: `1.5px solid ${C.selectedBorder}`,
            boxShadow: '0 24px 50px -20px rgba(23,43,36,0.25)',
            padding: '20px 22px',
            opacity: frame >= 152 ? Math.min(1, radarP * 2) : ramp(frame, 36, 12) * 0.92,
            transform: `translateY(${frame >= 152 ? (1 - radarP) * 24 : (1 - ramp(frame, 36, 12)) * 28}px) scale(${frame >= 152 ? 0.96 + 0.04 * radarP : 1})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Logo size={24} />
              <span style={{ fontSize: 20, fontWeight: 800, color: C.text }}>{x.radarTitle}</span>
            </div>
            <span style={{ fontSize: 14, fontWeight: 700, color: C.greenDeep, background: C.selected, padding: '4px 10px', borderRadius: 999 }}>
              {x.radarSubtitle}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {x.radarItems.map((it, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: idx === 0 ? C.selected : C.subtle,
                  border: `1px solid ${idx === 0 ? C.selectedBorder : C.borderSubtle}`,
                }}
              >
                <span style={{ fontSize: 15, fontWeight: 800, color: C.greenDeep, whiteSpace: 'nowrap' }}>{it.badge}</span>
                <span style={{ fontSize: 16, fontWeight: 650, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {it.excerpt}
                </span>
                <span style={{ fontSize: 15, fontWeight: 800, color: C.green, whiteSpace: 'nowrap' }}>{it.metric}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right simulated browser showing X Feed + X-Ray Popover + Private Cyber Notebook */}
      <div
        style={{
          position: 'absolute',
          left: 758,
          top: 86,
          width: 1094,
          height: 908,
          borderRadius: 22,
          background: '#fff',
          border: `1.5px solid ${C.border}`,
          boxShadow: '0 48px 96px -28px rgba(23,43,36,0.32), 0 8px 24px rgba(23,43,36,0.08)',
          overflow: 'hidden',
          transform: `translateY(${(1 - enter) * 40}px) scale(${0.95 + 0.05 * enter})`,
        }}
      >
        {/* browser bar */}
        <div style={{ height: 48, background: '#e8eeea', display: 'flex', alignItems: 'center', padding: '0 18px', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {['#ff5f57', '#febc2e', '#28c840'].map((col) => (
              <div key={col} style={{ width: 12, height: 12, borderRadius: 12, background: col }} />
            ))}
          </div>
          <div style={{ flex: 1, height: 30, background: '#fff', borderRadius: 15, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 16, color: C.muted }}>
            <span style={{ color: C.text, fontWeight: 600 }}>x.com</span>/home
          </div>
          <Logo size={28} />
        </div>

        {/* Feed card 1: Ordinary post — 0px clutter */}
        <div style={{ padding: '22px 34px', borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 16, position: 'relative', opacity: 0.72 }}>
          <Avatar a={x.normalPost.avatar} size={48} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 19 }}>
              <span style={{ fontWeight: 750, color: C.text }}>{x.normalPost.name}</span>
              <span style={{ color: C.muted }}>{x.normalPost.handle} · {x.normalPost.time}</span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.muted,
                  background: C.subtle,
                  border: `1px solid ${C.border}`,
                  padding: '3px 11px',
                  borderRadius: 999,
                }}
              >
                {x.normalClutterBadge}
              </span>
            </div>
            <div style={{ fontSize: 20, color: C.text, marginTop: 6 }}>{x.normalPost.text}</div>
          </div>
        </div>

        {/* Feed card 2: High-value Gem post with Sub-Header Signal Strip */}
        <div
          style={{
            padding: '24px 34px 28px',
            borderBottom: `1px solid ${C.border}`,
            background: signalP > 0.05 ? `rgba(234,246,239,${0.28 * signalP})` : '#fff',
            position: 'relative',
          }}
        >
          <div style={{ display: 'flex', gap: 16 }}>
            <Avatar a={x.gemPost.avatar} size={54} />
            <div style={{ flex: 1, minWidth: 0 }}>
              {/* Author row + saved Cyber Notebook pill */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: C.text }}>{x.gemPost.name}</span>
                <span style={{ fontSize: 18, color: C.muted }}>{x.gemPost.handle} · {x.gemPost.time}</span>
                {savedP > 0.02 ? (
                  <span
                    style={{
                      background: C.green,
                      color: '#fff',
                      fontSize: 15,
                      fontWeight: 800,
                      padding: '4px 12px',
                      borderRadius: 999,
                      boxShadow: `0 6px 18px ${C.green}55`,
                      transform: `scale(${0.6 + 0.4 * savedP})`,
                      opacity: Math.min(1, savedP * 2),
                    }}
                  >
                    {x.presetGem}
                  </span>
                ) : null}
              </div>

              {/* v0.6 / v0.7 Click-to-Toggle Sub-Header Signal Strip */}
              <div
                style={{
                  marginTop: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '7px 14px',
                  borderRadius: 12,
                  background: '#fff',
                  border: `1.5px solid ${popoverP > 0.1 ? C.green : C.selectedBorder}`,
                  boxShadow: signalP > 0.2 ? '0 8px 24px -10px rgba(19,134,95,0.35)' : 'none',
                  opacity: Math.min(1, signalP * 2),
                  transform: `translateY(${(1 - signalP) * 10}px) scale(${0.92 + 0.08 * signalP})`,
                }}
              >
                <span style={{ background: C.selected, color: C.greenDeep, fontWeight: 800, fontSize: 15, padding: '3px 10px', borderRadius: 8 }}>
                  {x.signalRising}
                </span>
                <span style={{ background: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: 15, padding: '3px 10px', borderRadius: 8 }}>
                  {x.signalHighSave}
                </span>
                <span style={{ fontSize: 16, fontWeight: 750, color: C.text }}>{x.gemPost.velocity}</span>
                <span style={{ color: C.border }}>|</span>
                <span style={{ fontSize: 16, fontWeight: 750, color: C.green }}>{x.gemPost.saveRatio}</span>
                <span style={{ color: C.border }}>|</span>
                <span style={{ fontSize: 15, fontWeight: 650, color: C.muted }}>{x.gemPost.domain}</span>
              </div>

              <div style={{ fontSize: 22, lineHeight: 1.46, color: C.text, marginTop: 12 }}>{x.gemPost.text}</div>
            </div>
          </div>
        </div>

        {/* PostXRayPopover (opens at f=64) */}
        {popoverP > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              left: 34,
              top: 392,
              width: 560,
              background: '#fff',
              borderRadius: 20,
              border: `1.5px solid ${C.selectedBorder}`,
              boxShadow: '0 28px 64px -16px rgba(23,43,36,0.3), 0 4px 14px rgba(23,43,36,0.08)',
              padding: '20px 22px',
              opacity: Math.min(1, popoverP * 2),
              transform: `translateY(${(1 - popoverP) * 20}px) scale(${0.92 + 0.08 * popoverP})`,
              transformOrigin: 'top left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Logo size={24} />
                <span style={{ fontSize: 20, fontWeight: 800, color: C.text }}>{x.popoverTitle}</span>
              </div>
              <span style={{ fontSize: 14, color: C.muted, fontWeight: 650 }}>{x.publishedAgo}</span>
            </div>

            {/* 2x2 Metrics Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {[
                { label: x.mVelocity, val: x.gemPost.velocity, accent: true },
                { label: x.mReach, val: x.gemPost.reach, accent: false },
                { label: x.mSaveRatio, val: x.gemPost.saveRatio, accent: true },
                { label: x.mEngRate, val: x.gemPost.engRate, accent: false },
              ].map((m, i) => (
                <div
                  key={i}
                  style={{
                    background: m.accent ? C.selected : C.subtle,
                    border: `1px solid ${m.accent ? C.selectedBorder : C.borderSubtle}`,
                    borderRadius: 13,
                    padding: '10px 14px',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.muted }}>{m.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 850, color: m.accent ? C.greenDeep : C.text, marginTop: 2 }}>{m.val}</div>
                </div>
              ))}
            </div>

            {/* Forensic Transparency Disclosures */}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: C.muted, marginBottom: 8 }}>{x.forensicTitle}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ background: C.dangerBg, color: C.danger, border: `1px solid ${C.dangerBorder}`, fontSize: 14, fontWeight: 750, padding: '5px 10px', borderRadius: 9 }}>
                  ⚠ {x.affiliateBadge}
                </span>
                <span style={{ background: C.warningBg, color: C.warning, border: `1px solid ${C.warningBorder}`, fontSize: 14, fontWeight: 750, padding: '5px 10px', borderRadius: 9 }}>
                  ↺ {x.renameAlert}
                </span>
                <span style={{ background: C.selected, color: C.greenDeep, border: `1px solid ${C.selectedBorder}`, fontSize: 14, fontWeight: 750, padding: '5px 10px', borderRadius: 9 }}>
                  🌐 {x.deepCheckResult}
                </span>
              </div>
            </div>

            {/* Action bar with Tag Author button */}
            <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
              <div
                style={{
                  background: frame >= CLICK_TAG_AT ? C.green : C.selected,
                  color: frame >= CLICK_TAG_AT ? '#fff' : C.greenDeep,
                  border: `1.5px solid ${C.green}`,
                  fontSize: 16,
                  fontWeight: 800,
                  padding: '8px 16px',
                  borderRadius: 11,
                }}
              >
                🏷️ {x.tagBtn}
              </div>
            </div>
          </div>
        ) : null}

        {/* Private Cyber Notebook Popover (opens at f=135) */}
        {notebookP > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              right: 28,
              top: 408,
              width: 446,
              background: '#fff',
              borderRadius: 20,
              border: `2px solid ${C.green}`,
              boxShadow: '0 32px 68px -18px rgba(19,134,95,0.32)',
              padding: '20px 22px',
              opacity: Math.min(1, notebookP * 2),
              transform: `translateY(${(1 - notebookP) * 24}px) scale(${0.9 + 0.1 * notebookP})`,
            }}
          >
            <div style={{ fontSize: 19, fontWeight: 850, color: C.text }}>{x.notebookTitle}</div>
            <div style={{ fontSize: 14, fontWeight: 650, color: C.green, marginTop: 4 }}>{x.notebookPrivateHint}</div>

            {/* Preset pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
              {[x.presetGem, x.presetClown, x.presetAi, x.presetWatch].map((label, idx) => {
                const selected = idx === 0 && frame >= CLICK_TAG_AT + 12;
                return (
                  <span
                    key={idx}
                    style={{
                      fontSize: 15,
                      fontWeight: 750,
                      padding: '6px 12px',
                      borderRadius: 999,
                      background: selected ? C.green : C.subtle,
                      color: selected ? '#fff' : C.text,
                      border: `1.5px solid ${selected ? C.green : C.border}`,
                      transform: selected ? 'scale(1.04)' : 'scale(1)',
                    }}
                  >
                    {label}
                  </span>
                );
              })}
            </div>

            {/* Private memo input */}
            <div
              style={{
                marginTop: 14,
                background: C.subtle,
                border: `1.5px solid ${C.border}`,
                borderRadius: 12,
                padding: '11px 14px',
                fontSize: 16,
                fontWeight: 600,
                color: C.text,
              }}
            >
              {x.memoText}
            </div>

            {/* Save button / Saved toast */}
            <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              {savedP > 0.05 ? (
                <span style={{ fontSize: 15, fontWeight: 800, color: C.green, opacity: Math.min(1, savedP * 2) }}>
                  ✓ {x.savedToast}
                </span>
              ) : (
                <span style={{ fontSize: 14, color: C.muted }}>chrome.storage.local</span>
              )}
              <div
                style={{
                  background: C.green,
                  color: '#fff',
                  fontSize: 16,
                  fontWeight: 800,
                  padding: '8px 20px',
                  borderRadius: 10,
                  transform: `scale(${frame >= SAVE_NOTE_AT && frame < SAVE_NOTE_AT + 8 ? 0.92 : 1})`,
                }}
              >
                {copy.isZh ? '保存备注' : 'Save Note'}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Animated Pointer Cursor */}
      <Cursor
        x={curX}
        y={curY}
        opacity={curOpacity}
        clickAt={[CLICK_STRIP_AT, CLICK_TAG_AT, SAVE_NOTE_AT]}
        clickLabel={copy.isZh ? '点击' : 'Click'}
      />
    </AbsoluteFill>
  );
};

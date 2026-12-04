import { interpolate, spring } from 'remotion';

// Shared beat grid — must match scripts/make-music.mjs (120 BPM).
export const FPS = 30;
export const BEAT = 15; // frames per beat (0.5 s)
export const BAR = BEAT * 4; // 60 frames (2 s)
export const TOTAL_BARS = 21;
export const DURATION = TOTAL_BARS * BAR; // 1260 frames = 42 s

/** Frame index of a given bar/beat. */
export const at = (bar: number, beat = 0) => Math.round(bar * BAR + beat * BEAT);

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** 1 on the beat, decaying to 0 before the next one. */
export const beatPulse = (frame: number, decay = 4, period = BEAT) => {
  const f = ((frame % period) + period) % period;
  return Math.exp(-f / decay);
};

export const pop = (frame: number, start: number, cfg: Partial<{ damping: number; stiffness: number; mass: number }> = {}) =>
  spring({ frame: frame - start, fps: FPS, config: { damping: 13, stiffness: 230, mass: 0.6, ...cfg } });

export const ramp = (frame: number, start: number, dur: number, from = 0, to = 1) =>
  interpolate(frame, [start, start + dur], [from, to], CLAMP);

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Section layout (21 bars = 42 s @ 120 BPM)
export const SECTIONS = {
  noise: { from: at(0), dur: BAR * 2 }, // 0–4s: X feed chaos hook
  reveal: { from: at(2), dur: BAR }, // 4–6s: KeepXClean v0.7 reveal
  clean: { from: at(3), dur: BAR * 4 }, // 6–14s: Smart Clean + Impersonation Radar + Protections
  xray: { from: at(7), dur: BAR * 4 }, // 14–22s: Post X-Ray + Top Signal Radar + Cyber Notebook
  quickPeek: { from: at(11), dur: BAR * 5 }, // 22–32s: Right-Click Quick Peek + Sticky Split-Theatre Video
  trust: { from: at(16), dur: BAR * 3 }, // 32–38s: <1ms speed + Zero new permissions + Bento proofs
  outro: { from: at(19), dur: BAR * 2 }, // 38–42s: Brand CTA lockup
} as const;

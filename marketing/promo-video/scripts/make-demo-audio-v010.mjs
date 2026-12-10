// Synthesizes a calm, understated Screen-Studio-style demo soundtrack (39.6s, 44.1kHz stereo WAV)
// for KeepXClean v0.10.0 Quick Peek realistic product walkthrough:
//   - Whisper-soft warm electric-piano / ambient chord bed (never overpowering, no promo EDM drums!)
//   - Crisp realistic tactile SFX locked 1:1 to demo frames: mouse clicks, right-click ticks,
//     scroll-wheel ratchets, mechanical keycap thocks (J / ->), subtle UI panel glide, and gentle seek chime.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const FPS = 30;
const DUR = 39.8; // 39.0s video + 0.8s tail
const N = Math.ceil(DUR * SR);

const L = new Float32Array(N);
const R = new Float32Array(N);

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const add = (tSec, fn, gain = 1, pan = 0) => {
  const start = Math.floor(tSec * SR);
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  fn((i, sample) => {
    const idx = start + i;
    if (idx >= 0 && idx < N) {
      L[idx] += sample * gl;
      R[idx] += sample * gr;
    }
  });
};

let seed = 0x51a7c0de;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xffffffff) * 2 - 1;
};

// 1. Whisper-soft warm Rhodes electric-piano pad chords (C major 9 / A minor 9 / F major 9 / G6)
const rhodesChord = (tSec, notes, durSec, gain = 0.085) => {
  const len = Math.floor(durSec * SR);
  for (let nIdx = 0; nIdx < notes.length; nIdx++) {
    const f = midi(notes[nIdx]);
    const pan = -0.32 + (nIdx / Math.max(1, notes.length - 1)) * 0.64;
    add(
      tSec + nIdx * 0.022,
      (put) => {
        for (let i = 0; i < len; i++) {
          const t = i / SR;
          const att = Math.min(1, t / 0.06);
          const rel = t > durSec - 0.55 ? Math.max(0, (durSec - t) / 0.55) : 1;
          const decay = Math.exp(-t * 0.52);
          const bell = Math.exp(-t * 7.5) * 0.16 * Math.sin(2 * Math.PI * f * 3 * t);
          const body = Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(2 * Math.PI * f * 2 * t);
          const trem = 0.94 + 0.06 * Math.sin(2 * Math.PI * 2.4 * t);
          put(i, (body + bell) * att * rel * decay * trem);
        }
      },
      gain / notes.length,
      pan,
    );
  }
};

// Gentle 4-second harmonic progression across 39s (calm, warm, authentic indie-tool mood)
const prog = [
  [57, 64, 67, 71, 74], // Am9
  [53, 60, 64, 67, 72], // Fmaj9
  [60, 64, 67, 71, 74], // Cmaj9
  [55, 62, 64, 67, 71], // G6
];
for (let step = 0; step < 10; step++) {
  const t = step * 3.85;
  if (t >= 37.5) break;
  const g = step === 9 ? 0.11 : 0.075;
  rhodesChord(t, prog[step % prog.length], 4.2, g);
}

// Ultra-subtle warm sub-bass root swell to give clean studio depth without any beat/drums
for (let step = 0; step < 10; step++) {
  const t = step * 3.85;
  if (t >= 37.5) break;
  const root = prog[step % prog.length][0] - 12;
  const f = midi(root);
  const len = Math.floor(3.9 * SR);
  add(
    t,
    (put) => {
      for (let i = 0; i < len; i++) {
        const x = i / SR;
        const env = Math.min(1, x / 0.4) * Math.min(1, Math.max(0, (3.9 - x) / 0.8));
        put(i, Math.sin(2 * Math.PI * f * x) * env);
      }
    },
    0.042,
    0,
  );
}

// 2. Realistic Tactile UI SFX (Screen Studio style)
const f2s = (frame) => frame / FPS;

// Crisp realistic mouse left-click
const mouseClick = (frame, gain = 0.32, pitch = 1.0) => {
  const len = Math.floor(0.036 * SR);
  add(
    f2s(frame),
    (put) => {
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const body = Math.sin(2 * Math.PI * (1550 * pitch - 650 * t * 30) * t) * Math.exp(-t * 170);
        const snap = rand() * Math.exp(-t * 320) * 0.45;
        put(i, (body * 0.65 + snap) * Math.min(1, t / 0.001));
      }
    },
    gain,
    0.05,
  );
};

// Distinctive right-click (subtle crisp double-transient: press + tactile detent)
const rightClick = (frame, gain = 0.36) => {
  mouseClick(frame, gain, 0.92);
  mouseClick(frame + 1.1, gain * 0.48, 1.22);
};

// Delicate scroll-wheel ratchet tick (for timeline scroll & 4K photo wheel zoom)
const wheelTick = (frame, gain = 0.13, pitch = 1.0) => {
  const len = Math.floor(0.018 * SR);
  add(
    f2s(frame),
    (put) => {
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const s = (Math.sin(2 * Math.PI * 2200 * pitch * t) * 0.55 + rand() * 0.45) * Math.exp(-t * 310);
        put(i, s);
      }
    },
    gain,
    0,
  );
};

// Satisfying mechanical keycap thock (for J / -> shortcuts)
const keycapThock = (frame, gain = 0.34, pitch = 1.0) => {
  const len = Math.floor(0.055 * SR);
  add(
    f2s(frame),
    (put) => {
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const thock = Math.sin(2 * Math.PI * (240 * pitch) * t) * Math.exp(-t * 72);
        const click = Math.sin(2 * Math.PI * (1950 * pitch) * t) * Math.exp(-t * 240) * 0.45;
        const noise = rand() * Math.exp(-t * 280) * 0.25;
        put(i, (thock * 0.72 + click + noise) * Math.min(1, t / 0.0012));
      }
    },
    gain,
    -0.06,
  );
};

// Ultra-soft airy UI glide (Split-Theatre open / close)
const softWhoosh = (frame, gain = 0.12, up = true) => {
  const len = Math.floor(0.18 * SR);
  let lp = 0;
  add(
    f2s(frame),
    (put) => {
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const env = Math.sin(Math.PI * p) * Math.pow(1 - p, 0.4);
        const cut = up ? 0.04 + 0.12 * p : 0.14 - 0.1 * p;
        lp += cut * (rand() - lp);
        put(i, lp * env);
      }
    },
    gain,
    0,
  );
};

// Gentle clean 2-note chime (timestamp 01:23 seek & like confirmation)
const softChime = (frame, note = 76, gain = 0.14) => {
  const len = Math.floor(0.24 * SR);
  const f = midi(note);
  add(
    f2s(frame),
    (put) => {
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const s = (Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(2 * Math.PI * f * 2 * t)) * Math.exp(-t * 14);
        put(i, s * Math.min(1, t / 0.004));
      }
    },
    gain,
    0.1,
  );
};

// Lock every SFX 1:1 to V010DemoScene frame constants!
// 1. Initial X feed scroll
for (const wf of [14, 21, 28, 35, 42]) wheelTick(wf, 0.11, 0.96);

// 2. Right-click video -> open Split-Theatre + right-side reply scroll
rightClick(86, 0.36);
softWhoosh(88, 0.13, true);
for (const wf of [184, 193, 202, 211]) wheelTick(wf, 0.1, 1.05);

// 3. Divider grab & settle
mouseClick(296, 0.22, 0.85);
mouseClick(384, 0.18, 1.15);

// 4. Click 01:23 timestamp -> jump to golden hour chapter
mouseClick(436, 0.32, 1.08);
softChime(438, 79, 0.15);

// 5. Filter Top -> OP -> All -> Load More -> Like -> Block
mouseClick(556, 0.26, 1.0);
mouseClick(592, 0.26, 1.05);
mouseClick(624, 0.24, 0.98);
mouseClick(650, 0.28, 1.04);
mouseClick(678, 0.3, 1.12);
softChime(680, 81, 0.13);
mouseClick(706, 0.3, 0.88);

// 6. Press J -> Photo Split-Theatre, Wheel Zoom 100% -> 220%, Press -> Slide 2/2
keycapThock(736, 0.34, 1.0);
softWhoosh(738, 0.09, true);
for (let i = 0; i < 8; i++) wheelTick(786 + i * 6, 0.12, 0.95 + i * 0.045);
keycapThock(854, 0.32, 1.12);

// 7. Press J -> Text centered, Press J -> Auto-resume GIF Split-Theatre
keycapThock(918, 0.33, 0.95);
softWhoosh(920, 0.09, false);
keycapThock(966, 0.34, 1.06);
softWhoosh(968, 0.12, true);

// 8. Right-click close -> back to x.com/home + gentle closing shimmer
rightClick(1030, 0.34);
softWhoosh(1032, 0.12, false);
softChime(1098, 72, 0.12);
softChime(1104, 79, 0.11);

// Master smooth fade-in / fade-out + gentle peak normalization (keep relaxed -14 LUFS demo volume)
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fadeIn = Math.min(1, t / 0.35);
  const fadeOut = t > 38.4 ? Math.max(0, (39.6 - t) / 1.2) : 1;
  const env = fadeIn * fadeOut;
  L[i] = Math.tanh(L[i] * env * 1.15);
  R[i] = Math.tanh(R[i] * env * 1.15);
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const norm = peak > 0 ? 0.78 / peak : 1;

const outBuf = Buffer.alloc(44 + N * 4);
outBuf.write('RIFF', 0);
outBuf.writeUInt32LE(36 + N * 4, 4);
outBuf.write('WAVE', 8);
outBuf.write('fmt ', 12);
outBuf.writeUInt32LE(16, 16);
outBuf.writeUInt16LE(1, 20);
outBuf.writeUInt16LE(2, 22);
outBuf.writeUInt32LE(SR, 24);
outBuf.writeUInt32LE(SR * 4, 28);
outBuf.writeUInt16LE(4, 32);
outBuf.writeUInt16LE(16, 34);
outBuf.write('data', 36);
outBuf.writeUInt32LE(N * 4, 40);

for (let i = 0; i < N; i++) {
  outBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * norm * 32767))), 44 + i * 4);
  outBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * norm * 32767))), 44 + i * 4 + 2);
}

const outPath = resolve(dirname(fileURLToPath(import.meta.url)), '../public/demo-audio-v010.wav');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, outBuf);
console.log(`wrote ${outPath} (${DUR.toFixed(2)} s, peak norm ×${norm.toFixed(2)})`);

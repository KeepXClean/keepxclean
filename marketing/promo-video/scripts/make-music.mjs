// KeepXClean v0.7 promo soundtrack — procedurally synthesized, royalty-free.
// 120 BPM · A minor · 21 bars (42 s) + tail. Writes public/music.wav
// Bar grid is shared with src/timing.ts: 1 bar = 2 s = 60 frames @ 30 fps.
// Includes beat-locked UI SFX (clicks, glides, chimes) for crisp tactile feedback.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s
const BAR = BEAT * 4; // 2.0 s
const BARS = 21;
const TAIL = 1.0;
const LEN = Math.ceil((BARS * BAR + TAIL) * SR);

const mk = () => [new Float32Array(LEN), new Float32Array(LEN)];
const drums = mk();
const music = mk();
const fx = mk();
const ui = mk(); // crisp tactile UI clicks, chimes & glides (not sidechained)
const verbSend = new Float32Array(LEN);
const duck = new Float32Array(LEN).fill(1);

let seed = 2026;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const noise = () => rand() * 2 - 1;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const t2i = (t) => Math.round(t * SR);
const barT = (bar, beat = 0) => bar * BAR + beat * BEAT;

class Biquad {
  constructor(type, freq, q = 0.707) {
    this.type = type;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(freq, q);
  }
  set(freq, q = this.q) {
    this.q = q;
    const w = (2 * Math.PI * Math.min(freq, SR * 0.45)) / SR;
    const cs = Math.cos(w);
    const a = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    const a0 = 1 + a;
    if (this.type === 'lp') {
      b0 = (1 - cs) / 2;
      b1 = 1 - cs;
      b2 = (1 - cs) / 2;
    } else if (this.type === 'hp') {
      b0 = (1 + cs) / 2;
      b1 = -(1 + cs);
      b2 = (1 + cs) / 2;
    } else {
      b0 = a;
      b1 = 0;
      b2 = -a;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0;
    this.a2 = (1 - a) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

const add = (bus, i, l, r = l) => {
  if (i < 0 || i >= LEN) return;
  bus[0][i] += l;
  bus[1][i] += r;
};

// ---------- drums & FX ----------
function kick(t, vel = 1) {
  const s = t2i(t);
  const n = t2i(0.45);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    const f = 46 + 150 * Math.exp(-tt * 32);
    ph += (2 * Math.PI * f) / SR;
    const amp = Math.exp(-tt * 5.5) * Math.min(1, tt * 800);
    let v = Math.tanh(Math.sin(ph) * 1.8) * amp * 0.9;
    if (tt < 0.004) v += noise() * 0.35 * (1 - tt / 0.004);
    add(drums, s + k, v * vel);
  }
  const dn = t2i(0.24);
  for (let k = 0; k < dn; k++) {
    const g = 0.25 + 0.75 * Math.pow(k / dn, 1.6);
    const i = s + k;
    if (i < LEN) duck[i] = Math.min(duck[i], g);
  }
}

function clap(t, vel = 1) {
  const s = t2i(t);
  const bp = new Biquad('bp', 1500, 1.1);
  const hp = new Biquad('hp', 600);
  const n = t2i(0.35);
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    let env = Math.exp(-tt * 16);
    for (const off of [0, 0.011, 0.022]) {
      if (tt >= off && tt < off + 0.009) env += 0.9 * Math.exp(-(tt - off) * 220);
    }
    const v = hp.run(bp.run(noise())) * env * 1.35 * vel;
    add(drums, s + k, v * 0.95, v * 1.05);
    verbSend[s + k] += v * 0.32;
  }
}

function hat(t, open = false, vel = 1, pan = 0) {
  const s = t2i(t);
  const hp = new Biquad('hp', 7600, 0.9);
  const n = t2i(open ? 0.26 : 0.055);
  const decay = open ? 11 : 75;
  const freqs = [3140, 4230, 5390, 6670, 8120, 9890];
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    let m = 0;
    for (const f of freqs) m += Math.sign(Math.sin(2 * Math.PI * f * tt));
    const v = hp.run(noise() * 0.7 + m * 0.08) * Math.exp(-tt * decay) * 0.3 * vel;
    add(drums, s + k, v * (1 - pan), v * (1 + pan));
  }
}

function snare(t, vel = 1) {
  const s = t2i(t);
  const bp = new Biquad('bp', 2200, 0.8);
  const n = t2i(0.18);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    ph += (2 * Math.PI * (190 + 60 * Math.exp(-tt * 40))) / SR;
    const v = (bp.run(noise()) * 1.15 * Math.exp(-tt * 22) + Math.sin(ph) * 0.5 * Math.exp(-tt * 30)) * vel;
    add(drums, s + k, v * 0.6);
    verbSend[s + k] += v * 0.15;
  }
}

function crash(t, vel = 1, len = 1.6) {
  const s = t2i(t);
  const hp = new Biquad('hp', 4200, 0.6);
  const hp2 = new Biquad('hp', 5200, 0.6);
  const n = t2i(len);
  const freqs = [2870, 3610, 4470, 5530, 7210];
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    let m = 0;
    for (const f of freqs) m += Math.sign(Math.sin(2 * Math.PI * f * tt + f));
    const env = Math.exp(-tt * 2.8) * Math.min(1, tt * 2000);
    add(fx, s + k, hp.run(noise() * 0.8 + m * 0.05) * env * 0.24 * vel, hp2.run(noise() * 0.8 + m * 0.05) * env * 0.24 * vel);
  }
}

function impact(t, vel = 1) {
  const s = t2i(t);
  const n = t2i(1.6);
  let ph = 0;
  const lp = new Biquad('lp', 900);
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    ph += (2 * Math.PI * (38 + 90 * Math.exp(-tt * 9))) / SR;
    const boom = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-tt * 2.5) * 0.82;
    const grit = lp.run(noise()) * Math.exp(-tt * 7) * 0.45;
    const v = (boom + grit) * vel;
    add(fx, s + k, v);
    verbSend[s + k] += grit * 0.38 * vel;
  }
  crash(t, vel * 1.0, 1.9);
}

function riser(t0, t1, vel = 1) {
  const s = t2i(t0);
  const n = t2i(t1 - t0);
  const bpL = new Biquad('bp', 300, 2.2);
  const bpR = new Biquad('bp', 300, 2.2);
  for (let k = 0; k < n; k++) {
    const p = k / n;
    if (k % 32 === 0) {
      const f = 250 * Math.pow(6800 / 250, p * p);
      bpL.set(f, 2.2);
      bpR.set(f * 1.03, 2.2);
    }
    const env = Math.pow(p, 2.2) * 0.7 * vel;
    add(fx, s + k, bpL.run(noise()) * env, bpR.run(noise()) * env);
    verbSend[s + k] += bpL.y1 * env * 0.28;
  }
}

// ---------- crisp tactile UI SFX ----------
function uiClick(t, pitch = 1200, vel = 0.7) {
  const s = t2i(t);
  const n = t2i(0.055);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    const f = pitch * Math.exp(-tt * 42) + 320;
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-tt * 95) * Math.min(1, tt * 2500);
    const v = (Math.sin(ph) * 0.8 + noise() * 0.12) * env * vel;
    add(ui, s + k, v, v);
  }
}

function uiPop(t, freqA = 520, freqB = 980, vel = 0.65) {
  const s = t2i(t);
  const n = t2i(0.11);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    const p = Math.min(1, tt / 0.065);
    const f = freqA + (freqB - freqA) * (1 - Math.pow(1 - p, 2));
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-tt * 34) * Math.min(1, tt * 1200);
    const v = Math.sin(ph) * env * vel;
    add(ui, s + k, v, v);
    verbSend[s + k] += v * 0.18;
  }
}

function uiChime(t, notes = [76, 81, 88], vel = 0.42) {
  notes.forEach((nt, idx) => {
    const s = t2i(t + idx * 0.055);
    const n = t2i(0.42);
    const f = midi(nt);
    for (let k = 0; k < n; k++) {
      const tt = k / SR;
      const env = Math.exp(-tt * 9.5) * Math.min(1, tt * 900);
      const v = (Math.sin(2 * Math.PI * f * tt) + 0.25 * Math.sin(2 * Math.PI * f * 2 * tt)) * env * vel;
      const pan = (idx - 1) * 0.25;
      add(ui, s + k, v * (1 - pan), v * (1 + pan));
      verbSend[s + k] += v * 0.35;
    }
  });
}

function uiWhoosh(t, dur = 0.26, vel = 0.55) {
  const s = t2i(t);
  const n = t2i(dur);
  const bpL = new Biquad('bp', 450, 2.0);
  const bpR = new Biquad('bp', 480, 2.0);
  for (let k = 0; k < n; k++) {
    const p = k / n;
    if (k % 16 === 0) {
      const f = 380 + 2600 * Math.sin(Math.PI * p);
      bpL.set(f, 2.0);
      bpR.set(f * 1.04, 2.0);
    }
    const env = Math.sin(Math.PI * p) * Math.sin(Math.PI * p) * vel;
    add(ui, s + k, bpL.run(noise()) * env, bpR.run(noise()) * env);
  }
}

// ---------- synth ----------
function saw(phase) {
  return 2 * (phase - Math.floor(phase + 0.5));
}

function synthNote({ t, dur, notes, cutoff = 1800, cutEnd = cutoff, q = 0.9, attack = 0.004, release = 0.08, gain = 0.15, detune = 0.12, voices = 3, width = 0.5, verb = 0.25, sub = 0 }) {
  const s = t2i(t);
  const n = t2i(dur + release);
  const lpL = new Biquad('lp', cutoff, q);
  const lpR = new Biquad('lp', cutoff, q);
  const osc = [];
  for (const note of notes) {
    for (let v = 0; v < voices; v++) {
      const d = voices === 1 ? 0 : (v / (voices - 1) - 0.5) * 2 * detune;
      osc.push({ f: midi(note + d), ph: rand(), pan: voices === 1 ? 0 : (v / (voices - 1) - 0.5) * 2 * width });
    }
  }
  const subF = notes.length ? midi(notes[0] - 12) : 0;
  let subPh = 0;
  const norm = 1 / Math.sqrt(osc.length);
  for (let k = 0; k < n; k++) {
    const tt = k / SR;
    if (k % 32 === 0) {
      const p = Math.min(1, tt / Math.max(dur, 0.001));
      const c = cutoff * Math.pow(cutEnd / cutoff, p);
      lpL.set(c, q);
      lpR.set(c, q);
    }
    let env = Math.min(1, tt / attack);
    if (tt > dur) env *= Math.max(0, 1 - (tt - dur) / release);
    let l = 0;
    let r = 0;
    for (const o of osc) {
      o.ph += o.f / SR;
      const x = saw(o.ph);
      l += x * (1 - o.pan);
      r += x * (1 + o.pan);
    }
    l *= norm;
    r *= norm;
    let yl = lpL.run(l) * env * gain;
    let yr = lpR.run(r) * env * gain;
    if (sub) {
      subPh += subF / SR;
      const sv = Math.sin(2 * Math.PI * subPh) * env * sub;
      yl += sv;
      yr += sv;
    }
    add(music, s + k, yl, yr);
    verbSend[s + k] += (yl + yr) * 0.5 * verb;
  }
}

// ---------- arrangement (21 bars = 42s) ----------
// Am – F – C – G (A minor)
const prog = [
  { root: 33, chord: [57, 60, 64, 69] }, // Am
  { root: 29, chord: [57, 60, 65, 69] }, // F
  { root: 36, chord: [55, 60, 64, 67] }, // C
  { root: 31, chord: [55, 59, 62, 67] }, // G
];

// Bars 0–1: HOOK (NoiseScene) — tension rising
for (let bar = 0; bar < 2; bar++) {
  for (let b = 0; b < 4; b++) {
    kick(barT(bar, b), 0.85);
    hat(barT(bar, b + 0.5), false, 0.85, 0.2);
    hat(barT(bar, b + 0.75), false, 0.45, -0.2);
  }
  for (let e = 0; e < 8; e++) {
    const p = (bar * 8 + e) / 16;
    synthNote({ t: barT(bar, e * 0.5), dur: 0.2, notes: [33], cutoff: 260 + p * 950, q: 3, gain: 0.35, voices: 2, detune: 0.08, width: 0.1, verb: 0, sub: 0.18 });
  }
}
clap(barT(0, 1), 0.7);
clap(barT(0, 3), 0.7);
clap(barT(1, 1), 0.7);
for (let k = 0; k < 8; k++) snare(barT(1, 2 + k * 0.25), 0.35 + k * 0.08);
riser(barT(1, 0), barT(2, 0), 1);

// Bar 2: REVEAL (KeepXClean v0.7)
impact(barT(2, 0), 1);
synthNote({ t: barT(2, 0), dur: 1.6, notes: [45, 57, 60, 64, 69, 76], cutoff: 3400, cutEnd: 950, attack: 0.005, release: 0.6, gain: 0.2, voices: 3, detune: 0.14, width: 0.8, verb: 0.6, sub: 0.25 });
kick(barT(2, 3), 0.7);
for (let k = 0; k < 4; k++) snare(barT(2, 3 + k * 0.25), 0.4 + k * 0.12);
riser(barT(2, 2), barT(3, 0), 0.55);

// Bars 3–19: Full driving groove with dynamic energy shifts per section
// Bars 3–6: Clean (tight punchy groove)
// Bars 7–10: X-Ray (adds airy sparkles & subtle pluck)
// Bars 11–15: Quick Peek + Split-Theatre CLIMAX (full harmonic lift + brighter 16th arp)
// Bars 16–18: Trust + Bento (punchy anthem energy)
// Bar 19: Outro hit, Bar 20: Final chord ring-out
for (let bar = 3; bar < 20; bar++) {
  const c = prog[(bar - 3) % 4];
  const isClimax = bar >= 11 && bar < 19;
  const isXRay = bar >= 7 && bar < 11;
  const isBreath = bar === 11; // tiny quarter-beat breath before Quick Peek drops
  for (let b = 0; b < 4; b++) {
    if (isBreath && b === 0) {
      impact(barT(bar, 0), 0.75);
    } else {
      kick(barT(bar, b), isClimax ? 1.0 : 0.92);
    }
    hat(barT(bar, b + 0.5), true, isClimax ? 0.78 : 0.65, 0.15);
    for (const sx of [0.25, 0.75]) hat(barT(bar, b + sx), false, 0.42, -0.25);
    if (b % 2 === 1) clap(barT(bar, b), isClimax ? 1.0 : 0.9);
    synthNote({
      t: barT(bar, b + 0.5),
      dur: 0.2,
      notes: [c.root],
      cutoff: isClimax ? 780 : 660,
      cutEnd: 360,
      q: 2.2,
      gain: 0.4,
      voices: 2,
      detune: 0.07,
      width: 0.1,
      verb: 0,
      sub: 0.28,
    });
  }
  const stabs = [0, 1.5, 2.75, 3.5];
  for (const st of stabs) {
    synthNote({
      t: barT(bar, st),
      dur: 0.11,
      notes: c.chord,
      cutoff: isClimax ? 4000 : 3200,
      cutEnd: 1300,
      q: 1.1,
      release: 0.12,
      gain: isClimax ? 0.18 : 0.15,
      voices: 3,
      detune: 0.13,
      width: 0.72,
      verb: 0.45,
    });
  }
  // Sparkling 8th/16th arp for X-Ray & Climax
  if (isXRay) {
    const arp = [c.chord[0] + 12, c.chord[2] + 12, c.chord[3] + 12, c.chord[1] + 12];
    for (let k = 0; k < 8; k++) {
      synthNote({ t: barT(bar, k * 0.5), dur: 0.07, notes: [arp[k % 4]], cutoff: 4200, cutEnd: 1800, release: 0.08, gain: 0.055, voices: 1, verb: 0.5 });
    }
  } else if (isClimax) {
    const arp = [c.chord[0] + 12, c.chord[1] + 12, c.chord[2] + 12, c.chord[3] + 12];
    for (let k = 0; k < 16; k++) {
      synthNote({ t: barT(bar, k * 0.25), dur: 0.05, notes: [arp[(k * 3) % 4]], cutoff: 5200, cutEnd: 2000, release: 0.06, gain: 0.062, voices: 1, verb: 0.5 });
    }
  }
}

// Section transition crashes & snare fills
for (const bar of [3, 7, 11, 16, 19]) crash(barT(bar, 0), bar === 3 || bar === 11 ? 0.95 : 0.78);
for (const bar of [6, 10, 15, 18]) {
  for (let k = 0; k < 4; k++) snare(barT(bar, 3 + k * 0.25), 0.32 + k * 0.1);
}
riser(barT(10, 1.5), barT(11, 0), 0.65);
riser(barT(18, 0.5), barT(19, 0), 0.65);

// Tactile UI SFX synced to visual moments
// CleanScene (bars 3–6): 4 spam rows fold on beats
for (let k = 0; k < 4; k++) {
  uiPop(barT(3, 1.5 + k * 1.25), 420, 860, 0.55);
}
// XRayScene (bars 7–10): gem signal chime, click X-Ray popover, save Cyber Notebook chime
uiChime(barT(7, 2.2), [76, 81, 88], 0.48);
uiClick(barT(8, 0.25), 1450, 0.75);
uiPop(barT(8, 0.35), 480, 960, 0.55);
uiClick(barT(9, 1.0), 1400, 0.75);
uiChime(barT(9, 3.0), [81, 85, 88], 0.45);
// QuickPeekScene (bars 11–15): right-click open, glide to left PiP, click Expand to Split-Theatre, right-click close
uiClick(barT(11, 2.2), 1150, 0.85);
uiPop(barT(11, 2.4), 380, 920, 0.65);
uiWhoosh(barT(13, 0.4), 0.28, 0.65);
uiClick(barT(14, 0.6), 1480, 0.8);
uiWhoosh(barT(14, 0.75), 0.26, 0.68);
uiClick(barT(15, 1.2), 1100, 0.85);
uiPop(barT(15, 1.35), 840, 380, 0.6);
// TrustScene (bar 16): speed impact; bars 17–18: 6 tiles pop
impact(barT(16, 0), 0.72);
for (let k = 0; k < 6; k++) uiPop(barT(17, k * 1.0), 500 + k * 45, 920 + k * 55, 0.35);

// Bars 19–20: Outro hit + grand final A-minor chord ring-out
impact(barT(19, 0), 0.8);
impact(barT(20, 0), 0.92);
synthNote({
  t: barT(20, 0),
  dur: 1.35,
  notes: [45, 57, 60, 64, 69, 72, 76],
  cutoff: 4200,
  cutEnd: 720,
  attack: 0.004,
  release: 1.25,
  gain: 0.22,
  voices: 3,
  detune: 0.14,
  width: 0.85,
  verb: 0.72,
  sub: 0.3,
});

// ---------- Schroeder reverb & mixdown ----------
function reverb(inp) {
  const outL = new Float32Array(LEN);
  const outR = new Float32Array(LEN);
  const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116];
  const aps = [225, 556, 441, 341];
  const runComb = (d, fb, damp, out, spread) => {
    const buf = new Float32Array(d + spread);
    let idx = 0;
    let lp = 0;
    const len = d + spread;
    for (let i = 0; i < LEN; i++) {
      const y = buf[idx];
      lp = y * (1 - damp) + lp * damp;
      buf[idx] = inp[i] + lp * fb;
      idx = (idx + 1) % len;
      out[i] += y;
    }
  };
  for (const d of combs) {
    runComb(d, 0.8, 0.3, outL, 0);
    runComb(d, 0.8, 0.3, outR, 23);
  }
  const runAp = (sig, d) => {
    const buf = new Float32Array(d);
    let idx = 0;
    for (let i = 0; i < LEN; i++) {
      const b = buf[idx];
      const y = -sig[i] + b;
      buf[idx] = sig[i] + b * 0.5;
      idx = (idx + 1) % d;
      sig[i] = y;
    }
  };
  for (const d of aps) {
    runAp(outL, d);
    runAp(outR, d + 17);
  }
  return [outL, outR];
}

const [rvL, rvR] = reverb(verbSend);
const mixL = new Float32Array(LEN);
const mixR = new Float32Array(LEN);
for (let i = 0; i < LEN; i++) {
  const g = duck[i];
  mixL[i] = drums[0][i] * 0.6 + music[0][i] * g * 0.48 + fx[0][i] * 0.48 + ui[0][i] * 0.55 + rvL[i] * 0.026 * (0.5 + 0.5 * g);
  mixR[i] = drums[1][i] * 0.6 + music[1][i] * g * 0.48 + fx[1][i] * 0.48 + ui[1][i] * 0.55 + rvR[i] * 0.026 * (0.5 + 0.5 * g);
}

let peak = 0;
for (let i = 0; i < LEN; i++) {
  mixL[i] = Math.tanh(mixL[i] * 1.1);
  mixR[i] = Math.tanh(mixR[i] * 1.1);
  peak = Math.max(peak, Math.abs(mixL[i]), Math.abs(mixR[i]));
}
const target = Math.pow(10, -1 / 20);
const norm = target / peak;
const fadeStart = t2i(BARS * BAR + TAIL - 0.6);

const buf = Buffer.alloc(44 + LEN * 4);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + LEN * 4, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write('data', 36);
buf.writeUInt32LE(LEN * 4, 40);
for (let i = 0; i < LEN; i++) {
  const f = i > fadeStart ? Math.max(0, 1 - (i - fadeStart) / (LEN - fadeStart)) : 1;
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixL[i] * norm * f)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixR[i] * norm * f)) * 32767), 46 + i * 4);
}

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'music.wav');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, buf);
console.log(`wrote ${out} (${(LEN / SR).toFixed(2)} s, peak norm ×${norm.toFixed(2)})`);

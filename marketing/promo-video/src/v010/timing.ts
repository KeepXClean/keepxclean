import { BAR, BEAT, at } from '../timing';

export const V010_TOTAL_BARS = 16;
export const V010_DURATION = V010_TOTAL_BARS * BAR; // 960 frames = 32 s @ 30 fps

export const V010_SECTIONS = {
  hook: { from: at(0), dur: BAR * 2 }, // 0–120f (0–4s)
  reveal: { from: at(2), dur: BAR }, // 120–180f (4–6s)
  showcase: { from: at(3), dur: BAR * 11 }, // 180–840f (6–28s)
  outro: { from: at(14), dur: BAR * 2 }, // 840–960f (28–32s)
} as const;

export { BAR, BEAT, at };

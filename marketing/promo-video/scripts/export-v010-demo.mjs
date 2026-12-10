// Renders bilingual (ZH + EN) KeepXClean v0.10.0 Quick Peek realistic product demos (1080p, 39s) + posters.
// Usage:
//   node scripts/export-v010-demo.mjs       # renders both ZH and EN
//   node scripts/export-v010-demo.mjs zh    # renders ZH only
//   node scripts/export-v010-demo.mjs en    # renders EN only
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync } from 'node:fs';

const OUT = 'out';
mkdirSync(OUT, { recursive: true });
const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit' });
};
const ff = (...args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

const arg = (process.argv[2] || 'all').toLowerCase();
const locales = arg === 'zh' ? ['zh'] : arg === 'en' ? ['en'] : ['zh', 'en'];

// 1. Synthesize calm Screen-Studio-style ambient + tactile UI SFX
run('node', ['scripts/make-demo-audio-v010.mjs']);

const produced = [];

for (const locale of locales) {
  const compId = locale === 'zh' ? 'V010DemoZH' : 'V010DemoEN';
  const rawMaster = `${OUT}/master-v010-demo-${locale}.mp4`;
  const finalMp4 = `${OUT}/keepxclean-v010-demo-${locale}-1080p.mp4`;
  const poster = `${OUT}/keepxclean-v010-demo-${locale}-poster.jpg`;

  run('npx', ['remotion', 'render', 'src/index.tsx', compId, rawMaster, '--log=error']);

  // X/Twitter recommended: H.264 High, BT.709 limited-range yuv420p, 30fps, AAC 192k 44.1kHz, +faststart
  ff(
    '-i', rawMaster,
    '-vf', 'scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-movflags', '+faststart',
    finalMp4,
  );
  // Poster taken from the iconic Split-Theatre moment (t=15.0s, golden-hour video + replies) instead of an ad card!
  ff('-ss', '15.0', '-i', rawMaster, '-frames:v', '1', '-q:v', '2', poster);
  rmSync(rawMaster, { force: true });
  produced.push(finalMp4, poster);
}

console.log('\n--- v0.10.0 Product Demo Export Summary ---');
for (const f of produced) {
  console.log(`${f.padEnd(52)} ${(statSync(f).size / 1024 / 1024).toFixed(2)} MB`);
}

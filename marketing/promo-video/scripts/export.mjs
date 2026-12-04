// Renders bilingual (ZH + EN) 1080p master videos with Remotion, then derives
// X/Twitter distribution MP4s (+ optional website WebM/MP4/poster & README GIF).
// Usage:
//   npm run export            # renders both ZH and EN 1080p MP4s + web/poster/gif (EN)
//   npm run export -- zh      # renders ZH 1080p MP4 + poster only
//   npm run export -- en      # renders EN 1080p MP4 + web/poster/gif
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { encodeWebVideos } from './encode-web.mjs';

const OUT = 'out';
mkdirSync(OUT, { recursive: true });
const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit' });
};
const ff = (...args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

const arg = (process.argv[2] || 'all').toLowerCase();
const locales = arg === 'zh' ? ['zh'] : arg === 'en' ? ['en'] : ['zh', 'en'];

// 0. Synthesize shared beat-synced soundtrack (42 s + tail)
run('node', ['scripts/make-music.mjs']);

const produced = [];

for (const locale of locales) {
  const compId = locale === 'zh' ? 'PromoZH' : 'PromoEN';
  const rawMaster = `${OUT}/master-${locale}.mp4`;
  const finalMp4 = `${OUT}/keepxclean-v07-promo-${locale}-1080p.mp4`;
  const poster = `${OUT}/keepxclean-v07-promo-${locale}-poster.jpg`;

  run('npx', ['remotion', 'render', 'src/index.tsx', compId, rawMaster, '--log=error']);

  // X / Twitter + YouTube + Product Hunt: H.264 High, BT.709 limited-range yuv420p, AAC 192k, faststart
  ff(
    '-i', rawMaster,
    '-vf', 'scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-movflags', '+faststart',
    finalMp4,
  );
  ff('-sseof', '-0.1', '-i', rawMaster, '-frames:v', '1', '-q:v', '2', poster);
  produced.push(finalMp4, poster);

  if (arg === 'all') {
    const webBase = locale === 'zh' ? 'keepxclean-promo-web-zh' : 'keepxclean-promo-web';
    encodeWebVideos(rawMaster, OUT, webBase);
    const webPoster = locale === 'zh' ? `${OUT}/keepxclean-promo-poster-zh.jpg` : `${OUT}/keepxclean-promo-poster.jpg`;
    ff('-sseof', '-0.1', '-i', rawMaster, '-frames:v', '1', '-q:v', '2', webPoster);
    const gifOut = locale === 'zh' ? `${OUT}/keepxclean-demo-zh.gif` : `${OUT}/keepxclean-demo.gif`;
    const gifFilter = 'fps=14,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
    ff('-ss', '22', '-t', '10', '-i', rawMaster, '-filter_complex', gifFilter, '-loop', '0', gifOut);
    produced.push(`${OUT}/${webBase}.webm`, `${OUT}/${webBase}.mp4`, webPoster, gifOut);
  }
}

console.log('\n--- Export Summary ---');
for (const f of produced) {
  console.log(`${f.padEnd(46)} ${(statSync(f).size / 1024 / 1024).toFixed(2)} MB`);
}

# KeepXClean v0.7 Bilingual Promo Video

A 42-second, beat-synced **Chinese (`PromoZH`) & English (`PromoEN`)** promo video built with [Remotion](https://www.remotion.dev/) (React → 1080p MP4). The soundtrack and tactile UI SFX are procedurally synthesized from code (`scripts/make-music.mjs`), so there are zero licensing issues.

- **Tempo**: 120 BPM, A minor. 1 bar = 2 s = 60 frames at 30 fps. Total = 21 bars (42 s / 1260 frames). Every cut, click, glide, and pop lands on the shared beat grid in `src/timing.ts`.
- **Brand**: light canvas `#f7f9f8`, brand green `#13865f`, mint tint `#eaf6ef`, and the approved transparent `shield-x-v1` master (`public/logo.svg`, following `AGENTS.md`).
- **Bilingual**: single parameterized Remotion template (`src/i18n.ts`) rendering native `zh` (`PromoZH`) and `en` (`PromoEN`) masters.

## Storyboard (42 s / 21 bars)

| Bars | Time | Scene | Highlights |
| --- | --- | --- | --- |
| 0–1 | 0–4 s | **Hook (`Noise`)** | Modern X chaos piles up on every 8th note (Blue reply-guys, 2s bot snipers, avatar clones, hidden `?ref=` links, lost scroll spot) → "够了。 / Enough." |
| 2 | 4–6 s | **Reveal** | Shockwave + transparent `shield-x-v1` slam + `KeepXClean v0.7` pill + tagline |
| 3–6 | 6–14 s | **01 · Precision Clean & Impersonation Radar** | 1.8s Bot Sniper, Blue reply-guys, cross-thread duplicates fold on beat; side-by-side **Avatar dHash (97%) Impersonator** comparison bar; real replies (`♥ 142`, author self-thread, `@grok`) stay green-protected + Feed Cleaner status |
| 7–10 | 14–22 s | **02 · Post X-Ray, Signal Radar & Cyber Notebook** | Ordinary posts stay at `0px` clutter; gems light up `🚀 Rising Hit` + `💎 High-Save`; click opens `PostXRayPopover` (2×2 metrics + forensic `?via=promo` / rename / location); 2-second **Private Cyber Notebook** tagging + **48h Local Top Signal Radar** |
| 11–15 | 22–32 s | **03 · Right-Click Quick Peek + Split-Theatre Video** | Right-click any post → instant Quick Peek with **`0.0ms` uninterrupted video** + purified replies → scroll replies as video glides left into **Sticky Floating PiP** → click **Expand** for full-height **Split-Theatre Mode** → right-click to close with **`0px` timeline scroll lost** |
| 16–18 | 32–38 s | **Speed & Zero-Compromise Trust** | `<1 ms` local GraphQL scanline punch (`uBlock Origin Lite` ready) + 2×3 Bento proof (`Only 2 Permissions` from v0.1→v0.7, 45 rules / 10 languages, Timed Mute, Dry-Run Sandbox, Zero Tracking, MIT OSS) |
| 19–20 | 38–42 s | **Outro CTA** | `KeepXClean v0.7` lockup + Chrome / Firefox free CTA + `keepxclean.com` (final frame doubles as poster) |

## Commands

```bash
npm install
npm run music      # regenerate public/music.wav (42 s BGM + UI SFX)
npm run studio     # live preview / scrub PromoZH & PromoEN in browser
npm run export     # render both ZH & EN 1080p MP4s (+ EN webm/mp4/poster/gif)
npm run export:zh  # render Chinese X 1080p MP4 + poster only
npm run export:en  # render English X 1080p MP4 + poster only
```

## Outputs (`out/`)

| File | Use |
| --- | --- |
| `keepxclean-v07-promo-zh-1080p.mp4` | Chinese X/Twitter post (1920×1080, H.264 High, limited-range BT.709, yuv420p, AAC 192k, faststart) |
| `keepxclean-v07-promo-en-1080p.mp4` | English X/Twitter, YouTube, Product Hunt (1920×1080, H.264 High, BT.709, AAC 192k, faststart) |
| `keepxclean-v07-promo-{zh,en}-poster.jpg` | Video thumbnail / poster end-card |
| `keepxclean-promo-web.webm` / `.mp4` | Website hero: muted, 1280 px, limited-range BT.709 / yuv420p, loopable |
| `keepxclean-demo.gif` | README: 10 s Quick Peek + Split-Theatre highlight, 960 px, 15 fps |

> Note: all accounts and posts shown in the video are fictional sample content.

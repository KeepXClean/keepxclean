# Store artwork — shield + x (v0.9.0 Quick Peek 2.5 & Signal Radar lineup)

Each of the ten supported languages has five 1280 × 800 RGB PNG screenshots, plus optional 440 × 280 and 1400 × 560 promotional artwork. The store's global promotional slots use English. Language-specific screenshots show localized production components with labeled sample data.

1. `01-quick-peek.png`: Right-Click Quick Peek 2.5 cockpit on X (Poll, Community Note, native interactions, `J`/`K` stepping, `.md` export).
2. `02-post-xray.png`: Live Post X-Ray sub-header badges (`Rising Hit`, `High-Save`, `Low-Reply`, affiliate `?ref=` link) with click-opened diagnostics card.
3. `03-signal-radar.png`: 48h Local Top Signal Radar (`#/history?tab=signals`) with category filters & 1-click Markdown digest export.
4. `04-spam-shield.png`: Zero-collateral spam, bot & AI-slop collapse bar expanded in context alongside clean high-signal posts.
5. `05-rules-cockpit.png`: Local-first Filter Rules control center (3 presets, 7 scene modes, strictly `storage` + `alarms` permissions).

`catalog.json` contains the exact artwork copy and localized fixture text. `descriptions/` contains the corresponding store descriptions, including accurate local-session and optional-report disclosures and an independent-project statement.

Run `pnpm --filter @keepxclean/extension preview:ui`, then open these pages:

- `http://127.0.0.1:5178/store-assets.html?lang=zh-CN&shot=1`
- `http://127.0.0.1:5178/promo-assets.html?lang=zh-CN&size=small`
- `http://127.0.0.1:5178/promo-assets.html?lang=zh-CN&size=large`

Use the matching viewport size and device scale factor 1, wait for `window.assetReady`, and export RGB PNG without alpha (`colorType=2`). The 50 screenshots are stored under `../assets/locales/<lang>/` as `01-quick-peek.png`, `02-post-xray.png`, `03-signal-radar.png`, `04-spam-shield.png`, and `05-rules-cockpit.png`. Legacy root asset paths are refreshed copies for compatibility.

The brand master and deterministic white-matte removal/export script are in `design/ui-light-v1/icon-concepts/shield-x-v1/`. PNG icons preserve transparency outside the rounded mint tile; screenshots and promotional artwork are RGB without alpha.

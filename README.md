<div align="center">
  <img src="apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Local-first, high-signal timeline &amp; reply filter extension for X (Twitter)</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Add_to_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <strong>English</strong> ·
    <a href="docs/readme/README.zh-CN.md">简体中文</a> ·
    <a href="docs/readme/README.zh-TW.md">繁體中文</a> ·
    <a href="docs/readme/README.ja.md">日本語</a> ·
    <a href="docs/readme/README.ko.md">한국어</a> ·
    <a href="docs/readme/README.es.md">Español</a> ·
    <a href="docs/readme/README.pt.md">Português</a> ·
    <a href="docs/readme/README.fr.md">Français</a> ·
    <a href="docs/readme/README.de.md">Deutsch</a> ·
    <a href="docs/readme/README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** filters spam, reply bots, lookalike impersonators, engagement bait, crypto shilling, and promoted ads on X (`x.com`) in under **1 ms** — directly inside your browser with local filtering and optional X account actions.

<div align="center">

<a href="https://keepxclean.com/#video">
    <img src="apps/web/public/promo/keepxclean-promo-poster.jpg" width="800" alt="KeepXClean 30-second promo video preview" />
  </a>
  <p><a href="https://keepxclean.com/#video"><strong>▶ Watch the 30-second promo video on keepxclean.com</strong></a></p>

</div>

## Highlights

- **Local-First, `< 1ms` Engine & Parse Health Self-Check**: Evaluates tweet payloads already delivered to your browser via X's own GraphQL streams with zero new extension permissions (`storage` + `alarms` only), zero account login, zero extra X API polling, smooth 60/120 FPS scrolling, and pure-local X GraphQL parse health self-checks (alerts with redacted diagnostic copy if X changes schemas, auto-recovers, zero telemetry).
- **X-Ray HUD, Global Impersonation Radar & Zero-Collateral Precision (`v0.5.0`)**:
  - **Zero-overhead X-Ray HoverCard HUD**, local same-UID `@handle` rename tracking, **Full-Scene Global Impersonation Radar** (homoglyph skeletons + scam affixes + 64-bit avatar `dHash` + declared `Parody` exemption), and **Private Cyber Notebook** 2-second account tags (`High-Signal`, `Contrarian`, `AI Matrix`, `Shill`, `Watchlist`) with tweet snapshots and `.kxc-pack.json` sharing.
  - **Personal Blue-verified reply-guy defense**, reply-section anti-flood, **same-thread duplicate reply spam**, **conversation thread trust propagation**, **self-thread & nested reply protection**, **high-like reply protection**, **two-tier creator bio-link awareness** (`linktr.ee` / `lit.link` creators with substantive replies preserved), and structured anti-framing crowd verdicts (`impersonation`, `ai_slop`, `crypto_shill`).
  - **Real-timestamp Snowflake sliding window & configurable dual-track frequency**: Measures bursts by actual publish time (eliminating search/history scroll false positives) and exempts reply discussions from lifetime daily averages.
  - **Grok interaction control & institutional/script precision**: Protects official `@grok` replies and `Business` / `Government` verified accounts from false positives, corrects X `zh`/`ja` Kanji mislabeling locally, and protects followed authors' **substantive Quote Tweets (`QT`)** from collateral auto-blocking.
  - Engagement/giveaway bait, **objective-tag-only community `crowdBlock`** (with dual-track objective tag pre-fill and 6s native-block tag upgrade), `#hashtag` / `$cashtag` stuffing, and **structured external-link domain + X Card (`card_url`, `vanity_url`, title/summary) filtering**.
  - **10-language public keyword packs (45 built-in rules)**, custom multi-scope rules, **1-click inline `+ Exclude Word` exceptions across custom, cloud, and offline `.kxc-pack.json` packs**, **Timed Mute (`24h` / `7d` / `30d` / `Permanent`)** across keywords, domains, and accounts, language allow/block lists, and promoted-ad removal.
- **7 Per-Scene Modes (`For You`, `Following`, `Lists`, `Communities`, `Explore`, `Replies`, `Search`) + `Bookmarks` & `Notifications` Safe Modes**: Independent per-scene presentation overrides, `/status/<id>/quotes` quote-list routing precision, saved Bookmarks & Notifications protection (ads stripped only), and expanded collapse-bar actions to adjust rules, add inline exclude words, or disable an item in one click.
- **Dry-Run Sandbox, 3-Way Native X Sync, Analytics & Optional Cloud Sync**: Pure-local `< 1ms` **Rules Dry-Run Backtest Sandbox**, 1-click **Suspected False-Positive filter** in `#/history`, **3-way Native X Sync (`Local-Only` / `X Mute` / `X Block`)**, clickable **per-rule stats + 7-day trend + pure-local Canvas 2D Battle Report PNG** (zero PII), **4.5-second undo window**, and **opt-in `chrome.storage.sync`** (default OFF).
- **10 Native UI Languages & Chrome/Firefox MV3**: Built-in support for `en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `es`, `pt`, `fr`, `de`, and `ru`.

## Installation

### Option 1: Chrome Web Store (Recommended)

Install in 1 click from the [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) — compatible with Google Chrome, Microsoft Edge, Brave, Arc, and other Chromium desktop browsers.

### Option 2: Manual Sideload (`.zip`)

1. Download the latest `keepxcleanextension-*-chrome.zip` from [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) and unzip it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

## Privacy & Security

- KeepXClean does not request passwords or DMs. It reads X account cookies locally for account identification and user-triggered X operations. Session cookies and web-client authorization values are used only with X, never sent to KeepXClean servers. Optional community reporting is described in the privacy policy.
- **Opt-In Defaults & Device-Local Lists**: On fresh install, `syncNativeXBlock`, `enableCrowdReport`, and optional cross-device sync (`chrome.storage.sync`) all default to **OFF**; optional sync excludes large local blocklists, allowlists, and history, and local parse health diagnostics contain zero PII and send zero telemetry.
- **Zero Telemetry**: No third-party analytics SDKs, ad trackers, or remote code execution.
- **Anonymous Community Sync**: Optional snapshot downloads (`credentials: 'omit'`) and one-way salted `SHA-256` reporter hashes for vote deduplication.
- Read the full bilingual [**Privacy Policy**](https://keepxclean.com/privacy/).

## Repository Structure & Development

```text
packages/shared/   Deterministic rule engine, X GraphQL parser, 10-language public packs (45 rules), offline pack validator & i18n
apps/extension/    WXT (Manifest V3 — Chrome & Firefox) extension, Shadow DOM UI, Canvas 2D Battle Report & background jobs
apps/server/       Cloudflare Workers API, D1 vote aggregation, snapshot cache & maintainer cloud-rules CLI
apps/web/          Official website & interactive browser sandbox (keepxclean.com)
tests/e2e/         5-tier virtual-DOM scenario & adversarial verification suite
tests/browser-e2e/ Real Chromium MV3 extension E2E suite
```

Requires **Node.js ≥ 20** and **pnpm**:

```bash
pnpm install
pnpm dev:ext      # Launch extension in development mode
pnpm lint         # Run ESLint across the workspace
pnpm typecheck    # Typecheck all workspace packages
pnpm test         # Run unit & integration tests (shared, extension, server, web)
pnpm test:e2e     # Run 5-tier scenario & adversarial test suite
pnpm build        # Production build across workspace
pnpm test:browser # Run real Chromium MV3 extension E2E
```

For release history, see [CHANGELOG.md](CHANGELOG.md). For Cloudflare Workers / D1 self-hosting, maintainer `cloud-rules` CLI, and CI/CD release configuration, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Author & License

- **Author**: X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **License**: Released under the [MIT License](LICENSE). KeepXClean is an independent open-source project and is not affiliated with X Corp.

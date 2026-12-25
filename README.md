<div align="center">
  <img src="apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Local-first, high-signal cockpit for X (Twitter) — &lt;1ms spam filter, Post X-Ray &amp; Right-Click Quick Peek</strong></p>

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

**KeepXClean** runs directly on X's (`x.com`) existing GraphQL streams in under **1 ms** — combining precision spam/bot/impersonator defense, click-to-toggle **Post X-Ray & 48h Local Top Signal Radar**, and **Right-Click Quick Peek with 0ms Sticky Split-Theatre video**, all locally with zero account login and strictly 2 permissions (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/#video">
    <img src="docs/assets/keepxclean-demo.gif" width="840" alt="KeepXClean v0.7 demo: Right-Click Quick Peek, 0ms Sticky Floating Video, and Split-Theatre mode" />
  </a>
  <p><a href="https://keepxclean.com/#video"><strong>▶ Watch the full 42-second promo video on keepxclean.com</strong></a></p>

</div>

## Highlights

- **Quick Peek 2.5 — Complete X Reading Cockpit, Markdown Vault Export, AI-Slop Shield & UI Clean (`v0.9.0`)**:
  - **Community Notes, Polls & Link Cards (Zero Extra Polling)**: Parses X `birdwatch_pivot` Community Notes (displayed inside Post X-Ray & Quick Peek with automatic positive **Top Signal Radar veto**), 2–4 option Polls with vote percentages & final status, and clean Link Cards (tracking params stripped) directly from existing GraphQL streams.
  - **Video Speed (`0.75×` – `2×`), Single-Key Cockpit Shortcuts & Native Quote**: Cycle playback speed across inline, Sticky Floating PiP, and Split-Theatre players via the speed pill (cleanly restoring feed speed on close), drive Quick Peek hands-free (`L` Like, `B` Bookmark, `T` Repost, `R` Reply, `C` Copy Markdown, `S` Pin Signal, `W` Wide, `M` Mute, `F` Fullscreen, `Shift+←/→` ±5s, `Alt+←` Back, `?` Cheat-Sheet), and open native Quote compose in one click.
  - **1-Click Obsidian/Notion `.md` Export & 48h Top Signal Digest**: Download any post/thread/article as a clean `.md` file with YAML Frontmatter (including `> [!NOTE]` Community Notes, Polls, and Link Cards), or copy/download your 48h Local Top Signal Radar as a structured Markdown digest.
  - **Pure-Local AI-Slop Reply Shield & 3 Optional X UI Clean Switches**: `< 0.1 ms` deterministic AI-slop reply detector (default ON in `Strict` preset only, exempting code/GitHub/arXiv, high-like, followed, and OP replies) plus 3 opt-in switches for left-nav bloat hiding, one-time default `Following` tab, and pure-Repost stripping in `Following` (preserving Quote Tweets).
- **Quick Peek 2.0 — Native Interactions, `J`/`K` Stepping, Full X Articles & Markdown Export (`v0.8.0`)**:
  - **Dual-channel native X actions** inside Quick Peek (**Reply**, **Repost**, **Like**, **X Bookmark**, and **Follow**): transparently proxies the underlying timeline card buttons first (instant timeline sync, zero automation risk) with dynamic GraphQL/REST bridge fallback and in-place native X Reply Modal triggering.
  - **In-window `J` / `K` continuous timeline stepping**: glide to the previous/next clean timeline post without closing Quick Peek (automatically skipping filtered/collapsed spam while keeping timeline shortcuts untouched when closed).
  - **Full X Articles rich reader & 1-click Markdown export**: auto-hydrates and declaratively renders X Articles (headings, lists, blockquotes, fenced code, safe links, cover & inline media into 4K Lightbox, plus Wide Reader mode), upgrades copy to clean **Markdown** (or Plain Text), and opens clicked links directly in an adjacent foreground tab (`Cmd/Ctrl + Click` for background) with CJK-safe URL parsing.
- **Right-Click Quick Peek, `0.0ms` Sticky Floating Video & Split-Theatre (`v0.7.0` – `v0.7.1`)**:
  - Right-click any post or folded interception bar (`Shift + Right-Click` keeps native browser menus) to inspect full posts in place without losing timeline scroll position — featuring `0.0ms` live `captureStream()` video continuation, `0ms` cached DOM photo reuse with progressive `name=orig` 4K Lightbox, Cinema View, ancestor + author Self-Thread + purified replies, in-window quoted/reply drill-down, and 1-click Copy Thread.
  - Scrolling past an active playing video automatically floats the exact same `<video>` node (`0.0ms` uninterrupted audio/video, equal-height inline placeholder, wheel-scroll forwarding to comments) into the left viewport with an isolated bottom control dock (**Expand / Restore** full-height **Split-Theatre** view, **Fullscreen**, scroll-back, and dismiss).
  - Right-click photos, Lightbox, or videos to close layers immediately, backed by a capture-phase trailing pointer shield and feed video mute guardian so closing never accidentally unmutes or clicks through onto X's feed player.
- **Click-to-Toggle Post X-Ray, 48h Local Top Signal Radar & Feed Clutter Cleaner (`v0.6.0` – `v0.7.0`)**:
  - Defaults to `signals_only` (`0px` clutter on ordinary posts) while highlighting `🚀 Rising Hit`, `💎 High-Save`, and `🎯 High views · Low replies` gems; clicking the sub-header strip opens `PostXRayPopover` with 2×2 velocity/reach/save metrics, embedded Author X-Ray alerts, unwound destination domains, affiliate `?ref=`/`?via=` disclosures, restricted-reply / necro-quote alerts, Author Content Diet, and 1-click `AboutAccountQuery` verification — caching up to 100 gems strictly on-device for 48h (`kxc_top_signals_v1`, never uploaded or synced).
  - Adds `< 5s` Snowflake bot sniper blocking, cross-thread copypasta dedup, GraphQL `"Discover more"` / `"Who to follow"` / `"Communities to join"` / Premium upsell stripping, optional right-sidebar & floating Grok declutter toggles, and an ES6 `XMLHttpRequest` subclass coexisting cleanly with **uBlock Origin Lite**.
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

Use **Node.js 22.22.2+ (22.x), 24.15.0+ (24.x), or 26+** and **pnpm**:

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

# KeepXClean — Chrome Web Store 提交与更新指南 (v0.10.1)

本文档整理了 Chrome Web Store Developer Dashboard 所需的全部产物路径、优化后的通俗商店标题/副标题/详情页文案、官方网址与开源说明、权限理由及隐私合规问卷答案，可直接复制粘贴使用。

---

## 1. 提交产物清单

| 用途 | 规格要求 | 项目内文件路径 |
| --- | --- | --- |
| **扩展上传包 (ZIP)** | Manifest V3 `.zip` | `apps/extension/.output/keepxcleanextension-0.10.1-chrome.zip` |
| **商店图标 (Store Icon)** | `128×128` PNG | `apps/extension/public/icon/icon-128.png` |
| **本地化截图（10 种语言 × 5 张）** | 每张 `1280×800`，RGB PNG | `release/chrome-web-store/assets/locales/<lang>/01-quick-peek.png` 至 `05-rules-cockpit.png` |
| **小型宣传图块** | `440×280`，RGB PNG | `release/chrome-web-store/assets/promo-small-440x280.png` |
| **顶部宣传图块** | `1400×560`，RGB PNG | `release/chrome-web-store/assets/promo-large-1400x560.png` |

语言：`en`、`zh-CN`、`zh-TW`、`ja`、`ko`、`de`、`es`、`pt`、`fr`、`ru`。后台对应 `zh_CN`、`zh_TW`、`pt_BR`。每种语言均上传五张：`01-quick-peek.png`（Quick Peek 2.5 右键驾驶舱）、`02-post-xray.png`（推文 X-Ray 实时信号诊断）、`03-signal-radar.png`（48 小时本机信息雷达与 Markdown 导出）、`04-spam-shield.png`（零误伤净化上下文）、`05-rules-cockpit.png`（本地优先规则中心）；全球通用截图使用英文完整五张。全球宣传图使用英文；额外本地化宣传图保存在各语言目录，供后续渠道使用。

文案与复现方法见 `release/chrome-web-store/creative/`。所有截图来自实际扩展组件和明确标注的示例数据，含透明盾牌 + x 新品牌；不得继续上传旧 X 图标或只有单张中文的旧截图组合。

### 官方在线地址与开源仓库

- **Chrome Web Store 地址**: `https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd`
- **官方网站 (Official Website / Homepage URL)**: `https://keepxclean.com`
- **GitHub 开源仓库 (MIT License)**: `https://github.com/KeepXClean/keepxclean`
- **隐私政策 (Privacy Policy URL)**: `https://keepxclean.com/privacy/`
- **支持与反馈邮箱**: `support@keepxclean.com`
- **公开防垃圾快照 CDN**: `https://api.keepxclean.com/v1/snapshot.json` · `https://cdn.keepxclean.com/v1/snapshot.json`

---

## 2. Store Listing（商店详情页文案）

> 扩展包内已包含 10 种语言的 `_locales/*/messages.json`（默认 `default_locale: "en"`），商店标题（Title）与副标题/简短摘要（Summary）会自动从扩展包读取；下方提供优化后的完整详细描述（Detailed Description）供粘贴到 Chrome Web Store 后台。

完整十语种描述以 `creative/descriptions/<lang>.txt` 为准，后台逐语种保存。

### Category & Language

- **Primary Category**: `Social & Communication`（或 `Workflow & Planning`）
- **Mature Content**: `No`

### English (Default — `en`)

**Title**（来自 `_locales/en/messages.json`）:
```text
KeepXClean - Block Spam, Bots & Ads on X (Twitter)
```

**Summary / Subtitle**（来自 `_locales/en/messages.json`，≤ 132 字符限制）:
```text
Free, open-source filter for X (Twitter): auto-collapse or hide spam replies, bots, impersonators & ads locally. keepxclean.com
```

**Detailed Description**:
```text
A free, open-source, local-first cockpit for X (Twitter) — combining < 1ms spam/bot/ad defense, Post X-Ray & 48h Top Signal Radar, and Right-Click Quick Peek 2.5 with zero login and strictly 2 permissions (storage + alarms).

FEATURES

• Right-Click Quick Peek 2.5 — Complete X Reading Cockpit
Right-click any post or collapsed bar (Shift + Right-Click keeps the browser menu) to read full threads, full X Articles, Community Notes, Polls, clean Link Cards, and 4K original photos without losing timeline scroll position. Features 0ms Sticky Floating Video & Split-Theatre expansion, 0.75×–2× playback speed, single-key shortcuts (L/B/T/R/C/S/W/M/F/?), J/K continuous timeline stepping, native in-window interactions (Reply, Repost, Like, Bookmark, Quote, Follow), and 1-click Obsidian/Notion-ready Markdown (.md) export with YAML Frontmatter.

• Click-to-Toggle Post X-Ray, 48h Local Top Signal Radar & Author X-Ray
Keeps ordinary posts clutter-free (0px) while surfacing Rising Hit, High-Save, and High-Views/Low-Replies gems (automatically vetoing Community-Note-flagged posts). Click to inspect velocity/save metrics, affiliate ?ref= disclosures, and author content diet, or export your 48h local Top Signal Radar as a Markdown digest. Hover any avatar for zero-polling X-Ray HoverCard context, local @handle rename history, full-scene impersonator detection, and 2-second private notebook tags.

• Precision Spam, Bot, AI-Slop & Ad Defense — Without Collateral
Filter reply spam, < 5s sniper bots, same-thread & cross-thread copypasta, local AI-slop replies (Strict preset), lookalike impersonators, external scam X Cards, GraphQL feed clutter ("Discover more" / "Who to follow" / Premium upsells), and promoted ads — while protecting real multi-turn threads, self-threads, substantive Quote Tweets, saved Bookmarks, Notifications, and official @grok / institutional accounts.

• Your Feed, Your Rules & Optional X UI Clean
Configure 7 per-scene modes (For You, Following, Lists, Communities, Explore, Replies, Search), 10-language public keyword packs (45 built-in rules), inline + Exclude Word exceptions, Timed Mute (24h/7d/30d), custom domains/keywords/regex, offline .kxc-pack.json rule packs, < 1ms Dry-Run Sandbox, local Battle Report PNG export, and optional X UI declutter switches (sidebar, floating Grok, left-nav bloat, default Following tab, hide pure reposts in Following).

• Local Filtering. Clear Choices.
10 native languages, light and dark themes, clean uBlock Origin Lite coexistence, and local-only parse health self-check. Optional chrome.storage.sync cross-device settings sync, native X Mute/Block sync, and community reporting are all OFF by default.

LOCAL-FIRST PRIVACY

KeepXClean does not request passwords or DMs. It reads X account cookies locally for account identification and user-triggered X operations. Session cookies and web-client authorization values are used only with X, never sent to KeepXClean servers. One-click Markdown (.md) exports run strictly locally in your browser. Optional community reporting is described in the privacy policy.

Optional reports include public details of the reported account, a reason, and a SHA-256-derived reporter identifier with account age. X session cookies and authorization values are not sent to KeepXClean servers. Optional chrome.storage.sync (off by default) syncs only filter rules, settings and private account notes while local blocklists, allowlists, Top Signal caches and logs stay on device; parse health checks run strictly locally with zero telemetry.

KeepXClean is an independent project. It is not affiliated with, endorsed by, or produced by X Corp.

Website & demo: https://keepxclean.com
Privacy policy: https://keepxclean.com/privacy/
Source code (MIT): https://github.com/KeepXClean/keepxclean
```

---

### 简体中文 (`zh-CN`)

**Title**（来自 `_locales/zh_CN/messages.json`）:
```text
KeepXClean - 屏蔽 X (Twitter) 垃圾评论、水军与广告
```

**Summary / Subtitle**（来自 `_locales/zh_CN/messages.json`，≤ 132 字符限制）:
```text
免费开源的 X (Twitter) 净化插件：自动折叠或屏蔽垃圾评论、水军机器人、高仿骗子、引流刷屏与推广广告，本地过滤，规则可调。官网 keepxclean.com
```

**Detailed Description**:
```text
KeepXClean 是免费开源、本地优先的 X（Twitter）高信噪比阅读与净化驾驶舱：集 < 1ms 垃圾水军/广告过滤、推文 X-Ray 与 48 小时高价值雷达、右键原地速览 Quick Peek 2.5 于一体，零账号登录、仅需 2 项权限（storage + alarms）。

功能亮点

• 右键原地速览 Quick Peek 2.5 — 完整 X 阅读驾驶舱
在时间线或折叠条上右键原地看全帖（Shift + 右键保留原生菜单），绝不丢失时间线滚动位置；零额外请求完整呈现 X 长文（Articles）、社区备注（Community Notes）、投票结果、干净外链卡片与 4K 原图灯箱。内置 0ms 吸顶悬浮画中画与分屏影院（Split-Theatre）、0.75×–2× 视频倍速、单键快捷键（L/B/T/R/C/S/W/M/F/?）、J/K 连续刷推、窗内原生互动（回复/转推/点赞/书签/引用/关注）以及一键下载 Obsidian/Notion 规范 YAML Frontmatter Markdown（.md）文件。

• 点击式推文 X-Ray、48h 本机高价值雷达与账号透视镜
普通推文保持 0px 零打扰，自动标亮飙升爆款、高收藏干货与高曝低评内容（被社区备注标记的帖子自动否决）；点击展开流速/收藏比诊断、返佣参数（?ref=）揭露与作者发帖成分，并支持一键复制或下载 48 小时本机高价值 Markdown 日报。原生头像悬浮卡零额外请求显示注册时长、改名历史与全场景高仿预警，并支持 2 秒私人备注标签。

• 精准拦截垃圾回复、秒评水军、AI 废话与广告，不误伤真实讨论
过滤垃圾评论、< 5 秒秒评 Bot、同贴/跨贴复读水军、纯本地 AI 废话评论（强力预设开启）、高仿账号、外链诈骗卡片、GraphQL「发现更多 / 推荐关注 / Premium 促销」杂项与推广广告；同时保护多轮真实对话、连载长推串、带评引用贴（QT）、书签、通知及官方 @grok 与机构账号。

• 你的信息流、你定规则，加可选极简界面开关
支持 7 大场景独立模式、10 语种公共词库包（45 条规则）、折叠条内联「+ 例外词」、定时静默（24h/7d/30d）、结构化域名/关键词/正则、离线 .kxc-pack.json 规则包、< 1ms 本机规则试运行沙盒与本地战报 PNG 导出；并提供右侧栏、悬浮 Grok、左侧冗余导航、默认「正在关注」标签页与关注流隐藏纯转推（保留带评引用）等可选极简开关。

• 本地过滤，每项选择都清楚
内置 10 种原生语言与明暗主题，与 uBlock Origin Lite 完美共存并带纯本地解析健康自检；可选 chrome.storage.sync 跨设备配置同步、同步 X 静音/拉黑与社区举报均默认关闭。

本地优先与隐私

KeepXClean 不索取密码或私信。扩展会在本地读取 X 账号 Cookie，用于账号识别及用户触发的 X 操作；会话 Cookie 和网页客户端授权值仅用于与 X 通信，不会发送至 KeepXClean 服务器。一键导出 Markdown（.md）文件全程在浏览器本地完成。可选社区举报的数据范围见隐私政策。

可选举报包含被举报账号的公开资料、原因，以及提交者的 SHA-256 派生标识和账号年龄；X 会话 Cookie 与授权值不发送至 KeepXClean 服务器。可选跨设备同步（chrome.storage.sync，默认关闭）仅同步规则、偏好设置与私人备注标签，本地黑白名单、高价值缓存与日志始终留存本机；解析健康自检全程本地运行，零遥测。

KeepXClean 是独立项目，与 X Corp. 无关联，未经其背书，也非其出品。

官网与演示: https://keepxclean.com
隐私政策: https://keepxclean.com/privacy/
开源代码（MIT）: https://github.com/KeepXClean/keepxclean
```

---

## 3. Privacy Practices（隐私权实践标签页）

### 3.1 Single Purpose Description（单一用途说明）

```text
KeepXClean filters unwanted posts, reply spam, impersonators, engagement bait, and promoted ads on X (x.com and twitter.com) locally in the user's browser according to user-configured rules and allow/block lists.
```

### 3.2 Permission Justifications（权限理由）

#### `storage`
```text
Required to store the user's filter rules, preset selection, per-scene overrides, interface language, custom keywords/domains, offline rule packs, private account notes, local handle history, protected anchors, local UID allowlist/blocklist, cached public community snapshot, 7-day stats, local-only parse health status, and recent local interception logs on the user's device via chrome.storage.local. If the user explicitly opts in to Cross-Device Sync (disabled by default, zero new permissions), only filter rules, preferences, domains, rule packs, and private account notes (up to 500 entries) are synced via chrome.storage.sync while local blocklists, allowlists, and logs remain strictly on device.
```

#### `alarms`
```text
Required in Manifest V3 service workers to schedule periodic background refreshes (every 30 minutes) of the static public community snapshot JSON, prune expired Timed Mutes, flush debounced optional sync pushes, and process the 4.5-second quick-block undo window reliably across service worker suspension.
```

#### Host Permissions (`*://*.x.com/*`, `*://*.twitter.com/*`, `https://*.keepxclean.com/*`, `https://keepxclean.com/*`)
```text
X/Twitter host access runs the local filter, X-Ray HoverCard HUD, and in-page controls, reads the account UID cookie locally, and uses the existing X session for user-requested lookup, block/mute list import, and optional native mute/block sync. Session cookies and authorization values are used only with X, never sent to KeepXClean. KeepXClean hosts provide public JSON snapshots and optional structured reports: public target UID/handle/name/follower count, objective reason tag (plus optional impersonated target UID), and a SHA-256-derived reporter identifier with account age. Request IPs are used only for short-lived abuse rate limits. No remote executable code is loaded.
```

#### Optional Host Permissions (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`)
```text
Requested at runtime ONLY if an advanced user explicitly configures a custom self-hosted community snapshot HTTPS/local server URL in Preferences. Never requested by default.
```

### 3.3 Remote Code（远程代码声明）

- **Are you using remote code?** → 选择 **`No, I am not using remote code`**
- 说明（如审核表单要求补充）：
  ```text
  All executable JavaScript and CSS are bundled inside the extension package at build time. Periodic updates from keepxclean.com consist strictly of declarative JSON data (UID report counts and plain keyword/regex strings) parsed with JSON.parse and evaluated by the bundled rule engine; no external scripts or eval() are ever loaded or executed.
  ```

### 3.4 Data Usage Disclosures（数据使用勾选指南）

按 [Chrome Web Store 官方 FAQ 第 3、4 项](https://developer.chrome.com/docs/webstore/user_data/) 披露完整处理范围：仅在本地处理的数据也需要勾选，不能以“不上传服务器”为由排除。

| 表单类别 | 选择 | 实际用途 |
| --- | --- | --- |
| Personally identifiable information | 勾选 | 本地账号 UID；可选举报中的目标公开 UID、用户名、昵称及提交者派生标识 |
| Authentication information | 勾选 | 现有 X 会话 Cookie、CSRF Cookie 和网页客户端授权值，用于用户触发的 X 操作；不会发送至 KeepXClean 服务器 |
| Location | 勾选 | 服务端使用请求 IP 执行短期防滥用限流；不请求设备定位 |
| User activity | 勾选 | X 页面请求拦截、本地过滤记录，以及用户触发的拉黑、导入与可选举报操作 |
| Website content | 勾选 | 本地处理 X 帖子和公开账号资料 |
| Health / Financial / Personal communications / Web history | 不勾选 | 不处理这些类别，不收集一般浏览历史、私信或支付信息 |

未开启社区共享时，不提交社区举报；公开快照请求不携带账号标识或 Cookie。全新安装下，`syncNativeXBlock`、`enableCrowdReport` 与可选跨设备同步（`chrome.storage.sync`）均默认关闭，且本地解析健康自检不产生任何遥测。开启社区共享后，用户触发的举报包含目标公开数字 UID、@handle、显示名称、粉丝数、原因、提交者 UID 的 SHA-256 派生标识及账号年龄。哈希标识用于去重，并非保证无法关联个人的匿名数据。

以下三项合规承诺均勾选：

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

### 3.5 Privacy Policy URL

```text
https://keepxclean.com/privacy/
```

### 3.6 Reviewer Test Instructions (`/testcredentials`, ≤ 500 chars)

```text
No KeepXClean account or login is required.
1. Open Popup or Options to inspect Rules (local AI-Slop shield, Dry-Run Sandbox), Keywords/Packs, Accounts, History (Top Signal Radar & Markdown export), and Preferences (Quick Peek 2.5, UI Clean, 10 languages).
2. On https://x.com/home or any public thread, right-click a post to open Quick Peek 2.5 (Community Notes, Polls, playback speed, ? shortcuts, .md export). All sharing/sync options default to OFF.
```

---

## 4. 发布前一键复验命令

每次重新打包上传前可执行：

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm --filter @keepxclean/extension zip && pnpm --filter @keepxclean/extension build:firefox && pnpm --filter @keepxclean/extension zip:firefox && pnpm test:browser && pnpm --filter @keepxclean/web build
```

生成的上传包位于：
`apps/extension/.output/keepxcleanextension-0.10.1-chrome.zip`

# KeepXClean — Chrome Web Store 提交与更新指南 (v0.8.0)

本文档整理了 Chrome Web Store Developer Dashboard 所需的全部产物路径、优化后的通俗商店标题/副标题/详情页文案、官方网址与开源说明、权限理由及隐私合规问卷答案，可直接复制粘贴使用。

---

## 1. 提交产物清单

| 用途 | 规格要求 | 项目内文件路径 |
| --- | --- | --- |
| **扩展上传包 (ZIP)** | Manifest V3 `.zip` | `apps/extension/.output/keepxcleanextension-0.8.0-chrome.zip` |
| **商店图标 (Store Icon)** | `128×128` PNG | `apps/extension/public/icon/icon-128.png` |
| **本地化截图（10 种语言 × 5 张）** | 每张 `1280×800`，RGB PNG | `release/chrome-web-store/assets/locales/<lang>/01-rules.png` 至 `05-preferences.png` |
| **小型宣传图块** | `440×280`，RGB PNG | `release/chrome-web-store/assets/promo-small-440x280.png` |
| **顶部宣传图块** | `1400×560`，RGB PNG | `release/chrome-web-store/assets/promo-large-1400x560.png` |

语言：`en`、`zh-CN`、`zh-TW`、`ja`、`ko`、`de`、`es`、`pt`、`fr`、`ru`。后台对应 `zh_CN`、`zh_TW`、`pt_BR`。每种语言均上传五张：过滤规则、关键词、折叠与恢复、黑白名单、偏好与可选共享；全球通用截图使用英文完整五张。全球宣传图使用英文；额外本地化宣传图保存在各语言目录，供后续渠道使用。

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
A free, open-source browser extension for a cleaner X (Twitter) timeline, search results and replies.

FEATURES

• Make room for better posts — without collateral false positives.
Filter spam replies, same-thread copy-paste duplicates, impersonators and promoted ads while protecting real multi-turn thread discussions, author self-threads, substantive Quote Tweets, saved Bookmarks, and official @grok / institutional accounts. Configure For You, Following, Lists, Replies and Search scene modes independently.

• Your feed. Your rules.
10-language public keyword packs (45 built-in rules), structured external-link domain filtering, custom keywords with plain-text exclude words and regex, real-timestamp Snowflake sliding windows, plus offline shareable .kxc-pack.json rule packs.

• Clean up without losing context.
Collapse unwanted posts, inspect the reason, jump straight to adjust the matched rule or disable a specific item in one click, test rules locally in < 1 ms in the Dry-Run Sandbox, review suspected false positives in History, and export a local Battle Report PNG.

• Keep the people you trust — with X-Ray context and private notes.
Inspect account age, list inclusions, Parody labels, and local @handle rename history inside X HoverCards; catch lookalike impersonators across timelines and replies; attach private 2-second notebook tags; and import your existing X blocked or muted accounts by permanent ID.

• Local filtering. Clear choices.
10 languages and light or dark themes, plus local-only parse health self-check. Optional chrome.storage.sync cross-device settings sync, X block sync and community reporting are all off by default.

LOCAL-FIRST PRIVACY

KeepXClean does not request passwords or DMs. It reads X account cookies locally for account identification and user-triggered X operations. Session cookies and web-client authorization values are used only with X, never sent to KeepXClean servers. Optional community reporting is described in the privacy policy.

Optional reports include public details of the reported account, a reason, and a SHA-256-derived reporter identifier with account age. X session cookies and authorization values are not sent to KeepXClean servers. Optional chrome.storage.sync (off by default) syncs only filter rules, settings and private account notes while local blocklists, allowlists and logs stay on device; parse health checks run strictly locally with zero telemetry.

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
KeepXClean 是免费开源的浏览器扩展，帮助你管理 X（Twitter）时间线、搜索结果与评论区中的不想看内容。

功能亮点

• 把注意力留给值得读的内容，不误伤真实讨论
过滤垃圾回复、同贴复读水军、高仿账号与推广广告，同时保护评论区多轮对话分支、连载长推串、关注人的带评引用贴、书签收藏以及官方 @grok 与金标/灰标机构账号；支持「为你推荐」「正在关注」「列表」「评论」「搜索」独立分场景策略。

• 你的信息流，你来定规则
内置 10 语种公共词库包（45 条规则）、结构化外链域名过滤、支持排除词（例外词）的自定义关键词与正则、基于真实发布时间的滑动窗口，并支持纯离线 .kxc-pack.json 主题规则包导入导出。

• 收起噪音，也保留上下文
折叠不想看的帖子，查看命中原因；展开后可直达调整规则或一键停用命中词条，内置 < 1ms 纯本地规则试运行沙盒、拦截历史「疑似误伤」快捷筛选与本地净空战报 PNG 导出。

• 账号透视镜、全场景防高仿与私人备注本
在原生头像悬浮卡中零额外请求查看注册时长、列表收录数、恶搞声明与同 UID 曾用名；全场景识别高仿李鬼并保护真身锚点；2 秒贴上私人备注标签，并用永久账号 ID 导入已有的 X 拉黑或静音名单。

• 本地过滤，每项选择都清楚
界面支持 10 种语言与明暗主题，并内置纯本地解析健康自检；可选 chrome.storage.sync 跨设备配置同步、同步 X 拉黑与社区举报均默认关闭。

本地优先与隐私

KeepXClean 不索取密码或私信。扩展会在本地读取 X 账号 Cookie，用于账号识别及用户触发的 X 操作；会话 Cookie 和网页客户端授权值仅用于与 X 通信，不会发送至 KeepXClean 服务器。可选社区举报的数据范围见隐私政策。

可选举报包含被举报账号的公开资料、原因，以及提交者的 SHA-256 派生标识和账号年龄；X 会话 Cookie 与授权值不发送至 KeepXClean 服务器。可选跨设备同步（chrome.storage.sync，默认关闭）仅同步规则、偏好设置与私人备注标签，本地黑白名单与日志始终留存本机；解析健康自检全程本地运行，零遥测。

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
1. Open the extension popup or Full Settings (Options) to inspect Rules, Dry-Run Sandbox, Keywords/Packs, Accounts (Block/Allow/Private Notes/Protected Anchors), History, and Preferences (10 languages).
2. Visit https://x.com/home or any public thread: spam/promoted posts collapse locally; hover any avatar to inspect the local X-Ray HoverCard dock or click the tag icon on a post to attach a private local note. All sharing/sync options default to OFF.
```

---

## 4. 发布前一键复验命令

每次重新打包上传前可执行：

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm --filter @keepxclean/extension zip && pnpm --filter @keepxclean/extension build:firefox && pnpm --filter @keepxclean/extension zip:firefox && pnpm test:browser && pnpm --filter @keepxclean/web build
```

生成的上传包位于：
`apps/extension/.output/keepxcleanextension-0.8.0-chrome.zip`

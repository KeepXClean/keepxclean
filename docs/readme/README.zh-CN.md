<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>本地优先的 X（Twitter）高信噪比净空、透视与速览驾驶舱</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_应用商店-添加至_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=zh-CN"><img src="https://img.shields.io/badge/官方网站-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/开源协议-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <strong>简体中文</strong> ·
    <a href="./README.zh-TW.md">繁體中文</a> ·
    <a href="./README.ja.md">日本語</a> ·
    <a href="./README.ko.md">한국어</a> ·
    <a href="./README.es.md">Español</a> ·
    <a href="./README.pt.md">Português</a> ·
    <a href="./README.fr.md">Français</a> ·
    <a href="./README.de.md">Deutsch</a> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** 直接在浏览器本地解析 X（`x.com`）既有的 GraphQL 数据流，以 **低于 1 ms** 的确定性引擎整合精准水军/高仿号净空、**推文 X-Ray 透视与本机 48h 信号雷达**、以及**右键原地速览窗 + 0ms 悬浮分屏影院视频**——无需额外注册、始终仅需 2 项最小权限（`storage` + `alarms`），刷推保持 60/120 FPS 丝滑顺畅。

<div align="center">

<a href="https://keepxclean.com/?lang=zh-CN#video">
    <img src="../assets/keepxclean-demo-zh.gif" width="840" alt="KeepXClean v0.7 演示动图：右键原地速览、0ms 悬浮画中画与分屏影院模式" />
  </a>
  <p><a href="https://keepxclean.com/?lang=zh-CN#video"><strong>▶ 前往官网观看 42 秒完整宣传视频</strong></a></p>

</div>

## 核心亮点

- **Quick Peek 2.5 — 完整 X 阅读驾驶舱、一键 `.md` 导出、AI 废话拦截与极简界面（`v0.9.0`）**：
  - **零额外请求解析社区备注、投票与外链卡片**：直接复用 X 现有 GraphQL 响应解析 **Community Notes**（推文 X-Ray 与速览窗同步呈现，并自动否决高价值雷达正向标亮）、2–4 项投票进度与结票状态、以及剥离追踪参数的干净外链预览卡（含引用贴）。
  - **视频倍速（`0.75×` – `2×`）、单键驾驶舱快捷键与原生引用**：倍速同步覆盖窗内播放器、悬浮画中画与分屏影院（点击倍速胶囊循环切换，关窗自动恢复原速）；支持 `L` 赞 / `B` 藏 / `T` 转 / `R` 回 / `C` 复 / `S` 置顶信号 / `W` 宽 / `M` 静音 / `F` 全屏 / `Shift+←/→` ±5秒 / `Alt+←` 返回 / `?` 速查表，并新增一键原生引用（Quote）。
  - **知识库级 `.md` 下载 & 48h 高价值日报导出**：一键下载含 YAML Frontmatter 的 `.md` 文件（完整保留社区备注、投票与卡片），并支持在 48 小时高价值雷达一键复制或下载 Markdown 汇总。
  - **纯本地 AI 废话评论防御 & 3 项极简界面开关**：`< 0.1 ms` 确定性本地 AI 废话检测（仅在「强力」预设默认开启，自动豁免代码/GitHub/arXiv/高赞/已关注/OP），并新增隐藏左侧冗余导航、每会话首次自动切「正在关注」、关注流隐藏纯转推（保留带评引用）三项可选开关。
- **Quick Peek 2.0 — 窗内原生互动、`J`/`K` 连续刷推、X 长文完整阅读与一键 Markdown 导出（`v0.8.0`）**：
  - **双通道窗内原生互动**（回复、转推、点赞、X 书签、关注）：优先透明代理时间线原帖原生按钮（红心/书签瞬时同步、零风控），钻取或回收帖自动走动态 GraphQL/REST 桥接兜底；点击回复原地唤起 X 原生站内回复弹窗。
  - **窗内 `J` / `K` 连续刷推**：不关窗即可按 `J` / `K` 或顶栏按钮连刷整条纯净信息流，自动跳过已拦截/折叠噪音并轻柔同步背后时间线；关窗后绝不劫持任何时间线快捷键。
  - **X Articles 富文本阅读器 & 一键 Markdown 导出**：自动补全并纯声明式渲染完整 X 长文（标题、列表、引用、代码块、安全链接、封面与插图直进 4K Lightbox，支持宽屏阅读），默认一键复制规范 **Markdown**（支持纯文本切换），并优化弹窗链接为左键前台紧邻新标签打开（`Cmd/Ctrl + 点击` 后台打开）与 CJK 网址精准解析。
- **右键原地速览窗、`0.0ms` 吸顶悬浮视频与分屏影院（`v0.7.0` – `v0.7.1`）**：
  - 在时间线或折叠条上右键直接原地弹出速览窗（`Shift + 右键` 保留原生菜单），绝不丢失时间线滚动位置；内置 `0.0ms` `captureStream()` 视频无缝续播、4K 原图灯箱、影院宽屏、上下文祖先串与作者自连载、自动净化的评论区、引用贴窗内钻取及一键复制整串 Thread。
  - 播放视频时往下刷评论，同一 `<video>` 节点自动以 `0.0ms` 无中断左浮吸顶（保留等高占位并支持滚轮透传刷评论），配备物理隔离的底部控制坞，支持一键**展开全高分屏影院（Split-Theatre）**、全屏播放与一键回滚。
  - 在图片、灯箱或悬浮视频上右键直接关闭当前层，并配捕获期尾随事件护盾与原贴视频静音守护，关窗绝不误触原时间线或意外取消静音。
- **点击式推文 X-Ray、48h 本机高价值雷达与信息流深度净化（`v0.6.0` – `v0.7.0`）**：
  - 默认采用 `signals_only`（普通推文 `0px` 零打扰），高价值内容自动亮起 `🚀 飙升爆款`、`💎 高收藏干货`、`🎯 高曝低评`；点击姓名下方条展开 2×2 流速/破圈/收藏比诊断卡，内联展示作者高仿/改名预警、真实跳转域名、返佣参数（`?ref=`/`?via=`）揭露、陈年老帖提示、作者发帖成分比与一键 `AboutAccountQuery` 属地/改名深查，并将高价值内容纯本机留存 48 小时（`kxc_top_signals_v1`，绝不上云）。
  - 新增 `< 5s` 秒评 Bot 狙击拦截、跨贴复读水军去重、GraphQL 层「发现更多 / 推荐关注 / 推荐社群 / Premium 促销」模块剥离、右侧栏与悬浮 Grok 极简开关，并采用 ES6 `XMLHttpRequest` 子类与 **uBlock Origin Lite** 完美共存。
- **本地优先、`< 1ms` 引擎与解析健康自检**：直接复用浏览器已接收的 X GraphQL 响应，零新增扩展权限（仅 `storage` + `alarms`）、零额外接口轮询、60/120 FPS 丝滑滚动，并内置纯本地 X GraphQL 解析健康自检（异常时提供脱敏诊断摘要、自动恢复、零遥测）。
- **账号透视镜、全场景高仿雷达与精准防误伤引擎（`v0.5.0`）**：
  - **零额外请求账号透视镜（HoverCard X-Ray HUD）**、同 UID 曾用名本地追踪、**全场景高仿诈骗雷达**（跨语种同形字骨架 + 64 位头像感知 `dHash` + 合规恶搞号豁免），以及 **私人赛博小本本** 2 秒快捷打标（绑定原帖快照、可选跨设备同步与 `.kxc-pack.json` 安全分享）。
  - **个人低粉蓝标抢评水军治理**、评论区防灌水、**同贴复读水军去重**、**会话分支信任传递**、**连载长推串与楼中楼对话保护**、**高赞神回复豁免**、**创作者个人主页外链分级**（放行 `linktr.ee` / `lit.link` 创作者的正常长评）与防诬陷众包评签（高仿号 / AI洗稿 / 喊单返佣）。
  - **Snowflake 真实发布时间滑动窗口与可配置双轨高频**：按推文真实发布时间统计短时刷屏（彻底消除搜索与翻旧帖误杀），评论区默认豁免历史终身日均，保护活跃老推友正常讨论。
  - **Grok 互动控制、机构身份与语种纠偏**：默认保护官方 `@grok` 回复与金标企业（`Business`）/ 灰标机构（`Government`）账号，本地自动纠偏纯汉字推文误标 `ja`（日语），并保护已关注作者发表的**实质性带评引用贴（`QT`）**免遭连坐隐藏。
  - 口令抽奖/互动乞讨、**双轨客观标签预填 + 6 秒原生拉黑追补的社区 `crowdBlock`**、`#hashtag` / `$cashtag` 堆砌，以及**结构化外链域名与 X Card 外链卡片（隐藏跳转域名与标题摘要）过滤**。
  - **10 语种公共词库包（内置 45 条规则）**、覆盖自定义词/公共词包/离线 `.kxc-pack.json` 规则包的**折叠条一键内联「+ 例外词」**、覆盖关键词/域名/账号的**定时静默（`24h` / `7d` / `30d` / 永久，临时静默严格本机隔离）**、语种黑白名单及推广广告移除。
- **7 大场景独立策略（`For You`、`Following`、`Lists`、`Communities`、`Explore`、`Replies`、`Search`）+ 书签与通知安全模式**：书签页与通知页默认仅去广告不漏互动，修复 `/status/<id>/quotes` 引用列表场景判定，折叠条展开支持直达「调整规则」、内联添加例外词及一键「停用此词条」。
- **规则试运行沙盒、原生 X 三选一同步、战报统计与可选云同步**：纯本地 `< 1ms` **规则试运行回测沙盒**、拦截历史一键筛选**「疑似误伤」**、**原生 X 同步三选一（仅本地 / 同步 X 静音 / 同步 X 拉黑）**、**按规则统计 + 7 日趋势 + 纯本地 Canvas 2D 净空战报 PNG**（零隐私信息）、**4.5 秒撤销窗口**，以及默认关闭的**可选 `chrome.storage.sync` 跨设备配置同步**。
- **10 种原生界面语言与 Chrome / Firefox MV3**：完整支持 `en`、`zh-CN`、`zh-TW`、`ja`、`ko`、`es`、`pt`、`fr`、`de`、`ru`。

## 安装方式

### 方式一：Chrome 应用商店一键安装（推荐）

前往 [**Chrome 应用商店**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) 一键添加，完美支持 Google Chrome、Microsoft Edge、Brave、Arc 等所有 Chromium 内核桌面浏览器。

### 方式二：GitHub Releases 离线包加载（`.zip`）

1. 从 [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) 下载最新 `keepxcleanextension-*-chrome.zip` 并解压。
2. 打开浏览器 `chrome://extensions`，开启右上角 **开发者模式**。
3. 点击左上角 **加载已解压的扩展程序**，选择解压后的文件夹即可。

## 隐私与安全承诺

- KeepXClean 不索取密码或私信。扩展会在本地读取 X 账号 Cookie，用于账号识别及用户触发的 X 操作；会话 Cookie 和网页客户端授权值仅用于与 X 通信，不会发送至 KeepXClean 服务器。可选社区举报的数据范围见隐私政策。
- **默认关闭与本地留存**：全新安装时 `syncNativeXBlock`、`enableCrowdReport` 与可选跨设备同步（`chrome.storage.sync`）均默认关闭；可选同步不包含大体积本地黑白名单与历史日志，本地解析健康自检不含任何 PII 且零遥测。
- **零第三方遥测**：无任何统计分析 SDK、广告追踪器或远程代码执行。
- **匿名去重同步**：公共黑名单拉取不携带凭据（`credentials: 'omit'`），社区投票仅使用不可逆单向加盐 `SHA-256` 哈希去重。
- 详见官网中英双语 [**隐私政策**](https://keepxclean.com/privacy/)。

## 仓库结构与本地开发

```text
packages/shared/   共享确定性规则引擎、X GraphQL 解析、10 语种公共词库包（45 条规则）、离线规则包校验与多语言工具
apps/extension/    WXT (Manifest V3 — Chrome 与 Firefox) 浏览器扩展、Shadow DOM 界面、Canvas 2D 战报与后台任务
apps/server/       Cloudflare Workers 社区聚合 API、D1 数据库、快照缓存与维护者 cloud-rules CLI
apps/web/          官方网站与浏览器仿真交互沙盒 (keepxclean.com)
tests/e2e/         5 层场景与对抗性安全测试套件
tests/browser-e2e/ 真实 Chromium MV3 扩展 E2E 测试套件
```

环境要求：**Node.js ≥ 20** 与 **pnpm**

```bash
pnpm install
pnpm dev:ext      # 启动扩展开发调试模式
pnpm lint         # 全仓 ESLint 代码检查
pnpm typecheck    # 全仓 TypeScript 类型检查
pnpm test         # 运行全仓单元与集成测试
pnpm test:e2e     # 运行 5 层场景与对抗测试套件
pnpm build        # 构建生产环境产物
pnpm test:browser # 运行真实 Chromium MV3 扩展 E2E
```

版本更新日志请见 [CHANGELOG.md](../../CHANGELOG.md)。如需了解服务端自托管、维护者 `cloud-rules` CLI 与 CI/CD 自动发布配置，请参阅 [docs/DEPLOYMENT.md](../DEPLOYMENT.md)。

## 作者与开源协议

- **作者**：X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **开源协议**：基于 [MIT License](../../LICENSE) 开源发布。KeepXClean 是独立开源项目，与 X Corp. 无任何隶属或关联关系。

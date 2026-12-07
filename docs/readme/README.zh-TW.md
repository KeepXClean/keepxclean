<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>本地優先、高信噪比的 X（Twitter）時間軸與留言區淨空擴充功能</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_線上應用程式商店-添加至_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=zh-TW"><img src="https://img.shields.io/badge/官方網站-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/開源授權-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <strong>繁體中文</strong> ·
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

**KeepXClean** 直接在瀏覽器本機解析 X（`x.com`）既有的 GraphQL 資料流，以 **低於 1 ms** 的確定性引擎整合精準水軍／高仿號淨空、**貼文 X-Ray 透視與 48h 本機訊號雷達**，以及**右鍵原地速覽窗 + 0ms 懸浮分割劇院影片**——無需額外註冊、始終僅需 2 項最小權限（`storage` + `alarms`），維持 60/120 FPS 絲滑流暢。

<div align="center">

<a href="https://keepxclean.com/?lang=zh-TW#video">
    <img src="../assets/keepxclean-demo-zh.gif" width="840" alt="KeepXClean v0.7 動態展示：右鍵原地速覽、0ms 懸浮畫中畫與分割劇院模式" />
  </a>
  <p><a href="https://keepxclean.com/?lang=zh-TW#video"><strong>▶ 前往官網觀看 42 秒完整宣傳影片</strong></a></p>

</div>

## 核心亮點

- **Quick Peek 2.5 — 完整 X 閱讀駕駛艙、一鍵 `.md` 匯出、AI 廢話防禦與極簡介面（`v0.8.0` – `v0.9.0`）**：新增窗內雙通道原生互動（回覆／轉推／按讚／書籤／引用／關注）、`J`/`K` 連續刷推、完整 X Articles 長文閱讀器，並零額外請求解析 **Community Notes**（自動否決高價值雷達標亮）、投票與外鏈卡片；支援 `0.75×–2×` 影片倍速、`L/B/T/R/C/S/W/M/F/?` 單鍵快速鍵、含 YAML Frontmatter 的 `.md` 下載與 48h 高價值摘要匯出、純本機 `< 0.1ms` AI 廢話回覆過濾（強力預設開啟）及左側精簡／預設關注分頁／關注流去純轉推開關。
- **右鍵原地速覽窗、`0.0ms` 吸頂懸浮影片與分割劇院（`v0.7.0` – `v0.7.1`）**：右鍵任意貼文或摺疊條即可原地開啟速覽窗（`Shift + 右鍵` 保留原生選單），完全不丟失時間軸捲動位置；內建 `0.0ms` 影片無縫續播、4K 原圖燈箱、淨化留言區、一鍵複製整串 Thread，往下看留言時影片自動左浮吸頂並可一鍵展開全高**分割劇院（Split-Theatre）**與全螢幕，圖片／影片右鍵即關且搭配零穿透與靜音守護。
- **點擊式貼文 X-Ray、48h 本機高價值雷達與資訊流淨化（`v0.6.0` – `v0.7.0`）**：預設 `signals_only`（普通貼文 `0px` 零打擾），自動標亮 `🚀 飆升爆款`、`💎 高收藏干貨`、`🎯 高曝低評`，點擊展開 2×2 流速／收藏比診斷卡、返佣暗鏈揭露、改名與屬地深查，並於本機留存 48 小時；同時支援 `< 5s` 秒評 Bot 狙擊、跨貼複讀去重、GraphQL 雜項模組剝離及與 **uBlock Origin Lite** 完美共存。
- **本地優先、`< 1ms` 引擎與解析健康自檢**：直接複用瀏覽器已接收的 X GraphQL 回應，零新增擴充權限（僅 `storage` + `alarms`）、零額外 API 請求、60/120 FPS 流暢捲動，並內建純本機解析健康自檢（異常時提供脫敏診斷摘要、自動恢復、零遙測）。
- **帳號透視鏡、全場景高仿雷達與精準防誤傷引擎（`v0.5.0`）**：新增**零額外請求帳號透視鏡（HoverCard X-Ray HUD）**、同 UID 曾用名本機追蹤、**全場景高仿詐騙雷達**（跨語種同形字骨架 + 64 位元頭像感知 `dHash` + 合規惡搞帳號豁免）及 **私人賽博小本本** 2 秒快捷貼標；同時涵蓋**個人低粉藍標搶評水軍治理**、留言區防灌水、**同貼複讀水軍去重**、**會話分支信任傳遞**、**連載長推串與樓中樓對話保護**、**高讚回覆保護**、**Snowflake 真實發布時間滑動視窗與可配置雙軌高頻**、**官方 `@grok` 保護與金標/灰標機構豁免**、**帶評引用貼（`QT`）免連坐**、**防誣陷客觀評籤 `crowdBlock`**（含高仿號 / AI洗稿 / 喊單返佣）、**結構化外連網域與 X Card 卡片網域/摘要掃描**、**10 語種公共詞庫包（45 條規則）**、覆蓋自訂/公共詞包/離線 `.kxc-pack.json` 規則包的**摺疊條內聯「+ 例外詞」**、**定時靜默（`24h` / `7d` / `30d` / 永久）**、中日漢字語種糾偏及推廣廣告移除。
- **7 大場景獨立策略（含書籤與通知安全模式）**：支援 **For You**、**Following**、**Lists**、**Communities**、**Explore**、**Replies**、**Search** 分場景模式（`inherit` / `collapse` / `strip` / `bypass`），書籤與通知頁預設僅去廣告不漏互動，修正 `/quotes` 路由誤判，展開摺疊條可調整規則、新增例外詞或一鍵停用詞條。
- **本機規則試運行沙盒、原生 X 三選一同步、戰報統計與可選同步**：純本機 `< 1ms` **規則試運行回測沙盒**、攔截歷史一鍵篩出**「疑似誤傷」**、**原生 X 同步三選一（僅本機 / X 靜音 / X 封鎖）**、依規則統計與近 7 日趨勢及**純本機 Canvas 2D 淨空戰報 PNG**（零隱私資訊）、**4.5 秒復原視窗**，以及預設關閉的**可選 `chrome.storage.sync` 跨裝置同步**。
- **10 種原生介面語言與 Chrome / Firefox MV3**：完整支援繁中、簡中、英、日、韓、西、葡、法、德、俄 10 種語言。

## 安裝方式

### 方式一：Chrome 線上應用程式商店（推薦）

前往 [**Chrome 線上應用程式商店**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) 一鍵安裝，相容 Chrome、Edge、Brave、Arc 等所有 Chromium 桌面瀏覽器。

### 方式二：GitHub Releases 離線套件（`.zip`）

1. 從 [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) 下載最新 `keepxcleanextension-*-chrome.zip` 並解壓縮。
2. 開啟 `chrome://extensions`，啟用右上角 **開發人員模式**。
3. 點擊 **載入未打包項目** 並選取解壓縮後的資料夾。

## 隱私與安全

- KeepXClean 不索取密碼或私訊。擴充功能會在本機讀取 X 帳號 Cookie，用於帳號識別及使用者觸發的 X 操作；工作階段 Cookie 與網頁客戶端授權值僅用於與 X 通訊，不會傳送至 KeepXClean 伺服器。可選社群回報的資料範圍請見隱私權政策。
- **預設關閉與本機留存**：全新安裝下 `syncNativeXBlock`、`enableCrowdReport` 與可選跨裝置同步（`chrome.storage.sync`）皆預設關閉；可選同步排除大體積本機黑白名單與歷史日誌，本機解析自檢不含 PII 且零遙測。
- **零第三方追蹤**：不含任何統計 SDK、廣告追蹤器或遠端程式碼執行。
- **匿名社群同步**：快照下載不帶憑證（`credentials: 'omit'`），社群回報僅傳送不可逆加鹽 `SHA-256` 雜湊值。
- 詳見官方雙語 [**隱私權政策**](https://keepxclean.com/privacy/)。

## 專案結構與本地開發

```text
packages/shared/   確定性規則引擎、X GraphQL 解析、10 語種公共詞庫包（45 條規則）、離線規則包校驗與多語言模組
apps/extension/    WXT (Manifest V3 — Chrome 與 Firefox) 瀏覽器擴充功能、Shadow DOM 介面、Canvas 2D 戰報與背景任務
apps/server/       Cloudflare Workers API、D1 計票聚合、快照快取與維護者 cloud-rules CLI
apps/web/          官方網站與瀏覽器模擬互動沙盒 (keepxclean.com)
tests/e2e/         5 層端對端與對抗性驗證測試套件
tests/browser-e2e/ 真實 Chromium MV3 擴充功能 E2E 測試套件
```

環境需求：**Node.js ≥ 20** 與 **pnpm**

```bash
pnpm install
pnpm dev:ext      # 啟動擴充功能開發模式
pnpm lint         # 全專案 ESLint 程式碼檢查
pnpm typecheck    # 全專案型別檢查
pnpm test         # 執行單元與整合測試
pnpm test:e2e     # 執行 5 層 E2E 測試套件
pnpm build        # 建置正式版產物
pnpm test:browser # 執行真實 Chromium MV3 擴充功能 E2E
```

版本更新紀錄請見 [CHANGELOG.md](../../CHANGELOG.md)。自架部署與 CI/CD 設定請參閱 [docs/DEPLOYMENT.md](../DEPLOYMENT.md)。

## 作者與開源授權

- **作者**：X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **開源授權**：基於 [MIT License](../../LICENSE) 開源發布。KeepXClean 為獨立開源專案，與 X Corp. 無任何隸屬或關聯關係。

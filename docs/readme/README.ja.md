<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>ローカルファースト・高シグナルな X（Twitter）タイムライン＆リプライ浄化拡張機能</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Chromeに追加-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=ja"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <a href="./README.zh-TW.md">繁體中文</a> ·
    <strong>日本語</strong> ·
    <a href="./README.ko.md">한국어</a> ·
    <a href="./README.es.md">Español</a> ·
    <a href="./README.pt.md">Português</a> ·
    <a href="./README.fr.md">Français</a> ·
    <a href="./README.de.md">Deutsch</a> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** は、ブラウザがすでに受信した X（`x.com`）の GraphQL レスポンスを **1 ms 未満** でローカル解析し、スパム・なりすまし除去、**投稿 X-Ray＆48h ローカル信号レーダー**、**右クリック Quick Peek と 0ms 追従分割シアター動画**を最小 2 権限（`storage` + `alarms`）のみで実現するオープンソース拡張機能です。

<div align="center">

<a href="https://keepxclean.com/?lang=ja#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="KeepXClean v0.7 デモ GIF：右クリック Quick Peek・0ms 追従フロート動画・分割シアターモード" />
  </a>
  <p><a href="https://keepxclean.com/?lang=ja#video"><strong>▶ 公式サイトで42秒の完全版プロモーション動画を見る</strong></a></p>

</div>

## 主な特長

- **Quick Peek 2.5 — X 読書コックピット、Markdown 書き出し、AI テンプレート返信対策 & UI 整理（`v0.8.0` – `v0.9.0`）**：窓内ネイティブ操作（返信・リポスト・いいね・ブックマーク・引用・フォロー）、`J`/`K` 連続移動、X Articles 記事全文ビューアに加え、追加リクエストゼロで **Community Notes**（Top Signal 自動除外）・投票・リンクカードを表示。`0.75×–2×` 再生速度、`L/B/T/R/C/S/W/M/F/?` 単一キー操作、YAML Frontmatter 付き `.md` 保存＆48時間ダイジェスト、完全ローカル AI テンプレ返信防御（強モード既定オン）、左ナビ整理・フォロー中自動切替・純リポスト非表示に対応。
- **右クリック Quick Peek・`0.0ms` 追従フロート動画＆分割シアター（`v0.7.0` – `v0.7.1`）**：タイムラインや折りたたみバーを右クリックするだけでスクロール位置を失わずその場で閲覧可能（`Shift+右クリック` で標準メニュー）。`0.0ms` ライブ動画引き継ぎ、4K 原寸ライトボックス、浄化済みリプライ、ワンクリックのスレッドコピーに対応し、コメントへスクロールすると再生中動画が自動で左端フロート＆ワンクリックで**分割シアター展開／全画面**へ切替。画像・動画の右クリック即クローズと誤クリック／ミュート解除防止ガードも完備。
- **クリック開閉 Post X-Ray・48h ローカル信号レーダー＆雑音クリーナー（`v0.6.0` – `v0.7.0`）**：通常投稿は `0px`（`signals_only` 既定）のまま `🚀 急上昇`・`💎 高保存`・`🎯 高閲覧少リプ` を検出し、クリックで流速・保存率診断やアフィリエイト `?ref=` 検知・アカウント所在地/改名チェックを展開（端末内 48 時間保存）。さらに 5 秒未満の自動リプボット遮断、スレッド横断コピペ除去、GraphQL「もっと見つける」除去、**uBlock Origin Lite** との完全共存を実現。
- **完全ローカル処理・`< 1ms` エンジン＆解析ヘルス自己チェック**：追加権限ゼロ（`storage` + `alarms` のみ）、ログイン不要、追加 X API ポーリングゼロで 60/120 FPS を維持。X の仕様変更を端末内で検知し脱識別診断コピーを提供する解析ヘルス自己チェックも搭載（テレメトリゼロ）。
- **X-Ray 透視HUD・全画面なりすましレーダー＆精密防御エンジン（`v0.5.0`）**：**追加通信ゼロのホバーカード X-Ray HUD**、同一UIDの旧@ID追跡、**全画面なりすまし検知**（類似文字スケルトン＋64bitアバターdHash＋公式パロディ保護）、**プライベート備忘録（2秒タグ＆元ポスト証拠保存）**を新搭載。さらに**少フォロワー個人青バッジのインプレゾンビ対策**、**同一スレッド重複返信対策**、**会話ブランチ信頼伝播＆連投スレッド/入れ子返信保護**、**Snowflake 実投稿時刻スライディングウィンドウ**、**公式 `@grok`・企業/政府バッジ保護**、**コメント付き引用ポスト（`QT`）巻き添え防止**、**不正通報防止付き `crowdBlock`**、**外部ドメイン＆ X Card 検査**、**10言語辞書パック（全45ルール）**、**折りたたみバー「+除外語」**、**期間限定ミュート（`24h` / `7d` / `30d`）**、広告除去に対応。
- **7シーン別表示＋ブックマーク・通知セーフモード**：「おすすめ」「フォロー中」「リスト」「コミュニティ」「話題を検索」「返信」「検索」ごとの表示モード（`inherit` / `collapse` / `strip` / `bypass`）、ブックマーク・通知の保護（広告のみ除去）、`/quotes` 判定修正、折りたたみバーからのルール調整・除外語追加・ワンクリック無効化に対応。
- **試運転サンドボックス、3モード X 連携、統計＆任意の同期**：`< 1ms` **ローカル試運転サンドボックス**、履歴の**「誤判定の疑い」フィルタ**、**X連携3モード（ローカルのみ / Xミュート / Xブロック）**、ルール別内訳・7日間推移・**ローカル Canvas 2D レポート PNG**（個人情報ゼロ）、**4.5秒復元トースト**、初期オフの**任意 `chrome.storage.sync` 設定同期**を搭載。
- **10言語ネイティブ対応＆Chrome / Firefox MV3**：日本語・英語・中国語（簡体/繁体）・韓国語・スペイン語・ポルトガル語・フランス語・ドイツ語・ロシア語を内蔵。

## インストール方法

### 方法 1：Chrome ウェブストアから導入（推奨）

[**Chrome ウェブストア**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) からワンクリックで追加できます（Chrome / Edge / Brave / Arc などのデスクトップ Chromium ブラウザ対応）。

### 方法 2：GitHub Releases から手動導入（`.zip`）

1. [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) から最新の `keepxcleanextension-*-chrome.zip` をダウンロードして解凍します。
2. `chrome://extensions` を開き、右上の **デベロッパーモード** を有効化します。
3. **パッケージ化されていない拡張機能を読み込む** から解凍したフォルダを選択します。

## プライバシーとセキュリティ

- KeepXClean はパスワードや DM を要求しません。アカウント識別とユーザーが実行する X 操作のため、X の Cookie を端末内で読み取ります。セッション Cookie と Web クライアントの認証値は X との通信にのみ使用し、KeepXClean サーバーには送信しません。任意のコミュニティ報告についてはプライバシーポリシーをご覧ください。
- **安全な初期設定とローカル保持**：新規インストールでは `syncNativeXBlock`、`enableCrowdReport`、`chrome.storage.sync` 同期がいずれも初期状態 **OFF**。任意同期に大容量ブロックリストや履歴は含まれず、解析ヘルス診断も個人情報・テレメトリゼロです。
- **外部トラッキングゼロ**：サードパーティ解析 SDK や広告トラッカー、リモートコード実行は一切ありません。
- 詳細は公式バイリンガル [**プライバシーポリシー**](https://keepxclean.com/privacy/) をご覧ください。

## リポジトリ構成と開発コマンド

```text
packages/shared/   決定論的ルールエンジン、X GraphQL パーサー、10言語パブリック辞書パック（45ルール）、オフラインパック検証＆i18n
apps/extension/    WXT (Manifest V3 — Chrome & Firefox) ブラウザ拡張機能、Shadow DOM UI、Canvas 2D レポート＆バックグラウンド処理
apps/server/       Cloudflare Workers API、D1 集計、スナップショットキャッシュ＆メンテナ用 cloud-rules CLI
apps/web/          公式サイト＆インタラクティブ・ブラウザサンドボックス
tests/e2e/         5階層エンドツーエンド＆敵対的テストスイート
tests/browser-e2e/ 実 Chromium MV3 拡張機能 E2E テストスイート
```

必須環境：**Node.js ≥ 20**、**pnpm**

```bash
pnpm install
pnpm dev:ext      # 開発モードで拡張機能を起動
pnpm lint         # ワークスペース全体の ESLint チェック
pnpm typecheck    # 型チェック
pnpm test         # 単体・結合テストを実行
pnpm test:e2e     # 5階層 E2E テストを実行
pnpm build        # 本番ビルド
pnpm test:browser # 実 Chromium MV3 拡張機能 E2E を実行
```

変更履歴は [CHANGELOG.md](../../CHANGELOG.md) を、セルフホストおよび CI/CD 設定は [docs/DEPLOYMENT.md](../DEPLOYMENT.md) を参照してください。

## 作者とライセンス

- **作者**：X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **ライセンス**：[MIT License](../../LICENSE) の下で公開されています。KeepXClean は独立したオープンソースプロジェクトであり、X Corp. とは無関係です。

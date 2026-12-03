import {
  resolveLocale,
  type SupportedLocale,
  type UILocaleSetting,
} from '@keepxclean/shared';
import { getActiveLocaleSetting } from './state';

export interface QuickPeekUiMessages {
  windowTitle: string;
  pinWindow: string;
  unpinWindow: string;
  closeWindow: string;
  nativeMenuHint: string;
  modeToggleAuto: string;
  modeToggleOnDemand: string;
  openBgTab: string;
  openedBgTabToast: string;
  copyCleanLink: string;
  copiedCleanLinkToast: string;
  copyFullText: string;
  copiedFullTextToast: string;
  viewOrigImage: string;
  downloadImage: string;
  downloadVideo: string;
  downloadingToast: string;
  openDestLink: (domain: string) => string;
  tagAuthor: string;
  blockAuthor: string;
  followersLabel: (formattedCount: string) => string;
  pinSignalShort: string;
  pinnedSignalShort: string;
  moreActions: string;
  mute24hLabel: string;
  interceptedBannerTitle: (reason: string) => string;
  allowlistAuthor: string;
  allowlistedToast: (handle: string) => string;
  replayInSandbox: string;
  retweetedBy: (handle: string) => string;
  replyingToParent: string;
  ancestorThreadHeading: (count: number) => string;
  rootPostBadge: string;
  currentPostBadge: string;
  loadingContext: string;
  quotedPostLabel: string;
  articleBadge: string;
  mediaCounter: (index: number, total: number) => string;
  gifBadge: string;
  lightboxZoomIn: string;
  lightboxZoomOut: string;
  lightboxResetZoom: string;
  lightboxFitWidth: string;
  lightboxRotate: string;
  lightboxCopyImage: string;
  copiedImageToast: string;
  copyImageFailedToast: string;
  cinemaExpand: string;
  cinemaExit: string;
  lightboxClose: string;
  backPrevPost: string;
  peekInsideBtn: string;
  copyThreadBtn: string;
  copiedThreadToast: string;
  introTipText: string;
  introTipDismissBtn: string;
  disableQuickPeekBtn: string;
  disabledQuickPeekToast: string;
  loadThreadBtn: (replyCount: number) => string;
  loadingThread: string;
  rateLimitedNotice: string;
  loadFailed: (err: string) => string;
  retryBtn: string;
  selfThreadHeading: (count: number) => string;
  cleanRepliesHeading: (count: number) => string;
  noCleanReplies: string;
  hiddenSpamSummary: (count: number, expanded: boolean) => string;
  viewAllOnX: string;
  quickToggleTitle: string;
  quickToggleDesc: string;
  prefSectionTitle: string;
  prefSectionDesc: string;
  prefEnableTitle: string;
  prefEnableDesc: string;
  prefReplyModeLabel: string;
  prefReplyModeOnDemand: string;
  prefReplyModeAuto: string;
  prefCloseSchemesTitle: string;
  prefCloseSchemesDesc: string;
  closeSchemeRightClick: string;
  closeSchemeSpace: string;
  closeSchemeMidOrDbl: string;
  closeSchemeMouseLeave: string;
  hintRightClick: string;
  hintSpace: string;
  hintMidDbl: string;
  hintMouseLeave: string;
  footerCloseHint: (hints: string[]) => string;
}

export const QUICK_PEEK_UI_LOCALES: Record<
  SupportedLocale,
  QuickPeekUiMessages
> = {
  en: {
    windowTitle: 'Quick Peek',
    pinWindow: 'Pin window',
    unpinWindow: 'Unpin window',
    closeWindow: 'Close (Esc)',
    nativeMenuHint: 'Shift + Right-click for browser menu',
    modeToggleAuto: 'Auto-load replies',
    modeToggleOnDemand: 'Load replies on click',
    openBgTab: 'Bg Tab',
    openedBgTabToast: 'Opened post in background tab',
    copyCleanLink: 'Clean URL',
    copiedCleanLinkToast: 'Copied tracking-free URL',
    copyFullText: 'Copy Text',
    copiedFullTextToast: 'Copied full post text',
    viewOrigImage: 'View Original',
    downloadImage: 'Save Orig',
    downloadVideo: 'Save MP4',
    downloadingToast: 'Saving original media…',
    openDestLink: (d) => `Open ${d}`,
    tagAuthor: 'Tag',
    blockAuthor: 'Block',
    followersLabel: (n) => `${n} followers`,
    pinSignalShort: 'Save Pick',
    pinnedSignalShort: 'Saved',
    moreActions: 'More actions',
    mute24hLabel: 'Mute author for 24h',
    interceptedBannerTitle: (r) => `Filtered: ${r}`,
    allowlistAuthor: 'Allowlist',
    allowlistedToast: (h) => `Added @${h} to allowlist`,
    replayInSandbox: 'Sandbox',
    retweetedBy: (h) => `Reposted by @${h}`,
    replyingToParent: 'Replying to parent post',
    ancestorThreadHeading: (c) => `Upstream Context (${c})`,
    rootPostBadge: 'Original Post',
    currentPostBadge: 'Viewing',
    loadingContext: 'Loading original post & upstream conversation…',
    quotedPostLabel: 'Quoted post',
    articleBadge: 'X Article',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Zoom in',
    lightboxZoomOut: 'Zoom out',
    lightboxResetZoom: 'Fit screen',
    lightboxFitWidth: 'Fit width',
    lightboxRotate: 'Rotate 90°',
    lightboxCopyImage: 'Copy image',
    copiedImageToast: 'Copied image to clipboard',
    copyImageFailedToast: 'Unable to copy image directly',
    cinemaExpand: 'Cinema view',
    cinemaExit: 'Exit cinema (Esc)',
    lightboxClose: 'Back to Quick Peek (Esc)',
    backPrevPost: 'Back',
    peekInsideBtn: 'Peek here',
    copyThreadBtn: 'Copy thread',
    copiedThreadToast: 'Copied full author thread',
    introTipText:
      'Right-click Quick Peek is on · Hold Shift + Right-click for the browser menu',
    introTipDismissBtn: 'Got it',
    disableQuickPeekBtn: 'Turn off Quick Peek',
    disabledQuickPeekToast:
      'Right-click Quick Peek turned off (re-enable anytime in popup)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Load thread & purified replies (${c})`
        : 'Load thread & replies',
    loadingThread: 'Loading thread & filtering spam…',
    rateLimitedNotice:
      'Auto-load paused to protect rate limits — click to load manually',
    loadFailed: (err) => `Unable to load replies: ${err}`,
    retryBtn: 'Retry',
    selfThreadHeading: (c) => `Author Thread (${c})`,
    cleanRepliesHeading: (c) => `Purified Replies (${c})`,
    noCleanReplies: 'No clean replies yet.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ Hide ${c} filtered spam/bot replies`
        : `🛡️ ${c} spam/bot replies hidden — click to inspect`,
    viewAllOnX: 'Open full thread in background tab ↗',
    quickToggleTitle: 'Right-click Quick Peek',
    quickToggleDesc: 'Shift + Right-click keeps native browser menu',
    prefSectionTitle: 'Right-Click Quick Peek Window',
    prefSectionDesc:
      'Right-click any post or collapsed bar (when no text is selected) to preview full long-form copy, original images/MP4 videos, X-Ray diagnostics, and purified threads in place.',
    prefEnableTitle: 'Enable Right-Click Quick Peek',
    prefEnableDesc:
      'On by default. Automatically yields to the native browser menu on external links, selected text, or Shift + Right-click.',
    prefReplyModeLabel: 'Thread & Reply Loading',
    prefReplyModeOnDemand: 'On click (0 extra requests)',
    prefReplyModeAuto: 'Auto-load on open (rate-guarded)',
    prefCloseSchemesTitle: 'Quick Close Gestures (Combinable)',
    prefCloseSchemesDesc:
      'Right-clicking blank space inside closes the window by default (links, images/videos, selected text, or Shift + Right-click keep the browser menu). Esc, ✕, and clicking outside always close.',
    closeSchemeRightClick: 'Right-click inside (Default)',
    closeSchemeSpace: 'Spacebar',
    closeSchemeMidOrDbl: 'Middle / Double-click',
    closeSchemeMouseLeave: 'Auto-close on mouse leave',
    hintRightClick: 'Right-click',
    hintSpace: 'Space',
    hintMidDbl: 'Dbl/Mid-click',
    hintMouseLeave: 'Mouse leave',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} to close`,
  },
  'zh-CN': {
    windowTitle: '快速浏览',
    pinWindow: '固定小窗',
    unpinWindow: '取消固定',
    closeWindow: '关闭 (Esc)',
    nativeMenuHint: '按住 Shift + 右键 打开浏览器原生菜单',
    modeToggleAuto: '自动加载评论',
    modeToggleOnDemand: '点击加载评论',
    openBgTab: '后台打开',
    openedBgTabToast: '已在后台新标签页打开原帖',
    copyCleanLink: '纯净链接',
    copiedCleanLinkToast: '已复制去追踪纯净链接',
    copyFullText: '复制全文',
    copiedFullTextToast: '已复制帖子完整全文',
    viewOrigImage: '查看原图',
    downloadImage: '保存原图',
    downloadVideo: '下载视频',
    downloadingToast: '正在保存高清原媒体…',
    openDestLink: (d) => `打开 ${d}`,
    tagAuthor: '打标签',
    blockAuthor: '拉黑',
    followersLabel: (n) => `${n} 粉丝`,
    pinSignalShort: '精选收藏',
    pinnedSignalShort: '已精选',
    moreActions: '更多操作',
    mute24hLabel: '静音作者 24 小时',
    interceptedBannerTitle: (r) => `命中拦截：${r}`,
    allowlistAuthor: '加白作者',
    allowlistedToast: (h) => `已将 @${h} 加入白名单`,
    replayInSandbox: '沙盒回放',
    retweetedBy: (h) => `由 @${h} 转推`,
    replyingToParent: '回复上文原帖',
    ancestorThreadHeading: (c) => `上文对话脉络 (${c})`,
    rootPostBadge: '原帖',
    currentPostBadge: '当前查看',
    loadingContext: '正在加载原帖与上文对话脉络…',
    quotedPostLabel: '引用原帖',
    articleBadge: 'X 长文章',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: '放大',
    lightboxZoomOut: '缩小',
    lightboxResetZoom: '适应屏幕',
    lightboxFitWidth: '等宽读长图',
    lightboxRotate: '旋转 90°',
    lightboxCopyImage: '复制图片',
    copiedImageToast: '已复制高清图片到剪贴板',
    copyImageFailedToast: '当前环境暂不支持直接复制图片',
    cinemaExpand: '影院大屏',
    cinemaExit: '退出大屏 (Esc)',
    lightboxClose: '返回小窗 (Esc)',
    backPrevPost: '返回上一帖',
    peekInsideBtn: '窗内查看',
    copyThreadBtn: '复制整串',
    copiedThreadToast: '已复制完整作者串文全文',
    introTipText:
      '已默认开启右键快速浏览 · 按住 Shift + 右键呼出浏览器原生菜单',
    introTipDismissBtn: '知道了',
    disableQuickPeekBtn: '停用右键小窗',
    disabledQuickPeekToast: '已停用右键快速浏览（可在扩展弹窗随时重开）',
    loadThreadBtn: (c) =>
      c > 0 ? `加载串文与净化评论 (${c})` : '加载串文与净化评论',
    loadingThread: '正在拉取串文并过滤水军…',
    rateLimitedNotice: '防风控保护已暂停自动拉取，可点击按钮手动加载',
    loadFailed: (err) => `评论加载失败：${err}`,
    retryBtn: '重试',
    selfThreadHeading: (c) => `作者自回复串文 (${c})`,
    cleanRepliesHeading: (c) => `净化后评论 (${c})`,
    noCleanReplies: '暂无有效评论（或水军回复已全部过滤）。',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ 收起已过滤的 ${c} 条垃圾/水军回复`
        : `🛡️ 已隐藏 ${c} 条垃圾/水军回复（点击展开查看）`,
    viewAllOnX: '在后台新标签页查看全部讨论 ↗',
    quickToggleTitle: '右键帖子快速浏览',
    quickToggleDesc: 'Shift + 右键 或划词时保留系统原生菜单',
    prefSectionTitle: '右键快速浏览小窗（Quick Peek）',
    prefSectionDesc:
      '未选中文字时，在任意帖子卡片或已拦截折叠条上点击右键，即可在当前流就近展开完整长文、无裁切原图/高清 MP4 视频、X-Ray 诊断与净化评论，免去跳转返回刷走时间线。',
    prefEnableTitle: '启用右键快速浏览小窗',
    prefEnableDesc:
      '默认开启。右键外部链接、选中文本或按住 Shift + 右键时，自动放行浏览器原生菜单。',
    prefReplyModeLabel: '串文与评论加载方式',
    prefReplyModeOnDemand: '按需点击加载（默认 0 请求）',
    prefReplyModeAuto: '打开自动加载（内置控频防风控）',
    prefCloseSchemesTitle: '快速关闭方案（可组合多选）',
    prefCloseSchemesDesc:
      '默认开启「窗内空白再次右键即关」（右键链接/图片/视频、选中文本或按住 Shift + 右键时保留浏览器原生菜单）；Esc、右上角关闭按钮与点击窗外遮罩始终生效。',
    closeSchemeRightClick: '窗内再次右键即关（默认）',
    closeSchemeSpace: '空格键 (Space) 秒关',
    closeSchemeMidOrDbl: '中键 / 双击空白关闭',
    closeSchemeMouseLeave: '鼠标移出弹窗自动收起',
    hintRightClick: '窗内再次右键',
    hintSpace: 'Space',
    hintMidDbl: '双击/中键',
    hintMouseLeave: '移出窗外',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} 关闭`,
  },
  'zh-TW': {
    windowTitle: '快速瀏覽',
    pinWindow: '固定小窗',
    unpinWindow: '取消固定',
    closeWindow: '關閉 (Esc)',
    nativeMenuHint: '按住 Shift + 右鍵 開啟瀏覽器原生選單',
    modeToggleAuto: '自動載入留言',
    modeToggleOnDemand: '點擊載入留言',
    openBgTab: '背景開啟',
    openedBgTabToast: '已於背景新分頁開啟原貼文',
    copyCleanLink: '純淨連結',
    copiedCleanLinkToast: '已複製去追蹤純淨連結',
    copyFullText: '複製全文',
    copiedFullTextToast: '已複製貼文完整全文',
    viewOrigImage: '查看原圖',
    downloadImage: '儲存原圖',
    downloadVideo: '下載影片',
    downloadingToast: '正在儲存高畫質原媒體…',
    openDestLink: (d) => `開啟 ${d}`,
    tagAuthor: '加標籤',
    blockAuthor: '封鎖',
    followersLabel: (n) => `${n} 粉絲`,
    pinSignalShort: '精選收藏',
    pinnedSignalShort: '已精選',
    moreActions: '更多操作',
    mute24hLabel: '靜音作者 24 小時',
    interceptedBannerTitle: (r) => `命中攔截：${r}`,
    allowlistAuthor: '加入白名單',
    allowlistedToast: (h) => `已將 @${h} 加入白名單`,
    replayInSandbox: '沙盒回放',
    retweetedBy: (h) => `由 @${h} 轉發`,
    replyingToParent: '回覆上文原貼文',
    ancestorThreadHeading: (c) => `上文對話脈絡 (${c})`,
    rootPostBadge: '原貼文',
    currentPostBadge: '目前查看',
    loadingContext: '正在載入原貼文與上文對話脈絡…',
    quotedPostLabel: '引用原貼文',
    articleBadge: 'X 長文章',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: '放大',
    lightboxZoomOut: '縮小',
    lightboxResetZoom: '適應螢幕',
    lightboxFitWidth: '等寬讀長圖',
    lightboxRotate: '旋轉 90°',
    lightboxCopyImage: '複製圖片',
    copiedImageToast: '已複製高畫質圖片至剪貼簿',
    copyImageFailedToast: '目前環境暫不支援直接複製圖片',
    cinemaExpand: '劇院大螢幕',
    cinemaExit: '退出大螢幕 (Esc)',
    lightboxClose: '返回小窗 (Esc)',
    backPrevPost: '返回上一則',
    peekInsideBtn: '窗內查看',
    copyThreadBtn: '複製整串',
    copiedThreadToast: '已複製完整作者串文全文',
    introTipText:
      '已預設開啟右鍵快速瀏覽 · 按住 Shift + 右鍵呼出瀏覽器原生選單',
    introTipDismissBtn: '知道了',
    disableQuickPeekBtn: '停用右鍵小窗',
    disabledQuickPeekToast: '已停用右鍵快速瀏覽（可於擴充彈窗隨時重開）',
    loadThreadBtn: (c) =>
      c > 0 ? `載入串文與淨化留言 (${c})` : '載入串文與淨化留言',
    loadingThread: '正在讀取串文並過濾水軍…',
    rateLimitedNotice: '防風控保護已暫停自動讀取，請點擊按鈕手動載入',
    loadFailed: (err) => `留言載入失敗：${err}`,
    retryBtn: '重試',
    selfThreadHeading: (c) => `作者自回覆串文 (${c})`,
    cleanRepliesHeading: (c) => `淨化後留言 (${c})`,
    noCleanReplies: '暫無有效留言（或水軍回覆已全部過濾）。',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ 收合已過濾的 ${c} 則垃圾/水軍回覆`
        : `🛡️ 已隱藏 ${c} 則垃圾/水軍回覆（點擊展開查看）`,
    viewAllOnX: '在背景新分頁查看全部討論 ↗',
    quickToggleTitle: '右鍵貼文快速瀏覽',
    quickToggleDesc: 'Shift + 右鍵 或選取文字時保留系統選單',
    prefSectionTitle: '右鍵快速瀏覽小窗（Quick Peek）',
    prefSectionDesc:
      '未選取文字時，對貼文卡片或攔截摺疊列點擊右鍵，即可就近展開完整長文、原圖/MP4 影片、X-Ray 診斷與淨化留言。',
    prefEnableTitle: '啟用右鍵快速瀏覽小窗',
    prefEnableDesc:
      '預設開啟。右鍵外部連結、選取文字或按住 Shift + 右鍵時自動放行瀏覽器原生選單。',
    prefReplyModeLabel: '串文與留言載入方式',
    prefReplyModeOnDemand: '點擊時載入（預設 0 請求）',
    prefReplyModeAuto: '開啟時自動載入（內建頻率保護）',
    prefCloseSchemesTitle: '快速關閉方案（可組合多選）',
    prefCloseSchemesDesc:
      '預設開啟「窗內空白再次右鍵即關」（右鍵連結/圖片/影片、選取文字或按住 Shift + 右鍵時保留瀏覽器選單）；Esc、右上角關閉按鈕與點擊窗外遮罩始終有效。',
    closeSchemeRightClick: '窗內再次右鍵即關（預設）',
    closeSchemeSpace: '空白鍵 (Space) 秒關',
    closeSchemeMidOrDbl: '中鍵 / 雙擊空白關閉',
    closeSchemeMouseLeave: '滑鼠移出視窗自動收合',
    hintRightClick: '窗內再次右鍵',
    hintSpace: 'Space',
    hintMidDbl: '雙擊/中鍵',
    hintMouseLeave: '移出視窗',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} 關閉`,
  },
  ja: {
    windowTitle: 'クイックプレビュー',
    pinWindow: 'ピン留め',
    unpinWindow: 'ピン解除',
    closeWindow: '閉じる (Esc)',
    nativeMenuHint: 'Shift + 右クリックでブラウザ標準メニュー',
    modeToggleAuto: '返信を自動読込',
    modeToggleOnDemand: 'クリックで読込',
    openBgTab: '背面タブ',
    openedBgTabToast: '背面タブで元ポストを開きました',
    copyCleanLink: 'クリーンURL',
    copiedCleanLinkToast: '追跡パラメータなしのURLをコピーしました',
    copyFullText: '全文コピー',
    copiedFullTextToast: 'ポスト全文をコピーしました',
    viewOrigImage: '原寸表示',
    downloadImage: '原寸保存',
    downloadVideo: '動画保存',
    downloadingToast: 'オリジナルメディアを保存中…',
    openDestLink: (d) => `${d} を開く`,
    tagAuthor: 'タグ付け',
    blockAuthor: 'ブロック',
    followersLabel: (n) => `${n} フォロワー`,
    pinSignalShort: '厳選保存',
    pinnedSignalShort: '保存済み',
    moreActions: 'その他の操作',
    mute24hLabel: '投稿者を24時間ミュート',
    interceptedBannerTitle: (r) => `フィルタ対象: ${r}`,
    allowlistAuthor: '許可リストへ',
    allowlistedToast: (h) => `@${h} を許可リストに追加しました`,
    replayInSandbox: 'サンドボックス',
    retweetedBy: (h) => `@${h} がリポスト`,
    replyingToParent: '返信元のポスト',
    ancestorThreadHeading: (c) => `会話の文脈 (${c})`,
    rootPostBadge: '元ポスト',
    currentPostBadge: '表示中',
    loadingContext: '元ポストと会話の前後の文脈を読み込み中…',
    quotedPostLabel: '引用ポスト',
    articleBadge: 'X 記事',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: '拡大',
    lightboxZoomOut: '縮小',
    lightboxResetZoom: '画面に合わせる',
    lightboxFitWidth: '横幅に合わせて読む',
    lightboxRotate: '90° 回転',
    lightboxCopyImage: '画像をコピー',
    copiedImageToast: '画像をクリップボードにコピーしました',
    copyImageFailedToast: '画像を直接コピーできませんでした',
    cinemaExpand: 'シネマ表示',
    cinemaExit: 'シネマ終了 (Esc)',
    lightboxClose: 'プレビューに戻る (Esc)',
    backPrevPost: '前の投稿へ',
    peekInsideBtn: 'この窓で表示',
    copyThreadBtn: 'スレッド全文コピー',
    copiedThreadToast: '投稿者スレッド全文をコピーしました',
    introTipText:
      '右クリックプレビューが有効です · Shift + 右クリックで標準メニュー',
    introTipDismissBtn: 'OK',
    disableQuickPeekBtn: '右クリックプレビューを無効化',
    disabledQuickPeekToast:
      '右クリックプレビューを無効化しました（ポップアップからいつでも再開可能）',
    loadThreadBtn: (c) =>
      c > 0 ? `スレッドと浄化済み返信を読込 (${c})` : 'スレッドと返信を読込',
    loadingThread: 'スレッド取得・スパム除去中…',
    rateLimitedNotice:
      'レート制限保護のため自動取得を一時停止中（クリックで手動読込）',
    loadFailed: (err) => `返信の読み込みに失敗: ${err}`,
    retryBtn: '再試行',
    selfThreadHeading: (c) => `投稿者スレッド (${c})`,
    cleanRepliesHeading: (c) => `浄化済み返信 (${c})`,
    noCleanReplies: '有効な返信はまだありません。',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ 除外されたスパム返信 ${c} 件を閉じる`
        : `🛡️ スパム/ボット返信 ${c} 件を非表示（クリックで確認）`,
    viewAllOnX: '背面タブで全返信を開く ↗',
    quickToggleTitle: '右クリック・クイックプレビュー',
    quickToggleDesc: 'Shift + 右クリックで標準メニューを表示',
    prefSectionTitle: '右クリック・クイックプレビュー（Quick Peek）',
    prefSectionDesc:
      'テキスト未選択時にポストを右クリックすると、タイムラインを離れずに長文全文・原寸画像/MP4動画・X-Ray診断・浄化済みスレッドを即座にプレビューします。',
    prefEnableTitle: '右クリック・クイックプレビューを有効化',
    prefEnableDesc:
      '初期値はオン。外部リンク・文字選択中・Shift + 右クリック時は標準メニューを優先します。',
    prefReplyModeLabel: 'スレッド・返信の読み込み方式',
    prefReplyModeOnDemand: 'クリック時に読込（追加通信ゼロ）',
    prefReplyModeAuto: 'オープン時に自動読込（制限保護付き）',
    prefCloseSchemesTitle: 'クイッククローズ操作（複数選択可）',
    prefCloseSchemesDesc:
      '初期設定では余白の再右クリックで閉じます（リンク・画像/動画・文字選択・Shift + 右クリックは標準メニューを表示）。Esc・✕・枠外クリックは常に有効です。',
    closeSchemeRightClick: '枠内で再右クリック（標準）',
    closeSchemeSpace: 'Space キーで閉じる',
    closeSchemeMidOrDbl: '中クリック / 余白ダブルクリック',
    closeSchemeMouseLeave: 'マウスを枠外へ出して自動クローズ',
    hintRightClick: '再右クリック',
    hintSpace: 'Space',
    hintMidDbl: 'ダブル/中クリック',
    hintMouseLeave: '枠外へ移動',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} で閉じる`,
  },
  ko: {
    windowTitle: '빠른 미리보기',
    pinWindow: '창 고정',
    unpinWindow: '고정 해제',
    closeWindow: '닫기 (Esc)',
    nativeMenuHint: 'Shift + 우클릭으로 브라우저 기본 메뉴 열기',
    modeToggleAuto: '답글 자동 로드',
    modeToggleOnDemand: '클릭 시 로드',
    openBgTab: '배경 탭 열기',
    openedBgTabToast: '배경 새 탭에서 원본 게시물을 열었습니다',
    copyCleanLink: '클린 링크',
    copiedCleanLinkToast: '추적 제거 링크를 복사했습니다',
    copyFullText: '전문 복사',
    copiedFullTextToast: '게시물 전문을 복사했습니다',
    viewOrigImage: '원본 보기',
    downloadImage: '원본 저장',
    downloadVideo: 'MP4 저장',
    downloadingToast: '원본 미디어 저장 중…',
    openDestLink: (d) => `${d} 열기`,
    tagAuthor: '태그',
    blockAuthor: '차단',
    followersLabel: (n) => `팔로워 ${n}`,
    pinSignalShort: '추천 저장',
    pinnedSignalShort: '저장됨',
    moreActions: '더보기',
    mute24hLabel: '작성자 24시간 뮤트',
    interceptedBannerTitle: (r) => `차단 사유: ${r}`,
    allowlistAuthor: '허용 목록 추가',
    allowlistedToast: (h) => `@${h} 계정을 허용 목록에 추가했습니다`,
    replayInSandbox: '샌드박스',
    retweetedBy: (h) => `@${h} 리포스트`,
    replyingToParent: '원본 상위 게시물',
    ancestorThreadHeading: (c) => `이전 대화 맥락 (${c})`,
    rootPostBadge: '원본 글',
    currentPostBadge: '현재 보는 글',
    loadingContext: '원본 게시물 및 이전 대화 맥락 불러오는 중…',
    quotedPostLabel: '인용 게시물',
    articleBadge: 'X 아티클',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: '확대',
    lightboxZoomOut: '축소',
    lightboxResetZoom: '화면 맞춤',
    lightboxFitWidth: '가로 폭 맞춤',
    lightboxRotate: '90° 회전',
    lightboxCopyImage: '이미지 복사',
    copiedImageToast: '이미지를 클립보드에 복사했습니다',
    copyImageFailedToast: '이미지를 직접 복사할 수 없습니다',
    cinemaExpand: '시네마 뷰',
    cinemaExit: '시네마 종료 (Esc)',
    lightboxClose: '미리보기로 돌아가기 (Esc)',
    backPrevPost: '이전 글',
    peekInsideBtn: '창 내 보기',
    copyThreadBtn: '타래 전체 복사',
    copiedThreadToast: '작성자 타래 전체를 복사했습니다',
    introTipText:
      '우클릭 빠른 미리보기가 켜져 있습니다 · Shift + 우클릭으로 기본 메뉴 열기',
    introTipDismissBtn: '확인',
    disableQuickPeekBtn: '우클릭 미리보기 끄기',
    disabledQuickPeekToast:
      '우클릭 미리보기가 꺼졌습니다 (팝업에서 언제든 다시 켤 수 있음)',
    loadThreadBtn: (c) =>
      c > 0 ? `타래 및 정화된 답글 불러오기 (${c})` : '타래 및 답글 불러오기',
    loadingThread: '타래 로드 및 스팸 필터링 중…',
    rateLimitedNotice:
      '속도 제한 보호로 자동 로드가 일시 중지됨 — 클릭하여 수동 로드',
    loadFailed: (err) => `답글 로드 실패: ${err}`,
    retryBtn: '재시도',
    selfThreadHeading: (c) => `작성자 타래 (${c})`,
    cleanRepliesHeading: (c) => `정화된 답글 (${c})`,
    noCleanReplies: '표시할 정상 답글이 없습니다.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ 숨겨진 스팸/봇 답글 ${c}개 접기`
        : `🛡️ 스팸/봇 답글 ${c}개 숨김 (클릭하여 확인)`,
    viewAllOnX: '배경 탭에서 전체 토론 열기 ↗',
    quickToggleTitle: '우클릭 빠른 미리보기',
    quickToggleDesc: 'Shift + 우클릭 시 브라우저 기본 메뉴 유지',
    prefSectionTitle: '우클릭 빠른 미리보기 창 (Quick Peek)',
    prefSectionDesc:
      '텍스트 미선택 상태에서 게시물 우클릭 시 타임라인 이동 없이 전문, 원본 이미지/MP4 동영상, X-Ray 진단 및 정화된 답글을 즉시 확인합니다.',
    prefEnableTitle: '우클릭 빠른 미리보기 활성화',
    prefEnableDesc:
      '기본 켜짐. 외부 링크, 텍스트 선택 중이거나 Shift + 우클릭 시 기본 메뉴가 열립니다.',
    prefReplyModeLabel: '타래 및 답글 로드 방식',
    prefReplyModeOnDemand: '클릭 시 로드 (추가 요청 0회)',
    prefReplyModeAuto: '열 때 자동 로드 (속도 제한 보호)',
    prefCloseSchemesTitle: '빠른 닫기 방식 (조합 가능)',
    prefCloseSchemesDesc:
      '기본값은 빈 공간 우클릭으로 닫기입니다(링크·미디어·텍스트 선택 또는 Shift + 우클릭 시 기본 메뉴 표시). Esc, ✕, 바깥 클릭은 항상 작동합니다.',
    closeSchemeRightClick: '창 내 다시 우클릭 (기본)',
    closeSchemeSpace: '스페이스바(Space)로 닫기',
    closeSchemeMidOrDbl: '휠 클릭 / 빈 곳 더블클릭',
    closeSchemeMouseLeave: '마우스가 창을 벗어나면 자동 닫기',
    hintRightClick: '다시 우클릭',
    hintSpace: 'Space',
    hintMidDbl: '더블/휠 클릭',
    hintMouseLeave: '창 밖 이동',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} 닫기`,
  },
  es: {
    windowTitle: 'Vista rápida',
    pinWindow: 'Fijar ventana',
    unpinWindow: 'Desfijar',
    closeWindow: 'Cerrar (Esc)',
    nativeMenuHint: 'Shift + clic derecho para el menú del navegador',
    modeToggleAuto: 'Auto-cargar respuestas',
    modeToggleOnDemand: 'Cargar al hacer clic',
    openBgTab: 'Pestaña fondo',
    openedBgTabToast: 'Abierto en pestaña en segundo plano',
    copyCleanLink: 'URL limpia',
    copiedCleanLinkToast: 'URL sin rastreo copiada',
    copyFullText: 'Copiar texto',
    copiedFullTextToast: 'Texto completo copiado',
    viewOrigImage: 'Ver original',
    downloadImage: 'Guardar img',
    downloadVideo: 'Guardar MP4',
    downloadingToast: 'Guardando archivo original…',
    openDestLink: (d) => `Abrir ${d}`,
    tagAuthor: 'Etiquetar',
    blockAuthor: 'Bloquear',
    followersLabel: (n) => `${n} seguidores`,
    pinSignalShort: 'Destacar',
    pinnedSignalShort: 'Destacado',
    moreActions: 'Más acciones',
    mute24hLabel: 'Silenciar autor 24 h',
    interceptedBannerTitle: (r) => `Filtrado: ${r}`,
    allowlistAuthor: 'Permitir',
    allowlistedToast: (h) => `@${h} añadido a permitidos`,
    replayInSandbox: 'Sandbox',
    retweetedBy: (h) => `Repost de @${h}`,
    replyingToParent: 'En respuesta a',
    ancestorThreadHeading: (c) => `Contexto previo (${c})`,
    rootPostBadge: 'Post original',
    currentPostBadge: 'Viendo ahora',
    loadingContext: 'Cargando post original y contexto previo…',
    quotedPostLabel: 'Post citado',
    articleBadge: 'Artículo de X',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Acercar',
    lightboxZoomOut: 'Alejar',
    lightboxResetZoom: 'Ajustar',
    lightboxFitWidth: 'Ajustar ancho',
    lightboxRotate: 'Rotar 90°',
    lightboxCopyImage: 'Copiar imagen',
    copiedImageToast: 'Imagen copiada al portapapeles',
    copyImageFailedToast: 'No se pudo copiar la imagen',
    cinemaExpand: 'Modo cine',
    cinemaExit: 'Salir de cine (Esc)',
    lightboxClose: 'Volver a Vista rápida (Esc)',
    backPrevPost: 'Atrás',
    peekInsideBtn: 'Ver aquí',
    copyThreadBtn: 'Copiar hilo',
    copiedThreadToast: 'Hilo completo del autor copiado',
    introTipText:
      'Vista rápida activada · Mantén Shift + clic derecho para el menú del navegador',
    introTipDismissBtn: 'Entendido',
    disableQuickPeekBtn: 'Desactivar Vista rápida',
    disabledQuickPeekToast:
      'Vista rápida desactivada (puedes reactivarla en el popup)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Cargar hilo y respuestas limpias (${c})`
        : 'Cargar hilo y respuestas',
    loadingThread: 'Cargando hilo y filtrando spam…',
    rateLimitedNotice:
      'Carga automática en pausa por límite de tasa — haz clic para cargar',
    loadFailed: (err) => `Error al cargar respuestas: ${err}`,
    retryBtn: 'Reintentar',
    selfThreadHeading: (c) => `Hilo del autor (${c})`,
    cleanRepliesHeading: (c) => `Respuestas limpias (${c})`,
    noCleanReplies: 'Aún no hay respuestas limpias.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ Ocultar ${c} respuestas de spam/bots`
        : `🛡️ ${c} respuestas de spam/bots ocultas — clic para ver`,
    viewAllOnX: 'Abrir hilo completo en segundo plano ↗',
    quickToggleTitle: 'Vista rápida con clic derecho',
    quickToggleDesc: 'Shift + clic derecho abre el menú nativo',
    prefSectionTitle: 'Ventana de Vista Rápida (Clic derecho)',
    prefSectionDesc:
      'Haz clic derecho en cualquier publicación para ver texto completo, imágenes originales/MP4, diagnóstico X-Ray y respuestas limpias sin perder tu posición.',
    prefEnableTitle: 'Activar Vista rápida con clic derecho',
    prefEnableDesc:
      'Activado por defecto. Respeta el menú nativo en enlaces externos, texto seleccionado o Shift + clic derecho.',
    prefReplyModeLabel: 'Carga de hilo y respuestas',
    prefReplyModeOnDemand: 'Al hacer clic (0 peticiones extra)',
    prefReplyModeAuto: 'Automática al abrir (con límite seguro)',
    prefCloseSchemesTitle: 'Atajos para cerrar rápido (combinables)',
    prefCloseSchemesDesc:
      'Por defecto, clic derecho en espacio vacío cierra la ventana (enlaces, medios, texto seleccionado o Shift + clic derecho abren el menú nativo). Esc, ✕ y clic fuera siempre cierran.',
    closeSchemeRightClick: 'Clic derecho dentro (Por defecto)',
    closeSchemeSpace: 'Barra espaciadora (Space)',
    closeSchemeMidOrDbl: 'Clic central / Doble clic',
    closeSchemeMouseLeave: 'Cerrar al salir con el ratón',
    hintRightClick: 'Clic derecho',
    hintSpace: 'Space',
    hintMidDbl: 'Doble/Central',
    hintMouseLeave: 'Salir',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} para cerrar`,
  },
  pt: {
    windowTitle: 'Prévia rápida',
    pinWindow: 'Fixar janela',
    unpinWindow: 'Desafixar',
    closeWindow: 'Fechar (Esc)',
    nativeMenuHint: 'Shift + clique direito para o menu do navegador',
    modeToggleAuto: 'Auto-carregar respostas',
    modeToggleOnDemand: 'Carregar ao clicar',
    openBgTab: 'Nova guia',
    openedBgTabToast: 'Aberto em guia em segundo plano',
    copyCleanLink: 'URL limpa',
    copiedCleanLinkToast: 'URL sem rastreamento copiada',
    copyFullText: 'Copiar texto',
    copiedFullTextToast: 'Texto completo copiado',
    viewOrigImage: 'Ver original',
    downloadImage: 'Salvar img',
    downloadVideo: 'Salvar MP4',
    downloadingToast: 'Salvando mídia original…',
    openDestLink: (d) => `Abrir ${d}`,
    tagAuthor: 'Marcar',
    blockAuthor: 'Bloquear',
    followersLabel: (n) => `${n} seguidores`,
    pinSignalShort: 'Destacar',
    pinnedSignalShort: 'Destacado',
    moreActions: 'Mais ações',
    mute24hLabel: 'Silenciar autor por 24 h',
    interceptedBannerTitle: (r) => `Filtrado: ${r}`,
    allowlistAuthor: 'Permitir',
    allowlistedToast: (h) => `@${h} adicionado à lista branca`,
    replayInSandbox: 'Sandbox',
    retweetedBy: (h) => `Repostado por @${h}`,
    replyingToParent: 'Respondendo a',
    ancestorThreadHeading: (c) => `Contexto anterior (${c})`,
    rootPostBadge: 'Post original',
    currentPostBadge: 'Visualizando',
    loadingContext: 'Carregando post original e contexto da conversa…',
    quotedPostLabel: 'Post citado',
    articleBadge: 'Artigo do X',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Ampliar',
    lightboxZoomOut: 'Reduzir',
    lightboxResetZoom: 'Ajustar à tela',
    lightboxFitWidth: 'Ajustar largura',
    lightboxRotate: 'Girar 90°',
    lightboxCopyImage: 'Copiar imagem',
    copiedImageToast: 'Imagem copiada para a área de transferência',
    copyImageFailedToast: 'Não foi possível copiar a imagem',
    cinemaExpand: 'Modo cinema',
    cinemaExit: 'Sair do cinema (Esc)',
    lightboxClose: 'Voltar à prévia (Esc)',
    backPrevPost: 'Voltar',
    peekInsideBtn: 'Ver aqui',
    copyThreadBtn: 'Copiar fio',
    copiedThreadToast: 'Fio completo do autor copiado',
    introTipText:
      'Prévia rápida ativada · Segure Shift + clique direito para o menu nativo',
    introTipDismissBtn: 'Entendi',
    disableQuickPeekBtn: 'Desativar Prévia rápida',
    disabledQuickPeekToast:
      'Prévia rápida desativada (reative quando quiser no popup)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Carregar fio e respostas limpas (${c})`
        : 'Carregar fio e respostas',
    loadingThread: 'Carregando fio e filtrando spam…',
    rateLimitedNotice:
      'Carga automática pausada para proteger limites — clique para carregar',
    loadFailed: (err) => `Falha ao carregar respostas: ${err}`,
    retryBtn: 'Tentar novamente',
    selfThreadHeading: (c) => `Fio do autor (${c})`,
    cleanRepliesHeading: (c) => `Respostas limpas (${c})`,
    noCleanReplies: 'Nenhuma resposta limpa ainda.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ Ocultar ${c} respostas de spam/bots`
        : `🛡️ ${c} respostas de spam/bots ocultas — clique para ver`,
    viewAllOnX: 'Abrir discussão completa em segundo plano ↗',
    quickToggleTitle: 'Prévia rápida com botão direito',
    quickToggleDesc: 'Shift + botão direito mantém o menu nativo',
    prefSectionTitle: 'Janela de Prévia Rápida (Botão direito)',
    prefSectionDesc:
      'Clique com o botão direito em qualquer post para ver o texto completo, mídia original/MP4, X-Ray e respostas filtradas sem sair da timeline.',
    prefEnableTitle: 'Ativar Prévia rápida com botão direito',
    prefEnableDesc:
      'Ativado por padrão. Mantém o menu nativo em links externos, texto selecionado ou segurando Shift.',
    prefReplyModeLabel: 'Carregamento de fio e respostas',
    prefReplyModeOnDemand: 'Ao clicar (0 requisições extras)',
    prefReplyModeAuto: 'Automático ao abrir (com proteção)',
    prefCloseSchemesTitle: 'Atalhos de fechamento rápido (combináveis)',
    prefCloseSchemesDesc:
      'Por padrão, clicar com o botão direito em espaço vazio fecha a janela (links, mídia, texto selecionado ou Shift + clique direito mantêm o menu nativo). Esc, ✕ e clique fora sempre funcionam.',
    closeSchemeRightClick: 'Botão direito dentro (Padrão)',
    closeSchemeSpace: 'Barra de espaço (Space)',
    closeSchemeMidOrDbl: 'Clique do meio / Duplo clique',
    closeSchemeMouseLeave: 'Fechar ao tirar o mouse',
    hintRightClick: 'Botão direito',
    hintSpace: 'Space',
    hintMidDbl: 'Duplo/Meio',
    hintMouseLeave: 'Sair',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} para fechar`,
  },
  fr: {
    windowTitle: 'Aperçu rapide',
    pinWindow: 'Épingler',
    unpinWindow: 'Désépingler',
    closeWindow: 'Fermer (Échap)',
    nativeMenuHint: 'Maj + clic droit pour le menu du navigateur',
    modeToggleAuto: 'Chargement auto',
    modeToggleOnDemand: 'Charger au clic',
    openBgTab: 'Onglet fond',
    openedBgTabToast: 'Ouvert dans un onglet en arrière-plan',
    copyCleanLink: 'Lien propre',
    copiedCleanLinkToast: 'Lien sans pistage copié',
    copyFullText: 'Copier texte',
    copiedFullTextToast: 'Texte complet copié',
    viewOrigImage: 'Voir original',
    downloadImage: 'Enregistrer',
    downloadVideo: 'Sauver MP4',
    downloadingToast: 'Enregistrement du média original…',
    openDestLink: (d) => `Ouvrir ${d}`,
    tagAuthor: 'Taguer',
    blockAuthor: 'Bloquer',
    followersLabel: (n) => `${n} abonnés`,
    pinSignalShort: 'Sélection',
    pinnedSignalShort: 'Épinglé',
    moreActions: 'Plus d’actions',
    mute24hLabel: 'Masquer l’auteur 24 h',
    interceptedBannerTitle: (r) => `Filtré : ${r}`,
    allowlistAuthor: 'Autoriser',
    allowlistedToast: (h) => `@${h} ajouté à la liste blanche`,
    replayInSandbox: 'Bac à sable',
    retweetedBy: (h) => `Reposté par @${h}`,
    replyingToParent: 'En réponse à',
    ancestorThreadHeading: (c) => `Contexte précédent (${c})`,
    rootPostBadge: 'Post d’origine',
    currentPostBadge: 'En lecture',
    loadingContext: 'Chargement du post d’origine et du contexte…',
    quotedPostLabel: 'Post cité',
    articleBadge: 'Article X',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Zoom avant',
    lightboxZoomOut: 'Zoom arrière',
    lightboxResetZoom: 'Ajuster à l’écran',
    lightboxFitWidth: 'Ajuster largeur',
    lightboxRotate: 'Pivoter 90°',
    lightboxCopyImage: 'Copier l’image',
    copiedImageToast: 'Image copiée dans le presse-papiers',
    copyImageFailedToast: 'Impossible de copier l’image',
    cinemaExpand: 'Mode cinéma',
    cinemaExit: 'Quitter cinéma (Échap)',
    lightboxClose: 'Retour à l’aperçu (Échap)',
    backPrevPost: 'Retour',
    peekInsideBtn: 'Voir ici',
    copyThreadBtn: 'Copier le fil',
    copiedThreadToast: 'Fil complet de l’auteur copié',
    introTipText:
      'Aperçu rapide activé · Maj + clic droit pour le menu du navigateur',
    introTipDismissBtn: 'Compris',
    disableQuickPeekBtn: 'Désactiver l’aperçu rapide',
    disabledQuickPeekToast:
      'Aperçu rapide désactivé (réactivable à tout moment dans le popup)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Charger le fil et les réponses filtrées (${c})`
        : 'Charger le fil et les réponses',
    loadingThread: 'Chargement du fil et filtrage du spam…',
    rateLimitedNotice:
      'Chargement auto en pause (protection anti-limite) — cliquez pour charger',
    loadFailed: (err) => `Échec du chargement : ${err}`,
    retryBtn: 'Réessayer',
    selfThreadHeading: (c) => `Fil de l’auteur (${c})`,
    cleanRepliesHeading: (c) => `Réponses purifiées (${c})`,
    noCleanReplies: 'Aucune réponse pertinente pour le moment.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ Replier les ${c} réponses spam/bots`
        : `🛡️ ${c} réponses spam/bots masquées — cliquer pour voir`,
    viewAllOnX: 'Ouvrir toute la discussion en arrière-plan ↗',
    quickToggleTitle: 'Aperçu rapide au clic droit',
    quickToggleDesc: 'Maj + clic droit conserve le menu natif',
    prefSectionTitle: 'Fenêtre d’aperçu rapide (Clic droit)',
    prefSectionDesc:
      'Faites un clic droit sur un post pour lire le texte intégral, voir les images/MP4 HD, le diagnostic X-Ray et les réponses filtrées sans quitter votre fil.',
    prefEnableTitle: 'Activer l’aperçu rapide au clic droit',
    prefEnableDesc:
      'Activé par défaut. Laisse le menu natif sur les liens externes, le texte sélectionné ou Maj + clic droit.',
    prefReplyModeLabel: 'Chargement du fil et des réponses',
    prefReplyModeOnDemand: 'Au clic (0 requête supplémentaire)',
    prefReplyModeAuto: 'Auto à l’ouverture (protégé)',
    prefCloseSchemesTitle: 'Raccourcis de fermeture rapide (combinables)',
    prefCloseSchemesDesc:
      'Par défaut, un clic droit sur une zone vide referme la fenêtre (liens, médias, texte sélectionné ou Maj + clic droit gardent le menu natif). Échap, ✕ et clic extérieur restent actifs.',
    closeSchemeRightClick: 'Clic droit dedans (Défaut)',
    closeSchemeSpace: 'Barre d’espace (Space)',
    closeSchemeMidOrDbl: 'Clic milieu / Double-clic',
    closeSchemeMouseLeave: 'Fermer à la sortie de la souris',
    hintRightClick: 'Clic droit',
    hintSpace: 'Space',
    hintMidDbl: 'Double/Milieu',
    hintMouseLeave: 'Sortie souris',
    footerCloseHint: (h) => `${[...h, 'Échap'].join(' / ')} pour fermer`,
  },
  de: {
    windowTitle: 'Schnellvorschau',
    pinWindow: 'Anheften',
    unpinWindow: 'Lösen',
    closeWindow: 'Schließen (Esc)',
    nativeMenuHint: 'Umschalt + Rechtsklick für Browser-Menü',
    modeToggleAuto: 'Antworten auto-laden',
    modeToggleOnDemand: 'Auf Klick laden',
    openBgTab: 'Hintergrund-Tab',
    openedBgTabToast: 'Im Hintergrund-Tab geöffnet',
    copyCleanLink: 'Sauberer Link',
    copiedCleanLinkToast: 'Link ohne Tracking kopiert',
    copyFullText: 'Text kopieren',
    copiedFullTextToast: 'Vollständiger Text kopiert',
    viewOrigImage: 'Originalbild',
    downloadImage: 'Bild sichern',
    downloadVideo: 'MP4 sichern',
    downloadingToast: 'Originaldatei wird gespeichert…',
    openDestLink: (d) => `${d} öffnen`,
    tagAuthor: 'Markieren',
    blockAuthor: 'Blockieren',
    followersLabel: (n) => `${n} Follower`,
    pinSignalShort: 'Merken',
    pinnedSignalShort: 'Gemerkt',
    moreActions: 'Weitere Aktionen',
    mute24hLabel: 'Autor 24 Std. stummschalten',
    interceptedBannerTitle: (r) => `Gefiltert: ${r}`,
    allowlistAuthor: 'Erlauben',
    allowlistedToast: (h) => `@${h} auf Allowlist gesetzt`,
    replayInSandbox: 'Sandbox',
    retweetedBy: (h) => `Repost von @${h}`,
    replyingToParent: 'Antwort auf',
    ancestorThreadHeading: (c) => `Vorheriger Kontext (${c})`,
    rootPostBadge: 'Ursprungspost',
    currentPostBadge: 'Aktuell',
    loadingContext: 'Ursprungspost und Gesprächskontext werden geladen…',
    quotedPostLabel: 'Zitierter Post',
    articleBadge: 'X-Artikel',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Vergrößern',
    lightboxZoomOut: 'Verkleinern',
    lightboxResetZoom: 'Einpassen',
    lightboxFitWidth: 'Breite anpassen',
    lightboxRotate: '90° drehen',
    lightboxCopyImage: 'Bild kopieren',
    copiedImageToast: 'Bild in die Zwischenablage kopiert',
    copyImageFailedToast: 'Bild konnte nicht kopiert werden',
    cinemaExpand: 'Kinomodus',
    cinemaExit: 'Kino beenden (Esc)',
    lightboxClose: 'Zurück zur Vorschau (Esc)',
    backPrevPost: 'Zurück',
    peekInsideBtn: 'Hier öffnen',
    copyThreadBtn: 'Thread kopieren',
    copiedThreadToast: 'Gesamter Autoren-Thread kopiert',
    introTipText:
      'Rechtsklick-Vorschau ist aktiv · Umschalt + Rechtsklick für Browser-Menü',
    introTipDismissBtn: 'Verstanden',
    disableQuickPeekBtn: 'Schnellvorschau deaktivieren',
    disabledQuickPeekToast:
      'Schnellvorschau deaktiviert (jederzeit im Popup wieder aktivierbar)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Thread & bereinigte Antworten laden (${c})`
        : 'Thread & Antworten laden',
    loadingThread: 'Thread wird geladen & Spam gefiltert…',
    rateLimitedNotice:
      'Auto-Laden zum Schutz vor Rate-Limits pausiert — zum Laden klicken',
    loadFailed: (err) => `Antworten konnten nicht geladen werden: ${err}`,
    retryBtn: 'Erneut versuchen',
    selfThreadHeading: (c) => `Autoren-Thread (${c})`,
    cleanRepliesHeading: (c) => `Bereinigte Antworten (${c})`,
    noCleanReplies: 'Noch keine relevanten Antworten.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ ${c} ausgeblendete Spam-/Bot-Antworten zuklappen`
        : `🛡️ ${c} Spam-/Bot-Antworten ausgeblendet — zum Prüfen klicken`,
    viewAllOnX: 'Gesamten Thread im Hintergrund-Tab öffnen ↗',
    quickToggleTitle: 'Rechtsklick-Schnellvorschau',
    quickToggleDesc: 'Umschalt + Rechtsklick öffnet Browser-Menü',
    prefSectionTitle: 'Rechtsklick-Schnellvorschau (Quick Peek)',
    prefSectionDesc:
      'Rechtsklick auf einen Post zeigt Volltext, Originalbilder/MP4, X-Ray-Diagnose und bereinigte Antworten direkt in der Timeline.',
    prefEnableTitle: 'Rechtsklick-Schnellvorschau aktivieren',
    prefEnableDesc:
      'Standardmäßig an. Bei externen Links, Textauswahl oder Umschalt + Rechtsklick erscheint das native Menü.',
    prefReplyModeLabel: 'Laden von Thread & Antworten',
    prefReplyModeOnDemand: 'Auf Klick (0 Zusatzanfragen)',
    prefReplyModeAuto: 'Automatisch beim Öffnen (Rate-geschützt)',
    prefCloseSchemesTitle: 'Schnelles Schließen (kombinierbar)',
    prefCloseSchemesDesc:
      'Standardmäßig schließt ein Rechtsklick auf freie Fläche die Vorschau (Links, Medien, Textauswahl oder Umschalt + Rechtsklick öffnen das Browser-Menü). Esc, ✕ und Außenklick gelten immer.',
    closeSchemeRightClick: 'Rechtsklick innen (Standard)',
    closeSchemeSpace: 'Leertaste (Space)',
    closeSchemeMidOrDbl: 'Mittelklick / Doppelklick',
    closeSchemeMouseLeave: 'Beim Verlassen mit der Maus schließen',
    hintRightClick: 'Rechtsklick',
    hintSpace: 'Space',
    hintMidDbl: 'Doppel-/Mittelklick',
    hintMouseLeave: 'Maus raus',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} zum Schließen`,
  },
  ru: {
    windowTitle: 'Быстрый просмотр',
    pinWindow: 'Закрепить',
    unpinWindow: 'Открепить',
    closeWindow: 'Закрыть (Esc)',
    nativeMenuHint: 'Shift + правый клик — системное меню браузера',
    modeToggleAuto: 'Автозагрузка ответов',
    modeToggleOnDemand: 'Загрузка по клику',
    openBgTab: 'Фоновая вкладка',
    openedBgTabToast: 'Открыто в фоновой вкладке',
    copyCleanLink: 'Чистая ссылка',
    copiedCleanLinkToast: 'Ссылка без трекинга скопирована',
    copyFullText: 'Копировать текст',
    copiedFullTextToast: 'Полный текст поста скопирован',
    viewOrigImage: 'Оригинал',
    downloadImage: 'Скачать фото',
    downloadVideo: 'Скачать MP4',
    downloadingToast: 'Сохранение оригинала…',
    openDestLink: (d) => `Открыть ${d}`,
    tagAuthor: 'Метка',
    blockAuthor: 'В блок',
    followersLabel: (n) => `${n} читателей`,
    pinSignalShort: 'В избранное',
    pinnedSignalShort: 'Сохранено',
    moreActions: 'Ещё действия',
    mute24hLabel: 'Скрыть автора на 24 ч',
    interceptedBannerTitle: (r) => `Скрыто: ${r}`,
    allowlistAuthor: 'В белый список',
    allowlistedToast: (h) => `@${h} добавлен в белый список`,
    replayInSandbox: 'Песочница',
    retweetedBy: (h) => `Репост от @${h}`,
    replyingToParent: 'В ответ на пост',
    ancestorThreadHeading: (c) => `Контекст выше (${c})`,
    rootPostBadge: 'Исходный пост',
    currentPostBadge: 'Просмотр',
    loadingContext: 'Загрузка исходного поста и контекста беседы…',
    quotedPostLabel: 'Цитируемый пост',
    articleBadge: 'Статья X',
    mediaCounter: (i, t) => `${i} / ${t}`,
    gifBadge: 'GIF',
    lightboxZoomIn: 'Увеличить',
    lightboxZoomOut: 'Уменьшить',
    lightboxResetZoom: 'По экрану',
    lightboxFitWidth: 'По ширине',
    lightboxRotate: 'Повернуть 90°',
    lightboxCopyImage: 'Копировать фото',
    copiedImageToast: 'Изображение скопировано в буфер обмена',
    copyImageFailedToast: 'Не удалось скопировать изображение',
    cinemaExpand: 'Кинорежим',
    cinemaExit: 'Выйти из кинорежима (Esc)',
    lightboxClose: 'Назад к просмотру (Esc)',
    backPrevPost: 'Назад',
    peekInsideBtn: 'Открыть здесь',
    copyThreadBtn: 'Копировать тред',
    copiedThreadToast: 'Весь тред автора скопирован',
    introTipText:
      'Быстрый просмотр включён · Shift + правый клик открывает меню браузера',
    introTipDismissBtn: 'Понятно',
    disableQuickPeekBtn: 'Отключить быстрый просмотр',
    disabledQuickPeekToast:
      'Быстрый просмотр отключён (можно снова включить в окне расширения)',
    loadThreadBtn: (c) =>
      c > 0
        ? `Загрузить тред и очищенные ответы (${c})`
        : 'Загрузить тред и ответы',
    loadingThread: 'Загрузка треда и фильтрация спама…',
    rateLimitedNotice:
      'Автозагрузка приостановлена для защиты от лимитов — нажмите вручную',
    loadFailed: (err) => `Не удалось загрузить ответы: ${err}`,
    retryBtn: 'Повторить',
    selfThreadHeading: (c) => `Тред автора (${c})`,
    cleanRepliesHeading: (c) => `Очищенные ответы (${c})`,
    noCleanReplies: 'Чистых ответов пока нет.',
    hiddenSpamSummary: (c, exp) =>
      exp
        ? `🛡️ Свернуть скрытый спам/ботов (${c})`
        : `🛡️ Скрыто спам/бот-ответов: ${c} — нажмите для просмотра`,
    viewAllOnX: 'Открыть все обсуждение в фоновой вкладке ↗',
    quickToggleTitle: 'Быстрый просмотр по правому клику',
    quickToggleDesc: 'Shift + правый клик открывает меню браузера',
    prefSectionTitle: 'Окно быстрого просмотра (Правый клик)',
    prefSectionDesc:
      'Правый клик по карточке поста открывает полный текст, оригиналы фото/MP4, диагностику X-Ray и очищенные ответы без ухода из ленты.',
    prefEnableTitle: 'Включить быстрый просмотр по правому клику',
    prefEnableDesc:
      'Включено по умолчанию. На внешних ссылках, выделенном тексте или с Shift открывается меню браузера.',
    prefReplyModeLabel: 'Загрузка треда и ответов',
    prefReplyModeOnDemand: 'По клику (0 лишних запросов)',
    prefReplyModeAuto: 'Автоматически при открытии (с защитой)',
    prefCloseSchemesTitle: 'Быстрое закрытие окна (можно комбинировать)',
    prefCloseSchemesDesc:
      'По умолчанию правый клик по пустому месту закрывает окно (ссылки, медиа, выделенный текст или Shift + правый клик сохраняют меню браузера). Esc, ✕ и клик снаружи работают всегда.',
    closeSchemeRightClick: 'Правый клик внутри (По умолчанию)',
    closeSchemeSpace: 'Пробел (Space)',
    closeSchemeMidOrDbl: 'Средний / Двойной клик',
    closeSchemeMouseLeave: 'Автозакрытие при уходе курсора',
    hintRightClick: 'Правый клик',
    hintSpace: 'Space',
    hintMidDbl: 'Двойной/Средний',
    hintMouseLeave: 'Уход курсора',
    footerCloseHint: (h) => `${[...h, 'Esc'].join(' / ')} — закрыть`,
  },
};

export function getQuickPeekUiMessages(
  setting: UILocaleSetting = getActiveLocaleSetting()
): QuickPeekUiMessages {
  const locale = resolveLocale(setting);
  return QUICK_PEEK_UI_LOCALES[locale] ?? QUICK_PEEK_UI_LOCALES.en;
}

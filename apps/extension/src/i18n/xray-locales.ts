import { resolveLocale, type SupportedLocale, type UILocaleSetting } from '@keepxclean/shared';
import { getActiveLocaleSetting } from './state';

export interface XRayUiMessages {
  quickTagBtnAria: (handle: string) => string;
  quickTagBtnTitle: (handle: string) => string;
  compareRealBtn: (handle: string) => string;
  blockImpersonatorBtn: string;
  replayInSandboxBtn: string;
  hoverCardTitle: string;
  listedStat: (count: string) => string;
  renamedHistory: (handles: string) => string;
  evidenceLink: string;
  crowdVerdictSummary: (count: number, breakdown: string) => string;
  crowdImpersonationAlert: (handle: string, votes: number) => string;
  openQuickTagBtn: string;
  popoverTitle: (handle: string) => string;
  privateSectionTitle: string;
  privateSectionHint: string;
  customLabelPlaceholder: string;
  memoPlaceholder: string;
  bindTweetToggle: string;
  saveNoteBtn: string;
  removeNoteBtn: string;
  noteSavedToast: (handle: string) => string;
  noteRemovedToast: (handle: string) => string;
  crowdSectionTitle: string;
  crowdSectionDisabledHint: string;
  impersonatedInputLabel: string;
  impersonatedInputPlaceholder: string;
  submitVerdictBtn: string;
  verdictSubmittedToast: string;
  profileXRayToggle: (open: boolean) => string;
  profileCategoryLabel: string;
  profileFollowersRatioLabel: string;
  showInlinePillsTitle: string;
  showInlinePillsDesc: string;
  tabNotes: (count: number) => string;
  tabAnchors: (count: number) => string;
  bannerNotes: string;
  bannerAnchors: string;
  addNoteBtn: string;
  exportNotesPackBtn: string;
  includeMemoCheckbox: string;
  pinAnchorBtn: string;
  anchorPinnedPill: string;
  anchorBuiltinPill: string;
  anchorAutoPill: string;
  anchorDhashPill: string;
  emptyNotesTitle: string;
  emptyNotesDesc: string;
  emptyAnchorsTitle: string;
  emptyAnchorsDesc: string;
  importSourceLabel: string;
  importSourceBlocks: string;
  importSourceMutes: string;
  importMutesPrivacyHint: string;
  starterGalleryTitle: string;
  starterGalleryDesc: string;
  starterInstallBtn: string;
  starterInstalledBtn: string;
  packAccountTagsCount: (count: number) => string;
  importAccountTagsCheckbox: (count: number) => string;
  sectionAccountTags: string;
  replaySandboxBtn: string;
  replayingBanner: (handle: string) => string;
}

export const XRAY_UI_LOCALES: Record<SupportedLocale, XRayUiMessages> = {
  en: {
    quickTagBtnAria: (handle) => `Tag or rate @${handle}`,
    quickTagBtnTitle: (handle) => `Cyber Notebook & verdict (@${handle})`,
    compareRealBtn: (handle) => `Compare @${handle}`,
    blockImpersonatorBtn: 'Block & Flag Clone',
    replayInSandboxBtn: 'Replay Sandbox',
    hoverCardTitle: 'X-Ray HUD',
    listedStat: (count) => `Listed ${count}`,
    renamedHistory: (handles) => `Previously: ${handles}`,
    evidenceLink: 'View bound post',
    crowdVerdictSummary: (count, breakdown) =>
      `Community: ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} users flagged as fake @${handle}`,
    openQuickTagBtn: '+ Tag / Rate',
    popoverTitle: (handle) => `Tag @${handle}`,
    privateSectionTitle: '🔒 Private Cyber Notebook',
    privateSectionHint:
      'Stored locally (and optional browser sync) — never uploaded to any server',
    customLabelPlaceholder: 'Custom badge label (max 24 chars)',
    memoPlaceholder: 'Optional 1-line memo (max 160 chars)',
    bindTweetToggle: 'Bind current post as evidence snapshot',
    saveNoteBtn: 'Save Note',
    removeNoteBtn: 'Remove Note',
    noteSavedToast: (handle) => `Saved private note for @${handle}`,
    noteRemovedToast: (handle) => `Removed note for @${handle}`,
    crowdSectionTitle: '🌐 Community Objective Verdict',
    crowdSectionDisabledHint:
      'Enable Community Sharing in Preferences to submit objective verdicts',
    impersonatedInputLabel: 'Real account being impersonated',
    impersonatedInputPlaceholder: '@real_handle or numeric UID',
    submitVerdictBtn: 'Submit Verdict',
    verdictSubmittedToast: 'Submitted objective community verdict',
    profileXRayToggle: (open) => (open ? 'Hide X-Ray ▴' : 'X-Ray Details ▾'),
    profileCategoryLabel: 'Category',
    profileFollowersRatioLabel: 'Following / Followers',
    showInlinePillsTitle: 'Show high-signal X-Ray micro-pills in feeds',
    showInlinePillsDesc:
      'Displays inline pills only on private notes, handle renames, <7d reply newbies, or impersonation alerts; 90%+ normal posts stay clean',
    tabNotes: (count) => `Notebook (${count})`,
    tabAnchors: (count) => `Protected Anchors (${count})`,
    bannerNotes:
      'Private account tags stay strictly on your device (and optional browser sync). Export curated tags anytime as an offline rule pack.',
    bannerAnchors:
      'Real accounts protected against lookalike handle, display-name, and avatar clones across timelines, replies, search, and profiles.',
    addNoteBtn: 'Add Note',
    exportNotesPackBtn: 'Export Tag Pack',
    includeMemoCheckbox:
      'Include personal memo text in exported pack (off by default for privacy)',
    pinAnchorBtn: 'Add Protected Account',
    anchorPinnedPill: 'Pinned',
    anchorBuiltinPill: 'Built-in VIP',
    anchorAutoPill: 'Auto-indexed',
    anchorDhashPill: 'Avatar Hash Ready',
    emptyNotesTitle: 'No private notes yet',
    emptyNotesDesc:
      'Click the tag icon on any post or HoverCard on X, or add an account note here.',
    emptyAnchorsTitle: 'No custom anchors yet',
    emptyAnchorsDesc:
      'KeepXClean automatically indexes high-follower and whitelisted accounts as you browse, or pin real accounts manually.',
    importSourceLabel: 'X List Source',
    importSourceBlocks: 'Blocked Accounts',
    importSourceMutes: 'Muted Accounts',
    importMutesPrivacyHint:
      'Muted accounts often reflect personal topic preferences, so community sharing is unchecked by default.',
    starterGalleryTitle: 'Official Starter Packs',
    starterGalleryDesc:
      'One-click curated offline packs — toggle or customize any rule item anytime',
    starterInstallBtn: 'Enable Pack',
    starterInstalledBtn: 'Installed',
    packAccountTagsCount: (count) => `${count} account tags`,
    importAccountTagsCheckbox: (count) =>
      `Also import ${count} account tags into my Notebook (non-destructive)`,
    sectionAccountTags: 'Account Tags',
    replaySandboxBtn: 'Replay in Sandbox',
    replayingBanner: (handle) =>
      `Replaying intercepted post from @${handle} against your current live rules`,
  },
  'zh-CN': {
    quickTagBtnAria: (handle) => `为 @${handle} 贴标签或评价`,
    quickTagBtnTitle: (handle) => `赛博小本本备注与社区评签 (@${handle})`,
    compareRealBtn: (handle) => `对比真身 @${handle}`,
    blockImpersonatorBtn: '拉黑并指认高仿',
    replayInSandboxBtn: '回放沙盒',
    hoverCardTitle: '透视镜情报',
    listedStat: (count) => `被收录 ${count}`,
    renamedHistory: (handles) => `历史曾用：${handles}`,
    evidenceLink: '查看绑定推文',
    crowdVerdictSummary: (count, breakdown) =>
      `社区联防：${count} 次（${breakdown}）`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} 人指认高仿 @${handle}`,
    openQuickTagBtn: '+ 贴标签 / 评价',
    popoverTitle: (handle) => `标记 @${handle}`,
    privateSectionTitle: '🔒 私人赛博小本本',
    privateSectionHint: '仅本机存储或随浏览器加密同步，绝不上传任何服务器',
    customLabelPlaceholder: '自定义短标签（最多 24 字）',
    memoPlaceholder: '可选一句话备忘（如：接广软文 / 研报扎实，最多 160 字）',
    bindTweetToggle: '绑定当前推文作为证据快照',
    saveNoteBtn: '保存备注',
    removeNoteBtn: '移除备注',
    noteSavedToast: (handle) => `已保存 @${handle} 的私人备注`,
    noteRemovedToast: (handle) => `已移除 @${handle} 的私人备注`,
    crowdSectionTitle: '🌐 社区联防客观评签',
    crowdSectionDisabledHint: '在「偏好设置」开启社区共享后可提交客观联防评签',
    impersonatedInputLabel: '被仿冒的真身账号',
    impersonatedInputPlaceholder: '输入真身 @Handle 或数字 UID',
    submitVerdictBtn: '提交社区评签',
    verdictSubmittedToast: '已提交社区客观评签',
    profileXRayToggle: (open) => (open ? '收起透视 ▴' : '透视详情 ▾'),
    profileCategoryLabel: '职业分类',
    profileFollowersRatioLabel: '关注 / 粉丝',
    showInlinePillsTitle: '在时间线显示高信号透视微胶囊',
    showInlinePillsDesc:
      '仅在命中私人备注、曾改名记录、评论区 <7 天新号或高仿预警时在名字旁展示微胶囊，90%+ 正常推文保持零干扰',
    tabNotes: (count) => `我的备注本 (${count})`,
    tabAnchors: (count) => `真身保护库 (${count})`,
    bannerNotes:
      '私人备注严格保存在本机（及可选浏览器跨端同步），绝不上传服务器；可随时导出为离线规则包分享给朋友。',
    bannerAnchors:
      '受全场景高仿雷达保护的真身锚点（含内置高频被仿名人，以及浏览时自动收录的已关注大 V、白名单与手动钉选账号）。',
    addNoteBtn: '添加备注',
    exportNotesPackBtn: '导出备注包',
    includeMemoCheckbox: '同时导出私人备忘录文字（默认关闭以保护隐私）',
    pinAnchorBtn: '添加保护真身',
    anchorPinnedPill: '手动钉选',
    anchorBuiltinPill: '内置名人保护',
    anchorAutoPill: '自动收录',
    anchorDhashPill: '头像指纹已就绪',
    emptyNotesTitle: '还没有私人账号备注',
    emptyNotesDesc: '在 X 推文右上角或悬浮资料卡点击标签按钮，或在此直接添加。',
    emptyAnchorsTitle: '暂无自定义真身锚点',
    emptyAnchorsDesc:
      '浏览 X 时会自动收录你关注的大 V 与白名单真身，也可以手动添加需要重点防仿冒的账号。',
    importSourceLabel: 'X 导入列表来源',
    importSourceBlocks: 'X 黑名单（已拉黑）',
    importSourceMutes: 'X 静音列表（已静音）',
    importMutesPrivacyHint:
      '静音列表通常包含个人话题偏好，因此默认不勾选上报社区共享。',
    starterGalleryTitle: '官方精选新手包',
    starterGalleryDesc: '一键启用高频场景离线规则包，安装后可随时微调或停用单条词条',
    starterInstallBtn: '一键启用',
    starterInstalledBtn: '已启用',
    packAccountTagsCount: (count) => `${count} 个账号标签`,
    importAccountTagsCheckbox: (count) =>
      `同时将包内 ${count} 个账号标签导入我的备注本（不覆盖已有备注）`,
    sectionAccountTags: '账号评价标签',
    replaySandboxBtn: '在沙盒中回放',
    replayingBanner: (handle) =>
      `正在用当前实时规则回放来自 @${handle} 的历史拦截样本`,
  },
  'zh-TW': {
    quickTagBtnAria: (handle) => `為 @${handle} 貼標籤或評價`,
    quickTagBtnTitle: (handle) => `賽博小本本備註與社群評籤 (@${handle})`,
    compareRealBtn: (handle) => `對比真身 @${handle}`,
    blockImpersonatorBtn: '封鎖並指認高仿',
    replayInSandboxBtn: '回放沙盒',
    hoverCardTitle: '透視鏡情報',
    listedStat: (count) => `被收錄 ${count}`,
    renamedHistory: (handles) => `歷史曾用：${handles}`,
    evidenceLink: '查看綁定推文',
    crowdVerdictSummary: (count, breakdown) =>
      `社群聯防：${count} 次（${breakdown}）`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} 人指認高仿 @${handle}`,
    openQuickTagBtn: '+ 貼標籤 / 評價',
    popoverTitle: (handle) => `標記 @${handle}`,
    privateSectionTitle: '🔒 私人賽博小本本',
    privateSectionHint: '僅本機儲存或隨瀏覽器同步，絕不上傳任何伺服器',
    customLabelPlaceholder: '自訂短標籤（最多 24 字）',
    memoPlaceholder: '可選一句話備忘（最多 160 字）',
    bindTweetToggle: '綁定目前推文作為證據快照',
    saveNoteBtn: '儲存備註',
    removeNoteBtn: '移除備註',
    noteSavedToast: (handle) => `已儲存 @${handle} 的私人備註`,
    noteRemovedToast: (handle) => `已移除 @${handle} 的私人備註`,
    crowdSectionTitle: '🌐 社群聯防客觀評籤',
    crowdSectionDisabledHint: '在「偏好設定」開啟社群共享後可提交客觀聯防評籤',
    impersonatedInputLabel: '被仿冒的真身帳號',
    impersonatedInputPlaceholder: '輸入真身 @Handle 或數字 UID',
    submitVerdictBtn: '提交社群評籤',
    verdictSubmittedToast: '已提交社群客觀評籤',
    profileXRayToggle: (open) => (open ? '收起透視 ▴' : '透視詳情 ▾'),
    profileCategoryLabel: '職業分類',
    profileFollowersRatioLabel: '跟隨 / 粉絲',
    showInlinePillsTitle: '在時間軸顯示高訊號透視微膠囊',
    showInlinePillsDesc:
      '僅在命中私人備註、曾改名記錄、回覆區 <7 天新號或高仿預警時顯示微膠囊，90%+ 正常推文保持零干擾',
    tabNotes: (count) => `我的備註本 (${count})`,
    tabAnchors: (count) => `真身保護庫 (${count})`,
    bannerNotes:
      '私人備註嚴格保存在本機（及可選瀏覽器同步），絕不上傳伺服器；可隨時匯出為離線規則包分享。',
    bannerAnchors:
      '受全場景高仿雷達保護的真身錨點（含內建名人及自動收錄的已跟隨大 V、白名單與手動釘選帳號）。',
    addNoteBtn: '新增備註',
    exportNotesPackBtn: '匯出備註包',
    includeMemoCheckbox: '同時匯出私人備忘錄文字（預設關閉以保護隱私）',
    pinAnchorBtn: '新增保護真身',
    anchorPinnedPill: '手動釘選',
    anchorBuiltinPill: '內建名人保護',
    anchorAutoPill: '自動收錄',
    anchorDhashPill: '頭像指紋已就緒',
    emptyNotesTitle: '還沒有私人帳號備註',
    emptyNotesDesc: '在 X 推文右上角或懸浮資料卡點擊標籤按鈕，或在此直接新增。',
    emptyAnchorsTitle: '暫無自訂真身錨點',
    emptyAnchorsDesc:
      '瀏覽 X 時會自動收錄已跟隨的大 V 與白名單真身，也可手動新增需要防仿冒的帳號。',
    importSourceLabel: 'X 匯入清單來源',
    importSourceBlocks: 'X 黑名單（已封鎖）',
    importSourceMutes: 'X 靜音清單（已靜音）',
    importMutesPrivacyHint:
      '靜音清單通常包含個人話題偏好，因此預設不勾選回報社群共享。',
    starterGalleryTitle: '官方精選新手包',
    starterGalleryDesc: '一鍵啟用高頻場景離線規則包，安裝後可隨時微調或停用單條詞條',
    starterInstallBtn: '一鍵啟用',
    starterInstalledBtn: '已啟用',
    packAccountTagsCount: (count) => `${count} 個帳號標籤`,
    importAccountTagsCheckbox: (count) =>
      `同時將包內 ${count} 個帳號標籤匯入我的備註本（不覆蓋既有備註）`,
    sectionAccountTags: '帳號評價標籤',
    replaySandboxBtn: '在沙盒中回放',
    replayingBanner: (handle) =>
      `正在用目前即時規則回放來自 @${handle} 的歷史攔截樣本`,
  },
  ja: {
    quickTagBtnAria: (handle) => `@${handle} にタグまたは評価を付ける`,
    quickTagBtnTitle: (handle) => `個人メモ＆コミュニティ評価 (@${handle})`,
    compareRealBtn: (handle) => `本物 @${handle} と比較`,
    blockImpersonatorBtn: 'ブロックして偽物報告',
    replayInSandboxBtn: 'サンドボックス再生',
    hoverCardTitle: 'X-Ray インサイト',
    listedStat: (count) => `リスト登録 ${count}`,
    renamedHistory: (handles) => `旧ID: ${handles}`,
    evidenceLink: '紐付けポストを見る',
    crowdVerdictSummary: (count, breakdown) =>
      `コミュニティ報告: ${count}件（${breakdown}）`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes}人が @${handle} の偽物と報告`,
    openQuickTagBtn: '+ タグ / 評価',
    popoverTitle: (handle) => `@${handle} をタグ付け`,
    privateSectionTitle: '🔒 プライベート・ノート',
    privateSectionHint: '端末内（および任意同期）のみに保存され、外部送信されません',
    customLabelPlaceholder: 'カスタムタグ（最大24文字）',
    memoPlaceholder: '一言メモ（最大160文字・任意）',
    bindTweetToggle: '現在のポストを証拠スナップショットとして保存',
    saveNoteBtn: 'メモを保存',
    removeNoteBtn: 'メモを削除',
    noteSavedToast: (handle) => `@${handle} の個人メモを保存しました`,
    noteRemovedToast: (handle) => `@${handle} の個人メモを削除しました`,
    crowdSectionTitle: '🌐 コミュニティ客観タグ',
    crowdSectionDisabledHint:
      '環境設定で「コミュニティ共有」を有効にすると客観タグを送信できます',
    impersonatedInputLabel: 'なりすまし元の本物アカウント',
    impersonatedInputPlaceholder: '@real_handle または数字UID',
    submitVerdictBtn: '評価を送信',
    verdictSubmittedToast: 'コミュニティ評価を送信しました',
    profileXRayToggle: (open) => (open ? '詳細を閉じる ▴' : 'X-Ray 詳細 ▾'),
    profileCategoryLabel: 'カテゴリ',
    profileFollowersRatioLabel: 'フォロー / フォロワー',
    showInlinePillsTitle: 'タイムラインに高シグナル X-Ray ピルを表示',
    showInlinePillsDesc:
      '個人メモ、ID変更履歴、返信欄の7日未満アカウント、なりすまし警告のみ表示し、通常のポストはクリーンに保ちます',
    tabNotes: (count) => `マイノート (${count})`,
    tabAnchors: (count) => `本物保護リスト (${count})`,
    bannerNotes:
      '個人タグは端末内（およびブラウザ同期）にのみ保存されます。いつでもルールパックとして書き出せます。',
    bannerAnchors:
      'なりすましレーダーで保護される本物アカウント（内蔵著名人・フォロー中・ホワイトリスト・手動ピン留め）。',
    addNoteBtn: 'メモを追加',
    exportNotesPackBtn: 'タグパック書き出し',
    includeMemoCheckbox: '個人メモ本文もパックに含める（プライバシー保護のため既定オフ）',
    pinAnchorBtn: '保護アカウント追加',
    anchorPinnedPill: 'ピン留め',
    anchorBuiltinPill: '内蔵VIP',
    anchorAutoPill: '自動登録',
    anchorDhashPill: 'アイコン指紋済',
    emptyNotesTitle: '個人メモはまだありません',
    emptyNotesDesc: 'X上のポストやホバーカードのタグボタン、またはここから追加できます。',
    emptyAnchorsTitle: 'カスタム保護対象はまだありません',
    emptyAnchorsDesc:
      '閲覧中にフォロー中の著名アカウントやホワイトリストが自動登録されます。手動追加も可能です。',
    importSourceLabel: 'インポート元リスト',
    importSourceBlocks: 'ブロック一覧',
    importSourceMutes: 'ミュート一覧',
    importMutesPrivacyHint:
      'ミュート一覧は個人の好みを含むため、コミュニティ共有は既定でオフになっています。',
    starterGalleryTitle: '公式スターターパック',
    starterGalleryDesc: 'ワンクリックで導入でき、後から個別ルールを自由に調整できます',
    starterInstallBtn: '有効化する',
    starterInstalledBtn: '導入済み',
    packAccountTagsCount: (count) => `アカウントタグ ${count}件`,
    importAccountTagsCheckbox: (count) =>
      `パック内のアカウントタグ ${count}件をマイノートに取り込む（既存メモは上書きしない）`,
    sectionAccountTags: 'アカウント評価タグ',
    replaySandboxBtn: 'サンドボックスで再生',
    replayingBanner: (handle) =>
      `@${handle} のブロック履歴を現在のルールで再現テスト中`,
  },
  ko: {
    quickTagBtnAria: (handle) => `@${handle} 태그 또는 평가`,
    quickTagBtnTitle: (handle) => `개인 노트 및 커뮤니티 평가 (@${handle})`,
    compareRealBtn: (handle) => `실제 @${handle} 비교`,
    blockImpersonatorBtn: '차단 및 사칭 신고',
    replayInSandboxBtn: '샌드박스 재생',
    hoverCardTitle: 'X-Ray 인사이트',
    listedStat: (count) => `리스트 ${count}`,
    renamedHistory: (handles) => `이전 핸들: ${handles}`,
    evidenceLink: '연결된 게시물 보기',
    crowdVerdictSummary: (count, breakdown) =>
      `커뮤니티 신고: ${count}회 (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes}명이 @${handle} 사칭으로 지목`,
    openQuickTagBtn: '+ 태그 / 평가',
    popoverTitle: (handle) => `@${handle} 태그 지정`,
    privateSectionTitle: '🔒 프라이빗 사이버 노트',
    privateSectionHint: '기기와 브라우저 동기화에만 저장되며 서버로 전송되지 않습니다',
    customLabelPlaceholder: '사용자 지정 라벨 (최대 24자)',
    memoPlaceholder: '한 줄 메모 입력 (최대 160자, 선택)',
    bindTweetToggle: '현재 게시물을 근거 스냅샷으로 연결',
    saveNoteBtn: '메모 저장',
    removeNoteBtn: '메모 삭제',
    noteSavedToast: (handle) => `@${handle} 개인 메모가 저장되었습니다`,
    noteRemovedToast: (handle) => `@${handle} 개인 메모가 삭제되었습니다`,
    crowdSectionTitle: '🌐 커뮤니티 객관 평가',
    crowdSectionDisabledHint:
      '환경설정에서 커뮤니티 공유를 켜면 객관 평가 태그를 제출할 수 있습니다',
    impersonatedInputLabel: '사칭 대상 실제 계정',
    impersonatedInputPlaceholder: '@real_handle 또는 숫자 UID',
    submitVerdictBtn: '평가 제출',
    verdictSubmittedToast: '커뮤니티 평가가 제출되었습니다',
    profileXRayToggle: (open) => (open ? 'X-Ray 접기 ▴' : 'X-Ray 상세 ▾'),
    profileCategoryLabel: '전문 분야',
    profileFollowersRatioLabel: '팔로잉 / 팔로워',
    showInlinePillsTitle: '피드에 고신호 X-Ray 마이크로 배지 표시',
    showInlinePillsDesc:
      '개인 메모, 핸들 변경 이력, 답글창 7일 미만 신규 계정, 사칭 경고에만 표시하여 일반 피드를 깔끔하게 유지합니다',
    tabNotes: (count) => `내 노트북 (${count})`,
    tabAnchors: (count) => `실제 계정 보호함 (${count})`,
    bannerNotes:
      '개인 메모는 기기(및 선택적 브라우저 동기화)에만 보관되며 오프라인 팩으로 내보낼 수 있습니다.',
    bannerAnchors:
      '전체 화면 사칭 레이더가 보호하는 실제 계정 목록입니다(기본 VIP + 팔로잉/화이트리스트/고정 계정).',
    addNoteBtn: '메모 추가',
    exportNotesPackBtn: '태그 팩 내보내기',
    includeMemoCheckbox: '내보낼 팩에 개인 메모 텍스트 포함 (개인정보 보호를 위해 기본 해제)',
    pinAnchorBtn: '보호 계정 추가',
    anchorPinnedPill: '수동 고정',
    anchorBuiltinPill: '기본 VIP',
    anchorAutoPill: '자동 색인',
    anchorDhashPill: '아바타 해시 준비됨',
    emptyNotesTitle: '저장된 개인 메모가 없습니다',
    emptyNotesDesc: 'X 게시물이나 프로필 카드의 태그 버튼을 눌러 메모를 남겨보세요.',
    emptyAnchorsTitle: '등록된 사용자 보호 계정이 없습니다',
    emptyAnchorsDesc:
      'X 탐색 중 팔로잉 및 화이트리스트 계정이 자동 보호되며 직접 추가할 수도 있습니다.',
    importSourceLabel: '가져올 X 목록 종류',
    importSourceBlocks: '차단한 계정 목록',
    importSourceMutes: '뮤트한 계정 목록',
    importMutesPrivacyHint:
      '뮤트 목록은 개인 취향인 경우가 많아 커뮤니티 공유가 기본 해제됩니다.',
    starterGalleryTitle: '공식 추천 스타터 팩',
    starterGalleryDesc: '원클릭으로 설치하고 언제든 개별 항목을 켜거나 끌 수 있습니다',
    starterInstallBtn: '원클릭 설치',
    starterInstalledBtn: '설치됨',
    packAccountTagsCount: (count) => `계정 태그 ${count}개`,
    importAccountTagsCheckbox: (count) =>
      `팩에 포함된 계정 태그 ${count}개를 내 노트북에도 가져오기 (기존 메모 유지)`,
    sectionAccountTags: '계정 평가 태그',
    replaySandboxBtn: '샌드박스에서 재생',
    replayingBanner: (handle) =>
      `@${handle} 차단 기록을 현재 실시간 규칙으로 재검증 중`,
  },
  es: {
    quickTagBtnAria: (handle) => `Etiquetar o valorar a @${handle}`,
    quickTagBtnTitle: (handle) => `Notas privadas y veredicto (@${handle})`,
    compareRealBtn: (handle) => `Comparar @${handle}`,
    blockImpersonatorBtn: 'Bloquear y marcar clon',
    replayInSandboxBtn: 'Probar en Sandbox',
    hoverCardTitle: 'Radar X-Ray',
    listedStat: (count) => `En ${count} listas`,
    renamedHistory: (handles) => `Antes: ${handles}`,
    evidenceLink: 'Ver post vinculado',
    crowdVerdictSummary: (count, breakdown) =>
      `Comunidad: ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} usuarios marcaron clon de @${handle}`,
    openQuickTagBtn: '+ Etiquetar',
    popoverTitle: (handle) => `Etiquetar @${handle}`,
    privateSectionTitle: '🔒 Cuaderno Privado',
    privateSectionHint: 'Solo local y sincronización del navegador — nunca se sube',
    customLabelPlaceholder: 'Etiqueta corta (máx. 24 caracteres)',
    memoPlaceholder: 'Nota breve opcional (máx. 160 caracteres)',
    bindTweetToggle: 'Vincular este post como evidencia',
    saveNoteBtn: 'Guardar nota',
    removeNoteBtn: 'Borrar nota',
    noteSavedToast: (handle) => `Nota privada guardada para @${handle}`,
    noteRemovedToast: (handle) => `Nota privada eliminada para @${handle}`,
    crowdSectionTitle: '🌐 Veredicto Objetivo Comunitario',
    crowdSectionDisabledHint:
      'Activa Compartir con la comunidad en Preferencias para enviar veredictos',
    impersonatedInputLabel: 'Cuenta real suplantada',
    impersonatedInputPlaceholder: '@handle_real o UID numérico',
    submitVerdictBtn: 'Enviar veredicto',
    verdictSubmittedToast: 'Veredicto comunitario enviado',
    profileXRayToggle: (open) => (open ? 'Ocultar X-Ray ▴' : 'Detalles X-Ray ▾'),
    profileCategoryLabel: 'Categoría',
    profileFollowersRatioLabel: 'Siguiendo / Seguidores',
    showInlinePillsTitle: 'Mostrar micro-píldoras X-Ray de alta señal en el feed',
    showInlinePillsDesc:
      'Solo muestra píldoras en notas privadas, cambios de @handle, cuentas <7d en respuestas o alertas de clon',
    tabNotes: (count) => `Mi Cuaderno (${count})`,
    tabAnchors: (count) => `Cuentas Protegidas (${count})`,
    bannerNotes:
      'Tus notas privadas nunca salen de tu dispositivo (y sincronización opcional). Puedes exportarlas en un paquete offline.',
    bannerAnchors:
      'Cuentas reales protegidas contra clones de @handle, nombre o avatar en todo X.',
    addNoteBtn: 'Añadir nota',
    exportNotesPackBtn: 'Exportar paquete',
    includeMemoCheckbox: 'Incluir texto de notas personales (desactivado por privacidad)',
    pinAnchorBtn: 'Proteger cuenta',
    anchorPinnedPill: 'Fijada',
    anchorBuiltinPill: 'VIP integrado',
    anchorAutoPill: 'Auto-indexada',
    anchorDhashPill: 'Hash de avatar listo',
    emptyNotesTitle: 'Aún no hay notas privadas',
    emptyNotesDesc: 'Haz clic en el icono de etiqueta en X o añade una nota aquí.',
    emptyAnchorsTitle: 'Sin cuentas fijadas manualmente',
    emptyAnchorsDesc:
      'Las cuentas verificadas, seguidas y en lista blanca se protegen automáticamente al navegar.',
    importSourceLabel: 'Origen de lista en X',
    importSourceBlocks: 'Cuentas bloqueadas',
    importSourceMutes: 'Cuentas silenciadas',
    importMutesPrivacyHint:
      'Las cuentas silenciadas suelen ser preferencias personales; compartir con la comunidad está desmarcado por defecto.',
    starterGalleryTitle: 'Paquetes Oficiales Iniciales',
    starterGalleryDesc: 'Actívalos en un clic y ajusta cualquier elemento cuando quieras',
    starterInstallBtn: 'Activar paquete',
    starterInstalledBtn: 'Instalado',
    packAccountTagsCount: (count) => `${count} etiquetas de cuenta`,
    importAccountTagsCheckbox: (count) =>
      `Importar también ${count} etiquetas a Mi Cuaderno (sin sobrescribir)`,
    sectionAccountTags: 'Etiquetas de cuentas',
    replaySandboxBtn: 'Reproducir en Sandbox',
    replayingBanner: (handle) =>
      `Reproduciendo post interceptado de @${handle} con tus reglas actuales`,
  },
  pt: {
    quickTagBtnAria: (handle) => `Marcar ou avaliar @${handle}`,
    quickTagBtnTitle: (handle) => `Notas privadas e veredito (@${handle})`,
    compareRealBtn: (handle) => `Comparar @${handle}`,
    blockImpersonatorBtn: 'Bloquear e denunciar clone',
    replayInSandboxBtn: 'Testar no Sandbox',
    hoverCardTitle: 'Visão X-Ray',
    listedStat: (count) => `Em ${count} listas`,
    renamedHistory: (handles) => `Antes: ${handles}`,
    evidenceLink: 'Ver post vinculado',
    crowdVerdictSummary: (count, breakdown) =>
      `Comunidade: ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} usuários marcaram como clone de @${handle}`,
    openQuickTagBtn: '+ Tag / Avaliar',
    popoverTitle: (handle) => `Marcar @${handle}`,
    privateSectionTitle: '🔒 Caderno Privado',
    privateSectionHint: 'Apenas local e sincronização do navegador — nunca enviado',
    customLabelPlaceholder: 'Rótulo curto (máx. 24 caracteres)',
    memoPlaceholder: 'Nota curta opcional (máx. 160 caracteres)',
    bindTweetToggle: 'Vincular post atual como evidência',
    saveNoteBtn: 'Salvar nota',
    removeNoteBtn: 'Remover nota',
    noteSavedToast: (handle) => `Nota privada salva para @${handle}`,
    noteRemovedToast: (handle) => `Nota privada removida para @${handle}`,
    crowdSectionTitle: '🌐 Veredito Objetivo da Comunidade',
    crowdSectionDisabledHint:
      'Ative o Compartilhamento Comunitário nas Preferências para enviar vereditos',
    impersonatedInputLabel: 'Conta real imitada',
    impersonatedInputPlaceholder: '@handle_real ou UID numérico',
    submitVerdictBtn: 'Enviar veredito',
    verdictSubmittedToast: 'Veredito comunitário enviado',
    profileXRayToggle: (open) => (open ? 'Ocultar X-Ray ▴' : 'Detalhes X-Ray ▾'),
    profileCategoryLabel: 'Categoria',
    profileFollowersRatioLabel: 'Seguindo / Seguidores',
    showInlinePillsTitle: 'Mostrar micro-pílulas X-Ray de alto sinal no feed',
    showInlinePillsDesc:
      'Exibe pílulas apenas em notas privadas, trocas de @handle, contas <7d em respostas ou alertas de clone',
    tabNotes: (count) => `Meu Caderno (${count})`,
    tabAnchors: (count) => `Contas Protegidas (${count})`,
    bannerNotes:
      'Suas notas privadas ficam apenas no dispositivo (e sincronização opcional) e podem ser exportadas em pacotes offline.',
    bannerAnchors:
      'Contas reais protegidas contra clones de @handle, nome e avatar em todo o X.',
    addNoteBtn: 'Adicionar nota',
    exportNotesPackBtn: 'Exportar pacote',
    includeMemoCheckbox: 'Incluir texto de notas pessoais (desativado por padrão)',
    pinAnchorBtn: 'Proteger conta',
    anchorPinnedPill: 'Fixada',
    anchorBuiltinPill: 'VIP integrado',
    anchorAutoPill: 'Auto-indexada',
    anchorDhashPill: 'Hash de avatar pronto',
    emptyNotesTitle: 'Nenhuma nota privada ainda',
    emptyNotesDesc: 'Clique no ícone de etiqueta no X ou adicione uma nota aqui.',
    emptyAnchorsTitle: 'Nenhuma conta fixada manualmente',
    emptyAnchorsDesc:
      'Contas seguidas e na lista branca são indexadas automaticamente durante a navegação.',
    importSourceLabel: 'Origem da lista no X',
    importSourceBlocks: 'Contas bloqueadas',
    importSourceMutes: 'Contas silenciadas',
    importMutesPrivacyHint:
      'Contas silenciadas geralmente refletem preferências pessoais; o compartilhamento vem desmarcado por padrão.',
    starterGalleryTitle: 'Pacotes Oficiais Iniciais',
    starterGalleryDesc: 'Ative com um clique e personalize qualquer item quando quiser',
    starterInstallBtn: 'Ativar pacote',
    starterInstalledBtn: 'Instalado',
    packAccountTagsCount: (count) => `${count} tags de conta`,
    importAccountTagsCheckbox: (count) =>
      `Importar também ${count} tags para Meu Caderno (sem sobrescrever)`,
    sectionAccountTags: 'Tags de contas',
    replaySandboxBtn: 'Reproduzir no Sandbox',
    replayingBanner: (handle) =>
      `Testando post interceptado de @${handle} com suas regras atuais`,
  },
  fr: {
    quickTagBtnAria: (handle) => `Étiqueter ou évaluer @${handle}`,
    quickTagBtnTitle: (handle) => `Carnet privé et verdict (@${handle})`,
    compareRealBtn: (handle) => `Comparer @${handle}`,
    blockImpersonatorBtn: 'Bloquer et signaler clone',
    replayInSandboxBtn: 'Rejouer au Sandbox',
    hoverCardTitle: 'Aperçu X-Ray',
    listedStat: (count) => `Listé ${count}`,
    renamedHistory: (handles) => `Ancien : ${handles}`,
    evidenceLink: 'Voir le post lié',
    crowdVerdictSummary: (count, breakdown) =>
      `Communauté : ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} signalements de faux @${handle}`,
    openQuickTagBtn: '+ Tag / Verdict',
    popoverTitle: (handle) => `Étiqueter @${handle}`,
    privateSectionTitle: '🔒 Carnet Privé',
    privateSectionHint: 'Stocké localement (et synchro navigateur) — jamais envoyé',
    customLabelPlaceholder: 'Étiquette courte (max 24 caract.)',
    memoPlaceholder: 'Mémo facultatif sur 1 ligne (max 160 caract.)',
    bindTweetToggle: 'Lier ce post comme preuve',
    saveNoteBtn: 'Enregistrer',
    removeNoteBtn: 'Supprimer',
    noteSavedToast: (handle) => `Note privée enregistrée pour @${handle}`,
    noteRemovedToast: (handle) => `Note privée supprimée pour @${handle}`,
    crowdSectionTitle: '🌐 Verdict Objectif Communautaire',
    crowdSectionDisabledHint:
      'Activez le partage communautaire dans les Préférences pour envoyer un verdict',
    impersonatedInputLabel: 'Compte réel usurpé',
    impersonatedInputPlaceholder: '@vrai_handle ou UID numérique',
    submitVerdictBtn: 'Envoyer le verdict',
    verdictSubmittedToast: 'Verdict communautaire envoyé',
    profileXRayToggle: (open) => (open ? 'Masquer X-Ray ▴' : 'Détails X-Ray ▾'),
    profileCategoryLabel: 'Catégorie',
    profileFollowersRatioLabel: 'Abonnements / Abonnés',
    showInlinePillsTitle: 'Afficher les micro-badges X-Ray à fort signal',
    showInlinePillsDesc:
      'Affiche uniquement sur notes privées, changements de @handle, comptes <7j en réponse ou alertes de clone',
    tabNotes: (count) => `Mon Carnet (${count})`,
    tabAnchors: (count) => `Comptes Protégés (${count})`,
    bannerNotes:
      'Vos notes privées restent sur votre appareil (et synchro navigateur) et peuvent être exportées en pack hors ligne.',
    bannerAnchors:
      'Comptes réels protégés contre les clones de @handle, nom et avatar sur tout X.',
    addNoteBtn: 'Ajouter une note',
    exportNotesPackBtn: 'Exporter en pack',
    includeMemoCheckbox: 'Inclure les mémos personnels (désactivé par défaut)',
    pinAnchorBtn: 'Protéger un compte',
    anchorPinnedPill: 'Épinglé',
    anchorBuiltinPill: 'VIP intégré',
    anchorAutoPill: 'Auto-indexé',
    anchorDhashPill: 'Hash avatar prêt',
    emptyNotesTitle: 'Aucune note privée',
    emptyNotesDesc: 'Cliquez sur l’icône d’étiquette sur X ou ajoutez une note ici.',
    emptyAnchorsTitle: 'Aucun compte épinglé manuellement',
    emptyAnchorsDesc:
      'Les comptes suivis et en liste blanche sont protégés automatiquement pendant la navigation.',
    importSourceLabel: 'Source de la liste X',
    importSourceBlocks: 'Comptes bloqués',
    importSourceMutes: 'Comptes masqués',
    importMutesPrivacyHint:
      'Les comptes masqués reflètent souvent des préférences personnelles ; le partage communautaire est décoché par défaut.',
    starterGalleryTitle: 'Packs Officiels Recommandés',
    starterGalleryDesc: 'Activation en un clic, chaque règle reste modifiable à tout moment',
    starterInstallBtn: 'Activer le pack',
    starterInstalledBtn: 'Installé',
    packAccountTagsCount: (count) => `${count} tags de comptes`,
    importAccountTagsCheckbox: (count) =>
      `Importer aussi ${count} tags dans Mon Carnet (sans écraser)`,
    sectionAccountTags: 'Tags de comptes',
    replaySandboxBtn: 'Rejouer dans le Sandbox',
    replayingBanner: (handle) =>
      `Simulation du post intercepté de @${handle} avec vos règles actuelles`,
  },
  de: {
    quickTagBtnAria: (handle) => `@${handle} markieren oder bewerten`,
    quickTagBtnTitle: (handle) => `Privates Notizbuch & Urteil (@${handle})`,
    compareRealBtn: (handle) => `Original @${handle} prüfen`,
    blockImpersonatorBtn: 'Blockieren & Klon melden',
    replayInSandboxBtn: 'Im Sandbox testen',
    hoverCardTitle: 'X-Ray Einblick',
    listedStat: (count) => `In ${count} Listen`,
    renamedHistory: (handles) => `Zuvor: ${handles}`,
    evidenceLink: 'Verknüpften Post öffnen',
    crowdVerdictSummary: (count, breakdown) =>
      `Community: ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} Nutzer meldeten Klon von @${handle}`,
    openQuickTagBtn: '+ Tag / Bewertung',
    popoverTitle: (handle) => `@${handle} markieren`,
    privateSectionTitle: '🔒 Privates Cyber-Notizbuch',
    privateSectionHint: 'Nur lokal & Browser-Sync — wird niemals hochgeladen',
    customLabelPlaceholder: 'Kurzes Tag-Label (max. 24 Zeichen)',
    memoPlaceholder: 'Optionale Kurznotiz (max. 160 Zeichen)',
    bindTweetToggle: 'Aktuellen Post als Beleg speichern',
    saveNoteBtn: 'Notiz speichern',
    removeNoteBtn: 'Notiz löschen',
    noteSavedToast: (handle) => `Private Notiz für @${handle} gespeichert`,
    noteRemovedToast: (handle) => `Private Notiz für @${handle} entfernt`,
    crowdSectionTitle: '🌐 Objektives Community-Urteil',
    crowdSectionDisabledHint:
      'Aktiviere Community-Teilen in den Einstellungen, um Urteile zu senden',
    impersonatedInputLabel: 'Nachgeahmtes Originalkonto',
    impersonatedInputPlaceholder: '@echtes_handle oder numerische UID',
    submitVerdictBtn: 'Urteil senden',
    verdictSubmittedToast: 'Community-Urteil gesendet',
    profileXRayToggle: (open) => (open ? 'X-Ray ausblenden ▴' : 'X-Ray Details ▾'),
    profileCategoryLabel: 'Kategorie',
    profileFollowersRatioLabel: 'Folgt / Follower',
    showInlinePillsTitle: 'X-Ray-Mikro-Badges mit hohem Signal im Feed zeigen',
    showInlinePillsDesc:
      'Zeigt Badges nur bei privaten Notizen, @Handle-Wechseln, <7T-Antwortkonten oder Klon-Warnungen',
    tabNotes: (count) => `Notizbuch (${count})`,
    tabAnchors: (count) => `Original-Schutz (${count})`,
    bannerNotes:
      'Private Notizen bleiben ausschließlich lokal (und optional im Browser-Sync) und lassen sich als Offline-Paket exportieren.',
    bannerAnchors:
      'Geschützte Originalkonten gegen @Handle-, Namens- und Avatar-Klone auf ganz X.',
    addNoteBtn: 'Notiz hinzufügen',
    exportNotesPackBtn: 'Tag-Paket exportieren',
    includeMemoCheckbox: 'Persönliche Notiztexte mitexportieren (standardmäßig aus)',
    pinAnchorBtn: 'Originalkonto schützen',
    anchorPinnedPill: 'Angepinnt',
    anchorBuiltinPill: 'Integrierter VIP',
    anchorAutoPill: 'Auto-indexiert',
    anchorDhashPill: 'Avatar-Hash bereit',
    emptyNotesTitle: 'Noch keine privaten Notizen',
    emptyNotesDesc: 'Klicke auf X auf das Tag-Symbol oder füge hier eine Notiz hinzu.',
    emptyAnchorsTitle: 'Noch keine manuell geschützten Konten',
    emptyAnchorsDesc:
      'Gefolgte Konten und Whitelist-Einträge werden beim Browsen automatisch geschützt.',
    importSourceLabel: 'X-Listenquelle',
    importSourceBlocks: 'Blockierte Konten',
    importSourceMutes: 'Stummgeschaltete Konten',
    importMutesPrivacyHint:
      'Stummschaltungen spiegeln oft persönliche Interessen wider; Community-Teilen ist standardmäßig deaktiviert.',
    starterGalleryTitle: 'Offizielle Starter-Pakete',
    starterGalleryDesc: 'Mit einem Klick aktivieren und jederzeit einzeln anpassen',
    starterInstallBtn: 'Paket aktivieren',
    starterInstalledBtn: 'Aktiviert',
    packAccountTagsCount: (count) => `${count} Konto-Tags`,
    importAccountTagsCheckbox: (count) =>
      `Auch ${count} Konto-Tags ins Notizbuch übernehmen (ohne Überschreiben)`,
    sectionAccountTags: 'Konto-Tags',
    replaySandboxBtn: 'Im Sandbox abspielen',
    replayingBanner: (handle) =>
      `Gefilterter Post von @${handle} wird mit aktuellen Regeln geprüft`,
  },
  ru: {
    quickTagBtnAria: (handle) => `Добавить тег или оценку @${handle}`,
    quickTagBtnTitle: (handle) => `Личная заметка и вердикт (@${handle})`,
    compareRealBtn: (handle) => `Сравнить с @${handle}`,
    blockImpersonatorBtn: 'В бан + пометить клон',
    replayInSandboxBtn: 'Проверить в песочнице',
    hoverCardTitle: 'X-Ray разведка',
    listedStat: (count) => `В списках: ${count}`,
    renamedHistory: (handles) => `Ранее: ${handles}`,
    evidenceLink: 'Открыть привязанный пост',
    crowdVerdictSummary: (count, breakdown) =>
      `Сообщество: ${count} (${breakdown})`,
    crowdImpersonationAlert: (handle, votes) =>
      `${votes} чел. отметили как фейк @${handle}`,
    openQuickTagBtn: '+ Тег / Оценка',
    popoverTitle: (handle) => `Метка для @${handle}`,
    privateSectionTitle: '🔒 Личный кибер-блокнот',
    privateSectionHint: 'Только локально и в синхронизации браузера — не отправляется на сервер',
    customLabelPlaceholder: 'Короткий тег (до 24 симв.)',
    memoPlaceholder: 'Необязательная заметка (до 160 симв.)',
    bindTweetToggle: 'Привязать текущий пост как пруф',
    saveNoteBtn: 'Сохранить',
    removeNoteBtn: 'Удалить',
    noteSavedToast: (handle) => `Личная заметка для @${handle} сохранена`,
    noteRemovedToast: (handle) => `Личная заметка для @${handle} удалена`,
    crowdSectionTitle: '🌐 Объективный вердикт сообщества',
    crowdSectionDisabledHint:
      'Включите «Обмен с сообществом» в настройках для отправки оценок',
    impersonatedInputLabel: 'Настоящий аккаунт (оригинал)',
    impersonatedInputPlaceholder: '@real_handle или числовой UID',
    submitVerdictBtn: 'Отправить оценку',
    verdictSubmittedToast: 'Оценка сообщества отправлена',
    profileXRayToggle: (open) => (open ? 'Скрыть X-Ray ▴' : 'Детали X-Ray ▾'),
    profileCategoryLabel: 'Категория',
    profileFollowersRatioLabel: 'Подписки / Подписчики',
    showInlinePillsTitle: 'Показывать важные X-Ray микро-бейджи в ленте',
    showInlinePillsDesc:
      'Показывает бейджи только для личных заметок, смены @handle, аккаунтов <7д в ответах и предупреждений о клонах',
    tabNotes: (count) => `Мой блокнот (${count})`,
    tabAnchors: (count) => `Защита оригиналов (${count})`,
    bannerNotes:
      'Личные заметки хранятся только у вас (и в синхронизации браузера); их можно экспортировать в офлайн-пакет.',
    bannerAnchors:
      'Оригинальные аккаунты под защитой радара клонов (@handle, имя и аватар) во всех разделах X.',
    addNoteBtn: 'Добавить заметку',
    exportNotesPackBtn: 'Экспорт пакета тегов',
    includeMemoCheckbox: 'Включить личные текстовые заметки (по умолчанию выключено)',
    pinAnchorBtn: 'Защитить аккаунт',
    anchorPinnedPill: 'Закреплён',
    anchorBuiltinPill: 'Встроенный VIP',
    anchorAutoPill: 'Авто-индекс',
    anchorDhashPill: 'Хеш аватара готов',
    emptyNotesTitle: 'Личных заметок пока нет',
    emptyNotesDesc: 'Нажмите значок метки на посте или карточке профиля в X либо добавьте здесь.',
    emptyAnchorsTitle: 'Нет закреплённых вручную оригиналов',
    emptyAnchorsDesc:
      'Подписки и белый список индексируются автоматически во время просмотра X.',
    importSourceLabel: 'Источник списка X',
    importSourceBlocks: 'Чёрный список (блокировки)',
    importSourceMutes: 'Игнор-лист (замьюченные)',
    importMutesPrivacyHint:
      'Игнор-лист часто отражает личные предпочтения, поэтому отправка в сообщество по умолчанию снята.',
    starterGalleryTitle: 'Официальные стартовые пакеты',
    starterGalleryDesc: 'Включаются в один клик; любое правило можно настроить отдельно',
    starterInstallBtn: 'Включить пакет',
    starterInstalledBtn: 'Установлен',
    packAccountTagsCount: (count) => `Тегов аккаунтов: ${count}`,
    importAccountTagsCheckbox: (count) =>
      `Также импортировать ${count} тегов в Мой блокнот (без перезаписи)`,
    sectionAccountTags: 'Теги аккаунтов',
    replaySandboxBtn: 'Проверить в песочнице',
    replayingBanner: (handle) =>
      `Проверка перехваченного поста от @${handle} по текущим правилам`,
  },
};

export function getXRayUiMessages(
  setting: UILocaleSetting = getActiveLocaleSetting()
): XRayUiMessages {
  const locale = resolveLocale(setting);
  return XRAY_UI_LOCALES[locale] ?? XRAY_UI_LOCALES.en;
}

import {
  resolveLocale,
  type LeftNavItemId,
  type SupportedLocale,
  type UILocaleSetting,
} from '@keepxclean/shared';
import { getActiveLocaleSetting } from './state';

export interface PostXRayUiMessages {
  popoverTitle: string;
  publishedAgo: (ageText: string) => string;
  metricVelocity: string;
  metricReach: string;
  metricBookmarkRatio: string;
  metricEngagementRate: string;
  unwoundLinksTitle: string;
  directCleanLink: string;
  affiliateParamTag: (hint: string) => string;
  actionMarkGem: string;
  actionPinTopSignal: string;
  actionPinnedTopSignal: string;
  actionMute24h: string;
  actionBlockDomain: (domain: string) => string;
  pinnedSignalToast: string;
  muted24hToast: (handle: string) => string;
  blockedDomainToast: (domain: string) => string;
  dietLabel: (
    n: number,
    orig: number,
    rt: number,
    reply: number,
    link: number
  ) => string;
  deepCheckBtn: string;
  deepCheckingBtn: string;
  basedInLabel: (loc: string) => string;
  createdInLabel: (loc: string) => string;
  officialRenamesLabel: (count: number, last?: string) => string;
  verifiedSinceLabel: (date: string) => string;
  dormantTakeoverAlert: string;
  tabControls: string;
  tabTopSignals: (count: number) => string;
  filterAll: string;
  filterBreakout: string;
  filterGems: string;
  filterLowReply: string;
  filterPinned: string;
  emptyTopSignalsTitle: string;
  emptyTopSignalsDesc: string;
  pinBtn: string;
  unpinBtn: string;
  clearUnpinnedBtn: string;
  localPrivacyNote: string;
  postXRaySectionTitle: string;
  postXRaySectionDesc: string;
  telemetryModeLabel: string;
  telemetryModeAlwaysMain: string;
  telemetryModeSignalsOnly: string;
  telemetryModeOff: string;
  enablePositiveTitle: string;
  enablePositiveDesc: string;
  sensitivityLabel: string;
  sensitivityStrict: string;
  sensitivityBalanced: string;
  sensitivityBroad: string;
  enableForensicTitle: string;
  enableForensicDesc: string;
  captureTopSignalsTitle: string;
  captureTopSignalsDesc: string;
  sniperReplyTitle: string;
  sniperReplyDesc: string;
  sniperMaxLatencyLabel: string;
  sniperMaxLatencyUnit: string;
  crossThreadDupTitle: string;
  crossThreadDupDesc: string;
  feedCleanerDiscoverMoreTitle: string;
  feedCleanerDiscoverMoreDesc: string;
  feedCleanerWhoToFollowTitle: string;
  feedCleanerWhoToFollowDesc: string;
  feedCleanerCommunitiesTitle: string;
  feedCleanerCommunitiesDesc: string;
  feedCleanerUpsellsTitle: string;
  feedCleanerUpsellsDesc: string;
  uiCleanSectionTitle: string;
  uiCleanSectionDesc: string;
  hideTrendsTitle: string;
  hideTrendsDesc: string;
  hideWhoToFollowSidebarTitle: string;
  hideWhoToFollowSidebarDesc: string;
  hideFloatingGrokTitle: string;
  hideFloatingGrokDesc: string;
  communityNoteTitle: string;
  aiSlopReplyTitle: string;
  aiSlopReplyDesc: string;
  hideLeftNavBloatTitle: string;
  hideLeftNavBloatDesc: string;
  defaultFollowingTabTitle: string;
  defaultFollowingTabDesc: string;
  hideRepostsInFollowingTitle: string;
  hideRepostsInFollowingDesc: string;
  hideSidebarPremiumTitle: string;
  hideSidebarPremiumDesc: string;
  leftNavGroupTitle: string;
  leftNavGroupDesc: string;
  leftNavGroupBadge: (hidden: number, total: number) => string;
  leftNavGroupResetBtn: string;
  leftNavItemTitles: Record<LeftNavItemId, string>;
  leftNavItemDescs: Record<LeftNavItemId, string>;
  exportDigestCopyBtn: string;
  exportDigestDownloadBtn: string;
  exportDigestCopiedToast: (count: number) => string;
  exportDigestDownloadedToast: (count: number) => string;
  showSidebarNavTitle: string;
  showSidebarNavDesc: string;
}

export const POST_XRAY_UI_LOCALES: Record<SupportedLocale, PostXRayUiMessages> =
  {
    en: {
      popoverTitle: 'Post X-Ray Diagnostics',
      publishedAgo: (t) => `Published ${t} ago`,
      metricVelocity: 'Velocity',
      metricReach: 'Views / Followers',
      metricBookmarkRatio: 'Saves / Likes',
      metricEngagementRate: 'Engagement Rate',
      unwoundLinksTitle: 'True Destination URLs',
      directCleanLink: 'Direct link (no referral parameters)',
      affiliateParamTag: (h) => `Referral: ${h}`,
      actionMarkGem: '💎 Tag Gem Author',
      actionPinTopSignal: '📌 Pin to Top Signal',
      actionPinnedTopSignal: '📌 Pinned',
      actionMute24h: '🔇 Mute 24h',
      actionBlockDomain: (d) => `🚫 Block ${d}`,
      pinnedSignalToast: 'Pinned post to Top Signal Radar',
      muted24hToast: (h) => `Muted @${h} for 24h`,
      blockedDomainToast: (d) => `Blocked domain ${d}`,
      dietLabel: (n, o, rt, r, l) =>
        `Last ${n}: Orig ${o}% · RT ${rt}% · Reply ${r}% ｜ Links ${l}%`,
      deepCheckBtn: '🔍 Deep Check',
      deepCheckingBtn: 'Checking…',
      basedInLabel: (l) => `Based in: ${l}`,
      createdInLabel: (l) => `Registered: ${l}`,
      officialRenamesLabel: (c, last) =>
        `Official renames: ${c}${last ? ` (last ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue since: ${d}`,
      dormantTakeoverAlert:
        '⚠️ Veteran account + recent Blue/renames (suspect bought account)',
      tabControls: '🛡️ Controls',
      tabTopSignals: (c) => `🚀 Top Signal (${c})`,
      filterAll: 'All',
      filterBreakout: '🚀 Rising Hit',
      filterGems: '💎 High-Save',
      filterLowReply: '🎯 Low-Reply',
      filterPinned: '📌 Pinned',
      emptyTopSignalsTitle: 'No high-signal posts captured yet',
      emptyTopSignalsDesc:
        'Rising hits, high-save gems, and high-traffic low-reply posts you scroll past are saved locally here for 48h (never uploaded or synced).',
      pinBtn: 'Pin',
      unpinBtn: 'Pinned',
      clearUnpinnedBtn: 'Clear unpinned',
      localPrivacyNote: '100% device-local · 48h auto-prune (pinned kept)',
      postXRaySectionTitle: 'Post X-Ray & Sub-Header Velocity Strip',
      postXRaySectionDesc:
        'Surfaces compact pills below author names only when high-value or transparency signals hit (click to open full velocity & link X-Ray), or switch to always-on for main posts.',
      telemetryModeLabel: 'Sub-header strip display',
      telemetryModeAlwaysMain: 'Always on main posts',
      telemetryModeSignalsOnly: 'Only when signals hit (Recommended)',
      telemetryModeOff: 'Off',
      enablePositiveTitle:
        'Highlight Rising Hits, High-Save Gems & Low-Reply Posts',
      enablePositiveDesc:
        'Lights up mint pills on <90m fast-rising posts, high save-to-like gems, and uncrowded high-traffic posts',
      sensitivityLabel: 'Discovery sensitivity',
      sensitivityStrict: 'Curated (Top ~4%)',
      sensitivityBalanced: 'Balanced',
      sensitivityBroad: 'Broad',
      enableForensicTitle: 'Show Transparency & Anti-Manipulation Tags',
      enableForensicDesc:
        'Discloses affiliate referral links, restricted replies, old-post quotes, rage-bait, and skewed like ratios',
      captureTopSignalsTitle: 'Auto-save gems to local Top Signal Radar',
      captureTopSignalsDesc:
        'Retains up to 100 breakout/gem posts on this device for 48h so refreshed feeds never lose great posts',
      sniperReplyTitle: 'Block ultra-fast bot sniper replies',
      sniperReplyDesc:
        'Intercepts non-followed replies posted impossibly fast after the original post (Snowflake delta)',
      sniperMaxLatencyLabel: 'Max bot reply latency',
      sniperMaxLatencyUnit: 'sec',
      crossThreadDupTitle: 'Block cross-thread copypasta replies',
      crossThreadDupDesc:
        'Intercepts identical spam replies pasted across different conversation threads in the same session',
      feedCleanerDiscoverMoreTitle: 'Strip "Discover more" at bottom of threads',
      feedCleanerDiscoverMoreDesc:
        'Removes algorithmic unrelated posts injected below reply sections',
      feedCleanerWhoToFollowTitle: 'Strip inline "Who to follow" carousels',
      feedCleanerWhoToFollowDesc:
        'Removes account recommendation modules injected between timeline posts',
      feedCleanerCommunitiesTitle: 'Strip "Communities to join" modules',
      feedCleanerCommunitiesDesc:
        'Removes suggested community cards injected into feeds',
      feedCleanerUpsellsTitle: 'Strip Premium & Verified Orgs upsell prompts',
      feedCleanerUpsellsDesc:
        'Removes subscription promo banners and inline upsell cards in streams',
      uiCleanSectionTitle: 'X Sidebar & Floating Chrome Declutter',
      uiCleanSectionDesc:
        'Optional page layout toggles to hide outer distractions on X (all off by default).',
      hideTrendsTitle: 'Hide right-sidebar Trends ("What’s happening")',
      hideTrendsDesc: 'Hides trending topics and news modules in the right column',
      hideWhoToFollowSidebarTitle: 'Hide right-sidebar "Who to follow"',
      hideWhoToFollowSidebarDesc: 'Hides account suggestion cards in the right column',
      hideFloatingGrokTitle: 'Hide floating Grok drawer button',
      hideFloatingGrokDesc: 'Hides the fixed bottom-right Grok chat overlay button',
      communityNoteTitle: 'Community Note',
      aiSlopReplyTitle: 'Filter templated AI-slop replies',
      aiSlopReplyDesc:
        'Catches low-follower Blue/fast replies using formulaic LLM openers + bullet/cliché templates (exempts followed, OP, institutional & high-like replies)',
      hideLeftNavBloatTitle: 'Hide left sidebar Grok / Premium promos',
      hideLeftNavBloatDesc:
        'Hides Grok, Premium, Verified Orgs, and Jobs upsell links in the left navigation rail',
      defaultFollowingTabTitle: 'Default Home feed to Following tab',
      defaultFollowingTabDesc:
        'Automatically switches /home to the Following tab once on initial load (never overrides manual clicks back to For You)',
      hideRepostsInFollowingTitle: 'Hide pure reposts in Following & Lists',
      hideRepostsInFollowingDesc:
        'Strips plain reposts (RTs) in Following and Lists feeds while keeping original posts and Quote Tweets',
      hideSidebarPremiumTitle: 'Hide right-sidebar "Subscribe to Premium" card',
      hideSidebarPremiumDesc:
        'Hides the Premium / Verified subscription upsell card in the right column',
      leftNavGroupTitle: 'Customize individual left-sidebar items',
      leftNavGroupDesc:
        'Expand to hide specific links in the left navigation rail (Home, Explore, Notifications, Chat, Profile, More, Post, etc.)',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} hidden` : 'All shown',
      leftNavGroupResetBtn: 'Show all',
      leftNavItemTitles: {
        home: 'Hide left sidebar "Home"',
        explore: 'Hide left sidebar "Explore"',
        notifications: 'Hide left sidebar "Notifications"',
        messages: 'Hide left sidebar "Chat"',
        calls: 'Hide left sidebar "Calls"',
        history: 'Hide left sidebar "History"',
        creatorStudio: 'Hide left sidebar "Creator Studio"',
        articles: 'Hide left sidebar "Articles"',
        profile: 'Hide left sidebar "Profile"',
        more: 'Hide left sidebar "More"',
        postButton: 'Hide left sidebar "Post" button',
      },
      leftNavItemDescs: {
        home: 'Hides the Home link in the left navigation rail',
        explore: 'Hides the Explore / search link in the left navigation rail',
        notifications: 'Hides the Notifications link in the left navigation rail',
        messages: 'Hides the Chat (DMs) link in the left navigation rail',
        calls: 'Hides the Calls link in the left navigation rail',
        history: 'Hides the History link in the left navigation rail',
        creatorStudio: 'Hides the Creator Studio link in the left navigation rail',
        articles: 'Hides the Articles link in the left navigation rail',
        profile: 'Hides your Profile link in the left navigation rail',
        more: 'Hides the More menu, including its path to X Settings',
        postButton: 'Hides the large Post button below the left navigation rail',
      },
      exportDigestCopyBtn: 'Copy Markdown',
      exportDigestDownloadBtn: 'Download .md',
      exportDigestCopiedToast: (n) => `Copied Markdown digest (${n} posts)`,
      exportDigestDownloadedToast: (n) => `Downloaded Markdown digest (${n} posts)`,
      showSidebarNavTitle: 'Show settings shortcut in X left sidebar',
      showSidebarNavDesc:
        'Adds a KeepXClean entry below More in the X navigation rail and auto-hides it whenever height is tight so no scrollbar appears. You can always open settings from the extension popup.',
    },
    'zh-CN': {
      popoverTitle: '推文 X-Ray 透视诊断',
      publishedAgo: (t) => `发布于 ${t}前`,
      metricVelocity: '实时浏览流速',
      metricReach: '浏览 / 粉丝比',
      metricBookmarkRatio: '收藏比 (藏/赞)',
      metricEngagementRate: '综合互动率',
      unwoundLinksTitle: '外链真实终点透视',
      directCleanLink: '真实直达域名（无返利追踪参数）',
      affiliateParamTag: (h) => `返利参数：${h}`,
      actionMarkGem: '💎 标为宝藏作者',
      actionPinTopSignal: '📌 固定到高能榜',
      actionPinnedTopSignal: '📌 已固定在高能榜',
      actionMute24h: '🔇 静默作者 24h',
      actionBlockDomain: (d) => `🚫 屏蔽 ${d}`,
      pinnedSignalToast: '已固定到本机「今日高能榜」',
      muted24hToast: (h) => `已静默 @${h} 24 小时`,
      blockedDomainToast: (d) => `已将域名 ${d} 加入屏蔽列表`,
      dietLabel: (n, o, rt, r, l) =>
        `近 ${n} 条成分：原创 ${o}% · 转推 ${rt}% · 回复 ${r}% ｜ 外链 ${l}%`,
      deepCheckBtn: '🔍 深度验号',
      deepCheckingBtn: '验号中…',
      basedInLabel: (l) => `账号常驻地：${l}`,
      createdInLabel: (l) => `注册国家/地区：${l}`,
      officialRenamesLabel: (c, last) =>
        `官方累计改名：${c} 次${last ? `（最近 ${last}）` : ''}`,
      verifiedSinceLabel: (d) => `蓝标开通于：${d}`,
      dormantTakeoverAlert:
        '⚠️ 多年老号 + 近期新开蓝标/高频改名（疑似买号转手改名）',
      tabControls: '🛡️ 净化控制',
      tabTopSignals: (c) => `🚀 今日高能 (${c})`,
      filterAll: '全部',
      filterBreakout: '🚀 潜力热帖',
      filterGems: '💎 高藏干货',
      filterLowReply: '🎯 高流低评',
      filterPinned: '📌 已固定',
      emptyTopSignalsTitle: '暂未捕获今日高能推文',
      emptyTopSignalsDesc:
        '浏览时间线时命中的「🚀 潜力热帖」、「💎 高藏干货」与「🎯 高流低评」会自动暂存于本机（未固定项 48 小时自动清理，绝不上传云端），防手滑刷新冲走。',
      pinBtn: '固定',
      unpinBtn: '已固定',
      clearUnpinnedBtn: '清理未固定',
      localPrivacyNote: '100% 仅存本机 · 未固定项 48h 自动清理',
      postXRaySectionTitle: '推文级 X-Ray 与姓名下方流速仪表条',
      postXRaySectionDesc:
        '默认仅在命中高能或透明信号时按需露出精简胶囊（点击展开完整流速、收藏比与外链诊断），普通推文零干扰；也可切换为主帖常驻。',
      telemetryModeLabel: '流速仪表条展示策略',
      telemetryModeAlwaysMain: '主帖常驻',
      telemetryModeSignalsOnly: '仅命中信号时显示（推荐）',
      telemetryModeOff: '关闭仪表条',
      enablePositiveTitle:
        '点亮正向寻宝信号（🚀 潜力热帖 / 💎 高藏干货 / 🎯 高流低评）',
      enablePositiveDesc:
        '识别 90 分钟内高增速潜力热帖、高收藏率干货帖与高流量少评论蓝海帖（遇控评/买赞/引战虚火自动排除）',
      sensitivityLabel: '寻宝雷达灵敏度',
      sensitivityStrict: '严选神帖（约前 4%）',
      sensitivityBalanced: '均衡标准',
      sensitivityBroad: '敏锐广谱',
      enableForensicTitle: '显示潜规则与反操纵透明标签',
      enableForensicDesc:
        '客观披露返利推广参数、楼主控评、旧闻充新、高争议引战帖与刷赞比例异常',
      captureTopSignalsTitle: '自动收录至本机「今日高能榜」',
      captureTopSignalsDesc:
        '在本机最多暂存 100 条高能潜力帖/干货帖（不同步云端），手滑刷新也能随时找回',
      sniperReplyTitle: '自动拦截评论区秒回抢评脚本',
      sniperReplyDesc:
        '基于 Snowflake 毫秒级时间差，拦截原帖刚发出数秒内即秒回的非关注自动化机器人',
      sniperMaxLatencyLabel: '秒回脚本判定阈值',
      sniperMaxLatencyUnit: '秒内',
      crossThreadDupTitle: '自动拦截跨帖复读水评',
      crossThreadDupDesc:
        '拦截同一会话内跨不同推文评论区反复粘贴相同话术的引流账号',
      feedCleanerDiscoverMoreTitle: '剥离评论区底部「发现更多 (Discover more)」推荐流',
      feedCleanerDiscoverMoreDesc:
        '阻止看完评论区后无缝滑入无关算法推荐流的时间黑洞',
      feedCleanerWhoToFollowTitle: '剥离信息流穿插「推荐关注 (Who to follow)」模块',
      feedCleanerWhoToFollowDesc: '移除时间线推文之间穿插的推荐关注卡片',
      feedCleanerCommunitiesTitle: '剥离信息流穿插「推荐社群」卡片',
      feedCleanerCommunitiesDesc: '移除时间线中硬塞的加入社群推荐模块',
      feedCleanerUpsellsTitle: '剥离信息流 Premium 订阅促销插卡',
      feedCleanerUpsellsDesc: '移除信息流内嵌的会员升级横幅与机构认证促销提示',
      uiCleanSectionTitle: 'X 页面右侧栏与悬浮按钮极简开关',
      uiCleanSectionDesc:
        '可选的外围界面降噪开关（默认全部关闭，按需开启以保持视野专注）。',
      hideTrendsTitle: '隐藏右侧栏「热搜趋势 / 有什么新鲜事」',
      hideTrendsDesc: '隐藏桌面端右栏实时热搜与新闻聚合模块',
      hideWhoToFollowSidebarTitle: '隐藏右侧栏「推荐关注」面板',
      hideWhoToFollowSidebarDesc: '隐藏桌面端右栏固定推荐关注框',
      hideFloatingGrokTitle: '隐藏右下角悬浮 Grok 聊天入口',
      hideFloatingGrokDesc: '隐藏页面右下角常驻悬浮的 Grok 抽屉按钮',
      communityNoteTitle: '社区附注',
      aiSlopReplyTitle: '拦截 AI 模板水评',
      aiSlopReplyDesc:
        '拦截低粉蓝标或秒回账号发出的典型 LLM 套话起手式 + 分点复述模板水评（严格豁免楼主、关注、白名单、机构认证与高赞评论）',
      hideLeftNavBloatTitle: '隐藏左侧栏 Grok / Premium 推广入口',
      hideLeftNavBloatDesc:
        '隐藏左侧导航栏中的 Grok、Premium 会员、认证组织与招聘等推广链接',
      defaultFollowingTabTitle: '首页默认切至「正在关注」',
      defaultFollowingTabDesc:
        '首次进入 /home 时自动优先切至「正在关注」标签（手动切回「为你推荐」后不再干扰）',
      hideRepostsInFollowingTitle: '在「正在关注」与「列表」中隐藏纯转推',
      hideRepostsInFollowingDesc:
        '仅保留原创帖与带评引用帖（QT），自动隐藏信息流中的纯转发（RT）',
      hideSidebarPremiumTitle: '隐藏右侧栏「订阅 Premium」卡片',
      hideSidebarPremiumDesc:
        '隐藏右侧栏中的 Premium / 认证订阅推广卡片',
      leftNavGroupTitle: '逐项隐藏左侧导航栏条目',
      leftNavGroupDesc:
        '展开后可按需单独隐藏主页、探索、通知、聊天、个人资料、更多及发帖按钮',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `已隐藏 ${hidden} / ${total}` : '全部显示',
      leftNavGroupResetBtn: '全部恢复显示',
      leftNavItemTitles: {
        home: '隐藏左侧栏「主页」',
        explore: '隐藏左侧栏「探索」',
        notifications: '隐藏左侧栏「通知」',
        messages: '隐藏左侧栏「聊天」',
        calls: '隐藏左侧栏「通话」',
        history: '隐藏左侧栏「历史记录」',
        creatorStudio: '隐藏左侧栏「创作者工作室」',
        articles: '隐藏左侧栏「文章」',
        profile: '隐藏左侧栏「个人资料」',
        more: '隐藏左侧栏「更多」',
        postButton: '隐藏左侧栏「发帖」按钮',
      },
      leftNavItemDescs: {
        home: '隐藏左侧导航栏中的「主页」链接',
        explore: '隐藏左侧导航栏中的「探索」链接',
        notifications: '隐藏左侧导航栏中的「通知」链接',
        messages: '隐藏左侧导航栏中的「聊天」（私信）链接',
        calls: '隐藏左侧导航栏中的「通话」链接',
        history: '隐藏左侧导航栏中的「历史记录」链接',
        creatorStudio: '隐藏左侧导航栏中的「创作者工作室」链接',
        articles: '隐藏左侧导航栏中的「文章」链接',
        profile: '隐藏左侧导航栏中你的「个人资料」链接',
        more: '隐藏「更多」菜单，包括进入 X 设置的入口',
        postButton: '隐藏左侧导航栏下方的大号「发帖」按钮',
      },
      exportDigestCopyBtn: '复制 Markdown 日报',
      exportDigestDownloadBtn: '下载 .md',
      exportDigestCopiedToast: (n) => `已复制高信号 Markdown 日报（${n} 条）`,
      exportDigestDownloadedToast: (n) => `已下载高信号 Markdown 日报（${n} 条）`,
      showSidebarNavTitle: '在 X 左侧导航栏显示净空设置入口',
      showSidebarNavDesc:
        '在 X 左侧栏「更多」下方显示快捷入口，并在高度不足时自动收起以避免出现滚动条；关闭后仍可通过扩展弹窗与完整设置页进入',
    },
    'zh-TW': {
      popoverTitle: '推文 X-Ray 透視診斷',
      publishedAgo: (t) => `發布於 ${t}前`,
      metricVelocity: '即時瀏覽流速',
      metricReach: '瀏覽 / 粉絲比',
      metricBookmarkRatio: '收藏比 (藏/讚)',
      metricEngagementRate: '綜合互動率',
      unwoundLinksTitle: '外鏈真實終點透視',
      directCleanLink: '真實直達網域（無返利追蹤參數）',
      affiliateParamTag: (h) => `返利參數：${h}`,
      actionMarkGem: '💎 標為寶藏作者',
      actionPinTopSignal: '📌 固定到高能榜',
      actionPinnedTopSignal: '📌 已固定在高能榜',
      actionMute24h: '🔇 靜默作者 24h',
      actionBlockDomain: (d) => `🚫 封鎖 ${d}`,
      pinnedSignalToast: '已固定到本機「今日高能榜」',
      muted24hToast: (h) => `已靜默 @${h} 24 小時`,
      blockedDomainToast: (d) => `已將網域 ${d} 加入封鎖清單`,
      dietLabel: (n, o, rt, r, l) =>
        `近 ${n} 則成分：原創 ${o}% · 轉推 ${rt}% · 回覆 ${r}% ｜ 外鏈 ${l}%`,
      deepCheckBtn: '🔍 深度驗號',
      deepCheckingBtn: '驗號中…',
      basedInLabel: (l) => `帳號常駐地：${l}`,
      createdInLabel: (l) => `註冊地區：${l}`,
      officialRenamesLabel: (c, last) =>
        `官方累計改名：${c} 次${last ? `（最近 ${last}）` : ''}`,
      verifiedSinceLabel: (d) => `藍標開通於：${d}`,
      dormantTakeoverAlert:
        '⚠️ 多年老號 + 近期新開藍標/高頻改名（疑似買號轉手改名）',
      tabControls: '🛡️ 淨化控制',
      tabTopSignals: (c) => `🚀 今日高能 (${c})`,
      filterAll: '全部',
      filterBreakout: '🚀 潛力熱貼',
      filterGems: '💎 高藏乾貨',
      filterLowReply: '🎯 高流低評',
      filterPinned: '📌 已固定',
      emptyTopSignalsTitle: '暫未捕獲今日高能推文',
      emptyTopSignalsDesc:
        '瀏覽時間軸時命中的「🚀 潛力熱貼」、「💎 高藏乾貨」與「🎯 高流低評」會自動暫存於本機（未固定項 48 小時自動清理，絕不上傳雲端）。',
      pinBtn: '固定',
      unpinBtn: '已固定',
      clearUnpinnedBtn: '清理未固定',
      localPrivacyNote: '100% 僅存本機 · 未固定項 48h 自動清理',
      postXRaySectionTitle: '推文級 X-Ray 與姓名下方流速儀表條',
      postXRaySectionDesc:
        '預設僅在命中高能或透明訊號時按需露出精簡膠囊（點擊展開完整流速、收藏比與外鏈診斷），一般推文零干擾；亦可切換為主貼常駐。',
      telemetryModeLabel: '流速儀表條顯示策略',
      telemetryModeAlwaysMain: '主貼常駐',
      telemetryModeSignalsOnly: '僅命中訊號時顯示（推薦）',
      telemetryModeOff: '關閉儀表條',
      enablePositiveTitle:
        '點亮正向尋寶訊號（🚀 潛力熱貼 / 💎 高藏乾貨 / 🎯 高流低評）',
      enablePositiveDesc:
        '識別 90 分鐘內高增速潛力熱貼、高收藏率乾貨貼與高流量少回覆藍海貼（遇控評/刷讚/引戰自動排除）',
      sensitivityLabel: '尋寶雷達靈敏度',
      sensitivityStrict: '嚴選神貼（約前 4%）',
      sensitivityBalanced: '均衡標準',
      sensitivityBroad: '敏銳廣譜',
      enableForensicTitle: '顯示潛規則與反操縱透明標籤',
      enableForensicDesc:
        '客觀揭露返利推廣參數、樓主控評、舊聞充新、高爭議引戰貼與刷讚比例異常',
      captureTopSignalsTitle: '自動收錄至本機「今日高能榜」',
      captureTopSignalsDesc:
        '在本機最多暫存 100 則高能潛力貼/乾貨貼（不同步雲端），手滑重整也能隨時找回',
      sniperReplyTitle: '自動攔截留言區秒回搶評腳本',
      sniperReplyDesc:
        '基於 Snowflake 毫秒級時間差，攔截原貼剛發出數秒內即秒回的非追蹤機器人',
      sniperMaxLatencyLabel: '秒回腳本判定門檻',
      sniperMaxLatencyUnit: '秒內',
      crossThreadDupTitle: '自動攔截跨貼複讀灌水',
      crossThreadDupDesc: '攔截同一工作階段跨不同推文重複貼上相同話術的導流帳號',
      feedCleanerDiscoverMoreTitle: '剝離留言區底部「發掘更多 (Discover more)」推薦流',
      feedCleanerDiscoverMoreDesc: '阻止看完留言後無縫滑入無關演算法推薦流',
      feedCleanerWhoToFollowTitle: '剝離動態消息穿插「推薦跟隨」模組',
      feedCleanerWhoToFollowDesc: '移除推文之間穿插的推薦帳號卡片',
      feedCleanerCommunitiesTitle: '剝離動態消息穿插「推薦社群」卡片',
      feedCleanerCommunitiesDesc: '移除動態消息中穿插的社群推薦模組',
      feedCleanerUpsellsTitle: '剝離動態消息 Premium 訂閱促銷插卡',
      feedCleanerUpsellsDesc: '移除內嵌的會員升級橫幅與機構認證促銷提示',
      uiCleanSectionTitle: 'X 頁面右側欄與懸浮按鈕極簡開關',
      uiCleanSectionDesc: '可選的外圍介面降噪開關（預設全部關閉）。',
      hideTrendsTitle: '隱藏右側欄「流行趨勢 / 新鮮事」',
      hideTrendsDesc: '隱藏桌面版右欄熱門趨勢與新聞模組',
      hideWhoToFollowSidebarTitle: '隱藏右側欄「推薦跟隨」面板',
      hideWhoToFollowSidebarDesc: '隱藏桌面版右欄固定推薦跟隨框',
      hideFloatingGrokTitle: '隱藏右下角懸浮 Grok 聊天按鈕',
      hideFloatingGrokDesc: '隱藏頁面右下角常駐的 Grok 抽屜入口',
      communityNoteTitle: '社群備註',
      aiSlopReplyTitle: '攔截 AI 模板灌水留言',
      aiSlopReplyDesc:
        '攔截低粉藍勾或秒回帳號發出的典型 LLM 套話起手式 + 分點模板留言（豁免樓主、已追蹤、白名單、機構認證與高讚留言）',
      hideLeftNavBloatTitle: '隱藏左側欄 Grok / Premium 推廣入口',
      hideLeftNavBloatDesc:
        '隱藏左側導覽列中的 Grok、Premium、認證組織與職缺等推廣項目',
      defaultFollowingTabTitle: '首頁預設切換至「正在跟隨」',
      defaultFollowingTabDesc:
        '首次進入 /home 時自動優先切至「正在跟隨」（手動切回「為你推薦」後不再干擾）',
      hideRepostsInFollowingTitle: '在「正在跟隨」與「列表」隱藏純轉推',
      hideRepostsInFollowingDesc:
        '保留原創貼文與引用貼文（QT），自動隱藏純轉發（RT）',
      hideSidebarPremiumTitle: '隱藏右側欄「訂閱 Premium」卡片',
      hideSidebarPremiumDesc:
        '隱藏右側欄中的 Premium / 認證訂閱推廣卡片',
      leftNavGroupTitle: '逐項隱藏左側導覽列項目',
      leftNavGroupDesc:
        '展開後可依需求單獨隱藏首頁、探索、通知、聊天、個人資料、更多及發文按鈕',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `已隱藏 ${hidden} / ${total}` : '全部顯示',
      leftNavGroupResetBtn: '全部恢復顯示',
      leftNavItemTitles: {
        home: '隱藏左側欄「首頁」',
        explore: '隱藏左側欄「探索」',
        notifications: '隱藏左側欄「通知」',
        messages: '隱藏左側欄「聊天」',
        calls: '隱藏左側欄「通話」',
        history: '隱藏左側欄「歷史紀錄」',
        creatorStudio: '隱藏左側欄「創作者工作室」',
        articles: '隱藏左側欄「文章」',
        profile: '隱藏左側欄「個人資料」',
        more: '隱藏左側欄「更多」',
        postButton: '隱藏左側欄「發文」按鈕',
      },
      leftNavItemDescs: {
        home: '隱藏左側導覽列中的「首頁」連結',
        explore: '隱藏左側導覽列中的「探索」連結',
        notifications: '隱藏左側導覽列中的「通知」連結',
        messages: '隱藏左側導覽列中的「聊天」（私訊）連結',
        calls: '隱藏左側導覽列中的「通話」連結',
        history: '隱藏左側導覽列中的「歷史紀錄」連結',
        creatorStudio: '隱藏左側導覽列中的「創作者工作室」連結',
        articles: '隱藏左側導覽列中的「文章」連結',
        profile: '隱藏左側導覽列中你的「個人資料」連結',
        more: '隱藏「更多」選單，包括進入 X 設定的入口',
        postButton: '隱藏左側導覽列下方的大型「發文」按鈕',
      },
      exportDigestCopyBtn: '複製 Markdown 日報',
      exportDigestDownloadBtn: '下載 .md',
      exportDigestCopiedToast: (n) => `已複製高訊號 Markdown 日報（${n} 則）`,
      exportDigestDownloadedToast: (n) => `已下載高訊號 Markdown 日報（${n} 則）`,
      showSidebarNavTitle: '在 X 左側導覽列顯示淨空設定入口',
      showSidebarNavDesc:
        '在 X 左側欄「更多」下方顯示快捷入口，並在高度不足時自動收起以避免出現捲軸；關閉後仍可從擴充功能彈窗與完整設定頁進入',
    },
    ja: {
      popoverTitle: 'ポスト X-Ray 診断',
      publishedAgo: (t) => `${t}前に投稿`,
      metricVelocity: '閲覧初速',
      metricReach: '拡散倍率 (閲覧/フォロワー)',
      metricBookmarkRatio: '保存率 (ブクマ/いいね)',
      metricEngagementRate: '反応率',
      unwoundLinksTitle: '短縮URLの実際の遷移先',
      directCleanLink: '直リンク（アフィ・紹介パラメータなし）',
      affiliateParamTag: (h) => `紹介パラメータ: ${h}`,
      actionMarkGem: '💎 良質アカウント登録',
      actionPinTopSignal: '📌 注目リストに固定',
      actionPinnedTopSignal: '📌 固定済み',
      actionMute24h: '🔇 24時間ミュート',
      actionBlockDomain: (d) => `🚫 ${d} をブロック`,
      pinnedSignalToast: '注目リストに固定しました',
      muted24hToast: (h) => `@${h} を24時間ミュートしました`,
      blockedDomainToast: (d) => `ドメイン ${d} をブロックしました`,
      dietLabel: (n, o, rt, r, l) =>
        `直近${n}件: 独自 ${o}% · RT ${rt}% · 返信 ${r}% ｜ 外部URL ${l}%`,
      deepCheckBtn: '🔍 深掘り調査',
      deepCheckingBtn: '確認中…',
      basedInLabel: (l) => `拠点地域: ${l}`,
      createdInLabel: (l) => `作成国: ${l}`,
      officialRenamesLabel: (c, last) =>
        `公式ID変更回数: ${c}回${last ? ` (最終 ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue取得日: ${d}`,
      dormantTakeoverAlert:
        '⚠️ 長期休眠アカ＋直近のBlue取得/頻繁な改名（転売アカの疑い）',
      tabControls: '🛡️ コントロール',
      tabTopSignals: (c) => `🚀 注目ポスト (${c})`,
      filterAll: 'すべて',
      filterBreakout: '🚀 初動急伸',
      filterGems: '💎 高保存良質',
      filterLowReply: '🎯 少返信・高閲覧',
      filterPinned: '📌 固定済み',
      emptyTopSignalsTitle: '注目ポストはまだありません',
      emptyTopSignalsDesc:
        'タイムラインで検出された「🚀 初動急伸」や「💎 高保存良質」ポストを端末内に48時間自動保存します（クラウド送信なし）。',
      pinBtn: '固定',
      unpinBtn: '固定済',
      clearUnpinnedBtn: '未固定を消去',
      localPrivacyNote: '100% 端末内保存 · 未固定は48時間で自動消去',
      postXRaySectionTitle: 'ポスト X-Ray と名前下の初速メーターバー',
      postXRaySectionDesc:
        '初期設定では注目・透明化シグナル検出時のみ名前下にピルを表示し（クリックで初速・保存率・URL診断を展開）、通常投稿をすっきり保ちます。常時表示への切替も可能です。',
      telemetryModeLabel: 'メーターバー表示モード',
      telemetryModeAlwaysMain: 'メイン投稿に常時表示',
      telemetryModeSignalsOnly: 'シグナル検出時のみ（推奨）',
      telemetryModeOff: 'オフ',
      enablePositiveTitle: '良質・急伸シグナル（🚀 初動急伸 / 💎 高保存）を強調',
      enablePositiveDesc:
        '投稿90分以内の急伸ポストやブックマーク率の高い有益ポストをハイライト表示します',
      sensitivityLabel: '検出感度',
      sensitivityStrict: '厳選（上位約4%）',
      sensitivityBalanced: '標準',
      sensitivityBroad: '広め',
      enableForensicTitle: 'ステマ・制限・旧投稿の透明化タグを表示',
      enableForensicDesc:
        'アフィリエイトURL、返信制限、過去ポスト引用、炎上釣り、不自然ないいね比率を可視化します',
      captureTopSignalsTitle: '注目リストへ自動ローカル保存',
      captureTopSignalsDesc:
        '最大100件の良質ポストを端末内に一時保存し、画面更新で見失った投稿を見返せます',
      sniperReplyTitle: '超高速自動リプボットを自動折りたたみ',
      sniperReplyDesc:
        '元ポスト投稿から数秒以内に自動送信される非フォローアカウントのボット返信を遮断します',
      sniperMaxLatencyLabel: '自動ボット判定秒数',
      sniperMaxLatencyUnit: '秒以内',
      crossThreadDupTitle: 'スレッド横断コピペ返信を遮断',
      crossThreadDupDesc:
        '複数スレッドに同一文面を連投するスパム返信を検出して折りたたみます',
      feedCleanerDiscoverMoreTitle: '返信欄下部の「もっと見つける (Discover more)」を除去',
      feedCleanerDiscoverMoreDesc:
        'スレッド末尾に挿入される無関係なおすすめ投稿ストリームを非表示にします',
      feedCleanerWhoToFollowTitle: 'タイムライン内の「おすすめユーザー」カードを除去',
      feedCleanerWhoToFollowDesc: '投稿間に挿入されるフォロー推奨モジュールを除去します',
      feedCleanerCommunitiesTitle: '「参加おすすめコミュニティ」カードを除去',
      feedCleanerCommunitiesDesc: 'タイムライン内のコミュニティ誘導カードを除去します',
      feedCleanerUpsellsTitle: 'Premium 課金プロモーションカードを除去',
      feedCleanerUpsellsDesc: 'ストリーム内のアップセルバナーを除去します',
      uiCleanSectionTitle: '右サイドバー・フローティングUIのシンプル化',
      uiCleanSectionDesc: '画面外周のノイズを隠すオプション（初期値はすべてオフ）。',
      hideTrendsTitle: '右サイドバーの「トレンド / いまどうしてる？」を隠す',
      hideTrendsDesc: '右カラムのトレンド・ニュース枠を非表示にします',
      hideWhoToFollowSidebarTitle: '右サイドバーの「おすすめユーザー」を隠す',
      hideWhoToFollowSidebarDesc: '右カラムのおすすめ枠を非表示にします',
      hideFloatingGrokTitle: '右下のフローティング Grok ボタンを隠す',
      hideFloatingGrokDesc: '画面右下に常駐する Grok チャットボタンを隠します',
      communityNoteTitle: 'コミュニティノート',
      aiSlopReplyTitle: 'AI テンプレート返信をフィルタ',
      aiSlopReplyDesc:
        '低フォロワー認証/即レスアカウントの定型 AI 称賛＋箇条書き返信を除外（フォロー中・投稿主・高評価返信は保護）',
      hideLeftNavBloatTitle: '左メニューの Grok / Premium 宣伝を隠す',
      hideLeftNavBloatDesc:
        '左ナビゲーションの Grok、Premium、認証済み組織、求人リンクを非表示にします',
      defaultFollowingTabTitle: 'ホームを「フォロー中」タブで開く',
      defaultFollowingTabDesc:
        '/home 初回表示時に自動で「フォロー中」へ切り替えます（手動で「おすすめ」へ戻した場合は維持）',
      hideRepostsInFollowingTitle: 'フォロー中・リストの単純リポストを隠す',
      hideRepostsInFollowingDesc:
        'オリジナル投稿と引用ポスト（QT）を残し、単純リポスト（RT）のみ非表示にします',
      hideSidebarPremiumTitle: '右サイドバーの「Premium にサブスクライブ」カードを隠す',
      hideSidebarPremiumDesc:
        '右カラムの Premium / 認証サブスクリプション勧誘カードを非表示にします',
      leftNavGroupTitle: '左メニューの個別項目を非表示にする',
      leftNavGroupDesc:
        '展開するとホーム・話題を検索・通知・チャット・プロフィール・もっと見る・ポストボタンなどを個別に隠せます',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} 件非表示` : 'すべて表示',
      leftNavGroupResetBtn: 'すべて表示に戻す',
      leftNavItemTitles: {
        home: '左メニューの「ホーム」を隠す',
        explore: '左メニューの「話題を検索」を隠す',
        notifications: '左メニューの「通知」を隠す',
        messages: '左メニューの「チャット」を隠す',
        calls: '左メニューの「通話」を隠す',
        history: '左メニューの「履歴」を隠す',
        creatorStudio: '左メニューの「クリエイタースタジオ」を隠す',
        articles: '左メニューの「記事」を隠す',
        profile: '左メニューの「プロフィール」を隠す',
        more: '左メニューの「もっと見る」を隠す',
        postButton: '左メニューの「ポスト」ボタンを隠す',
      },
      leftNavItemDescs: {
        home: '左ナビゲーションの「ホーム」リンクを非表示にします',
        explore: '左ナビゲーションの「話題を検索」リンクを非表示にします',
        notifications: '左ナビゲーションの「通知」リンクを非表示にします',
        messages: '左ナビゲーションの「チャット」（DM）リンクを非表示にします',
        calls: '左ナビゲーションの「通話」リンクを非表示にします',
        history: '左ナビゲーションの「履歴」リンクを非表示にします',
        creatorStudio: '左ナビゲーションの「クリエイタースタジオ」リンクを非表示にします',
        articles: '左ナビゲーションの「記事」リンクを非表示にします',
        profile: '左ナビゲーションの自分の「プロフィール」リンクを非表示にします',
        more: '「もっと見る」メニューを非表示にします（X の設定への入口を含む）',
        postButton: '左ナビゲーション下の大きな「ポスト」ボタンを非表示にします',
      },
      exportDigestCopyBtn: 'Markdown コピー',
      exportDigestDownloadBtn: '.md 保存',
      exportDigestCopiedToast: (n) => `Markdown ダイジェストをコピー（${n}件）`,
      exportDigestDownloadedToast: (n) => `Markdown ダイジェストを保存（${n}件）`,
      showSidebarNavTitle: 'X の左ナビに設定ショートカットを表示',
      showSidebarNavDesc:
        '左メニューの「もっと見る」の下に設定入口を表示します。高さが不足する場合はスクロールバーが出ないよう自動で折りたたまれます（拡張ポップアップからも開けます）',
    },
    ko: {
      popoverTitle: '게시물 X-Ray 진단',
      publishedAgo: (t) => `${t} 전 게시`,
      metricVelocity: '조회 속도',
      metricReach: '확산 배율 (조회/팔로워)',
      metricBookmarkRatio: '저장 비율 (북마크/좋아요)',
      metricEngagementRate: '반응률',
      unwoundLinksTitle: '실제 연결 도메인 투시',
      directCleanLink: '직접 링크 (레퍼럴 파라미터 없음)',
      affiliateParamTag: (h) => `제휴 파라미터: ${h}`,
      actionMarkGem: '💎 알짜 작성자 태그',
      actionPinTopSignal: '📌 하이라이트 고정',
      actionPinnedTopSignal: '📌 고정됨',
      actionMute24h: '🔇 24시간 뮤트',
      actionBlockDomain: (d) => `🚫 ${d} 차단`,
      pinnedSignalToast: '하이라이트 목록에 고정했습니다',
      muted24hToast: (h) => `@${h} 계정을 24시간 뮤트했습니다`,
      blockedDomainToast: (d) => `${d} 도메인을 차단했습니다`,
      dietLabel: (n, o, rt, r, l) =>
        `최근 ${n}개: 원글 ${o}% · RT ${rt}% · 답글 ${r}% ｜ 외부링크 ${l}%`,
      deepCheckBtn: '🔍 심층 계정 조회',
      deepCheckingBtn: '조회 중…',
      basedInLabel: (l) => `계정 기반 지역: ${l}`,
      createdInLabel: (l) => `가입 국가: ${l}`,
      officialRenamesLabel: (c, last) =>
        `공식 아이디 변경: ${c}회${last ? ` (최근 ${last})` : ''}`,
      verifiedSinceLabel: (d) => `블루 시작일: ${d}`,
      dormantTakeoverAlert:
        '⚠️ 오래된 계정 + 최근 블루/잦은 아이디 변경 (구매 계정 의심)',
      tabControls: '🛡️ 필터 제어',
      tabTopSignals: (c) => `🚀 오늘의 알짜 (${c})`,
      filterAll: '전체',
      filterBreakout: '🚀 초기 급상승',
      filterGems: '💎 고저장 알짜',
      filterLowReply: '🎯 고조회·저답글',
      filterPinned: '📌 고정됨',
      emptyTopSignalsTitle: '아직 포착된 알짜 게시물이 없습니다',
      emptyTopSignalsDesc:
        '타임라인에서 발견된 초기 급상승 및 고저장 알짜 글을 기기 로컬에 48시간 동안 보관합니다 (클라우드 전송 없음).',
      pinBtn: '고정',
      unpinBtn: '고정됨',
      clearUnpinnedBtn: '미고정 비우기',
      localPrivacyNote: '100% 기기 로컬 저장 · 미고정 항목 48시간 후 자동 정리',
      postXRaySectionTitle: '게시물 X-Ray 및 이름 아래 속도 계기판',
      postXRaySectionDesc:
        '기본적으로 급상승·투명성 신호가 감지될 때만 이름 아래에 배지를 노출하고(클릭 시 속도·저장비·링크 진단 열기) 일반 게시물은 깔끔하게 유지합니다.',
      telemetryModeLabel: '계기판 표시 모드',
      telemetryModeAlwaysMain: '메인 게시물 상시 표시',
      telemetryModeSignalsOnly: '신호 감지 시에만 표시 (권장)',
      telemetryModeOff: '끄기',
      enablePositiveTitle: '초기 급상승 & 고저장 알짜 배지 강조',
      enablePositiveDesc:
        '90분 이내 급상승 글과 북마크 전환율이 높은 알짜 게시물을 민트 배지로 강조합니다',
      sensitivityLabel: '탐지 민감도',
      sensitivityStrict: '엄선 (상위 약 4%)',
      sensitivityBalanced: '표준',
      sensitivityBroad: '넓게',
      enableForensicTitle: '제휴 링크·답글 제한·오래된 글 투명 태그 표시',
      enableForensicDesc:
        '레퍼럴 파라미터, 답글 제한, 과거 글 인용, 어그로성 논쟁, 비정상 좋아요 비율을 표시합니다',
      captureTopSignalsTitle: '로컬 오늘의 알짜 목록에 자동 보관',
      captureTopSignalsDesc:
        '최대 100개의 알짜 글을 기기에 임시 저장하여 새로고침으로 놓친 글을 다시 볼 수 있습니다',
      sniperReplyTitle: '초고속 자동 답글 봇 차단',
      sniperReplyDesc:
        '원글 게시 직후 수 초 내에 달리는 비팔로우 자동 봇 답글을 접습니다',
      sniperMaxLatencyLabel: '자동 봇 판정 시간',
      sniperMaxLatencyUnit: '초 이내',
      crossThreadDupTitle: '스레드 간 복붙 도배 답글 차단',
      crossThreadDupDesc:
        '여러 게시물 답글창에 동일한 문구를 반복 게시하는 스팸을 차단합니다',
      feedCleanerDiscoverMoreTitle: '답글 하단 "더 찾아보기 (Discover more)" 제거',
      feedCleanerDiscoverMoreDesc: '답글 끝에 붙는 무관한 추천 스트림을 제거합니다',
      feedCleanerWhoToFollowTitle: '피드 내 "팔로우 추천" 모듈 제거',
      feedCleanerWhoToFollowDesc: '타임라인 중간에 삽입되는 계정 추천 카드를 제거합니다',
      feedCleanerCommunitiesTitle: '피드 내 "커뮤니티 추천" 카드 제거',
      feedCleanerCommunitiesDesc: '타임라인에 삽입되는 커뮤니티 가입 카드를 제거합니다',
      feedCleanerUpsellsTitle: 'Premium 구독 프로모션 카드 제거',
      feedCleanerUpsellsDesc: '피드 내 구독 업셀 배너를 제거합니다',
      uiCleanSectionTitle: '우측 사이드바 및 플로팅 버튼 미니멀 스위치',
      uiCleanSectionDesc: '외곽 화면 요소를 숨기는 선택형 스위치입니다 (기본 꺼짐).',
      hideTrendsTitle: '우측 사이드바 실시간 트렌드 숨기기',
      hideTrendsDesc: '우측 컬럼의 트렌드 및 뉴스 박스를 숨깁니다',
      hideWhoToFollowSidebarTitle: '우측 사이드바 팔로우 추천 숨기기',
      hideWhoToFollowSidebarDesc: '우측 컬럼의 팔로우 추천 패널을 숨깁니다',
      hideFloatingGrokTitle: '우측 하단 플로팅 Grok 버튼 숨기기',
      hideFloatingGrokDesc: '화면 우측 하단에 떠 있는 Grok 버튼을 숨깁니다',
      communityNoteTitle: '커뮤니티 노트',
      aiSlopReplyTitle: 'AI 템플릿 스팸 답글 차단',
      aiSlopReplyDesc:
        '저팔로워 블루/초고속 계정의 정형화된 AI 칭찬 + 목록형 답글 차단 (팔로우/작성자/고좋아요 답글은 보호)',
      hideLeftNavBloatTitle: '왼쪽 메뉴 Grok / Premium 홍보 숨기기',
      hideLeftNavBloatDesc:
        '왼쪽 탐색 바의 Grok, Premium, 인증 조직, 채용 링크를 숨깁니다',
      defaultFollowingTabTitle: '홈 피드 기본값을 팔로잉 탭으로 설정',
      defaultFollowingTabDesc:
        '/home 최초 진입 시 팔로잉 탭으로 자동 전환합니다 (수동으로 추천 탭 전환 시 유지)',
      hideRepostsInFollowingTitle: '팔로잉·리스트에서 단순 재게시 숨기기',
      hideRepostsInFollowingDesc:
        '원본 글과 인용 게시물(QT)은 유지하고 단순 재게시(RT)만 숨깁니다',
      hideSidebarPremiumTitle: '우측 사이드바 "Premium 구독" 카드 숨기기',
      hideSidebarPremiumDesc:
        '오른쪽 열의 Premium / 인증 구독 홍보 카드를 숨깁니다',
      leftNavGroupTitle: '왼쪽 메뉴 항목 개별 숨기기',
      leftNavGroupDesc:
        '펼쳐서 홈, 탐색하기, 알림, 채팅, 프로필, 더 보기, 게시하기 버튼 등을 개별적으로 숨길 수 있습니다',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} 숨김` : '모두 표시',
      leftNavGroupResetBtn: '모두 표시',
      leftNavItemTitles: {
        home: '왼쪽 메뉴 "홈" 숨기기',
        explore: '왼쪽 메뉴 "탐색하기" 숨기기',
        notifications: '왼쪽 메뉴 "알림" 숨기기',
        messages: '왼쪽 메뉴 "채팅" 숨기기',
        calls: '왼쪽 메뉴 "통화" 숨기기',
        history: '왼쪽 메뉴 "기록" 숨기기',
        creatorStudio: '왼쪽 메뉴 "크리에이터 스튜디오" 숨기기',
        articles: '왼쪽 메뉴 "아티클" 숨기기',
        profile: '왼쪽 메뉴 "프로필" 숨기기',
        more: '왼쪽 메뉴 "더 보기" 숨기기',
        postButton: '왼쪽 메뉴 "게시하기" 버튼 숨기기',
      },
      leftNavItemDescs: {
        home: '왼쪽 내비게이션의 "홈" 링크를 숨깁니다',
        explore: '왼쪽 내비게이션의 "탐색하기" 링크를 숨깁니다',
        notifications: '왼쪽 내비게이션의 "알림" 링크를 숨깁니다',
        messages: '왼쪽 내비게이션의 "채팅"(쪽지) 링크를 숨깁니다',
        calls: '왼쪽 내비게이션의 "통화" 링크를 숨깁니다',
        history: '왼쪽 내비게이션의 "기록" 링크를 숨깁니다',
        creatorStudio: '왼쪽 내비게이션의 "크리에이터 스튜디오" 링크를 숨깁니다',
        articles: '왼쪽 내비게이션의 "아티클" 링크를 숨깁니다',
        profile: '왼쪽 내비게이션의 내 "프로필" 링크를 숨깁니다',
        more: '"더 보기" 메뉴와 X 설정으로 가는 경로를 숨깁니다',
        postButton: '왼쪽 내비게이션 아래의 큰 "게시하기" 버튼을 숨깁니다',
      },
      exportDigestCopyBtn: 'Markdown 복사',
      exportDigestDownloadBtn: '.md 저장',
      exportDigestCopiedToast: (n) => `Markdown 요약 복사 완료 (${n}건)`,
      exportDigestDownloadedToast: (n) => `Markdown 요약 다운로드 완료 (${n}건)`,
      showSidebarNavTitle: 'X 왼쪽 메뉴에 설정 바로가기 표시',
      showSidebarNavDesc:
        '왼쪽 내비게이션의 더보기 아래에 설정 버튼을 표시하며, 화면 높이가 부족하면 스크롤바가 생기지 않도록 자동으로 숨깁니다. 꺼도 확장 팝업에서 언제든 열 수 있습니다.',
    },
    es: {
      popoverTitle: 'Diagnóstico X-Ray del post',
      publishedAgo: (t) => `Publicado hace ${t}`,
      metricVelocity: 'Velocidad',
      metricReach: 'Alcance / Seguidores',
      metricBookmarkRatio: 'Guardados / Likes',
      metricEngagementRate: 'Tasa de interacción',
      unwoundLinksTitle: 'Destino real de enlaces',
      directCleanLink: 'Enlace directo (sin parámetros de referido)',
      affiliateParamTag: (h) => `Referido: ${h}`,
      actionMarkGem: '💎 Etiquetar autor joya',
      actionPinTopSignal: '📌 Fijar en Top Signal',
      actionPinnedTopSignal: '📌 Fijado',
      actionMute24h: '🔇 Silenciar 24h',
      actionBlockDomain: (d) => `🚫 Bloquear ${d}`,
      pinnedSignalToast: 'Post fijado en Top Signal local',
      muted24hToast: (h) => `@${h} silenciado por 24h`,
      blockedDomainToast: (d) => `Dominio ${d} bloqueado`,
      dietLabel: (n, o, rt, r, l) =>
        `Últ. ${n}: Orig ${o}% · RT ${rt}% · Resp ${r}% ｜ Enlaces ${l}%`,
      deepCheckBtn: '🔍 Verificación profunda',
      deepCheckingBtn: 'Consultando…',
      basedInLabel: (l) => `Ubicación cuenta: ${l}`,
      createdInLabel: (l) => `País registro: ${l}`,
      officialRenamesLabel: (c, last) =>
        `Cambios de @handle: ${c}${last ? ` (últ. ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue desde: ${d}`,
      dormantTakeoverAlert:
        '⚠️ Cuenta antigua + Blue/renombres recientes (posible cuenta comprada)',
      tabControls: '🛡️ Controles',
      tabTopSignals: (c) => `🚀 Top Signal (${c})`,
      filterAll: 'Todos',
      filterBreakout: '🚀 Despegue',
      filterGems: '💎 Joyas',
      filterLowReply: '🎯 Pocas resp.',
      filterPinned: '📌 Fijados',
      emptyTopSignalsTitle: 'Aún no hay posts destacados hoy',
      emptyTopSignalsDesc:
        'Los posts en despegue y alto guardado se indexan localmente por 48h (nunca se suben a la nube).',
      pinBtn: 'Fijar',
      unpinBtn: 'Fijado',
      clearUnpinnedBtn: 'Limpiar no fijados',
      localPrivacyNote: '100% local en tu equipo · limpieza automática 48h',
      postXRaySectionTitle: 'Post X-Ray y barra de velocidad bajo el nombre',
      postXRaySectionDesc:
        'Por defecto muestra etiquetas compactas bajo el autor solo cuando se activan señales relevantes (haz clic para abrir velocidad, guardados y enlaces), o cámbialo a siempre visible.',
      telemetryModeLabel: 'Modo de barra de métricas',
      telemetryModeAlwaysMain: 'Siempre en posts principales',
      telemetryModeSignalsOnly: 'Solo con señales activas (Recomendado)',
      telemetryModeOff: 'Desactivado',
      enablePositiveTitle: 'Destacar despegues tempranos y joyas guardadas',
      enablePositiveDesc:
        'Resalta posts con alta tracción (<90m) y alto ratio de marcadores',
      sensitivityLabel: 'Sensibilidad',
      sensitivityStrict: 'Selectivo (Top ~4%)',
      sensitivityBalanced: 'Equilibrado',
      sensitivityBroad: 'Amplio',
      enableForensicTitle: 'Mostrar etiquetas de transparencia',
      enableForensicDesc:
        'Indica enlaces de afiliados, respuestas restringidas, citas antiguas y polémica',
      captureTopSignalsTitle: 'Guardar joyas automáticamente en Top Signal local',
      captureTopSignalsDesc:
        'Conserva hasta 100 posts destacados en el dispositivo durante 48h',
      sniperReplyTitle: 'Bloquear respuestas bot instantáneas',
      sniperReplyDesc:
        'Colapsa respuestas automáticas publicadas pocos segundos después del post original',
      sniperMaxLatencyLabel: 'Latencia máxima bot',
      sniperMaxLatencyUnit: 'seg',
      crossThreadDupTitle: 'Bloquear copypasta entre hilos',
      crossThreadDupDesc:
        'Intercepta respuestas idénticas repetidas en distintos hilos durante la sesión',
      feedCleanerDiscoverMoreTitle: 'Eliminar "Discover more" al final de los hilos',
      feedCleanerDiscoverMoreDesc:
        'Oculta el flujo algorítmico no relacionado debajo de los comentarios',
      feedCleanerWhoToFollowTitle: 'Eliminar módulos "A quién seguir" en el feed',
      feedCleanerWhoToFollowDesc: 'Quita tarjetas de sugerencias insertadas en el timeline',
      feedCleanerCommunitiesTitle: 'Eliminar tarjetas de "Comunidades sugeridas"',
      feedCleanerCommunitiesDesc: 'Quita sugerencias de comunidades del timeline',
      feedCleanerUpsellsTitle: 'Eliminar promociones de Premium en el feed',
      feedCleanerUpsellsDesc: 'Quita banners de suscripción insertados en el flujo',
      uiCleanSectionTitle: 'Modo minimalista de barra lateral en X',
      uiCleanSectionDesc: 'Interruptores opcionales para ocultar paneles laterales (desactivados por defecto).',
      hideTrendsTitle: 'Ocultar Tendencias en barra derecha',
      hideTrendsDesc: 'Oculta el panel de tendencias y noticias de la columna derecha',
      hideWhoToFollowSidebarTitle: 'Ocultar "A quién seguir" en barra derecha',
      hideWhoToFollowSidebarDesc: 'Oculta sugerencias de cuentas en la columna derecha',
      hideFloatingGrokTitle: 'Ocultar botón flotante de Grok',
      hideFloatingGrokDesc: 'Oculta el botón flotante inferior derecho de Grok',
      communityNoteTitle: 'Nota de la comunidad',
      aiSlopReplyTitle: 'Filtrar respuestas plantilla de IA',
      aiSlopReplyDesc:
        'Detecta respuestas repetitivas de IA con aperturas genéricas y listas de cuentas con pocos seguidores (respeta seguidos, autor y respuestas muy valoradas)',
      hideLeftNavBloatTitle: 'Ocultar promos de Grok / Premium en la barra izquierda',
      hideLeftNavBloatDesc:
        'Oculta accesos promocionales de Grok, Premium, Organizaciones verificadas y Empleos',
      defaultFollowingTabTitle: 'Abrir Inicio en la pestaña Siguiendo',
      defaultFollowingTabDesc:
        'Cambia automáticamente /home a Siguiendo una vez al cargar (no interfiere si vuelves manualmente a Para ti)',
      hideRepostsInFollowingTitle: 'Ocultar reposts simples en Siguiendo y Listas',
      hideRepostsInFollowingDesc:
        'Elimina reposts sin comentario (RT) manteniendo posts originales y citas (QT)',
      hideSidebarPremiumTitle: 'Ocultar la tarjeta «Suscríbete a Premium» a la derecha',
      hideSidebarPremiumDesc:
        'Oculta la tarjeta de suscripción Premium / Verificado de la derecha',
      leftNavGroupTitle: 'Ocultar elementos individuales de la barra izquierda',
      leftNavGroupDesc:
        'Despliega para ocultar por separado Inicio, Explorar, Notificaciones, Chat, Perfil, Más opciones o Postear',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} ocultos` : 'Todos visibles',
      leftNavGroupResetBtn: 'Mostrar todos',
      leftNavItemTitles: {
        home: 'Ocultar «Inicio» en la barra izquierda',
        explore: 'Ocultar «Explorar» en la barra izquierda',
        notifications: 'Ocultar «Notificaciones» en la barra izquierda',
        messages: 'Ocultar «Chat» en la barra izquierda',
        calls: 'Ocultar «Llamadas» en la barra izquierda',
        history: 'Ocultar «Historial» en la barra izquierda',
        creatorStudio: 'Ocultar «Creator Studio» en la barra izquierda',
        articles: 'Ocultar «Artículos» en la barra izquierda',
        profile: 'Ocultar «Perfil» en la barra izquierda',
        more: 'Ocultar «Más opciones» en la barra izquierda',
        postButton: 'Ocultar el botón «Postear» en la barra izquierda',
      },
      leftNavItemDescs: {
        home: 'Oculta el enlace «Inicio» de la navegación izquierda',
        explore: 'Oculta el enlace «Explorar» de la navegación izquierda',
        notifications: 'Oculta el enlace «Notificaciones» de la navegación izquierda',
        messages: 'Oculta el enlace «Chat» (mensajes) de la navegación izquierda',
        calls: 'Oculta el enlace «Llamadas» de la navegación izquierda',
        history: 'Oculta el enlace «Historial» de la navegación izquierda',
        creatorStudio: 'Oculta el enlace «Creator Studio» de la navegación izquierda',
        articles: 'Oculta el enlace «Artículos» de la navegación izquierda',
        profile: 'Oculta el enlace a tu «Perfil» de la navegación izquierda',
        more: 'Oculta «Más opciones» y el acceso a la Configuración de X',
        postButton: 'Oculta el botón grande «Postear» bajo la navegación izquierda',
      },
      exportDigestCopyBtn: 'Copiar Markdown',
      exportDigestDownloadBtn: 'Descargar .md',
      exportDigestCopiedToast: (n) => `Resumen Markdown copiado (${n} posts)`,
      exportDigestDownloadedToast: (n) => `Resumen Markdown descargado (${n} posts)`,
      showSidebarNavTitle: 'Mostrar acceso a ajustes en la barra izquierda de X',
      showSidebarNavDesc:
        'Muestra un acceso directo bajo Más en la barra lateral de X y lo oculta automáticamente si falta altura para evitar barras de desplazamiento. Siempre puedes abrir ajustes desde el popup de la extensión.',
    },
    pt: {
      popoverTitle: 'Diagnóstico X-Ray do post',
      publishedAgo: (t) => `Publicado há ${t}`,
      metricVelocity: 'Velocidade',
      metricReach: 'Alcance / Seguidores',
      metricBookmarkRatio: 'Salvos / Curtidas',
      metricEngagementRate: 'Taxa de engajamento',
      unwoundLinksTitle: 'Destino real dos links',
      directCleanLink: 'Link direto (sem parâmetros de afiliado)',
      affiliateParamTag: (h) => `Indicação: ${h}`,
      actionMarkGem: '💎 Marcar autor valioso',
      actionPinTopSignal: '📌 Fixar no Top Signal',
      actionPinnedTopSignal: '📌 Fixado',
      actionMute24h: '🔇 Silenciar 24h',
      actionBlockDomain: (d) => `🚫 Bloquear ${d}`,
      pinnedSignalToast: 'Post fixado no Top Signal local',
      muted24hToast: (h) => `@${h} silenciado por 24h`,
      blockedDomainToast: (d) => `Domínio ${d} bloqueado`,
      dietLabel: (n, o, rt, r, l) =>
        `Últ. ${n}: Orig ${o}% · RT ${rt}% · Resp ${r}% ｜ Links ${l}%`,
      deepCheckBtn: '🔍 Verificação profunda',
      deepCheckingBtn: 'Consultando…',
      basedInLabel: (l) => `Local da conta: ${l}`,
      createdInLabel: (l) => `País de criação: ${l}`,
      officialRenamesLabel: (c, last) =>
        `Trocas de @handle: ${c}${last ? ` (últ. ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue desde: ${d}`,
      dormantTakeoverAlert:
        '⚠️ Conta antiga + Blue/trocas recentes (possível conta comprada)',
      tabControls: '🛡️ Controles',
      tabTopSignals: (c) => `🚀 Top Signal (${c})`,
      filterAll: 'Todos',
      filterBreakout: '🚀 Em alta',
      filterGems: '💎 Úteis',
      filterLowReply: '🎯 Poucas resp.',
      filterPinned: '📌 Fixados',
      emptyTopSignalsTitle: 'Nenhum post de alto sinal hoje',
      emptyTopSignalsDesc:
        'Posts em alta rápida e com muitos salvamentos ficam salvos localmente por 48h (sem envio à nuvem).',
      pinBtn: 'Fixar',
      unpinBtn: 'Fixado',
      clearUnpinnedBtn: 'Limpar não fixados',
      localPrivacyNote: '100% local no dispositivo · limpeza em 48h',
      postXRaySectionTitle: 'Post X-Ray e barra de velocidade sob o nome',
      postXRaySectionDesc:
        'Por padrão exibe selos compactos sob o autor apenas quando sinais relevantes são ativados (clique para abrir velocidade, salvamentos e links), mantendo posts comuns limpos.',
      telemetryModeLabel: 'Exibição da barra de métricas',
      telemetryModeAlwaysMain: 'Sempre nos posts principais',
      telemetryModeSignalsOnly: 'Apenas com sinais ativos (Recomendado)',
      telemetryModeOff: 'Desativado',
      enablePositiveTitle: 'Destacar posts em alta rápida e alto salvamento',
      enablePositiveDesc:
        'Acende selos verdes em posts <90m em alta e conteúdos muito salvos',
      sensitivityLabel: 'Sensibilidade',
      sensitivityStrict: 'Seletivo (Top ~4%)',
      sensitivityBalanced: 'Equilibrado',
      sensitivityBroad: 'Amplo',
      enableForensicTitle: 'Mostrar selos de transparência',
      enableForensicDesc:
        'Revela links de afiliado, respostas restritas, citações antigas e curtidas atípicas',
      captureTopSignalsTitle: 'Salvar automaticamente no Top Signal local',
      captureTopSignalsDesc:
        'Guarda até 100 posts úteis localmente por 48h para não perdê-los ao atualizar o feed',
      sniperReplyTitle: 'Bloquear respostas automáticas instantâneas',
      sniperReplyDesc:
        'Recolhe respostas de bots enviadas poucos segundos após a publicação original',
      sniperMaxLatencyLabel: 'Latência máxima do bot',
      sniperMaxLatencyUnit: 'seg',
      crossThreadDupTitle: 'Bloquear copypasta entre tópicos',
      crossThreadDupDesc:
        'Intercepta respostas idênticas coladas em diferentes conversas na sessão',
      feedCleanerDiscoverMoreTitle: 'Remover "Discover more" no fim dos comentários',
      feedCleanerDiscoverMoreDesc:
        'Remove recomendações algorítmicas desconexas abaixo das respostas',
      feedCleanerWhoToFollowTitle: 'Remover cartões "Quem seguir" no feed',
      feedCleanerWhoToFollowDesc: 'Remove módulos de sugestão de contas na timeline',
      feedCleanerCommunitiesTitle: 'Remover cartões de "Comunidades sugeridas"',
      feedCleanerCommunitiesDesc: 'Remove sugestões de comunidades na timeline',
      feedCleanerUpsellsTitle: 'Remover promoções do Premium no feed',
      feedCleanerUpsellsDesc: 'Remove banners de assinatura inseridos no feed',
      uiCleanSectionTitle: 'Modo minimalista da barra lateral do X',
      uiCleanSectionDesc: 'Opções para ocultar painéis laterais externos (desativadas por padrão).',
      hideTrendsTitle: 'Ocultar Assuntos do Momento na barra direita',
      hideTrendsDesc: 'Oculta o painel de tendências da coluna direita',
      hideWhoToFollowSidebarTitle: 'Ocultar "Quem seguir" na barra direita',
      hideWhoToFollowSidebarDesc: 'Oculta sugestões de contas na coluna direita',
      hideFloatingGrokTitle: 'Ocultar botão flutuante do Grok',
      hideFloatingGrokDesc: 'Oculta o botão flutuante do Grok no canto inferior direito',
      communityNoteTitle: 'Nota da comunidade',
      aiSlopReplyTitle: 'Filtrar respostas genéricas de IA',
      aiSlopReplyDesc:
        'Intercepta respostas padronizadas de IA de contas pequenas/rápidas (protege seguidos, autor e respostas bem curtidas)',
      hideLeftNavBloatTitle: 'Ocultar promos do Grok / Premium na barra esquerda',
      hideLeftNavBloatDesc:
        'Oculta links promocionais de Grok, Premium, Organizações verificadas e Vagas',
      defaultFollowingTabTitle: 'Abrir Início na aba Seguindo por padrão',
      defaultFollowingTabDesc:
        'Muda /home automaticamente para Seguindo ao carregar (respeita clique manual de volta a Para você)',
      hideRepostsInFollowingTitle: 'Ocultar reposts simples em Seguindo e Listas',
      hideRepostsInFollowingDesc:
        'Remove reposts puros (RT) mantendo posts originais e citações (QT)',
      hideSidebarPremiumTitle: 'Ocultar o cartão «Assine o Premium» da barra direita',
      hideSidebarPremiumDesc:
        'Oculta o cartão de assinatura Premium / Verificado à direita',
      leftNavGroupTitle: 'Ocultar itens individuais da barra esquerda',
      leftNavGroupDesc:
        'Expanda para ocultar separadamente Página Inicial, Explorar, Notificações, Chat, Perfil, Mais ou Postar',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} ocultos` : 'Todos visíveis',
      leftNavGroupResetBtn: 'Mostrar todos',
      leftNavItemTitles: {
        home: 'Ocultar «Página Inicial» na barra esquerda',
        explore: 'Ocultar «Explorar» na barra esquerda',
        notifications: 'Ocultar «Notificações» na barra esquerda',
        messages: 'Ocultar «Chat» na barra esquerda',
        calls: 'Ocultar «Chamadas» na barra esquerda',
        history: 'Ocultar «Histórico» na barra esquerda',
        creatorStudio: 'Ocultar «Creator Studio» na barra esquerda',
        articles: 'Ocultar «Artigos» na barra esquerda',
        profile: 'Ocultar «Perfil» na barra esquerda',
        more: 'Ocultar «Mais» na barra esquerda',
        postButton: 'Ocultar o botão «Postar» na barra esquerda',
      },
      leftNavItemDescs: {
        home: 'Oculta o link «Página Inicial» da navegação esquerda',
        explore: 'Oculta o link «Explorar» da navegação esquerda',
        notifications: 'Oculta o link «Notificações» da navegação esquerda',
        messages: 'Oculta o link «Chat» (mensagens diretas) da navegação esquerda',
        calls: 'Oculta o link «Chamadas» da navegação esquerda',
        history: 'Oculta o link «Histórico» da navegação esquerda',
        creatorStudio: 'Oculta o link «Creator Studio» da navegação esquerda',
        articles: 'Oculta o link «Artigos» da navegação esquerda',
        profile: 'Oculta o link do seu «Perfil» na navegação esquerda',
        more: 'Oculta o menu «Mais», incluindo o acesso às Configurações do X',
        postButton: 'Oculta o botão grande «Postar» abaixo da navegação esquerda',
      },
      exportDigestCopyBtn: 'Copiar Markdown',
      exportDigestDownloadBtn: 'Baixar .md',
      exportDigestCopiedToast: (n) => `Resumo Markdown copiado (${n} posts)`,
      exportDigestDownloadedToast: (n) => `Resumo Markdown baixado (${n} posts)`,
      showSidebarNavTitle: 'Mostrar atalho de ajustes na barra esquerda do X',
      showSidebarNavDesc:
        'Exibe um atalho abaixo de Mais na navegação do X e o oculta automaticamente quando a altura for insuficiente para evitar barra de rolagem. Você sempre pode abrir pelo popup da extensão.',
    },
    fr: {
      popoverTitle: 'Diagnostic X-Ray du post',
      publishedAgo: (t) => `Publié il y a ${t}`,
      metricVelocity: 'Vélocité',
      metricReach: 'Portée / Abonnés',
      metricBookmarkRatio: 'Signets / Likes',
      metricEngagementRate: 'Taux d’interaction',
      unwoundLinksTitle: 'Destination réelle des liens',
      directCleanLink: 'Lien direct (sans paramètre de parrainage)',
      affiliateParamTag: (h) => `Parrainage : ${h}`,
      actionMarkGem: '💎 Marquer auteur pépite',
      actionPinTopSignal: '📌 Épingler dans Top Signal',
      actionPinnedTopSignal: '📌 Épinglé',
      actionMute24h: '🔇 Masquer 24h',
      actionBlockDomain: (d) => `🚫 Bloquer ${d}`,
      pinnedSignalToast: 'Post épinglé dans Top Signal local',
      muted24hToast: (h) => `@${h} masqué pendant 24h`,
      blockedDomainToast: (d) => `Domaine ${d} bloqué`,
      dietLabel: (n, o, rt, r, l) =>
        `${n} dern. : Orig ${o}% · RT ${rt}% · Rép ${r}% ｜ Liens ${l}%`,
      deepCheckBtn: '🔍 Vérification approfondie',
      deepCheckingBtn: 'Vérification…',
      basedInLabel: (l) => `Basé en : ${l}`,
      createdInLabel: (l) => `Pays création : ${l}`,
      officialRenamesLabel: (c, last) =>
        `Changements @handle : ${c}${last ? ` (dern. ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue depuis : ${d}`,
      dormantTakeoverAlert:
        '⚠️ Ancien compte + Blue/renommages récents (rachat suspect)',
      tabControls: '🛡️ Contrôles',
      tabTopSignals: (c) => `🚀 Top Signal (${c})`,
      filterAll: 'Tous',
      filterBreakout: '🚀 Percée',
      filterGems: '💎 Pépites',
      filterLowReply: '🎯 Peu de rép.',
      filterPinned: '📌 Épinglés',
      emptyTopSignalsTitle: 'Aucune pépite capturée pour le moment',
      emptyTopSignalsDesc:
        'Les posts en percée et à fort taux de signets sont gardés localement 48h (jamais envoyés dans le cloud).',
      pinBtn: 'Épingler',
      unpinBtn: 'Épinglé',
      clearUnpinnedBtn: 'Vider non épinglés',
      localPrivacyNote: '100% local sur cet appareil · purge auto 48h',
      postXRaySectionTitle: 'Post X-Ray et barre de vélocité sous le nom',
      postXRaySectionDesc:
        'Affiche par défaut des badges compacts sous le nom uniquement lorsqu’un signal pertinent est détecté (cliquez pour voir vélocité, signets et liens), pour garder le fil épuré.',
      telemetryModeLabel: 'Affichage de la barre',
      telemetryModeAlwaysMain: 'Toujours sur les posts principaux',
      telemetryModeSignalsOnly: 'Uniquement sur signal actif (Recommandé)',
      telemetryModeOff: 'Désactivé',
      enablePositiveTitle: 'Mettre en avant percées rapides et pépites',
      enablePositiveDesc:
        'Illumine les posts <90m à forte traction et les contenus très enregistrés',
      sensitivityLabel: 'Sensibilité',
      sensitivityStrict: 'Sélectif (Top ~4%)',
      sensitivityBalanced: 'Équilibré',
      sensitivityBroad: 'Large',
      enableForensicTitle: 'Afficher les badges de transparence',
      enableForensicDesc:
        'Signale liens affiliés, réponses restreintes, citations anciennes et likes suspects',
      captureTopSignalsTitle: 'Enregistrer automatiquement dans Top Signal local',
      captureTopSignalsDesc:
        'Conserve jusqu’à 100 pépites localement pendant 48h contre les rafraîchissements accidentels',
      sniperReplyTitle: 'Bloquer les réponses bots ultra-rapides',
      sniperReplyDesc:
        'Replie les réponses envoyées quelques secondes après la publication originale',
      sniperMaxLatencyLabel: 'Délai max bot',
      sniperMaxLatencyUnit: 'sec',
      crossThreadDupTitle: 'Bloquer le copié-collé inter-fils',
      crossThreadDupDesc:
        'Intercepte les réponses identiques répétées dans plusieurs discussions',
      feedCleanerDiscoverMoreTitle: 'Supprimer « Discover more » en bas des fils',
      feedCleanerDiscoverMoreDesc:
        'Retire les recommandations sans rapport sous les réponses',
      feedCleanerWhoToFollowTitle: 'Supprimer les modules « Qui suivre » du flux',
      feedCleanerWhoToFollowDesc: 'Retire les suggestions de comptes insérées dans le fil',
      feedCleanerCommunitiesTitle: 'Supprimer les cartes « Communautés suggérées »',
      feedCleanerCommunitiesDesc: 'Retire les suggestions de communautés du fil',
      feedCleanerUpsellsTitle: 'Supprimer les cartes promo Premium du flux',
      feedCleanerUpsellsDesc: 'Retire les bannières d’abonnement insérées dans le fil',
      uiCleanSectionTitle: 'Mode minimaliste barre latérale X',
      uiCleanSectionDesc: 'Options pour masquer les panneaux latéraux (désactivées par défaut).',
      hideTrendsTitle: 'Masquer les Tendances dans la colonne droite',
      hideTrendsDesc: 'Masque le bloc Tendances et actualités à droite',
      hideWhoToFollowSidebarTitle: 'Masquer « Qui suivre » dans la colonne droite',
      hideWhoToFollowSidebarDesc: 'Masque les suggestions de comptes à droite',
      hideFloatingGrokTitle: 'Masquer le bouton flottant Grok',
      hideFloatingGrokDesc: 'Masque le bouton flottant Grok en bas à droite',
      communityNoteTitle: 'Note de la communauté',
      aiSlopReplyTitle: 'Filtrer les réponses IA standardisées',
      aiSlopReplyDesc:
        'Bloque les réponses IA à modèle fixe issues de petits comptes/bots rapides (épargne abonnements, auteur et réponses populaires)',
      hideLeftNavBloatTitle: 'Masquer les promos Grok / Premium à gauche',
      hideLeftNavBloatDesc:
        'Masque les liens Grok, Premium, Organisations vérifiées et Emplois du menu latéral gauche',
      defaultFollowingTabTitle: 'Ouvrir l’accueil sur l’onglet Abonnements',
      defaultFollowingTabDesc:
        'Bascule automatiquement /home vers Abonnements au premier chargement (respecte un retour manuel vers Pour vous)',
      hideRepostsInFollowingTitle: 'Masquer les reposts simples (Abonnements & Listes)',
      hideRepostsInFollowingDesc:
        'Masque les reposts purs (RT) tout en conservant les posts originaux et citations (QT)',
      hideSidebarPremiumTitle: 'Masquer la carte « S’abonner à Premium » à droite',
      hideSidebarPremiumDesc:
        'Masque la carte d’abonnement Premium / Certifié à droite',
      leftNavGroupTitle: 'Masquer individuellement des éléments du menu gauche',
      leftNavGroupDesc:
        'Dépliez pour masquer séparément Accueil, Explorer, Notifications, Chat, Profil, Plus ou Poster',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} masqués` : 'Tout affiché',
      leftNavGroupResetBtn: 'Tout afficher',
      leftNavItemTitles: {
        home: 'Masquer « Accueil » à gauche',
        explore: 'Masquer « Explorer » à gauche',
        notifications: 'Masquer « Notifications » à gauche',
        messages: 'Masquer « Chat » à gauche',
        calls: 'Masquer « Appels » à gauche',
        history: 'Masquer « Historique » à gauche',
        creatorStudio: 'Masquer « Creator Studio » à gauche',
        articles: 'Masquer « Articles » à gauche',
        profile: 'Masquer « Profil » à gauche',
        more: 'Masquer « Plus » à gauche',
        postButton: 'Masquer le bouton « Poster » à gauche',
      },
      leftNavItemDescs: {
        home: 'Masque le lien « Accueil » de la navigation de gauche',
        explore: 'Masque le lien « Explorer » de la navigation de gauche',
        notifications: 'Masque le lien « Notifications » de la navigation de gauche',
        messages: 'Masque le lien « Chat » (messages) de la navigation de gauche',
        calls: 'Masque le lien « Appels » de la navigation de gauche',
        history: 'Masque le lien « Historique » de la navigation de gauche',
        creatorStudio: 'Masque le lien « Creator Studio » de la navigation de gauche',
        articles: 'Masque le lien « Articles » de la navigation de gauche',
        profile: 'Masque le lien « Profil » de la navigation de gauche',
        more: 'Masque « Plus », y compris l’accès aux Paramètres de X',
        postButton: 'Masque le grand bouton « Poster » sous la navigation de gauche',
      },
      exportDigestCopyBtn: 'Copier Markdown',
      exportDigestDownloadBtn: 'Télécharger .md',
      exportDigestCopiedToast: (n) => `Synthèse Markdown copiée (${n} posts)`,
      exportDigestDownloadedToast: (n) => `Synthèse Markdown téléchargée (${n} posts)`,
      showSidebarNavTitle: 'Afficher le raccourci dans le menu gauche de X',
      showSidebarNavDesc:
        'Ajoute un bouton sous Plus dans la barre latérale de X et le masque automatiquement si la hauteur manque pour éviter une barre de défilement. Toujours accessible depuis le popup.',
    },
    de: {
      popoverTitle: 'Post-X-Ray-Diagnose',
      publishedAgo: (t) => `Vor ${t} veröffentlicht`,
      metricVelocity: 'Tempo',
      metricReach: 'Reichweite / Follower',
      metricBookmarkRatio: 'Lesezeichen / Likes',
      metricEngagementRate: 'Interaktionsrate',
      unwoundLinksTitle: 'Echte Ziel-URLs',
      directCleanLink: 'Direktlink (keine Referral-Parameter)',
      affiliateParamTag: (h) => `Referral: ${h}`,
      actionMarkGem: '💎 Als Top-Autor merken',
      actionPinTopSignal: '📌 In Top Signal anpinnen',
      actionPinnedTopSignal: '📌 Angepinnt',
      actionMute24h: '🔇 24h stumm',
      actionBlockDomain: (d) => `🚫 ${d} blockieren`,
      pinnedSignalToast: 'Post lokal in Top Signal angepinnt',
      muted24hToast: (h) => `@${h} für 24h stummgeschaltet`,
      blockedDomainToast: (d) => `Domain ${d} blockiert`,
      dietLabel: (n, o, rt, r, l) =>
        `Letzte ${n}: Orig ${o}% · RT ${rt}% · Antw ${r}% ｜ Links ${l}%`,
      deepCheckBtn: '🔍 Tiefenprüfung',
      deepCheckingBtn: 'Prüfe…',
      basedInLabel: (l) => `Standort: ${l}`,
      createdInLabel: (l) => `Registriert in: ${l}`,
      officialRenamesLabel: (c, last) =>
        `Offizielle Umbenennungen: ${c}${last ? ` (zuletzt ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue seit: ${d}`,
      dormantTakeoverAlert:
        '⚠️ Alt-Account + neues Blue/Umbenennungen (Verdacht auf Account-Kauf)',
      tabControls: '🛡️ Steuerung',
      tabTopSignals: (c) => `🚀 Top Signal (${c})`,
      filterAll: 'Alle',
      filterBreakout: '🚀 Ausbruch',
      filterGems: '💎 Mehrwert',
      filterLowReply: '🎯 Wenig Antw.',
      filterPinned: '📌 Angepinnt',
      emptyTopSignalsTitle: 'Noch keine Top-Signal-Posts erfasst',
      emptyTopSignalsDesc:
        'Frühe Ausbrüche und Posts mit hoher Speicherquote werden 48h lokal gesichert (kein Cloud-Upload).',
      pinBtn: 'Anpinnen',
      unpinBtn: 'Angepinnt',
      clearUnpinnedBtn: 'Ungepinnte leeren',
      localPrivacyNote: '100% lokal auf diesem Gerät · 48h Auto-Bereinigung',
      postXRaySectionTitle: 'Post-X-Ray & Tempo-Leiste unter dem Namen',
      postXRaySectionDesc:
        'Blendet standardmäßig nur bei aktiven Signalen kompakte Badges unter dem Namen ein (Klick öffnet Tempo-, Lesezeichen- & Link-Diagnose), damit normale Posts aufgeräumt bleiben.',
      telemetryModeLabel: 'Anzeigemodus der Leiste',
      telemetryModeAlwaysMain: 'Immer bei Haupt-Posts',
      telemetryModeSignalsOnly: 'Nur bei aktiven Signalen (Empfohlen)',
      telemetryModeOff: 'Aus',
      enablePositiveTitle: 'Frühe Ausbrüche & Mehrwert-Posts hervorheben',
      enablePositiveDesc:
        'Hebt <90m Ausbruchs-Posts und stark gespeicherte Beiträge grün hervor',
      sensitivityLabel: 'Empfindlichkeit',
      sensitivityStrict: 'Kuratiert (Top ~4%)',
      sensitivityBalanced: 'Ausgewogen',
      sensitivityBroad: 'Breit',
      enableForensicTitle: 'Transparenz- & Manipulationshinweise zeigen',
      enableForensicDesc:
        'Kennzeichnet Affiliate-Links, Antwortlimits, alte Zitate, Rage-Bait und auffällige Likes',
      captureTopSignalsTitle: 'Mehrwert-Posts lokal in Top Signal sichern',
      captureTopSignalsDesc:
        'Speichert bis zu 100 Top-Posts für 48h lokal gegen versehentliches Neuladen',
      sniperReplyTitle: 'Ultraschnelle Bot-Antworten blockieren',
      sniperReplyDesc:
        'Klappt Antworten ein, die wenige Sekunden nach dem Originalpost abgesetzt wurden',
      sniperMaxLatencyLabel: 'Max. Bot-Antwortzeit',
      sniperMaxLatencyUnit: 'Sek.',
      crossThreadDupTitle: 'Thread-übergreifendes Copy-Paste blockieren',
      crossThreadDupDesc:
        'Blockiert identische Spam-Antworten über mehrere Threads hinweg',
      feedCleanerDiscoverMoreTitle: '„Discover more“ am Thread-Ende entfernen',
      feedCleanerDiscoverMoreDesc:
        'Entfernt themenfremde Empfehlungen unterhalb der Kommentare',
      feedCleanerWhoToFollowTitle: 'Inline-„Wem folgen?“-Karten entfernen',
      feedCleanerWhoToFollowDesc: 'Entfernt Account-Vorschläge zwischen Posts',
      feedCleanerCommunitiesTitle: '„Vorgeschlagene Communities“ entfernen',
      feedCleanerCommunitiesDesc: 'Entfernt Community-Vorschlagskarten im Feed',
      feedCleanerUpsellsTitle: 'Premium-Upsell-Banner im Feed entfernen',
      feedCleanerUpsellsDesc: 'Entfernt Abo-Werbebanner aus dem Stream',
      uiCleanSectionTitle: 'Minimal-Schalter für X-Seitenleiste',
      uiCleanSectionDesc: 'Optionale Schalter zum Ausblenden äußerer Elemente (standardmäßig aus).',
      hideTrendsTitle: 'Trends in der rechten Seitenleiste ausblenden',
      hideTrendsDesc: 'Blendet Trends und News rechts aus',
      hideWhoToFollowSidebarTitle: '„Wem folgen?“ rechts ausblenden',
      hideWhoToFollowSidebarDesc: 'Blendet Account-Vorschläge in der rechten Spalte aus',
      hideFloatingGrokTitle: 'Schwebenden Grok-Button ausblenden',
      hideFloatingGrokDesc: 'Blendet den Grok-Button unten rechts aus',
      communityNoteTitle: 'Community-Hinweis',
      aiSlopReplyTitle: 'Schablonenhafte KI-Antworten filtern',
      aiSlopReplyDesc:
        'Erkennt typische KI-Floskeln + Aufzählungsvorlagen von kleinen/schnellen Konten (schützt Gefolgte, Autor & beliebte Antworten)',
      hideLeftNavBloatTitle: 'Grok / Premium-Links links ausblenden',
      hideLeftNavBloatDesc:
        'Blendet Grok-, Premium-, Verifizierte-Org- und Jobs-Einträge in der linken Seitenleiste aus',
      defaultFollowingTabTitle: 'Startseite standardmäßig auf „Folge ich“',
      defaultFollowingTabDesc:
        'Wechselt auf /home beim ersten Laden automatisch zu „Folge ich“ (respektiert manuellen Wechsel zu „Für dich“)',
      hideRepostsInFollowingTitle: 'Reine Reposts in „Folge ich“ & Listen ausblenden',
      hideRepostsInFollowingDesc:
        'Entfernt reine Reposts (RTs), behält Originalposts und Zitatposts (QTs)',
      hideSidebarPremiumTitle: '„Premium abonnieren“-Karte rechts ausblenden',
      hideSidebarPremiumDesc:
        'Blendet die Premium- / Verifiziert-Abo-Werbekarte in der rechten Spalte aus',
      leftNavGroupTitle: 'Einzelne Einträge der linken Navigation ausblenden',
      leftNavGroupDesc:
        'Aufklappen, um Startseite, Entdecken, Mitteilungen, Chat, Profil, Mehr oder Posten gezielt auszublenden',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `${hidden} / ${total} ausgeblendet` : 'Alle sichtbar',
      leftNavGroupResetBtn: 'Alle anzeigen',
      leftNavItemTitles: {
        home: '„Startseite“ links ausblenden',
        explore: '„Entdecken“ links ausblenden',
        notifications: '„Mitteilungen“ links ausblenden',
        messages: '„Chat“ links ausblenden',
        calls: '„Anrufe“ links ausblenden',
        history: '„Verlauf“ links ausblenden',
        creatorStudio: '„Creator Studio“ links ausblenden',
        articles: '„Artikel“ links ausblenden',
        profile: '„Profil“ links ausblenden',
        more: '„Mehr“ links ausblenden',
        postButton: '„Posten“-Button links ausblenden',
      },
      leftNavItemDescs: {
        home: 'Blendet den Link „Startseite“ in der linken Navigation aus',
        explore: 'Blendet den Link „Entdecken“ in der linken Navigation aus',
        notifications: 'Blendet den Link „Mitteilungen“ in der linken Navigation aus',
        messages: 'Blendet den „Chat“-Link (DMs) in der linken Navigation aus',
        calls: 'Blendet den Link „Anrufe“ in der linken Navigation aus',
        history: 'Blendet den Link „Verlauf“ in der linken Navigation aus',
        creatorStudio: 'Blendet den Link „Creator Studio“ in der linken Navigation aus',
        articles: 'Blendet den Link „Artikel“ in der linken Navigation aus',
        profile: 'Blendet deinen „Profil“-Link in der linken Navigation aus',
        more: 'Blendet „Mehr“ samt Zugang zu den X-Einstellungen aus',
        postButton: 'Blendet den großen „Posten“-Button unter der Navigation aus',
      },
      exportDigestCopyBtn: 'Markdown kopieren',
      exportDigestDownloadBtn: '.md laden',
      exportDigestCopiedToast: (n) => `Markdown-Digest kopiert (${n} Posts)`,
      exportDigestDownloadedToast: (n) => `Markdown-Digest geladen (${n} Posts)`,
      showSidebarNavTitle: 'Einstellungs-Link in der linken X-Leiste zeigen',
      showSidebarNavDesc:
        'Zeigt einen Schnellzugriff unter Mehr in der X-Seitenleiste und blendet ihn bei geringer Höhe automatisch aus, um Scrollbalken zu vermeiden. Einstellungen bleiben immer über das Popup erreichbar.',
    },
    ru: {
      popoverTitle: 'X-Ray диагностика поста',
      publishedAgo: (t) => `Опубликовано ${t} назад`,
      metricVelocity: 'Скорость просмотров',
      metricReach: 'Охват / Подписчики',
      metricBookmarkRatio: 'Закладки / Лайки',
      metricEngagementRate: 'Вовлечённость',
      unwoundLinksTitle: 'Реальные адреса ссылок',
      directCleanLink: 'Прямая ссылка (без реферальных меток)',
      affiliateParamTag: (h) => `Реф-метка: ${h}`,
      actionMarkGem: '💎 Отметить ценного автора',
      actionPinTopSignal: '📌 Закрепить в Top Signal',
      actionPinnedTopSignal: '📌 Закреплено',
      actionMute24h: '🔇 Заглушить на 24ч',
      actionBlockDomain: (d) => `🚫 Скрыть ${d}`,
      pinnedSignalToast: 'Пост закреплён в локальном Top Signal',
      muted24hToast: (h) => `@${h} заглушен на 24ч`,
      blockedDomainToast: (d) => `Домен ${d} заблокирован`,
      dietLabel: (n, o, rt, r, l) =>
        `Посл. ${n}: Ориг ${o}% · РТ ${rt}% · Отв ${r}% ｜ Ссылки ${l}%`,
      deepCheckBtn: '🔍 Глубокая проверка',
      deepCheckingBtn: 'Проверка…',
      basedInLabel: (l) => `Регион аккаунта: ${l}`,
      createdInLabel: (l) => `Страна регистрации: ${l}`,
      officialRenamesLabel: (c, last) =>
        `Смен @handle: ${c}${last ? ` (посл. ${last})` : ''}`,
      verifiedSinceLabel: (d) => `Blue с: ${d}`,
      dormantTakeoverAlert:
        '⚠️ Старый аккаунт + свежий Blue/смены ника (возможна покупка аккаунта)',
      tabControls: '🛡️ Управление',
      tabTopSignals: (c) => `🚀 Топ-сигнал (${c})`,
      filterAll: 'Все',
      filterBreakout: '🚀 Взлёт',
      filterGems: '💎 Польза',
      filterLowReply: '🎯 Мало отв.',
      filterPinned: '📌 Закреплённые',
      emptyTopSignalsTitle: 'Ценных постов пока не найдено',
      emptyTopSignalsDesc:
        'Взлетающие посты и материалы с высокой долей закладок сохраняются локально на 48ч (без отправки в облако).',
      pinBtn: 'Закрепить',
      unpinBtn: 'Закреплено',
      clearUnpinnedBtn: 'Очистить незакреплённые',
      localPrivacyNote: '100% локально на устройстве · автоочистка через 48ч',
      postXRaySectionTitle: 'X-Ray поста и строка скорости под именем',
      postXRaySectionDesc:
        'По умолчанию показывает компактные метки под именем только при срабатывании сигналов (клик открывает скорость, закладки и проверку ссылок), оставляя обычные посты чистыми.',
      telemetryModeLabel: 'Режим строки метрик',
      telemetryModeAlwaysMain: 'Всегда у основных постов',
      telemetryModeSignalsOnly: 'Только при сигналах (Рекомендуется)',
      telemetryModeOff: 'Выкл',
      enablePositiveTitle: 'Подсвечивать ранний взлёт и ценные закладки',
      enablePositiveDesc:
        'Выделяет посты <90м с быстрым ростом и высокой долей сохранений',
      sensitivityLabel: 'Чувствительность',
      sensitivityStrict: 'Строгий отбор (~4%)',
      sensitivityBalanced: 'Баланс',
      sensitivityBroad: 'Широкий',
      enableForensicTitle: 'Показывать метки прозрачности',
      enableForensicDesc:
        'Раскрывает реф-ссылки, ограничение ответов, старые цитаты, байт на споры и накрутку лайков',
      captureTopSignalsTitle: 'Автосохранение находок в локальный Топ-сигнал',
      captureTopSignalsDesc:
        'Хранит до 100 ценных постов на устройстве 48ч на случай случайного обновления ленты',
      sniperReplyTitle: 'Блокировать мгновенные автоответы ботов',
      sniperReplyDesc:
        'Сворачивает ответы чужих аккаунтов, отправленные за считанные секунды после публикации поста',
      sniperMaxLatencyLabel: 'Макс. задержка бота',
      sniperMaxLatencyUnit: 'сек',
      crossThreadDupTitle: 'Блокировать межтредовую копипасту',
      crossThreadDupDesc:
        'Перехватывает одинаковые спам-ответы в разных ветках обсуждений',
      feedCleanerDiscoverMoreTitle: 'Убирать «Discover more» внизу веток ответов',
      feedCleanerDiscoverMoreDesc:
        'Удаляет нерелевантную алгоритмическую ленту после комментариев',
      feedCleanerWhoToFollowTitle: 'Убирать блоки «Кого читать» в ленте',
      feedCleanerWhoToFollowDesc: 'Удаляет карточки рекомендаций между постами',
      feedCleanerCommunitiesTitle: 'Убирать карточки «Рекомендуемые сообщества»',
      feedCleanerCommunitiesDesc: 'Удаляет блоки сообществ из ленты',
      feedCleanerUpsellsTitle: 'Убирать промо-баннеры Premium в ленте',
      feedCleanerUpsellsDesc: 'Удаляет карточки подписки внутри потока',
      uiCleanSectionTitle: 'Минимализм боковой панели X',
      uiCleanSectionDesc: 'Опции скрытия внешних блоков интерфейса X (по умолчанию выключены).',
      hideTrendsTitle: 'Скрыть «Актуальные темы» справа',
      hideTrendsDesc: 'Скрывает блок трендов и новостей в правой колонке',
      hideWhoToFollowSidebarTitle: 'Скрыть «Кого читать» справа',
      hideWhoToFollowSidebarDesc: 'Скрывает блок рекомендаций в правой колонке',
      hideFloatingGrokTitle: 'Скрыть плавающую кнопку Grok',
      hideFloatingGrokDesc: 'Скрывает плавающую кнопку чата Grok внизу справа',
      communityNoteTitle: 'Заметка сообщества',
      aiSlopReplyTitle: 'Фильтровать шаблонные ИИ-ответы',
      aiSlopReplyDesc:
        'Отсеивает типичные шаблоны ИИ-ботов от малых аккаунтов (сохраняет подписки, автора и популярные ответы)',
      hideLeftNavBloatTitle: 'Скрыть промо Grok / Premium в левом меню',
      hideLeftNavBloatDesc:
        'Скрывает пункты Grok, Premium, Verified Orgs и Jobs в левой панели навигации',
      defaultFollowingTabTitle: 'Открывать главную на вкладке «Подписки»',
      defaultFollowingTabDesc:
        'При первом открытии /home автоматически переключает на «Подписки» (не мешает ручному переходу в «Для вас»)',
      hideRepostsInFollowingTitle: 'Скрыть чистые репосты в Подписках и Списках',
      hideRepostsInFollowingDesc:
        'Убирает чистые репосты (RT), сохраняя оригинальные посты и цитаты (QT)',
      hideSidebarPremiumTitle: 'Скрыть карточку «Подписаться на Premium» справа',
      hideSidebarPremiumDesc:
        'Скрывает карточку подписки Premium / Verified справа',
      leftNavGroupTitle: 'Скрыть отдельные пункты левого меню',
      leftNavGroupDesc:
        'Раскройте, чтобы по отдельности скрывать Главную, Обзор, Уведомления, Чат, Профиль, Ещё или кнопку «Опубликовать»',
      leftNavGroupBadge: (hidden, total) =>
        hidden > 0 ? `Скрыто ${hidden} / ${total}` : 'Показаны все',
      leftNavGroupResetBtn: 'Показать все',
      leftNavItemTitles: {
        home: 'Скрыть «Главная» в левом меню',
        explore: 'Скрыть «Обзор» в левом меню',
        notifications: 'Скрыть «Уведомления» в левом меню',
        messages: 'Скрыть «Чат» в левом меню',
        calls: 'Скрыть «Звонки» в левом меню',
        history: 'Скрыть «История» в левом меню',
        creatorStudio: 'Скрыть «Creator Studio» в левом меню',
        articles: 'Скрыть «Статьи» в левом меню',
        profile: 'Скрыть «Профиль» в левом меню',
        more: 'Скрыть «Ещё» в левом меню',
        postButton: 'Скрыть кнопку «Опубликовать» в левом меню',
      },
      leftNavItemDescs: {
        home: 'Скрывает ссылку «Главная» в левой навигации',
        explore: 'Скрывает ссылку «Обзор» в левой навигации',
        notifications: 'Скрывает ссылку «Уведомления» в левой навигации',
        messages: 'Скрывает ссылку «Чат» (личные сообщения) в левой навигации',
        calls: 'Скрывает ссылку «Звонки» в левой навигации',
        history: 'Скрывает ссылку «История» в левой навигации',
        creatorStudio: 'Скрывает ссылку «Creator Studio» в левой навигации',
        articles: 'Скрывает ссылку «Статьи» в левой навигации',
        profile: 'Скрывает ссылку на ваш «Профиль» в левой навигации',
        more: 'Скрывает меню «Ещё», включая путь к настройкам X',
        postButton: 'Скрывает большую кнопку «Опубликовать» под левой навигацией',
      },
      exportDigestCopyBtn: 'Копировать Markdown',
      exportDigestDownloadBtn: 'Скачать .md',
      exportDigestCopiedToast: (n) => `Markdown-дайджест скопирован (${n} постов)`,
      exportDigestDownloadedToast: (n) => `Markdown-дайджест скачан (${n} постов)`,
      showSidebarNavTitle: 'Показывать кнопку настроек в левом меню X',
      showSidebarNavDesc:
        'Добавляет кнопку под «Ещё» в левой панели X и автоматически скрывает её при нехватке высоты, чтобы не появлялась полоса прокрутки. Настройки всегда доступны через всплывающее окно расширения.',
    },
  };

export function getPostXRayUiMessages(
  setting?: UILocaleSetting
): PostXRayUiMessages {
  const locale = resolveLocale(setting ?? getActiveLocaleSetting());
  return POST_XRAY_UI_LOCALES[locale] ?? POST_XRAY_UI_LOCALES.en;
}

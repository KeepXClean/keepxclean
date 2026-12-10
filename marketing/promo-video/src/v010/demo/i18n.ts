export interface DemoReply {
  id: string;
  name: string;
  handle: string;
  avatarBg: string;
  initials: string;
  time: string;
  text: string;
  timestamp?: string;
  likes: number;
  isOp?: boolean;
  isPaginated?: boolean;
  isSpam?: boolean;
}

export interface DemoStepCaption {
  tag: string;
  text: string;
}

export interface DemoCopy {
  isZh: boolean;
  // Chrome & X shell
  xNav: string[];
  xPostBtn: string;
  xTabForYou: string;
  xTabFollowing: string;
  xSearchPlaceholder: string;
  xTrendsTitle: string;
  xTrends: Array<{ cat: string; title: string; count: string }>;
  xWhoTitle: string;
  xFollowBtn: string;
  // Feed tweets
  tweetAbove: {
    name: string;
    handle: string;
    time: string;
    avatarBg: string;
    initials: string;
    text: string;
    stats: [string, string, string, string];
  };
  videoTweet: {
    name: string;
    handle: string;
    time: string;
    avatarBg: string;
    initials: string;
    text: string;
    stats: [string, string, string, string];
  };
  photoTweet: {
    name: string;
    handle: string;
    time: string;
    avatarBg: string;
    initials: string;
    text: string;
    stats: [string, string, string, string];
    alt1: string;
    alt2: string;
  };
  textTweet: {
    name: string;
    handle: string;
    time: string;
    avatarBg: string;
    initials: string;
    text: string;
    stats: [string, string, string, string];
    noteHint: string;
  };
  gifTweet: {
    name: string;
    handle: string;
    time: string;
    avatarBg: string;
    initials: string;
    text: string;
    stats: [string, string, string, string];
  };
  // Exact KeepXClean v0.10.0 UI strings
  qpTitle: string;
  qpStepHint: string;
  toolbarBgTab: string;
  toolbarCleanUrl: string;
  toolbarCopyMd: string;
  placeholderVideo: string;
  placeholderPhoto: string;
  dockBackBtn: string;
  autoUnmuteToast: string;
  dockCopyFrame: string;
  dockOsPip: string;
  dockFullscreen: string;
  dockShrink: string;
  dockCopyOrig: string;
  repliesTitle: string;
  hiddenSpamPill: string;
  filters: Array<{ key: 'all' | 'top' | 'op' | 'media' | 'links'; label: string; count?: string }>;
  replies: DemoReply[];
  loadMoreBtn: string;
  onDemandReplyBtn: string;
  blockUndoToast: string;
  footerHint: string;
  // Interactive cursor / action tags
  rightClickLabel: string;
  rightClickCloseLabel: string;
  wheelZoomLabel: string;
  keyJPhoto: string;
  keyRightSlide: string;
  keyJText: string;
  keyJGif: string;
  // Factual single-line demo subtitles (Screen Studio style)
  steps: DemoStepCaption[];
  // Quiet closing card
  endSubtitle: string;
  endCta: string;
  endMeta: string;
}

export const DEMO_COPY: Record<'zh' | 'en', DemoCopy> = {
  zh: {
    isZh: true,
    xNav: ['主页', '探索', '通知', '私信', '书签', '个人资料'],
    xPostBtn: '发帖',
    xTabForYou: '为你推荐',
    xTabFollowing: '正在关注',
    xSearchPlaceholder: '搜索',
    xTrendsTitle: '正在发生',
    xTrends: [
      { cat: '科技 · 热门', title: '桌面工作流搭建', count: '1.8 万帖子' },
      { cat: '摄影 · 趋势', title: '京都黄昏街拍', count: '9,420 帖子' },
      { cat: '开源 · 热门', title: 'Chrome 扩展体验优化', count: '6,150 帖子' },
    ],
    xWhoTitle: '推荐关注',
    xFollowBtn: '关注',
    tweetAbove: {
      name: '顾远 · 独立开发',
      handle: '@guyuan_dev',
      time: '42分钟',
      avatarBg: '#3b82f6',
      initials: '顾',
      text: '整理完今年最常用的几款效率插件，最大的共同点就是：不打断心流，用完即走。',
      stats: ['19', '43', '312', '1.8万'],
    },
    videoTweet: {
      name: '林深 · 桌面与影像',
      handle: '@linshen_studio',
      time: '12分钟',
      avatarBg: '#13865f',
      initials: '林',
      text: '拍了一段新工作台的 2 分钟实测，01:23 的窗边日落和镜头特写是我最喜欢的一段。',
      stats: ['48', '126', '1.2千', '4.2万'],
    },
    photoTweet: {
      name: '周远 · 胶片笔记',
      handle: '@zhouyuan_photo',
      time: '28分钟',
      avatarBg: '#0ea5e9',
      initials: '周',
      text: '京都傍晚散步随手拍的两张，傍晚五点半的光线刚好打在八坂塔和苔藓庭院上。',
      stats: ['34', '215', '2.8千', '9.6万'],
      alt1: 'ALT · 京都黄昏木造街巷与远处五重塔，湿润石板路反射暖色夕阳。',
      alt2: 'ALT · 京都传统木造缘侧回廊望向苔藓庭院、枯山水与锦鲤池塘。',
    },
    textTweet: {
      name: 'Kira · 产品观察',
      handle: '@kira_notes',
      time: '36分钟',
      avatarBg: '#8b5cf6',
      initials: 'K',
      text: '好的浏览器工具应该足够克制：平时完全隐身，只在你想看大视频、放大原图或扫一眼评论时立刻出现，关掉后也不破坏你原来的滚动位置。',
      stats: ['27', '89', '940', '2.1万'],
      noteHint: '纯文字帖自动居中排版 · 继续按 J 遇到媒体帖将自动切回分栏剧场',
    },
    gifTweet: {
      name: '东京雨夜档案',
      handle: '@tokyo_rain_log',
      time: '1小时',
      avatarBg: '#0f766e',
      initials: '雨',
      text: '下班路过街角咖啡馆拍到的一小段窗边雨滴循环，配着热拿铁能发呆十分钟。',
      stats: ['22', '164', '1.9千', '5.3万'],
    },
    qpTitle: '快速预览',
    qpStepHint: 'J / K 切上下条',
    toolbarBgTab: '后台打开',
    toolbarCleanUrl: '纯净链接',
    toolbarCopyMd: '复制 Markdown',
    placeholderVideo: '正在左侧剧场播放',
    placeholderPhoto: '正在左侧剧场看图（2 张）',
    dockBackBtn: '收回正文',
    autoUnmuteToast: '已自动取消静音',
    dockCopyFrame: '截帧',
    dockOsPip: '画中画',
    dockFullscreen: '全屏',
    dockShrink: '收起',
    dockCopyOrig: '复制原图',
    repliesTitle: '净化评论',
    hiddenSpamPill: '已折叠 27 条引流/水军',
    filters: [
      { key: 'all', label: '全部', count: '18' },
      { key: 'top', label: '按高赞' },
      { key: 'op', label: '仅看作者', count: '2' },
      { key: 'media', label: '含媒体', count: '3' },
      { key: 'links', label: '含外链', count: '4' },
    ],
    replies: [
      {
        id: 'r1',
        name: '陈默 · 前端',
        handle: '@chenmo_ui',
        avatarBg: '#2563eb',
        initials: '陈',
        time: '8分钟',
        text: '空降 01:23 ！窗边夕阳和相机特写这段质感太绝了。',
        timestamp: '01:23',
        likes: 428,
      },
      {
        id: 'r2',
        name: '林深 · 桌面与影像',
        handle: '@linshen_studio',
        avatarBg: '#13865f',
        initials: '林',
        time: '6分钟',
        text: '补充一下器材：01:23 这段是 FX3 + 35mm 1.4 拍的，窗边自然光直出。',
        likes: 186,
        isOp: true,
      },
      {
        id: 'r3',
        name: '副业引流bot',
        handle: '@promo_bot',
        avatarBg: '#ef4444',
        initials: '广',
        time: '5分钟',
        text: '私信回复 666 免费领取全套爆款模板，前 50 名有效…',
        likes: 12,
        isSpam: true,
      },
      {
        id: 'r4',
        name: '苏夏 · Design',
        handle: '@suxia_ds',
        avatarBg: '#db2777',
        initials: '苏',
        time: '3分钟',
        text: '这个原木桌面配羊毛毡垫太耐看了，求问键盘轴体！',
        likes: 94,
        isPaginated: true,
      },
    ],
    loadMoreBtn: '加载更多净化评论',
    onDemandReplyBtn: '点击加载净化评论（按需请求）',
    blockUndoToast: '已一键拉黑 @promo_bot · 撤销',
    footerHint: '右键 / Esc 关闭 · Shift + 右键打开浏览器菜单',
    rightClickLabel: '右键视频',
    rightClickCloseLabel: '右键关闭',
    wheelZoomLabel: '滚轮放大',
    keyJPhoto: '下一条（自动进大图分栏）',
    keyRightSlide: '切换第 2 张原图',
    keyJText: '纯文字帖（自动居中）',
    keyJGif: '遇到 GIF（自动续接分栏）',
    steps: [
      { tag: '主页', text: '正常刷 X 时间线，看到一条想看的视频帖' },
      { tag: '右键视频', text: '右键直接打开左右分栏：左侧大屏出声播放，右侧同步滑评论' },
      { tag: '拖拽中缝', text: '按住中间分隔条，自由调节左侧视频与右侧评论宽度' },
      { tag: '时间戳跳转', text: '点击评论里的 01:23，左侧视频直接跳到对应画面' },
      { tag: '评论工具', text: '0-API 本地筛选高赞/作者、翻页加载，悬停点赞或一键拉黑' },
      { tag: '按 J 切帖', text: '按 J 切到下一条多图帖，自动进大图分栏，滚轮放大 & 方向键切图' },
      { tag: '连续浏览', text: '继续按 J：纯文字自动居中，遇到 GIF / 视频自动切回分栏' },
      { tag: '右键关闭', text: '再按右键一步关闭，X 主页稳停在原位，进度 0px 不丢失' },
    ],
    endSubtitle: 'Quick Peek · 统一多媒体分栏剧场',
    endCta: 'Chrome / Firefox 免费安装',
    endMeta: 'keepxclean.com  ·  仅 2 项基础权限  ·  开源免费',
  },

  en: {
    isZh: false,
    xNav: ['Home', 'Explore', 'Notifications', 'Messages', 'Bookmarks', 'Profile'],
    xPostBtn: 'Post',
    xTabForYou: 'For you',
    xTabFollowing: 'Following',
    xSearchPlaceholder: 'Search',
    xTrendsTitle: "What's happening",
    xTrends: [
      { cat: 'Tech · Trending', title: 'Desk Setup Workflow', count: '18.4K posts' },
      { cat: 'Photography', title: 'Kyoto Golden Hour', count: '9,420 posts' },
      { cat: 'Open Source', title: 'Browser UX Tools', count: '6,150 posts' },
    ],
    xWhoTitle: 'Who to follow',
    xFollowBtn: 'Follow',
    tweetAbove: {
      name: 'Evan Gu',
      handle: '@guyuan_dev',
      time: '42m',
      avatarBg: '#3b82f6',
      initials: 'EG',
      text: 'The best browser extensions stay invisible until the exact second you need them, then get right back out of your way.',
      stats: ['19', '43', '312', '18K'],
    },
    videoTweet: {
      name: 'Lin Shen · Studio',
      handle: '@linshen_studio',
      time: '12m',
      avatarBg: '#13865f',
      initials: 'LS',
      text: 'Quick 2-minute tour of the new desk setup — my favorite sunset camera shot is at 01:23.',
      stats: ['48', '126', '1.2K', '42K'],
    },
    photoTweet: {
      name: 'Zhou Yuan · Photo',
      handle: '@zhouyuan_photo',
      time: '28m',
      avatarBg: '#0ea5e9',
      initials: 'ZY',
      text: 'Two frames from a late afternoon walk in Kyoto — golden hour hit the pagoda and moss garden just right.',
      stats: ['34', '215', '2.8K', '96K'],
      alt1: 'ALT · Golden-hour Kyoto wooden street with glowing lanterns and a five-story pagoda.',
      alt2: 'ALT · Traditional Kyoto wooden engawa veranda framing a moss garden and koi pond.',
    },
    textTweet: {
      name: 'Kira · Product Notes',
      handle: '@kira_notes',
      time: '36m',
      avatarBg: '#8b5cf6',
      initials: 'KR',
      text: 'A great X reading tool should never make you lose your place in the feed. Open big media side-by-side with replies, skim through, and close right back where you were.',
      stats: ['27', '89', '940', '21K'],
      noteHint: 'Text-only posts center automatically · Press J to auto-resume Split-Theatre on media',
    },
    gifTweet: {
      name: 'Tokyo Rain Log',
      handle: '@tokyo_rain_log',
      time: '1h',
      avatarBg: '#0f766e',
      initials: 'TR',
      text: 'Caught this short rainy coffee shop window loop on the walk home tonight.',
      stats: ['22', '164', '1.9K', '53K'],
    },
    qpTitle: 'Quick Peek',
    qpStepHint: 'J / K next · prev',
    toolbarBgTab: 'Bg Tab',
    toolbarCleanUrl: 'Clean URL',
    toolbarCopyMd: 'Copy Markdown',
    placeholderVideo: 'Playing in Split-Theatre',
    placeholderPhoto: 'Viewing in Photo Theatre (2)',
    dockBackBtn: 'Dock back',
    autoUnmuteToast: 'Auto-unmuted',
    dockCopyFrame: 'Frame',
    dockOsPip: 'PiP',
    dockFullscreen: 'Full',
    dockShrink: 'Shrink',
    dockCopyOrig: 'Copy 4K',
    repliesTitle: 'Purified Replies',
    hiddenSpamPill: '27 bots / spam hidden',
    filters: [
      { key: 'all', label: 'All', count: '18' },
      { key: 'top', label: 'Top' },
      { key: 'op', label: 'OP', count: '2' },
      { key: 'media', label: 'Media', count: '3' },
      { key: 'links', label: 'Links', count: '4' },
    ],
    replies: [
      {
        id: 'r1',
        name: 'Chen Mo · UI',
        handle: '@chenmo_ui',
        avatarBg: '#2563eb',
        initials: 'CM',
        time: '8m',
        text: 'Jump to 01:23 — that golden-hour window shot looks incredible.',
        timestamp: '01:23',
        likes: 428,
      },
      {
        id: 'r2',
        name: 'Lin Shen · Studio',
        handle: '@linshen_studio',
        avatarBg: '#13865f',
        initials: 'LS',
        time: '6m',
        text: 'Gear note: the 01:23 clip was shot on FX3 + 35mm f/1.4 in natural sunset light.',
        likes: 186,
        isOp: true,
      },
      {
        id: 'r3',
        name: 'Promo Bot',
        handle: '@promo_bot',
        avatarBg: '#ef4444',
        initials: 'PB',
        time: '5m',
        text: 'DM "FREE" for my 100x growth template bundle, first 50 only...',
        likes: 12,
        isSpam: true,
      },
      {
        id: 'r4',
        name: 'Suxia · Design',
        handle: '@suxia_ds',
        avatarBg: '#db2777',
        initials: 'SX',
        time: '3m',
        text: 'Love the walnut desk + felt mat pairing — what switches are in that board?',
        likes: 94,
        isPaginated: true,
      },
    ],
    loadMoreBtn: 'Load more purified replies',
    onDemandReplyBtn: 'Click to load purified replies (on-demand)',
    blockUndoToast: 'Blocked @promo_bot · Undo',
    footerHint: 'Right-click / Esc to close · Shift + Right-click for browser menu',
    rightClickLabel: 'Right-click',
    rightClickCloseLabel: 'Right-click to close',
    wheelZoomLabel: 'Scroll zoom',
    keyJPhoto: 'Next post → Photo Split-Theatre',
    keyRightSlide: 'Next 4K photo (2 / 2)',
    keyJText: 'Text post → Centered view',
    keyJGif: 'GIF post → Auto Split-Theatre',
    steps: [
      { tag: 'X Feed', text: 'Browsing x.com/home as usual and spotting a video post' },
      { tag: 'Right-click', text: 'Right-click the video → opens Split-Theatre: watch large while scrolling replies' },
      { tag: 'Resize', text: 'Drag the center divider to adjust video & replies width freely' },
      { tag: 'Timestamp', text: 'Click 01:23 in a reply → video jumps directly to that exact scene' },
      { tag: 'Replies', text: 'Filter replies locally (Top / OP), paginate, hover to Like or 1-click Block' },
      { tag: 'Press J', text: 'Press J for the next photo post → Photo Split-Theatre opens (wheel zoom & arrow keys)' },
      { tag: 'Keep Pressing J', text: 'Text posts center cleanly; media & GIF posts auto-resume Split-Theatre' },
      { tag: 'Close', text: 'Right-click to close — right back on X with 0px scroll lost' },
    ],
    endSubtitle: 'Quick Peek · Unified Media Split-Theatre',
    endCta: 'Free for Chrome & Firefox',
    endMeta: 'keepxclean.com  ·  Only 2 permissions  ·  Open Source',
  },
};

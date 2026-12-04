import type { Tw } from './tweet';

export type Locale = 'zh' | 'en';

export interface SpamCardData {
  tw: Tw;
  label: string;
  tagKind: 'sniper' | 'blue' | 'dup' | 'impersonator';
  compareReal?: string;
  dhashScore?: string;
}

export interface CleanReplyData {
  tw: Tw;
  protectBadge: string;
  likes: string;
}

export interface CopyBundle {
  locale: Locale;
  isZh: boolean;
  versionPill: string;
  noise: {
    kicker: string;
    words: string[];
    enough: string;
    cards: Tw[];
  };
  reveal: {
    taglineTop: string;
    taglineAccent: string;
  };
  clean: {
    kicker: string;
    tabTitle: string;
    postHeader: string;
    op: Tw;
    captions: { headline: string; accent: string; sub: string }[];
    spamRows: SpamCardData[];
    goodRows: CleanReplyData[];
    filteredPrefix: string;
    showBtn: string;
    compareBtn: string;
    feedCleanerLabel: string;
    feedCleanerStripped: string;
    badgeLabel: string;
  };
  xray: {
    kicker: string;
    captions: { headline: string; accent: string; sub: string }[];
    normalPost: Tw;
    normalClutterBadge: string;
    gemPost: Tw & {
      velocity: string;
      reach: string;
      saveRatio: string;
      engRate: string;
      domain: string;
    };
    signalRising: string;
    signalHighSave: string;
    popoverTitle: string;
    publishedAgo: string;
    mVelocity: string;
    mReach: string;
    mSaveRatio: string;
    mEngRate: string;
    forensicTitle: string;
    affiliateBadge: string;
    renameAlert: string;
    deepCheckResult: string;
    tagBtn: string;
    notebookTitle: string;
    notebookPrivateHint: string;
    presetGem: string;
    presetClown: string;
    presetAi: string;
    presetWatch: string;
    memoText: string;
    savedToast: string;
    radarTitle: string;
    radarSubtitle: string;
    radarItems: { badge: string; author: string; excerpt: string; metric: string }[];
  };
  quickPeek: {
    kicker: string;
    stepBadges: [string, string, string, string, string];
    captions: [string, string, string, string, string];
    scrollIndicator: string;
    rightClickHint: string;
    windowTitle: string;
    zeroMsBadge: string;
    videoTitle: string;
    videoSub: string;
    postAuthor: Tw;
    cleanRepliesTitle: string;
    hiddenSpamBar: string;
    replies: Tw[];
    pipPlayingHere: string;
    pipExpand: string;
    pipRestore: string;
    pipFullscreen: string;
    pipBack: string;
    splitTheatreTag: string;
    scrollPreservedToast: string;
    rightClickCloseHint: string;
  };
  trust: {
    speedLine1: string;
    speedLine2: string;
    speedChips: string[];
    gridKicker: string;
    gridHeadline: string;
    gridAccent: string;
    tiles: { big: string; title: string; sub: string; highlight?: boolean }[];
  };
  outro: {
    headline: string;
    cta: string;
    sublineLeft: string;
    sublineMid: string;
    sublineRight: string;
  };
}

const av = (bg: string, fg: string, initials: string) => ({ bg, fg, initials });

export const COPY: Record<Locale, CopyBundle> = {
  zh: {
    locale: 'zh',
    isZh: true,
    versionPill: 'v0.7 全面进化',
    noise: {
      kicker: '你每天刷 X 都在忍受',
      words: ['低粉蓝标水军', '2秒抢评 Bot', '盗头像高仿号', '隐藏返佣暗链', '进贴返回迷路', '全网复读灌水'],
      enough: '够了。',
      cards: [
        { name: '币圈百倍冲土狗 💎', handle: '@sol_100x_gem', badge: 'blue', text: '🚨 下一个千倍币已发车！合约 7xKX…gAsU 速进电报群 🚀🚀', avatar: av('#E0E7FF', '#4F46E5', '币') },
        { name: 'AI 副业变现课', handle: '@ai_hustle_bot', badge: 'blue', text: '评论区扣「1」+ 转发，私信免费发你 999 个提示词大礼包 🎁👇', avatar: av('#FEF3C7', '#B45309', 'AI') },
        { name: '秒评机器人 #884', handle: '@sniper_reply_09', badge: 'blue', time: '发帖后 1.8s', text: '说得太对了！很有启发，已收藏转发 🔥🔥🔥', avatar: av('#FEE2E2', '#B91C1C', '秒') },
        { name: '林墨 Design', handle: '@linmo_des1gn', badge: 'blue', text: '🎁 感谢支持！前 500 名私信领全套源文件和空投 👉 t.me/claim_fake', avatar: { bg: '', fg: '', logo: true } },
        { name: 'CloudScale GPU', handle: '@cloudscale_ad', badge: 'gold', promoted: true, text: '⚡️ 限时领取 $500 免费算力额度，30 秒一键部署大模型。', avatar: av('#0F172A', '#38BDF8', '☁') },
        { name: '复读机矩阵 03', handle: '@copy_matrix_03', badge: 'blue', text: '确实是这样，深度好文必须点赞支持一下 👍', avatar: av('#FCE7F3', '#BE185D', '复') },
        { name: '互粉涨粉列车', handle: '@f4f_train_cn', badge: 'blue', text: '互关秒回 💯 诚信互粉不取关 #互粉 #Crypto #AI #Web3', avatar: av('#DCFCE7', '#15803D', '互') },
        { name: '返佣带单导师', handle: '@ref_alpha_pro', badge: 'blue', text: '我用这个交易所一周翻倍 👇 注册直达 t.co/x9k2?ref=vip888', avatar: av('#FFEDD5', '#C2410C', '佣') },
        { name: '营销号搬运工', handle: '@repost_farm', badge: 'blue', text: '震惊！2023 年这条旧闻今天又刷屏了，快看细节 👇👇', avatar: av('#E0F2FE', '#0369A1', '搬') },
        { name: 'AI 废话生成器', handle: '@gpt_slop_247', badge: 'blue', text: '当然！这是一个非常深刻的见解，体现了团队卓越的执行力 ✨', avatar: av('#F3E8FF', '#7E22CE', '废') },
        { name: '蓝标水军 409', handle: '@blue_farm_409', badge: 'blue', text: '哈哈哈太真实了 😂😂😂', avatar: av('#ECFCCB', '#4D7C0F', '水') },
        { name: '幸运抽奖君 🎉', handle: '@lucky_giveaway', badge: 'blue', text: '🎉 抽 3 台 iPhone！关注 + 转推 + @3位好友 马上开奖', avatar: av('#CCFBF1', '#0F766E', '抽') },
      ],
    },
    reveal: {
      taglineTop: '不只净空，',
      taglineAccent: '重造你的 X 刷推体验。',
    },
    clean: {
      kicker: '01 · 精准净空 + 高仿号雷达',
      tabTitle: '林墨在 X 上',
      postHeader: '帖子',
      op: {
        name: '林墨',
        handle: '@linmo_dev',
        time: '2小时',
        text: '刚把浏览器扩展重构完：纯本地拦截 X GraphQL，耗时压到 1ms 内，评论区瞬间清爽。分享几个核心设计细节 🧵',
        avatar: av('#DCFCE7', '#166534', '林'),
      },
      captions: [
        { headline: '水军、秒评 Bot', accent: '按拍秒折', sub: '低粉蓝标抢评 · 5秒内秒评狙击 · 跨贴复读去重' },
        { headline: '盗头像高仿骗子', accent: '全场景现形', sub: '混形字归一化 + 头像 dHash 指纹，直接并排对比真号' },
        { headline: '神评与干货连载', accent: '绝不误伤', sub: '高赞神回复豁免 · 作者自连载保护 · 官方 @grok 护航' },
      ],
      spamRows: [
        {
          tw: { name: '秒评机器人 #884', handle: '@sniper_bot_88', badge: 'blue', time: '1.8s', text: '太强了！深度好文，必须转发收藏 🔥🔥🔥', avatar: av('#FEE2E2', '#B91C1C', '秒') },
          label: '1.8s 秒评 Bot',
          tagKind: 'sniper',
        },
        {
          tw: { name: '林墨', handle: '@linmo_d3v', badge: 'blue', time: '15分', text: '🎁 感谢关注！私信我免费领 VIP 内部工具包 👉 t.me/linmo_fake', avatar: av('#DCFCE7', '#166534', '林') },
          label: '高仿号 · 头像 dHash 97% 相似',
          tagKind: 'impersonator',
          compareReal: '@linmo_dev',
          dhashScore: '97%',
        },
        {
          tw: { name: '币圈冲土狗', handle: '@gem_blue_991', badge: 'blue', time: '12分', text: '🔥 关注我，下个百倍 $SOL 金狗马上发车 🚀', avatar: av('#E0E7FF', '#4F46E5', '币') },
          label: '低粉蓝标水军',
          tagKind: 'blue',
        },
        {
          tw: { name: '复读矩阵号', handle: '@matrix_dup_04', badge: 'blue', time: '8分', text: '说得太对了，确实是这样，支持一下 👍', avatar: av('#FCE7F3', '#BE185D', '复') },
          label: '跨贴复读水军',
          tagKind: 'dup',
        },
      ],
      goodRows: [
        {
          tw: { name: '陈思远', handle: '@siyuan_arch', time: '1小时', text: '在 GraphQL 层直接过滤比 DOM 事后隐藏高明太多了，完全不会触发页面抖动。', avatar: av('#E2E8F0', '#334155', '陈') },
          protectBadge: '高赞神评豁免 · ♥ 142',
          likes: '142',
        },
        {
          tw: { name: '林墨', handle: '@linmo_dev', time: '2小时', text: '2/ 补充一个关键细节：用 Snowflake 真实发帖时间戳做滑动窗口，彻底避免翻旧帖误杀。', avatar: av('#DCFCE7', '#166534', '林') },
          protectBadge: '作者自连载保护',
          likes: '89',
        },
        {
          tw: { name: 'Grok', handle: '@grok', badge: 'gold', time: '45分', text: '本地解析响应体确实避免了额外网络请求，内存开销极低。', avatar: av('#0F172A', '#FFFFFF', 'G') },
          protectBadge: '官方 @grok 保护',
          likes: '64',
        },
      ],
      filteredPrefix: '已折叠',
      showBtn: '展开',
      compareBtn: '对比真号',
      feedCleanerLabel: '信息流净化',
      feedCleanerStripped: '已自动清除「发现更多 / 推荐关注 / 广告」',
      badgeLabel: '已净化',
    },
    xray: {
      kicker: '02 · 推文 X-Ray 透视 + 赛博记事本',
      captions: [
        { headline: '普通推文零打扰，', accent: '好内容自动亮灯', sub: '飙升爆款 · 高收藏干货 · 高曝低卷，自动收入本机 48h 雷达' },
        { headline: '一键展开 X-Ray', accent: '看穿所有隐藏套路', sub: '流速与收藏比诊断 · 揪出返佣暗链 · 查属地与改名' },
        { headline: '2 秒私人打标', accent: '赛博记事本永不上传', sub: '给大佬或营销号贴标签写备忘，纯本地随时回看' },
      ],
      normalPost: {
        name: '周小北',
        handle: '@xiaobei_daily',
        time: '18分',
        text: '中午楼下新开的咖啡店拿铁不错，下午继续写需求 ☕️',
        avatar: av('#E2E8F0', '#334155', '周'),
      },
      normalClutterBadge: '0px 零打扰',
      gemPost: {
        name: '苏明宇 · AI 工程笔记',
        handle: '@mingyu_ai',
        time: '38分',
        text: '实测 12 个本地 Agent 工作流框架后，整理了一份可直接抄作业的延迟与成本对比表 + 避坑清单，建议先马后看 👇',
        avatar: av('#DCFCE7', '#166534', '苏'),
        velocity: '1.6k/分',
        reach: '18.4× 破圈',
        saveRatio: '28.4% 收藏比',
        engRate: '6.8%',
        domain: 'agent-bench.dev',
      },
      signalRising: '🚀 飙升爆款',
      signalHighSave: '💎 高收藏干货',
      popoverTitle: '推文 X-Ray 诊断',
      publishedAgo: '38 分钟前发布',
      mVelocity: '传播流速',
      mReach: '浏览 / 粉丝',
      mSaveRatio: '收藏 / 点赞',
      mEngRate: '综合互动率',
      forensicTitle: '取证级透明揭露',
      affiliateBadge: '含推广返佣 ?via=promo',
      renameAlert: '历史改名 2 次',
      deepCheckResult: '属地: 日本 · 蓝标: 2024-05',
      tagBtn: '记事本打标',
      notebookTitle: '🔒 私人赛博记事本',
      notebookPrivateHint: '仅存本机 · 永不上传服务器',
      presetGem: '💎 宝藏大佬',
      presetClown: '🤡 杠精小丑',
      presetAi: '🤖 AI 矩阵',
      presetWatch: '👀 持续观察',
      memoText: '长文实测干货极密，出新必看',
      savedToast: '已保存到私人赛博记事本',
      radarTitle: '48h 本机高价值雷达',
      radarSubtitle: '自动捕获 · 绝不上云',
      radarItems: [
        { badge: '🚀 飙升', author: '@mingyu_ai', excerpt: '12 个 Agent 框架实测对比清单', metric: '1.6k/分' },
        { badge: '💎 高收藏', author: '@design_lab', excerpt: '60 个超细腻微交互 CSS 配方', metric: '34% 收藏' },
        { badge: '🎯 低内卷', author: '@indie_ken', excerpt: '出海 SaaS 首月破万美金复盘', metric: '42k 浏览' },
      ],
    },
    quickPeek: {
      kicker: '03 · 右键原地速览 + 悬浮分屏影院',
      stepBadges: ['① 右键任意推文', '② 原地弹窗 · 0ms 续播', '③ 刷评论自动左浮画中画', '④ 一键展开分屏影院', '⑤ 右键即关 · 位置不丢'],
      captions: [
        '不用点进详情页，右键原地弹出速览窗',
        '视频 0.0ms 无缝续播 + 自动净化评论区',
        '往下刷评论，视频丝滑飞到左侧吸顶悬浮',
        '一键点击「展开」，瞬间切换全高分屏影院',
        '右键图片/视频直接关窗，原时间线一像素不丢',
      ],
      scrollIndicator: '时间线位置 #42（已锁定）',
      rightClickHint: '右键速览',
      windowTitle: '快速预览 · Quick Peek',
      zeroMsBadge: '0.0ms 无缝续播',
      videoTitle: 'KeepXClean 引擎实测 · 120 FPS',
      videoSub: '实时解析演示',
      postAuthor: {
        name: '林墨',
        handle: '@linmo_dev',
        time: '12分',
        text: '用 Shadow DOM + captureStream 做了个右键速览窗：刷评论时视频自动飞到左侧吸顶悬浮，点展开就是分屏影院，全程 0ms 不中断 🎬',
        avatar: av('#DCFCE7', '#166534', '林'),
      },
      cleanRepliesTitle: '已净化评论 · 仅展示真实讨论',
      hiddenSpamBar: '🛡️ 已自动拦截并折叠 14 条水军与抢评 Bot',
      replies: [
        { name: '阿杰', handle: '@ajie_codes', time: '9分', text: '一边看长视频一边滚评论区太爽了，X 原生居然一直不做这个！', avatar: av('#E0F2FE', '#0369A1', '杰') },
        { name: 'Mia', handle: '@mia_product', time: '6分', text: '最绝的是右键直接关闭弹窗，而且原时间线一像素都没跳动 🙌', avatar: av('#FEF3C7', '#B45309', 'M') },
        { name: '老陆', handle: '@lu_frontend', time: '3分', text: '分屏展开以后看代码演示视频 + 下面评论讨论，效率直接翻倍。', avatar: av('#F3E8FF', '#7E22CE', '陆') },
        { name: 'Kira', handle: '@kira_ux', time: '1分', text: '而且 4K 原图灯箱、一键复制整串 Thread 全塞进去了，离谱！', avatar: av('#DCFCE7', '#166534', 'K') },
      ],
      pipPlayingHere: '正在左侧悬浮播放',
      pipExpand: '展开分屏',
      pipRestore: '还原小窗',
      pipFullscreen: '全屏',
      pipBack: '回到视频',
      splitTheatreTag: '分屏影院模式 · Split-Theatre',
      scrollPreservedToast: '原时间线仍停留在 #42 · 0px 偏移',
      rightClickCloseHint: '右键即关',
    },
    trust: {
      speedLine1: '纯本地 GraphQL 引擎 · 每条推文处理耗时',
      speedLine2: '零额外接口轮询 · 60/120 FPS 丝滑滚动',
      speedChips: ['本地优先', '兼容 uBlock Origin Lite', '零页面闪烁'],
      gridKicker: '功能大爆发 · 权限零新增',
      gridHeadline: '硬核底座，',
      gridAccent: '绝不妥协。',
      tiles: [
        { big: '仅 2 项', title: '最小扩展权限', sub: '从 v0.1 到 v0.7 始终仅需 storage + alarms', highlight: true },
        { big: '45 条', title: '10 语种公共词库', sub: '支持一键内联例外词与离线 .kxc-pack 规则包' },
        { big: '24h / 7d', title: '定时静默防误杀', sub: '支持 24h / 7d / 30d 自动解禁，临时静默纯本机隔离' },
        { big: '沙盒回测', title: '规则试运行 + 战报', sub: '<1ms 本地回测任意规则，一键生成无隐私战报 PNG' },
        { big: '0 遥测', title: '无需注册 · 绝不追踪', sub: '无统计 SDK、记事本与信号雷达 100% 留存本机' },
        { big: 'MIT 开源', title: 'Chrome & Firefox', sub: '完全免费开放源码，商店一键安装即用', highlight: true },
      ],
    },
    outro: {
      headline: '把高信噪比的 X 还给自己。',
      cta: '免费添加到 Chrome / Firefox',
      sublineLeft: 'keepxclean.com',
      sublineMid: 'MIT 开源 · 仅 2 项权限',
      sublineRight: '10 国语言',
    },
  },

  en: {
    locale: 'en',
    isZh: false,
    versionPill: 'v0.7 Major Upgrade',
    noise: {
      kicker: 'Your X feed shouldn’t feel like this',
      words: ['Blue reply-guys.', '2s bot snipers.', 'Avatar clones.', 'Hidden ?ref= links.', 'Lost scroll spot.', 'Copy-paste spam.'],
      enough: 'Enough.',
      cards: [
        { name: 'CryptoGem Sniper 💎', handle: '@gem_sniper_sol', badge: 'blue', text: '🚨 NEXT 100x GEM on $SOL!! CA: 7xKX…gAsU — LFG 🚀🚀', avatar: av('#E0E7FF', '#4F46E5', 'CG') },
        { name: 'Growth Hacks & Tools', handle: '@growth_toolkit', badge: 'blue', text: 'Comment "AI" + RT and I’ll DM you 999 prompts for FREE 🎁👇', avatar: av('#FEF3C7', '#B45309', 'GH') },
        { name: 'Sniper Bot #884', handle: '@sniper_reply_09', badge: 'blue', time: '1.8s after post', text: 'So true!! Amazing insight, bookmarked and shared 🔥🔥🔥', avatar: av('#FEE2E2', '#B91C1C', 'SB') },
        { name: 'Mina Chen', handle: '@mina_des1gn', badge: 'blue', text: '🎁 Thanks for the support! DM me to claim free kit 👉 t.me/mina_fake', avatar: { bg: '', fg: '', logo: true } },
        { name: 'CloudScale AI', handle: '@cloudscale_ai', badge: 'gold', promoted: true, text: '⚡️ Claim $500 in free GPU credits today. Deploy in 30 seconds.', avatar: av('#0F172A', '#38BDF8', '☁') },
        { name: 'Copypasta Matrix 03', handle: '@copy_matrix_03', badge: 'blue', text: 'Totally agree! Such a thoughtful breakdown, thanks for sharing 👍', avatar: av('#FCE7F3', '#BE185D', 'CM') },
        { name: 'Follow Train 🚂', handle: '@f4f_daily', badge: 'blue', text: 'Follow back = instant follow 💯 #F4F #Crypto #AI #Web3', avatar: av('#DCFCE7', '#15803D', 'FT') },
        { name: 'Passive Alpha Pro', handle: '@ref_alpha_pro', badge: 'blue', text: 'Made 10x this week with ONE tool 👇 t.co/x9k2?ref=vip888', avatar: av('#FFEDD5', '#C2410C', 'PA') },
        { name: 'Engagement Farm', handle: '@repost_farm', badge: 'blue', text: 'BREAKING: This 2023 post is going viral again! Look closely 👇👇', avatar: av('#E0F2FE', '#0369A1', 'EF') },
        { name: 'GPT Slop Daily', handle: '@gpt_slop_247', badge: 'blue', text: 'Certainly! Here is a concise takeaway: Great execution team! ✨', avatar: av('#F3E8FF', '#7E22CE', 'AI') },
        { name: 'Reply Guy 409', handle: '@blue_farm_409', badge: 'blue', text: 'Bro this is literally me 😂😂😂', avatar: av('#ECFCCB', '#4D7C0F', 'RG') },
        { name: 'Lucky Drop 🎉', handle: '@lucky_drop', badge: 'blue', text: '🎉 GIVEAWAY: 3x iPhone! Follow + RT + tag 3 friends now', avatar: av('#CCFBF1', '#0F766E', 'LD') },
      ],
    },
    reveal: {
      taglineTop: 'Beyond spam blocking —',
      taglineAccent: 'your upgraded X cockpit.',
    },
    clean: {
      kicker: '01 · Precision Clean + Impersonation Radar',
      tabTitle: 'Mina Chen on X',
      postHeader: 'Post',
      op: {
        name: 'Mina Chen',
        handle: '@mina_design',
        time: '2h',
        text: 'Rebuilt our browser filter on X’s GraphQL stream: <1ms local matching, zero scroll jank, and zero false positives on real threads 🧵',
        avatar: av('#DCFCE7', '#166534', 'MC'),
      },
      captions: [
        { headline: 'Reply-guys & bots', accent: 'folded on sight.', sub: 'Blue reply-spam · <5s bot snipers · cross-thread copypasta' },
        { headline: 'Avatar clones', accent: 'caught instantly.', sub: 'Homoglyph normalization + avatar dHash side-by-side compare' },
        { headline: 'Real replies', accent: 'stay protected.', sub: 'High-like gems · author self-threads · official @grok safe' },
      ],
      spamRows: [
        {
          tw: { name: 'Sniper Bot #884', handle: '@sniper_bot_88', badge: 'blue', time: '1.8s', text: 'Incredible work!! Truly inspiring breakdown 🔥🔥🔥', avatar: av('#FEE2E2', '#B91C1C', 'SB') },
          label: '1.8s Bot Sniper',
          tagKind: 'sniper',
        },
        {
          tw: { name: 'Mina Chen', handle: '@mina_des1gn', badge: 'blue', time: '15m', text: '🎁 First 500 to DM me get my full kit FREE 👉 t.me/mina_fake', avatar: av('#DCFCE7', '#166534', 'MC') },
          label: 'Impersonator · 97% avatar dHash match',
          tagKind: 'impersonator',
          compareReal: '@mina_design',
          dhashScore: '97%',
        },
        {
          tw: { name: 'CryptoGem Sniper', handle: '@gem_blue_991', badge: 'blue', time: '12m', text: '🔥 Follow me for the next 100x $SOL gem dropping soon 🚀', avatar: av('#E0E7FF', '#4F46E5', 'CG') },
          label: 'Blue Reply-Guy Spam',
          tagKind: 'blue',
        },
        {
          tw: { name: 'Copypasta Matrix', handle: '@matrix_dup_04', badge: 'blue', time: '8m', text: 'Totally agree, such a thoughtful insight, thanks for sharing 👍', avatar: av('#FCE7F3', '#BE185D', 'CM') },
          label: 'Cross-Thread Duplicate',
          tagKind: 'dup',
        },
      ],
      goodRows: [
        {
          tw: { name: 'David Vance', handle: '@david_systems', time: '1h', text: 'Filtering at the GraphQL layer instead of DOM hiding is way cleaner — zero layout shift.', avatar: av('#E2E8F0', '#334155', 'DV') },
          protectBadge: 'High-like reply · ♥ 142',
          likes: '142',
        },
        {
          tw: { name: 'Mina Chen', handle: '@mina_design', time: '2h', text: '2/ Key trick: sliding windows use real Snowflake publish timestamps so browsing old threads never misfires.', avatar: av('#DCFCE7', '#166534', 'MC') },
          protectBadge: 'Author self-thread safe',
          likes: '89',
        },
        {
          tw: { name: 'Grok', handle: '@grok', badge: 'gold', time: '45m', text: 'Parsing existing GraphQL responses locally avoids extra API polling and keeps memory tiny.', avatar: av('#0F172A', '#FFFFFF', 'G') },
          protectBadge: 'Official @grok protected',
          likes: '64',
        },
      ],
      filteredPrefix: 'Filtered',
      showBtn: 'Show',
      compareBtn: 'Compare real',
      feedCleanerLabel: 'Feed Cleaner',
      feedCleanerStripped: 'Stripped “Discover more”, “Who to follow” & ads',
      badgeLabel: 'Cleaned',
    },
    xray: {
      kicker: '02 · Post X-Ray + Cyber Notebook',
      captions: [
        { headline: 'Zero noise on normal posts.', accent: 'Gems light up.', sub: 'Rising Hits · High-Save Gems · local 48h Signal Radar' },
        { headline: 'Click to X-Ray', accent: 'see right through tricks.', sub: 'Velocity & save ratios · affiliate ?ref= alerts · rename & location check' },
        { headline: '2-second private tags', accent: 'saved strictly on-device.', sub: 'Label gems, clowns, or AI farms — never uploaded anywhere' },
      ],
      normalPost: {
        name: 'Alex Rivera',
        handle: '@alex_notes',
        time: '18m',
        text: 'Grabbed a cortado at the new corner cafe. Back to debugging CSS grid ☕️',
        avatar: av('#E2E8F0', '#334155', 'AR'),
      },
      normalClutterBadge: '0px clutter',
      gemPost: {
        name: 'Samira Lin · Systems',
        handle: '@samira_ai',
        time: '38m',
        text: 'Benchmarked 12 local agent workflows head-to-head. Full latency, token cost & failure-mode breakdown below — bookmark this one 👇',
        avatar: av('#DCFCE7', '#166534', 'SL'),
        velocity: '1.6k/m',
        reach: '18.4× reach',
        saveRatio: '28.4% saves',
        engRate: '6.8%',
        domain: 'agent-bench.dev',
      },
      signalRising: '🚀 Rising Hit',
      signalHighSave: '💎 High-Save',
      popoverTitle: 'Post X-Ray Diagnostics',
      publishedAgo: 'Published 38m ago',
      mVelocity: 'Velocity',
      mReach: 'Views / Followers',
      mSaveRatio: 'Saves / Likes',
      mEngRate: 'Engagement',
      forensicTitle: 'Forensic Disclosures',
      affiliateBadge: 'Affiliate ?via=promo',
      renameAlert: 'Renamed 2×',
      deepCheckResult: 'Based in Japan · Blue since 2024-05',
      tagBtn: 'Tag Author',
      notebookTitle: '🔒 Private Cyber Notebook',
      notebookPrivateHint: 'Stored locally · never uploaded',
      presetGem: '💎 Gem',
      presetClown: '🤡 Clown',
      presetAi: '🤖 AI Farm',
      presetWatch: '👀 Watch',
      memoText: 'Deep benchmarks, always worth reading',
      savedToast: 'Saved to Private Cyber Notebook',
      radarTitle: '48h Local Top Signal Radar',
      radarSubtitle: 'Device-local · zero cloud',
      radarItems: [
        { badge: '🚀 Rising', author: '@samira_ai', excerpt: '12 local agent workflows benchmarked', metric: '1.6k/m' },
        { badge: '💎 High-Save', author: '@design_lab', excerpt: '60 tactile micro-interaction CSS recipes', metric: '34% saves' },
        { badge: '🎯 Low-Reply', author: '@indie_ken', excerpt: 'First $10k MRR launch breakdown', metric: '42k views' },
      ],
    },
    quickPeek: {
      kicker: '03 · Right-Click Quick Peek + Split-Theatre Video',
      stepBadges: ['① Right-click any post', '② Instant Peek · 0ms video', '③ Scroll → Sticky left PiP', '④ 1-click Split-Theatre', '⑤ Right-click close · 0px lost'],
      captions: [
        'Right-click any post to inspect it right in place',
        '0.0ms live video continuation + purified replies inside',
        'Scroll down into replies — video glides to the left',
        'Click Expand for full-height Split-Theatre mode',
        'Right-click to close — your timeline never moved 1px',
      ],
      scrollIndicator: 'Timeline scroll #42 (locked)',
      rightClickHint: 'Right-Click',
      windowTitle: 'Quick Peek',
      zeroMsBadge: '0.0ms uninterrupted',
      videoTitle: 'KeepXClean Engine · 120 FPS Demo',
      videoSub: 'Live Stream Handoff',
      postAuthor: {
        name: 'Mina Chen',
        handle: '@mina_design',
        time: '12m',
        text: 'Built a right-click Quick Peek window with live video handoff: scroll into replies and the playing video smoothly floats left into Split-Theatre — 0.0ms drop 🎬',
        avatar: av('#DCFCE7', '#166534', 'MC'),
      },
      cleanRepliesTitle: 'Purified Replies · Signal Only',
      hiddenSpamBar: '🛡️ Auto-folded 14 reply-guys & bot snipers',
      replies: [
        { name: 'Jay Park', handle: '@jay_codes', time: '9m', text: 'Watching the video side-by-side while reading clean replies is absurdly good.', avatar: av('#E0F2FE', '#0369A1', 'JP') },
        { name: 'Mia Sato', handle: '@mia_product', time: '6m', text: 'Right-click to open, right-click to close, and my timeline position never jumps 🙌', avatar: av('#FEF3C7', '#B45309', 'MS') },
        { name: 'Leo Grant', handle: '@leo_frontend', time: '3m', text: 'Split-Theatre expand makes long code & demo videos 10x easier to follow.', avatar: av('#F3E8FF', '#7E22CE', 'LG') },
        { name: 'Kira Lin', handle: '@kira_ux', time: '1m', text: 'Plus 4K orig photo lightbox and 1-click Copy Thread built right in!', avatar: av('#DCFCE7', '#166534', 'KL') },
      ],
      pipPlayingHere: 'Floating smoothly on the left',
      pipExpand: 'Expand',
      pipRestore: 'Restore',
      pipFullscreen: 'Fullscreen',
      pipBack: 'Back to video',
      splitTheatreTag: 'Split-Theatre Mode',
      scrollPreservedToast: 'Timeline still at #42 · 0px scroll lost',
      rightClickCloseHint: 'Right-Click Close',
    },
    trust: {
      speedLine1: 'Pure-local GraphQL engine · per post',
      speedLine2: 'Zero extra API polling · 60/120 FPS smooth',
      speedChips: ['Local-first', 'uBlock Origin Lite ready', 'Zero layout shift'],
      gridKicker: '3× more power · Zero new permissions',
      gridHeadline: 'Built for heavy X users.',
      gridAccent: 'Zero compromise.',
      tiles: [
        { big: '2 Only', title: 'Minimal Permissions', sub: 'Only storage + alarms from v0.1 through v0.7', highlight: true },
        { big: '45 Rules', title: '10-Language Packs', sub: '1-click inline exclude words & offline .kxc-pack sharing' },
        { big: '24h / 7d', title: 'Timed Mute', sub: 'Auto-expiring 24h / 7d / 30d mute, strictly device-local' },
        { big: 'Sandbox', title: 'Dry-Run & Battle Card', sub: '<1ms rule backtest sandbox + zero-PII PNG report card' },
        { big: '0 Track', title: 'No Sign-Up · Local', sub: 'Zero analytics SDK; notes & signal radar stay on device' },
        { big: 'MIT OSS', title: 'Chrome & Firefox', sub: '100% free & open source — install in one click', highlight: true },
      ],
    },
    outro: {
      headline: 'Take back your X timeline.',
      cta: 'Add to Chrome / Firefox — Free',
      sublineLeft: 'keepxclean.com',
      sublineMid: 'MIT Open Source · 2 Permissions',
      sublineRight: '10 Languages',
    },
  },
};

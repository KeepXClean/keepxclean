import type { Locale } from '../i18n';
import type { Tw } from '../tweet';

export interface V010Copy {
  isZh: boolean;
  versionPill: string;
  hook: {
    kicker: string;
    words: string[];
    enough: string;
    cards: Tw[];
  };
  reveal: {
    taglineTop: string;
    taglineAccent: string;
    subline: string;
  };
  showcase: {
    kicker: string;
    scrollIndicator: string;
    windowTitle: string;
    rightClickOpenHint: string;
    rightClickCloseHint: string;
    clickLabel: string;
    dragLabel: string;
    captions: string[];
    stepBadges: string[];
    videoPost: Tw;
    videoTitle: string;
    videoSub: string;
    autoUnmutePill: string;
    compactPlaceholder: string;
    dockBackBtn: string;
    dockCopyFrame: string;
    dockOsPip: string;
    dockFullscreen: string;
    dockShrink: string;
    cleanRepliesTitle: string;
    hiddenSpamPill: string;
    filters: { key: 'all' | 'top' | 'op' | 'media' | 'links'; label: string }[];
    loadMoreBtn: string;
    blockUndoToast: string;
    replies: {
      id: string;
      tw: Tw;
      likes: number;
      isOp?: boolean;
      timestamp?: string;
      hasMedia?: boolean;
      hasLink?: boolean;
      isPaginated?: boolean;
    }[];
    photoPost: Tw;
    photoSlides: { title: string; subtitle: string; badge: string; alt: string }[];
    photoPlaceholder: string;
    textPost: Tw;
    gifPost: Tw;
    gifTitle: string;
    scrollPreservedToast: string;
    trustPills: string[];
    timelineAbove: Tw;
    timelineBelow: Tw;
  };
  outro: {
    headline: string;
    cta: string;
    sublineLeft: string;
    sublineMid: string;
    sublineRight: string;
  };
}

export const V010_COPY: Record<Locale, V010Copy> = {
  zh: {
    isZh: true,
    versionPill: 'v0.10 全新发布',
    hook: {
      kicker: '在 X 刷视频和看图的日常痛点',
      words: ['点视频就跳页', '返回丢进度', '小窗看不清', '翻评论盖视频', '点图又跳走', '来回切太累'],
      enough: '够了。',
      cards: [
        { name: '时间线崩溃瞬间', handle: '@scroll_lost', time: '刚刚', text: '点了条视频进详情页，返回主页直接弹回顶部，刚刷到的第 42 条找不到了…', avatar: { bg: '#fee2e2', fg: '#991b1b', initials: '42' } },
        { name: '评论区体验', handle: '@ux_pain', time: '2m', text: '想一边看视频一边翻评论？往下滑视频就没了，切来切去太折磨人。', avatar: { bg: '#fef3c7', fg: '#92400e', initials: 'UX' } },
        { name: '高清长图', handle: '@arch_viewer', time: '5m', text: '四宫格架构图想放大看细节，点开还要关弹窗再翻正文，节奏全断。', avatar: { bg: '#e0f2fe', fg: '#075985', initials: '4K' } },
        { name: '水军评论区', handle: '@promo_bot', time: '1s', text: '评论 100 条 80 条是蓝标水军和刷屏广告，根本找不到作者补充和干货回复。', badge: 'blue', avatar: { bg: '#fce7f3', fg: '#9d174d', initials: 'AD' } },
        { name: '连续刷帖', handle: '@keyboard_pro', time: '6m', text: '想用键盘一条条连看视频和高清图，为什么非得一直点来点去？', avatar: { bg: '#ede9fe', fg: '#5b21b6', initials: 'JK' } },
        { name: '引用帖套娃', handle: '@quote_loop', time: '9m', text: '原帖引用的视频想放大看，点了引用又把外层上下文全切丢了。', avatar: { bg: '#f1f5f9', fg: '#334155', initials: 'QT' } },
      ],
    },
    reveal: {
      taglineTop: '全新 Quick Peek ·',
      taglineAccent: '右击直入分栏剧场',
      subline: '看视频 · 放大图 · 刷净化评论 · 键盘连刷，0 跳页',
    },
    showcase: {
      kicker: 'QUICK PEEK v0.10 · 统一多媒体分栏剧场',
      scrollIndicator: '主页进度锁定 #42 · 0px 偏移',
      windowTitle: 'Quick Peek',
      rightClickOpenHint: '右键直入分栏',
      rightClickCloseHint: '右键一步关闭',
      clickLabel: '点击跳转',
      dragLabel: '拖拽调宽',
      captions: [
        '时间线上直接右击视频，一步直达大屏分栏剧场',
        '0.0ms 无缝接续 + 自动开声，拖拽中缝自由调比例',
        '点击评论区 01:23 时间戳，视频精准直达高能片段',
        '0-API 本地筛选评论 · 翻页加载 · 悬停点赞与拉黑',
        '按 J / K 连续切帖，自动进入大图分栏（滚轮缩放 & 切图）',
        '跨纯文字帖再自动续接分栏，GIF 与引用媒体同样丝滑',
        '右键一步关闭回到原位，0px 进度不丢失',
      ],
      stepBadges: [
        '1 / 6 · 右击视频直入',
        '2 / 6 · 拖拽中缝 & 专业 Dock',
        '3 / 6 · 评论时间戳直达',
        '4 / 6 · 净化评论筛选 & 互动',
        '5 / 6 · J/K 切帖 + 大图缩放',
        '6 / 6 · 跨纯文自动续接',
        '✓ 仅 2 项权限 · 0px 不丢进度',
      ],
      videoPost: {
        name: '林深 · 产品架构',
        handle: '@linshen_dev',
        time: '12m',
        text: '分享一个超丝滑的本地架构拆解演示，核心帧率优化在 01:23，建议开声音看！',
        badge: 'blue',
        avatar: { bg: '#0c583e', fg: '#ffffff', initials: 'LS' },
      },
      videoTitle: '本地零延迟引擎实测 · 1080p',
      videoSub: 'LIVE 0.0ms',
      autoUnmutePill: '🔊 自动开声',
      compactPlaceholder: '🎬 正在左侧分栏剧场播放',
      dockBackBtn: '放回正文',
      dockCopyFrame: '截帧',
      dockOsPip: '画中画',
      dockFullscreen: '全屏',
      dockShrink: '收起',
      cleanRepliesTitle: '💬 净化后精选评论',
      hiddenSpamPill: '已折叠 27 条水军',
      filters: [
        { key: 'all', label: '全部' },
        { key: 'top', label: '高赞' },
        { key: 'op', label: '只看作者' },
        { key: 'media', label: '带图' },
        { key: 'links', label: '链接' },
      ],
      loadMoreBtn: '加载更多净化评论',
      blockUndoToast: '已拉黑 @spam_guy · 撤销',
      replies: [
        {
          id: 'r1',
          likes: 428,
          timestamp: '01:23',
          tw: {
            name: '陈默 · 前端',
            handle: '@chenmo_fe',
            time: '8m',
            text: '空降 01:23 ！这个分帧调度比传统轮询稳太多了，已收藏。',
            avatar: { bg: '#dbeafe', fg: '#1e40af', initials: 'CM' },
          },
        },
        {
          id: 'r2',
          likes: 186,
          isOp: true,
          hasLink: true,
          tw: {
            name: '林深 · 产品架构',
            handle: '@linshen_dev',
            time: '6m',
            text: '补充一下：完整 Benchmark 脚本和 01:23 对比数据已放 GitHub。',
            badge: 'blue',
            avatar: { bg: '#0c583e', fg: '#ffffff', initials: 'LS' },
          },
        },
        {
          id: 'r3',
          likes: 12,
          tw: {
            name: '引流小号',
            handle: '@spam_guy',
            time: '5m',
            text: '私信我领取免费资料包，每天前 50 名…',
            avatar: { bg: '#fee2e2', fg: '#991b1b', initials: 'SP' },
          },
        },
        {
          id: 'r4',
          likes: 94,
          hasMedia: true,
          isPaginated: true,
          tw: {
            name: '苏夏 · Design',
            handle: '@suxia_ui',
            time: '3m',
            text: '刚按第 2 页评论的方法实测了一遍，帧时间直接降到 0.4ms！',
            avatar: { bg: '#fce7f3', fg: '#9d174d', initials: 'SX' },
          },
        },
      ],
      photoPost: {
        name: '周远 · 系统设计',
        handle: '@zhouyuan_sys',
        time: '18m',
        text: '用两张架构图讲清「零权限扩展」如何本地解析并过滤时间线噪音。',
        badge: 'blue',
        avatar: { bg: '#1d4ed8', fg: '#ffffff', initials: 'ZY' },
      },
      photoSlides: [
        {
          title: 'Local-First GraphQL 管道架构',
          subtitle: 'MAIN 拦截 → 本地规则引擎 (<1ms) → Shadow DOM 隔离渲染',
          badge: '图 1 / 2 · 4K 原图',
          alt: 'ALT · 本地零上报架构图：全部规则运算在浏览器内存完成，仅需 storage 与 alarms 两项基础权限。',
        },
        {
          title: 'Quick Peek 统一多媒体分栏状态机',
          subtitle: '左屏自适应横竖比例 · 中缝本地记忆 · 右栏净化评论零额外请求',
          badge: '图 2 / 2 · 4K 原图',
          alt: 'ALT · 桌面端左右自适应分栏，窄屏自动切上下分栏，右键一步无感关闭并保持原时间线位置。',
        },
      ],
      photoPlaceholder: '🖼️ 正在左侧大图剧场查看 (2 张)',
      textPost: {
        name: 'Kira · 独立开发',
        handle: '@kira_indie',
        time: '24m',
        text: '纯文字思考帖：好的浏览器工具应当隐形——平时 0 存在感，只在你需要看视频、放大图或过滤垃圾评论的那一秒瞬间就位。',
        avatar: { bg: '#6d28d9', fg: '#ffffff', initials: 'KR' },
      },
      gifPost: {
        name: 'Motion Lab',
        handle: '@motion_lab',
        time: '31m',
        text: '60fps 丝滑微交互动效 GIF —— 跨过纯文字帖再按 J，照样自动切回分栏剧场！',
        avatar: { bg: '#047857', fg: '#ffffff', initials: 'ML' },
      },
      gifTitle: '60fps 微交互演示 · GIF',
      scrollPreservedToast: '原时间线仍停在 #42 · 0px 进度不丢失',
      trustPills: ['🔒 仅 2 项权限', '⚡ 100% 本地运行', '🧵 支持详情页与引用帖', '💚 免费开源'],
      timelineAbove: {
        name: '科技早报',
        handle: '@tech_daily',
        time: '1h',
        text: '今日开源精选：本地优先工具正在重新定义高质量信息流体验。',
        avatar: { bg: '#e2e8f0', fg: '#334155', initials: 'TD' },
      },
      timelineBelow: {
        name: '设计周刊',
        handle: '@design_weekly',
        time: '2h',
        text: '浅色留白与克制的微交互，比堆砌按钮更能提升阅读效率。',
        avatar: { bg: '#ede9fe', fg: '#5b21b6', initials: 'DW' },
      },
    },
    outro: {
      headline: '右击看视频、放大图、刷评论，一步到位',
      cta: 'Chrome / Firefox 免费安装',
      sublineLeft: 'keepxclean.com',
      sublineMid: '仅 2 项权限',
      sublineRight: 'MIT 开源免费',
    },
  },
  en: {
    isZh: false,
    versionPill: 'v0.10 Out Now',
    hook: {
      kicker: 'Watching videos & photos on X today',
      words: ['Click → Lost Feed', 'Tiny Video Box', 'Scroll Covers Video', 'Back → Reloads', 'Zoom? New Page', 'Repeat Forever'],
      enough: 'Enough.',
      cards: [
        { name: 'Lost Scroll Spot', handle: '@scroll_lost', time: 'now', text: 'Clicked one video, hit Back, and X jumped straight to the top. Post #42 is gone forever.', avatar: { bg: '#fee2e2', fg: '#991b1b', initials: '42' } },
        { name: 'Cramped Player', handle: '@ux_pain', time: '2m', text: 'Want to watch the video while reading replies? Scroll down and the video disappears.', avatar: { bg: '#fef3c7', fg: '#92400e', initials: 'UX' } },
        { name: '4K Diagrams', handle: '@arch_viewer', time: '5m', text: 'Zooming a 4-photo architecture thread breaks your reading flow every single time.', avatar: { bg: '#e0f2fe', fg: '#075985', initials: '4K' } },
        { name: 'Spam Replies', handle: '@promo_bot', time: '1s', text: '80% of replies are Blue-check engagement bait. Good luck finding OP updates.', badge: 'blue', avatar: { bg: '#fce7f3', fg: '#9d174d', initials: 'AD' } },
        { name: 'Keyboard Flow', handle: '@keyboard_pro', time: '6m', text: 'Why do I need 5 clicks just to browse videos and diagrams back to back?', avatar: { bg: '#ede9fe', fg: '#5b21b6', initials: 'JK' } },
        { name: 'Quoted Media', handle: '@quote_loop', time: '9m', text: 'Opening a quoted video throws away the outer post context and replies.', avatar: { bg: '#f1f5f9', fg: '#334155', initials: 'QT' } },
      ],
    },
    reveal: {
      taglineTop: 'New Quick Peek ·',
      taglineAccent: 'Right-Click Split-Theatre',
      subline: 'Videos · 4K Photos · Purified Replies · J/K Stepping — Zero Page Jumps',
    },
    showcase: {
      kicker: 'QUICK PEEK v0.10 · UNIFIED MEDIA SPLIT-THEATRE',
      scrollIndicator: 'Feed Locked #42 · 0px Drift',
      windowTitle: 'Quick Peek',
      rightClickOpenHint: 'Right-Click → Theatre',
      rightClickCloseHint: 'Right-Click → Close',
      clickLabel: 'Jump 01:23',
      dragLabel: 'Drag Split',
      captions: [
        'Right-click any video on X → instant Split-Theatre',
        '0.0ms handoff + auto-unmute · drag the divider anytime',
        'Click 01:23 in replies to seek the video instantaneously',
        '0-API comment filters · pagination · hover Like & Block',
        'Press J / K to step — auto-opens 4K Photo Split-Theatre',
        'Crosses text posts and auto-resumes Split-Theatre on GIFs',
        'Right-click once to close — 0px timeline scroll lost',
      ],
      stepBadges: [
        '1 / 6 · Direct Video Theatre',
        '2 / 6 · Resizable Split & Pro Dock',
        '3 / 6 · Clickable Timestamps',
        '4 / 6 · Filter, Paginate & Act',
        '5 / 6 · J/K Auto Photo Theatre',
        '6 / 6 · Text → GIF Continuity',
        '✓ 2 Permissions · 0px Scroll Lost',
      ],
      videoPost: {
        name: 'Lin Shen · Systems',
        handle: '@linshen_dev',
        time: '12m',
        text: 'Quick walkthrough of our local-first rendering pipeline — the big framerate breakthrough hits at 01:23!',
        badge: 'blue',
        avatar: { bg: '#0c583e', fg: '#ffffff', initials: 'LS' },
      },
      videoTitle: 'Zero-Latency Engine Demo · 1080p',
      videoSub: 'LIVE 0.0ms',
      autoUnmutePill: '🔊 Auto-Unmute',
      compactPlaceholder: '🎬 Playing in Split-Theatre',
      dockBackBtn: 'Dock back',
      dockCopyFrame: 'Frame',
      dockOsPip: 'OS PiP',
      dockFullscreen: 'Full',
      dockShrink: 'Shrink',
      cleanRepliesTitle: '💬 Purified Replies',
      hiddenSpamPill: '27 bots hidden',
      filters: [
        { key: 'all', label: 'All' },
        { key: 'top', label: 'Top' },
        { key: 'op', label: 'OP' },
        { key: 'media', label: 'Media' },
        { key: 'links', label: 'Links' },
      ],
      loadMoreBtn: 'Load more purified replies',
      blockUndoToast: 'Blocked @spam_guy · Undo',
      replies: [
        {
          id: 'r1',
          likes: 428,
          timestamp: '01:23',
          tw: {
            name: 'Chen Mo · UI',
            handle: '@chenmo_fe',
            time: '8m',
            text: 'Jump to 01:23 — that frame scheduling trick is rock solid. Bookmarked!',
            avatar: { bg: '#dbeafe', fg: '#1e40af', initials: 'CM' },
          },
        },
        {
          id: 'r2',
          likes: 186,
          isOp: true,
          hasLink: true,
          tw: {
            name: 'Lin Shen · Systems',
            handle: '@linshen_dev',
            time: '6m',
            text: 'Update: pushed the full benchmark script and 01:23 flamegraph to GitHub.',
            badge: 'blue',
            avatar: { bg: '#0c583e', fg: '#ffffff', initials: 'LS' },
          },
        },
        {
          id: 'r3',
          likes: 12,
          tw: {
            name: 'Growth Bot',
            handle: '@spam_guy',
            time: '5m',
            text: 'DM me "FREE" for my 100x prompt pack, first 50 only…',
            avatar: { bg: '#fee2e2', fg: '#991b1b', initials: 'SP' },
          },
        },
        {
          id: 'r4',
          likes: 94,
          hasMedia: true,
          isPaginated: true,
          tw: {
            name: 'Su Xia · Design',
            handle: '@suxia_ui',
            time: '3m',
            text: 'Tested the page-2 notes locally — frame time dropped straight to 0.4ms!',
            avatar: { bg: '#fce7f3', fg: '#9d174d', initials: 'SX' },
          },
        },
      ],
      photoPost: {
        name: 'Zhou Yuan · Architecture',
        handle: '@zhouyuan_sys',
        time: '18m',
        text: 'Two diagrams showing how a 2-permission extension purifies your X feed locally in <1ms.',
        badge: 'blue',
        avatar: { bg: '#1d4ed8', fg: '#ffffff', initials: 'ZY' },
      },
      photoSlides: [
        {
          title: 'Local-First GraphQL Pipeline',
          subtitle: 'MAIN Interception → Local Engine (<1ms) → Isolated Shadow DOM',
          badge: 'Photo 1 / 2 · 4K Orig',
          alt: 'ALT · 100% local evaluation pipeline requiring only storage and alarms permissions.',
        },
        {
          title: 'Unified Media Split-Theatre State Machine',
          subtitle: 'Adaptive Aspect Ratio · Device-Local Divider · Zero-API Reply Filters',
          badge: 'Photo 2 / 2 · 4K Orig',
          alt: 'ALT · Side-by-side desktop theatre and top-stacked narrow view with 1-step right-click close.',
        },
      ],
      photoPlaceholder: '🖼️ Viewing in Photo Theatre (2 photos)',
      textPost: {
        name: 'Kira · Indie Dev',
        handle: '@kira_indie',
        time: '24m',
        text: 'Pure text post: great browser tools stay invisible until the exact millisecond you want to watch a clip, inspect a diagram, or skip bot replies.',
        avatar: { bg: '#6d28d9', fg: '#ffffff', initials: 'KR' },
      },
      gifPost: {
        name: 'Motion Lab',
        handle: '@motion_lab',
        time: '31m',
        text: '60fps micro-interaction GIF — press J past a text post and Split-Theatre resumes automatically!',
        avatar: { bg: '#047857', fg: '#ffffff', initials: 'ML' },
      },
      gifTitle: '60fps Micro-Interaction · GIF',
      scrollPreservedToast: 'Timeline still locked at #42 · 0px scroll lost',
      trustPills: ['🔒 Only 2 Permissions', '⚡ 100% Local', '🧵 Quotes & /status Ready', '💚 Free & MIT OSS'],
      timelineAbove: {
        name: 'Tech Digest',
        handle: '@tech_daily',
        time: '1h',
        text: 'Open-source highlight: local-first utilities are redefining clean social feeds.',
        avatar: { bg: '#e2e8f0', fg: '#334155', initials: 'TD' },
      },
      timelineBelow: {
        name: 'Design Weekly',
        handle: '@design_weekly',
        time: '2h',
        text: 'Restrained whitespace and crisp micro-interactions beat noisy toolbars every time.',
        avatar: { bg: '#ede9fe', fg: '#5b21b6', initials: 'DW' },
      },
    },
    outro: {
      headline: 'Watch, Zoom & Read Replies — Without Leaving X',
      cta: 'Free for Chrome & Firefox',
      sublineLeft: 'keepxclean.com',
      sublineMid: 'Only 2 Permissions',
      sublineRight: 'Free & Open Source',
    },
  },
};

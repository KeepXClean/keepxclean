export interface PermissionRow {
  permission: string[];
  reason: string;
}

export interface PrivacyLocaleContent {
  title: string;
  effectiveDate: string;
  appliesTo: string;
  sec1Title: string;
  sec1Intro: string;
  sec1Bullets: string[];
  sec2Title: string;
  sec2Intro: string;
  sec2Bullets: string[];
  sec2Outro: string;
  sec3Title: string;
  sec3Intro: string;
  sec3SyncTitle: string;
  sec3SyncDesc: string;
  sec3ReportTitle: string;
  sec3ReportIntro: string;
  sec3ReportBullets: string[];
  sec3ReportNote: string;
  sec3NativeTitle: string;
  sec3NativeDesc: string;
  sec4Title: string;
  sec4Headers: [string, string];
  sec4Rows: PermissionRow[];
  sec5Title: string;
  sec5Bullets: Array<{ label: string; text: string }>;
  sec6Title: string;
  sec6Intro: string;
  contactEmail: string;
}

export const PRIVACY_CONTENT: Record<'en' | 'zh-CN', PrivacyLocaleContent> = {
  en: {
    title: 'Privacy Policy',
    effectiveDate: 'Effective Date: November 25, 2026',
    appliesTo:
      'Applies to the KeepXClean Browser Extension & keepxclean.com Cloud Snapshot Service',
    sec1Title: '1. Core Privacy Principles',
    sec1Intro:
      'KeepXClean is designed around local-first content filtering and zero account registration:',
    sec1Bullets: [
      'All timeline, search, and reply filtering runs locally in your browser against X (x.com / twitter.com) page responses.',
      'KeepXClean does not request your passwords or direct messages (DMs), and does not collect browsing history outside X. Filtering processes posts delivered to your X page locally. For account identification it reads the X twid cookie; user-triggered X account operations also use the ct0 CSRF cookie and X web-client authorization header in the open X tab. These cookies and authorization values are not sent to KeepXClean servers.',
      'KeepXClean uses zero third-party analytics SDKs, zero advertising trackers, zero remote code execution, and zero telemetry — including local-only X GraphQL parse health self-checks.',
    ],
    sec2Title: '2. Data Stored Locally on Your Device',
    sec2Intro:
      'KeepXClean uses your browser’s local extension storage (chrome.storage.local) and an on-origin fast-boot cache on x.com solely to store:',
    sec2Bullets: [
      'Your filter rules, preset selection, per-scene presentation overrides (sceneModes), enabled public keyword language packs (enabledCloudLangGroups), interface language, and display preferences;',
      'Your custom keywords/regular expressions, structured external-link domain rules (domainFilter), offline installed .kxc-pack.json rule packs (installedPacks), private account notebook tags (accountNotes), local @handle rename history (kxc_handle_history_v1), local protected impersonation anchors (kxc_protected_anchors_v1), local allowlist UIDs, local blocklist UIDs, and detected X account identifiers and derived reporter hashes used to bind account actions;',
      'Up to the 200 most recent interception log entries, cumulative rule counts, and rolling 7-day daily summary counts (dailyHistory) used for local per-rule analytics and pure-local Canvas 2D Battle Report PNG export (zero PII);',
      'The cached public community snapshot (snapshot.json) downloaded from keepxclean.com (or your self-hosted endpoint);',
      'Local-only X GraphQL parse health state (kxc_health_v1) that detects repeated empty GraphQL extractions on your device with zero automatic telemetry — if you click "Copy diagnostic summary", it copies only the extension version, GraphQL operation names, and top-level JSON key paths (never tweets, handles, UIDs, URLs, cookies, or headers).',
    ],
    sec2Outro:
      'Local filter settings and logs remain on your device unless you export a backup or explicitly enable Optional Cross-Device Sync (chrome.storage.sync, disabled by default with zero new browser permissions). When enabled, chrome.storage.sync stores only compact allowlisted settings (rules, presets, scene modes, custom keywords/domains, exclude words, public language pack toggles, installed offline rule packs, private account notes up to 500 entries, and UI language/theme in <=6 KB chunks) within your signed-in browser profile, while large local blocklists (localBlocklistUids), allowlists (whitelistUids), handle rename history, protected anchors, interception logs, stats, and parse health diagnostics always remain strictly on device. Optional community reports send only the structured fields described below (never private memos). Uninstalling the extension removes its chrome.storage.local data; the on-origin fast-boot cache can be removed by clearing X site data.',
    sec3Title: '3. Network Requests & Optional Community Sharing',
    sec3Intro:
      'KeepXClean communicates over HTTPS only in the following strictly scoped scenarios:',
    sec3SyncTitle: 'Public Snapshot Sync (Read-Only GET):',
    sec3SyncDesc:
      "Periodically fetches the compiled public snapshot (/v1/snapshot.json) from cdn.keepxclean.com / api.keepxclean.com without sending user identifiers or cookies (credentials: 'omit').",
    sec3ReportTitle: 'Optional Community Block Reporting (Opt-Out Anytime):',
    sec3ReportIntro:
      'Disabled by default on fresh installs. Only when Community Sharing (enableCrowdReport) is explicitly enabled and you block an account or choose to share imported X blocks, the extension submits:',
    sec3ReportBullets: [
      'Target account’s public numeric X targetUid, public @handle / display name, public follower count, your chosen structured reason tag (spam, nsfw, scam, ad, bot, impersonation, ai_slop, crypto_shill, or other), and—when reporting an impersonator—the public numeric UID/@handle/follower count of the impersonated target (private notebook memos are never sent);',
      'A SHA-256-derived pseudonymous identifier (reporterUidHash) derived locally from your X numeric ID solely to deduplicate votes (1 account = 1 vote), plus your account’s approximate age in days (used only to enforce the ≥30-day anti-abuse threshold). Your raw X UID, handle, and credentials are never sent to KeepXClean servers.',
    ],
    sec3ReportNote:
      'Standard transient IP-based sliding-window rate-limiting is applied on the server solely to prevent automated abuse.',
    sec3NativeTitle: 'User-Triggered Native X Operations:',
    sec3NativeDesc:
      'Native X Sync (nativeXSyncMode: local-only, X Mute, or X Block) defaults to local-only on fresh installs. When you explicitly request account lookup, import your existing X blocked or muted accounts, opt in to native X mute/block sync, or click Like/Bookmark/Repost/Quote/Follow inside Quick Peek, each single user-triggered operation runs directly between your open X tab and x.com using the existing X session, including its CSRF cookie and web-client authorization header. KeepXClean servers never receive or proxy these cookies or authorization values. One-click Markdown (.md) post and Top Signal digest exports run strictly locally in your browser without uploading any content.',
    sec4Title: '4. Browser Permissions Justification',
    sec4Headers: ['Permission', 'Single-Purpose Reason'],
    sec4Rows: [
      {
        permission: ['storage'],
        reason:
          'Saves filter settings, custom keywords/domains, offline rule packs, private account notes, local handle history, protected anchors, local allow/block lists, cached snapshots, 7-day stats, recent interception logs, and local parse health state in chrome.storage.local; also powers optional cross-device settings and private notes sync via chrome.storage.sync (default OFF, zero new permissions; local blocklists, allowlists, and logs stay on device).',
      },
      {
        permission: ['alarms'],
        reason:
          'Schedules periodic background refreshes of the public snapshot, prunes expired Timed Mutes, flushes debounced optional sync pushes, and completes the 4.5-second Quick-Block undo window reliably in MV3 service workers.',
      },
      {
        permission: ['*://*.x.com/*', '*://*.twitter.com/*'],
        reason:
          'Runs the local timeline/reply filter script and mounts the light in-page controls, collapse bars, and risk badges on X pages.',
      },
      {
        permission: ['https://*.keepxclean.com/*'],
        reason:
          'Downloads public community snapshots and submits optional deduplicated block reports.',
      },
      {
        permission: ['optional_host_permissions'],
        reason:
          'Requested interactively only when an advanced user enters a custom self-hosted HTTPS snapshot/API server URL in Preferences.',
      },
    ],
    sec5Title: '5. Data Sharing, Retention & Your Controls',
    sec5Bullets: [
      {
        label: 'Limited Use:',
        text: 'Our use of information received from Google APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to provide the extension’s content-filtering features, never for personalized advertising, creditworthiness, or lending decisions.',
      },
      {
        label: 'No Sale or Brokerage:',
        text: 'We never sell, rent, or transfer user data to third parties, advertisers, or data brokers.',
      },
      {
        label: 'Retraction & Opt-Out:',
        text: 'You can disable Optional Cross-Device Sync (chrome.storage.sync), Community Sharing, or Native X Block Sync at any time in Preferences, undo any Quick Block within the 4.5-second window, or clear local logs and lists with one click.',
      },
      {
        label: 'Aggregated Public Output:',
        text: 'Public snapshots (/v1/snapshot.json) publish only aggregated vote counts and dominant category tags for accounts meeting the minimum report threshold — never reporter hashes or individual report records.',
      },
    ],
    sec6Title: '6. Contact',
    sec6Intro:
      'For privacy questions or data inquiries regarding KeepXClean, please contact:',
    contactEmail: 'privacy@keepxclean.com',
  },
  'zh-CN': {
    title: '隐私政策（Privacy Policy）',
    effectiveDate: '生效日期：2026 年 11 月 25 日',
    appliesTo:
      '适用于 KeepXClean 浏览器扩展及 keepxclean.com 公共快照服务',
    sec1Title: '1. 核心隐私原则',
    sec1Intro:
      'KeepXClean 采用本地优先过滤与零账号注册登录架构：',
    sec1Bullets: [
      '所有推荐流、搜索页、评论区的规则匹配均在浏览器本地对 X（x.com / twitter.com）页面自身返回的数据完成。',
      'KeepXClean 不索取账号密码或私信（DM），不收集 X 以外的浏览历史；过滤在本地处理 X 页面已收到的帖子。扩展会读取 X 的 twid Cookie 识别当前账号，并在用户触发 X 账号操作时于 X 标签页内使用 ct0 CSRF Cookie 与 X 网页客户端的授权请求头。这些 Cookie 与授权值不会发送至 KeepXClean 服务器。',
      '扩展内不包含任何第三方统计分析 SDK、广告追踪器、远程动态执行代码（Remote Code）或自动遥测；X 接口解析自检也完全在本地完成。',
    ],
    sec2Title: '2. 保存在您设备本地的数据',
    sec2Intro:
      '扩展仅使用浏览器本地存储（chrome.storage.local）及 x.com 同源启动缓存保存以下必要数据：',
    sec2Bullets: [
      '您的过滤规则开关、预设档位、分场景呈现策略（sceneModes）、已启用的公共词库语言包（enabledCloudLangGroups）、界面语言及展示偏好；',
      '您的自定义关键词/正则表达式、结构化外链域名规则（domainFilter）、已安装的离线 .kxc-pack.json 规则包（installedPacks）、私人账号备注标签（accountNotes）、同 UID 曾用名本地记录（kxc_handle_history_v1）、本地真身保护锚点（kxc_protected_anchors_v1）、本地白名单 UID、本地黑名单 UID，以及用于绑定账号操作的当前 X 账号标识与派生举报哈希；',
      '最近最多 200 条本地拦截记录、按规则维度计数与近 7 日滚动摘要（dailyHistory），仅用于本地趋势统计与零隐私信息的纯本地 Canvas 2D 战报 PNG 导出；',
      '从 keepxclean.com（或您自建服务地址）拉取的公共社区快照缓存；',
      '纯本地 X GraphQL 解析健康自检状态（kxc_health_v1）：仅在本机检测连续空响应并在界面提醒，绝不自动回传遥测；若您主动点击“复制诊断摘要”，仅复制扩展版本号、接口操作名与顶层 JSON 字段路径（绝不含推文、用户名、UID、URL、Cookie 或请求头）。',
    ],
    sec2Outro:
      '本地过滤配置与日志默认留在您的本机设备上，可由您主动导出备份。若您在偏好设置中手动开启可选的跨设备同步（chrome.storage.sync，默认关闭且零新增权限），扩展仅在您登录的浏览器同步空间中分片（≤6 KB/片）同步紧凑规则参数、预设、分场景策略、自定义词条/域名、例外词、公共词库语言包开关、离线规则包、最多 500 条私人账号备注标签（accountNotes）与界面偏好；大体积本地黑名单（localBlocklistUids）、白名单（whitelistUids）、曾用名历史、保护锚点、拦截日志、统计与解析自检状态始终严格留存本机。可选社区举报仅发送下文列出的结构化字段（绝不包含私人备注内容）。卸载扩展会移除 chrome.storage.local 数据；X 同源启动缓存可通过清除 X 网站数据移除。',
    sec3Title: '3. 网络通信与可选社区共享',
    sec3Intro: 'KeepXClean 仅在以下明确场景发起 HTTPS 请求：',
    sec3SyncTitle: '拉取公共快照（只读 GET）：',
    sec3SyncDesc:
      "定期从 cdn.keepxclean.com / api.keepxclean.com 下载聚合后的公共快照（/v1/snapshot.json），请求不携带任何 Cookie 或个人身份标识（credentials: 'omit'）。",
    sec3ReportTitle: '可选的社区黑名单共建上报（随时可关闭）：',
    sec3ReportIntro:
      '全新安装默认关闭。仅当您主动开启「社区共享」（enableCrowdReport）并点击快捷净空，或在导入 X 黑名单时勾选共享社区时，扩展才会提交：',
    sec3ReportBullets: [
      '被拉黑或评价目标账号的公开数字 targetUid、公开 @handle / 昵称、公开粉丝数、结构化客观标签（spam、nsfw、scam、ad、bot、impersonation、ai_slop、crypto_shill 或 other），以及在指认高仿号时所指认对象的公开数字 UID/@handle/粉丝数（绝不上传私人备注文本）；',
      '在本地根据您当前 X 数字 ID 计算的 SHA-256 派生标识（reporterUidHash，仅用于“一账号一票”去重）以及账号大致注册天数（仅用于校验 ≥30 天防刷门槛）。您的原始 X UID、用户名及登录凭据绝不会发送至 KeepXClean 服务器。',
    ],
    sec3ReportNote:
      '服务端仅使用请求 IP 进行短期滑动窗口限流，以防止恶意刷票；不请求设备定位。',
    sec3NativeTitle: '用户主动触发的 X 原生操作：',
    sec3NativeDesc:
      '原生 X 同步（nativeXSyncMode：仅本地 / 同步 X 静音 / 同步 X 拉黑）全新安装默认为仅本地。当您主动查询账号、导入 X 已拉黑或已静音名单、显式开启原生 X 静音/拉黑同步，或在 Quick Peek 内主动点击点赞、书签、转推、引用、关注时，每次单点操作均在您当前打开的 X 标签页内使用现有 X 会话（包括 CSRF Cookie 与网页客户端授权请求头）直接发往 x.com。KeepXClean 服务器绝不接收或中转这些 Cookie 或授权值。一键导出单帖或 48 小时高信号摘要 Markdown（.md）文件全程在浏览器本地完成，不上传任何内容。',
    sec4Title: '4. 浏览器权限用途说明',
    sec4Headers: ['权限名称', '单一用途说明'],
    sec4Rows: [
      {
        permission: ['storage'],
        reason:
          '在本地设备（chrome.storage.local）保存过滤规则、自定义词条/外链域名、离线规则包、私人备注本、曾用名记录、真身保护锚点、本地黑白名单、快照缓存、7 日统计、最近 200 条拦截记录及本地解析自检状态；同时支持默认关闭的可选跨设备配置与私人备注同步（chrome.storage.sync，零新增权限，本地黑白名单与日志始终留存本机）。',
      },
      {
        permission: ['alarms'],
        reason:
          '在 MV3 后台定时刷新公共快照、自动清理到期定时静默词条、合并推送可选同步，并可靠执行快捷净空 4.5 秒撤销窗口结束后的后续任务。',
      },
      {
        permission: ['*://*.x.com/*', '*://*.twitter.com/*'],
        reason:
          '在 X 页面本地运行信息流/评论区过滤引擎，并挂载浅色快捷净空按钮、折叠条、主页风险徽章与设置抽屉。',
      },
      {
        permission: ['https://*.keepxclean.com/*'],
        reason: '拉取公共快照及提交可选的去重社区拉黑票数。',
      },
      {
        permission: ['optional_host_permissions'],
        reason:
          '仅当高级用户在偏好设置中填写自建 HTTPS 服务地址时，按需向浏览器申请对应域名授权。',
      },
    ],
    sec5Title: '5. 数据共享、留存与用户控制权',
    sec5Bullets: [
      {
        label: '限制用途：',
        text: '我们对通过 Google API 获得的信息的使用遵守 Chrome Web Store 用户数据政策及其限制用途要求。数据仅用于提供扩展的内容过滤功能，不用于个性化广告、信用评估或借贷决策。',
      },
      {
        label: '绝不出售或交易数据：',
        text: '我们绝不向任何第三方、广告商或数据经纪商出售、出租或转让用户数据。',
      },
      {
        label: '随时关闭与撤销：',
        text: '您可随时在「偏好设置」关闭可选跨设备同步（chrome.storage.sync）、社区共享或同步原生拉黑，在快捷净空 4.5 秒窗口内一键撤销，或随时一键清空本地拦截记录与名单。',
      },
      {
        label: '公开聚合快照不含提交者信息：',
        text: '/v1/snapshot.json 仅包含达到票数门槛的目标账号统计票数与主要标签，不包含任何 reporterUidHash 或单次提交明细。',
      },
    ],
    sec6Title: '6. 联系方式',
    sec6Intro: '如对本隐私政策有任何疑问，请联系：',
    contactEmail: 'privacy@keepxclean.com',
  },
};

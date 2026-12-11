// Test-only browser host. Never part of extension entrypoints or production output.
import { createRoot } from 'react-dom/client';
import '../../entrypoints/popup/popup.css';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  isUILocaleSetting,
  isUIThemeSetting,
  STORAGE_KEYS,
  type ExtractedTweet,
  type InterceptionLogEntry,
  type TopSignalEntry,
} from '@keepxclean/shared';
import storeCatalog from '../../../../release/chrome-web-store/creative/catalog.json';
import { App as Options } from '../../entrypoints/options/App';
import { App as Popup } from '../../entrypoints/popup/App';
import { ContentApp } from '../../src/content/ContentApp';
import { DomController } from '../../src/content/dom-controller';
import {
  applyConfigCommand,
  buildOptionsUrl,
} from '../../src/background/config';
import {
  disableCloudSync,
  enableCloudSync,
  pushCloudSyncNow,
  resolveCloudSync,
} from '../../src/background/cloud-sync';
import {
  clearTopSignalsInStorage,
  deleteTopSignalInStorage,
  dismissParseHealth,
  enqueue,
  pinTopSignalInStorage,
  readConfig,
  readState,
  updateParseHealth,
  upsertTopSignalsInStorage,
  writeConfig,
} from '../../src/background/repository';
import {
  applyImport,
  cancelImport,
  changeReason,
  resolveAccount,
  retryBlock,
  retryImport,
  startBlock,
  startImport,
  undoBlock,
} from '../../src/background/jobs';
import { refreshSnapshot } from '../../src/background/remote';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  errorText,
  trailingLocalDates,
  UI_KEYS,
  type Command,
} from '../../src/services/model';
import { getState, subscribe } from '../../src/state/store';
import '../../src/styles/global.css';
import css from '../../src/ui/ui.css?inline';
const params = new URLSearchParams(location.search),
  scenario = params.get('state') || 'normal',
  surface = params.get('surface') || 'options',
  langParam = params.get('lang'),
  themeParam = params.get('theme');
const config = createDefaultConfig();
config.onboardingDismissed = scenario !== 'onboarding';
if (langParam && isUILocaleSetting(langParam)) {
  config.locale = langParam;
}
if (surface !== 'x' && themeParam && isUIThemeSetting(themeParam)) {
  config.theme = themeParam;
} else if (
  surface === 'x' &&
  params.get('uiTheme') &&
  isUIThemeSetting(params.get('uiTheme'))
) {
  config.theme = params.get('uiTheme') as typeof config.theme;
}
config.syncNativeXBlock = false;
config.enableCrowdReport = false;
if (scenario === 'paused') config.enabled = false;
if (scenario === 'keyword-hit') {
  config.rules.keywords.items.push({
    id: 'kw-demo-1',
    pattern: '普通示例',
    isRegex: false,
    enabled: true,
    scopes: ['text'],
    note: 'Demo keyword rule',
  });
}
const snapshot = createDefaultCrowdSnapshot();
snapshot.counts = {
  '2001001': { c: 8, t: 'spam' },
  '2001002': { c: 12, t: 'scam', p: true },
};
snapshot.totalAccounts = 2;
snapshot.totalReports = 20;
const logs: InterceptionLogEntry[] =
  scenario === 'empty'
    ? []
    : Array.from({ length: 8 }, (_, i) => ({
        id: `sample-${i}`,
        tweetId: String(12345001 + i),
        authorUid: String(2001001 + i),
        authorScreenName: `sample_${i + 1}`,
        authorName: [
          '示例 · 窗边',
          '示例 · 山野来信',
          '示例 · 云端日记',
          '示例 · 午后花园',
        ][i % 4],
        tweetSnippet: [
          '记录旅行中的一些碎片与发现。',
          '今日资讯摘要，仅用于界面验收。',
          '这是一条脱敏的示例内容。',
        ][i % 3],
        scene: i % 2 ? 'reply' : 'timeline',
        ruleId: (
          [
            'high_frequency_daily',
            'reply_spam',
            'impersonation',
            'engagement_bait',
          ] as const
        )[i % 4],
        reasonText: [
          '历史日均 180 条，超过当前门槛',
          '评论区极短灌水回复',
          '疑似高仿原推主 (@sample_author)',
          '口令引流 / 诱导转赞评',
        ][i % 4],
        timestamp: Date.now() - i * 600000,
        evidence: [{ label: '数据类型', value: '脱敏测试样本' }],
        ...(i === 1
          ? {
              suspectedFalsePositive: true,
              suspectedSignals: [
                'high_followers' as const,
                'follower_reply' as const,
              ],
            }
          : {}),
      }));
const recentDates = trailingLocalDates(7);
const seededDailyHistory =
  scenario === 'empty'
    ? recentDates.map((date) => ({ date, blocked: 0, ads: 0 }))
    : recentDates.map((date, idx) => ({
        date,
        blocked: [14, 22, 19, 31, 28, 36, 42][idx] ?? 18,
        ads: [5, 7, 4, 9, 6, 8, 12][idx] ?? 5,
      }));
const cloudSyncSeed =
  scenario === 'sync-conflict'
    ? {
        enabled: true,
        status: 'conflict' as const,
        remoteUpdatedAt: Date.now() - 600_000,
        pendingRemote: {
          version: 1 as const,
          enabled: true,
          preset: 'strict' as const,
          presetVersion: 3,
          interceptionMode: 'strip' as const,
          sceneModes: {
            for_you: 'strip' as const,
            following: 'inherit' as const,
            lists: 'inherit' as const,
            reply: 'collapse' as const,
            search: 'inherit' as const,
          },
          exemptFollowing: true,
          exemptFollowers: true,
          profileSceneBadgeOnly: true,
          locale: 'en' as const,
          theme: 'light' as const,
          enableCloudKeywords: true,
          enabledCloudLangGroups: ['universal' as const, 'en' as const],
          disabledCloudKeywordIds: [],
          rules: createDefaultConfig('strict').rules,
          installedPacks: [],
        },
      }
    : defaultCloudSyncMeta();
const healthSeed =
  scenario === 'degraded'
    ? {
        status: 'degraded' as const,
        consecutiveZeroCount: 5,
        firstFailureAt: Date.now() - 120_000,
        lastFailureAt: Date.now() - 5_000,
        endpoints: ['HomeTimeline'],
        topKeys: ['data.home'],
      }
    : defaultParseHealth();
const activeCatalogLang = (
  langParam && langParam in storeCatalog ? langParam : 'en'
) as keyof typeof storeCatalog;
const fx = storeCatalog[activeCatalogLang].fixture;
const seededNow = Date.now();
const seededTopSignals: TopSignalEntry[] =
  scenario === 'empty'
    ? []
    : [
        {
          tweetId: '12345001',
          authorUid: '3001001',
          authorScreenName: fx.xrayHandle,
          authorName: fx.xrayAuthor,
          authorFollowers: 6200,
          textSnippet: fx.radarGems[0] ?? fx.xrayPost,
          publishedAtMs: seededNow - 35 * 60_000,
          capturedAtMs: seededNow - 20 * 60_000,
          updatedAtMs: seededNow - 2 * 60_000,
          scene: 'timeline',
          isEarlyBreakout: true,
          isBookmarkGem: true,
          isLowReplyViral: true,
          reachRatio: 23.9,
          bookmarkToLikeRatio: 0.69,
          viewsPerMinute: 4228,
          viewCount: 148_000,
          favoriteCount: 2840,
          bookmarkCount: 1960,
          replyCount: 14,
          primaryDomain: 'keepxclean.com',
          pinned: true,
        },
        {
          tweetId: '12345002',
          authorUid: '3001002',
          authorScreenName: fx.qpHandle,
          authorName: fx.qpAuthor,
          authorFollowers: 7400,
          textSnippet: fx.radarGems[1] ?? fx.qpPost,
          publishedAtMs: seededNow - 95 * 60_000,
          capturedAtMs: seededNow - 50 * 60_000,
          updatedAtMs: seededNow - 10 * 60_000,
          scene: 'timeline',
          isEarlyBreakout: false,
          isBookmarkGem: true,
          reachRatio: 8.6,
          bookmarkToLikeRatio: 0.74,
          viewsPerMinute: 673,
          viewCount: 64_000,
          favoriteCount: 1120,
          bookmarkCount: 830,
          replyCount: 19,
          primaryDomain: 'github.com',
        },
        {
          tweetId: '12345003',
          authorUid: '3001003',
          authorScreenName: fx.xrayHandle2,
          authorName: fx.xrayAuthor2,
          authorFollowers: 5900,
          textSnippet: fx.radarGems[2] ?? fx.xrayPost2,
          publishedAtMs: seededNow - 50 * 60_000,
          capturedAtMs: seededNow - 30 * 60_000,
          updatedAtMs: seededNow - 6 * 60_000,
          scene: 'timeline',
          isEarlyBreakout: true,
          isBookmarkGem: false,
          isLowReplyViral: true,
          reachRatio: 15.6,
          bookmarkToLikeRatio: 0.37,
          viewsPerMinute: 1840,
          viewCount: 92_000,
          favoriteCount: 1410,
          bookmarkCount: 520,
          replyCount: 11,
        },
      ];
const values: Record<string, unknown> = {
  [STORAGE_KEYS.CONFIG]: config,
  [STORAGE_KEYS.CROWD_SNAPSHOT]: snapshot,
  [STORAGE_KEYS.INTERCEPTION_LOGS]: logs,
  [STORAGE_KEYS.TOP_SIGNALS]: seededTopSignals,
  [UI_KEYS.stats]: {
    ...defaultStats(),
    todayBlocked: scenario === 'empty' ? 0 : 128,
    totalBlocked: scenario === 'empty' ? 0 : 2846,
    todayAdsHidden: scenario === 'empty' ? 0 : 34,
    totalAdsHidden: scenario === 'empty' ? 0 : 612,
    byRule:
      scenario === 'empty'
        ? {}
        : {
            high_frequency_daily: 48,
            reply_spam: 34,
            impersonation: 18,
            engagement_bait: 16,
            keyword: 12,
            promoted_ad: 612,
          },
    dailyHistory: seededDailyHistory,
  },
  [UI_KEYS.sync]: {
    status: scenario === 'offline' ? 'error' : 'success',
    source: 'network',
    lastSuccess: Date.now() - 120000,
    error: scenario === 'offline' ? '测试网络离线' : undefined,
  },
  [UI_KEYS.cloudSync]: cloudSyncSeed,
  [UI_KEYS.health]: healthSeed,
  [UI_KEYS.operations]: [],
  [UI_KEYS.imports]: [],
  [UI_KEYS.viewers]: {
    7: {
      restId: '123',
      screenName: 'test_viewer',
      reporterHash: 'a'.repeat(64),
      accountAgeDays: 365,
      followersCount: 100,
    },
  },
};
if (scenario !== 'empty') {
  config.localBlocklistUids['2001001'] = {
    uid: '2001001',
    screenName: 'sample_1',
    name: '示例账号',
    tag: 'spam',
    addedAt: Date.now(),
  };
  config.whitelistUids['3001001'] = {
    uid: '3001001',
    screenName: 'sample_friend',
    name: '示例 · 阅读伙伴',
    addedAt: Date.now(),
  };
}
const syncValues: Record<string, unknown> = {};
const storageListeners = new Set<
  (changes: Record<string, unknown>, area: string) => void
>();
const nativeCalls: unknown[] = [];
Object.defineProperty(window, 'chrome', {
  configurable: true,
  value: {
    storage: {
      local: {
        async get(keys: string | string[] | null) {
          return Object.fromEntries(
            (keys === null
              ? Object.keys(values)
              : typeof keys === 'string'
                ? [keys]
                : keys
            )
              .filter((k) => k in values)
              .map((k) => [k, structuredClone(values[k])])
          );
        },
        async set(patch: Record<string, unknown>) {
          const changes: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(patch)) {
            changes[key] = {
              oldValue: values[key],
              newValue: structuredClone(value),
            };
            values[key] = structuredClone(value);
          }
          storageListeners.forEach((fn) => fn(changes, 'local'));
        },
      },
      sync: {
        QUOTA_BYTES: 102_400,
        QUOTA_BYTES_PER_ITEM: 8192,
        MAX_ITEMS: 512,
        async get(keys?: string | string[] | null) {
          return Object.fromEntries(
            (keys === null || keys === undefined
              ? Object.keys(syncValues)
              : typeof keys === 'string'
                ? [keys]
                : keys
            )
              .filter((k) => k in syncValues)
              .map((k) => [k, structuredClone(syncValues[k])])
          );
        },
        async set(patch: Record<string, unknown>) {
          const changes: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(patch)) {
            changes[key] = {
              oldValue: syncValues[key],
              newValue: structuredClone(value),
            };
            syncValues[key] = structuredClone(value);
          }
          storageListeners.forEach((fn) => fn(changes, 'sync'));
        },
        async remove(keys: string | string[]) {
          const list = typeof keys === 'string' ? [keys] : keys;
          for (const key of list) delete syncValues[key];
        },
        async getBytesInUse() {
          return new TextEncoder().encode(JSON.stringify(syncValues))
            .byteLength;
        },
      },
      onChanged: {
        addListener: (
          fn: (changes: Record<string, unknown>, area: string) => void
        ) => storageListeners.add(fn),
        removeListener: (
          fn: (changes: Record<string, unknown>, area: string) => void
        ) => storageListeners.delete(fn),
      },
    },
    runtime: {
      id: 'kxc-ui-test',
      getURL: (path: string) => `/${path}`,
      getManifest: () => ({ version: '0.10.1' }),
      async sendMessage(message: { action: Command }) {
        try {
          const data = await dispatch(message.action);
          return { ok: true, data };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
    },
    alarms: { create: async () => {}, clear: async () => true },
    permissions: { contains: async () => true, request: async () => true },
    tabs: {
      async query() {
        return [{ id: 7, active: true, title: 'X · 测试标签页', url: 'https://x.com/home' }];
      },
      async reload() {},
      async sendMessage(
        _tab: number,
        message: { action: string; screenName?: string }
      ) {
        nativeCalls.push(message);
        if (scenario === 'native-error')
          return { ok: false, error: '测试 X 同步失败' };
        if (message.action === 'RESOLVE_USER_HANDLE') {
          const handle = String(message.screenName || '').replace(/^@/, '');
          return {
            ok: true,
            viewerUid: '123',
            user: {
              uid: '8800101',
              screenName: handle || 'resolved_user',
              name: `解析示例 · ${handle || 'user'}`,
            },
          };
        }
        return message.action === 'FETCH_EXISTING_BLOCKS'
          ? {
              ok: true,
              viewerUid: '123',
              ids: [
                '2001001',
                '3001001',
                ...Array.from({ length: 504 }, (_, i) => String(4000000 + i)),
              ],
              nextCursor: '0',
            }
          : { ok: true, viewerUid: '123' };
      },
    },
  },
});
const actualFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (
    String(input).includes('keepxclean.com') ||
    String(input).includes('chosen.example')
  ) {
    if (scenario === 'offline') throw Error('测试网络离线');
    return new Response(
      JSON.stringify(
        init?.method === 'POST'
          ? {
              ok: true,
              countedPublicly: true,
              isNewVote: true,
              importedCount: 1,
            }
          : snapshot
      ),
      { status: 200 }
    );
  }
  return actualFetch(input, init);
};
async function dispatch(action: Command): Promise<unknown> {
  switch (action.type) {
    case 'state.get':
      if (scenario === 'loading') return new Promise(() => {});
      if (scenario === 'error') throw Error('测试读取失败');
      return readState();
    case 'config.patch':
    case 'config.preset':
    case 'config.replace':
    case 'config.reset':
    case 'keyword.save':
    case 'keyword.delete':
    case 'domain.save':
    case 'domain.delete':
    case 'cloudKeyword.toggle':
    case 'cloudKeyword.customize':
    case 'cloudLangGroup.toggle':
    case 'target.disable':
    case 'pack.install':
    case 'pack.toggle':
    case 'pack.uninstall':
    case 'account.save':
    case 'account.delete':
      return enqueue(async () =>
        writeConfig(applyConfigCommand(await readConfig(), action))
      );
    case 'cloudSync.enable':
      return enableCloudSync();
    case 'cloudSync.resolve':
      return resolveCloudSync(action.strategy);
    case 'cloudSync.disable':
      return disableCloudSync();
    case 'cloudSync.pushNow':
      return pushCloudSyncNow();
    case 'health.update':
      return updateParseHealth(action.report);
    case 'health.dismiss':
      return dismissParseHealth();
    case 'logs.clear':
      return chrome.storage.local.set({ [STORAGE_KEYS.INTERCEPTION_LOGS]: [] });
    case 'snapshot.refresh':
      return refreshSnapshot();
    case 'account.resolve':
      return resolveAccount(action.query, 7);
    case 'tabs.list':
      return [{ id: 7, title: 'X · 测试标签页' }];
    case 'tabs.reloadX':
      return { reloaded: 1 };
    case 'options.open':
      location.href = buildOptionsUrl(
        '/?surface=options',
        action.page,
        action.query
      );
      return;
    case 'import.read':
      return startImport(action.tabId);
    case 'import.apply':
      return applyImport(action.id, action.share, action.moveConflicts);
    case 'import.cancel':
      return cancelImport(action.id);
    case 'import.retry':
      return retryImport(action.id);
    case 'block.start':
      return startBlock(action.entry, 7, action.followers);
    case 'block.undo':
      return undoBlock(action.id);
    case 'block.reason':
      return changeReason(action.id, action.tag);
    case 'block.retry':
      return retryBlock(action.id, action.stage);
    case 'topSignal.upsert':
      return upsertTopSignalsInStorage(action.entries);
    case 'topSignal.pin':
      return pinTopSignalInStorage(action.tweetId, action.pinned);
    case 'topSignal.delete':
      return deleteTopSignalInStorage(action.tweetId);
    case 'topSignal.clear':
      return clearTopSignalsInStorage(action.keepPinned);
    default:
      throw Error('未配置此测试操作');
  }
}
Object.assign(window, { __kxcTest: { values, syncValues, nativeCalls } });
if (surface === 'x') {
  const isDark = params.get('theme') === 'dark';
  const isProfile = params.get('view') === 'profile';
  const isShowcaseQp = scenario === 'showcase-qp';
  const isShowcaseXray = scenario === 'showcase-xray';
  const isShowcaseSpam = scenario === 'showcase-spam';
  const isRichShowcase = isShowcaseQp || isShowcaseXray || isShowcaseSpam;
  if (isProfile) history.replaceState({}, '', '/sample_3');
  document.body.style.background = isDark ? '#15202b' : '#fff';
  const navLabels = fx.nav.split('|');
  const navIcons = [
    '<path d="M4 10 12 3l8 7v10h-6v-6h-4v6H4z"/>',
    '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  ];
  const showcaseCards = isShowcaseQp
    ? [
        {
          id: '12345001',
          uid: '3001011',
          name: fx.qpAuthor,
          handle: fx.qpHandle,
          time: '28m',
          text: fx.qpPost,
          avatarBg: '#dcfce7',
          avatarFg: '#166534',
        },
        {
          id: '12345002',
          uid: '3001012',
          name: fx.xrayAuthor,
          handle: fx.xrayHandle,
          time: '35m',
          text: fx.xrayPost,
          avatarBg: '#e0f2fe',
          avatarFg: '#075985',
        },
        {
          id: '12345003',
          uid: '3001013',
          name: fx.xrayAuthor2,
          handle: fx.xrayHandle2,
          time: '1h',
          text: fx.reading,
          avatarBg: '#fef3c7',
          avatarFg: '#92400e',
        },
      ]
    : isShowcaseXray
      ? [
          {
            id: '12345001',
            uid: '3001021',
            name: fx.xrayAuthor,
            handle: fx.xrayHandle,
            time: '35m',
            text: fx.xrayPost,
            avatarBg: '#dcfce7',
            avatarFg: '#166534',
          },
          {
            id: '12345002',
            uid: '3001022',
            name: fx.xrayAuthor2,
            handle: fx.xrayHandle2,
            time: '2h',
            text: fx.xrayPost2,
            avatarBg: '#e0f2fe',
            avatarFg: '#075985',
          },
          {
            id: '12345003',
            uid: '3001023',
            name: fx.qpAuthor,
            handle: fx.qpHandle,
            time: '1h',
            text: fx.xrayNotePost,
            avatarBg: '#fef3c7',
            avatarFg: '#92400e',
          },
        ]
      : isShowcaseSpam
        ? [
            {
              id: '12345001',
              uid: '2001001',
              name: 'Daily Alerts',
              handle: 'promo_alerts_99',
              time: '2m',
              text: fx.sample,
              avatarBg: '#fee2e2',
              avatarFg: '#991b1b',
            },
            {
              id: '12345002',
              uid: '3001032',
              name: fx.xrayAuthor,
              handle: fx.xrayHandle,
              time: '18m',
              text: fx.reading,
              avatarBg: '#dcfce7',
              avatarFg: '#166534',
            },
            {
              id: '12345003',
              uid: '2001002',
              name: 'Auto Signal Bot',
              handle: 'fast_reply_bot',
              time: '4m',
              text: fx.sample,
              avatarBg: '#f3f4f6',
              avatarFg: '#374151',
            },
          ]
        : [1, 2, 3].map((i) => ({
            id: String(12345000 + i),
            uid: String(2001000 + i),
            name: `示例账号 ${i}`,
            handle: `sample_${i}`,
            time: '刚刚',
            text: '这是一条用于测试样式隔离与过滤恢复的示例推文。',
            avatarBg: '#e8f4ee',
            avatarFg: '#136f4d',
          }));
  document.body.innerHTML = `<div style="max-width:1160px;margin:auto;display:grid;grid-template-columns:230px 640px;gap:28px;color:${isDark ? '#fff' : '#172b24'};font:15px system-ui"><header class="fixture-sidebar"><h2>${isRichShowcase ? fx.timeline : 'X · 测试宿主'}</h2><nav role="navigation">${navLabels.map((name, i) => `<a href="#fixture-${i}" ${i === 0 ? 'aria-current="page"' : ''}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">${navIcons[i] ?? navIcons[0]}</svg><span>${name}</span></a>`).join('')}</nav><button class="fixture-post">${isRichShowcase ? fx.post : 'Post'}</button></header><main data-testid="primaryColumn">${isProfile ? `<div style="padding:16px 20px;border:1px solid #8c9c9226;margin-bottom:12px"><div data-testid="UserName" style="margin-bottom:10px"><strong style="font-size:19px">示例账号 3</strong><div style="opacity:.65;font-size:14px">@sample_3</div></div><div style="margin-bottom:10px"><div data-testid="UserDescription">专注技术与产品记录的普通创作者。</div></div><div style="margin-bottom:12px;opacity:.7;font-size:13px"><div data-testid="UserProfileHeader_Items">Joined November 2022</div></div><div style="font-size:13px;opacity:.8"><strong>128</strong> Following &nbsp; <strong>1,000</strong> Followers</div></div>` : isRichShowcase ? `<div class="fixture-tabs" role="tablist"><span class="active" role="tab" aria-selected="true">${fx.forYou}</span><span role="tab" aria-selected="false">${fx.following}</span></div>` : `<h2>为你推荐</h2>`}${showcaseCards.map((c) => `<div data-testid="cellInnerDiv" style="border:1px solid #8c9c9226;margin:0 0 -1px"><article data-testid="tweet" style="padding:14px 16px"><div style="display:flex;gap:12px;align-items:flex-start">${isRichShowcase ? `<div style="width:38px;height:38px;border-radius:999px;background:${c.avatarBg};color:${c.avatarFg};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex-shrink:0">${Array.from(c.name)[0] ?? 'X'}</div>` : ''}<div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;align-items:center"><div data-testid="User-Name"><a href="/${c.handle}/status/${c.id}" style="color:inherit;text-decoration:none"><strong>${c.name}</strong> <span style="opacity:.65">@${c.handle} · <time>${c.time}</time></span></a></div><div style="display:flex;align-items:center;gap:8px"><div><button aria-label="Grok actions" style="background:transparent;border:0;color:inherit;opacity:.65;padding:2px;cursor:pointer" title="Grok">✦</button></div><div><div><button data-testid="caret" aria-label="More" style="background:transparent;border:0;color:inherit;opacity:.65;padding:2px;cursor:pointer">···</button></div></div></div></div><div data-testid="tweetText" style="margin:8px 0 0;line-height:1.45">${c.text}</div></div></div></article></div>`).join('')}</main></div><div id="content-root"></div>`;
  const nativeStyle = document.createElement('style');
  nativeStyle.textContent = `
    .fixture-sidebar nav { display:flex; flex-direction:column; align-items:flex-start; }
    .fixture-sidebar nav > a { display:flex; gap:18px; align-items:center; padding:11px 12px; text-decoration:none; color:inherit; font:400 18px/24px system-ui; white-space:nowrap; }
    .fixture-sidebar nav > a[aria-current] { font-weight:700; }
    .fixture-sidebar nav svg { flex-shrink:0; }
    .fixture-post { width:100%; margin-top:12px; border:0; border-radius:28px; background:#0f1419; color:white; padding:13px; font:700 16px system-ui; }
    .fixture-tabs { display:grid; grid-template-columns:1fr 1fr; border:1px solid #8c9c9226; border-bottom:0; font:600 15px system-ui; text-align:center; }
    .fixture-tabs > span { padding:13px 0; color:#536471; position:relative; }
    .fixture-tabs > span.active { color:#0f1419; font-weight:700; }
    .fixture-tabs > span.active::after { content:''; position:absolute; bottom:0; left:50%; transform:translateX(-50%); width:64px; height:3px; border-radius:999px; background:#13865f; }
    @media (max-width:1265px) { .fixture-sidebar { width:72px; } .fixture-sidebar nav { align-items:center; } .fixture-sidebar nav > a span { display:none; } }
  `;
  document.head.append(nativeStyle);
  const controller = new DomController(css);
  const tweets: Record<string, { tweet: ExtractedTweet }> = {};
  if (isShowcaseQp) {
    config.quickPeek = {
      enabled: true,
      replyLoadMode: 'on_demand',
      copyFormat: 'markdown',
      enableShortcuts: true,
      dismissedIntroTip: true,
    };
    config.postXRay = {
      telemetryMode: 'signals_only',
      sensitivity: 'balanced',
      enablePositiveSignals: true,
      enableForensicSignals: true,
      captureTopSignals: true,
    };
    tweets['12345001'] = {
      tweet: {
        tweetId: '12345001',
        createdAtMs: seededNow - 28 * 60_000,
        text: fx.qpPost,
        urls: [],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 28,
        retweetCount: 94,
        favoriteCount: 860,
        bookmarkCount: 310,
        viewCount: 42_000,
        scene: 'timeline',
        poll: {
          choices: [
            { label: fx.qpPollA, count: 780, pct: 78 },
            { label: fx.qpPollB, count: 220, pct: 22 },
          ],
          totalVotes: 1000,
          isFinal: false,
        },
        communityNote: {
          shortTitle: fx.qpNoteTitle,
          text: fx.qpNoteBody,
          urls: [
            {
              label: 'github.com/KeepXClean',
              url: 'https://github.com/KeepXClean/keepxclean',
            },
          ],
        },
        author: {
          restId: '3001011',
          screenName: fx.qpHandle,
          name: fx.qpAuthor,
          bio: 'Browser performance & open-source tooling',
          bioUrls: [],
          createdAt: 'Mon Jan 10 00:00:00 +0000 2021',
          accountAgeDays: 1800,
          statusesCount: 840,
          dailyTweetRate: 0.5,
          followersCount: 6200,
          friendsCount: 240,
          followRatio: 0.04,
          mediaCount: 45,
          favouritesCount: 1200,
          isBlueVerified: true,
          following: false,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345002'] = {
      tweet: {
        tweetId: '12345002',
        createdAtMs: seededNow - 35 * 60_000,
        text: fx.xrayPost,
        urls: ['https://keepxclean.com/bench?ref=demo'],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 14,
        retweetCount: 210,
        favoriteCount: 2840,
        bookmarkCount: 1960,
        viewCount: 148_000,
        scene: 'timeline',
        author: {
          restId: '3001012',
          screenName: fx.xrayHandle,
          name: fx.xrayAuthor,
          bio: 'Systems engineer',
          bioUrls: [],
          createdAt: 'Mon Jan 10 00:00:00 +0000 2020',
          accountAgeDays: 2100,
          statusesCount: 1200,
          dailyTweetRate: 0.6,
          followersCount: 6200,
          friendsCount: 310,
          followRatio: 0.05,
          mediaCount: 80,
          favouritesCount: 2400,
          isBlueVerified: true,
          following: true,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345003'] = {
      tweet: {
        tweetId: '12345003',
        createdAtMs: seededNow - 65 * 60_000,
        text: fx.reading,
        urls: [],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 8,
        favoriteCount: 180,
        bookmarkCount: 64,
        viewCount: 9200,
        scene: 'timeline',
        author: {
          restId: '3001013',
          screenName: fx.xrayHandle2,
          name: fx.xrayAuthor2,
          bio: '',
          bioUrls: [],
          createdAt: '',
          accountAgeDays: 900,
          statusesCount: 410,
          dailyTweetRate: 0.4,
          followersCount: 3400,
          friendsCount: 190,
          followRatio: 0.06,
          mediaCount: 15,
          favouritesCount: 820,
          isBlueVerified: false,
          following: true,
          defaultProfileImage: false,
        },
      },
    };
  } else if (isShowcaseXray) {
    config.postXRay = {
      telemetryMode: 'signals_only',
      sensitivity: 'balanced',
      enablePositiveSignals: true,
      enableForensicSignals: true,
      captureTopSignals: true,
    };
    tweets['12345001'] = {
      tweet: {
        tweetId: '12345001',
        createdAtMs: seededNow - 35 * 60_000,
        text: fx.xrayPost,
        urls: ['https://keepxclean.com/bench?ref=demo'],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 14,
        retweetCount: 320,
        favoriteCount: 2840,
        bookmarkCount: 1960,
        viewCount: 148_000,
        scene: 'timeline',
        author: {
          restId: '3001021',
          screenName: fx.xrayHandle,
          name: fx.xrayAuthor,
          bio: 'Systems & browser architecture',
          bioUrls: [],
          createdAt: 'Mon Jan 10 00:00:00 +0000 2020',
          accountAgeDays: 2100,
          statusesCount: 1120,
          dailyTweetRate: 0.5,
          followersCount: 6200,
          friendsCount: 310,
          followRatio: 0.05,
          mediaCount: 90,
          favouritesCount: 2100,
          isBlueVerified: true,
          following: false,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345002'] = {
      tweet: {
        tweetId: '12345002',
        createdAtMs: seededNow - 110 * 60_000,
        text: fx.xrayPost2,
        urls: ['https://github.com/KeepXClean/keepxclean'],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 24,
        retweetCount: 112,
        favoriteCount: 920,
        bookmarkCount: 680,
        viewCount: 52_000,
        scene: 'timeline',
        author: {
          restId: '3001022',
          screenName: fx.xrayHandle2,
          name: fx.xrayAuthor2,
          bio: 'Anti-spam heuristics & web tooling',
          bioUrls: [],
          createdAt: 'Mon Jan 10 00:00:00 +0000 2021',
          accountAgeDays: 1700,
          statusesCount: 740,
          dailyTweetRate: 0.4,
          followersCount: 8400,
          friendsCount: 280,
          followRatio: 0.03,
          mediaCount: 30,
          favouritesCount: 950,
          isBlueVerified: false,
          following: true,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345003'] = {
      tweet: {
        tweetId: '12345003',
        createdAtMs: seededNow - 85 * 60_000,
        text: fx.xrayNotePost,
        urls: [],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 35,
        favoriteCount: 1200,
        bookmarkCount: 700,
        viewCount: 84_000,
        scene: 'timeline',
        communityNote: {
          shortTitle: fx.qpNoteTitle,
          text: fx.qpNoteBody,
          urls: [
            {
              label: 'keepxclean.com/privacy',
              url: 'https://keepxclean.com/privacy/',
            },
          ],
        },
        author: {
          restId: '3001023',
          screenName: fx.qpHandle,
          name: fx.qpAuthor,
          bio: '',
          bioUrls: [],
          createdAt: '',
          accountAgeDays: 1400,
          statusesCount: 620,
          dailyTweetRate: 0.4,
          followersCount: 5400,
          friendsCount: 200,
          followRatio: 0.04,
          mediaCount: 22,
          favouritesCount: 640,
          isBlueVerified: true,
          following: false,
          defaultProfileImage: false,
        },
      },
    };
  } else if (isShowcaseSpam) {
    config.postXRay = {
      telemetryMode: 'signals_only',
      sensitivity: 'balanced',
      enablePositiveSignals: true,
      enableForensicSignals: true,
      captureTopSignals: true,
    };
    tweets['12345001'] = {
      tweet: {
        tweetId: '12345001',
        createdAtMs: seededNow - 2 * 60_000,
        text: fx.sample,
        urls: [],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 0,
        favoriteCount: 1,
        viewCount: 240,
        scene: 'timeline',
        author: {
          restId: '2001001',
          screenName: 'promo_alerts_99',
          name: 'Daily Alerts',
          bio: '',
          bioUrls: [],
          createdAt: '',
          accountAgeDays: 180,
          statusesCount: 33_000,
          dailyTweetRate: 185,
          followersCount: 420,
          friendsCount: 3900,
          followRatio: 9.2,
          mediaCount: 0,
          favouritesCount: 12,
          isBlueVerified: true,
          following: false,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345002'] = {
      tweet: {
        tweetId: '12345002',
        createdAtMs: seededNow - 24 * 60_000,
        text: fx.reading,
        urls: ['https://keepxclean.com'],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 12,
        favoriteCount: 920,
        bookmarkCount: 650,
        viewCount: 48_000,
        scene: 'timeline',
        author: {
          restId: '3001032',
          screenName: fx.xrayHandle,
          name: fx.xrayAuthor,
          bio: 'Systems engineer',
          bioUrls: [],
          createdAt: '',
          accountAgeDays: 1900,
          statusesCount: 820,
          dailyTweetRate: 0.4,
          followersCount: 6200,
          friendsCount: 240,
          followRatio: 0.04,
          mediaCount: 40,
          favouritesCount: 1200,
          isBlueVerified: true,
          following: true,
          defaultProfileImage: false,
        },
      },
    };
    tweets['12345003'] = {
      tweet: {
        tweetId: '12345003',
        createdAtMs: seededNow - 4 * 60_000,
        text: fx.sample,
        urls: [],
        hashtagCount: 0,
        cashtagCount: 0,
        isPromoted: false,
        isReply: false,
        replyCount: 0,
        favoriteCount: 0,
        viewCount: 110,
        scene: 'timeline',
        author: {
          restId: '2001002',
          screenName: 'fast_reply_bot',
          name: 'Auto Signal Bot',
          bio: '',
          bioUrls: [],
          createdAt: '',
          accountAgeDays: 90,
          statusesCount: 21_600,
          dailyTweetRate: 240,
          followersCount: 180,
          friendsCount: 2100,
          followRatio: 11.6,
          mediaCount: 0,
          favouritesCount: 5,
          isBlueVerified: false,
          following: false,
          defaultProfileImage: false,
        },
      },
    };
  } else {
    for (let i = 1; i <= 3; i++)
      tweets[String(12345000 + i)] = {
        tweet: {
          tweetId: String(12345000 + i),
          text: '普通示例',
          urls: [],
          hashtagCount: 0,
          cashtagCount: 0,
          isPromoted: false,
          isReply: false,
          replyCount: 0,
          favoriteCount: 0,
          viewCount: 0,
          scene: 'timeline',
          author: {
            restId: String(2001000 + i),
            screenName: `sample_${i}`,
            name: `示例账号 ${i}`,
            bio: '',
            bioUrls: [],
            createdAt: '',
            accountAgeDays: 365,
            statusesCount: 100,
            dailyTweetRate: i === 2 ? 180 : 1,
            followersCount: 1000,
            friendsCount: 100,
            followRatio: 0.1,
            mediaCount: 0,
            favouritesCount: 0,
            isBlueVerified: false,
            following: false,
            defaultProfileImage: false,
          },
        },
      };
  }
  config.interceptionMode = 'collapse';
  controller.update(config, snapshot);
  controller.ingest(tweets, {});
  controller.start();
  const root = document
    .getElementById('content-root')!
    .attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const container = document.createElement('div');
  root.append(style, container);
  createRoot(container).render(
    <ContentApp
      controller={controller}
      onNativeTweetAction={
        isRichShowcase
          ? async () => ({ ok: true as const, channel: 'dom' as const })
          : undefined
      }
      onNativeFollowUser={
        isRichShowcase ? async () => ({ ok: true as const }) : undefined
      }
      onTriggerNativeReply={isRichShowcase ? () => 'modal' as const : undefined}
    />
  );
  let lastConfig = config,
    lastSnapshot = snapshot;
  subscribe(() => {
    const state = getState();
    if (
      state.data &&
      (lastConfig !== state.data.config || lastSnapshot !== state.data.snapshot)
    ) {
      lastConfig = state.data.config;
      lastSnapshot = state.data.snapshot;
      controller.update(lastConfig, lastSnapshot);
    }
  });
} else {
  if (surface === 'popup')
    document.documentElement.classList.add('kxc-popup-document');
  createRoot(document.getElementById('root')!).render(
    surface === 'popup' ? <Popup /> : <Options />
  );
}

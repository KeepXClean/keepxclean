import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  STORAGE_KEYS,
  type AboutAccountRecord,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type TopSignalEntry,
} from '@keepxclean/shared';
import {
  enableCloudSync,
  extractSyncedPayload,
  pullCloudSyncIfEnabled,
  resetCloudSyncTimers,
} from '../src/background/cloud-sync';
import { applyConfigCommand } from '../src/background/config';
import {
  clearTopSignalsInStorage,
  deleteTopSignalInStorage,
  enqueue,
  initializeStorage,
  pinTopSignalInStorage,
  readConfig,
  readState,
  saveAboutAccountInStorage,
  setOnConfigWrittenHook,
  upsertTopSignalsInStorage,
  writeConfig,
} from '../src/background/repository';
import { computePreMigrationSyncedHashes } from '../src/background/sync-hash';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { PreferencesPage } from '../src/features/preferences/PreferencesPage';
import { QuickControls } from '../src/features/quick-controls/QuickControls';
import { RulesPage } from '../src/features/rules/RulesPage';
import { setActiveLocaleSetting } from '../src/i18n/core';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  errorText,
  UI_KEYS,
  type Command,
} from '../src/services/model';
import { validateConfig } from '../src/services/validation';
import { mutate, reload } from '../src/state/store';
import { mockChrome } from './mock-chrome';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  if (typeof HTMLDialogElement !== 'undefined') {
    if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
      HTMLDialogElement.prototype.showModal = function showModal(
        this: HTMLDialogElement
      ) {
        this.setAttribute('open', '');
      };
    }
    if (typeof HTMLDialogElement.prototype.close !== 'function') {
      HTMLDialogElement.prototype.close = function close(
        this: HTMLDialogElement
      ) {
        if (!this.hasAttribute('open')) return;
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }
  }
});

interface MountedEntry {
  root: Root;
  container: HTMLDivElement;
}

const mountedEntries: MountedEntry[] = [];
const activeControllers: DomController[] = [];

async function renderMounted(element: ReactElement): Promise<MountedEntry> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const entry: MountedEntry = { root, container };
  mountedEntries.push(entry);
  await act(async () => {
    root.render(element);
  });
  return entry;
}

async function flushUi() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setControlValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

async function clickEl(el: Element | null | undefined) {
  if (!el) throw new Error('Expected element to exist before click');
  await act(async () => {
    (el as HTMLElement).click();
  });
}

function makeSnowflakeId(timestampMs: number, seq = 0n): string {
  const TWITTER_EPOCH = 1288834974657n;
  const delta = BigInt(Math.max(1, Math.floor(timestampMs))) - TWITTER_EPOCH;
  return String((delta << 22n) | seq);
}

function makeAuthor(
  restId: string,
  screenName: string,
  overrides: Partial<ExtractedAuthor> = {}
): ExtractedAuthor {
  return {
    restId,
    screenName,
    name: screenName,
    bio: '',
    bioUrls: [],
    createdAt: '2021-01-01T00:00:00.000Z',
    accountAgeDays: 1500,
    statusesCount: 400,
    dailyTweetRate: 0.5,
    followersCount: 1200,
    friendsCount: 300,
    followRatio: 0.25,
    mediaCount: 20,
    favouritesCount: 150,
    isBlueVerified: false,
    following: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(
  tweetId: string,
  author: ExtractedAuthor,
  text: string,
  overrides: Partial<ExtractedTweet> = {}
): ExtractedTweet {
  return {
    tweetId,
    text,
    scene: 'timeline',
    isReply: false,
    hasMedia: false,
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    replyCount: 8,
    favoriteCount: 120,
    viewCount: 18_000,
    bookmarkCount: 64,
    author,
    ...overrides,
  };
}

async function setupUiHarness(
  options: {
    config?: FilterConfig;
    snapshot?: CrowdBlockSnapshot;
    topSignals?: TopSignalEntry[];
    aboutAccounts?: Record<string, AboutAccountRecord>;
    tabId?: number;
  } = {}
) {
  const cfg = options.config ?? {
    ...createDefaultConfig('standard'),
    locale: 'en',
    onboardingDismissed: true,
  };
  const snapshot = options.snapshot ?? createDefaultCrowdSnapshot();
  const tabId = options.tabId ?? 42;
  const env = mockChrome({
    [STORAGE_KEYS.CONFIG]: cfg,
    [STORAGE_KEYS.CROWD_SNAPSHOT]: snapshot,
    [STORAGE_KEYS.INTERCEPTION_LOGS]: [],
    [STORAGE_KEYS.HANDLE_HISTORY]: {},
    [STORAGE_KEYS.PROTECTED_ANCHORS]: {},
    [STORAGE_KEYS.TOP_SIGNALS]: options.topSignals ?? [],
    [STORAGE_KEYS.ABOUT_ACCOUNTS]: options.aboutAccounts ?? {},
    [UI_KEYS.stats]: defaultStats(),
    [UI_KEYS.cloudSync]: defaultCloudSyncMeta(),
    [UI_KEYS.health]: defaultParseHealth(),
    [UI_KEYS.sync]: { status: 'idle', source: 'builtin' },
    [UI_KEYS.operations]: [],
    [UI_KEYS.imports]: [],
    [UI_KEYS.viewers]: {
      [String(tabId)]: {
        restId: '999999',
        screenName: 'viewer_self',
        accountAgeDays: 900,
        followersCount: 520,
        reporterHash: 'a'.repeat(64),
      },
    },
  });
  const dispatchedCommands: Command[] = [];

  env.api.runtime.sendMessage.mockImplementation(
    async (message: { type?: string; action?: Command }) => {
      if (message?.type !== 'KXC_COMMAND' || !message.action) {
        return { ok: false, error: 'Invalid command envelope' };
      }
      dispatchedCommands.push(message.action);
      try {
        switch (message.action.type) {
          case 'state.get':
            return { ok: true, data: await readState() };
          case 'config.patch':
          case 'config.preset':
          case 'config.replace':
          case 'config.reset':
          case 'keyword.save':
          case 'keyword.delete':
          case 'domain.save':
          case 'domain.delete':
          case 'account.save':
          case 'account.delete':
          case 'note.save':
          case 'note.delete': {
            const action = message.action;
            const saved = await enqueue(async () =>
              writeConfig(applyConfigCommand(await readConfig(), action))
            );
            return { ok: true, data: saved };
          }
          case 'topSignal.upsert': {
            const entries = message.action.entries;
            return {
              ok: true,
              data: await enqueue(() => upsertTopSignalsInStorage(entries)),
            };
          }
          case 'topSignal.pin': {
            const { tweetId, pinned } = message.action;
            return {
              ok: true,
              data: await enqueue(() => pinTopSignalInStorage(tweetId, pinned)),
            };
          }
          case 'topSignal.delete': {
            const { tweetId } = message.action;
            return {
              ok: true,
              data: await enqueue(() => deleteTopSignalInStorage(tweetId)),
            };
          }
          case 'topSignal.clear': {
            const keepPinned = message.action.keepPinned !== false;
            return {
              ok: true,
              data: await enqueue(() => clearTopSignalsInStorage(keepPinned)),
            };
          }
          case 'aboutAccount.save': {
            const { record } = message.action;
            return {
              ok: true,
              data: await enqueue(() => saveAboutAccountInStorage(record)),
            };
          }
          default:
            return { ok: true, data: undefined };
        }
      } catch (err) {
        return { ok: false, error: errorText(err) };
      }
    }
  );

  setActiveLocaleSetting(cfg.locale);
  await act(async () => {
    await reload();
  });

  return { env, dispatchedCommands, tabId };
}

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetCloudSyncTimers();
  setOnConfigWrittenHook(undefined);
  while (mountedEntries.length > 0) {
    const entry = mountedEntries.pop()!;
    await act(async () => {
      entry.root.unmount();
    });
    entry.container.remove();
  }
  while (activeControllers.length > 0) {
    activeControllers.pop()!.dispose();
  }
  document.body.innerHTML = '';
  delete document.documentElement.dataset.kxcHideTrends;
  delete document.documentElement.dataset.kxcHideWtf;
  delete document.documentElement.dataset.kxcHideGrokFab;
  location.hash = '';
});

describe('KeepXClean v0.6.0 Sub-Header Velocity Strip, Top Signal Radar, Deep Check & Declutter Suite', () => {
  it('migrates v0.5.0 (presetVersion: 5) configs losslessly to v0.6.0 (presetVersion: 6) without Cloud Sync conflict and isolates Top Signals from sync', async () => {
    const makeLegacyV050 = (preset: 'light' | 'standard' | 'strict') => {
      const base = structuredClone(
        createDefaultConfig(preset)
      ) as unknown as Record<string, unknown>;
      base.presetVersion = 5;
      delete base.postXRay;
      delete base.uiClean;
      const rules = base.rules as Record<string, Record<string, unknown>>;
      delete rules.feedCleaner;
      delete rules.replySpam!.blockSniperReplies;
      delete rules.replySpam!.sniperMaxLatencySeconds;
      delete rules.replySpam!.blockCrossThreadDuplicates;
      return base;
    };

    const rawStd = makeLegacyV050('standard');
    const migratedStd = validateConfig(rawStd);
    expect(migratedStd.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(migratedStd.presetVersion).toBe(8);
    expect(migratedStd.postXRay?.telemetryMode).toBe('signals_only');
    expect(migratedStd.uiClean).toEqual({
      hideSidebarTrends: false,
      hideSidebarWhoToFollow: false,
      hideFloatingGrok: false,
      hideLeftNavBloat: false,
      defaultFollowingTab: false,
      hideRepostsInFollowing: false,
    });
    expect(migratedStd.rules.feedCleaner?.enabled).toBe(true);
    expect(migratedStd.rules.replySpam.blockSniperReplies).toBe(true);
    expect(migratedStd.rules.replySpam.blockCrossThreadDuplicates).toBe(true);

    // Also verify v0.6.x (presetVersion: 6, telemetryMode: 'always_main') migrates cleanly to signals_only,
    // while explicit 'always_main' at presetVersion >= 7 is respected!
    const rawV061 = {
      ...structuredClone(createDefaultConfig('standard')),
      presetVersion: 6,
      postXRay: {
        telemetryMode: 'always_main',
        enablePositiveSignals: true,
        sensitivity: 'strict',
        enableForensicSignals: true,
        captureTopSignals: true,
      },
    };
    const migratedFromV061 = validateConfig(rawV061);
    expect(migratedFromV061.presetVersion).toBe(8);
    expect(migratedFromV061.postXRay?.telemetryMode).toBe('signals_only');
    const preV061Hashes = await computePreMigrationSyncedHashes(
      rawV061,
      migratedFromV061
    );
    expect(preV061Hashes.size).toBeGreaterThan(0);

    const explicitV070Always = validateConfig({
      ...migratedFromV061,
      presetVersion: 7,
      postXRay: {
        ...migratedFromV061.postXRay!,
        telemetryMode: 'always_main',
      },
    });
    expect(explicitV070Always.postXRay?.telemetryMode).toBe('always_main');

    const migratedLight = validateConfig(makeLegacyV050('light'));
    expect(migratedLight.rules.feedCleaner?.enabled).toBe(false);
    expect(migratedLight.rules.replySpam.blockSniperReplies).toBe(false);

    // Cloud Sync conflict-free hash progression across v0.5.0 -> v0.6.0
    const remoteUpdated = createDefaultConfig('standard');
    remoteUpdated.rules.domainFilter.items.push({
      id: 'dom-remote-1',
      domain: 'aff-spam.example',
      enabled: true,
    });
    const seedEnv = mockChrome({ [STORAGE_KEYS.CONFIG]: remoteUpdated });
    await enableCloudSync();
    const remoteSyncSnapshot = structuredClone(seedEnv.syncValues);

    const preHashes = await computePreMigrationSyncedHashes(rawStd, migratedStd);
    const [legacyV050Hash] = [...preHashes];
    expect(legacyV050Hash).toBeTruthy();

    const upgradeEnv = mockChrome({
      [STORAGE_KEYS.CONFIG]: rawStd,
      [UI_KEYS.cloudSync]: {
        enabled: true,
        status: 'synced',
        deviceId: 'dev-a',
        lastSyncedSha256: legacyV050Hash,
      },
    });
    await upgradeEnv.api.storage.sync.set(remoteSyncSnapshot);

    await initializeStorage();
    await pullCloudSyncIfEnabled();

    const upgradedMeta = upgradeEnv.values[UI_KEYS.cloudSync] as {
      status: string;
    };
    expect(upgradedMeta.status).toBe('synced');
    const cfgAfterPull = await readConfig();
    expect(cfgAfterPull.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(
      cfgAfterPull.rules.domainFilter.items.some(
        (d) => d.domain === 'aff-spam.example'
      )
    ).toBe(true);

    // Strictly verify Top Signals & About Account caches are NEVER included in SyncedConfigPayload
    const syncedKeys = Object.keys(extractSyncedPayload(cfgAfterPull));
    expect(syncedKeys).not.toContain('topSignals');
    expect(syncedKeys).not.toContain('aboutAccounts');
  });

  it('mounts dedicated sub-header velocity strip on main posts, keeps ordinary replies 0px, supports PostXRayPopover actions, HoverCard Content Diet + Deep Check, and uiClean flags', async () => {
    const now = Date.now();
    await setupUiHarness();

    document.body.innerHTML = `
      <div id="timeline">
        <div data-testid="cellInnerDiv" id="cell-main">
          <article data-testid="tweet" id="art-main">
            <div data-testid="User-Name"><a href="/indie_builder">@indie_builder</a></div>
            <div data-testid="tweetText">Shipping local-first engine</div>
            <div><a href="/indie_builder/status/9001"><time>15m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-main-ordinary">
          <article data-testid="tweet" id="art-main-ordinary">
            <div data-testid="User-Name"><a href="/reader_one">@reader_one</a></div>
            <div data-testid="tweetText">Morning coffee and code review</div>
            <div><a href="/reader_one/status/9009"><time>20m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-reply-clean">
          <article data-testid="tweet" id="art-reply-clean">
            <div data-testid="User-Name"><a href="/reader_one">@reader_one</a></div>
            <div data-testid="tweetText">Great write-up, agreed on latency budgets!</div>
            <div><a href="/reader_one/status/9002"><time>10m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-reply-gem">
          <article data-testid="tweet" id="art-reply-gem">
            <div data-testid="User-Name"><a href="/perf_guru">@perf_guru</a></div>
            <div data-testid="tweetText">Benchmark comparison table across 10k nodes</div>
            <div><a href="/perf_guru/status/9003"><time>8m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
      </div>
      <div id="layers">
        <div data-testid="HoverCard" id="native-hovercard">
          <a href="/indie_builder">Indie Builder</a>
        </div>
      </div>
    `;

    const controller = new DomController();
    activeControllers.push(controller);
    const initialState = await readState();
    controller.update(
      {
        ...initialState.config,
        uiClean: {
          hideSidebarTrends: true,
          hideSidebarWhoToFollow: true,
          hideFloatingGrok: true,
        },
      },
      initialState.snapshot,
      initialState.handleHistory,
      initialState.protectedAnchors
    );
    controller.start();

    expect(document.documentElement.dataset.kxcHideTrends).toBe('true');
    expect(document.documentElement.dataset.kxcHideWtf).toBe('true');
    expect(document.documentElement.dataset.kxcHideGrokFab).toBe('true');

    const builder = makeAuthor('70001', 'indie_builder', {
      followersCount: 1000,
      listedCount: 28,
    });
    const reader = makeAuthor('70002', 'reader_one', { followersCount: 400 });
    const guru = makeAuthor('70003', 'perf_guru', { followersCount: 2500 });

    const mainTweetId = makeSnowflakeId(now - 15 * 60_000);
    // Update DOM link to match real Snowflake ID so DomController binds art-main
    document
      .querySelector('#art-main a[href*="/status/"]')!
      .setAttribute('href', `/indie_builder/status/${mainTweetId}`);

    await act(async () => {
      controller.ingest(
        {
          [mainTweetId]: {
            tweet: makeTweet(
              mainTweetId,
              builder,
              'Shipping local-first engine',
              {
                createdAtMs: now - 15 * 60_000,
                scene: 'timeline',
                viewCount: 15_000,
                favoriteCount: 120,
                bookmarkCount: 66,
                urls: ['https://shop.example.com/deal?ref_code=SAVE20'],
              }
            ),
          },
          // Extra builder posts so Content Diet has >= 3 samples (3 orig, 1 RT = 75% orig, 25% RT)
          '9101': {
            tweet: makeTweet('9101', builder, 'Second original post', {
              urls: ['https://docs.example.com/guide'],
            }),
          },
          '9102': {
            tweet: makeTweet('9102', builder, 'Third original post'),
          },
          '9103': {
            tweet: makeTweet('9103', builder, 'RT @someone: Cool release', {
              retweetedText: 'Cool release',
            }),
          },
          '9002': {
            tweet: makeTweet(
              '9002',
              reader,
              'Great write-up, agreed on latency budgets!',
              {
                scene: 'reply',
                isReply: true,
                viewCount: 80,
                favoriteCount: 4,
                bookmarkCount: 0,
              }
            ),
          },
          '9003': {
            tweet: makeTweet(
              '9003',
              guru,
              'Benchmark comparison table across 10k nodes',
              {
                scene: 'reply',
                isReply: true,
                viewCount: 4200,
                favoriteCount: 60,
                bookmarkCount: 30,
              }
            ),
          },
          '9009': {
            tweet: makeTweet(
              '9009',
              reader,
              'Morning coffee and code review',
              {
                scene: 'timeline',
                viewCount: 120,
                favoriteCount: 5,
                bookmarkCount: 0,
              }
            ),
          },
        },
        {
          indie_builder: { author: builder },
        }
      );
      controller.scan();
    });

    const onQueryAboutAccount = vi.fn(async (target: ExtractedAuthor) => {
      const rec: AboutAccountRecord = {
        uid: target.restId,
        screenName: target.screenName,
        basedIn: 'Japan',
        usernameChangeCount: 6,
        verifiedSince: '2026-11',
        isDormantTakeoverSuspect: true,
        fetchedAt: Date.now(),
      };
      await saveAboutAccountInStorage(rec);
      await reload();
      return rec;
    });

    const mounted = await renderMounted(
      <ContentApp
        controller={controller}
        onQueryAboutAccount={onQueryAboutAccount}
      />
    );
    await flushUi();

    // 1. Default `signals_only` visual decluttering: signal-hitting main post shows ONLY high-value pills + domain,
    //    while ordinary unremarkable main posts mount ZERO badge host (0px clutter)!
    const mainArt = document.getElementById('art-main')!;
    const mainBadgeHost = mainArt.querySelector(
      'kxc-inline[data-kxc-kind="badge"]'
    )!;
    expect(mainBadgeHost).toBeTruthy();
    const userNameDiv = mainArt.querySelector('[data-testid="User-Name"]')!;
    expect(userNameDiv.nextElementSibling).toBe(mainBadgeHost);

    const mainStripText = mainBadgeHost.shadowRoot!.textContent ?? '';
    expect(mainStripText).not.toContain('views/m');
    expect(mainStripText).toContain('🚀 Rising Hit 15x');
    expect(mainStripText).toContain('💎 High-Save 55%');
    expect(mainStripText).toContain('shop.example.com');

    expect(
      document
        .getElementById('art-main-ordinary')!
        .querySelector('kxc-inline[data-kxc-kind="badge"]')
    ).toBeNull();

    // 2. Reply progressive disclosure: ordinary clean reply has ZERO badge host; bookmark-gem reply mounts gem pill
    expect(
      document
        .getElementById('art-reply-clean')!
        .querySelector('kxc-inline[data-kxc-kind="badge"]')
    ).toBeNull();
    const gemReplyHost = document
      .getElementById('art-reply-gem')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!;
    expect(gemReplyHost).toBeTruthy();
    expect(gemReplyHost.shadowRoot!.textContent).toContain('50%');

    // 3. Hovering telemetry strip NEVER pops up PostXRayPopover; ONLY explicit click toggles it open/closed!
    const stripBtn = mainBadgeHost.shadowRoot!.querySelector(
      '[data-kxc-telemetry-strip="true"]'
    )!;
    await act(async () => {
      stripBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      stripBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeNull();

    await clickEl(stripBtn);
    await flushUi();
    expect(stripBtn.getAttribute('aria-expanded')).toBe('true');

    // Clicking stripBtn a second time toggles it closed; clicking again re-opens it
    await clickEl(stripBtn);
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeNull();

    await clickEl(stripBtn);
    await flushUi();

    const popover = mounted.container.querySelector(
      '[data-kxc-post-xray-popover="true"]'
    )!;
    expect(popover).toBeTruthy();
    expect(popover.textContent).toContain('🎯 High views · 8 replies');
    expect(popover.textContent).toContain('save-to-like ratio');
    expect(popover.textContent).toContain('Affiliate link');
    expect(popover.textContent).toContain('shop.example.com');
    expect(popover.textContent).toContain('ref_code=SAVE20');

    await clickEl(popover.querySelector('[data-kxc-action="pin-top-signal"]'));
    await flushUi();
    const afterPin = await readState();
    expect(afterPin.topSignals?.some((s) => s.tweetId === mainTweetId && s.pinned)).toBe(
      true
    );

    await clickEl(
      popover.querySelector('[data-kxc-action="block-post-domain"]')
    );
    await flushUi();
    const afterDomain = await readState();
    expect(
      afterDomain.config.rules.domainFilter.items.some(
        (d) => d.domain === 'shop.example.com'
      )
    ).toBe(true);

    // Re-open popover and mute 24h
    await clickEl(stripBtn);
    await flushUi();
    const reopened = mounted.container.querySelector(
      '[data-kxc-post-xray-popover="true"]'
    )!;
    await clickEl(reopened.querySelector('[data-kxc-action="mute-author-24h"]'));
    await flushUi();
    const afterMute = await readState();
    expect(afterMute.config.localBlocklistUids['70001']?.expiresAt).toBeGreaterThan(
      now
    );

    // 4. HoverCard shows Author Content Diet (Last 4: Orig 75% · RT 25%) and 1-click Deep Check
    const hoverHost = document
      .getElementById('native-hovercard')!
      .querySelector('kxc-inline[data-kxc-kind="hovercard"]')!;
    expect(hoverHost).toBeTruthy();
    expect(hoverHost.shadowRoot!.textContent).toContain(
      'Last 4: Orig 75% · RT 25% · Reply 0% ｜ Links 50%'
    );

    const deepBtn = hoverHost.shadowRoot!.querySelector(
      '[data-kxc-action="deep-check"]'
    )!;
    await clickEl(deepBtn);
    await flushUi();
    expect(onQueryAboutAccount).toHaveBeenCalledTimes(1);
    expect(hoverHost.shadowRoot!.textContent).toContain('Based in: Japan');
    expect(hoverHost.shadowRoot!.textContent).toContain('Official renames: 6');
    expect(hoverHost.shadowRoot!.textContent).toContain('suspect bought account');
  });

  it('supports 1-click cross-post switching without blocking backdrop, Quick Peek handoff, author risk diagnostics, off-mode static pills, and pure retweet gem tagging', async () => {
    const now = Date.now();
    await setupUiHarness();

    document.body.innerHTML = `
      <div id="timeline">
        <div data-testid="cellInnerDiv" id="cell-rt">
          <article data-testid="tweet" id="art-rt">
            <div data-testid="User-Name"><a href="/curator_bob">@curator_bob</a></div>
            <div data-testid="tweetText">RT @orig_alice: Deep dive into browser layout engines</div>
            <div><a href="/curator_bob/status/9201"><time>12m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-renamed">
          <article data-testid="tweet" id="art-renamed">
            <div data-testid="User-Name"><a href="/new_alias">@new_alias</a></div>
            <div data-testid="tweetText">Just an ordinary status update</div>
            <div><a href="/new_alias/status/9202"><time>25m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
      </div>
    `;

    const curator = makeAuthor('71001', 'curator_bob', { followersCount: 600 });
    const origAlice = makeAuthor('71002', 'orig_alice', {
      followersCount: 1800,
    });
    const renamedUser = makeAuthor('71003', 'new_alias', {
      followersCount: 500,
    });

    const rtTweetId = makeSnowflakeId(now - 12 * 60_000);
    document
      .querySelector('#art-rt a[href*="/status/"]')!
      .setAttribute('href', `/curator_bob/status/${rtTweetId}`);

    const initialState = await readState();
    const customHistory = {
      ...initialState.handleHistory,
      '71003': {
        current: 'new_alias',
        previous: [
          { screenName: 'legacy_alpha', seenAt: now - 86_400_000 },
          { screenName: 'seed_beta', seenAt: now - 172_800_000 },
        ],
        updatedAt: now,
      },
    };

    const controller = new DomController();
    activeControllers.push(controller);
    controller.update(
      initialState.config,
      initialState.snapshot,
      customHistory,
      initialState.protectedAnchors
    );
    controller.start();

    await act(async () => {
      controller.ingest(
        {
          [rtTweetId]: {
            tweet: makeTweet(
              rtTweetId,
              curator,
              'RT @orig_alice: Deep dive into browser layout engines',
              {
                createdAtMs: now - 12 * 60_000,
                scene: 'timeline',
                viewCount: 0,
                favoriteCount: 0,
                bookmarkCount: 0,
                replyCount: 0,
                retweetCount: 0,
                retweetedAuthor: origAlice,
                retweetedText: 'Deep dive into browser layout engines',
                retweetedCreatedAtMs: now - 20 * 60_000,
                retweetedViewCount: 18_000,
                retweetedFavoriteCount: 150,
                retweetedBookmarkCount: 90,
                retweetedReplyCount: 42,
                retweetedRetweetCount: 37,
              }
            ),
          },
          '9202': {
            tweet: makeTweet(
              '9202',
              renamedUser,
              'Just an ordinary status update',
              {
                createdAtMs: now - 25 * 60_000,
                scene: 'timeline',
                viewCount: 90,
                favoriteCount: 2,
                bookmarkCount: 0,
              }
            ),
          },
        },
        {}
      );
      controller.scan();
    });

    const mounted = await renderMounted(<ContentApp controller={controller} />);
    await flushUi();

    const rtStrip = document
      .getElementById('art-rt')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!
      .shadowRoot!.querySelector('[data-kxc-telemetry-strip="true"]')!;
    const renamedStrip = document
      .getElementById('art-renamed')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!
      .shadowRoot!.querySelector('[data-kxc-telemetry-strip="true"]')!;

    // 1. Open RT PostXRayPopover: no full-screen backdrop blocking the page; pure-RT counts & Gem tag align on origAlice
    await clickEl(rtStrip);
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-popover-backdrop="true"]')
    ).toBeNull();
    let pop = mounted.container.querySelector(
      '[data-kxc-post-xray-popover="true"]'
    )!;
    expect(pop).toBeTruthy();
    expect(pop.textContent).toContain('@orig_alice');
    expect(pop.textContent).toContain('💬 42');
    expect(pop.textContent).toContain('🔁 37');

    const gemBtn = pop.querySelector('[data-kxc-action="tag-gem-author"]');
    expect(gemBtn).toBeTruthy();
    await clickEl(gemBtn);
    await flushUi();
    const afterGem = await readState();
    expect(afterGem.config.accountNotes?.['71002']?.presetId).toBe('gem');
    expect(
      mounted.container.querySelector('[data-kxc-action="tag-gem-author"]')
    ).toBeNull();

    // 2. Single-click directly switches from RT strip to standalone renamed-author strip & shows full rename history
    await clickEl(renamedStrip);
    await flushUi();
    expect(rtStrip.getAttribute('aria-expanded')).toBe('false');
    expect(renamedStrip.getAttribute('aria-expanded')).toBe('true');
    pop = mounted.container.querySelector(
      '[data-kxc-post-xray-popover="true"]'
    )!;
    expect(pop.textContent).toContain('@new_alias');
    expect(pop.textContent).toContain('@legacy_alpha, @seed_beta');

    // 3. Clicking outside dismisses cleanly without blocking
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true })
      );
    });
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeNull();

    // 4. Right-clicking a tweet while PostXRayPopover is open seamlessly dismisses it and opens Quick Peek
    await clickEl(renamedStrip);
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeTruthy();
    await act(async () => {
      document.getElementById('art-rt')!.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 220,
          clientY: 180,
        })
      );
    });
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeNull();
    expect(
      mounted.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeTruthy();

    // Close Quick Peek via Escape, re-open renamed popover, then switch telemetryMode to 'off' -> auto-closes & becomes static
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await flushUi();
    await clickEl(renamedStrip);
    await flushUi();
    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeTruthy();

    await act(async () => {
      await mutate({
        type: 'config.patch',
        patch: {
          postXRay: {
            ...afterGem.config.postXRay,
            telemetryMode: 'off',
          },
        },
      });
      await reload();
    });
    const offState = await readState();
    await act(async () => {
      controller.update(
        offState.config,
        offState.snapshot,
        customHistory,
        offState.protectedAnchors
      );
      controller.scan();
    });
    await flushUi();

    expect(
      mounted.container.querySelector('[data-kxc-post-xray-popover="true"]')
    ).toBeNull();
    const renamedBadgeShadow = document
      .getElementById('art-renamed')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!.shadowRoot!;
    expect(
      renamedBadgeShadow.querySelector('[data-kxc-telemetry-strip="true"]')
    ).toBeNull();
    expect(
      renamedBadgeShadow.querySelector('[data-kxc-telemetry-static="true"]')
    ).toBeTruthy();
  });

  it('renders Top Signal Radar across QuickControls & HistoryPage, PostXRay + FeedCleaner + Sandbox preview on RulesPage, and UIClean on PreferencesPage', async () => {
    const now = Date.now();
    const sampleSignals: TopSignalEntry[] = [
      {
        tweetId: '1880000000000000001',
        authorUid: '801',
        authorScreenName: 'rust_internals',
        authorName: 'Rust Internals',
        authorFollowers: 1200,
        textSnippet: 'Zero-copy parser architecture notes',
        publishedAtMs: now - 25 * 60_000,
        capturedAtMs: now - 10 * 60_000,
        updatedAtMs: now - 10 * 60_000,
        scene: 'timeline',
        isEarlyBreakout: true,
        isBookmarkGem: true,
        reachRatio: 12.4,
        bookmarkToLikeRatio: 0.48,
        viewsPerMinute: 620,
        viewCount: 15_500,
        favoriteCount: 140,
        bookmarkCount: 67,
        primaryDomain: 'github.com',
        pinned: true,
      },
      {
        tweetId: '1880000000000000002',
        authorUid: '802',
        authorScreenName: 'macro_charts',
        authorName: 'Macro Charts',
        authorFollowers: 3000,
        textSnippet: 'Global liquidity weekly breakdown',
        publishedAtMs: now - 40 * 60_000,
        capturedAtMs: now - 5 * 60_000,
        updatedAtMs: now - 5 * 60_000,
        scene: 'timeline',
        isEarlyBreakout: true,
        isBookmarkGem: false,
        reachRatio: 6.2,
        bookmarkToLikeRatio: 0.12,
        viewsPerMinute: 465,
        viewCount: 18_600,
        favoriteCount: 210,
        bookmarkCount: 25,
        pinned: false,
      },
      {
        tweetId: '1880000000000000003',
        authorUid: '803',
        authorScreenName: 'quiet_signal',
        authorName: 'Quiet Signal',
        authorFollowers: 1800,
        textSnippet: 'Calm visual demo with 32k views and only 4 replies',
        publishedAtMs: now - 180 * 60_000,
        capturedAtMs: now - 3 * 60_000,
        updatedAtMs: now - 3 * 60_000,
        scene: 'timeline',
        isEarlyBreakout: false,
        isBookmarkGem: false,
        isLowReplyViral: true,
        reachRatio: 17.8,
        bookmarkToLikeRatio: 0.14,
        viewsPerMinute: 178,
        viewCount: 32_000,
        favoriteCount: 110,
        bookmarkCount: 15,
        replyCount: 4,
        pinned: false,
      },
    ];

    await setupUiHarness({ topSignals: sampleSignals });

    // 1. QuickControls: switch to Top Signal tab, verify entries + low_reply filter, clear unpinned while keeping pinned
    const quickMounted = await renderMounted(<QuickControls drawer />);
    await flushUi();
    const topSignalTabBtn = Array.from(
      quickMounted.container.querySelectorAll(
        '[data-kxc-quick-tabs="true"] button'
      )
    ).find((b) => b.textContent?.includes('Top Signal (3)'))!;
    expect(topSignalTabBtn).toBeTruthy();
    await clickEl(topSignalTabBtn);
    await flushUi();

    expect(
      quickMounted.container.querySelectorAll('[data-kxc-top-signal-row]')
    ).toHaveLength(3);

    await clickEl(
      quickMounted.container.querySelector(
        '[data-kxc-signal-filter="low_reply"]'
      )
    );
    await flushUi();
    expect(
      quickMounted.container.querySelectorAll('[data-kxc-top-signal-row]')
    ).toHaveLength(1);
    expect(quickMounted.container.textContent).toContain(
      '🎯 High views · 4 replies'
    );

    await clickEl(
      quickMounted.container.querySelector('[data-kxc-signal-filter="all"]')
    );
    await flushUi();

    await clickEl(
      quickMounted.container.querySelector('[data-kxc-clear-unpinned="true"]')
    );
    await flushUi();
    expect(
      quickMounted.container.querySelectorAll('[data-kxc-top-signal-row]')
    ).toHaveLength(1);
    expect(
      quickMounted.container.querySelector(
        '[data-kxc-top-signal-row="1880000000000000001"]'
      )
    ).toBeTruthy();

    // 2. HistoryPage deep-link `#/history?tab=signals`
    await act(async () => {
      location.hash = '#/history?tab=signals';
      window.dispatchEvent(new Event('hashchange'));
    });
    const historyMounted = await renderMounted(<HistoryPage />);
    await flushUi();
    expect(
      historyMounted.container.querySelector('[data-kxc-top-signals-list="true"]')
    ).toBeTruthy();
    expect(historyMounted.container.textContent).toContain('rust_internals');

    // 3. RulesPage: Post X-Ray panel, Feed Cleaner rule, and DryRunSandbox Post X-Ray preview
    await act(async () => {
      location.hash = '#/rules?focus=feedCleaner';
      window.dispatchEvent(new Event('hashchange'));
    });
    const rulesMounted = await renderMounted(<RulesPage />);
    await flushUi();

    const postXRayPanel = rulesMounted.container.querySelector(
      '[data-kxc-post-xray-panel="true"]'
    )!;
    expect(postXRayPanel).toBeTruthy();
    expect(
      rulesMounted.container.querySelector('[data-rule-key="feedCleaner"]')
    ).toBeTruthy();

    const sandboxText = rulesMounted.container.querySelector(
      '[data-kxc-sandbox-text="true"]'
    ) as HTMLTextAreaElement;
    const sandboxViews = rulesMounted.container.querySelector(
      '[data-kxc-sandbox-views="true"]'
    ) as HTMLInputElement;
    const sandboxBookmarks = rulesMounted.container.querySelector(
      '[data-kxc-sandbox-bookmarks="true"]'
    ) as HTMLInputElement;
    await act(async () => {
      setControlValue(sandboxText, 'Deep architectural thread on SQLite WAL');
      setControlValue(sandboxViews, '8400');
      setControlValue(sandboxBookmarks, '95');
    });
    await flushUi();

    const sandboxPostXRay = rulesMounted.container.querySelector(
      '[data-kxc-sandbox-post-xray="true"]'
    )!;
    expect(sandboxPostXRay).toBeTruthy();
    expect(sandboxPostXRay.textContent).toContain('70x');

    // 4. PreferencesPage: UIClean toggles persist cleanly
    const prefsMounted = await renderMounted(<PreferencesPage />);
    await flushUi();
    const uiCleanPanel = prefsMounted.container.querySelector(
      '[data-kxc-ui-clean-panel="true"]'
    )!;
    expect(uiCleanPanel).toBeTruthy();
    const switches = uiCleanPanel.querySelectorAll('button[role="switch"]');
    // 7 base toggles + 11 per-item left-nav switches inside collapsible disclosure
    expect(switches.length).toBe(18);
    const navDisclosure = uiCleanPanel.querySelector<HTMLDetailsElement>(
      'details[data-kxc-left-nav-disclosure="true"]'
    )!;
    expect(navDisclosure).toBeTruthy();
    expect(navDisclosure.open).toBe(false);
    const navBadge = () =>
      navDisclosure.querySelector('[data-kxc-left-nav-badge="true"]')?.textContent;
    expect(navBadge()).toBe('All shown');
    await clickEl(switches[0]);
    await flushUi();
    expect((await readConfig()).uiClean?.hideSidebarTrends).toBe(true);
    await clickEl(switches[2]);
    await flushUi();
    expect((await readConfig()).uiClean?.hideSidebarPremium).toBe(true);
    await clickEl(navDisclosure.querySelector('summary')!);
    await flushUi();
    expect(navDisclosure.open).toBe(true);
    const navSwitch = (title: string) =>
      navDisclosure.querySelector<HTMLElement>(
        `button[role="switch"][aria-label='${title}']`
      )!;
    await clickEl(navSwitch('Hide left sidebar "Explore"'));
    await flushUi();
    await clickEl(navSwitch('Hide left sidebar "Home"'));
    await flushUi();
    expect((await readConfig()).uiClean?.hiddenLeftNavItems).toEqual([
      'home',
      'explore',
    ]);
    expect(navBadge()).toBe('2 / 11 hidden');
    expect(
      navSwitch('Hide left sidebar "Home"').getAttribute('aria-checked')
    ).toBe('true');
    await clickEl(navSwitch('Hide left sidebar "Home"'));
    await flushUi();
    expect((await readConfig()).uiClean?.hiddenLeftNavItems).toEqual([
      'explore',
    ]);
    expect(navBadge()).toBe('1 / 11 hidden');
    const resetBtn = navDisclosure.querySelector<HTMLElement>(
      '[data-kxc-left-nav-reset="true"]'
    )!;
    expect(resetBtn).toBeTruthy();
    await clickEl(resetBtn);
    await flushUi();
    expect((await readConfig()).uiClean?.hiddenLeftNavItems).toBeUndefined();
    expect(navBadge()).toBe('All shown');
  });
});

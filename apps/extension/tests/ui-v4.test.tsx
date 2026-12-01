import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  DEFAULT_CLOUD_KEYWORDS,
  RULE_PACK_FORMAT,
  STORAGE_KEYS,
  TIMED_MUTE_DURATIONS_MS,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type InterceptionLogEntry,
} from '@keepxclean/shared';
import {
  applySyncedPayloadToLocal,
  enableCloudSync,
  extractSyncedPayload,
  mergeSyncedPayloads,
  pullCloudSyncIfEnabled,
  reassembleSyncChunks,
  resetCloudSyncTimers,
  validateSyncedPayload,
} from '../src/background/cloud-sync';
import { applyConfigCommand } from '../src/background/config';
import {
  changeDuration,
  changeReason,
  pruneTimedMutesAndSchedule,
  runOperation,
  startBlock,
  TIMED_MUTE_PRUNE_ALARM,
  undoBlock,
} from '../src/background/jobs';
import {
  enqueue,
  initializeStorage,
  readConfig,
  readState,
  setOnConfigWrittenHook,
  writeConfig,
} from '../src/background/repository';
import { computePreMigrationSyncedHashes } from '../src/background/sync-hash';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import { AccountsPage } from '../src/features/accounts/AccountsPage';
import { KeywordsPage } from '../src/features/keywords/KeywordsPage';
import { PreferencesPage } from '../src/features/preferences/PreferencesPage';
import { QuickControls } from '../src/features/quick-controls/QuickControls';
import { RulesPage } from '../src/features/rules/RulesPage';
import { getI18n, setActiveLocaleSetting } from '../src/i18n/core';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  errorText,
  UI_KEYS,
  type Command,
} from '../src/services/model';
import { validateConfig } from '../src/services/validation';
import { reload } from '../src/state/store';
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

function findButtonByText(
  root: ParentNode,
  text: string
): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (btn) => btn.textContent?.trim() === text
  );
}

function findSwitchByLabel(
  root: ParentNode,
  label: string
): HTMLButtonElement | undefined {
  return Array.from(
    root.querySelectorAll<HTMLButtonElement>('button[role="switch"]')
  ).find((btn) => btn.getAttribute('aria-label') === label);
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
    createdAt: '2023-01-01T00:00:00.000Z',
    accountAgeDays: 800,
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
    scene: 'reply',
    isReply: true,
    hasMedia: false,
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    replyCount: 0,
    favoriteCount: 0,
    viewCount: 100,
    author,
    ...overrides,
  };
}

async function setupUiHarness(
  options: {
    config?: FilterConfig;
    snapshot?: CrowdBlockSnapshot;
    logs?: InterceptionLogEntry[];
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
    [STORAGE_KEYS.INTERCEPTION_LOGS]: options.logs ?? [],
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
        reporterHash: 'hash_viewer_999999',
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
          case 'cloudKeyword.toggle':
          case 'cloudKeyword.customize':
          case 'cloudLangGroup.toggle':
          case 'target.disable':
          case 'target.addExclude':
          case 'target.removeExclude':
          case 'pack.install':
          case 'pack.toggle':
          case 'pack.uninstall':
          case 'account.save':
          case 'account.delete': {
            const action = message.action;
            const saved = await enqueue(async () =>
              writeConfig(applyConfigCommand(await readConfig(), action))
            );
            return { ok: true, data: saved };
          }
          case 'account.resolve': {
            const q = message.action.query.trim().replace(/^@/, '');
            return {
              ok: true,
              data: {
                uid: /^\d+$/.test(q) ? q : '99001',
                screenName: /^\d+$/.test(q) ? '' : q,
              },
            };
          }
          case 'block.start': {
            const id = await startBlock(
              message.action.entry,
              tabId,
              message.action.followers,
              Boolean(message.action.nativeAlreadyDone)
            );
            return { ok: true, data: id };
          }
          case 'block.undo': {
            await undoBlock(message.action.id);
            return { ok: true, data: undefined };
          }
          case 'block.reason': {
            await changeReason(message.action.id, message.action.tag);
            return { ok: true, data: undefined };
          }
          case 'block.duration': {
            await changeDuration(message.action.id, message.action.duration);
            return { ok: true, data: undefined };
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
  window.location.hash = '';
  history.replaceState({}, '', '/');
});

describe('KeepXClean v0.4.0 Extension Migration, Timed Mute, Exclude Words, Native Sync & Dual-Track Tags', () => {
  it('migrates v0.3.0 (presetVersion: 3) configs losslessly to v0.4.0 (presetVersion: 4) without false Cloud Sync conflict', async () => {
    const makeLegacyV030 = (preset: 'light' | 'standard' | 'strict') => {
      const base = structuredClone(
        createDefaultConfig(preset)
      ) as unknown as Record<string, unknown>;
      base.presetVersion = 3;
      delete base.nativeXSyncMode;
      delete base.cloudKeywordExcludeWords;
      base.syncNativeXBlock = true;
      base.sceneModes = {
        for_you: preset === 'light' ? 'inherit' : 'strip',
        following: 'inherit',
        lists: 'collapse',
        reply: 'inherit',
        search: 'inherit',
      };
      const replySpam = (base.rules as Record<string, Record<string, unknown>>)
        .replySpam;
      delete replySpam.blockBlueReplySpam;
      delete replySpam.blueReplyMaxFollowers;
      delete replySpam.blockAllLowFollowerBlueReplies;
      return base;
    };

    const stdRaw = makeLegacyV030('standard');
    const stdMigrated = validateConfig(stdRaw);
    expect(stdMigrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(stdMigrated.presetVersion).toBeGreaterThanOrEqual(4);
    expect(stdMigrated.nativeXSyncMode).toBe('block');
    expect(stdMigrated.syncNativeXBlock).toBe(true);
    expect(stdMigrated.sceneModes).toEqual({
      for_you: 'strip',
      following: 'inherit',
      lists: 'collapse',
      communities: 'inherit',
      explore: 'inherit',
      reply: 'inherit',
      search: 'inherit',
    });
    expect(stdMigrated.rules.replySpam.blockBlueReplySpam).toBe(true);
    expect(stdMigrated.rules.replySpam.blueReplyMaxFollowers).toBe(2000);
    expect(stdMigrated.rules.replySpam.blockAllLowFollowerBlueReplies).toBe(
      false
    );

    const strictMigrated = validateConfig(makeLegacyV030('strict'));
    expect(strictMigrated.rules.replySpam.blockBlueReplySpam).toBe(true);
    expect(strictMigrated.rules.replySpam.blueReplyMaxFollowers).toBe(5000);

    const lightMigrated = validateConfig(makeLegacyV030('light'));
    expect(lightMigrated.rules.replySpam.blockBlueReplySpam).toBe(false);
    expect(lightMigrated.rules.replySpam.blueReplyMaxFollowers).toBe(1000);

    const preHashes = await computePreMigrationSyncedHashes(stdRaw, stdMigrated);
    expect(preHashes.size).toBeGreaterThan(0);
    const [preMigrationSyncedHash] = Array.from(preHashes);

    // Zero-conflict Cloud Sync progression when upgrading from v0.3.0 to v0.4.0
    const remoteCfg = createDefaultConfig('standard');
    remoteCfg.rules.keywords.items.push({
      id: 'kw-remote-v040',
      pattern: 'remote_v040_pattern',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });
    remoteCfg.cloudKeywordExcludeWords = {
      'cloud-spam-tg-1': ['official', 'dev'],
    };

    const seedEnv = mockChrome({ [STORAGE_KEYS.CONFIG]: remoteCfg });
    await enableCloudSync();
    const remoteSyncSnapshot = structuredClone(seedEnv.syncValues);

    const upgradeEnv = mockChrome({
      [STORAGE_KEYS.CONFIG]: stdRaw,
      [UI_KEYS.cloudSync]: {
        enabled: true,
        status: 'synced',
        deviceId: 'device-v030',
        lastSyncedSha256: preMigrationSyncedHash,
      },
    });
    await upgradeEnv.api.storage.sync.set(remoteSyncSnapshot);

    await initializeStorage();
    await pullCloudSyncIfEnabled();

    const upgradedMeta = upgradeEnv.values[UI_KEYS.cloudSync] as {
      status: string;
    };
    expect(upgradedMeta.status).toBe('synced');
    const upgradedCfg = await readConfig();
    expect(upgradedCfg.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(upgradedCfg.cloudKeywordExcludeWords).toEqual({
      'cloud-spam-tg-1': ['official', 'dev'],
    });
    expect(upgradedCfg.rules.keywords.items.map((k) => k.id)).toContain(
      'kw-remote-v040'
    );
  });

  it('supports Timed Mute (expiresAt) creation across Popup, Keywords, Domains & Accounts, make-permanent pill, alarm pruning, and whitelist stripping', async () => {
    const now = Date.now();
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.rules.keywords.items.push({
      id: 'kw-expired',
      pattern: 'old_spoiler',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
      expiresAt: now - 5_000,
    });
    cfg.rules.domainFilter.items.push({
      id: 'dom-timed',
      domain: 'temp-spoiler.example',
      enabled: true,
      expiresAt: now + TIMED_MUTE_DURATIONS_MS['7d'],
    });
    cfg.localBlocklistUids['77001'] = {
      uid: '77001',
      screenName: 'expired_user',
      addedAt: now - 90_000_000,
      expiresAt: now - 1_000,
    };

    const { env } = await setupUiHarness({ config: cfg });
    const { m } = getI18n('en');

    // 1. Whitelist never retains expiresAt
    const whiteSaved = applyConfigCommand(await readConfig(), {
      type: 'account.save',
      list: 'white',
      entry: {
        uid: '88001',
        screenName: 'trusted_friend',
        addedAt: now,
        expiresAt: now + 86_400_000,
      },
    });
    expect(whiteSaved.whitelistUids['88001']?.expiresAt).toBeUndefined();

    // 2. QuickControls timed keyword add (24h)
    const popupView = await renderMounted(<QuickControls />);
    await flushUi();
    const quickDuration24h = popupView.container.querySelector<HTMLButtonElement>(
      '[data-kxc-duration="24h"]'
    )!;
    expect(quickDuration24h).toBeTruthy();
    await clickEl(quickDuration24h);
    const quickInput = popupView.container.querySelector<HTMLInputElement>(
      `input[aria-label="${m.quick.quickKeywordAria}"]`
    )!;
    setControlValue(quickInput, 'grand finals spoiler');
    const quickAddBtn = popupView.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.quick.addKeywordAria}"]`
    )!;
    await clickEl(quickAddBtn);
    await flushUi();

    const afterQuickAdd = await readConfig();
    const quickKw = afterQuickAdd.rules.keywords.items.find(
      (k) => k.pattern === 'grand finals spoiler'
    );
    expect(quickKw).toBeDefined();
    expect(quickKw!.expiresAt).toBeGreaterThan(now + 23 * 3_600_000);

    // 3. KeywordsPage make-permanent button clears expiresAt
    const kwView = await renderMounted(<KeywordsPage />);
    await flushUi();
    const makePermBtns = kwView.container.querySelectorAll<HTMLButtonElement>(
      '[data-kxc-make-permanent="true"]'
    );
    expect(makePermBtns.length).toBeGreaterThanOrEqual(1);
    // Clear all visible make-permanent pills in custom keywords tab (both active 24h and expired)
    for (const btn of Array.from(makePermBtns)) {
      await clickEl(btn);
      await flushUi();
    }
    expect(
      (await readConfig()).rules.keywords.items.find(
        (k) => k.pattern === 'grand finals spoiler'
      )?.expiresAt
    ).toBeUndefined();

    // Re-insert an expired keyword so alarm prune can verify keyword cleanup too
    await enqueue(async () => {
      const current = await readConfig();
      current.rules.keywords.items.push({
        id: 'kw-expired-2',
        pattern: 'stale_event',
        isRegex: false,
        scopes: ['text'],
        enabled: true,
        expiresAt: now - 2_000,
      });
      return writeConfig(current);
    });

    // 4. Domains tab make-permanent pill clears domain expiresAt
    const domainsTabBtn = Array.from(
      kwView.container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
    ).find((b) => b.textContent?.includes(m.keywords.tabDomains(1)));
    await clickEl(domainsTabBtn);
    await flushUi();
    const domainPermBtn = kwView.container.querySelector<HTMLButtonElement>(
      '[data-kxc-make-permanent="true"]'
    );
    expect(domainPermBtn).toBeTruthy();
    await clickEl(domainPermBtn);
    await flushUi();
    expect(
      (await readConfig()).rules.domainFilter.items.find(
        (d) => d.id === 'dom-timed'
      )?.expiresAt
    ).toBeUndefined();

    // 5. AccountsPage timed block creation (7d) via modal
    const accView = await renderMounted(<AccountsPage />);
    await flushUi();
    await clickEl(findButtonByText(accView.container, m.accounts.addAccountBtn));
    await flushUi();
    const dialog = accView.container.querySelector('dialog[open]')!;
    expect(dialog).toBeTruthy();
    await clickEl(findButtonByText(dialog, m.common.timedMute['7d']));
    const accInput = dialog.querySelector<HTMLInputElement>('input.input')!;
    setControlValue(accInput, '99001');
    await clickEl(findButtonByText(dialog, m.accounts.editor.confirmBtn));
    await flushUi();
    expect(
      (await readConfig()).localBlocklistUids['99001']?.expiresAt
    ).toBeGreaterThan(now + 6 * 86_400_000);

    // 6. Alarm pruning removes expired items and reschedules next active alarm
    const pruned = await pruneTimedMutesAndSchedule(now);
    expect(pruned).toBe(true);
    const afterPrune = await readConfig();
    expect(
      afterPrune.rules.keywords.items.find((k) => k.id === 'kw-expired-2')
    ).toBeUndefined();
    expect(afterPrune.localBlocklistUids['77001']).toBeUndefined();
    expect(afterPrune.localBlocklistUids['99001']).toBeDefined();
    expect(env.api.alarms.create).toHaveBeenCalledWith(
      TIMED_MUTE_PRUNE_ALARM,
      expect.objectContaining({ when: expect.any(Number) })
    );
  });

  it('adds and removes inline Exclude Words across custom keywords, public cloud keywords, and installed packs with live DOM un-collapse & Cloud Sync merge', async () => {
    const cloudKw = DEFAULT_CLOUD_KEYWORDS.find(
      (k) => k.id === 'cloud-crypto-meme-1'
    )!;
    const cloudSamplePhrase = 'next 100x gem research thread';
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.rules.keywords.items.push({
      id: 'kw-custom-airdrop',
      pattern: 'airdrop',
      isRegex: false,
      scopes: ['text'],
      enabled: true,
    });
    cfg.installedPacks = [
      {
        format: RULE_PACK_FORMAT,
        id: 'pack-crypto-guard',
        name: 'Crypto Guard Pack',
        description: 'Community pack',
        version: '1.0.0',
        updatedAt: '2026-11-30T00:00:00.000Z',
        keywords: [
          {
            id: 'pk-presale',
            pattern: 'presale',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        ],
        enabled: true,
        installedAt: 1_700_000_000_000,
      },
    ];

    const snapshot = createDefaultCrowdSnapshot();
    await setupUiHarness({ config: cfg, snapshot });

    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <div id="cell-custom" data-testid="cellInnerDiv">
          <article data-testid="tweet"><a href="/alice/status/5001"><time>1m</time></a><div>airdrop documentation tutorial</div></article>
        </div>
        <div id="cell-cloud" data-testid="cellInnerDiv">
          <article data-testid="tweet"><a href="/bob/status/5002"><time>1m</time></a><div>${cloudSamplePhrase}</div></article>
        </div>
        <div id="cell-pack" data-testid="cellInnerDiv">
          <article data-testid="tweet"><a href="/carol/status/5003"><time>1m</time></a><div>presale security audit report</div></article>
        </div>
      </main>
    `;

    const alice = makeAuthor('2001', 'alice');
    const bob = makeAuthor('2002', 'bob');
    const carol = makeAuthor('2003', 'carol');

    const controller = new DomController('');
    activeControllers.push(controller);
    controller.update(cfg, snapshot);
    controller.ingest(
      {
        '5001': {
          tweet: makeTweet('5001', alice, 'airdrop documentation tutorial'),
        },
        '5002': {
          tweet: makeTweet('5002', bob, cloudSamplePhrase),
        },
        '5003': {
          tweet: makeTweet('5003', carol, 'presale security audit report'),
        },
      },
      {}
    );

    const contentView = await renderMounted(
      <ContentApp controller={controller} />
    );
    await flushUi();

    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(3);

    const addInlineExcludeForCell = async (cellId: string, word: string) => {
      const cell = document.getElementById(cellId)!;
      const host = cell.querySelector('kxc-inline[data-kxc-kind="collapse"]')!;
      expect(host).toBeTruthy();
      const shadow = host.shadowRoot!;

      await clickEl(shadow.querySelector('.collapse-trigger'));
      await flushUi();

      const addExcludeBtn = shadow.querySelector<HTMLButtonElement>(
        '[data-kxc-action="add-exclude"]'
      )!;
      expect(addExcludeBtn).toBeTruthy();
      await clickEl(addExcludeBtn);
      await flushUi();

      const input = shadow.querySelector<HTMLInputElement>(
        '[data-kxc-exclude-inline-input="true"]'
      )!;
      expect(input).toBeTruthy();
      setControlValue(input, word);
      const saveBtn = shadow.querySelector<HTMLButtonElement>(
        '[data-kxc-exclude-inline-submit="true"]'
      )!;
      await clickEl(saveBtn);
      await flushUi();

      await act(async () => {
        controller.update(await readConfig(), snapshot);
      });
      await flushUi();
    };

    await addInlineExcludeForCell('cell-custom', 'tutorial');
    await addInlineExcludeForCell('cell-cloud', 'research');
    await addInlineExcludeForCell('cell-pack', 'audit');

    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);

    const savedCfg = await readConfig();
    expect(
      savedCfg.rules.keywords.items.find((k) => k.id === 'kw-custom-airdrop')
        ?.excludeWords
    ).toEqual(['tutorial']);
    expect(savedCfg.cloudKeywordExcludeWords?.[cloudKw.id]).toEqual([
      'research',
    ]);
    expect(
      savedCfg.installedPacks?.[0]?.keywordExcludeWords?.['pk-presale']
    ).toEqual(['audit']);

    // Verify Cloud Sync payload serializes & merges cloudKeywordExcludeWords + pack.keywordExcludeWords
    const localSynced = extractSyncedPayload(savedCfg);
    expect(localSynced.cloudKeywordExcludeWords).toEqual({
      [cloudKw.id]: ['research'],
    });

    const remotePeerCfg = structuredClone(savedCfg);
    remotePeerCfg.cloudKeywordExcludeWords = {
      [cloudKw.id]: ['whitelist'],
    };
    remotePeerCfg.installedPacks![0].keywordExcludeWords = {
      'pk-presale': ['report'],
    };
    const mergedPayload = mergeSyncedPayloads(
      localSynced,
      validateSyncedPayload(extractSyncedPayload(remotePeerCfg))
    );
    expect(mergedPayload.cloudKeywordExcludeWords?.[cloudKw.id]).toEqual([
      'research',
      'whitelist',
    ]);
    expect(
      mergedPayload.installedPacks?.[0]?.keywordExcludeWords?.['pk-presale']
    ).toEqual(['audit', 'report']);

    const appliedLocal = applySyncedPayloadToLocal(savedCfg, mergedPayload);
    expect(appliedLocal.cloudKeywordExcludeWords?.[cloudKw.id]).toEqual([
      'research',
      'whitelist',
    ]);

    // Verify Pack upgrade preserves user's local keywordExcludeWords
    const upgradedPackCfg = applyConfigCommand(savedCfg, {
      type: 'pack.install',
      pack: {
        format: RULE_PACK_FORMAT,
        id: 'pack-crypto-guard',
        name: 'Crypto Guard Pack',
        description: 'Upgraded pack',
        version: '1.1.0',
        updatedAt: '2026-12-01T00:00:00.000Z',
        keywords: [
          {
            id: 'pk-presale',
            pattern: 'presale',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        ],
      },
    });
    expect(
      upgradedPackCfg.installedPacks?.[0]?.keywordExcludeWords?.['pk-presale']
    ).toEqual(['audit']);

    // Verify removeExclude cleans up cloud exclude words and omits empty map from sync payload
    const afterRemoveCloud = applyConfigCommand(upgradedPackCfg, {
      type: 'target.removeExclude',
      target: { kind: 'cloud_keyword', id: cloudKw.id },
      word: 'research',
    });
    expect(afterRemoveCloud.cloudKeywordExcludeWords).toBeUndefined();
    const emptyCloudSync = extractSyncedPayload(afterRemoveCloud);
    expect(
      Object.prototype.hasOwnProperty.call(
        emptyCloudSync,
        'cloudKeywordExcludeWords'
      )
    ).toBe(false);

    contentView.root.unmount();
    mountedEntries.pop();
  });

  it('enforces 3-way Native X Sync (none | mute | block), strict temporary mute privacy isolation, and 6s reasonUntil community tag update', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.enableCrowdReport = true;
    cfg.nativeXSyncMode = 'none';

    const { env, tabId } = await setupUiHarness({ config: cfg, tabId: 77 });
    const { m } = getI18n('en');

    const nativeCalls: Array<{ action: string; targetUid?: string }> = [];
    env.api.tabs.sendMessage.mockImplementation(
      async (_tab: unknown, rawMsg: unknown) => {
        const msg = rawMsg as { action: string; targetUid?: string };
        nativeCalls.push({ action: msg.action, targetUid: msg.targetUid });
        if (msg.action === 'GET_VIEWER') {
          return { ok: true, viewerUid: '999999' };
        }
        return { ok: true, viewerUid: '999999' };
      }
    );

    const reportedBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        reportedBodies.push(parsed);
        return new Response(
          JSON.stringify({ ok: true, countedPublicly: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    // 1. PreferencesPage 3-way segmented selector switches none -> mute (before fake timers)
    const prefView = await renderMounted(<PreferencesPage />);
    await flushUi();
    const muteBtn = findButtonByText(
      prefView.container,
      m.preferences.syncNativeModes.mute
    );
    expect(muteBtn).toBeTruthy();
    await clickEl(muteBtn);
    await flushUi();
    expect((await readConfig()).nativeXSyncMode).toBe('mute');
    expect((await readConfig()).syncNativeXBlock).toBe(false);

    // Ensure Cloud Sync payload NEVER leaks nativeXSyncMode
    await enableCloudSync();
    const reassembled = reassembleSyncChunks(env.syncValues);
    if (reassembled.status !== 'ok') throw new Error('Expected ok sync chunks');
    const syncedRaw = JSON.parse(reassembled.rawJson) as Record<
      string,
      unknown
    >;
    expect(
      Object.prototype.hasOwnProperty.call(syncedRaw, 'nativeXSyncMode')
    ).toBe(false);

    vi.useFakeTimers();
    const now = 1_760_000_000_000;
    vi.setSystemTime(now);

    // 2. Permanent block with nativeXSyncMode === 'mute' calls NATIVE_MUTE_USER (not NATIVE_BLOCK_USER)
    const muteOpId = await startBlock(
      {
        uid: '30001',
        screenName: 'noisy_reply_guy',
        addedAt: Date.now(),
        tag: 'spam',
      },
      tabId,
      150,
      false
    );
    await vi.advanceTimersByTimeAsync(5000);
    await runOperation(muteOpId);
    expect(nativeCalls).toContainEqual({
      action: 'NATIVE_MUTE_USER',
      targetUid: '30001',
    });
    expect(nativeCalls.some((c) => c.action === 'NATIVE_BLOCK_USER')).toBe(
      false
    );
    expect(reportedBodies).toContainEqual(
      expect.objectContaining({ targetUid: '30001', tag: 'spam' })
    );

    // 3. Switching a pending permanent block to temporary (24h) inside undo window strictly forces nativeX & community to 'not_requested'
    nativeCalls.length = 0;
    reportedBodies.length = 0;
    const tempConvertedOpId = await startBlock(
      {
        uid: '30002',
        screenName: 'temp_muted_account',
        addedAt: Date.now(),
        tag: 'ad',
      },
      tabId,
      800,
      false
    );
    await changeDuration(tempConvertedOpId, '24h');
    const opsAfterDuration = (
      await env.api.storage.local.get(UI_KEYS.operations)
    )[UI_KEYS.operations] as Array<{
      id: string;
      nativeX: string;
      community: string;
      entry: { expiresAt?: number };
    }>;
    const tempOp = opsAfterDuration.find((o) => o.id === tempConvertedOpId)!;
    expect(tempOp.nativeX).toBe('not_requested');
    expect(tempOp.community).toBe('not_requested');
    expect(tempOp.entry.expiresAt).toBeGreaterThan(Date.now());

    await vi.advanceTimersByTimeAsync(5000);
    await runOperation(tempConvertedOpId);
    expect(nativeCalls).toHaveLength(0);
    expect(reportedBodies).toHaveLength(0);

    // 4. Native X block (nativeAlreadyDone = true) opens 6s reasonUntil window & idempotently re-submits updated objective tag
    reportedBodies.length = 0;
    const nativeBlockOpId = await startBlock(
      {
        uid: '30003',
        screenName: 'native_scammer',
        addedAt: Date.now(),
        tag: 'other',
      },
      tabId,
      40,
      true
    );
    await vi.advanceTimersByTimeAsync(50);
    await runOperation(nativeBlockOpId);
    expect(reportedBodies).toHaveLength(1);
    expect(reportedBodies[0]).toMatchObject({
      targetUid: '30003',
      tag: 'other',
    });

    await vi.advanceTimersByTimeAsync(2000);
    await changeReason(nativeBlockOpId, 'scam');
    await vi.advanceTimersByTimeAsync(50);
    expect(reportedBodies).toHaveLength(2);
    expect(reportedBodies[1]).toMatchObject({
      targetUid: '30003',
      tag: 'scam',
    });
    expect((await readConfig()).localBlocklistUids['30003']?.tag).toBe('scam');
    expect(m.operations.nativeXMutedPill('done')).toBeTruthy();
  });

  it('pre-fills objective tags on rule-intercepted blocks while keeping quick-block neutral, and validates v0.4.0 RulesPage & DomController scenes/cards', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.localBlocklistUids['44002'] = {
      uid: '44002',
      screenName: 'previously_muted',
      addedAt: Date.now() - 100_000,
      expiresAt: Date.now() - 500,
    };

    const snapshot = createDefaultCrowdSnapshot();
    const { dispatchedCommands } = await setupUiHarness({
      config: cfg,
      snapshot,
    });
    const { m } = getI18n('en');

    // 1. RulesPage renders 7 scene rows + notifications safe-mode note + blue-verified reply spam controls
    const rulesView = await renderMounted(<RulesPage />);
    await flushUi();
    await clickEl(rulesView.container.querySelector('.scene-modes-toggle'));
    await flushUi();
    expect(
      rulesView.container.querySelectorAll('[data-scene-mode-row]')
    ).toHaveLength(7);
    expect(rulesView.container.textContent).toContain(
      m.rules.sceneModes.bookmarksNote
    );

    const replySection = rulesView.container.querySelector<HTMLElement>(
      '[data-rule-key="replySpam"]'
    )!;
    await clickEl(replySection.querySelector('button.rule-open'));
    await flushUi();
    const blueSpamSwitch = findSwitchByLabel(
      replySection,
      m.rules.fields.blockBlueReplySpam
    );
    expect(blueSpamSwitch).toBeTruthy();
    expect(blueSpamSwitch!.getAttribute('aria-checked')).toBe('true');

    // 2. DomController + ContentApp: cardText interception, notifications safe-mode preservation, expired quick-block recovery, and dual-track tag prefill
    history.replaceState({}, '', '/alice/status/9000');
    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <div id="cell-scam-card" data-testid="cellInnerDiv">
          <article data-testid="tweet">
            <a href="/scam_bot/status/9001"><time>1m</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
        <div id="cell-clean-expired" data-testid="cellInnerDiv">
          <article data-testid="tweet">
            <a href="/previously_muted/status/9002"><time>2m</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
      </main>
    `;

    const scamBot = makeAuthor('44001', 'scam_bot', {
      followersCount: 90,
      isBlueVerified: true,
    });
    const prevMuted = makeAuthor('44002', 'previously_muted');

    const controller = new DomController('');
    activeControllers.push(controller);
    controller.update(cfg, snapshot);
    controller.ingest(
      {
        '9001': {
          tweet: makeTweet('9001', scamBot, 'Check out our launch', {
            cardText: 'airdrop token claim portal',
            urls: ['https://portal.example/claim'],
            scene: 'reply',
          }),
        },
        '9002': {
          tweet: makeTweet(
            '9002',
            prevMuted,
            'Genuine thoughtful engineering discussion about compilers',
            {
              isReply: false,
              scene: 'notifications',
              timelineFeed: 'communities',
            }
          ),
        },
      },
      {}
    );

    await renderMounted(<ContentApp controller={controller} />);
    await flushUi();

    // Tweet 9001 matched via cardText -> collapsed; expanding & clicking Block pre-fills objective tag 'scam'
    const scamCell = document.getElementById('cell-scam-card')!;
    const scamShadow = scamCell.querySelector(
      'kxc-inline[data-kxc-kind="collapse"]'
    )!.shadowRoot!;
    await clickEl(scamShadow.querySelector('.collapse-trigger'));
    await flushUi();
    await clickEl(findButtonByText(scamShadow, m.content.blockBtn));
    await flushUi();

    const collapseBlockCmd = dispatchedCommands.find(
      (c) => c.type === 'block.start' && c.entry.uid === '44001'
    );
    expect(collapseBlockCmd).toBeDefined();
    if (collapseBlockCmd?.type === 'block.start') {
      expect(collapseBlockCmd.entry.tag).toBe('scam');
    }

    // Tweet 9002 (notifications safe mode + expired localBlocklistUids['44002']) stays visible AND mounts quick-block button; clicking quick-block defaults to 'other'
    const cleanCell = document.getElementById('cell-clean-expired')!;
    const quickHost = cleanCell.querySelector(
      'kxc-inline[data-kxc-kind="quick"]'
    )!;
    expect(quickHost).toBeTruthy();
    const quickBtn = quickHost.shadowRoot!.querySelector('button')!;
    await clickEl(quickBtn);
    await flushUi();

    const quickBlockCmd = dispatchedCommands.find(
      (c) => c.type === 'block.start' && c.entry.uid === '44002'
    );
    expect(quickBlockCmd).toBeDefined();
    if (quickBlockCmd?.type === 'block.start') {
      expect(quickBlockCmd.entry.tag).toBe('other');
    }
  });
});

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_STARTER_PACKS,
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  STORAGE_KEYS,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type HandleHistoryRecord,
  type InterceptionLogEntry,
  type ProtectedAnchor,
} from '@keepxclean/shared';
import {
  enableCloudSync,
  extractSyncedPayload,
  mergeSyncedPayloads,
  pullCloudSyncIfEnabled,
  resetCloudSyncTimers,
} from '../src/background/cloud-sync';
import { applyConfigCommand } from '../src/background/config';
import { applyImport, startBlock, startImport } from '../src/background/jobs';
import {
  deleteProtectedAnchor,
  enqueue,
  initializeStorage,
  observeAuthorsInStorage,
  readConfig,
  readState,
  saveProtectedAnchor,
  setOnConfigWrittenHook,
  writeConfig,
} from '../src/background/repository';
import { computePreMigrationSyncedHashes } from '../src/background/sync-hash';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import { AccountsPage } from '../src/features/accounts/AccountsPage';
import { ImportWizard } from '../src/features/accounts/ImportWizard';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { KeywordsPage } from '../src/features/keywords/KeywordsPage';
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
import { validateConfig, validateSnapshot } from '../src/services/validation';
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

it('previews a temporary mute as a new permanent import and matches the saved count', async () => {
  const config = createDefaultConfig();
  const entry = { uid: '501', addedAt: 1, screenName: '' };
  config.localBlocklistUids['501'] = {
    ...entry,
    expiresAt: Date.now() + 60_000,
  };
  config.localBlocklistUids['502'] = { ...entry, uid: '502' };
  const { env, tabId } = await setupUiHarness({ config });
  env.api.tabs.sendMessage.mockImplementation(async () => ({
    ok: true,
    viewerUid: '999999',
    ids: ['501', '502'],
    nextCursor: '0',
  }));
  const id = await startImport(tabId);
  await vi.waitFor(async () =>
    expect((await readState()).imports[0].status).toBe('preview')
  );
  await act(async () => {
    await reload();
  });
  const { container } = await renderMounted(
    <ImportWizard initialJobId={id} onClose={() => {}} />
  );
  const counters = Array.from(
    container.querySelectorAll('.stat strong'),
    (el) => el.textContent
  );
  expect(counters).toEqual(['1', '1', '0']);
  await act(async () => {
    await applyImport(id, false, false);
  });
  const saved = await readState();
  expect(saved.imports[0]).toMatchObject({ localAdded: 1, skipped: 1 });
  expect(saved.config.localBlocklistUids['501'].expiresAt).toBeUndefined();
});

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
    scene: 'timeline',
    isReply: false,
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
    handleHistory?: Record<string, HandleHistoryRecord>;
    protectedAnchors?: Record<string, ProtectedAnchor>;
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
    [STORAGE_KEYS.HANDLE_HISTORY]: options.handleHistory ?? {},
    [STORAGE_KEYS.PROTECTED_ANCHORS]: options.protectedAnchors ?? {},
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
          case 'account.delete':
          case 'note.save':
          case 'note.delete':
          case 'note.importPackTags': {
            const action = message.action;
            const saved = await enqueue(async () =>
              writeConfig(applyConfigCommand(await readConfig(), action))
            );
            return { ok: true, data: saved };
          }
          case 'anchor.save': {
            const anchor = message.action.anchor;
            await enqueue(() => saveProtectedAnchor(anchor));
            return { ok: true, data: undefined };
          }
          case 'anchor.delete': {
            const uid = message.action.uid;
            await enqueue(() => deleteProtectedAnchor(uid));
            return { ok: true, data: undefined };
          }
          case 'xray.observe': {
            const authors = message.action.authors;
            return {
              ok: true,
              data: await enqueue(() => observeAuthorsInStorage(authors)),
            };
          }
          case 'account.resolve': {
            const q = message.action.query.trim().replace(/^@/, '');
            return {
              ok: true,
              data: {
                uid: /^\d+$/.test(q) ? q : '295218901',
                screenName: /^\d+$/.test(q) ? '' : q,
                name: q,
              },
            };
          }
          case 'block.start': {
            const id = await startBlock(
              message.action.entry,
              tabId,
              message.action.followers,
              Boolean(message.action.nativeAlreadyDone),
              message.action.impersonatedUid
                ? {
                    uid: message.action.impersonatedUid,
                    screenName: message.action.impersonatedScreenName,
                    followers: message.action.impersonatedFollowers,
                  }
                : undefined
            );
            return { ok: true, data: id };
          }
          case 'verdict.submit':
            return {
              ok: true,
              data: { ok: true, countedPublicly: true, impersonationCounted: true },
            };
          case 'tabs.list':
            return {
              ok: true,
              data: [{ id: tabId, title: 'Home / X', current: true }],
            };
          case 'import.read': {
            const id = await startImport(
              message.action.tabId,
              message.action.source
            );
            return { ok: true, data: id };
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

describe('KeepXClean v0.5.0 X-Ray HUD, Impersonation Radar, Cyber Notebook & Closed-Loop Suite', () => {
  it('migrates v0.4.0 (presetVersion: 4) configs losslessly to v0.5.0 (presetVersion: 5) without false Cloud Sync conflict, and merges accountNotes by updatedAt', async () => {
    const makeLegacyV040 = () => {
      const base = structuredClone(
        createDefaultConfig('standard')
      ) as unknown as Record<string, unknown>;
      base.presetVersion = 4;
      delete base.showInlineXRayPills;
      delete base.accountNotes;
      return base;
    };

    const rawV040 = makeLegacyV040();
    const migrated = validateConfig(rawV040);
    expect(migrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(migrated.presetVersion).toBeGreaterThanOrEqual(5);
    expect(migrated.showInlineXRayPills).toBe(true);
    expect(migrated.accountNotes).toEqual({});

    const preHashes = await computePreMigrationSyncedHashes(rawV040, migrated);
    expect(preHashes.size).toBeGreaterThan(0);

    // Find the exact v0.4.0 hash (without showInlineXRayPills/accountNotes and with presetVersion: 4)
    const remoteCfg = createDefaultConfig('standard');
    remoteCfg.accountNotes = {
      '1001': {
        uid: '1001',
        screenName: 'alpha_research',
        presetId: 'gem',
        label: '💎 High-Signal',
        color: 'emerald',
        memo: 'Solid macro charts',
        updatedAt: 2_000,
      },
    };

    const seedEnv = mockChrome({ [STORAGE_KEYS.CONFIG]: remoteCfg });
    await enableCloudSync();
    const remoteSyncSnapshot = structuredClone(seedEnv.syncValues);

    const [v040Hash] = Array.from(preHashes);
    const upgradeEnv = mockChrome({
      [STORAGE_KEYS.CONFIG]: rawV040,
      [UI_KEYS.cloudSync]: {
        enabled: true,
        status: 'synced',
        deviceId: 'device-v040',
        lastSyncedSha256: v040Hash,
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
    expect(upgradedCfg.presetVersion).toBeGreaterThanOrEqual(5);
    expect(upgradedCfg.accountNotes?.['1001']?.label).toBe('💎 High-Signal');

    // Verify mergeSyncedPayloads unions accountNotes by UID where newer updatedAt wins
    const localCfg = createDefaultConfig('standard');
    localCfg.accountNotes = {
      '1001': {
        uid: '1001',
        screenName: 'alpha_research',
        presetId: 'watch',
        label: 'Old Local',
        color: 'sky',
        updatedAt: 1_500,
      },
      '1002': {
        uid: '1002',
        screenName: 'local_only',
        presetId: 'clown',
        label: '🤡 Contrarian',
        color: 'amber',
        updatedAt: 3_000,
      },
    };
    const mergedPayload = mergeSyncedPayloads(
      extractSyncedPayload(localCfg),
      extractSyncedPayload(remoteCfg)
    );
    expect(mergedPayload.accountNotes?.['1001']?.label).toBe('💎 High-Signal');
    expect(mergedPayload.accountNotes?.['1002']?.label).toBe('🤡 Contrarian');

    // Also verify validateSnapshot preserves v0.5.0 tags breakdown and imp consensus
    const snap = createDefaultCrowdSnapshot();
    snap.counts['777888'] = {
      c: 6,
      t: 'impersonation',
      tags: { impersonation: 4, scam: 2 },
      imp: { u: '295218901', h: 'VitalikButerin', c: 4 },
    };
    const validatedSnap = validateSnapshot(snap);
    expect(validatedSnap.counts['777888']).toEqual({
      c: 6,
      t: 'impersonation',
      tags: { impersonation: 4, scam: 2 },
      imp: { u: '295218901', h: 'VitalikButerin', c: 4 },
    });
  });

  it('enforces progressive-disclosure inline pills, HoverCard X-Ray Dock, QuickTagPopover survival across HoverCard unmount, and Impersonation CollapseBar actions', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.enableCrowdReport = true;
    cfg.accountNotes = {
      '50002': {
        uid: '50002',
        screenName: 'noted_analyst',
        presetId: 'gem',
        label: '💎 High-Signal',
        color: 'emerald',
        memo: 'Top researcher',
        updatedAt: 1000,
      },
    };

    const handleHistory: Record<string, HandleHistoryRecord> = {
      '50003': {
        current: 'rebranded_kol',
        previous: [{ screenName: 'rug_puller_2024', seenAt: 500 }],
        updatedAt: 900,
      },
    };

    const { dispatchedCommands } = await setupUiHarness({
      config: cfg,
      handleHistory,
    });

    // Build 4 tweets in DOM:
    // 1) Normal clean tweet (50001) -> MUST mount 0 inline badge hosts!
    // 2) Noted tweet (50002) -> mounts emerald note pill
    // 3) Renamed handle tweet (50003) -> mounts 🔄 Was @rug_puller_2024 pill
    // 4) Global impersonator tweet in timeline (50004, @vitaIikbuterin) -> collapsed with Compare @VitalikButerin & Block & Flag Clone!
    document.body.innerHTML = `
      <div id="feed">
        <div data-testid="cellInnerDiv" id="cell-normal">
          <article data-testid="tweet" id="art-normal">
            <div data-testid="User-Name"><a href="/clean_dev">@clean_dev</a></div>
            <div><a href="/clean_dev/status/8001"><time>1m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-noted">
          <article data-testid="tweet" id="art-noted">
            <div data-testid="User-Name"><a href="/noted_analyst">@noted_analyst</a></div>
            <div><a href="/noted_analyst/status/8002"><time>2m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-renamed">
          <article data-testid="tweet" id="art-renamed">
            <div data-testid="User-Name"><a href="/rebranded_kol">@rebranded_kol</a></div>
            <div><a href="/rebranded_kol/status/8003"><time>3m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-clone">
          <article data-testid="tweet" id="art-clone">
            <div data-testid="User-Name"><a href="/vitaIikbuterin">@vitaIikbuterin</a></div>
            <div><a href="/vitaIikbuterin/status/8004"><time>4m</time></a><button data-testid="caret"></button></div>
          </article>
        </div>
      </div>
      <div id="layers">
        <div data-testid="HoverCard" id="native-hovercard">
          <a href="/clean_dev">Clean Dev</a>
        </div>
      </div>
    `;

    const controller = new DomController();
    activeControllers.push(controller);
    const stateNow = await readState();
    controller.update(
      {
        ...stateNow.config,
        postXRay: {
          ...stateNow.config.postXRay!,
          telemetryMode: 'signals_only',
        },
      },
      stateNow.snapshot,
      stateNow.handleHistory,
      stateNow.protectedAnchors
    );
    controller.start();

    const cleanAuthor = makeAuthor('50001', 'clean_dev', {
      listedCount: 42,
      accountAgeDays: 1500,
    });
    const notedAuthor = makeAuthor('50002', 'noted_analyst');
    const renamedAuthor = makeAuthor('50003', 'rebranded_kol');
    const cloneAuthor = makeAuthor('50004', 'vitaIikbuterin', {
      name: 'Vitalik Buterin',
      followersCount: 45,
      isBlueVerified: true,
    });

    await act(async () => {
      controller.ingest(
        {
          '8001': {
            tweet: makeTweet('8001', cleanAuthor, 'Shipping TypeScript 5.8 today'),
          },
          '8002': {
            tweet: makeTweet('8002', notedAuthor, 'Deep dive on L2 sequencing'),
          },
          '8003': {
            tweet: makeTweet('8003', renamedAuthor, 'New project launching soon'),
          },
          '8004': {
            tweet: makeTweet('8004', cloneAuthor, 'Hello builders!'),
          },
        },
        {
          clean_dev: { author: cleanAuthor },
          noted_analyst: { author: notedAuthor },
          rebranded_kol: { author: renamedAuthor },
          vitaiikbuterin: { author: cloneAuthor },
        }
      );
    });

    const mounted = await renderMounted(<ContentApp controller={controller} />);
    await flushUi();

    // 1. Progressive disclosure: normal tweet has ZERO badge host
    expect(
      document
        .getElementById('art-normal')!
        .querySelector('kxc-inline[data-kxc-kind="badge"]')
    ).toBeNull();

    // 2. Noted tweet mounts emerald note pill
    const notedBadgeHost = document
      .getElementById('art-noted')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!;
    expect(notedBadgeHost).toBeTruthy();
    expect(notedBadgeHost.shadowRoot!.textContent).toContain('💎 High-Signal');

    // 3. Renamed tweet mounts Was @rug_puller_2024 pill
    const renamedBadgeHost = document
      .getElementById('art-renamed')!
      .querySelector('kxc-inline[data-kxc-kind="badge"]')!;
    expect(renamedBadgeHost).toBeTruthy();
    expect(renamedBadgeHost.shadowRoot!.textContent).toContain(
      'Was @rug_puller_2024'
    );

    // 4. HoverCard mounts X-Ray Dock with Listed count & [+ Tag / Rate] button
    const hoverHost = document
      .getElementById('native-hovercard')!
      .querySelector('kxc-inline[data-kxc-kind="hovercard"]')!;
    expect(hoverHost).toBeTruthy();
    expect(hoverHost.shadowRoot!.textContent).toContain('Listed 42');
    const hoverTagBtn = hoverHost.shadowRoot!.querySelector(
      '[data-kxc-action="hovercard-tag"]'
    )!;
    await clickEl(hoverTagBtn);
    await flushUi();

    // QuickTagPopover is rendered in top-level ContentApp and survives HoverCard removal!
    const popoverBefore = mounted.container.querySelector(
      '[data-kxc-quick-tag-popover="true"]'
    )!;
    expect(popoverBefore).toBeTruthy();

    // Remove HoverCard from DOM to simulate X mouse-out unmount
    document.getElementById('native-hovercard')!.remove();
    await act(async () => {
      controller.scan();
    });
    await flushUi();

    const popoverAfter = mounted.container.querySelector(
      '[data-kxc-quick-tag-popover="true"]'
    )!;
    expect(popoverAfter).toBeTruthy();

    // Save a custom note on clean_dev
    const memoInput = popoverAfter.querySelector<HTMLInputElement>(
      '[data-kxc-note-memo-input="true"]'
    )!;
    await act(async () => {
      setControlValue(memoInput, 'Great compiler engineer');
    });
    await clickEl(popoverAfter.querySelector('[data-kxc-note-save="true"]'));
    await flushUi();

    expect(
      dispatchedCommands.some(
        (c) => c.type === 'note.save' && c.note.uid === '50001'
      )
    ).toBe(true);

    // 5. Global Impersonation CollapseBar in timeline (not just replies!)
    const cloneCollapseHost = document
      .getElementById('cell-clone')!
      .querySelector('kxc-inline[data-kxc-kind="collapse"]')!;
    expect(cloneCollapseHost).toBeTruthy();
    await clickEl(cloneCollapseHost.shadowRoot!.querySelector('button'));
    await flushUi();

    const compareLink = cloneCollapseHost.shadowRoot!.querySelector<HTMLAnchorElement>(
      '[data-kxc-action="compare-real"]'
    )!;
    expect(compareLink).toBeTruthy();
    expect(compareLink.getAttribute('href')).toBe(
      'https://x.com/VitalikButerin'
    );

    const blockCloneBtn = cloneCollapseHost.shadowRoot!.querySelector(
      'button.danger'
    )!;
    expect(blockCloneBtn.textContent).toContain('Block & Flag Clone');
    await clickEl(blockCloneBtn);
    await flushUi();

    const impBlockCmd = dispatchedCommands.find(
      (c) => c.type === 'block.start' && c.entry.uid === '50004'
    );
    expect(impBlockCmd).toBeDefined();
    if (impBlockCmd?.type === 'block.start') {
      expect(impBlockCmd.entry.tag).toBe('impersonation');
      expect(impBlockCmd.impersonatedUid).toBe('295218901');
      expect(impBlockCmd.impersonatedScreenName).toBe('VitalikButerin');
    }
  });

  it('supports Notebook pack export (excluding memo by default), Official Starter Packs, Mute List import, and History -> Sandbox Replay', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.accountNotes = {
      '60001': {
        uid: '60001',
        screenName: 'alpha_whale',
        presetId: 'gem',
        label: '💎 High-Signal',
        color: 'emerald',
        memo: 'PRIVATE_MEMO_DO_NOT_LEAK',
        updatedAt: 5000,
      },
    };
    const logs: InterceptionLogEntry[] = [
      {
        id: '91001-1000',
        tweetId: '91001',
        authorUid: '70001',
        authorScreenName: 'spam_replier',
        authorName: 'Spam Replier',
        authorFollowers: 35,
        authorDailyRate: 62,
        authorIsBlue: true,
        authorBio: 'Check my pinned link t.me/vip',
        favoriteCount: 1,
        isReply: true,
        tweetSnippet: 'GM sir check bio!',
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Low-follower bio-link funnel',
        timestamp: Date.now() - 5000,
      },
    ];

    const { dispatchedCommands } = await setupUiHarness({
      config: cfg,
      logs,
    });

    // Spy on Blob creation to inspect exported .kxc-pack.json contents
    const capturedBlobs: string[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        void obj.text().then((t) => capturedBlobs.push(t));
      }
      return 'blob:mock-pack-url';
    });
    URL.revokeObjectURL = vi.fn();

    try {
      // 1. AccountsPage -> Notebook tab -> Export Tag Pack (default includeMemo = false)
      window.location.hash = '#/accounts?tab=notes';
      const accountsView = await renderMounted(<AccountsPage />);
      await flushUi();

      expect(accountsView.container.textContent).toContain('@alpha_whale');
      expect(accountsView.container.textContent).toContain(
        'PRIVATE_MEMO_DO_NOT_LEAK'
      );

      await clickEl(
        accountsView.container.querySelector('[data-kxc-export-notes-btn="true"]')
      );
      await flushUi();

      const memoCheckbox = accountsView.container.querySelector<HTMLInputElement>(
        '[data-kxc-export-include-memo="true"]'
      )!;
      expect(memoCheckbox.checked).toBe(false);

      await clickEl(
        accountsView.container.querySelector(
          '[data-kxc-export-notes-confirm="true"]'
        )
      );
      await flushUi();
      await new Promise((r) => setTimeout(r, 20));

      expect(capturedBlobs.length).toBe(1);
      expect(capturedBlobs[0]).toContain('alpha_whale');
      expect(capturedBlobs[0]).not.toContain('PRIVATE_MEMO_DO_NOT_LEAK');

      // 2. Official Starter Packs in KeywordsPage (?tab=packs)
      window.location.hash = '#/keywords?tab=packs';
      window.dispatchEvent(new Event('hashchange'));
      const keywordsView = await renderMounted(<KeywordsPage />);
      await flushUi();

      const firstStarter = BUILTIN_STARTER_PACKS[0]!;
      const starterBtn = keywordsView.container.querySelector(
        `[data-kxc-install-starter="${firstStarter.id}"]`
      )!;
      await clickEl(starterBtn);
      await flushUi();

      expect(
        dispatchedCommands.some(
          (c) =>
            c.type === 'pack.install' &&
            (c.pack as { id?: string })?.id === firstStarter.id
        )
      ).toBe(true);

      // 3. HistoryPage -> Replay in Sandbox -> RulesPage DryRunSandbox hydration
      window.location.hash = '#/history';
      window.dispatchEvent(new Event('hashchange'));
      const historyView = await renderMounted(<HistoryPage />);
      await flushUi();

      const replayBtn = historyView.container.querySelector(
        '[data-kxc-replay-log="91001"]'
      )!;
      await clickEl(replayBtn);
      await flushUi();

      expect(window.location.hash).toBe('#/rules?action=replay&focus=91001');

      const rulesView = await renderMounted(<RulesPage />);
      await flushUi();
      await flushUi();

      const sandboxText = rulesView.container.querySelector<HTMLTextAreaElement>(
        '[data-kxc-sandbox-text="true"]'
      )!;
      expect(sandboxText.value).toBe('GM sir check bio!');
      expect(
        rulesView.container.querySelector(
          '[data-kxc-sandbox-replay-banner="true"]'
        )?.textContent
      ).toContain('spam_replier');
    } finally {
      URL.createObjectURL = origCreateObjectURL;
    }
  });
});

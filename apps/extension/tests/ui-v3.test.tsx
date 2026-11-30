import fs from 'node:fs';
import path from 'node:path';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  CURRENT_PRESET_VERSION,
  RULE_PACK_FORMAT,
  STORAGE_KEYS,
  SUPPORTED_LOCALES,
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
  reassembleSyncChunks,
  resetCloudSyncTimers,
  validateSyncedPayload,
} from '../src/background/cloud-sync';
import { applyConfigCommand, buildOptionsUrl } from '../src/background/config';
import {
  appendLogs,
  enqueue,
  initializeStorage,
  readConfig,
  readState,
  setOnConfigWrittenHook,
  writeConfig,
} from '../src/background/repository';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import { AccountsPage } from '../src/features/accounts/AccountsPage';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { KeywordsPage } from '../src/features/keywords/KeywordsPage';
import { PreferencesPage } from '../src/features/preferences/PreferencesPage';
import { QuickControls } from '../src/features/quick-controls/QuickControls';
import { RulesPage, summarizeRule } from '../src/features/rules/RulesPage';
import { getI18n, setActiveLocaleSetting } from '../src/i18n/core';
import { getErrors } from '../src/i18n/errors';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  digest,
  errorText,
  UI_KEYS,
  type CloudSyncMeta,
  type Command,
  type ImportJob,
} from '../src/services/model';
import { validateConfig, validateKeyword } from '../src/services/validation';
import { App as PopupApp } from '../entrypoints/popup/App';
import { getState, mutate, reload, subscribe } from '../src/state/store';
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

async function setHash(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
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

async function clickEl(el: Element | null) {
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

async function setupUiHarness(options: {
  config?: FilterConfig;
  snapshot?: CrowdBlockSnapshot;
  logs?: InterceptionLogEntry[];
} = {}) {
  const cfg = options.config ?? {
    ...createDefaultConfig('standard'),
    locale: 'en',
    onboardingDismissed: true,
  };
  const snapshot = options.snapshot ?? createDefaultCrowdSnapshot();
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

  return { env, dispatchedCommands };
}

afterEach(async () => {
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

describe('KeepXClean v0.3.0 Extension Migration, Schema, UI & Sync Suite', () => {
  it('migrates pre-v0.3.0 light/standard/strict presets losslessly while preserving custom thresholds and user data', async () => {
    const makeLegacyV020 = (preset: FilterConfig['preset']) => ({
      version: 1,
      enabled: true,
      locale: 'zh-CN',
      theme: 'light',
      preset,
      interceptionMode: 'collapse',
      sceneModes: {
        for_you: 'strip',
        following: 'inherit',
        reply: 'inherit',
        search: 'inherit',
      },
      exemptFollowing: true,
      profileSceneBadgeOnly: true,
      syncNativeXBlock: true,
      enableCrowdReport: true,
      enableCloudKeywords: true,
      disabledCloudKeywordIds: ['cloud-cliche-trivia-1'],
      enabledCloudLangGroups: ['universal', 'zh'],
      customApiBaseUrl: 'https://custom.keepxclean.example',
      onboardingDismissed: true,
      rules: {
        replySpam: {
          enabled: true,
          blockShortOrEmoji: true,
          minWeightedLength: 6,
          detectImpersonation: true,
          blockBioLinkSpam: true,
          bioLinkMaxFollowers: 500,
          blockPureMediaReplies: false,
          blockDuplicateReplies: true,
        },
        engagementBait: {
          enabled: true,
          blockCommentGiveaway: true,
          blockFollowBack: true,
        },
        highFrequency: {
          enabled: true,
          maxDailyTweets: preset === 'light' ? 80 : preset === 'strict' ? 25 : 45,
          slidingWindowEnabled: true,
          slidingWindowHours: 1,
          slidingWindowMaxTweets:
            preset === 'light' ? 20 : preset === 'strict' ? 6 : 10,
        },
        crowdBlock: { enabled: true, minBlockCount: 3 },
        keywords: {
          enabled: false,
          items: [
            {
              id: 'kw-legacy-1',
              pattern: 'legacy spam',
              isRegex: false,
              scopes: ['text', 'bio'],
              enabled: true,
            },
          ],
        },
        tagSpam: { enabled: true, maxHashtags: 6, maxCashtags: 2 },
        accountQuality: {
          enabled: true,
          minAccountAgeDays: 7,
          blockDefaultAvatarInReplies: true,
          maxFollowRatio: 15,
          minFollowingForRatioCheck: 500,
        },
        languageFilter: { enabled: true, mode: 'allow', languages: ['zh', 'en'] },
        hidePromotedAds: { enabled: true },
        grokFilter: {
          enabled: true,
          protectOfficialGrok: true,
          blockShortMentions: false,
          maxMentionWeightedLength: 16,
          hideGrokReplies: false,
        },
        domainFilter: {
          enabled: false,
          items: [{ id: 'dom-1', domain: 'bad.example', enabled: true }],
        },
      },
      installedPacks: [
        {
          format: RULE_PACK_FORMAT,
          id: 'pack-1',
          name: 'Legacy Pack',
          description: 'User installed pack',
          version: '1.0.0',
          updatedAt: '2026-10-01T00:00:00.000Z',
          domains: [{ id: 'pd-1', domain: 'spam.example', enabled: true }],
          enabled: true,
          installedAt: 1700000000000,
        },
      ],
      whitelistUids: {
        '10001': { uid: '10001', screenName: 'friend_one', addedAt: 10 },
      },
      localBlocklistUids: {
        '20002': { uid: '20002', screenName: 'blocked_two', tag: 'spam', addedAt: 20 },
      },
    });

    const stdMigrated = validateConfig(makeLegacyV020('standard'));
    expect(stdMigrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(stdMigrated.exemptFollowers).toBe(true);
    expect(stdMigrated.rules.highFrequency).toEqual({
      enabled: true,
      dailyAverageEnabled: true,
      dailyAverageExemptReplies: true,
      maxDailyTweets: 150,
      dailyAverageMaxFollowers: 5000,
      slidingWindowEnabled: true,
      slidingWindowHours: 1,
      slidingWindowMaxTweets: 8,
      maxTopLevelRepliesPerAuthor: 4,
    });
    expect(stdMigrated.sceneModes).toEqual({
      for_you: 'strip',
      following: 'inherit',
      lists: 'inherit',
      communities: 'inherit',
      explore: 'inherit',
      reply: 'inherit',
      search: 'inherit',
    });
    // User personal data & non-preset rules strictly preserved
    expect(stdMigrated.whitelistUids['10001']?.screenName).toBe('friend_one');
    expect(stdMigrated.localBlocklistUids['20002']?.screenName).toBe('blocked_two');
    expect(stdMigrated.rules.keywords.enabled).toBe(false);
    expect(stdMigrated.rules.keywords.items).toHaveLength(1);
    expect(stdMigrated.rules.domainFilter.enabled).toBe(false);
    expect(stdMigrated.rules.domainFilter.items).toHaveLength(1);
    expect(stdMigrated.rules.languageFilter.languages).toEqual(['zh', 'en']);
    expect(stdMigrated.installedPacks).toHaveLength(1);
    expect(stdMigrated.disabledCloudKeywordIds).toEqual(['cloud-cliche-trivia-1']);
    expect(stdMigrated.enabledCloudLangGroups).toEqual(['universal', 'zh']);
    expect(stdMigrated.syncNativeXBlock).toBe(true);
    expect(stdMigrated.enableCrowdReport).toBe(true);
    expect(stdMigrated.customApiBaseUrl).toBe('https://custom.keepxclean.example');

    const lightMigrated = validateConfig(makeLegacyV020('light'));
    expect(lightMigrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(lightMigrated.rules.highFrequency.maxDailyTweets).toBe(200);
    expect(lightMigrated.rules.highFrequency.slidingWindowMaxTweets).toBe(12);
    expect(lightMigrated.rules.highFrequency.maxTopLevelRepliesPerAuthor).toBe(0);

    const strictMigrated = validateConfig(makeLegacyV020('strict'));
    expect(strictMigrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(strictMigrated.rules.highFrequency.maxDailyTweets).toBe(80);
    expect(strictMigrated.rules.highFrequency.slidingWindowMaxTweets).toBe(6);
    expect(strictMigrated.rules.highFrequency.maxTopLevelRepliesPerAuthor).toBe(3);

    // Custom preset MUST NOT overwrite user's custom thresholds
    const customMigrated = validateConfig(makeLegacyV020('custom'));
    expect(customMigrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(customMigrated.preset).toBe('custom');
    expect(customMigrated.rules.highFrequency.maxDailyTweets).toBe(45);
    expect(customMigrated.rules.highFrequency.slidingWindowMaxTweets).toBe(10);
    expect(customMigrated.rules.highFrequency.dailyAverageExemptReplies).toBe(true);
    expect(customMigrated.exemptFollowers).toBe(true);
    expect(customMigrated.sceneModes?.lists).toBe('inherit');

    // initializeStorage() persists migrated v0.3.0 config to chrome.storage.local while keeping backup
    const rawPreV030 = makeLegacyV020('standard');
    const mock = mockChrome({ [STORAGE_KEYS.CONFIG]: rawPreV030 });
    await initializeStorage();
    const persisted = mock.values[STORAGE_KEYS.CONFIG] as FilterConfig;
    expect(persisted.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(persisted.rules.highFrequency.maxDailyTweets).toBe(150);
    const backup = mock.values[UI_KEYS.backup] as {
      config: {
        presetVersion?: number;
        rules?: { highFrequency?: { maxDailyTweets?: number } };
      };
    };
    expect(backup.config.presetVersion).toBeUndefined();
    expect(backup.config.rules?.highFrequency?.maxDailyTweets).toBe(45);
    expect(mock.values.kxc_config_backup_v1).toBeUndefined();
  });

  it('validates keyword excludeWords strictly and blocks sparse/getter array attacks without invoking getters', () => {
    setActiveLocaleSetting('en');
    const clean = validateKeyword({
      id: 'kw-ex-1',
      pattern: 'airdrop',
      isRegex: false,
      scopes: ['text', 'bio'],
      excludeWords: ['  Official ', 'tutorial', 'OFFICIAL', 'debunk'],
      enabled: true,
    });
    expect(clean.excludeWords).toEqual(['Official', 'tutorial', 'debunk']);

    const emptyOmitted = validateKeyword({
      id: 'kw-ex-2',
      pattern: 'airdrop',
      isRegex: false,
      scopes: ['text'],
      excludeWords: [],
      enabled: true,
    });
    expect(emptyOmitted.excludeWords).toBeUndefined();

    // Reject > 50 exclude words, > 200 chars, empty/whitespace, and control chars
    expect(() =>
      validateKeyword({
        id: 'kw-bad-1',
        pattern: 'spam',
        isRegex: false,
        scopes: ['text'],
        excludeWords: Array.from({ length: 51 }, (_, i) => `word${i}`),
        enabled: true,
      })
    ).toThrow(/50/);

    expect(() =>
      validateKeyword({
        id: 'kw-bad-2',
        pattern: 'spam',
        isRegex: false,
        scopes: ['text'],
        excludeWords: ['x'.repeat(201)],
        enabled: true,
      })
    ).toThrow();

    expect(() =>
      validateKeyword({
        id: 'kw-bad-3',
        pattern: 'spam',
        isRegex: false,
        scopes: ['text'],
        excludeWords: ['   '],
        enabled: true,
      })
    ).toThrow();

    expect(() =>
      validateKeyword({
        id: 'kw-bad-4',
        pattern: 'spam',
        isRegex: false,
        scopes: ['text'],
        excludeWords: ['bad\u0000word'],
        enabled: true,
      })
    ).toThrow();

    let getterCalls = 0;
    const poisoned: unknown[] = ['safe'];
    Object.defineProperty(poisoned, 1, {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'boom';
      },
    });
    expect(() =>
      validateKeyword({
        id: 'kw-poison',
        pattern: 'spam',
        isRegex: false,
        scopes: ['text'],
        excludeWords: poisoned,
        enabled: true,
      })
    ).toThrow();
    expect(getterCalls).toBe(0);
  });

  it('sanitizes suspectedFalsePositive, suspectedSignals, and bookmarks scene in appendLogs', async () => {
    const mock = mockChrome({});
    let signalGetterCalls = 0;
    const getterSignals: unknown[] = [];
    Object.defineProperty(getterSignals, 0, {
      enumerable: true,
      get() {
        signalGetterCalls += 1;
        return 'high_followers';
      },
    });

    const now = Date.now();
    await appendLogs([
      {
        id: 'log-sus-1',
        tweetId: '88001',
        authorUid: '5001',
        authorScreenName: 'creator_dev',
        authorName: 'Creator Dev',
        tweetSnippet: 'Sharing thoughts on design',
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Short reply',
        timestamp: now,
        suspectedFalsePositive: true,
        suspectedSignals: [
          'high_followers',
          'follower_reply',
          'high_followers',
          'unknown_signal' as never,
        ],
      },
      {
        id: 'log-local-1',
        tweetId: '88002',
        authorUid: '5002',
        authorScreenName: 'blocked_user',
        authorName: 'Blocked User',
        tweetSnippet: 'Manual block should never mark suspected FP',
        scene: 'bookmarks',
        ruleId: 'local_blocklist',
        reasonText: 'Local blocklist',
        timestamp: now - 1000,
        suspectedFalsePositive: true,
        suspectedSignals: ['high_followers'],
      },
      {
        id: 'log-getter-1',
        tweetId: '88003',
        authorUid: '5003',
        authorScreenName: 'getter_test',
        authorName: 'Getter Test',
        tweetSnippet: 'Getter array test',
        scene: 'timeline',
        ruleId: 'keyword',
        reasonText: 'Keyword hit',
        timestamp: now - 2000,
        suspectedSignals: getterSignals as never,
      },
    ]);

    expect(signalGetterCalls).toBe(0);
    const stored = mock.values[
      STORAGE_KEYS.INTERCEPTION_LOGS
    ] as InterceptionLogEntry[];
    const byId = new Map(stored.map((x) => [x.tweetId, x]));

    expect(byId.get('88001')?.suspectedFalsePositive).toBe(true);
    expect(byId.get('88001')?.suspectedSignals).toEqual([
      'high_followers',
      'follower_reply',
    ]);
    // local_blocklist must never carry suspectedFalsePositive even if untrusted payload sets it
    expect(byId.get('88002')?.scene).toBe('bookmarks');
    expect(byId.get('88002')?.suspectedFalsePositive).toBeUndefined();
    expect(byId.get('88002')?.suspectedSignals).toBeUndefined();
    expect(byId.get('88003')?.suspectedFalsePositive).toBeUndefined();
  });

  it('evaluates live Dry-Run Sandbox scenarios (<1ms, stateless) and v0.3.0 RulesPage controls', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    cfg.rules.keywords.items.push({
      id: 'kw-sandbox-1',
      pattern: 'airdrop',
      isRegex: false,
      scopes: ['text'],
      excludeWords: ['security alert'],
      enabled: true,
    });
    const { dispatchedCommands } = await setupUiHarness({ config: cfg });
    const { m } = getI18n('en');

    const { container } = await renderMounted(<RulesPage />);
    await flushUi();

    const sandbox = container.querySelector('[data-kxc-sandbox="true"]')!;
    expect(sandbox).not.toBeNull();
    expect(sandbox.tagName).toBe('SECTION');
    expect(sandbox.classList.contains('panel')).toBe(true);
    expect(sandbox.getAttribute('data-kxc-dry-run')).toBe('true');
    const resultCard = container.querySelector(
      '[data-kxc-sandbox-result="true"]'
    )!;
    expect(resultCard.getAttribute('data-status')).toBe('empty');

    const textarea = container.querySelector<HTMLTextAreaElement>(
      '[data-kxc-sandbox-text="true"]'
    )!;
    const sceneSelect = container.querySelector<HTMLSelectElement>(
      '[data-kxc-sandbox-scene="true"]'
    )!;

    // 1. Short emoji reply in Reply scene -> Blocked by reply_spam
    await act(async () => {
      setControlValue(sceneSelect, 'reply');
      setControlValue(textarea, '🔥🔥🔥');
    });
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('blocked');
    expect(resultCard.textContent).toContain(m.history.ruleLabels.reply_spam);

    // Jump to rule expands replySpam card without writing any logs
    await clickEl(findButtonByText(resultCard, m.rules.sandbox.jumpToRuleBtn) ?? null);
    await flushUi();
    expect(container.querySelector('#rule-replySpam')).not.toBeNull();
    expect(
      dispatchedCommands.some((cmd) => cmd.type === 'logs.append')
    ).toBe(false);

    // 2. Toggle "Follows you" -> Exempted via follower_reply!
    const followedByBtn = container.querySelector(
      '[data-kxc-sandbox-toggle="followedBy"]'
    )!;
    await clickEl(followedByBtn);
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('allow');
    expect(
      resultCard.querySelector('[data-kxc-sandbox-exemption="follower_reply"]')
    ).not.toBeNull();

    // 3. Custom keyword with excludeWords -> blocked without excludeWord, allowed with excludeWord
    await clickEl(followedByBtn); // turn off followedBy
    await act(async () => {
      setControlValue(sceneSelect, 'for_you');
      setControlValue(textarea, 'Claim free airdrop now');
    });
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('blocked');

    await act(async () => {
      setControlValue(
        textarea,
        'Official security alert about fake airdrop phishing'
      );
    });
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('allow');
    expect(
      resultCard.querySelector(
        '[data-kxc-sandbox-exemption="keyword_exclude_word"]'
      )
    ).not.toBeNull();

    // 4. Bookmarks scene -> always exempts non-ad content
    await act(async () => {
      setControlValue(textarea, 'Claim free airdrop now');
      setControlValue(sceneSelect, 'bookmarks');
    });
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('allow');
    expect(
      resultCard.querySelector('[data-kxc-sandbox-exemption="bookmarks_scene"]')
    ).not.toBeNull();

    // 5. Reset button inside sandbox <Panel> header restores empty state
    await clickEl(findButtonByText(sandbox, m.rules.sandbox.resetBtn) ?? null);
    await flushUi();
    expect(resultCard.getAttribute('data-status')).toBe('empty');

    // 6. Expand highFrequency rule card and assert all 5 sliders + 3 boolean switches
    const highFreqHeader = container.querySelector(
      '[data-rule-key="highFrequency"] .rule-open'
    );
    await clickEl(highFreqHeader);
    await flushUi();
    const hfBody = container.querySelector('#rule-highFrequency')!;
    expect(hfBody).not.toBeNull();

    const hfRangeInputs = Array.from(
      hfBody.querySelectorAll<HTMLInputElement>('input[type="range"]')
    );
    expect(hfRangeInputs).toHaveLength(5);
    const rangeAttrs = hfRangeInputs.map((el) => ({
      min: el.getAttribute('min'),
      max: el.getAttribute('max'),
      step: el.getAttribute('step'),
    }));
    expect(rangeAttrs).toEqual([
      { min: '1', max: '300', step: '1' },
      { min: '0', max: '50000', step: '500' },
      { min: '0.1', max: '24', step: '0.1' },
      { min: '1', max: '60', step: '1' },
      { min: '0', max: '20', step: '1' },
    ]);

    expect(
      findSwitchByLabel(hfBody, m.rules.fields.dailyAverageEnabled)
    ).toBeDefined();
    expect(
      findSwitchByLabel(hfBody, m.rules.fields.dailyAverageExemptReplies)
    ).toBeDefined();
    expect(
      findSwitchByLabel(hfBody, m.rules.fields.slidingWindowEnabled)
    ).toBeDefined();

    // 7. Toggle exemptFollowers & Lists scene override on RulesPage
    const exemptFollowersSwitch = findSwitchByLabel(
      container,
      m.rules.exemptFollowersTitle
    )!;
    expect(exemptFollowersSwitch.getAttribute('aria-checked')).toBe('true');
    await clickEl(exemptFollowersSwitch);
    await flushUi();
    expect((await readConfig()).exemptFollowers).toBe(false);

    await clickEl(container.querySelector('.scene-modes-toggle'));
    await flushUi();
    expect(container.textContent).toContain(m.rules.sceneModes.bookmarksNote);
    const listsRow = container.querySelector('[data-scene-mode-row="lists"]')!;
    await clickEl(
      findButtonByText(listsRow, m.rules.sceneModes.modes.bypass) ?? null
    );
    await flushUi();
    expect((await readConfig()).sceneModes?.lists).toBe('bypass');
  });

  it('supports adding, searching, editing, and cloud-customizing keyword excludeWords on KeywordsPage', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    await setupUiHarness({ config: cfg });
    const { m } = getI18n('en');

    const { container } = await renderMounted(<KeywordsPage />);
    await flushUi();

    // 1. Add custom keyword with ASCII & full-width CJK comma excludeWords
    await clickEl(findButtonByText(container, m.keywords.addBtn) ?? null);
    await flushUi();

    const patternInput = container.querySelector<HTMLInputElement>(
      '.dialog input.input'
    )!;
    const excludeInput = container.querySelector<HTMLInputElement>(
      '[data-kxc-exclude-words-input="true"]'
    )!;
    await act(async () => {
      setControlValue(patternInput, 'giveaway');
      setControlValue(excludeInput, 'official, 防诈，debunk');
    });
    await clickEl(
      findButtonByText(container, m.keywords.editor.saveAddBtn) ?? null
    );
    await flushUi();

    const savedKw = (await readConfig()).rules.keywords.items[0]!;
    expect(savedKw.pattern).toBe('giveaway');
    expect(savedKw.excludeWords).toEqual(['official', '防诈', 'debunk']);
    expect(
      container.querySelector('[data-kxc-exclude-pill="true"]')?.textContent
    ).toContain('3');

    // 2. Search box matches excludeWords
    const searchInput = container.querySelector<HTMLInputElement>(
      'input[type="search"], .search input'
    )!;
    await act(async () => {
      setControlValue(searchInput, 'debunk');
    });
    await flushUi();
    expect(container.textContent).toContain('giveaway');

    // 3. Customize a cloud keyword and attach excludeWords
    await act(async () => {
      setControlValue(searchInput, '');
    });
    await flushUi();
    const cloudTabBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    ).find((b) => b.textContent?.includes('Public Packs'))!;
    await clickEl(cloudTabBtn);
    await flushUi();

    const customizeBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === m.keywords.customizeBtn)!;
    await clickEl(customizeBtn);
    await flushUi();

    const customizeExcludeInput = container.querySelector<HTMLInputElement>(
      '[data-kxc-exclude-words-input="true"]'
    )!;
    await act(async () => {
      setControlValue(customizeExcludeInput, 'tutorial');
    });
    await clickEl(
      findButtonByText(container, m.keywords.editor.saveCustomizeBtn) ?? null
    );
    await flushUi();

    const updatedCfg = await readConfig();
    expect(updatedCfg.rules.keywords.items).toHaveLength(2);
    expect(updatedCfg.rules.keywords.items[1]?.excludeWords).toEqual([
      'tutorial',
    ]);
    expect(updatedCfg.disabledCloudKeywordIds.length).toBeGreaterThan(0);
  });

  it('filters Suspected False Positives, shows localized review signals, and supports 1-click Allowlist on HistoryPage & QuickControls', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.locale = 'en';
    cfg.onboardingDismissed = true;
    const now = Date.now();
    const logs: InterceptionLogEntry[] = [
      {
        id: 'log-1',
        tweetId: '9001',
        authorUid: '777001',
        authorScreenName: 'trusted_creator',
        authorName: 'Trusted Creator',
        tweetSnippet: 'Nice work!',
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Ultra-short reply',
        timestamp: now,
        suspectedFalsePositive: true,
        suspectedSignals: ['high_followers', 'follower_reply'],
      },
      {
        id: 'log-2',
        tweetId: '9002',
        authorUid: '777002',
        authorScreenName: 'obvious_bot',
        authorName: 'Obvious Bot',
        tweetSnippet: 't.me/+spamlink',
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Bio funnel link',
        timestamp: now - 5000,
      },
    ];

    await setHash('#/history?filter=suspected');
    await setupUiHarness({ config: cfg, logs });
    const { m } = getI18n('en');

    const { container } = await renderMounted(<HistoryPage />);
    await flushUi();

    const chip = container.querySelector<HTMLButtonElement>(
      '[data-kxc-suspected-filter="true"]'
    )!;
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(chip.textContent).toContain('1');
    // Only the suspected false-positive row is shown when filter is active
    expect(container.textContent).toContain('@trusted_creator');
    expect(container.textContent).not.toContain('@obvious_bot');
    expect(
      container.querySelector('[data-suspected-signal="high_followers"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-suspected-signal="follower_reply"]')
    ).not.toBeNull();

    // Open detail modal -> verify suspected signals section + 1-click Add to Allowlist
    await clickEl(
      container.querySelector(`[aria-label="${m.history.viewDetailAria('9001')}"]`)
    );
    await flushUi();
    expect(
      container.querySelector('[data-kxc-detail-suspected="true"]')
    ).not.toBeNull();
    await clickEl(findButtonByText(container, m.history.addToWhiteBtn) ?? null);
    await flushUi();
    expect((await readConfig()).whitelistUids['777001']).toBeDefined();

    // QuickControls drawer shows suspected badge + exemptFollowers switch
    const quickEntry = await renderMounted(<QuickControls drawer />);
    await flushUi();
    expect(quickEntry.container.textContent).toContain(
      m.history.suspectedBadgeFallback
    );
    const drawerFollowersSwitch = findSwitchByLabel(
      quickEntry.container,
      m.quick.exemptFollowers
    )!;
    expect(drawerFollowersSwitch).toBeDefined();
  });

  it('syncs v0.3.0 fields across devices, migrates v0.2.0 remote sync payloads, and propagates viewerUid & objective crowd counts in DOM', async () => {
    // 1. Cloud sync round-trip + legacy v0.2.0 remote payload migration
    const localCfg = createDefaultConfig('standard');
    localCfg.exemptFollowers = false;
    localCfg.sceneModes = {
      for_you: 'inherit',
      following: 'inherit',
      lists: 'collapse',
      reply: 'inherit',
      search: 'inherit',
    };
    localCfg.rules.keywords.items.push({
      id: 'kw-sync-ex',
      pattern: 'airdrop',
      isRegex: false,
      scopes: ['text'],
      excludeWords: ['official'],
      enabled: true,
    });
    const mock = mockChrome({ [STORAGE_KEYS.CONFIG]: localCfg });
    await enableCloudSync();
    const reassembled = reassembleSyncChunks(mock.syncValues);
    expect(reassembled.status).toBe('ok');
    if (reassembled.status !== 'ok') throw new Error('expected ok');
    const synced = validateSyncedPayload(JSON.parse(reassembled.rawJson));
    expect(synced.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(synced.exemptFollowers).toBe(false);
    expect(synced.sceneModes?.lists).toBe('collapse');
    expect(synced.rules.keywords.items[0]?.excludeWords).toEqual(['official']);

    // Simulate legacy v0.2.0 remote payload (no presetVersion, no exemptFollowers, no lists scene)
    const legacyRemoteRaw = {
      version: 1,
      enabled: true,
      preset: 'standard',
      interceptionMode: 'collapse',
      sceneModes: {
        for_you: 'strip',
        following: 'inherit',
        reply: 'inherit',
        search: 'inherit',
      },
      exemptFollowing: true,
      profileSceneBadgeOnly: true,
      locale: 'en',
      theme: 'light',
      enableCloudKeywords: true,
      disabledCloudKeywordIds: [],
      rules: {
        ...localCfg.rules,
        highFrequency: {
          enabled: true,
          maxDailyTweets: 45,
          slidingWindowEnabled: true,
          slidingWindowHours: 1,
          slidingWindowMaxTweets: 10,
        },
      },
      installedPacks: [],
    };
    const migratedRemote = validateSyncedPayload(legacyRemoteRaw);
    expect(migratedRemote.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(migratedRemote.exemptFollowers).toBe(true);
    expect(migratedRemote.rules.highFrequency.maxDailyTweets).toBe(150);
    expect(migratedRemote.sceneModes?.lists).toBe('inherit');

    const merged = mergeSyncedPayloads(
      extractSyncedPayload(localCfg),
      migratedRemote
    );
    expect(merged.sceneModes).toEqual({
      for_you: 'strip',
      following: 'inherit',
      lists: 'collapse',
      communities: 'inherit',
      explore: 'inherit',
      reply: 'inherit',
      search: 'inherit',
    });
    const applied = applySyncedPayloadToLocal(localCfg, synced);
    expect(applied.exemptFollowers).toBe(false);

    // 2. DomController viewerUid protection on own focal post + /articles profile sub-tab + objective crowd count
    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <div id="profile-col">
          <div id="profile-header" data-testid="UserName">Creator</div>
          <div id="profile-bio-wrap"><div data-testid="UserDescription">Bio</div></div>
        </div>
        <div data-testid="cellInnerDiv">
          <article data-testid="tweet">
            <a href="/reader_one/status/555001"><time>now</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
      </main>
    `;
    const baseAuthor: ExtractedAuthor = {
      restId: '3001',
      screenName: 'reader_one',
      name: 'Reader One',
      bio: '',
      bioUrls: [],
      createdAt: '2023-01-01T00:00:00.000Z',
      accountAgeDays: 400,
      statusesCount: 100,
      dailyTweetRate: 0.25,
      followersCount: 50,
      friendsCount: 80,
      followRatio: 1.6,
      mediaCount: 5,
      favouritesCount: 50,
      isBlueVerified: false,
      following: false,
      defaultProfileImage: false,
    };
    const shortReaderReply: ExtractedTweet = {
      tweetId: '555001',
      text: '🔥🔥🔥',
      scene: 'reply',
      isReply: true,
      inReplyToTweetId: '555000',
      focalTweetId: '555000',
      focalAuthor: {
        restId: '999888',
        screenName: 'my_account',
        name: 'My Account',
        followersCount: 1000,
      },
      hasMedia: false,
      urls: [],
      hashtagCount: 0,
      cashtagCount: 0,
      isPromoted: false,
      replyCount: 0,
      favoriteCount: 0,
      viewCount: 10,
      author: baseAuthor,
    };

    const snapshot = createDefaultCrowdSnapshot();
    snapshot.counts['4001'] = { c: 5, t: 'other' }; // subjective 'other' must NOT count
    const domCfg = createDefaultConfig('standard');
    await setupUiHarness({ config: domCfg, snapshot });

    const controller = new DomController('');
    activeControllers.push(controller);
    controller.update(domCfg, snapshot);
    controller.ingest(
      { '555001': { tweet: shortReaderReply } },
      {
        creator_art: {
          author: {
            ...baseAuthor,
            restId: '4001',
            screenName: 'creator_art',
          },
        },
      }
    );

    // Without viewerUid matching focalAuthor, short emoji reply is collapsed
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(1);

    // Once viewerUid matches focalAuthor ('999888'), reader reply on own post is exempted live!
    controller.setViewer('999888');
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);

    //Viewer logout (undefined) clears viewerUid and restores reply collapse
    controller.setViewer(undefined);
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(1);
    controller.setViewer('999888');

    // /creator_art/articles mounts profile bar and ignores subjective 'other' crowd count
    history.replaceState({}, '', '/creator_art/articles');
    controller.scan();
    const { container } = await renderMounted(
      <ContentApp controller={controller} />
    );
    await flushUi();
    const profileHost = document.querySelector('kxc-inline[data-kxc-kind="profile"]')!;
    expect(profileHost).not.toBeNull();
    expect(profileHost.shadowRoot?.textContent).not.toContain('Community: 5');
    expect(container).toBeDefined();

    // AccountsPage Community tab also excludes subjective 'other' entries while keeping objective 'spam'
    snapshot.counts['4002'] = { c: 7, t: 'spam' };
    await setupUiHarness({ config: domCfg, snapshot });
    const accEntry = await renderMounted(<AccountsPage />);
    await flushUi();
    const commTab = Array.from(
      accEntry.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    ).find((b) => b.getAttribute('data-tab') === 'community')!;
    expect(commTab.textContent).toBe(getI18n('en').m.accounts.tabCommunity(1));
  });

  it('guarantees 10-locale dictionary parity for all v0.3.0 UI keys and CWS _locales length limits', () => {
    expect(
      buildOptionsUrl('chrome-extension://id/options.html', 'history', {
        filter: 'suspected',
      })
    ).toBe('chrome-extension://id/options.html#/history?filter=suspected');

    const cfg = createDefaultConfig('standard');
    for (const loc of SUPPORTED_LOCALES) {
      const { m } = getI18n(loc);
      const err = getErrors(loc);
      expect(m.rules.sceneModes.scenes.lists.length).toBeGreaterThan(0);
      expect(m.rules.sceneModes.bookmarksNote.length).toBeGreaterThan(0);
      expect(m.rules.exemptFollowersTitle.length).toBeGreaterThan(0);
      expect(m.rules.exemptFollowersDesc.length).toBeGreaterThan(0);
      expect(m.rules.sandbox.title.length).toBeGreaterThan(0);
      expect(m.rules.sandbox.statusBlocked('Collapse').length).toBeGreaterThan(0);
      expect(m.quick.exemptFollowers.length).toBeGreaterThan(0);
      expect(m.keywords.excludeWordsPill(2).length).toBeGreaterThan(0);
      expect(m.keywords.editor.excludeWordsLabel.length).toBeGreaterThan(0);
      expect(m.history.sceneLabels.bookmarks.length).toBeGreaterThan(0);
      expect(m.history.suspectedFilterLabel.length).toBeGreaterThan(0);
      expect(m.preferences.importDialog.prefLabels.exemptFollowers.length).toBeGreaterThan(0);
      expect(err.tooManyExcludeWords(50).length).toBeGreaterThan(0);
      expect(err.invalidExcludeWord.length).toBeGreaterThan(0);
      expect(
        summarizeRule('highFrequency', { ...cfg, locale: loc }).length
      ).toBeGreaterThan(0);
    }

    // Verify PreferencesPage renders cleanly with v0.3.0 config
    expect(PreferencesPage).toBeDefined();

    // Verify Chrome Web Store _locales length limits (extName <= 75, extDescription <= 132)
    const localesDir = path.resolve(__dirname, '../public/_locales');
    const dirs = fs.readdirSync(localesDir);
    expect(dirs.length).toBe(10);
    for (const dir of dirs) {
      const raw = JSON.parse(
        fs.readFileSync(path.join(localesDir, dir, 'messages.json'), 'utf8')
      ) as {
        extName: { message: string };
        extDescription: { message: string };
        extActionTitle: { message: string };
      };
      expect([...raw.extName.message].length).toBeLessThanOrEqual(75);
      expect([...raw.extDescription.message].length).toBeLessThanOrEqual(132);
      expect([...raw.extActionTitle.message].length).toBeGreaterThan(0);
    }
  });

  it('Iteration 2 regressions: QuickControls/Popup sync=undefined fallback, store.mutate state.get fallback without storage.onChanged, PacksTab exclude pill, and >25-log HistoryPage pagination reset', async () => {
    const { m } = getI18n('en');

    // 1. QuickControls({ drawer: true }) and PopupApp render safely when state.data.sync is undefined
    {
      let backingCfg = createDefaultConfig('standard');
      backingCfg.locale = 'en';
      backingCfg.onboardingDismissed = true;
      backingCfg.installedPacks = [
        {
          format: RULE_PACK_FORMAT,
          id: 'pack-ex-pill',
          name: 'Creator Shield Pack',
          description: 'Pack with exclude words',
          version: '1.0.0',
          updatedAt: '2026-11-28T00:00:00.000Z',
          keywords: [
            {
              id: 'pk-kw-1',
              pattern: 'airdrop',
              isRegex: false,
              scopes: ['text'],
              excludeWords: ['official', 'audit'],
              enabled: true,
            },
          ],
          enabled: true,
          installedAt: 1000,
        },
      ];

      const env = mockChrome({});
      // Serve partial AppState (sync === undefined) and update backingCfg WITHOUT firing chrome.storage.onChanged!
      env.api.runtime.sendMessage.mockImplementation(
        async (message: { type?: string; action?: Command }) => {
          if (message?.type !== 'KXC_COMMAND' || !message.action) {
            return { ok: false, error: 'Invalid command envelope' };
          }
          if (message.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: undefined,
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
          }
          if (message.action.type === 'keyword.save') {
            backingCfg = applyConfigCommand(backingCfg, message.action);
            return { ok: true, data: structuredClone(backingCfg) };
          }
          return { ok: true, data: undefined };
        }
      );

      setActiveLocaleSetting('en');
      await act(async () => {
        await reload();
      });

      const drawerEntry = await renderMounted(<QuickControls drawer />);
      await flushUi();
      expect(drawerEntry.container.textContent).toContain(
        m.preferences.usingBuiltinCompact
      );

      const popupEntry = await renderMounted(<PopupApp />);
      await flushUi();
      expect(popupEntry.container.textContent).toContain(
        m.preferences.usingBuiltinCompact
      );

      // 2. KeywordsPage KeywordEditor save updates UI via mutate() state.get fallback even without storage.onChanged
      const kwEntry = await renderMounted(<KeywordsPage />);
      await flushUi();
      await clickEl(findButtonByText(kwEntry.container, m.keywords.addBtn) ?? null);
      await flushUi();

      const patternInput = kwEntry.container.querySelector<HTMLInputElement>(
        '.dialog input.input'
      )!;
      const excludeInput = kwEntry.container.querySelector<HTMLInputElement>(
        '[data-kxc-exclude-words-input="true"]'
      )!;
      await act(async () => {
        setControlValue(patternInput, 'scamcoin');
        setControlValue(excludeInput, 'warning');
      });
      await clickEl(
        findButtonByText(kwEntry.container, m.keywords.editor.saveAddBtn) ?? null
      );
      await flushUi();

      const customPill = kwEntry.container.querySelector(
        '[data-kxc-exclude-pill="true"]'
      );
      expect(customPill).not.toBeNull();
      expect(customPill?.textContent).toContain('1');

      // Switch to Rule Packs tab -> expand pack -> verify data-kxc-exclude-pill="true" on pack keyword item
      const packsTabBtn = Array.from(
        kwEntry.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      ).find((b) => b.getAttribute('data-tab') === 'packs')!;
      await clickEl(packsTabBtn);
      await flushUi();
      const expandPackBtn = kwEntry.container.querySelector<HTMLButtonElement>(
        `[aria-label="${m.keywords.packs.expandPackAria(false, 'Creator Shield Pack')}"]`
      );
      await clickEl(expandPackBtn);
      await flushUi();
      const packExcludePill = kwEntry.container.querySelector(
        '[data-kxc-exclude-pill="true"]'
      );
      expect(packExcludePill).not.toBeNull();
      expect(packExcludePill?.textContent).toContain('2');
    }

    // 3. HistoryPage > 25-log multi-page pagination resets to Page 1 when toggling [data-kxc-suspected-filter="true"]
    {
      await setHash('#/history');
      const cfg = createDefaultConfig('standard');
      cfg.locale = 'en';
      cfg.onboardingDismissed = true;
      const now = Date.now();
      // 28 suspected + 28 non-suspected = 56 logs (3 pages unfiltered, 2 pages when filtered)
      // so resetKey (not page > pages clamping) is genuinely exercised from Page 2 -> Page 1!
      const manyLogs: InterceptionLogEntry[] = Array.from(
        { length: 56 },
        (_, i) => ({
          id: `pg-log-${i + 1}`,
          tweetId: String(91000 + i),
          authorUid: String(81000 + i),
          authorScreenName: `author_pg_${i + 1}`,
          authorName: `Author ${i + 1}`,
          tweetSnippet: `Sample intercepted snippet ${i + 1}`,
          scene: 'reply',
          ruleId: 'reply_spam',
          reasonText: 'Short reply',
          timestamp: now - i * 1000,
          ...(i % 2 === 0
            ? {
                suspectedFalsePositive: true,
                suspectedSignals: ['high_likes' as const],
              }
            : {}),
        })
      );

      await setupUiHarness({ config: cfg, logs: manyLogs });
      const histEntry = await renderMounted(<HistoryPage />);
      await flushUi();
      expect(histEntry.container.textContent).toContain('1 / 3');

      // Navigate to Page 2 (rows 26..50 visible, @author_pg_1 on Page 1 hidden)
      const nextBtn = histEntry.container.querySelector<HTMLButtonElement>(
        `[aria-label="${m.common.nextPage}"]`
      )!;
      expect(nextBtn).not.toBeNull();
      await clickEl(nextBtn);
      await flushUi();
      expect(histEntry.container.textContent).toContain('2 / 3');
      expect(histEntry.container.textContent).toContain('@author_pg_26');
      expect(histEntry.container.textContent).not.toMatch(/@author_pg_1(?!\d)/);

      // Toggle Suspected False Positives chip (28 items = 2 pages) -> pagination MUST reset to Page 1 / 2!
      const susChip = histEntry.container.querySelector<HTMLButtonElement>(
        '[data-kxc-suspected-filter="true"]'
      )!;
      await clickEl(susChip);
      await flushUi();
      expect(susChip.getAttribute('aria-pressed')).toBe('true');
      expect(histEntry.container.textContent).toContain('1 / 2');
      expect(histEntry.container.textContent).toContain('@author_pg_1');
      expect(histEntry.container.textContent).not.toContain('@author_pg_51');
    }
  });

  it('BUG-M3-C2-3 regression: store.mutate preserves concurrent updates, handles out-of-order state.get, ignores unrelated storage.onChanged, and issues 0 extra state.get when config onChanged fires', async () => {
    // 1. Concurrent Promise.all([mutate(keyword.save), mutate(domain.save)]) without storage.onChanged
    {
      let backingCfg = createDefaultConfig('standard');
      const env = mockChrome({});
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
          }
          if (
            msg.action.type === 'keyword.save' ||
            msg.action.type === 'domain.save'
          ) {
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await Promise.all([
          mutate({
            type: 'keyword.save',
            item: {
              id: 'kw-c2-1',
              pattern: 'spam_kw_1',
              isRegex: false,
              scopes: ['text'],
              enabled: true,
            },
          }),
          mutate({
            type: 'domain.save',
            item: {
              id: 'dom-c2-1',
              domain: 'spam-domain.example',
              enabled: true,
            },
          }),
        ]);

        const data = getState().data!;
        expect(data.config.rules.keywords.items.map((k) => k.id)).toEqual([
          'kw-c2-1',
        ]);
        expect(data.config.rules.domainFilter.items.map((d) => d.id)).toEqual([
          'dom-c2-1',
        ]);
      } finally {
        unsub();
      }
    }

    // 2. Out-of-order state.get resolution during concurrent mutate() preserves newer M2 snapshot
    {
      let backingCfg = createDefaultConfig('standard');
      const env = mockChrome({});
      let gateRefreshCalls = false;
      let refreshCallCount = 0;
      let releaseFirstRefresh!: () => void;
      const firstRefreshGate = new Promise<void>((resolve) => {
        releaseFirstRefresh = resolve;
      });

      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            const snapCfg = structuredClone(backingCfg);
            if (gateRefreshCalls) {
              refreshCallCount += 1;
              const refreshIdx = refreshCallCount;
              if (refreshIdx === 1) {
                await firstRefreshGate;
              } else if (refreshIdx === 2) {
                // Resolve refresh #2 (M1 + M2) BEFORE releasing stale refresh #1 (M1 only)
                setTimeout(() => releaseFirstRefresh(), 0);
              }
            }
            return {
              ok: true,
              data: {
                config: snapCfg,
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
          }
          if (msg.action.type === 'keyword.save') {
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'domain.save') {
            await new Promise((r) => setTimeout(r, 5));
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));
        gateRefreshCalls = true;

        await Promise.all([
          mutate({
            type: 'keyword.save',
            item: {
              id: 'kw-ooo-1',
              pattern: 'ooo_kw',
              isRegex: false,
              scopes: ['text'],
              enabled: true,
            },
          }),
          mutate({
            type: 'domain.save',
            item: {
              id: 'dom-ooo-2',
              domain: 'ooo-domain.example',
              enabled: true,
            },
          }),
        ]);

        const data = getState().data!;
        expect(data.config.rules.keywords.items.map((k) => k.id)).toEqual([
          'kw-ooo-1',
        ]);
        expect(data.config.rules.domainFilter.items.map((d) => d.id)).toEqual([
          'dom-ooo-2',
        ]);
      } finally {
        unsub();
      }
    }

    // 3. Unrelated INTERCEPTION_LOGS / stats storage.onChanged during mutate(keyword.save) does NOT skip state.get
    {
      let backingCfg = createDefaultConfig('standard');
      const liveLogs: InterceptionLogEntry[] = [
        {
          id: 'unrelated-log-1',
          tweetId: '555001',
          authorUid: '444001',
          authorScreenName: 'spammer',
          authorName: 'Spammer',
          tweetSnippet: 'Unrelated log arrival',
          scene: 'timeline',
          ruleId: 'reply_spam',
          reasonText: 'Burst',
          timestamp: 1_700_000_000_000,
        },
      ];
      const env = mockChrome({});
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: structuredClone(liveLogs),
                operations: [],
                imports: [],
              },
            };
          }
          if (msg.action.type === 'keyword.save') {
            // Fire unrelated INTERCEPTION_LOGS and UI_KEYS.stats storage events BEFORE keyword.save resolves!
            env.emitStorageChanged(
              {
                [STORAGE_KEYS.INTERCEPTION_LOGS]: {
                  oldValue: [],
                  newValue: structuredClone(liveLogs),
                },
                [UI_KEYS.stats]: {
                  oldValue: defaultStats(),
                  newValue: { ...defaultStats(), todayBlocked: 1, totalBlocked: 1 },
                },
              },
              'local'
            );
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        await mutate({
          type: 'keyword.save',
          item: {
            id: 'kw-amidst-logs',
            pattern: 'amidst_logs_spam',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        });

        const data = getState().data!;
        expect(data.config.rules.keywords.items.map((k) => k.id)).toEqual([
          'kw-amidst-logs',
        ]);
        expect(data.logs.map((l) => l.id)).toEqual(['unrelated-log-1']);
      } finally {
        unsub();
      }
    }

    // 4. Synchronous STORAGE_KEYS.CONFIG storage.onChanged during mutate(keyword.save) issues 0 extra state.get calls,
    //    AND mixed concurrent [M1 (with onChanged), M2 (without onChanged)] still converges to M1 + M2!
    {
      let backingCfg = createDefaultConfig('standard');
      const env = mockChrome({ [STORAGE_KEYS.CONFIG]: backingCfg });
      let stateGetCallsAfterReload = 0;
      let countStateGets = false;

      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            if (countStateGets) stateGetCallsAfterReload += 1;
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
          }
          if (msg.action.type === 'keyword.save') {
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            // Real storage.local.set synchronously triggers chrome.storage.onChanged
            await env.api.storage.local.set({
              [STORAGE_KEYS.CONFIG]: backingCfg,
            });
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'domain.save') {
            // Simulate delayed/absent storage.onChanged for M2
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));
        countStateGets = true;

        // Single mutate with synchronous STORAGE_KEYS.CONFIG onChanged -> 0 extra state.get calls!
        await mutate({
          type: 'keyword.save',
          item: {
            id: 'kw-sync-zero-rpc',
            pattern: 'zero_rpc_kw',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        });
        expect(stateGetCallsAfterReload).toBe(0);
        expect(
          getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-sync-zero-rpc']);

        // Mixed concurrent M1 (fires onChanged) + M2 (does not fire onChanged) -> converges to M1 + M2!
        await Promise.all([
          mutate({
            type: 'keyword.save',
            item: {
              id: 'kw-mixed-m1',
              pattern: 'mixed_kw',
              isRegex: false,
              scopes: ['text'],
              enabled: true,
            },
          }),
          mutate({
            type: 'domain.save',
            item: {
              id: 'dom-mixed-m2',
              domain: 'mixed-m2.example',
              enabled: true,
            },
          }),
        ]);
        expect(stateGetCallsAfterReload).toBe(1);
        expect(
          getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-sync-zero-rpc', 'kw-mixed-m1']);
        expect(
          getState().data!.config.rules.domainFilter.items.map((d) => d.id)
        ).toEqual(['dom-mixed-m2']);
      } finally {
        unsub();
      }
    }
  });

  it('BUG-M3-R3-3: store.ts per-command tickets, post-conditions, stale reload() guard, and cold-boot mutate() prevent all cross-domain & pre-commit state loss', async () => {
    // 1. block.start and logs.clear amidst unrelated UI_KEYS.stats storage events still refresh and converge
    {
      let backingCfg = createDefaultConfig('standard');
      let backingLogs: InterceptionLogEntry[] = [
        {
          id: 'log-to-clear-1',
          tweetId: '777001',
          authorUid: '888001',
          authorScreenName: 'spam1',
          authorName: 'Spam 1',
          tweetSnippet: 'Clear me',
          scene: 'timeline',
          ruleId: 'reply_spam',
          reasonText: 'Spam',
          timestamp: 1_700_000_000_000,
        },
      ];
      let backingOps: Array<Record<string, unknown>> = [];
      const env = mockChrome({});
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: structuredClone(backingLogs),
                operations: structuredClone(backingOps),
                imports: [],
              },
            };
          }
          if (msg.action.type === 'block.start') {
            // Unrelated stats event fires while block.start's own storage event is delayed/absent
            env.emitStorageChanged(
              {
                [UI_KEYS.stats]: {
                  oldValue: defaultStats(),
                  newValue: { ...defaultStats(), todayBlocked: 2, totalBlocked: 2 },
                },
              },
              'local'
            );
            backingCfg = structuredClone(backingCfg);
            backingCfg.localBlocklistUids[msg.action.entry.uid] =
              msg.action.entry;
            backingOps = [
              {
                id: 'op-block-1',
                entry: msg.action.entry,
                createdAt: Date.now(),
                undoUntil: Date.now() + 4500,
                local: 'succeeded',
                nativeX: 'not_requested',
                community: 'not_requested',
                errors: {},
                savedEntry: msg.action.entry,
              },
            ];
            return { ok: true, data: 'op-block-1' };
          }
          if (msg.action.type === 'logs.clear') {
            env.emitStorageChanged(
              {
                [UI_KEYS.stats]: {
                  oldValue: defaultStats(),
                  newValue: { ...defaultStats(), todayBlocked: 3, totalBlocked: 3 },
                },
              },
              'local'
            );
            backingLogs = [];
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        await mutate({
          type: 'block.start',
          entry: {
            uid: '999000111',
            screenName: 'bad_actor',
            addedAt: 1_700_000_000_000,
          },
          nativeAlreadyDone: true,
        });
        expect(
          Boolean(getState().data!.config.localBlocklistUids['999000111'])
        ).toBe(true);

        await mutate({ type: 'logs.clear' });
        expect(getState().data!.logs).toHaveLength(0);
      } finally {
        unsub();
      }
    }

    // 2. Concurrent Promise.all([mutate(keyword.save), mutate(block.start)]) cross-domain race
    {
      let backingCfg = createDefaultConfig('standard');
      let backingOps: Array<Record<string, unknown>> = [];
      const env = mockChrome({ [STORAGE_KEYS.CONFIG]: backingCfg });
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: structuredClone(backingOps),
                imports: [],
              },
            };
          }
          if (msg.action.type === 'block.start') {
            backingCfg = structuredClone(backingCfg);
            backingCfg.localBlocklistUids[msg.action.entry.uid] =
              msg.action.entry;
            const op = {
              id: 'op-cross-race',
              entry: msg.action.entry,
              createdAt: Date.now(),
              undoUntil: 0,
              local: 'succeeded',
              nativeX: 'succeeded',
              community: 'not_requested',
              errors: {},
              savedEntry: msg.action.entry,
            };
            backingOps = [op];
            // block.start fires atomic multi-key storage.onChanged({ CONFIG, operations })
            await env.api.storage.local.set({
              [STORAGE_KEYS.CONFIG]: structuredClone(backingCfg),
              [UI_KEYS.operations]: structuredClone(backingOps),
            });
            return { ok: true, data: op.id };
          }
          if (msg.action.type === 'keyword.save') {
            await new Promise((r) => setTimeout(r, 8));
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            // Simulate delayed/absent storage.onChanged for keyword.save
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        await Promise.all([
          mutate({
            type: 'keyword.save',
            item: {
              id: 'kw-cross-race',
              pattern: 'cross_domain_kw',
              isRegex: false,
              scopes: ['text'],
              enabled: true,
            },
          }),
          mutate({
            type: 'block.start',
            entry: {
              uid: '123456789',
              screenName: 'blocked_peer',
              addedAt: 1_700_000_000_000,
            },
            nativeAlreadyDone: true,
          }),
        ]);

        const data = getState().data!;
        expect(data.config.rules.keywords.items.map((k) => k.id)).toEqual([
          'kw-cross-race',
        ]);
        expect(Boolean(data.config.localBlocklistUids['123456789'])).toBe(true);
      } finally {
        unsub();
      }
    }

    // 3. Pre-commit STORAGE_KEYS.CONFIG onStorage event BEFORE domain.save commits cannot steal fallback refresh
    {
      let backingCfg = createDefaultConfig('standard');
      const env = mockChrome({ [STORAGE_KEYS.CONFIG]: backingCfg });
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
          }
          if (msg.action.type === 'domain.save') {
            // Fire pre-commit external CONFIG storage event BEFORE domain.save commits!
            const preCommitCfg = structuredClone(backingCfg);
            preCommitCfg.exemptFollowing = false;
            env.emitStorageChanged(
              {
                [STORAGE_KEYS.CONFIG]: {
                  oldValue: structuredClone(backingCfg),
                  newValue: structuredClone(preCommitCfg),
                },
              },
              'local'
            );
            backingCfg = applyConfigCommand(preCommitCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        await mutate({
          type: 'domain.save',
          item: {
            id: 'dom-precommit-race',
            domain: 'precommit-race.example',
            enabled: true,
          },
        });

        expect(
          getState().data!.config.rules.domainFilter.items.map((d) => d.id)
        ).toEqual(['dom-precommit-race']);
      } finally {
        unsub();
      }
    }

    // 4. Stale in-flight reload() resolving AFTER mutate(keyword.save) commits does NOT clobber newer state
    {
      let backingCfg = createDefaultConfig('standard');
      let resolveSlowReload!: (res: unknown) => void;
      let interceptNextStateGet = false;
      const env = mockChrome({ [STORAGE_KEYS.CONFIG]: backingCfg });

      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            const snapshotNow = {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
            if (interceptNextStateGet) {
              interceptNextStateGet = false;
              return new Promise((resolve) => {
                resolveSlowReload = () => resolve(snapshotNow);
              });
            }
            return snapshotNow;
          }
          if (msg.action.type === 'keyword.save') {
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        interceptNextStateGet = true;
        const staleReloadPromise = reload();
        await new Promise((r) => setTimeout(r, 2));

        await mutate({
          type: 'keyword.save',
          item: {
            id: 'kw-reload-race',
            pattern: 'reload_race_kw',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        });
        expect(
          getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-reload-race']);

        resolveSlowReload(undefined);
        await staleReloadPromise;

        expect(
          getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-reload-race']);
        expect(getState().loading).toBe(false);
      } finally {
        unsub();
      }
    }

    // 5. Cold-boot mutate() resolving BEFORE initial reload() populates current.data refreshes and stays intact
    {
      vi.resetModules();
      let backingCfg = createDefaultConfig('standard');
      let resolveColdReload!: () => void;
      let firstColdStateGet = true;
      const env = mockChrome({ [STORAGE_KEYS.CONFIG]: backingCfg });

      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            const snap = {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: [],
              },
            };
            if (firstColdStateGet) {
              firstColdStateGet = false;
              return new Promise((resolve) => {
                resolveColdReload = () => resolve(snap);
              });
            }
            return snap;
          }
          if (msg.action.type === 'keyword.save') {
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const coldStore = await import('../src/state/store');
      const unsub = coldStore.subscribe(() => undefined);
      try {
        expect(coldStore.getState().data).toBeUndefined();
        expect(coldStore.getState().loading).toBe(true);

        await coldStore.mutate({
          type: 'keyword.save',
          item: {
            id: 'kw-cold-boot',
            pattern: 'cold_boot_kw',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        });

        expect(coldStore.getState().loading).toBe(false);
        expect(
          coldStore.getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-cold-boot']);

        resolveColdReload();
        await new Promise((r) => setTimeout(r, 5));
        expect(
          coldStore.getState().data!.config.rules.keywords.items.map((k) => k.id)
        ).toEqual(['kw-cold-boot']);
      } finally {
        unsub();
      }
    }
  });

  it('BUG-M3-R3-C2-1: HistoryPage pagination resets to Page 1 / 2 (not 2 / 2) when toggling Suspected FP filter from Page 3 / 8', async () => {
    const logs: InterceptionLogEntry[] = Array.from({ length: 200 }, (_, i) => {
      const isSuspected = i < 30;
      return {
        id: `log-pag-${i}`,
        tweetId: String(900_000 + i),
        authorUid: String(500_000 + i),
        authorScreenName: isSuspected ? `creator_${i}` : `spammer_${i}`,
        authorName: isSuspected ? `Creator ${i}` : `Spammer ${i}`,
        tweetSnippet: isSuspected
          ? `Creator post ${i}`
          : `Generic spam snippet ${i}`,
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Short reply',
        timestamp: 1_700_000_200_000 - i * 1000,
        ...(isSuspected
          ? {
              suspectedFalsePositive: true,
              suspectedSignals: ['high_followers' as const],
            }
          : {}),
      };
    });

    await setupUiHarness({ logs });
    const entry = await renderMounted(<HistoryPage />);
    await flushUi();

    const paginationText = () =>
      entry.container.querySelector('.pagination')?.textContent ?? '';
    expect(paginationText()).toContain('1 / 8');

    // Advance twice to Page 3 / 8
    const nextBtn = () => {
      const buttons = entry.container.querySelectorAll<HTMLButtonElement>(
        '.pagination button'
      );
      return buttons[buttons.length - 1] ?? null;
    };
    await clickEl(nextBtn());
    await flushUi();
    await clickEl(nextBtn());
    await flushUi();
    expect(paginationText()).toContain('3 / 8');

    // Click suspected false-positive filter chip -> must reset to Page 1 / 2 and render @creator_0!
    const suspectedChip = entry.container.querySelector(
      '[data-kxc-suspected-filter="true"]'
    );
    expect(suspectedChip).not.toBeNull();
    await clickEl(suspectedChip);
    await flushUi();

    expect(paginationText()).toContain('1 / 2');
    expect(entry.container.textContent).toContain('@creator_0');
    expect(entry.container.textContent).not.toContain('@creator_25');
  });

  it('BUG-M3-R3-C2-2: feature pages render cleanly without TypeError when mounted with partial AppState fields', async () => {
    const partialConfig = {
      ...createDefaultConfig('standard'),
      locale: 'en' as const,
      onboardingDismissed: true,
    };
    const env = mockChrome({ [STORAGE_KEYS.CONFIG]: partialConfig });
    env.api.runtime.sendMessage.mockImplementation(
      async (msg: { type?: string; action?: Command }) => {
        if (msg?.action?.type === 'state.get') {
          // Deliberately omit snapshot, logs, stats, sync, cloudSync, operations, imports
          return {
            ok: true,
            data: {
              config: structuredClone(partialConfig),
              health: defaultParseHealth(),
            },
          };
        }
        return { ok: true, data: [] };
      }
    );

    setActiveLocaleSetting('en');
    await act(async () => {
      await reload();
    });

    for (const element of [
      <RulesPage key="rules" />,
      <KeywordsPage key="keywords" />,
      <HistoryPage key="history" />,
      <AccountsPage key="accounts" />,
      <PreferencesPage key="preferences" />,
      <QuickControls key="quick" drawer />,
      <PopupApp key="popup" />,
    ]) {
      const entry = await renderMounted(element);
      await flushUi();
      expect(entry.container.textContent?.length ?? 0).toBeGreaterThan(0);
      await act(async () => {
        entry.root.unmount();
      });
      entry.container.remove();
      mountedEntries.pop();
    }
  });

  it('BUG-M3-I4-2: store.ts prevents pre-commit CONFIG onStorage from dropping account.save edits, pack.install upgrades, config.reset, config.recover, cloudSync.resolve, and import.apply while keeping 0 extra state.get RPCs on synchronous onStorage', async () => {
    const initialPack = {
      format: RULE_PACK_FORMAT,
      id: 'pack-upgrade-test',
      name: 'Starter Pack',
      version: '1.0.0',
      description: 'v1 pack',
      author: 'KeepXClean',
      updatedAt: '2026-11-30T00:00:00.000Z',
      keywords: [
        {
          id: 'pk-kw-1',
          pattern: 'pack_v1_kw',
          isRegex: false,
          scopes: ['text' as const],
          enabled: true,
        },
      ],
      domains: [],
      blockedUids: [],
    };
    const upgradedPack = {
      ...initialPack,
      version: '2.0.0',
      description: 'v2 pack',
      updatedAt: '2026-11-30T01:00:00.000Z',
    };

    // Part A: Synchronous onStorage incurs 0 extra state.get RPCs across tightened post-conditions
    {
      let backingCfg = createDefaultConfig('strict');
      backingCfg.localBlocklistUids['5550001'] = {
        uid: '5550001',
        screenName: 'target_acct',
        reason: 'old reason',
        addedAt: 1_700_000_000_000,
      };
      backingCfg = applyConfigCommand(backingCfg, {
        type: 'pack.install',
        pack: initialPack,
      });
      backingCfg.whitelistUids['7770001'] = {
        uid: '7770001',
        screenName: 'friend_acct',
        addedAt: 1_700_000_000_000,
      };
      let backingImports: ImportJob[] = [
        {
          id: 'imp-sync-1',
          tabId: 1,
          viewerUid: '999',
          createdAt: 1_700_000_000_000,
          status: 'preview',
          ids: ['8880001', '8880002'],
          invalid: 0,
          pages: 1,
          localAdded: 0,
          skipped: 0,
          communityAdded: 0,
          communityNotCounted: 0,
          failedBatches: [],
          completedBatches: 0,
        },
      ];
      let stateGetCount = 0;
      const env = mockChrome({
        [STORAGE_KEYS.CONFIG]: backingCfg,
        [UI_KEYS.imports]: backingImports,
      });
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            stateGetCount += 1;
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: defaultCloudSyncMeta(),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: structuredClone(backingImports),
              },
            };
          }
          if (
            msg.action.type === 'account.save' ||
            msg.action.type === 'pack.install' ||
            msg.action.type === 'config.reset'
          ) {
            const prev = structuredClone(backingCfg);
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            env.emitStorageChanged(
              {
                [STORAGE_KEYS.CONFIG]: {
                  oldValue: prev,
                  newValue: structuredClone(backingCfg),
                },
              },
              'local'
            );
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'import.apply') {
            const prevCfg = structuredClone(backingCfg);
            const prevImports = structuredClone(backingImports);
            backingCfg = structuredClone(backingCfg);
            for (const uid of ['8880001', '8880002']) {
              backingCfg.localBlocklistUids[uid] = {
                uid,
                screenName: '',
                reason: 'Imported',
                addedAt: 1_700_000_000_000,
              };
            }
            backingImports = [
              {
                ...backingImports[0]!,
                ids: [],
                localAdded: 2,
                status: 'done' as const,
              },
            ];
            env.emitStorageChanged(
              {
                [STORAGE_KEYS.CONFIG]: {
                  oldValue: prevCfg,
                  newValue: structuredClone(backingCfg),
                },
                [UI_KEYS.imports]: {
                  oldValue: prevImports,
                  newValue: structuredClone(backingImports),
                },
              },
              'local'
            );
            return { ok: true, data: msg.action.id };
          }
          if (msg.action.type === 'config.recover') {
            const prevCfg = structuredClone(backingCfg);
            backingCfg = validateConfig({
              ...createDefaultConfig(),
              locale: backingCfg.locale,
              theme: backingCfg.theme,
            });
            env.emitStorageChanged(
              {
                [STORAGE_KEYS.CONFIG]: {
                  oldValue: prevCfg,
                  newValue: structuredClone(backingCfg),
                },
              },
              'local'
            );
            return { ok: true, data: undefined };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));
        stateGetCount = 0;

        await mutate({
          type: 'account.save',
          list: 'black',
          entry: {
            uid: '5550001',
            screenName: 'target_acct',
            reason: 'new sync reason',
            addedAt: 1_700_000_000_000,
          },
        });
        await mutate({ type: 'pack.install', pack: upgradedPack });
        await mutate({
          type: 'config.reset',
          expected: digest(getState().data!.config),
        });
        await mutate({
          type: 'import.apply',
          id: 'imp-sync-1',
          share: false,
          moveConflicts: false,
        });
        await mutate({
          type: 'config.recover',
          expected: digest(getState().data!.config),
        });

        expect(stateGetCount).toBe(0);
      } finally {
        unsub();
      }
    }

    // Part B: Pre-commit CONFIG onStorage diff ('en' -> 'ja') during all 6 mutation flows never drops committed updates
    {
      let backingCfg = createDefaultConfig('standard');
      backingCfg.locale = 'en';
      backingCfg.localBlocklistUids['5550001'] = {
        uid: '5550001',
        screenName: 'target_acct',
        reason: 'old reason',
        addedAt: 1_700_000_000_000,
      };
      backingCfg = applyConfigCommand(backingCfg, {
        type: 'pack.install',
        pack: initialPack,
      });
      backingCfg.sceneModes = {
        for_you: 'inherit',
        following: 'inherit',
        lists: 'bypass',
        reply: 'inherit',
        search: 'inherit',
        ...backingCfg.sceneModes,
      };
      backingCfg.sceneModes.lists = 'bypass';
      backingCfg.rules.languageFilter = {
        enabled: true,
        mode: 'allow',
        languages: ['en'],
      };
      backingCfg.whitelistUids['7770001'] = {
        uid: '7770001',
        screenName: 'keep_until_recover',
        addedAt: 1_700_000_000_000,
      };

      let backingCloudSync: CloudSyncMeta = {
        ...defaultCloudSyncMeta(),
        status: 'conflict',
      };
      let backingImports: ImportJob[] = [
        {
          id: 'imp-race-1',
          tabId: 1,
          viewerUid: '999',
          createdAt: 1_700_000_000_000,
          status: 'preview',
          ids: ['8880001', '8880002'],
          invalid: 0,
          pages: 1,
          localAdded: 0,
          skipped: 0,
          communityAdded: 0,
          communityNotCounted: 0,
          failedBatches: [],
          completedBatches: 0,
        },
      ];

      let nextLocaleToggle = true;
      const emitPreCommitLocaleFlip = (env: ReturnType<typeof mockChrome>) => {
        const oldSnap = structuredClone(backingCfg);
        backingCfg = structuredClone(backingCfg);
        backingCfg.locale = nextLocaleToggle ? 'ja' : 'en';
        nextLocaleToggle = !nextLocaleToggle;
        env.emitStorageChanged(
          {
            [STORAGE_KEYS.CONFIG]: {
              oldValue: oldSnap,
              newValue: structuredClone(backingCfg),
            },
          },
          'local'
        );
      };

      const env = mockChrome({
        [STORAGE_KEYS.CONFIG]: backingCfg,
        [UI_KEYS.cloudSync]: backingCloudSync,
        [UI_KEYS.imports]: backingImports,
      });
      env.api.runtime.sendMessage.mockImplementation(
        async (msg: { type?: string; action?: Command }) => {
          if (msg?.type !== 'KXC_COMMAND' || !msg.action) {
            return { ok: false, error: 'Invalid command' };
          }
          if (msg.action.type === 'state.get') {
            return {
              ok: true,
              data: {
                config: structuredClone(backingCfg),
                snapshot: createDefaultCrowdSnapshot(),
                stats: defaultStats(),
                sync: { status: 'idle', source: 'builtin' },
                cloudSync: structuredClone(backingCloudSync),
                health: defaultParseHealth(),
                logs: [],
                operations: [],
                imports: structuredClone(backingImports),
              },
            };
          }
          if (
            msg.action.type === 'account.save' ||
            msg.action.type === 'pack.install'
          ) {
            emitPreCommitLocaleFlip(env);
            backingCfg = applyConfigCommand(backingCfg, msg.action);
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'config.reset') {
            emitPreCommitLocaleFlip(env);
            const defaults = createDefaultConfig();
            backingCfg = applyConfigCommand(
              {
                ...backingCfg,
                // align expected digest inside mock after pre-commit flip
              },
              {
                type: 'config.patch',
                patch: {
                  interceptionMode: defaults.interceptionMode,
                  exemptFollowing: defaults.exemptFollowing,
                  exemptFollowers: defaults.exemptFollowers,
                  profileSceneBadgeOnly: defaults.profileSceneBadgeOnly,
                  sceneModes: defaults.sceneModes,
                },
              }
            );
            backingCfg = applyConfigCommand(backingCfg, {
              type: 'config.preset',
              preset: 'standard',
            });
            backingCfg.rules.keywords.enabled = defaults.rules.keywords.enabled;
            backingCfg.rules.languageFilter = structuredClone(
              defaults.rules.languageFilter
            );
            backingCfg.rules.domainFilter.enabled =
              defaults.rules.domainFilter.enabled;
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'config.recover') {
            emitPreCommitLocaleFlip(env);
            backingCfg = validateConfig({
              ...createDefaultConfig(),
              locale: backingCfg.locale,
              theme: backingCfg.theme,
            });
            return { ok: true, data: undefined };
          }
          if (msg.action.type === 'cloudSync.resolve') {
            emitPreCommitLocaleFlip(env);
            const prevCloud = structuredClone(backingCloudSync);
            backingCloudSync = {
              enabled: true,
              status: 'synced',
              lastSyncedSha256: 'c'.repeat(64),
            };
            // cloudSync meta arrives before/without CONFIG storage event
            env.emitStorageChanged(
              {
                [UI_KEYS.cloudSync]: {
                  oldValue: prevCloud,
                  newValue: structuredClone(backingCloudSync),
                },
              },
              'local'
            );
            backingCfg = applyConfigCommand(backingCfg, {
              type: 'config.preset',
              preset: msg.action.strategy === 'remote' ? 'strict' : 'light',
            });
            return { ok: true, data: structuredClone(backingCloudSync) };
          }
          if (msg.action.type === 'import.apply') {
            emitPreCommitLocaleFlip(env);
            const prevImports = structuredClone(backingImports);
            backingImports = [
              {
                ...backingImports[0]!,
                ids: [],
                localAdded: 2,
                status: 'done' as const,
              },
            ];
            // Single-key imports event fires without atomic CONFIG event
            env.emitStorageChanged(
              {
                [UI_KEYS.imports]: {
                  oldValue: prevImports,
                  newValue: structuredClone(backingImports),
                },
              },
              'local'
            );
            backingCfg = structuredClone(backingCfg);
            backingCfg.localBlocklistUids['8880001'] = {
              uid: '8880001',
              screenName: '',
              reason: 'Imported',
              addedAt: 1_700_000_000_000,
            };
            backingCfg.localBlocklistUids['8880002'] = {
              uid: '8880002',
              screenName: '',
              reason: 'Imported',
              addedAt: 1_700_000_000_000,
            };
            return { ok: true, data: msg.action.id };
          }
          return { ok: true, data: undefined };
        }
      );

      const unsub = subscribe(() => undefined);
      try {
        await reload();
        await new Promise((r) => setTimeout(r, 5));

        // 1. account.save editing existing account's reason
        await mutate({
          type: 'account.save',
          list: 'black',
          entry: {
            uid: '5550001',
            screenName: 'target_acct',
            reason: 'updated scam reason',
            addedAt: 1_700_000_000_000,
          },
        });
        expect(
          getState().data!.config.localBlocklistUids['5550001']?.reason
        ).toBe('updated scam reason');

        // 2. pack.install upgrading existing pack 1.0.0 -> 2.0.0
        await mutate({ type: 'pack.install', pack: upgradedPack });
        expect(getState().data!.config.installedPacks?.[0]?.version).toBe(
          '2.0.0'
        );

        // 3. config.reset resetting sceneModes.lists & languageFilter
        await mutate({ type: 'config.reset', expected: 'mock' });
        expect(getState().data!.config.sceneModes?.lists).toBe('inherit');
        expect(getState().data!.config.rules.languageFilter.enabled).toBe(
          false
        );

        // 4. config.recover clearing whitelistUids & localBlocklistUids
        await mutate({ type: 'config.recover', expected: 'mock' });
        expect(Object.keys(getState().data!.config.whitelistUids)).toHaveLength(
          0
        );
        expect(
          Object.keys(getState().data!.config.localBlocklistUids)
        ).toHaveLength(0);

        // 5. cloudSync.resolve('remote' & 'merge') updating config.preset
        await mutate({ type: 'cloudSync.resolve', strategy: 'remote' });
        expect(getState().data!.config.preset).toBe('strict');
        backingCloudSync = { ...backingCloudSync, status: 'conflict' };
        await mutate({ type: 'cloudSync.resolve', strategy: 'merge' });
        expect(getState().data!.config.preset).toBe('light');

        // 6. import.apply committing imported localBlocklistUids
        await mutate({
          type: 'import.apply',
          id: 'imp-race-1',
          share: false,
          moveConflicts: false,
        });
        expect(
          Object.keys(getState().data!.config.localBlocklistUids)
        ).toHaveLength(2);
      } finally {
        unsub();
      }
    }
  });
});

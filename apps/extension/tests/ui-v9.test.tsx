import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  createDefaultUICleanConfig,
  CURRENT_PRESET_VERSION,
  evaluateTweetXRay,
  RULE_PACK_FORMAT,
  STORAGE_KEYS,
  validateRulePack,
  type ExtractedAuthor,
  type ExtractedTweet,
  type TopSignalEntry,
} from '@keepxclean/shared';
import { applyConfigCommand } from '../src/background/config';
import {
  applySyncedPayloadToLocal,
  validateSyncedPayload,
} from '../src/background/cloud-sync';
import {
  enqueue,
  initializeStorage,
  readConfig,
  readState,
  upsertTopSignalsInStorage,
  writeConfig,
} from '../src/background/repository';
import {
  canonicalJson,
  computePreMigrationSyncedHashes,
  extractSyncedPayload,
  sha256Hex,
} from '../src/background/sync-hash';
import { DomController } from '../src/content/dom-controller';
import { PostXRayPopover } from '../src/content/PostXRayPopover';
import { QuickPeekPopover } from '../src/content/QuickPeekPopover';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { PreferencesPage } from '../src/features/preferences/PreferencesPage';
import { RulesPage } from '../src/features/rules/RulesPage';
import { setActiveLocaleSetting } from '../src/i18n/core';
import { POST_XRAY_UI_LOCALES } from '../src/i18n/post-xray-locales';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  digest,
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

async function clickEl(el: Element | null | undefined) {
  if (!el) throw new Error('Expected element to exist before click');
  await act(async () => {
    (el as HTMLElement).click();
  });
}

async function setupEnv(initialConfig = createDefaultConfig('standard')) {
  const env = mockChrome();
  env.api.runtime.sendMessage.mockImplementation(
    async (message: { type?: string; action?: Command }) => {
      if (message?.type !== 'KXC_COMMAND' || !message.action) {
        return { ok: false, error: 'Invalid command envelope' };
      }
      const cmd = message.action;
      if (cmd.type === 'state.get') {
        return { ok: true, data: await readState() };
      }
      if (cmd.type === 'tabs.openBackground') {
        return { ok: true, data: { opened: true } };
      }
      try {
        const data = await enqueue(async () =>
          writeConfig(applyConfigCommand(await readConfig(), cmd))
        );
        return { ok: true, data };
      } catch (err) {
        return { ok: false, error: errorText(err) };
      }
    }
  );
  await chrome.storage.local.set({
    [STORAGE_KEYS.CONFIG]: initialConfig,
    [STORAGE_KEYS.CROWD_SNAPSHOT]: createDefaultCrowdSnapshot(),
    [STORAGE_KEYS.INTERCEPTION_LOGS]: [],
    [STORAGE_KEYS.STATS]: defaultStats(),
    [STORAGE_KEYS.TOP_SIGNALS]: [],
    [UI_KEYS.health]: defaultParseHealth(),
    [UI_KEYS.cloudSync]: defaultCloudSyncMeta(),
  });
  setActiveLocaleSetting('en');
  await reload();
  return env;
}

function makeAuthor(overrides: Partial<ExtractedAuthor> = {}): ExtractedAuthor {
  return {
    restId: '9911001',
    screenName: 'cockpit_dev',
    name: 'Cockpit Dev',
    bio: 'Building clean X tooling',
    bioUrls: [],
    createdAt: 'Mon Jan 01 00:00:00 +0000 2021',
    accountAgeDays: 1800,
    statusesCount: 500,
    dailyTweetRate: 0.3,
    followersCount: 8400,
    friendsCount: 220,
    followRatio: 0.03,
    mediaCount: 50,
    favouritesCount: 1200,
    isBlueVerified: true,
    following: false,
    defaultProfileImage: false,
    ...overrides,
  };
}

function makeTweet(overrides: Partial<ExtractedTweet> = {}): ExtractedTweet {
  return {
    tweetId: '1890000000000000101',
    createdAtMs: Date.now() - 15 * 60_000,
    text: 'KeepXClean v0.9 brings full content fidelity into Quick Peek.',
    urls: ['https://keepxclean.com/docs/v09'],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    isReply: false,
    replyCount: 5,
    favoriteCount: 180,
    viewCount: 24_000,
    bookmarkCount: 95,
    retweetCount: 14,
    scene: 'timeline',
    author: makeAuthor(),
    ...overrides,
  };
}

afterEach(async () => {
  for (const ctrl of activeControllers.splice(0)) {
    ctrl.stop();
  }
  while (mountedEntries.length > 0) {
    const entry = mountedEntries.pop()!;
    await act(async () => {
      entry.root.unmount();
    });
    entry.container.remove();
  }
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-kxc-hide-left-nav-bloat');
  vi.restoreAllMocks();
});

describe('KeepXClean v0.9.0 Extension Quick Peek 2.5, Post X-Ray, UIClean & Sync Migration', () => {
  it('renders Community Notes, Polls, Rich Link Cards, Playback Speed cycling, Quote, .md download & Single-Key Shortcuts in Quick Peek', async () => {
    await setupEnv();
    const clipboardSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardSpy },
    });
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const createObjUrlSpy = vi.fn().mockReturnValue('blob:kxc-test-md');
    const revokeObjUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjUrlSpy,
    });

    const onNativeTweetAction = vi.fn().mockResolvedValue({ ok: true });
    const onTriggerNativeReply = vi.fn().mockReturnValue('modal');
    const onToast = vi.fn();
    const onClose = vi.fn();

    const author = makeAuthor();
    const tweet = makeTweet({
      mediaItems: [
        {
          type: 'video',
          url: 'https://pbs.twimg.com/ext_tw_video_thumb/1/img/poster.jpg',
          videoUrl: 'https://video.twimg.com/ext_tw_video/1/pu/vid/720x720/a.mp4',
        },
      ],
      poll: {
        choices: [
          { label: 'Quick Peek', count: 750, pct: 75 },
          { label: 'Post X-Ray', count: 250, pct: 25 },
        ],
        totalVotes: 1000,
        isFinal: true,
      },
      linkCard: {
        url: 'https://keepxclean.com/docs/v09',
        domain: 'keepxclean.com',
        title: 'KeepXClean v0.9 Architecture',
        description: 'Zero-permission cockpit for X.',
        imageUrl: 'https://pbs.twimg.com/card_img/999/thumb?format=jpg',
        cardType: 'summary_large_image',
      },
      communityNote: {
        shortTitle: 'Readers added context',
        text: 'Zero extra X API polling is used for Community Notes.',
        urls: [{ label: 'docs', url: 'https://keepxclean.com/privacy/' }],
      },
    });
    const postXRay = evaluateTweetXRay(tweet, { locale: 'en' });

    const { container } = await renderMounted(
      <div className="kxc-root">
        <QuickPeekPopover
          request={{
            openSeq: 1,
            cursorX: 300,
            cursorY: 200,
            tweet,
            author,
            postXRay,
            isSelf: false,
            isCollapsedBar: false,
          }}
          onNativeTweetAction={onNativeTweetAction}
          onTriggerNativeReply={onTriggerNativeReply}
          onOpenQuickTag={vi.fn()}
          onReplaySandbox={vi.fn()}
          onClose={onClose}
          onToast={onToast}
        />
      </div>
    );
    await flushUi();

    // 1. Poll, Link Card, and Community Note render cleanly
    expect(container.querySelector('[data-kxc-qp-poll="true"]')?.textContent).toContain(
      'Quick Peek'
    );
    expect(container.querySelector('[data-kxc-qp-poll="true"]')?.textContent).toContain(
      '75%'
    );
    expect(
      container.querySelector('[data-kxc-qp-link-card="true"]')?.textContent
    ).toContain('KeepXClean v0.9 Architecture');
    expect(
      container.querySelector('[data-kxc-qp-community-note="true"]')?.textContent
    ).toContain('Zero extra X API polling');

    // 2. Playback speed cycles 1x -> 1.25x and persists in config.quickPeek.playbackRate
    const speedBtn = container.querySelector('[data-kxc-qp-speed-btn="true"]');
    expect(speedBtn?.textContent).toBe('1×');
    await clickEl(speedBtn);
    await flushUi();
    expect((await readConfig()).quickPeek?.playbackRate).toBe(1.25);

    // 3. Quote button exists and fires toast
    const quoteBtn = container.querySelector('[data-kxc-qp-native="quote"]');
    expect(quoteBtn).toBeTruthy();
    await clickEl(quoteBtn);
    await flushUi();
    expect(onToast).toHaveBeenCalledWith(
      'success',
      expect.stringContaining('quote')
    );

    // 4. Single-key shortcuts: L (Like), B (Bookmark), T (Repost), C (Copy Markdown), ? (Cheat-sheet)
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }));
    });
    await flushUi();
    expect(onNativeTweetAction).toHaveBeenCalledWith(tweet.tweetId, 'favorite');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    });
    await flushUi();
    expect(onNativeTweetAction).toHaveBeenCalledWith(tweet.tweetId, 'bookmark');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    });
    await flushUi();
    expect(clipboardSpy).toHaveBeenCalledWith(
      expect.stringContaining('> [!NOTE] Readers added context')
    );

    // `?` opens shortcut cheat-sheet, Escape closes cheat-sheet without closing Quick Peek
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    });
    await flushUi();
    expect(
      container.querySelector('[data-kxc-qp-shortcut-help="true"]')
    ).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();
    expect(
      container.querySelector('[data-kxc-qp-shortcut-help="true"]')
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // 5. More menu Download .md triggers Blob download
    await clickEl(container.querySelector('[data-kxc-qp-action="more-menu"]'));
    await flushUi();
    await clickEl(container.querySelector('[data-kxc-qp-action="download-md"]'));
    await flushUi();
    expect(createObjUrlSpy).toHaveBeenCalled();
    expect(onToast).toHaveBeenCalledWith(
      'success',
      expect.stringContaining('.md')
    );
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: origCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: origRevokeObjectURL,
    });
  });

  it('displays Community Notes in PostXRayPopover and exports Markdown Digest from TopSignalsList', async () => {
    await setupEnv();
    const clipboardSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardSpy },
    });

    const tweet = makeTweet({
      communityNote: {
        shortTitle: 'Readers added context',
        text: 'Clarifying benchmark methodology.',
      },
    });
    const report = evaluateTweetXRay(tweet, { locale: 'en' });
    const pxMounted = await renderMounted(
      <div className="kxc-root">
        <PostXRayPopover
          request={{
            tweet,
            author: tweet.author,
            report,
            anchorRect: { top: 100, left: 100, bottom: 120, right: 200 },
          }}
          onClose={vi.fn()}
          onToast={vi.fn()}
        />
      </div>
    );
    await flushUi();
    expect(
      pxMounted.container.querySelector('[data-kxc-post-xray-cn="true"]')?.textContent
    ).toContain('Clarifying benchmark methodology.');

    // TopSignalsList Markdown digest export
    const sig: TopSignalEntry = {
      tweetId: '1890000000000000555',
      authorUid: '9911001',
      authorScreenName: 'cockpit_dev',
      authorName: 'Cockpit Dev',
      authorFollowers: 8400,
      textSnippet: 'High-signal browser architecture notes',
      publishedAtMs: Date.now() - 10 * 60_000,
      capturedAtMs: Date.now(),
      updatedAtMs: Date.now(),
      scene: 'timeline',
      isEarlyBreakout: true,
      isBookmarkGem: false,
      reachRatio: 6.4,
      bookmarkToLikeRatio: 0.45,
      viewsPerMinute: 120,
      viewCount: 30_000,
      favoriteCount: 200,
      bookmarkCount: 90,
      pinned: true,
    };
    await upsertTopSignalsInStorage([sig]);
    await reload();
    location.hash = '#/history?tab=signals';
    const histMounted = await renderMounted(<HistoryPage />);
    await flushUi();
    const copyDigestBtn = histMounted.container.querySelector(
      '[data-kxc-export-digest="copy"]'
    );
    expect(copyDigestBtn).toBeTruthy();
    await clickEl(copyDigestBtn);
    await flushUi();
    expect(clipboardSpy).toHaveBeenCalledWith(
      expect.stringContaining('High-signal browser architecture notes')
    );
  });

  it('applies hideLeftNavBloat and one-time defaultFollowingTab without fighting manual tab switches', async () => {
    const cfg = createDefaultConfig('standard');
    cfg.uiClean = {
      hideSidebarTrends: false,
      hideSidebarWhoToFollow: false,
      hideFloatingGrok: false,
      hideLeftNavBloat: true,
      defaultFollowingTab: true,
      hideRepostsInFollowing: false,
    };
    await setupEnv(cfg);

    history.replaceState(null, '', '/home');
    document.body.innerHTML = `
      <div data-testid="primaryColumn">
        <div role="tablist">
          <div role="tab" aria-selected="true" id="tab-for-you">For you</div>
          <div role="tab" aria-selected="false" id="tab-following">Following</div>
        </div>
      </div>
    `;
    const forYouTab = document.getElementById('tab-for-you')!;
    const followingTab = document.getElementById('tab-following')!;
    let followingClicks = 0;
    followingTab.addEventListener('click', () => {
      followingClicks += 1;
      forYouTab.setAttribute('aria-selected', 'false');
      followingTab.setAttribute('aria-selected', 'true');
    });

    const ctrl = new DomController();
    activeControllers.push(ctrl);
    ctrl.update(cfg, createDefaultCrowdSnapshot());
    ctrl.start();

    expect(document.documentElement.dataset.kxcHideLeftNavBloat).toBe('true');
    expect(followingClicks).toBe(1);

    // User manually switches back to For You — controller must NOT click Following again
    forYouTab.setAttribute('aria-selected', 'true');
    followingTab.setAttribute('aria-selected', 'false');
    ctrl.scan();
    expect(followingClicks).toBe(1);
  });

  it('migrates v0.7/v0.8 (presetVersion: 7) configs to presetVersion: 8 with zero Cloud Sync conflict and renders new Rules/Preferences toggles', async () => {
    const legacyV070 = structuredClone(createDefaultConfig('strict')) as unknown as Record<string, unknown>;
    legacyV070.presetVersion = 7;
    const legacyRules = legacyV070.rules as Record<string, Record<string, unknown>>;
    delete legacyRules.replySpam!.blockAiSlopReplies;
    const legacyUiClean = legacyV070.uiClean as Record<string, unknown>;
    delete legacyUiClean.hideLeftNavBloat;
    delete legacyUiClean.defaultFollowingTab;
    delete legacyUiClean.hideRepostsInFollowing;

    // Simulate the exact SHA-256 that v0.7/v0.8 recorded before upgrade
    const preSyncPayload = extractSyncedPayload(
      legacyV070 as unknown as ReturnType<typeof createDefaultConfig>
    );
    const recordedV070Sha = await sha256Hex(canonicalJson(preSyncPayload));

    const migrated = validateConfig(legacyV070);
    expect(migrated.presetVersion).toBe(CURRENT_PRESET_VERSION);
    expect(migrated.presetVersion).toBe(8);
    expect(migrated.rules.replySpam.blockAiSlopReplies).toBe(true);
    expect(migrated.uiClean?.hideLeftNavBloat).toBe(false);
    expect(migrated.uiClean?.defaultFollowingTab).toBe(false);
    expect(migrated.uiClean?.hideRepostsInFollowing).toBe(false);

    const candidates = await computePreMigrationSyncedHashes(legacyV070, migrated);
    expect(candidates.has(recordedV070Sha)).toBe(true);

    // Also verify storage initialization upgrades presetVersion cleanly
    await setupEnv();
    await chrome.storage.local.set({ [STORAGE_KEYS.CONFIG]: legacyV070 });
    await initializeStorage();
    const afterInit = await readConfig();
    expect(afterInit.presetVersion).toBe(8);
    expect(afterInit.rules.replySpam.blockAiSlopReplies).toBe(true);

    // Verify new RulesPage & PreferencesPage controls render cleanly
    await reload();
    const rulesMounted = await renderMounted(<RulesPage />);
    await flushUi();
    expect(rulesMounted.container.textContent).toContain('AI-slop');

    const prefsMounted = await renderMounted(<PreferencesPage />);
    await flushUi();
    expect(prefsMounted.container.textContent).toContain('single-key shortcuts');
    expect(prefsMounted.container.textContent).toContain('Default Quick Peek video speed');
    expect(prefsMounted.container.textContent).toContain('Hide pure reposts in Following & Lists');
  });

  it('CR regression: blocks javascript: URLs in PostXRayPopover & DomController.ingest, guards non-twimg card images, and avoids hijacking manual For You when a pinned List tab was active', async () => {
    await setupEnv();

    // P0 #1: PostXRayPopover filters unsafe javascript: URLs in Community Notes
    const author = makeAuthor();
    const unsafeTweet = makeTweet({
      communityNote: {
        shortTitle: 'Readers added context',
        text: 'Check safe source only.',
        urls: [
          { label: 'Evil', url: 'javascript:alert(1)' },
          { label: 'Good', url: 'https://keepxclean.com/privacy/' },
        ],
      },
      linkCard: {
        url: 'https://keepxclean.com/',
        domain: 'keepxclean.com',
        title: 'KeepXClean',
        imageUrl: 'https://evil.example/tracker.png',
        cardType: 'summary_large_image',
      },
    });
    const pxReport = evaluateTweetXRay(unsafeTweet, { locale: 'en' });
    const pxMounted = await renderMounted(
      <PostXRayPopover
        request={{ tweet: unsafeTweet, author, report: pxReport }}
        onClose={vi.fn()}
        onToast={vi.fn()}
      />
    );
    await flushUi();
    const links = Array.from(pxMounted.container.querySelectorAll('a')).map((a) =>
      a.getAttribute('href')
    );
    expect(links).not.toContain('javascript:alert(1)');
    expect(links).toContain('https://keepxclean.com/privacy/');

    // P0 #1: QuickPeekLinkCard refuses non-twimg imageUrl
    const qpMounted = await renderMounted(
      <div className="kxc-root">
        <QuickPeekPopover
          request={{
            openSeq: 2,
            cursorX: 200,
            cursorY: 200,
            tweet: unsafeTweet,
            author,
            postXRay: pxReport,
            isSelf: false,
            isCollapsedBar: false,
          }}
          onOpenQuickTag={vi.fn()}
          onReplaySandbox={vi.fn()}
          onToast={vi.fn()}
          onClose={vi.fn()}
        />
      </div>
    );
    await flushUi();
    const cardImgs = Array.from(
      qpMounted.container.querySelectorAll('[data-kxc-qp-link-card="true"] img')
    );
    expect(cardImgs).toHaveLength(0);

    // P0 #1: DomController.ingest rejects untrusted MAIN-world tweet with javascript: CN URL
    const ctrl = new DomController();
    activeControllers.push(ctrl);
    const cfg = createDefaultConfig('standard');
    cfg.uiClean = {
      ...createDefaultUICleanConfig(),
      defaultFollowingTab: true,
    };
    ctrl.update(cfg, createDefaultCrowdSnapshot());
    const validTweet = makeTweet({
      tweetId: '1890000000000000777',
      communityNote: {
        shortTitle: 'Readers added context',
        text: 'Valid note.',
        urls: [{ label: 'Source', url: 'https://keepxclean.com/privacy/' }],
      },
      poll: {
        choices: [
          { label: 'Yes', count: 10, pct: 50 },
          { label: 'No', count: 10, pct: 50 },
        ],
        totalVotes: 20,
        isFinal: true,
      },
    });
    ctrl.ingest(
      {
        [unsafeTweet.tweetId]: { tweet: unsafeTweet },
        [validTweet.tweetId]: { tweet: validTweet },
      },
      {}
    );
    const internalTweets = (
      ctrl as unknown as { tweets: Map<string, ExtractedTweet> }
    ).tweets;
    expect(internalTweets.has(unsafeTweet.tweetId)).toBe(false);
    expect(internalTweets.has(validTweet.tweetId)).toBe(true);

    // P1 #7: If pinned List tab (index 2) is initially selected, later clicking For You must NOT hijack to Following
    window.history.replaceState({}, '', '/home');
    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <div role="tablist">
          <div role="tab" aria-selected="false" id="tab-fy">For you</div>
          <div role="tab" aria-selected="false" id="tab-fl">Following</div>
          <div role="tab" aria-selected="true" id="tab-list">Pinned List</div>
        </div>
      </main>
    `;
    let flClicks = 0;
    const fy = document.getElementById('tab-fy')!;
    const fl = document.getElementById('tab-fl')!;
    const listTab = document.getElementById('tab-list')!;
    fl.addEventListener('click', () => {
      flClicks += 1;
    });
    ctrl.scan();
    expect(flClicks).toBe(0);

    // User manually clicks For You later
    listTab.setAttribute('aria-selected', 'false');
    fy.setAttribute('aria-selected', 'true');
    ctrl.scan();
    expect(flClicks).toBe(0);
  });

  it('persists, syncs, resets, and renders the showSidebarNavEntry preference across all 10 locales without breaking default sync hashes', async () => {
    for (const [locale, msgs] of Object.entries(POST_XRAY_UI_LOCALES)) {
      expect(msgs.showSidebarNavTitle.trim().length, locale).toBeGreaterThan(0);
      expect(msgs.showSidebarNavDesc.trim().length, locale).toBeGreaterThan(0);
    }

    const def = createDefaultConfig('standard');
    expect(def.showSidebarNavEntry).toBeUndefined();

    // Default config omits showSidebarNavEntry in synced payload for zero-conflict hash compatibility
    const defaultPayload = extractSyncedPayload(def);
    expect('showSidebarNavEntry' in defaultPayload).toBe(false);

    // Disabling serializes explicit false and survives validation + sync round-trip
    const patchedOff = validateConfig(
      applyConfigCommand(def, {
        type: 'config.patch',
        patch: { showSidebarNavEntry: false },
      })
    );
    expect(patchedOff.showSidebarNavEntry).toBe(false);
    const offPayload = validateSyncedPayload(extractSyncedPayload(patchedOff));
    expect(offPayload.showSidebarNavEntry).toBe(false);

    const appliedOff = applySyncedPayloadToLocal(def, offPayload);
    expect(appliedOff.showSidebarNavEntry).toBe(false);

    // Re-enabling normalizes back to omitted default (same sync hash as default)
    const patchedOn = validateConfig(
      applyConfigCommand(patchedOff, {
        type: 'config.patch',
        patch: { showSidebarNavEntry: true },
      })
    );
    expect(patchedOn.showSidebarNavEntry).toBeUndefined();
    expect(await sha256Hex(canonicalJson(extractSyncedPayload(patchedOn)))).toBe(
      await sha256Hex(canonicalJson(defaultPayload))
    );

    const appliedOn = applySyncedPayloadToLocal(
      patchedOff,
      validateSyncedPayload(defaultPayload)
    );
    expect(appliedOn.showSidebarNavEntry).toBeUndefined();

    // config.reset restores showSidebarNavEntry back to default (omitted / enabled)
    const resetCfg = validateConfig(
      applyConfigCommand(patchedOff, {
        type: 'config.reset',
        expected: digest(patchedOff),
      })
    );
    expect(resetCfg.showSidebarNavEntry).toBeUndefined();

    // Invalid non-boolean values and rule pack injection are rejected
    expect(() =>
      validateConfig({
        ...structuredClone(def),
        showSidebarNavEntry: 'no',
      })
    ).toThrow();
    expect(() =>
      validateRulePack({
        format: RULE_PACK_FORMAT,
        id: 'test-pack',
        name: 'Test Pack',
        description: 'Test',
        version: '1.0.0',
        keywords: [],
        showSidebarNavEntry: false,
      })
    ).toThrow();

    // UI PreferencesPage switch toggles showSidebarNavEntry cleanly
    await setupEnv(def);
    await reload();
    const mounted = await renderMounted(<PreferencesPage />);
    await flushUi();
    const label = POST_XRAY_UI_LOCALES.en.showSidebarNavTitle;
    const toggle = mounted.container.querySelector<HTMLButtonElement>(
      `button[role="switch"][aria-label="${label}"]`
    );
    expect(toggle).toBeTruthy();
    expect(toggle!.getAttribute('aria-checked')).toBe('true');

    await clickEl(toggle);
    await flushUi();
    expect((await readConfig()).showSidebarNavEntry).toBe(false);
    expect(toggle!.getAttribute('aria-checked')).toBe('false');

    await clickEl(toggle);
    await flushUi();
    expect((await readConfig()).showSidebarNavEntry).toBeUndefined();
    expect(toggle!.getAttribute('aria-checked')).toBe('true');
  });
});

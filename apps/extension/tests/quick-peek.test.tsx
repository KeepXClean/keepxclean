import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  STORAGE_KEYS,
  type CrowdBlockSnapshot,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type QuickPeekThreadResult,
} from '@keepxclean/shared';
import {
  applySyncedPayloadToLocal,
  extractSyncedPayload,
} from '../src/background/cloud-sync';
import { applyConfigCommand } from '../src/background/config';
import {
  enqueue,
  pinTopSignalInStorage,
  readConfig,
  readState,
  upsertTopSignalsInStorage,
  writeConfig,
} from '../src/background/repository';
import { ContentApp } from '../src/content/ContentApp';
import { DomController } from '../src/content/dom-controller';
import { PreferencesPage } from '../src/features/preferences/PreferencesPage';
import { QuickControls } from '../src/features/quick-controls/QuickControls';
import { setActiveLocaleSetting } from '../src/i18n/core';
import {
  defaultCloudSyncMeta,
  defaultParseHealth,
  defaultStats,
  errorText,
  UI_KEYS,
  type Command,
} from '../src/services/model';
import { getState, reload } from '../src/state/store';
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
    dailyTweetRate: 0.4,
    followersCount: 2400,
    friendsCount: 280,
    followRatio: 0.12,
    mediaCount: 40,
    favouritesCount: 220,
    isBlueVerified: true,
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
    createdAtMs: Date.now() - 12 * 60_000,
    text,
    scene: 'timeline',
    isReply: false,
    hasMedia: false,
    urls: [],
    hashtagCount: 0,
    cashtagCount: 0,
    isPromoted: false,
    replyCount: 14,
    favoriteCount: 240,
    viewCount: 36_000,
    bookmarkCount: 110,
    author,
    ...overrides,
  };
}

function mountTweetCardDom(tweetId: string, handle: string, text: string) {
  const cell = document.createElement('div');
  cell.setAttribute('data-testid', 'cellInnerDiv');
  const article = document.createElement('article');
  article.setAttribute('data-testid', 'tweet');
  article.innerHTML = `
    <div data-testid="User-Name"><span>@${handle}</span></div>
    <a href="/${handle}/status/${tweetId}"><time datetime="2026-12-02T08:00:00Z">12m</time></a>
    <div data-testid="tweetText">${text}</div>
    <div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/TestImg01.jpg" alt="Diagram" /></div>
    <button data-testid="caret" type="button">...</button>
  `;
  cell.appendChild(article);
  document.body.appendChild(cell);
  return { cell, article };
}

async function setupHarness(configOverride?: Partial<FilterConfig>) {
  const cfg: FilterConfig = {
    ...createDefaultConfig('standard'),
    locale: 'en',
    onboardingDismissed: true,
    ...configOverride,
  };
  const snapshot: CrowdBlockSnapshot = createDefaultCrowdSnapshot();
  const env = mockChrome({
    [STORAGE_KEYS.CONFIG]: cfg,
    [STORAGE_KEYS.CROWD_SNAPSHOT]: snapshot,
    [STORAGE_KEYS.INTERCEPTION_LOGS]: [],
    [STORAGE_KEYS.HANDLE_HISTORY]: {},
    [STORAGE_KEYS.PROTECTED_ANCHORS]: {},
    [STORAGE_KEYS.TOP_SIGNALS]: [],
    [STORAGE_KEYS.ABOUT_ACCOUNTS]: {},
    [UI_KEYS.stats]: defaultStats(),
    [UI_KEYS.cloudSync]: defaultCloudSyncMeta(),
    [UI_KEYS.health]: defaultParseHealth(),
    [UI_KEYS.sync]: { status: 'idle', source: 'builtin' },
    [UI_KEYS.operations]: [],
    [UI_KEYS.imports]: [],
    [UI_KEYS.viewers]: {},
  });
  const dispatched: Command[] = [];
  env.api.runtime.sendMessage.mockImplementation(
    async (message: { type?: string; action?: Command }) => {
      if (message?.type !== 'KXC_COMMAND' || !message.action) {
        return { ok: false, error: 'Invalid command' };
      }
      dispatched.push(message.action);
      try {
        switch (message.action.type) {
          case 'state.get':
            return { ok: true, data: await readState() };
          case 'config.patch':
          case 'account.save':
          case 'domain.save': {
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
  return { env, dispatched, cfg, snapshot };
}

afterEach(async () => {
  while (mountedEntries.length) {
    const entry = mountedEntries.pop()!;
    await act(async () => {
      entry.root.unmount();
    });
    entry.container.remove();
  }
  while (activeControllers.length) {
    activeControllers.pop()!.dispose();
  }
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

describe('Right-Click Quick Peek UI, Pass-Through Boundaries & Sync Parity', () => {
  it('is ON by default with on_demand replies, preserves zero sync bloat on default, and syncs when toggled OFF or customized', async () => {
    const defaultCfg = createDefaultConfig('standard');
    expect(defaultCfg.quickPeek).toEqual({
      enabled: true,
      replyLoadMode: 'on_demand',
    });
    const defaultSynced = extractSyncedPayload(defaultCfg);
    expect('quickPeek' in defaultSynced).toBe(false);

    const disabledCfg: FilterConfig = {
      ...defaultCfg,
      quickPeek: {
        enabled: false,
        replyLoadMode: 'on_demand',
        dismissedIntroTip: true,
      },
    };
    const disabledSynced = extractSyncedPayload(disabledCfg);
    expect(disabledSynced.quickPeek).toEqual({
      enabled: false,
      replyLoadMode: 'on_demand',
    });

    const roundTrip = applySyncedPayloadToLocal(defaultCfg, disabledSynced);
    expect(roundTrip.quickPeek).toEqual({
      enabled: false,
      replyLoadMode: 'on_demand',
    });
    const resetRoundTrip = applySyncedPayloadToLocal(roundTrip, defaultSynced);
    expect(resetRoundTrip.quickPeek).toEqual({
      enabled: true,
      replyLoadMode: 'on_demand',
    });

    // Toggling OFF -> ON via QuickControls and PreferencesPage
    await setupHarness();
    const qcView = await renderMounted(<QuickControls />);
    const toggleWrap = qcView.container.querySelector(
      '[data-kxc-quick-peek-toggle="true"]'
    );
    expect(toggleWrap).not.toBeNull();
    const switchBtn = toggleWrap!.querySelector('button[role="switch"]');
    expect(switchBtn?.getAttribute('aria-checked')).toBe('true');
    await clickEl(switchBtn);
    await flushUi();
    expect((await readConfig()).quickPeek?.enabled).toBe(false);
    await clickEl(switchBtn);
    await flushUi();
    expect((await readConfig()).quickPeek?.enabled).toBe(true);

    const prefView = await renderMounted(<PreferencesPage />);
    const prefPanel = prefView.container.querySelector(
      '[data-kxc-quick-peek-panel="true"]'
    );
    expect(prefPanel).not.toBeNull();
  });

  it('respects opt-in OFF, Shift+Right-click, text selection, and inputs while opening on post/photo when ON', async () => {
    // 1. When default OFF -> does NOT preventDefault on right-click
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: false, replyLoadMode: 'on_demand' },
    });
    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('12345', 'rust_hacker');
    const tweet = makeTweet(
      '189001',
      author,
      'Full NoteTweet body with deep systems insight https://t.co/img1',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/TestImg01.jpg?name=large',
            origUrl: 'https://pbs.twimg.com/media/TestImg01.jpg?name=orig',
            alt: 'Architecture diagram',
          },
        ],
        urls: ['https://github.com/KeepXClean/keepxclean'],
      }
    );

    const { article } = mountTweetCardDom('189001', 'rust_hacker', 'Short…');
    const initCfg = await readConfig();
    await act(async () => {
      controller.update(initCfg, snapshot);
      controller.ingest(
        { '189001': { tweet } },
        { rust_hacker: { author } }
      );
    });

    const queryDetailMock = vi.fn(
      async (): Promise<QuickPeekThreadResult> => ({
        focalTweetId: '189001',
        selfThread: [
          makeTweet(
            '189002',
            {
              ...author,
              avatarUrl:
                'https://pbs.twimg.com/profile_images/100/author_normal.jpg',
            },
            '2/ Follow-up benchmark results'
          ),
        ],
        cleanReplies: [
          makeTweet(
            '189003',
            makeAuthor('77777', 'reader_one', {
              avatarUrl:
                'https://pbs.twimg.com/profile_images/200/reader_normal.jpg',
            }),
            'Super clean architecture!'
          ),
        ],
        hiddenReplies: [
          {
            tweet: makeTweet(
              '189004',
              makeAuthor('88888', 'spam_bot'),
              'Check my bio!!'
            ),
            reasonText: 'Sniper bot reply (< 5s)',
            ruleId: 'reply_spam',
          },
        ],
        totalHiddenCount: 1,
        fetchedAt: Date.now(),
      })
    );

    const appView = await renderMounted(
      <ContentApp
        controller={controller}
        onQueryTweetDetail={queryDetailMock}
      />
    );

    const offEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      clientY: 180,
    });
    const photoEl = article.querySelector('[data-testid="tweetPhoto"] img')!;
    await act(async () => {
      photoEl.dispatchEvent(offEvent);
    });
    expect(offEvent.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // 2. Turn Quick Peek ON
    const enabledConfig: FilterConfig = {
      ...(await readConfig()),
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    };
    await writeConfig(enabledConfig);
    await act(async () => {
      controller.update(enabledConfig, snapshot);
      await reload();
    });

    // 2a. Shift + Right-click MUST pass through to native menu
    const shiftEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
      clientX: 200,
      clientY: 180,
    });
    await act(async () => {
      photoEl.dispatchEvent(shiftEvent);
    });
    expect(shiftEvent.defaultPrevented).toBe(false);

    // 2b. Non-empty text selection MUST pass through to native menu
    const textNode = article.querySelector('[data-testid="tweetText"]')!;
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    const selectionEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      clientY: 180,
    });
    await act(async () => {
      textNode.dispatchEvent(selectionEvent);
    });
    expect(selectionEvent.defaultPrevented).toBe(false);
    sel.removeAllRanges();

    // 2c. Input / textarea inside article MUST pass through to native menu
    const inlineInput = document.createElement('textarea');
    article.appendChild(inlineInput);
    const inputEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      inlineInput.dispatchEvent(inputEvent);
    });
    expect(inputEvent.defaultPrevented).toBe(false);

    // 2d. Post detail page (/status/<id>) MUST pass through to native menu
    window.history.replaceState({}, '', '/rust_hacker/status/189001');
    try {
      const detailPageEvent = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 240,
        clientY: 160,
      });
      await act(async () => {
        photoEl.dispatchEvent(detailPageEvent);
      });
      expect(detailPageEvent.defaultPrevented).toBe(false);
    } finally {
      window.history.replaceState({}, '', '/home');
    }

    // 3. Normal right-click on post (even directly on photo!) opens Quick Peek at 1.5x dimensions
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 1100,
      configurable: true,
    });
    const openEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 240,
      clientY: 160,
    });
    await act(async () => {
      photoEl.dispatchEvent(openEvent);
    });
    await flushUi();
    expect(openEvent.defaultPrevented).toBe(true);

    const peekWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    );
    expect(peekWin).not.toBeNull();
    expect(peekWin!.style.width).toBe('756px');
    expect(peekWin!.style.height).toBe('920px');
    expect(peekWin!.textContent).toContain(
      'Full NoteTweet body with deep systems insight'
    );
    expect(peekWin!.textContent).toContain('ALT · Architecture diagram');
    expect(queryDetailMock).not.toHaveBeenCalled();

    // 3b. More actions menu opens secondary items cleanly without cluttering top toolbar
    const moreBtn = peekWin!.querySelector(
      '[data-kxc-qp-action="more-menu"]'
    );
    expect(moreBtn).not.toBeNull();
    await clickEl(moreBtn);
    expect(
      peekWin!.querySelector('[data-kxc-qp-action="mute-24h"]')
    ).not.toBeNull();
    expect(
      peekWin!.querySelector('[data-kxc-qp-action="open-dest"]')
    ).not.toBeNull();
    await clickEl(moreBtn);

    // 3c. Wheel events inside window and on backdrop are contained (no scroll pass-through)
    const backdrop = appView.container.querySelector<HTMLElement>(
      '[data-kxc-qp-backdrop="true"]'
    );
    expect(backdrop).not.toBeNull();
    const wheelOnBackdrop = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
    });
    await act(async () => {
      backdrop!.dispatchEvent(wheelOnBackdrop);
    });
    expect(wheelOnBackdrop.defaultPrevented).toBe(true);

    const wheelOnWin = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -80,
    });
    await act(async () => {
      peekWin!.dispatchEvent(wheelOnWin);
    });
    expect(wheelOnWin.defaultPrevented).toBe(true);

    // 4. Click "Load thread & purified replies" -> renders Self-Thread, Clean Replies + User Avatars & expandable spam summary
    const loadBtn = peekWin!.querySelector(
      '[data-kxc-qp-action="load-thread"]'
    );
    expect(loadBtn).not.toBeNull();
    await clickEl(loadBtn);
    await flushUi();

    expect(queryDetailMock).toHaveBeenCalledWith(
      '189001',
      'manual',
      'rust_hacker'
    );
    expect(peekWin!.textContent).toContain('2/ Follow-up benchmark results');
    expect(peekWin!.textContent).toContain('Super clean architecture!');
    expect(peekWin!.textContent).not.toContain('Check my bio!!');

    const replyAvatars = Array.from(
      peekWin!.querySelectorAll<HTMLImageElement>(
        '.kxc-qp-thread-item img.kxc-qp-avatar'
      )
    ).map((img) => img.src);
    expect(replyAvatars).toContain(
      'https://pbs.twimg.com/profile_images/100/author_bigger.jpg'
    );
    expect(replyAvatars).toContain(
      'https://pbs.twimg.com/profile_images/200/reader_bigger.jpg'
    );

    const spamToggle = peekWin!.querySelector('.kxc-qp-spam-toggle');
    expect(spamToggle).not.toBeNull();
    await clickEl(spamToggle);
    expect(peekWin!.textContent).toContain('Check my bio!!');

    // 5. Left-clicking outside (on backdrop) dismisses Quick Peek WITHOUT clicking through to X
    const underlyingClickSpy = vi.fn();
    article.addEventListener('click', underlyingClickSpy);
    const outsideClick = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      backdrop!.dispatchEvent(outsideClick);
    });
    expect(outsideClick.defaultPrevented).toBe(true);
    expect(underlyingClickSpy).not.toHaveBeenCalled();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
  });

  it('opens diagnostic recovery banner when right-clicking a filtered CollapseBar', async () => {
    const baseCfg = createDefaultConfig('standard');
    const { snapshot } = await setupHarness({
      ...baseCfg,
      interceptionMode: 'collapse',
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
      rules: {
        ...baseCfg.rules,
        keywords: {
          enabled: true,
          items: [
            {
              id: 'kw-airdrop',
              pattern: 'free airdrop',
              isRegex: false,
              scopes: ['text'],
              enabled: true,
            },
          ],
        },
      },
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('55501', 'promo_acc');
    const blockedTweet = makeTweet(
      '199001',
      author,
      'Claim your free airdrop right now!'
    );

    mountTweetCardDom('199001', 'promo_acc', blockedTweet.text);
    const collapseCfg = await readConfig();
    await act(async () => {
      controller.update(collapseCfg, snapshot);
      controller.ingest(
        { '199001': { tweet: blockedTweet } },
        { promo_acc: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);
    await flushUi();

    const collapseHost = document.querySelector(
      'kxc-inline[data-kxc-kind="collapse"]'
    );
    expect(collapseHost).not.toBeNull();

    const ctxEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      composed: true,
      cancelable: true,
      clientX: 160,
      clientY: 160,
    });
    await act(async () => {
      collapseHost!.dispatchEvent(ctxEvent);
    });
    await flushUi();

    expect(ctxEvent.defaultPrevented).toBe(true);
    const banner = appView.container.querySelector(
      '[data-kxc-qp-intercept="true"]'
    );
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain('Allowlist');
    expect(banner!.textContent).toContain('Sandbox');
  });

  it('auto-plays Quick Peek video while pausing external X timeline video and resuming on close', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const playedEls: HTMLVideoElement[] = [];
    const pausedEls: HTMLVideoElement[] = [];
    const origPlay = HTMLMediaElement.prototype.play;
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = vi.fn(function (this: HTMLVideoElement) {
      Object.defineProperty(this, 'paused', {
        value: false,
        configurable: true,
      });
      playedEls.push(this);
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLVideoElement) {
      Object.defineProperty(this, 'paused', {
        value: true,
        configurable: true,
      });
      pausedEls.push(this);
    });

    try {
      const controller = new DomController('', () => true);
      activeControllers.push(controller);
      const author = makeAuthor('31415', 'video_creator');
      const videoTweet = makeTweet('205001', author, 'Demo clip!', {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/205001/pu/img/poster.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/205001/pu/vid/1280x720/demo.mp4',
          },
        ],
      });

      const { article } = mountTweetCardDom(
        '205001',
        'video_creator',
        'Demo clip!'
      );
      const externalVideo = document.createElement('video');
      externalVideo.src = 'blob:https://x.com/external-mse-stream';
      externalVideo.currentTime = 14.2;
      Object.defineProperty(externalVideo, 'paused', {
        value: false,
        configurable: true,
      });
      article.appendChild(externalVideo);

      const cfg = await readConfig();
      await act(async () => {
        controller.update(cfg, snapshot);
        controller.ingest(
          { '205001': { tweet: videoTweet } },
          { video_creator: { author } }
        );
      });

      const appView = await renderMounted(
        <ContentApp controller={controller} />
      );

      // Right-click opens Quick Peek -> pauses externalVideo (fallback mode) and continues from 14.2s
      const openEv = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 220,
        clientY: 200,
      });
      await act(async () => {
        article.dispatchEvent(openEv);
      });
      await flushUi();

      const internalVideo = appView.container.querySelector<HTMLVideoElement>(
        '[data-kxc-quick-peek="true"] video.kxc-qp-video'
      );
      expect(internalVideo).not.toBeNull();
      expect(internalVideo!.autoplay).toBe(true);
      expect(internalVideo!.currentTime).toBeCloseTo(14.2, 2);
      expect(playedEls).toContain(internalVideo!);
      expect(pausedEls).toContain(externalVideo);
      expect(externalVideo.paused).toBe(true);

      // Even if X's IntersectionObserver tries to re-play externalVideo while Quick Peek is open, it stays paused
      await act(async () => {
        void externalVideo.play();
      });
      expect(externalVideo.paused).toBe(true);

      // Advance playback inside Quick Peek -> closing reverse-syncs timestamp back to externalVideo!
      await act(async () => {
        internalVideo!.currentTime = 27.6;
        internalVideo!.dispatchEvent(new Event('timeupdate'));
      });

      const backdrop = appView.container.querySelector(
        '[data-kxc-qp-backdrop="true"]'
      )!;
      await clickEl(backdrop);
      await flushUi();
      expect(externalVideo.currentTime).toBeCloseTo(27.6, 2);
      expect(externalVideo.paused).toBe(false);
    } finally {
      HTMLMediaElement.prototype.play = origPlay;
      HTMLMediaElement.prototype.pause = origPause;
    }
  });

  it('bridges already-buffered X timeline MSE video via captureStream() with zero reload while pausing other timeline videos', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const origPlay = HTMLMediaElement.prototype.play;
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = vi.fn(function (this: HTMLVideoElement) {
      Object.defineProperty(this, 'paused', {
        value: false,
        configurable: true,
      });
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLVideoElement) {
      Object.defineProperty(this, 'paused', {
        value: true,
        configurable: true,
      });
      this.dispatchEvent(new Event('pause'));
    });

    try {
      const controller = new DomController('', () => true);
      activeControllers.push(controller);
      const author = makeAuthor('51500', 'mse_streamer');
      const liveVideoTweet = makeTweet('508001', author, 'Seamless MSE clip', {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/508001/pu/img/poster.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/508001/pu/vid/1920x1080/hd.mp4',
          },
        ],
      });

      const { article } = mountTweetCardDom(
        '508001',
        'mse_streamer',
        'Seamless MSE clip'
      );

      const mockTrack = Object.assign(new EventTarget(), {
        kind: 'video',
        readyState: 'live',
      });
      const fakeMediaStream = {
        getVideoTracks: () => [mockTrack],
      } as unknown as MediaStream;

      const sourceVideo = document.createElement('video');
      sourceVideo.src = 'blob:https://x.com/mse-buffer-live';
      sourceVideo.muted = true;
      sourceVideo.currentTime = 18.4;
      Object.defineProperty(sourceVideo, 'paused', {
        value: false,
        configurable: true,
      });
      Object.defineProperty(sourceVideo, 'readyState', {
        value: 4,
        configurable: true,
      });
      Object.defineProperty(sourceVideo, 'videoWidth', {
        value: 1280,
        configurable: true,
      });
      Object.defineProperty(sourceVideo, 'videoHeight', {
        value: 720,
        configurable: true,
      });
      Object.defineProperty(sourceVideo, 'duration', {
        value: 64,
        configurable: true,
      });
      const captureSpy = vi.fn(() => fakeMediaStream);
      (
        sourceVideo as HTMLVideoElement & { captureStream?: () => MediaStream }
      ).captureStream = captureSpy;
      article.appendChild(sourceVideo);

      // Another unrelated video playing elsewhere on X's timeline
      const otherCardVideo = document.createElement('video');
      otherCardVideo.src = 'blob:https://x.com/other-card-stream';
      Object.defineProperty(otherCardVideo, 'paused', {
        value: false,
        configurable: true,
      });
      document.body.appendChild(otherCardVideo);

      await act(async () => {
        controller.update(await readConfig(), snapshot);
        controller.ingest(
          { '508001': { tweet: liveVideoTweet } },
          { mse_streamer: { author } }
        );
      });

      const appView = await renderMounted(
        <ContentApp controller={controller} />
      );

      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 240,
            clientY: 220,
          })
        );
      });
      await flushUi();

      expect(captureSpy).toHaveBeenCalledTimes(1);
      const bridgeWrap = appView.container.querySelector(
        '[data-kxc-qp-video-bridge="true"]'
      );
      expect(bridgeWrap).not.toBeNull();

      const mirrorVideo = bridgeWrap!.querySelector<HTMLVideoElement>(
        'video.kxc-qp-video'
      )!;
      expect(mirrorVideo.srcObject).toBe(fakeMediaStream);
      expect(mirrorVideo.getAttribute('src')).toBeNull();
      // Bridged sourceVideo stays actively playing at 18.4s while unrelated external video is paused!
      expect(sourceVideo.paused).toBe(false);
      expect(sourceVideo.currentTime).toBeCloseTo(18.4, 2);
      expect(otherCardVideo.paused).toBe(true);

      // Unmuting inside Quick Peek unmutes sourceVideo directly (zero lip-sync drift)
      const muteBtn = bridgeWrap!.querySelector(
        '[data-kxc-qp-bridge-action="mute"]'
      );
      await clickEl(muteBtn);
      expect(sourceVideo.muted).toBe(false);

      // Advance sourceVideo to 33.8s and close Quick Peek -> sourceVideo continues seamlessly on timeline & re-mutes politely!
      await act(async () => {
        sourceVideo.currentTime = 33.8;
        sourceVideo.dispatchEvent(new Event('timeupdate'));
      });
      const backdrop = appView.container.querySelector(
        '[data-kxc-qp-backdrop="true"]'
      )!;
      await clickEl(backdrop);
      await flushUi();

      expect(sourceVideo.paused).toBe(false);
      expect(sourceVideo.currentTime).toBeCloseTo(33.8, 2);
      expect(sourceVideo.muted).toBe(true);
      expect(otherCardVideo.paused).toBe(false);
    } finally {
      HTMLMediaElement.prototype.play = origPlay;
      HTMLMediaElement.prototype.pause = origPause;
    }
  });

  it('defaults to Scheme 1 (right-click inside to close with Shift/selection pass-through) and supports configurable Space, Double-click & Mouse-leave schemes', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('42001', 'ergo_author');
    const tweet = makeTweet('301001', author, 'Ergonomic close gesture test copy');
    const { article } = mountTweetCardDom('301001', 'ergo_author', tweet.text);

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '301001': { tweet } },
        { ergo_author: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);
    const prefView = await renderMounted(<PreferencesPage />);

    // PreferencesPage shows Scheme 1 active by default and others off
    const rcChip = prefView.container.querySelector(
      '[data-kxc-qp-close-chip="closeOnRightClick"]'
    );
    const spaceChip = prefView.container.querySelector(
      '[data-kxc-qp-close-chip="closeOnSpace"]'
    );
    const midDblChip = prefView.container.querySelector(
      '[data-kxc-qp-close-chip="closeOnMidOrDblClick"]'
    );
    expect(rcChip?.getAttribute('aria-pressed')).toBe('true');
    expect(spaceChip?.getAttribute('aria-pressed')).toBe('false');
    expect(midDblChip?.getAttribute('aria-pressed')).toBe('false');

    const openQuickPeek = async () => {
      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 300,
            clientY: 260,
          })
        );
      });
      await flushUi();
      return appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
    };

    // 1. Scheme 1 (Default ON): Shift + Right-click inside window passes through; normal Right-click inside closes!
    let win = await openQuickPeek();
    expect(win).not.toBeNull();

    const shiftInside = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
    });
    await act(async () => {
      win.dispatchEvent(shiftInside);
    });
    expect(shiftInside.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    // Selecting text inside Shadow DOM (where Blink reports window.getSelection().isCollapsed === true
    // while toString() / ShadowRoot.getSelection() is non-empty) MUST also pass through to native Copy menu!
    const winSel = window.getSelection()!;
    const origToString = winSel.toString.bind(winSel);
    const origCollapsedDesc = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(winSel),
      'isCollapsed'
    );
    Object.defineProperty(winSel, 'isCollapsed', {
      get: () => true,
      configurable: true,
    });
    winSel.toString = () => 'Ergonomic close';
    try {
      const selectedRightInside = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        win.dispatchEvent(selectedRightInside);
      });
      expect(selectedRightInside.defaultPrevented).toBe(false);
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).not.toBeNull();
    } finally {
      winSel.toString = origToString;
      if (origCollapsedDesc) {
        delete (winSel as { isCollapsed?: unknown }).isCollapsed;
      }
    }

    const normalRightInside = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      win.dispatchEvent(normalRightInside);
    });
    expect(normalRightInside.defaultPrevented).toBe(true);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // 2. Enable Spacebar & Mid/Double-click via PreferencesPage chips
    await clickEl(spaceChip);
    await clickEl(midDblChip);
    await flushUi();
    const updatedCfg = await readConfig();
    expect(updatedCfg.quickPeek?.closeOnSpace).toBe(true);
    expect(updatedCfg.quickPeek?.closeOnMidOrDblClick).toBe(true);

    const synced = extractSyncedPayload(updatedCfg);
    expect(synced.quickPeek?.closeOnSpace).toBe(true);
    expect(synced.quickPeek?.closeOnMidOrDblClick).toBe(true);

    // Spacebar closes Quick Peek and prevents page scroll
    win = await openQuickPeek();
    const spaceEv = new KeyboardEvent('keydown', {
      key: ' ',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(spaceEv);
    });
    expect(spaceEv.defaultPrevented).toBe(true);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // Double-click on non-button area inside Quick Peek closes it
    win = await openQuickPeek();
    const bodyText = win.querySelector('[data-kxc-qp-text="true"]')!;
    const dblEv = new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      bodyText.dispatchEvent(dblEv);
    });
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
  });

  it('auto-loads full upstream conversation context (Root -> Parent -> Viewing -> Replies) on /notifications even when replyLoadMode is on_demand', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    window.history.replaceState({}, '', '/notifications');
    try {
      const controller = new DomController('', () => true);
      activeControllers.push(controller);
      await act(async () => {
        controller.update(await readConfig(), snapshot);
      });

      // Mount a notification article (<article data-testid="notification">) with a /i/status/<id> post link
      const cell = document.createElement('div');
      cell.setAttribute('data-testid', 'cellInnerDiv');
      const notifArticle = document.createElement('article');
      notifArticle.setAttribute('data-testid', 'notification');
      notifArticle.innerHTML = `
        <div><span>peer_engineer replied to your post</span></div>
        <a href="/i/status/409003">View</a>
        <div data-testid="tweetText">Short notification snippet…</div>
      `;
      cell.appendChild(notifArticle);
      document.body.appendChild(cell);

      const rootAuthor = makeAuthor('81001', 'root_founder', {
        avatarUrl: 'https://pbs.twimg.com/profile_images/81/root_normal.jpg',
      });
      const viewerAuthor = makeAuthor('82002', 'lin_dev', {
        avatarUrl: 'https://pbs.twimg.com/profile_images/82/lin_normal.jpg',
      });
      const peerAuthor = makeAuthor('83003', 'peer_engineer', {
        avatarUrl: 'https://pbs.twimg.com/profile_images/83/peer_normal.jpg',
      });

      const rootTweet = makeTweet(
        '409001',
        rootAuthor,
        'Original root topic: Designing zero-jump modals on X'
      );
      const parentReply = makeTweet(
        '409002',
        viewerAuthor,
        'Fixed 85vh height keeps spatial eye anchor steady.',
        { isReply: true, inReplyToTweetId: '409001' }
      );
      const focalReply = makeTweet(
        '409003',
        peerAuthor,
        '100% — and pulling upstream context on Notifications makes replies effortless to follow!',
        { isReply: true, inReplyToTweetId: '409002' }
      );
      const downstreamReply = makeTweet(
        '409004',
        viewerAuthor,
        'Glad you like it!',
        { isReply: true, inReplyToTweetId: '409003' }
      );

      const queryDetailMock = vi.fn(
        async (): Promise<QuickPeekThreadResult> => ({
          focalTweetId: '409003',
          focalTweet: focalReply,
          parentTweet: parentReply,
          ancestorChain: [rootTweet, parentReply],
          selfThread: [],
          cleanReplies: [downstreamReply],
          hiddenReplies: [],
          totalHiddenCount: 0,
          fetchedAt: Date.now(),
        })
      );

      const appView = await renderMounted(
        <ContentApp
          controller={controller}
          onQueryTweetDetail={queryDetailMock}
        />
      );

      const ctxEv = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 280,
        clientY: 220,
      });
      await act(async () => {
        notifArticle.dispatchEvent(ctxEv);
      });
      expect(ctxEv.defaultPrevented).toBe(true);

      // Wait past the 80ms notification auto-context timer
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
      });
      await flushUi();

      expect(queryDetailMock).toHaveBeenCalledWith('409003', 'auto', undefined);

      const peekWin = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      );
      expect(peekWin).not.toBeNull();

      const ancestorsBox = peekWin!.querySelector<HTMLElement>(
        '[data-kxc-qp-ancestors="true"]'
      );
      expect(ancestorsBox).not.toBeNull();
      expect(ancestorsBox!.textContent).toContain('Original Post');
      expect(ancestorsBox!.textContent).toContain(
        'Original root topic: Designing zero-jump modals on X'
      );
      expect(ancestorsBox!.textContent).toContain(
        'Fixed 85vh height keeps spatial eye anchor steady.'
      );

      // Focal notification reply is hydrated and highlighted with "Viewing"
      const focalBox = peekWin!.querySelector<HTMLElement>('.kxc-qp-focal-focus');
      expect(focalBox).not.toBeNull();
      expect(focalBox!.textContent).toContain('Viewing');
      expect(focalBox!.textContent).toContain(
        'pulling upstream context on Notifications makes replies effortless to follow!'
      );
      expect(peekWin!.textContent).toContain('@peer_engineer');
      expect(peekWin!.textContent).toContain('Glad you like it!');
    } finally {
      window.history.replaceState({}, '', '/home');
    }
  });

  it('reuses already-decoded timeline DOM photo URLs at 0ms and expands all multi-image items vertically without carousel hiding', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('91900', 'design_critic');
    const multiPhotoTweet = makeTweet(
      '601001',
      author,
      '3-page full screenshot comparison',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/GridImgA.jpg?name=large',
            origUrl: 'https://pbs.twimg.com/media/GridImgA.jpg?name=orig',
            width: 1440,
            height: 2880,
            alt: 'Page 1 long screenshot',
          },
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/GridImgB.jpg?name=large',
            origUrl: 'https://pbs.twimg.com/media/GridImgB.jpg?name=orig',
            width: 1440,
            height: 2200,
            alt: 'Page 2 metrics',
          },
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/GridImgC.jpg?name=large',
            origUrl: 'https://pbs.twimg.com/media/GridImgC.jpg?name=orig',
            width: 1440,
            height: 1800,
          },
        ],
      }
    );

    const cell = document.createElement('div');
    cell.setAttribute('data-testid', 'cellInnerDiv');
    const article = document.createElement('article');
    article.setAttribute('data-testid', 'tweet');
    // Note `<a role="link" href=".../photo/1">` matching real X DOM structure!
    article.innerHTML = `
      <div data-testid="User-Name"><span>@design_critic</span></div>
      <a href="/design_critic/status/601001"><time datetime="2026-12-03T06:00:00Z">5m</time></a>
      <div data-testid="tweetText">3-page full screenshot comparison</div>
      <a role="link" href="/design_critic/status/601001/photo/1">
        <div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/GridImgA?format=jpg&name=360x360" /></div>
      </a>
      <a role="link" href="/design_critic/status/601001/photo/2">
        <div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/GridImgB?format=jpg&name=360x360" /></div>
      </a>
      <a role="link" href="/design_critic/status/601001/photo/3">
        <div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/GridImgC?format=jpg&name=360x360" /></div>
      </a>
    `;
    cell.appendChild(article);
    document.body.appendChild(cell);

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '601001': { tweet: multiPhotoTweet } },
        { design_critic: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);

    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 300,
          clientY: 240,
        })
      );
    });
    await flushUi();

    const peekWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    );
    expect(peekWin).not.toBeNull();

    // All 3 photos are expanded simultaneously in vertical flow (no carousel arrows hiding #2 and #3)
    const renderedPhotos = Array.from(
      peekWin!.querySelectorAll<HTMLImageElement>(
        '[data-kxc-qp-media-kind="photo"] img.kxc-qp-photo'
      )
    );
    expect(renderedPhotos).toHaveLength(3);
    expect(renderedPhotos.map((img) => img.src)).toEqual([
      'https://pbs.twimg.com/media/GridImgA?format=jpg&name=360x360',
      'https://pbs.twimg.com/media/GridImgB?format=jpg&name=360x360',
      'https://pbs.twimg.com/media/GridImgC?format=jpg&name=360x360',
    ]);
    for (const img of renderedPhotos) {
      expect(img.getAttribute('data-kxc-qp-reused')).toBe('true');
      expect(img.getAttribute('loading')).toBe('eager');
    }
    expect(peekWin!.textContent).toContain('1 / 3');
    expect(peekWin!.textContent).toContain('2 / 3');
    expect(peekWin!.textContent).toContain('3 / 3');
    expect(peekWin!.textContent).toContain('ALT · Page 1 long screenshot');
    expect(peekWin!.textContent).toContain('ALT · Page 2 metrics');

    // Clicking Photo #1 (1440x2880 -> aspect 2.0; let's test clicking Photo #1 & switching) opens in-place Lightbox!
    const photoLinks = peekWin!.querySelectorAll<HTMLAnchorElement>(
      '.kxc-qp-photo-link'
    );
    await clickEl(photoLinks[1]);
    await flushUi();

    const lb = appView.container.querySelector<HTMLElement>(
      '[data-kxc-qp-lightbox="true"]'
    );
    expect(lb).not.toBeNull();
    const lbImg = lb!.querySelector<HTMLImageElement>(
      '[data-kxc-qp-lb-img="true"]'
    )!;
    expect(lbImg.src).toBe(
      'https://pbs.twimg.com/media/GridImgB?format=jpg&name=360x360'
    );
    expect(
      lb!.querySelectorAll('[data-kxc-qp-lb-thumb]').length
    ).toBe(3);

    // ArrowRight switches to Photo #3; ArrowLeft x2 switches to Photo #1
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
    });
    expect(
      lb!.querySelector<HTMLImageElement>('[data-kxc-qp-lb-img="true"]')!.src
    ).toBe('https://pbs.twimg.com/media/GridImgC?format=jpg&name=360x360');

    // Wheel zooms in (> 1) and Rotate 90° rotates
    const lbStage = lb!.querySelector('[data-kxc-qp-lb-stage="true"]')!;
    await act(async () => {
      lbStage.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -180,
          clientX: 400,
          clientY: 300,
        })
      );
    });
    expect(
      Number(
        lb!
          .querySelector('[data-kxc-qp-lb-img="true"]')!
          .getAttribute('data-scale')
      )
    ).toBeGreaterThan(1.1);

    await clickEl(lb!.querySelector('[data-kxc-qp-lb-action="rotate"]'));
    expect(
      lb!
        .querySelector('[data-kxc-qp-lb-img="true"]')!
        .getAttribute('data-rotation')
    ).toBe('90');

    // First Escape closes ONLY the Lightbox while keeping Quick Peek open!
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(
      appView.container.querySelector('[data-kxc-qp-lightbox="true"]')
    ).toBeNull();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    // Second Escape closes Quick Peek itself
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
  });

  it('expands video into in-place Cinema View without remounting <video> and exits back to Quick Peek on Escape', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const origPlay = HTMLMediaElement.prototype.play;
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    HTMLMediaElement.prototype.pause = vi.fn();

    try {
      const controller = new DomController('', () => true);
      activeControllers.push(controller);
      const author = makeAuthor('99200', 'cinema_author');
      const videoTweet = makeTweet('701001', author, 'Cinema expand test', {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/701001/pu/img/poster.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/701001/pu/vid/1280x720/cinema.mp4',
          },
        ],
      });

      const { article } = mountTweetCardDom(
        '701001',
        'cinema_author',
        'Cinema expand test'
      );
      await act(async () => {
        controller.update(await readConfig(), snapshot);
        controller.ingest(
          { '701001': { tweet: videoTweet } },
          { cinema_author: { author } }
        );
      });

      const appView = await renderMounted(
        <ContentApp controller={controller} />
      );

      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 250,
            clientY: 220,
          })
        );
      });
      await flushUi();

      const videoBefore = appView.container.querySelector<HTMLVideoElement>(
        '[data-kxc-quick-peek="true"] video.kxc-qp-video'
      )!;
      expect(videoBefore).not.toBeNull();

      const cinemaBtn = appView.container.querySelector(
        '[data-kxc-qp-video-cinema-btn="true"]'
      );
      await clickEl(cinemaBtn);
      await flushUi();

      const cinemaWrap = appView.container.querySelector(
        '.kxc-qp-video-wrap.cinema[data-kxc-qp-cinema="true"]'
      );
      expect(cinemaWrap).not.toBeNull();
      // Exact same <video> DOM node stays mounted (zero reload!)
      expect(cinemaWrap!.querySelector('video.kxc-qp-video')).toBe(videoBefore);

      // Escape exits Cinema View first, keeping Quick Peek open
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
      });
      await flushUi();
      expect(
        appView.container.querySelector(
          '.kxc-qp-video-wrap.cinema[data-kxc-qp-cinema="true"]'
        )
      ).toBeNull();
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).not.toBeNull();
    } finally {
      HTMLMediaElement.prototype.play = origPlay;
      HTMLMediaElement.prototype.pause = origPause;
    }
  });

  it('layers QuickTagPopover Escape above Quick Peek, contains ArrowDown scroll, renders rich entities, copies self-thread, and navigates quoted posts with Back history', async () => {
    const { dispatched, snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'auto' },
    });

    const clipboardSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: clipboardSpy },
      configurable: true,
    });

    const controller = new DomController('', () => true);
      activeControllers.push(controller);
      const author = makeAuthor('81001', 'alice_dev', { name: 'Alice Dev' });
      const quotedAuthor = makeAuthor('81002', 'bob_core', { name: 'Bob Core' });
      const quotedTweet = makeTweet(
        '820001',
        quotedAuthor,
        'Deep dive into WebCodecs architecture'
      );
      const mainTweet = makeTweet(
        '820002',
        author,
        'Read https://t.co/abc123xyz cc @bob_core #WebDev $TSLA',
        {
          urls: ['https://keepxclean.com/docs/quick-peek'],
          urlMap: {
            'https://t.co/abc123xyz': 'https://keepxclean.com/docs/quick-peek',
          },
          quotedTweetId: '820001',
          quotedAuthor,
          quotedText: quotedTweet.text,
        }
      );
      const selfReply = makeTweet(
        '820003',
        author,
        '2/ Benchmarks show 0ms frame reuse across timeline cards.',
        {
          isReply: true,
          inReplyToTweetId: '820002',
        }
      );

      const queryDetailMock = vi.fn(
        async (tid: string): Promise<QuickPeekThreadResult> => {
          if (tid === '820002') {
            return {
              focalTweetId: '820002',
              focalTweet: mainTweet,
              ancestorChain: [],
              selfThread: [selfReply],
              cleanReplies: [],
              hiddenReplies: [],
              totalHiddenCount: 0,
              fetchedAt: Date.now(),
            };
          }
          return {
            focalTweetId: '820001',
            focalTweet: quotedTweet,
            ancestorChain: [],
            selfThread: [],
            cleanReplies: [],
            hiddenReplies: [],
            totalHiddenCount: 0,
            fetchedAt: Date.now(),
          };
        }
      );

      const { article } = mountTweetCardDom(
        '820002',
        'alice_dev',
        mainTweet.text
      );
      await act(async () => {
        controller.update(await readConfig(), snapshot);
        controller.ingest(
          {
            '820001': { tweet: quotedTweet },
            '820002': { tweet: mainTweet },
          },
          {
            alice_dev: { author },
            bob_core: { author: quotedAuthor },
          }
        );
      });

      const appView = await renderMounted(
        <ContentApp
          controller={controller}
          onQueryTweetDetail={queryDetailMock}
        />
      );

      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 240,
            clientY: 220,
          })
        );
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
      });
      await flushUi();

      const win = appView.container.querySelector('[data-kxc-quick-peek="true"]');
      expect(win).not.toBeNull();

      // 1. Rich entities: t.co unwound via urlMap + @mention + #hashtag + $CASHTAG
      const entityLinks = Array.from(
        win!.querySelectorAll<HTMLAnchorElement>('a.kxc-qp-entity-link')
      );
      const hrefs = entityLinks.map((a) => a.getAttribute('href'));
      expect(hrefs).toContain('https://keepxclean.com/docs/quick-peek');
      expect(hrefs).toContain('https://x.com/bob_core');
      expect(hrefs).toContain('https://x.com/hashtag/WebDev');
      expect(hrefs).toContain('https://x.com/search?q=%24TSLA');

      // Clicking Header Author link opens author profile in foreground tab (Plan A)
      const authorLink = win!.querySelector(
        '[data-kxc-qp-action="author-profile"]'
      );
      await clickEl(authorLink);
      await flushUi();
      expect(dispatched).toContainEqual({
        type: 'tabs.openBackground',
        url: 'https://x.com/alice_dev',
        active: true,
      });

      // 2. Keyboard ArrowDown scrolls `.kxc-qp-body` instead of underlying X timeline
      const bodyEl = win!.querySelector<HTMLElement>('.kxc-qp-body')!;
      expect(bodyEl.scrollTop).toBe(0);
      const arrowEv = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        window.dispatchEvent(arrowEv);
      });
      expect(arrowEv.defaultPrevented).toBe(true);
      expect(bodyEl.scrollTop).toBe(72);

      // 3. Opening QuickTagPopover ("Tag") -> pressing Escape dismisses QuickTagPopover first!
      const tagBtn = win!.querySelector('[data-kxc-qp-action="quick-tag"]');
      await clickEl(tagBtn);
      await flushUi();
      expect(
        appView.container.querySelector('.kxc-quick-tag-popover')
      ).not.toBeNull();

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          })
        );
      });
      await flushUi();
      expect(
        appView.container.querySelector('.kxc-quick-tag-popover')
      ).toBeNull();
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).not.toBeNull();

      // 4. One-click Copy Full Author Thread ("Copy thread")
      const copyThreadBtn = win!.querySelector(
        '[data-kxc-qp-action="copy-thread"]'
      );
      expect(copyThreadBtn).not.toBeNull();
      await clickEl(copyThreadBtn);
      await flushUi();
      expect(clipboardSpy).toHaveBeenCalledTimes(1);
      const copiedText = String(clipboardSpy.mock.calls[0][0]);
      expect(copiedText).toContain('1/ Read https://t.co/abc123xyz');
      expect(copiedText).toContain('2/ Benchmarks show 0ms frame reuse');

      // 5. In-window Quoted Post drill-down + Back history restoration
      const peekQuoteBtn = win!.querySelector(
        '[data-kxc-qp-action="peek-quote"]'
      );
      expect(peekQuoteBtn).not.toBeNull();
      await clickEl(peekQuoteBtn);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
      });
      await flushUi();

      const updatedWin = appView.container.querySelector(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(updatedWin.textContent).toContain(
        'Deep dive into WebCodecs architecture'
      );
      const backBtn = updatedWin.querySelector(
        '[data-kxc-qp-action="nav-back"]'
      );
      expect(backBtn).not.toBeNull();

      await clickEl(backBtn);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
      });
      await flushUi();
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')!
          .textContent
      ).toContain('alice_dev');
  });

  it('displays Quick Peek changes in PreferencesPage ImportConfigDialog diff preview', async () => {
    await setupHarness({
      quickPeek: {
        enabled: true,
        replyLoadMode: 'auto',
        closeOnRightClick: true,
        closeOnSpace: false,
      },
    });

    const view = await renderMounted(<PreferencesPage />);
    await flushUi();

    const fileInput = view.container.querySelector<HTMLInputElement>(
      'input[type="file"]'
    );
    expect(fileInput).not.toBeNull();

    const importedCfg = await readConfig();
    importedCfg.quickPeek = {
      enabled: true,
      replyLoadMode: 'on_demand',
      closeOnRightClick: true,
      closeOnSpace: true,
    };

    const file = new File([JSON.stringify(importedCfg)], 'kxc-backup.json', {
      type: 'application/json',
    });
    await act(async () => {
      Object.defineProperty(fileInput!, 'files', {
        value: [file],
        configurable: true,
      });
      fileInput!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await flushUi();

    const qpDiffRow = view.container.querySelector(
      '[data-kxc-import-pref="quickPeek"]'
    );
    expect(qpDiffRow).not.toBeNull();
    expect(qpDiffRow!.textContent).toContain('Auto-load');
    expect(qpDiffRow!.textContent).toContain('On click');
    expect(qpDiffRow!.textContent).toContain('Spacebar');
  });

  it('passes through timeline external links, keeps Quick Peek open on links/buttons, closes directly when right-clicking media (Shift+Right-click for native menu), and supports 1-click disable from the first-run tip', async () => {
    const { snapshot } = await setupHarness();

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('91001', 'ergo_designer', {
      name: 'Ergo Designer',
    });
    const tweet = makeTweet(
      '920001',
      author,
      'Check out https://t.co/ext999 and @peer_dev!',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/TestImg01.jpg?name=large',
            origUrl: 'https://pbs.twimg.com/media/TestImg01.jpg?name=orig',
          },
        ],
        urls: ['https://github.com/KeepXClean/keepxclean'],
        urlMap: {
          'https://t.co/ext999': 'https://github.com/KeepXClean/keepxclean',
        },
      }
    );

    const { article } = mountTweetCardDom('920001', 'ergo_designer', tweet.text);
    const textBox = article.querySelector('[data-testid="tweetText"]')!;
    const extAnchor = document.createElement('a');
    extAnchor.href = 'https://t.co/ext999';
    extAnchor.textContent = 'github.com/KeepXClean';
    textBox.appendChild(extAnchor);

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '920001': { tweet } },
        { ergo_designer: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);

    // 1. Right-clicking directly on an external link in the timeline yields to browser menu
    const timelineExtEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      clientY: 180,
    });
    await act(async () => {
      extAnchor.dispatchEvent(timelineExtEv);
    });
    await flushUi();
    expect(timelineExtEv.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // 2. Right-clicking on the tweet card body opens Quick Peek (enabled by default!)
    const openEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 220,
      clientY: 200,
    });
    await act(async () => {
      article.dispatchEvent(openEv);
    });
    await flushUi();
    expect(openEv.defaultPrevented).toBe(true);

    const win = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    );
    expect(win).not.toBeNull();

    // 3. Inside Quick Peek: right-clicking links, photos, or buttons does NOT close Quick Peek!
    const insideLink = win!.querySelector<HTMLAnchorElement>(
      'a.kxc-qp-entity-link'
    )!;
    const linkCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      insideLink.dispatchEvent(linkCtxEv);
    });
    expect(linkCtxEv.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    const authorLink = win!.querySelector<HTMLAnchorElement>(
      'a.kxc-qp-author-link'
    )!;
    const authorCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      authorLink.dispatchEvent(authorCtxEv);
    });
    expect(authorCtxEv.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    const insidePhoto = win!.querySelector<HTMLImageElement>('img.kxc-qp-photo')!;
    // Shift + Right-Click on photo still yields to native browser image menu
    const shiftPhotoCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
    });
    await act(async () => {
      insidePhoto.dispatchEvent(shiftPhotoCtxEv);
    });
    expect(shiftPhotoCtxEv.defaultPrevented).toBe(false);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    // Opening Lightbox and right-clicking directly on the Lightbox image closes Lightbox back to Quick Peek
    await clickEl(insidePhoto);
    await flushUi();
    const lbImg = appView.container.querySelector<HTMLImageElement>(
      '[data-kxc-qp-lb-img="true"]'
    )!;
    expect(lbImg).not.toBeNull();
    const lbPhotoCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      lbImg.dispatchEvent(lbPhotoCtxEv);
    });
    await flushUi();
    expect(lbPhotoCtxEv.defaultPrevented).toBe(true);
    expect(
      appView.container.querySelector('[data-kxc-qp-lightbox="true"]')
    ).toBeNull();

    const toolbarBtn = win!.querySelector<HTMLButtonElement>(
      '[data-kxc-qp-action="copy-url"]'
    )!;
    const btnCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      toolbarBtn.dispatchEvent(btnCtxEv);
    });
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    // Plain Right-Click directly on photo inside Quick Peek immediately closes Quick Peek (preserving muscle memory), then re-open to test intro tip & 1-click disable
    const photoCtxEv = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      win!
        .querySelector<HTMLImageElement>('img.kxc-qp-photo')!
        .dispatchEvent(photoCtxEv);
    });
    await flushUi();
    expect(photoCtxEv.defaultPrevented).toBe(true);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 220,
          clientY: 200,
        })
      );
    });
    await flushUi();
    const reopenedWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(reopenedWin).not.toBeNull();

    // 4. First-run lightweight intro tip is visible; clicking "Got it" hides it without cloud sync bloat
    expect(
      reopenedWin.querySelector('[data-kxc-qp-intro-tip="true"]')
    ).not.toBeNull();
    await clickEl(
      reopenedWin.querySelector('[data-kxc-qp-action="dismiss-intro"]')
    );
    await flushUi();
    expect(
      reopenedWin.querySelector('[data-kxc-qp-intro-tip="true"]')
    ).toBeNull();
    expect('quickPeek' in extractSyncedPayload(await readConfig())).toBe(false);

    // 5. Clicking "Turn off Quick Peek" in the More menu disables Quick Peek in 1 click and closes window
    await clickEl(reopenedWin.querySelector('[data-kxc-qp-action="more-menu"]'));
    await flushUi();
    await clickEl(
      reopenedWin.querySelector('[data-kxc-qp-action="disable-quick-peek-menu"]')
    );
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
    expect((await readConfig()).quickPeek?.enabled).toBe(false);
  });

  it('closes on unpinned backdrop right-click, ignores stale in-flight thread responses on post switch, hydrates pure retweets with consistent Save Pick ID, and opens http links without polluting save state', async () => {
    const { dispatched, snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);

    const origAuthor = makeAuthor('95001', 'orig_scholar', {
      name: 'Orig Scholar',
    });
    const retweeter = makeAuthor('95002', 'curious_rt', { name: 'Curious RT' });
    const quotedAuthor = makeAuthor('95003', 'quoted_peer', {
      name: 'Quoted Peer',
    });

    const quotedTweet = makeTweet(
      '960002',
      quotedAuthor,
      'Distinct quoted post body that must stay intact'
    );
    const pureRetweet = makeTweet('960001', retweeter, 'RT @orig_scholar: Short…', {
      retweetedTweetId: '960000',
      retweetedAuthor: origAuthor,
      retweetedText: 'Short truncated retweet preview http://legacy-archive.org/doc',
      urls: [],
      retweetedUrls: ['http://legacy-archive.org/doc'],
      quotedTweetId: '960002',
      quotedAuthor,
      quotedText: quotedTweet.text,
    });

    const { article } = mountTweetCardDom(
      '960001',
      'curious_rt',
      pureRetweet.text
    );
    // Stub elementsFromPoint so any accidental backdrop piercing would hit `article`
    const origElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = () => [article];

    let resolveFirstFetch!: (res: QuickPeekThreadResult) => void;
    const queryDetailMock = vi.fn(
      (tid: string): Promise<QuickPeekThreadResult> => {
        if (tid === '960000') {
          return new Promise<QuickPeekThreadResult>((resolve) => {
            resolveFirstFetch = resolve;
          });
        }
        return Promise.resolve({
          focalTweetId: tid,
          focalTweet: quotedTweet,
          ancestorChain: [],
          selfThread: [],
          cleanReplies: [],
          hiddenReplies: [],
          totalHiddenCount: 0,
          fetchedAt: Date.now(),
        });
      }
    );

    try {
      await act(async () => {
        controller.update(await readConfig(), snapshot);
        controller.ingest(
          {
            '960001': { tweet: pureRetweet },
            '960002': { tweet: quotedTweet },
          },
          {
            orig_scholar: { author: origAuthor },
            curious_rt: { author: retweeter },
            quoted_peer: { author: quotedAuthor },
          }
        );
      });

      const appView = await renderMounted(
        <ContentApp
          controller={controller}
          onQueryTweetDetail={queryDetailMock}
        />
      );

      // 1. Open Pure Retweet -> right-click backdrop closes Quick Peek (never pierces to re-open!)
      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 220,
            clientY: 200,
          })
        );
      });
      await flushUi();

      const backdrop = appView.container.querySelector<HTMLElement>(
        '[data-kxc-qp-backdrop="true"]'
      )!;
      expect(backdrop).not.toBeNull();
      const backdropCtxEv = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 40,
      });
      await act(async () => {
        backdrop.dispatchEvent(backdropCtxEv);
      });
      await flushUi();
      expect(backdropCtxEv.defaultPrevented).toBe(true);
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).toBeNull();

      // 2. Re-open Pure Retweet, click HTTP link -> pure RPC without saveError / lastSavedAt pollution
      await act(async () => {
        article.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 220,
            clientY: 200,
          })
        );
      });
      await flushUi();

      let win = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      const savedBeforeRpc = getState().lastSavedAt;
      const httpLink = win.querySelector<HTMLAnchorElement>(
        'a.kxc-qp-entity-link[href="http://legacy-archive.org/doc"]'
      );
      expect(httpLink).not.toBeNull();
      await clickEl(httpLink);
      await flushUi();
      expect(dispatched).toContainEqual({
        type: 'tabs.openBackground',
        url: 'http://legacy-archive.org/doc',
        active: true,
      });
      expect(getState().saveError).toBeUndefined();
      expect(getState().lastSavedAt).toBe(savedBeforeRpc);

      // 3. Save Pick BEFORE hydration uses canonical original tweetId ('960000')
      await clickEl(win.querySelector('[data-kxc-qp-action="pin-signal"]'));
      await flushUi();
      expect(
        win
          .querySelector('[data-kxc-qp-action="pin-signal"]')
          ?.getAttribute('aria-pressed')
      ).toBe('true');

      // 4. Start loading thread on Pure Retweet ('960000'), then immediately switch to Quoted Post ('960002') BEFORE '960000' resolves!
      await clickEl(win.querySelector('[data-kxc-qp-action="load-thread"]'));
      expect(queryDetailMock).toHaveBeenCalledWith(
        '960000',
        'manual',
        'orig_scholar'
      );

      await clickEl(win.querySelector('[data-kxc-qp-action="peek-quote"]'));
      await flushUi();

      // Now resolve the STALE in-flight response for '960000' -> must be completely ignored!
      await act(async () => {
        resolveFirstFetch({
          focalTweetId: '960000',
          focalTweet: makeTweet(
            '960000',
            origAuthor,
            'Full hydrated NoteTweet text from original scholar post!'
          ),
          ancestorChain: [],
          selfThread: [],
          cleanReplies: [],
          hiddenReplies: [],
          totalHiddenCount: 0,
          fetchedAt: Date.now(),
        });
      });
      await flushUi();

      win = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(win.textContent).toContain(
        'Distinct quoted post body that must stay intact'
      );
      expect(win.textContent).not.toContain(
        'Full hydrated NoteTweet text from original scholar post!'
      );

      // 5. Navigate Back to Pure Retweet, hydrate it cleanly -> upgrades retweetedText AND keeps Save Pick active!
      await clickEl(win.querySelector('[data-kxc-qp-action="nav-back"]'));
      await flushUi();
      win = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      await clickEl(win.querySelector('[data-kxc-qp-action="load-thread"]'));
      await act(async () => {
        resolveFirstFetch({
          focalTweetId: '960000',
          focalTweet: makeTweet(
            '960000',
            origAuthor,
            'Full hydrated NoteTweet text from original scholar post!'
          ),
          ancestorChain: [],
          selfThread: [],
          cleanReplies: [],
          hiddenReplies: [],
          totalHiddenCount: 0,
          fetchedAt: Date.now(),
        });
      });
      await flushUi();

      expect(win.textContent).toContain(
        'Full hydrated NoteTweet text from original scholar post!'
      );
      expect(
        win
          .querySelector('[data-kxc-qp-action="pin-signal"]')
          ?.getAttribute('aria-pressed')
      ).toBe('true');
    } finally {
      document.elementsFromPoint = origElementsFromPoint;
    }
  });

  it('floats the single active playing video in top-left Sticky PiP on scroll (preserving exact <video> DOM node), auto-pauses & hands off across multiple videos, excludes GIFs, and supports dismiss/scroll-back/right-click close', async () => {
    const { snapshot } = await setupHarness();
    const controller = new DomController('', () => true);
    activeControllers.push(controller);

    const author = makeAuthor('97001', 'video_creator', {
      name: 'Video Creator',
    });
    const quoteAuthor = makeAuthor('97002', 'quote_filmmaker', {
      name: 'Quote Filmmaker',
    });

    const multiVideoTweet = makeTweet(
      '980001',
      author,
      'Comparing two codecs plus a reaction GIF and quoted clip',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/980001/pu/img/v1.jpg',
            videoUrl: 'https://video.twimg.com/ext_tw_video/980001/pu/vid/v1.mp4',
          },
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/980001/pu/img/v2.jpg',
            videoUrl: 'https://video.twimg.com/ext_tw_video/980001/pu/vid/v2.mp4',
          },
          {
            type: 'animated_gif',
            url: 'https://pbs.twimg.com/tweet_video_thumb/gif1.jpg',
            videoUrl: 'https://video.twimg.com/tweet_video/gif1.mp4',
          },
        ],
        quotedTweetId: '980002',
        quotedAuthor: quoteAuthor,
        quotedText: 'Original benchmark clip',
        quotedMediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/980002/pu/img/qv.jpg',
            videoUrl: 'https://video.twimg.com/ext_tw_video/980002/pu/vid/qv.mp4',
          },
        ],
      }
    );

    const { article } = mountTweetCardDom(
      '980001',
      'video_creator',
      multiVideoTweet.text
    );
    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '980001': { tweet: multiVideoTweet } },
        { video_creator: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);

    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 240,
          clientY: 200,
        })
      );
    });
    await flushUi();

    const win = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win).not.toBeNull();

    const bodyEl = win.querySelector<HTMLElement>('.kxc-qp-body')!;
    const allStages = Array.from(
      win.querySelectorAll<HTMLElement>('.kxc-qp-media-stage.video')
    );
    expect(allStages).toHaveLength(4); // v1, v2, gif1, quoted qv
    const [stageV1, stageV2, stageGif, stageQuote] = allStages as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];

    const videoElV1 = stageV1.querySelector<HTMLVideoElement>('video')!;
    const videoElQuote = stageQuote.querySelector<HTMLVideoElement>('video')!;
    const v1PauseSpy = vi
      .spyOn(videoElV1, 'pause')
      .mockImplementation(() => undefined);
    const quoteScrollSpy = vi.fn();
    stageQuote.scrollIntoView = quoteScrollSpy;

    // Mock realistic scroll geometry on bodyEl (top: 100..600) and stages based on scrollY variable
    let currentScrollY = 0;
    vi.spyOn(bodyEl, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          top: 100,
          bottom: 600,
          left: 0,
          right: 640,
          width: 640,
          height: 500,
          x: 0,
          y: 100,
          toJSON: () => ({}),
        }) as DOMRect
    );
    const mockStageRect = (el: HTMLElement, offsetTop: number, h: number) => {
      vi.spyOn(el, 'getBoundingClientRect').mockImplementation(
        () =>
          ({
            top: 100 + offsetTop - currentScrollY,
            bottom: 100 + offsetTop + h - currentScrollY,
            left: 20,
            right: 600,
            width: 580,
            height: h,
            x: 20,
            y: 100 + offsetTop - currentScrollY,
            toJSON: () => ({}),
          }) as DOMRect
      );
    };
    // Place V1 initially BELOW the fold (540..800 vs body 0..500) to verify zero premature open/bottom-edge triggers!
    mockStageRect(stageV1, 540, 260); // 540..800
    mockStageRect(stageV2, 820, 240); // 820..1060
    mockStageRect(stageGif, 1080, 180); // 1080..1260
    mockStageRect(stageQuote, 1300, 250); // 1300..1550

    // 0a. On open / resize at y = 0 (V1 completely below fold) and y = 80 (V1 peeking 15% at BOTTOM edge) -> MUST NEVER float!
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    await flushUi();
    expect(stageV1.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    currentScrollY = 80; // V1 is at 460..720 inside 0..500 (only 40px = 15.3% peeking at BOTTOM!)
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageV1.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    // 0b. Scroll down TO V1 (y = 420 -> V1 centered at 120..380, 100% visible) -> stays inline!
    currentScrollY = 420;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageV1.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    // 1. Scroll DOWN so ~36% of V1 exits above the TOP edge (y = 635 -> 95px off top, 165px/260px = 63.5% < 68% left) -> V1 promptly enters Sticky PiP!
    currentScrollY = 635;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();

    expect(
      stageV1.querySelector('[data-kxc-qp-pip="true"]')
    ).not.toBeNull();
    expect(win.getAttribute('data-pip')).toBe('true');
    expect(win.getAttribute('data-pip-split')).toBe('false');

    // 1a. Latch stability: scrolling back UP to V1's inline slot (y = 420) or top (y = 0) NEVER auto-closes or flickers Sticky PiP!
    currentScrollY = 420;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    currentScrollY = 0;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    currentScrollY = 635;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(
      stageV1.querySelector('[data-kxc-qp-pip="true"]')
    ).not.toBeNull();
    const pipWrapV1 = stageV1.querySelector<HTMLElement>(
      '[data-kxc-qp-pip="true"]'
    )!;
    expect(pipWrapV1.getAttribute('data-pip-size')).toBe('standard');
    expect(pipWrapV1.getAttribute('data-pip-resizing')).toBeNull();
    // Isolated bottom control panel sits below .kxc-qp-video-screen (zero action buttons overlaid inside video screen!)
    const videoScreenV1 = pipWrapV1.querySelector<HTMLElement>(
      '.kxc-qp-video-screen'
    )!;
    const pipDockV1 = pipWrapV1.querySelector<HTMLElement>(
      '[data-kxc-qp-pip-dock="true"]'
    )!;
    expect(videoScreenV1).not.toBeNull();
    expect(pipDockV1).not.toBeNull();
    expect(videoScreenV1.nextElementSibling).toBe(pipDockV1);
    expect(videoScreenV1.querySelector('button')).toBeNull();
    expect(
      pipDockV1.querySelector('[data-kxc-qp-bridge-action="seek"]')
    ).not.toBeNull();
    expect(
      pipDockV1.querySelector('[data-kxc-qp-pip-action="fullscreen"]')
    ).not.toBeNull();
    expect(
      stageV1.querySelector('[data-kxc-qp-pip-placeholder="true"]')?.textContent
    ).toContain('top-left');

    // 1b. Clicking Expand ("扩大") shifts Quick Peek right (data-pip-split="true", width: var(--kxc-qp-split-w)) and expands left theatre (data-pip-size="large")!
    await clickEl(pipDockV1.querySelector('[data-kxc-qp-pip-action="toggle-size"]'));
    await flushUi();
    expect(pipWrapV1.getAttribute('data-pip-size')).toBe('large');
    expect(pipWrapV1.getAttribute('data-pip-resizing')).toBe('true');
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(win.style.width).toBe('var(--kxc-qp-split-w)');

    // 1c. Fullscreen button calls requestFullscreen() on the video wrapper and Escape while fullscreen does NOT close Quick Peek!
    let mockFsEl: Element | null = null;
    const origFsDesc = Object.getOwnPropertyDescriptor(
      document,
      'fullscreenElement'
    );
    const origExitFs = document.exitFullscreen;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => mockFsEl,
    });
    const reqFsSpy = vi.fn().mockImplementation(async () => {
      mockFsEl = pipWrapV1;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const exitFsSpy = vi.fn().mockImplementation(async () => {
      mockFsEl = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    pipWrapV1.requestFullscreen = reqFsSpy;
    document.exitFullscreen = exitFsSpy;
    try {
      await clickEl(
        pipDockV1.querySelector('[data-kxc-qp-pip-action="fullscreen"]')
      );
      await flushUi();
      expect(reqFsSpy).toHaveBeenCalledTimes(1);
      expect(pipWrapV1.getAttribute('data-pip-fullscreen')).toBe('true');

      // Pressing Escape while in OS Fullscreen must NOT close Quick Peek
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
      });
      await flushUi();
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).not.toBeNull();

      // Clicking fullscreen button again exits OS Fullscreen cleanly
      await clickEl(
        pipDockV1.querySelector('[data-kxc-qp-pip-action="fullscreen"]')
      );
      await flushUi();
      expect(exitFsSpy).toHaveBeenCalledTimes(1);
      expect(pipWrapV1.getAttribute('data-pip-fullscreen')).toBeNull();
    } finally {
      if (origFsDesc) {
        Object.defineProperty(document, 'fullscreenElement', origFsDesc);
      } else {
        delete (document as { fullscreenElement?: Element | null })
          .fullscreenElement;
      }
      document.exitFullscreen = origExitFs;
    }

    bodyEl.scrollTop = 100;
    await act(async () => {
      stageV1
        .querySelector('[data-kxc-qp-pip="true"]')!
        .dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 85,
            bubbles: true,
            cancelable: true,
          })
        );
    });
    expect(bodyEl.scrollTop).toBe(185);
    // Exact same <video> DOM node preserved (0ms uninterrupted stream, zero remount!)
    expect(stageV1.querySelector('video')).toBe(videoElV1);
    // Equal-height placeholder preserves 260px layout height
    expect(stageV1.style.height).toBe('260px');
    expect(
      stageV1.querySelector('[data-kxc-qp-pip-placeholder="true"]')
    ).not.toBeNull();
    // Idle V2 and GIF never enter Sticky PiP even if scrolled past
    expect(stageV2.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();
    expect(stageGif.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    // 2. Scroll further down (y = 1150) so GIF is also scrolled past -> V1 stays the sole Sticky PiP; GIF never steals it
    currentScrollY = 1150;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageGif.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();
    expect(stageV1.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();

    // 3. User plays Quoted Video (980002) -> automatically pauses V1, docks V1, and hands active focus to Quoted Video!
    await act(async () => {
      videoElQuote.dispatchEvent(new Event('play'));
    });
    await flushUi();
    expect(v1PauseSpy).toHaveBeenCalled();
    expect(stageV1.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();
    // Quoted video is currently visible at y = 1150 (1300..1550 vs 1150..1650), so not sticky yet
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    // Scroll down into replies (y = 1520) -> Quoted video exits >72% above top (30/250 = 12% left) -> Quoted video enters Sticky PiP!
    currentScrollY = 1520;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();

    // 4. Clicking `×` (dismiss) closes Sticky PiP while keeping scroll position; scrolling further down stays dismissed until re-viewed
    await clickEl(
      stageQuote.querySelector('[data-kxc-qp-pip-action="dismiss"]')
    );
    await flushUi();
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    currentScrollY = 1600;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    currentScrollY = 1250; // Quoted video > 55% visible -> re-arms!
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    currentScrollY = 1530;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();

    // 5. Clicking `↖` (scroll-back) scrolls back to video slot & docks; scrolling down past it again re-enters Sticky PiP, and right-clicking Mini PiP video closes Quick Peek!
    await clickEl(
      stageQuote.querySelector('[data-kxc-qp-pip-action="scroll-back"]')
    );
    await flushUi();
    expect(quoteScrollSpy).toHaveBeenCalledTimes(1);
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).toBeNull();

    currentScrollY = 1250;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    currentScrollY = 1535;
    await act(async () => {
      bodyEl.dispatchEvent(new Event('scroll'));
    });
    await flushUi();
    expect(stageQuote.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();

    const pipRightClick = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      videoElQuote.dispatchEvent(pipRightClick);
    });
    await flushUi();
    expect(pipRightClick.defaultPrevented).toBe(true);
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
  });

  it('prevents feed video from unmuting when right-clicking video to open and right-clicking modal video/backdrop to return to feed (blocking trailing pointerup/mouseup/click bleed-through & guarding volume=0 mute state)', async () => {
    const { snapshot } = await setupHarness();
    const controller = new DomController('', () => true);
    activeControllers.push(controller);

    const author = makeAuthor('99101', 'feed_filmmaker', {
      name: 'Feed Filmmaker',
    });
    const vidTweet = makeTweet('991001', author, 'Silent autoplay feed clip', {
      hasMedia: true,
      mediaItems: [
        {
          type: 'video',
          url: 'https://pbs.twimg.com/ext_tw_video_thumb/991001/pu/img/f1.jpg',
          videoUrl:
            'https://video.twimg.com/ext_tw_video/991001/pu/vid/f1.mp4',
        },
      ],
    });

    const { article } = mountTweetCardDom(
      '991001',
      'feed_filmmaker',
      vidTweet.text
    );
    const playerOverlay = document.createElement('div');
    playerOverlay.setAttribute('data-testid', 'videoPlayer');
    const feedVideo = document.createElement('video');
    feedVideo.src = 'blob:https://x.com/feed-stream-991001';
    feedVideo.muted = true;
    feedVideo.volume = 1;
    Object.defineProperty(feedVideo, 'readyState', {
      configurable: true,
      value: 4,
    });
    Object.defineProperty(feedVideo, 'videoWidth', {
      configurable: true,
      value: 1280,
    });
    Object.defineProperty(feedVideo, 'videoHeight', {
      configurable: true,
      value: 720,
    });
    Object.defineProperty(feedVideo, 'paused', {
      configurable: true,
      get: () => false,
    });
    (
      feedVideo as HTMLVideoElement & { captureStream?: () => MediaStream }
    ).captureStream = () =>
      ({
        getVideoTracks: () => [
          {
            readyState: 'live',
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          },
        ],
      }) as unknown as MediaStream;
    playerOverlay.appendChild(feedVideo);
    article.appendChild(playerOverlay);

    // Simulate X's timeline video player responder: ANY unshielded pointerup / mouseup / click / auxclick on the feed player toggles mute!
    const feedUnmuteResponder = vi.fn(() => {
      feedVideo.muted = false;
      feedVideo.dispatchEvent(new Event('volumechange'));
    });
    playerOverlay.addEventListener('pointerup', feedUnmuteResponder);
    playerOverlay.addEventListener('mouseup', feedUnmuteResponder);
    playerOverlay.addEventListener('click', feedUnmuteResponder);
    playerOverlay.addEventListener('auxclick', feedUnmuteResponder);

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '991001': { tweet: vidTweet } },
        { feed_filmmaker: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);

    // 1. Right-click directly on X's feed video (press + contextmenu) -> X's feed responder NEVER sees right-button press/release!
    await act(async () => {
      feedVideo.dispatchEvent(
        new MouseEvent('mousedown', { button: 2, bubbles: true })
      );
      feedVideo.dispatchEvent(
        new MouseEvent('mouseup', { button: 2, bubbles: true })
      );
      feedVideo.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
          clientX: 300,
          clientY: 260,
        })
      );
    });
    await flushUi();
    expect(feedUnmuteResponder).not.toHaveBeenCalled();
    expect(feedVideo.muted).toBe(true);

    // 2. Right-click on the video INSIDE Quick Peek (macOS fires contextmenu on press -> Quick Peek unmounts -> finger release lands on feedVideo underneath!)
    const modalVideo = appView.container.querySelector<HTMLVideoElement>(
      '[data-kxc-quick-peek="true"] video.kxc-qp-video'
    )!;
    expect(modalVideo).not.toBeNull();

    await act(async () => {
      modalVideo.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // Finger lifts 40ms later directly over X's feed video player -> ALL trailing release events are swallowed!
    await act(async () => {
      playerOverlay.dispatchEvent(
        new MouseEvent('pointerup', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
      playerOverlay.dispatchEvent(
        new MouseEvent('mouseup', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
      playerOverlay.dispatchEvent(
        new MouseEvent('auxclick', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
      playerOverlay.dispatchEvent(
        new MouseEvent('click', {
          button: 0,
          detail: 1,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    expect(feedUnmuteResponder).not.toHaveBeenCalled();
    expect(feedVideo.muted).toBe(true);

    // 3. Silent-via-zero-volume feed video (`muted: false, volume: 0`): unmuting inside Quick Peek and closing via right-click restores `muted: true` & `volume: 0`, and guards against async X state flips!
    feedVideo.muted = false;
    feedVideo.volume = 0;

    await act(async () => {
      feedVideo.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
          clientX: 300,
          clientY: 260,
        })
      );
    });
    await flushUi();

    const muteBtn = appView.container.querySelector<HTMLElement>(
      '[data-kxc-qp-bridge-action="mute"]'
    )!;
    await clickEl(muteBtn);
    expect(feedVideo.muted).toBe(false);
    expect(feedVideo.volume).toBe(1);

    const backdrop = appView.container.querySelector<HTMLElement>(
      '[data-kxc-qp-backdrop="true"]'
    )!;
    await act(async () => {
      backdrop.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();

    expect(feedVideo.muted).toBe(true);
    expect(feedVideo.volume).toBe(0);

    // Even if X's async reconciler tries to flip `feedVideo.muted = false` right after close, the close mute guardian snaps it back!
    await act(async () => {
      feedVideo.muted = false;
      feedVideo.dispatchEvent(new Event('volumechange'));
    });
    expect(feedVideo.muted).toBe(true);
    expect(feedVideo.volume).toBe(0);

    // 4. Once the user intentionally starts a fresh click (`pointerdown` -> `click`) on X's feed player, the shield disarms immediately and X's player works normally!
    await act(async () => {
      playerOverlay.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, bubbles: true })
      );
      playerOverlay.dispatchEvent(
        new MouseEvent('click', { button: 0, bubbles: true })
      );
    });
    expect(feedUnmuteResponder).toHaveBeenCalledTimes(1);
    expect(feedVideo.muted).toBe(false);
  });

  it('v0.8.0: executes dual-channel native interactions (DOM proxy Like/Bookmark/Retweet/Reply R1 + API fallback + rollback on 226/403)', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });
    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('91001', 'creator_v8', {
      name: 'Creator V8',
      following: false,
    });
    const tweet = makeTweet('980001', author, 'Testing native actions in Quick Peek 2.0', {
      favoriteCount: 10,
      bookmarkCount: 4,
      retweetCount: 2,
      replyCount: 3,
      viewerFavorited: false,
      viewerBookmarked: false,
      viewerRetweeted: false,
    });
    controller.update(getState().data!.config, snapshot, {}, {});
    controller.upsertTweet(tweet);
    controller.start();

    const { article } = mountTweetCardDom('980001', 'creator_v8', tweet.text);
    const likeDomBtn = document.createElement('button');
    likeDomBtn.setAttribute('data-testid', 'like');
    const likeDomSpy = vi.fn(() => {
      likeDomBtn.setAttribute('data-testid', 'unlike');
    });
    likeDomBtn.addEventListener('click', likeDomSpy);

    const bmDomBtn = document.createElement('button');
    bmDomBtn.setAttribute('data-testid', 'bookmark');
    const bmDomSpy = vi.fn(() => {
      bmDomBtn.setAttribute('data-testid', 'removeBookmark');
    });
    bmDomBtn.addEventListener('click', bmDomSpy);

    const rtDomBtn = document.createElement('button');
    rtDomBtn.setAttribute('data-testid', 'retweet');
    const rtConfirmSpy = vi.fn();
    rtDomBtn.addEventListener('click', () => {
      const confirmBtn = document.createElement('button');
      confirmBtn.setAttribute('data-testid', 'retweetConfirm');
      confirmBtn.addEventListener('click', () => {
        rtConfirmSpy();
        rtDomBtn.setAttribute('data-testid', 'unretweet');
        confirmBtn.remove();
      });
      document.body.appendChild(confirmBtn);
    });

    const replyDomBtn = document.createElement('button');
    replyDomBtn.setAttribute('data-testid', 'reply');
    const replyDomSpy = vi.fn();
    replyDomBtn.addEventListener('click', replyDomSpy);

    article.append(likeDomBtn, bmDomBtn, rtDomBtn, replyDomBtn);

    const followApiSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: false,
        code: 'ACTION_BLOCKED',
        error: 'HTTP 403',
      });
    const fallbackApiSpy = vi.fn().mockResolvedValue({
      ok: false,
      code: 'ACTION_BLOCKED',
      error: 'HTTP 403',
    });

    const appView = await renderMounted(
      <ContentApp
        controller={controller}
        onNativeTweetAction={async (tid, act) => {
          const handled = await controller.tryNativeDomTweetAction(tid, act);
          if (handled) return { ok: true, channel: 'dom' };
          return fallbackApiSpy(tid, act);
        }}
        onNativeFollowUser={followApiSpy}
      />
    );

    // Open Quick Peek on article
    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();

    const win = appView.container.querySelector('[data-kxc-quick-peek="true"]')!;
    expect(win.querySelector('[data-kxc-qp-native-bar="true"]')).not.toBeNull();

    // 1. Like, Bookmark & Retweet via Channel 1 (DOM Proxy)
    await clickEl(win.querySelector('[data-kxc-qp-native="like"]'));
    await flushUi();
    expect(likeDomSpy).toHaveBeenCalledTimes(1);
    expect(
      win.querySelector('[data-kxc-qp-native="like"]')?.getAttribute('data-active')
    ).toBe('true');
    expect(win.querySelector('[data-kxc-qp-native="like"]')?.textContent).toContain(
      '11'
    );

    await clickEl(win.querySelector('[data-kxc-qp-native="bookmark"]'));
    await flushUi();
    expect(bmDomSpy).toHaveBeenCalledTimes(1);
    expect(
      win
        .querySelector('[data-kxc-qp-native="bookmark"]')
        ?.getAttribute('data-active')
    ).toBe('true');

    await clickEl(win.querySelector('[data-kxc-qp-native="retweet"]'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    await flushUi();
    expect(rtConfirmSpy).toHaveBeenCalledTimes(1);
    expect(
      win
        .querySelector('[data-kxc-qp-native="retweet"]')
        ?.getAttribute('data-active')
    ).toBe('true');

    // 2. Follow via Channel 2 succeeds, then Unfollow blocked (403/226) rolls back cleanly!
    const followBtn = win.querySelector('[data-kxc-qp-native="follow"]')!;
    await clickEl(followBtn);
    await flushUi();
    expect(followApiSpy).toHaveBeenCalledWith('91001', true);
    expect(followBtn.getAttribute('data-active')).toBe('true');

    await clickEl(followBtn);
    await flushUi();
    expect(followApiSpy).toHaveBeenCalledWith('91001', false);
    // Rolled back to active=true on ACTION_BLOCKED
    expect(followBtn.getAttribute('data-active')).toBe('true');

    // 3. Reply (R1) closes Quick Peek and clicks native [data-testid="reply"] in place!
    await clickEl(win.querySelector('[data-kxc-qp-native="reply"]'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();
    expect(replyDomSpy).toHaveBeenCalledTimes(1);

    // 4. Re-opening Quick Peek preserves all synced session interaction states (no snap-back!)
    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const reopened = appView.container.querySelector(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(
      reopened
        .querySelector('[data-kxc-qp-native="like"]')
        ?.getAttribute('data-active')
    ).toBe('true');
    expect(
      reopened
        .querySelector('[data-kxc-qp-native="bookmark"]')
        ?.getAttribute('data-active')
    ).toBe('true');
    expect(
      reopened
        .querySelector('[data-kxc-qp-native="retweet"]')
        ?.getAttribute('data-active')
    ).toBe('true');
    expect(
      reopened
        .querySelector('[data-kxc-qp-native="follow"]')
        ?.getAttribute('data-active')
    ).toBe('true');

    // 5. Channel 2 fallback when article is detached from DOM rolls back on ACTION_BLOCKED
    article.remove();
    await clickEl(reopened.querySelector('[data-kxc-qp-native="like"]'));
    await flushUi();
    expect(fallbackApiSpy).toHaveBeenCalledWith('980001', 'unfavorite');
    expect(
      reopened
        .querySelector('[data-kxc-qp-native="like"]')
        ?.getAttribute('data-active')
    ).toBe('true');
  });

  it('v0.8.0: steps through navigable timeline posts via J/K & header buttons (skipping hidden/collapsed items, ignoring inputs & closed state)', async () => {
    const a1 = makeAuthor('92001', 'user_one');
    const a2 = makeAuthor('92002', 'user_blocked');
    const a3 = makeAuthor('92003', 'user_three');
    const a4 = makeAuthor('92004', 'user_four');

    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
      localBlocklistUids: {
        '92002': {
          uid: '92002',
          screenName: 'user_blocked',
          addedAt: Date.now(),
        },
      },
    });
    const controller = new DomController('', () => true);
    activeControllers.push(controller);

    const t1 = makeTweet('990001', a1, 'First clean post in feed');
    const t2 = makeTweet('990002', a2, 'Filtered collapsed post');
    const t3 = makeTweet('990003', a3, 'Third clean post in feed');
    const t4 = makeTweet('990004', a4, 'Fourth clean post in feed');

    controller.update(getState().data!.config, snapshot, {}, {});
    for (const tw of [t1, t2, t3, t4]) controller.upsertTweet(tw);
    controller.start();

    const { article: art1 } = mountTweetCardDom('990001', 'user_one', t1.text);
    mountTweetCardDom('990002', 'user_blocked', t2.text);
    mountTweetCardDom('990003', 'user_three', t3.text);
    mountTweetCardDom('990004', 'user_four', t4.text);

    const appView = await renderMounted(<ContentApp controller={controller} />);

    // Pressing J while Quick Peek is closed must NOT open Quick Peek (zero timeline shortcut intrusion!)
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    });
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    // Open Quick Peek on post #1
    await act(async () => {
      art1.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const win = appView.container.querySelector('[data-kxc-quick-peek="true"]')!;
    expect(win.textContent).toContain('First clean post in feed');
    expect(
      (win.querySelector('[data-kxc-qp-action="step-prev"]') as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (win.querySelector('[data-kxc-qp-action="step-next"]') as HTMLButtonElement)
        .disabled
    ).toBe(false);

    // Press J -> skips hidden #2 and jumps straight to #3!
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    });
    await flushUi();
    expect(win.textContent).toContain('Third clean post in feed');

    // Ignore J when typing inside an input
    const input = document.createElement('input');
    document.body.appendChild(input);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    });
    await flushUi();
    expect(win.textContent).toContain('Third clean post in feed');
    input.remove();

    // Click step-next button -> jumps to #4 and disables step-next
    await clickEl(win.querySelector('[data-kxc-qp-action="step-next"]'));
    await flushUi();
    expect(win.textContent).toContain('Fourth clean post in feed');
    expect(
      (win.querySelector('[data-kxc-qp-action="step-next"]') as HTMLButtonElement)
        .disabled
    ).toBe(true);

    // Press K -> goes back to #3
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    });
    await flushUi();
    expect(win.textContent).toContain('Third clean post in feed');
  });

  it('v0.8.0: auto-hydrates & renders X Articles richly (wide toggle + inline image Lightbox) and copies Markdown / Plain Text with zero sync conflict', async () => {
    const { snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });
    const clipboardSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: clipboardSpy },
      configurable: true,
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('93001', 'longform_dev', { name: 'Longform Dev' });
    const summaryTweet = makeTweet(
      '995001',
      author,
      'https://t.co/artlink',
      {
        articleTitle: 'Deep Dive into MV3 Shadow DOM',
        articlePreview: 'Summary before full article loads.',
        article: {
          title: 'Deep Dive into MV3 Shadow DOM',
          previewText: 'Summary before full article loads.',
          blocks: [],
        },
      }
    );

    const hydratedArticleTweet: ExtractedTweet = {
      ...summaryTweet,
      article: {
        title: 'Deep Dive into MV3 Shadow DOM',
        coverImageUrl: 'https://pbs.twimg.com/media/ArtCover1?format=jpg&name=large',
        coverOrigUrl: 'https://pbs.twimg.com/media/ArtCover1?format=jpg&name=orig',
        coverAlt: 'Cover Banner',
        blocks: [
          { kind: 'h1', text: 'Why Isolation Matters' },
          {
            kind: 'paragraph',
            spans: [
              { text: 'KeepXClean runs ' },
              { text: 'locally', bold: true },
              { text: ' at ' },
              { text: 'keepxclean.com', href: 'https://keepxclean.com' },
            ],
          },
          { kind: 'code', language: 'ts', text: 'export const fast = true;' },
          {
            kind: 'media',
            media: {
              type: 'photo',
              url: 'https://pbs.twimg.com/media/ArtPic1?format=png&name=large',
              origUrl: 'https://pbs.twimg.com/media/ArtPic1?format=png&name=orig',
              alt: 'Diagram 1',
            },
          },
        ],
      },
    };

    const queryDetailSpy = vi.fn().mockResolvedValue({
      focalTweetId: '995001',
      focalTweet: hydratedArticleTweet,
      selfThread: [],
      cleanReplies: [],
      hiddenReplies: [],
      totalHiddenCount: 0,
      fetchedAt: Date.now(),
    } satisfies QuickPeekThreadResult);

    controller.update(getState().data!.config, snapshot, {}, {});
    controller.upsertTweet(summaryTweet);
    controller.start();
    const { article: articleEl } = mountTweetCardDom(
      '995001',
      'longform_dev',
      summaryTweet.text
    );

    const appView = await renderMounted(
      <ContentApp controller={controller} onQueryTweetDetail={queryDetailSpy} />
    );

    await act(async () => {
      articleEl.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    await flushUi();

    expect(queryDetailSpy).toHaveBeenCalledWith('995001', 'manual', 'longform_dev');
    const win = appView.container.querySelector('[data-kxc-quick-peek="true"]')!;
    const reader = win.querySelector('[data-kxc-qp-article="true"]')!;
    expect(reader).not.toBeNull();
    expect(reader.getAttribute('data-rich-blocks')).toBe('4');
    expect(reader.textContent).toContain('Why Isolation Matters');
    expect(reader.textContent).toContain('export const fast = true;');

    // Toggle Wide Article mode
    await clickEl(win.querySelector('[data-kxc-qp-action="article-wide"]'));
    await flushUi();
    expect(win.getAttribute('data-article-wide')).toBe('true');

    // Click inline article image -> opens 4K Lightbox!
    await clickEl(reader.querySelector('[data-kxc-qp-article-img="true"]'));
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-qp-lightbox="true"]')
    ).not.toBeNull();
    // Esc closes Lightbox back to Quick Peek
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // Default toolbar copy button exports clean Markdown!
    await clickEl(win.querySelector('[data-kxc-qp-action="copy-text"]'));
    await flushUi();
    expect(clipboardSpy).toHaveBeenCalledTimes(1);
    const copiedMd = String(clipboardSpy.mock.calls[0][0]);
    expect(copiedMd).toContain('# Deep Dive into MV3 Shadow DOM');
    expect(copiedMd).toContain('## Why Isolation Matters');
    expect(copiedMd).toContain('[keepxclean.com](https://keepxclean.com)');
    expect(copiedMd).toContain('```ts\nexport const fast = true;\n```');
    expect(copiedMd).toContain('![Diagram 1](https://pbs.twimg.com/media/ArtPic1?format=png&name=orig)');

    // Cloud sync parity: default copyFormat ('markdown') adds zero diff; setting 'plain' syncs cleanly!
    const baseCfg = createDefaultConfig('standard');
    const baseSynced = extractSyncedPayload(baseCfg);
    expect(baseSynced.quickPeek).toBeUndefined();
    const plainCfg = applyConfigCommand(baseCfg, {
      type: 'config.patch',
      patch: { quickPeek: { enabled: true, replyLoadMode: 'on_demand', copyFormat: 'plain' } },
    });
    const plainSynced = extractSyncedPayload(plainCfg);
    expect(plainSynced.quickPeek?.copyFormat).toBe('plain');
    const applied = applySyncedPayloadToLocal(baseCfg, plainSynced);
    expect(applied.quickPeek?.copyFormat).toBe('plain');
  });

  it('v0.8.0 link fixes: opens links in foreground on click (Cmd/Ctrl for background), parses CJK-adjacent & parenthesized URLs, preserves trailing real links, hides media t.co, recovers DOM fallback links, and hydrates unwound URLs', async () => {
    const { dispatched, snapshot } = await setupHarness({
      quickPeek: { enabled: true, replyLoadMode: 'on_demand' },
    });
    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    const author = makeAuthor('94001', 'cjk_tester', { name: 'CJK Tester' });
    const tweet = makeTweet(
      '996001',
      author,
      '推荐工具https://t.co/zhReal01，超好用！(参考 https://en.wikipedia.org/wiki/Rust_(programming_language)) 末尾外链 https://t.co/tailReal02 https://t.co/mediaOnly9',
      {
        urls: [
          'https://keepxclean.com/zh-guide',
          'https://github.com/KeepXClean/keepxclean',
        ],
        urlMap: {
          'https://t.co/zhReal01': 'https://keepxclean.com/zh-guide',
          'https://t.co/tailReal02': 'https://github.com/KeepXClean/keepxclean',
        },
        hiddenTcoUrls: ['https://t.co/mediaOnly9'],
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/LinkFixImg1.jpg',
          },
        ],
      }
    );
    controller.update(getState().data!.config, snapshot, {}, {});
    controller.upsertTweet(tweet);
    controller.start();

    const { article } = mountTweetCardDom('996001', 'cjk_tester', tweet.text);
    const appView = await renderMounted(<ContentApp controller={controller} />);

    await act(async () => {
      article.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();

    const win = appView.container.querySelector('[data-kxc-quick-peek="true"]')!;
    const textEl = win.querySelector('[data-kxc-qp-text="true"]')!;
    const entityLinks = Array.from(
      textEl.querySelectorAll<HTMLAnchorElement>('a.kxc-qp-entity-link')
    );
    const hrefs = entityLinks.map((a) => a.getAttribute('href'));

    // 1. CJK-adjacent t.co is unwound cleanly (no Chinese swallowed), balanced parens preserved, trailing real link preserved, media t.co hidden!
    expect(hrefs).toEqual([
      'https://keepxclean.com/zh-guide',
      'https://en.wikipedia.org/wiki/Rust_(programming_language)',
      'https://github.com/KeepXClean/keepxclean',
    ]);
    expect(textEl.textContent).toContain('，超好用！');
    expect(textEl.textContent).not.toContain('mediaOnly9');

    // 2. Plan A: Regular left-click opens in foreground tab (active: true); Ctrl/Meta+click opens in background!
    await clickEl(entityLinks[0]);
    await flushUi();
    expect(dispatched).toContainEqual({
      type: 'tabs.openBackground',
      url: 'https://keepxclean.com/zh-guide',
      active: true,
    });

    await act(async () => {
      entityLinks[2]!.dispatchEvent(
        new MouseEvent('click', {
          button: 0,
          metaKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    expect(dispatched).toContainEqual({
      type: 'tabs.openBackground',
      url: 'https://github.com/KeepXClean/keepxclean',
    });

    // Close first modal
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 3. Cold-start DOM fallback (not in controller.tweets) extracts real clickable <a href> links & hydrates liveUnwoundUrls!
    const cell = document.createElement('div');
    cell.setAttribute('data-testid', 'cellInnerDiv');
    const domArt = document.createElement('article');
    domArt.setAttribute('data-testid', 'tweet');
    domArt.innerHTML = `
      <div data-testid="User-Name"><span>@cold_start</span></div>
      <a href="/cold_start/status/996002"><time datetime="2026-12-04T08:00:00Z">5m</time></a>
      <div data-testid="tweetText">Check out <a href="https://t.co/coldLink1">keepxclean.com/docs</a> now</div>
    `;
    cell.appendChild(domArt);
    document.body.appendChild(cell);

    await act(async () => {
      domArt.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();

    const coldWin = appView.container.querySelector(
      '[data-kxc-quick-peek="true"]'
    )!;
    const coldLink = coldWin.querySelector<HTMLAnchorElement>(
      'a.kxc-qp-entity-link[href="https://keepxclean.com/docs"]'
    );
    expect(coldLink).not.toBeNull();
    expect(
      coldWin.querySelector(
        'a.kxc-unwound-link[href="https://keepxclean.com/docs"]'
      )
    ).not.toBeNull();
  });
});

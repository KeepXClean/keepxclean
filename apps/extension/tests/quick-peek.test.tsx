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

    // 3. Normal right-click directly on photo opens Quick Peek in Unified Photo Split-Theatre!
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
    expect(peekWin!.getAttribute('data-pip-split')).toBe('true');
    expect(peekWin!.style.width).toBe('var(--kxc-qp-split-w)');
    expect(peekWin!.style.height).toBe('920px');
    expect(
      peekWin!.querySelector('[data-kxc-qp-photo-theatre-stage="true"]')
    ).not.toBeNull();
    expect(peekWin!.textContent).toContain(
      'Full NoteTweet body with deep systems insight'
    );
    expect(peekWin!.textContent).toContain('ALT · Architecture diagram');
    expect(queryDetailMock).not.toHaveBeenCalled();

    // Shrinking Photo Split-Theatre returns smoothly to classic 756px centered Quick Peek
    await clickEl(
      peekWin!.querySelector('[data-kxc-qp-photo-action="shrink"]')
    );
    await flushUi();
    expect(peekWin!.getAttribute('data-pip-split')).toBe('false');
    expect(peekWin!.style.width).toBe('756px');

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
    // Direct right-click on video opens expanded Split-Theatre and auto-unmutes while open (theatreAutoUnmute default ON)
    const openWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    );
    expect(openWin?.getAttribute('data-pip-split')).toBe('true');
    expect(feedVideo.muted).toBe(false);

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
    // Closing Video Split-Theatre immediately restores timeline video mute!
    expect(feedVideo.muted).toBe(true);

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

    // Direct video right-click auto-unmutes silent-via-zero-volume feed video while theatre is open
    expect(feedVideo.muted).toBe(false);
    expect(feedVideo.volume).toBe(1);

    // Mute button toggles mute -> unmute cleanly inside Video Theatre dock
    const muteBtn = appView.container.querySelector<HTMLElement>(
      '[data-kxc-qp-bridge-action="mute"]'
    )!;
    await clickEl(muteBtn);
    expect(feedVideo.muted).toBe(true);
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

  it('opens Expanded Video & Photo Split-Theatre directly on media right-click (including quote media & GIFs), adapts portrait/narrow layouts & divider drag, continues theatre across J/K, supports /status/:id non-focal replies & quotes, and powers comment timestamps, filters, pagination & reply quick actions', async () => {
    window.localStorage.removeItem('kxc_qp_split_right_frac_v1');
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 960,
      configurable: true,
    });
    const { snapshot } = await setupHarness();
    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    controller.setViewer('100001');

    const opAuthor = makeAuthor('88001', 'cinema_op', {
      name: 'Cinema OP',
    });
    const quoteAuthor = makeAuthor('88002', 'quoted_dev', {
      name: 'Quoted Dev',
    });
    const replyAuthor1 = makeAuthor('88003', 'high_like_fan', {
      name: 'High Like Fan',
    });
    const replyAuthor2 = makeAuthor('88004', 'media_sharer', {
      name: 'Media Sharer',
    });
    const replyAuthor3 = makeAuthor('88005', 'link_poster', {
      name: 'Link Poster',
    });

    // Post 1: Portrait 9:16 Video + Quoted Photo
    const post1: ExtractedTweet = makeTweet(
      '997001',
      opAuthor,
      'Watch the keynote clip — best moment at 01:23!',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/997001/pu/img/p.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/997001/pu/vid/720x1280/clip.mp4',
            width: 720,
            height: 1280,
          },
        ],
        quotedTweetId: '997099',
        quotedAuthor: quoteAuthor,
        quotedText: 'Original quoted photo post',
        quotedMediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/QuotePhotoA?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/QuotePhotoA?format=jpg&name=orig',
            width: 1600,
            height: 900,
            alt: 'Quoted diagram',
          },
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/QuotePhotoB?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/QuotePhotoB?format=jpg&name=orig',
            width: 1600,
            height: 900,
            alt: 'Second quoted slide',
          },
        ],
        replyCount: 42,
        favoriteCount: 300,
        viewCount: 12000,
      }
    );

    // Post 2: Multi-Photo Post (for J stepping theatre continuity)
    const post2: ExtractedTweet = makeTweet(
      '997002',
      quoteAuthor,
      'Two architecture diagrams side-by-side',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/ArchSlide1?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/ArchSlide1?format=jpg&name=orig',
            width: 1600,
            height: 900,
            alt: 'Slide 1',
          },
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/ArchSlide2?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/ArchSlide2?format=jpg&name=orig',
            width: 1600,
            height: 900,
            alt: 'Slide 2',
          },
        ],
        replyCount: 5,
        favoriteCount: 90,
        viewCount: 3000,
      }
    );

    // Post 3: Text-only Post (J stepping from theatre should cleanly exit back to centered Quick Peek)
    const post3: ExtractedTweet = makeTweet(
      '997003',
      replyAuthor1,
      'Pure text post with zero media.',
      {
        hasMedia: false,
        replyCount: 2,
        favoriteCount: 15,
        viewCount: 800,
      }
    );

    // Post 4: GIF post
    const post4: ExtractedTweet = makeTweet(
      '997004',
      replyAuthor2,
      'Smooth GIF animation',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'animated_gif',
            url: 'https://pbs.twimg.com/tweet_video_thumb/997004.jpg',
            videoUrl: 'https://video.twimg.com/tweet_video/997004.mp4',
            width: 800,
            height: 450,
          },
        ],
      }
    );

    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-997001">
          <a href="/cinema_op/status/997001"><time>10m</time></a>
          <div data-testid="tweetText">Watch the keynote clip — best moment at 01:23!</div>
          <div data-testid="videoPlayer"><video id="vid-997001" src="https://video.twimg.com/ext_tw_video/997001/pu/vid/720x1280/clip.mp4"></video></div>
          <div role="link" data-href="/quoted_dev/status/997099" id="quote-box-997099">
            <article>
              <a href="/quoted_dev/status/997099">1h</a>
              <div>Original quoted photo post</div>
              <div data-testid="tweetPhoto"><img id="qimg-1" src="https://pbs.twimg.com/media/QuotePhotoA?format=jpg&name=small" /></div>
              <div data-testid="tweetPhoto"><img id="qimg-2" src="https://pbs.twimg.com/media/QuotePhotoB?format=jpg&name=small" /></div>
            </article>
          </div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-997002">
          <a href="/quoted_dev/status/997002"><time>9m</time></a>
          <div data-testid="tweetText">Two architecture diagrams side-by-side</div>
          <div data-testid="tweetPhoto"><img id="p2-img-1" src="https://pbs.twimg.com/media/ArchSlide1?format=jpg&name=small" /></div>
          <div data-testid="tweetPhoto"><img id="p2-img-2" src="https://pbs.twimg.com/media/ArchSlide2?format=jpg&name=small" /></div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-997003">
          <a href="/high_like_fan/status/997003"><time>8m</time></a>
          <div data-testid="tweetText">Pure text post with zero media.</div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-997004">
          <a href="/media_sharer/status/997004"><time>7m</time></a>
          <div data-testid="tweetText">Smooth GIF animation</div>
          <div data-testid="videoPlayer"><video id="gif-997004" src="https://video.twimg.com/tweet_video/997004.mp4"></video></div>
        </article>
      </div>
    `;

    const vid997001 = document.getElementById('vid-997001') as HTMLVideoElement;
    vid997001.muted = true;
    Object.defineProperty(vid997001, 'duration', {
      value: 180,
      configurable: true,
    });
    Object.defineProperty(vid997001, 'videoWidth', {
      value: 720,
      configurable: true,
    });
    Object.defineProperty(vid997001, 'videoHeight', {
      value: 1280,
      configurable: true,
    });

    const page1Replies: QuickPeekThreadResult = {
      focalTweetId: '997001',
      selfThread: [],
      cleanReplies: [
        makeTweet('997101', replyAuthor1, 'Loved the transition at 01:23!', {
          favoriteCount: 250,
          isReply: true,
        }),
        makeTweet(
          '997102',
          opAuthor,
          'Thanks everyone, full notes coming soon.',
          {
            favoriteCount: 40,
            isReply: true,
          }
        ),
        makeTweet('997103', replyAuthor2, 'Here is my screenshot comparison', {
          favoriteCount: 12,
          isReply: true,
          hasMedia: true,
          mediaItems: [
            {
              type: 'photo',
              url: 'https://pbs.twimg.com/media/ReplyShot1?format=jpg&name=large',
            },
          ],
        }),
        makeTweet(
          '997104',
          replyAuthor3,
          'Check docs https://keepxclean.com/ref',
          {
            urls: ['https://keepxclean.com/ref'],
            favoriteCount: 5,
            isReply: true,
          }
        ),
      ],
      hiddenReplies: [],
      totalHiddenCount: 0,
      bottomCursor: 'CURSOR_NEXT_PAGE_2',
      fetchedAt: Date.now(),
    };
    const page2Replies: QuickPeekThreadResult = {
      focalTweetId: '997001',
      selfThread: [],
      cleanReplies: [
        makeTweet('997105', replyAuthor3, 'Page 2 extra clean reply!', {
          favoriteCount: 18,
          isReply: true,
        }),
      ],
      hiddenReplies: [],
      totalHiddenCount: 1,
      fetchedAt: Date.now(),
    };

    const queryDetailMock = vi
      .fn()
      .mockImplementation(
        async (
          _id: string,
          _mode: 'auto' | 'manual',
          _handle?: string,
          cursor?: string
        ) => (cursor === 'CURSOR_NEXT_PAGE_2' ? page2Replies : page1Replies)
      );
    const nativeActionMock = vi
      .fn()
      .mockResolvedValue({ ok: true as const, channel: 'api' as const });

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        {
          '997001': { tweet: post1 },
          '997002': { tweet: post2 },
          '997003': { tweet: post3 },
          '997004': { tweet: post4 },
        },
        {
          cinema_op: { author: opAuthor },
          quoted_dev: { author: quoteAuthor },
          high_like_fan: { author: replyAuthor1 },
          media_sharer: { author: replyAuthor2 },
          link_poster: { author: replyAuthor3 },
        }
      );
    });

    const appView = await renderMounted(
      <ContentApp
        controller={controller}
        onQueryTweetDetail={queryDetailMock}
        onNativeTweetAction={nativeActionMock}
      />
    );

    // 1. Right-click directly on video -> opens Expanded Split-Theatre immediately with compact placeholder, portrait adaptive width, and strict on_demand (0 auto TweetDetail requests)!
    await act(async () => {
      vid997001.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
          clientX: 200,
          clientY: 200,
        })
      );
    });
    await flushUi();

    const win = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win).not.toBeNull();
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(win.getAttribute('data-split-layout')).toBe('side');
    expect(queryDetailMock).not.toHaveBeenCalled();

    const pipWrap = win.querySelector<HTMLElement>('[data-kxc-qp-pip="true"]')!;
    expect(pipWrap).not.toBeNull();
    expect(pipWrap.getAttribute('data-pip-size')).toBe('large');
    expect(pipWrap.getAttribute('data-pip-portrait')).toBe('true');

    // Compact 36px placeholder instead of giant 240px empty box!
    const placeholder = win.querySelector<HTMLElement>(
      '[data-kxc-qp-pip-placeholder="true"]'
    )!;
    expect(placeholder.getAttribute('data-placeholder-compact')).toBe('true');

    // Portrait 9:16 adapts right-panel width generously (>= 420px)
    const portraitSplitW = Number.parseInt(
      win.style.getPropertyValue('--kxc-qp-split-w'),
      10
    );
    expect(portraitSplitW).toBeGreaterThanOrEqual(420);

    // Volume slider & Copy Frame present in Video Theatre dock
    const volSlider = win.querySelector<HTMLInputElement>(
      '[data-kxc-qp-volume-slider="true"]'
    )!;
    expect(volSlider).not.toBeNull();
    expect(
      win.querySelector('[data-kxc-qp-pip-action="copy-frame"]')
    ).not.toBeNull();

    // Dragging the split resizer adjusts right-panel width and double-click resets it
    const resizer = win.querySelector<HTMLElement>(
      '[data-kxc-qp-split-resizer="true"]'
    )!;
    expect(resizer).not.toBeNull();
    await act(async () => {
      resizer.dispatchEvent(
        new MouseEvent('pointerdown', {
          button: 0,
          clientX: 800,
          bubbles: true,
        })
      );
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 700, bubbles: true })
      );
      window.dispatchEvent(
        new MouseEvent('pointerup', { clientX: 700, bubbles: true })
      );
    });
    await flushUi();
    expect(
      window.localStorage.getItem('kxc_qp_split_right_frac_v1')
    ).not.toBeNull();
    await act(async () => {
      resizer.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true })
      );
    });
    await flushUi();
    expect(
      window.localStorage.getItem('kxc_qp_split_right_frac_v1')
    ).toBeNull();

    // 2. Manual click "Load thread" -> replies appear, timestamp 01:23 seeks video, local filter chips filter cleanly, pagination loads page 2, and reply hover Like / Block work!
    await clickEl(win.querySelector('[data-kxc-qp-action="load-thread"]'));
    await flushUi();
    expect(queryDetailMock).toHaveBeenCalledWith(
      '997001',
      'manual',
      'cinema_op'
    );

    // Clickable video timestamp 01:23 (= 83s) inside reply seeks the modal video
    const tsBtn = win.querySelector<HTMLButtonElement>(
      '[data-kxc-qp-timestamp-sec="83"]'
    );
    expect(tsBtn).not.toBeNull();
    const modalVideo = win.querySelector<HTMLVideoElement>('video.kxc-qp-video')!;
    Object.defineProperty(modalVideo, 'duration', {
      value: 180,
      configurable: true,
    });
    await clickEl(tsBtn);
    await flushUi();
    expect(modalVideo.currentTime).toBe(83);

    // Local comment filter chips (0 extra API calls!)
    await clickEl(win.querySelector('[data-kxc-qp-reply-filter="top"]'));
    await flushUi();
    const topOrderIds = Array.from(
      win.querySelectorAll<HTMLElement>('[data-kxc-qp-reply-id]')
    ).map((el) => el.dataset.kxcQpReplyId);
    expect(topOrderIds[0]).toBe('997101');

    await clickEl(win.querySelector('[data-kxc-qp-reply-filter="op"]'));
    await flushUi();
    expect(
      Array.from(
        win.querySelectorAll<HTMLElement>('[data-kxc-qp-reply-id]')
      ).map((el) => el.dataset.kxcQpReplyId)
    ).toEqual(['997102']);

    await clickEl(win.querySelector('[data-kxc-qp-reply-filter="media"]'));
    await flushUi();
    expect(
      Array.from(
        win.querySelectorAll<HTMLElement>('[data-kxc-qp-reply-id]')
      ).map((el) => el.dataset.kxcQpReplyId)
    ).toEqual(['997103']);

    await clickEl(win.querySelector('[data-kxc-qp-reply-filter="links"]'));
    await flushUi();
    expect(
      Array.from(
        win.querySelectorAll<HTMLElement>('[data-kxc-qp-reply-id]')
      ).map((el) => el.dataset.kxcQpReplyId)
    ).toEqual(['997104']);

    await clickEl(win.querySelector('[data-kxc-qp-reply-filter="all"]'));
    await flushUi();

    // Manual pagination: "Load more purified replies" passes CURSOR_NEXT_PAGE_2 & appends 997105
    await clickEl(
      win.querySelector('[data-kxc-qp-action="load-more-replies"]')
    );
    await flushUi();
    expect(queryDetailMock).toHaveBeenCalledWith(
      '997001',
      'manual',
      'cinema_op',
      'CURSOR_NEXT_PAGE_2'
    );
    expect(win.querySelector('[data-kxc-qp-reply-id="997105"]')).not.toBeNull();
    // No next cursor on page 2 -> button hides cleanly
    expect(
      win.querySelector('[data-kxc-qp-action="load-more-replies"]')
    ).toBeNull();

    // Inline reply Like + Block author
    const replyLikeBtn = win.querySelector(
      '[data-kxc-qp-reply-id="997101"] [data-kxc-qp-reply-action="like"]'
    )!;
    await clickEl(replyLikeBtn);
    await flushUi();
    expect(nativeActionMock).toHaveBeenCalledWith('997101', 'favorite');
    expect(replyLikeBtn.getAttribute('aria-pressed')).toBe('true');

    const replyBlockBtn = win.querySelector(
      '[data-kxc-qp-reply-id="997104"] [data-kxc-qp-reply-action="block"]'
    )!;
    await clickEl(replyBlockBtn);
    await flushUi();
    // Replies by blocked author (88005: 997104 & 997105) immediately disappear!
    expect(win.querySelector('[data-kxc-qp-reply-id="997104"]')).toBeNull();
    expect(win.querySelector('[data-kxc-qp-reply-id="997105"]')).toBeNull();

    // 3. J stepping from Video Split-Theatre -> Post 2 (Photos) stays in Split-Theatre (Photo Theatre!), then J -> Post 3 (Text-only) cleanly exits Split-Theatre back to centered Quick Peek!
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'j', bubbles: true })
      );
    });
    await flushUi();
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(
      win.querySelector('[data-kxc-qp-photo-theatre-stage="true"]')
    ).not.toBeNull();
    expect(win.textContent).toContain('Two architecture diagrams');

    // ArrowRight in Photo Theatre advances to slide 2
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
    });
    await flushUi();
    expect(win.textContent).toContain('Slide 2');

    // Narrow viewport (< 1024px) switches Split-Theatre to top-stacked layout!
    Object.defineProperty(window, 'innerWidth', {
      value: 820,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    await flushUi();
    expect(win.getAttribute('data-split-layout')).toBe('stacked');
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    await flushUi();

    // J -> Post 3 (text-only) exits Split-Theatre cleanly
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'j', bubbles: true })
      );
    });
    await flushUi();
    expect(win.getAttribute('data-pip-split')).toBe('false');
    expect(win.textContent).toContain('Pure text post with zero media.');

    // J -> Post 4 (GIF) from text-only post AUTOMATICALLY re-opens Media Split-Theatre!
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'j', bubbles: true })
      );
    });
    await flushUi();
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(win.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();
    expect(win.textContent).toContain('Smooth GIF animation');

    // K -> Post 3 (text-only) -> K -> Post 2 (Photos) ALSO auto-opens Photo Split-Theatre!
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', bubbles: true })
      );
    });
    await flushUi();
    expect(win.getAttribute('data-pip-split')).toBe('false');
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', bubbles: true })
      );
    });
    await flushUi();
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(
      win.querySelector('[data-kxc-qp-photo-theatre-stage="true"]')
    ).not.toBeNull();

    // Close Quick Peek
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 4. Right-clicking 2nd quoted photo inside Post 1 opens Photo Split-Theatre on slide 2 while keeping outer Post 1 context on right!
    const qImg2 = document.getElementById('qimg-2')!;
    await act(async () => {
      qImg2.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const quoteWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(quoteWin.getAttribute('data-pip-split')).toBe('true');
    expect(quoteWin.textContent).toContain('Watch the keynote clip');
    expect(quoteWin.textContent).toContain('Second quoted slide');

    // Right-click on Photo Theatre stage closes entire Quick Peek in 1 step!
    await act(async () => {
      quoteWin
        .querySelector('[data-kxc-qp-photo-theatre-stage="true"]')!
        .dispatchEvent(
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

    // 5. Right-clicking GIF opens Split-Theatre directly!
    const gifEl = document.getElementById('gif-997004')!;
    await act(async () => {
      gifEl.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const gifWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(gifWin.getAttribute('data-pip-split')).toBe('true');
    expect(gifWin.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 6. On /status/997001 detail page: focal tweet itself passes through, while non-focal reply (997002) AND quoted post inside focal (997099) open Quick Peek / Split-Theatre!
    window.history.replaceState({}, '', '/cinema_op/status/997001');
    try {
      const focalTextEv = new MouseEvent('contextmenu', {
        button: 2,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        document
          .querySelector('#art-997001 [data-testid="tweetText"]')!
          .dispatchEvent(focalTextEv);
      });
      expect(focalTextEv.defaultPrevented).toBe(false);

      // Non-focal reply card (997002 photo 2) opens Photo Split-Theatre directly!
      const replyPhoto2 = document.getElementById('p2-img-2')!;
      const replyEv = new MouseEvent('contextmenu', {
        button: 2,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        replyPhoto2.dispatchEvent(replyEv);
      });
      await flushUi();
      expect(replyEv.defaultPrevented).toBe(true);
      const replyWin = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(replyWin.getAttribute('data-pip-split')).toBe('true');
      expect(replyWin.textContent).toContain('Slide 2');
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
      });
      await flushUi();

      // Quoted post photo inside focal tweet (997001 -> quote 997099) opens quoted tweet in Photo Split-Theatre!
      const focalQuoteEv = new MouseEvent('contextmenu', {
        button: 2,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        document.getElementById('qimg-1')!.dispatchEvent(focalQuoteEv);
      });
      await flushUi();
      expect(focalQuoteEv.defaultPrevented).toBe(true);
      const focalQuoteWin = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(focalQuoteWin.getAttribute('data-pip-split')).toBe('true');
      expect(focalQuoteWin.textContent).toContain('Original quoted photo post');
    } finally {
      window.history.replaceState({}, '', '/home');
    }
  });

  it('CR regressions: cleans up divider listeners on unmount, preserves OS PiP & handles failure, isolates reply-like race, updates reactive maxDuration, restores Undo reply block, excludes Link Card from /status quote detection, and protects Photo Theatre ALT scrolling/selection & pan clamping', async () => {
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 960,
      configurable: true,
    });
    const { snapshot } = await setupHarness();

    const opAuthor = makeAuthor('89001', 'cr_op', { name: 'CR OP' });
    const replyAuthor = makeAuthor('89002', 'cr_replier', {
      name: 'CR Replier',
    });

    const videoPost = makeTweet(
      '998001',
      opAuthor,
      'Check intro at 00:15 and fake late mark 12:30!',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/998001.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/998001/pu/vid/1280x720/short.mp4',
            width: 1280,
            height: 720,
          },
        ],
        quotedTweetId: '998099',
        // Deliberately omit quotedText to verify cold-start DOM text fallback on /status/:id
      }
    );

    const photoPost = makeTweet('998002', opAuthor, 'Photo with long ALT', {
      hasMedia: true,
      mediaItems: [
        {
          type: 'photo',
          url: 'https://pbs.twimg.com/media/CrAltPhoto?format=jpg&name=large',
          origUrl: 'https://pbs.twimg.com/media/CrAltPhoto?format=jpg&name=orig',
          width: 1600,
          height: 1000,
          alt: 'A very long accessible description that overflows the caption box so users need to scroll and copy it.',
        },
      ],
    });

    const reply1 = makeTweet('998101', replyAuthor, 'Reply to test like & undo block', {
      isReply: true,
      favoriteCount: 9,
    });

    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-998001">
          <a href="/cr_op/status/998001"><time>5m</time></a>
          <div data-testid="tweetText">Check intro at 00:15 and fake late mark 12:30!</div>
          <div data-testid="videoPlayer"><video id="vid-998001" src="blob:https://x.com/cr-hls-998001"></video></div>
          <div data-testid="card.wrapper">
            <div role="link" id="outer-link-card">External article card preview</div>
          </div>
          <div role="link" data-href="/cold_quote/status/998099" id="cold-quote-box">
            <div data-testid="tweetText">Cold-start quoted body from DOM</div>
          </div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-998002">
          <a href="/cr_op/status/998002"><time>4m</time></a>
          <div data-testid="tweetText">Photo with long ALT</div>
          <div data-testid="tweetPhoto"><img id="img-998002" src="https://pbs.twimg.com/media/CrAltPhoto?format=jpg&name=small" /></div>
        </article>
      </div>
      <video id="unrelated-os-pip-video" src="https://video.twimg.com/ext_tw_video/other.mp4"></video>
    `;

    const vidEl = document.getElementById('vid-998001') as HTMLVideoElement;
    // Start with duration = NaN and ready live MediaStream bridge to test both P2-1 & P1-3 (isSourceBridge OS PiP cleanup)
    Object.defineProperty(vidEl, 'duration', {
      value: Number.NaN,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(vidEl, 'readyState', {
      value: 4,
      configurable: true,
    });
    Object.defineProperty(vidEl, 'videoWidth', {
      value: 1280,
      configurable: true,
    });
    Object.defineProperty(vidEl, 'videoHeight', {
      value: 720,
      configurable: true,
    });
    const mockTrack = {
      readyState: 'live',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    (
      vidEl as HTMLVideoElement & {
        captureStream?: () => MediaStream;
      }
    ).captureStream = () =>
      ({
        getVideoTracks: () => [mockTrack],
        getTracks: () => [mockTrack],
      }) as unknown as MediaStream;
    const reqPipMock = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    const removeEvSpy = vi.spyOn(vidEl, 'removeEventListener');
    (
      vidEl as HTMLVideoElement & {
        requestPictureInPicture?: () => Promise<unknown>;
      }
    ).requestPictureInPicture = reqPipMock;

    // Pretend an unrelated video is currently playing in OS PiP (P1-3)
    const osPipVideo = document.getElementById(
      'unrelated-os-pip-video'
    ) as HTMLVideoElement;
    Object.defineProperty(osPipVideo, 'paused', {
      value: false,
      configurable: true,
    });
    const osPipPauseSpy = vi.spyOn(osPipVideo, 'pause').mockImplementation(() => {});
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: osPipVideo,
      configurable: true,
    });

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    controller.setViewer('999000');

    type NativeActionResult =
      | { ok: true; channel: 'api' | 'dom' }
      | { ok: false; error: string };
    let resolveDeferredLike: ((val: NativeActionResult) => void) | null = null;
    const nativeActionMock = vi.fn(
      (tweetId: string, action: string) =>
        new Promise<NativeActionResult>((resolve) => {
          if (tweetId === '998101' && action === 'favorite') {
            resolveDeferredLike = resolve;
          } else {
            resolve({ ok: true, channel: 'api' });
          }
        })
    );
    const queryTweetDetailMock = vi.fn(
      async (tweetId: string): Promise<QuickPeekThreadResult> => ({
        focalTweetId: tweetId,
        focalTweet: tweetId === '998001' ? videoPost : photoPost,
        selfThread: [],
        cleanReplies: tweetId === '998001' ? [reply1] : [],
        hiddenReplies: [],
        totalHiddenCount: 0,
        fetchedAt: Date.now(),
      })
    );

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        {
          '998001': { tweet: videoPost },
          '998002': { tweet: photoPost },
        },
        {
          cr_op: { author: opAuthor },
          cr_replier: { author: replyAuthor },
        }
      );
    });

    const appView = await renderMounted(
      <ContentApp
        controller={controller}
        onQueryTweetDetail={queryTweetDetailMock}
        onNativeTweetAction={nativeActionMock}
      />
    );
    await flushUi();

    try {
      // 1. Open Video Split-Theatre -> unrelated OS PiP video must NOT be paused (P1-3)
      await act(async () => {
        vidEl.dispatchEvent(
          new MouseEvent('contextmenu', {
            button: 2,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      await flushUi();
      expect(osPipPauseSpy).not.toHaveBeenCalled();

      const win = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(win.getAttribute('data-pip-split')).toBe('true');

      // 2. P2-1: Reactive maxVideoDurationSec updates when durationchange/loadedmetadata fires (30s video hides 12:30 chip, keeps 00:15 chip)
      Object.defineProperty(vidEl, 'duration', {
        value: 30,
        writable: true,
        configurable: true,
      });
      await act(async () => {
        vidEl.dispatchEvent(new Event('durationchange'));
      });
      await flushUi();
      expect(
        win.querySelector('[data-kxc-qp-timestamp-sec="15"]')
      ).not.toBeNull();
      expect(win.querySelector('[data-kxc-qp-timestamp-sec="750"]')).toBeNull();

      // 3. P1-3: OS PiP rejection cleans up leavepictureinpicture listener cleanly
      const osPipBtn = win.querySelector('[data-kxc-qp-pip-action="os-pip"]')!;
      await clickEl(osPipBtn);
      await flushUi();
      expect(reqPipMock).toHaveBeenCalledTimes(1);
      expect(removeEvSpy).toHaveBeenCalledWith(
        'leavepictureinpicture',
        expect.any(Function)
      );

      // 4. P2-2: Reply inline Block hides reply, and Undo (removing UID from store config.localBlocklistUids) immediately restores it!
      await clickEl(win.querySelector('[data-kxc-qp-action="load-thread"]'));
      await flushUi();
      expect(win.querySelector('[data-kxc-qp-reply-id="998101"]')).not.toBeNull();

      await clickEl(
        win.querySelector(
          '[data-kxc-qp-reply-id="998101"] [data-kxc-qp-reply-action="block"]'
        )
      );
      await flushUi();
      expect(win.querySelector('[data-kxc-qp-reply-id="998101"]')).toBeNull();

      // Simulate store committing block.start -> localBlocklistUids includes '89002'
      const cfgWithBlock: FilterConfig = {
        ...getState().data!.config,
        localBlocklistUids: {
          '89002': {
            uid: '89002',
            screenName: 'cr_replier',
            addedAt: Date.now(),
          },
        },
      };
      await writeConfig(cfgWithBlock);
      await act(async () => {
        await reload();
      });
      await flushUi();
      expect(win.querySelector('[data-kxc-qp-reply-id="998101"]')).toBeNull();

      // Simulate Undo (`block.undo`) removing '89002' from localBlocklistUids -> reply immediately reappears!
      await writeConfig({
        ...cfgWithBlock,
        localBlocklistUids: {},
      });
      await act(async () => {
        await reload();
      });
      await flushUi();
      expect(win.querySelector('[data-kxc-qp-reply-id="998101"]')).not.toBeNull();

      // 5. P1-4: Click Like on reply 998101 (in-flight), step to Post 2 via J, then fail the old Like request -> Post 2 must NOT show stale rollback error toast!
      const replyLikeBtn = win.querySelector(
        '[data-kxc-qp-reply-id="998101"] [data-kxc-qp-reply-action="like"]'
      )!;
      await clickEl(replyLikeBtn);
      await flushUi();
      expect(resolveDeferredLike).not.toBeNull();

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'j', bubbles: true })
        );
      });
      await flushUi();
      expect(win.textContent).toContain('Photo with long ALT');

      await act(async () => {
        resolveDeferredLike!({ ok: false, error: 'stale post 1 failure' });
        await Promise.resolve();
      });
      await flushUi();
      expect(appView.container.textContent).not.toContain(
        'stale post 1 failure'
      );

      // 6. P2-4: Photo Theatre allows wheel scroll inside scrollable ALT caption, keeps window open on right-click with selected ALT text, and clamps extreme pan drag!
      const altEl = win.querySelector<HTMLElement>('.kxc-qp-theatre-alt-caption')!;
      expect(altEl).not.toBeNull();
      Object.defineProperty(altEl, 'scrollHeight', {
        value: 140,
        configurable: true,
      });
      Object.defineProperty(altEl, 'clientHeight', {
        value: 54,
        configurable: true,
      });
      const altWheel = new WheelEvent('wheel', {
        deltaY: 48,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        altEl.dispatchEvent(altWheel);
      });
      await flushUi();
      expect(altWheel.defaultPrevented).toBe(false);
      expect(
        win.querySelector('[data-kxc-qp-photo-action="zoom-reset"]')?.textContent
      ).toContain('100%');

      const getSelSpy = vi
        .spyOn(window, 'getSelection')
        .mockReturnValue({
          isCollapsed: false,
          toString: () => 'accessible description',
        } as unknown as Selection);
      await act(async () => {
        altEl.dispatchEvent(
          new MouseEvent('contextmenu', {
            button: 2,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      await flushUi();
      getSelSpy.mockRestore();
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).not.toBeNull();

      // Zoom in to 200% and try dragging far off-screen (+9999px) -> pan is clamped!
      await clickEl(win.querySelector('[data-kxc-qp-photo-action="zoom-in"]'));
      await clickEl(win.querySelector('[data-kxc-qp-photo-action="zoom-in"]'));
      await flushUi();
      const screenEl = win.querySelector<HTMLElement>(
        '.kxc-qp-photo-theatre-screen'
      )!;
      vi.spyOn(screenEl, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 600,
        bottom: 500,
        width: 600,
        height: 500,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      await act(async () => {
        screenEl.dispatchEvent(
          new MouseEvent('pointerdown', {
            button: 0,
            clientX: 100,
            clientY: 100,
            bubbles: true,
          })
        );
        screenEl.dispatchEvent(
          new MouseEvent('pointermove', {
            clientX: 10_000,
            clientY: 10_000,
            bubbles: true,
          })
        );
        screenEl.dispatchEvent(
          new MouseEvent('pointerup', {
            clientX: 10_000,
            clientY: 10_000,
            bubbles: true,
          })
        );
      });
      await flushUi();
      const imgTransform =
        win.querySelector<HTMLImageElement>('.kxc-qp-photo-theatre-img')?.style
          .transform ?? '';
      const panMatch = imgTransform.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/);
      expect(panMatch).not.toBeNull();
      expect(Math.abs(Number(panMatch![1]))).toBeLessThanOrEqual(400);
      expect(Math.abs(Number(panMatch![2]))).toBeLessThanOrEqual(400);

      // 7. P1-2: Unmounting Quick Peek mid-divider drag removes global window listeners cleanly
      const divider = appView.container.querySelector<HTMLElement>(
        '[data-kxc-qp-split-resizer="true"]'
      )!;
      await act(async () => {
        divider.dispatchEvent(
          new MouseEvent('pointerdown', {
            button: 0,
            clientX: 700,
            bubbles: true,
          })
        );
      });
      // Close Quick Peek via Escape WITHOUT releasing pointer
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
      });
      await flushUi();
      window.localStorage.removeItem('kxc_qp_split_right_frac_v1');
      await act(async () => {
        window.dispatchEvent(
          new MouseEvent('pointermove', { clientX: 610, bubbles: true })
        );
        window.dispatchEvent(
          new MouseEvent('pointerup', { clientX: 610, bubbles: true })
        );
      });
      expect(
        window.localStorage.getItem('kxc_qp_split_right_frac_v1')
      ).toBeNull();

      // 8. P2-3: On /status/998001, outer focal Link Card (`card.wrapper`) is NOT intercepted as a quote,
      // while cold-start quoted tweet without cached quotedText extracts fallback text from DOM!
      window.history.replaceState({}, '', '/cr_op/status/998001');
      const cardEv = new MouseEvent('contextmenu', {
        button: 2,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        document.getElementById('outer-link-card')!.dispatchEvent(cardEv);
      });
      await flushUi();
      expect(cardEv.defaultPrevented).toBe(false);
      expect(
        appView.container.querySelector('[data-kxc-quick-peek="true"]')
      ).toBeNull();

      const coldQuoteEv = new MouseEvent('contextmenu', {
        button: 2,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        document.getElementById('cold-quote-box')!.dispatchEvent(coldQuoteEv);
      });
      await flushUi();
      expect(coldQuoteEv.defaultPrevented).toBe(true);
      const coldWin = appView.container.querySelector<HTMLElement>(
        '[data-kxc-quick-peek="true"]'
      )!;
      expect(coldWin.textContent).toContain('Cold-start quoted body from DOM');
    } finally {
      window.history.replaceState({}, '', '/home');
      Object.defineProperty(document, 'pictureInPictureElement', {
        value: null,
        configurable: true,
      });
      Object.defineProperty(document, 'pictureInPictureEnabled', {
        value: false,
        configurable: true,
      });
    }
  });

  it('keeps Video Split-Theatre latched across delayed TweetDetail hydration (videoUrl/type/photo+video reorder/RT unwrap) and suppresses background non-focus bridged video focus-steal', async () => {
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 960,
      configurable: true,
    });
    const { snapshot } = await setupHarness();

    const rtAuthor = makeAuthor('89101', 'rt_sharer', { name: 'RT Sharer' });
    const origAuthor = makeAuthor('89102', 'orig_creator', {
      name: 'Orig Creator',
    });
    const quoteAuthor = makeAuthor('89103', 'quote_creator', {
      name: 'Quote Creator',
    });

    // Post A: Cold-start DOM-fallback video (no videoUrl yet, video at idx=0 before photo)
    const coldPost = makeTweet('999101', rtAuthor, 'Cold-start MSE video', {
      hasMedia: true,
      mediaItems: [
        {
          type: 'video',
          url: 'https://pbs.twimg.com/ext_tw_video_thumb/999101.jpg',
        },
        {
          type: 'photo',
          url: 'https://pbs.twimg.com/media/ColdPhoto1?format=jpg&name=large',
        },
      ],
    });

    // Post B: Dual-video post (Main Video + Quoted Video both live-capturable on X timeline)
    const dualPost = makeTweet('999102', origAuthor, 'Check out this quoted clip', {
      hasMedia: true,
      mediaItems: [
        {
          type: 'video',
          url: 'https://pbs.twimg.com/ext_tw_video_thumb/999102_main.jpg',
          videoUrl:
            'https://video.twimg.com/ext_tw_video/999102/pu/vid/1280x720/main.mp4',
        },
      ],
      quotedTweetId: '999199',
      quotedAuthor: quoteAuthor,
      quotedText: 'Quoted video clip',
      quotedMediaItems: [
        {
          type: 'video',
          url: 'https://pbs.twimg.com/ext_tw_video_thumb/999199_quote.jpg',
          videoUrl:
            'https://video.twimg.com/ext_tw_video/999199/pu/vid/1280x720/quote.mp4',
        },
      ],
    });

    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999101">
          <a href="/rt_sharer/status/999101"><time>2m</time></a>
          <div data-testid="tweetText">Cold-start MSE video</div>
          <div data-testid="videoPlayer"><video id="vid-999101" src="blob:https://x.com/cold-hls-999101" poster="https://pbs.twimg.com/ext_tw_video_thumb/999101.jpg"></video></div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999102">
          <a href="/orig_creator/status/999102"><time>1m</time></a>
          <div data-testid="tweetText">Check out this quoted clip</div>
          <div data-testid="videoPlayer"><video id="vid-999102-main" src="blob:https://x.com/main-hls-999102"></video></div>
          <div role="link" data-href="/quote_creator/status/999199">
            <article>
              <a href="/quote_creator/status/999199">5m</a>
              <div data-testid="videoPlayer"><video id="vid-999102-quote" src="blob:https://x.com/quote-hls-999199"></video></div>
            </article>
          </div>
        </article>
      </div>
    `;

    const attachLiveBridgeMocks = (
      el: HTMLVideoElement,
      initialPaused = false
    ) => {
      let pausedState = initialPaused;
      Object.defineProperty(el, 'readyState', { value: 4, configurable: true });
      Object.defineProperty(el, 'videoWidth', {
        value: 1280,
        configurable: true,
      });
      Object.defineProperty(el, 'videoHeight', {
        value: 720,
        configurable: true,
      });
      Object.defineProperty(el, 'paused', {
        get: () => pausedState,
        configurable: true,
      });
      const pauseSpy = vi.spyOn(el, 'pause').mockImplementation(() => {
        pausedState = true;
      });
      vi.spyOn(el, 'play').mockImplementation(() => {
        pausedState = false;
        return Promise.resolve();
      });
      const track = {
        readyState: 'live',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
      (
        el as HTMLVideoElement & { captureStream?: () => MediaStream }
      ).captureStream = () =>
        ({
          getVideoTracks: () => [track],
          getTracks: () => [track],
        }) as unknown as MediaStream;
      return {
        pauseSpy,
        forceBackgroundPlay: () => {
          pausedState = false;
          el.dispatchEvent(new Event('play'));
          el.dispatchEvent(new Event('timeupdate'));
        },
      };
    };

    const coldVidEl = document.getElementById('vid-999101') as HTMLVideoElement;
    attachLiveBridgeMocks(coldVidEl, false);

    const mainVidEl = document.getElementById(
      'vid-999102-main'
    ) as HTMLVideoElement;
    const mainCtl = attachLiveBridgeMocks(mainVidEl, false);

    const quoteVidEl = document.getElementById(
      'vid-999102-quote'
    ) as HTMLVideoElement;
    attachLiveBridgeMocks(quoteVidEl, false);

    let resolveHydration: ((res: QuickPeekThreadResult) => void) | null = null;
    const queryDetailMock = vi.fn(
      (tweetId: string) =>
        new Promise<QuickPeekThreadResult>((resolve) => {
          if (tweetId === '999101') {
            resolveHydration = resolve;
          } else {
            resolve({
              focalTweetId: tweetId,
              selfThread: [],
              cleanReplies: [],
              hiddenReplies: [],
              totalHiddenCount: 0,
              fetchedAt: Date.now(),
            });
          }
        })
    );

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    controller.setViewer('999000');

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        {
          '999101': { tweet: coldPost },
          '999102': { tweet: dualPost },
        },
        {
          rt_sharer: { author: rtAuthor },
          orig_creator: { author: origAuthor },
          quote_creator: { author: quoteAuthor },
        }
      );
    });

    const appView = await renderMounted(
      <ContentApp controller={controller} onQueryTweetDetail={queryDetailMock} />
    );
    await flushUi();

    // 1. Right-click cold-start video -> enters Expanded Split-Theatre immediately and auto-triggers TweetDetail hydration
    await act(async () => {
      coldVidEl.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const win = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(win.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();
    expect(resolveHydration).not.toBeNull();

    // Delayed TweetDetail arrives: adds videoUrl, flips type video->animated_gif, reorders [photo, video] (idx 0 -> 1), AND unwraps retweetedTweetId!
    await act(async () => {
      resolveHydration!({
        focalTweetId: '999101',
        focalTweet: makeTweet('999101', rtAuthor, 'Cold-start MSE video', {
          retweetedTweetId: '999888',
          retweetedAuthor: origAuthor,
          retweetedText: 'Unwrapped original video post',
          hasMedia: true,
          mediaItems: [
            {
              type: 'photo',
              url: 'https://pbs.twimg.com/media/ColdPhoto1?format=jpg&name=large',
            },
            {
              type: 'animated_gif',
              url: 'https://pbs.twimg.com/ext_tw_video_thumb/999101.jpg',
              videoUrl:
                'https://video.twimg.com/tweet_video/999101_hydrated.mp4',
            },
          ],
        }),
        selfThread: [],
        cleanReplies: [],
        hiddenReplies: [],
        totalHiddenCount: 0,
        fetchedAt: Date.now(),
      });
    });
    await flushUi();

    // Video Split-Theatre MUST remain latched — never snapped back to inline mode!
    expect(win.getAttribute('data-pip-split')).toBe('true');
    expect(win.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();
    expect(win.textContent).toContain('Unwrapped original video post');

    // Close Quick Peek
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 2. Dual-video post: right-click Quoted Video -> Main Video is paused and background timeline play/timeupdate NEVER steals Split-Theatre focus!
    await act(async () => {
      quoteVidEl.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const dualWin = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(dualWin.getAttribute('data-pip-split')).toBe('true');
    expect(mainCtl.pauseSpy).toHaveBeenCalled();

    // Simulate X's background timeline trying to auto-resume Main Video 2s later
    await act(async () => {
      mainCtl.forceBackgroundPlay();
    });
    await flushUi();

    // Quoted Video MUST stay in Split-Theatre and Main Video gets re-paused silently!
    expect(dualWin.getAttribute('data-pip-split')).toBe('true');
    expect(dualWin.querySelector('[data-kxc-qp-pip="true"]')).not.toBeNull();
    expect(mainVidEl.paused).toBe(true);
  });

  it('CR2 regressions: multi-video Split-Theatre works with theatreAutoUnmute=false, mixed photo+video does not auto-play video behind Photo Theatre, reply short video does not clobber focal maxVideoDurationSec, cold-start DOM quoted media opens Split-Theatre, and ArrowRight resets Photo Theatre dragRef', async () => {
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 960,
      configurable: true,
    });
    const { snapshot } = await setupHarness({
      quickPeek: {
        enabled: true,
        replyLoadMode: 'on_demand',
        theatreAutoUnmute: false,
      },
    });

    const author = makeAuthor('89201', 'cr2_author', { name: 'CR2 Author' });
    const replier = makeAuthor('89202', 'cr2_replier', { name: 'CR2 Replier' });

    // Post 1: Multi-video post (V0 + V1) + text timestamp 01:23 (83s)
    const multiVidPost = makeTweet(
      '999201',
      author,
      'Compare clip 1 and clip 2, highlight at 01:23!',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/999201_v0.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/999201/pu/vid/1280x720/v0.mp4',
          },
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/999201_v1.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/999201/pu/vid/1280x720/v1.mp4',
          },
        ],
      }
    );

    // Post 2: Mixed [photo1, photo2, video] post (for P1-2 & P2-2)
    const mixedPost = makeTweet(
      '999202',
      author,
      'Two slides plus a walkthrough video',
      {
        hasMedia: true,
        mediaItems: [
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/Cr2Slide1?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/Cr2Slide1?format=jpg&name=orig',
            width: 1600,
            height: 900,
          },
          {
            type: 'photo',
            url: 'https://pbs.twimg.com/media/Cr2Slide2?format=jpg&name=large',
            origUrl:
              'https://pbs.twimg.com/media/Cr2Slide2?format=jpg&name=orig',
            width: 1600,
            height: 900,
          },
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/999202_v0.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/999202/pu/vid/1280x720/walk.mp4',
          },
        ],
      }
    );

    // Reply containing a short 5s video (P1-3)
    const shortReply = makeTweet(
      '999250',
      replier,
      'Here is a 5s reaction clip (also check 01:23 above)',
      {
        isReply: true,
        hasMedia: true,
        mediaItems: [
          {
            type: 'video',
            url: 'https://pbs.twimg.com/ext_tw_video_thumb/999250_short.jpg',
            videoUrl:
              'https://video.twimg.com/ext_tw_video/999250/pu/vid/720x720/short5s.mp4',
          },
        ],
      }
    );

    // Post 3 is deliberately NOT ingested into controller -> pure cold-start DOM fallback with quoted photo (P2-1)!
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999201">
          <a href="/cr2_author/status/999201"><time>5m</time></a>
          <div data-testid="tweetText">Compare clip 1 and clip 2, highlight at 01:23!</div>
          <div data-testid="videoPlayer"><video id="mv-v0" src="https://video.twimg.com/ext_tw_video/999201/pu/vid/1280x720/v0.mp4"></video></div>
          <div data-testid="videoPlayer"><video id="mv-v1" src="https://video.twimg.com/ext_tw_video/999201/pu/vid/1280x720/v1.mp4"></video></div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999202">
          <a href="/cr2_author/status/999202"><time>4m</time></a>
          <div data-testid="tweetText">Two slides plus a walkthrough video</div>
          <div data-testid="tweetPhoto"><img id="mix-img-1" src="https://pbs.twimg.com/media/Cr2Slide1?format=jpg&name=small" /></div>
          <div data-testid="tweetPhoto"><img id="mix-img-2" src="https://pbs.twimg.com/media/Cr2Slide2?format=jpg&name=small" /></div>
          <div data-testid="videoPlayer"><video id="mix-vid" src="https://video.twimg.com/ext_tw_video/999202/pu/vid/1280x720/walk.mp4"></video></div>
        </article>
      </div>
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999203">
          <div data-testid="User-Name"><span>@cold_outer</span></div>
          <a href="/cold_outer/status/999203"><time>2m</time></a>
          <div data-testid="tweetText">Cold-start outer post quoting a photo</div>
          <div role="link" data-href="/cold_quoted/status/999299">
            <div data-testid="tweetText">Cold-start quoted photo post</div>
            <div data-testid="tweetPhoto"><img id="cold-q-img" src="https://pbs.twimg.com/media/ColdQuotePic?format=jpg&name=small" alt="Cold quote pic" /></div>
          </div>
        </article>
      </div>
    `;

    const queryDetailMock = vi.fn(
      async (tweetId: string): Promise<QuickPeekThreadResult> => ({
        focalTweetId: tweetId,
        selfThread: [],
        cleanReplies: tweetId === '999201' ? [shortReply] : [],
        hiddenReplies: [],
        totalHiddenCount: 0,
        fetchedAt: Date.now(),
      })
    );

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    controller.setViewer('999000');

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        {
          '999201': { tweet: multiVidPost },
          '999202': { tweet: mixedPost },
        },
        { cr2_author: { author }, cr2_replier: { author: replier } }
      );
    });

    const appView = await renderMounted(
      <ContentApp controller={controller} onQueryTweetDetail={queryDetailMock} />
    );
    await flushUi();

    // 1. P1-1: Right-click V1 (2nd video) with theatreAutoUnmute=false -> V1 opens & stays latched in Split-Theatre, V0 does NOT autoplay or steal focus!
    const v1El = document.getElementById('mv-v1') as HTMLVideoElement;
    await act(async () => {
      v1El.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const win1 = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win1.getAttribute('data-pip-split')).toBe('true');
    const modalVideos = Array.from(
      win1.querySelectorAll<HTMLVideoElement>('video.kxc-qp-video')
    );
    expect(modalVideos).toHaveLength(2);
    // V0 must NOT have autoPlay; V1 MUST have autoPlay AND be the sticky PiP video!
    expect(modalVideos[0]!.autoplay).toBe(false);
    expect(modalVideos[1]!.autoplay).toBe(true);
    expect(modalVideos[1]!.closest('[data-kxc-qp-pip="true"]')).not.toBeNull();
    expect(modalVideos[0]!.closest('[data-kxc-qp-pip="true"]')).toBeNull();

    // 2. P1-3: Focal V1 has duration=600s; loading replies adds a 5s reply video -> focal 01:23 (83s) timestamp chip MUST stay clickable!
    Object.defineProperty(modalVideos[1]!, 'duration', {
      value: 600,
      configurable: true,
    });
    await act(async () => {
      modalVideos[1]!.dispatchEvent(new Event('loadedmetadata'));
    });
    await flushUi();
    expect(win1.querySelector('[data-kxc-qp-timestamp-sec="83"]')).not.toBeNull();

    await clickEl(win1.querySelector('[data-kxc-qp-action="load-thread"]'));
    await flushUi();
    const replyVideo = win1.querySelector<HTMLVideoElement>(
      '[data-kxc-qp-reply-id="999250"] video.kxc-qp-video'
    )!;
    expect(replyVideo).not.toBeNull();
    Object.defineProperty(replyVideo, 'duration', {
      value: 5,
      configurable: true,
    });
    await act(async () => {
      replyVideo.dispatchEvent(new Event('loadedmetadata'));
    });
    await flushUi();
    // 5s reply video MUST NOT overwrite 600s active focal video duration!
    expect(win1.querySelector('[data-kxc-qp-timestamp-sec="83"]')).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 3. P1-2 + P2-2: Right-click photo on mixed [photo1, photo2, video] post -> Photo Split-Theatre opens, inline video does NOT autoplay,
    // and pressing ArrowRight mid-drag clears dragRef so slide 2 stays centered (0px, 0px)!
    const mixImg1 = document.getElementById('mix-img-1')!;
    await act(async () => {
      mixImg1.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const win2 = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win2.getAttribute('data-pip-split')).toBe('true');
    expect(
      win2.querySelector('[data-kxc-qp-photo-theatre-stage="true"]')
    ).not.toBeNull();
    const inlineMixVideo = win2.querySelector<HTMLVideoElement>(
      'video.kxc-qp-video'
    )!;
    expect(inlineMixVideo.autoplay).toBe(false);

    // Zoom in, start dragging slide 1 WITHOUT releasing pointer, press ArrowRight -> move mouse -> slide 2 must remain un-panned!
    await clickEl(win2.querySelector('[data-kxc-qp-photo-action="zoom-in"]'));
    await flushUi();
    const screenEl = win2.querySelector<HTMLElement>(
      '.kxc-qp-photo-theatre-screen'
    )!;
    await act(async () => {
      screenEl.dispatchEvent(
        new MouseEvent('pointerdown', {
          button: 0,
          clientX: 100,
          clientY: 100,
          bubbles: true,
        })
      );
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
    });
    await flushUi();
    await act(async () => {
      screenEl.dispatchEvent(
        new MouseEvent('pointermove', {
          clientX: 350,
          clientY: 280,
          bubbles: true,
        })
      );
    });
    await flushUi();
    const slide2Img = win2.querySelector<HTMLImageElement>(
      '.kxc-qp-photo-theatre-img'
    )!;
    expect(slide2Img.style.transform).toMatch(
      /translate3d\(0px,\s*0px,\s*0(?:px)?\)/
    );

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();

    // 4. P2-1: Cold-start un-ingested DOM post with quoted photo -> right-clicking quoted photo opens Photo Split-Theatre directly!
    const coldQImg = document.getElementById('cold-q-img')!;
    await act(async () => {
      coldQImg.dispatchEvent(
        new MouseEvent('contextmenu', {
          button: 2,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await flushUi();
    const win3 = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win3.getAttribute('data-pip-split')).toBe('true');
    expect(
      win3.querySelector('[data-kxc-qp-photo-theatre-stage="true"]')
    ).not.toBeNull();
    expect(win3.textContent).toContain('Cold quote pic');
  });

  it('ends Split-Theatre divider drag cleanly when pointerup bubbles through dialog stopPropagation, persists ratio across reopens, guards closeOnMouseLeave mid-drag, and ends on unpressed mouse move', async () => {
    window.localStorage.removeItem('kxc_qp_split_right_frac_v1');
    Object.defineProperty(window, 'innerWidth', {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 960,
      configurable: true,
    });
    const { snapshot } = await setupHarness({
      quickPeek: {
        enabled: true,
        replyLoadMode: 'on_demand',
        closeOnMouseLeave: true,
      },
    });

    const author = makeAuthor('89301', 'split_author', { name: 'Split Author' });
    const photoPost = makeTweet('999301', author, 'Split divider drag test', {
      hasMedia: true,
      mediaItems: [
        {
          type: 'photo',
          url: 'https://pbs.twimg.com/media/SplitDrag1?format=jpg&name=large',
          origUrl: 'https://pbs.twimg.com/media/SplitDrag1?format=jpg&name=orig',
          width: 1600,
          height: 900,
        },
      ],
    });

    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet" id="art-999301">
          <a href="/split_author/status/999301"><time>1m</time></a>
          <div data-testid="tweetText">Split divider drag test</div>
          <div data-testid="tweetPhoto"><img id="split-drag-img" src="https://pbs.twimg.com/media/SplitDrag1?format=jpg&name=small" /></div>
        </article>
      </div>
    `;

    const controller = new DomController('', () => true);
    activeControllers.push(controller);
    controller.setViewer('999000');

    await act(async () => {
      controller.update(await readConfig(), snapshot);
      controller.ingest(
        { '999301': { tweet: photoPost } },
        { split_author: { author } }
      );
    });

    const appView = await renderMounted(<ContentApp controller={controller} />);
    await flushUi();

    const openSplitQuickPeek = async () => {
      const img = document.getElementById('split-drag-img')!;
      await act(async () => {
        img.dispatchEvent(
          new MouseEvent('contextmenu', {
            button: 2,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      await flushUi();
    };

    await openSplitQuickPeek();
    const win1 = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win1.getAttribute('data-pip-split')).toBe('true');

    const resizer1 = win1.querySelector<HTMLElement>(
      '[data-kxc-qp-split-resizer="true"]'
    )!;
    expect(resizer1).not.toBeNull();

    // 1. Start dragging on resizer; mouseenter + mouseleave mid-drag MUST NOT close Quick Peek
    await act(async () => {
      win1.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      resizer1.dispatchEvent(
        new MouseEvent('pointerdown', {
          button: 0,
          clientX: 900,
          bubbles: true,
        })
      );
    });
    await flushUi();
    expect(win1.getAttribute('data-split-dragging')).toBe('true');

    await act(async () => {
      win1.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      await new Promise((r) => setTimeout(r, 280));
    });
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).not.toBeNull();

    // 2. Drag to clientX=760 and release pointerup DIRECTLY ON resizer (bubbles through dialog onPointerUp stopPropagation!)
    await act(async () => {
      resizer1.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 760, bubbles: true })
      );
      resizer1.dispatchEvent(
        new MouseEvent('pointerup', { button: 0, clientX: 760, bubbles: true })
      );
    });
    await flushUi();

    expect(win1.getAttribute('data-split-dragging')).toBeNull();
    const committedWidth = win1.style.getPropertyValue('--kxc-qp-split-w');
    expect(committedWidth).toBe('652px');
    const savedRaw = window.localStorage.getItem('kxc_qp_split_right_frac_v1');
    expect(savedRaw).not.toBeNull();
    expect(Number(savedRaw)).toBeCloseTo(652 / 1400, 3);

    // 3. Moving pointer after release MUST NOT keep dragging the divider
    await act(async () => {
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 1020, bubbles: true })
      );
    });
    await flushUi();
    expect(win1.style.getPropertyValue('--kxc-qp-split-w')).toBe('652px');

    // 4. Close and reopen Quick Peek -> saved split width MUST be restored!
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    await flushUi();
    expect(
      appView.container.querySelector('[data-kxc-quick-peek="true"]')
    ).toBeNull();

    await openSplitQuickPeek();
    const win2 = appView.container.querySelector<HTMLElement>(
      '[data-kxc-quick-peek="true"]'
    )!;
    expect(win2.style.getPropertyValue('--kxc-qp-split-w')).toBe('652px');

    // 5. Safety net: if pointerup was missed, an unpressed mouse pointermove (pointerType='mouse', buttons=0) ends drag & commits!
    const resizer2 = win2.querySelector<HTMLElement>(
      '[data-kxc-qp-split-resizer="true"]'
    )!;
    await act(async () => {
      resizer2.dispatchEvent(
        new MouseEvent('pointerdown', {
          button: 0,
          clientX: 760,
          bubbles: true,
        })
      );
      const moveDrag = new MouseEvent('pointermove', {
        clientX: 840,
        buttons: 1,
        bubbles: true,
      });
      Object.defineProperty(moveDrag, 'pointerType', { value: 'mouse' });
      resizer2.dispatchEvent(moveDrag);

      const moveUnpressed = new MouseEvent('pointermove', {
        clientX: 1000,
        buttons: 0,
        bubbles: true,
      });
      Object.defineProperty(moveUnpressed, 'pointerType', { value: 'mouse' });
      window.dispatchEvent(moveUnpressed);
    });
    await flushUi();
    expect(win2.getAttribute('data-split-dragging')).toBeNull();
    // Width must stay at clientX=840 (572px), NOT jump to clientX=1000!
    expect(win2.style.getPropertyValue('--kxc-qp-split-w')).toBe('572px');
    expect(
      Number(window.localStorage.getItem('kxc_qp_split_right_frac_v1'))
    ).toBeCloseTo(572 / 1400, 3);

    // 6. Micro-jitter click (<3px) after reset MUST NOT lock out auto-width or write localStorage
    await act(async () => {
      resizer2.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true })
      );
    });
    await flushUi();
    expect(window.localStorage.getItem('kxc_qp_split_right_frac_v1')).toBeNull();
    await act(async () => {
      resizer2.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 760, bubbles: true })
      );
      resizer2.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 761, bubbles: true })
      );
      resizer2.dispatchEvent(
        new MouseEvent('pointerup', { button: 0, clientX: 761, bubbles: true })
      );
    });
    await flushUi();
    expect(window.localStorage.getItem('kxc_qp_split_right_frac_v1')).toBeNull();

    // 7. Wide screen (2560px): allows dragging right panel below 605px (e.g. 482px) & matches rendered clamp
    Object.defineProperty(window, 'innerWidth', {
      value: 2560,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    await flushUi();
    await act(async () => {
      resizer2.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 1900, bubbles: true })
      );
      resizer2.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 2050, bubbles: true })
      );
      resizer2.dispatchEvent(
        new MouseEvent('pointerup', { button: 0, clientX: 2050, bubbles: true })
      );
    });
    await flushUi();
    // rightEdge = 2540, desiredRight = 2540 - 2050 - 8 = 482px (0.1913 of 2520)
    expect(win2.style.getPropertyValue('--kxc-qp-split-w')).toBe('482px');
    expect(
      Number(window.localStorage.getItem('kxc_qp_split_right_frac_v1'))
    ).toBeCloseTo(482 / 2520, 3);

    // 8. Resizing window below 1024px (side -> stacked) mid-drag cleans up dragging state & listeners
    await act(async () => {
      resizer2.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 2050, bubbles: true })
      );
    });
    await flushUi();
    expect(win2.getAttribute('data-split-dragging')).toBe('true');

    Object.defineProperty(window, 'innerWidth', {
      value: 900,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    await flushUi();
    expect(win2.getAttribute('data-split-dragging')).toBeNull();
  });
});

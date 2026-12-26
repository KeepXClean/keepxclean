import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultConfig,
  createDefaultCrowdSnapshot,
  evaluateAuthorProfile,
  evaluateTweet,
  OFFICIAL_GROK_UID,
  RULE_PACK_FORMAT,
  SlidingWindowTracker,
  ThreadDuplicateTracker,
  type ExtractedAuthor,
  type ExtractedTweet,
} from '@keepxclean/shared';
import { applyConfigCommand } from '../src/background/config';
import { DomController } from '../src/content/dom-controller';
import {
  cloneSafeMainPayload,
  createMainBridge,
} from '../src/content/main-bridge';
import {
  detectXPageDark,
  nextThemeSetting,
  resolveThemeSetting,
} from '../src/ui/theme';
import {
  command,
  isExtensionContextValid,
  runtimeUrl,
} from '../src/services/client';
import { UI_KEYS } from '../src/services/model';
import { getState, reload, subscribe } from '../src/state/store';
import { mockChrome } from './mock-chrome';
const tweet: ExtractedTweet = {
  tweetId: '111',
  text: 'ordinary content',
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
    restId: '42',
    screenName: 'sample',
    name: 'Sample',
    bio: '',
    bioUrls: [],
    createdAt: '',
    accountAgeDays: 365,
    statusesCount: 100,
    dailyTweetRate: 1,
    followersCount: 1000,
    friendsCount: 100,
    followRatio: 0.1,
    mediaCount: 0,
    favouritesCount: 0,
    isBlueVerified: false,
    following: false,
    defaultProfileImage: false,
  },
};
function fixture() {
  document.body.innerHTML =
    '<div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/sample/status/111"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>';
  return document.querySelector<HTMLElement>('article')!;
}
afterEach(() => {
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-kxc-x-dark');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('content lifecycle', () => {
  it('ignores UI-only insertions but reacts to page links and added content', async () => {
    const article = fixture();
    const frame = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', frame);
    const controller = new DomController('');
    controller.start();
    try {
      frame.mockClear();
      const ui = document.createElement('div');
      ui.dataset.kxcUi = 'true';
      article.append(ui);
      await Promise.resolve();
      expect(frame).not.toHaveBeenCalled();
      article.querySelector('a')!.href = '/another/status/222';
      article.append(document.createElement('span'));
      await Promise.resolve();
      expect(frame).toHaveBeenCalledTimes(1);
    } finally {
      controller.dispose();
    }
  });
  it('restores only extension hiding when disabled or whitelisted', () => {
    const article = fixture();
    article.style.opacity = '.8';
    const controller = new DomController('');
    const config = createDefaultConfig();
    config.interceptionMode = 'strip';
    config.localBlocklistUids['42'] = {
      uid: '42',
      screenName: 'sample',
      addedAt: 1,
    };
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet } }, {});
    expect(article.parentElement?.dataset.kxcHidden).toBe('true');
    config.enabled = false;
    controller.update(config, createDefaultCrowdSnapshot());
    expect(article.parentElement?.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(article.style.opacity).toBe('0.8');
    controller.dispose();
  });
  it('does not duplicate bars, and removes obsolete hiding when a node is reused', () => {
    const article = fixture();
    const config = createDefaultConfig();
    expect(config.interceptionMode).toBe('collapse');
    config.localBlocklistUids['42'] = {
      uid: '42',
      screenName: 'sample',
      addedAt: 1,
    };
    const controller = new DomController('');
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet } }, {});
    controller.scan();
    controller.scan();
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(1);
    expect(article.dataset.kxcHidden).toBe('true');
    expect(article.hasAttribute('data-kxc-expanded')).toBe(false);
    controller.getSnapshot().find((x) => x.kind === 'collapse')!.toggle!();
    expect(article.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(article.dataset.kxcExpanded).toBe('true');
    article.querySelector('a')!.href = '/another/status/222';
    controller.scan();
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);
    expect(article.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(article.hasAttribute('data-kxc-expanded')).toBe(false);
    controller.dispose();
    expect(document.querySelector('kxc-inline')).toBeNull();
  });
  it('does not reinsert expired observations during config reevaluation', () => {
    const config = createDefaultConfig();
    config.rules.highFrequency.slidingWindowHours = 1;
    const tracker = new SlidingWindowTracker();
    tracker.recordAndCount('42', '111', 1, 0);
    evaluateTweet(tweet, config, createDefaultCrowdSnapshot(), tracker, false);
    expect(tracker.count('42', 1)).toBe(0);
  });
  it('resolves every native bridge request, including missing MAIN replies', async () => {
    mockChrome();
    vi.useFakeTimers();
    const bridge = createMainBridge();
    const promise = bridge.request('GET_VIEWER');
    await vi.advanceTimersByTimeAsync(18001);
    expect(await promise).toMatchObject({ ok: false, code: 'TIMEOUT' });
    bridge.dispose();
  });
  it('matches native responses by request ID and ignores unrelated events', async () => {
    mockChrome();
    const bridge = createMainBridge();
    const onCommand = (event: Event) => {
      const { requestId } = (event as CustomEvent).detail;
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId: 'wrong', ok: false },
        })
      );
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, viewerUid: '123' },
        })
      );
    };
    window.addEventListener('KXC_MAIN_COMMAND', onCommand);
    expect(await bridge.request('GET_VIEWER')).toMatchObject({
      ok: true,
      viewerUid: '123',
    });
    window.removeEventListener('KXC_MAIN_COMMAND', onCommand);
    bridge.dispose();
  });

  it('mounts profile info bar for both normal and flagged accounts on non-article profile header and skips reserved paths', () => {
    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <article data-testid="tweet"><div data-testid="UserName">Tweet Author</div></article>
        <div id="profile-col">
          <div id="profile-header" data-testid="UserName">Profile Header</div>
          <div id="profile-bio-wrap"><div id="profile-bio" data-testid="UserDescription">Profile Bio</div></div>
          <div id="profile-follow-counts">10 Following · 200 Followers</div>
        </div>
      </main>
    `;
    const controller = new DomController('');
    const config = createDefaultConfig();
    controller.update(config, createDefaultCrowdSnapshot());

    // 1. On a reserved route (/home), even if an author named "home" exists, never mount profile badge
    history.replaceState({}, '', '/home');
    controller.ingest(
      {},
      {
        home: {
          author: { ...tweet.author, screenName: 'home', dailyTweetRate: 180 },
        },
        clean_user: {
          author: { ...tweet.author, screenName: 'clean_user', dailyTweetRate: 1.5 },
        },
        flagged: {
          author: { ...tweet.author, restId: '77', screenName: 'flagged', dailyTweetRate: 180 },
        },
      }
    );
    expect(
      controller.getSnapshot().find((x) => x.kind === 'profile')
    ).toBeUndefined();

    // 2. Normal unflagged profile (/clean_user) mounts profile info bar between bio and follow counts
    history.replaceState({}, '', '/clean_user');
    controller.scan();
    const cleanProfile = controller
      .getSnapshot()
      .find((x) => x.kind === 'profile');
    expect(cleanProfile).toBeDefined();
    expect(cleanProfile!.badges).toEqual([]);
    const cleanHost = (cleanProfile!.container.getRootNode() as ShadowRoot).host;
    expect(cleanHost.parentElement?.id).toBe('profile-col');
    expect(cleanHost.previousElementSibling?.id).toBe('profile-bio-wrap');
    expect(cleanHost.nextElementSibling?.id).toBe('profile-follow-counts');

    // 3. Flagged profile sub-tab (/flagged/with_replies) includes risk badges
    history.replaceState({}, '', '/flagged/with_replies');
    controller.scan();
    const profileItem = controller
      .getSnapshot()
      .find((x) => x.kind === 'profile');
    expect(profileItem).toBeDefined();
    expect(profileItem!.badges?.length).toBeGreaterThan(0);

    controller.dispose();
  });

  it('places quick-block button to the left of Grok actions when present and skips own/whitelisted/unhydrated tweets', () => {
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv">
        <article data-testid="tweet">
          <div id="header-row">
            <div data-testid="User-Name"><a href="/sample/status/111"><time>now</time></a></div>
            <div id="action-cluster">
              <div id="grok-wrap"><button aria-label="Grok actions">Grok</button></div>
              <div id="caret-wrap"><div><button data-testid="caret">More</button></div></div>
            </div>
          </div>
        </article>
      </div>
    `;
    const article = document.querySelector<HTMLElement>('article')!;
    const controller = new DomController('');
    const config = createDefaultConfig();
    controller.update(config, createDefaultCrowdSnapshot());

    // Before GraphQL hydration (no author restId), do not mount quick button
    controller.scan();
    expect(controller.getSnapshot().filter((x) => x.kind === 'quick')).toHaveLength(0);

    // Hydrated foreign normal tweet mounts quick button directly BEFORE #grok-wrap inside #action-cluster
    controller.ingest({ '111': { tweet } }, {});
    const quickItems = controller.getSnapshot().filter((x) => x.kind === 'quick');
    expect(quickItems).toHaveLength(1);
    expect(quickItems[0].hasGrokGap).toBe(true);
    const quickHost = (quickItems[0].container.getRootNode() as ShadowRoot).host;
    expect(quickHost.parentElement?.id).toBe('action-cluster');
    expect(quickHost.nextElementSibling?.id).toBe('grok-wrap');

    // Viewer's own tweet removes quick button
    controller.setViewer('42');
    expect(controller.getSnapshot().filter((x) => x.kind === 'quick')).toHaveLength(0);

    // Whitelisted author also skips quick button
    controller.setViewer('999');
    config.whitelistUids['42'] = { uid: '42', screenName: 'sample', addedAt: 1 };
    controller.update(config, createDefaultCrowdSnapshot());
    expect(controller.getSnapshot().filter((x) => x.kind === 'quick')).toHaveLength(0);
    // Intercepted (collapsed) tweet omits duplicate hover quick button
    delete config.whitelistUids['42'];
    config.interceptionMode = 'collapse';
    const highFreqTweet: ExtractedTweet = {
      ...tweet,
      author: { ...tweet.author, dailyTweetRate: 180 },
    };
    controller.ingest({ '111': { tweet: highFreqTweet } }, {});
    controller.update(config, createDefaultCrowdSnapshot());
    expect(controller.getSnapshot().filter((x) => x.kind === 'collapse')).toHaveLength(1);
    expect(controller.getSnapshot().filter((x) => x.kind === 'quick')).toHaveLength(0);
    expect(article.isConnected).toBe(true);

    controller.dispose();
  });

  it('survives Chrome extension context invalidation without throwing uncaught errors', async () => {
    const mock = mockChrome();
    const bridge = createMainBridge();
    const unsubscribe = subscribe(() => {});
    expect(isExtensionContextValid()).toBe(true);

    // Simulate Chrome reloading/updating the extension while X tab remains open:
    // chrome.runtime.id becomes undefined and chrome.* methods throw synchronously.
    (mock.api.runtime as { id: string | undefined }).id = undefined;
    mock.api.runtime.getURL = () => {
      throw new Error('Extension context invalidated.');
    };
    mock.api.runtime.sendMessage.mockImplementation(() => {
      throw new Error('Extension context invalidated.');
    });
    mock.api.runtime.onMessage.removeListener.mockImplementation(() => {
      throw new Error('Extension context invalidated.');
    });
    mock.api.storage.onChanged.removeListener = () => {
      throw new Error('Extension context invalidated.');
    };

    expect(isExtensionContextValid()).toBe(false);
    expect(() => runtimeUrl('icon/icon-32.png')).not.toThrow();
    expect(runtimeUrl('icon/icon-32.png')).toContain('icon/icon-32.png');
    expect(() => bridge.dispose()).not.toThrow();
    expect(() => unsubscribe()).not.toThrow();
    await expect(command({ type: 'state.get' })).rejects.toThrow(
      'Extension was just updated'
    );
  });

  it('adapts inline X Shadow DOM containers to X light, Dim, and Lights-out themes live', async () => {
    fixture();
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(detectXPageDark()).toBe(false);

    const controller = new DomController('');
    const config = createDefaultConfig();
    config.interceptionMode = 'collapse';
    config.localBlocklistUids['42'] = {
      uid: '42',
      screenName: 'sample',
      addedAt: 1,
    };
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet } }, {});
    controller.start();

    const collapseItem = controller
      .getSnapshot()
      .find((x) => x.kind === 'collapse')!;
    expect(collapseItem.container.dataset.theme).toBe('light');
    expect(controller.isPageDark()).toBe(false);
    expect(document.documentElement.dataset.kxcXDark).toBe('false');

    const themeEvents: boolean[] = [];
    const offTheme = controller.subscribeTheme(() =>
      themeEvents.push(controller.isPageDark())
    );

    // Switch X background live to Dim (#15202b -> rgb(21, 32, 43))
    document.body.style.backgroundColor = 'rgb(21, 32, 43)';
    await Promise.resolve();
    expect(detectXPageDark()).toBe(true);
    expect(controller.isPageDark()).toBe(true);
    expect(collapseItem.container.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.kxcXDark).toBe('true');
    expect(themeEvents).toContain(true);

    // Switch X background live to Lights out (#000000 -> rgb(0, 0, 0))
    document.body.style.backgroundColor = 'rgb(0, 0, 0)';
    await Promise.resolve();
    expect(controller.isPageDark()).toBe(true);
    expect(collapseItem.container.dataset.theme).toBe('dark');

    // Switch back to Default Light
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    await Promise.resolve();
    expect(controller.isPageDark()).toBe(false);
    expect(collapseItem.container.dataset.theme).toBe('light');

    // Verify theme resolution & cycle helpers
    expect(resolveThemeSetting('light', true)).toBe('light');
    expect(resolveThemeSetting('dark', false)).toBe('dark');
    expect(resolveThemeSetting('system', true)).toBe('dark');
    expect(resolveThemeSetting('system', false)).toBe('light');
    expect(nextThemeSetting('light')).toBe('dark');
    expect(nextThemeSetting('dark')).toBe('system');
    expect(nextThemeSetting('system')).toBe('light');

    offTheme();
    controller.dispose();
    expect(document.documentElement.hasAttribute('data-kxc-x-dark')).toBe(false);
  });

  it('persists ThreadDuplicateTracker across rescans, toggles, and updates and restores cleanly on disable', () => {
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/alice/status/1800000000000000001"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/bob/status/1800000000000000002"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/alice/status/1800000000000000003"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/op_user/status/1800000000000000004"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
    `;
    const articles = [
      ...document.querySelectorAll<HTMLElement>('article[data-testid="tweet"]'),
    ];
    const focalAuthor = { ...tweet.author, restId: '999', screenName: 'op_user' };
    const dupText = 'This is an identical copy pasted spam reply message!';
    const reply1: ExtractedTweet = {
      ...tweet,
      tweetId: '1800000000000000001',
      text: dupText,
      isReply: true,
      scene: 'reply',
      inReplyToTweetId: '1799999999999999999',
      focalAuthor,
      author: { ...tweet.author, restId: '101', screenName: 'alice' },
    };
    const reply2: ExtractedTweet = {
      ...reply1,
      tweetId: '1800000000000000002',
      text: '@op_user ' + dupText,
      author: { ...tweet.author, restId: '202', screenName: 'bob' },
    };
    const reply3SameAuthor: ExtractedTweet = {
      ...reply1,
      tweetId: '1800000000000000003',
      author: { ...tweet.author, restId: '101', screenName: 'alice' },
    };
    const reply4Op: ExtractedTweet = {
      ...reply1,
      tweetId: '1800000000000000004',
      author: focalAuthor,
    };

    const controller = new DomController('');
    const config = createDefaultConfig('standard');
    expect(config.rules.replySpam.blockDuplicateReplies).toBe(true);
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest(
      {
        [reply1.tweetId]: { tweet: reply1 },
        [reply2.tweetId]: { tweet: reply2 },
        [reply3SameAuthor.tweetId]: { tweet: reply3SameAuthor },
        [reply4Op.tweetId]: { tweet: reply4Op },
      },
      {}
    );

    // Reply #1 kept, Reply #2 collapsed, same-author & OP replies kept
    const collapsed = () =>
      controller.getSnapshot().filter((x) => x.kind === 'collapse');
    expect(collapsed()).toHaveLength(1);
    expect(collapsed()[0]!.tweet?.tweetId).toBe(reply2.tweetId);
    expect(collapsed()[0]!.decision?.ruleId).toBe('reply_spam');
    expect(articles[0]!.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(articles[1]!.dataset.kxcHidden).toBe('true');
    expect(articles[2]!.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(articles[3]!.hasAttribute('data-kxc-hidden')).toBe(false);

    // Rescan & expand/collapse toggle preserve duplicate decision without flipping #1/#2
    controller.scan();
    controller.scan();
    expect(collapsed()).toHaveLength(1);
    collapsed()[0]!.toggle!();
    expect(articles[1]!.dataset.kxcExpanded).toBe('true');
    collapsed()[0]!.toggle!();
    expect(articles[1]!.dataset.kxcHidden).toBe('true');

    // Unrelated config update keeps Reply #2 collapsed
    const unrelated = structuredClone(config);
    unrelated.theme = 'dark';
    controller.update(unrelated, createDefaultCrowdSnapshot());
    expect(collapsed()).toHaveLength(1);
    expect(collapsed()[0]!.tweet?.tweetId).toBe(reply2.tweetId);

    // Disabling blockDuplicateReplies restores Reply #2 cleanly
    const disabled = structuredClone(config);
    disabled.rules.replySpam.blockDuplicateReplies = false;
    controller.update(disabled, createDefaultCrowdSnapshot());
    expect(collapsed()).toHaveLength(0);
    expect(articles[1]!.hasAttribute('data-kxc-hidden')).toBe(false);

    // Re-enabling immediately re-collapses Reply #2 without page reload
    controller.update(config, createDefaultCrowdSnapshot());
    expect(collapsed()).toHaveLength(1);
    expect(collapsed()[0]!.tweet?.tweetId).toBe(reply2.tweetId);

    controller.dispose();
  });

  it('enforces sceneModes bypass/strip/collapse transitions while preserving local blocklist in bypass', () => {
    const article = fixture();
    const followingHighFreq: ExtractedTweet = {
      ...tweet,
      timelineFeed: 'following',
      author: { ...tweet.author, dailyTweetRate: 180 },
    };
    const controller = new DomController('');
    const config = createDefaultConfig('standard');
    config.interceptionMode = 'collapse';
    config.sceneModes = {
      for_you: 'inherit',
      following: 'bypass',
      lists: 'inherit',
      reply: 'inherit',
      search: 'inherit',
    };
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet: followingHighFreq } }, {});

    // Bypass skips automatic highFrequency rule
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);
    expect(article.parentElement?.hasAttribute('data-kxc-hidden')).toBe(false);

    // Bypass still enforces manual localBlocklistUids
    const withBlock = structuredClone(config);
    withBlock.localBlocklistUids['42'] = {
      uid: '42',
      screenName: 'sample',
      addedAt: 1,
    };
    controller.update(withBlock, createDefaultCrowdSnapshot());
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(1);

    // Switch scene override to strip even while global interceptionMode is collapse
    const withStrip = structuredClone(config);
    withStrip.sceneModes!.following = 'strip';
    controller.update(withStrip, createDefaultCrowdSnapshot());
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);
    expect(article.parentElement?.dataset.kxcHidden).toBe('true');

    // Switch global to strip + scene override to collapse
    const withCollapse = structuredClone(config);
    withCollapse.interceptionMode = 'strip';
    withCollapse.sceneModes!.following = 'collapse';
    controller.update(withCollapse, createDefaultCrowdSnapshot());
    expect(article.parentElement?.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(1);

    controller.dispose();
  });

  it('propagates matchedTarget on collapse bars and restores tweet live after target.disable', () => {
    const article = fixture();
    const domainTweet: ExtractedTweet = {
      ...tweet,
      urls: ['https://promo.scamshop.example/deal'],
    };
    let config = createDefaultConfig('standard');
    config.rules.domainFilter.items.push({
      id: 'dom-live-1',
      domain: 'scamshop.example',
      enabled: true,
    });
    const controller = new DomController('');
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet: domainTweet } }, {});

    const bar = controller.getSnapshot().find((x) => x.kind === 'collapse');
    expect(bar?.decision?.ruleId).toBe('domain_filter');
    expect(bar?.decision?.matchedTarget).toEqual({
      kind: 'domain',
      id: 'dom-live-1',
    });

    // One-click target.disable restores tweet live
    config = applyConfigCommand(config, {
      type: 'target.disable',
      target: bar!.decision!.matchedTarget!,
    });
    controller.update(config, createDefaultCrowdSnapshot());
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);
    expect(article.hasAttribute('data-kxc-hidden')).toBe(false);

    // Also verify pack_item matchedTarget + target.disable live restore
    config = applyConfigCommand(config, {
      type: 'pack.install',
      pack: {
        format: RULE_PACK_FORMAT,
        id: 'pack-dom-live',
        name: 'Live Pack',
        description: 'Live restore test',
        version: '1.0.0',
        updatedAt: '2026-11-22T00:00:00.000Z',
        domains: [{ id: 'pd-live-1', domain: 'scamshop.example', enabled: true }],
      },
    });
    controller.update(config, createDefaultCrowdSnapshot());
    const packBar = controller.getSnapshot().find((x) => x.kind === 'collapse');
    expect(packBar?.decision?.matchedTarget).toEqual({
      kind: 'pack_item',
      id: 'pd-live-1',
      packId: 'pack-dom-live',
    });
    config = applyConfigCommand(config, {
      type: 'target.disable',
      target: packBar!.decision!.matchedTarget!,
    });
    controller.update(config, createDefaultCrowdSnapshot());
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);

    controller.dispose();
  });

  it('protects official @grok on profile headers and replies unless hideGrokReplies is enabled', () => {
    document.body.innerHTML = `
      <main data-testid="primaryColumn">
        <div id="profile-col">
          <div data-testid="UserName">Grok</div>
          <div data-testid="UserDescription">Official AI</div>
        </div>
        <div data-testid="cellInnerDiv">
          <article data-testid="tweet">
            <a href="/grok/status/111"><time>now</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
      </main>
    `;
    history.replaceState({}, '', '/grok');
    const grokAuthor = {
      ...tweet.author,
      restId: OFFICIAL_GROK_UID,
      screenName: 'grok',
      name: 'Grok',
      dailyTweetRate: 5000,
    };
    const grokReply: ExtractedTweet = {
      ...tweet,
      tweetId: '111',
      text: 'Yes.',
      isReply: true,
      scene: 'reply',
      author: grokAuthor,
    };
    const controller = new DomController('');
    const config = createDefaultConfig('strict');
    controller.update(config, createDefaultCrowdSnapshot());
    controller.ingest({ '111': { tweet: grokReply } }, { grok: { author: grokAuthor } });

    // Official @grok receives zero high-frequency profile risk badges and is not collapsed in replies
    expect(
      evaluateAuthorProfile(grokAuthor, config, createDefaultCrowdSnapshot())
        .riskBadges
    ).toEqual([]);
    expect(
      controller.getSnapshot().filter((x) => x.kind === 'collapse')
    ).toHaveLength(0);

    // Enabling hideGrokReplies collapses official @grok replies
    const hideConfig = structuredClone(config);
    hideConfig.rules.grokFilter.hideGrokReplies = true;
    controller.update(hideConfig, createDefaultCrowdSnapshot());
    const collapse = controller.getSnapshot().find((x) => x.kind === 'collapse');
    expect(collapse?.decision?.ruleId).toBe('grok_filter');

    controller.dispose();
  });

  it('maintains MAIN vs DomController ThreadDuplicateTracker parity when Reply #1 is exempt or blocked by an earlier rule', () => {
    const dupText =
      'Great breakdown of the architecture and implementation tradeoffs here!';
    const baseReply = (
      id: string,
      uid: string,
      screenName: string,
      overrides: Partial<ExtractedTweet> = {}
    ): ExtractedTweet => ({
      ...tweet,
      tweetId: id,
      text: dupText,
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000900',
      inReplyToTweetId: '1900000000000000900',
      focalAuthor: {
        restId: '9999',
        screenName: 'thread_op',
        name: 'Thread OP',
        followersCount: 1000,
      },
      author: {
        ...tweet.author,
        restId: uid,
        screenName,
        following: false,
      },
      ...overrides,
    });

    const cases: Array<{
      name: string;
      setup: (cfg: ReturnType<typeof createDefaultConfig>) => ExtractedTweet;
    }> = [
      {
        name: 'followed author (exemptFollowing)',
        setup: () =>
          baseReply('1900000000000000901', '101', 'followed_user', {
            author: {
              ...tweet.author,
              restId: '101',
              screenName: 'followed_user',
              following: true,
            },
          }),
      },
      {
        name: 'whitelisted author',
        setup: (cfg) => {
          cfg.whitelistUids['102'] = {
            uid: '102',
            screenName: 'white_user',
            addedAt: 1,
          };
          return baseReply('1900000000000000901', '102', 'white_user');
        },
      },
      {
        name: 'localBlocklistUids spammer',
        setup: (cfg) => {
          cfg.localBlocklistUids['103'] = {
            uid: '103',
            screenName: 'blocked_user',
            addedAt: 1,
          };
          return baseReply('1900000000000000901', '103', 'blocked_user');
        },
      },
      {
        name: 'protected official @grok',
        setup: () =>
          baseReply('1900000000000000901', OFFICIAL_GROK_UID, 'grok', {
            author: {
              ...tweet.author,
              restId: OFFICIAL_GROK_UID,
              screenName: 'grok',
              dailyTweetRate: 5000,
            },
          }),
      },
      {
        name: 'earlier custom keyword rule',
        setup: (cfg) => {
          cfg.rules.keywords.items.push({
            id: 'kw-parity-1',
            pattern: 'special_bio_trigger',
            isRegex: false,
            scopes: ['bio'],
            enabled: true,
          });
          return baseReply('1900000000000000901', '104', 'kw_user', {
            author: {
              ...tweet.author,
              restId: '104',
              screenName: 'kw_user',
              bio: 'special_bio_trigger',
            },
          });
        },
      },
    ];

    for (const testCase of cases) {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/first/status/1900000000000000901"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/regular/status/1900000000000000902"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const config = createDefaultConfig('standard');
      const snapshot = createDefaultCrowdSnapshot();
      const reply1 = testCase.setup(config);
      const reply2 = baseReply('1900000000000000902', '205', 'regular');

      // MAIN-world evaluation sequence
      const mainDup = new ThreadDuplicateTracker();
      evaluateTweet(reply1, config, snapshot, undefined, true, mainDup);
      const mainReply2Decision = evaluateTweet(
        reply2,
        config,
        snapshot,
        undefined,
        true,
        mainDup
      );
      expect(mainReply2Decision.blocked, testCase.name).toBe(false);

      // ISOLATED-world DomController sequence
      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest(
        {
          [reply1.tweetId]: { tweet: reply1 },
          [reply2.tweetId]: { tweet: reply2 },
        },
        {}
      );
      const reply2Collapsed = controller
        .getSnapshot()
        .some(
          (item) =>
            item.kind === 'collapse' && item.tweet?.tweetId === reply2.tweetId
        );
      expect(reply2Collapsed, testCase.name).toBe(false);
      controller.dispose();
    }
  });

  it('rebuilds ThreadDuplicateTracker cleanly on early-boot ingest before update() and live whitelist transitions', () => {
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/u1/status/1900000000000000911"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/u2/status/1900000000000000912"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
    `;
    const reply1: ExtractedTweet = {
      ...tweet,
      tweetId: '1900000000000000911',
      text: 'Identical copy-pasted reply content across two different users!',
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000910',
      author: { ...tweet.author, restId: '301', screenName: 'u1' },
    };
    const reply2: ExtractedTweet = {
      ...reply1,
      tweetId: '1900000000000000912',
      author: { ...tweet.author, restId: '302', screenName: 'u2' },
    };

    const controller = new DomController('');
    // Ingest BEFORE initial update(config, snapshot)
    controller.ingest(
      {
        [reply1.tweetId]: { tweet: reply1 },
        [reply2.tweetId]: { tweet: reply2 },
      },
      {}
    );

    const config = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();
    controller.update(config, snapshot);
    expect(
      controller
        .getSnapshot()
        .filter(
          (item) =>
            item.kind === 'collapse' && item.tweet?.tweetId === reply2.tweetId
        )
    ).toHaveLength(1);

    // Live-whitelist Reply #1 author -> Reply #1 is no longer tracked, so Reply #2 becomes the 1st eligible reply and restores!
    const withWhitelist = structuredClone(config);
    withWhitelist.whitelistUids['301'] = {
      uid: '301',
      screenName: 'u1',
      addedAt: 1,
    };
    controller.update(withWhitelist, snapshot);
    expect(
      controller.getSnapshot().filter((item) => item.kind === 'collapse')
    ).toHaveLength(0);

    controller.dispose();
  });

  it('Scenario A: preserves duplicate reply order across HomeTimeline -> TweetDetail transition in both collapse and strip modes', () => {
    const dupText =
      'Exact duplicated spam reply seen in HomeTimeline then TweetDetail thread!';
    const r1Timeline: ExtractedTweet = {
      ...tweet,
      tweetId: '1900000000000000801',
      text: dupText,
      isReply: false,
      scene: 'timeline',
      author: { ...tweet.author, restId: '8011', screenName: 'alice_first' },
    };
    const r1Detail: ExtractedTweet = {
      ...r1Timeline,
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000800',
    };
    const r2Detail: ExtractedTweet = {
      ...r1Detail,
      tweetId: '1900000000000000802',
      author: { ...tweet.author, restId: '8012', screenName: 'bob_dup' },
    };

    for (const mode of ['collapse', 'strip'] as const) {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="cell-801"><article data-testid="tweet"><a href="/alice_first/status/1900000000000000801"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv" id="cell-802"><article data-testid="tweet"><a href="/bob_dup/status/1900000000000000802"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const config = createDefaultConfig('standard');
      config.interceptionMode = mode;
      const snapshot = createDefaultCrowdSnapshot();

      // MAIN-world parallel sequence
      const mainDup = new ThreadDuplicateTracker();
      evaluateTweet(r1Timeline, config, snapshot, undefined, true, mainDup);
      const mainR1 = evaluateTweet(
        r1Detail,
        config,
        snapshot,
        undefined,
        true,
        mainDup
      );
      const mainR2 = evaluateTweet(
        r2Detail,
        config,
        snapshot,
        undefined,
        true,
        mainDup
      );
      expect(mainR1.blocked, mode).toBe(false);
      expect(mainR2.blocked, mode).toBe(true);

      // ISOLATED-world DomController sequence
      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest({ [r1Timeline.tweetId]: { tweet: r1Timeline } }, {});
      controller.ingest(
        {
          [r1Detail.tweetId]: { tweet: r1Detail },
          [r2Detail.tweetId]: { tweet: r2Detail },
        },
        {}
      );

      const cell801 = document.getElementById('cell-801')!;
      const cell802 = document.getElementById('cell-802')!;
      if (mode === 'collapse') {
        const collapsedIds = controller
          .getSnapshot()
          .filter((item) => item.kind === 'collapse')
          .map((item) => item.tweet?.tweetId);
        expect(collapsedIds).toEqual([r2Detail.tweetId]);
        expect(cell801.dataset.kxcHidden).toBeUndefined();
      } else {
        expect(cell801.dataset.kxcHidden).toBeUndefined();
        expect(cell802.dataset.kxcHidden).toBe('true');
      }
      controller.dispose();
    }
  });

  it('Scenario B: keeps Reply #1 ahead of Reply #2 across HomeTimeline(Reply #2) -> TweetDetail -> update() rebuild', () => {
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/alice/status/1900000000000000811"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/bob/status/1900000000000000812"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
    `;
    const dupText = 'Scenario B repeated reply text across timeline and detail!';
    const r1Detail: ExtractedTweet = {
      ...tweet,
      tweetId: '1900000000000000811',
      text: dupText,
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000810',
      author: { ...tweet.author, restId: '8111', screenName: 'alice' },
    };
    const r2Timeline: ExtractedTweet = {
      ...tweet,
      tweetId: '1900000000000000812',
      text: dupText,
      isReply: false,
      scene: 'timeline',
      author: { ...tweet.author, restId: '8112', screenName: 'bob' },
    };
    const r2Detail: ExtractedTweet = {
      ...r2Timeline,
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000810',
    };

    const config = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();
    const controller = new DomController('');
    controller.update(config, snapshot);

    controller.ingest({ [r2Timeline.tweetId]: { tweet: r2Timeline } }, {});
    controller.ingest(
      {
        [r1Detail.tweetId]: { tweet: r1Detail },
        [r2Detail.tweetId]: { tweet: r2Detail },
      },
      {}
    );
    expect(
      controller
        .getSnapshot()
        .filter((i) => i.kind === 'collapse')
        .map((i) => i.tweet?.tweetId)
    ).toEqual([r2Detail.tweetId]);

    // Trigger rebuildDuplicateTracker() via update()
    controller.update({ ...config, theme: 'dark' }, snapshot);
    expect(
      controller
        .getSnapshot()
        .filter((i) => i.kind === 'collapse')
        .map((i) => i.tweet?.tweetId)
    ).toEqual([r2Detail.tweetId]);
    controller.dispose();
  });

  it('Scenario C (C1 & C2): preserves arrival order on same-thread refetch with inReplyToTweetId hydration and isolates sub-thread focus A -> B -> update() -> A return', () => {
    const dupText = 'Scenario C duplicated thread reply across refetch and subthread!';
    const config = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();

    // C1: Same-thread refetch with inReplyToTweetId hydration
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/a1/status/1900000000000000821"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/a2/status/1900000000000000822"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const r1A: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000821',
        text: dupText,
        isReply: true,
        scene: 'reply',
        focalTweetId: '1900000000000000820',
        author: { ...tweet.author, restId: '8211', screenName: 'a1' },
      };
      const r2A: ExtractedTweet = {
        ...r1A,
        tweetId: '1900000000000000822',
        author: { ...tweet.author, restId: '8212', screenName: 'a2' },
      };
      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest(
        { [r1A.tweetId]: { tweet: r1A }, [r2A.tweetId]: { tweet: r2A } },
        {}
      );
      // Refetch Reply #1 with newly hydrated inReplyToTweetId while focalTweetId stays 'A'
      controller.ingest(
        {
          [r1A.tweetId]: {
            tweet: { ...r1A, inReplyToTweetId: '1900000000000000820' },
          },
        },
        {}
      );
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2A.tweetId]);

      controller.update({ ...config, theme: 'dark' }, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2A.tweetId]);
      controller.dispose();
    }

    // C2: Sub-thread focus A -> B -> update() -> return to A
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/a1/status/1900000000000000831"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/b2/status/1900000000000000832"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/a3/status/1900000000000000833"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const r1ThreadA: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000831',
        text: dupText,
        isReply: true,
        scene: 'reply',
        focalTweetId: '1900000000000000830',
        author: { ...tweet.author, restId: '8311', screenName: 'a1' },
      };
      const r3ThreadA: ExtractedTweet = {
        ...r1ThreadA,
        tweetId: '1900000000000000833',
        author: { ...tweet.author, restId: '8313', screenName: 'a3' },
      };
      const r1ThreadB: ExtractedTweet = {
        ...r1ThreadA,
        focalTweetId: '1900000000000000839',
      };
      const r2ThreadB: ExtractedTweet = {
        ...r1ThreadB,
        tweetId: '1900000000000000832',
        author: { ...tweet.author, restId: '8312', screenName: 'b2' },
      };

      const mainDup = new ThreadDuplicateTracker();
      evaluateTweet(r1ThreadA, config, snapshot, undefined, true, mainDup);
      evaluateTweet(r3ThreadA, config, snapshot, undefined, true, mainDup);
      const mainR1B = evaluateTweet(
        r1ThreadB,
        config,
        snapshot,
        undefined,
        true,
        mainDup
      );
      const mainR2B = evaluateTweet(
        r2ThreadB,
        config,
        snapshot,
        undefined,
        true,
        mainDup
      );
      expect(mainR1B.blocked).toBe(false);
      expect(mainR2B.blocked).toBe(true);

      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest(
        {
          [r1ThreadA.tweetId]: { tweet: r1ThreadA },
          [r3ThreadA.tweetId]: { tweet: r3ThreadA },
        },
        {}
      );
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r3ThreadA.tweetId]);

      // Navigate into sub-thread B
      controller.ingest(
        {
          [r1ThreadB.tweetId]: { tweet: r1ThreadB },
          [r2ThreadB.tweetId]: { tweet: r2ThreadB },
        },
        {}
      );
      // Update rebuilds both Thread A and Thread B independently
      controller.update({ ...config, theme: 'dark' }, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
          .sort()
      ).toEqual([r2ThreadB.tweetId, r3ThreadA.tweetId]);

      // Return to Thread A -> 833 is STILL recognized as duplicate of 831
      controller.ingest({ [r3ThreadA.tweetId]: { tweet: r3ThreadA } }, {});
      expect(
        controller
          .getSnapshot()
          .filter(
            (i) => i.kind === 'collapse' && i.tweet?.tweetId === r3ThreadA.tweetId
          )
      ).toHaveLength(1);
      controller.dispose();
    }
  });

  it('Scenario D (D1 & D2): maintains SlidingWindowTracker parity across reply/profile/following(bypass) -> for_you/search and prevents Reply -> Timeline -> update() -> Reply boomerang inversion', () => {
    const snapshot = createDefaultCrowdSnapshot();

    // D1: SlidingWindowTracker parity (reply/profile/following bypass -> for_you/search)
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/burst_author/status/1900000000000000921"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/burst_author/status/1900000000000000922"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/burst_author/status/1900000000000000923"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const config = createDefaultConfig('standard');
      config.rules.highFrequency.slidingWindowEnabled = true;
      config.rules.highFrequency.slidingWindowHours = 1;
      config.rules.highFrequency.slidingWindowMaxTweets = 2;
      config.sceneModes = {
        for_you: 'inherit',
        following: 'bypass',
        reply: 'inherit',
        search: 'inherit',
      };
      const author = {
        ...tweet.author,
        restId: '9200',
        screenName: 'burst_author',
      };
      const t0Profile: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000920',
        scene: 'profile',
        author,
      };
      const t1Reply: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000921',
        isReply: true,
        scene: 'reply',
        author,
      };
      const tBypassFollowing: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000924',
        scene: 'timeline',
        timelineFeed: 'following',
        author,
      };
      const t2ForYou: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000922',
        scene: 'timeline',
        timelineFeed: 'for_you',
        author,
      };
      const t1ForYou: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000921',
        scene: 'timeline',
        timelineFeed: 'for_you',
        author,
      };
      const t3Search: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000923',
        scene: 'search',
        author,
      };

      const mainTracker = new SlidingWindowTracker();
      evaluateTweet(t0Profile, config, snapshot, mainTracker, true);
      evaluateTweet(t1Reply, config, snapshot, mainTracker, true);
      evaluateTweet(tBypassFollowing, config, snapshot, mainTracker, true);
      const mainT2 = evaluateTweet(t2ForYou, config, snapshot, mainTracker, true);
      expect(mainT2.blocked).toBe(false);

      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest(
        {
          [t0Profile.tweetId]: { tweet: t0Profile },
          [t1Reply.tweetId]: { tweet: t1Reply },
          [tBypassFollowing.tweetId]: { tweet: tBypassFollowing },
          [t2ForYou.tweetId]: { tweet: t2ForYou },
        },
        {}
      );
      expect(
        controller.getSnapshot().filter((i) => i.kind === 'collapse')
      ).toHaveLength(0);

      // Now T1 transitions reply -> for_you and T3 arrives in search -> count reaches 3 > 2
      evaluateTweet(t1ForYou, config, snapshot, mainTracker, true);
      const mainT3 = evaluateTweet(t3Search, config, snapshot, mainTracker, true);
      expect(mainT3.blocked).toBe(true);
      expect(mainT3.ruleId).toBe('high_frequency_window');

      controller.ingest(
        {
          [t1ForYou.tweetId]: { tweet: t1ForYou },
          [t3Search.tweetId]: { tweet: t3Search },
        },
        {}
      );
      const collapsed = controller
        .getSnapshot()
        .filter((i) => i.kind === 'collapse');
      expect(collapsed.some((i) => i.tweet?.tweetId === t3Search.tweetId)).toBe(
        true
      );
      expect(
        collapsed.every((i) => i.decision?.ruleId === 'high_frequency_window')
      ).toBe(true);
      controller.dispose();
    }

    // D2: Boomerang (Reply -> Timeline -> update() -> Reply)
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/b1/status/1900000000000000841"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/b2/status/1900000000000000842"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const config = createDefaultConfig('standard');
      const dupText = 'Boomerang duplicated reply text surviving timeline visit!';
      const r1Detail: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000841',
        text: dupText,
        isReply: true,
        scene: 'reply',
        focalTweetId: '1900000000000000840',
        author: { ...tweet.author, restId: '8411', screenName: 'b1' },
      };
      const r2Detail: ExtractedTweet = {
        ...r1Detail,
        tweetId: '1900000000000000842',
        author: { ...tweet.author, restId: '8412', screenName: 'b2' },
      };
      const r1Timeline: ExtractedTweet = {
        ...r1Detail,
        isReply: false,
        scene: 'timeline',
        focalTweetId: undefined,
      };

      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      // User visits HomeTimeline which re-delivers 841 as timeline
      controller.ingest({ [r1Timeline.tweetId]: { tweet: r1Timeline } }, {});
      // Settings update triggers rebuildDuplicateTracker()
      controller.update({ ...config, theme: 'dark' }, snapshot);
      // User returns to TweetDetail(A)
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2Detail.tweetId]);
      controller.dispose();
    }
  });

  it('Scenario E (E1, E2, E3): handles early-boot cross-scene ingest() before initial update()', () => {
    const config = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();
    const dupText = 'Early-boot duplicated reply text across SPA transitions!';
    const r1Detail: ExtractedTweet = {
      ...tweet,
      tweetId: '1900000000000000851',
      text: dupText,
      isReply: true,
      scene: 'reply',
      focalTweetId: '1900000000000000850',
      author: { ...tweet.author, restId: '8511', screenName: 'e1' },
    };
    const r2Detail: ExtractedTweet = {
      ...r1Detail,
      tweetId: '1900000000000000852',
      author: { ...tweet.author, restId: '8512', screenName: 'e2' },
    };
    const r1Timeline: ExtractedTweet = {
      ...r1Detail,
      isReply: false,
      scene: 'timeline',
      focalTweetId: undefined,
    };
    const r2Timeline: ExtractedTweet = {
      ...r2Detail,
      isReply: false,
      scene: 'timeline',
      focalTweetId: undefined,
    };

    const mountArticles = () => {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/e1/status/1900000000000000851"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/e2/status/1900000000000000852"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
    };

    // E1: HomeTimeline(852) -> TweetDetail(851, 852) -> update()
    {
      mountArticles();
      const controller = new DomController('');
      controller.ingest({ [r2Timeline.tweetId]: { tweet: r2Timeline } }, {});
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      controller.update(config, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2Detail.tweetId]);
      controller.dispose();
    }

    // E2: TweetDetail(851, 852) -> HomeTimeline(851) -> TweetDetail(851, 852) -> update()
    {
      mountArticles();
      const controller = new DomController('');
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      controller.ingest({ [r1Timeline.tweetId]: { tweet: r1Timeline } }, {});
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      controller.update(config, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2Detail.tweetId]);
      controller.dispose();
    }

    // E3: HomeTimeline(851) -> update() -> TweetDetail(851, 852)
    {
      mountArticles();
      const controller = new DomController('');
      controller.ingest({ [r1Timeline.tweetId]: { tweet: r1Timeline } }, {});
      controller.update(config, snapshot);
      controller.ingest(
        { [r1Detail.tweetId]: { tweet: r1Detail }, [r2Detail.tweetId]: { tweet: r2Detail } },
        {}
      );
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2Detail.tweetId]);
      controller.dispose();
    }
  });

  it('Scenario F (F1, F2, F3): resists 3,050-tweet timeline floods, protects active-screen re-ingested tweets via LRU, and bounds 205-thread reply history cleanly', () => {
    const config = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();
    const dupText = 'Cache eviction stress duplicated reply text in thread!';

    // F1: 3,050 timeline flood does not evict reply duplicate history
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/f1/status/1900000000000000861"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/f2/status/1900000000000000862"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const r1: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000861',
        text: dupText,
        isReply: true,
        scene: 'reply',
        focalTweetId: '1900000000000000860',
        author: { ...tweet.author, restId: '8611', screenName: 'f1' },
      };
      const r2: ExtractedTweet = {
        ...r1,
        tweetId: '1900000000000000862',
        author: { ...tweet.author, restId: '8612', screenName: 'f2' },
      };

      const controller = new DomController('');
      controller.update(config, snapshot);
      controller.ingest({ [r1.tweetId]: { tweet: r1 } }, {});

      const flood: Record<string, { tweet: ExtractedTweet }> = {};
      for (let i = 0; i < 3050; i++) {
        const tid = String(2000000000000000000n + BigInt(i));
        flood[tid] = {
          tweet: {
            ...tweet,
            tweetId: tid,
            text: `timeline filler ${i}`,
            scene: 'timeline',
            author: {
              ...tweet.author,
              restId: String(50000 + i),
              screenName: `filler_${i}`,
            },
          },
        };
      }
      controller.ingest(flood, {});
      controller.ingest({ [r2.tweetId]: { tweet: r2 } }, {});
      controller.update({ ...config, theme: 'dark' }, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([r2.tweetId]);
      controller.dispose();
    }

    // F2: Active-screen LRU protection prevents freshly re-ingested oldest slot from being evicted in its own batch
    {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/lru_user/status/1900000000000000871"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const cfgReplyKw = createDefaultConfig('standard');
      cfgReplyKw.rules.keywords.items.push({
        id: 'kw-lru-reply',
        pattern: 'lru_reply_sentinel',
        isRegex: false,
        scopes: ['text'],
        onlyInReplies: true,
        enabled: true,
      });
      const r1Timeline: ExtractedTweet = {
        ...tweet,
        tweetId: '1900000000000000871',
        text: 'lru_reply_sentinel content',
        scene: 'timeline',
        author: { ...tweet.author, restId: '8711', screenName: 'lru_user' },
      };
      const r1Reply: ExtractedTweet = {
        ...r1Timeline,
        isReply: true,
        scene: 'reply',
        focalTweetId: '1900000000000000870',
      };

      const controller = new DomController('');
      controller.update(cfgReplyKw, snapshot);
      controller.ingest({ [r1Timeline.tweetId]: { tweet: r1Timeline } }, {});

      const fillerBatch: Record<string, { tweet: ExtractedTweet }> = {};
      for (let i = 0; i < 2995; i++) {
        const tid = String(2100000000000000000n + BigInt(i));
        fillerBatch[tid] = {
          tweet: {
            ...tweet,
            tweetId: tid,
            text: `filler ${i}`,
            scene: 'timeline',
            author: {
              ...tweet.author,
              restId: String(60000 + i),
              screenName: `lru_f_${i}`,
            },
          },
        };
      }
      controller.ingest(fillerBatch, {});

      // Re-ingest 871 along with 10 more replies so total exceeds 3000 -> 871 MUST stay cached via LRU touch
      const detailBatch: Record<string, { tweet: ExtractedTweet }> = {
        [r1Reply.tweetId]: { tweet: r1Reply },
      };
      for (let i = 0; i < 10; i++) {
        const tid = String(2200000000000000000n + BigInt(i));
        detailBatch[tid] = {
          tweet: {
            ...tweet,
            tweetId: tid,
            text: `other reply ${i}`,
            isReply: true,
            scene: 'reply',
            focalTweetId: '1900000000000000870',
            author: {
              ...tweet.author,
              restId: String(70000 + i),
              screenName: `rep_${i}`,
            },
          },
        };
      }
      controller.ingest(detailBatch, {});
      expect(
        controller
          .getSnapshot()
          .filter(
            (i) => i.kind === 'collapse' && i.tweet?.tweetId === r1Reply.tweetId
          )
      ).toHaveLength(1);
      controller.dispose();
    }

    // F3: 205-thread bounded LRU retains newest thread #205 cleanly across update()
    {
      const lastFocal = '3000000000000000205';
      const lastR1Id = '3100000000000000205';
      const lastR2Id = '3200000000000000205';
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/t205_a/status/${lastR1Id}"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/t205_b/status/${lastR2Id}"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const controller = new DomController('');
      controller.update(config, snapshot);

      const batch: Record<string, { tweet: ExtractedTweet }> = {};
      for (let t = 1; t <= 205; t++) {
        const focal = String(3000000000000000000n + BigInt(t));
        const id1 = String(3100000000000000000n + BigInt(t));
        const id2 = String(3200000000000000000n + BigInt(t));
        const sharedText = `Bounded LRU thread ${t} duplicated reply content!`;
        batch[id1] = {
          tweet: {
            ...tweet,
            tweetId: id1,
            text: sharedText,
            isReply: true,
            scene: 'reply',
            focalTweetId: focal,
            author: {
              ...tweet.author,
              restId: String(80000 + t),
              screenName: `t${t}_a`,
            },
          },
        };
        batch[id2] = {
          tweet: {
            ...tweet,
            tweetId: id2,
            text: sharedText,
            isReply: true,
            scene: 'reply',
            focalTweetId: focal,
            author: {
              ...tweet.author,
              restId: String(90000 + t),
              screenName: `t${t}_b`,
            },
          },
        };
      }
      controller.ingest(batch, {});
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([lastR2Id]);

      controller.update({ ...config, theme: 'dark' }, snapshot);
      expect(
        controller
          .getSnapshot()
          .filter((i) => i.kind === 'collapse')
          .map((i) => i.tweet?.tweetId)
      ).toEqual([lastR2Id]);
      expect(lastFocal).toBeTruthy();
      controller.dispose();
    }
  });

  it('Scenario E4: buffers early-boot timeline/search tweets before initial update() for MAIN/DOM SlidingWindowTracker parity in both collapse and strip modes without mutating tracker on subsequent update()s (R3-3)', () => {
    const snapshot = createDefaultCrowdSnapshot();
    const author = {
      ...tweet.author,
      restId: '9500',
      screenName: 'early_boot_author',
    };

    const makeFollowingTweet = (id: string): ExtractedTweet => ({
      ...tweet,
      tweetId: id,
      scene: 'timeline',
      timelineFeed: 'following',
      author,
    });
    const makeForYouTweet = (id: string): ExtractedTweet => ({
      ...tweet,
      tweetId: id,
      scene: 'timeline',
      timelineFeed: 'for_you',
      author,
    });

    // Part 1: 3 early-boot bypassed Following tweets before update() + 1 clean For You tweet -> ALLOWED in BOTH collapse and strip modes (matching MAIN)
    for (const mode of ['collapse', 'strip'] as const) {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="cell-e4-clean">
          <article data-testid="tweet">
            <a href="/early_boot_author/status/1900000000000000954"><time>now</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-e4-clean-2">
          <article data-testid="tweet">
            <a href="/early_boot_author/status/1900000000000000955"><time>now</time></a>
            <div><button data-testid="caret">More</button></div>
          </article>
        </div>
      `;
      const config = createDefaultConfig('standard');
      config.interceptionMode = mode;
      config.sceneModes = {
        for_you: 'inherit',
        following: 'bypass',
        reply: 'inherit',
        search: 'inherit',
      };
      config.rules.highFrequency.slidingWindowEnabled = true;
      config.rules.highFrequency.slidingWindowHours = 1;
      config.rules.highFrequency.slidingWindowMaxTweets = 2;

      const f1 = makeFollowingTweet('1900000000000000951');
      const f2 = makeFollowingTweet('1900000000000000952');
      const f3 = makeFollowingTweet('1900000000000000953');
      const cleanForYou = makeForYouTweet('1900000000000000954');
      const cleanForYou2 = makeForYouTweet('1900000000000000955');

      // MAIN-world baseline (has fast-boot config synchronously)
      const mainTracker = new SlidingWindowTracker();
      evaluateTweet(f1, config, snapshot, mainTracker, true);
      evaluateTweet(f2, config, snapshot, mainTracker, true);
      evaluateTweet(f3, config, snapshot, mainTracker, true);
      const mainClean = evaluateTweet(
        cleanForYou,
        config,
        snapshot,
        mainTracker,
        true
      );
      expect(mainClean.blocked, mode).toBe(false);

      // ISOLATED-world DomController: early-boot ingest() BEFORE initial update()
      const controller = new DomController('');
      controller.ingest(
        {
          [f1.tweetId]: { tweet: f1 },
          [f2.tweetId]: { tweet: f2 },
          [f3.tweetId]: { tweet: f3 },
        },
        {}
      );
      controller.update(config, snapshot);
      controller.ingest({ [cleanForYou.tweetId]: { tweet: cleanForYou } }, {});

      const cell = document.getElementById('cell-e4-clean')!;
      expect(
        controller.getSnapshot().filter((item) => item.kind === 'collapse'),
        mode
      ).toHaveLength(0);
      expect(cell.hasAttribute('data-kxc-hidden'), mode).toBe(false);
      expect(
        cell.querySelector('article')?.hasAttribute('data-kxc-hidden'),
        mode
      ).toBe(false);

      // Subsequent update() disabling following bypass MUST NOT replay drained earlyWindowTweets into this.tracker
      const inheritFollowingConfig = structuredClone(config);
      inheritFollowingConfig.sceneModes!.following = 'inherit';
      controller.update(inheritFollowingConfig, snapshot);
      controller.ingest(
        { [cleanForYou2.tweetId]: { tweet: cleanForYou2 } },
        {}
      );
      const cell2 = document.getElementById('cell-e4-clean-2')!;
      expect(
        controller.getSnapshot().filter((item) => item.kind === 'collapse'),
        `${mode} after subsequent update`
      ).toHaveLength(0);
      expect(cell2.hasAttribute('data-kxc-hidden'), mode).toBe(false);
      controller.dispose();
    }

    // Part 2: Non-bypassed early-boot For You tweets ARE replayed once on initial update(),
    // subsequent update()s NEVER mutate this.tracker, and 3rd For You tweet IS intercepted in both modes!
    for (const mode of ['collapse', 'strip'] as const) {
      document.body.innerHTML = `
        <div data-testid="cellInnerDiv" id="cell-fy-1"><article data-testid="tweet"><a href="/early_boot_author/status/1900000000000000961"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv" id="cell-fy-2"><article data-testid="tweet"><a href="/early_boot_author/status/1900000000000000962"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
        <div data-testid="cellInnerDiv" id="cell-fy-3"><article data-testid="tweet"><a href="/early_boot_author/status/1900000000000000963"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      `;
      const config = createDefaultConfig('standard');
      config.interceptionMode = mode;
      config.rules.highFrequency.slidingWindowEnabled = true;
      config.rules.highFrequency.slidingWindowHours = 1;
      config.rules.highFrequency.slidingWindowMaxTweets = 2;

      const fy1 = makeForYouTweet('1900000000000000961');
      const fy2 = makeForYouTweet('1900000000000000962');
      const fy3 = makeForYouTweet('1900000000000000963');

      const controller = new DomController('');
      // 2 early-boot For You tweets buffered before update()
      controller.ingest(
        {
          [fy1.tweetId]: { tweet: fy1 },
          [fy2.tweetId]: { tweet: fy2 },
        },
        {}
      );
      // Initial update() replays fy1 & fy2 once (count = 2 <= 2 -> allowed)
      controller.update(config, snapshot);
      expect(
        controller.getSnapshot().filter((item) => item.kind === 'collapse'),
        `${mode} after initial update`
      ).toHaveLength(0);
      expect(
        document.getElementById('cell-fy-2')?.hasAttribute('data-kxc-hidden'),
        `${mode} after initial update`
      ).toBe(false);

      // Subsequent update() calls MUST NOT replay earlyWindowTweets or mutate this.tracker
      for (let i = 0; i < 4; i++) {
        controller.update(
          { ...config, theme: i % 2 === 0 ? 'dark' : 'light' },
          snapshot
        );
      }
      expect(
        controller.getSnapshot().filter((item) => item.kind === 'collapse'),
        `${mode} after repeated updates`
      ).toHaveLength(0);
      expect(
        document.getElementById('cell-fy-2')?.hasAttribute('data-kxc-hidden'),
        `${mode} after repeated updates`
      ).toBe(false);

      // 3rd For You tweet pushes sliding window count from 2 -> 3 (> 2) -> intercepted!
      controller.ingest({ [fy3.tweetId]: { tweet: fy3 } }, {});
      if (mode === 'collapse') {
        const collapsed = controller
          .getSnapshot()
          .filter((item) => item.kind === 'collapse');
        expect(collapsed.some((i) => i.tweet?.tweetId === fy3.tweetId)).toBe(
          true
        );
        expect(
          collapsed.every(
            (i) => i.decision?.ruleId === 'high_frequency_window'
          )
        ).toBe(true);
      } else {
        expect(document.getElementById('cell-fy-3')?.dataset.kxcHidden).toBe(
          'true'
        );
      }
      controller.dispose();
    }
  });

  it('BUG-C1-5, BUG-C2-4 & BUG-C2-5 regressions: DomController.ingest survives malformed MAIN payloads and store.ts handles storage removals safely', async () => {
    document.body.innerHTML =
      '<div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/valid_spammer/status/222"><time>now</time></a><p>bad_kw_target</p></article></div>';
    const cfg = createDefaultConfig('standard');
    cfg.interceptionMode = 'collapse';
    cfg.rules.keywords.enabled = true;
    cfg.rules.keywords.items = [
      {
        id: 'kw-malformed-batch',
        pattern: 'bad_kw_target',
        isRegex: false,
        scopes: ['text'],
        enabled: true,
      },
    ];
    const snapshot = createDefaultCrowdSnapshot();
    const controller = new DomController('');
    controller.update(cfg, snapshot);

    const validSpamTweet: ExtractedTweet = {
      ...tweet,
      tweetId: '222',
      text: 'This has bad_kw_target in text',
      author: {
        ...tweet.author,
        restId: '222001',
        screenName: 'valid_spammer',
      },
    };
    // Malformed tweets & authors MUST NOT crash ingest and MUST NOT prevent valid tweet 222 from collapsing
    expect(() =>
      controller.ingest(
        {
          '111': {
            tweet: {
              ...tweet,
              tweetId: '111',
              author: { ...tweet.author, bioUrls: undefined as unknown as string[] },
            },
          },
          '112': {
            tweet: {
              ...tweet,
              tweetId: '112',
              author: { ...tweet.author, restId: 'constructor' },
            },
          },
          '113': {
            tweet: {
              ...tweet,
              tweetId: '113',
              quotedAuthor: {
                ...tweet.author,
                bioUrls: undefined as unknown as string[],
              },
            },
          },
          '222': { tweet: validSpamTweet },
        },
        {
          existing: {
            author: {
              ...tweet.author,
              restId: '900',
              screenName: 'existing',
              bioUrls: undefined as unknown as string[],
            },
          },
          proto_user: {
            author: {
              ...tweet.author,
              restId: 'toString',
              screenName: 'proto_user',
            },
          },
        }
      )
    ).not.toThrow();

    expect(controller.findAuthor('constructor')).toBeUndefined();
    expect(controller.findAuthor('toString')).toBeUndefined();
    expect(
      controller
        .getSnapshot()
        .filter((i) => i.kind === 'collapse' && i.tweet?.tweetId === '222')
    ).toHaveLength(1);
    controller.dispose();

    // BUG-C2-5: removing sync/operations/imports keys in chrome.storage.local triggers safe nullish fallbacks
    const env = mockChrome({
      [UI_KEYS.sync]: { status: 'success', source: 'network' },
      [UI_KEYS.operations]: [{ id: 'op-1' }],
      [UI_KEYS.imports]: [{ id: 'imp-1' }],
    });
    env.api.runtime.sendMessage = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        config: cfg,
        snapshot,
        logs: [],
        stats: {
          todayDate: '2026-11-26',
          todayBlocked: 0,
          totalBlocked: 0,
          byRule: {},
        },
        sync: { status: 'success', source: 'network' },
        cloudSync: { enabled: false, status: 'idle' },
        health: {
          status: 'ok',
          consecutiveZeroCount: 0,
          endpoints: [],
          topKeys: [],
        },
        operations: [{ id: 'op-1' }],
        imports: [{ id: 'imp-1' }],
        viewers: [],
      },
    });
    const unsub = subscribe(() => undefined);
    try {
      await reload();
      await env.api.storage.local.remove([
        UI_KEYS.sync,
        UI_KEYS.operations,
        UI_KEYS.imports,
      ]);
      const st = getState();
      expect(st.error).toBeUndefined();
      expect(st.data?.sync).toEqual({ status: 'idle', source: 'builtin' });
      expect(st.data?.operations).toEqual([]);
      expect(st.data?.imports).toEqual([]);
    } finally {
      unsub();
    }
  });

  it('BUG-R2-1 regression: DomController.ingest isolates all 6 malformed MAIN-world crash vectors (retweetedUrls null, non-string URL/bioUrls elements, missing author.name, malformed focalAuthor, non-string lang, throwing getters) without dropping valid sibling spam tweets', () => {
    // 1. Default standard config crash paths (retweetedUrls: null, reply missing author.name, reply malformed focalAuthor, throwing getters)
    document.body.innerHTML =
      '<div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/valid_spammer/status/222"><time>now</time></a><p>bad_kw_r2</p></article></div>';
    const stdCfg = createDefaultConfig('standard');
    stdCfg.interceptionMode = 'collapse';
    stdCfg.rules.keywords.enabled = true;
    stdCfg.rules.keywords.items = [
      {
        id: 'kw-r2-batch',
        pattern: 'bad_kw_r2',
        isRegex: false,
        scopes: ['text'],
        enabled: true,
      },
    ];
    stdCfg.rules.domainFilter.enabled = true;
    stdCfg.rules.domainFilter.items = [
      { id: 'dom-r2', domain: 'evil.example', enabled: true },
    ];
    stdCfg.rules.languageFilter.enabled = true;
    stdCfg.rules.languageFilter.mode = 'block';
    stdCfg.rules.languageFilter.languages = ['fr'];

    const controller = new DomController('');
    controller.update(stdCfg, createDefaultCrowdSnapshot());

    const validAuthor = {
      ...tweet.author,
      restId: '222001',
      screenName: 'valid_spammer',
    };
    const validSpamTweet: ExtractedTweet = {
      ...tweet,
      tweetId: '222',
      text: 'This has bad_kw_r2 in text',
      author: validAuthor,
    };

    let getterHits = 0;
    const throwingTweetInfo: Record<string, unknown> = {};
    Object.defineProperty(throwingTweetInfo, 'tweet', {
      enumerable: true,
      get() {
        getterHits += 1;
        throw new Error('hostile tweet getter');
      },
    });
    const hostileDecisions: Record<string, unknown> = {
      '11101': {
        tweet: {
          ...tweet,
          tweetId: '11101',
          retweetedAuthor: { ...validAuthor, restId: '30001' },
          retweetedUrls: null,
        },
      },
      '11102': {
        tweet: {
          ...tweet,
          tweetId: '11102',
          urls: [null, 123],
        },
      },
      '11103': {
        tweet: {
          ...tweet,
          tweetId: '11103',
          author: { ...validAuthor, restId: '30003', bioUrls: [null] },
        },
      },
      '11104': {
        tweet: {
          ...tweet,
          tweetId: '11104',
          scene: 'reply',
          isReply: true,
          focalAuthor: {
            restId: '999',
            screenName: 'op_handle',
            name: 'OP Name',
            followersCount: 5000,
          },
          author: {
            ...validAuthor,
            restId: '30004',
            followersCount: 10,
            name: undefined,
          },
        },
      },
      '11105': {
        tweet: {
          ...tweet,
          tweetId: '11105',
          scene: 'reply',
          isReply: true,
          focalAuthor: {
            restId: '999',
            followersCount: 5000,
          },
          author: {
            ...validAuthor,
            restId: '30005',
            followersCount: 10,
          },
        },
      },
      '11106': {
        tweet: {
          ...tweet,
          tweetId: '11106',
          lang: 123,
        },
      },
      '11107': throwingTweetInfo,
      '11109': new Proxy(
        {},
        {
          getOwnPropertyDescriptor() {
            throw new Error('hostile proxy descriptor trap');
          },
        }
      ),
      '222': { tweet: validSpamTweet },
    };
    Object.defineProperty(hostileDecisions, '11108', {
      enumerable: true,
      get() {
        getterHits += 1;
        throw new Error('hostile decision entry getter');
      },
    });

    const hostileAuthors: Record<string, unknown> = {
      bad_bio_el: {
        author: { ...validAuthor, restId: '40001', bioUrls: [null] },
      },
      missing_name: {
        author: { ...validAuthor, restId: '40002', name: undefined },
      },
    };
    Object.defineProperty(hostileAuthors, 'throwing_author', {
      enumerable: true,
      get() {
        getterHits += 1;
        throw new Error('hostile author entry getter');
      },
    });

    expect(() =>
      controller.ingest(
        hostileDecisions as Record<string, { tweet: ExtractedTweet }>,
        hostileAuthors as Record<string, { author: ExtractedTweet['author'] }>
      )
    ).not.toThrow();

    expect(getterHits).toBe(0);
    expect(controller.findAuthor('30001')).toBeUndefined();
    expect(controller.findAuthor('30004')).toBeUndefined();
    expect(controller.findAuthor('30005')).toBeUndefined();
    expect(controller.findAuthor('40001')).toBeUndefined();
    expect(controller.findAuthor('40002')).toBeUndefined();
    expect(
      controller
        .getSnapshot()
        .filter((i) => i.kind === 'collapse' && i.tweet?.tweetId === '222')
    ).toHaveLength(1);
    controller.dispose();
  });

  it('BUG-M3-C1-2 regression: DomController rejects own __proto__/constructor/prototype payloads, Symbol.toStringTag getters, and focalAuthor.restId = constructor', () => {
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/proto_author/status/33301"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/focal_bad/status/33302"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
      <div data-testid="cellInnerDiv"><article data-testid="tweet"><a href="/clean_spam/status/33303"><time>now</time></a><div><button data-testid="caret">More</button></div></article></div>
    `;
    const cfg = createDefaultConfig('standard');
    cfg.interceptionMode = 'collapse';
    cfg.rules.keywords.enabled = true;
    cfg.rules.keywords.items = [
      {
        id: 'kw-c1-2',
        pattern: 'c1_2_spam_token',
        isRegex: false,
        scopes: ['text'],
        enabled: true,
      },
    ];

    const controller = new DomController('');
    controller.update(cfg, createDefaultCrowdSnapshot());

    let symbolTagGetterCalls = 0;
    const ownProtoAuthor = JSON.parse(
      JSON.stringify({
        ...tweet.author,
        restId: '990100',
        screenName: 'proto_author',
      })
    ) as Record<string, unknown>;
    Object.defineProperty(ownProtoAuthor, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });

    const ownProtoTweet = JSON.parse(
      JSON.stringify({
        ...tweet,
        tweetId: '33301',
        text: 'c1_2_spam_token proto',
        author: { ...tweet.author, restId: '990101', screenName: 'proto_t' },
      })
    ) as Record<string, unknown>;
    Object.defineProperty(ownProtoTweet, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });

    const tagGetterAuthor = {
      ...tweet.author,
      restId: '990102',
      screenName: 'tag_getter',
    };
    Object.defineProperty(tagGetterAuthor, Symbol.toStringTag, {
      configurable: true,
      get() {
        symbolTagGetterCalls += 1;
        return 'Object';
      },
    });

    const badFocalTweet: ExtractedTweet = {
      ...tweet,
      tweetId: '33302',
      text: 'c1_2_spam_token focal constructor',
      scene: 'reply',
      isReply: true,
      inReplyToTweetId: '33300',
      focalTweetId: '33300',
      focalAuthor: {
        restId: 'constructor',
        screenName: 'op_user',
        name: 'OP',
        followersCount: 500,
      },
      author: {
        ...tweet.author,
        restId: '990103',
        screenName: 'focal_bad',
      },
    };

    const validSpamTweet: ExtractedTweet = {
      ...tweet,
      tweetId: '33303',
      text: 'c1_2_spam_token clean',
      author: {
        ...tweet.author,
        restId: '990104',
        screenName: 'clean_spam',
      },
    };

    controller.ingest(
      {
        '33301': { tweet: ownProtoTweet as unknown as ExtractedTweet },
        '33302': { tweet: badFocalTweet },
        '33303': { tweet: validSpamTweet },
      },
      {
        proto_author: {
          author: ownProtoAuthor as unknown as ExtractedTweet['author'],
        },
        tag_getter: {
          author: tagGetterAuthor,
        },
      }
    );

    expect(symbolTagGetterCalls).toBe(0);
    expect(controller.findAuthor('990100')).toBeUndefined();
    expect(controller.findAuthor('990101')).toBeUndefined();
    expect(controller.findAuthor('990102')).toBeUndefined();
    expect(controller.findAuthor('990103')).toBeUndefined();
    expect(controller.findAuthor('990104')?.screenName).toBe('clean_spam');
    expect(
      controller
        .getSnapshot()
        .filter((x) => x.kind === 'collapse')
        .map((x) => x.tweet?.tweetId)
    ).toEqual(['33303']);
    controller.dispose();
  });

  it('BUG-M3-C1-3 regression: page-interceptor survives malformed percent-encoding and SecurityError on document.cookie at 0ms and still hooks fetch/XHR', async () => {
    vi.stubGlobal('defineContentScript', (def: unknown) => def);
    const mod = await import('../entrypoints/page-interceptor.content');
    const scriptDef = mod.default as { main: () => void };

    const origFetch = window.fetch;
    const origXhr = window.XMLHttpRequest;
    const origXhrOpen = origXhr.prototype.open;
    const cookieDesc =
      Object.getOwnPropertyDescriptor(Document.prototype, 'cookie') ??
      Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'cookie');

    try {
      // 1. Malformed percent-encoding in twid and ct0 cookies
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get() {
          return 'twid=%E0%A4%A; ct0=%ZZ';
        },
      });
      const baseFetch1 = vi.fn();
      window.fetch = baseFetch1 as unknown as typeof window.fetch;
      let readyCount = 0;
      const onReady = () => {
        readyCount += 1;
      };
      window.addEventListener('KXC_INTERCEPTOR_READY', onReady);
      expect(() => scriptDef.main()).not.toThrow();
      window.removeEventListener('KXC_INTERCEPTOR_READY', onReady);

      expect(readyCount).toBe(1);
      expect(window.fetch).not.toBe(baseFetch1);
      expect(window.XMLHttpRequest).not.toBe(origXhr);
      expect(window.XMLHttpRequest.prototype.open).not.toBe(origXhrOpen);

      // Sync state event also calls syncViewerFromCookie() -> must not throw
      expect(() =>
        window.dispatchEvent(
          new CustomEvent('KXC_SYNC_STATE', {
            detail: {
              config: createDefaultConfig('standard'),
              crowdSnapshot: createDefaultCrowdSnapshot(),
            },
          })
        )
      ).not.toThrow();

      // 2. SecurityError thrown when reading document.cookie
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get() {
          throw new DOMException('Cookies blocked', 'SecurityError');
        },
      });
      const baseFetch2 = vi.fn();
      window.fetch = baseFetch2 as unknown as typeof window.fetch;
      expect(() => scriptDef.main()).not.toThrow();
      expect(window.fetch).not.toBe(baseFetch2);
    } finally {
      window.fetch = origFetch;
      window.XMLHttpRequest = origXhr;
      delete (document as unknown as Record<string, unknown>).cookie;
      if (cookieDesc) {
        Object.defineProperty(Document.prototype, 'cookie', cookieDesc);
      }
    }
  });

  it('BUG-M3-C1-4 regression: content.ts ignores hostile getter-poisoned MAIN-world events with 0 getter calls / 0 unhandled errors and preserves newer viewerUid across early buffer replay', async () => {
    vi.stubGlobal('defineContentScript', (def: unknown) => def);
    let resolveShadowUi!: () => void;
    const shadowUiGate = new Promise<void>((resolve) => {
      resolveShadowUi = resolve;
    });
    vi.stubGlobal(
      'createShadowRootUi',
      async (_ctx: unknown, opts: { onMount: (c: HTMLElement) => unknown }) => {
        await shadowUiGate;
        const host = document.createElement('div');
        document.body.appendChild(host);
        let mounted: unknown;
        return {
          mount() {
            mounted = opts.onMount(host);
          },
          remove() {
            (mounted as { unmount?: () => void })?.unmount?.();
            host.remove();
          },
        };
      }
    );

    const cfg = createDefaultConfig('standard');
    cfg.interceptionMode = 'collapse';
    const snapshot = createDefaultCrowdSnapshot();
    const env = mockChrome({
      kxc_filter_config_v1: cfg,
      kxc_crowd_snapshot_v1: snapshot,
    });
    env.api.runtime.sendMessage.mockImplementation(
      async (msg: { action?: { type?: string } }) => {
        if (msg?.action?.type === 'state.get') {
          return {
            ok: true,
            data: {
              config: cfg,
              snapshot,
              logs: [],
              stats: {
                todayDate: '2026-11-28',
                todayBlocked: 0,
                totalBlocked: 0,
                byRule: {},
              },
              sync: { status: 'idle', source: 'builtin' },
              cloudSync: { enabled: false, status: 'idle' },
              health: {
                status: 'ok',
                consecutiveZeroCount: 0,
                endpoints: [],
                topKeys: [],
              },
              operations: [],
              imports: [],
            },
          };
        }
        return { ok: true, data: undefined };
      }
    );

    // Mount a short emoji reply on focal post authored by '888999'
    document.body.innerHTML = `
      <div data-testid="cellInnerDiv" id="c1-4-cell">
        <article data-testid="tweet">
          <a href="/reader_x/status/777001"><time>now</time></a>
          <div><button data-testid="caret">More</button></div>
        </article>
      </div>
    `;
    const readerReply: ExtractedTweet = {
      ...tweet,
      tweetId: '777001',
      text: '🔥🔥🔥',
      scene: 'reply',
      isReply: true,
      inReplyToTweetId: '777000',
      focalTweetId: '777000',
      focalAuthor: {
        restId: '888999',
        screenName: 'viewer_self',
        name: 'Viewer Self',
        followersCount: 1000,
      },
      author: {
        ...tweet.author,
        restId: '777111',
        screenName: 'reader_x',
        followersCount: 20,
      },
    };

    // Temporarily hide document.body so content.ts enters early-boot buffering before controller mounts
    const realBody = document.body;
    const bodyDesc = Object.getOwnPropertyDescriptor(
      Document.prototype,
      'body'
    );
    let hideBody = true;
    Object.defineProperty(document, 'body', {
      configurable: true,
      get() {
        return hideBody ? null : realBody;
      },
    });

    const invalidationCbs: Array<() => void> = [];
    const fakeCtx = {
      isInvalid: false,
      onInvalidated(cb: () => void) {
        invalidationCbs.push(cb);
      },
      setInterval() {
        return 0;
      },
    };

    const unhandledErrors: unknown[] = [];
    const onWinError = (e: ErrorEvent) => {
      unhandledErrors.push(e.error ?? e.message);
    };
    window.addEventListener('error', onWinError);

    try {
      const contentMod = await import('../entrypoints/content');
      const contentDef = contentMod.default as {
        main: (ctx: typeof fakeCtx) => Promise<void>;
      };
      const mainPromise = contentDef.main(fakeCtx);

      // 1. Early buffered KXC_GRAPHQL_PROCESSED carries stale viewerUid '111000', followed by newer KXC_VIEWER_DETECTED '888999'
      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            viewerUid: '111000',
            decisionsByTweetId: { '777001': { tweet: readerReply } },
            authorsByScreenName: {},
            interceptedLogs: [],
          },
        })
      );
      window.dispatchEvent(
        new CustomEvent('KXC_VIEWER_DETECTED', {
          detail: {
            restId: '888999',
            screenName: 'viewer_self',
            accountAgeDays: 500,
            followersCount: 1000,
            reporterHash: 'a'.repeat(64),
          },
        })
      );

      // 2. Dispatch hostile getter-poisoned MAIN-world events across all listeners
      let hostileGetterCalls = 0;
      const poisonViewerDetail: Record<string, unknown> = {};
      Object.defineProperty(poisonViewerDetail, 'restId', {
        enumerable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile viewer getter');
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_VIEWER_DETECTED', { detail: poisonViewerDetail })
      );

      const poisonBlockDetail: Record<string, unknown> = {};
      Object.defineProperty(poisonBlockDetail, 'targetUid', {
        enumerable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile nativeBlock getter');
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_NATIVE_BLOCK_DETECTED', {
          detail: poisonBlockDetail,
        })
      );

      const poisonHealthDetail: Record<string, unknown> = {};
      Object.defineProperty(poisonHealthDetail, 'status', {
        enumerable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile parseHealth getter');
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_PARSE_HEALTH', { detail: poisonHealthDetail })
      );

      const ownDetailGetterEvent = new Event('KXC_VIEWER_DETECTED');
      Object.defineProperty(ownDetailGetterEvent, 'detail', {
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile event.detail getter');
        },
      });
      window.dispatchEvent(ownDetailGetterEvent);

      // Let DOMContentLoaded & createShadowRootUi finish so buffer replays
      hideBody = false;
      document.dispatchEvent(new Event('DOMContentLoaded'));
      resolveShadowUi();
      await mainPromise;
      await new Promise((r) => setTimeout(r, 10));

      expect(hostileGetterCalls).toBe(0);
      expect(unhandledErrors).toHaveLength(0);
      // Newer viewerUid '888999' MUST be preserved across buffer replay -> own-post reader reply is NOT collapsed!
      const article = realBody.querySelector('article')!;
      expect(article.hasAttribute('data-kxc-hidden')).toBe(false);
    } finally {
      window.removeEventListener('error', onWinError);
      delete (document as unknown as Record<string, unknown>).body;
      if (bodyDesc) {
        Object.defineProperty(Document.prototype, 'body', bodyDesc);
      }
      fakeCtx.isInvalid = true;
      invalidationCbs.forEach((cb) => cb());
    }
  });

  it('BUG-M3-C2-2 regression: main-bridge.ts rejects hostile then/nested/symbol getters and forged KXC_MAIN_RESULT without dropping pending requestId', async () => {
    mockChrome();
    document.cookie = 'twid=u%3D987654';
    const bridge = createMainBridge();
    let hostileGetterCalls = 0;
    let forgedDispatched = 0;
    const unhandledRejections: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandledRejections.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);

    const onCommand = (event: Event) => {
      const { requestId } = (event as CustomEvent).detail as {
        requestId: string;
      };

      // 1. Hostile then getter with matching requestId arriving BEFORE genuine response
      const thenPoison: Record<string, unknown> = {
        requestId,
        ok: true,
        viewerUid: '111',
      };
      Object.defineProperty(thenPoison, 'then', {
        enumerable: true,
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile then getter');
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', { detail: thenPoison })
      );

      // 2. Hostile plain then function (thenable assimilation attempt)
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: {
            requestId,
            ok: true,
            then() {
              hostileGetterCalls += 1;
            },
          },
        })
      );

      // 3. Nested user/viewer & error property getters
      const nestedUserPoison: Record<string, unknown> = {
        uid: '42',
        screenName: 'alice',
      };
      Object.defineProperty(nestedUserPoison, 'name', {
        enumerable: true,
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('hostile nested user.name getter');
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, user: nestedUserPoison },
        })
      );

      const errorGetterPoison: Record<string, unknown> = {
        requestId,
        ok: false,
      };
      Object.defineProperty(errorGetterPoison, 'error', {
        enumerable: true,
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          return 'boom';
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', { detail: errorGetterPoison })
      );

      // 4. [Symbol.toStringTag] getter trap
      const symTagPoison: Record<string, unknown> = {
        requestId,
        ok: true,
        viewerUid: '222',
      };
      Object.defineProperty(symTagPoison, Symbol.toStringTag, {
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          return 'Object';
        },
      });
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', { detail: symTagPoison })
      );

      // 5. Forged invalid plain KXC_MAIN_RESULT payloads with matching requestId
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: 'not-boolean' },
        })
      );
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, viewerUid: 99999 },
        })
      );
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, forgedExtra: 'spoof' },
        })
      );
      forgedDispatched += 1;

      // 6. Genuine plain KXC_MAIN_RESULT arrives afterwards -> must still resolve!
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', {
            detail: { requestId, ok: true, viewerUid: '987654' },
          })
        );
      }, 5);
    };

    window.addEventListener('KXC_MAIN_COMMAND', onCommand);
    try {
      const res = await bridge.request('GET_VIEWER');
      expect(forgedDispatched).toBe(1);
      expect(res).toEqual({
        requestId: expect.any(String),
        ok: true,
        viewerUid: '987654',
      });
      expect(hostileGetterCalls).toBe(0);
      expect(unhandledRejections).toHaveLength(0);
    } finally {
      document.cookie = 'twid=; Max-Age=0';
      window.removeEventListener('KXC_MAIN_COMMAND', onCommand);
      process.off('unhandledRejection', onUnhandled);
      bridge.dispose();
    }
  });

  it('BUG-M3-C2-2 regression: content.ts catches GET_VIEWER failures and sanitizes KXC_GRAPHQL_PROCESSED.interceptedLogs with 0 getter calls while forwarding clean entries', async () => {
    vi.stubGlobal('defineContentScript', (def: unknown) => def);
    vi.stubGlobal(
      'createShadowRootUi',
      async (_ctx: unknown, opts: { onMount: (c: HTMLElement) => unknown }) => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        let mounted: unknown;
        return {
          mount() {
            mounted = opts.onMount(host);
          },
          remove() {
            (mounted as { unmount?: () => void })?.unmount?.();
            host.remove();
          },
        };
      }
    );

    const cfg = createDefaultConfig('standard');
    const snapshot = createDefaultCrowdSnapshot();
    const env = mockChrome({
      kxc_filter_config_v1: cfg,
      kxc_crowd_snapshot_v1: snapshot,
    });

    const appendedBatches: unknown[][] = [];
    env.api.runtime.sendMessage.mockImplementation(
      async (msg: { action?: { type?: string; entries?: unknown[] } }) => {
        // Simulate structuredClone serialization performed by real chrome.runtime.sendMessage
        const clonedMsg = structuredClone(msg);
        if (clonedMsg?.action?.type === 'state.get') {
          return {
            ok: true,
            data: {
              config: cfg,
              snapshot,
              logs: [],
              stats: {
                todayDate: '2026-11-30',
                todayBlocked: 0,
                totalBlocked: 0,
                byRule: {},
              },
              sync: { status: 'idle', source: 'builtin' },
              cloudSync: { enabled: false, status: 'idle' },
              health: {
                status: 'ok',
                consecutiveZeroCount: 0,
                endpoints: [],
                topKeys: [],
              },
              operations: [],
              imports: [],
            },
          };
        }
        if (
          clonedMsg?.action?.type === 'logs.append' &&
          Array.isArray(clonedMsg.action.entries)
        ) {
          appendedBatches.push(clonedMsg.action.entries);
        }
        return { ok: true, data: undefined };
      }
    );

    let hostileGetterCalls = 0;
    const unhandledRejections: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandledRejections.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);

    // Reply to GET_VIEWER with hostile then getter followed by a failure response -> 0 unhandled rejections
    const onMainCmd = (event: Event) => {
      const { requestId, command: cmd } = (event as CustomEvent).detail as {
        requestId: string;
        command: string;
      };
      if (cmd === 'GET_VIEWER') {
        const poison: Record<string, unknown> = { requestId, ok: true };
        Object.defineProperty(poison, 'then', {
          enumerable: true,
          configurable: true,
          get() {
            hostileGetterCalls += 1;
            throw new Error('GET_VIEWER then getter');
          },
        });
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', { detail: poison })
        );
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', {
            detail: { requestId, ok: false, error: 'Timed out', code: 'TIMEOUT' },
          })
        );
      }
    };
    window.addEventListener('KXC_MAIN_COMMAND', onMainCmd);

    const invalidationCbs: Array<() => void> = [];
    const fakeCtx = {
      isInvalid: false,
      onInvalidated(cb: () => void) {
        invalidationCbs.push(cb);
      },
      setInterval() {
        return 0;
      },
    };

    try {
      const contentMod = await import('../entrypoints/content');
      const contentDef = contentMod.default as {
        main: (ctx: typeof fakeCtx) => Promise<void>;
      };
      await contentDef.main(fakeCtx);

      const cleanEntry = {
        id: 'log-clean-1',
        tweetId: '880011',
        authorUid: '440011',
        authorScreenName: 'clean_author',
        authorName: 'Clean Author',
        tweetSnippet: 'Clean intercepted log snippet',
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Short reply',
        timestamp: 1_700_000_000_000,
        evidence: [{ label: 'Rule', value: 'reply_spam' }],
      };

      const nestedGetterEntry: Record<string, unknown> = {
        ...cleanEntry,
        id: 'log-nested-getter',
      };
      const badEvidenceItem: Record<string, unknown> = { label: 'Trap' };
      Object.defineProperty(badEvidenceItem, 'value', {
        enumerable: true,
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('nested log evidence getter');
        },
      });
      nestedGetterEntry.evidence = [badEvidenceItem];

      const nestedThenEntry = {
        ...cleanEntry,
        id: 'log-nested-then',
        evidence: [{ label: 'Trap', value: 'ok', then: 'forbidden' }],
      };

      const ownProtoEntry = JSON.parse(
        '{"id":"log-proto","tweetId":"880012","__proto__":{"polluted":true}}'
      ) as Record<string, unknown>;

      const mixedLogs: unknown[] = [
        cleanEntry,
        null,
        nestedGetterEntry,
        nestedThenEntry,
        ownProtoEntry,
      ];
      Object.defineProperty(mixedLogs, '1', {
        enumerable: true,
        configurable: true,
        get() {
          hostileGetterCalls += 1;
          throw new Error('interceptedLogs element getter');
        },
      });

      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: mixedLogs,
          },
        })
      );

      await new Promise((r) => setTimeout(r, 15));

      expect(hostileGetterCalls).toBe(0);
      expect(unhandledRejections).toHaveLength(0);
      expect(appendedBatches).toHaveLength(1);
      expect(appendedBatches[0]).toEqual([cleanEntry]);
    } finally {
      window.removeEventListener('KXC_MAIN_COMMAND', onMainCmd);
      process.off('unhandledRejection', onUnhandled);
      fakeCtx.isInvalid = true;
      invalidationCbs.forEach((cb) => cb());
    }
  });

  it('BUG-M3-R3-1 & BUG-M3-R3-2: main-bridge rejects 40x6 shared-reference DAGs and custom-prototype forged Events without consuming pending requestId', async () => {
    mockChrome({});

    // Build 7-object 40x6 acyclic shared-reference DAG
    let dagNode: unknown = 'leaf';
    for (let d = 0; d < 6; d++) {
      const next: Record<string, unknown> = {};
      for (let k = 0; k < 40; k++) {
        next[`k${k}`] = dagNode;
      }
      dagNode = next;
    }

    const tDirectStart = performance.now();
    expect(cloneSafeMainPayload(dagNode, 6)).toEqual({ ok: false });
    expect(performance.now() - tDirectStart).toBeLessThan(25);

    // Legitimate 20,000-ID FETCH_EXISTING_BLOCKS payload still succeeds within 25,000 budget
    const twentyThousandIds = Array.from({ length: 20_000 }, (_, i) =>
      String(100_000 + i)
    );
    const largeValid = cloneSafeMainPayload(
      {
        requestId: 'req-20k',
        ok: true,
        ids: twentyThousandIds,
        nextCursor: '0',
        viewerUid: '777',
      },
      6
    );
    expect(largeValid.ok).toBe(true);

    let protoGetterCalls = 0;
    const bridge = createMainBridge();
    const onCmd = (event: Event) => {
      const { requestId, command: cmd } = (event as CustomEvent).detail as {
        requestId: string;
        command: string;
      };
      if (cmd !== 'GET_VIEWER') return;
      event.stopImmediatePropagation();

      // Attack 1: 40x6 shared-reference DAG inside KXC_MAIN_RESULT
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, extra: dagNode },
        })
      );

      // Attack 2: Forged custom-prototype Event inheriting from CustomEvent.prototype with own data detail
      const customProto = Object.create(CustomEvent.prototype) as object;
      Object.defineProperty(customProto, 'sneaky', {
        get() {
          protoGetterCalls += 1;
          return true;
        },
      });
      const forgedEv = new Event('KXC_MAIN_RESULT');
      Object.setPrototypeOf(forgedEv, customProto);
      Object.defineProperty(forgedEv, 'detail', {
        value: {
          requestId,
          ok: false,
          error: 'FORGED_CUSTOM_PROTO_EVENT',
          code: 'NO_SESSION',
        },
        enumerable: true,
        configurable: true,
      });
      window.dispatchEvent(forgedEv);

      // Attack 3: Subclassed CustomEvent with own data detail
      class ForgedSubCustomEvent extends CustomEvent<unknown> {}
      const subEv = new ForgedSubCustomEvent('KXC_MAIN_RESULT', {
        detail: {
          requestId,
          ok: false,
          error: 'FORGED_SUBCLASS_EVENT',
          code: 'NO_SESSION',
        },
      });
      Object.defineProperty(subEv, 'detail', {
        value: {
          requestId,
          ok: false,
          error: 'FORGED_SUBCLASS_OWN_DETAIL',
          code: 'NO_SESSION',
        },
        enumerable: true,
        configurable: true,
      });
      window.dispatchEvent(subEv);

      // Genuine reply dispatched after all attacks must resolve cleanly!
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_RESULT', {
          detail: { requestId, ok: true, viewerUid: '99887766' },
        })
      );
    };

    window.addEventListener('KXC_MAIN_COMMAND', onCmd, true);
    try {
      const tReqStart = performance.now();
      const res = await bridge.request('GET_VIEWER');
      const tReqElapsed = performance.now() - tReqStart;
      expect(tReqElapsed).toBeLessThan(25);
      expect(protoGetterCalls).toBe(0);
      expect(res).toEqual({
        requestId: expect.any(String),
        ok: true,
        viewerUid: '99887766',
      });
    } finally {
      window.removeEventListener('KXC_MAIN_COMMAND', onCmd, true);
      bridge.dispose();
    }
  });

  it('BUG-M3-R3-1 & BUG-M3-R3-2: entrypoints/content.ts rejects custom-prototype events and bounds 2,000-item DAG log batches in < 25ms', async () => {
    ;(globalThis as Record<string, unknown>).defineContentScript = (
      cfg: unknown
    ) => cfg;
    ;(globalThis as Record<string, unknown>).createShadowRootUi = async (
      _ctx: unknown,
      opts: { onMount: (el: HTMLElement) => unknown; onRemove?: (m: unknown) => void }
    ) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      let mountedVal: unknown;
      return {
        mount() {
          mountedVal = opts.onMount(host);
        },
        remove() {
          opts.onRemove?.(mountedVal);
          host.remove();
        },
      };
    };

    const env = mockChrome({});
    const viewerSets: unknown[] = [];
    const appendedBatches: unknown[][] = [];
    env.api.runtime.sendMessage.mockImplementation(
      async (msg: {
        type?: string;
        action?: { type?: string; viewer?: unknown; entries?: unknown[] };
      }) => {
        if (msg?.action?.type === 'state.get') {
          return {
            ok: true,
            data: {
              config: createDefaultConfig('standard'),
              snapshot: createDefaultCrowdSnapshot(),
              logs: [],
              stats: {
                todayDate: '2026-11-30',
                todayBlocked: 0,
                totalBlocked: 0,
                byRule: {},
              },
              sync: { status: 'idle', source: 'builtin' },
              cloudSync: { enabled: false, status: 'idle' },
              health: {
                status: 'ok',
                consecutiveZeroCount: 0,
                endpoints: [],
                topKeys: [],
              },
              operations: [],
              imports: [],
            },
          };
        }
        if (msg?.action?.type === 'viewer.set') {
          viewerSets.push(msg.action.viewer);
        }
        if (
          msg?.action?.type === 'logs.append' &&
          Array.isArray(msg.action.entries)
        ) {
          appendedBatches.push(msg.action.entries);
        }
        return { ok: true, data: undefined };
      }
    );

    const onMainCmd = (event: Event) => {
      const { requestId, command: cmd } = (event as CustomEvent).detail as {
        requestId: string;
        command: string;
      };
      if (cmd === 'GET_VIEWER') {
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', {
            detail: { requestId, ok: true, viewerUid: '12345' },
          })
        );
      }
    };
    window.addEventListener('KXC_MAIN_COMMAND', onMainCmd);

    const invalidationCbs: Array<() => void> = [];
    const fakeCtx = {
      isInvalid: false,
      onInvalidated(cb: () => void) {
        invalidationCbs.push(cb);
      },
      setInterval() {
        return 0;
      },
    };

    try {
      const contentMod = await import('../entrypoints/content');
      const contentDef = contentMod.default as {
        main: (ctx: typeof fakeCtx) => Promise<void>;
      };
      await contentDef.main(fakeCtx);

      // 1. Forged custom-prototype KXC_VIEWER_DETECTED event with own detail is ignored
      const customProto = Object.create(CustomEvent.prototype) as object;
      const forgedViewerEv = new Event('KXC_VIEWER_DETECTED');
      Object.setPrototypeOf(forgedViewerEv, customProto);
      Object.defineProperty(forgedViewerEv, 'detail', {
        value: {
          restId: '666777888',
          screenName: 'forged',
          accountAgeDays: 100,
          followersCount: 100,
          reporterHash: 'f'.repeat(64),
        },
        enumerable: true,
        configurable: true,
      });
      window.dispatchEvent(forgedViewerEv);
      await new Promise((r) => setTimeout(r, 10));
      expect(viewerSets).toHaveLength(0);

      // 2. 2,000-element batch of 40x6 DAGs in interceptedLogs terminates in < 25ms via shared batchBudget
      let dagEntry: unknown = 'leaf';
      for (let d = 0; d < 6; d++) {
        const next: Record<string, unknown> = {};
        for (let k = 0; k < 40; k++) {
          next[`k${k}`] = dagEntry;
        }
        dagEntry = next;
      }
      const dagBatch = Array.from({ length: 2000 }, () => dagEntry);

      const tBatchStart = performance.now();
      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: dagBatch,
          },
        })
      );
      const tBatchElapsed = performance.now() - tBatchStart;
      expect(tBatchElapsed).toBeLessThan(25);
      await new Promise((r) => setTimeout(r, 10));
      expect(appendedBatches).toHaveLength(0);
    } finally {
      window.removeEventListener('KXC_MAIN_COMMAND', onMainCmd);
      fakeCtx.isInvalid = true;
      invalidationCbs.forEach((cb) => cb());
    }
  });

  it('BUG-M3-I4-R2-1 & BUG-M3-I4-1: sanitizeInterceptedLogs isolates per-entry DAG failures, forwards all 2,000 valid entries with evidence, and bounds 1,500-ref wide objects in < 50ms', async () => {
    ;(globalThis as Record<string, unknown>).defineContentScript = (
      cfg: unknown
    ) => cfg;
    ;(globalThis as Record<string, unknown>).createShadowRootUi = async (
      _ctx: unknown,
      opts: {
        onMount: (el: HTMLElement) => unknown;
        onRemove?: (m: unknown) => void;
      }
    ) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      let mountedVal: unknown;
      return {
        mount() {
          mountedVal = opts.onMount(host);
        },
        remove() {
          opts.onRemove?.(mountedVal);
          host.remove();
        },
      };
    };

    const env = mockChrome({});
    const appendedBatches: unknown[][] = [];
    env.api.runtime.sendMessage.mockImplementation(
      async (msg: {
        type?: string;
        action?: { type?: string; entries?: unknown[] };
      }) => {
        if (msg?.action?.type === 'state.get') {
          return {
            ok: true,
            data: {
              config: createDefaultConfig('standard'),
              snapshot: createDefaultCrowdSnapshot(),
              logs: [],
              stats: {
                todayDate: '2026-11-30',
                todayBlocked: 0,
                totalBlocked: 0,
                byRule: {},
              },
              sync: { status: 'idle', source: 'builtin' },
              cloudSync: { enabled: false, status: 'idle' },
              health: {
                status: 'ok',
                consecutiveZeroCount: 0,
                endpoints: [],
                topKeys: [],
              },
              operations: [],
              imports: [],
            },
          };
        }
        if (
          msg?.action?.type === 'logs.append' &&
          Array.isArray(msg.action.entries)
        ) {
          appendedBatches.push(msg.action.entries);
        }
        return { ok: true, data: undefined };
      }
    );

    const onMainCmd = (event: Event) => {
      const { requestId, command: cmd } = (event as CustomEvent).detail as {
        requestId: string;
        command: string;
      };
      if (cmd === 'GET_VIEWER') {
        window.dispatchEvent(
          new CustomEvent('KXC_MAIN_RESULT', {
            detail: { requestId, ok: true, viewerUid: '12345' },
          })
        );
      }
    };
    window.addEventListener('KXC_MAIN_COMMAND', onMainCmd);

    const invalidationCbs: Array<() => void> = [];
    const fakeCtx = {
      isInvalid: false,
      onInvalidated(cb: () => void) {
        invalidationCbs.push(cb);
      },
      setInterval() {
        return 0;
      },
    };

    try {
      const contentMod = await import('../entrypoints/content');
      const contentDef = contentMod.default as {
        main: (ctx: typeof fakeCtx) => Promise<void>;
      };
      await contentDef.main(fakeCtx);

      // 1. [dagEntry, cleanEntry] forwards [cleanEntry] (zero head-of-line poisoning even with shared valid leaf)
      const sharedEvidence = { label: 'Matched Keyword', value: 'promo_link' };
      let dagEntry: unknown = sharedEvidence;
      for (let d = 0; d < 6; d++) {
        const next: Record<string, unknown> = {};
        for (let k = 0; k < 40; k++) {
          next[`k${k}`] = dagEntry;
        }
        dagEntry = next;
      }
      const cleanEntry = {
        id: 'clean-after-dag-1',
        tweetId: '9911001',
        authorUid: '8811001',
        authorScreenName: 'real_spam',
        authorName: 'Real Spam',
        tweetSnippet: 'Buy now',
        scene: 'timeline',
        ruleId: 'keyword',
        reasonText: 'Keyword hit',
        timestamp: 1_700_000_000_000,
        evidence: [sharedEvidence],
        suspectedSignals: ['high_followers'],
      };

      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: [dagEntry, cleanEntry],
          },
        })
      );
      await new Promise((r) => setTimeout(r, 10));
      expect(appendedBatches).toHaveLength(1);
      expect(appendedBatches[0]).toEqual([cleanEntry]);

      // 2. 2,000 valid InterceptionLogEntry items (each with 2 evidence objects + suspectedSignals) forward all 2,000 entries
      const twoThousandValid = Array.from({ length: 2000 }, (_, i) => ({
        id: `valid-2k-${i}`,
        tweetId: String(7_000_000 + i),
        authorUid: String(8_000_000 + i),
        authorScreenName: `user_${i}`,
        authorName: `User ${i}`,
        tweetSnippet: `Snippet ${i}`,
        scene: 'reply',
        ruleId: 'reply_spam',
        reasonText: 'Spam reply',
        timestamp: 1_700_000_100_000 + i,
        evidence: [
          { key: 'len', label: 'Length', value: 2 },
          { key: 'bio', label: 'Bio', value: 'link' },
        ],
        suspectedFalsePositive: true,
        suspectedSignals: ['high_followers', 'trusted_context'],
      }));

      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: twoThousandValid,
          },
        })
      );
      await new Promise((r) => setTimeout(r, 10));
      expect(appendedBatches).toHaveLength(2);
      expect(appendedBatches[1]).toHaveLength(2000);

      // 3. new Array(1500).fill(wideObj) and wrapped wideObj (50,000 keys) finish in < 50ms via sharedRejected WeakSet
      const wideObj: Record<string, number> = {};
      for (let k = 0; k < 50_000; k++) {
        wideObj[`k${k}`] = 1;
      }
      const wideBatch = new Array<unknown>(1500).fill(wideObj);
      const tWideStart = performance.now();
      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: wideBatch,
          },
        })
      );
      const tWideElapsed = performance.now() - tWideStart;
      expect(tWideElapsed).toBeLessThan(50);

      const wrappedWideBatch = Array.from({ length: 1500 }, (_, i) => ({
        id: `wrap-${i}`,
        nested: wideObj,
      }));
      const tWrappedStart = performance.now();
      window.dispatchEvent(
        new CustomEvent('KXC_GRAPHQL_PROCESSED', {
          detail: {
            decisionsByTweetId: {},
            authorsByScreenName: {},
            interceptedLogs: wrappedWideBatch,
          },
        })
      );
      expect(performance.now() - tWrappedStart).toBeLessThan(50);
      await new Promise((r) => setTimeout(r, 10));
      expect(appendedBatches).toHaveLength(2);
    } finally {
      window.removeEventListener('KXC_MAIN_COMMAND', onMainCmd);
      fakeCtx.isInvalid = true;
      invalidationCbs.forEach((cb) => cb());
    }
  });
});

describe('sidebar nav entry overflow guard & preference toggle', () => {
  const activeNavControllers: DomController[] = [];

  afterEach(() => {
    while (activeNavControllers.length > 0) {
      activeNavControllers.pop()!.dispose();
    }
    document.documentElement.removeAttribute('data-kxc-hide-left-nav-bloat');
  });

  function setupSidebarDom(opts: {
    clientHeight: number;
    topNativeHeight: number;
    bottomHeight: number;
    navEntryHeight: number;
    bloatSavings?: number;
    pillPadding?: string;
    nestedPillWrapper?: boolean;
    flexGrowTop?: boolean;
  }) {
    let clientHeight = opts.clientHeight;
    let topNativeHeight = opts.topNativeHeight;
    const bottomHeight = opts.bottomHeight;
    const navEntryHeight = opts.navEntryHeight;
    const bloatSavings = opts.bloatSavings ?? 100;
    const pillMarkup = (label: string) => {
      const inner = `<div style="padding: ${opts.pillPadding ?? '12px'}; display: flex;"><svg width="26" height="26"></svg><span>${label}</span></div>`;
      return opts.nestedPillWrapper
        ? `<div style="padding: 0;">${inner}</div>`
        : inner;
    };

    document.body.innerHTML = `
      <header role="banner">
        <div id="kxc-nav-scroll" style="overflow-y: auto; height: ${clientHeight}px; display: flex; flex-direction: column; justify-content: space-between;">
          <div id="kxc-nav-top"${opts.flexGrowTop ? ' style="flex-grow: 1;"' : ''}>
            <nav role="navigation">
              <a href="/home">${pillMarkup('Home')}</a>
              <a href="/i/grok">${pillMarkup('Grok')}</a>
              <button data-testid="AppTabBar_More_Menu">More</button>
            </nav>
            <div id="kxc-post-btn"><button>Post</button></div>
          </div>
          <div id="kxc-nav-bottom">
            <button data-testid="SideNav_AccountSwitcher_Button">Account</button>
          </div>
        </div>
      </header>
    `;

    const scrollEl = document.getElementById('kxc-nav-scroll')!;
    const topEl = document.getElementById('kxc-nav-top')!;
    const navEl = topEl.querySelector<HTMLElement>('nav[role="navigation"]')!;
    const postEl = document.getElementById('kxc-post-btn')!;
    const bottomEl = document.getElementById('kxc-nav-bottom')!;

    const effectiveTopHeight = () => {
      const bloatHidden =
        document.documentElement.dataset.kxcHideLeftNavBloat === 'true';
      const navHost = document.querySelector<HTMLElement>(
        'kxc-inline[data-kxc-kind="nav"]'
      );
      const navVisible = Boolean(
        navHost && navHost.style.display !== 'none' && !navHost.hidden
      );
      return (
        topNativeHeight -
        (bloatHidden ? bloatSavings : 0) +
        (navVisible ? navEntryHeight : 0)
      );
    };

    const makeRect = (height: number, top = 0): DOMRect =>
      ({
        height,
        width: 240,
        top,
        left: 0,
        right: 240,
        bottom: top + height,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    Object.defineProperty(scrollEl, 'clientHeight', {
      configurable: true,
      get: () => clientHeight,
    });
    Object.defineProperty(scrollEl, 'scrollHeight', {
      configurable: true,
      get: () =>
        Math.max(clientHeight, Math.ceil(effectiveTopHeight() + bottomHeight)),
    });

    topEl.getBoundingClientRect = () =>
      makeRect(
        opts.flexGrowTop
          ? Math.max(effectiveTopHeight(), clientHeight - bottomHeight)
          : effectiveTopHeight()
      );
    navEl.getBoundingClientRect = () =>
      makeRect(Math.max(0, effectiveTopHeight() - 52));
    postEl.getBoundingClientRect = () => makeRect(52);
    bottomEl.getBoundingClientRect = () =>
      makeRect(
        bottomHeight,
        Math.max(effectiveTopHeight(), clientHeight - bottomHeight)
      );

    const attachHostHeight = () => {
      const navHost = document.querySelector<HTMLElement>(
        'kxc-inline[data-kxc-kind="nav"]'
      );
      if (navHost) {
        navHost.getBoundingClientRect = () => {
          const visible = navHost.style.display !== 'none' && !navHost.hidden;
          return makeRect(visible ? navEntryHeight : 0);
        };
      }
      return navHost;
    };

    return {
      scrollEl,
      attachHostHeight,
      setClientHeight: (next: number) => {
        clientHeight = next;
        scrollEl.style.height = `${next}px`;
      },
      setTopNativeHeight: (next: number) => {
        topNativeHeight = next;
      },
    };
  }

  it('auto-hides sidebar nav entry when it would cause 1px overflow and restores when space opens up', () => {
    // Reproduces Issue #2: clientHeight = 763px, native height = 713.5px (649.5 + 64),
    // adding 50.25px nav entry makes total 763.75 -> ceil 764px (1px overflow scrollbar).
    const env = setupSidebarDom({
      clientHeight: 763,
      topNativeHeight: 649.5,
      bottomHeight: 64,
      navEntryHeight: 50.25,
      bloatSavings: 100,
    });
    const controller = new DomController('');
    activeNavControllers.push(controller);
    const config = createDefaultConfig();
    controller.update(config, createDefaultCrowdSnapshot());
    controller.start();

    const host = env.attachHostHeight();
    expect(host).toBeTruthy();
    controller.scan();

    // Must not introduce overflow scrollbar when native nav just fits
    expect(host!.style.display).toBe('none');
    expect(host!.dataset.kxcNavOverflowHidden).toBe('true');
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );

    // Repeated scans/resizes at the same tight height remain stable without overflow
    controller.scan();
    window.dispatchEvent(new Event('resize'));
    expect(host!.style.display).toBe('none');
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );

    // Expanding window height restores the sidebar shortcut cleanly
    env.setClientHeight(820);
    window.dispatchEvent(new Event('resize'));
    expect(host!.style.display).toBe('block');
    expect(host!.dataset.kxcNavOverflowHidden).toBeUndefined();
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );

    // Shrinking back to 763px hides it again
    env.setClientHeight(763);
    window.dispatchEvent(new Event('resize'));
    expect(host!.style.display).toBe('none');
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );

    // Enabling hideLeftNavBloat frees 100px -> entry automatically comes back at 763px
    const withCleanNav = structuredClone(config);
    withCleanNav.uiClean = {
      ...withCleanNav.uiClean!,
      hideLeftNavBloat: true,
    };
    controller.update(withCleanNav, createDefaultCrowdSnapshot());
    expect(host!.style.display).toBe('block');
    expect(host!.dataset.kxcNavOverflowHidden).toBeUndefined();
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );
  });

  it('skips redundant DOM display probes while resizing within clearly insufficient height and restores in flex-grow layouts', () => {
    const env = setupSidebarDom({
      clientHeight: 720,
      topNativeHeight: 649.5,
      bottomHeight: 64,
      navEntryHeight: 50.25,
      flexGrowTop: true,
    });
    const controller = new DomController('');
    activeNavControllers.push(controller);
    controller.update(createDefaultConfig(), createDefaultCrowdSnapshot());
    controller.start();

    const host = env.attachHostHeight()!;
    controller.scan();
    expect(host.style.display).toBe('none');

    // Track display flips while resizing from 720 -> 740 (freeSpace 6.5 -> 26.5, still far below 52.25)
    let blockAssignments = 0;
    const styleProto = Object.getPrototypeOf(host.style);
    const displayDesc = Object.getOwnPropertyDescriptor(styleProto, 'display')!;
    Object.defineProperty(host.style, 'display', {
      configurable: true,
      get() {
        return displayDesc.get!.call(this);
      },
      set(val: string) {
        if (val === 'block') blockAssignments += 1;
        displayDesc.set!.call(this, val);
      },
    });

    for (const h of [725, 730, 735, 740]) {
      env.setClientHeight(h);
      window.dispatchEvent(new Event('resize'));
      expect(host.style.display).toBe('none');
    }
    expect(blockAssignments).toBe(0);

    // Expanding into sufficient room in a flex-grow: 1 container still restores cleanly
    env.setClientHeight(820);
    window.dispatchEvent(new Event('resize'));
    expect(blockAssignments).toBe(1);
    expect(host.style.display).toBe('block');
    expect(env.scrollEl.scrollHeight).toBeLessThanOrEqual(
      env.scrollEl.clientHeight
    );
  });

  it('syncs compact native nav padding onto CSS variables even with nested wrapper elements', () => {
    const env = setupSidebarDom({
      clientHeight: 900,
      topNativeHeight: 600,
      bottomHeight: 64,
      navEntryHeight: 42,
      pillPadding: '8px 10px',
      nestedPillWrapper: true,
    });
    const controller = new DomController('');
    activeNavControllers.push(controller);
    controller.update(createDefaultConfig(), createDefaultCrowdSnapshot());
    controller.start();
    const host = env.attachHostHeight();
    expect(host).toBeTruthy();
    const navContainer = host!.shadowRoot!.querySelector<HTMLElement>(
      '.kxc-nav-root'
    )!;
    expect(navContainer.style.getPropertyValue('--kxc-nav-pad-top')).toBe('8px');
    expect(navContainer.style.getPropertyValue('--kxc-nav-pad-bottom')).toBe(
      '8px'
    );
    expect(navContainer.style.getPropertyValue('--kxc-nav-pad-x')).toBe('10px');
  });

  it('unmounts sidebar nav entry when showSidebarNavEntry is disabled and remounts when re-enabled', () => {
    setupSidebarDom({
      clientHeight: 900,
      topNativeHeight: 600,
      bottomHeight: 64,
      navEntryHeight: 50.25,
    });
    const controller = new DomController('');
    activeNavControllers.push(controller);
    const cfg = createDefaultConfig();
    controller.update(cfg, createDefaultCrowdSnapshot());
    controller.start();

    expect(
      document.querySelector('kxc-inline[data-kxc-kind="nav"]')
    ).not.toBeNull();
    expect(
      controller.getSnapshot().filter((item) => item.kind === 'nav')
    ).toHaveLength(1);

    // Turn off the sidebar shortcut explicitly
    const disabledCfg = { ...structuredClone(cfg), showSidebarNavEntry: false };
    controller.update(disabledCfg, createDefaultCrowdSnapshot());
    expect(document.querySelector('kxc-inline[data-kxc-kind="nav"]')).toBeNull();
    expect(
      controller.getSnapshot().filter((item) => item.kind === 'nav')
    ).toHaveLength(0);

    // Re-enable it
    const reEnabledCfg = structuredClone(cfg);
    delete reEnabledCfg.showSidebarNavEntry;
    controller.update(reEnabledCfg, createDefaultCrowdSnapshot());
    expect(
      document.querySelector('kxc-inline[data-kxc-kind="nav"]')
    ).not.toBeNull();
    expect(
      controller.getSnapshot().filter((item) => item.kind === 'nav')
    ).toHaveLength(1);
  });
});

describe('x-web dual-stack DOM compatibility (zero data-testid)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-kxc-x-dark');
    window.history.replaceState({}, '', '/');
  });

  function buildXWebTweetLi(opts: {
    tweetId: string;
    handle: string;
    name: string;
    text: string;
    mediaUrl?: string;
    quoted?: {
      tweetId: string;
      handle: string;
      name: string;
      text: string;
      mediaUrl?: string;
    };
    liked?: boolean;
    bookmarked?: boolean;
    reposted?: boolean;
  }): string {
    const quotedHtml = opts.quoted
      ? `
        <div role="link" data-href="/${opts.quoted.handle}/status/${opts.quoted.tweetId}">
          <article class="flex flex-col gap-1">
            <a href="/${opts.quoted.handle}"><div>${opts.quoted.name}</div></a>
            <a href="/${opts.quoted.handle}/status/${opts.quoted.tweetId}">21h</a>
            <div lang="en" dir="auto">${opts.quoted.text}</div>
            ${opts.quoted.mediaUrl ? `<img src="${opts.quoted.mediaUrl}" />` : ''}
          </article>
        </div>`
      : '';
    return `
      <li id="xweb-li-${opts.tweetId}">
        <div role="link" tabindex="0" data-navigation-stop="" data-href="/${opts.handle}/status/${opts.tweetId}">
          <article class="flex flex-col gap-1">
            <div class="flex gap-2">
              <div><div data-post-avatar="true"></div></div>
              <div class="flex flex-1 flex-col gap-3">
                <div class="flex flex-col gap-0.5">
                  <div class="@container/post flex items-start justify-between gap-2">
                    <div class="x-middot-group">
                      <a href="/${opts.handle}"><div class="x-avatar"><img src="https://pbs.twimg.com/profile_images/100/avatar_normal.jpg" /></div></a>
                      <a href="/${opts.handle}"><div dir="auto">${opts.name}</div></a>
                      <a href="/${opts.handle}">@${opts.handle}</a>
                      <a href="/${opts.handle}/status/${opts.tweetId}">7h</a>
                    </div>
                    <div class="flex items-center gap-1">
                      <button type="button" aria-label="Explain this post"><svg data-icon="icon-logo-grok"></svg></button>
                      <button type="button" aria-label="More"><svg><use href="#icon-more-dots-hor"></use></svg></button>
                    </div>
                  </div>
                  <div lang="en" dir="auto">${opts.text}</div>
                </div>
                ${opts.mediaUrl ? `<div><img src="${opts.mediaUrl}" /></div>` : ''}
                ${quotedHtml}
                <div class="flex items-center justify-between">
                  <button type="button" aria-label="Reply"><svg><use href="#icon-reply"></use></svg></button>
                  <button type="button" aria-label="Repost" aria-pressed="${opts.reposted ? 'true' : 'false'}"><svg><use href="#icon-repost"></use></svg></button>
                  <button type="button" aria-label="Like" aria-pressed="${opts.liked ? 'true' : 'false'}"><svg><use href="#${opts.liked ? 'icon-heart-fill' : 'icon-heart'}"></use></svg></button>
                  <button type="button" aria-label="Bookmark" aria-pressed="${opts.bookmarked ? 'true' : 'false'}"><svg><use href="#${opts.bookmarked ? 'icon-bookmark-fill' : 'icon-bookmark'}"></use></svg></button>
                </div>
              </div>
            </div>
          </article>
        </div>
      </li>`;
  }

  it('scans, collapses/expands, strips, mounts quick/X-Ray, opens Quick Peek with isolated quoted media, and triggers native actions on x-web DOM', async () => {
    window.history.replaceState({}, '', '/home');
    document.documentElement.dataset.theme = 'dim';
    document.body.innerHTML = `
      <div>
        <nav aria-label="Primary">
          <a href="/home"><svg></svg><span>Home</span></a>
          <a href="/explore"><svg></svg><span>Explore</span></a>
          <a href="/notifications"><svg></svg><span>Notifications</span></a>
          <a href="/i/grok"><svg></svg><span>Grok</span></a>
          <a href="/i/premium"><svg></svg><span>Premium</span></a>
        </nav>
        <main>
          <div role="tablist">
            <button role="tab" aria-selected="true">For youFor you</button>
            <button role="tab" aria-selected="false">FollowingFollowing</button>
          </div>
          <ul>
            ${buildXWebTweetLi({
              tweetId: '2130001',
              handle: 'spam_xweb',
              name: 'Spam Bot',
              text: 'Blocked spam content',
            })}
            ${buildXWebTweetLi({
              tweetId: '2130002',
              handle: 'good_xweb',
              name: 'Good Author',
              text: 'Main tweet with media and quote',
              mediaUrl: 'https://pbs.twimg.com/media/MainPhoto123?format=jpg',
              liked: true,
              bookmarked: false,
              reposted: false,
              quoted: {
                tweetId: '2130099',
                handle: 'quoted_user',
                name: 'Quoted User',
                text: 'Quoted body',
                mediaUrl: 'https://pbs.twimg.com/media/QuotedPhoto999?format=jpg',
              },
            })}
          </ul>
        </main>
        <aside>
          <section><h2>You might like</h2><div data-who-to-follow=""></div><a href="/i/connect_people">Show more</a></section>
          <section><h2>Trending now</h2><a href="/i/trends">Show more</a></section>
        </aside>
        <div role="region" aria-label="Grok"><button aria-label="Expand Grok"></button></div>
      </div>
    `;

    let followingClicked = 0;
    const tabs = document.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs[1]!.addEventListener('click', () => {
      followingClicked += 1;
      tabs[0]!.setAttribute('aria-selected', 'false');
      tabs[1]!.setAttribute('aria-selected', 'true');
    });

    const cfg = createDefaultConfig('standard');
    cfg.localBlocklistUids = {
      '910001': { uid: '910001', screenName: 'spam_xweb', addedAt: Date.now() },
    };
    cfg.postXRay = {
      ...cfg.postXRay!,
      telemetryMode: 'always_main',
    };
    cfg.uiClean = {
      ...cfg.uiClean!,
      defaultFollowingTab: true,
      hideLeftNavBloat: true,
      hideSidebarTrends: true,
      hideSidebarWhoToFollow: true,
      hideFloatingGrok: true,
    };

    const spamAuthor: ExtractedAuthor = {
      restId: '910001',
      screenName: 'spam_xweb',
      name: 'Spam Bot',
      bio: '',
      bioUrls: [],
      createdAt: '',
      accountAgeDays: 20,
      statusesCount: 400,
      dailyTweetRate: 20,
      followersCount: 10,
      friendsCount: 500,
      followRatio: 0.02,
      mediaCount: 0,
      favouritesCount: 0,
      isBlueVerified: false,
      following: false,
      defaultProfileImage: false,
    };
    const goodAuthor: ExtractedAuthor = {
      ...spamAuthor,
      restId: '910002',
      screenName: 'good_xweb',
      name: 'Good Author',
      accountAgeDays: 1200,
      followersCount: 5000,
    };
    const spamTweet: ExtractedTweet = {
      tweetId: '2130001',
      text: 'Blocked spam content',
      urls: [],
      hashtagCount: 0,
      cashtagCount: 0,
      isPromoted: false,
      isReply: false,
      replyCount: 0,
      favoriteCount: 0,
      viewCount: 10,
      scene: 'timeline',
      author: spamAuthor,
    };
    const goodTweet: ExtractedTweet = {
      tweetId: '2130002',
      text: 'Main tweet with media and quote',
      urls: [],
      hashtagCount: 0,
      cashtagCount: 0,
      isPromoted: false,
      isReply: false,
      replyCount: 2,
      favoriteCount: 44,
      viewCount: 1000,
      scene: 'timeline',
      author: goodAuthor,
    };

    const controller = new DomController('');
    controller.update(cfg, createDefaultCrowdSnapshot());
    controller.ingest(
      {
        '2130001': { tweet: spamTweet },
        '2130002': { tweet: goodTweet },
      },
      {
        spam_xweb: { author: spamAuthor },
        good_xweb: { author: goodAuthor },
      }
    );

    // Dim theme detected as dark
    expect(controller.isPageDark()).toBe(true);
    // defaultFollowingTab clicked inside <main> without primaryColumn testid
    expect(followingClicked).toBe(1);
    // Primary nav shortcut mounted without <header> wrapper
    expect(
      document.querySelector('nav[aria-label="Primary"] kxc-inline[data-kxc-kind="nav"]')
    ).not.toBeNull();

    // Nested quoted <article> is NOT treated as a top-level tweet
    expect(document.querySelectorAll('article[data-kxc-tweet="true"]')).toHaveLength(2);

    // Blocked x-web tweet hides its <div role="link"> wrapper and mounts collapse bar inside <li>
    const spamLi = document.getElementById('xweb-li-2130001')!;
    const spamLinkWrapper = spamLi.querySelector<HTMLElement>('[role="link"][data-href]')!;
    expect(spamLinkWrapper.dataset.kxcHidden).toBe('true');
    const collapseHost = spamLi.querySelector<HTMLElement>('kxc-inline[data-kxc-kind="collapse"]');
    expect(collapseHost?.parentElement).toBe(spamLi);

    // Toggle expand shows wrapper and marks article expanded
    const collapseItem = controller.getSnapshot().find((i) => i.kind === 'collapse');
    collapseItem?.toggle?.();
    expect(spamLinkWrapper.hasAttribute('data-kxc-hidden')).toBe(false);
    expect(spamLinkWrapper.querySelector('article')?.dataset.kxcExpanded).toBe('true');

    // Clean x-web tweet mounts Quick-Tag before Grok button and X-Ray strip beneath header row above div[lang]
    const goodLi = document.getElementById('xweb-li-2130002')!;
    const quickHost = goodLi.querySelector<HTMLElement>('kxc-inline[data-kxc-kind="quick"]');
    expect(quickHost).not.toBeNull();
    expect(
      quickHost?.nextElementSibling?.querySelector('svg[data-icon="icon-logo-grok"]')
    ).not.toBeNull();
    const badgeHost = goodLi.querySelector<HTMLElement>('kxc-inline[data-kxc-kind="badge"]');
    expect(badgeHost).not.toBeNull();
    expect(badgeHost?.nextElementSibling?.getAttribute('lang')).toBe('en');

    // Right-click Quick Peek works on x-web tweet and separates main media vs nested quoted media
    const goodArticle = goodLi.querySelector<HTMLElement>('article')!;
    const textEl = goodArticle.querySelector<HTMLElement>('div[lang="en"]')!;
    const ctxEv = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    Object.defineProperty(ctxEv, 'target', { value: textEl });
    expect(controller.canInterceptRightClick(ctxEv)).toBe(true);
    const qpTarget = controller.resolveQuickPeekTarget(ctxEv);
    expect(qpTarget?.tweet.tweetId).toBe('2130002');
    expect(qpTarget?.tweet.viewerFavorited).toBe(true);
    expect(qpTarget?.tweet.viewerBookmarked).toBe(false);
    expect(qpTarget?.photoCache?.map((p) => p.mediaId)).toEqual(['MainPhoto123']);
    expect(qpTarget?.quotedPhotoCache?.map((p) => p.mediaId)).toEqual(['QuotedPhoto999']);
    expect(qpTarget?.cachedAvatarUrl).toContain('avatar_normal.jpg');

    // Native DOM actions work on x-web icon buttons
    let bmClicks = 0;
    let replyClicks = 0;
    let repostConfirmClicks = 0;
    const bmBtn = goodArticle.querySelector<HTMLButtonElement>('button[aria-label="Bookmark"]')!;
    bmBtn.addEventListener('click', () => { bmClicks += 1; });
    const replyBtn = goodArticle.querySelector<HTMLButtonElement>('button[aria-label="Reply"]')!;
    replyBtn.addEventListener('click', () => { replyClicks += 1; });
    const repostBtn = goodArticle.querySelector<HTMLButtonElement>('button[aria-label="Repost"]')!;
    repostBtn.addEventListener('click', () => {
      const menu = document.createElement('div');
      menu.setAttribute('role', 'menu');
      menu.innerHTML = `<button role="menuitem"><svg><use href="#icon-repost"></use></svg>Repost</button>`;
      menu.querySelector('button')!.addEventListener('click', () => { repostConfirmClicks += 1; });
      document.body.appendChild(menu);
    });

    expect(await controller.tryNativeDomTweetAction('2130002', 'bookmark')).toBe(true);
    expect(bmClicks).toBe(1);
    expect(await controller.tryNativeDomTweetAction('2130002', 'retweet')).toBe(true);
    expect(repostConfirmClicks).toBe(1);
    expect(controller.tryTriggerNativeReplyModal('2130002')).toBe(true);
    expect(replyClicks).toBe(1);

    // Strip mode hides entire <li>
    const stripCfg = structuredClone(cfg);
    stripCfg.interceptionMode = 'strip';
    controller.update(stripCfg, createDefaultCrowdSnapshot());
    expect(spamLi.dataset.kxcHidden).toBe('true');

    controller.dispose();
  });

  it('mounts Profile Banner inside x-web <main> before tablist and HoverCard X-Ray inside Base UI portal', () => {
    window.history.replaceState({}, '', '/good_xweb/reposts');
    document.body.innerHTML = `
      <main>
        <div><h1>Good Author</h1><span>@good_xweb</span></div>
        <div id="profile-tabs-wrap">
          <div role="tablist">
            <button role="tab" aria-selected="false">Posts</button>
            <button role="tab" aria-selected="true">Reposts</button>
          </div>
        </div>
      </main>
      <div data-base-ui-portal="">
        <div role="tooltip" data-open="" data-side="bottom">Tooltip text</div>
        <div data-open="" data-side="bottom" tabindex="-1" id="xweb-hovercard">
          <a href="/good_xweb"><img src="https://pbs.twimg.com/profile_images/1/a.jpg" />Good Author</a>
        </div>
      </div>
    `;

    const author: ExtractedAuthor = {
      restId: '910002',
      screenName: 'good_xweb',
      name: 'Good Author',
      bio: '',
      bioUrls: [],
      createdAt: '',
      accountAgeDays: 500,
      statusesCount: 200,
      dailyTweetRate: 0.4,
      followersCount: 1500,
      friendsCount: 120,
      followRatio: 12.5,
      mediaCount: 10,
      favouritesCount: 50,
      isBlueVerified: true,
      following: false,
      defaultProfileImage: false,
    };

    const controller = new DomController('');
    controller.update(createDefaultConfig('standard'), createDefaultCrowdSnapshot());
    controller.ingest({}, { good_xweb: { author } });

    const profileHost = document.querySelector<HTMLElement>(
      'main > kxc-inline[data-kxc-kind="profile"]'
    );
    expect(profileHost).not.toBeNull();
    expect(profileHost?.nextElementSibling?.id).toBe('profile-tabs-wrap');

    const hoverHost = document.querySelector<HTMLElement>(
      '#xweb-hovercard > kxc-inline[data-kxc-kind="hovercard"]'
    );
    expect(hoverHost).not.toBeNull();
    expect(
      document.querySelector('[role="tooltip"] kxc-inline')
    ).toBeNull();

    controller.dispose();
  });

  it('never mounts x-web Profile Banner above the sticky header when wrapped in outer route divs, when hidden <Activity> /home tablists precede it, or during /home -> profile SPA transition', () => {
    const author: ExtractedAuthor = {
      restId: '910099',
      screenName: 'linheitu',
      name: '林墨 | LINMO',
      bio: 'builder',
      bioUrls: [],
      createdAt: '',
      accountAgeDays: 95,
      statusesCount: 1346,
      dailyTweetRate: 15,
      followersCount: 1816,
      friendsCount: 2771,
      followRatio: 0.65,
      mediaCount: 10,
      favouritesCount: 50,
      isBlueVerified: true,
      following: false,
      defaultProfileImage: false,
    };

    // Case 1: SPA transition race — URL already switched to /linheitu while <main> still renders /home
    window.history.replaceState({}, '', '/linheitu');
    document.body.innerHTML = `
      <main>
        <header id="home-top-bar">
          <h1 class="sr-only">Home</h1>
          <div role="tablist" id="home-tablist">
            <button role="tab" aria-selected="true">For you</button>
            <button role="tab" aria-selected="false">Following</button>
          </div>
        </header>
        <section>
          <article>
            <a href="/linheitu/status/12345">@linheitu</a>
            <span>@linheitu</span>
          </article>
        </section>
      </main>
    `;

    const controller = new DomController('');
    controller.update(
      createDefaultConfig('standard'),
      createDefaultCrowdSnapshot()
    );
    controller.ingest({}, { linheitu: { author } });

    expect(
      document.querySelector('kxc-inline[data-kxc-kind="profile"]')
    ).toBeNull();

    // Case 2: Active x-web profile wrapped in outer route shell <div> + hidden <Activity mode="hidden"> /home route above it
    document.body.innerHTML = `
      <main>
        <div id="hidden-home-activity" style="display: none !important">
          <header>
            <div role="tablist" id="hidden-home-tablist">
              <button role="tab">For you</button>
              <button role="tab">Following</button>
            </div>
          </header>
        </div>
        <div id="profile-route-outer">
          <div id="profile-route-inner">
            <div id="sticky-profile-header">
              <button aria-label="Back"></button>
              <div><span>林墨 | LINMO</span><span>1,346 posts</span></div>
            </div>
            <a id="profile-banner" href="/linheitu/header_photo"></a>
            <div id="profile-bio-wrap">
              <div class="bio-inner">
                <div>
                  <h1>林墨 | LINMO</h1>
                  <span>@linheitu</span>
                </div>
                <div>
                  <a href="/linheitu/following">2,771 Following</a>
                  <a href="/linheitu/verified_followers">1,816 Followers</a>
                </div>
              </div>
            </div>
            <div id="profile-outline-focus" class="outline-focus">
              <div class="sticky-tabs-shell">
                <div class="tabs-border">
                  <div role="tablist" id="profile-tablist">
                    <button role="tab" aria-selected="true">Posts</button>
                    <button role="tab" aria-selected="false">Replies</button>
                    <button role="tab" aria-selected="false">Reposts</button>
                    <button role="tab" aria-selected="false">Media</button>
                  </div>
                </div>
              </div>
              <section>Pinned tweet</section>
            </div>
          </div>
        </div>
      </main>
    `;

    controller.scan();

    const profileHost = document.querySelector<HTMLElement>(
      'kxc-inline[data-kxc-kind="profile"]'
    );
    expect(profileHost).not.toBeNull();
    // Must mount inside #profile-route-inner right between #profile-bio-wrap and #profile-outline-focus
    expect(profileHost?.parentElement?.id).toBe('profile-route-inner');
    expect(profileHost?.previousElementSibling?.id).toBe('profile-bio-wrap');
    expect(profileHost?.nextElementSibling?.id).toBe('profile-outline-focus');
    // Zero-margin previous sibling receives 12px top gap; hidden spacer is ignored; 16px-margin bio skips duplicate gap
    expect(profileHost?.style.marginTop).toBe('12px');
    const hiddenSpacer = document.createElement('div');
    hiddenSpacer.style.display = 'none';
    hiddenSpacer.style.marginBottom = '24px';
    profileHost!.parentElement!.insertBefore(hiddenSpacer, profileHost);
    controller.scan();
    expect(profileHost?.style.marginTop).toBe('12px');
    hiddenSpacer.remove();
    document.getElementById('profile-bio-wrap')!.style.marginBottom = '16px';
    controller.scan();
    expect(profileHost?.style.marginTop).toBe('');
    // Must NOT sit directly under <main> or before the sticky profile header
    expect(
      document.querySelector('main > kxc-inline[data-kxc-kind="profile"]')
    ).toBeNull();
    const stickyHeader = document.getElementById('sticky-profile-header')!;
    expect(
      Boolean(
        stickyHeader.compareDocumentPosition(profileHost!) &
          Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true);

    // Case 3: Protected x-web profile (no [role="tablist"]) falls back to .outline-focus below bio
    document.body.innerHTML = `
      <main>
        <div id="protected-shell">
          <div id="protected-sticky-header"><span>林墨 | LINMO</span></div>
          <div id="protected-bio">
            <h1>林墨 | LINMO</h1>
            <span>@linheitu</span>
          </div>
          <div id="protected-outline" class="outline-focus"></div>
          <div>These posts are protected</div>
        </div>
      </main>
    `;

    controller.scan();

    const protectedHost = document.querySelector<HTMLElement>(
      'kxc-inline[data-kxc-kind="profile"]'
    );
    expect(protectedHost).not.toBeNull();
    expect(protectedHost?.parentElement?.id).toBe('protected-shell');
    expect(protectedHost?.previousElementSibling?.id).toBe('protected-bio');
    expect(protectedHost?.nextElementSibling?.id).toBe('protected-outline');

    // Case 4: Opening a modal dialog (setting aria-hidden="true" and inert on app-frame / <main>) MUST keep profile banner mounted
    document.body.innerHTML = `
      <div id="app-frame" aria-hidden="true" inert="">
        <main aria-hidden="true" inert="">
          <div id="modal-bg-shell">
            <div id="modal-bg-header"><span>林墨 | LINMO</span></div>
            <div id="modal-bg-bio">
              <a href="//x.com/linheitu/following">2,771 Following</a>
            </div>
            <div id="modal-bg-tabs">
              <div role="tablist"><button role="tab">Posts</button></div>
            </div>
          </div>
        </main>
      </div>
    `;
    controller.scan();
    const modalBgHost = document.querySelector<HTMLElement>(
      'kxc-inline[data-kxc-kind="profile"]'
    );
    expect(modalBgHost).not.toBeNull();
    expect(modalBgHost?.parentElement?.id).toBe('modal-bg-shell');
    expect(modalBgHost?.nextElementSibling?.id).toBe('modal-bg-tabs');

    // Case 5: Cross-profile SPA transition (/linheitu -> /other_dev while DOM still renders @linheitu) removes stale banner
    const otherAuthor: ExtractedAuthor = {
      ...author,
      restId: '910100',
      screenName: 'other_dev',
      name: 'E',
    };
    controller.ingest({}, { other_dev: { author: otherAuthor } });
    window.history.replaceState({}, '', '/other_dev');
    controller.scan();
    expect(
      document.querySelector('kxc-inline[data-kxc-kind="profile"]')
    ).toBeNull();

    // Case 6: Short 1-char display name ("E") does NOT falsely match <h1>Explore</h1> or protocol-relative external links //evil.com/other_dev/following
    document.body.innerHTML = `
      <main>
        <div>
          <h1>Explore</h1>
          <a href="//evil.com/other_dev/following">Fake Link</a>
        </div>
        <div id="explore-tabs">
          <div role="tablist">
            <button role="tab">For you</button>
            <button role="tab">Trending</button>
          </div>
        </div>
      </main>
    `;
    controller.scan();
    expect(
      document.querySelector('kxc-inline[data-kxc-kind="profile"]')
    ).toBeNull();

    controller.dispose();
  });

  it('guards /i/grok route, prioritizes div[lang][dir="auto"] text, ignores dialog HoverCard & hidden repost menus, skips numeric nav badges, and cleans data-kxc-tweet on dispose', async () => {
    window.history.replaceState({}, '', '/i/grok');
    document.body.innerHTML = `
      <div>
        <nav aria-label="Primary">
          <a href="/home"><svg width="24" height="24"></svg><div>3</div><span>Home</span></a>
          <a href="/notifications"><svg width="24" height="24"></svg><div>12+</div><span>Notifications</span></a>
        </nav>
        <main>
          <div role="region" aria-label="Grok" id="grok-main-region">Main Grok UI</div>
          <ul>
            <li id="li-dom-fallback">
              <div role="link" data-href="/fallback_user/status/777001">
                <article id="art-dom-fallback">
                  <div dir="auto">Pinned</div>
                  <div class="header-row">
                    <a href="/fallback_user">Fallback User</a>
                    <a href="/fallback_user/status/777001">3h</a>
                  </div>
                  <div lang="en" dir="auto">Real tweet body text</div>
                  <button type="button" aria-label="Repost" aria-pressed="false"><svg><use href="#icon-repost"></use></svg></button>
                </article>
              </div>
            </li>
            <li id="li-quoted-only">
              <article id="art-no-own-href">
                <div data-post-avatar="true"></div>
                <div role="link" data-href="/quoted_only/status/999888">
                  <article><a href="/quoted_only/status/999888">5h</a></article>
                </div>
              </article>
            </li>
          </ul>
        </main>
        <div data-base-ui-portal="">
          <div role="dialog" data-open="" data-side="bottom" id="portal-dialog">
            <a href="/fallback_user"><img src="https://pbs.twimg.com/profile_images/1/a.jpg" />Fallback</a>
          </div>
          <div role="menu" data-closed="" style="display:none">
            <button id="hidden-repost-confirm" role="menuitem"><svg><use href="#icon-repost"></use></svg>Repost</button>
          </div>
        </div>
      </div>
    `;

    const cfg = createDefaultConfig('standard');
    cfg.uiClean = { ...cfg.uiClean!, hideFloatingGrok: true };

    const controller = new DomController('');
    controller.update(cfg, createDefaultCrowdSnapshot());

    // 1. On /i/grok, hideFloatingGrok MUST NOT set data-kxc-hide-grok-fab so main Grok UI stays visible
    expect(document.documentElement.hasAttribute('data-kxc-hide-grok-fab')).toBe(false);

    // Navigating back to /home enables data-kxc-hide-grok-fab
    window.history.replaceState({}, '', '/home');
    controller.scan();
    expect(document.documentElement.dataset.kxcHideGrokFab).toBe('true');

    // 2. Quoted-only outer article without its own status link MUST NOT steal quoted tweet ID or get marked
    const noOwnHrefArticle = document.getElementById('art-no-own-href')!;
    expect(noOwnHrefArticle.hasAttribute('data-kxc-tweet')).toBe(false);

    // 3. Quick Peek DOM fallback picks `div[lang][dir="auto"]` ("Real tweet body text"), NOT earlier `div[dir="auto"]` ("Pinned")
    const fallbackArticle = document.getElementById('art-dom-fallback')!;
    expect(fallbackArticle.dataset.kxcTweet).toBe('true');
    const ctxEv = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    Object.defineProperty(ctxEv, 'target', {
      value: fallbackArticle.querySelector('div[lang="en"]')!,
    });
    const qpTarget = controller.resolveQuickPeekTarget(ctxEv);
    expect(qpTarget?.tweet.text).toBe('Real tweet body text');

    // 4. Base UI role="dialog" portal is NOT treated as HoverCard
    expect(document.querySelector('#portal-dialog kxc-inline')).toBeNull();

    // 5. Hidden/closed repost menu item is ignored; newly opened visible menu item is clicked
    let hiddenClicks = 0;
    let visibleClicks = 0;
    document
      .getElementById('hidden-repost-confirm')!
      .addEventListener('click', () => {
        hiddenClicks += 1;
      });
    const repostBtn = fallbackArticle.querySelector<HTMLButtonElement>(
      'button[aria-label="Repost"]'
    )!;
    repostBtn.addEventListener('click', () => {
      const openMenu = document.createElement('div');
      openMenu.setAttribute('role', 'menu');
      openMenu.innerHTML = `<button id="visible-repost-confirm" role="menuitem"><svg><use href="#icon-repost"></use></svg>Repost</button>`;
      openMenu.querySelector('button')!.addEventListener('click', () => {
        visibleClicks += 1;
      });
      document.body.appendChild(openMenu);
    });
    expect(await controller.tryNativeDomTweetAction('777001', 'retweet')).toBe(true);
    expect(hiddenClicks).toBe(0);
    expect(visibleClicks).toBe(1);

    // 6. dispose() removes data-kxc-tweet
    controller.dispose();
    expect(fallbackArticle.hasAttribute('data-kxc-tweet')).toBe(false);
  });
});

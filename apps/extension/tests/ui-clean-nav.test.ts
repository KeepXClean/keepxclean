import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultConfig, LEFT_NAV_ITEM_IDS } from '@keepxclean/shared';
import {
  canonicalJson,
  extractSyncedPayload,
} from '../src/background/sync-hash';
import {
  buildLeftNavHideCss,
  buildSidebarPremiumHideCss,
  leftNavHideAttr,
  tagLeftNavProfileLink,
} from '../src/content/ui-clean-css';
import { validateConfig } from '../src/services/validation';

/** Splits a generated `sel,sel{display:none!important}` rule list into selectors. */
function selectorsOf(css: string): string[] {
  const out: string[] = [];
  for (const rule of css.split('\n')) {
    const body = rule.replace(/\{[^}]*\}$/, '');
    let depth = 0;
    let start = 0;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        out.push(body.slice(start, i));
        start = i + 1;
      }
    }
    out.push(body.slice(start));
  }
  return out;
}

function hiddenBy(css: string, el: Element): boolean {
  return selectorsOf(css).some((sel) => el.matches(sel));
}

afterEach(() => {
  document.documentElement.removeAttribute('data-kxc-hide-nav');
  document.documentElement.removeAttribute('data-kxc-hide-sidebar-premium');
  document.body.innerHTML = '';
});

describe('uiClean left nav items & sidebar Premium card', () => {
  it('hides only the selected entries on the current X rail (no header, no test ids)', () => {
    // Mirrors x.com as of Dec 2026: nav[aria-label="Primary"] without a
    // banner header or AppTabBar_* test ids; Post button sits beside the nav.
    document.body.innerHTML = `
      <div><div>
        <nav aria-label="Primary">
          <a href="/home" aria-label="Home">Home</a>
          <a href="/explore" aria-label="Search and explore">Explore</a>
          <a href="/notifications">Notifications</a>
          <a href="/i/chat">Chat</a>
          <a href="/i/calls">Calls</a>
          <a href="/i/grok">Grok</a>
          <a href="/i/history">History</a>
          <a href="/i/jf/creators/studio">Creator Studio</a>
          <a href="/compose/articles">Articles</a>
          <a href="/Someone_1">Profile</a>
          <button type="button" aria-haspopup="menu">More</button>
        </nav>
        <div><a id="sidebar-compose-post" href="/compose/post">Post</a></div>
      </div></div>
      <main>
        <div role="tablist"><a id="tab" role="tab" href="/home">For you</a></div>
        <form><button id="composer-post" aria-haspopup="menu">Post</button></form>
        <a id="profile-elsewhere" href="/Someone_1">@Someone_1</a>
      </main>
      <nav aria-label="Footer"><a href="https://x.com/tos">Terms</a></nav>`;
    const css = buildLeftNavHideCss();
    const q = (s: string) => document.querySelector(s)!;
    const root = document.documentElement;
    tagLeftNavProfileLink(q('nav[aria-label="Primary"]'));
    expect(q('nav a[href="/Someone_1"]').getAttribute('data-kxc-nav-item')).toBe(
      'profile'
    );
    expect(q('nav a[href="/home"]').hasAttribute('data-kxc-nav-item')).toBe(false);

    root.dataset.kxcHideNav = leftNavHideAttr([
      'postButton',
      'messages',
      'calls',
      'history',
      'creatorStudio',
      'articles',
      'profile',
      'more',
    ]);
    for (const sel of [
      'nav a[href="/i/chat"]',
      'nav a[href="/i/calls"]',
      'nav a[href="/i/history"]',
      'nav a[href="/i/jf/creators/studio"]',
      'nav a[href="/compose/articles"]',
      'nav a[href="/Someone_1"]',
      'nav button',
      '#sidebar-compose-post',
    ]) {
      expect(hiddenBy(css, q(sel)), sel).toBe(true);
    }
    for (const sel of [
      'nav a[href="/home"]',
      'nav a[href="/explore"]',
      'nav a[href="/notifications"]',
      'nav a[href="/i/grok"]',
      '#tab',
      '#composer-post',
      '#profile-elsewhere',
    ]) {
      expect(hiddenBy(css, q(sel)), sel).toBe(false);
    }

    root.dataset.kxcHideNav = leftNavHideAttr(['home']);
    expect(hiddenBy(css, q('nav a[href="/home"]'))).toBe(true);
    expect(hiddenBy(css, q('#tab'))).toBe(false);
    expect(leftNavHideAttr([])).toBe('');
    expect(leftNavHideAttr(undefined)).toBe('');
  });

  it('still supports the legacy header rail with AppTabBar test ids', () => {
    document.body.innerHTML = `
      <header role="banner">
        <nav role="navigation">
          <a href="/home" data-testid="AppTabBar_Home_Link">Home</a>
          <a href="/explore" data-testid="AppTabBar_Explore_Link">Explore</a>
          <a href="/someone" data-testid="AppTabBar_Profile_Link">Profile</a>
          <button data-testid="AppTabBar_More_Menu">More</button>
        </nav>
        <a href="/compose/post" data-testid="SideNav_NewTweet_Button">Post</a>
      </header>`;
    const css = buildLeftNavHideCss();
    const q = (s: string) => document.querySelector(s)!;
    document.documentElement.dataset.kxcHideNav = leftNavHideAttr([
      'explore',
      'profile',
      'more',
      'postButton',
    ]);
    expect(hiddenBy(css, q('a[href="/home"]'))).toBe(false);
    expect(hiddenBy(css, q('a[href="/explore"]'))).toBe(true);
    expect(hiddenBy(css, q('[data-testid="AppTabBar_Profile_Link"]'))).toBe(true);
    expect(hiddenBy(css, q('[data-testid="AppTabBar_More_Menu"]'))).toBe(true);
    expect(hiddenBy(css, q('[data-testid="SideNav_NewTweet_Button"]'))).toBe(true);
  });

  it('hides the right-sidebar Premium card without touching other modules', () => {
    // Current x.com: one <aside> with a shared wrapper of <section>s.
    document.body.innerHTML = `
      <aside><div id="wrap">
        <div><input data-testid="SearchBox_Search_Input" /></div>
        <section id="premium"><h2>Subscribe to Premium</h2><a href="/i/premium_sign_up">Subscribe</a></section>
        <section id="happening"><h2>What’s happening</h2><section id="inner"><a href="/search?q=x">x</a></section></section>
        <section id="wtf"><h2>Who to follow</h2><a href="/someone">someone</a></section>
      </div></aside>
      <div data-testid="sidebarColumn">
        <aside id="legacy-premium" aria-label="Subscribe to Premium"><a href="/i/premium_sign_up">Subscribe</a></aside>
      </div>`;
    const css = buildSidebarPremiumHideCss();
    const q = (s: string) => document.querySelector(s)!;
    expect(hiddenBy(css, q('#premium'))).toBe(false);
    document.documentElement.dataset.kxcHideSidebarPremium = 'true';
    expect(hiddenBy(css, q('#premium'))).toBe(true);
    expect(hiddenBy(css, q('#legacy-premium'))).toBe(true);
    for (const sel of ['#wrap', '#happening', '#inner', '#wtf', 'aside']) {
      expect(hiddenBy(css, q(sel)), sel).toBe(false);
    }
  });

  it('validates, dedupes and orders hiddenLeftNavItems; rejects unknown ids', () => {
    const base = createDefaultConfig('standard');
    const ok = validateConfig({
      ...base,
      uiClean: {
        ...base.uiClean,
        hideSidebarPremium: true,
        hiddenLeftNavItems: ['more', 'home', 'more'],
      },
    });
    expect(ok.uiClean?.hideSidebarPremium).toBe(true);
    expect(ok.uiClean?.hiddenLeftNavItems).toEqual(['home', 'more']);

    const off = validateConfig({
      ...base,
      uiClean: {
        ...base.uiClean,
        hideSidebarPremium: false,
        hiddenLeftNavItems: [],
      },
    });
    expect(off.uiClean).not.toHaveProperty('hideSidebarPremium');
    expect(off.uiClean).not.toHaveProperty('hiddenLeftNavItems');

    expect(() =>
      validateConfig({
        ...base,
        uiClean: { ...base.uiClean, hiddenLeftNavItems: ['settings'] },
      })
    ).toThrow();
    expect(LEFT_NAV_ITEM_IDS).toEqual([
      'home',
      'explore',
      'notifications',
      'messages',
      'calls',
      'history',
      'creatorStudio',
      'articles',
      'profile',
      'more',
      'postButton',
    ]);
  });

  it('keeps the Cloud Sync payload unchanged while the new options are off', () => {
    const base = createDefaultConfig('standard');
    const before = canonicalJson(extractSyncedPayload(base));
    const toggledOff = structuredClone(base);
    toggledOff.uiClean = {
      ...toggledOff.uiClean!,
      hideSidebarPremium: false,
      hiddenLeftNavItems: [],
    };
    expect(canonicalJson(extractSyncedPayload(toggledOff))).toBe(before);

    const on = structuredClone(base);
    on.uiClean = { ...on.uiClean!, hiddenLeftNavItems: ['explore'] };
    expect(canonicalJson(extractSyncedPayload(on))).not.toBe(before);
  });
});

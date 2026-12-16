import { LEFT_NAV_ITEM_IDS, type LeftNavItemId } from '@keepxclean/shared';

/**
 * Native left-rail entries, matched by stable hrefs, X test ids and
 * locale-independent attributes (never by aria-label text). Covers both the
 * legacy `header nav[role="navigation"]` rail and the current
 * `nav[aria-label="Primary"]` rail, which has no header wrapper or test ids.
 */
export const LEFT_NAV_ITEM_SELECTORS: Record<LeftNavItemId, readonly string[]> =
  {
    home: ['a[href="/home"]', 'a[data-testid="AppTabBar_Home_Link"]'],
    explore: ['a[href="/explore"]', 'a[data-testid="AppTabBar_Explore_Link"]'],
    notifications: [
      'a[href="/notifications"]',
      'a[href^="/notifications/"]',
      'a[data-testid="AppTabBar_Notifications_Link"]',
    ],
    messages: [
      'a[href="/i/chat"]',
      'a[href^="/i/chat/"]',
      'a[href="/messages"]',
      'a[href^="/messages/"]',
      'a[data-testid="AppTabBar_DirectMessage_Link"]',
    ],
    calls: ['a[href="/i/calls"]', 'a[href^="/i/calls/"]'],
    history: ['a[href="/i/history"]', 'a[href^="/i/history/"]'],
    creatorStudio: [
      'a[href="/i/jf/creators/studio"]',
      'a[href^="/i/jf/creators/studio/"]',
      'a[href*="creator-studio"]',
    ],
    articles: [
      'a[href="/compose/articles"]',
      'a[href^="/compose/articles/"]',
      'a[href$="/articles"]',
    ],
    // The profile href is the viewer's handle, so it is tagged at runtime.
    profile: [
      'a[data-kxc-nav-item="profile"]',
      'a[data-testid="AppTabBar_Profile_Link"]',
    ],
    more: [
      'button[aria-haspopup="menu"]',
      '[data-testid="AppTabBar_More_Menu"]',
    ],
    postButton: [
      'a#sidebar-compose-post',
      'a[data-testid="SideNav_NewTweet_Button"]',
    ],
  };

/** Rails that hold the native left navigation. Footer navs use absolute URLs. */
const NAV_SCOPE = ':is(header nav, nav:has(a[href="/home"]))';
/** The Post button sits next to the <nav>, not inside it. */
const POST_SCOPE = ':is(header, body)';

/** Space-separated id list written to `html[data-kxc-hide-nav]`. */
export function leftNavHideAttr(
  items: readonly LeftNavItemId[] | undefined
): string {
  if (!items?.length) return '';
  return LEFT_NAV_ITEM_IDS.filter((id) => items.includes(id)).join(' ');
}

export function buildLeftNavHideCss(): string {
  return LEFT_NAV_ITEM_IDS.map((id) => {
    const scope = id === 'postButton' ? POST_SCOPE : NAV_SCOPE;
    const selectors = LEFT_NAV_ITEM_SELECTORS[id]
      .map(
        (sel) =>
          `html[data-kxc-hide-nav~="${id}"] ${scope} ${sel}:not([role="tab"])`
      )
      .join(',');
    return `${selectors}{display:none!important}`;
  }).join('\n');
}

const RESERVED_ROOT_SEGMENTS = new Set([
  'home',
  'explore',
  'notifications',
  'messages',
  'search',
  'compose',
  'settings',
  'jobs',
  'i',
]);

/**
 * Marks the rail's profile link (`/<handle>`) so CSS can hide it without
 * relying on the localized aria-label.
 */
export function tagLeftNavProfileLink(nav: Element | null): void {
  if (!nav) return;
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const m = /^\/([A-Za-z0-9_]{1,15})$/.exec(link.getAttribute('href') ?? '');
    const isProfile = Boolean(m && !RESERVED_ROOT_SEGMENTS.has(m[1]!.toLowerCase()));
    if (isProfile && link.dataset.kxcNavItem !== 'profile') {
      link.dataset.kxcNavItem = 'profile';
    }
  }
}

/**
 * Right-sidebar "Subscribe to Premium" / Verified upsell card: the innermost
 * section (or legacy aside) whose CTA links to a Premium / Verified sign-up
 * route, so an outer wrapper never takes search, trends or the footer with it.
 */
export function buildSidebarPremiumHideCss(): string {
  const p = 'html[data-kxc-hide-sidebar-premium="true"]';
  const col = `${p} :is([data-testid="sidebarColumn"], aside)`;
  const cta = 'a[href^="/i/premium"],a[href^="/i/verified"]';
  return `${[
    `${p} [data-testid="sidebarColumn"] aside:has(${cta}):not(:has(aside, section))`,
    `${col} section:has(${cta}):not(:has(aside, section))`,
    `${col} [data-testid^="super-upsell"]`,
  ].join(',')}{display:none!important}`;
}

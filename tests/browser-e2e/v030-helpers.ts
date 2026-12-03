/**
 * KeepXClean v0.3.0 — Real Headless Chromium Browser E2E Helpers (`Scenarios 8–11`)
 *
 * Strictly ESLint v10 (`preserve-caught-error`, `no-useless-assignment`,
 * `react-hooks/rules-of-hooks` — zero `use*` helper names) and `tsc --strict` compliant.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { chromium, type BrowserContext, type Locator, type Page, type Worker } from 'playwright-core';
import { CURRENT_PRESET_VERSION } from '@keepxclean/shared';
import {
  assert,
  getStorageLocal,
  sendKxcCommand,
  waitForStorageLocalInWorker,
  type StoredFilterConfig,
} from './v020-helpers';

// ---------------------------------------------------------------------------
// 1. v0.3.0 GraphQL & Conversation Module Builders
// ---------------------------------------------------------------------------

export interface MockTweetEntryV030Options {
  restId: string;
  authorRestId: string;
  screenName: string;
  name: string;
  description?: string;
  bioUrls?: string[];
  createdAt?: string;
  statusesCount?: number;
  followersCount?: number;
  friendsCount?: number;
  following?: boolean;
  followedBy?: boolean;
  verifiedType?: 'Business' | 'Government' | string;
  isBlueVerified?: boolean;
  defaultProfileImage?: boolean;
  text: string;
  lang?: string;
  tweetCreatedAt?: string;
  tweetCreatedAtMs?: number;
  inReplyToStatusId?: string;
  inReplyToUserId?: string;
  hasMedia?: boolean;
  favoriteCount?: number;
  viewCount?: number;
  hashtags?: string[];
  cashtags?: string[];
  urls?: string[];
  isPromoted?: boolean;
  quotedTweet?: MockTweetEntryV030Options;
  retweetedTweet?: MockTweetEntryV030Options;
}

export function buildMockTweetResultV030(
  opts: MockTweetEntryV030Options
): Record<string, unknown> {
  const following = Boolean(opts.following);
  const bioEntities = (opts.bioUrls ?? []).map((u) => ({
    expanded_url: u,
    url: 'https://t.co/mockbio',
    display_url: u,
  }));
  const tweetUrlEntities = (opts.urls ?? []).map((u) => ({
    expanded_url: u,
    url: 'https://t.co/mock',
    display_url: u,
  }));

  const entities: Record<string, unknown> = {
    urls: tweetUrlEntities,
  };
  if (opts.hashtags !== undefined) {
    entities.hashtags = opts.hashtags.map((t) => ({ text: t }));
  }
  if (opts.cashtags !== undefined) {
    entities.symbols = opts.cashtags.map((t) => ({ text: t }));
  }

  const tweetLegacy: Record<string, unknown> = {
    id_str: opts.restId,
    full_text: opts.text,
    lang: opts.lang ?? 'en',
    favorite_count: opts.favoriteCount ?? 8,
    reply_count: 1,
    entities,
  };
  if (opts.tweetCreatedAt !== undefined) {
    tweetLegacy.created_at = opts.tweetCreatedAt;
  }
  if (opts.inReplyToStatusId !== undefined) {
    tweetLegacy.in_reply_to_status_id_str = opts.inReplyToStatusId;
  }
  if (opts.inReplyToUserId !== undefined) {
    tweetLegacy.in_reply_to_user_id_str = opts.inReplyToUserId;
  }
  if (opts.hasMedia) {
    tweetLegacy.extended_entities = {
      media: [{ id_str: `media-${opts.restId}`, type: 'photo' }],
    };
  }
  if (opts.retweetedTweet) {
    tweetLegacy.retweeted_status_result = {
      result: buildMockTweetResultV030(opts.retweetedTweet),
    };
  }

  const userLegacy: Record<string, unknown> = {
    screen_name: opts.screenName,
    name: opts.name,
    description: opts.description ?? 'Software engineer & open-source contributor.',
    created_at: opts.createdAt ?? 'Mon Jan 01 00:00:00 +0000 2020',
    statuses_count: opts.statusesCount ?? 240,
    followers_count: opts.followersCount ?? 1200,
    friends_count: opts.friendsCount ?? 200,
    following,
    default_profile_image: Boolean(opts.defaultProfileImage),
    entities: {
      description: { urls: bioEntities },
    },
  };
  if (opts.followedBy !== undefined) {
    userLegacy.followed_by = Boolean(opts.followedBy);
  }

  const userResult: Record<string, unknown> = {
    __typename: 'User',
    rest_id: opts.authorRestId,
    is_blue_verified: Boolean(opts.isBlueVerified),
    relationship_perspectives: {
      following,
      ...(opts.followedBy !== undefined ? { followed_by: Boolean(opts.followedBy) } : {}),
    },
    ...(opts.verifiedType ? { verification: { verified_type: opts.verifiedType } } : {}),
    legacy: userLegacy,
  };

  const tweetNode: Record<string, unknown> = {
    __typename: 'Tweet',
    rest_id: opts.restId,
    ...(opts.tweetCreatedAtMs !== undefined
      ? { created_at_ms: opts.tweetCreatedAtMs }
      : {}),
    views: { count: String(opts.viewCount ?? 600) },
    legacy: tweetLegacy,
    core: {
      user_results: {
        result: userResult,
      },
    },
  };

  if (opts.quotedTweet) {
    tweetNode.quoted_status_result = {
      result: buildMockTweetResultV030(opts.quotedTweet),
    };
  }

  return tweetNode;
}

export function buildMockTweetEntryV030(
  opts: MockTweetEntryV030Options
): Record<string, unknown> {
  const itemContent: Record<string, unknown> = {
    itemType: 'TimelineTweet',
    tweet_results: {
      result: buildMockTweetResultV030(opts),
    },
  };
  if (opts.isPromoted) {
    itemContent.promotedMetadata = {
      impressionId: `imp-${opts.restId}`,
      advertiser_results: { result: { rest_id: opts.authorRestId } },
    };
  }
  return {
    entryId: `tweet-${opts.restId}`,
    content: {
      entryType: 'TimelineTimelineItem',
      itemContent,
    },
  };
}

/**
 * Wraps tweet entries inside a `TweetDetail` `conversationthread-<moduleId>` module
 * so Pass-1 conversation branch trust propagation (`F3`) runs in real Chromium.
 */
export function buildMockConversationModule(
  moduleId: string,
  tweetEntries: Array<Record<string, unknown>>
): Record<string, unknown> {
  const cleanId = moduleId.replace(/^conversationthread-/i, '');
  const items = tweetEntries.map((entry, idx) => {
    const content = entry.content as Record<string, unknown> | undefined;
    const itemContent = content?.itemContent ?? entry;
    const rawEntryId = typeof entry.entryId === 'string' ? entry.entryId : `item-${idx}`;
    const suffix = rawEntryId.replace(/^tweet-/, '');
    return {
      entryId: `conversationthread-${cleanId}-tweet-${suffix}`,
      item: {
        itemContent,
      },
    };
  });

  return {
    entryId: `conversationthread-${cleanId}`,
    content: {
      entryType: 'TimelineTimelineModule',
      items,
    },
  };
}

export function buildMockBookmarksPayload(entries: unknown[]): Record<string, unknown> {
  return {
    data: {
      bookmark_timeline_v2: {
        timeline: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries,
            },
          ],
        },
      },
    },
  };
}

export function buildMockListTimelinePayload(entries: unknown[]): Record<string, unknown> {
  return {
    data: {
      list: {
        tweets_timeline: {
          timeline: {
            instructions: [
              {
                type: 'TimelineAddEntries',
                entries,
              },
            ],
          },
        },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Viewer `twid` Cookie & Cell DOM State Inspection Helpers
// ---------------------------------------------------------------------------

/**
 * Sets a non-HttpOnly `twid=u%3D<viewerUid>` cookie on `x.com` so MAIN-world
 * `page-interceptor.content.ts` discovers `viewerUid` synchronously via `document.cookie`.
 */
export async function setViewerTwidCookie(
  context: BrowserContext,
  viewerUid: string
): Promise<void> {
  await context.addCookies([
    {
      name: 'twid',
      value: `u%3D${viewerUid}`,
      domain: 'x.com',
      path: '/',
      secure: true,
      sameSite: 'None',
    },
  ]);
}

export async function clearViewerTwidCookie(context: BrowserContext): Promise<void> {
  await context.clearCookies({ name: 'twid' });
}

export interface CellDomState {
  cellHidden: boolean;
  articleHidden: boolean;
  hasCollapseHost: boolean;
  collapseText: string;
}

export async function readCellDomStates(
  xPage: Page,
  cellIds: string[]
): Promise<Record<string, CellDomState>> {
  return xPage.evaluate((ids: string[]) => {
    const out: Record<string, CellDomState> = {};
    for (const id of ids) {
      const cell = document.getElementById(id);
      const article = cell?.querySelector('article[data-testid="tweet"]');
      const collapseHost = cell?.querySelector('kxc-inline[data-kxc-kind="collapse"]');
      out[id] = {
        cellHidden: cell?.getAttribute('data-kxc-hidden') === 'true',
        articleHidden: article?.getAttribute('data-kxc-hidden') === 'true',
        hasCollapseHost: collapseHost !== null && collapseHost !== undefined,
        collapseText: collapseHost?.shadowRoot?.textContent?.trim() ?? '',
      };
    }
    return out;
  }, cellIds);
}

// ---------------------------------------------------------------------------
// 3. Cold-Boot v0.2.0 -> v0.3.0 Preset Upgrade Migration Verifier (`Scenario 10`)
// ---------------------------------------------------------------------------

function buildLegacyV020Seed(preset: 'standard' | 'custom'): Record<string, unknown> {
  return {
    version: 1,
    // Deliberately omits `presetVersion`, `exemptFollowers`, `sceneModes.lists`,
    // and the new `highFrequency` v0.3.0 sub-fields.
    enabled: true,
    preset,
    interceptionMode: 'collapse',
    sceneModes: {
      for_you: 'strip',
      following: 'bypass',
      reply: 'inherit',
      search: 'inherit',
    },
    exemptFollowing: true,
    profileSceneBadgeOnly: true,
    syncNativeXBlock: false,
    enableCrowdReport: false,
    enableCloudKeywords: true,
    enabledCloudLangGroups: ['universal', 'en', 'zh'],
    disabledCloudKeywordIds: [],
    customApiBaseUrl: '',
    onboardingDismissed: true,
    locale: 'en',
    theme: 'light',
    localBlocklistUids: {
      '9900001': {
        uid: '9900001',
        screenName: 'legacy_blk_bot',
        name: 'Legacy Block Bot',
        tag: 'scam',
        addedAt: 1_720_000_000_000,
      },
    },
    whitelistUids: {
      '8800001': {
        uid: '8800001',
        screenName: 'legacy_trusted_friend',
        name: 'Legacy Trusted Friend',
        addedAt: 1_720_000_000_000,
      },
    },
    installedPacks: [],
    rules: {
      replySpam: {
        enabled: true,
        detectImpersonation: true,
        blockShortOrEmoji: true,
        minWeightedLength: 6,
        blockBioLinkSpam: true,
        bioLinkMaxFollowers: 800,
        blockPureMediaReplies: false,
        blockDuplicateReplies: true,
      },
      grokFilter: {
        enabled: true,
        protectOfficialGrok: true,
        blockShortMentions: true,
        maxMentionWeightedLength: 16,
        hideGrokReplies: false,
      },
      engagementBait: {
        enabled: true,
        blockCommentGiveaway: true,
        blockFollowBack: true,
      },
      highFrequency: {
        enabled: true,
        maxDailyTweets: 45,
        slidingWindowEnabled: true,
        slidingWindowHours: 1,
        slidingWindowMaxTweets: 8,
      },
      crowdBlock: {
        enabled: true,
        minBlockCount: 3,
      },
      keywords: {
        enabled: true,
        items: [
          {
            id: 'legacy-kw-1',
            pattern: 'legacy-v020-mute-phrase',
            isRegex: false,
            scopes: ['text'],
            enabled: true,
          },
        ],
      },
      domainFilter: {
        enabled: true,
        items: [],
      },
      tagSpam: {
        enabled: true,
        maxHashtags: 4,
        maxCashtags: 3,
      },
      accountQuality: {
        enabled: true,
        minAccountAgeDays: 7,
        blockDefaultAvatarInReplies: true,
        maxFollowRatio: 15,
        minFollowingForRatioCheck: 400,
      },
      languageFilter: {
        enabled: false,
        mode: 'allow',
        languages: ['en', 'zh'],
      },
      hidePromotedAds: {
        enabled: true,
      },
    },
  };
}

async function launchIsolatedExtContext(
  executablePath: string,
  extDir: string,
  userDataDir: string
): Promise<{ ctx: BrowserContext; sw: Worker }> {
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: true,
    locale: 'en-US',
    args: [
      '--headless=new',
      '--lang=en-US',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
    ],
  });
  await ctx.route('https://*.keepxclean.com/**', (route) =>
    route.abort('blockedbyclient')
  );
  let sw = ctx.serviceWorkers()[0];
  if (!sw) {
    sw = await ctx.waitForEvent('serviceworker', { timeout: 15_000 });
  }
  return { ctx, sw };
}

const JETS_SCRATCH_ROOT = path.join(os.homedir(), '.gemini', 'jetski', 'scratch');

/**
 * Ensures `process.env.TMPDIR` and `os.tmpdir()` stay <= 54 chars on Linux so Chromium's
 * `<TMPDIR>/org.chromium.Chromium.XXXXXX/SingletonSocket` (+45 chars) never exceeds
 * `UNIX_PATH_MAX` (108 bytes), while positively anchored inside `JETS_SCRATCH_ROOT`.
 */
export function prepareShortChromiumScratchDir(): {
  baseDir: string;
  cleanup: () => void;
} {
  const origTmpDir = process.env.TMPDIR;
  const currentTmp = os.tmpdir();
  if (
    (currentTmp === JETS_SCRATCH_ROOT ||
      currentTmp.startsWith(`${JETS_SCRATCH_ROOT}${path.sep}`)) &&
    currentTmp.length <= 54
  ) {
    return { baseDir: currentTmp, cleanup: () => undefined };
  }

  fs.mkdirSync(JETS_SCRATCH_ROOT, { recursive: true, mode: 0o700 });
  const shortDir = fs.mkdtempSync(path.join(JETS_SCRATCH_ROOT, 'kxc-'));
  fs.chmodSync(shortDir, 0o700);
  process.env.TMPDIR = shortDir;

  return {
    baseDir: shortDir,
    cleanup: () => {
      if (origTmpDir === undefined) {
        delete process.env.TMPDIR;
      } else {
        process.env.TMPDIR = origTmpDir;
      }
      fs.rmSync(shortDir, { recursive: true, force: true });
    },
  };
}

export async function verifyPresetUpgradeMigration(
  executablePath: string,
  extDir: string,
  baseDir: string
): Promise<void> {
  let standardDir: string | undefined;
  let customDir: string | undefined;

  try {
    standardDir = fs.mkdtempSync(path.join(baseDir, 'km-s-'));
    customDir = fs.mkdtempSync(path.join(baseDir, 'km-c-'));

    // 1. Seed pre-v0.3.0 `standard` profile on disk (`maxDailyTweets: 45`, no `presetVersion`)
    const seedStd = await launchIsolatedExtContext(executablePath, extDir, standardDir);
    try {
      await waitForStorageLocalInWorker(
        seedStd.sw,
        'kxc_filter_config_v1',
        (v) => v !== undefined,
        10_000,
        'initial seed boot'
      );
      const legacyStd = buildLegacyV020Seed('standard');
      await seedStd.sw.evaluate(async (rawCfg: Record<string, unknown>) => {
        await chrome.storage.local.remove('kxc_pre_ui_config_backup');
        await chrome.storage.local.set({ kxc_filter_config_v1: rawCfg });
      }, legacyStd);
    } finally {
      await seedStd.ctx.close();
    }

    // 2. Cold-boot same `standardDir` -> `initializeStorage()` runs migration on boot!
    const bootStd = await launchIsolatedExtContext(executablePath, extDir, standardDir);
    try {
      const migrated = await waitForStorageLocalInWorker<StoredFilterConfig>(
        bootStd.sw,
        'kxc_filter_config_v1',
        (cfg) => cfg?.presetVersion === CURRENT_PRESET_VERSION,
        10_000,
        'cold-boot v0.2.0 -> current standard preset migration'
      );
      assert(migrated !== undefined, 'Expected migrated standard config');
      assert(migrated.preset === 'standard', `Expected preset="standard", got ${String(migrated.preset)}`);
      assert(
        migrated.rules?.highFrequency?.maxDailyTweets === 150,
        `Expected standard maxDailyTweets upgraded 45 -> 150, got ${String(migrated.rules?.highFrequency?.maxDailyTweets)}`
      );
      assert(
        migrated.rules?.highFrequency?.dailyAverageEnabled === true &&
          migrated.rules?.highFrequency?.dailyAverageExemptReplies === true &&
          migrated.rules?.highFrequency?.dailyAverageMaxFollowers === 5000 &&
          migrated.rules?.highFrequency?.maxTopLevelRepliesPerAuthor === 4,
        `Expected v0.3.0 dual-track defaults on upgraded standard config: ${JSON.stringify(migrated.rules?.highFrequency)}`
      );
      assert(
        migrated.exemptFollowers === true && migrated.sceneModes?.lists === 'inherit',
        `Expected exemptFollowers=true and sceneModes.lists="inherit", got exemptFollowers=${String(migrated.exemptFollowers)}, sceneModes=${JSON.stringify(migrated.sceneModes)}`
      );
      assert(
        Boolean(migrated.whitelistUids?.['8800001']) &&
          Boolean(migrated.localBlocklistUids?.['9900001']) &&
          migrated.rules?.keywords?.items?.some((k) => k.id === 'legacy-kw-1'),
        'Expected 100% preservation of whitelistUids, localBlocklistUids, and custom keywords across migration'
      );

      const backup = await getStorageLocal<{
        savedAt?: number;
        config?: StoredFilterConfig;
      }>(bootStd.sw, 'kxc_pre_ui_config_backup');
      assert(
        backup !== undefined,
        'Expected kxc_pre_ui_config_backup to be written before migration'
      );
      assert(
        backup.config?.rules?.highFrequency?.maxDailyTweets === 45,
        `Expected kxc_pre_ui_config_backup.config to retain pre-upgrade maxDailyTweets=45, got ${JSON.stringify(backup)}`
      );
    } finally {
      await bootStd.ctx.close();
    }

    // 3. Seed & cold-boot pre-v0.3.0 `custom` profile -> preserves `maxDailyTweets: 45`!
    const seedCst = await launchIsolatedExtContext(executablePath, extDir, customDir);
    try {
      await waitForStorageLocalInWorker(
        seedCst.sw,
        'kxc_filter_config_v1',
        (v) => v !== undefined,
        10_000,
        'custom seed boot'
      );
      const legacyCst = buildLegacyV020Seed('custom');
      await seedCst.sw.evaluate(async (rawCfg: Record<string, unknown>) => {
        await chrome.storage.local.remove('kxc_pre_ui_config_backup');
        await chrome.storage.local.set({ kxc_filter_config_v1: rawCfg });
      }, legacyCst);
    } finally {
      await seedCst.ctx.close();
    }

    const bootCst = await launchIsolatedExtContext(executablePath, extDir, customDir);
    try {
      const migratedCustom = await waitForStorageLocalInWorker<StoredFilterConfig>(
        bootCst.sw,
        'kxc_filter_config_v1',
        (cfg) => cfg?.presetVersion === CURRENT_PRESET_VERSION,
        10_000,
        'cold-boot v0.2.0 -> current custom preset preservation'
      );
      assert(migratedCustom !== undefined, 'Expected migrated custom config');
      assert(
        migratedCustom.preset === 'custom',
        `Expected custom preset preserved, got ${String(migratedCustom.preset)}`
      );
      assert(
        migratedCustom.rules?.highFrequency?.maxDailyTweets === 45,
        `Expected custom maxDailyTweets=45 preserved untouched, got ${String(migratedCustom.rules?.highFrequency?.maxDailyTweets)}`
      );
    } finally {
      await bootCst.ctx.close();
    }
  } finally {
    if (standardDir) {
      fs.rmSync(standardDir, { recursive: true, force: true });
    }
    if (customDir) {
      fs.rmSync(customDir, { recursive: true, force: true });
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Multi-Tier Resilient Options UI Helpers (`Scenarios 9 & 11`)
// ---------------------------------------------------------------------------

export async function expandHighFrequencyRuleAndVerify(
  rulesPage: Page,
  worker: Worker
): Promise<void> {
  const hfSection = rulesPage.locator('[data-rule-key="highFrequency"]').first();
  await hfSection.waitFor({ state: 'visible', timeout: 10_000 });

  const detail = rulesPage.locator('#rule-highFrequency');
  if ((await detail.count()) === 0) {
    await hfSection.locator('.rule-open').first().click();
    await detail.waitFor({ state: 'visible', timeout: 5_000 });
  }

  const numberValues = await detail
    .locator('input[type="number"]')
    .evaluateAll((els) => els.map((el) => Number((el as HTMLInputElement).value)));
  assert(
    numberValues.includes(150) && numberValues.includes(5000) && numberValues.includes(4),
    `Expected #rule-highFrequency numeric inputs to include standard defaults (150, 5000, 4), got ${JSON.stringify(numberValues)}`
  );

  const switches = detail.locator('button[role="switch"]');
  const switchCount = await switches.count();
  assert(
    switchCount >= 3,
    `Expected >= 3 switches in #rule-highFrequency (dailyAverageEnabled, dailyAverageExemptReplies, slidingWindowEnabled), got ${switchCount}`
  );

  // Toggle first boolean switch (dailyAverageEnabled) OFF and verify storage write, then restore standard
  await switches.first().click();
  await waitForStorageLocalInWorker<StoredFilterConfig>(
    worker,
    'kxc_filter_config_v1',
    (cfg) => cfg?.rules?.highFrequency?.dailyAverageEnabled === false,
    8_000,
    'dailyAverageEnabled toggled false via #rule-highFrequency switch'
  );

  await sendKxcCommand(rulesPage, { type: 'config.preset', preset: 'standard' });
  await waitForStorageLocalInWorker<StoredFilterConfig>(
    worker,
    'kxc_filter_config_v1',
    (cfg) =>
      cfg?.preset === 'standard' &&
      cfg?.rules?.highFrequency?.dailyAverageEnabled === true &&
      cfg?.rules?.highFrequency?.maxDailyTweets === 150,
    8_000,
    'standard preset restored after highFrequency UI check'
  );
}

export async function setListsSceneModeViaUi(
  rulesPage: Page,
  worker: Worker,
  targetMode: 'inherit' | 'collapse' | 'strip' | 'bypass'
): Promise<void> {
  // Open `.scene-modes-box` disclosure if collapsed
  const toggleBtn = rulesPage
    .locator('.scene-modes-toggle, [data-kxc-scene-modes-toggle]')
    .first();
  if ((await toggleBtn.count()) > 0) {
    const expanded = await toggleBtn.getAttribute('aria-expanded');
    if (expanded === 'false') {
      await toggleBtn.click();
    }
  }

  // Verify Bookmarks ad-only note is displayed in Per-Scene Display Overrides
  const boxText = await rulesPage
    .locator('.scene-modes-box, main')
    .first()
    .innerText();
  assert(
    /bookmark/i.test(boxText),
    `Expected Per-Scene Display Overrides to mention Bookmarks ad-only protection, got: ${boxText.slice(0, 300)}`
  );

  // Tier 1 explicit attribute -> Tier 2 semantic row containing "Lists"
  let listsRow: Locator = rulesPage
    .locator('[data-scene-mode-row="lists"], [data-scene="lists"], [data-testid="scene-mode-lists"]')
    .first();
  if ((await listsRow.count()) === 0) {
    listsRow = rulesPage
      .locator('.scene-modes-row, [role="group"]')
      .filter({ hasText: /\blists\b/i })
      .first();
  }
  await listsRow.waitFor({ state: 'visible', timeout: 8_000 });

  const modeLabelPattern =
    targetMode === 'inherit'
      ? /^inherit$/i
      : targetMode === 'collapse'
        ? /^collapse$/i
        : targetMode === 'strip'
          ? /^(?:hide|strip)$/i
          : /^bypass$/i;

  const targetBtn = listsRow
    .locator(`button[data-mode="${targetMode}"], button`)
    .filter({ hasText: modeLabelPattern })
    .first();
  await targetBtn.click();

  await waitForStorageLocalInWorker<StoredFilterConfig>(
    worker,
    'kxc_filter_config_v1',
    (cfg) => cfg?.sceneModes?.lists === targetMode,
    8_000,
    `sceneModes.lists === "${targetMode}"`
  );
}

export async function verifyDryRunSandboxViaUi(rulesPage: Page): Promise<void> {
  let sandboxPanel: Locator = rulesPage
    .locator('[data-kxc-dry-run], [data-testid="dry-run-sandbox"], #dry-run-sandbox')
    .first();
  if ((await sandboxPanel.count()) === 0) {
    sandboxPanel = rulesPage
      .locator('section.panel, section')
      .filter({ hasText: /dry[- ]?run|backtest|sandbox/i })
      .first();
  }
  await sandboxPanel.waitFor({ state: 'visible', timeout: 8_000 });

  const closedDisclosure = sandboxPanel.locator('button[aria-expanded="false"], summary').first();
  if ((await closedDisclosure.count()) > 0) {
    await closedDisclosure.click();
  }

  const textInput = sandboxPanel.locator('textarea, input[type="text"]').first();
  await textInput.waitFor({ state: 'visible', timeout: 5_000 });

  await textInput.fill(
    'Comment "AI" and I will DM you the secret bundle! Must be following me'
  );
  await rulesPage.waitForFunction(
    () => {
      const resultEl = document.querySelector('[data-kxc-sandbox-result="true"]');
      return (
        resultEl?.getAttribute('data-status') === 'blocked' &&
        /would intercept|engagement bait/i.test(resultEl.textContent ?? '')
      );
    },
    { timeout: 5_000 }
  );

  // Switch scene to Bookmarks -> result card flips from data-status="blocked" to data-status="allow"!
  const sceneSelect = sandboxPanel
    .locator('select[data-kxc-sandbox-scene="true"], select')
    .first();
  await sceneSelect.waitFor({ state: 'visible', timeout: 5_000 });
  await sceneSelect.selectOption('bookmarks');
  await rulesPage.waitForFunction(
    () => {
      const resultEl = document.querySelector('[data-kxc-sandbox-result="true"]');
      return (
        resultEl?.getAttribute('data-status') === 'allow' &&
        /allowed\s*·\s*passes/i.test(resultEl.textContent ?? '')
      );
    },
    { timeout: 5_000 }
  );
  await sceneSelect.selectOption('for_you');
  await rulesPage.waitForFunction(
    () => {
      const resultEl = document.querySelector('[data-kxc-sandbox-result="true"]');
      return resultEl?.getAttribute('data-status') === 'blocked';
    },
    { timeout: 5_000 }
  );
}

export async function addCustomKeywordWithExcludeWordViaUi(
  keywordsPage: Page,
  worker: Worker,
  pattern: string,
  excludeWord: string
): Promise<void> {
  const addBtn = keywordsPage
    .locator('button')
    .filter({ hasText: /^add keyword$/i })
    .first();
  await addBtn.waitFor({ state: 'visible', timeout: 8_000 });
  await addBtn.click();

  const dialog = keywordsPage.locator('dialog[open]').first();
  await dialog.waitFor({ state: 'visible', timeout: 5_000 });

  const patternInput = dialog
    .locator('input[type="text"], input:not([type])')
    .first();
  await patternInput.fill(pattern);

  let excludeInput: Locator = dialog
    .locator('[data-kxc-exclude-words], [data-testid="keyword-exclude-words"], textarea[name="excludeWords"], input[name="excludeWords"]')
    .first();
  if ((await excludeInput.count()) === 0) {
    excludeInput = dialog
      .locator('label.field, .field, label')
      .filter({ hasText: /exclude|exception/i })
      .locator('textarea, input[type="text"], input:not([type])')
      .first();
  }
  await excludeInput.waitFor({ state: 'visible', timeout: 5_000 });
  await excludeInput.fill(excludeWord);

  await dialog.locator('.dialog-foot button.primary, button[type="submit"]').first().click();

  await waitForStorageLocalInWorker<StoredFilterConfig>(
    worker,
    'kxc_filter_config_v1',
    (cfg) =>
      Boolean(
        cfg?.rules?.keywords?.items?.some(
          (k) => k.pattern === pattern && k.excludeWords?.includes(excludeWord)
        )
      ),
    8_000,
    `custom keyword "${pattern}" saved with excludeWords=["${excludeWord}"]`
  );

  // Confirm table row displays excluded indicator
  const tableText = await keywordsPage.locator('table, main').first().innerText();
  assert(
    /excluded|except/i.test(tableText),
    `Expected Keywords table to display excluded-word pill, got: ${tableText.slice(0, 300)}`
  );
}

export async function filterSuspectedFpAndAllowViaUi(
  historyPage: Page,
  worker: Worker,
  expectedScreenName: string,
  expectedUid: string
): Promise<void> {
  let suspectedFilter: Locator = historyPage
    .locator('[data-kxc-suspected-filter], [data-testid="suspected-fp-filter"], [data-filter="suspected"]')
    .first();
  if ((await suspectedFilter.count()) === 0) {
    suspectedFilter = historyPage
      .locator('button:not([data-kxc-report-btn]), [role="tab"], [role="switch"]')
      .filter({ hasText: /suspected false positives/i })
      .first();
  }
  const rows = historyPage.locator('tbody tr');
  await rows.first().waitFor({ state: 'visible', timeout: 8_000 });
  const countBefore = await rows.count();

  await suspectedFilter.waitFor({ state: 'visible', timeout: 8_000 });
  await suspectedFilter.click();

  const targetRow = rows.filter({ hasText: expectedScreenName }).first();
  await targetRow.waitFor({ state: 'visible', timeout: 5_000 });
  const countAfter = await rows.count();
  assert(
    countAfter >= 1 && countAfter < countBefore,
    `Expected Suspected FP filter to strictly reduce visible rows to >= 1 suspected rows (before=${countBefore}, after=${countAfter})`
  );

  const rowText = await targetRow.innerText();
  assert(
    /5k\+\s*followers|follows you|high-like|review|worth/i.test(rowText),
    `Expected Suspected FP row to render review signal pills, got: ${rowText}`
  );

  const allowBtn = targetRow
    .locator('button')
    .filter({ hasText: /^allow$/i })
    .first();
  await allowBtn.click();

  await waitForStorageLocalInWorker<StoredFilterConfig>(
    worker,
    'kxc_filter_config_v1',
    (cfg) => Boolean(cfg?.whitelistUids?.[expectedUid]),
    8_000,
    `allowlisted suspected FP author uid=${expectedUid}`
  );
}

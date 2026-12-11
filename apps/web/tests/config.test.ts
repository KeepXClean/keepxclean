import { describe, it, expect } from 'vitest';
import {
  CWS_EXTENSION_ID,
  CWS_LIVE,
  CWS_STORE_URL,
  GITHUB_RELEASE_URL,
  GITHUB_REPO_URL,
  GITHUB_ISSUES_URL,
  GITHUB_LICENSE_URL,
  API_STATS_URL,
  PRIVACY_EMAIL,
  AUTHOR_X_URL,
  AUTHOR_30STO_URL,
  CURRENT_VERSION,
  getActiveCtaConfig,
} from '../src/config';

describe('Feature 23: CTA Configuration & CWS Reservation', () => {
  it('CWS_EXTENSION_ID matches the official Chrome Web Store ID', () => {
    expect(CWS_EXTENSION_ID).toBe('plngcinmibjmkjjpfjemhfabjfjjkhhd');
  });

  it('CWS_LIVE is a boolean and enabled (true) now that Chrome Web Store is approved', () => {
    expect(typeof CWS_LIVE).toBe('boolean');
    expect(CWS_LIVE).toBe(true);
  });

  it('CWS_STORE_URL is accurately constructed from CWS_EXTENSION_ID', () => {
    expect(CWS_STORE_URL).toBe(
      'https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd'
    );
  });

  it('GitHub release and repository URLs point to KeepXClean official targets', () => {
    expect(GITHUB_RELEASE_URL).toBe(
      'https://github.com/KeepXClean/keepxclean/releases/latest'
    );
    expect(GITHUB_REPO_URL).toBe('https://github.com/KeepXClean/keepxclean');
    expect(GITHUB_ISSUES_URL).toBe('https://github.com/KeepXClean/keepxclean/issues');
    expect(GITHUB_LICENSE_URL).toBe('https://github.com/KeepXClean/keepxclean/blob/main/LICENSE');
  });

  it('API_STATS_URL points to official Cloudflare Workers statistics endpoint', () => {
    expect(API_STATS_URL).toBe('https://api.keepxclean.com/v1/stats');
  });

  it('PRIVACY_EMAIL, AUTHOR links, and CURRENT_VERSION are correct', () => {
    expect(PRIVACY_EMAIL).toBe('privacy@keepxclean.com');
    expect(AUTHOR_X_URL).toBe('https://x.com/linheitu');
    expect(AUTHOR_30STO_URL).toBe('https://30s.to/@linmo');
    expect(CURRENT_VERSION).toBe('v0.10.1');
  });

  it('CURRENT_VERSION stays aligned with monorepo package versions and all 10 locale dictionaries', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const { DICTIONARIES } = await import('../src/locales');

    const rootDir = resolve(__dirname, '../../..');
    const pkgPaths = [
      'package.json',
      'packages/shared/package.json',
      'apps/extension/package.json',
      'apps/server/package.json',
      'apps/web/package.json',
    ];
    for (const relPath of pkgPaths) {
      const pkg = JSON.parse(readFileSync(resolve(rootDir, relPath), 'utf8')) as {
        version: string;
      };
      expect(`v${pkg.version}`, `Version drift detected in ${relPath}`).toBe(CURRENT_VERSION);
    }

    const legacyVersionPattern = new RegExp(`(?:^|[^0-9.])0\\.${1}\\.${2}(?![0-9])`);
    for (const [locale, dict] of Object.entries(DICTIONARIES)) {
      expect(dict.nav.downloadCta, `${locale}.nav.downloadCta`).toContain(CURRENT_VERSION);
      expect(dict.hero.ctaDownload, `${locale}.hero.ctaDownload`).toContain(CURRENT_VERSION);
      expect(dict.hero.ctaPrimary, `${locale}.hero.ctaPrimary`).toContain(CURRENT_VERSION);
      expect(dict.sandbox.focalTweet.content, `${locale}.sandbox.focalTweet.content`).toContain(CURRENT_VERSION);
      expect(dict.install.readyStatus, `${locale}.install.readyStatus`).toContain(CURRENT_VERSION);
      expect(dict.install.step1Desc, `${locale}.install.step1Desc`).toContain(CURRENT_VERSION);
      expect(dict.footer.releaseZip, `${locale}.footer.releaseZip`).toContain(CURRENT_VERSION);
      expect(
        JSON.stringify(dict),
        `${locale} contains stale previous release version`
      ).not.toMatch(legacyVersionPattern);
    }
  });

  it('getActiveCtaConfig returns Chrome Web Store URL by default when CWS_LIVE is true', () => {
    const config = getActiveCtaConfig();
    expect(config.cwsLive).toBe(true);
    expect(config.primaryUrl).toBe(CWS_STORE_URL);
    expect(config.secondaryUrl).toBe(GITHUB_REPO_URL);
    expect(config.isStore).toBe(true);
  });

  it('getActiveCtaConfig returns GitHub release when cwsLive is overridden to false', () => {
    const config = getActiveCtaConfig(false);
    expect(config.cwsLive).toBe(false);
    expect(config.primaryUrl).toBe(GITHUB_RELEASE_URL);
    expect(config.secondaryUrl).toBe(GITHUB_REPO_URL);
    expect(config.isStore).toBe(false);
  });
});

// @vitest-environment jsdom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '@keepxclean/shared';
import { BentoGrid } from '../src/components/BentoGrid';
import { I18nProvider } from '../src/locales';

const webRoot = resolve(__dirname, '..');

function readPngDimensions(pngPath: string): { width: number; height: number } {
  const buf = readFileSync(pngPath);
  // PNG signature (8 bytes) + IHDR chunk length (4 bytes) + 'IHDR' (4 bytes)
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('KeepXClean v0.4.0 Website Static Social Card, SEO/GEO & Bento Highlights', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    document.body.innerHTML = '';
  });

  it('ships a valid 1200x630 public/og-image.png and injects static OG, Twitter Card, hreflang & JSON-LD in index.html and privacy/index.html', () => {
    const ogImagePath = resolve(webRoot, 'public/og-image.png');
    expect(existsSync(ogImagePath)).toBe(true);
    expect(readPngDimensions(ogImagePath)).toEqual({
      width: 1200,
      height: 630,
    });

    const homeHtml = readFileSync(resolve(webRoot, 'index.html'), 'utf8');
    const homeDoc = new DOMParser().parseFromString(homeHtml, 'text/html');

    expect(
      homeDoc
        .querySelector('link[rel="canonical"]')
        ?.getAttribute('href')
    ).toBe('https://keepxclean.com/');

    expect(
      homeDoc
        .querySelector('link[rel="alternate"][hreflang="x-default"]')
        ?.getAttribute('href')
    ).toBe('https://keepxclean.com/');

    for (const locale of SUPPORTED_LOCALES) {
      const alt = homeDoc.querySelector(
        `link[rel="alternate"][hreflang="${locale}"]`
      );
      expect(alt?.getAttribute('href')).toBe(
        `https://keepxclean.com/?lang=${locale}`
      );
    }

    expect(
      homeDoc
        .querySelector('meta[property="og:image"]')
        ?.getAttribute('content')
    ).toBe('https://keepxclean.com/og-image.png');
    expect(
      homeDoc
        .querySelector('meta[property="og:image:width"]')
        ?.getAttribute('content')
    ).toBe('1200');
    expect(
      homeDoc
        .querySelector('meta[property="og:image:height"]')
        ?.getAttribute('content')
    ).toBe('630');
    expect(
      homeDoc
        .querySelector('meta[name="twitter:card"]')
        ?.getAttribute('content')
    ).toBe('summary_large_image');
    expect(
      homeDoc
        .querySelector('meta[name="twitter:site"]')
        ?.getAttribute('content')
    ).toBe('@linheitu');

    const ldScript = homeDoc.querySelector(
      'script[type="application/ld+json"]'
    );
    expect(ldScript).not.toBeNull();
    const parsedLd = JSON.parse(ldScript!.textContent ?? '{}') as {
      '@context': string;
      '@graph': Array<{ '@type': string }>;
    };
    expect(parsedLd['@context']).toBe('https://schema.org');
    const graphTypes = parsedLd['@graph'].map((n) => n['@type']);
    expect(graphTypes).toContain('WebSite');
    expect(graphTypes).toContain('SoftwareApplication');
    expect(graphTypes).toContain('FAQPage');

    const privacyHtml = readFileSync(
      resolve(webRoot, 'privacy/index.html'),
      'utf8'
    );
    const privacyDoc = new DOMParser().parseFromString(
      privacyHtml,
      'text/html'
    );
    expect(
      privacyDoc
        .querySelector('link[rel="canonical"]')
        ?.getAttribute('href')
    ).toBe('https://keepxclean.com/privacy/');
    expect(
      privacyDoc
        .querySelector('meta[property="og:image"]')
        ?.getAttribute('content')
    ).toBe('https://keepxclean.com/og-image.png');
    expect(
      privacyDoc
        .querySelector('meta[name="twitter:card"]')
        ?.getAttribute('content')
    ).toBe('summary_large_image');
  });

  it('ships valid robots.txt, sitemap.xml, llms.txt (< 200 lines), and llms-full.txt discovery assets', () => {
    const robots = readFileSync(resolve(webRoot, 'public/robots.txt'), 'utf8');
    for (const bot of [
      'Googlebot',
      'OAI-SearchBot',
      'GPTBot',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
    ]) {
      expect(robots).toContain(`User-agent: ${bot}`);
    }
    expect(robots).toContain('Sitemap: https://keepxclean.com/sitemap.xml');

    const sitemap = readFileSync(
      resolve(webRoot, 'public/sitemap.xml'),
      'utf8'
    );
    expect(sitemap).toContain('<loc>https://keepxclean.com/</loc>');
    expect(sitemap).toContain('<loc>https://keepxclean.com/privacy/</loc>');
    for (const locale of SUPPORTED_LOCALES) {
      expect(sitemap).toContain(`hreflang="${locale}"`);
    }

    const llms = readFileSync(resolve(webRoot, 'public/llms.txt'), 'utf8');
    expect(llms.startsWith('# KeepXClean')).toBe(true);
    expect(llms.split('\n').length).toBeLessThan(200);
    expect(llms).toContain('https://keepxclean.com/llms-full.txt');

    const llmsFull = readFileSync(
      resolve(webRoot, 'public/llms-full.txt'),
      'utf8'
    );
    expect(llmsFull).toContain('Timed Mute');
    expect(llmsFull).toContain('nativeXSyncMode');
  });

  it('renders BentoGrid v0.4.0 highlights across all 10 supported locales', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await act(async () => {
        root!.render(
          <I18nProvider initialLocale={locale}>
            <BentoGrid />
          </I18nProvider>
        );
      });
      const v040Section = container.querySelector(
        '[data-testid="bento-v040-highlights"]'
      );
      expect(v040Section).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-blue-reply-defense"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-card-and-scene"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-timed-mute"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-inline-exclude-and-sync"]'
        )
      ).not.toBeNull();
    }
  });
});

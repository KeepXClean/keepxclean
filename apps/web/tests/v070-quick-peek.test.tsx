// @vitest-environment jsdom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@keepxclean/shared';
import { BentoGrid } from '../src/components/BentoGrid';
import { PromoVideo } from '../src/components/PromoVideo';
import { I18nProvider, useI18n } from '../src/locales';

describe('KeepXClean v0.7.1 Website Quick Peek, Split-Theatre & Bilingual Promo Video', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders BentoGrid v0.7 Quick Peek & Split-Theatre highlights across all 10 supported locales', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await act(async () => {
        root!.render(
          <I18nProvider key={locale} initialLocale={locale}>
            <BentoGrid />
          </I18nProvider>
        );
      });
      expect(
        container.querySelector('[data-testid="bento-v070-highlights"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-quick-peek"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-sticky-split-theatre"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-muscle-memory-shield"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-clean-strip-and-ubol"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-v060-highlights"]')
      ).not.toBeNull();
    }
  });

  it('switches promo video source dynamically across zh-CN, zh-TW, and global locales with per-locale WebM->MP4 fallback', async () => {
    let switchLocale!: (next: SupportedLocale) => void;
    function Harness() {
      const { setLocale } = useI18n();
      switchLocale = setLocale;
      return <PromoVideo />;
    }

    await act(async () => {
      root!.render(
        <I18nProvider initialLocale="zh-CN">
          <Harness />
        </I18nProvider>
      );
    });
    const video = container.querySelector('video')!;
    expect(video.src).toContain('/promo/keepxclean-promo-web-zh.webm');
    expect(video.poster).toContain('/promo/keepxclean-promo-poster-zh.jpg');

    // WebM decoder failure falls back to ZH MP4 cleanly
    await act(async () => {
      video.dispatchEvent(new Event('error'));
    });
    expect(video.src).toContain('/promo/keepxclean-promo-web-zh.mp4');

    // Switching to EN selects EN WebM + poster without keeping ZH fallback stuck
    await act(async () => {
      switchLocale('en');
    });
    expect(video.src).toContain('/promo/keepxclean-promo-web.webm');
    expect(video.poster).toContain('/promo/keepxclean-promo-poster.jpg');

    // Switching to zh-TW restores ZH video + poster
    await act(async () => {
      switchLocale('zh-TW');
    });
    expect(video.src).toContain('/promo/keepxclean-promo-web-zh.mp4');
    expect(video.poster).toContain('/promo/keepxclean-promo-poster-zh.jpg');
  });
});

// @vitest-environment jsdom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LOCALES } from '@keepxclean/shared';
import { BentoGrid } from '../src/components/BentoGrid';
import { HeroSandbox } from '../src/components/HeroSandbox/HeroSandbox';
import { I18nProvider } from '../src/locales';

describe('KeepXClean v0.6.0 Website Sub-Header Velocity Strip, Top Signal & Bento Highlights', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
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

  it('renders BentoGrid v0.6.0 Post X-Ray highlights across all 10 supported locales while preserving earlier sections', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await act(async () => {
        root!.render(
          <I18nProvider initialLocale={locale}>
            <BentoGrid />
          </I18nProvider>
        );
      });
      expect(
        container.querySelector('[data-testid="bento-v060-highlights"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-post-xray-strip"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-top-signal-radar"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-forensic-transparency"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-sniper-and-feed-cleaner"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-v050-highlights"]')
      ).not.toBeNull();
    }
  });

  it('supports focal sub-header velocity strip, PostXRayPopover pin, reply on-demand gem strip, and HoverCard Deep Check in HeroSandbox', async () => {
    await act(async () => {
      root!.render(<HeroSandbox locale="zh-CN" />);
    });

    // 1. Focal post always-on sub-header velocity strip
    const focalStrip = container.querySelector(
      '[data-testid="sandbox-focal-post-xray"]'
    ) as HTMLButtonElement;
    expect(focalStrip).not.toBeNull();
    expect(focalStrip.textContent).toContain('github.com');
    expect(focalStrip.textContent).toContain('3.0×');
    expect(focalStrip.textContent).toContain('31%');

    // Clicking focal strip opens PostXRayPopover & supports pinning to Top Signal
    act(() => {
      focalStrip.click();
    });
    const popover = container.querySelector(
      '[data-testid="sandbox-post-xray-popover"]'
    );
    expect(popover).not.toBeNull();
    const pinBtn = popover!.querySelector(
      '[data-testid="sandbox-pin-top-signal"]'
    ) as HTMLButtonElement;
    expect(pinBtn.getAttribute('aria-pressed')).toBe('false');
    act(() => {
      pinBtn.click();
    });
    expect(pinBtn.getAttribute('aria-pressed')).toBe('true');

    // 2. Reply progressive disclosure: high-bookmark reply shows gem strip; ordinary clean short reply stays 0px
    const clean1 = container.querySelector(
      '[data-tweet-id="reply-zh-clean-1"]'
    ) as HTMLElement;
    const clean2 = container.querySelector(
      '[data-tweet-id="reply-zh-clean-2"]'
    ) as HTMLElement;
    expect(
      clean1.querySelector('[data-testid="sandbox-reply-post-xray"]')
    ).not.toBeNull();
    expect(
      clean2.querySelector('[data-testid="sandbox-reply-post-xray"]')
    ).toBeNull();

    // 3. HoverCard displays Author Content Diet and 1-click Deep Check
    const avatarBtn = clean1.querySelector(
      '.sandbox-avatar-trigger'
    ) as HTMLButtonElement;
    act(() => {
      avatarBtn.click();
    });
    expect(
      clean1.querySelector('[data-testid="sandbox-xray-diet"]')?.textContent
    ).toContain('78%');
    const deepBtn = clean1.querySelector(
      '[data-testid="sandbox-deep-check-btn"]'
    ) as HTMLButtonElement;
    expect(deepBtn).not.toBeNull();
    act(() => {
      deepBtn.click();
    });
    expect(
      clean1.querySelector('[data-testid="sandbox-deep-check-result"]')
        ?.textContent
    ).toContain('Singapore');
  });
});

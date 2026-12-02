// @vitest-environment jsdom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LOCALES } from '@keepxclean/shared';
import { BentoGrid } from '../src/components/BentoGrid';
import { HeroSandbox } from '../src/components/HeroSandbox/HeroSandbox';
import { CURRENT_VERSION } from '../src/config';
import { I18nProvider } from '../src/locales';

const webRoot = resolve(__dirname, '..');

describe('KeepXClean v0.5.0 Website X-Ray HUD, Cyber Notebook & Bento Highlights', () => {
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

  it('renders BentoGrid v0.5.0 highlights across all 10 supported locales while preserving v0.4.0/v0.3.0/v0.2.0 sections', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await act(async () => {
        root!.render(
          <I18nProvider initialLocale={locale}>
            <BentoGrid />
          </I18nProvider>
        );
      });
      expect(
        container.querySelector('[data-testid="bento-v050-highlights"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-xray-hud"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-global-impersonation"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-cyber-notebook"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-crowd-verdicts-and-sync"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-v040-highlights"]')
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-v020-highlights"]')
      ).not.toBeNull();
    }
  });

  it('supports interactive X-Ray HoverCard dock, Cyber Notebook quick-tagging, and impersonator anchor compare in HeroSandbox', async () => {
    await act(async () => {
      root!.render(<HeroSandbox locale="zh-CN" />);
    });

    // 1. Pre-seeded Cyber Notebook inline micro-pill renders on @alexchen_arch while other clean tweets stay clutter-free
    const clean1 = container.querySelector(
      '[data-tweet-id="reply-zh-clean-1"]'
    ) as HTMLElement;
    const clean2 = container.querySelector(
      '[data-tweet-id="reply-zh-clean-2"]'
    ) as HTMLElement;
    expect(
      clean1.querySelector('[data-testid="sandbox-note-pill"]')?.textContent
    ).toContain('优质信源');
    expect(clean2.querySelector('[data-testid="sandbox-note-pill"]')).toBeNull();

    // 2. Clicking author avatar toggles X-Ray HoverCard dock with listedCount
    const avatarImg = clean1.querySelector('.tweet-avatar') as HTMLImageElement;
    act(() => {
      avatarImg.click();
    });
    const hoverCard = clean1.querySelector(
      '[data-testid="sandbox-xray-hovercard"]'
    );
    expect(hoverCard).not.toBeNull();
    expect(hoverCard!.textContent).toContain('312');

    // 3. Clicking quick-tag button on clean2 opens preset popover and applies a Cyber Notebook pill
    const quickTagBtn = clean2.querySelector(
      '[data-testid="sandbox-quick-tag-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      quickTagBtn.click();
    });
    const popover = clean2.querySelector(
      '[data-testid="sandbox-quick-tag-popover"]'
    );
    expect(popover).not.toBeNull();
    const firstPreset = popover!.querySelector('button') as HTMLButtonElement;
    act(() => {
      firstPreset.click();
    });
    expect(
      clean2.querySelector('[data-testid="sandbox-note-pill"]')
    ).not.toBeNull();

    // 4. Expanding folded impersonator bar displays real-anchor comparison & previous handle
    const impWrapper = container.querySelector(
      '[data-tweet-id="reply-zh-impersonator"]'
    ) as HTMLElement;
    act(() => {
      (impWrapper.querySelector('.collapse-trigger') as HTMLButtonElement).click();
    });
    const compareBanner = impWrapper.querySelector(
      '[data-testid="sandbox-impersonator-compare"]'
    );
    expect(compareBanner).not.toBeNull();
    expect(compareBanner!.textContent).toContain('@keepxclean');
    expect(compareBanner!.textContent).toContain('@crypto_drop_918');
  });

  it('aligns index.html JSON-LD softwareVersion and llms discovery docs to CURRENT_VERSION', () => {
    const bareVer = CURRENT_VERSION.replace(/^v/, '');
    const homeHtml = readFileSync(resolve(webRoot, 'index.html'), 'utf8');
    expect(homeHtml).toContain(`"softwareVersion": "${bareVer}"`);
    const llms = readFileSync(resolve(webRoot, 'public/llms.txt'), 'utf8');
    expect(llms).toContain(CURRENT_VERSION);
    expect(llms).toContain('X-Ray HUD');
    const llmsFull = readFileSync(
      resolve(webRoot, 'public/llms-full.txt'),
      'utf8'
    );
    expect(llmsFull).toContain(CURRENT_VERSION);
    expect(llmsFull).toContain('Cyber Notebook');
  });
});

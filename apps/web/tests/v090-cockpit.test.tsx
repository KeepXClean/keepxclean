// @vitest-environment jsdom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '@keepxclean/shared';
import { BentoGrid } from '../src/components/BentoGrid';
import { I18nProvider } from '../src/locales';

describe('KeepXClean v0.9.0 Website Complete Cockpit Highlights', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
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

  it('renders BentoGrid v0.9 Complete Cockpit highlights across all 10 supported locales', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await act(async () => {
        root!.render(
          <I18nProvider key={locale} initialLocale={locale}>
            <BentoGrid />
          </I18nProvider>
        );
      });
      expect(
        container.querySelector('[data-testid="bento-v090-highlights"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-community-notes-polls"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-speed-shortcuts"]')
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="bento-highlight-markdown-vault-export"]'
        )
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="bento-highlight-ai-slop-uiclean"]')
      ).not.toBeNull();
    }
  });
});

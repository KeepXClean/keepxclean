import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // Restores jsdom's Web Storage on Node >= 25 (no-op on Node 22 / CI).
      setupFiles: ['tests/setup/web-storage.ts'],
    },
  })
);

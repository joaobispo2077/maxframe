import { resolve } from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@src': resolve(__dirname, 'src'),
      '@ui': resolve(__dirname, 'packages/renderer/src'),
      '@tests': resolve(__dirname, 'tests'),
      '@ui-tests': resolve(__dirname, 'packages/renderer/tests'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 120_000,
  },
});

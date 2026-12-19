import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    testTimeout: 15_000,
    hookTimeout: 20_000,
    reporters: [
      'default',
      ['json', { outputFile: 'test-results/vitest-results.json' }],
      ['junit', { outputFile: 'test-results/vitest-junit.xml' }],
    ],
  },
});

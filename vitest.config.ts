import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@client': path.resolve(__dirname, 'src/client'),
      '@server': path.resolve(__dirname, 'src/server'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // Balance simulations play thousands of ticks and take minutes. They are a
    // deliberate, separate gate: `npm run test:sim` (vitest.sim.config.ts).
    // The split is by cost, not by folder — fast unit tests that happen to live
    // next to the harness (bot navigator, report formatting) belong in `npm test`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.sim.test.ts'],
    coverage: {
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/index.ts'],
    },
  },
});

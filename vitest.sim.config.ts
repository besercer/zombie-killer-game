import path from 'node:path';

import { defineConfig } from 'vitest/config';

/**
 * Balance simulation runner — separate from the normal unit-test config.
 *
 * These runs drive the real server game loop for thousands of ticks and take
 * minutes, so they must not slow down `npm test`. `vitest.config.ts` excludes
 * `*.sim.test.ts`; this config includes exactly those.
 *
 * Usage:
 *   npm run test:sim            small matrix (1 seed, normal, waves 1-12)
 *   SIM_FULL=1 npm run test:sim full sweep (3 seeds x 3 difficulties, waves 1-30)
 */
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
    include: ['tests/simulation/**/*.sim.test.ts'],
    // A single simulation is one long synchronous run; parallelism buys nothing
    // and the shared component stores are module-level singletons.
    fileParallelism: false,
    testTimeout: 30 * 60_000,
    hookTimeout: 60_000,
  },
});

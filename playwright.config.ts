import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E test config for Zombie-Killer.
 *
 * Two servers are started:
 * - Vite dev server (port 3000) — serves the client
 * - Game server (port 3001) — API + WebSocket (uses test database)
 *
 * `webServer.url` proves only that *something* answers with a 2xx on that port, and a
 * Vite dev server answers every path with index.html. `globalSetup` therefore checks
 * each server's identity before the first test runs — see `tests/e2e/global-setup.ts`
 * for the collision that made this necessary (#631).
 */
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: process.env.CI ? 'github' : 'list',
  // Every test boots PixiJS and a WebGL canvas. On the 2-core CI runner that is
  // several times slower than locally, so the default budgets are too tight and
  // produce timing-only failures (pause menu not yet drawn, canvas cursor not yet
  // applied by the frame loop). Give CI more room rather than weakening assertions.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },

  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: process.env.CI ? 30_000 : 15_000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: [
    {
      command: 'npm run dev -- --open false',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: process.env.CI ? 120_000 : 30_000,
    },
    {
      command: 'npx cross-env DB_PATH=data/test-e2e.db npm run dev:server',
      url: 'http://localhost:3001/health',
      reuseExistingServer: !process.env.CI,
      timeout: process.env.CI ? 60_000 : 15_000,
    },
  ],
});

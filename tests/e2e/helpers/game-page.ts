import type { Page } from '@playwright/test';

/**
 * Shared navigation + storage helpers for E2E specs.
 *
 * Two things bit this suite silently and both live here now:
 *
 * 1. **Routing.** `/` is the LANDING page in dev (via `landingRedirectPlugin`) and in
 *    production (via Express). The game client is at `/play`. Specs that navigated to
 *    `/` waited forever for a menu that was never going to render.
 *
 * 2. **The first-play tutorial.** `setup-game-events.ts` auto-opens the tutorial when
 *    `zk-played-before` is missing — which is exactly the state every spec creates by
 *    calling `localStorage.clear()`. The tutorial then covers the main menu, so
 *    `#btn-start` and friends are not visible and the whole spec file fails.
 */

/** The game client. */
export const GAME_URL = '/play';
/** The marketing landing page. */
export const LANDING_URL = '/';

/** localStorage keys seeded on every reset so the UI starts in a predictable state. */
const BASELINE_STORAGE: Record<string, string> = {
  // Suppress the first-play tutorial overlay — it would cover the main menu.
  'zk-played-before': '1',
};

/**
 * Clear localStorage and re-seed the deterministic baseline.
 * Must be called on a page that is already on the app origin.
 */
export async function resetStorage(
  page: Page,
  extra: Record<string, string> = {},
): Promise<void> {
  await page.evaluate((entries: Record<string, string>) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(entries)) {
      localStorage.setItem(key, value);
    }
  }, { ...BASELINE_STORAGE, ...extra });
}

/**
 * Open the game with clean storage and wait until the menu is interactive.
 *
 * @param waitFor selector proving the menu rendered (defaults to the start button)
 * @param extra   additional localStorage entries to seed before the reload
 */
export async function gotoGame(
  page: Page,
  waitFor = '#btn-start',
  extra: Record<string, string> = {},
): Promise<void> {
  await page.goto(GAME_URL);
  await resetStorage(page, extra);
  await page.goto(GAME_URL);
  await page.waitForSelector(waitFor, { state: 'visible' });
}

/**
 * Start an actual run from the main menu.
 *
 * `#btn-start` does not launch the game directly — since the character classes
 * landed it opens the class-select overlay first, and the run only begins after
 * confirming a class. Specs that click `#btn-start` and immediately expect the HUD
 * were written before that and silently stalled on the overlay.
 */
export async function startRun(page: Page): Promise<void> {
  await page.locator('#btn-start').click();

  const characterSelect = page.locator('#character-select-overlay');
  if (await characterSelect.isVisible().catch(() => false)) {
    await page.locator('#char-start').click();
  }

  await page.waitForSelector('#hud-wave', { state: 'visible' });
  await page.waitForSelector('#menu-overlay', { state: 'hidden' });
}

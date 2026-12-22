import { expect, test } from '@playwright/test';

import { resetStorage, startRun } from './helpers/game-page';

/**
 * Visual Overhaul smoke tests — verifies UI elements after
 * Sprint 39-41 visual changes don't break existing flows.
 */
test.describe('Visual Overhaul Smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('main menu renders with campaign button', async ({ page }) => {
    await expect(page.locator('#btn-campaign')).toBeVisible();
  });

  test('settings button opens settings view', async ({ page }) => {
    await page.locator('#btn-settings').click();
    // Settings render inside #menu-overlay — there is no separate #settings-overlay.
    await expect(page.locator('#btn-settings-lang')).toBeVisible();
    await expect(page.locator('#btn-settings-vfx')).toBeVisible();
    await expect(page.locator('#btn-settings-back')).toBeVisible();
  });

  test('HUD elements visible after starting game', async ({ page }) => {
    await startRun(page);
    await expect(page.locator('#hud-wave')).toBeVisible();
    await expect(page.locator('#hud-hp')).toBeVisible();
    await expect(page.locator('#hud-ammo')).toBeVisible();
    await expect(page.locator('#hud-currency')).toBeVisible();
    await expect(page.locator('#hud-seed')).toBeVisible();
  });

  test('difficulty selector is present in main menu', async ({ page }) => {
    // Difficulty is a row of .difficulty-btn elements, not a single container.
    await expect(page.locator('.difficulty-btn').first()).toBeVisible();
    expect(await page.locator('.difficulty-btn').count()).toBeGreaterThanOrEqual(3);
  });

  test('settings view closes with ESC back to main menu', async ({ page }) => {
    await page.locator('#btn-settings').click();
    await expect(page.locator('#btn-settings-lang')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#btn-start')).toBeVisible();
  });

  // The OS cursor is hidden by setting `cursor: none` on the CANVAS element
  // (create-renderer's frame loop), not via a body class — the game draws its own
  // crosshair instead.
  // Scope to the game canvas — the radar HUD is a <canvas> too, so a bare
  // 'canvas' locator matches several elements and fails Playwright strict mode.
  const canvasCursor = (page: import('@playwright/test').Page) =>
    page.locator('#game-container canvas').evaluate((el: HTMLCanvasElement) => el.style.cursor);

  test('canvas hides the OS cursor during gameplay', async ({ page }) => {
    await startRun(page);
    await expect.poll(() => canvasCursor(page)).toBe('none');
  });

  test('pause menu restores the OS cursor', async ({ page }) => {
    await startRun(page);
    await expect.poll(() => canvasCursor(page)).toBe('none');

    await page.keyboard.press('Escape');
    await expect.poll(() => canvasCursor(page)).toBe('default');
  });
});

test.describe('Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    // '/' is the LANDING page (dev: via landingRedirectPlugin, prod: via Express).
    // The game lives at '/play' — deliberate here.
    await page.goto('/');
    await resetStorage(page);
  });

  test('landing page renders with title', async ({ page }) => {
    // Landing page should have the game title visible
    const title = page.locator('h1');
    await expect(title).toBeVisible();
  });

  test('landing page has play button', async ({ page }) => {
    // Should have a link/button to start playing
    const playLink = page.locator('a[href="/play"], a[href*="play"]');
    const count = await playLink.count();
    expect(count).toBeGreaterThan(0);
  });
});

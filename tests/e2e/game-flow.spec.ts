import { expect, test } from '@playwright/test';

import { resetStorage, startRun } from './helpers/game-page';

test.describe('Game Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('starting a game hides menu and shows HUD', async ({ page }) => {
    await startRun(page);

    // Menu overlay should be hidden
    await expect(page.locator('#menu-overlay')).toBeHidden();

    // HUD elements should appear
    await expect(page.locator('#hud-wave')).toBeVisible();
    await expect(page.locator('#hud-hp')).toBeVisible();
    await expect(page.locator('#hud-ammo')).toBeVisible();
    await expect(page.locator('#hud-currency')).toBeVisible();
  });

  test('ESC opens pause menu during game', async ({ page }) => {
    await startRun(page);
    await expect(page.locator('#menu-overlay')).toBeHidden();

    // Press ESC to pause
    await page.keyboard.press('Escape');

    // Pause menu should appear
    await expect(page.locator('#menu-overlay')).toBeVisible();
    await expect(page.locator('#btn-resume')).toBeVisible();
    await expect(page.locator('#btn-quit')).toBeVisible();
  });

  test('resume returns to game from pause', async ({ page }) => {
    await startRun(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#btn-resume')).toBeVisible();

    // Click Resume
    await page.locator('#btn-resume').click();

    // Menu should be hidden again, HUD visible
    await expect(page.locator('#menu-overlay')).toBeHidden();
    await expect(page.locator('#hud-wave')).toBeVisible();
  });

  test('quit returns to main menu from pause', async ({ page }) => {
    await startRun(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#btn-quit')).toBeVisible();

    // Click Quit
    await page.locator('#btn-quit').click();

    // Main menu should appear again
    await expect(page.locator('#btn-start')).toBeVisible();
    await expect(page.locator('h1')).toContainText('ZOMBIE-KILLER');
  });

  test('ESC toggles pause on and off', async ({ page }) => {
    await startRun(page);
    await expect(page.locator('#menu-overlay')).toBeHidden();

    // Pause
    await page.keyboard.press('Escape');
    await expect(page.locator('#btn-resume')).toBeVisible();

    // Unpause via ESC
    await page.keyboard.press('Escape');
    await expect(page.locator('#menu-overlay')).toBeHidden();
    await expect(page.locator('#hud-wave')).toBeVisible();
  });

  test('HUD displays wave 1 after starting', async ({ page }) => {
    await startRun(page);

    // Wave display should show wave 1 (prep or active)
    await expect(page.locator('#hud-wave')).toBeVisible();
    const waveText = await page.locator('#hud-wave').textContent();
    expect(waveText).toContain('1');
  });

  test('leaderboard opens and shows table or empty state', async ({ page }) => {
    await page.locator('#btn-leaderboard').click();

    // Leaderboard overlay should appear with title and close button
    await expect(page.locator('[data-testid="leaderboard-title"]')).toBeVisible();
    await expect(page.locator('[data-testid="leaderboard-close"]')).toBeVisible();

    // Should settle into either a table or an empty-state message (depending on DB).
    // Must be a retrying assertion — the overlay opens in a loading state while the
    // highscore fetch is still in flight, so sampling isVisible() once is a race.
    await expect(
      page.locator('[data-testid="leaderboard-table"], [data-testid="leaderboard-empty"]'),
    ).toBeVisible();

    // Close leaderboard
    await page.locator('[data-testid="leaderboard-close"]').click();
    await expect(page.locator('#btn-start')).toBeVisible();
  });

  test('HUD shows HP bar with initial health', async ({ page }) => {
    await startRun(page);

    await expect(page.locator('#hud-hp-bar')).toBeVisible();
    await expect(page.locator('#hud-hp-text')).toBeVisible();
    const hpText = await page.locator('#hud-hp-text').textContent();
    expect(hpText).toContain('100');
  });
});

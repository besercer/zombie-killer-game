import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Main Menu', () => {
  test.beforeEach(async ({ page }) => {
    // Clear localStorage so locale detection falls back to default
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    // Wait for PixiJS + menus to initialize
    await page.waitForSelector('#menu-overlay', { state: 'visible' });
  });

  test('renders the game title', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('ZOMBIE-KILLER');
  });

  test('shows all four menu buttons', async ({ page }) => {
    await expect(page.locator('#btn-start')).toBeVisible();
    await expect(page.locator('#btn-multiplayer')).toBeVisible();
    await expect(page.locator('#btn-leaderboard')).toBeVisible();
    await expect(page.locator('#btn-settings')).toBeVisible();
  });

  test('start button has focus by default', async ({ page }) => {
    await expect(page.locator('#btn-start')).toBeFocused();
  });

  test('canvas is rendered inside game-container', async ({ page }) => {
    await expect(page.locator('#game-container canvas')).toBeAttached();
  });

  test('HUD is hidden on main menu', async ({ page }) => {
    // HUD overlay should be hidden via display:none when on main menu
    await expect(page.locator('#ui-overlay')).toBeHidden();
  });
});

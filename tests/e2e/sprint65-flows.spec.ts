import { expect, test } from '@playwright/test';

import { gotoGame, resetStorage, startRun } from './helpers/game-page';

/**
 * Sprint 65 — E2E tests for critical user flows.
 * Landing page navigation, leaderboard, wave progression, boss encounter.
 */

test.describe('Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    // '/' is the LANDING page in both dev and prod; the game is at '/play'.
    await page.goto('/');
  });

  test('renders hero section with title', async ({ page }) => {
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('h1')).toContainText('ZOMBIE-KILLER');
  });

  test('has play button linking to /play', async ({ page }) => {
    const playLink = page.locator('a[href="/play"]').first();
    await expect(playLink).toBeVisible();
  });

  test('has feature tiles section', async ({ page }) => {
    await expect(page.locator('.landing-features')).toBeVisible();
    await expect(page.locator('.landing-tile').first()).toBeVisible();
  });

  test('legal links are present', async ({ page }) => {
    await expect(page.locator('a[href="/impressum"]')).toBeVisible();
    await expect(page.locator('a[href="/datenschutz"]')).toBeVisible();
  });

  test('navigating to /play loads the game', async ({ page }) => {
    // gotoGame also suppresses the first-play tutorial, which would otherwise
    // cover the main menu in a fresh browser context.
    await gotoGame(page);
    await expect(page.locator('h1')).toContainText('ZOMBIE-KILLER');
    await expect(page.locator('#btn-start')).toBeVisible();
  });
});

test.describe('Leaderboard Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-leaderboard', { state: 'visible' });
  });

  test('opens leaderboard overlay from main menu', async ({ page }) => {
    await page.locator('#btn-leaderboard').click();
    await expect(page.locator('#leaderboard-overlay')).toBeVisible();
  });

  test('leaderboard has table headers', async ({ page }) => {
    await page.locator('#btn-leaderboard').click();
    await expect(page.locator('#leaderboard-overlay')).toBeVisible();
    // Wait for the highscore fetch to settle — the overlay opens in a loading
    // state, so asserting on headers immediately is a race.
    await expect(
      page.locator('[data-testid="leaderboard-table"], [data-testid="leaderboard-empty"]'),
    ).toBeVisible();
    // With rows present there must be column headers; an empty DB legitimately
    // renders the empty state instead.
    if (await page.locator('[data-testid="leaderboard-table"]').isVisible()) {
      await expect(page.locator('#leaderboard-overlay th').first()).toBeVisible();
    }
  });

  test('leaderboard closes with ESC', async ({ page }) => {
    await page.locator('#btn-leaderboard').click();
    await expect(page.locator('#leaderboard-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#leaderboard-overlay')).toBeHidden();
  });

  test('leaderboard has sort buttons', async ({ page }) => {
    await page.locator('#btn-leaderboard').click();
    await expect(page.locator('#leaderboard-overlay')).toBeVisible();
    // Sort buttons for wave and kills
    const sortButtons = page.locator('#leaderboard-overlay button');
    await expect(sortButtons.first()).toBeVisible();
  });
});

test.describe('Wave Progression', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('starts game and shows wave 1', async ({ page }) => {
    await startRun(page);
    await expect(page.locator('#hud-wave')).toBeVisible();
    await expect(page.locator('#hud-wave')).toContainText('1');
  });

  test('HUD shows all essential elements during gameplay', async ({ page }) => {
    await startRun(page);
    // All HUD elements should be visible
    await expect(page.locator('#hud-wave')).toBeVisible();
    await expect(page.locator('#hud-hp')).toBeVisible();
    await expect(page.locator('#hud-weapon')).toBeVisible();
    await expect(page.locator('#hud-currency')).toBeVisible();
    await expect(page.locator('#hud-kills')).toBeVisible();
    await expect(page.locator('#hud-grenades')).toBeVisible();
  });

  test('pause menu opens with ESC during gameplay', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForTimeout(500); // Let game initialize
    await page.keyboard.press('Escape');
    // Pause menu should appear
    await expect(page.locator('#menu-overlay')).toBeVisible();
  });
});

test.describe('Boss Encounter (smoke)', () => {
  // Boss encounters happen at wave 5+ — not practical to play through
  // in E2E. This test verifies the boss HUD element exists and is hidden
  // by default, confirming the rendering pipeline is wired.

  test('boss HP bar element exists but is hidden at start', async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
    await page.locator('#btn-start').click();
    // Boss bar should exist in DOM but be hidden
    await expect(page.locator('#hud-boss-bar')).toBeAttached();
    await expect(page.locator('#hud-boss-bar')).toBeHidden();
  });
});

import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Character Select', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('character select opens before game starts', async ({ page }) => {
    await page.locator('#btn-start').click();

    // Character select overlay should appear
    await expect(page.locator('#character-select-overlay')).toBeVisible();
  });

  test('shows all 5 character class cards', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    const cards = page.locator('.char-card');
    await expect(cards).toHaveCount(5);

    // Each class should be present
    await expect(page.locator('[data-class="soldier"]')).toBeVisible();
    await expect(page.locator('[data-class="medic"]')).toBeVisible();
    await expect(page.locator('[data-class="scout"]')).toBeVisible();
    await expect(page.locator('[data-class="engineer"]')).toBeVisible();
    await expect(page.locator('[data-class="demolitions"]')).toBeVisible();
  });

  test('soldier is selected by default', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    const soldier = page.locator('[data-class="soldier"]');
    await expect(soldier).toHaveAttribute('data-selected', 'true');
  });

  test('clicking a card selects it', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    // Click medic
    await page.locator('[data-class="medic"]').click();

    await expect(page.locator('[data-class="medic"]')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('[data-class="soldier"]')).toHaveAttribute('data-selected', 'false');
  });

  test('start button launches game', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    await page.locator('#char-start').click();

    // Game should start — HUD visible, character select gone
    await expect(page.locator('#character-select-overlay')).toBeHidden();
    await expect(page.locator('#hud-wave')).toBeVisible();
  });

  test('back button returns to main menu', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    await page.locator('#char-back').click();

    // Should be back at main menu
    await expect(page.locator('#character-select-overlay')).toBeHidden();
    await expect(page.locator('#btn-start')).toBeVisible();
  });

  test('class cards show passives list', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    // Each card should have a passives list
    const passives = page.locator('.char-passives');
    const count = await passives.count();
    expect(count).toBeGreaterThanOrEqual(5);
  });

  test('selected class persists in localStorage', async ({ page }) => {
    await page.locator('#btn-start').click();
    await page.waitForSelector('#character-select-overlay', { state: 'visible' });

    // Select scout
    await page.locator('[data-class="scout"]').click();
    await page.locator('#char-start').click();

    // Check localStorage
    const savedClass = await page.evaluate(() => localStorage.getItem('zk-character-class'));
    expect(savedClass).toBe('scout');
  });
});

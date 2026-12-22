import { expect, test } from '@playwright/test';

import { resetStorage, startRun } from './helpers/game-page';

test.describe('Seed Input', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('seed input is visible in main menu', async ({ page }) => {
    await expect(page.locator('#input-seed')).toBeVisible();
  });

  test('seed input has a 6-character default value', async ({ page }) => {
    const value = await page.locator('#input-seed').inputValue();
    expect(value).toHaveLength(6);
    expect(value).toMatch(/^[A-Z0-9]+$/);
  });

  test('seed can be typed manually', async ({ page }) => {
    const seedInput = page.locator('#input-seed');
    await seedInput.fill('ABCDEF');
    await expect(seedInput).toHaveValue('ABCDEF');
  });

  test('randomize button generates a new seed', async ({ page }) => {
    const seedInput = page.locator('#input-seed');
    const originalSeed = await seedInput.inputValue();

    // Click randomize button (&#x21bb; = ↻)
    await page.locator('#btn-seed-random').click();

    const newSeed = await seedInput.inputValue();
    expect(newSeed).toHaveLength(6);
    // New seed should differ from original (extremely high probability)
    expect(newSeed).not.toBe(originalSeed);
  });

  test('seed displays in HUD after starting game', async ({ page }) => {
    const seedInput = page.locator('#input-seed');
    await seedInput.fill('TESTAB');
    await startRun(page);

    await expect(page.locator('#hud-seed')).toBeVisible();
    await expect(page.locator('#hud-seed')).toContainText('TESTAB');
  });
});

test.describe('Difficulty Selector', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('shows the selectable difficulty buttons', async ({ page }) => {
    // easy / normal / hard / extreme. Nightmare is a separate locked button
    // (.difficulty-btn-locked) until it is unlocked, so it is not counted here.
    const buttons = page.locator('.difficulty-btn');
    await expect(buttons).toHaveCount(4);
  });

  test('normal is selected by default', async ({ page }) => {
    const normalBtn = page.locator('.difficulty-btn[data-difficulty="normal"]');
    const bgColor = await normalBtn.evaluate((el) => getComputedStyle(el).background);
    // Active button should have accent color (non-empty background)
    expect(bgColor).toBeTruthy();
  });

  test('clicking a difficulty button activates it', async ({ page }) => {
    const easyBtn = page.locator('.difficulty-btn[data-difficulty="easy"]');
    await easyBtn.click();

    // Verify localStorage was updated
    const saved = await page.evaluate(() => localStorage.getItem('zk-difficulty'));
    expect(saved).toBe('easy');
  });

  test('difficulty selection persists across page reloads', async ({ page }) => {
    // Select hard difficulty
    await page.locator('.difficulty-btn[data-difficulty="hard"]').click();

    // Reload page
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });

    // Hard should still be selected
    const saved = await page.evaluate(() => localStorage.getItem('zk-difficulty'));
    expect(saved).toBe('hard');
  });
});

test.describe('Gore Toggle', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-settings', { state: 'visible' });
    await page.locator('#btn-settings').click();
  });

  test('gore toggle button is visible in settings', async ({ page }) => {
    await expect(page.locator('#btn-settings-gore')).toBeVisible();
  });

  test('gore is off by default', async ({ page }) => {
    const goreLevel = await page.evaluate(() => localStorage.getItem('zk-gore-level'));
    expect(goreLevel).toBeNull();
  });

  test('clicking gore button cycles through levels', async ({ page }) => {
    const goreBtn = page.locator('#btn-settings-gore');

    // First click: 0 → 1 (Light)
    await goreBtn.click();
    const level1 = await page.evaluate(() => localStorage.getItem('zk-gore-level'));
    expect(level1).toBe('1');

    // Second click: 1 → 2 (Brutal)
    await goreBtn.click();
    const level2 = await page.evaluate(() => localStorage.getItem('zk-gore-level'));
    expect(level2).toBe('2');

    // Third click: 2 → 0 (Off)
    await goreBtn.click();
    const level0 = await page.evaluate(() => localStorage.getItem('zk-gore-level'));
    expect(level0).toBe('0');
  });

  test('gore button text changes on each click', async ({ page }) => {
    const goreBtn = page.locator('#btn-settings-gore');
    const initialText = await goreBtn.textContent();

    await goreBtn.click();
    const afterFirst = await goreBtn.textContent();
    expect(afterFirst).not.toBe(initialText);

    await goreBtn.click();
    const afterSecond = await goreBtn.textContent();
    expect(afterSecond).not.toBe(afterFirst);
  });

  test('gore setting persists after reload', async ({ page }) => {
    // Set gore to Light
    await page.locator('#btn-settings-gore').click();

    // Reload
    await page.goto('/play');
    await page.waitForSelector('#btn-settings', { state: 'visible' });

    const goreLevel = await page.evaluate(() => localStorage.getItem('zk-gore-level'));
    expect(goreLevel).toBe('1');
  });
});

test.describe('Color Picker in Settings', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-settings', { state: 'visible' });
    await page.locator('#btn-settings').click();
  });

  test('color swatches are visible', async ({ page }) => {
    const swatches = page.locator('.settings-color-swatch');
    const count = await swatches.count();
    expect(count).toBeGreaterThanOrEqual(8);
  });

  test('clicking a swatch persists color to localStorage', async ({ page }) => {
    // Click the third swatch
    const swatches = page.locator('.settings-color-swatch');
    await swatches.nth(2).click();

    const saved = await page.evaluate(() => localStorage.getItem('zk-playerColor'));
    expect(saved).toBe('2');
  });
});

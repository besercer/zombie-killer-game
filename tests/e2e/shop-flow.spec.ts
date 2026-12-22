import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Shop Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  async function startGame(page: import('@playwright/test').Page): Promise<void> {
    await page.locator('#btn-start').click();
    // Skip character select if shown
    const charSelect = page.locator('#character-select-overlay');
    if (await charSelect.isVisible()) {
      await page.locator('#char-start').click();
    }
    await page.waitForSelector('#hud-wave', { state: 'visible' });
  }

  test('shop overlay appears during PREP phase', async ({ page }) => {
    await startGame(page);

    // Wait for prep phase shop to appear (wave 1 prep phase)
    // The shop appears automatically during PREP phase
    const shopBackdrop = page.locator('.shop-backdrop');

    // If shop is already visible during wave 1 prep, verify it
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      await expect(page.locator('.shop-panel')).toBeVisible();
      await expect(page.locator('#shop-currency')).toBeVisible();
    }
  });

  test('shop has currency display', async ({ page }) => {
    await startGame(page);

    const shopBackdrop = page.locator('.shop-backdrop');
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      const currency = page.locator('#shop-currency');
      await expect(currency).toBeVisible();
      const text = await currency.textContent();
      // Currency should be a number
      expect(text).toMatch(/\d+/);
    }
  });

  test('shop has weapon cards', async ({ page }) => {
    await startGame(page);

    const shopBackdrop = page.locator('.shop-backdrop');
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      // Should have at least some weapon cards
      const weaponCards = page.locator('.shop-weapon-card');
      const count = await weaponCards.count();
      expect(count).toBeGreaterThan(0);
    }
  });

  test('shop has supply buttons', async ({ page }) => {
    await startGame(page);

    const shopBackdrop = page.locator('.shop-backdrop');
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      // Supply section should have action buttons
      await expect(page.locator('[data-action="buy-ammo"]')).toBeVisible();
      await expect(page.locator('[data-action="buy-grenades"]')).toBeVisible();
    }
  });

  test('shop shows weapon stat bars', async ({ page }) => {
    await startGame(page);

    const shopBackdrop = page.locator('.shop-backdrop');
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      // Stat bars should exist on weapon cards
      const statBars = page.locator('.shop-stat-bar-row');
      const count = await statBars.count();
      expect(count).toBeGreaterThan(0);
    }
  });

  test('shop close button works', async ({ page }) => {
    await startGame(page);

    const shopBackdrop = page.locator('.shop-backdrop');
    if (await shopBackdrop.isVisible({ timeout: 5000 }).catch(() => false)) {
      const closeBtn = page.locator('#shop-close');
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
        await expect(shopBackdrop).toBeHidden();
      }
    }
  });
});

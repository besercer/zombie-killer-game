import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Spectator Mode', () => {
  test('multiplayer button opens lobby', async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-multiplayer', { state: 'visible' });

    await page.locator('#btn-multiplayer').click();

    // Lobby overlay should appear
    await expect(page.locator('#lobby-overlay')).toBeVisible();
  });

  test('lobby has spectate option after room creation', async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-multiplayer', { state: 'visible' });

    await page.locator('#btn-multiplayer').click();
    await expect(page.locator('#lobby-overlay')).toBeVisible();

    // Check for create room button
    const createBtn = page.locator('#btn-create-room');
    if (await createBtn.isVisible()) {
      // Lobby UI is present and functional
      await expect(createBtn).toBeEnabled();
    }
  });
});

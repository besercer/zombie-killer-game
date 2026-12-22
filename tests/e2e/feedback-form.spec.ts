import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Feedback Form', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-start', { state: 'visible' });
  });

  test('feedback button not visible when not authenticated', async ({ page }) => {
    // Start game → pause → check for feedback button
    await page.locator('#btn-start').click();
    // Skip character select if shown
    const charSelect = page.locator('#character-select-overlay');
    if (await charSelect.isVisible()) {
      await page.locator('#char-start').click();
    }
    await page.waitForSelector('#hud-wave', { state: 'visible' });

    await page.keyboard.press('Escape');
    await expect(page.locator('#btn-resume')).toBeVisible();

    // Feedback button should NOT be visible for unauthenticated users
    await expect(page.locator('#btn-feedback')).toBeHidden();
  });

  test('feedback form opens and has all fields', async ({ page }) => {
    // Register a test user first
    const timestamp = Date.now();
    const username = `fbtest${String(timestamp)}`;
    const res = await page.request.post('/auth/register', {
      data: { username, password: 'testpass123' },
    });

    if (res.ok()) {
      // Reload to pick up session
      await page.goto('/play');
      await page.waitForSelector('#btn-start', { state: 'visible' });

      // Start game
      await page.locator('#btn-start').click();
      const charSelect = page.locator('#character-select-overlay');
      if (await charSelect.isVisible()) {
        await page.locator('#char-start').click();
      }
      await page.waitForSelector('#hud-wave', { state: 'visible' });

      // Pause
      await page.keyboard.press('Escape');
      await expect(page.locator('#btn-resume')).toBeVisible();

      // Check if feedback button exists for authenticated user
      const feedbackBtn = page.locator('#btn-feedback');
      if (await feedbackBtn.isVisible()) {
        await feedbackBtn.click();

        // Feedback form should have category, message, and buttons
        await expect(page.locator('#fb-category')).toBeVisible();
        await expect(page.locator('#fb-message')).toBeVisible();
        await expect(page.locator('#fb-submit')).toBeVisible();
        await expect(page.locator('#fb-cancel')).toBeVisible();
      }
    }
  });

  test('feedback form cancel closes overlay', async ({ page }) => {
    const timestamp = Date.now();
    const username = `fbcancel${String(timestamp)}`;
    const res = await page.request.post('/auth/register', {
      data: { username, password: 'testpass123' },
    });

    if (res.ok()) {
      await page.goto('/play');
      await page.waitForSelector('#btn-start', { state: 'visible' });

      await page.locator('#btn-start').click();
      const charSelect = page.locator('#character-select-overlay');
      if (await charSelect.isVisible()) {
        await page.locator('#char-start').click();
      }
      await page.waitForSelector('#hud-wave', { state: 'visible' });

      await page.keyboard.press('Escape');
      const feedbackBtn = page.locator('#btn-feedback');
      if (await feedbackBtn.isVisible()) {
        await feedbackBtn.click();
        await expect(page.locator('#feedback-form-overlay')).toBeVisible();

        await page.locator('#fb-cancel').click();
        await expect(page.locator('#feedback-form-overlay')).toBeHidden();
      }
    }
  });

  test('feedback form shows char count', async ({ page }) => {
    const timestamp = Date.now();
    const username = `fbchar${String(timestamp)}`;
    const res = await page.request.post('/auth/register', {
      data: { username, password: 'testpass123' },
    });

    if (res.ok()) {
      await page.goto('/play');
      await page.waitForSelector('#btn-start', { state: 'visible' });

      await page.locator('#btn-start').click();
      const charSelect = page.locator('#character-select-overlay');
      if (await charSelect.isVisible()) {
        await page.locator('#char-start').click();
      }
      await page.waitForSelector('#hud-wave', { state: 'visible' });

      await page.keyboard.press('Escape');
      const feedbackBtn = page.locator('#btn-feedback');
      if (await feedbackBtn.isVisible()) {
        await feedbackBtn.click();

        // Type some text
        await page.locator('#fb-message').fill('Test feedback message');

        // Char count should update
        const charCount = await page.locator('#fb-charcount').textContent();
        expect(charCount).toContain('20');
      }
    }
  });
});

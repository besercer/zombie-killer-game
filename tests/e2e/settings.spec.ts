import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Settings Menu', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-settings', { state: 'visible' });
  });

  test('opens settings from main menu', async ({ page }) => {
    await page.locator('#btn-settings').click();

    // Settings controls should be visible. Audio is three volume sliders —
    // the single mute button was replaced when per-bus volume landed.
    await expect(page.locator('#btn-settings-lang')).toBeVisible();
    await expect(page.locator('#slider-master')).toBeVisible();
    await expect(page.locator('#slider-sfx')).toBeVisible();
    await expect(page.locator('#slider-music')).toBeVisible();
    await expect(page.locator('#btn-settings-vfx')).toBeVisible();
    await expect(page.locator('#btn-settings-controls')).toBeVisible();
    await expect(page.locator('#btn-settings-back')).toBeVisible();
  });

  test('back button returns to main menu', async ({ page }) => {
    await page.locator('#btn-settings').click();
    await expect(page.locator('#btn-settings-back')).toBeVisible();

    await page.locator('#btn-settings-back').click();

    // Main menu should be visible again
    await expect(page.locator('#btn-start')).toBeVisible();
    await expect(page.locator('h1')).toContainText('ZOMBIE-KILLER');
  });

  test('language toggle switches locale', async ({ page }) => {
    await page.locator('#btn-settings').click();

    // Read the initial language label
    const langBtn = page.locator('#btn-settings-lang');
    const initialText = await langBtn.textContent();

    // Click to toggle language
    await langBtn.click();

    // Button text should change after toggle
    const toggledText = await langBtn.textContent();
    expect(toggledText).not.toBe(initialText);
  });

  test('language persists after toggling back to main menu', async ({ page }) => {
    await page.locator('#btn-settings').click();

    // Read initial start button text
    const langBtn = page.locator('#btn-settings-lang');
    const initialLangText = await langBtn.textContent();

    // Toggle language
    await langBtn.click();
    const toggledLangText = await langBtn.textContent();
    expect(toggledLangText).not.toBe(initialLangText);

    // Go back to main menu
    await page.locator('#btn-settings-back').click();

    // Re-enter settings — language should still be the toggled one
    await page.locator('#btn-settings').click();
    await expect(page.locator('#btn-settings-lang')).toContainText(
      toggledLangText?.trim() ?? '',
    );
  });

  test('language switch immediately updates all visible menu text', async ({ page }) => {
    // Playwright Chromium defaults to English (navigator.language = en-US)
    await expect(page.locator('#btn-settings')).toContainText('Settings');
    await expect(page.locator('#btn-multiplayer')).toContainText('Multiplayer');
    await expect(page.locator('#btn-leaderboard')).toContainText('Leaderboard');

    // Switch to German
    await page.locator('#btn-settings').click();
    await page.locator('#btn-settings-lang').click();
    await page.locator('#btn-settings-back').click();

    // Main menu should now show German text
    await expect(page.locator('#btn-settings')).toContainText('Einstellungen');
    await expect(page.locator('#btn-multiplayer')).toContainText('Mehrspieler');
    await expect(page.locator('#btn-leaderboard')).toContainText('Bestenliste');
  });

  test('master volume slider persists its value', async ({ page }) => {
    await page.locator('#btn-settings').click();

    const master = page.locator('#slider-master');
    await expect(master).toBeVisible();

    // Playwright's fill() rejects <input type="range"> as not editable, so drive
    // the slider the way a user does and let the app's input handler run.
    // The slider is 0-100 (percent); the stored value is that / 100.
    await master.evaluate((el: HTMLInputElement) => {
      el.value = '25';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(master).toHaveValue('25');

    const stored = await page.evaluate(() => localStorage.getItem('zk-volume-master'));
    expect(stored).toBe('0.25');
  });

  test('VFX toggle updates button text', async ({ page }) => {
    await page.locator('#btn-settings').click();

    const vfxBtn = page.locator('#btn-settings-vfx');
    const initialText = await vfxBtn.textContent();

    await vfxBtn.click();

    const toggledText = await vfxBtn.textContent();
    expect(toggledText).not.toBe(initialText);
  });
});

test.describe('Controls Overlay', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#btn-settings', { state: 'visible' });
    // Navigate to Settings → Controls
    await page.locator('#btn-settings').click();
    await page.locator('#btn-settings-controls').click();
  });

  test('displays controls heading and keybindings table', async ({ page }) => {
    // Controls heading should be visible (German default: STEUERUNG)
    await expect(page.locator('h2')).toBeVisible();

    // Table with keybindings should exist
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(8);
  });

  test('shows WASD and ESC keybindings', async ({ page }) => {
    await expect(page.locator('table')).toContainText('WASD');
    await expect(page.locator('table')).toContainText('ESC');
    await expect(page.locator('table')).toContainText('Mouse');
  });

  test('back button returns to settings', async ({ page }) => {
    await page.locator('#btn-controls-back').click();

    // Should be back in settings
    await expect(page.locator('#btn-settings-lang')).toBeVisible();
    await expect(page.locator('#btn-settings-controls')).toBeVisible();
  });

  test('ESC from controls returns to settings', async ({ page }) => {
    await page.keyboard.press('Escape');

    // Should navigate back to settings (ESC from controls → settings)
    await expect(page.locator('#btn-settings-lang')).toBeVisible();
  });
});

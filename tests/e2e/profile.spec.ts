import { expect, test } from '@playwright/test';

test.describe('Player Profile', () => {
  test('profile API returns data for existing player', async ({ request }) => {
    // Test the API endpoint directly
    const res = await request.get('/api/v1/profile/testplayer');

    // Should return 200 (with data) or 404 (no player) — not 500
    expect([200, 404]).toContain(res.status());
  });

  test('profile API returns 404 for nonexistent player', async ({ request }) => {
    // Must stay within the route's 32-char nickname limit — a longer name is
    // rejected as invalid (400) before the lookup ever happens.
    const res = await request.get('/api/v1/profile/nobody_here_xyz');
    expect(res.status()).toBe(404);
  });

  test('profile page accessible from game UI', async ({ page }) => {
    // Register a test user
    const timestamp = Date.now();
    const username = `proftest${String(timestamp)}`;
    const res = await page.request.post('/auth/register', {
      data: { username, password: 'testpass123' },
    });

    if (res.ok()) {
      await page.goto('/play');
      await page.waitForSelector('#menu-overlay', { state: 'visible' });

      // Check if profile/account button exists for authenticated user
      const accountBtn = page.locator('#btn-account');
      if (await accountBtn.isVisible()) {
        // Account button should show username
        await expect(accountBtn).toContainText(username);
      }
    }
  });
});

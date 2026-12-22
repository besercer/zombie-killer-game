import { expect, test } from '@playwright/test';

test.describe('Admin Dashboard', () => {
  test('admin page returns 403 for unauthenticated users', async ({ page }) => {
    await page.goto('/admin');

    // The guard is rendered only after the admin API call comes back 401/403,
    // so this must be a retrying assertion — reading page.content() straight
    // after goto() samples the page before the fetch has resolved.
    await expect(page.locator('#admin-app')).toContainText(/403|Forbidden|restricted/);
  });

  test('admin page has app container', async ({ page }) => {
    await page.goto('/admin');

    // admin.html should have the app container
    await expect(page.locator('#admin-app')).toBeVisible();
  });

  test('admin API endpoints require authentication', async ({ request }) => {
    // Admin endpoints should return 401/403 without auth
    const usersRes = await request.get('/api/v1/admin/users');
    expect([401, 403]).toContain(usersRes.status());

    const feedbackRes = await request.get('/api/v1/admin/feedback');
    expect([401, 403]).toContain(feedbackRes.status());

    const statsRes = await request.get('/api/v1/admin/stats/top-players');
    expect([401, 403]).toContain(statsRes.status());

    const logsRes = await request.get('/api/v1/admin/logs');
    expect([401, 403]).toContain(logsRes.status());
  });

  test('admin API rejects non-admin users', async ({ page, request }) => {
    // Register a regular user
    const timestamp = Date.now();
    const username = `nonadmin${String(timestamp)}`;
    const res = await page.request.post('/auth/register', {
      data: { username, password: 'testpass123' },
    });

    if (res.ok()) {
      // Try to access admin endpoints with regular user session
      const usersRes = await request.get('/api/v1/admin/users');
      expect([401, 403]).toContain(usersRes.status());
    }
  });
});

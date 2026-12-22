import { expect, test } from '@playwright/test';

test.describe('Legal Pages', () => {
  test('impressum page loads and has content', async ({ page }) => {
    await page.goto('/impressum');
    await expect(page.locator('.legal-page')).toBeVisible();
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.legal-content')).toBeVisible();
  });

  test('datenschutz page loads and has content', async ({ page }) => {
    await page.goto('/datenschutz');
    await expect(page.locator('.legal-page')).toBeVisible();
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.legal-content')).toBeVisible();
  });

  test('impressum has back link to home', async ({ page }) => {
    await page.goto('/impressum');
    const backLink = page.locator('.legal-back');
    await expect(backLink).toBeVisible();
  });

  test('datenschutz has back link to home', async ({ page }) => {
    await page.goto('/datenschutz');
    const backLink = page.locator('.legal-back');
    await expect(backLink).toBeVisible();
  });

  test('impressum links to datenschutz', async ({ page }) => {
    await page.goto('/impressum');
    const link = page.locator('a[href="/datenschutz"]');
    await expect(link).toBeVisible();
  });

  test('datenschutz links to impressum', async ({ page }) => {
    await page.goto('/datenschutz');
    const link = page.locator('a[href="/impressum"]');
    await expect(link).toBeVisible();
  });

  test('landing page footer links to legal pages', async ({ page }) => {
    // '/' is the LANDING page in both dev and prod; the game is at '/play'.
    await page.goto('/');
    // Landing page should have footer links to legal pages
    await expect(page.locator('a[href="/impressum"]').first()).toBeVisible();
    await expect(page.locator('a[href="/datenschutz"]').first()).toBeVisible();
  });
});

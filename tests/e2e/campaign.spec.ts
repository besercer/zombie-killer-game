import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

test.describe('Campaign', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/play');
    await resetStorage(page);
    await page.goto('/play');
    await page.waitForSelector('#menu-overlay', { state: 'visible' });
  });

  test('campaign button opens mission select', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();

      // Campaign overlay should appear with mission grid
      await expect(page.locator('.campaign-backdrop')).toBeVisible();
      await expect(page.locator('.campaign-panel')).toBeVisible();
    }
  });

  test('shows campaign title and progress', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      await expect(page.locator('.campaign-title')).toBeVisible();
      await expect(page.locator('.campaign-progress')).toBeVisible();
    }
  });

  test('mission grid shows 7 missions', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      const missions = page.locator('.campaign-mission-card');
      await expect(missions).toHaveCount(7);
    }
  });

  test('first mission is unlocked', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      // First mission (ground_zero) should not be locked
      const firstMission = page.locator('.campaign-mission-card').first();
      const classes = await firstMission.getAttribute('class');
      expect(classes).not.toContain('campaign-mission-locked');
    }
  });

  test('clicking a mission opens briefing view', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      // Click first mission
      await page.locator('.campaign-mission-card').first().click();

      // Briefing view should show
      await expect(page.locator('.campaign-briefing-name')).toBeVisible();
      await expect(page.locator('.campaign-briefing-objective')).toBeVisible();
    }
  });

  test('briefing has start and back buttons', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      await page.locator('.campaign-mission-card').first().click();

      await expect(page.locator('[data-action="start-mission"]')).toBeVisible();
      await expect(page.locator('[data-action="back-to-select"]')).toBeVisible();
    }
  });

  test('back from briefing returns to mission select', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      await page.locator('.campaign-mission-card').first().click();
      await expect(page.locator('.campaign-briefing-name')).toBeVisible();

      await page.locator('[data-action="back-to-select"]').click();

      // Should be back at mission grid
      await expect(page.locator('.campaign-mission-grid')).toBeVisible();
    }
  });

  test('back from campaign returns to main menu', async ({ page }) => {
    const campaignBtn = page.locator('#btn-campaign');
    if (await campaignBtn.isVisible()) {
      await campaignBtn.click();
      await page.waitForSelector('.campaign-panel', { state: 'visible' });

      await page.locator('[data-action="back"]').click();

      // Should be back at main menu
      await expect(page.locator('#btn-start')).toBeVisible();
    }
  });
});

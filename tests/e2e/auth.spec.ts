import { expect, test } from '@playwright/test';

import { resetStorage } from './helpers/game-page';

/**
 * E2E tests for the authentication flow.
 *
 * These tests require the game server to be running (port 3001)
 * because they interact with the auth API.
 *
 * Tests run serially to avoid resource contention (each loads PixiJS)
 * and to stay within the API rate limit (5 registrations/min).
 */

/** Game server URL for direct API calls (bypasses Vite proxy). */
const API_BASE = 'http://localhost:3001';

/** Counter to ensure unique usernames even within the same millisecond. */
let userCounter = 0;

/** Generate a unique username to avoid conflicts between test runs. */
function uniqueUser(): string {
  return `e2e${Date.now().toString(36)}${String(userCounter++)}`;
}

/** Register a new user via the API. Throws on non-2xx response. */
async function registerViaApi(username: string, password: string): Promise<void> {
  const resp = await fetch(`${API_BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`registerViaApi failed: ${String(resp.status)} ${body}`);
  }
}

test.describe('Auth Flow', () => {
  // Run serially — each test loads PixiJS which is resource-heavy,
  // and we need to stay within the register rate limit (5/min).
  test.describe.configure({ mode: 'serial' });

  // Shared user registered once in beforeAll, reused by login-related tests.
  // This minimises registration API calls to stay within rate limit.
  const sharedPassword = 'TestPass1234';
  let sharedUser = '';

  test.beforeAll(async () => {
    sharedUser = uniqueUser();
    await registerViaApi(sharedUser, sharedPassword);
  });

  test.beforeEach(async ({ page }) => {
    // Clear cookies for clean auth state
    await page.context().clearCookies();
    // Navigate to game page and reset localStorage (also suppresses the
    // first-play tutorial, which would cover the main menu).
    await page.goto('/play');
    await resetStorage(page);
    // Reload to apply cleared state
    await page.reload();
    await page.waitForSelector('#menu-overlay', { state: 'visible', timeout: 15000 });
  });

  test('main menu shows login button for unauthenticated users', async ({ page }) => {
    await expect(page.locator('#btn-auth')).toBeVisible();
  });

  test('clicking login button opens auth overlay', async ({ page }) => {
    await page.locator('#btn-auth').click();
    await expect(page.locator('#auth-overlay')).toBeVisible();
    await expect(page.locator('#auth-username')).toBeVisible();
    await expect(page.locator('#auth-password')).toBeVisible();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
  });

  test('ESC closes auth overlay', async ({ page }) => {
    await page.locator('#btn-auth').click();
    await expect(page.locator('#auth-overlay')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#auth-overlay')).toBeHidden();
  });

  test('switch between login and register views', async ({ page }) => {
    await page.locator('#btn-auth').click();

    // Should be on login view by default — no confirm password field
    await expect(page.locator('#auth-confirm')).toBeHidden();

    // Switch to register
    await page.locator('#btn-auth-switch').click();
    await expect(page.locator('#auth-confirm')).toBeVisible();

    // Switch back to login
    await page.locator('#btn-auth-switch').click();
    await expect(page.locator('#auth-confirm')).toBeHidden();
  });

  test('register a new account successfully', async ({ page }) => {
    const username = uniqueUser();

    await page.locator('#btn-auth').click();
    await page.locator('#btn-auth-switch').click();

    await page.locator('#auth-username').fill(username);
    await page.locator('#auth-password').fill(sharedPassword);
    await page.locator('#auth-confirm').fill(sharedPassword);
    await page.locator('#btn-auth-submit').click();

    // Auth overlay should close, menu should show account name
    await expect(page.locator('#auth-overlay')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('#btn-my-profile')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#btn-auth')).toHaveCount(0);
  });

  test('login with valid credentials', async ({ page }) => {
    // Uses sharedUser registered in beforeAll (no extra API call)
    await page.locator('#btn-auth').click();
    await page.locator('#auth-username').fill(sharedUser);
    await page.locator('#auth-password').fill(sharedPassword);
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#auth-overlay')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('#btn-my-profile')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#btn-auth')).toHaveCount(0);
  });

  test('login with wrong password shows error', async ({ page }) => {
    // Uses sharedUser registered in beforeAll
    await page.locator('#btn-auth').click();
    await page.locator('#auth-username').fill(sharedUser);
    await page.locator('#auth-password').fill('WrongPassword1');
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#auth-overlay')).toBeVisible();
    await expect(page.locator('#auth-overlay')).toContainText(/invalid|ungültig|credentials/i, { timeout: 5000 });
  });

  test('register with duplicate username shows error', async ({ page }) => {
    // Try to register with sharedUser's username (already taken)
    await page.locator('#btn-auth').click();
    await page.locator('#btn-auth-switch').click();
    await page.locator('#auth-username').fill(sharedUser);
    await page.locator('#auth-password').fill(sharedPassword);
    await page.locator('#auth-confirm').fill(sharedPassword);
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#auth-overlay')).toBeVisible();
    await expect(page.locator('#auth-overlay')).toContainText(/taken|vergeben|already/i, { timeout: 5000 });
  });

  test('session persists after page reload', async ({ page }) => {
    // Login with sharedUser via UI
    await page.locator('#btn-auth').click();
    await page.locator('#auth-username').fill(sharedUser);
    await page.locator('#auth-password').fill(sharedPassword);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#auth-overlay')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('#btn-my-profile')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#btn-auth')).toHaveCount(0);

    // Reload page
    await page.reload();
    await page.waitForSelector('#menu-overlay', { state: 'visible', timeout: 15000 });

    // Should still show account name (session cookie persisted)
    await expect(page.locator('#btn-my-profile')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#btn-auth')).toHaveCount(0);
  });

  test('client-side validation prevents short username on register', async ({ page }) => {
    await page.locator('#btn-auth').click();
    await page.locator('#btn-auth-switch').click();

    await page.locator('#auth-username').fill('ab'); // Too short (min 3)
    await page.locator('#auth-password').fill('TestPass1234');
    await page.locator('#auth-confirm').fill('TestPass1234');
    await page.locator('#btn-auth-submit').click();

    // Should show validation error, overlay stays open
    await expect(page.locator('#auth-overlay')).toBeVisible();
  });

  test('client-side validation prevents password mismatch', async ({ page }) => {
    await page.locator('#btn-auth').click();
    await page.locator('#btn-auth-switch').click();

    await page.locator('#auth-username').fill(uniqueUser());
    await page.locator('#auth-password').fill('TestPass1234');
    await page.locator('#auth-confirm').fill('DifferentPass1');
    await page.locator('#btn-auth-submit').click();

    // Should show validation error, overlay stays open
    await expect(page.locator('#auth-overlay')).toBeVisible();
  });
});

test.describe('Landing Page Auth', () => {
  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies();
  });

  test('landing page shows play, register, and login buttons for guests', async ({ page }) => {
    // In Vite dev, landing page is at /landing.html (not /)
    await page.goto('/landing.html');
    await expect(page.locator('[data-testid="cta-play"]')).toBeVisible();
    await expect(page.locator('[data-testid="cta-register"]')).toBeVisible();
    await expect(page.locator('[data-testid="cta-login"]')).toBeVisible();
  });

  test('query param ?auth=register opens register overlay on game page', async ({ page }) => {
    await page.goto('/play?auth=register');
    await page.waitForSelector('#auth-overlay', { state: 'visible', timeout: 15000 });

    // Should be on register view (confirm field visible)
    await expect(page.locator('#auth-confirm')).toBeVisible();
  });

  test('query param ?auth=login opens login overlay on game page', async ({ page }) => {
    await page.goto('/play?auth=login');
    await page.waitForSelector('#auth-overlay', { state: 'visible', timeout: 15000 });

    // Should be on login view (no confirm field)
    await expect(page.locator('#auth-confirm')).toBeHidden();
  });
});

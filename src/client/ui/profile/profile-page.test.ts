// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfilePage } from './profile-page';

// Mock i18n
vi.mock('../../i18n/translator', () => ({
  t: (key: string) => key,
}));

// Mock escapeHtml
vi.mock('../escape-html', () => ({
  escapeHtml: (s: string) => s,
}));

describe('ProfilePage', () => {
  let container: HTMLElement;
  let onClose: ReturnType<typeof vi.fn>;
  let page: ProfilePage;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    onClose = vi.fn();
    page = new ProfilePage(container, onClose);
  });

  afterEach(() => {
    page.hide();
    container.remove();
  });

  it('is hidden by default (display: none)', () => {
    expect(container.style.display).toBe('none');
  });

  it('shows loading state on show()', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise(() => { /* pending */ }),
    );

    void page.show('TestPlayer');

    expect(container.style.display).toBe('');
    expect(container.innerHTML).toContain('profile');
  });

  it('shows profile data on successful fetch', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        data: {
          nickname: 'TestPlayer',
          memberSince: '2026-01-01',
          totalGames: 10,
          totalKills: 500,
          totalBossKills: 3,
          bestWave: 15,
          bestKills: 80,
          totalPlaytimeSeconds: 3600,
          avgAccuracy: 45.2,
          favoriteClass: 'soldier',
          recentGames: [],
        },
      }),
    } as Response);

    await page.show('TestPlayer');

    expect(container.innerHTML).toContain('TestPlayer');
  });

  it('shows error state on fetch failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network'));

    await page.show('TestPlayer');

    expect(container.innerHTML).toContain('profile');
  });

  it('hides and clears on hide()', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { nickname: 'X', memberSince: null, totalGames: 0, totalKills: 0, totalBossKills: 0, bestWave: 0, bestKills: 0, totalPlaytimeSeconds: 0, avgAccuracy: 0, favoriteClass: '', recentGames: [] } }),
    } as Response);

    await page.show('X');
    page.hide();

    expect(container.style.display).toBe('none');
    expect(container.innerHTML).toBe('');
  });

  it('calls onClose when hide is triggered via close', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { nickname: 'X', memberSince: null, totalGames: 0, totalKills: 0, totalBossKills: 0, bestWave: 0, bestKills: 0, totalPlaytimeSeconds: 0, avgAccuracy: 0, favoriteClass: '', recentGames: [] } }),
    } as Response);

    await page.show('X');
    // Simulate ESC key
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    document.dispatchEvent(event);

    expect(onClose).toHaveBeenCalled();
  });
});

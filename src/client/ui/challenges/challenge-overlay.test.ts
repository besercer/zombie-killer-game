// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChallengeOverlay } from './challenge-overlay';

// Mock i18n
vi.mock('../../i18n/translator', () => ({
  t: (key: string) => key,
}));

// Mock escapeHtml — pass-through
vi.mock('../escape-html', () => ({
  escapeHtml: (s: string) => s,
}));

describe('ChallengeOverlay', () => {
  let container: HTMLElement;
  let onClose: ReturnType<typeof vi.fn>;
  let overlay: ChallengeOverlay;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    onClose = vi.fn();
    overlay = new ChallengeOverlay(container, { onClose }, 'http://test');
  });

  afterEach(() => {
    overlay.hide();
    container.remove();
  });

  it('is hidden by default', () => {
    expect(overlay.isVisible).toBe(false);
  });

  it('shows loading state on show()', () => {
    // Mock fetch to never resolve immediately
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise(() => { /* never resolves */ }),
    );

    // Don't await — just trigger
    void overlay.show();

    expect(overlay.isVisible).toBe(true);
    expect(container.querySelector('[data-testid="challenge-loading"]')).toBeTruthy();
  });

  it('shows error state on fetch failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network'));

    await overlay.show();

    expect(container.querySelector('[data-testid="challenge-error"]')).toBeTruthy();
  });

  it('shows challenge cards on successful fetch', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        data: [
          {
            id: 'c1', difficulty: 'easy', conditionType: 'kills',
            conditionValue: 10, currencyReward: 50, i18nKey: 'test.challenge',
            progress: 3, completed: false, streakDays: 0,
          },
        ],
        meta: { date: '2026-01-01', total: 1 },
      }),
    } as Response);

    await overlay.show();

    expect(container.querySelectorAll('[data-testid="challenge-card"]').length).toBe(1);
  });

  it('hides and clears content on hide()', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [], meta: { date: '2026-01-01', total: 0 } }),
    } as Response);

    await overlay.show();
    overlay.hide();

    expect(overlay.isVisible).toBe(false);
    expect(container.innerHTML).toBe('');
  });
});

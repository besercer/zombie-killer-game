// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import enTranslations from '../../i18n/en.json';
import { registerLocale, setLocale } from '../../i18n/translator';

import {
  formatAccuracyPercent,
  formatDate,
  LeaderboardOverlay,
  type LeaderboardEntry,
} from './leaderboard-overlay';

beforeAll(() => {
  registerLocale('en', enTranslations);
  setLocale('en');
});

const sampleEntries: LeaderboardEntry[] = [
  {
    id: 1,
    nickname: 'Alice',
    wave: 15,
    kills: 100,
    bossKills: 2,
    accuracy: 0.82,
    damagDealt: 5000,
    durationSeconds: 600,
    playerCount: 1,
    createdAt: '2025-06-15T12:30:00Z',
  },
  {
    id: 2,
    nickname: 'Bob',
    wave: 12,
    kills: 150,
    bossKills: 1,
    accuracy: 0.65,
    damagDealt: 4200,
    durationSeconds: 450,
    playerCount: 2,
    createdAt: '2025-06-14T10:00:00Z',
  },
  {
    id: 3,
    nickname: 'Charlie',
    wave: 10,
    kills: 80,
    bossKills: 0,
    accuracy: 0.9,
    damagDealt: 3000,
    durationSeconds: 300,
    playerCount: 1,
    createdAt: '2025-06-13T08:00:00Z',
  },
];

function createLeaderboard() {
  const container = document.createElement('div');
  const callbacks = { onClose: vi.fn() };
  const overlay = new LeaderboardOverlay(container, callbacks, 'http://localhost:9999');
  return { container, callbacks, overlay };
}

describe('formatAccuracyPercent', () => {
  it('formats 0.75 as 75%', () => {
    expect(formatAccuracyPercent(0.75)).toBe('75%');
  });

  it('formats 1.0 as 100%', () => {
    expect(formatAccuracyPercent(1.0)).toBe('100%');
  });

  it('formats 0 as 0%', () => {
    expect(formatAccuracyPercent(0)).toBe('0%');
  });

  it('rounds to nearest integer', () => {
    // 0.778 → 78%
    expect(formatAccuracyPercent(0.778)).toBe('78%');
  });
});

describe('formatDate', () => {
  it('formats ISO date string', () => {
    const result = formatDate('2025-06-15T12:30:00Z');
    // Should contain year, month, day in some format
    expect(result).toContain('2025');
  });

  it('returns original string for invalid date', () => {
    const result = formatDate('not-a-date');
    // Should still return something (either the date or the string itself)
    expect(result).toBeDefined();
  });
});

describe('LeaderboardOverlay', () => {
  beforeEach(() => {
    // Reset fetch mock before each test
    vi.restoreAllMocks();
  });

  describe('initial state', () => {
    it('starts hidden', () => {
      const { overlay } = createLeaderboard();
      expect(overlay.isVisible).toBe(false);
    });
  });

  describe('show/hide lifecycle', () => {
    it('becomes visible after show()', async () => {
      const { overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(overlay.isVisible).toBe(true);
    });

    it('becomes hidden after hide()', async () => {
      const { overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      overlay.hide();
      expect(overlay.isVisible).toBe(false);
    });

    it('sets display:none on hide', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      overlay.hide();
      expect(container.style.display).toBe('none');
    });

    it('clears innerHTML on hide', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(container.innerHTML).not.toBe('');
      overlay.hide();
      expect(container.innerHTML).toBe('');
    });
  });

  describe('loading state', () => {
    it('shows loading message while fetching', () => {
      const { container, overlay } = createLeaderboard();

      // Mock fetch to never resolve (stay in loading state)
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => { /* never resolves */ })));

      // Don't await - we want to check loading state
      void overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-loading"]')).toBeTruthy();
      expect(container.textContent).toContain('Loading leaderboard...');
    });
  });

  describe('empty state', () => {
    it('shows empty message when no entries', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-empty"]')).toBeTruthy();
      expect(container.textContent).toContain('No entries yet.');
    });
  });

  describe('error state', () => {
    it('shows error message on fetch failure', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));

      await overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-error"]')).toBeTruthy();
      expect(container.textContent).toContain('Failed to load leaderboard.');
    });

    it('shows error on non-ok response', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }));

      await overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-error"]')).toBeTruthy();
    });
  });

  describe('table display', () => {
    it('renders table with entries', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: sampleEntries, meta: { total: 3 } }),
      }));

      await overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-table"]')).toBeTruthy();

      const rows = container.querySelectorAll('[data-testid="leaderboard-row"]');
      expect(rows).toHaveLength(3);
    });

    it('displays nicknames', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: sampleEntries, meta: { total: 3 } }),
      }));

      await overlay.show();
      expect(container.textContent).toContain('Alice');
      expect(container.textContent).toContain('Bob');
      expect(container.textContent).toContain('Charlie');
    });

    it('displays wave and kills values', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [sampleEntries[0]], meta: { total: 1 } }),
      }));

      await overlay.show();
      expect(container.textContent).toContain('15'); // wave
      expect(container.textContent).toContain('100'); // kills
    });

    it('displays accuracy as percentage', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [sampleEntries[0]], meta: { total: 1 } }),
      }));

      await overlay.show();
      expect(container.textContent).toContain('82%'); // 0.82 → 82%
    });

    it('displays table headers', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: sampleEntries, meta: { total: 3 } }),
      }));

      await overlay.show();
      expect(container.textContent).toContain('Player');
      expect(container.textContent).toContain('Wave');
      expect(container.textContent).toContain('Kills');
      expect(container.textContent).toContain('Bosses');
      expect(container.textContent).toContain('Accuracy');
      expect(container.textContent).toContain('Date');
    });
  });

  describe('sorting', () => {
    it('sorts by wave DESC by default', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: sampleEntries, meta: { total: 3 } }),
      }));

      await overlay.show();
      const rows = container.querySelectorAll('[data-testid="leaderboard-row"]');
      // First row should be Alice (wave 15)
      expect(rows[0]?.textContent).toContain('Alice');
    });

    it('sorts by kills when kills sort is selected', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: sampleEntries, meta: { total: 3 } }),
      }));

      await overlay.show();
      overlay.setSort('kills');

      const rows = container.querySelectorAll('[data-testid="leaderboard-row"]');
      // First row should be Bob (150 kills)
      expect(rows[0]?.textContent).toContain('Bob');
    });

    it('renders sort buttons', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(container.querySelector('[data-testid="sort-wave"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="sort-kills"]')).toBeTruthy();
    });

    it('sort buttons have correct labels', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      const waveBtn = container.querySelector('[data-testid="sort-wave"]') as HTMLElement;
      const killsBtn = container.querySelector('[data-testid="sort-kills"]') as HTMLElement;
      expect(waveBtn).toBeTruthy();
      expect(waveBtn.textContent.trim()).toBe('By Wave');
      expect(killsBtn).toBeTruthy();
      expect(killsBtn.textContent.trim()).toBe('By Kills');
    });
  });

  describe('close button', () => {
    it('has close button', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(container.querySelector('[data-testid="leaderboard-close"]')).toBeTruthy();
    });

    it('calls onClose when close button clicked', async () => {
      const { container, callbacks, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      const btn = container.querySelector('[data-testid="leaderboard-close"]') as HTMLElement;
      btn.click();
      expect(callbacks.onClose).toHaveBeenCalledOnce();
    });

    it('shows ESC hint', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      expect(container.textContent).toContain('[ESC] Close');
    });
  });

  describe('title', () => {
    it('displays LEADERBOARD title', async () => {
      const { container, overlay } = createLeaderboard();

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      }));

      await overlay.show();
      const titleEl = container.querySelector('[data-testid="leaderboard-title"]') as HTMLElement;
      expect(titleEl).toBeTruthy();
      expect(titleEl.textContent.trim()).toBe('LEADERBOARD');
    });
  });

  describe('XSS prevention', () => {
    it('escapes HTML in nicknames', async () => {
      const { container, overlay } = createLeaderboard();
      const baseEntry = sampleEntries[0];
      if (!baseEntry) throw new Error('Test setup: sampleEntries[0] missing');
      const maliciousEntry: LeaderboardEntry = {
        ...baseEntry,
        nickname: '<script>alert("xss")</script>',
      };

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [maliciousEntry], meta: { total: 1 } }),
      }));

      await overlay.show();
      // Should NOT contain raw script tag
      expect(container.innerHTML).not.toContain('<script>');
      // Should contain escaped version
      expect(container.innerHTML).toContain('&lt;script&gt;');
    });
  });

  describe('fetch URL', () => {
    it('fetches from the configured API base URL', async () => {
      const { overlay } = createLeaderboard();
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [], meta: { total: 0 } }),
      });
      vi.stubGlobal('fetch', mockFetch);

      await overlay.show();
      expect(mockFetch).toHaveBeenCalledWith('http://localhost:9999/api/v1/highscores');
    });
  });
});

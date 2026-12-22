// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import type { MenuViewState } from './menu-views';
import { renderGameOver, renderMainMenu, renderPauseMenu, renderSettings } from './menu-views';

// ── Mocks ──
vi.mock('../../i18n/translator', () => ({
  t: (key: string) => key,
  getLocale: () => 'de',
}));

vi.mock('../escape-html', () => ({
  escapeHtml: (s: string) => s,
}));

vi.mock('../logo', () => ({
  logoSvg: () => '<svg id="logo"></svg>',
}));

vi.mock('@shared/config/difficulty', () => ({
  getSavedDifficulty: () => 'normal',
  isNightmareUnlocked: () => false,
}));

vi.mock('@shared/game/components/player-colors', () => ({
  PLAYER_COLORS_CSS: ['#ff0000', '#00ff00', '#0000ff'],
}));

vi.mock('@shared/map/mulberry32', () => ({
  generateSeedCode: () => 'ABCDEF',
}));

vi.mock('@shared/network/protocol', () => ({
  NICKNAME_MIN_LENGTH: 3,
  NICKNAME_MAX_LENGTH: 16,
}));

vi.mock('../../setup/create-effects', () => ({
  getSavedGoreLevel: () => 0,
}));

vi.mock('./menu-types', () => ({
  CLASS_ICONS: { soldier: '⊕', medic: '✚' },
  formatAccuracy: (v: number) => `${String(v)}%`,
  formatDuration: (v: number) => `${String(v)}s`,
  getColorblindLabelKey: () => 'colorblind.none',
  getSavedColorblindMode: () => 'none',
  renderKillGraph: () => '<div class="kill-graph"></div>',
}));

const DEFAULT_STATE: MenuViewState = {
  authUser: null,
  hasMultiplayer: true,
  hasCampaign: true,
  hasLeaderboard: true,
  hasAchievements: true,
  hasChallenges: true,
  hasAuth: true,
  hasProfile: true,
  hasSaveScore: true,
};

describe('menu-views', () => {
  describe('renderMainMenu', () => {
    it('renders start button', () => {
      const html = renderMainMenu(DEFAULT_STATE);
      expect(html).toContain('btn-start');
    });

    it('renders seed input', () => {
      const html = renderMainMenu(DEFAULT_STATE);
      expect(html).toContain('ABCDEF');
    });

    it('renders difficulty buttons', () => {
      const html = renderMainMenu(DEFAULT_STATE);
      expect(html).toContain('data-difficulty="easy"');
      expect(html).toContain('data-difficulty="normal"');
      expect(html).toContain('data-difficulty="hard"');
    });

    it('renders multiplayer button when enabled', () => {
      const html = renderMainMenu(DEFAULT_STATE);
      expect(html).toContain('btn-multiplayer');
    });
  });

  describe('renderPauseMenu', () => {
    it('renders resume button', () => {
      const html = renderPauseMenu(null);
      expect(html).toContain('btn-resume');
    });

    it('renders volume slider', () => {
      const html = renderPauseMenu(null);
      expect(html).toContain('pause-slider-master');
    });
  });

  describe('renderGameOver', () => {
    it('renders game over stats', () => {
      const html = renderGameOver(
        { wave: 5, kills: 42, shotsFired: 100, shotsHit: 55, damageDealt: 1200, killsPerWave: [8, 10, 12, 6, 6] },
        { isMultiplayer: false, hasSaveScore: true, hasReturnToLobby: false, hasRetryCampaign: false, hasCampaignSelect: false },
      );
      expect(html).toContain('42'); // kills
      expect(html).toContain('kill-graph');
    });

    it('renders play-again button when no stats provided', () => {
      const html = renderGameOver(undefined, { isMultiplayer: false, hasSaveScore: false, hasReturnToLobby: false, hasRetryCampaign: false, hasCampaignSelect: false });
      expect(html).toContain('btn-play-again');
    });
  });

  describe('renderSettings', () => {
    it('renders settings overlay', () => {
      const html = renderSettings(null);
      expect(html).toContain('settings');
    });

    it('renders admin link for admin users', () => {
      const html = renderSettings({ username: 'admin', role: 'admin' });
      expect(html).toContain('admin');
    });
  });
});

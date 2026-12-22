// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import deTranslations from '../../i18n/de.json';
import enTranslations from '../../i18n/en.json';
import { getLocale, registerLocale, resetI18n, setLocale } from '../../i18n/translator';

import { formatAccuracy, MenuManager } from './menu-manager';

beforeAll(() => {
  registerLocale('en', enTranslations);
  registerLocale('de', deTranslations);
  setLocale('en');
});

describe('formatAccuracy', () => {
  it('returns N/A when no shots fired', () => {
    expect(formatAccuracy(0, 0)).toBe('N/A');
  });

  it('returns N/A for negative shotsFired', () => {
    expect(formatAccuracy(-1, 0)).toBe('N/A');
  });

  it('calculates 100% accuracy', () => {
    expect(formatAccuracy(10, 10)).toBe('100%');
  });

  it('calculates 50% accuracy', () => {
    expect(formatAccuracy(20, 10)).toBe('50%');
  });

  it('calculates 0% accuracy', () => {
    expect(formatAccuracy(10, 0)).toBe('0%');
  });

  it('rounds to nearest integer', () => {
    // 7/9 = 77.78% → 78%
    expect(formatAccuracy(9, 7)).toBe('78%');
  });

  it('handles single shot hit', () => {
    expect(formatAccuracy(1, 1)).toBe('100%');
  });

  it('handles large numbers', () => {
    expect(formatAccuracy(1000, 333)).toBe('33%');
  });
});

describe('MenuManager', () => {
  function createManager() {
    const container = document.createElement('div');
    const gameCallbacks = {
      onStart: vi.fn(),
      onResume: vi.fn(),
      onQuit: vi.fn(),
    };
    const callbacks = { game: gameCallbacks };
    const manager = new MenuManager(container, callbacks);
    return { container, callbacks: gameCallbacks, manager };
  }

  describe('Game Over screen', () => {
    it('displays wave and kill stats', () => {
      const { container, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 5, kills: 42,
        shotsFired: 100, shotsHit: 60, damageDealt: 1500,
      });

      expect(container.textContent).toContain('5');
      expect(container.textContent).toContain('42');
    });

    it('displays accuracy percentage', () => {
      const { container, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 3, kills: 10,
        shotsFired: 50, shotsHit: 25, damageDealt: 500,
      });

      expect(container.textContent).toContain('50%');
    });

    it('displays damage dealt', () => {
      const { container, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 1, kills: 5,
        shotsFired: 20, shotsHit: 15, damageDealt: 750,
      });

      expect(container.textContent).toContain('750');
    });

    it('shows N/A accuracy when no shots fired', () => {
      const { container, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 1, kills: 0,
        shotsFired: 0, shotsHit: 0, damageDealt: 0,
      });

      expect(container.textContent).toContain('N/A');
    });

    it('handles missing stats gracefully', () => {
      const { container, manager } = createManager();
      manager.show('GAME_OVER');

      expect(container.textContent).toContain('GAME OVER');
      expect(container.textContent).toContain('0');
      expect(container.textContent).toContain('N/A');
    });

    it('binds Play Again button to onStart', () => {
      const { container, callbacks, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 1, kills: 0,
        shotsFired: 0, shotsHit: 0, damageDealt: 0,
      });

      const btn = container.querySelector('#btn-play-again') as HTMLElement;
      expect(btn).toBeTruthy();
      btn.click();
      expect(callbacks.onStart).toHaveBeenCalledOnce();
    });

    it('binds Main Menu button to onQuit', () => {
      const { container, callbacks, manager } = createManager();
      manager.show('GAME_OVER', {
        wave: 1, kills: 0,
        shotsFired: 0, shotsHit: 0, damageDealt: 0,
      });

      const btn = container.querySelector('#btn-go-menu') as HTMLElement;
      expect(btn).toBeTruthy();
      btn.click();
      expect(callbacks.onQuit).toHaveBeenCalledOnce();
    });
  });

  describe('Main Menu', () => {
    it('shows game title and subtitle', () => {
      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      expect(container.textContent).toContain('ZOMBIE-KILLER');
      expect(container.textContent).toContain('Survive the endless horde');
    });

    it('has Start Game button', () => {
      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      const btn = container.querySelector('#btn-start') as HTMLElement;
      expect(btn).toBeTruthy();
      expect(btn.textContent.trim()).toBe('Start Game');
    });

    it('has enabled Settings button', () => {
      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      const btn = container.querySelector('#btn-settings') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.textContent.trim()).toBe('Settings');
      expect(btn.disabled).toBe(false);
    });

    it('opens Settings overlay when Settings button is clicked', () => {
      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      const btn = container.querySelector('#btn-settings') as HTMLElement;
      btn.click();
      expect(manager.isSettingsVisible).toBe(true);
      expect(container.textContent).toContain('Language');
    });

    it('binds Start Game to onStart', () => {
      const { container, callbacks, manager } = createManager();
      manager.show('MAIN_MENU');
      const btn = container.querySelector('#btn-start') as HTMLElement;
      btn.click();
      expect(callbacks.onStart).toHaveBeenCalledOnce();
    });

    it('focuses first enabled button', () => {
      const { container, manager } = createManager();
      document.body.appendChild(container);
      manager.show('MAIN_MENU');
      expect(document.activeElement).toBe(container.querySelector('#btn-start'));
      document.body.removeChild(container);
    });
  });

  describe('Pause Menu', () => {
    it('shows PAUSED heading', () => {
      const { container, manager } = createManager();
      manager.show('PAUSED');
      expect(container.style.display).toBe('');
      expect(container.textContent).toContain('PAUSED');
    });

    it('has Resume and Quit buttons', () => {
      const { container, manager } = createManager();
      manager.show('PAUSED');
      expect(container.querySelector('#btn-resume')).toBeTruthy();
      expect(container.querySelector('#btn-quit')).toBeTruthy();
    });

    it('binds Resume to onResume', () => {
      const { container, callbacks, manager } = createManager();
      manager.show('PAUSED');
      const btn = container.querySelector('#btn-resume') as HTMLElement;
      btn.click();
      expect(callbacks.onResume).toHaveBeenCalledOnce();
    });

    it('binds Quit to onQuit', () => {
      const { container, callbacks, manager } = createManager();
      manager.show('PAUSED');
      const btn = container.querySelector('#btn-quit') as HTMLElement;
      btn.click();
      expect(callbacks.onQuit).toHaveBeenCalledOnce();
    });

    it('focuses first button', () => {
      const { container, manager } = createManager();
      document.body.appendChild(container);
      manager.show('PAUSED');
      expect(document.activeElement).toBe(container.querySelector('#btn-resume'));
      document.body.removeChild(container);
    });

    it('shows ESC hint', () => {
      const { container, manager } = createManager();
      manager.show('PAUSED');
      expect(container.textContent).toContain('Press ESC to resume');
    });
  });

  describe('state transitions', () => {
    it('hides overlay for IN_GAME state', () => {
      const { container, manager } = createManager();
      manager.show('IN_GAME');
      expect(container.style.display).toBe('none');
      expect(container.innerHTML).toBe('');
    });
  });

  describe('Language Toggle', () => {
    beforeEach(() => {
      localStorage.clear();
      resetI18n();
      registerLocale('en', enTranslations);
      registerLocale('de', deTranslations);
      setLocale('en');
    });

    it('shows language toggle button in pause menu', () => {
      const { container, manager } = createManager();
      manager.show('PAUSED');
      const btn = container.querySelector('#btn-toggle-lang') as HTMLElement;
      expect(btn).toBeTruthy();
      expect(btn.textContent).toContain('Language');
      expect(btn.textContent).toContain('English');
    });

    // The switch fetches the locale chunk first (#599), so these await the
    // re-render instead of asserting in the same tick as the click.
    it('toggles language from en to de on click', async () => {
      const onLanguageChange = vi.fn();
      const container = document.createElement('div');
      const manager = new MenuManager(container, {
        game: { onStart: vi.fn(), onResume: vi.fn(), onQuit: vi.fn() },
        settings: { onLanguageChange },
      });
      manager.show('PAUSED');

      const btn = container.querySelector('#btn-toggle-lang') as HTMLElement;
      btn.click();

      await vi.waitFor(() => {
        expect(onLanguageChange).toHaveBeenCalledWith('de');
      });
      expect(getLocale()).toBe('de');
      expect(localStorage.getItem('zk-locale')).toBe('de');
    });

    it('re-renders pause menu after language change', async () => {
      const container = document.createElement('div');
      const manager = new MenuManager(container, {
        game: { onStart: vi.fn(), onResume: vi.fn(), onQuit: vi.fn() },
        settings: { onLanguageChange: vi.fn() },
      });
      manager.show('PAUSED');

      const btn = container.querySelector('#btn-toggle-lang') as HTMLElement;
      btn.click();

      // After toggling to de, the pause menu should show German text
      await vi.waitFor(() => {
        expect(container.textContent).toContain('PAUSIERT');
      });
      expect(container.textContent).toContain('Sprache');
    });

    it('shows German label when locale is de', () => {
      setLocale('de');
      const { container, manager } = createManager();
      manager.show('PAUSED');
      const btn = container.querySelector('#btn-toggle-lang') as HTMLElement;
      expect(btn.textContent).toContain('Sprache');
      expect(btn.textContent).toContain('Deutsch');
    });
  });

  describe('Settings Menu', () => {
    beforeEach(() => {
      localStorage.clear();
      resetI18n();
      registerLocale('en', enTranslations);
      registerLocale('de', deTranslations);
      setLocale('en');
    });

    it('shows settings heading and all controls', () => {
      const { container, manager } = createManager();
      manager.showSettings();
      expect(container.textContent).toContain('Settings');
      expect(container.querySelector('#btn-settings-lang')).toBeTruthy();
      expect(container.querySelector('#slider-master')).toBeTruthy();
      expect(container.querySelector('#slider-sfx')).toBeTruthy();
      expect(container.querySelector('#slider-music')).toBeTruthy();
      expect(container.querySelector('#btn-settings-vfx')).toBeTruthy();
      expect(container.querySelector('#btn-settings-back')).toBeTruthy();
    });

    it('sets isSettingsVisible to true when shown', () => {
      const { manager } = createManager();
      expect(manager.isSettingsVisible).toBe(false);
      manager.showSettings();
      expect(manager.isSettingsVisible).toBe(true);
    });

    it('resets isSettingsVisible when showing a game state', () => {
      const { manager } = createManager();
      manager.showSettings();
      expect(manager.isSettingsVisible).toBe(true);
      manager.show('MAIN_MENU');
      expect(manager.isSettingsVisible).toBe(false);
    });

    it('Back button returns to Main Menu', () => {
      const { container, manager } = createManager();
      manager.showSettings();
      const btn = container.querySelector('#btn-settings-back') as HTMLElement;
      btn.click();
      expect(manager.isSettingsVisible).toBe(false);
      expect(container.textContent).toContain('ZOMBIE-KILLER');
    });

    it('language toggle changes locale and re-renders', async () => {
      const onLanguageChange = vi.fn();
      const container = document.createElement('div');
      const manager = new MenuManager(container, {
        game: { onStart: vi.fn(), onResume: vi.fn(), onQuit: vi.fn() },
        settings: { onLanguageChange },
      });
      manager.showSettings();

      const langBtn = container.querySelector('#btn-settings-lang') as HTMLElement;
      langBtn.click();

      await vi.waitFor(() => {
        expect(onLanguageChange).toHaveBeenCalledWith('de');
      });
      expect(getLocale()).toBe('de');
      // Settings should re-render in German
      expect(container.textContent).toContain('Einstellungen');
    });

    it('volume slider calls onVolumeChange', () => {
      const onVolumeChange = vi.fn();
      const container = document.createElement('div');
      const manager = new MenuManager(container, {
        game: { onStart: vi.fn(), onResume: vi.fn(), onQuit: vi.fn() },
        settings: { onVolumeChange },
      });
      manager.showSettings();

      const masterSlider = container.querySelector('#slider-master') as HTMLInputElement;
      masterSlider.value = '50';
      masterSlider.dispatchEvent(new Event('input'));

      expect(onVolumeChange).toHaveBeenCalledWith('master', 0.5);
    });

    it('VFX toggle calls onToggleVFX', () => {
      const onToggleVFX = vi.fn();
      const container = document.createElement('div');
      const manager = new MenuManager(container, {
        game: { onStart: vi.fn(), onResume: vi.fn(), onQuit: vi.fn() },
        settings: { onToggleVFX },
      });
      manager.showSettings();

      const vfxBtn = container.querySelector('#btn-settings-vfx') as HTMLElement;
      vfxBtn.click();

      expect(onToggleVFX).toHaveBeenCalledWith(true);
      expect(localStorage.getItem('zk-vfx-disabled')).toBe('true');
    });

    it('has Controls button that opens Controls overlay', () => {
      const { container, manager } = createManager();
      manager.showSettings();
      const btn = container.querySelector('#btn-settings-controls') as HTMLElement;
      expect(btn).toBeTruthy();
      btn.click();
      expect(manager.isControlsVisible).toBe(true);
      expect(manager.isSettingsVisible).toBe(false);
    });
  });

  describe('Controls Overlay', () => {
    beforeEach(() => {
      localStorage.clear();
      resetI18n();
      registerLocale('en', enTranslations);
      registerLocale('de', deTranslations);
      setLocale('en');
    });

    it('shows controls heading and keybinding table', () => {
      const { container, manager } = createManager();
      manager.showControls();
      expect(container.textContent).toContain('CONTROLS');
      expect(container.textContent).toContain('WASD');
      expect(container.textContent).toContain('Mouse');
      expect(container.textContent).toContain('ESC');
    });

    it('sets isControlsVisible to true', () => {
      const { manager } = createManager();
      expect(manager.isControlsVisible).toBe(false);
      manager.showControls();
      expect(manager.isControlsVisible).toBe(true);
    });

    it('resets isControlsVisible when showing a game state', () => {
      const { manager } = createManager();
      manager.showControls();
      expect(manager.isControlsVisible).toBe(true);
      manager.show('MAIN_MENU');
      expect(manager.isControlsVisible).toBe(false);
    });

    it('Back button returns to Settings', () => {
      const { container, manager } = createManager();
      manager.showControls();
      const btn = container.querySelector('#btn-controls-back') as HTMLElement;
      btn.click();
      expect(manager.isControlsVisible).toBe(false);
      expect(manager.isSettingsVisible).toBe(true);
      expect(container.textContent).toContain('Settings');
    });

    it('displays all keybindings', () => {
      const { container, manager } = createManager();
      manager.showControls();
      const rows = container.querySelectorAll('tr');
      expect(rows.length).toBe(8);
      expect(container.textContent).toContain('R');
      expect(container.textContent).toContain('G');
      expect(container.textContent).toContain('E');
      expect(container.textContent).toContain('B');
      expect(container.textContent).toContain('1-4');
    });

    it('renders in German when locale is de', () => {
      setLocale('de');
      const { container, manager } = createManager();
      manager.showControls();
      expect(container.textContent).toContain('STEUERUNG');
      expect(container.textContent).toContain('Bewegen');
    });
  });

  describe('Admin Dashboard Link', () => {
    it('does not show admin link for player role', () => {
      const { container, manager } = createManager();
      manager.setAuthUser({ username: 'player1', role: 'player' });
      manager.showSettings();
      expect(container.querySelector('#btn-settings-admin')).toBeNull();
    });

    it('shows admin link for admin role', () => {
      const { container, manager } = createManager();
      manager.setAuthUser({ username: 'admin1', role: 'admin' });
      manager.showSettings();
      const link = container.querySelector('#btn-settings-admin') as HTMLAnchorElement;
      expect(link).toBeTruthy();
      expect(link.href).toContain('/admin');
    });
  });

  describe('Quick-Stats Panel', () => {
    beforeEach(() => {
      setLocale('en');
      localStorage.removeItem('zk-last-game');
      localStorage.removeItem('zk-best-wave');
      localStorage.removeItem('zk-total-kills');
      localStorage.removeItem('zk-total-time');
    });

    it('does not show panel for new players', () => {
      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      expect(container.querySelector('.menu-quick-stats')).toBeNull();
    });

    it('shows last game stats when available', () => {
      localStorage.setItem('zk-last-game', JSON.stringify({ wave: 5, kills: 23, seed: '25APYZ' }));
      localStorage.setItem('zk-best-wave', '8');
      localStorage.setItem('zk-total-kills', '150');
      localStorage.setItem('zk-total-time', '300000'); // 5 minutes

      const { container, manager } = createManager();
      manager.show('MAIN_MENU');

      const panel = container.querySelector('.menu-quick-stats');
      expect(panel).not.toBeNull();
      expect(panel?.textContent).toContain('LAST GAME');
      expect(panel?.textContent).toContain('Wave 5');
      expect(panel?.textContent).toContain('23 Kills');
      expect(panel?.textContent).toContain('25APYZ');
      expect(panel?.textContent).toContain('8'); // best wave
      expect(panel?.textContent).toContain('150'); // total kills
      expect(panel?.textContent).toContain('5m'); // 5 minutes
    });

    it('seed button copies seed to input', () => {
      localStorage.setItem('zk-last-game', JSON.stringify({ wave: 3, kills: 10, seed: 'ABC123' }));

      const { container, manager } = createManager();
      manager.show('MAIN_MENU');

      const seedBtn = container.querySelector<HTMLButtonElement>('.menu-quick-stats-seed');
      const seedInput = container.querySelector<HTMLInputElement>('#input-seed');
      expect(seedBtn).not.toBeNull();
      expect(seedInput).not.toBeNull();

      seedBtn?.click();
      expect(seedInput?.value).toBe('ABC123');
    });

    it('handles corrupt localStorage gracefully', () => {
      localStorage.setItem('zk-last-game', 'not-json');

      const { container, manager } = createManager();
      manager.show('MAIN_MENU');
      expect(container.querySelector('.menu-quick-stats')).toBeNull();
    });

    it('formats hours correctly for long play times', () => {
      localStorage.setItem('zk-last-game', JSON.stringify({ wave: 1, kills: 1, seed: '' }));
      localStorage.setItem('zk-total-time', '7200000'); // 2 hours

      const { container, manager } = createManager();
      manager.show('MAIN_MENU');

      expect(container.querySelector('.menu-quick-stats')?.textContent).toContain('2h 0m');
    });
  });
});

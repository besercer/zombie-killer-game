// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HudOverlay } from './hud-overlay';

describe('HudOverlay', () => {
  let container: HTMLElement;
  let hud: HudOverlay;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    hud = new HudOverlay(container);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('showBanner', () => {
    it('displays banner text', () => {
      hud.showBanner('WAVE 3');
      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.textContent).toBe('WAVE 3');
      expect(banner.style.display).toBe('');
    });

    it('sets fade-in animation', () => {
      hud.showBanner('WAVE 1');
      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.style.animation).toContain('wave-banner-in');
    });

    it('starts fade-out after duration', () => {
      hud.showBanner('WAVE 1', 2000);
      const banner = container.querySelector('#hud-banner') as HTMLElement;

      vi.advanceTimersByTime(2000);
      expect(banner.style.animation).toContain('wave-banner-out');
    });

    it('hides banner after fade-out completes', () => {
      hud.showBanner('WAVE 1', 2000);
      const banner = container.querySelector('#hud-banner') as HTMLElement;

      vi.advanceTimersByTime(2000 + 250); // duration + fade-out
      expect(banner.style.display).toBe('none');
    });

    it('replaces existing banner when called again', () => {
      hud.showBanner('WAVE 1');
      hud.showBanner('WAVE 2');
      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.textContent).toBe('WAVE 2');
    });

    it('uses default duration when not specified', () => {
      hud.showBanner('TEST');
      const banner = container.querySelector('#hud-banner') as HTMLElement;

      // Advance past default 2000ms
      vi.advanceTimersByTime(2000);
      expect(banner.style.animation).toContain('wave-banner-out');
    });
  });

  describe('dismissBanner', () => {
    it('immediately hides the banner', () => {
      hud.showBanner('WAVE 1');
      hud.dismissBanner();
      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.style.display).toBe('none');
    });

    it('clears pending timers', () => {
      hud.showBanner('WAVE 1', 2000);
      hud.dismissBanner();

      // Advance past original timeout — should NOT trigger fade-out
      vi.advanceTimersByTime(3000);
      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.style.display).toBe('none');
      expect(banner.style.animation).toBe('');
    });

    it('is safe to call when no banner is showing', () => {
      expect(() => { hud.dismissBanner(); }).not.toThrow();
    });
  });

  describe('hide', () => {
    it('hides the HUD root', () => {
      hud.show();
      hud.hide();
      expect(container.style.display).toBe('none');
    });

    it('dismisses active banners when hidden', () => {
      hud.showBanner('WAVE 1', 5000);
      hud.hide();

      const banner = container.querySelector('#hud-banner') as HTMLElement;
      expect(banner.style.display).toBe('none');
    });
  });

  describe('show', () => {
    it('shows the HUD root', () => {
      hud.hide();
      hud.show();
      expect(container.style.display).toBe('');
    });
  });

  describe('update', () => {
    const baseData = {
      currentHp: 100, maxHp: 100, ammoInMag: 12, reserveAmmo: 48, magazineSize: 12,
      weaponName: 'pistol', reloadTimer: 0, reloadTimeMs: 1000,
      waveNumber: 1, zombiesRemaining: 5, zombiesTotal: 10, currency: 500,
      grenadeCount: 2, killCount: 0,
      shotsFired: 0, shotsHit: 0, damageDealt: 0, gameStartTime: 0,
    };

    it('shows weapon name in uppercase', () => {
      hud.update(baseData);
      const weaponEl = container.querySelector('#hud-weapon');
      expect(weaponEl?.textContent).toBe('PISTOL');
    });

    it('shows upgrade stars when upgradeLevels provided', () => {
      hud.update({
        ...baseData,
        upgradeLevels: { damage: 2, fireRate: 1, magazineSize: 0 },
      });
      const weaponEl = container.querySelector('#hud-weapon');
      // 2 + 1 + 0 = 3 stars
      expect(weaponEl?.textContent).toContain('\u2605\u2605\u2605');
    });

    it('shows no stars when no upgrades', () => {
      hud.update({ ...baseData, upgradeLevels: {} });
      const weaponEl = container.querySelector('#hud-weapon');
      expect(weaponEl?.textContent).toBe('PISTOL');
    });

    it('shows boss HP bar when bossName and bossHp provided', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 800, bossMaxHp: 1000 });
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      expect(bossBar.style.display).toBe('');
      const bossName = container.querySelector('#hud-boss-name') as HTMLElement;
      expect(bossName.textContent).toBe('THE BRUTE');
    });

    it('updates boss HP bar fill based on bossHp/bossMaxHp', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 500, bossMaxHp: 1000 });
      const fill = container.querySelector('#hud-boss-bar-fill') as HTMLElement;
      expect(fill.style.transform).toBe('scaleX(0.5)');
    });

    it('hides boss HP bar when no boss data', () => {
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      hud.update(baseData);
      expect(bossBar.style.display).toBe('none');
    });

    it('starts fade-out when boss dies (bossHp goes to 0)', () => {
      // Show boss first
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 100, bossMaxHp: 1000 });
      // Boss dies
      hud.update({ ...baseData, bossName: '', bossHp: 0, bossMaxHp: 1000, deltaMs: 16 });
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      expect(bossBar.classList.contains('hud-boss-bar-fadeout')).toBe(true);
    });

    it('hides boss bar completely after 2s fade-out', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 100, bossMaxHp: 1000 });
      // Simulate 2s of updates with boss gone
      for (let i = 0; i < 125; i++) {
        hud.update({ ...baseData, deltaMs: 16 });
      }
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      expect(bossBar.style.display).toBe('none');
    });

    it('adds enraged CSS class when bossEnraged is true', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 400, bossMaxHp: 1000, bossEnraged: true });
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      expect(bossBar.classList.contains('hud-boss-enraged')).toBe(true);
    });

    it('appends enrage suffix to boss name when enraged', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 400, bossMaxHp: 1000, bossEnraged: true });
      const bossName = container.querySelector('#hud-boss-name') as HTMLElement;
      expect(bossName.textContent).toContain('THE BRUTE');
      expect(bossName.textContent).toContain('—');
    });

    it('removes enraged CSS class when bossEnraged goes false', () => {
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 400, bossMaxHp: 1000, bossEnraged: true });
      hud.update({ ...baseData, bossName: 'THE BRUTE', bossHp: 300, bossMaxHp: 1000, bossEnraged: false });
      const bossBar = container.querySelector('#hud-boss-bar') as HTMLElement;
      expect(bossBar.classList.contains('hud-boss-enraged')).toBe(false);
    });
  });

  describe('showStreakBanner', () => {
    it('displays streak text', () => {
      hud.showStreakBanner('DOUBLE KILL!', 0);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.textContent).toBe('DOUBLE KILL!');
      expect(streak.style.display).toBe('');
    });

    it('applies gold class for high tiers (tierIndex >= 2)', () => {
      hud.showStreakBanner('MEGA KILL!', 2);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.classList.contains('hud-streak--gold')).toBe(true);
    });

    it('does not apply gold class for low tiers (tierIndex < 2)', () => {
      hud.showStreakBanner('DOUBLE KILL!', 0);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.classList.contains('hud-streak--gold')).toBe(false);
    });

    it('sets streak-pop animation', () => {
      hud.showStreakBanner('MULTI KILL!', 1);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.style.animation).toContain('streak-pop');
    });

    it('fades out after 1500ms', () => {
      hud.showStreakBanner('ULTRA KILL!', 3);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;

      vi.advanceTimersByTime(1500);
      expect(streak.style.animation).toContain('streak-fade-out');
    });

    it('hides after fade-out completes', () => {
      hud.showStreakBanner('GOD LIKE!', 5);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;

      vi.advanceTimersByTime(1500 + 200);
      expect(streak.style.display).toBe('none');
    });

    it('replaces existing streak when called again', () => {
      hud.showStreakBanner('DOUBLE KILL!', 0);
      hud.showStreakBanner('MULTI KILL!', 1);
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.textContent).toBe('MULTI KILL!');
    });

    it('is dismissed by dismissBanner', () => {
      hud.showStreakBanner('DOUBLE KILL!', 0);
      hud.dismissBanner();
      const streak = container.querySelector('#hud-streak-banner') as HTMLElement;
      expect(streak.style.display).toBe('none');
    });
  });

  describe('disconnect overlay', () => {
    it('showDisconnectOverlay displays the overlay with text', () => {
      hud.showDisconnectOverlay('Lost Connection', 'Server went away', 'Go Back', vi.fn());
      const overlay = container.querySelector('#hud-disconnect-overlay') as HTMLElement;
      const title = container.querySelector('#hud-disconnect-title') as HTMLElement;
      const detail = container.querySelector('#hud-disconnect-detail') as HTMLElement;
      const btn = container.querySelector('#hud-disconnect-btn') as HTMLElement;
      expect(overlay.style.display).toBe('');
      expect(title.textContent).toBe('Lost Connection');
      expect(detail.textContent).toBe('Server went away');
      expect(btn.textContent).toBe('Go Back');
    });

    it('hideDisconnectOverlay hides the overlay', () => {
      hud.showDisconnectOverlay('Title', 'Detail', 'Btn', vi.fn());
      hud.hideDisconnectOverlay();
      const overlay = container.querySelector('#hud-disconnect-overlay') as HTMLElement;
      expect(overlay.style.display).toBe('none');
    });

    it('clicking the button calls the action callback', () => {
      const action = vi.fn();
      hud.showDisconnectOverlay('Title', 'Detail', 'Btn', action);
      const btn = container.querySelector('#hud-disconnect-btn') as HTMLElement;
      btn.click();
      expect(action).toHaveBeenCalledOnce();
    });

    it('overlay is hidden by default', () => {
      const overlay = container.querySelector('#hud-disconnect-overlay') as HTMLElement;
      expect(overlay.style.display).toBe('none');
    });
  });
});

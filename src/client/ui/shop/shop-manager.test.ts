// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';

import enTranslations from '../../i18n/en.json';
import { registerLocale, setLocale } from '../../i18n/translator';

import type { ShopDisplayData } from './shop-manager';
import { ShopManager } from './shop-manager';

beforeAll(() => {
  registerLocale('en', enTranslations);
  setLocale('en');
});

function createShop() {
  const container = document.createElement('div');
  const callbacks = { onClose: vi.fn() };
  const shop = new ShopManager(container, callbacks);
  return { container, callbacks, shop };
}

const defaultData: ShopDisplayData = {
  currency: 1000,
  wave: 3,
  ownedWeapons: ['pistol'],
  upgradeLevels: {},
  inventoryFull: false,
  slotAmmo: [
    { slotIndex: 0, weaponType: 'pistol', ammoInMag: 12, magazineSize: 12, reserveAmmo: 48, maxReserveAmmo: 60, isMelee: false },
  ],
};

describe('ShopManager', () => {
  describe('show/hide lifecycle', () => {
    it('starts hidden', () => {
      const { shop } = createShop();
      expect(shop.isVisible).toBe(false);
    });

    it('becomes visible after show()', () => {
      const { shop } = createShop();
      shop.show(defaultData);
      expect(shop.isVisible).toBe(true);
    });

    it('becomes hidden after hide()', () => {
      const { shop } = createShop();
      shop.show(defaultData);
      shop.hide();
      expect(shop.isVisible).toBe(false);
    });

    it('sets display:none on hide', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      shop.hide();
      expect(container.style.display).toBe('none');
    });

    it('clears innerHTML on hide', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.innerHTML).not.toBe('');
      shop.hide();
      expect(container.innerHTML).toBe('');
    });

    it('can show again after hide', () => {
      const { shop } = createShop();
      shop.show(defaultData);
      shop.hide();
      shop.show(defaultData);
      expect(shop.isVisible).toBe(true);
    });
  });

  describe('header', () => {
    it('displays shop title', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      // Title is now 'REQUISITIONS-TERMINAL' or 'REQUISITION TERMINAL'
      expect(container.textContent.toLowerCase()).toContain('terminal');
    });

    it('displays currency amount', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, currency: 1500 });
      expect(container.querySelector('#shop-currency')?.textContent).toContain('1500');
    });

    it('has timer element', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.querySelector('#shop-timer')).toBeTruthy();
    });

    it('renders player avatar when playerColorHex provided', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, playerColorHex: '#44cc44' });
      const avatar = container.querySelector('.shop-avatar');
      expect(avatar).toBeTruthy();
      const body = container.querySelector<HTMLElement>('.shop-avatar-body');
      expect(body?.style.background).toBe('rgb(68, 204, 68)');
    });

    it('omits avatar when playerColorHex not provided', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.querySelector('.shop-avatar')).toBeFalsy();
    });
  });

  describe('weapons section', () => {
    it('renders all 11 weapon cards', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const cards = container.querySelectorAll('.shop-weapon-card');
      expect(cards.length).toBe(11);
    });

    it('shows weapon names', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('Pistol');
      expect(container.textContent).toContain('Shotgun');
      expect(container.textContent).toContain('Machine Gun');
      expect(container.textContent).toContain('Sniper');
    });

    it('marks owned weapon with OWNED badge', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, ownedWeapons: ['pistol'] });
      const pistolCard = container.querySelector('[data-weapon="pistol"]');
      expect(pistolCard?.classList.contains('shop-card-owned')).toBe(true);
      expect(pistolCard?.textContent).toContain('OWNED');
    });

    it('marks locked weapons', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, wave: 1 });
      // mg unlocks at wave 3, sniper at wave 5
      const mgCard = container.querySelector('[data-weapon="mg"]');
      expect(mgCard?.classList.contains('shop-card-locked')).toBe(true);
    });

    it('shows weapon stats as stat bars', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      // Stat bars render percentage values, not raw numbers
      const pistolCard = container.querySelector('[data-weapon="pistol"]');
      expect(pistolCard?.querySelectorAll('.shop-stat-bar-row').length).toBeGreaterThan(0);
      // Stat bar fill elements should be present
      expect(pistolCard?.querySelectorAll('.shop-stat-bar-fill').length).toBeGreaterThan(0);
    });

    it('shows buy button with price for available weapons', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, wave: 1, ownedWeapons: [] });
      const buyBtn = container.querySelector('[data-action="buy-weapon"][data-weapon="shotgun"]');
      expect(buyBtn).toBeTruthy();
    });

    it('displays section title', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('WEAPONS');
    });

    it('groups weapons by category with labels', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const labels = container.querySelectorAll('.shop-category-label');
      expect(labels.length).toBeGreaterThanOrEqual(2);
      const labelTexts = Array.from(labels).map((l) => l.textContent);
      expect(labelTexts).toContain('RANGED');
      expect(labelTexts).toContain('MELEE');
    });
  });

  describe('upgrades section', () => {
    it('renders 3 upgrade rows per owned weapon', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const rows = container.querySelectorAll('.shop-upgrade-row');
      // 1 owned weapon × 3 upgrade types = 3 rows
      expect(rows.length).toBe(3);
    });

    it('renders 6 rows for 2 owned weapons', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, ownedWeapons: ['pistol', 'shotgun'] });
      const rows = container.querySelectorAll('.shop-upgrade-row');
      expect(rows.length).toBe(6);
    });

    it('shows weapon name header', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const weaponName = container.querySelector('.shop-upgrade-weapon-name');
      expect(weaponName?.textContent).toBe('Pistol');
    });

    it('shows upgrade names', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('Damage');
      expect(container.textContent).toContain('Fire Rate');
      expect(container.textContent).toContain('Magazine');
    });

    it('shows upgrade pips', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const pips = container.querySelectorAll('.shop-pip');
      // 1 owned weapon × 3 upgrade types × 5 levels each = 15 pips
      expect(pips.length).toBe(15);
    });

    it('fills pips based on upgrade levels', () => {
      const { container, shop } = createShop();
      shop.show({
        ...defaultData,
        upgradeLevels: { pistol: { damage: 2, fireRate: 0, magazineSize: 1 } },
      });
      const filledPips = container.querySelectorAll('.shop-pip-filled');
      // 2 damage + 0 fireRate + 1 magazineSize = 3 filled
      expect(filledPips.length).toBe(3);
    });

    it('shows MAX badge for maxed upgrades', () => {
      const { container, shop } = createShop();
      shop.show({
        ...defaultData,
        upgradeLevels: { pistol: { damage: 5 } },
      });
      const damageRow = container.querySelector('[data-weapon="pistol"][data-upgrade="damage"]');
      expect(damageRow?.textContent).toContain('MAX');
    });

    it('shows buy button with cost for non-maxed upgrades', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const btn = container.querySelector('[data-action="upgrade"][data-weapon="pistol"][data-upgrade="damage"]');
      expect(btn).toBeTruthy();
    });

    it('hides upgrades section when no weapons owned', () => {
      const { container, shop } = createShop();
      shop.show({ ...defaultData, ownedWeapons: [] });
      expect(container.textContent).not.toContain('UPGRADES');
    });

    it('displays section title', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('UPGRADES');
    });
  });

  describe('supplies section', () => {
    it('renders supply buttons (3 general + per-weapon ammo)', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const supplyBtns = container.querySelectorAll('.shop-supply-btn');
      // 3 general (grenades, health, repair) + 1 per-weapon ammo (pistol)
      expect(supplyBtns.length).toBe(4);
    });

    it('shows per-weapon ammo buttons for ranged weapons', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      const ammoSlotBtns = container.querySelectorAll('[data-action="buy-ammo-slot"]');
      // 1 ranged weapon (pistol) in defaultData slotAmmo
      expect(ammoSlotBtns.length).toBe(1);
      expect(container.textContent).toContain('Pistol');
    });

    it('hides ammo buttons for melee-only loadout', () => {
      const { container, shop } = createShop();
      shop.show({
        ...defaultData,
        slotAmmo: [{ slotIndex: 0, weaponType: 'knife', ammoInMag: 0, magazineSize: 0, reserveAmmo: 0, maxReserveAmmo: 0, isMelee: true }],
      });
      const ammoSlotBtns = container.querySelectorAll('[data-action="buy-ammo-slot"]');
      expect(ammoSlotBtns.length).toBe(0);
    });

    it('shows FULL badge for weapons at max ammo', () => {
      const { container, shop } = createShop();
      shop.show({
        ...defaultData,
        slotAmmo: [{ slotIndex: 0, weaponType: 'pistol', ammoInMag: 12, magazineSize: 12, reserveAmmo: 48, maxReserveAmmo: 60, isMelee: false }],
      });
      const ammoBtn = container.querySelector('[data-action="buy-ammo-slot"]');
      expect(ammoBtn?.textContent).toContain('FULL');
      expect(ammoBtn?.hasAttribute('disabled')).toBe(true);
    });

    it('shows grenade option', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('Grenades');
    });

    it('shows repair all option', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('Repair All');
    });

    it('displays section title', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('SUPPLIES');
    });
  });

  describe('close button', () => {
    it('has close button', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.querySelector('#shop-close')).toBeTruthy();
    });

    it('calls onClose when close button clicked', () => {
      const { container, callbacks, shop } = createShop();
      shop.show(defaultData);
      const btn = container.querySelector('#shop-close') as HTMLElement;
      btn.click();
      expect(callbacks.onClose).toHaveBeenCalledOnce();
    });

    it('shows ESC hint', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      expect(container.textContent).toContain('[ESC] Close');
    });
  });

  describe('purchase feedback', () => {
    it('adds flash class to panel', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      shop.flashPurchase();
      const panel = container.querySelector('.shop-panel');
      expect(panel?.classList.contains('shop-flash')).toBe(true);
    });

    it('does not crash when not visible', () => {
      const { shop } = createShop();
      expect(() => { shop.flashPurchase(); }).not.toThrow();
    });
  });

  describe('live updates', () => {
    it('updates currency display', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      shop.updateCurrency(2500);
      expect(container.querySelector('#shop-currency')?.textContent).toContain('2500');
    });

    it('updates prep timer display', () => {
      const { container, shop } = createShop();
      shop.show(defaultData);
      shop.updatePrepTimer(8);
      expect(container.querySelector('#shop-timer')?.textContent).toContain('8');
    });

    it('does not crash when updating after hide', () => {
      const { shop } = createShop();
      shop.show(defaultData);
      shop.hide();
      expect(() => { shop.updateCurrency(100); }).not.toThrow();
      expect(() => { shop.updatePrepTimer(5); }).not.toThrow();
    });
  });

  describe('keyboard navigation', () => {
    it('focuses close button on show', () => {
      const { container, shop } = createShop();
      document.body.appendChild(container);
      shop.show(defaultData);
      expect(document.activeElement).toBe(container.querySelector('#shop-close'));
      document.body.removeChild(container);
    });
  });
});

import { getScaledCost, getUpgradeCost, shopConfig, weaponsConfig } from '@shared/config';
import type { ShopDisplayData, SlotAmmoInfo } from '@shared/game/shop/shop-actions';
import { getAmmoSlotCost } from '@shared/game/shop/shop-actions';

import { t } from '../../i18n/translator';
import { getWeaponSilhouette } from '../hud/weapon-silhouettes';

export type { ShopDisplayData } from '@shared/game/shop/shop-actions';

/** Weapon category mapping for shop grouping. */
const WEAPON_CATEGORIES: Record<string, 'ranged' | 'melee' | 'deployable'> = {
  pistol: 'ranged',
  shotgun: 'ranged',
  mg: 'ranged',
  sniper: 'ranged',
  crossbow: 'ranged',
  rocket_launcher: 'ranged',
  throwing_stars: 'ranged',
  knife: 'melee',
  katana: 'melee',
  banana_peel: 'deployable',
  mine: 'deployable',
  firecracker: 'deployable',
};

/** SVG icons for supply buttons (terminal green, 20x20). */
const SUPPLY_ICONS: Record<string, string> = {
  ammo: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="3" y="6" width="4" height="10" rx="1" fill="var(--terminal-text)"/><rect x="8" y="4" width="4" height="12" rx="1" fill="var(--terminal-text-bright)"/><rect x="13" y="6" width="4" height="10" rx="1" fill="var(--terminal-text)"/></svg>`,
  grenade: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="12" r="6" fill="var(--terminal-text)"/><rect x="8" y="2" width="4" height="5" rx="1" fill="var(--terminal-text-dim)"/><line x1="10" y1="2" x2="10" y2="0" stroke="var(--terminal-text-bright)" stroke-width="1.5"/></svg>`,
  health: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="7" y="3" width="6" height="14" rx="1" fill="var(--terminal-text-bright)"/><rect x="3" y="7" width="14" height="6" rx="1" fill="var(--terminal-text-bright)"/></svg>`,
  repair: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="8" y="2" width="4" height="12" rx="1" fill="var(--terminal-text)" transform="rotate(0 10 10)"/><rect x="4" y="14" width="12" height="4" rx="1" fill="var(--terminal-text-dim)"/></svg>`,
};

function getWeaponCategory(type: string): 'ranged' | 'melee' | 'deployable' {
  return WEAPON_CATEGORIES[type] ?? 'ranged';
}

function getWeaponDisplayName(type: string): string {
  const key = `shop.weapon.${type}`;
  const translated = t(key);
  // Fall back to uppercased type if no translation exists
  return translated === key ? type.toUpperCase() : translated;
}

/** Callbacks for shop actions. Only onClose is required; others enable purchasing. */
interface ShopCallbacks {
  onClose: () => void;
  onBuyWeapon?: (weaponType: string) => void;
  onUpgrade?: (weaponType: string, upgradeKey: string) => void;
  onBuyAmmo?: () => void;
  onBuyAmmoForSlot?: (slotIndex: number) => void;
  onBuyGrenades?: () => void;
  onBuyHealth?: () => void;
  onRepairAll?: () => void;
}

/**
 * Manages the shop HTML overlay shown during the PREP phase between waves.
 * Renders into `#shop-overlay` div. Uses Tailwind + design tokens for styling.
 */
export class ShopManager {
  private readonly root: HTMLElement;
  private readonly callbacks: ShopCallbacks;
  private visible = false;
  private currencyEl: HTMLElement | null = null;
  private timerEl: HTMLElement | null = null;
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;

  constructor(container: HTMLElement, callbacks: ShopCallbacks) {
    this.root = container;
    this.callbacks = callbacks;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  show(data: ShopDisplayData): void {
    this.root.innerHTML = this.render(data);
    this.root.style.display = '';
    this.visible = true;
    this.currencyEl = this.root.querySelector('#shop-currency');
    this.timerEl = this.root.querySelector('#shop-timer');
    this.bindEvents();
    this.focusFirst();
  }

  hide(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
      this.boundKeydown = null;
    }
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this.visible = false;
    this.currencyEl = null;
    this.timerEl = null;
  }

  updatePrepTimer(seconds: number): void {
    if (this.timerEl) {
      this.timerEl.textContent = t('shop.timer', { seconds: Math.ceil(seconds) });
    }
  }

  updateCurrency(amount: number): void {
    if (this.currencyEl) {
      this.currencyEl.textContent = t('hud.currency', { amount });
    }
  }

  /** Flash the shop panel briefly to indicate a successful purchase. */
  flashPurchase(): void {
    const panel = this.root.querySelector('.shop-panel');
    if (!panel) return;
    panel.classList.add('shop-flash');
    setTimeout(() => { panel.classList.remove('shop-flash'); }, 300);
    this.showStamp('authorized');
  }

  /** Show DENIED stamp when player can't afford a purchase. */
  flashDenied(): void {
    this.showStamp('denied');
  }

  private showStamp(type: 'authorized' | 'denied'): void {
    const panel = this.root.querySelector('.shop-panel');
    if (!panel) return;
    // Remove any existing stamp
    const existing = panel.querySelector('.shop-stamp-overlay');
    if (existing) existing.remove();

    const stampText = type === 'authorized' ? t('shop.authorized') : t('shop.denied');
    const stamp = document.createElement('div');
    stamp.className = `shop-stamp-overlay shop-stamp-${type}`;
    stamp.setAttribute('aria-hidden', 'true');
    stamp.innerHTML = `<span class="shop-stamp-text">${stampText}</span>`;
    panel.appendChild(stamp);
    setTimeout(() => { stamp.remove(); }, 650);
  }

  private render(data: ShopDisplayData): string {
    return `
      <div class="shop-backdrop" role="dialog" aria-label="${t('shop.title')}">
        <div class="shop-panel" style="position:relative">
          ${this.renderHeader(data)}
          <div class="shop-body">
            ${this.renderSupplies(data)}
            ${this.renderWeapons(data)}
            ${this.renderUpgrades(data)}
          </div>
          ${this.renderFooter()}
        </div>
      </div>
    `;
  }

  private renderHeader(data: ShopDisplayData): string {
    const avatar = data.playerColorHex
      ? `<div class="shop-avatar" aria-hidden="true">
           <div class="shop-avatar-helmet" style="background:${data.playerColorHex}"></div>
           <div class="shop-avatar-body" style="background:${data.playerColorHex}"></div>
         </div>`
      : '';

    return `
      <div class="shop-header">
        <div class="shop-header-left">
          ${avatar}
          <h2 class="shop-title">${t('shop.title')}</h2>
        </div>
        <div class="shop-header-info">
          <span id="shop-currency" class="shop-currency">${t('hud.currency', { amount: data.currency })}</span>
          <span id="shop-timer" class="shop-timer"></span>
        </div>
      </div>
    `;
  }

  private renderWeapons(data: ShopDisplayData): string {
    const entries = Object.entries(shopConfig.weapons);

    // Group weapons by category
    const ranged = entries.filter(([type]) => getWeaponCategory(type) === 'ranged');
    const melee = entries.filter(([type]) => getWeaponCategory(type) === 'melee');
    const deployable = entries.filter(([type]) => getWeaponCategory(type) === 'deployable');

    let html = `<div class="shop-section"><h3 class="shop-section-title">${t('shop.weapons')}</h3>`;

    if (ranged.length > 0) {
      html += this.renderWeaponCategory(t('shop.ranged'), ranged, data);
    }
    if (melee.length > 0) {
      html += this.renderWeaponCategory(t('shop.melee'), melee, data);
    }
    if (deployable.length > 0) {
      html += this.renderWeaponCategory(t('shop.deployable'), deployable, data);
    }

    html += '</div>';
    return html;
  }

  private renderWeaponCategory(
    label: string,
    entries: [string, typeof shopConfig.weapons[string]][],
    data: ShopDisplayData,
  ): string {
    const cards = entries.map(([type, entry]) => {
      const stats = weaponsConfig[type];
      if (!stats) return '';

      const owned = data.ownedWeapons.includes(type);
      const price = getScaledCost(entry.price, data.wave);
      const locked = data.wave < entry.unlockWave;
      const affordable = !owned && !locked && !data.inventoryFull && data.currency >= price;

      const silhouette = getWeaponSilhouette(type);
      // Stat bars: normalize against approximate max values
      const dmgPct = Math.min(100, Math.round((stats.damage / 120) * 100));
      const frqPct = Math.min(100, Math.round((stats.fireRate / 12) * 100));
      const magPct = stats.isMelee ? 0 : Math.min(100, Math.round(((stats.magazineSize) / 50) * 100));
      const rngPct = stats.isMelee ? 0 : Math.min(100, Math.round(((stats.range) / 700) * 100));

      const statBar = (label: string, pct: number) => {
        const fillClass = pct >= 70 ? 'shop-stat-bar-fill--high' : pct >= 40 ? 'shop-stat-bar-fill--med' : '';
        return `<div class="shop-stat-bar-row">
          <span class="shop-stat-bar-label">${label}</span>
          <div class="shop-stat-bar-track"><div class="shop-stat-bar-fill ${fillClass}" style="width:${String(pct)}%"></div></div>
          <span class="shop-stat-bar-value">${String(pct)}</span>
        </div>`;
      };

      return `
        <div class="shop-weapon-card${owned ? ' shop-card-owned' : ''}${locked ? ' shop-card-locked' : ''}" data-weapon="${type}">
          ${silhouette ? `<div class="shop-weapon-silhouette" aria-hidden="true">${silhouette}</div>` : ''}
          <div class="shop-weapon-name">${getWeaponDisplayName(type)}</div>
          <div class="shop-weapon-stats" style="display:flex;flex-direction:column;gap:3px;width:100%">
            ${statBar(t('shop.stat.dmg'), dmgPct)}
            ${statBar(t('shop.stat.frq'), frqPct)}
            ${stats.isMelee ? '' : statBar(t('shop.stat.mag'), magPct)}
            ${stats.isMelee ? '' : statBar(t('shop.stat.rng'), rngPct)}
          </div>
          <div class="shop-weapon-action">
            ${this.renderWeaponAction(type, owned, locked, entry.unlockWave, price, affordable, !owned && data.inventoryFull)}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="shop-weapon-category">
        <span class="shop-category-label">${label}</span>
        <div class="shop-weapon-grid">${cards}</div>
      </div>
    `;
  }

  private renderWeaponAction(
    type: string,
    owned: boolean,
    locked: boolean,
    unlockWave: number,
    price: number,
    affordable: boolean,
    inventoryFull: boolean,
  ): string {
    if (owned) {
      return `<span class="shop-badge shop-badge-owned">${t('shop.owned')}</span>`;
    }
    if (locked) {
      return `<span class="shop-badge shop-badge-locked">${t('shop.locked', { wave: unlockWave })}</span>`;
    }
    if (inventoryFull) {
      return `<span class="shop-badge shop-badge-locked">${t('shop.inventoryFull')}</span>`;
    }
    if (price === 0) {
      return `<span class="shop-badge shop-badge-free">${t('shop.free')}</span>`;
    }
    return `
      <button class="shop-buy-btn${affordable ? '' : ' shop-btn-disabled'}"
              data-action="buy-weapon" data-weapon="${type}"
              ${affordable ? '' : 'disabled'}>
        ${t('hud.currency', { amount: price })}
      </button>
    `;
  }

  private renderUpgrades(data: ShopDisplayData): string {
    if (data.ownedWeapons.length === 0) return '';

    const weaponSections = data.ownedWeapons.map((weaponType) => {
      const weaponLevels = data.upgradeLevels[weaponType] ?? {};

      const rows = Object.entries(shopConfig.upgrades)
        .filter(([upgradeKey]) => {
          // Hide magazineSize upgrade for melee weapons (no effect — magazineSize is 0)
          if (upgradeKey === 'magazineSize' && weaponsConfig[weaponType]?.isMelee) return false;
          return true;
        })
        .map(([upgradeKey, config]) => {
        const currentLevel = weaponLevels[upgradeKey] ?? 0;
        const maxed = currentLevel >= config.levels;
        const cost = maxed ? 0 : getUpgradeCost(upgradeKey, currentLevel, data.wave);
        const affordable = !maxed && data.currency >= cost;

        const pips = Array.from({ length: config.levels }, (_, i) =>
          `<span class="shop-pip ${i < currentLevel ? 'shop-pip-filled' : 'shop-pip-empty'}"></span>`,
        ).join('');

        const button = maxed
          ? `<span class="shop-badge shop-badge-owned">MAX</span>`
          : `<button class="shop-buy-btn${affordable ? '' : ' shop-btn-disabled'}"
                    data-action="upgrade" data-weapon="${weaponType}" data-upgrade="${upgradeKey}"
                    ${affordable ? '' : 'disabled'}>
              ${t('hud.currency', { amount: cost })}
            </button>`;

        return `
          <div class="shop-upgrade-row" data-weapon="${weaponType}" data-upgrade="${upgradeKey}">
            <span class="shop-upgrade-name">${t('shop.upgrade.' + upgradeKey)}</span>
            <div class="shop-upgrade-pips">${pips}</div>
            ${button}
          </div>
        `;
      }).join('');

      return `
        <div class="shop-upgrade-weapon">
          <div class="shop-upgrade-weapon-name">${getWeaponDisplayName(weaponType)}</div>
          ${rows}
        </div>
      `;
    }).join('');

    return `
      <div class="shop-section">
        <h3 class="shop-section-title">${t('shop.upgrades')}</h3>
        <div class="shop-upgrades">${weaponSections}</div>
      </div>
    `;
  }

  private renderSupplyButton(
    action: string, label: string, price: number, affordable: boolean, icon: string,
  ): string {
    return `
      <button class="shop-supply-btn${affordable ? '' : ' shop-btn-disabled'}"
              data-action="${action}" ${affordable ? '' : 'disabled'}>
        <span class="shop-supply-icon" aria-hidden="true">${icon}</span>
        <span class="shop-supply-name">${label}</span>
        <span class="shop-supply-price">${t('hud.currency', { amount: price })}</span>
      </button>
    `;
  }

  private renderSupplies(data: ShopDisplayData): string {
    const grenadePrice = getScaledCost(shopConfig.grenadeRefill.cost, data.wave);
    const healthPrice = getScaledCost(shopConfig.healthPack.cost, data.wave);
    const repairPrice = getScaledCost(shopConfig.barricadeRepair.repairAllCost, data.wave);

    // Per-weapon ammo buttons (only for ranged weapons that need ammo)
    const ammoButtons = this.renderPerWeaponAmmo(data.slotAmmo, data.wave, data.currency);

    return `
      <div class="shop-section">
        <h3 class="shop-section-title">${t('shop.supplies')}</h3>
        ${ammoButtons}
        <div class="shop-supply-grid">
          ${this.renderSupplyButton('buy-grenades', t('shop.grenades', { count: shopConfig.grenadeRefill.count }), grenadePrice, data.currency >= grenadePrice, SUPPLY_ICONS['grenade'] ?? '')}
          ${this.renderSupplyButton('buy-health', t('shop.healthPack', { amount: shopConfig.healthPack.healAmount }), healthPrice, data.currency >= healthPrice, SUPPLY_ICONS['health'] ?? '')}
          ${this.renderSupplyButton('repair-all', t('shop.repairAll'), repairPrice, data.currency >= repairPrice, SUPPLY_ICONS['repair'] ?? '')}
        </div>
      </div>
    `;
  }

  private renderPerWeaponAmmo(slots: SlotAmmoInfo[], wave: number, currency: number): string {
    const rangedSlots = slots.filter((s) => !s.isMelee);
    if (rangedSlots.length === 0) return '';

    const cost = getAmmoSlotCost(wave);
    const buttons = rangedSlots.map((slot) => {
      const maxReserve = slot.maxReserveAmmo - slot.magazineSize;
      const isFull = slot.ammoInMag >= slot.magazineSize && slot.reserveAmmo >= maxReserve;
      const affordable = !isFull && currency >= cost;
      const displayName = getWeaponDisplayName(slot.weaponType);
      const ammoText = `${String(slot.ammoInMag)}/${String(slot.magazineSize)} +${String(slot.reserveAmmo)}`;

      return `
        <button class="shop-supply-btn shop-ammo-slot-btn${affordable ? '' : ' shop-btn-disabled'}${isFull ? ' shop-ammo-full' : ''}"
                data-action="buy-ammo-slot" data-slot="${String(slot.slotIndex)}"
                ${affordable ? '' : 'disabled'}>
          <span class="shop-supply-icon" aria-hidden="true">${SUPPLY_ICONS['ammo'] ?? ''}</span>
          <span class="shop-supply-name">${displayName}</span>
          <span class="shop-ammo-status">${isFull ? t('shop.ammoFull') : ammoText}</span>
          <span class="shop-supply-price">${isFull ? '' : t('hud.currency', { amount: cost })}</span>
        </button>
      `;
    }).join('');

    return `<div class="shop-ammo-grid">${buttons}</div>`;
  }

  private renderFooter(): string {
    return `
      <div class="shop-footer">
        <button id="shop-close" class="menu-btn menu-btn-ghost">
          ${t('shop.close')}
        </button>
        <span class="shop-hint">${t('shop.hint')}</span>
      </div>
    `;
  }

  private bindEvents(): void {
    this.root.querySelector('#shop-close')?.addEventListener('click', () => {
      this.callbacks.onClose();
    });

    // Delegate click events for purchase actions
    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      // Show DENIED stamp when clicking disabled buy buttons (insufficient funds)
      if (target.hasAttribute('disabled') && target.classList.contains('shop-buy-btn')) {
        this.flashDenied();
        return;
      }
      if (target.hasAttribute('disabled')) return;

      const action = target.getAttribute('data-action');
      if (action === 'buy-weapon') {
        const weaponType = target.getAttribute('data-weapon');
        if (weaponType) {
          this.callbacks.onBuyWeapon?.(weaponType);
        }
      } else if (action === 'upgrade') {
        const weaponType = target.getAttribute('data-weapon');
        const upgradeKey = target.getAttribute('data-upgrade');
        if (weaponType && upgradeKey) {
          this.callbacks.onUpgrade?.(weaponType, upgradeKey);
        }
      } else if (action === 'buy-ammo-slot') {
        const slotStr = target.getAttribute('data-slot');
        if (slotStr !== null) {
          this.callbacks.onBuyAmmoForSlot?.(parseInt(slotStr, 10));
        }
      } else if (action === 'buy-ammo') {
        this.callbacks.onBuyAmmo?.();
      } else if (action === 'buy-grenades') {
        this.callbacks.onBuyGrenades?.();
      } else if (action === 'buy-health') {
        this.callbacks.onBuyHealth?.();
      } else if (action === 'repair-all') {
        this.callbacks.onRepairAll?.();
      }
    });

    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.visible) {
        e.stopPropagation();
        this.callbacks.onClose();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);
  }

  private focusFirst(): void {
    const btn = this.root.querySelector<HTMLElement>('#shop-close');
    btn?.focus();
  }
}

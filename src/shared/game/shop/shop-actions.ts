import { gameConfig, getScaledCost, getUpgradeCost, shopConfig, weaponsConfig } from '@shared/config';

import { BarricadeStore } from '../components/barricade';
import { CurrencyStore } from '../components/currency';
import { GrenadeInventoryStore } from '../components/grenade';
import { HealthStore } from '../components/health';
import { UpgradeStore } from '../components/upgrade';
import type { Weapon } from '../components/weapon';
import { WeaponStore } from '../components/weapon';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import type { World } from '../ecs/World';
import { createWeaponData } from '../entities/weapon-factory';

/**
 * Attempt to buy a weapon for the player.
 * Returns true if purchase succeeded, false otherwise.
 */
export function buyWeapon(
  world: World,
  playerId: number,
  weaponType: string,
  wave: number,
  ammoMultiplier = 1,
): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (!currency || !inventory) return false;

  const entry = shopConfig.weapons[weaponType];
  const config = weaponsConfig[weaponType];
  if (!entry || !config) return false;

  // Must be unlocked
  if (wave < entry.unlockWave) return false;

  // Must not already own
  if (inventory.slots.some((s) => s !== null && s.weaponType === weaponType)) return false;

  // Must have empty slot
  const emptySlot = inventory.slots.findIndex((s) => s === null);
  if (emptySlot === -1) return false;

  // Must afford
  const price = getScaledCost(entry.price, wave);
  if (currency.amount < price) return false;

  // Execute purchase
  currency.amount -= price;
  const weapon = createWeaponData(weaponType, config, ammoMultiplier);
  inventory.slots[emptySlot] = weapon;
  inventory.activeSlot = emptySlot;

  // Sync active weapon component
  const activeWeapon = world.getComponent(playerId, WeaponStore);
  if (activeWeapon) {
    Object.assign(activeWeapon, weapon);
  }

  return true;
}

/** Get list of weapon types the player currently owns. */
export function getOwnedWeapons(world: World, playerId: number): string[] {
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (!inventory) return [];
  return inventory.slots
    .filter((s): s is Weapon => s !== null)
    .map((s) => s.weaponType);
}

/** Get the player's current currency amount. */
export function getPlayerCurrency(world: World, playerId: number): number {
  const currency = world.getComponent(playerId, CurrencyStore);
  return currency ? currency.amount : 0;
}

/** Get upgrade levels for a specific player. */
export function getUpgradeLevels(
  world: World,
  playerId: number,
): Record<string, Record<string, number>> {
  const upgrades = world.getComponent(playerId, UpgradeStore);
  return upgrades ? upgrades.levels : {};
}

/** Ammo state for a single weapon slot. */
export interface SlotAmmoInfo {
  slotIndex: number;
  weaponType: string;
  ammoInMag: number;
  magazineSize: number;
  reserveAmmo: number;
  maxReserveAmmo: number;
  isMelee: boolean;
}

/** Data needed to render the shop overlay. */
export interface ShopDisplayData {
  currency: number;
  wave: number;
  ownedWeapons: string[];
  upgradeLevels: Record<string, Record<string, number>>;
  /** True when all 4 weapon inventory slots are occupied. */
  inventoryFull: boolean;
  /** Player color hex for avatar display (optional). */
  playerColorHex?: string;
  /** Per-slot ammo info for per-weapon ammo purchase. */
  slotAmmo: SlotAmmoInfo[];
}

/** Build ShopDisplayData from current ECS state. */
export function getShopDisplayData(
  world: World,
  playerId: number,
  wave: number,
): ShopDisplayData {
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  const occupiedSlots = inventory ? inventory.slots.filter((s) => s !== null).length : 0;

  const slotAmmo: SlotAmmoInfo[] = [];
  if (inventory) {
    for (let i = 0; i < inventory.slots.length; i++) {
      const slot = inventory.slots[i];
      if (slot !== null && slot !== undefined) {
        slotAmmo.push({
          slotIndex: i,
          weaponType: slot.weaponType,
          ammoInMag: slot.ammoInMag,
          magazineSize: slot.magazineSize,
          reserveAmmo: slot.reserveAmmo,
          maxReserveAmmo: slot.maxReserveAmmo,
          isMelee: slot.isMelee,
        });
      }
    }
  }

  return {
    currency: getPlayerCurrency(world, playerId),
    wave,
    ownedWeapons: getOwnedWeapons(world, playerId),
    upgradeLevels: getUpgradeLevels(world, playerId),
    inventoryFull: occupiedSlots >= 4,
    slotAmmo,
  };
}

/**
 * Apply upgrade effects to a weapon based on its current upgrade levels.
 * Recalculates stats from base config values.
 */
export function applyUpgradesToWeapon(weapon: Weapon, levels: Record<string, number>): void {
  const baseConfig = weaponsConfig[weapon.weaponType];
  if (!baseConfig) return;

  const dmgLevel = levels['damage'] ?? 0;
  const frLevel = levels['fireRate'] ?? 0;
  const magLevel = levels['magazineSize'] ?? 0;

  const dmgEffect = shopConfig.upgrades['damage']?.effectPerLevel ?? 0;
  const frEffect = shopConfig.upgrades['fireRate']?.effectPerLevel ?? 0;
  const magEffect = shopConfig.upgrades['magazineSize']?.effectPerLevel ?? 0;

  weapon.damage = Math.round(baseConfig.damage * (1 + dmgLevel * dmgEffect));
  weapon.fireCooldownMs = Math.round((1000 / baseConfig.fireRate) / (1 + frLevel * frEffect));

  const newMagSize = Math.round(baseConfig.magazineSize * (1 + magLevel * magEffect));
  const magIncrease = newMagSize - weapon.magazineSize;
  weapon.magazineSize = newMagSize;
  if (magIncrease > 0) {
    weapon.ammoInMag += magIncrease;
  }
}

/**
 * Attempt to upgrade a weapon stat for the player.
 * Returns true if upgrade succeeded, false otherwise.
 */
export function upgradeWeapon(
  world: World,
  playerId: number,
  weaponType: string,
  upgradeKey: string,
  wave: number,
): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  const upgrades = world.getComponent(playerId, UpgradeStore);
  if (!currency || !inventory || !upgrades) return false;

  // Upgrade type must exist
  const upgradeConfig = shopConfig.upgrades[upgradeKey];
  if (!upgradeConfig) return false;

  // Must own the weapon
  const slotIndex = inventory.slots.findIndex((s) => s !== null && s.weaponType === weaponType);
  if (slotIndex === -1) return false;

  // Get current level
  const weaponLevels = upgrades.levels[weaponType] ?? {};
  const currentLevel = weaponLevels[upgradeKey] ?? 0;

  // Must not be maxed
  if (currentLevel >= upgradeConfig.levels) return false;

  // Must afford
  const cost = getUpgradeCost(upgradeKey, currentLevel, wave);
  if (currency.amount < cost) return false;

  // Execute upgrade
  currency.amount -= cost;

  // Initialize weapon levels if needed
  if (!upgrades.levels[weaponType]) {
    upgrades.levels[weaponType] = {};
  }
  upgrades.levels[weaponType][upgradeKey] = currentLevel + 1;

  // Apply to weapon in inventory slot
  const weapon = inventory.slots[slotIndex];
  if (weapon) {
    applyUpgradesToWeapon(weapon, upgrades.levels[weaponType]);
  }

  // If this is the active weapon, also update WeaponStore
  if (inventory.activeSlot === slotIndex) {
    const activeWeapon = world.getComponent(playerId, WeaponStore);
    if (activeWeapon && weapon) {
      activeWeapon.damage = weapon.damage;
      activeWeapon.fireCooldownMs = weapon.fireCooldownMs;
      activeWeapon.magazineSize = weapon.magazineSize;
      activeWeapon.ammoInMag = weapon.ammoInMag;
    }
  }

  return true;
}

/** Free magazine refill for all weapons — called on wave start. Reserve ammo is NOT restored. */
export function refillAllAmmo(world: World, playerId: number): void {
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (!inventory) return;

  for (const slot of inventory.slots) {
    if (slot !== null) {
      // Move ammo from reserve into magazine (free top-up, but costs reserve)
      const needed = slot.magazineSize - slot.ammoInMag;
      const loaded = Math.min(needed, slot.reserveAmmo);
      slot.ammoInMag += loaded;
      slot.reserveAmmo -= loaded;
    }
  }

  // Sync active weapon
  const activeSlot = inventory.slots[inventory.activeSlot];
  const activeWeapon = world.getComponent(playerId, WeaponStore);
  if (activeWeapon && activeSlot) {
    activeWeapon.ammoInMag = activeSlot.ammoInMag;
    activeWeapon.reserveAmmo = activeSlot.reserveAmmo;
  }
}

/**
 * Refill ammo for all weapons in the player's inventory.
 * Returns true if purchase succeeded, false otherwise.
 */
export function buyAmmoRefill(world: World, playerId: number, wave: number): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (!currency || !inventory) return false;

  const cost = getScaledCost(shopConfig.ammoRefill.cost, wave);
  if (currency.amount < cost) return false;

  // Check if any weapon needs ammo (magazine or reserve)
  const needsAmmo = inventory.slots.some(
    (s) => s !== null && (s.ammoInMag < s.magazineSize || s.reserveAmmo < s.maxReserveAmmo - s.magazineSize),
  );
  if (!needsAmmo) return false;

  currency.amount -= cost;

  // Refill all weapons: magazine to max, reserve to max (reserve excludes magazine)
  for (const slot of inventory.slots) {
    if (slot !== null) {
      slot.ammoInMag = slot.magazineSize;
      slot.reserveAmmo = slot.maxReserveAmmo - slot.magazineSize;
    }
  }

  // Also update active weapon component
  const activeSlot = inventory.slots[inventory.activeSlot];
  const activeWeapon = world.getComponent(playerId, WeaponStore);
  if (activeWeapon && activeSlot) {
    activeWeapon.ammoInMag = activeSlot.ammoInMag;
    activeWeapon.reserveAmmo = activeSlot.reserveAmmo;
  }

  return true;
}

/**
 * Refill ammo for a single weapon slot.
 * Cost is per-weapon (base cost divided by owned ranged weapons, min 1).
 * Returns true if purchase succeeded, false otherwise.
 */
export function buyAmmoForSlot(world: World, playerId: number, slotIndex: number, wave: number): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (!currency || !inventory) return false;

  const slot = inventory.slots[slotIndex];
  if (!slot || slot.isMelee) return false;

  // Check if this weapon needs ammo
  const maxReserve = slot.maxReserveAmmo - slot.magazineSize;
  if (slot.ammoInMag >= slot.magazineSize && slot.reserveAmmo >= maxReserve) return false;

  const cost = getAmmoSlotCost(wave);
  if (currency.amount < cost) return false;

  currency.amount -= cost;
  slot.ammoInMag = slot.magazineSize;
  slot.reserveAmmo = maxReserve;

  // Sync active weapon if this is the active slot
  if (inventory.activeSlot === slotIndex) {
    const activeWeapon = world.getComponent(playerId, WeaponStore);
    if (activeWeapon) {
      activeWeapon.ammoInMag = slot.ammoInMag;
      activeWeapon.reserveAmmo = slot.reserveAmmo;
    }
  }

  return true;
}

/** Cost per single weapon ammo refill (based on base ammo cost). */
export function getAmmoSlotCost(wave: number): number {
  return getScaledCost(Math.ceil(shopConfig.ammoRefill.cost * 0.6), wave);
}

/**
 * Buy a health pack to heal the player during prep phase.
 * Returns true if purchase succeeded, false otherwise.
 */
export function buyHealthPack(world: World, playerId: number, wave: number): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const health = world.getComponent(playerId, HealthStore);
  if (!currency || !health) return false;

  // Already at full HP
  if (health.current >= health.max) return false;

  const cost = getScaledCost(shopConfig.healthPack.cost, wave);
  if (currency.amount < cost) return false;

  currency.amount -= cost;
  health.current = Math.min(health.current + shopConfig.healthPack.healAmount, health.max);

  return true;
}

/**
 * Buy grenades for the player.
 * Returns true if purchase succeeded, false otherwise.
 */
export function buyGrenades(world: World, playerId: number, wave: number): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  const grenades = world.getComponent(playerId, GrenadeInventoryStore);
  if (!currency || !grenades) return false;

  // Already at max
  if (grenades.count >= gameConfig.grenade.maxCount) return false;

  const cost = getScaledCost(shopConfig.grenadeRefill.cost, wave);
  if (currency.amount < cost) return false;

  currency.amount -= cost;
  grenades.count = Math.min(grenades.count + shopConfig.grenadeRefill.count, gameConfig.grenade.maxCount);

  return true;
}

/**
 * Repair all barricades to full HP.
 * Returns true if purchase succeeded, false otherwise.
 */
export function repairAllBarricades(
  world: World,
  playerId: number,
  wave: number,
): boolean {
  const currency = world.getComponent(playerId, CurrencyStore);
  if (!currency) return false;

  const cost = getScaledCost(shopConfig.barricadeRepair.repairAllCost, wave);
  if (currency.amount < cost) return false;

  // Check if any barricade needs repair
  let needsRepair = false;
  for (const [, barricade] of world.query(BarricadeStore)) {
    if (barricade.currentHp < barricade.maxHp) {
      needsRepair = true;
      break;
    }
  }
  if (!needsRepair) return false;

  currency.amount -= cost;

  // Repair all barricades to full HP.
  // BarricadeSystem.checkStateChanges() will detect the HP change next tick
  // and emit barricade:stateChanged events for the renderer.
  for (const [, barricade] of world.query(BarricadeStore)) {
    barricade.currentHp = barricade.maxHp;
  }

  return true;
}

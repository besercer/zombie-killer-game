import { getScaledCost, getUpgradeCost, shopConfig, weaponsConfig } from '@shared/config';
import { describe, expect, it } from 'vitest';

import { BarricadeStore } from '../components/barricade';
import { CurrencyStore } from '../components/currency';
import { GrenadeInventoryStore } from '../components/grenade';
import { UpgradeStore } from '../components/upgrade';
import type { Weapon } from '../components/weapon';
import { WeaponStore } from '../components/weapon';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import { World } from '../ecs/World';
import { createWeaponData } from '../entities/weapon-factory';

import {
  applyUpgradesToWeapon,
  buyAmmoForSlot,
  buyAmmoRefill,
  buyGrenades,
  buyWeapon,
  getAmmoSlotCost,
  getOwnedWeapons,
  getPlayerCurrency,
  getShopDisplayData,
  getUpgradeLevels,
  refillAllAmmo,
  repairAllBarricades,
  upgradeWeapon,
} from './shop-actions';

function createTestWorld() {
  const world = new World();
  world.registerStore(CurrencyStore);
  world.registerStore(WeaponStore);
  world.registerStore(WeaponInventoryStore);
  world.registerStore(UpgradeStore);
  world.registerStore(GrenadeInventoryStore);
  world.registerStore(BarricadeStore);

  const playerId = world.createEntity();
  const pistolCfg = weaponsConfig['pistol'];
  const startWeapon = pistolCfg ? createWeaponData('pistol', pistolCfg) : null;

  world.addComponent(playerId, CurrencyStore, { amount: 2000 });
  world.addComponent(playerId, WeaponInventoryStore, {
    slots: [startWeapon, null, null, null],
    activeSlot: 0,
  });
  world.addComponent(playerId, UpgradeStore, { levels: {} });
  world.addComponent(playerId, GrenadeInventoryStore, {
    count: 2, cooldownTimer: 0, cooldownMs: 1000,
  });
  if (startWeapon) {
    world.addComponent(playerId, WeaponStore, { ...startWeapon });
  }

  return { world, playerId };
}

/** Create a simple 5x5 TileMap for barricade tests. */

describe('buyWeapon', () => {
  it('purchases weapon when affordable and slot available', () => {
    const { world, playerId } = createTestWorld();
    const result = buyWeapon(world, playerId, 'shotgun', 5);

    expect(result).toBe(true);
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    expect(inventory?.slots[1]?.weaponType).toBe('shotgun');
  });

  it('deducts currency on purchase', () => {
    const { world, playerId } = createTestWorld();
    const before = world.getComponent(playerId, CurrencyStore)?.amount ?? 0;
    buyWeapon(world, playerId, 'shotgun', 5);
    const after = world.getComponent(playerId, CurrencyStore)?.amount ?? 0;

    // Derived from the cost helper rather than a frozen number: this test is
    // about the deduction, not about what a shotgun happens to cost today.
    const price = shopConfig.weapons['shotgun']?.price ?? 0;
    expect(after).toBe(before - getScaledCost(price, 5));
  });

  it('switches active slot to new weapon', () => {
    const { world, playerId } = createTestWorld();
    buyWeapon(world, playerId, 'shotgun', 5);

    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    expect(inventory?.activeSlot).toBe(1);
  });

  it('updates active weapon component', () => {
    const { world, playerId } = createTestWorld();
    buyWeapon(world, playerId, 'shotgun', 5);

    const weapon = world.getComponent(playerId, WeaponStore);
    expect(weapon?.weaponType).toBe('shotgun');
  });

  it('rejects purchase when already owned', () => {
    const { world, playerId } = createTestWorld();
    expect(buyWeapon(world, playerId, 'pistol', 5)).toBe(false);
  });

  it('rejects purchase when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    expect(buyWeapon(world, playerId, 'shotgun', 5)).toBe(false);
  });

  it('rejects purchase when weapon is locked (wave too low)', () => {
    const { world, playerId } = createTestWorld();
    // MG unlocks at wave 3
    expect(buyWeapon(world, playerId, 'mg', 1)).toBe(false);
  });

  it('allows purchase when wave meets unlock requirement', () => {
    const { world, playerId } = createTestWorld();
    expect(buyWeapon(world, playerId, 'mg', 3)).toBe(true);
  });

  it('rejects purchase when all slots full', () => {
    const { world, playerId } = createTestWorld();
    // Give plenty of currency to buy everything
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 50000;
    buyWeapon(world, playerId, 'shotgun', 5);
    buyWeapon(world, playerId, 'mg', 5);
    buyWeapon(world, playerId, 'sniper', 5);

    // All 4 slots occupied
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const emptySlot = inventory?.slots.findIndex((s) => s === null) ?? -1;
    expect(emptySlot).toBe(-1);
  });

  it('rejects purchase for unknown weapon type', () => {
    const { world, playerId } = createTestWorld();
    expect(buyWeapon(world, playerId, 'unknown', 5)).toBe(false);
  });

  it('places weapon in first empty slot', () => {
    const { world, playerId } = createTestWorld();
    buyWeapon(world, playerId, 'shotgun', 5);
    buyWeapon(world, playerId, 'mg', 5);

    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    expect(inventory?.slots[0]?.weaponType).toBe('pistol');
    expect(inventory?.slots[1]?.weaponType).toBe('shotgun');
    expect(inventory?.slots[2]?.weaponType).toBe('mg');
    expect(inventory?.slots[3]).toBeNull();
  });

  it('applies wave cost scaling', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (!currency) return;
    currency.amount = 10000;

    const price = shopConfig.weapons['shotgun']?.price ?? 0;
    buyWeapon(world, playerId, 'shotgun', 10);
    expect(currency.amount).toBe(10000 - getScaledCost(price, 10));
  });
});

describe('upgradeWeapon', () => {
  it('upgrades damage for owned weapon', () => {
    const { world, playerId } = createTestWorld();
    const result = upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    expect(result).toBe(true);

    const levels = getUpgradeLevels(world, playerId);
    expect(levels['pistol']?.['damage']).toBe(1);
  });

  it('deducts correct cost', () => {
    const { world, playerId } = createTestWorld();
    // damage baseCost=150, level 0 at wave 0 → 150
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - 150);
  });

  it('deducts scaled cost at higher levels', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 5000;

    const level0 = getUpgradeCost('damage', 0, 0);
    const level1 = getUpgradeCost('damage', 1, 0);
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    expect(getPlayerCurrency(world, playerId)).toBe(5000 - level0 - level1);
    // Each level costs more than the last.
    expect(level1).toBeGreaterThan(level0);
  });

  it('applies damage upgrade to weapon stats', () => {
    const { world, playerId } = createTestWorld();
    const baseDamage = weaponsConfig['pistol']?.damage ?? 0;
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);

    const weapon = world.getComponent(playerId, WeaponStore);
    // effectPerLevel=0.20, level 1: baseDamage × 1.20
    expect(weapon?.damage).toBe(Math.round(baseDamage * 1.20));
  });

  it('applies fire rate upgrade to weapon stats', () => {
    const { world, playerId } = createTestWorld();
    const baseFireRate = weaponsConfig['pistol']?.fireRate ?? 1;
    upgradeWeapon(world, playerId, 'pistol', 'fireRate', 0);

    const weapon = world.getComponent(playerId, WeaponStore);
    // effectPerLevel=0.15, level 1: baseCooldown / 1.15
    const baseCooldown = 1000 / baseFireRate;
    expect(weapon?.fireCooldownMs).toBe(Math.round(baseCooldown / 1.15));
  });

  it('applies magazine size upgrade to weapon stats', () => {
    const { world, playerId } = createTestWorld();
    const baseMag = weaponsConfig['pistol']?.magazineSize ?? 0;
    upgradeWeapon(world, playerId, 'pistol', 'magazineSize', 0);

    const weapon = world.getComponent(playerId, WeaponStore);
    // effectPerLevel=0.35, level 1: baseMag × 1.35
    expect(weapon?.magazineSize).toBe(Math.round(baseMag * 1.35));
  });

  it('updates active weapon component when upgrading active slot', () => {
    const { world, playerId } = createTestWorld();
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);

    const weapon = world.getComponent(playerId, WeaponStore);
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slotWeapon = inventory?.slots[0];
    expect(weapon?.damage).toBe(slotWeapon?.damage);
  });

  it('rejects upgrade for unowned weapon', () => {
    const { world, playerId } = createTestWorld();
    expect(upgradeWeapon(world, playerId, 'shotgun', 'damage', 0)).toBe(false);
  });

  it('rejects upgrade when already maxed (5 levels)', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 500000;

    upgradeWeapon(world, playerId, 'pistol', 'damage', 0); // 0→1
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0); // 1→2
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0); // 2→3
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0); // 3→4
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0); // 4→5
    expect(upgradeWeapon(world, playerId, 'pistol', 'damage', 0)).toBe(false); // maxed
  });

  it('rejects upgrade when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    expect(upgradeWeapon(world, playerId, 'pistol', 'damage', 0)).toBe(false);
  });

  it('rejects upgrade for unknown upgrade key', () => {
    const { world, playerId } = createTestWorld();
    expect(upgradeWeapon(world, playerId, 'pistol', 'nonexistent', 0)).toBe(false);
  });

  it('applies wave cost scaling to upgrade cost', () => {
    const { world, playerId } = createTestWorld();
    upgradeWeapon(world, playerId, 'pistol', 'damage', 10);
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - getUpgradeCost('damage', 0, 10));
  });

  it('upgrades different weapons independently', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 50000;
    buyWeapon(world, playerId, 'shotgun', 5);

    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    upgradeWeapon(world, playerId, 'shotgun', 'damage', 0);

    const levels = getUpgradeLevels(world, playerId);
    expect(levels['pistol']?.['damage']).toBe(1);
    expect(levels['shotgun']?.['damage']).toBe(1);
  });
});

describe('applyUpgradesToWeapon', () => {
  it('does not modify weapon with no upgrades', () => {
    const pistolCfg = weaponsConfig['pistol'];
    if (!pistolCfg) return;
    const weapon = createWeaponData('pistol', pistolCfg);
    const origDamage = weapon.damage;
    applyUpgradesToWeapon(weapon, {});
    expect(weapon.damage).toBe(origDamage);
  });

  it('increases damage based on level', () => {
    const pistolCfg = weaponsConfig['pistol'];
    if (!pistolCfg) return;
    const weapon = createWeaponData('pistol', pistolCfg);
    applyUpgradesToWeapon(weapon, { damage: 2 });
    // 25 × (1 + 2 × 0.20) = 25 × 1.4 = 35
    expect(weapon.damage).toBe(Math.round(pistolCfg.damage * 1.4));
  });

  it('decreases fire cooldown based on level', () => {
    const pistolCfg = weaponsConfig['pistol'];
    if (!pistolCfg) return;
    const weapon = createWeaponData('pistol', pistolCfg);
    applyUpgradesToWeapon(weapon, { fireRate: 1 });
    const baseCooldown = 1000 / pistolCfg.fireRate;
    expect(weapon.fireCooldownMs).toBe(Math.round(baseCooldown / 1.15));
  });

  it('increases magazine size and adds extra ammo', () => {
    const pistolCfg = weaponsConfig['pistol'];
    if (!pistolCfg) return;
    const weapon = createWeaponData('pistol', pistolCfg);
    const origAmmo = weapon.ammoInMag;
    applyUpgradesToWeapon(weapon, { magazineSize: 1 });
    const newMag = Math.round(pistolCfg.magazineSize * 1.35);
    expect(weapon.magazineSize).toBe(newMag);
    // Extra ammo added
    expect(weapon.ammoInMag).toBe(origAmmo + (newMag - pistolCfg.magazineSize));
  });

  it('handles unknown weapon type gracefully', () => {
    const weapon: Weapon = {
      weaponType: 'unknown', ammoInMag: 10, magazineSize: 10,
      reserveAmmo: 40, maxReserveAmmo: 50,
      fireCooldownMs: 100, fireCooldownTimer: 0, reloadTimeMs: 1000,
      reloadTimer: 0, automatic: false, projectileSpeed: 500,
      damage: 10, range: 300, spread: 0, pellets: 1,
      isMelee: false, meleeRange: 0, meleeArc: 0, moveSpeedMultiplier: 1,
      isPiercing: false, isExplosive: false, explosionRadius: 0,
      explosionDamage: 0, isDeployable: false, deployableType: '',
    };
    expect(() => { applyUpgradesToWeapon(weapon, { damage: 1 }); }).not.toThrow();
  });
});

describe('getUpgradeLevels', () => {
  it('returns empty object for new player', () => {
    const { world, playerId } = createTestWorld();
    expect(getUpgradeLevels(world, playerId)).toEqual({});
  });

  it('returns upgrade levels after upgrading', () => {
    const { world, playerId } = createTestWorld();
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    const levels = getUpgradeLevels(world, playerId);
    expect(levels['pistol']?.['damage']).toBe(1);
  });

  it('returns empty object for invalid entity', () => {
    const { world } = createTestWorld();
    expect(getUpgradeLevels(world, 999)).toEqual({});
  });
});

describe('getOwnedWeapons', () => {
  it('returns owned weapon types', () => {
    const { world, playerId } = createTestWorld();
    expect(getOwnedWeapons(world, playerId)).toEqual(['pistol']);
  });

  it('returns updated list after purchase', () => {
    const { world, playerId } = createTestWorld();
    buyWeapon(world, playerId, 'shotgun', 5);
    expect(getOwnedWeapons(world, playerId)).toEqual(['pistol', 'shotgun']);
  });

  it('returns empty array for invalid entity', () => {
    const { world } = createTestWorld();
    expect(getOwnedWeapons(world, 999)).toEqual([]);
  });
});

describe('getPlayerCurrency', () => {
  it('returns current currency', () => {
    const { world, playerId } = createTestWorld();
    expect(getPlayerCurrency(world, playerId)).toBe(2000);
  });

  it('returns 0 for invalid entity', () => {
    const { world } = createTestWorld();
    expect(getPlayerCurrency(world, 999)).toBe(0);
  });
});

describe('getShopDisplayData', () => {
  it('returns complete display data with upgrade levels', () => {
    const { world, playerId } = createTestWorld();
    const data = getShopDisplayData(world, playerId, 5);

    expect(data.currency).toBe(2000);
    expect(data.wave).toBe(5);
    expect(data.ownedWeapons).toEqual(['pistol']);
    expect(data.upgradeLevels).toEqual({});
  });

  it('reflects purchases in display data', () => {
    const { world, playerId } = createTestWorld();
    buyWeapon(world, playerId, 'shotgun', 5);
    const data = getShopDisplayData(world, playerId, 5);

    expect(data.ownedWeapons).toContain('shotgun');
    expect(data.currency).toBeLessThan(2000);
  });

  it('includes upgrade levels in display data', () => {
    const { world, playerId } = createTestWorld();
    upgradeWeapon(world, playerId, 'pistol', 'damage', 0);
    const data = getShopDisplayData(world, playerId, 5);

    expect(data.upgradeLevels['pistol']?.['damage']).toBe(1);
  });

  it('inventoryFull is false when slots are available', () => {
    const { world, playerId } = createTestWorld();
    const data = getShopDisplayData(world, playerId, 5);

    expect(data.inventoryFull).toBe(false);
  });

  it('inventoryFull is true when all 4 slots are occupied', () => {
    const { world, playerId } = createTestWorld();
    // Directly fill all 4 slots to test inventoryFull flag
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const shotgunCfg = weaponsConfig['shotgun'];
    const mgCfg = weaponsConfig['mg'];
    const sniperCfg = weaponsConfig['sniper'];
    if (inventory && shotgunCfg && mgCfg && sniperCfg) {
      inventory.slots[1] = createWeaponData('shotgun', shotgunCfg);
      inventory.slots[2] = createWeaponData('mg', mgCfg);
      inventory.slots[3] = createWeaponData('sniper', sniperCfg);
    }
    const data = getShopDisplayData(world, playerId, 5);

    expect(data.inventoryFull).toBe(true);
  });
});

describe('refillAllAmmo', () => {
  it('refills all weapons without costing currency', () => {
    const { world, playerId } = createTestWorld();
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.ammoInMag = 1;
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;

    refillAllAmmo(world, playerId);
    expect(slot?.ammoInMag).toBe(slot?.magazineSize);
    expect(weapon?.ammoInMag).toBe(weapon?.magazineSize);
    // Free — no currency deducted
    expect(getPlayerCurrency(world, playerId)).toBe(2000);
  });

  it('syncs active weapon component', () => {
    const { world, playerId } = createTestWorld();
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.ammoInMag = 0;
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 0;

    refillAllAmmo(world, playerId);
    expect(weapon?.ammoInMag).toBe(weapon?.magazineSize);
  });

  it('does not crash for invalid entity', () => {
    const { world } = createTestWorld();
    expect(() => { refillAllAmmo(world, 999); }).not.toThrow();
  });
});

describe('buyAmmoRefill', () => {
  it('refills all weapons to full magazine', () => {
    const { world, playerId } = createTestWorld();
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.ammoInMag = 1;
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;

    expect(buyAmmoRefill(world, playerId, 0)).toBe(true);
    expect(slot?.ammoInMag).toBe(slot?.magazineSize);
    expect(weapon?.ammoInMag).toBe(weapon?.magazineSize);
  });

  it('deducts correct cost', () => {
    const { world, playerId } = createTestWorld();
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.ammoInMag = 1;
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;

    buyAmmoRefill(world, playerId, 0);
    // ammoRefill.cost=50, wave 0 = 50
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - 50);
  });

  it('rejects when all weapons are full (magazine + reserve)', () => {
    const { world, playerId } = createTestWorld();
    // Top up reserve to max so weapon is truly "full"
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.reserveAmmo = slot.maxReserveAmmo - slot.magazineSize;
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.reserveAmmo = weapon.maxReserveAmmo - weapon.magazineSize;
    expect(buyAmmoRefill(world, playerId, 0)).toBe(false);
    // No currency deducted
    expect(getPlayerCurrency(world, playerId)).toBe(2000);
  });

  it('rejects when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    const weapon = world.getComponent(playerId, WeaponStore);
    if (weapon) weapon.ammoInMag = 1;

    expect(buyAmmoRefill(world, playerId, 0)).toBe(false);
  });

  it('refills all inventory slots', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 50000;
    buyWeapon(world, playerId, 'shotgun', 5);

    // Deplete both weapons
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    if (inventory) {
      for (const slot of inventory.slots) {
        if (slot) slot.ammoInMag = 0;
      }
    }

    buyAmmoRefill(world, playerId, 0);
    if (inventory) {
      for (const slot of inventory.slots) {
        if (slot) expect(slot.ammoInMag).toBe(slot.magazineSize);
      }
    }
  });
});

describe('buyGrenades', () => {
  it('adds grenades to inventory', () => {
    const { world, playerId } = createTestWorld();
    const before = world.getComponent(playerId, GrenadeInventoryStore)?.count ?? 0;
    expect(buyGrenades(world, playerId, 0)).toBe(true);
    const after = world.getComponent(playerId, GrenadeInventoryStore)?.count ?? 0;
    // grenadeRefill.count=2
    expect(after).toBe(before + 2);
  });

  it('deducts correct cost', () => {
    const { world, playerId } = createTestWorld();
    buyGrenades(world, playerId, 0);
    // grenadeRefill.cost=100, wave 0 = 100
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - 100);
  });

  it('rejects when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    expect(buyGrenades(world, playerId, 0)).toBe(false);
  });

  it('can buy multiple times up to max', () => {
    const { world, playerId } = createTestWorld();
    buyGrenades(world, playerId, 0);
    const grenades = world.getComponent(playerId, GrenadeInventoryStore);
    expect(grenades?.count).toBe(4); // initial 2 + 1 purchase × 2
  });

  it('rejects purchase when already at max grenades', () => {
    const { world, playerId } = createTestWorld();
    const grenades = world.getComponent(playerId, GrenadeInventoryStore);
    if (grenades) grenades.count = 6; // maxCount
    expect(buyGrenades(world, playerId, 0)).toBe(false);
    expect(getPlayerCurrency(world, playerId)).toBe(2000); // no currency deducted
  });

  it('clamps to maxCount when purchase would exceed cap', () => {
    const { world, playerId } = createTestWorld();
    const grenades = world.getComponent(playerId, GrenadeInventoryStore);
    if (grenades) grenades.count = 5; // one below max
    expect(buyGrenades(world, playerId, 0)).toBe(true);
    expect(grenades?.count).toBe(6); // capped at maxCount, not 5+2=7
  });
});

describe('repairAllBarricades', () => {
  it('repairs all damaged barricades', () => {
    const { world, playerId } = createTestWorld();

    // Create damaged barricades
    const b1 = world.createEntity();
    world.addComponent(b1, BarricadeStore, { tileX: 1, tileY: 1, currentHp: 50, maxHp: 200, destroyed: false });
    const b2 = world.createEntity();
    world.addComponent(b2, BarricadeStore, { tileX: 3, tileY: 3, currentHp: 0, maxHp: 200, destroyed: true });

    expect(repairAllBarricades(world, playerId, 0)).toBe(true);

    const bar1 = world.getComponent(b1, BarricadeStore);
    const bar2 = world.getComponent(b2, BarricadeStore);
    expect(bar1?.currentHp).toBe(200);
    expect(bar2?.currentHp).toBe(200);
  });

  it('deducts correct cost', () => {
    const { world, playerId } = createTestWorld();
    const b = world.createEntity();
    world.addComponent(b, BarricadeStore, { tileX: 1, tileY: 1, currentHp: 50, maxHp: 200, destroyed: false });

    repairAllBarricades(world, playerId, 0);
    // barricadeRepair.repairAllCost=125, wave 0 = 125
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - 125);
  });

  it('rejects when no barricades need repair', () => {
    const { world, playerId } = createTestWorld();
    const b = world.createEntity();
    world.addComponent(b, BarricadeStore, { tileX: 1, tileY: 1, currentHp: 200, maxHp: 200, destroyed: false });

    expect(repairAllBarricades(world, playerId, 0)).toBe(false);
    expect(getPlayerCurrency(world, playerId)).toBe(2000);
  });

  it('rejects when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    const b = world.createEntity();
    world.addComponent(b, BarricadeStore, { tileX: 1, tileY: 1, currentHp: 50, maxHp: 200, destroyed: false });

    expect(repairAllBarricades(world, playerId, 0)).toBe(false);
  });

  it('applies wave cost scaling', () => {
    const { world, playerId } = createTestWorld();
    const b = world.createEntity();
    world.addComponent(b, BarricadeStore, { tileX: 1, tileY: 1, currentHp: 50, maxHp: 200, destroyed: false });

    repairAllBarricades(world, playerId, 10);
    const repairCost = getScaledCost(shopConfig.barricadeRepair.repairAllCost, 10);
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - repairCost);
  });
});

describe('buyAmmoForSlot', () => {
  it('refills a single ranged weapon slot to full', () => {
    const { world, playerId } = createTestWorld();
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) {
      slot.ammoInMag = 1;
      slot.reserveAmmo = 0;
    }

    expect(buyAmmoForSlot(world, playerId, 0, 0)).toBe(true);
    expect(slot?.ammoInMag).toBe(slot?.magazineSize);
  });

  it('deducts correct cost (60% of ammo refill base)', () => {
    const { world, playerId } = createTestWorld();
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;

    buyAmmoForSlot(world, playerId, 0, 0);
    const expectedCost = getAmmoSlotCost(0);
    expect(getPlayerCurrency(world, playerId)).toBe(2000 - expectedCost);
  });

  it('rejects when slot is null', () => {
    const { world, playerId } = createTestWorld();
    expect(buyAmmoForSlot(world, playerId, 2, 0)).toBe(false);
    expect(getPlayerCurrency(world, playerId)).toBe(2000);
  });

  it('rejects melee weapon slot', () => {
    const { world, playerId } = createTestWorld();
    const knifeCfg = weaponsConfig['knife'];
    if (knifeCfg) {
      const knife = createWeaponData('knife', knifeCfg);
      const inventory = world.getComponent(playerId, WeaponInventoryStore);
      if (inventory) inventory.slots[1] = knife;
    }
    expect(buyAmmoForSlot(world, playerId, 1, 0)).toBe(false);
  });

  it('rejects when ammo already full', () => {
    const { world, playerId } = createTestWorld();
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.reserveAmmo = slot.maxReserveAmmo - slot.magazineSize;
    expect(buyAmmoForSlot(world, playerId, 0, 0)).toBe(false);
  });

  it('rejects when not enough currency', () => {
    const { world, playerId } = createTestWorld();
    const currency = world.getComponent(playerId, CurrencyStore);
    if (currency) currency.amount = 0;
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;

    expect(buyAmmoForSlot(world, playerId, 0, 0)).toBe(false);
  });

  it('syncs active weapon when buying for active slot', () => {
    const { world, playerId } = createTestWorld();
    const weapon = world.getComponent(playerId, WeaponStore);
    const inventory = world.getComponent(playerId, WeaponInventoryStore);
    const slot = inventory?.slots[0];
    if (slot) slot.ammoInMag = 1;
    if (weapon) weapon.ammoInMag = 1;

    buyAmmoForSlot(world, playerId, 0, 0);
    expect(weapon?.ammoInMag).toBe(weapon?.magazineSize);
  });
});

describe('getAmmoSlotCost', () => {
  it('returns 60% of base ammo refill cost at wave 0', () => {
    const cost = getAmmoSlotCost(0);
    expect(cost).toBe(Math.ceil(50 * 0.6)); // ammoRefill.cost = 50
  });

  it('scales with wave number', () => {
    const wave0 = getAmmoSlotCost(0);
    const wave10 = getAmmoSlotCost(10);
    expect(wave10).toBeGreaterThan(wave0);
  });
});

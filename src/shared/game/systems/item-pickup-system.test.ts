import { itemsConfig, waveConfig } from '@shared/config';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BuffsStore, getDamageMultiplier, getSpeedMultiplier } from '../components/buffs';
import { CurrencyStore } from '../components/currency';
import { GrenadeInventoryStore } from '../components/grenade';
import { HealthStore } from '../components/health';
import { ItemStore } from '../components/item';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { WeaponStore } from '../components/weapon';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { BuffTickSystem } from './buff-tick-system';
import { ItemPickupSystem } from './item-pickup-system';
import { lootWaveFactor } from './wave-scaling';
import { EXPLOSION_EDGE_FALLOFF } from './zombie-death-system';

describe('ItemPickupSystem', () => {
  let world: World;
  let eventBus: EventBus;
  let system: ItemPickupSystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(ItemStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(HealthStore);
    world.registerStore(WeaponStore);
    world.registerStore(WeaponInventoryStore);
    world.registerStore(GrenadeInventoryStore);
    world.registerStore(BuffsStore);
    world.registerStore(CurrencyStore);
    world.registerStore(ZombieTagStore);

    eventBus = new EventBus();
    system = new ItemPickupSystem(itemsConfig, eventBus);
    world.addSystem(system);
  });

  function createPlayer(x: number, y: number): number {
    const e = world.createEntity();
    world.addComponent(e, TransformStore, { x, y, rotation: 0 });
    world.addComponent(e, PlayerTagStore, { speed: 200 });
    world.addComponent(e, HealthStore, { current: 70, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    world.addComponent(e, WeaponStore, {
      weaponType: 'pistol', damage: 10, fireCooldownMs: 200, fireCooldownTimer: 0,
      magazineSize: 12, ammoInMag: 6, reserveAmmo: 24, maxReserveAmmo: 48,
      reloadTimeMs: 1000, reloadTimer: 0, automatic: false,
      spread: 0, projectileSpeed: 500, range: 400,
      pellets: 1, isMelee: false, meleeRange: 0, meleeArc: 0, moveSpeedMultiplier: 1,
      isPiercing: false, isExplosive: false, explosionRadius: 0,
      explosionDamage: 0, isDeployable: false, deployableType: '',
    });
    world.addComponent(e, WeaponInventoryStore, { slots: [null, null, null, null], activeSlot: 0 });
    world.addComponent(e, GrenadeInventoryStore, { count: 2, cooldownTimer: 0, cooldownMs: 1000 });
    world.addComponent(e, CurrencyStore, { amount: 0 });
    return e;
  }

  function createItem(x: number, y: number, itemType: string): number {
    const e = world.createEntity();
    world.addComponent(e, TransformStore, { x, y, rotation: 0 });
    world.addComponent(e, ItemStore, { itemType, ttl: 30000 });
    return e;
  }

  function createZombie(x: number, y: number, hp: number, isBoss = false): number {
    const e = world.createEntity();
    world.addComponent(e, TransformStore, { x, y, rotation: 0 });
    world.addComponent(e, ZombieTagStore, {
      zombieType: isBoss ? 'brute' : 'standard',
      speed: 100, damage: 10, attackCooldownMs: 1000, attackCooldownTimer: 0,
      size: 12, lootValue: 10, explosionRadius: 0, explosionDamage: 0, isBoss,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [],
      knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0,
      boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(e, HealthStore, {
      current: hp, max: hp, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return e;
  }

  it('picks up item when player is within radius', () => {
    createPlayer(100, 100);
    const item = createItem(110, 110, 'ammo');

    world.update(16);

    // Item should be destroyed
    expect(ItemStore.get(item)).toBeUndefined();
  });

  it('does not pick up item when player is too far', () => {
    createPlayer(100, 100);
    const item = createItem(300, 300, 'ammo');

    world.update(16);

    // Item should still exist
    expect(ItemStore.get(item)).toBeDefined();
  });

  it('emits item:picked event on pickup', () => {
    const handler = vi.fn();
    eventBus.on('item:picked', handler);

    createPlayer(100, 100);
    createItem(105, 105, 'grenade');

    world.update(16);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      itemType: 'grenade',
      x: 105,
      y: 105,
    }));
  });

  it('ammo pickup refills reserve ammo', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'ammo');

    const weaponBefore = WeaponStore.get(player);
    const reserveBefore = weaponBefore?.reserveAmmo ?? 0;

    world.update(16);

    const weaponAfter = WeaponStore.get(player);
    expect(weaponAfter?.reserveAmmo).toBeGreaterThan(reserveBefore);
  });

  it('grenade pickup adds grenades', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'grenade');

    world.update(16);

    const grenadeInv = GrenadeInventoryStore.get(player);
    expect(grenadeInv?.count).toBe(3); // Was 2, picked up 1
  });

  it('medkit pickup heals player', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'medkit');

    world.update(16);

    const health = HealthStore.get(player);
    expect(health?.current).toBe(100); // Was 70, healed 50 → capped at max 100
  });

  it('medkit does not exceed max HP', () => {
    const player = createPlayer(100, 100);
    // Set HP to 90 (only 10 below max)
    const health = HealthStore.get(player);
    if (health) health.current = 90;

    createItem(105, 105, 'medkit');
    world.update(16);

    expect(HealthStore.get(player)?.current).toBe(100);
  });

  it('armor pickup grants shield up to the configured cap', () => {
    const player = createPlayer(100, 100);
    const armorCfg = itemsConfig.types['armor'];
    expect(armorCfg?.shieldAmount).toBeDefined();
    expect(armorCfg?.shieldMax).toBeDefined();

    createItem(105, 105, 'armor');
    world.update(16);

    const health = HealthStore.get(player);
    expect(health?.shield).toBe(armorCfg?.shieldAmount);
    expect(health?.shieldMax).toBe(armorCfg?.shieldMax);
  });

  it('armor stays on the ground when the shield is already full', () => {
    const player = createPlayer(100, 100);
    const shieldMax = itemsConfig.types['armor']?.shieldMax ?? 0;
    const health = HealthStore.get(player);
    if (health) health.shield = shieldMax;

    const item = createItem(105, 105, 'armor');
    world.update(16);

    // Item survives so a teammate who still needs armor can take it
    expect(ItemStore.get(item)).toBeDefined();
    expect(HealthStore.get(player)?.shield).toBe(shieldMax);
  });

  it('speed pickup grants a timed multiplier without touching base speed', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'speed');

    world.update(16);

    const duration = itemsConfig.types['speed']?.durationMs ?? 8000;
    // The base stat must stay untouched — movement composes base * multiplier.
    expect(PlayerTagStore.get(player)?.speed).toBe(200);
    expect(getSpeedMultiplier(player)).toBe(1.5);
    expect(BuffsStore.get(player)?.speedTimerMs).toBe(duration);
  });

  it('speed buff expires on the simulation clock, not a wall-clock timer', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'speed');
    world.update(16);

    const duration = itemsConfig.types['speed']?.durationMs ?? 8000;
    const tick = new BuffTickSystem();

    tick.update(world, duration - 100);
    expect(getSpeedMultiplier(player)).toBe(1.5);

    tick.update(world, 100);
    expect(getSpeedMultiplier(player)).toBe(1);
    expect(PlayerTagStore.get(player)?.speed).toBe(200);
  });

  it('a second pickup refreshes the duration instead of stacking', () => {
    const player = createPlayer(100, 100);
    createItem(105, 105, 'speed');
    world.update(16);

    const duration = itemsConfig.types['speed']?.durationMs ?? 8000;
    const tick = new BuffTickSystem();
    tick.update(world, duration / 2);

    // Second pickup while the first is still running
    createItem(105, 105, 'speed');
    world.update(16);

    // Multiplier must not compound (the old setTimeout version captured the
    // already-boosted value as "base" and never restored it correctly).
    expect(getSpeedMultiplier(player)).toBe(1.5);
    expect(BuffsStore.get(player)?.speedTimerMs).toBe(duration);
  });

  it('grenade pickup does not exceed maxCount', () => {
    const player = createPlayer(100, 100);
    const grenadeInv = GrenadeInventoryStore.get(player);
    if (grenadeInv) grenadeInv.count = 6; // maxCount (from game.json)

    const item = createItem(105, 105, 'grenade');
    world.update(16);

    expect(grenadeInv?.count).toBe(6); // Not increased
    expect(ItemStore.get(item)).toBeDefined(); // Item NOT picked up
  });

  it('grenade pickup clamps to maxCount', () => {
    const player = createPlayer(100, 100);
    const grenadeInv = GrenadeInventoryStore.get(player);
    if (grenadeInv) grenadeInv.count = 5; // one below max

    createItem(105, 105, 'grenade');
    world.update(16);

    expect(grenadeInv?.count).toBe(6); // capped at maxCount
  });

  it('only one player picks up each item', () => {
    const handler = vi.fn();
    eventBus.on('item:picked', handler);

    createPlayer(100, 100);
    createPlayer(105, 105);
    createItem(102, 102, 'ammo');

    world.update(16);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  describe('coins pickup', () => {
    it('grants the base currency amount at wave 1 (no growth applied)', () => {
      const player = createPlayer(100, 100);
      const baseAmount = itemsConfig.types['coins']?.currencyAmount ?? 0;
      expect(baseAmount).toBeGreaterThan(0);

      createItem(105, 105, 'coins');
      world.update(16);

      // ItemPickupSystem defaults to wave 1 until wave:stateChanged fires.
      expect(CurrencyStore.get(player)?.amount).toBe(baseAmount);
    });

    it('scales the currency amount by the shared wave loot-growth factor on later waves', () => {
      const player = createPlayer(100, 100);
      const baseAmount = itemsConfig.types['coins']?.currencyAmount ?? 0;

      eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 10 });
      createItem(105, 105, 'coins');
      world.update(16);

      const factor = lootWaveFactor(10, waveConfig.lootGrowthPerWave);
      expect(CurrencyStore.get(player)?.amount).toBe(Math.round(baseAmount * factor));
      // Sanity: at wave 10 with a positive growth rate, the factor actually grew.
      expect(factor).toBeGreaterThan(1);
    });
  });

  describe('damage_boost pickup', () => {
    it('grants a timed outgoing-damage multiplier without touching weapon.damage', () => {
      const player = createPlayer(100, 100);
      const cfg = itemsConfig.types['damage_boost'];
      expect(cfg?.damageMultiplier).toBeDefined();
      expect(cfg?.durationMs).toBeDefined();

      createItem(105, 105, 'damage_boost');
      world.update(16);

      expect(getDamageMultiplier(player)).toBe(cfg?.damageMultiplier);
      expect(BuffsStore.get(player)?.damageTimerMs).toBe(cfg?.durationMs);
      // Weapon's base damage stat is never mutated — only the buff carries the boost.
      expect(WeaponStore.get(player)?.damage).toBe(10);
    });

    it('expires on the simulation clock and reverts the multiplier to 1', () => {
      const player = createPlayer(100, 100);
      createItem(105, 105, 'damage_boost');
      world.update(16);

      const duration = itemsConfig.types['damage_boost']?.durationMs ?? 10000;
      const tick = new BuffTickSystem();

      // Split across two ticks: a single huge dt could expire a just-applied
      // buff inside the same update, which would hide an off-by-one in the
      // countdown logic.
      tick.update(world, duration - 100);
      expect(getDamageMultiplier(player)).toBe(itemsConfig.types['damage_boost']?.damageMultiplier);

      tick.update(world, 100);
      expect(getDamageMultiplier(player)).toBe(1);
    });
  });

  describe('nuke pickup', () => {
    it('damages zombies in radius with linear falloff, spares bosses, and emits explosion:visual', () => {
      createPlayer(100, 100);

      const nukeCfg = itemsConfig.types['nuke'];
      const radius = nukeCfg?.nukeRadius ?? 0;
      const maxDamage = nukeCfg?.nukeDamage ?? 0;
      expect(radius).toBeGreaterThan(0);
      expect(maxDamage).toBeGreaterThan(0);

      const centerZombie = createZombie(105, 105, 1000); // dist 0 -> full damage
      const halfDist = radius * 0.5;
      const midZombie = createZombie(105 + halfDist, 105, 1000); // dist = radius/2
      const farZombie = createZombie(105 + radius + 50, 105, 1000); // outside radius
      const boss = createZombie(105, 105, 1000, true); // dist 0, but boss -> immune

      const explosionHandler = vi.fn();
      eventBus.on('explosion:visual', explosionHandler);

      createItem(105, 105, 'nuke');
      world.update(16);

      expect(HealthStore.get(centerZombie)?.current).toBe(1000 - maxDamage);

      const expectedMidDamage = Math.round(maxDamage * (1 - EXPLOSION_EDGE_FALLOFF * 0.5));
      expect(HealthStore.get(midZombie)?.current).toBe(1000 - expectedMidDamage);

      expect(HealthStore.get(farZombie)?.current).toBe(1000); // untouched
      expect(HealthStore.get(boss)?.current).toBe(1000); // bosses are immune

      expect(explosionHandler).toHaveBeenCalledWith(
        expect.objectContaining({ x: 105, y: 105, radius }),
      );
    });

    it('does not damage the picking player', () => {
      const player = createPlayer(105, 105);
      createItem(105, 105, 'nuke');
      world.update(16);

      expect(HealthStore.get(player)?.current).toBe(70); // unchanged from setup
    });
  });
});

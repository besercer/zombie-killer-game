import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Currency } from '../components/currency';
import { CurrencyStore } from '../components/currency';
import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { ZombieManager } from '../entities/zombie';

import type { ItemSpawnSystem } from './item-spawn-system';
import { ZombieDeathSystem } from './zombie-death-system';

const STANDARD_CONFIG = {
  hp: 100, speed: 80, damage: 10, attackCooldown: 1.0, size: 16, lootValue: 10, dropChance: 0, dropTable: [],
};

describe('ZombieDeathSystem', () => {
  let world: World;
  let zombieManager: ZombieManager;
  let system: ZombieDeathSystem;
  let eventBus: EventBus;
  let itemSpawnSystem: ItemSpawnSystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(CurrencyStore);

    zombieManager = new ZombieManager(world);
    eventBus = new EventBus();
    // Stub — item creation itself is covered by item-spawn-system.test.ts.
    itemSpawnSystem = { trySpawnKillDrop: vi.fn() } as unknown as ItemSpawnSystem;
    system = new ZombieDeathSystem(zombieManager, itemSpawnSystem, eventBus);
  });

  function createPlayer(x: number, y: number): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(entity, CurrencyStore, { amount: 0 });
    return entity;
  }

  function spawnZombie(hp = 100): number {
    const id = zombieManager.spawn({
      x: 100, y: 100, zombieType: 'standard', config: { ...STANDARD_CONFIG, hp },
    });
    return id as number;
  }

  function killZombie(zombieId: number): void {
    const health = HealthStore.get(zombieId) as Health;
    health.current = 0;
  }

  it('detects dead zombie and starts death timer', () => {
    spawnZombie();
    const zombieId = spawnZombie();
    killZombie(zombieId);

    system.update(world, 16);

    expect(system.dyingCount).toBe(1);
    expect(zombieManager.activeCount).toBe(2); // Not despawned yet
  });

  it('despawns zombie after 300ms death delay', () => {
    const zombieId = spawnZombie();
    killZombie(zombieId);

    // Start death timer
    system.update(world, 16);
    expect(zombieManager.activeCount).toBe(1);

    // Not yet (284ms remaining)
    system.update(world, 200);
    expect(zombieManager.activeCount).toBe(1);

    // Now past 300ms total
    system.update(world, 100);
    expect(zombieManager.activeCount).toBe(0);
    expect(system.dyingCount).toBe(0);
  });

  it('awards loot to player on zombie death', () => {
    const player = createPlayer(500, 500);
    const zombieId = spawnZombie();
    killZombie(zombieId);

    system.update(world, 16);

    const currency = CurrencyStore.get(player) as Currency;
    expect(currency.amount).toBe(10);
  });

  it('awards loot only once per zombie death', () => {
    const player = createPlayer(500, 500);
    const zombieId = spawnZombie();
    killZombie(zombieId);

    system.update(world, 16);
    system.update(world, 16);
    system.update(world, 16);

    const currency = CurrencyStore.get(player) as Currency;
    expect(currency.amount).toBe(10); // Not 30
  });

  it('awards loot to all players', () => {
    const player1 = createPlayer(100, 100);
    const player2 = createPlayer(900, 900);
    const zombieId = spawnZombie();
    killZombie(zombieId);

    system.update(world, 16);

    const c1 = CurrencyStore.get(player1) as Currency;
    const c2 = CurrencyStore.get(player2) as Currency;
    expect(c1.amount).toBe(10);
    expect(c2.amount).toBe(10);
  });

  it('emits zombie:died event with entity and loot value', () => {
    const callback = vi.fn();
    eventBus.on('zombie:died', callback);

    const zombieId = spawnZombie();
    killZombie(zombieId);

    system.update(world, 16);

    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: zombieId, lootValue: 10 }),
    );
  });

  it('handles multiple zombie deaths in same tick', () => {
    const player = createPlayer(500, 500);
    const z1 = spawnZombie();
    const z2 = spawnZombie();
    killZombie(z1);
    killZombie(z2);

    system.update(world, 16);

    expect(system.dyingCount).toBe(2);
    const currency = CurrencyStore.get(player) as Currency;
    expect(currency.amount).toBe(20); // 10 + 10
  });

  it('different loot values from different zombie types', () => {
    const player = createPlayer(500, 500);

    // Spawn a tank zombie with higher loot
    const tankId = zombieManager.spawn({
      x: 200, y: 200, zombieType: 'tank',
      config: { hp: 500, speed: 40, damage: 25, attackCooldown: 1.5, size: 24, lootValue: 50, dropChance: 0, dropTable: [] },
    }) as number;

    const tankHealth = HealthStore.get(tankId) as Health;
    tankHealth.current = 0;

    system.update(world, 16);

    const currency = CurrencyStore.get(player) as Currency;
    expect(currency.amount).toBe(50);
  });

  it('alive zombies are not processed', () => {
    createPlayer(500, 500);
    spawnZombie(); // Alive zombie

    system.update(world, 16);

    expect(system.dyingCount).toBe(0);
  });

  // ── Exploding Zombie Tests ──

  describe('reset()', () => {
    it('clears dying queue and despawns all dying zombies', () => {
      const z1 = spawnZombie();
      const z2 = spawnZombie();
      killZombie(z1);
      killZombie(z2);

      // Start death timers
      system.update(world, 16);
      expect(system.dyingCount).toBe(2);
      expect(zombieManager.activeCount).toBe(2); // Still alive during death delay

      system.reset();

      expect(system.dyingCount).toBe(0);
      expect(zombieManager.activeCount).toBe(0); // All despawned
    });

    it('works when no zombies are dying', () => {
      spawnZombie(); // Alive zombie, not dying
      system.reset();
      expect(system.dyingCount).toBe(0);
    });
  });

  describe('exploding zombie', () => {
    const EXPLODING_CONFIG = {
      hp: 60, speed: 100, damage: 8, attackCooldown: 1.0,
      size: 16, lootValue: 20, explosionRadius: 96, explosionDamage: 80, dropChance: 0, dropTable: [],
    };

    function spawnExploding(x: number, y: number, hp = 60): number {
      const id = zombieManager.spawn({
        x, y, zombieType: 'exploding', config: { ...EXPLODING_CONFIG, hp },
      });
      return id as number;
    }

    it('deals area damage to player within radius on death', () => {
      const player = createPlayer(150, 100); // 50px from zombie at (100,100)
      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);

      const health = HealthStore.get(player) as Health;
      // 50px distance, radius=96 → falloff = 1 - 0.75*(50/96) ≈ 0.609
      // damage = round(80 * 0.609) = 49
      expect(health.current).toBeLessThan(100);
      expect(health.current).toBeGreaterThan(0);
    });

    it('does not damage player outside explosion radius', () => {
      const player = createPlayer(300, 100); // 200px from zombie at (100,100)
      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);

      const health = HealthStore.get(player) as Health;
      expect(health.current).toBe(100); // No damage
    });

    it('deals full damage at center (distance 0)', () => {
      // Player at same position as zombie
      const player = createPlayer(100, 100);
      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);

      const health = HealthStore.get(player) as Health;
      // Distance 0 → falloff = 1.0 → damage = 80
      expect(health.current).toBe(20); // 100 - 80
    });

    it('damages other zombies in radius (chain reaction setup)', () => {
      const nearbyZombie = spawnZombie(100); // Standard zombie at (100,100)
      // Move nearby zombie close
      const nearbyTransform = TransformStore.get(nearbyZombie);
      if (nearbyTransform) {
        nearbyTransform.x = 130;
        nearbyTransform.y = 100;
      }

      const exploder = spawnExploding(100, 100);
      killZombie(exploder);

      system.update(world, 16);

      // Nearby zombie should take damage (30px away, within 96px radius)
      const nearbyHealth = HealthStore.get(nearbyZombie) as Health;
      expect(nearbyHealth.current).toBeLessThan(100);
    });

    it('chain reaction: exploding zombie kills another exploding zombie', () => {
      // Two exploding zombies close together
      const exploder1 = spawnExploding(100, 100);
      const exploder2 = spawnExploding(130, 100, 30); // Low HP, close to exploder1

      killZombie(exploder1);

      // First tick: exploder1 explodes, damages exploder2
      system.update(world, 16);

      const health2 = HealthStore.get(exploder2) as Health;
      // 30px distance → falloff = 1 - 0.75*(30/96) ≈ 0.766 → damage = round(80*0.766) = 61
      // 30 HP - 61 = dead
      expect(health2.current).toBeLessThanOrEqual(0);

      // Second tick: exploder2 detected as dead, enters dying list and explodes
      system.update(world, 16);
      expect(system.dyingCount).toBe(2);
    });

    it('does not damage the exploding zombie itself', () => {
      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);

      // The zombie is already dead (hp=0), explosion should not re-damage
      const health = HealthStore.get(zombieId) as Health;
      expect(health.current).toBe(0);
    });

    it('emits explosion:visual event', () => {
      const explosionCb = vi.fn();
      eventBus.on('explosion:visual', explosionCb);

      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);

      expect(explosionCb).toHaveBeenCalledWith({ x: 100, y: 100, radius: 96 });
    });

    it('standard zombie does not trigger explosion', () => {
      const player = createPlayer(110, 100); // Very close
      const zombieId = spawnZombie();
      killZombie(zombieId);

      system.update(world, 16);

      const health = HealthStore.get(player) as Health;
      expect(health.current).toBe(100); // No explosion damage
    });

    it('explosion triggers only once per dying zombie', () => {
      const explosionCb = vi.fn();
      eventBus.on('explosion:visual', explosionCb);

      const zombieId = spawnExploding(100, 100);
      killZombie(zombieId);

      system.update(world, 16);
      system.update(world, 16);
      system.update(world, 16);

      expect(explosionCb).toHaveBeenCalledTimes(1);
    });
  });

  // ── Item Drops ──
  // Item creation itself lives in ItemSpawnSystem.trySpawnKillDrop (tested in
  // item-spawn-system.test.ts) — here we only verify ZombieDeathSystem delegates.

  describe('item drops', () => {
    it('delegates to ItemSpawnSystem.trySpawnKillDrop with the death position and drop config', () => {
      const id = zombieManager.spawn({
        x: 100, y: 100, zombieType: 'tank',
        config: { ...STANDARD_CONFIG, dropChance: 1, dropTable: ['medkit'] },
      }) as number;
      const health = HealthStore.get(id);
      if (health) health.current = 0;

      system.update(world, 16);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(itemSpawnSystem.trySpawnKillDrop).toHaveBeenCalledWith(world, 100, 100, 1, ['medkit']);
    });

    it('still delegates when dropChance is 0 (ItemSpawnSystem owns the no-op)', () => {
      const id = zombieManager.spawn({
        x: 100, y: 100, zombieType: 'standard',
        config: { ...STANDARD_CONFIG, dropChance: 0, dropTable: ['ammo'] },
      }) as number;
      const health = HealthStore.get(id);
      if (health) health.current = 0;

      system.update(world, 16);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(itemSpawnSystem.trySpawnKillDrop).toHaveBeenCalledWith(world, 100, 100, 0, ['ammo']);
    });
  });
});

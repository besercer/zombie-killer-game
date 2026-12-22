import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import type { Transform } from '../components/transform';
import { TransformStore } from '../components/transform';
import type { ZombieTag } from '../components/zombie-tag';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { ZombieManager } from './zombie';

const STANDARD_CONFIG = {
  hp: 100,
  speed: 80,
  damage: 10,
  attackCooldown: 1.0,
  size: 16,
  lootValue: 10,
  dropChance: 0,
  dropTable: []as string[],
};

describe('ZombieManager', () => {
  let world: World;
  let manager: ZombieManager;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);

    manager = new ZombieManager(world);
  });

  it('spawns a zombie with correct components', () => {
    const id = manager.spawn({
      x: 100, y: 200, zombieType: 'standard', config: STANDARD_CONFIG,
    });
    expect(id).toBeDefined();
    const entityId = id as number;

    const transform = TransformStore.get(entityId) as Transform;
    expect(transform.x).toBe(100);
    expect(transform.y).toBe(200);

    const health = HealthStore.get(entityId) as Health;
    expect(health.current).toBe(100);
    expect(health.max).toBe(100);

    const zombie = ZombieTagStore.get(entityId) as ZombieTag;
    expect(zombie.zombieType).toBe('standard');
    expect(zombie.speed).toBe(80);
    expect(zombie.damage).toBe(10);
    expect(zombie.attackCooldownMs).toBe(1000);
    expect(zombie.lootValue).toBe(10);
    expect(zombie.explosionRadius).toBe(0);
    expect(zombie.explosionDamage).toBe(0);
  });

  it('tracks active count', () => {
    expect(manager.activeCount).toBe(0);

    manager.spawn({ x: 0, y: 0, zombieType: 'standard', config: STANDARD_CONFIG });
    manager.spawn({ x: 50, y: 50, zombieType: 'standard', config: STANDARD_CONFIG });

    expect(manager.activeCount).toBe(2);
  });

  it('despawns and returns to pool', () => {
    const id = manager.spawn({
      x: 0, y: 0, zombieType: 'standard', config: STANDARD_CONFIG,
    });
    expect(id).toBeDefined();
    const entityId = id as number;

    const availBefore = manager.availableCount;
    manager.despawn(entityId);

    expect(manager.activeCount).toBe(0);
    expect(manager.availableCount).toBe(availBefore + 1);
  });

  it('resets zombie values on despawn and respawn', () => {
    const id1 = manager.spawn({
      x: 100, y: 200, zombieType: 'tank',
      config: { ...STANDARD_CONFIG, hp: 500, speed: 40, damage: 25, size: 24 },
    });
    expect(id1).toBeDefined();
    const entityId1 = id1 as number;

    // Simulate zombie taking damage
    const health1 = HealthStore.get(entityId1) as Health;
    health1.current = 10;

    manager.despawn(entityId1);

    // Respawn as standard — values should be fresh
    const id2 = manager.spawn({
      x: 300, y: 400, zombieType: 'standard', config: STANDARD_CONFIG,
    });
    expect(id2).toBeDefined();
    const entityId2 = id2 as number;

    const zombie2 = ZombieTagStore.get(entityId2) as ZombieTag;
    expect(zombie2.speed).toBe(80);
    expect(zombie2.damage).toBe(10);
    expect(zombie2.attackCooldownTimer).toBe(0);
  });

  it('applies different configs for different zombie types', () => {
    const fastConfig = {
      hp: 50, speed: 180, damage: 8, attackCooldown: 0.8, size: 14, lootValue: 15, dropChance: 0, dropTable: []as string[],
    };

    const id = manager.spawn({ x: 0, y: 0, zombieType: 'fast', config: fastConfig });
    expect(id).toBeDefined();
    const entityId = id as number;

    const zombie = ZombieTagStore.get(entityId) as ZombieTag;
    expect(zombie.speed).toBe(180);
    expect(zombie.damage).toBe(8);
    expect(zombie.attackCooldownMs).toBe(800);

    const health = HealthStore.get(entityId) as Health;
    expect(health.max).toBe(50);
  });

  it('sets explosion fields from config for exploding type', () => {
    const explodingConfig = {
      hp: 60, speed: 100, damage: 8, attackCooldown: 1.0,
      size: 16, lootValue: 20, explosionRadius: 96, explosionDamage: 80, dropChance: 0, dropTable: []as string[],
    };

    const id = manager.spawn({
      x: 0, y: 0, zombieType: 'exploding', config: explodingConfig,
    });
    expect(id).toBeDefined();
    const entityId = id as number;

    const zombie = ZombieTagStore.get(entityId) as ZombieTag;
    expect(zombie.zombieType).toBe('exploding');
    expect(zombie.explosionRadius).toBe(96);
    expect(zombie.explosionDamage).toBe(80);
  });

  it('despawnAll clears all active zombies and returns them to pool', () => {
    const availBefore = manager.availableCount;

    manager.spawn({ x: 10, y: 20, zombieType: 'standard', config: STANDARD_CONFIG });
    manager.spawn({ x: 30, y: 40, zombieType: 'standard', config: STANDARD_CONFIG });
    manager.spawn({ x: 50, y: 60, zombieType: 'standard', config: STANDARD_CONFIG });

    expect(manager.activeCount).toBe(3);
    expect(manager.availableCount).toBe(availBefore - 3);

    manager.despawnAll();

    expect(manager.activeCount).toBe(0);
    expect(manager.availableCount).toBe(availBefore);
  });

  it('despawnAll works when no zombies are active', () => {
    expect(manager.activeCount).toBe(0);
    manager.despawnAll(); // Should not throw
    expect(manager.activeCount).toBe(0);
  });

  it('resets explosion fields on pool return and respawn', () => {
    const explodingConfig = {
      hp: 60, speed: 100, damage: 8, attackCooldown: 1.0,
      size: 16, lootValue: 20, explosionRadius: 96, explosionDamage: 80, dropChance: 0, dropTable: []as string[],
    };

    const id1 = manager.spawn({
      x: 0, y: 0, zombieType: 'exploding', config: explodingConfig,
    }) as number;

    manager.despawn(id1);

    // Respawn as standard — explosion fields should be 0
    const id2 = manager.spawn({
      x: 0, y: 0, zombieType: 'standard', config: STANDARD_CONFIG,
    }) as number;

    const zombie = ZombieTagStore.get(id2) as ZombieTag;
    expect(zombie.explosionRadius).toBe(0);
    expect(zombie.explosionDamage).toBe(0);
  });

  it('defaults countsTowardWave to true and honours an explicit false (#611)', () => {
    const budgeted = manager.spawn({
      x: 0, y: 0, zombieType: 'standard', config: STANDARD_CONFIG,
    }) as number;
    expect((ZombieTagStore.get(budgeted) as ZombieTag).countsTowardWave).toBe(true);

    const bonus = manager.spawn({
      x: 0, y: 0, zombieType: 'spawnling', config: STANDARD_CONFIG, countsTowardWave: false,
    }) as number;
    expect((ZombieTagStore.get(bonus) as ZombieTag).countsTowardWave).toBe(false);
  });

  it('never lets a recycled tag keep a bonus-spawn flag (#611)', () => {
    // A pooled tag that kept countsTowardWave: false would make a budgeted
    // zombie's death invisible to the wave counter — the wave would never end.
    const bonus = manager.spawn({
      x: 0, y: 0, zombieType: 'spawnling', config: STANDARD_CONFIG, countsTowardWave: false,
    }) as number;
    manager.despawn(bonus);

    const recycled = manager.spawn({
      x: 0, y: 0, zombieType: 'standard', config: STANDARD_CONFIG,
    }) as number;
    expect((ZombieTagStore.get(recycled) as ZombieTag).countsTowardWave).toBe(true);
  });
});

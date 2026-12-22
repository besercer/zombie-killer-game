import { gameConfig } from '@shared/config';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Hazard } from '../components/hazard';
import { HazardStore } from '../components/hazard';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { HazardSystem } from './hazard-system';

const { dps, tickIntervalMs } = gameConfig.poisonPuddle;
const TICK_DAMAGE = (dps * tickIntervalMs) / 1000;

function makeHazard(overrides: Partial<Hazard> = {}): Hazard {
  return {
    x: 100,
    y: 100,
    radius: 64,
    dps,
    ...overrides,
  };
}

function makeZombieTag(overrides: Partial<ZombieTag> = {}): ZombieTag {
  return {
    zombieType: 'standard',
    speed: 100,
    damage: 10,
    attackCooldownMs: 1000,
    attackCooldownTimer: 0,
    size: 14,
    lootValue: 10,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: false,
    stunTimer: 0,
    originalSpeed: 100,
    dropChance: 0,
    dropTable: [],
    knockbackVx: 0,
    knockbackVy: 0,
    boltCooldownMs: 0,
    boltCooldownTimer: 0,
    boltSpeed: 0,
    boltDamage: 0,
    boltRange: 0,
    ...overrides,
  };
}

function makeHealth(current = 100) {
  return {
    current, max: 100, iFrameTimer: 0, iFrameDuration: 0,
    damageFlashTimer: 0, damageFlashDuration: 0,
  };
}

describe('HazardSystem', () => {
  let world: World;
  let system: HazardSystem;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(HazardStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ZombieTagStore);
    system = new HazardSystem();
  });

  function makeHazardEntity(overrides: Partial<Hazard> = {}) {
    const entity = world.createEntity();
    world.addComponent(entity, HazardStore, makeHazard(overrides));
    return entity;
  }

  function makePlayer(x: number, y: number, hp = 100) {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, makeHealth(hp));
    return entity;
  }

  function makeZombie(x: number, y: number, hp = 100) {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, makeZombieTag());
    world.addComponent(entity, HealthStore, makeHealth(hp));
    return entity;
  }

  it('does not damage before the configured tick interval elapses', () => {
    makeHazardEntity();
    const player = makePlayer(100, 100);

    system.update(world, tickIntervalMs - 1);

    expect(HealthStore.get(player)?.current).toBe(100);
  });

  it('damages the player exactly dps * tickIntervalMs / 1000 per tick', () => {
    makeHazardEntity();
    const player = makePlayer(100, 100);

    system.update(world, tickIntervalMs);

    expect(HealthStore.get(player)?.current).toBe(100 - TICK_DAMAGE);
  });

  it('does not apply a second tick of damage within the same window', () => {
    makeHazardEntity();
    const player = makePlayer(100, 100);

    system.update(world, tickIntervalMs);
    const afterFirst = HealthStore.get(player)?.current;
    system.update(world, 1);

    expect(HealthStore.get(player)?.current).toBe(afterFirst);
  });

  it('ticks again after a second full interval, not a dt-scaled trickle', () => {
    makeHazardEntity();
    const player = makePlayer(100, 100);

    system.update(world, tickIntervalMs);
    expect(HealthStore.get(player)?.current).toBe(100 - TICK_DAMAGE);

    system.update(world, tickIntervalMs);
    expect(HealthStore.get(player)?.current).toBe(100 - TICK_DAMAGE * 2);
  });

  it('does not damage a player standing outside the radius', () => {
    makeHazardEntity({ x: 0, y: 0, radius: 64 });
    const farPlayer = makePlayer(500, 0);

    system.update(world, tickIntervalMs);

    expect(HealthStore.get(farPlayer)?.current).toBe(100);
  });

  it('never damages zombies, even standing directly in the puddle', () => {
    makeHazardEntity({ x: 0, y: 0, radius: 64 });
    const zombie = makeZombie(10, 10);

    system.update(world, tickIntervalMs * 3);

    expect(HealthStore.get(zombie)?.current).toBe(100);
  });

  it('a hazard without ttlMs never expires', () => {
    const entity = makeHazardEntity();

    system.update(world, tickIntervalMs * 100);
    world.update(0); // flush any pending destroys

    expect(HazardStore.has(entity)).toBe(true);
  });

  it('a hazard with ttlMs counts down and destroys its entity at 0', () => {
    const entity = makeHazardEntity({ ttlMs: 1000 });

    system.update(world, 999);
    expect(world.isAlive(entity)).toBe(true);

    system.update(world, 1);
    // destroyEntity() is deferred — flush to see the effect
    world.update(0);

    expect(world.isAlive(entity)).toBe(false);
  });

  it('reset() clears cadence timers so the next tick starts a fresh window', () => {
    makeHazardEntity();
    const player = makePlayer(100, 100);
    system.update(world, tickIntervalMs - 10); // partial progress toward first tick

    system.reset();
    system.update(world, 5); // would have ticked without reset (5 >= -5 remaining)

    expect(HealthStore.get(player)?.current).toBe(100);
  });
});

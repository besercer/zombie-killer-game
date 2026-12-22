import { gameConfig } from '@shared/config';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthStore } from '../components/health';
import type { LightSource } from '../components/light-source';
import { LightSourceStore } from '../components/light-source';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { BrokenLightSparkSystem } from './broken-light-spark-system';

const { sparkDamage, sparkRadius, sparkIntervalMs } = gameConfig.brokenLight;

function makeLight(overrides: Partial<LightSource> = {}): LightSource {
  return {
    tileX: 5, tileY: 5,
    worldX: 100, worldY: 100,
    radius: 120,
    active: true,
    interactable: false,
    type: 'wall_lamp',
    flicker: 0.85,
    glowColor: 0xffffff,
    broken: true,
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

describe('BrokenLightSparkSystem', () => {
  let world: World;
  let system: BrokenLightSparkSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(LightSourceStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ZombieTagStore);
    eventBus = new EventBus();
    system = new BrokenLightSparkSystem(eventBus);
    // Wave must be ACTIVE for the hazard to tick (matches ItemSpawnSystem convention).
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });
  });

  function makeLightEntity(overrides: Partial<LightSource> = {}) {
    const entity = world.createEntity();
    world.addComponent(entity, LightSourceStore, makeLight(overrides));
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

  it('does not spark before the configured interval elapses', () => {
    makeLightEntity();
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs - 1);

    expect(HealthStore.get(player)?.current).toBe(100);
  });

  it('sparks exactly once when the interval elapses', () => {
    makeLightEntity();
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs);

    expect(HealthStore.get(player)?.current).toBe(100 - sparkDamage);
  });

  it('does not spark a second time within the same interval window', () => {
    makeLightEntity();
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs);
    const afterFirst = HealthStore.get(player)?.current;
    system.update(world, 1);

    expect(HealthStore.get(player)?.current).toBe(afterFirst);
  });

  it('timer resets correctly — sparks again after a second full interval', () => {
    makeLightEntity();
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs);
    expect(HealthStore.get(player)?.current).toBe(100 - sparkDamage);

    system.update(world, sparkIntervalMs);
    expect(HealthStore.get(player)?.current).toBe(100 - sparkDamage * 2);
  });

  it('damages players and zombies inside the radius', () => {
    makeLightEntity({ worldX: 0, worldY: 0 });
    const player = makePlayer(sparkRadius - 5, 0);
    const zombie = makeZombie(0, sparkRadius - 5);

    system.update(world, sparkIntervalMs);

    expect(HealthStore.get(player)?.current).toBe(100 - sparkDamage);
    expect(HealthStore.get(zombie)?.current).toBe(100 - sparkDamage);
  });

  it('does not damage entities outside the radius', () => {
    makeLightEntity({ worldX: 0, worldY: 0 });
    const farPlayer = makePlayer(sparkRadius + 500, 0);
    const farZombie = makeZombie(0, sparkRadius + 500);

    system.update(world, sparkIntervalMs);

    expect(HealthStore.get(farPlayer)?.current).toBe(100);
    expect(HealthStore.get(farZombie)?.current).toBe(100);
  });

  it('a non-broken light never sparks', () => {
    makeLightEntity({ broken: false });
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs * 5);

    expect(HealthStore.get(player)?.current).toBe(100);
  });

  it('does not tick while the wave is not ACTIVE (PREP/COMPLETE)', () => {
    eventBus.emit('wave:stateChanged', { newState: 'PREP', waveNumber: 2 });
    makeLightEntity();
    const player = makePlayer(100, 100);

    system.update(world, sparkIntervalMs * 5);

    expect(HealthStore.get(player)?.current).toBe(100);
  });

  it('emits light:sparked per spark', () => {
    makeLightEntity({ worldX: 42, worldY: 24 });
    const handler = vi.fn();
    eventBus.on('light:sparked', handler);

    system.update(world, sparkIntervalMs);

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ x: 42, y: 24, radius: sparkRadius }),
    );
  });

  it('does nothing while disabled — how multiplayer switches it off', () => {
    // setupLobby disables this system (and HealthSystem, HazardSystem) in MP so
    // damage stays server-authoritative; the World skips disabled systems.
    makeLightEntity({ worldX: 100, worldY: 100 });
    const player = makePlayer(100, 100);
    const handler = vi.fn();
    eventBus.on('light:sparked', handler);

    world.addSystem(system);
    system.enabled = false;
    world.update(sparkIntervalMs * 3);

    expect(HealthStore.get(player)?.current).toBe(100);
    expect(handler).not.toHaveBeenCalled();

    system.enabled = true;
    world.update(sparkIntervalMs);
    expect(HealthStore.get(player)?.current).toBeLessThan(100);
  });

  it('reset() clears active flag and per-light timers', () => {
    makeLightEntity();
    const player = makePlayer(100, 100);
    system.update(world, sparkIntervalMs - 10); // partial progress toward first spark

    system.reset();
    // Wave is no longer marked active after reset, so no spark even past the interval.
    system.update(world, sparkIntervalMs * 2);

    expect(HealthStore.get(player)?.current).toBe(100);
  });
});

import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Deployable } from '../components/deployable';
import { DeployableStore } from '../components/deployable';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { DeployableSystem } from './deployable-system';

function makeDeployable(overrides: Partial<Deployable> = {}): Deployable {
  return {
    deployableType: 'mine',
    trigger: 'proximity',
    radius: 80,
    duration: 0,
    damage: 100,
    ownerId: 0,
    fuseTimer: 0,
    inFlight: false,
    vx: 0,
    vy: 0,
    distanceTraveled: 0,
    maxRange: 300,
    aliveTimer: 0,
    ...overrides,
  };
}

function makeZombieTag(overrides: Partial<import('../components/zombie-tag').ZombieTag> = {}): import('../components/zombie-tag').ZombieTag {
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

describe('DeployableSystem', () => {
  let world: World;
  let system: DeployableSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(DeployableStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);
    eventBus = new EventBus();
    system = new DeployableSystem(eventBus);
  });

  it('handles flight phase — moves by vx/vy and tracks distance', () => {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(entity, DeployableStore, makeDeployable({
      inFlight: true,
      vx: 300,
      vy: 0,
      distanceTraveled: 0,
      maxRange: 500,
    }));

    // dt = 100ms → 0.1s, dx = 300 * 0.1 = 30
    system.update(world, 100);

    const t = TransformStore.get(entity);
    if (!t) throw new Error('expected Transform');
    expect(t.x).toBeCloseTo(130);
    expect(t.y).toBeCloseTo(100);

    const d = DeployableStore.get(entity);
    if (!d) throw new Error('expected Deployable');
    expect(d.distanceTraveled).toBeCloseTo(30);
    expect(d.inFlight).toBe(true);
  });

  it('lands when maxRange exceeded during flight', () => {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 0, y: 0, rotation: 0 });
    world.addComponent(entity, DeployableStore, makeDeployable({
      inFlight: true,
      vx: 1000,
      vy: 0,
      distanceTraveled: 290,
      maxRange: 300,
    }));

    // dt = 100ms → distance += 100, total 390 > 300
    system.update(world, 100);

    const d = DeployableStore.get(entity);
    if (!d) throw new Error('expected Deployable');
    expect(d.inFlight).toBe(false);
    expect(d.vx).toBe(0);
    expect(d.vy).toBe(0);
  });

  it('auto-despawns after MAX_ALIVE_MS (30_000ms)', () => {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 0, y: 0, rotation: 0 });
    world.addComponent(entity, DeployableStore, makeDeployable({
      aliveTimer: 30_001,
    }));

    world.addSystem(system);
    world.update(16);

    // Entity should be destroyed (flushed via world.update)
    expect(world.isAlive(entity)).toBe(false);
  });

  it('proximity trigger fires when zombie within radius', () => {
    const deployEntity = world.createEntity();
    world.addComponent(deployEntity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(deployEntity, DeployableStore, makeDeployable({
      trigger: 'proximity',
      radius: 50,
      deployableType: 'mine',
      damage: 100,
    }));

    const zombieEntity = world.createEntity();
    world.addComponent(zombieEntity, TransformStore, { x: 120, y: 100, rotation: 0 });
    world.addComponent(zombieEntity, ZombieTagStore, makeZombieTag());
    world.addComponent(zombieEntity, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    const explodedHandler = vi.fn();
    eventBus.on('grenade:exploded', explodedHandler);

    world.addSystem(system);
    world.update(16);

    // Mine should have triggered and been destroyed (flushed via world.update)
    expect(world.isAlive(deployEntity)).toBe(false);
    expect(explodedHandler).toHaveBeenCalledTimes(1);
  });

  it('timer trigger fires when fuseTimer reaches 0', () => {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 50, y: 50, rotation: 0 });
    world.addComponent(entity, DeployableStore, makeDeployable({
      trigger: 'timer',
      fuseTimer: 100,
      deployableType: 'firecracker',
      damage: 10,
      radius: 200,
    }));

    const triggeredHandler = vi.fn();
    eventBus.on('deployable:triggered', triggeredHandler);

    // First tick: fuse goes from 100 to 0
    world.addSystem(system);
    world.update(150);

    // Firecracker should have triggered (flushed via world.update)
    expect(world.isAlive(entity)).toBe(false);
    expect(triggeredHandler).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'firecracker' }),
    );
  });

  it('mine effect applies AoE damage with linear falloff', () => {
    const mineEntity = world.createEntity();
    world.addComponent(mineEntity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(mineEntity, DeployableStore, makeDeployable({
      trigger: 'proximity',
      radius: 100,
      damage: 100,
      deployableType: 'mine',
    }));

    // Zombie right on top — should take full damage
    const closeZombie = world.createEntity();
    world.addComponent(closeZombie, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(closeZombie, ZombieTagStore, makeZombieTag());
    world.addComponent(closeZombie, HealthStore, {
      current: 200, max: 200, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Zombie at edge of radius (100px away) — should take 25% damage
    const edgeZombie = world.createEntity();
    world.addComponent(edgeZombie, TransformStore, { x: 200, y: 100, rotation: 0 });
    world.addComponent(edgeZombie, HealthStore, {
      current: 200, max: 200, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    const closeHealth = HealthStore.get(closeZombie);
    if (!closeHealth) throw new Error('expected closeHealth');
    // At center: falloff = 1 - 0.75 * 0 = 1, damage = 100
    expect(closeHealth.current).toBe(100);

    const edgeHealth = HealthStore.get(edgeZombie);
    if (!edgeHealth) throw new Error('expected edgeHealth');
    // At edge: falloff = 1 - 0.75 * 1 = 0.25, damage = round(100 * 0.25) = 25
    expect(edgeHealth.current).toBe(175);
  });

  it('banana effect stuns zombies (sets stunTimer, zeroes speed)', () => {
    const bananaEntity = world.createEntity();
    world.addComponent(bananaEntity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(bananaEntity, DeployableStore, makeDeployable({
      trigger: 'proximity',
      radius: 80,
      damage: 0,
      deployableType: 'banana',
      duration: 2000,
    }));

    const zombieEntity = world.createEntity();
    world.addComponent(zombieEntity, TransformStore, { x: 110, y: 100, rotation: 0 });
    world.addComponent(zombieEntity, ZombieTagStore, makeZombieTag({ speed: 120, originalSpeed: 120 }));
    world.addComponent(zombieEntity, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    const zt = ZombieTagStore.get(zombieEntity);
    if (!zt) throw new Error('expected ZombieTag');
    expect(zt.stunTimer).toBe(2000);
    expect(zt.speed).toBe(0);
    expect(zt.originalSpeed).toBe(120);
  });

  it('firecracker emits distraction events', () => {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 200, y: 200, rotation: 0 });
    world.addComponent(entity, DeployableStore, makeDeployable({
      trigger: 'timer',
      fuseTimer: 10,
      deployableType: 'firecracker',
      radius: 300,
      duration: 5000,
    }));

    const distractHandler = vi.fn();
    eventBus.on('deployable:distract', distractHandler);

    system.update(world, 50);

    expect(distractHandler).toHaveBeenCalledWith(
      expect.objectContaining({ x: 200, y: 200, radius: 300, duration: 5000 }),
    );
  });

  it('bosses are skipped for proximity trigger', () => {
    const mineEntity = world.createEntity();
    world.addComponent(mineEntity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(mineEntity, DeployableStore, makeDeployable({
      trigger: 'proximity',
      radius: 80,
    }));

    const bossEntity = world.createEntity();
    world.addComponent(bossEntity, TransformStore, { x: 105, y: 100, rotation: 0 });
    world.addComponent(bossEntity, ZombieTagStore, makeZombieTag({ isBoss: true }));
    world.addComponent(bossEntity, HealthStore, {
      current: 500, max: 500, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    // Mine should NOT have triggered — boss is skipped
    expect(DeployableStore.get(mineEntity)).toBeDefined();
  });

  it('dead zombies are skipped for proximity trigger', () => {
    const mineEntity = world.createEntity();
    world.addComponent(mineEntity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(mineEntity, DeployableStore, makeDeployable({
      trigger: 'proximity',
      radius: 80,
    }));

    const deadZombie = world.createEntity();
    world.addComponent(deadZombie, TransformStore, { x: 105, y: 100, rotation: 0 });
    world.addComponent(deadZombie, ZombieTagStore, makeZombieTag());
    world.addComponent(deadZombie, HealthStore, {
      current: 0, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    // Mine should NOT have triggered — zombie is dead
    expect(DeployableStore.get(mineEntity)).toBeDefined();
  });

  it('constructor accepts optional EventBus', () => {
    const noEventBusSystem = new DeployableSystem();
    expect(noEventBusSystem).toBeInstanceOf(DeployableSystem);
  });
});

import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ExplosiveBarrelStore } from '../components/explosive-barrel';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { ExplosiveBarrelSystem } from './explosive-barrel-system';

describe('ExplosiveBarrelSystem', () => {
  let world: World;
  let system: ExplosiveBarrelSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(ExplosiveBarrelStore);
    eventBus = new EventBus();
    system = new ExplosiveBarrelSystem(eventBus);
  });

  it('does nothing when barrel HP > 0', () => {
    const barrel = world.createEntity();
    world.addComponent(barrel, ExplosiveBarrelStore, {
      tileX: 5, tileY: 5, explosionRadius: 100, explosionDamage: 80,
    });
    world.addComponent(barrel, HealthStore, {
      current: 50, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrel, TransformStore, { x: 160, y: 160, rotation: 0 });

    const explodedHandler = vi.fn();
    eventBus.on('grenade:exploded', explodedHandler);

    system.update(world, 16);

    // Barrel should still exist, no explosion event
    expect(ExplosiveBarrelStore.get(barrel)).toBeDefined();
    expect(explodedHandler).not.toHaveBeenCalled();
  });

  it('explodes when HP <= 0 — emits events and destroys entity', () => {
    const barrel = world.createEntity();
    world.addComponent(barrel, ExplosiveBarrelStore, {
      tileX: 5, tileY: 5, explosionRadius: 100, explosionDamage: 80,
    });
    world.addComponent(barrel, HealthStore, {
      current: 0, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrel, TransformStore, { x: 160, y: 160, rotation: 0 });

    const grenadeHandler = vi.fn();
    const barrelHandler = vi.fn();
    eventBus.on('grenade:exploded', grenadeHandler);
    eventBus.on('barrel:exploded', barrelHandler);

    world.addSystem(system);
    world.update(16);

    // Events should have been emitted
    expect(grenadeHandler).toHaveBeenCalledWith(
      expect.objectContaining({ x: 160, y: 160, radius: 100 }),
    );
    expect(barrelHandler).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: barrel, x: 160, y: 160, radius: 100 }),
    );

    // Entity should be destroyed (flushed via world.update)
    expect(world.isAlive(barrel)).toBe(false);
  });

  it('AoE damage uses linear falloff (100% center, 25% edge)', () => {
    // Create the barrel that will explode
    const barrel = world.createEntity();
    world.addComponent(barrel, ExplosiveBarrelStore, {
      tileX: 5, tileY: 5, explosionRadius: 100, explosionDamage: 100,
    });
    world.addComponent(barrel, HealthStore, {
      current: 0, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrel, TransformStore, { x: 100, y: 100, rotation: 0 });

    // Victim at center (0 dist)
    const centerVictim = world.createEntity();
    world.addComponent(centerVictim, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(centerVictim, HealthStore, {
      current: 200, max: 200, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Victim at edge (100px away)
    const edgeVictim = world.createEntity();
    world.addComponent(edgeVictim, TransformStore, { x: 200, y: 100, rotation: 0 });
    world.addComponent(edgeVictim, HealthStore, {
      current: 200, max: 200, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    // Center: falloff = 1, damage = 100
    const centerHealth = HealthStore.get(centerVictim);
    if (!centerHealth) throw new Error('expected centerHealth');
    expect(centerHealth.current).toBe(100);

    // Edge: falloff = 1 - 0.75 * (100/100) = 0.25, damage = round(100*0.25) = 25
    const edgeHealth = HealthStore.get(edgeVictim);
    if (!edgeHealth) throw new Error('expected edgeHealth');
    expect(edgeHealth.current).toBe(175);
  });

  it('entities outside radius take no damage', () => {
    const barrel = world.createEntity();
    world.addComponent(barrel, ExplosiveBarrelStore, {
      tileX: 5, tileY: 5, explosionRadius: 50, explosionDamage: 100,
    });
    world.addComponent(barrel, HealthStore, {
      current: 0, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrel, TransformStore, { x: 100, y: 100, rotation: 0 });

    // Victim far away (200px)
    const farVictim = world.createEntity();
    world.addComponent(farVictim, TransformStore, { x: 300, y: 100, rotation: 0 });
    world.addComponent(farVictim, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    const health = HealthStore.get(farVictim);
    if (!health) throw new Error('expected health');
    expect(health.current).toBe(100);
  });

  it('chain reaction — explosion damages other barrels', () => {
    // Barrel A (dead, will explode)
    const barrelA = world.createEntity();
    world.addComponent(barrelA, ExplosiveBarrelStore, {
      tileX: 5, tileY: 5, explosionRadius: 100, explosionDamage: 80,
    });
    world.addComponent(barrelA, HealthStore, {
      current: 0, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrelA, TransformStore, { x: 100, y: 100, rotation: 0 });

    // Barrel B (alive, within radius of A)
    const barrelB = world.createEntity();
    world.addComponent(barrelB, ExplosiveBarrelStore, {
      tileX: 7, tileY: 5, explosionRadius: 100, explosionDamage: 60,
    });
    world.addComponent(barrelB, HealthStore, {
      current: 30, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrelB, TransformStore, { x: 150, y: 100, rotation: 0 });

    world.addSystem(system);
    world.update(16);

    // Barrel A should be destroyed (flushed via world.update)
    expect(world.isAlive(barrelA)).toBe(false);

    // Barrel B should have taken damage from A's explosion
    // Distance: 50px, radius 100, falloff = 1 - 0.75*(50/100) = 0.625
    // damage = round(80 * 0.625) = 50
    const barrelBHealth = HealthStore.get(barrelB);
    if (!barrelBHealth) throw new Error('expected barrelBHealth');
    expect(barrelBHealth.current).toBeLessThan(30);
  });

  it('constructor accepts optional EventBus', () => {
    const noEventBusSystem = new ExplosiveBarrelSystem();
    expect(noEventBusSystem).toBeInstanceOf(ExplosiveBarrelSystem);
  });

  it('handles negative HP (barrel at -10 HP)', () => {
    const barrel = world.createEntity();
    world.addComponent(barrel, ExplosiveBarrelStore, {
      tileX: 3, tileY: 3, explosionRadius: 80, explosionDamage: 50,
    });
    world.addComponent(barrel, HealthStore, {
      current: -10, max: 50, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(barrel, TransformStore, { x: 96, y: 96, rotation: 0 });

    const grenadeHandler = vi.fn();
    eventBus.on('grenade:exploded', grenadeHandler);

    world.addSystem(system);
    world.update(16);

    // Should still explode (HP <= 0)
    expect(grenadeHandler).toHaveBeenCalledTimes(1);
    expect(world.isAlive(barrel)).toBe(false);
  });
});

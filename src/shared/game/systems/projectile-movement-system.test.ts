import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectileStore } from '../components/projectile';
import type { Transform } from '../components/transform';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';
import { ProjectileManager } from '../entities/projectile';

import { ProjectileMovementSystem } from './projectile-movement-system';

describe('ProjectileMovementSystem', () => {
  let world: World;
  let manager: ProjectileManager;
  let system: ProjectileMovementSystem;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(ProjectileStore);
    manager = new ProjectileManager(world);
    system = new ProjectileMovementSystem(manager);
  });

  function getTransform(entityId: number): Transform {
    const t = TransformStore.get(entityId);
    expect(t).toBeDefined();
    return t as Transform;
  }

  it('moves projectile along its velocity each tick', () => {
    const id = manager.spawn({
      x: 100, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1,
    });
    expect(id).toBeDefined();
    if (id === undefined) return;

    // dt = 100ms = 0.1s → dx = 600 * 0.1 = 60
    system.update(world, 100);

    const t = getTransform(id);
    expect(t.x).toBeCloseTo(160, 1);
    expect(t.y).toBeCloseTo(200, 1);
  });

  it('moves projectile diagonally', () => {
    const angle = Math.PI / 4; // 45 degrees
    const id = manager.spawn({
      x: 0, y: 0, angle, speed: 100, damage: 25, range: 1000, ownerId: 1,
    });
    if (id === undefined) return;

    // dt = 1000ms = 1s
    system.update(world, 1000);

    const t = getTransform(id);
    const expected = 100 * Math.cos(Math.PI / 4);
    expect(t.x).toBeCloseTo(expected, 1);
    expect(t.y).toBeCloseTo(expected, 1);
  });

  it('tracks distance traveled', () => {
    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 200, damage: 25, range: 1000, ownerId: 1,
    });
    if (id === undefined) return;

    // dt = 500ms = 0.5s → distance = 200 * 0.5 = 100
    system.update(world, 500);

    const p = ProjectileStore.get(id);
    expect(p).toBeDefined();
    expect(p?.distanceTraveled).toBeCloseTo(100, 1);
  });

  it('accumulates distance over multiple ticks', () => {
    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 100, damage: 25, range: 1000, ownerId: 1,
    });
    if (id === undefined) return;

    system.update(world, 200); // 20px
    system.update(world, 300); // 30px

    const p = ProjectileStore.get(id);
    expect(p).toBeDefined();
    expect(p?.distanceTraveled).toBeCloseTo(50, 1);
  });

  it('despawns projectile when max range exceeded', () => {
    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 500, damage: 25, range: 100, ownerId: 1,
    });
    if (id === undefined) return;

    // dt = 1000ms = 1s → distance = 500px > range 100px
    system.update(world, 1000);

    expect(manager.activeCount).toBe(0);
  });

  it('does not despawn projectile before max range', () => {
    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 100, damage: 25, range: 500, ownerId: 1,
    });
    if (id === undefined) return;

    // dt = 1000ms = 1s → distance = 100px < range 500px
    system.update(world, 1000);

    expect(manager.activeCount).toBe(1);
    expect(world.isAlive(id)).toBe(true);
  });

  it('handles multiple projectiles independently', () => {
    const id1 = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 50, ownerId: 1,
    });
    const id2 = manager.spawn({
      x: 0, y: 0, angle: Math.PI / 2, speed: 200, damage: 10, range: 1000, ownerId: 1,
    });
    if (id1 === undefined || id2 === undefined) return;

    // dt = 1000ms → id1 travels 600px (> 50 range), id2 travels 200px (< 1000 range)
    system.update(world, 1000);

    expect(manager.activeCount).toBe(1); // Only id2 survives
    const t2 = getTransform(id2);
    expect(t2.x).toBeCloseTo(0, 1);
    expect(t2.y).toBeCloseTo(200, 1);
  });

  it('returns despawned projectiles to pool', () => {
    const initialAvailable = manager.availableCount;

    manager.spawn({
      x: 0, y: 0, angle: 0, speed: 1000, damage: 25, range: 10, ownerId: 1,
    });
    expect(manager.availableCount).toBe(initialAvailable - 1);

    // Projectile exceeds range → despawned → returned to pool
    system.update(world, 1000);

    expect(manager.availableCount).toBe(initialAvailable);
  });
});

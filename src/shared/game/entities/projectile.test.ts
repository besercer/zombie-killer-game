import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Projectile } from '../components/projectile';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';

import { ProjectileManager } from './projectile';

describe('ProjectileManager', () => {
  let world: World;
  let manager: ProjectileManager;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(ProjectileStore);
    manager = new ProjectileManager(world);
  });

  it('spawns a projectile entity with Transform and Projectile components', () => {
    const id = manager.spawn({
      x: 100,
      y: 200,
      angle: 0,
      speed: 600,
      damage: 25,
      range: 500,
      ownerId: 1,
    });

    expect(id).toBeDefined();
    if (id === undefined) return;

    expect(TransformStore.has(id)).toBe(true);
    expect(ProjectileStore.has(id)).toBe(true);
  });

  it('sets transform position and rotation from spawn params', () => {
    const angle = Math.PI / 4;
    const id = manager.spawn({
      x: 50,
      y: 75,
      angle,
      speed: 600,
      damage: 25,
      range: 500,
      ownerId: 1,
    });

    if (id === undefined) return;
    const t = TransformStore.get(id);
    expect(t).toBeDefined();
    expect(t?.x).toBe(50);
    expect(t?.y).toBe(75);
    expect(t?.rotation).toBe(angle);
  });

  it('calculates velocity from angle and speed', () => {
    const id = manager.spawn({
      x: 0,
      y: 0,
      angle: 0, // Facing right
      speed: 600,
      damage: 25,
      range: 500,
      ownerId: 1,
    });

    if (id === undefined) return;
    const p = ProjectileStore.get(id);
    expect(p).toBeDefined();
    expect(p?.vx).toBeCloseTo(600, 5);
    expect(p?.vy).toBeCloseTo(0, 5);
  });

  it('initializes distanceTraveled to 0', () => {
    const id = manager.spawn({
      x: 0,
      y: 0,
      angle: 0,
      speed: 600,
      damage: 25,
      range: 500,
      ownerId: 1,
    });

    if (id === undefined) return;
    const p = ProjectileStore.get(id) as Projectile;
    expect(p.distanceTraveled).toBe(0);
  });

  it('stores damage and range from params', () => {
    const id = manager.spawn({
      x: 0,
      y: 0,
      angle: 0,
      speed: 600,
      damage: 150,
      range: 800,
      ownerId: 1,
    });

    if (id === undefined) return;
    const p = ProjectileStore.get(id) as Projectile;
    expect(p.damage).toBe(150);
    expect(p.maxRange).toBe(800);
  });

  it('tracks active count', () => {
    expect(manager.activeCount).toBe(0);

    const id1 = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1,
    });
    expect(manager.activeCount).toBe(1);

    manager.spawn({
      x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1,
    });
    expect(manager.activeCount).toBe(2);

    if (id1 !== undefined) {
      manager.despawn(id1);
    }
    expect(manager.activeCount).toBe(1);
  });

  it('despawn destroys the entity', () => {
    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1,
    });

    if (id === undefined) return;
    expect(world.isAlive(id)).toBe(true);
    manager.despawn(id);
    // Entity is pending destroy, flush via world.update
    world.update(0);
    expect(world.isAlive(id)).toBe(false);
  });

  it('recycles pool objects on despawn', () => {
    const initialAvailable = manager.availableCount;

    const id = manager.spawn({
      x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1,
    });
    expect(manager.availableCount).toBe(initialAvailable - 1);

    if (id !== undefined) {
      manager.despawn(id);
    }
    expect(manager.availableCount).toBe(initialAvailable);
  });

  it('despawnAll clears all active projectiles and returns them to pool', () => {
    const availBefore = manager.availableCount;

    manager.spawn({ x: 0, y: 0, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 1 });
    manager.spawn({ x: 0, y: 0, angle: 1, speed: 600, damage: 25, range: 500, ownerId: 1 });
    manager.spawn({ x: 0, y: 0, angle: 2, speed: 600, damage: 25, range: 500, ownerId: 1 });

    expect(manager.activeCount).toBe(3);
    expect(manager.availableCount).toBe(availBefore - 3);

    manager.despawnAll();

    expect(manager.activeCount).toBe(0);
    expect(manager.availableCount).toBe(availBefore);
  });

  it('despawnAll works when no projectiles are active', () => {
    expect(manager.activeCount).toBe(0);
    manager.despawnAll();
    expect(manager.activeCount).toBe(0);
  });

  it('handles diagonal angle correctly', () => {
    const angle = Math.PI / 4; // 45 degrees
    const speed = 100;
    const id = manager.spawn({
      x: 0, y: 0, angle, speed, damage: 25, range: 500, ownerId: 1,
    });

    if (id === undefined) return;
    const p = ProjectileStore.get(id) as Projectile;
    const expected = speed * Math.cos(Math.PI / 4);
    expect(p.vx).toBeCloseTo(expected, 5);
    expect(p.vy).toBeCloseTo(expected, 5);
  });
});

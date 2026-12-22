import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';
import { ProjectileManager } from '../entities/projectile';

import { ProjectileHitSystem } from './projectile-hit-system';

/** Create a TileMap for collision tests. */
function createTestTileMap(
  width: number,
  height: number,
  walls: Array<[number, number]>,
): TileMap {
  const wallSet = new Set(walls.map(([x, y]) => String(x) + ',' + String(y)));
  const terrain: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      row += wallSet.has(String(x) + ',' + String(y)) ? 'W' : '.';
    }
    terrain.push(row);
  }
  return tileMapFromJSON({
    name: 'Test',
    width,
    height,
    terrain,
    playerSpawn: { x: 0, y: 0 },
    spawnPoints: [],
    barricades: [],
  });
}

describe('ProjectileHitSystem', () => {
  let world: World;
  let manager: ProjectileManager;
  let system: ProjectileHitSystem;
  let eventBus: EventBus;

  // Default tile map with wall tiles at specific positions for wall-hit tests
  const wallTileMap = createTestTileMap(32, 32, [[9, 6], [10, 6]]);

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(ProjectileStore);

    manager = new ProjectileManager(world);
    eventBus = new EventBus();
    system = new ProjectileHitSystem(manager, wallTileMap, eventBus);
  });

  function createTarget(x: number, y: number, hp = 100): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, HealthStore, {
      current: hp, max: hp,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  it('projectile damages target on overlap', () => {
    const target = createTarget(200, 200);
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    const h = HealthStore.get(target) as Health;
    expect(h.current).toBe(75);
  });

  it('projectile despawns on hit', () => {
    createTarget(200, 200);
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    expect(manager.activeCount).toBe(0);
  });

  it('no pierce — only first target takes damage', () => {
    const target1 = createTarget(200, 200);
    const target2 = createTarget(200, 205); // Very close
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 50, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    const h1 = HealthStore.get(target1) as Health;
    const h2 = HealthStore.get(target2) as Health;
    // One takes damage, the other doesn't (first hit only)
    const totalDamage = (100 - h1.current) + (100 - h2.current);
    expect(totalDamage).toBe(50); // Exactly one hit
  });

  it('no hit when target is out of range', () => {
    const target = createTarget(500, 500); // Far from projectile
    manager.spawn({
      x: 100, y: 100, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    const h = HealthStore.get(target) as Health;
    expect(h.current).toBe(100); // No damage
    expect(manager.activeCount).toBe(1); // Still flying
  });

  it('does not hit own owner', () => {
    const owner = createTarget(200, 200);
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 50, range: 500, ownerId: owner,
    });

    system.update(world, 16);

    const h = HealthStore.get(owner) as Health;
    expect(h.current).toBe(100); // No self-damage
  });

  it('despawns on wall collision', () => {
    // Wall tile at (9,6) → world position center = (9*32+16, 6*32+16) = (304, 208)
    manager.spawn({
      x: 9 * TILE_SIZE + 16, y: 6 * TILE_SIZE + 16,
      angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    expect(manager.activeCount).toBe(0);
  });

  it('does not hit dead entities', () => {
    const target = createTarget(200, 200, 0); // Already dead
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    expect(manager.activeCount).toBe(1); // Projectile passes through
    const h = HealthStore.get(target) as Health;
    expect(h.current).toBe(0);
  });

  it('near miss does not register hit', () => {
    createTarget(200, 250); // 50px away, outside combined radius (4+16=20)
    manager.spawn({
      x: 200, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
    });

    system.update(world, 16);

    expect(manager.activeCount).toBe(1); // No hit
  });

  describe('projectile:hit event', () => {
    it('emits event with damage on entity hit', () => {
      const cb = vi.fn();
      eventBus.on('projectile:hit', cb);
      createTarget(200, 200);
      manager.spawn({
        x: 200, y: 200, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
      });

      system.update(world, 16);

      expect(cb).toHaveBeenCalledOnce();
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ damage: 25 }));
    });

    it('does not emit event on wall hit', () => {
      const cb = vi.fn();
      eventBus.on('projectile:hit', cb);
      // Hit wall tile at (9,6)
      manager.spawn({
        x: 9 * TILE_SIZE + 16, y: 6 * TILE_SIZE + 16,
        angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
      });

      system.update(world, 16);

      expect(cb).not.toHaveBeenCalled();
    });

    it('does not emit event on miss', () => {
      const cb = vi.fn();
      eventBus.on('projectile:hit', cb);
      createTarget(500, 500); // Far away
      manager.spawn({
        x: 100, y: 100, angle: 0, speed: 600, damage: 25, range: 500, ownerId: 999,
      });

      system.update(world, 16);

      expect(cb).not.toHaveBeenCalled();
    });
  });
});

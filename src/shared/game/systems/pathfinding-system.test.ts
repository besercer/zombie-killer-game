import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { findPath } from '../pathfinding/astar';
import { NavGrid } from '../pathfinding/nav-grid';

import { PathfindingSystem } from './pathfinding-system';

vi.mock('../pathfinding/astar', () => ({
  findPath: vi.fn(),
}));

const mockFindPath = vi.mocked(findPath);

function makeNavGrid(): NavGrid {
  // 60x40 tiles, all walkable by default — matches the fixture the tests rely on
  // (worldToTile + isWalkable behavior identical to a real map's NavGrid).
  return new NavGrid(60, 40);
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

function makeZombiePath(overrides: Partial<import('../components/zombie-path').ZombiePath> = {}): import('../components/zombie-path').ZombiePath {
  return {
    waypoints: [],
    currentWaypoint: 0,
    recalcTimer: 0,
    needsPath: true,
    prevX: 0,
    prevY: 0,
    stuckTicks: 0,
    ...overrides,
  };
}

describe('PathfindingSystem', () => {
  let world: World;
  let system: PathfindingSystem;
  let navGrid: NavGrid;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(ZombiePathStore);
    navGrid = makeNavGrid();
    // budgetPerTick = 10, recalcInterval = 500ms
    system = new PathfindingSystem(navGrid, 10, 500);
    mockFindPath.mockReset();
  });

  it('does nothing when no alive players exist', () => {
    // Create a zombie but no player
    const zombie = world.createEntity();
    world.addComponent(zombie, TransformStore, { x: 400, y: 400, rotation: 0 });
    world.addComponent(zombie, ZombieTagStore, makeZombieTag());
    world.addComponent(zombie, ZombiePathStore, makeZombiePath());
    world.addComponent(zombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    // findPath should never have been called
    expect(mockFindPath).not.toHaveBeenCalled();
  });

  it('skips zombies within DIRECT_PURSUIT_DIST_SQ (clears waypoints)', () => {
    // Player at (100, 100)
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Zombie very close (within 2 tiles = 64px)
    const zombie = world.createEntity();
    world.addComponent(zombie, TransformStore, { x: 130, y: 100, rotation: 0 });
    world.addComponent(zombie, ZombieTagStore, makeZombieTag());
    world.addComponent(zombie, ZombiePathStore, makeZombiePath({
      waypoints: [{ x: 5, y: 5 }],
      currentWaypoint: 0,
      needsPath: true,
    }));
    world.addComponent(zombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    system.update(world, 16);

    // Waypoints should be cleared — direct pursuit mode
    const path = ZombiePathStore.get(zombie);
    if (!path) throw new Error('expected ZombiePath');
    expect(path.waypoints).toEqual([]);
    expect(path.needsPath).toBe(false);

    // findPath should NOT have been called for this zombie
    expect(mockFindPath).not.toHaveBeenCalled();
  });

  it('computes paths only after recalcInterval elapsed', () => {
    // Player far away
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Zombie far away, recalcTimer already at 0, needsPath false
    const zombie = world.createEntity();
    world.addComponent(zombie, TransformStore, { x: 800, y: 800, rotation: 0 });
    world.addComponent(zombie, ZombieTagStore, makeZombieTag());
    world.addComponent(zombie, ZombiePathStore, makeZombiePath({
      recalcTimer: 0,
      needsPath: false,
    }));
    world.addComponent(zombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    mockFindPath.mockReturnValue({ found: true, path: [{ x: 25, y: 25 }, { x: 3, y: 3 }], cost: 10 });

    // First tick: recalcTimer = 16ms, not enough (interval is 500ms)
    system.update(world, 16);
    expect(mockFindPath).not.toHaveBeenCalled();

    // Accumulate enough time: 16 + 500 = 516 >= 500
    system.update(world, 500);
    expect(mockFindPath).toHaveBeenCalledTimes(1);
  });

  it('respects budgetPerTick (does not compute more than budget)', () => {
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Create budget=2 system
    const limitedSystem = new PathfindingSystem(navGrid, 2, 500);

    // Create 5 zombies, all needing paths
    for (let i = 0; i < 5; i++) {
      const z = world.createEntity();
      world.addComponent(z, TransformStore, { x: 500 + i * 100, y: 500, rotation: 0 });
      world.addComponent(z, ZombieTagStore, makeZombieTag());
      world.addComponent(z, ZombiePathStore, makeZombiePath({ needsPath: true }));
      world.addComponent(z, HealthStore, {
        current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
        damageFlashTimer: 0, damageFlashDuration: 200,
      });
    }

    mockFindPath.mockReturnValue({ found: true, path: [{ x: 10, y: 10 }, { x: 3, y: 3 }], cost: 8 });

    limitedSystem.update(world, 16);

    // Only 2 paths should have been computed (budget = 2)
    expect(mockFindPath).toHaveBeenCalledTimes(2);
  });

  it('prioritizes closer zombies for pathfinding', () => {
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Budget of 1 — only closest zombie gets a path
    const oneAtATimeSystem = new PathfindingSystem(navGrid, 1, 500);

    // Far zombie
    const farZombie = world.createEntity();
    world.addComponent(farZombie, TransformStore, { x: 1000, y: 1000, rotation: 0 });
    world.addComponent(farZombie, ZombieTagStore, makeZombieTag());
    world.addComponent(farZombie, ZombiePathStore, makeZombiePath({ needsPath: true }));
    world.addComponent(farZombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Close zombie (but still beyond direct pursuit distance)
    const closeZombie = world.createEntity();
    world.addComponent(closeZombie, TransformStore, { x: 300, y: 100, rotation: 0 });
    world.addComponent(closeZombie, ZombieTagStore, makeZombieTag());
    world.addComponent(closeZombie, ZombiePathStore, makeZombiePath({ needsPath: true }));
    world.addComponent(closeZombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    mockFindPath.mockReturnValue({ found: true, path: [{ x: 9, y: 3 }, { x: 3, y: 3 }], cost: 6 });

    oneAtATimeSystem.update(world, 16);

    // Only 1 call (budget=1), should be for the closer zombie
    expect(mockFindPath).toHaveBeenCalledTimes(1);

    // Close zombie should have waypoints, far zombie should not
    const closePath = ZombiePathStore.get(closeZombie);
    if (!closePath) throw new Error('expected closePath');
    expect(closePath.waypoints.length).toBeGreaterThan(0);

    const farPath = ZombiePathStore.get(farZombie);
    if (!farPath) throw new Error('expected farPath');
    expect(farPath.waypoints).toEqual([]);
  });

  it('clears waypoints when no path found', () => {
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    const zombie = world.createEntity();
    world.addComponent(zombie, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(zombie, ZombieTagStore, makeZombieTag());
    world.addComponent(zombie, ZombiePathStore, makeZombiePath({
      needsPath: true,
      waypoints: [{ x: 10, y: 10 }],
    }));
    world.addComponent(zombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // No path found
    mockFindPath.mockReturnValue({ found: false, path: [], cost: 0 });

    system.update(world, 16);

    const path = ZombiePathStore.get(zombie);
    if (!path) throw new Error('expected ZombiePath');
    expect(path.waypoints).toEqual([]);
    expect(path.currentWaypoint).toBe(0);
    expect(path.needsPath).toBe(false);
  });

  it('stores path waypoints skipping the first one (current position)', () => {
    const player = world.createEntity();
    world.addComponent(player, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 200 });
    world.addComponent(player, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    const zombie = world.createEntity();
    world.addComponent(zombie, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(zombie, ZombieTagStore, makeZombieTag());
    world.addComponent(zombie, ZombiePathStore, makeZombiePath({ needsPath: true }));
    world.addComponent(zombie, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    // Path with 3 waypoints: start, middle, end
    mockFindPath.mockReturnValue({
      found: true,
      path: [{ x: 15, y: 15 }, { x: 10, y: 10 }, { x: 3, y: 3 }],
      cost: 12,
    });

    system.update(world, 16);

    const path = ZombiePathStore.get(zombie);
    // Should skip first waypoint (current position)
    if (!path) throw new Error('expected ZombiePath');
    expect(path.waypoints).toEqual([{ x: 10, y: 10 }, { x: 3, y: 3 }]);
    expect(path.currentWaypoint).toBe(0);
    expect(path.recalcTimer).toBe(0);
  });
});

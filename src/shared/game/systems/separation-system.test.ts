import { TICK_DURATION, TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it } from 'vitest';

import { HealthStore } from '../components/health';
import type { Transform } from '../components/transform';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { MAX_PUSH_PER_TICK, SeparationSystem } from './separation-system';

describe('SeparationSystem', () => {
  let world: World;
  let system: SeparationSystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);

    system = new SeparationSystem(0.5);
    world.addSystem(system);
  });

  function createZombie(x: number, y: number, size = 16, hp = 100): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, {
      zombieType: 'standard',
      speed: 80,
      damage: 10,
      attackCooldownMs: 1000,
      attackCooldownTimer: 0,
      size,
      lootValue: 10,
      explosionRadius: 0,
      explosionDamage: 0,
      isBoss: false,
      stunTimer: 0,
      originalSpeed: 0,
      dropChance: 0,
      dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(entity, HealthStore, {
      current: hp, max: hp,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  function getTransform(entity: number): Transform {
    const t = TransformStore.get(entity);
    expect(t).toBeDefined();
    return t as Transform;
  }

  it('pushes overlapping zombies apart', () => {
    // Two zombies with radius 16 overlapping (distance=20, minDist=32)
    const z1 = createZombie(200, 200, 16);
    const z2 = createZombie(220, 200, 16);

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    const t2 = getTransform(z2);

    // They should be pushed apart (z1 left, z2 right)
    expect(t1.x).toBeLessThan(200);
    expect(t2.x).toBeGreaterThan(220);
    // Y unchanged (horizontal overlap)
    expect(t1.y).toBe(200);
    expect(t2.y).toBe(200);
  });

  it('does not push non-overlapping zombies', () => {
    const z1 = createZombie(200, 200, 16);
    const z2 = createZombie(300, 200, 16); // 100px apart, well beyond minDist=32

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    const t2 = getTransform(z2);
    expect(t1.x).toBe(200);
    expect(t2.x).toBe(300);
  });

  it('ignores dead zombies', () => {
    const z1 = createZombie(200, 200, 16);
    createZombie(210, 200, 16, 0); // Dead

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    expect(t1.x).toBe(200); // No push from dead zombie
  });

  it('pushes equally in both directions', () => {
    const z1 = createZombie(200, 200, 16);
    const z2 = createZombie(220, 200, 16);

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    const t2 = getTransform(z2);

    // Each should be pushed by the same amount
    const push1 = 200 - t1.x;
    const push2 = t2.x - 220;
    expect(push1).toBeCloseTo(push2, 5);
  });

  it('handles vertical overlap', () => {
    const z1 = createZombie(200, 200, 16);
    const z2 = createZombie(200, 220, 16);

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    const t2 = getTransform(z2);

    expect(t1.y).toBeLessThan(200);
    expect(t2.y).toBeGreaterThan(220);
    expect(t1.x).toBe(200);
    expect(t2.x).toBe(200);
  });

  it('handles three overlapping zombies', () => {
    const z1 = createZombie(200, 200, 16);
    const z2 = createZombie(210, 200, 16);
    createZombie(205, 210, 16);

    world.update(TICK_DURATION);

    const t1 = getTransform(z1);
    const t2 = getTransform(z2);

    // All should have moved apart — distances should increase
    const d12Before = 10;
    const d12After = Math.sqrt((t2.x - t1.x) ** 2 + (t2.y - t1.y) ** 2);
    expect(d12After).toBeGreaterThan(d12Before);
  });

  it('strength controls separation amount', () => {
    // Full strength system
    resetAllComponentStores();

    const fullWorld = new World();
    fullWorld.registerStore(TransformStore);
    fullWorld.registerStore(HealthStore);
    fullWorld.registerStore(ZombieTagStore);

    const fullSystem = new SeparationSystem(1.0);
    fullWorld.addSystem(fullSystem);

    const fz1 = fullWorld.createEntity();
    fullWorld.addComponent(fz1, TransformStore, { x: 200, y: 200, rotation: 0 });
    fullWorld.addComponent(fz1, ZombieTagStore, {
      zombieType: 'standard', speed: 80, damage: 10,
      attackCooldownMs: 1000, attackCooldownTimer: 0, size: 16, lootValue: 10,
      explosionRadius: 0, explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    fullWorld.addComponent(fz1, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    const fz2 = fullWorld.createEntity();
    fullWorld.addComponent(fz2, TransformStore, { x: 220, y: 200, rotation: 0 });
    fullWorld.addComponent(fz2, ZombieTagStore, {
      zombieType: 'standard', speed: 80, damage: 10,
      attackCooldownMs: 1000, attackCooldownTimer: 0, size: 16, lootValue: 10,
      explosionRadius: 0, explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    fullWorld.addComponent(fz2, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    fullWorld.update(TICK_DURATION);

    const ft1 = TransformStore.get(fz1) as Transform;
    const ft2 = TransformStore.get(fz2) as Transform;

    // With strength=1.0, overlap of 12px → push = 12/2 = 6px each
    // minDist=32, dist=20, overlap=12, push=12*1.0/2=6
    expect(ft1.x).toBeCloseTo(200 - 6, 1);
    expect(ft2.x).toBeCloseTo(220 + 6, 1);
  });

  // ── Wall awareness (#616) ─────────────────────────────────────────────────

  describe('wall awareness', () => {
    /** Open room on the left, then a solid band `bandWidth` tiles wide. */
    function makeBandMap(bandStart: number, bandWidth: number): TileMap {
      const width = 20;
      const height = 10;
      const rows: string[] = [];
      for (let y = 0; y < height; y++) {
        let row = '';
        for (let x = 0; x < width; x++) {
          const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
          const band = x >= bandStart && x < bandStart + bandWidth;
          row += border || band ? 'W' : '.';
        }
        rows.push(row);
      }
      return tileMapFromJSON({
        name: 'CrushTest',
        width,
        height,
        terrain: rows,
        playerSpawn: { x: 2, y: 5 },
        spawnPoints: [{ x: 2, y: 2, weight: 1 }],
        barricades: [],
      });
    }

    /** Replace the shared world with one that knows about walls. */
    function useWalledWorld(map: TileMap): void {
      resetAllComponentStores();
      world = new World();
      world.registerStore(TransformStore);
      world.registerStore(HealthStore);
      world.registerStore(ZombieTagStore);
      system = new SeparationSystem(0.5, map);
      world.addSystem(system);
    }

    function buriedIn(map: TileMap, entities: number[]): number[] {
      return entities.filter((e) => {
        const t = getTransform(e);
        return map.isSolid(Math.floor(t.x / TILE_SIZE), Math.floor(t.y / TILE_SIZE));
      });
    }

    it('never leaves a crushed body inside a solid tile (#616)', () => {
      // A clump of tank-sized bodies packed into the last open column against a
      // thick wall. Every overlapping pair adds its own push, so the accumulated
      // shove far exceeds one tile — and the tile resolver, which only checks the
      // window it computed BEFORE the push, hands the body to an unchecked solid
      // tile. From there A* refuses to route to it (non-walkable start) and
      // projectiles hit the wall first: the body is alive, unreachable and
      // unkillable, and a wave only ends when no zombie is alive.
      const map = makeBandMap(6, 4);
      useWalledWorld(map);

      const ids: number[] = [];
      const baseX = 5 * TILE_SIZE + 16;
      const baseY = 5 * TILE_SIZE + 16;
      for (let i = 0; i < 6; i++) {
        ids.push(createZombie(baseX - i * 3, baseY + i * 2, 24, 500));
      }

      world.update(TICK_DURATION);

      expect(buriedIn(map, ids)).toEqual([]);
    });

    it('keeps every body walkable across a sustained crush', () => {
      // The single-tick case above is the one the trace caught, but the real run
      // crushes for hundreds of ticks. Assert the invariant after EVERY tick, so
      // an oscillation (rescued, shoved back in, rescued …) cannot hide behind a
      // lucky final frame.
      const map = makeBandMap(6, 4);
      useWalledWorld(map);

      const ids: number[] = [];
      const baseX = 5 * TILE_SIZE + 16;
      const baseY = 5 * TILE_SIZE + 16;
      for (let i = 0; i < 8; i++) {
        ids.push(createZombie(baseX - (i % 3) * 4, baseY + i * 3, 24, 500));
      }

      for (let tick = 0; tick < 120; tick++) {
        world.update(TICK_DURATION);
        expect(buriedIn(map, ids)).toEqual([]);
      }
    });

    it('caps the accumulated push at a quarter tile per tick', () => {
      // Deliberately asserted against the literal 8 px rather than against
      // MAX_PUSH_PER_TICK itself: a test that compares the code's constant to
      // itself passes for ANY value, including Infinity, and proves nothing.
      // Raising the constant must break this test on purpose.
      expect(MAX_PUSH_PER_TICK).toBe(8);

      const map = makeBandMap(18, 1);
      useWalledWorld(map);

      const ids: number[] = [];
      for (let i = 0; i < 8; i++) {
        ids.push(createZombie(200 + i * 2, 176 + i, 24, 500));
      }
      const before = ids.map((e) => ({ ...getTransform(e) }));

      world.update(TICK_DURATION);

      ids.forEach((e, i) => {
        const t = getTransform(e);
        const b = before[i];
        if (!b) throw new Error('missing baseline');
        expect(Math.hypot(t.x - b.x, t.y - b.y)).toBeLessThanOrEqual(8.001);
      });
    });

    it('does not shove a body through a one-tile wall', () => {
      // This is the defect the cap exists for, and the revert cannot cover it:
      // if the accumulated push carries a body clean across a thin wall, the
      // destination is open ground, so nothing looks wrong — the body simply
      // teleported into the next room. Two open columns with a single solid
      // column between them, and a clump crushed against it.
      const map = makeBandMap(8, 1);
      useWalledWorld(map);

      const ids: number[] = [];
      const baseY = 5 * TILE_SIZE + 16;
      for (let i = 0; i < 8; i++) {
        // Packed into tile 7, the last open column before the wall at tile 8.
        ids.push(createZombie(7 * TILE_SIZE + 16 - i, baseY + i * 2, 24, 500));
      }

      for (let tick = 0; tick < 60; tick++) {
        world.update(TICK_DURATION);
        for (const e of ids) {
          const t = getTransform(e);
          // Tile 9+ is the far side of the wall — unreachable without passing
          // through tile 8.
          expect(Math.floor(t.x / TILE_SIZE)).toBeLessThan(9);
        }
      }
    });
  });
});

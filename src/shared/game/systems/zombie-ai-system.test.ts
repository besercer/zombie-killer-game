import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it } from 'vitest';

import { BarricadeStore } from '../components/barricade';
import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import type { Transform } from '../components/transform';
import { TransformStore } from '../components/transform';
import type { ZombieTag } from '../components/zombie-tag';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { ZombieAISystem } from './zombie-ai-system';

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

describe('ZombieAISystem', () => {
  let world: World;
  let system: ZombieAISystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(BarricadeStore);

    system = new ZombieAISystem();
  });

  function createPlayer(x: number, y: number, hp = 100): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, {
      current: hp, max: hp,
      iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });
    return entity;
  }

  function createZombie(x: number, y: number, overrides: Partial<ZombieTag> = {}): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, {
      zombieType: 'standard',
      speed: 80,
      damage: 10,
      attackCooldownMs: 1000,
      attackCooldownTimer: 0,
      size: 16,
      lootValue: 10,
      isBoss: false,
      explosionRadius: 0, explosionDamage: 0,
      stunTimer: 0, originalSpeed: 80,
      dropChance: 0, dropTable: [],
      knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
      ...overrides,
    });
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  it('zombie moves toward player', () => {
    createPlayer(500, 300);
    const zombie = createZombie(100, 300);

    system.update(world, 1000); // 1 second

    const t = TransformStore.get(zombie) as Transform;
    // Speed 80 px/s → should move 80px toward player (rightward)
    expect(t.x).toBeCloseTo(180, 0);
    expect(t.y).toBeCloseTo(300, 0);
  });

  it('zombie faces toward player', () => {
    createPlayer(500, 500);
    const zombie = createZombie(500, 300);

    system.update(world, 16);

    const t = TransformStore.get(zombie) as Transform;
    // Player is directly below → rotation ≈ PI/2
    expect(t.rotation).toBeCloseTo(Math.PI / 2, 1);
  });

  it('zombie deals contact damage on overlap', () => {
    const player = createPlayer(200, 200);
    // Place zombie within contact range (16 + 16 = 32px)
    createZombie(220, 200);

    system.update(world, 16);

    const h = HealthStore.get(player) as Health;
    expect(h.current).toBe(90); // 100 - 10 damage
  });

  it('attack cooldown prevents rapid damage', () => {
    const player = createPlayer(200, 200);
    createZombie(220, 200);

    // First hit
    system.update(world, 16);
    const h = HealthStore.get(player) as Health;
    expect(h.current).toBe(90);

    // Clear player i-frames so only zombie cooldown matters
    h.iFrameTimer = 0;

    // Second update — cooldown still active (1000ms - 16ms = 984ms remaining)
    system.update(world, 100);
    expect(h.current).toBe(90); // No additional damage
  });

  it('attack cooldown ticks down and allows next hit', () => {
    const player = createPlayer(200, 200);
    createZombie(220, 200);

    // First hit
    system.update(world, 16);
    const h = HealthStore.get(player) as Health;
    expect(h.current).toBe(90);

    // Clear player i-frames and wait for zombie cooldown to expire
    h.iFrameTimer = 0;
    system.update(world, 1000); // Full cooldown duration
    expect(h.current).toBe(80); // Second hit
  });

  it('zombie chases nearest player', () => {
    createPlayer(100, 300); // Close
    createPlayer(900, 300); // Far
    const zombie = createZombie(200, 300);

    system.update(world, 1000); // 1 second

    const t = TransformStore.get(zombie) as Transform;
    // Should move toward closer player (x=100), so x decreases
    expect(t.x).toBeLessThan(200);
  });

  it('does not damage dead player', () => {
    createPlayer(200, 200, 0); // Already dead
    createZombie(220, 200);

    // No alive players → zombies don't move or attack
    system.update(world, 16);

    // Zombie should not have moved (no alive targets)
  });

  it('dead zombie does not move or attack', () => {
    createPlayer(500, 300);
    const zombie = createZombie(100, 300);

    // Kill the zombie
    const zh = HealthStore.get(zombie) as Health;
    zh.current = 0;

    system.update(world, 1000);

    const t = TransformStore.get(zombie) as Transform;
    expect(t.x).toBe(100); // Didn't move
  });

  it('zombie stops when no alive players exist', () => {
    createPlayer(500, 300, 0); // Dead player
    const zombie = createZombie(100, 300);

    system.update(world, 1000);

    const t = TransformStore.get(zombie) as Transform;
    expect(t.x).toBe(100); // Didn't move
  });

  it('player i-frames prevent contact damage', () => {
    const player = createPlayer(200, 200);
    createZombie(220, 200);

    // First hit triggers i-frames
    system.update(world, 16);
    const h = HealthStore.get(player) as Health;
    expect(h.current).toBe(90);
    expect(h.iFrameTimer).toBe(500);
  });

  function createBarricade(tileX: number, tileY: number, hp = 200): number {
    const entity = world.createEntity();
    const wx = tileX * TILE_SIZE + TILE_SIZE / 2;
    const wy = tileY * TILE_SIZE + TILE_SIZE / 2;
    world.addComponent(entity, TransformStore, { x: wx, y: wy, rotation: 0 });
    world.addComponent(entity, BarricadeStore, {
      tileX, tileY, currentHp: hp, maxHp: 200, destroyed: false,
    });
    return entity;
  }

  describe('barricade attack', () => {
    it('zombie attacks nearby barricade when cooldown is ready', () => {
      // Player far away so zombie won't reach them
      createPlayer(900, 900);
      // Barricade at tile (5,5) → center at (176, 176)
      const barricadeId = createBarricade(5, 5, 200);
      // Zombie adjacent to barricade (within attackRange = size + TILE_SIZE/2 = 16+16 = 32)
      createZombie(176, 200);

      system.update(world, 16);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(190); // 200 - 10 damage
    });

    it('zombie prioritizes player damage over barricade attack', () => {
      // Player overlapping with zombie (within contact range)
      const player = createPlayer(200, 200);
      const barricadeId = createBarricade(6, 6, 200);
      // Zombie overlaps player AND is near barricade
      createZombie(210, 200);

      system.update(world, 16);

      // Player should take damage
      const h = HealthStore.get(player) as Health;
      expect(h.current).toBe(90);
      // Barricade should NOT take damage (player damage used the attack)
      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(200);
    });

    it('zombie does not attack destroyed barricade', () => {
      createPlayer(900, 900);
      const barricadeId = createBarricade(5, 5, 0); // Already destroyed
      createZombie(176, 200);

      system.update(world, 16);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(0);
    });

    it('attack cooldown applies to barricade attacks', () => {
      createPlayer(900, 900);
      const barricadeId = createBarricade(5, 5, 200);
      createZombie(176, 200);

      // First hit
      system.update(world, 16);
      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(190);

      // Second tick — cooldown still active
      system.update(world, 100);
      expect(barricade?.currentHp).toBe(190); // No additional damage
    });

    it('zombie attacks barricade after cooldown expires', () => {
      createPlayer(900, 900);
      const barricadeId = createBarricade(5, 5, 200);
      // Speed 0 so zombie stays in range during cooldown
      createZombie(176, 200, { speed: 0 });

      // First hit
      system.update(world, 16);
      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(190);

      // Wait for cooldown (1000ms)
      system.update(world, 1000);
      expect(barricade?.currentHp).toBe(180); // Second hit
    });

    it('zombie does not attack out-of-range barricade', () => {
      createPlayer(900, 900);
      const barricadeId = createBarricade(5, 5, 200); // center (176, 176)
      createZombie(176, 400); // Far from barricade

      system.update(world, 16);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(200); // No damage
    });

    it('zombie attacks only one barricade per tick', () => {
      createPlayer(900, 900);
      const b1 = createBarricade(5, 5, 200); // center (176, 176)
      const b2 = createBarricade(5, 6, 200); // center (176, 208)
      // Zombie between both barricades
      createZombie(176, 192);

      system.update(world, 16);

      const bar1 = BarricadeStore.get(b1);
      const bar2 = BarricadeStore.get(b2);
      // Only one should be damaged (total damage = 10, not 20)
      const totalDamage = (200 - (bar1?.currentHp ?? 0)) + (200 - (bar2?.currentHp ?? 0));
      expect(totalDamage).toBe(10);
    });
  });

  describe('tile-based wall collision', () => {
    it('zombie stops when moving into wall tile', () => {
      // Wall row at y=6, columns 10-20
      const walls: Array<[number, number]> = [];
      for (let x = 10; x <= 20; x++) walls.push([x, 6]);
      const tileMap = createTestTileMap(32, 32, walls);

      resetAllComponentStores();

      const w = new World();
      w.registerStore(TransformStore);
      w.registerStore(HealthStore);
      w.registerStore(PlayerTagStore);
      w.registerStore(ZombieTagStore);

      const tileSystem = new ZombieAISystem(tileMap);
      w.addSystem(tileSystem);

      // Player above the wall — zombie must approach from below
      const pEntity = w.createEntity();
      w.addComponent(pEntity, TransformStore, { x: 15 * TILE_SIZE + 16, y: 4 * TILE_SIZE + 16, rotation: 0 });
      w.addComponent(pEntity, PlayerTagStore, { speed: 200 });
      w.addComponent(pEntity, HealthStore, {
        current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
        damageFlashTimer: 0, damageFlashDuration: 200,
      });

      // Zombie below the wall, moving up toward player
      // Wall bottom edge = (6+1)*32 = 224, zombie size = 16 → stops at 240
      const zEntity = w.createEntity();
      w.addComponent(zEntity, TransformStore, { x: 15 * TILE_SIZE + 16, y: 242, rotation: 0 });
      w.addComponent(zEntity, ZombieTagStore, {
        zombieType: 'standard', speed: 200, damage: 10,
        attackCooldownMs: 1000, attackCooldownTimer: 0, size: 16, lootValue: 10, explosionRadius: 0, explosionDamage: 0, isBoss: false,
        stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
      });
      w.addComponent(zEntity, HealthStore, {
        current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });

      w.update(16);

      const t = TransformStore.get(zEntity) as Transform;
      expect(t.y).toBeCloseTo(240, 0);
    });

    it('zombie slides along wall when moving diagonally', () => {
      const walls: Array<[number, number]> = [];
      for (let x = 10; x <= 20; x++) walls.push([x, 6]);
      const tileMap = createTestTileMap(32, 32, walls);

      resetAllComponentStores();

      const w = new World();
      w.registerStore(TransformStore);
      w.registerStore(HealthStore);
      w.registerStore(PlayerTagStore);
      w.registerStore(ZombieTagStore);

      const tileSystem = new ZombieAISystem(tileMap);
      w.addSystem(tileSystem);

      // Player above and to the right
      const pEntity = w.createEntity();
      w.addComponent(pEntity, TransformStore, { x: 18 * TILE_SIZE + 16, y: 4 * TILE_SIZE + 16, rotation: 0 });
      w.addComponent(pEntity, PlayerTagStore, { speed: 200 });
      w.addComponent(pEntity, HealthStore, {
        current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
        damageFlashTimer: 0, damageFlashDuration: 200,
      });

      const startX = 15 * TILE_SIZE + 16;
      const zEntity = w.createEntity();
      w.addComponent(zEntity, TransformStore, { x: startX, y: 242, rotation: 0 });
      w.addComponent(zEntity, ZombieTagStore, {
        zombieType: 'standard', speed: 200, damage: 10,
        attackCooldownMs: 1000, attackCooldownTimer: 0, size: 16, lootValue: 10, explosionRadius: 0, explosionDamage: 0, isBoss: false,
        stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
      });
      w.addComponent(zEntity, HealthStore, {
        current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });

      w.update(16);

      const t = TransformStore.get(zEntity) as Transform;
      expect(t.x).toBeGreaterThan(startX); // Slid along wall
      expect(t.y).toBeCloseTo(240, 0); // Blocked by wall
    });
  });

  describe('corrupted ranged attack', () => {
    it('fires a projectile when player is within bolt range and cooldown is ready', () => {
      const spawned: Array<{ x: number; y: number; damage: number; hitsPlayers?: boolean; weaponType?: string }> = [];
      const mockProjectileManager = {
        spawn: (params: Record<string, unknown>) => {
          spawned.push(params as typeof spawned[0]);
          return 1;
        },
      } as unknown as import('../entities/projectile').ProjectileManager;

      const rangedSystem = new ZombieAISystem(undefined, mockProjectileManager);
      world.addSystem(rangedSystem);

      createPlayer(300, 300);
      createZombie(200, 300, {
        zombieType: 'corrupted',
        boltCooldownMs: 2000,
        boltCooldownTimer: 0, // ready to fire
        boltSpeed: 120,
        boltDamage: 15,
        boltRange: 400,
      });

      rangedSystem.update(world, 16);

      expect(spawned).toHaveLength(1);
      expect(spawned[0]?.damage).toBe(15);
      expect(spawned[0]?.hitsPlayers).toBe(true);
      expect(spawned[0]?.weaponType).toBe('corrupted_bolt');
    });

    it('does not fire when player is out of bolt range', () => {
      const spawned: unknown[] = [];
      const mockProjectileManager = {
        spawn: (params: unknown) => { spawned.push(params); return 1; },
      } as unknown as import('../entities/projectile').ProjectileManager;

      const rangedSystem = new ZombieAISystem(undefined, mockProjectileManager);
      world.addSystem(rangedSystem);

      createPlayer(1000, 300); // far away
      createZombie(200, 300, {
        zombieType: 'corrupted',
        boltCooldownMs: 2000,
        boltCooldownTimer: 0,
        boltSpeed: 120,
        boltDamage: 15,
        boltRange: 400,
      });

      rangedSystem.update(world, 16);

      expect(spawned).toHaveLength(0);
    });

    it('respects bolt cooldown timer', () => {
      const spawned: unknown[] = [];
      const mockProjectileManager = {
        spawn: (params: unknown) => { spawned.push(params); return 1; },
      } as unknown as import('../entities/projectile').ProjectileManager;

      const rangedSystem = new ZombieAISystem(undefined, mockProjectileManager);
      world.addSystem(rangedSystem);

      createPlayer(300, 300);
      const zombie = createZombie(200, 300, {
        zombieType: 'corrupted',
        boltCooldownMs: 2000,
        boltCooldownTimer: 1000, // still on cooldown
        boltSpeed: 120,
        boltDamage: 15,
        boltRange: 400,
      });

      rangedSystem.update(world, 16); // Only 16ms elapsed, still 984ms remaining

      expect(spawned).toHaveLength(0);

      // Now tick past the cooldown
      rangedSystem.update(world, 1000);
      expect(spawned).toHaveLength(1);

      // Check cooldown was reset
      const tag = ZombieTagStore.get(zombie);
      expect(tag?.boltCooldownTimer).toBe(2000);
    });
  });
});

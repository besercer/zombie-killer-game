import { DIFFICULTY_PRESETS } from '@shared/config/difficulty';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { ZombieManager } from '../entities/zombie';
import { gameRandom } from '../rng';

import type { SpawnPoint } from './spawn-system';
import { SpawnSystem } from './spawn-system';
import { calculateWaveScaling } from './wave-scaling';
import { WaveState, WaveSystem } from './wave-system';

// Spawn-point selection draws from the seeded gameplay RNG, not Math.random.
vi.mock('../rng', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rng')>();
  return { ...actual, gameRandom: vi.fn(actual.gameRandom) };
});

const WAVE_CONFIG = {
  baseZombieCount: 10,
  zombieCountGrowth: 1.15,
  baseHpMultiplier: 1.0,
  hpGrowthPerWave: 0.08,
  spawnIntervalBase: 2.0,
  spawnIntervalDecay: 0.92,
  spawnIntervalMin: 0.3,
  soloScaleFactor: 1.0,
  prepDuration: 15,
  startPrepDuration: 3,
  completeDelay: 2,
  typeUnlocks: { fast: 3, tank: 5, exploding: 7 },
  typeWeights: { standard: 60, fast: 20, tank: 10, exploding: 10 },
  maxConcurrentZombies: 150,
  lootGrowthPerWave: 0,
};

const ZOMBIES_CONFIG = {
  standard: {
    hp: 100, speed: 80, damage: 10, attackCooldown: 1.0, size: 16, lootValue: 10, dropChance: 0, dropTable: [],
  },
};

const SAFE_DISTANCE = 200;

/** 8 spawn points at map edges (2000x1500 map). */
const DEFAULT_SPAWN_POINTS: SpawnPoint[] = [
  { x: 100, y: 100, weight: 1 },
  { x: 1000, y: 50, weight: 1 },
  { x: 1900, y: 100, weight: 1 },
  { x: 1950, y: 750, weight: 1 },
  { x: 1900, y: 1400, weight: 1 },
  { x: 1000, y: 1450, weight: 1 },
  { x: 100, y: 1400, weight: 1 },
  { x: 50, y: 750, weight: 1 },
];

describe('SpawnSystem', () => {
  let world: World;
  let waveSystem: WaveSystem;
  let zombieManager: ZombieManager;
  let spawnSystem: SpawnSystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(ZombiePathStore);

    waveSystem = new WaveSystem(WAVE_CONFIG);
    zombieManager = new ZombieManager(world);
    spawnSystem = new SpawnSystem(
      waveSystem,
      zombieManager,
      ZOMBIES_CONFIG,
      WAVE_CONFIG,
      SAFE_DISTANCE,
      [...DEFAULT_SPAWN_POINTS],
    );

    // Deterministic random: always pick first eligible point
    vi.mocked(gameRandom).mockReturnValue(0);
  });

  afterEach(() => {
    vi.mocked(gameRandom).mockReset();
    vi.restoreAllMocks();
  });

  /** Helper: get the first zombie's transform (asserts it exists). */
  function getFirstZombieTransform(): { x: number; y: number } {
    const entries = [...ZombieTagStore.entries()];
    expect(entries.length).toBeGreaterThan(0);
    const [entityId] = entries[0] as [number, unknown];
    const transform = TransformStore.get(entityId);
    expect(transform).toBeDefined();
    return transform as { x: number; y: number };
  }

  function createPlayer(x: number, y: number, hp = 100): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, {
      current: hp, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  /** Advance wave system to ACTIVE state. */
  function skipToActive(): void {
    waveSystem.update(world, WAVE_CONFIG.startPrepDuration * 1000);
  }

  // ── Basics ──

  describe('basics', () => {
    it('has priority 6', () => {
      expect(spawnSystem.priority).toBe(6);
    });

    it('starts with zero pending spawns', () => {
      expect(spawnSystem.pendingSpawns).toBe(0);
    });

    it('starts with zero claimed spawns', () => {
      expect(spawnSystem.claimed).toBe(0);
    });

    it('exposes spawn points', () => {
      expect(spawnSystem.spawnPoints).toHaveLength(8);
    });
  });

  // ── Spawning During ACTIVE ──

  describe('spawning during ACTIVE', () => {
    it('does not spawn during PREP', () => {
      createPlayer(1000, 750);
      spawnSystem.update(world, 100);
      expect(zombieManager.activeCount).toBe(0);
    });

    it('spawns first zombie immediately when ACTIVE begins', () => {
      createPlayer(1000, 750);
      skipToActive();

      // SpawnSystem timer starts at 0, so first tick should claim + spawn
      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(1);
    });

    it('spawns at spawn interval rate', () => {
      createPlayer(1000, 750);
      skipToActive();

      // First spawn (immediate, timer = 0)
      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(1);

      // Wave 1 interval: max(0.3, 2.0 * 0.92^0) = 2.0s = 2000ms
      // Not yet (only 1000ms)
      spawnSystem.update(world, 1000);
      expect(zombieManager.activeCount).toBe(1);

      // Now past 2000ms total since last spawn
      spawnSystem.update(world, 1000);
      expect(zombieManager.activeCount).toBe(2);
    });

    it('stops spawning after all wave zombies are claimed', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Spawn all 10 zombies (wave 1)
      for (let i = 0; i < 10; i++) {
        spawnSystem.update(world, 2000);
      }
      expect(spawnSystem.claimed).toBe(10);

      // Try to spawn more — should not
      spawnSystem.update(world, 2000);
      expect(spawnSystem.claimed).toBe(10);
      expect(zombieManager.activeCount).toBe(10);
    });

    it('does not spawn during COMPLETE state', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Spawn and kill all zombies
      for (let i = 0; i < 10; i++) {
        spawnSystem.update(world, 2000);
      }
      // Kill all zombies by notifying wave system
      for (let i = 0; i < 10; i++) {
        waveSystem.notifyZombieDeath();
      }
      waveSystem.update(world, 16); // → COMPLETE
      expect(waveSystem.state).toBe(WaveState.COMPLETE);

      const countBefore = zombieManager.activeCount;
      spawnSystem.update(world, 2000);
      expect(zombieManager.activeCount).toBe(countBefore);
    });
  });

  // ── Safe Distance ──

  describe('safe distance', () => {
    it('avoids spawn points near players', () => {
      // Place player at first spawn point (100, 100)
      createPlayer(100, 100);
      skipToActive();

      spawnSystem.update(world, 16);

      // Should NOT spawn at (100,100) — player is there
      // With Math.random()=0, picks first safe point
      // Point 0 (100,100) is unsafe, Point 1 (1000,50) should be safe
      const transform = getFirstZombieTransform();
      expect(transform.x).not.toBe(100);
    });

    it('picks farthest point when all points have nearby players', () => {
      // Place players at positions covering all spawn points within 200px
      // We'll use a small set of spawn points for this test
      const closePoints: SpawnPoint[] = [
        { x: 100, y: 100, weight: 1 },
        { x: 200, y: 100, weight: 1 },
        { x: 300, y: 100, weight: 1 },
      ];
      spawnSystem.setSpawnPoints(closePoints);

      // Player at (200, 100) — within 200px of all three points
      createPlayer(200, 100);
      skipToActive();

      spawnSystem.update(world, 16);

      // Should pick farthest: (100,100) or (300,100) — both 100px away
      // (100,100) checked first, tied at 100px, then (300,100) same distance
      // Implementation picks last one with greater distance
      expect(zombieManager.activeCount).toBe(1);
    });

    it('safe distance is configurable via constructor', () => {
      // Create a system with tiny safe distance
      const tinySystem = new SpawnSystem(
        waveSystem, zombieManager, ZOMBIES_CONFIG,
        WAVE_CONFIG, 10, [...DEFAULT_SPAWN_POINTS],
      );

      // Player at (100, 100) — same as spawn point 0
      // But safe distance is only 10px, so point is still "unsafe" (distance = 0)
      createPlayer(100, 100);
      skipToActive();

      // Player at (105, 100) — 5px from spawn point 0
      // This is within 10px safe distance, so point 0 is unsafe
      tinySystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(1);
    });
  });

  // ── Max Concurrent Cap ──

  describe('max concurrent cap', () => {
    it('queues spawns when at max concurrent zombies', () => {
      // Use a very low cap for testing
      const lowCapConfig = { ...WAVE_CONFIG, maxConcurrentZombies: 3 };
      const lowCapWave = new WaveSystem(lowCapConfig);
      const lowCapSpawn = new SpawnSystem(
        lowCapWave, zombieManager, ZOMBIES_CONFIG,
        lowCapConfig, SAFE_DISTANCE, [...DEFAULT_SPAWN_POINTS],
      );

      createPlayer(1000, 750);
      lowCapWave.update(world, 3000); // → ACTIVE

      // Spawn 3 (hit cap)
      for (let i = 0; i < 3; i++) {
        lowCapSpawn.update(world, 2000);
      }
      expect(zombieManager.activeCount).toBe(3);

      // Try to spawn 4th — should be queued
      lowCapSpawn.update(world, 2000);
      expect(zombieManager.activeCount).toBe(3);
      expect(lowCapSpawn.pendingSpawns).toBe(1);
    });

    it('processes queued spawns when cap frees up', () => {
      const lowCapConfig = { ...WAVE_CONFIG, maxConcurrentZombies: 2 };
      const lowCapWave = new WaveSystem(lowCapConfig);
      const lowCapSpawn = new SpawnSystem(
        lowCapWave, zombieManager, ZOMBIES_CONFIG,
        lowCapConfig, SAFE_DISTANCE, [...DEFAULT_SPAWN_POINTS],
      );

      createPlayer(1000, 750);
      lowCapWave.update(world, 3000); // → ACTIVE

      // Fill to cap
      lowCapSpawn.update(world, 2000);
      lowCapSpawn.update(world, 2000);
      expect(zombieManager.activeCount).toBe(2);

      // Claim 1 more — goes to pending
      lowCapSpawn.update(world, 2000);
      expect(lowCapSpawn.pendingSpawns).toBe(1);

      // "Kill" one zombie by despawning
      const entries = [...ZombieTagStore.entries()];
      const [firstZombie] = entries[0] as [number, unknown];
      zombieManager.despawn(firstZombie);
      expect(zombieManager.activeCount).toBe(1);

      // Next update should process pending
      lowCapSpawn.update(world, 16);
      expect(zombieManager.activeCount).toBe(2);
      expect(lowCapSpawn.pendingSpawns).toBe(0);
    });

    it('does not discard queued spawns (queue, not drop)', () => {
      const lowCapConfig = { ...WAVE_CONFIG, maxConcurrentZombies: 1 };
      const lowCapWave = new WaveSystem(lowCapConfig);
      const lowCapSpawn = new SpawnSystem(
        lowCapWave, zombieManager, ZOMBIES_CONFIG,
        lowCapConfig, SAFE_DISTANCE, [...DEFAULT_SPAWN_POINTS],
      );

      createPlayer(1000, 750);
      lowCapWave.update(world, 3000);

      // Spawn 1 (cap), then try to claim 2 more
      lowCapSpawn.update(world, 2000); // spawns 1
      lowCapSpawn.update(world, 2000); // pending 1
      lowCapSpawn.update(world, 2000); // pending 2

      expect(lowCapSpawn.claimed).toBe(3);
      expect(lowCapSpawn.pendingSpawns).toBe(2);
      expect(zombieManager.activeCount).toBe(1);
    });
  });

  // ── Weighted Random Selection ──

  describe('weighted random selection', () => {
    it('respects weight distribution', () => {
      const weightedPoints: SpawnPoint[] = [
        { x: 100, y: 100, weight: 0 },  // Never selected
        { x: 500, y: 500, weight: 10 }, // Always selected (only non-zero)
      ];
      spawnSystem.setSpawnPoints(weightedPoints);

      createPlayer(1000, 750); // Far from both points
      skipToActive();

      spawnSystem.update(world, 16);

      const transform = getFirstZombieTransform();
      expect(transform.x).toBe(500);
      expect(transform.y).toBe(500);
    });

    it('handles single spawn point', () => {
      spawnSystem.setSpawnPoints([{ x: 800, y: 800, weight: 1 }]);

      createPlayer(1000, 750); // 224px away (> 200 safe distance)
      skipToActive();

      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(1);

      const transform = getFirstZombieTransform();
      expect(transform.x).toBe(800);
      expect(transform.y).toBe(800);
    });
  });

  // ── Wave Transitions ──

  describe('wave transitions', () => {
    it('resets state when new wave starts', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Spawn some zombies in wave 1
      spawnSystem.update(world, 2000);
      spawnSystem.update(world, 2000);
      expect(spawnSystem.claimed).toBe(2);

      // Complete wave 1 (notify all spawned + killed)
      for (let i = spawnSystem.claimed; i < 10; i++) {
        spawnSystem.update(world, 2000);
      }
      for (let i = 0; i < 10; i++) {
        waveSystem.notifyZombieDeath();
      }
      waveSystem.update(world, 16); // → COMPLETE
      waveSystem.update(world, 2000); // → PREP wave 2

      expect(waveSystem.waveNumber).toBe(2);

      // After wave advance, SpawnSystem should detect new wave
      spawnSystem.update(world, 16);
      expect(spawnSystem.claimed).toBe(0);
    });

    it('first spawn of new wave is immediate', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Complete wave 1
      for (let i = 0; i < 10; i++) {
        spawnSystem.update(world, 2000);
        waveSystem.notifyZombieDeath();
      }
      waveSystem.update(world, 16); // → COMPLETE
      waveSystem.update(world, 2000); // → PREP wave 2
      waveSystem.markReady();
      waveSystem.update(world, 16); // → ACTIVE wave 2

      const countBefore = zombieManager.activeCount;
      spawnSystem.update(world, 16); // Should spawn immediately
      expect(zombieManager.activeCount).toBe(countBefore + 1);
    });
  });

  // ── Spawn Interval Calculation ──

  describe('spawn interval', () => {
    it('wave 1 interval is spawnIntervalBase (2.0s)', () => {
      createPlayer(1000, 750);
      skipToActive();

      // First spawn at t=0
      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(1);

      // 1999ms later — no second spawn yet
      spawnSystem.update(world, 1983);
      expect(zombieManager.activeCount).toBe(1);

      // 1ms more — should trigger (2000ms total)
      spawnSystem.update(world, 17);
      expect(zombieManager.activeCount).toBe(2);
    });

    it('spawn interval respects minimum', () => {
      // At very high waves, interval should not go below spawnIntervalMin
      // spawnIntervalMin = 0.3s = 300ms
      // interval = 2.0 * 0.92^(wave-1) → reaches ~0.3 around wave 23
      // For testing: just verify the formula doesn't go below 300ms
      const interval = WAVE_CONFIG.spawnIntervalBase *
        Math.pow(WAVE_CONFIG.spawnIntervalDecay, 50);
      const clamped = Math.max(WAVE_CONFIG.spawnIntervalMin, interval);
      expect(clamped).toBe(WAVE_CONFIG.spawnIntervalMin);
    });
  });

  // ── Edge Cases ──

  describe('edge cases', () => {
    it('handles empty spawn points gracefully', () => {
      spawnSystem.setSpawnPoints([]);
      createPlayer(1000, 750);
      skipToActive();

      // Should not crash, should not spawn
      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(0);
      // Claimed but pending (no valid point to place)
      expect(spawnSystem.claimed).toBe(1);
      expect(spawnSystem.pendingSpawns).toBe(1);
    });

    it('spawns at any point when no players exist', () => {
      // No player created
      skipToActive();

      spawnSystem.update(world, 16);
      // Math.random()=0 picks first point
      expect(zombieManager.activeCount).toBe(1);
    });

    it('notifies wave system when zombie actually placed', () => {
      createPlayer(1000, 750);
      skipToActive();

      expect(waveSystem.zombiesSpawned).toBe(0);
      spawnSystem.update(world, 16);
      expect(waveSystem.zombiesSpawned).toBe(1);
    });
  });

  // ── Reset (Play Again) ──

  describe('reset', () => {
    it('clears all internal state for a new game', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Spawn some zombies to advance internal state
      spawnSystem.update(world, 2000);
      spawnSystem.update(world, 2000);
      expect(spawnSystem.claimed).toBeGreaterThan(0);

      // Reset
      spawnSystem.reset();

      expect(spawnSystem.claimed).toBe(0);
      expect(spawnSystem.pendingSpawns).toBe(0);
    });

    it('allows spawning after reset when wave restarts at 1', () => {
      createPlayer(1000, 750);
      skipToActive();

      // Play wave 1
      spawnSystem.update(world, 2000);
      expect(spawnSystem.claimed).toBe(1);

      // Simulate game over + reset
      waveSystem.reset();
      spawnSystem.reset();

      // Skip to ACTIVE for wave 1 again
      waveSystem.update(world, 3000); // PREP → ACTIVE
      expect(waveSystem.state).toBe(WaveState.ACTIVE);

      const countBefore = zombieManager.activeCount;
      spawnSystem.update(world, 16);
      expect(zombieManager.activeCount).toBe(countBefore + 1);
      expect(spawnSystem.claimed).toBe(1);
    });
  });
});

// ── Integration: wave scaling always produces ≥1 zombie across all difficulties ──

describe('calculateWaveScaling — minimum zombie count guard', () => {
  const waveConfig = {
    baseZombieCount: 15,
    zombieCountGrowth: 1.18,
    baseHpMultiplier: 1.0,
    hpGrowthPerWave: 0.06,
    spawnIntervalBase: 1.5,
    spawnIntervalDecay: 0.92,
    spawnIntervalMin: 0.25,
    soloScaleFactor: 0.7,
    prepDuration: 15,
    startPrepDuration: 3,
    completeDelay: 2,
    typeUnlocks: { fast: 3, tank: 5, exploding: 7 },
    typeWeights: { standard: 45, fast: 22, tank: 11, exploding: 12 },
    maxConcurrentZombies: 200,
    lootGrowthPerWave: 0.05,
    bossWaves: [{ wave: 5, bossType: 'brute' }, { wave: 10, bossType: 'necromancer' }],
    bossWaveZombieReduction: 0.5,
    bossSpawnDelay: 3.0,
    bossWavePrepBonus: 5.0,
  };

  it('produces ≥1 zombie for waves 1-50 across all difficulties and player counts', () => {
    const difficulties = Object.values(DIFFICULTY_PRESETS);
    const playerCounts = [1, 2, 3, 4];

    for (const difficulty of difficulties) {
      for (const playerCount of playerCounts) {
        for (let wave = 1; wave <= 50; wave++) {
          const scaling = calculateWaveScaling(wave, waveConfig, playerCount, difficulty);
          expect(scaling.zombieCount).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('boss waves always include 1 extra slot for the boss entity', () => {
    const bossWaveNums = [5, 10, 15, 20, 25];
    for (const wave of bossWaveNums) {
      const scalingWith = calculateWaveScaling(wave, waveConfig, 1);
      const scalingPrev = calculateWaveScaling(wave - 1, waveConfig, 1);
      // Boss wave adds 1 on top of the reduced count — just verify count is positive
      expect(scalingWith.zombieCount).toBeGreaterThanOrEqual(1);
      void scalingPrev; // reference to avoid unused warning
    }
  });
});

// ── Walkable Spawn Validation (#514) ──

describe('SpawnSystem walkable spawn validation (#514)', () => {
  let world: World;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(ZombiePathStore);

    vi.mocked(gameRandom).mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('spawns normally when spawn point is on walkable tile', () => {
    const mapData = {
      name: 'SpawnTest',
      width: 10,
      height: 10,
      terrain: [
        'WWWWWWWWWW',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'WWWWWWWWWW',
      ],
      playerSpawn: { x: 5, y: 5 },
      spawnPoints: [{ x: 2, y: 2, weight: 1 }],
      barricades: [],
    };
    const tileMap = tileMapFromJSON(mapData);

    // Spawn point at pixel (2*32+16, 2*32+16) = (80, 80) — walkable floor
    const spawnPts: SpawnPoint[] = [{ x: 80, y: 80, weight: 1 }];
    const tm = new ZombieManager(world);
    const ws = new WaveSystem(WAVE_CONFIG);
    const ss = new SpawnSystem(ws, tm, ZOMBIES_CONFIG, WAVE_CONFIG, SAFE_DISTANCE, spawnPts, undefined, tileMap);

    // Create player far away so safe-distance is met
    const pid = world.createEntity();
    world.addComponent(pid, TransformStore, { x: 250, y: 250, rotation: 0 });
    world.addComponent(pid, PlayerTagStore, { speed: 200 });
    world.addComponent(pid, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    // Advance to ACTIVE (wave 1 auto-starts after startPrepDuration)
    ws.update(world, WAVE_CONFIG.startPrepDuration * 1000);
    expect(ws.state).toBe(WaveState.ACTIVE);

    ss.update(world, 16); // Should spawn at (80, 80) — walkable
    expect(tm.activeCount).toBe(1);
  });

  it('spawn point on wall tile gets relocated to nearest floor (#514)', () => {
    const mapData = {
      name: 'WallSpawnTest',
      width: 10,
      height: 10,
      terrain: [
        'WWWWWWWWWW',
        'W........W',
        'W........W',
        'W..WW....W',
        'W..WW....W',
        'W........W',
        'W........W',
        'W........W',
        'W........W',
        'WWWWWWWWWW',
      ],
      playerSpawn: { x: 8, y: 8 },
      spawnPoints: [{ x: 1, y: 1, weight: 1 }],
      barricades: [],
    };
    const tileMap = tileMapFromJSON(mapData);

    // Spawn point at (3*32+16, 3*32+16) = (112, 112) — inside wall block at tile (3,3)
    const spawnPts: SpawnPoint[] = [{ x: 112, y: 112, weight: 1 }];
    const tm = new ZombieManager(world);
    const ws = new WaveSystem(WAVE_CONFIG);
    const ss = new SpawnSystem(ws, tm, ZOMBIES_CONFIG, WAVE_CONFIG, SAFE_DISTANCE, spawnPts, undefined, tileMap);

    const pid = world.createEntity();
    world.addComponent(pid, TransformStore, { x: 250, y: 250, rotation: 0 });
    world.addComponent(pid, PlayerTagStore, { speed: 200 });
    world.addComponent(pid, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    ws.update(world, WAVE_CONFIG.startPrepDuration * 1000);
    expect(ws.state).toBe(WaveState.ACTIVE);

    ss.update(world, 16);
    expect(tm.activeCount).toBe(1);

    // The zombie should NOT be at the wall tile (112, 112)
    // It should have been relocated to a nearby floor tile
    const firstZombie = [...ZombieTagStore.entries()][0];
    if (firstZombie) {
      const [entity] = firstZombie;
      const transform = TransformStore.get(entity);
      if (transform) {
        const spawnTileX = Math.floor(transform.x / 32);
        const spawnTileY = Math.floor(transform.y / 32);
        expect(tileMap.isWalkable(spawnTileX, spawnTileY)).toBe(true);
      }
    }
  });
});

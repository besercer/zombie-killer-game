import { BarricadeStore } from '@shared/game/components/barricade';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import type { BossVisual } from '@shared/game/systems/boss-visual-state';
import type { GameStateSnapshot, PlayerState, ZombieState } from '@shared/network/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InterpolationBuffer } from './interpolation';
import { StateSync } from './state-sync';

// ── Store references for cleanup ──

const ALL_STORES = [
  TransformStore, PlayerTagStore, HealthStore, CurrencyStore,
  WeaponStore, ProjectileStore, GrenadeStore, ZombieTagStore, BarricadeStore,
];

/** Clear all global component stores between tests to prevent leakage. */
function clearAllStores(): void {
  for (const store of ALL_STORES) {
    store.clear();
  }
}

/**
 * Safely unwrap a nullable value in tests.
 * Throws a descriptive error instead of using non-null assertions.
 */
function unwrap<T>(value: T | null | undefined, label = 'value'): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be non-null`);
  }
  return value;
}

// ── Helpers ──

function createTestWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(HealthStore);
  world.registerStore(CurrencyStore);
  world.registerStore(WeaponStore);
  world.registerStore(ProjectileStore);
  world.registerStore(GrenadeStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(BarricadeStore);
  return world;
}

function makePlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    entityId: 1,
    playerId: 'local-player',
    nickname: 'Player1',
    colorIndex: 0,
    classId: 'soldier',
    x: 100,
    y: 200,
    rotation: 0,
    hp: 100,
    maxHp: 100,
    speed: 200,
    currency: 50,
    activeWeapon: 'pistol',
    ammoInMag: 12,
    reserveAmmo: 48,
    magazineSize: 12,
    isReloading: false,
    isDowned: false,
    ...overrides,
  };
}

function makeZombieState(overrides: Partial<ZombieState> = {}): ZombieState {
  return {
    entityId: 100,
    zombieType: 'standard',
    x: 300,
    y: 400,
    hp: 50,
    maxHp: 50,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<GameStateSnapshot> = {}): GameStateSnapshot {
  return {
    tick: 1,
    lastProcessedInput: {},
    gameState: 'IN_GAME',
    wave: {
      waveNumber: 1,
      waveState: 'ACTIVE',
      zombiesRemaining: 10,
      zombiesTotal: 10,
      prepTimeLeft: 0,
      isBossWave: false,
    },
    players: [],
    zombies: [],
    projectiles: [],
    barricades: [],
    grenades: [],
    ...overrides,
  };
}

// ── InterpolationBuffer Tests ──

describe('InterpolationBuffer', () => {
  it('starts empty', () => {
    const buffer = new InterpolationBuffer<number>();
    expect(buffer.size).toBe(0);
    expect(buffer.getLatest()).toBeNull();
    expect(buffer.getLatestTick()).toBe(-1);
  });

  it('stores pushed entries', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 10, 1000);
    buffer.push(2, 20, 1050);
    expect(buffer.size).toBe(2);
    expect(buffer.getLatest()).toBe(20);
    expect(buffer.getLatestTick()).toBe(2);
  });

  it('ignores out-of-order ticks', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(5, 50, 1000);
    buffer.push(3, 30, 1050); // Out of order — should be ignored
    expect(buffer.size).toBe(1);
    expect(buffer.getLatestTick()).toBe(5);
  });

  it('ignores duplicate ticks', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 10, 1000);
    buffer.push(1, 15, 1050); // Duplicate tick
    expect(buffer.size).toBe(1);
    expect(buffer.getLatest()).toBe(10);
  });

  it('returns single entry when only one exists', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 42, 1000);
    const result = buffer.interpolate(1025, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(42);
  });

  it('interpolates between two entries at midpoint', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 0, 1000);
    buffer.push(2, 100, 1100);

    const result = buffer.interpolate(1050, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(50);
  });

  it('interpolates at exact start time', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 0, 1000);
    buffer.push(2, 100, 1100);

    const result = buffer.interpolate(1000, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(0);
  });

  it('interpolates at exact end time', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 0, 1000);
    buffer.push(2, 100, 1100);

    const result = buffer.interpolate(1100, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(100);
  });

  it('clamps to latest when render time is beyond buffer', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 10, 1000);
    buffer.push(2, 20, 1100);

    const result = buffer.interpolate(2000, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(20);
  });

  it('returns oldest when render time is before buffer', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 10, 1000);
    buffer.push(2, 20, 1100);

    const result = buffer.interpolate(500, (a, b, t) => a + (b - a) * t);
    expect(result).toBe(10);
  });

  it('evicts oldest entries beyond max buffer size', () => {
    const buffer = new InterpolationBuffer<number>();
    // Push 15 entries (max is 10)
    for (let i = 0; i < 15; i++) {
      buffer.push(i + 1, i * 10, 1000 + i * 50);
    }
    expect(buffer.size).toBe(10);
    // Latest should still be the most recent
    expect(buffer.getLatestTick()).toBe(15);
  });

  it('clears all entries', () => {
    const buffer = new InterpolationBuffer<number>();
    buffer.push(1, 10, 1000);
    buffer.push(2, 20, 1050);
    buffer.clear();
    expect(buffer.size).toBe(0);
    expect(buffer.getLatest()).toBeNull();
  });

  it('returns null when empty', () => {
    const buffer = new InterpolationBuffer<number>();
    const result = buffer.interpolate(1000, (a, b, t) => a + (b - a) * t);
    expect(result).toBeNull();
  });

  it('interpolates objects (transform-like)', () => {
    interface Pos { x: number; y: number }
    const buffer = new InterpolationBuffer<Pos>();
    buffer.push(1, { x: 0, y: 0 }, 1000);
    buffer.push(2, { x: 100, y: 200 }, 1100);

    const result = buffer.interpolate(1050, (a, b, t) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    }));
    expect(result).toEqual({ x: 50, y: 100 });
  });
});

// ── StateSync Tests ──

describe('StateSync', () => {
  let world: World;
  let stateSync: StateSync;

  beforeEach(() => {
    clearAllStores();
    world = createTestWorld();
    stateSync = new StateSync(world, 'local-player');
  });

  afterEach(() => {
    // Flush destroyed entities
    world.update(0);
  });

  describe('initialization', () => {
    it('starts with no local entity', () => {
      expect(stateSync.getLocalEntityId()).toBeNull();
    });

    it('starts with empty player entity map', () => {
      expect(stateSync.getPlayerEntityMap().size).toBe(0);
    });

    it('starts with no wave info', () => {
      expect(stateSync.lastWaveInfo).toBeNull();
    });

    it('starts with no last snapshot', () => {
      expect(stateSync.lastSnapshot).toBeNull();
    });
  });

  describe('local player sync', () => {
    it('creates local player entity on first snapshot', () => {
      const snapshot = makeSnapshot({
        players: [makePlayerState()],
      });

      stateSync.applySnapshot(snapshot, 1000);

      const entityId = stateSync.getLocalEntityId();
      expect(entityId).not.toBeNull();

      const transform = world.getComponent(unwrap(entityId, 'entityId'), TransformStore);
      expect(transform).toEqual({ x: 100, y: 200, rotation: 0 });
    });

    it('creates player with correct health', () => {
      const snapshot = makeSnapshot({
        players: [makePlayerState({ hp: 75, maxHp: 100 })],
      });

      stateSync.applySnapshot(snapshot, 1000);
      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');

      const health = world.getComponent(entityId, HealthStore);
      expect(health?.current).toBe(75);
      expect(health?.max).toBe(100);
    });

    it('creates player with correct currency', () => {
      const snapshot = makeSnapshot({
        players: [makePlayerState({ currency: 250 })],
      });

      stateSync.applySnapshot(snapshot, 1000);
      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');

      const currency = world.getComponent(entityId, CurrencyStore);
      expect(currency?.amount).toBe(250);
    });

    it('updates HP from server (server-authoritative)', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState({ hp: 100 })],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState({ hp: 60 })],
      }), 1050);

      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const health = world.getComponent(entityId, HealthStore);
      expect(health?.current).toBe(60);
    });

    it('updates currency from server (server-authoritative)', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState({ currency: 50 })],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState({ currency: 150 })],
      }), 1050);

      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const currency = world.getComponent(entityId, CurrencyStore);
      expect(currency?.amount).toBe(150);
    });

    it('ignores small position differences (within 2px)', () => {
      // Create player at (100, 200)
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1000);

      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const transform = unwrap(world.getComponent(entityId, TransformStore), 'transform');

      // Simulate local prediction moving player slightly
      transform.x = 101;
      transform.y = 201;

      // Server says (100, 200) — diff ~1.41px, within threshold
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1050);

      // Position should remain at local prediction (no correction)
      expect(transform.x).toBe(101);
      expect(transform.y).toBe(201);
    });

    it('snaps to server position on large difference (>50px)', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1000);

      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const transform = unwrap(world.getComponent(entityId, TransformStore), 'transform');

      // Simulate large local prediction error
      transform.x = 200;
      transform.y = 400;

      // Server says (100, 200) — diff > 50px
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1050);

      expect(transform.x).toBe(100);
      expect(transform.y).toBe(200);
    });

    it('smooth correction for medium position difference (2-50px)', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1000);

      const entityId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const transform = unwrap(world.getComponent(entityId, TransformStore), 'transform');

      // Simulate medium local prediction error (~28px)
      transform.x = 80;
      transform.y = 180;

      // Server says (100, 200)
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState({ x: 100, y: 200 })],
      }), 1050);

      // Position should NOT have snapped (medium difference gets lerped)
      // But correction offset is set — interpolate will apply it
      const beforeX = transform.x;
      const beforeY = transform.y;

      // Apply full correction over 100ms
      stateSync.interpolate(100);

      // After full correction duration, position should be closer to server
      expect(transform.x).toBeGreaterThan(beforeX);
      expect(transform.y).toBeGreaterThan(beforeY);
    });
  });

  describe('remote player sync', () => {
    it('creates remote player entity', () => {
      const snapshot = makeSnapshot({
        players: [
          makePlayerState(),
          makePlayerState({ playerId: 'remote-1', entityId: 2, x: 300, y: 400 }),
        ],
      });

      stateSync.applySnapshot(snapshot, 1000);

      const map = stateSync.getPlayerEntityMap();
      expect(map.size).toBe(2);
      expect(map.has('remote-1')).toBe(true);
    });

    it('removes disconnected remote player', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [
          makePlayerState(),
          makePlayerState({ playerId: 'remote-1', entityId: 2 }),
        ],
      }), 1000);

      expect(stateSync.getPlayerEntityMap().size).toBe(2);

      // Next snapshot without remote-1
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState()],
      }), 1050);

      expect(stateSync.getPlayerEntityMap().size).toBe(1);
      expect(stateSync.getPlayerEntityMap().has('remote-1')).toBe(false);
    });

    it('interpolates remote player position', () => {
      // First snapshot at t=1000
      stateSync.applySnapshot(makeSnapshot({
        tick: 1,
        players: [
          makePlayerState(),
          makePlayerState({ playerId: 'remote-1', entityId: 2, x: 0, y: 0 }),
        ],
      }), 1000);

      // Second snapshot at t=1050
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [
          makePlayerState(),
          makePlayerState({ playerId: 'remote-1', entityId: 2, x: 100, y: 200 }),
        ],
      }), 1050);

      // Mock performance.now to return a value that allows interpolation
      // renderTime = performance.now() - 100ms delay
      // We want renderTime to be at midpoint (1025), so now = 1125
      vi.spyOn(performance, 'now').mockReturnValue(1125);

      stateSync.interpolate(16);

      const remoteEntityId = unwrap(
        stateSync.getPlayerEntityMap().get('remote-1'),
        'remote-1 entityId',
      );
      const transform = world.getComponent(remoteEntityId, TransformStore);

      // At midpoint between (0,0) and (100,200) = (50, 100)
      expect(transform?.x).toBe(50);
      expect(transform?.y).toBe(100);

      vi.restoreAllMocks();
    });
  });

  describe('zombie sync', () => {
    it('creates zombie entities from snapshot', () => {
      const snapshot = makeSnapshot({
        zombies: [makeZombieState()],
      });

      stateSync.applySnapshot(snapshot, 1000);
      world.update(0); // Flush

      const zombies = [...world.query(TransformStore, ZombieTagStore)];
      expect(zombies).toHaveLength(1);

      const transform = zombies[0]?.[1];
      expect(transform?.x).toBe(300);
      expect(transform?.y).toBe(400);
    });

    it('removes dead zombies', () => {
      stateSync.applySnapshot(makeSnapshot({
        zombies: [makeZombieState({ entityId: 100 })],
      }), 1000);

      // Next snapshot without the zombie
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        zombies: [],
      }), 1050);

      world.update(0); // Flush destroyed
      const zombies = [...world.query(TransformStore, ZombieTagStore)];
      expect(zombies).toHaveLength(0);
    });

    it('updates zombie HP from server', () => {
      stateSync.applySnapshot(makeSnapshot({
        zombies: [makeZombieState({ hp: 50, maxHp: 50 })],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        zombies: [makeZombieState({ hp: 25, maxHp: 50 })],
      }), 1050);

      const zombies = [...world.query(HealthStore, ZombieTagStore)];
      expect(zombies[0]?.[1].current).toBe(25);
    });

    it('interpolates zombie positions', () => {
      stateSync.applySnapshot(makeSnapshot({
        tick: 1,
        zombies: [makeZombieState({ entityId: 100, x: 0, y: 0 })],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        zombies: [makeZombieState({ entityId: 100, x: 200, y: 400 })],
      }), 1050);

      // renderTime = 1125 - 100 = 1025 (midpoint of 1000..1050)
      vi.spyOn(performance, 'now').mockReturnValue(1125);
      stateSync.interpolate(16);

      const zombies = [...world.query(TransformStore, ZombieTagStore)];
      const transform = zombies[0]?.[1];
      expect(transform?.x).toBe(100);
      expect(transform?.y).toBe(200);

      vi.restoreAllMocks();
    });

    it('handles multiple zombies', () => {
      stateSync.applySnapshot(makeSnapshot({
        zombies: [
          makeZombieState({ entityId: 100, x: 10, y: 20 }),
          makeZombieState({ entityId: 101, zombieType: 'fast', x: 30, y: 40 }),
          makeZombieState({ entityId: 102, zombieType: 'tank', x: 50, y: 60 }),
        ],
      }), 1000);

      const zombies = [...world.query(TransformStore, ZombieTagStore)];
      expect(zombies).toHaveLength(3);
    });
  });

  describe('boss sync (MP boss:* synthesis)', () => {
    let bus: EventBus;
    let bossSync: StateSync;

    beforeEach(() => {
      bus = new EventBus();
      bossSync = new StateSync(world, 'local-player', bus);
    });

    function makeBossVisual(overrides: Partial<BossVisual> = {}): BossVisual {
      return {
        entityId: 100,
        bossType: 'brute',
        aiPhase: 'PURSUE',
        enraged: false,
        telegraph: null,
        hazards: [],
        ...overrides,
      };
    }

    function applyBossSnapshot(
      boss: BossVisual | undefined,
      tick: number,
      zOverrides: Partial<ZombieState> = {},
    ): void {
      const zombie = makeZombieState({
        entityId: 100,
        zombieType: 'brute',
        hp: 1800,
        maxHp: 1800,
        ...zOverrides,
      });
      if (boss) zombie.boss = boss;
      bossSync.applySnapshot(makeSnapshot({ tick, zombies: [zombie] }));
    }

    it('emits boss:spawned when a boss first appears in a snapshot', () => {
      const spawned: { bossType: string; x: number; y: number }[] = [];
      bus.on('boss:spawned', (data) => { spawned.push(data); });

      applyBossSnapshot(makeBossVisual(), 1);
      expect(spawned).toHaveLength(1);
      expect(spawned[0]?.bossType).toBe('brute');
      expect(spawned[0]?.x).toBe(300);

      // Subsequent snapshots do NOT re-emit
      applyBossSnapshot(makeBossVisual(), 2);
      expect(spawned).toHaveLength(1);
    });

    it('re-keys the boss visual to the local entity id', () => {
      applyBossSnapshot(makeBossVisual(), 1);

      const visuals = bossSync.getBossVisuals();
      expect(visuals.size).toBe(1);
      const [localId, visual] = unwrap([...visuals.entries()][0], 'boss visual entry');
      expect(visual.entityId).toBe(localId);
      // The visual is NOT keyed by the server id (server id 100 stays server-side)
      const zombieTag = ZombieTagStore.get(localId);
      expect(zombieTag?.isBoss).toBe(true);
    });

    it('emits boss:enraged only on the rising edge', () => {
      let enragedCount = 0;
      bus.on('boss:enraged', () => { enragedCount += 1; });

      applyBossSnapshot(makeBossVisual({ enraged: false }), 1);
      applyBossSnapshot(makeBossVisual({ enraged: true }), 2);
      applyBossSnapshot(makeBossVisual({ enraged: true }), 3);

      expect(enragedCount).toBe(1);
    });

    it('emits boss:phaseChange when the hivemind phase increases', () => {
      const phases: number[] = [];
      bus.on('boss:phaseChange', (data) => { phases.push(data.phase); });

      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 1 }), 1, { zombieType: 'hivemind' });
      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 2 }), 2, { zombieType: 'hivemind' });
      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 2 }), 3, { zombieType: 'hivemind' });
      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 3 }), 4, { zombieType: 'hivemind' });

      expect(phases).toEqual([2, 3]);
    });

    it('emits boss:slamStart when the boss enters SLAM_WINDUP', () => {
      const slams: { radius: number }[] = [];
      bus.on('boss:slamStart', (data) => { slams.push(data); });

      applyBossSnapshot(makeBossVisual(), 1);
      applyBossSnapshot(makeBossVisual({
        aiPhase: 'SLAM_WINDUP',
        telegraph: { kind: 'slam', progress: 0.1, x: 300, y: 400, radius: 120 },
      }), 2);

      expect(slams).toHaveLength(1);
      expect(slams[0]?.radius).toBe(120);
    });

    it('emits boss:slamImpact when leaving SLAM_WINDUP even if the impact phase was skipped', () => {
      const impacts: { radius: number }[] = [];
      bus.on('boss:slamImpact', (data) => { impacts.push(data); });

      applyBossSnapshot(makeBossVisual({
        aiPhase: 'SLAM_WINDUP',
        telegraph: { kind: 'slam', progress: 0.9, x: 300, y: 400, radius: 120 },
      }), 1);
      // 20 Hz snapshots usually skip the 1-tick SLAM_IMPACT phase entirely
      applyBossSnapshot(makeBossVisual({ aiPhase: 'RECOVER' }), 2);

      expect(impacts).toHaveLength(1);
      expect(impacts[0]?.radius).toBe(120);
    });

    it('emits boss:chargeStart with the locked lane direction when leaving CHARGE_WINDUP', () => {
      const charges: { vx: number; vy: number }[] = [];
      bus.on('boss:chargeStart', (data) => { charges.push(data); });

      applyBossSnapshot(makeBossVisual({
        aiPhase: 'CHARGE_WINDUP',
        telegraph: {
          kind: 'charge', progress: 0.8, x: 300, y: 400,
          radius: 40, dirX: 0.6, dirY: 0.8, length: 400, width: 96,
        },
      }), 1);
      applyBossSnapshot(makeBossVisual({ aiPhase: 'CHARGE' }), 2);

      expect(charges).toHaveLength(1);
      expect(charges[0]?.vx).toBeCloseTo(0.6, 5);
      expect(charges[0]?.vy).toBeCloseTo(0.8, 5);
    });

    it('emits boss:tentacleWindup with the telegraphed points, then boss:tentacleSpawn', () => {
      const windups: { positions: { x: number; y: number; radius: number }[] }[] = [];
      const spawns: { count: number }[] = [];
      bus.on('boss:tentacleWindup', (data) => { windups.push(data); });
      bus.on('boss:tentacleSpawn', (data) => { spawns.push(data); });

      const points = [
        { x: 350, y: 420, radius: 80 },
        { x: 250, y: 380, radius: 80 },
      ];
      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 2 }), 1, { zombieType: 'hivemind' });
      applyBossSnapshot(makeBossVisual({
        bossType: 'hivemind',
        hivemindPhase: 2,
        aiPhase: 'TENTACLE_WINDUP',
        telegraph: { kind: 'tentacle', progress: 0.2, x: 300, y: 400, radius: 80, points },
      }), 2, { zombieType: 'hivemind' });
      applyBossSnapshot(makeBossVisual({ bossType: 'hivemind', hivemindPhase: 2 }), 3, { zombieType: 'hivemind' });

      expect(windups).toHaveLength(1);
      expect(windups[0]?.positions).toHaveLength(2);
      expect(spawns).toHaveLength(1);
      expect(spawns[0]?.count).toBe(2);
    });

    it('emits boss:phaseShift on a large position jump, not on normal movement', () => {
      const shifts: { fromX: number; toX: number }[] = [];
      bus.on('boss:phaseShift', (data) => { shifts.push(data); });

      applyBossSnapshot(makeBossVisual(), 1, { x: 300, y: 400 });
      applyBossSnapshot(makeBossVisual(), 2, { x: 305, y: 400 }); // Normal movement
      applyBossSnapshot(makeBossVisual(), 3, { x: 600, y: 400 }); // Teleport

      expect(shifts).toHaveLength(1);
      expect(shifts[0]?.fromX).toBe(305);
      expect(shifts[0]?.toX).toBe(600);
    });

    it('emits boss:died when the boss disappears from the snapshot', () => {
      const deaths: { bossType: string }[] = [];
      bus.on('boss:died', (data) => { deaths.push(data); });

      applyBossSnapshot(makeBossVisual(), 1);
      bossSync.applySnapshot(makeSnapshot({ tick: 2, zombies: [] }));

      expect(deaths).toHaveLength(1);
      expect(deaths[0]?.bossType).toBe('brute');
      expect(bossSync.getBossVisuals().size).toBe(0);
    });

    it('clears boss tracking on reset', () => {
      applyBossSnapshot(makeBossVisual(), 1);
      expect(bossSync.getBossVisuals().size).toBe(1);

      bossSync.reset();
      expect(bossSync.getBossVisuals().size).toBe(0);

      // A boss after reset counts as newly spawned again
      let spawned = 0;
      bus.on('boss:spawned', () => { spawned += 1; });
      applyBossSnapshot(makeBossVisual(), 3);
      expect(spawned).toBe(1);
    });
  });

  describe('projectile sync', () => {
    it('creates projectile entities', () => {
      stateSync.applySnapshot(makeSnapshot({
        projectiles: [{ entityId: 200, x: 50, y: 60, vx: 500, vy: 0, weaponType: 'pistol' }],
      }), 1000);

      const projectiles = [...world.query(TransformStore, ProjectileStore)];
      expect(projectiles).toHaveLength(1);

      const transform = projectiles[0]?.[1];
      expect(transform?.x).toBe(50);
      expect(transform?.y).toBe(60);
    });

    it('updates projectile positions directly (no interpolation)', () => {
      stateSync.applySnapshot(makeSnapshot({
        projectiles: [{ entityId: 200, x: 50, y: 60, vx: 500, vy: 0, weaponType: 'pistol' }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        projectiles: [{ entityId: 200, x: 150, y: 60, vx: 500, vy: 0, weaponType: 'pistol' }],
      }), 1050);

      const projectiles = [...world.query(TransformStore, ProjectileStore)];
      const transform = projectiles[0]?.[1];
      expect(transform?.x).toBe(150);
    });

    it('removes despawned projectiles', () => {
      stateSync.applySnapshot(makeSnapshot({
        projectiles: [{ entityId: 200, x: 50, y: 60, vx: 500, vy: 0, weaponType: 'pistol' }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        projectiles: [],
      }), 1050);

      world.update(0);
      const projectiles = [...world.query(TransformStore, ProjectileStore)];
      expect(projectiles).toHaveLength(0);
    });
  });

  describe('grenade sync', () => {
    it('creates grenade entities', () => {
      stateSync.applySnapshot(makeSnapshot({
        grenades: [{ entityId: 300, x: 100, y: 200, vx: 50, vy: -50, landed: false }],
      }), 1000);

      const grenades = [...world.query(TransformStore, GrenadeStore)];
      expect(grenades).toHaveLength(1);

      const grenade = grenades[0]?.[2];
      expect(grenade?.landed).toBe(false);
    });

    it('updates grenade state', () => {
      stateSync.applySnapshot(makeSnapshot({
        grenades: [{ entityId: 300, x: 100, y: 200, vx: 50, vy: -50, landed: false }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        grenades: [{ entityId: 300, x: 120, y: 180, vx: 0, vy: 0, landed: true }],
      }), 1050);

      const grenades = [...world.query(TransformStore, GrenadeStore)];
      const transform = grenades[0]?.[1];
      expect(transform?.x).toBe(120);
      expect(transform?.y).toBe(180);

      const grenade = grenades[0]?.[2];
      expect(grenade?.landed).toBe(true);
    });

    it('removes exploded grenades', () => {
      stateSync.applySnapshot(makeSnapshot({
        grenades: [{ entityId: 300, x: 100, y: 200, vx: 0, vy: 0, landed: true }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        grenades: [],
      }), 1050);

      world.update(0);
      const grenades = [...world.query(TransformStore, GrenadeStore)];
      expect(grenades).toHaveLength(0);
    });
  });

  describe('barricade sync', () => {
    it('creates barricade entities', () => {
      stateSync.applySnapshot(makeSnapshot({
        barricades: [{ entityId: 400, tileX: 5, tileY: 10, hp: 100, maxHp: 100 }],
      }), 1000);

      const barricades = [...world.query(TransformStore, BarricadeStore)];
      expect(barricades).toHaveLength(1);

      const barricade = barricades[0]?.[2];
      expect(barricade?.tileX).toBe(5);
      expect(barricade?.tileY).toBe(10);
      expect(barricade?.currentHp).toBe(100);
    });

    it('updates barricade HP from server', () => {
      stateSync.applySnapshot(makeSnapshot({
        barricades: [{ entityId: 400, tileX: 5, tileY: 10, hp: 100, maxHp: 100 }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        barricades: [{ entityId: 400, tileX: 5, tileY: 10, hp: 50, maxHp: 100 }],
      }), 1050);

      const barricades = [...world.query(BarricadeStore)];
      expect(barricades[0]?.[1].currentHp).toBe(50);
    });

    it('removes destroyed barricades', () => {
      stateSync.applySnapshot(makeSnapshot({
        barricades: [{ entityId: 400, tileX: 5, tileY: 10, hp: 100, maxHp: 100 }],
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        barricades: [],
      }), 1050);

      world.update(0);
      const barricades = [...world.query(BarricadeStore)];
      expect(barricades).toHaveLength(0);
    });
  });

  describe('wave info', () => {
    it('stores wave info from snapshot', () => {
      stateSync.applySnapshot(makeSnapshot({
        wave: {
          waveNumber: 3,
          waveState: 'ACTIVE',
          zombiesRemaining: 15,
          zombiesTotal: 20,
          prepTimeLeft: 0,
          isBossWave: false,
        },
      }), 1000);

      expect(stateSync.lastWaveInfo?.waveNumber).toBe(3);
      expect(stateSync.lastWaveInfo?.waveState).toBe('ACTIVE');
      expect(stateSync.lastWaveInfo?.zombiesRemaining).toBe(15);
    });

    it('updates wave info on each snapshot', () => {
      stateSync.applySnapshot(makeSnapshot({
        wave: { waveNumber: 1, waveState: 'PREP', zombiesRemaining: 0, zombiesTotal: 0, prepTimeLeft: 10, isBossWave: false },
      }), 1000);

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        wave: { waveNumber: 1, waveState: 'ACTIVE', zombiesRemaining: 10, zombiesTotal: 10, prepTimeLeft: 0, isBossWave: false },
      }), 1050);

      expect(stateSync.lastWaveInfo?.waveState).toBe('ACTIVE');
      expect(stateSync.lastWaveInfo?.zombiesRemaining).toBe(10);
    });
  });

  describe('reset', () => {
    it('clears all state', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState()],
        zombies: [makeZombieState()],
        projectiles: [{ entityId: 200, x: 0, y: 0, vx: 100, vy: 0, weaponType: 'pistol' }],
        barricades: [{ entityId: 400, tileX: 1, tileY: 1, hp: 100, maxHp: 100 }],
        grenades: [{ entityId: 300, x: 0, y: 0, vx: 0, vy: 0, landed: false }],
      }), 1000);

      stateSync.reset();
      world.update(0); // Flush destroyed

      expect(stateSync.getLocalEntityId()).toBeNull();
      expect(stateSync.getPlayerEntityMap().size).toBe(0);
      expect(stateSync.lastWaveInfo).toBeNull();
      expect(stateSync.lastSnapshot).toBeNull();
    });
  });

  describe('entity reuse across snapshots', () => {
    it('reuses existing player entity across snapshots', () => {
      stateSync.applySnapshot(makeSnapshot({
        players: [makePlayerState()],
      }), 1000);

      const firstEntityId = stateSync.getLocalEntityId();

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [makePlayerState()],
      }), 1050);

      expect(stateSync.getLocalEntityId()).toBe(firstEntityId);
    });

    it('reuses existing zombie entity across snapshots', () => {
      stateSync.applySnapshot(makeSnapshot({
        zombies: [makeZombieState({ entityId: 100 })],
      }), 1000);

      const zombiesBefore = [...world.query(TransformStore, ZombieTagStore)];
      const entityBefore = zombiesBefore[0]?.[0];

      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        zombies: [makeZombieState({ entityId: 100, x: 350, y: 450 })],
      }), 1050);

      const zombiesAfter = [...world.query(TransformStore, ZombieTagStore)];
      expect(zombiesAfter[0]?.[0]).toBe(entityBefore);
    });
  });

  describe('full snapshot lifecycle', () => {
    it('handles a complete game scenario', () => {
      // Wave 1 starts — 2 players, 3 zombies, 1 barricade
      stateSync.applySnapshot(makeSnapshot({
        tick: 1,
        players: [
          makePlayerState({ x: 100, y: 100 }),
          makePlayerState({ playerId: 'remote-1', entityId: 2, x: 200, y: 200 }),
        ],
        zombies: [
          makeZombieState({ entityId: 100, x: 300, y: 300 }),
          makeZombieState({ entityId: 101, x: 400, y: 400 }),
          makeZombieState({ entityId: 102, x: 500, y: 500 }),
        ],
        barricades: [
          { entityId: 400, tileX: 5, tileY: 5, hp: 100, maxHp: 100 },
        ],
        wave: { waveNumber: 1, waveState: 'ACTIVE', zombiesRemaining: 3, zombiesTotal: 3, prepTimeLeft: 0, isBossWave: false },
      }), 1000);

      expect(stateSync.getPlayerEntityMap().size).toBe(2);
      expect([...world.query(TransformStore, ZombieTagStore)]).toHaveLength(3);

      // Zombie dies, player gets currency
      stateSync.applySnapshot(makeSnapshot({
        tick: 2,
        players: [
          makePlayerState({ x: 105, y: 105, currency: 100 }),
          makePlayerState({ playerId: 'remote-1', entityId: 2, x: 210, y: 210 }),
        ],
        zombies: [
          makeZombieState({ entityId: 100, x: 310, y: 310 }),
          makeZombieState({ entityId: 101, x: 410, y: 410 }),
          // entityId 102 is dead
        ],
        barricades: [
          { entityId: 400, tileX: 5, tileY: 5, hp: 80, maxHp: 100 }, // Damaged
        ],
        wave: { waveNumber: 1, waveState: 'ACTIVE', zombiesRemaining: 2, zombiesTotal: 3, prepTimeLeft: 0, isBossWave: false },
      }), 1050);

      world.update(0); // Flush destroyed

      const localId = unwrap(stateSync.getLocalEntityId(), 'localEntityId');
      const currency = world.getComponent(localId, CurrencyStore);
      expect(currency?.amount).toBe(100);

      const zombies = [...world.query(TransformStore, ZombieTagStore)];
      expect(zombies).toHaveLength(2);

      expect(stateSync.lastWaveInfo?.zombiesRemaining).toBe(2);
    });
  });
});

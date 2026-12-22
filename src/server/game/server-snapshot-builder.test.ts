import { BarricadeStore } from '@shared/game/components/barricade';
import { BossStateStore } from '@shared/game/components/boss-state';
import { makeBossState } from '@shared/game/components/boss-state-fixture';
import { CurrencyStore } from '@shared/game/components/currency';
import { DoorStore } from '@shared/game/components/door';
import { GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { ProjectileStore } from '@shared/game/components/projectile';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import { World } from '@shared/game/ecs/World';
import { WaveState } from '@shared/game/systems/wave-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import { describe, expect, it, beforeEach } from 'vitest';

import type { ServerInputState } from './server-input-handler';
import { createEmptyInput } from './server-input-handler';
import { buildSnapshot } from './server-snapshot-builder';

/** Minimal WaveSystem mock. */
function createMockWaveSystem(overrides: Partial<{
  state: WaveState;
  waveNumber: number;
  zombiesRemaining: number;
  zombiesTotal: number;
  timer: number;
  currentWaveIsBoss: boolean;
  bossType: string | null;
  currentModifier: string | undefined;
}> = {}) {
  return {
    state: overrides.state ?? WaveState.ACTIVE,
    waveNumber: overrides.waveNumber ?? 1,
    zombiesRemaining: overrides.zombiesRemaining ?? 5,
    zombiesTotal: overrides.zombiesTotal ?? 10,
    timer: overrides.timer ?? 0,
    currentWaveIsBoss: overrides.currentWaveIsBoss ?? false,
    bossType: overrides.bossType ?? null,
    currentModifier: overrides.currentModifier ?? undefined,
  } as unknown as WaveSystem;
}

function createTestWorld() {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(HealthStore);
  world.registerStore(WeaponStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(CurrencyStore);
  world.registerStore(PlayerInfoStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(ProjectileStore);
  world.registerStore(BarricadeStore);
  world.registerStore(GrenadeStore);
  world.registerStore(DoorStore);
  return world;
}

describe('buildSnapshot', () => {
  let world: World;

  beforeEach(() => {
    // Clear global singleton stores between tests to prevent leaking
    resetAllComponentStores();

    world = createTestWorld();
  });

  it('returns a snapshot with the correct tick', () => {
    const players = new Map<string, { playerId: string; nickname: string; entityId: EntityId }>();
    const inputStates = new Map<EntityId, ServerInputState>();
    const waveSystem = createMockWaveSystem();

    const snap = buildSnapshot(42, players, inputStates, waveSystem, world);

    expect(snap.tick).toBe(42);
  });

  it('includes wave info from wave system', () => {
    const waveSystem = createMockWaveSystem({ waveNumber: 7, zombiesRemaining: 3, zombiesTotal: 20 });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.waveNumber).toBe(7);
    expect(snap.wave.zombiesRemaining).toBe(3);
    expect(snap.wave.zombiesTotal).toBe(20);
  });

  it('reports IN_GAME for active wave state', () => {
    const waveSystem = createMockWaveSystem({ state: WaveState.ACTIVE });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.gameState).toBe('IN_GAME');
  });

  it('reports GAME_OVER for game-over wave state', () => {
    const waveSystem = createMockWaveSystem({ state: WaveState.GAME_OVER });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.gameState).toBe('GAME_OVER');
  });

  it('includes prep time during PREP state', () => {
    const waveSystem = createMockWaveSystem({ state: WaveState.PREP, timer: 15000 });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.prepTimeLeft).toBe(15000);
  });

  it('prep time is 0 during non-PREP state', () => {
    const waveSystem = createMockWaveSystem({ state: WaveState.ACTIVE, timer: 5000 });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.prepTimeLeft).toBe(0);
  });

  it('includes player states with position and health', () => {
    const entityId = world.createEntity();
    world.addComponent(entityId, TransformStore, { x: 100, y: 200, rotation: 1.5 });
    world.addComponent(entityId, HealthStore, {
      current: 80, max: 100, iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });
    world.addComponent(entityId, PlayerTagStore, { speed: 200 });
    world.addComponent(entityId, WeaponStore, {
      weaponType: 'pistol', ammoInMag: 8, magazineSize: 12,
      reserveAmmo: 30, maxReserveAmmo: 60, fireCooldownMs: 250,
      fireCooldownTimer: 0, reloadTimeMs: 1500, reloadTimer: 0,
      automatic: false, projectileSpeed: 800, damage: 25, range: 400,
      spread: 5, pellets: 1, isMelee: false, meleeRange: 0, meleeArc: 0, moveSpeedMultiplier: 1,
      isPiercing: false, isExplosive: false, explosionRadius: 0,
      explosionDamage: 0, isDeployable: false, deployableType: '',
    });
    world.addComponent(entityId, CurrencyStore, { amount: 500 });
    world.addComponent(entityId, PlayerInfoStore, {
      playerId: 'p1', nickname: 'Test', colorIndex: 2,
      isDowned: false, downTimer: 0, reviveProgress: 0,
    });

    const players = new Map([['p1', { playerId: 'p1', nickname: 'Test', entityId }]]);
    const inputState = createEmptyInput();
    inputState.lastSeq = 5;
    const inputStates = new Map<EntityId, ServerInputState>([[entityId, inputState]]);
    const waveSystem = createMockWaveSystem();

    const snap = buildSnapshot(1, players, inputStates, waveSystem, world);

    expect(snap.players).toHaveLength(1);
    const p = snap.players[0];
    expect(p?.x).toBe(100);
    expect(p?.y).toBe(200);
    expect(p?.hp).toBe(80);
    expect(p?.maxHp).toBe(100);
    expect(p?.activeWeapon).toBe('pistol');
    expect(p?.ammoInMag).toBe(8);
    expect(p?.currency).toBe(500);
    expect(p?.colorIndex).toBe(2);
    expect(p?.isDowned).toBe(false);
    expect(p?.shield).toBe(0); // no armor picked up yet
    expect(p?.shieldMax).toBe(0);
    expect(snap.lastProcessedInput['p1']).toBe(5);
  });

  it('carries the armor shield so MP clients can draw the pips', () => {
    const entityId = world.createEntity();
    world.addComponent(entityId, TransformStore, { x: 0, y: 0, rotation: 0 });
    world.addComponent(entityId, HealthStore, {
      current: 100, max: 100, shield: 15, shieldMax: 50,
      iFrameTimer: 0, iFrameDuration: 500, damageFlashTimer: 0, damageFlashDuration: 200,
    });
    world.addComponent(entityId, PlayerTagStore, { speed: 200 });
    world.addComponent(entityId, PlayerInfoStore, {
      playerId: 'p1', nickname: 'Test', colorIndex: 0,
      isDowned: false, downTimer: 0, reviveProgress: 0,
    });

    const players = new Map([['p1', { playerId: 'p1', nickname: 'Test', entityId }]]);
    const snap = buildSnapshot(
      1, players, new Map<EntityId, ServerInputState>(), createMockWaveSystem(), world,
    );

    expect(snap.players[0]?.shield).toBe(15);
    expect(snap.players[0]?.shieldMax).toBe(50);
  });

  it('skips players missing required components', () => {
    const entityId = world.createEntity();
    // Only add transform, no health or player tag
    world.addComponent(entityId, TransformStore, { x: 0, y: 0, rotation: 0 });

    const players = new Map([['p1', { playerId: 'p1', nickname: 'Test', entityId }]]);
    const snap = buildSnapshot(1, players, new Map(), createMockWaveSystem(), world);

    expect(snap.players).toHaveLength(0);
  });

  it('includes zombie states', () => {
    const zombieId = world.createEntity();
    world.addComponent(zombieId, TransformStore, { x: 300, y: 400, rotation: 0 });
    world.addComponent(zombieId, ZombieTagStore, {
      zombieType: 'fast', speed: 150, damage: 10, attackCooldownMs: 500,
      attackCooldownTimer: 0, size: 14, lootValue: 15, explosionRadius: 0,
      explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(zombieId, HealthStore, {
      current: 60, max: 80, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.zombies).toHaveLength(1);
    expect(snap.zombies[0]?.zombieType).toBe('fast');
    expect(snap.zombies[0]?.x).toBe(300);
    expect(snap.zombies[0]?.hp).toBe(60);
  });

  it('attaches the boss visual descriptor to boss zombies', () => {
    const bossId = world.createEntity();
    world.addComponent(bossId, TransformStore, { x: 500, y: 600, rotation: 0 });
    world.addComponent(bossId, ZombieTagStore, {
      zombieType: 'brute', speed: 35, damage: 20, attackCooldownMs: 800,
      attackCooldownTimer: 0, size: 40, lootValue: 200, explosionRadius: 0,
      explosionDamage: 0, isBoss: true,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(bossId, HealthStore, {
      current: 900, max: 1800, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(bossId, BossStateStore, makeBossState({
      aiPhase: 'SLAM_WINDUP',
      phaseTimer: 500,
      enraged: true,
    }));

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.zombies).toHaveLength(1);
    const boss = snap.zombies[0]?.boss;
    expect(boss).toBeDefined();
    expect(boss?.entityId).toBe(bossId);
    expect(boss?.bossType).toBe('brute');
    expect(boss?.aiPhase).toBe('SLAM_WINDUP');
    expect(boss?.enraged).toBe(true);
    expect(boss?.telegraph?.kind).toBe('slam');
    expect(boss?.telegraph?.progress).toBeCloseTo(0.5, 5); // 500 of 1000ms left
    expect(boss?.telegraph?.radius).toBe(120);
  });

  it('does not attach a boss descriptor to regular zombies', () => {
    const zombieId = world.createEntity();
    world.addComponent(zombieId, TransformStore, { x: 300, y: 400, rotation: 0 });
    world.addComponent(zombieId, ZombieTagStore, {
      zombieType: 'fast', speed: 150, damage: 10, attackCooldownMs: 500,
      attackCooldownTimer: 0, size: 14, lootValue: 15, explosionRadius: 0,
      explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(zombieId, HealthStore, {
      current: 60, max: 80, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.zombies[0]?.boss).toBeUndefined();
  });

  it('includes projectile states', () => {
    const projId = world.createEntity();
    world.addComponent(projId, TransformStore, { x: 50, y: 60, rotation: 0 });
    world.addComponent(projId, ProjectileStore, {
      vx: 800, vy: 0, damage: 25, distanceTraveled: 100, maxRange: 400,
      ownerId: 1, weaponType: 'pistol', hitsPlayers: false,
      isPiercing: false, piercedEntities: new Set(), isExplosive: false,
      explosionRadius: 0, explosionDamage: 0,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.projectiles).toHaveLength(1);
    expect(snap.projectiles[0]?.vx).toBe(800);
    expect(snap.projectiles[0]?.weaponType).toBe('pistol');
  });

  it('includes barricade states', () => {
    const barId = world.createEntity();
    world.addComponent(barId, BarricadeStore, { tileX: 5, tileY: 10, currentHp: 150, maxHp: 200, destroyed: false });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.barricades).toHaveLength(1);
    expect(snap.barricades[0]?.tileX).toBe(5);
    expect(snap.barricades[0]?.hp).toBe(150);
  });

  it('includes grenade states', () => {
    const grenId = world.createEntity();
    world.addComponent(grenId, TransformStore, { x: 200, y: 150, rotation: 0 });
    world.addComponent(grenId, GrenadeStore, {
      vx: 100, vy: -200, distanceTraveled: 50, maxRange: 300,
      fuseTimer: 2000, landed: false, explosionRadius: 100,
      maxDamage: 80, ownerId: 1,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.grenades).toHaveLength(1);
    expect(snap.grenades[0]?.landed).toBe(false);
    expect(snap.grenades[0]?.x).toBe(200);
  });

  it('returns empty arrays when no entities exist', () => {
    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.players).toEqual([]);
    expect(snap.zombies).toEqual([]);
    expect(snap.projectiles).toEqual([]);
    expect(snap.barricades).toEqual([]);
    expect(snap.grenades).toEqual([]);
  });

  it('includes boss wave info', () => {
    const waveSystem = createMockWaveSystem({
      currentWaveIsBoss: true,
      bossType: 'brute',
    });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.isBossWave).toBe(true);
    expect(snap.wave.bossType).toBe('brute');
  });

  it('tracks lastProcessedInput per player', () => {
    const e1 = world.createEntity();
    const e2 = world.createEntity();

    const players = new Map([
      ['p1', { playerId: 'p1', nickname: 'A', entityId: e1 }],
      ['p2', { playerId: 'p2', nickname: 'B', entityId: e2 }],
    ]);

    const input1 = createEmptyInput();
    input1.lastSeq = 10;
    const input2 = createEmptyInput();
    input2.lastSeq = 20;
    const inputStates = new Map<EntityId, ServerInputState>([
      [e1, input1],
      [e2, input2],
    ]);

    const snap = buildSnapshot(1, players, inputStates, createMockWaveSystem(), world);

    expect(snap.lastProcessedInput['p1']).toBe(10);
    expect(snap.lastProcessedInput['p2']).toBe(20);
  });

  it('defaults lastProcessedInput to 0 when no input state', () => {
    const entityId = world.createEntity();
    const players = new Map([['p1', { playerId: 'p1', nickname: 'Test', entityId }]]);

    const snap = buildSnapshot(1, players, new Map(), createMockWaveSystem(), world);

    expect(snap.lastProcessedInput['p1']).toBe(0);
  });

  it('includes door states', () => {
    const doorId = world.createEntity();
    world.addComponent(doorId, DoorStore, {
      tileX: 3, tileY: 7, currentHp: 50, maxHp: 100, isOpen: false,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.doors).toHaveLength(1);
    const door0 = snap.doors?.[0];
    expect(door0?.tileX).toBe(3);
    expect(door0?.tileY).toBe(7);
    expect(door0?.hp).toBe(50);
    expect(door0?.maxHp).toBe(100);
    expect(door0?.isOpen).toBe(false);
  });

  it('includes wave modifier in snapshot', () => {
    const waveSystem = createMockWaveSystem({ currentModifier: 'horde' });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.modifier).toBe('horde');
  });

  it('modifier is undefined when no modifier active', () => {
    const waveSystem = createMockWaveSystem({ currentModifier: undefined });
    const snap = buildSnapshot(1, new Map(), new Map(), waveSystem, world);

    expect(snap.wave.modifier).toBeUndefined();
  });

  it('includes open door states', () => {
    const doorId = world.createEntity();
    world.addComponent(doorId, DoorStore, {
      tileX: 5, tileY: 2, currentHp: 0, maxHp: 100, isOpen: true,
    });

    const snap = buildSnapshot(1, new Map(), new Map(), createMockWaveSystem(), world);

    expect(snap.doors).toHaveLength(1);
    const openDoor = snap.doors?.[0];
    expect(openDoor?.isOpen).toBe(true);
    expect(openDoor?.hp).toBe(0);
  });
});

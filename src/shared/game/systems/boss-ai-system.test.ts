import { resetAllComponentStores } from '@shared/game/components/registry';
import { describe, it, expect, beforeEach } from 'vitest';

import { BossStateStore } from '../components/boss-state';
import type { BossState } from '../components/boss-state';
import { HealthStore } from '../components/health';
import type { Health } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import type { Transform } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { World } from '../ecs/World';
import { ProjectileManager } from '../entities/projectile';
import { ZombieManager } from '../entities/zombie';
import { EventBus } from '../events/event-bus';

import { BossAISystem } from './boss-ai-system';

// ── Helpers ──

function createWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(HealthStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(BossStateStore);
  world.registerStore(ProjectileStore);
  world.registerStore(ZombiePathStore);
  return world;
}

function addPlayer(world: World, x: number, y: number, hp = 100): EntityId {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, HealthStore, {
    current: hp, max: hp,
    iFrameTimer: 0, iFrameDuration: 0,
    damageFlashTimer: 0, damageFlashDuration: 200,
  });
  world.addComponent(entity, PlayerTagStore, { speed: 200 });
  return entity;
}

function makeBruteTag(): ZombieTag {
  return {
    zombieType: 'brute',
    speed: 35,
    damage: 40,
    attackCooldownMs: 2000,
    attackCooldownTimer: 0,
    size: 40,
    lootValue: 300,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: true,
    stunTimer: 0,
    originalSpeed: 0,
    dropChance: 1,
    dropTable: ['medkit'], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
  };
}

function makeBossState(overrides: Partial<BossState> = {}): BossState {
  return {
    aiPhase: 'PURSUE',
    phaseTimer: 0,
    slamCooldownTimer: 0,
    chargeCooldownTimer: 0,
    chargeVx: 0,
    chargeVy: 0,
    chargeDistanceTraveled: 0,
    enraged: false,
    baseSpeed: 35,
    slamRadius: 120,
    slamDamage: 30,
    slamCooldownMs: 6000,
    slamWindupMs: 1000,
    chargeCooldownMs: 12000,
    chargeWindupMs: 800,
    chargeSpeedMultiplier: 3,
    chargeDamage: 50,
    chargeHpThreshold: 0.6,
    enrageHpThreshold: 0.25,
    enrageSpeedMultiplier: 1.5,
    // Necromancer defaults (unused for Brute tests)
    summonCooldownTimer: 0,
    boltCooldownTimer: 0,
    phaseShiftUsed: false,
    summonCooldownMs: 8000,
    summonCount: 3,
    maxSummons: 6,
    boltCooldownMs: 4000,
    boltSpeed: 80,
    boltDamage: 25,
    fleeDistance: 150,
    preferredDistance: 200,
    phaseShiftHpThreshold: 0.4,
    phaseShiftDistance: 200,
    // Hive Mind defaults (unused for Brute/Necromancer tests)
    hivemindPhase: 1,
    shockwaveCooldownTimer: 0,
    tentacleCooldownTimer: 0,
    teleportCooldownTimer: 0,
    miniZombieCooldownTimer: 0,
    pendingTentacles: [],
    tentacles: [],
    poisonClouds: [],
    shockwaveRadius: 0,
    shockwaveDamage: 0,
    shockwaveCooldownMs: 5000,
    shockwaveWindupMs: 800,
    tentacleCount: 3,
    tentacleCooldownMs: 8000,
    tentacleRadius: 80,
    tentacleDamage: 12,
    tentacleDurationMs: 5000,
    tentacleWindupMs: 1500,
    phase2HpThreshold: 0.66,
    phase3HpThreshold: 0.33,
    teleportCooldownMs: 8000,
    teleportDistance: 250,
    poisonRadius: 120,
    poisonDamage: 8,
    poisonDurationMs: 4000,
    miniZombieCount: 3,
    miniZombieCooldownMs: 8000,
    ...overrides,
  };
}

function addBoss(
  world: World,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  bossOverrides: Partial<BossState> = {},
): { entity: EntityId; zombie: ZombieTag; boss: BossState; health: Health } {
  const entity = world.createEntity();
  const transform: Transform = { x, y, rotation: 0 };
  const zombie = makeBruteTag();
  const health: Health = {
    current: hp, max: maxHp,
    iFrameTimer: 0, iFrameDuration: 0,
    damageFlashTimer: 0, damageFlashDuration: 200,
  };
  const boss = makeBossState(bossOverrides);

  world.addComponent(entity, TransformStore, transform);
  world.addComponent(entity, ZombieTagStore, zombie);
  world.addComponent(entity, HealthStore, health);
  world.addComponent(entity, BossStateStore, boss);

  return { entity, zombie, boss, health };
}

// ── Tests ──

describe('BossAISystem', () => {
  let world: World;
  let system: BossAISystem;
  let eventBus: EventBus;

  beforeEach(() => {
    // Clear global singleton stores to prevent cross-test pollution
    resetAllComponentStores();

    world = createWorld();
    eventBus = new EventBus();
    system = new BossAISystem(undefined, eventBus);
  });

  it('has priority 34 (before ZombieAISystem at 35)', () => {
    expect(system.priority).toBe(34);
  });

  it('does nothing if no alive players', () => {
    const { boss } = addBoss(world, 100, 100, 2000, 2000);
    system.update(world, 16);
    expect(boss.aiPhase).toBe('PURSUE');
  });

  it('does nothing for non-boss zombies', () => {
    addPlayer(world, 300, 100);
    const entity = world.createEntity();
    const zombie: ZombieTag = {
      zombieType: 'standard', speed: 80, damage: 10,
      attackCooldownMs: 1000, attackCooldownTimer: 0,
      size: 16, lootValue: 15, explosionRadius: 0, explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    };
    world.addComponent(entity, TransformStore, { x: 100, y: 100, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, zombie);
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    const transform = TransformStore.get(entity);
    expect(transform).toBeDefined();
    const prevX = transform?.x;
    system.update(world, 16);
    // Non-boss should not be moved by BossAISystem
    expect(transform?.x).toBe(prevX);
  });

  it('skips dead bosses', () => {
    addPlayer(world, 300, 100);
    const { boss } = addBoss(world, 100, 100, 0, 2000);
    system.update(world, 16);
    expect(boss.aiPhase).toBe('PURSUE');
  });

  describe('PURSUE state', () => {
    it('moves toward nearest player', () => {
      addPlayer(world, 500, 100);
      const { entity } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999, // Prevent slam
        chargeCooldownTimer: 9999, // Prevent charge
      });

      system.update(world, 1000); // 1 second
      const transform = TransformStore.get(entity);
      expect(transform).toBeDefined();
      // Boss should have moved right (toward x=500)
      expect(transform?.x).toBeGreaterThan(100);
    });

    it('deals contact damage when overlapping player', () => {
      const playerEntity = addPlayer(world, 140, 100, 100);
      addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });

      // Boss size 40 + player radius 16 = 56px contact range, distance = 40px → overlap
      system.update(world, 16);
      const playerHealth = HealthStore.get(playerEntity);
      expect(playerHealth).toBeDefined();
      expect(playerHealth?.current).toBe(60); // 100 - 40 (brute damage)
    });

    it('respects attack cooldown for contact damage', () => {
      const playerEntity = addPlayer(world, 140, 100, 200);
      const { zombie } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });
      zombie.attackCooldownTimer = 5000; // On cooldown

      system.update(world, 16);
      const playerHealth = HealthStore.get(playerEntity);
      expect(playerHealth).toBeDefined();
      expect(playerHealth?.current).toBe(200); // No damage dealt
    });

    it('follows its A* waypoint instead of the straight line to the player (#609)', () => {
      // The boss already carried a ZombiePath and already had budgeted A* paths
      // computed for it — BossAISystem simply never read them, so it ground against
      // walls while the player stood on the other side. The waypoint here points
      // DOWN while the player is to the RIGHT: a boss that still walks the straight
      // line cannot move on Y.
      addPlayer(world, 500, 100);
      const { entity } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });
      ZombiePathStore.set(entity, {
        waypoints: [{ x: 3, y: 12 }], // far below, in tile coordinates
        currentWaypoint: 0,
        recalcTimer: 0,
        needsPath: false,
        prevX: 100,
        prevY: 100,
        stuckTicks: 0,
      });

      system.update(world, 1000);

      const transform = TransformStore.get(entity);
      expect(transform?.y).toBeGreaterThan(100);
    });

    it('forces a path recalculation when it stops making progress (#609)', () => {
      addPlayer(world, 500, 100);
      const { entity } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });
      ZombiePathStore.set(entity, {
        waypoints: [],
        currentWaypoint: 0,
        recalcTimer: 0,
        needsPath: false,
        // Pretend the boss has been standing exactly here.
        prevX: 100,
        prevY: 100,
        stuckTicks: 2,
      });
      // Speed 0 means it cannot move, so the stall is real rather than simulated.
      const zombieTag = ZombieTagStore.get(entity);
      if (zombieTag) zombieTag.speed = 0;

      system.update(world, 16);

      expect(ZombiePathStore.get(entity)?.needsPath).toBe(true);
    });
  });

  describe('Ground Slam', () => {
    it('transitions to SLAM_WINDUP when cooldown ready and player in range', () => {
      addPlayer(world, 250, 100); // Within 200px
      const { boss } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 0,
        chargeCooldownTimer: 9999, // Prevent charge
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('SLAM_WINDUP');
      expect(boss.phaseTimer).toBe(1000); // slamWindupMs
    });

    it('does NOT trigger slam when player out of range', () => {
      addPlayer(world, 500, 100); // > 200px away
      const { boss } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 0,
        chargeCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('does NOT trigger slam when on cooldown', () => {
      addPlayer(world, 150, 100); // In range
      const { boss } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 3000, // Still on cooldown
        chargeCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('emits boss:slamStart event on windup', () => {
      addPlayer(world, 200, 100);
      addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 0,
        chargeCooldownTimer: 9999,
      });

      let emitted = false;
      eventBus.on('boss:slamStart', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });

    it('transitions from SLAM_WINDUP to SLAM_IMPACT after timer expires', () => {
      addPlayer(world, 200, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000);
      boss.aiPhase = 'SLAM_WINDUP';
      boss.phaseTimer = 500; // 500ms remaining

      system.update(world, 500); // Exactly finish the windup
      expect(boss.aiPhase).toBe('SLAM_IMPACT');
    });

    it('deals AoE damage to players in slam radius', () => {
      const p1 = addPlayer(world, 180, 100, 100); // In radius (80px away, radius 120)
      const p2 = addPlayer(world, 100, 200, 100); // In radius (100px away)
      const { boss } = addBoss(world, 100, 100, 2000, 2000);

      // Manually set to SLAM_IMPACT
      boss.aiPhase = 'SLAM_IMPACT';
      boss.phaseTimer = 0;

      system.update(world, 16);

      expect(HealthStore.get(p1)?.current).toBe(70); // 100 - 30
      expect(HealthStore.get(p2)?.current).toBe(70); // 100 - 30
    });

    it('does NOT damage players outside slam radius', () => {
      const farPlayer = addPlayer(world, 300, 100, 100); // 200px away > 120 radius
      const { boss } = addBoss(world, 100, 100, 2000, 2000);

      boss.aiPhase = 'SLAM_IMPACT';
      boss.phaseTimer = 0;

      system.update(world, 16);
      expect(HealthStore.get(farPlayer)?.current).toBe(100); // No damage
    });

    it('transitions to RECOVER after slam impact and sets cooldown', () => {
      addPlayer(world, 200, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000);
      boss.aiPhase = 'SLAM_IMPACT';
      boss.phaseTimer = 0;
      boss.slamCooldownTimer = 0;

      system.update(world, 16);
      expect(boss.aiPhase).toBe('RECOVER');
      expect(boss.phaseTimer).toBe(500); // RECOVER_DURATION_MS
      expect(boss.slamCooldownTimer).toBe(6000); // slamCooldownMs
    });

    it('emits boss:slamImpact event', () => {
      addPlayer(world, 200, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000);
      boss.aiPhase = 'SLAM_IMPACT';

      let emitted = false;
      eventBus.on('boss:slamImpact', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });
  });

  describe('Charge', () => {
    it('transitions to CHARGE_WINDUP when HP below threshold and cooldown ready', () => {
      addPlayer(world, 400, 100); // Far enough (not in contact range)
      const { boss } = addBoss(world, 100, 100, 1000, 2000, { // 50% HP < 60% threshold
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 0,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('CHARGE_WINDUP');
      expect(boss.phaseTimer).toBe(800); // chargeWindupMs
    });

    it('does NOT charge when HP above threshold', () => {
      addPlayer(world, 400, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000, { // 100% HP > 60% threshold
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 0,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE'); // Normal pursuit
    });

    it('locks direction at START of charge windup (telegraph fairness)', () => {
      addPlayer(world, 400, 100); // To the right of the boss
      const { boss } = addBoss(world, 100, 100, 1000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 0,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('CHARGE_WINDUP');
      // Direction is already locked toward the player (positive X)
      expect(boss.chargeVx).toBeCloseTo(1, 5);
      expect(boss.chargeVy).toBeCloseTo(0, 5);
      expect(boss.chargeDistanceTraveled).toBe(0);
    });

    it('keeps the locked direction when the player moves during windup', () => {
      const playerEntity = addPlayer(world, 400, 100);
      const { boss } = addBoss(world, 100, 100, 1000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 0,
      });

      system.update(world, 16); // Enters CHARGE_WINDUP, direction locked (+X)
      expect(boss.aiPhase).toBe('CHARGE_WINDUP');

      // Player dodges below the boss during the windup
      const playerTransform = TransformStore.get(playerEntity);
      if (playerTransform) {
        playerTransform.x = 100;
        playerTransform.y = 500;
      }

      system.update(world, 1000); // Windup expires → CHARGE with the OLD direction
      expect(boss.aiPhase).toBe('CHARGE');
      expect(boss.chargeVx).toBeCloseTo(1, 5);
      expect(boss.chargeVy).toBeCloseTo(0, 5);
    });

    it('emits boss:chargeStart event when charge begins', () => {
      addPlayer(world, 400, 100);
      const { boss } = addBoss(world, 100, 100, 1000, 2000);
      boss.aiPhase = 'CHARGE_WINDUP';
      boss.phaseTimer = 16;
      boss.chargeVx = 1;
      boss.chargeVy = 0;

      let emitted = false;
      eventBus.on('boss:chargeStart', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });

    it('moves at 3x base speed during charge', () => {
      addPlayer(world, 1000, 100); // Far away
      const { entity, boss } = addBoss(world, 100, 100, 1000, 2000);
      boss.aiPhase = 'CHARGE';
      boss.chargeVx = 1;
      boss.chargeVy = 0;

      system.update(world, 1000); // 1 second
      const transform = TransformStore.get(entity);
      expect(transform).toBeDefined();
      // Expected movement: 35 (base) * 3 (multiplier) = 105 px/s
      expect(transform?.x).toBeCloseTo(205, 0); // 100 + 105
    });

    it('deals charge damage on contact with player', () => {
      const playerEntity = addPlayer(world, 150, 100, 200);
      const { boss } = addBoss(world, 100, 100, 1000, 2000);
      boss.aiPhase = 'CHARGE';
      boss.chargeVx = 1;
      boss.chargeVy = 0;

      system.update(world, 16);
      const playerHealth = HealthStore.get(playerEntity);
      expect(playerHealth).toBeDefined();
      // Boss size 40 + player radius 16 = 56px. Distance = 50px → overlap → charge damage
      expect(playerHealth?.current).toBe(150); // 200 - 50 (chargeDamage)
    });

    it('ends charge at max distance', () => {
      addPlayer(world, 1000, 100);
      const { boss } = addBoss(world, 100, 100, 1000, 2000);
      boss.aiPhase = 'CHARGE';
      boss.chargeVx = 1;
      boss.chargeVy = 0;
      boss.chargeDistanceTraveled = 399;

      // Move enough to exceed 400px total
      system.update(world, 1000); // 1s → +105px → total > 400
      expect(boss.aiPhase).toBe('RECOVER');
      expect(boss.chargeCooldownTimer).toBe(12000);
    });
  });

  describe('Recover', () => {
    it('transitions back to PURSUE after recovery', () => {
      addPlayer(world, 200, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000);
      boss.aiPhase = 'RECOVER';
      boss.phaseTimer = 500;

      system.update(world, 500);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('stays in RECOVER if timer not expired', () => {
      addPlayer(world, 200, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000);
      boss.aiPhase = 'RECOVER';
      boss.phaseTimer = 500;

      system.update(world, 200); // Only 200ms of 500ms
      expect(boss.aiPhase).toBe('RECOVER');
      expect(boss.phaseTimer).toBe(300);
    });
  });

  describe('Enrage', () => {
    it('triggers at 25% HP and boosts speed', () => {
      addPlayer(world, 500, 100);
      const { zombie, boss } = addBoss(world, 100, 100, 500, 2000, { // 25% HP
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });

      expect(boss.enraged).toBe(false);
      expect(zombie.speed).toBe(35);

      system.update(world, 16);

      expect(boss.enraged).toBe(true);
      expect(zombie.speed).toBeCloseTo(52.5); // 35 * 1.5
    });

    it('does NOT trigger above 25% HP', () => {
      addPlayer(world, 500, 100);
      const { boss } = addBoss(world, 100, 100, 600, 2000, { // 30% HP
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.enraged).toBe(false);
    });

    it('emits boss:enraged event', () => {
      addPlayer(world, 500, 100);
      addBoss(world, 100, 100, 500, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });

      let emitted = false;
      eventBus.on('boss:enraged', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });

    it('only triggers once (idempotent)', () => {
      addPlayer(world, 500, 100);
      const { zombie, boss } = addBoss(world, 100, 100, 400, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.enraged).toBe(true);
      const speedAfterFirst = zombie.speed;

      system.update(world, 16);
      expect(zombie.speed).toBe(speedAfterFirst); // No double-boost
    });
  });

  describe('Cooldown ticking', () => {
    it('ticks down slam cooldown each update', () => {
      addPlayer(world, 500, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 3000,
        chargeCooldownTimer: 9999,
      });

      system.update(world, 1000);
      expect(boss.slamCooldownTimer).toBe(2000);
    });

    it('ticks down charge cooldown each update', () => {
      addPlayer(world, 500, 100);
      const { boss } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 5000,
      });

      system.update(world, 2000);
      expect(boss.chargeCooldownTimer).toBe(3000);
    });

    it('ticks down attack cooldown each update', () => {
      addPlayer(world, 500, 100);
      const { zombie } = addBoss(world, 100, 100, 2000, 2000, {
        slamCooldownTimer: 9999,
        chargeCooldownTimer: 9999,
      });
      zombie.attackCooldownTimer = 1000;

      system.update(world, 500);
      expect(zombie.attackCooldownTimer).toBe(500);
    });
  });

  describe('Charge priority over Slam', () => {
    it('prefers charge over slam when both conditions met', () => {
      addPlayer(world, 200, 100); // In slam range AND not in contact
      const { boss } = addBoss(world, 100, 100, 1000, 2000, { // 50% HP < 60%
        slamCooldownTimer: 0,
        chargeCooldownTimer: 0,
      });

      system.update(world, 16);
      // Charge has priority over slam when HP threshold met
      expect(boss.aiPhase).toBe('CHARGE_WINDUP');
    });
  });

  describe('reset()', () => {
    it('clears summonedEntities map', () => {
      // Access private field via cast for test
      const sys = system as unknown as { summonedEntities: Map<number, Set<number>> };
      sys.summonedEntities.set(1, new Set([10, 11]));
      sys.summonedEntities.set(2, new Set([12]));
      expect(sys.summonedEntities.size).toBe(2);

      system.reset();

      expect(sys.summonedEntities.size).toBe(0);
    });
  });
});

// ── Necromancer AI Tests ──

function makeNecromancerTag(): ZombieTag {
  return {
    zombieType: 'necromancer',
    speed: 30,
    damage: 10,
    attackCooldownMs: 2000,
    attackCooldownTimer: 0,
    size: 32,
    lootValue: 500,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: true,
    stunTimer: 0,
    originalSpeed: 0,
    dropChance: 1,
    dropTable: ['medkit'], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
  };
}

function makeNecromancerState(overrides: Partial<BossState> = {}): BossState {
  return {
    aiPhase: 'PURSUE',
    phaseTimer: 0,
    // Brute defaults (unused for necromancer)
    slamCooldownTimer: 0,
    chargeCooldownTimer: 0,
    chargeVx: 0,
    chargeVy: 0,
    chargeDistanceTraveled: 0,
    enraged: false,
    baseSpeed: 30,
    slamRadius: 0,
    slamDamage: 0,
    slamCooldownMs: 0,
    slamWindupMs: 0,
    chargeCooldownMs: 0,
    chargeWindupMs: 0,
    chargeSpeedMultiplier: 0,
    chargeDamage: 0,
    chargeHpThreshold: 0,
    enrageHpThreshold: 0,
    enrageSpeedMultiplier: 0,
    // Necromancer fields
    summonCooldownTimer: 0,
    boltCooldownTimer: 0,
    phaseShiftUsed: false,
    summonCooldownMs: 8000,
    summonCount: 3,
    maxSummons: 6,
    boltCooldownMs: 4000,
    boltSpeed: 80,
    boltDamage: 25,
    fleeDistance: 150,
    preferredDistance: 200,
    phaseShiftHpThreshold: 0.4,
    phaseShiftDistance: 200,
    // Hive Mind defaults (unused for Necromancer tests)
    hivemindPhase: 1,
    shockwaveCooldownTimer: 0,
    tentacleCooldownTimer: 0,
    teleportCooldownTimer: 0,
    miniZombieCooldownTimer: 0,
    pendingTentacles: [],
    tentacles: [],
    poisonClouds: [],
    shockwaveRadius: 0,
    shockwaveDamage: 0,
    shockwaveCooldownMs: 5000,
    shockwaveWindupMs: 800,
    tentacleCount: 3,
    tentacleCooldownMs: 8000,
    tentacleRadius: 80,
    tentacleDamage: 12,
    tentacleDurationMs: 5000,
    tentacleWindupMs: 1500,
    phase2HpThreshold: 0.66,
    phase3HpThreshold: 0.33,
    teleportCooldownMs: 8000,
    teleportDistance: 250,
    poisonRadius: 120,
    poisonDamage: 8,
    poisonDurationMs: 4000,
    miniZombieCount: 3,
    miniZombieCooldownMs: 8000,
    ...overrides,
  };
}

function addNecromancer(
  world: World,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  bossOverrides: Partial<BossState> = {},
): { entity: EntityId; zombie: ZombieTag; boss: BossState; health: Health } {
  const entity = world.createEntity();
  const transform: Transform = { x, y, rotation: 0 };
  const zombie = makeNecromancerTag();
  const health: Health = {
    current: hp, max: maxHp,
    iFrameTimer: 0, iFrameDuration: 0,
    damageFlashTimer: 0, damageFlashDuration: 200,
  };
  const boss = makeNecromancerState(bossOverrides);

  world.addComponent(entity, TransformStore, transform);
  world.addComponent(entity, ZombieTagStore, zombie);
  world.addComponent(entity, HealthStore, health);
  world.addComponent(entity, BossStateStore, boss);

  return { entity, zombie, boss, health };
}

const STANDARD_ZOMBIE_CONFIG = {
  hp: 100,
  speed: 60,
  damage: 10,
  attackCooldown: 1,
  size: 16,
  lootValue: 15,
  dropChance: 0,
  dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
};

describe('BossAISystem — Necromancer', () => {
  let world: World;
  let eventBus: EventBus;
  let zombieManager: ZombieManager;
  let projectileManager: ProjectileManager;
  let system: BossAISystem;

  beforeEach(() => {
    resetAllComponentStores();

    world = createWorld();
    eventBus = new EventBus();
    zombieManager = new ZombieManager(world);
    projectileManager = new ProjectileManager(world);
    system = new BossAISystem(
      undefined, eventBus, zombieManager, projectileManager,
      { standard: STANDARD_ZOMBIE_CONFIG },
    );
  });

  describe('Kite behavior', () => {
    it('flees when player is closer than fleeDistance', () => {
      addPlayer(world, 200, 100); // 100px away < 150px fleeDistance
      const { entity, boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      system.update(world, 1000); // 1 second
      const transform = TransformStore.get(entity);
      expect(transform).toBeDefined();
      // Should have moved away from player (to the left)
      expect(transform?.x).toBeLessThan(100);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('approaches when player is farther than preferredDistance + 50', () => {
      addPlayer(world, 500, 100); // 400px away > 250px threshold
      const { entity, boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      system.update(world, 1000);
      const transform = TransformStore.get(entity);
      expect(transform).toBeDefined();
      // Should have moved toward player (to the right)
      expect(transform?.x).toBeGreaterThan(100);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('stands ground at preferred distance', () => {
      addPlayer(world, 300, 100); // 200px away = preferredDistance
      const { entity } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      system.update(world, 1000);
      const transform = TransformStore.get(entity);
      expect(transform).toBeDefined();
      // Should stay put (within preferred range)
      expect(transform?.x).toBe(100);
    });
  });

  describe('Shadow Bolt', () => {
    it('fires bolt when cooldown ready', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 0,
      });

      system.update(world, 16);
      // Bolt cooldown should be reset
      expect(boss.boltCooldownTimer).toBe(4000);
      // A projectile should have been spawned
      expect(projectileManager.activeCount).toBe(1);
    });

    it('emits boss:bolt event', () => {
      addPlayer(world, 400, 100);
      addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 0,
      });

      let emitted = false;
      eventBus.on('boss:bolt', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });

    it('does NOT fire bolt when on cooldown', () => {
      addPlayer(world, 400, 100);
      addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 2000,
      });

      system.update(world, 16);
      expect(projectileManager.activeCount).toBe(0);
    });

    it('ticks down bolt cooldown', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 3000,
      });

      system.update(world, 1000);
      expect(boss.boltCooldownTimer).toBe(2000);
    });
  });

  describe('Summon Minions', () => {
    it('summons minions when cooldown ready', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 0,
        boltCooldownTimer: 9999,
      });

      system.update(world, 16);
      // Should transition to SUMMON state
      expect(boss.aiPhase).toBe('SUMMON');
      // Cooldown should be reset
      expect(boss.summonCooldownTimer).toBe(8000);
      // 3 zombies should have been spawned (boss is not managed by zombieManager)
      expect(zombieManager.activeCount).toBe(3);
    });

    it('emits boss:summon event', () => {
      addPlayer(world, 400, 100);
      addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 0,
        boltCooldownTimer: 9999,
      });

      let emittedCount = 0;
      eventBus.on('boss:summon', (data) => { emittedCount = data.count; });
      system.update(world, 16);
      expect(emittedCount).toBe(3);
    });

    it('does NOT summon when on cooldown', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 5000,
        boltCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE');
      // No summons spawned (boss is not managed by zombieManager)
      expect(zombieManager.activeCount).toBe(0);
    });

    it('returns to PURSUE after summon pause ends', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });
      boss.aiPhase = 'SUMMON';
      boss.phaseTimer = 600; // SUMMON_PAUSE_MS

      system.update(world, 600);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('ticks down summon cooldown', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 5000,
        boltCooldownTimer: 9999,
      });

      system.update(world, 2000);
      expect(boss.summonCooldownTimer).toBe(3000);
    });
  });

  describe('Phase Shift', () => {
    it('triggers at HP threshold (one-time)', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 200, 500, { // 40% HP
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      expect(boss.phaseShiftUsed).toBe(false);
      system.update(world, 16);
      expect(boss.phaseShiftUsed).toBe(true);
      expect(boss.aiPhase).toBe('PHASE_SHIFT');
    });

    it('emits boss:phaseShift event', () => {
      addPlayer(world, 400, 100);
      addNecromancer(world, 100, 100, 200, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      let emitted = false;
      eventBus.on('boss:phaseShift', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });

    it('does NOT trigger above HP threshold', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 300, 500, { // 60% HP > 40%
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.phaseShiftUsed).toBe(false);
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('does NOT trigger twice', () => {
      addPlayer(world, 400, 100);
      const { boss } = addNecromancer(world, 100, 100, 200, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
        phaseShiftUsed: true, // Already used
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE'); // Should not phase shift again
    });

    it('grants invulnerability during phase shift', () => {
      addPlayer(world, 400, 100);
      const { health } = addNecromancer(world, 100, 100, 200, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(health.iFrameTimer).toBeGreaterThan(0);
    });

    it('returns to PURSUE after phase shift timer expires', () => {
      addPlayer(world, 400, 100);
      const { boss, health } = addNecromancer(world, 100, 100, 200, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });
      boss.aiPhase = 'PHASE_SHIFT';
      boss.phaseTimer = 500;
      boss.phaseShiftUsed = true;

      system.update(world, 500);
      expect(boss.aiPhase).toBe('PURSUE');
      expect(health.iFrameTimer).toBe(0);
    });
  });

  describe('Contact damage', () => {
    it('deals contact damage to overlapping player', () => {
      const playerEntity = addPlayer(world, 140, 100, 100);
      addNecromancer(world, 100, 100, 500, 500, {
        summonCooldownTimer: 9999,
        boltCooldownTimer: 9999,
      });

      // Necromancer size 32 + player radius 16 = 48px, distance = 40px → overlap
      system.update(world, 16);
      const playerHealth = HealthStore.get(playerEntity);
      expect(playerHealth).toBeDefined();
      expect(playerHealth?.current).toBe(90); // 100 - 10 (necromancer damage)
    });
  });
});

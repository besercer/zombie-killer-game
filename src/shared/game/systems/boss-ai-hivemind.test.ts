import { resetAllComponentStores } from '@shared/game/components/registry';
import { describe, it, expect, beforeEach } from 'vitest';

import { BossStateStore } from '../components/boss-state';
import type { BossState } from '../components/boss-state';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import type { Transform } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { World } from '../ecs/World';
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

function makeHivemindTag(): ZombieTag {
  return {
    zombieType: 'hivemind',
    speed: 38,
    damage: 50,
    attackCooldownMs: 1500,
    attackCooldownTimer: 0,
    size: 56,
    lootValue: 500,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: true,
    stunTimer: 0,
    originalSpeed: 38,
    dropChance: 1,
    dropTable: ['medkit'],
    knockbackVx: 0,
    knockbackVy: 0,
    boltCooldownMs: 0,
    boltCooldownTimer: 0,
    boltSpeed: 0,
    boltDamage: 0,
    boltRange: 0,
  };
}

function makeHivemindBossState(overrides: Partial<BossState> = {}): BossState {
  return {
    aiPhase: 'PURSUE',
    phaseTimer: 0,
    // Brute fields (unused)
    slamCooldownTimer: 0,
    chargeCooldownTimer: 0,
    chargeVx: 0,
    chargeVy: 0,
    chargeDistanceTraveled: 0,
    enraged: false,
    baseSpeed: 38,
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
    // Necromancer fields (unused)
    summonCooldownTimer: 0,
    boltCooldownTimer: 0,
    phaseShiftUsed: false,
    summonCooldownMs: 0,
    summonCount: 0,
    maxSummons: 0,
    boltCooldownMs: 0,
    boltSpeed: 0,
    boltDamage: 0,
    fleeDistance: 0,
    preferredDistance: 0,
    phaseShiftHpThreshold: 0,
    phaseShiftDistance: 0,
    // Hive Mind fields
    hivemindPhase: 1,
    shockwaveCooldownTimer: 9999,
    tentacleCooldownTimer: 9999,
    teleportCooldownTimer: 9999,
    miniZombieCooldownTimer: 9999,
    pendingTentacles: [],
    tentacles: [],
    poisonClouds: [],
    shockwaveRadius: 140,
    shockwaveDamage: 35,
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

function addHivemind(
  world: World,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  bossOverrides: Partial<BossState> = {},
): { entity: EntityId; zombie: ZombieTag; boss: BossState } {
  const entity = world.createEntity();
  const transform: Transform = { x, y, rotation: 0 };
  const zombie = makeHivemindTag();
  const boss = makeHivemindBossState(bossOverrides);

  world.addComponent(entity, TransformStore, transform);
  world.addComponent(entity, ZombieTagStore, zombie);
  world.addComponent(entity, HealthStore, {
    current: hp, max: maxHp,
    iFrameTimer: 0, iFrameDuration: 0,
    damageFlashTimer: 0, damageFlashDuration: 200,
  });
  world.addComponent(entity, BossStateStore, boss);

  return { entity, zombie, boss };
}

const FAST_ZOMBIE_CONFIG = {
  hp: 35,
  speed: 180,
  damage: 6,
  attackCooldown: 0.8,
  size: 14,
  lootValue: 15,
  dropChance: 0,
  dropTable: [],
};

// ── Tests ──

describe('Hive Mind AI', () => {
  let world: World;
  let system: BossAISystem;
  let eventBus: EventBus;
  let zombieManager: ZombieManager;

  beforeEach(() => {
    resetAllComponentStores();

    world = createWorld();
    eventBus = new EventBus();
    zombieManager = new ZombieManager(world);
    system = new BossAISystem(undefined, eventBus, zombieManager, undefined, { fast: FAST_ZOMBIE_CONFIG });
  });

  describe('Phase transitions', () => {
    it('transitions to phase 2 when HP falls to or below 66% threshold', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 5280, 8000); // 66% HP

      system.update(world, 16);
      expect(boss.hivemindPhase).toBe(2);
    });

    it('does NOT transition to phase 2 above 66% threshold', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 5281, 8000); // just above 66%

      system.update(world, 16);
      expect(boss.hivemindPhase).toBe(1);
    });

    it('transitions to phase 3 when HP falls to or below 33% threshold', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 2640, 8000, { hivemindPhase: 2 }); // 33% HP, already in phase 2

      system.update(world, 16);
      expect(boss.hivemindPhase).toBe(3);
    });

    it('emits boss:phaseChange event on phase 2 transition', () => {
      addPlayer(world, 600, 100);
      addHivemind(world, 100, 100, 5280, 8000); // 66% HP

      let emittedPhase = 0;
      eventBus.on('boss:phaseChange', (data) => { emittedPhase = data.phase; });
      system.update(world, 16);
      expect(emittedPhase).toBe(2);
    });

    it('increases speed in phase 3 (1.4x multiplier)', () => {
      addPlayer(world, 600, 100);
      const { zombie, boss } = addHivemind(world, 100, 100, 2640, 8000, { hivemindPhase: 2 }); // 33%, phase 2
      const originalSpeed = zombie.speed;

      system.update(world, 16);
      expect(boss.hivemindPhase).toBe(3);
      expect(zombie.speed).toBeCloseTo(originalSpeed * 1.4, 1);
    });
  });

  describe('Shockwave', () => {
    it('transitions to SHOCKWAVE_WINDUP when player is in range and cooldown ready', () => {
      addPlayer(world, 200, 100); // Within shockwaveRadius + 40 = 180px
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        shockwaveCooldownTimer: 0,
        tentacleCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('SHOCKWAVE_WINDUP');
    });

    it('deals shockwave damage to players in radius', () => {
      const p1 = addPlayer(world, 180, 100, 200); // Within 140px radius
      const p2 = addPlayer(world, 350, 100, 200); // Outside 140px radius
      addPlayer(world, 600, 100); // Far player for targeting
      const { boss } = addHivemind(world, 100, 100, 8000, 8000);

      boss.aiPhase = 'SHOCKWAVE';
      boss.phaseTimer = 0;

      system.update(world, 16);

      const hp1 = HealthStore.get(p1)?.current ?? 0;
      const hp2 = HealthStore.get(p2)?.current ?? 0;
      expect(hp1).toBe(165); // 200 - 35 (shockwaveDamage)
      expect(hp2).toBe(200); // No damage — out of range
    });

    it('resets shockwave cooldown after SHOCKWAVE state', () => {
      addPlayer(world, 200, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000);
      boss.aiPhase = 'SHOCKWAVE';
      boss.shockwaveCooldownTimer = 0;

      system.update(world, 16);
      expect(boss.shockwaveCooldownTimer).toBe(5000); // shockwaveCooldownMs
    });

    it('emits boss:slamImpact event when shockwave fires', () => {
      addPlayer(world, 200, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000);
      boss.aiPhase = 'SHOCKWAVE';

      let emitted = false;
      eventBus.on('boss:slamImpact', () => { emitted = true; });
      system.update(world, 16);
      expect(emitted).toBe(true);
    });
  });

  describe('Tentacles', () => {
    it('transitions to TENTACLE_WINDUP in phase 2 when cooldown ready', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        tentacleCooldownTimer: 0,
        shockwaveCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('TENTACLE_WINDUP');
    });

    it('pre-generates telegraphed spawn points at windup START', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        tentacleCooldownTimer: 0,
        shockwaveCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('TENTACLE_WINDUP');
      expect(boss.pendingTentacles.length).toBe(3); // tentacleCount = 3
      for (const p of boss.pendingTentacles) {
        expect(p.radius).toBe(80); // tentacleRadius
      }
    });

    it('emits boss:tentacleWindup with the telegraphed positions', () => {
      addPlayer(world, 600, 100);
      addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        tentacleCooldownTimer: 0,
        shockwaveCooldownTimer: 9999,
      });

      let positions: { x: number; y: number; radius: number }[] = [];
      eventBus.on('boss:tentacleWindup', (data) => { positions = data.positions; });
      system.update(world, 16);
      expect(positions.length).toBe(3);
    });

    it('spawns tentacles exactly at the telegraphed points', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        pendingTentacles: [
          { x: 150, y: 150, radius: 80 },
          { x: 50, y: 150, radius: 80 },
          { x: 100, y: 30, radius: 80 },
        ],
      });
      boss.aiPhase = 'TENTACLE_WINDUP';
      boss.phaseTimer = 16;

      system.update(world, 16);
      expect(boss.tentacles.map((t) => ({ x: t.x, y: t.y }))).toEqual([
        { x: 150, y: 150 },
        { x: 50, y: 150 },
        { x: 100, y: 30 },
      ]);
      expect(boss.pendingTentacles.length).toBe(0);
    });

    it('emits boss:tentacleSpawn with the spawned count', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        pendingTentacles: [
          { x: 150, y: 150, radius: 80 },
          { x: 50, y: 150, radius: 80 },
        ],
      });
      boss.aiPhase = 'TENTACLE_WINDUP';
      boss.phaseTimer = 16;

      let count = 0;
      eventBus.on('boss:tentacleSpawn', (data) => { count = data.count; });
      system.update(world, 16);
      expect(count).toBe(2);
    });

    it('does NOT trigger tentacles in phase 1', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 1,
        tentacleCooldownTimer: 0,
        shockwaveCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(boss.aiPhase).toBe('PURSUE'); // Still pursuing, no tentacle windup
    });

    it('spawns tentacles after windup completes', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        pendingTentacles: [
          { x: 150, y: 150, radius: 80 },
          { x: 50, y: 150, radius: 80 },
          { x: 100, y: 30, radius: 80 },
        ],
      });
      boss.aiPhase = 'TENTACLE_WINDUP';
      boss.phaseTimer = 16; // Will expire this tick

      system.update(world, 16);
      expect(boss.tentacles.length).toBe(3); // tentacleCount = 3
      expect(boss.aiPhase).toBe('PURSUE');
    });

    it('resets tentacle cooldown after spawning', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 2,
        pendingTentacles: [{ x: 150, y: 150, radius: 80 }],
      });
      boss.aiPhase = 'TENTACLE_WINDUP';
      boss.phaseTimer = 16;
      boss.tentacleCooldownTimer = 0;

      system.update(world, 16);
      expect(boss.tentacleCooldownTimer).toBe(8000); // tentacleCooldownMs
    });
  });

  describe('Teleport (phase 3)', () => {
    it('waits for the telegraphed windup before teleporting', () => {
      addPlayer(world, 600, 100);
      const { entity, boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
      });
      boss.aiPhase = 'TELEPORT';
      boss.phaseTimer = 300;

      system.update(world, 100); // Windup not yet expired
      expect(boss.aiPhase).toBe('TELEPORT');
      expect(boss.poisonClouds.length).toBe(0);
      const transform = TransformStore.get(entity);
      expect(transform?.x).toBe(100); // Not moved yet
      expect(transform?.y).toBe(100);
    });

    it('leaves a poison cloud at current position on teleport', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
      });
      boss.aiPhase = 'TELEPORT';
      boss.phaseTimer = 300;

      system.update(world, 300);
      expect(boss.poisonClouds.length).toBe(1);
    });

    it('emits boss:phaseShift event on teleport', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
      });
      boss.aiPhase = 'TELEPORT';
      boss.phaseTimer = 300;

      let emitted = false;
      eventBus.on('boss:phaseShift', () => { emitted = true; });
      system.update(world, 300);
      expect(emitted).toBe(true);
    });

    it('resets teleport cooldown after teleporting', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
      });
      boss.aiPhase = 'TELEPORT';
      boss.phaseTimer = 300;
      boss.teleportCooldownTimer = 0;

      system.update(world, 300);
      expect(boss.teleportCooldownTimer).toBe(8000); // teleportCooldownMs
    });
  });

  describe('Mini-zombie spawns (phase 3)', () => {
    it('spawns mini-zombies in phase 3 when cooldown ready', () => {
      addPlayer(world, 600, 100);
      addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
        miniZombieCooldownTimer: 0,
        shockwaveCooldownTimer: 9999,
        tentacleCooldownTimer: 9999,
        teleportCooldownTimer: 9999,
      });

      system.update(world, 16);
      // zombieManager should have spawned fast zombies (miniZombieCount = 3)
      expect(zombieManager.activeCount).toBe(3);
    });

    it('does NOT spawn mini-zombies when cooldown is not ready', () => {
      addPlayer(world, 600, 100);
      addHivemind(world, 100, 100, 8000, 8000, {
        hivemindPhase: 3,
        miniZombieCooldownTimer: 5000,
        shockwaveCooldownTimer: 9999,
        tentacleCooldownTimer: 9999,
        teleportCooldownTimer: 9999,
      });

      system.update(world, 16);
      expect(zombieManager.activeCount).toBe(0);
    });
  });

  describe('Hazard zones', () => {
    it('deals periodic damage from active tentacle zones', () => {
      const playerEntity = addPlayer(world, 150, 100, 200); // Within tentacle radius
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        shockwaveCooldownTimer: 9999,
        tentacleCooldownTimer: 9999,
      });

      // Place a tentacle zone directly on the player
      boss.tentacles.push({ x: 150, y: 100, radius: 80, damageTimer: 0, lifetime: 5000 });

      // First tick: damageTimer starts at 0, so damage fires immediately
      system.update(world, 16);
      const hp = HealthStore.get(playerEntity)?.current ?? 200;
      // damagePerSecond = 12, tickDamage = 12 * (500/1000) = 6
      expect(hp).toBeLessThan(200);
    });

    it('removes tentacle zones when lifetime expires', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        shockwaveCooldownTimer: 9999,
        tentacleCooldownTimer: 9999,
      });

      boss.tentacles.push({ x: 100, y: 100, radius: 80, damageTimer: 0, lifetime: 100 });

      system.update(world, 200); // lifetime expires
      expect(boss.tentacles.length).toBe(0);
    });
  });

  describe('Cooldown ticking', () => {
    it('ticks down all hivemind cooldowns each update', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        shockwaveCooldownTimer: 3000,
        tentacleCooldownTimer: 4000,
        teleportCooldownTimer: 5000,
        miniZombieCooldownTimer: 6000,
      });

      system.update(world, 1000);
      expect(boss.shockwaveCooldownTimer).toBe(2000);
      expect(boss.tentacleCooldownTimer).toBe(3000);
      expect(boss.teleportCooldownTimer).toBe(4000);
      expect(boss.miniZombieCooldownTimer).toBe(5000);
    });

    it('does not tick cooldowns below zero', () => {
      addPlayer(world, 600, 100);
      const { boss } = addHivemind(world, 100, 100, 8000, 8000, {
        shockwaveCooldownTimer: 100,
        tentacleCooldownTimer: 9999,
        teleportCooldownTimer: 9999,
        miniZombieCooldownTimer: 9999,
      });

      system.update(world, 1000);
      expect(boss.shockwaveCooldownTimer).toBe(0); // Floored at 0
    });
  });
});

import type { ZombieConfig } from '@shared/config';

import { BossStateStore } from '../components/boss-state';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import type { World } from '../ecs/World';
import { ObjectPool } from '../pool/object-pool';

const POOL_INITIAL = 200;
const POOL_MAX = 500;

/** Parameters to spawn a single zombie. */
interface ZombieSpawnParams {
  x: number;
  y: number;
  zombieType: string;
  config: ZombieConfig;
  /**
   * Pass false for zombies spawned on top of the wave budget (splitter
   * spawnlings, boss summons) so their deaths do not advance the wave
   * counter (#611). Defaults to true.
   */
  countsTowardWave?: boolean;
}

/** Manages zombie entity lifecycle with object pooling. */
export class ZombieManager {
  private readonly pool: ObjectPool<ZombieTag>;
  private readonly activeEntities = new Map<EntityId, ZombieTag>();

  constructor(private readonly world: World) {
    this.pool = new ObjectPool<ZombieTag>({
      factory: (): ZombieTag => ({
        zombieType: '',
        speed: 0,
        damage: 0,
        attackCooldownMs: 0,
        attackCooldownTimer: 0,
        size: 0,
        lootValue: 0,
        explosionRadius: 0,
        explosionDamage: 0,
        isBoss: false,
        stunTimer: 0,
        originalSpeed: 0,
        dropChance: 0,
        dropTable: [],
        knockbackVx: 0,
        knockbackVy: 0,
        boltCooldownMs: 0,
        boltCooldownTimer: 0,
        boltSpeed: 0,
        boltDamage: 0,
        boltRange: 0,
      }),
      reset: (z: ZombieTag): void => {
        z.zombieType = '';
        z.speed = 0;
        z.damage = 0;
        z.attackCooldownMs = 0;
        z.attackCooldownTimer = 0;
        z.size = 0;
        z.lootValue = 0;
        z.explosionRadius = 0;
        z.explosionDamage = 0;
        z.isBoss = false;
        z.stunTimer = 0;
        z.originalSpeed = 0;
        z.knockbackVx = 0;
        z.knockbackVy = 0;
        z.boltCooldownMs = 0;
        z.boltCooldownTimer = 0;
        z.boltSpeed = 0;
        z.boltDamage = 0;
        z.boltRange = 0;
        // New-type fields MUST be cleared — pooled tags are recycled across types
        delete z.countsTowardWave;
        delete z.splitInto;
        delete z.splitCount;
        delete z.screamCooldownMs;
        delete z.screamRadius;
        delete z.screamSpeedBuff;
        delete z.screamBuffDurationMs;
        delete z.screamCooldownTimer;
        delete z.buffSpeedMultiplier;
        delete z.buffTimerMs;
        delete z.frontalDamageReduction;
        delete z.frontalArcDeg;
        delete z.knockbackResistance;
      },
      initialSize: POOL_INITIAL,
      maxSize: POOL_MAX,
    });
  }

  /** Spawn a zombie from the pool. Returns the entity ID, or undefined if pool exhausted. */
  spawn(params: ZombieSpawnParams): EntityId | undefined {
    const zombie = this.pool.acquire();
    if (!zombie) {
      console.warn('[ZombieManager] Pool exhausted, cannot spawn zombie');
      return undefined;
    }

    const { config } = params;
    // Written unconditionally: a recycled tag must never keep a previous
    // occupant's budget flag (#611).
    zombie.countsTowardWave = params.countsTowardWave ?? true;
    zombie.zombieType = params.zombieType;
    zombie.speed = config.speed;
    zombie.damage = config.damage;
    zombie.attackCooldownMs = config.attackCooldown * 1000;
    zombie.attackCooldownTimer = 0;
    zombie.size = config.size;
    zombie.lootValue = config.lootValue;
    zombie.explosionRadius = config.explosionRadius ?? 0;
    zombie.explosionDamage = config.explosionDamage ?? 0;
    zombie.isBoss = config.isBoss ?? false;
    zombie.stunTimer = 0;
    zombie.originalSpeed = config.speed;
    zombie.dropChance = config.dropChance;
    zombie.dropTable = config.dropTable;
    zombie.knockbackVx = 0;
    zombie.knockbackVy = 0;
    zombie.boltCooldownMs = (config.boltCooldown ?? 0) * 1000;
    zombie.boltCooldownTimer = (config.boltCooldown ?? 0) * 1000; // Start with full cooldown
    zombie.boltSpeed = config.boltSpeed ?? 0;
    zombie.boltDamage = config.boltDamage ?? 0;
    zombie.boltRange = config.boltRange ?? 0;

    // New-type mechanics (splitter/screamer/shielded/tank) — only set when configured
    if (config.splitInto !== undefined) {
      zombie.splitInto = config.splitInto;
      zombie.splitCount = config.splitCount ?? 2;
    }
    if (config.screamCooldown !== undefined) {
      zombie.screamCooldownMs = config.screamCooldown * 1000;
      zombie.screamCooldownTimer = config.screamCooldown * 1000; // First scream after a full cycle
      zombie.screamRadius = config.screamRadius ?? 220;
      zombie.screamSpeedBuff = config.screamSpeedBuff ?? 1.35;
      zombie.screamBuffDurationMs = (config.screamBuffDuration ?? 4) * 1000;
    }
    if (config.frontalDamageReduction !== undefined) {
      zombie.frontalDamageReduction = config.frontalDamageReduction;
      zombie.frontalArcDeg = config.frontalArcDeg ?? 120;
    }
    if (config.knockbackResistance !== undefined) {
      zombie.knockbackResistance = config.knockbackResistance;
    }

    const entity = this.world.createEntity();
    this.world.addComponent(entity, TransformStore, {
      x: params.x,
      y: params.y,
      rotation: 0,
    });
    this.world.addComponent(entity, HealthStore, {
      current: config.hp,
      max: config.hp,
      iFrameTimer: 0,
      iFrameDuration: 0,
      damageFlashTimer: 0,
      damageFlashDuration: 200,
    });
    this.world.addComponent(entity, ZombieTagStore, zombie);
    this.world.addComponent(entity, ZombiePathStore, {
      waypoints: [],
      currentWaypoint: 0,
      recalcTimer: 0,
      needsPath: true,
      prevX: params.x,
      prevY: params.y,
      stuckTicks: 0,
    });

    // Attach boss-specific AI state for boss entities
    if (config.isBoss) {
      this.world.addComponent(entity, BossStateStore, {
        aiPhase: 'PURSUE',
        phaseTimer: 0,
        // Brute fields
        slamCooldownTimer: 2000,
        chargeCooldownTimer: 4000,
        chargeVx: 0,
        chargeVy: 0,
        chargeDistanceTraveled: 0,
        enraged: false,
        baseSpeed: config.speed,
        slamRadius: config.slamRadius ?? 0,
        slamDamage: config.slamDamage ?? 0,
        slamCooldownMs: (config.slamCooldown ?? 6) * 1000,
        slamWindupMs: (config.slamWindup ?? 1) * 1000,
        chargeCooldownMs: (config.chargeCooldown ?? 12) * 1000,
        chargeWindupMs: (config.chargeWindup ?? 0.8) * 1000,
        chargeSpeedMultiplier: config.chargeSpeedMultiplier ?? 3,
        chargeDamage: config.chargeDamage ?? 50,
        chargeHpThreshold: config.chargeHpThreshold ?? 0.6,
        enrageHpThreshold: config.enrageHpThreshold ?? 0.25,
        enrageSpeedMultiplier: config.enrageSpeedMultiplier ?? 1.5,
        // Necromancer fields
        summonCooldownTimer: 3000,
        boltCooldownTimer: 2000,
        phaseShiftUsed: false,
        summonCooldownMs: (config.summonCooldown ?? 8) * 1000,
        summonCount: config.summonCount ?? 3,
        maxSummons: config.maxSummons ?? 6,
        boltCooldownMs: (config.boltCooldown ?? 4) * 1000,
        boltSpeed: config.boltSpeed ?? 80,
        boltDamage: config.boltDamage ?? 25,
        fleeDistance: config.fleeDistance ?? 150,
        preferredDistance: config.preferredDistance ?? 200,
        phaseShiftHpThreshold: config.phaseShiftHpThreshold ?? 0.4,
        phaseShiftDistance: config.phaseShiftDistance ?? 200,
        // Hive Mind fields
        hivemindPhase: 1,
        shockwaveCooldownTimer: 2000,
        tentacleCooldownTimer: 4000,
        teleportCooldownTimer: 6000,
        miniZombieCooldownTimer: 5000,
        pendingTentacles: [],
        tentacles: [],
        poisonClouds: [],
        shockwaveRadius: config.shockwaveRadius ?? 0,
        shockwaveDamage: config.shockwaveDamage ?? 0,
        shockwaveCooldownMs: (config.shockwaveCooldown ?? 5) * 1000,
        shockwaveWindupMs: (config.shockwaveWindup ?? 0.8) * 1000,
        tentacleCount: config.tentacleCount ?? 3,
        tentacleCooldownMs: (config.tentacleCooldown ?? 8) * 1000,
        tentacleRadius: config.tentacleRadius ?? 80,
        tentacleDamage: config.tentacleDamage ?? 12,
        tentacleDurationMs: (config.tentacleDuration ?? 5) * 1000,
        tentacleWindupMs: (config.tentacleWindup ?? 1.5) * 1000,
        phase2HpThreshold: config.phase2HpThreshold ?? 0.66,
        phase3HpThreshold: config.phase3HpThreshold ?? 0.33,
        teleportCooldownMs: (config.teleportCooldown ?? 8) * 1000,
        teleportDistance: config.teleportDistance ?? 250,
        poisonRadius: config.poisonRadius ?? 120,
        poisonDamage: config.poisonDamage ?? 8,
        poisonDurationMs: (config.poisonDuration ?? 4) * 1000,
        miniZombieCount: config.miniZombieCount ?? 3,
        miniZombieCooldownMs: (config.miniZombieCooldown ?? 8) * 1000,
      });
    }

    this.activeEntities.set(entity, zombie);

    return entity;
  }

  /** Despawn a zombie — return component to pool, destroy entity. */
  despawn(entity: EntityId): void {
    const zombie = this.activeEntities.get(entity);
    if (zombie) {
      this.pool.release(zombie);
      this.activeEntities.delete(entity);
    }
    this.world.destroyEntity(entity);
  }

  /** Despawn all active zombies — return components to pool, destroy entities. */
  despawnAll(): void {
    for (const [entity, zombie] of this.activeEntities) {
      this.pool.release(zombie);
      this.world.destroyEntity(entity);
    }
    this.activeEntities.clear();
  }

  /** Number of active zombies. */
  get activeCount(): number {
    return this.activeEntities.size;
  }

  /** Number of available pool slots. */
  get availableCount(): number {
    return this.pool.available;
  }
}

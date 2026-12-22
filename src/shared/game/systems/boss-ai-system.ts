import type { ZombiesConfig } from '@shared/config/schemas';
import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import { moveWithSlide } from '../collision/move-with-slide';
import { resolveCircleTileX, resolveCircleTileY } from '../collision/tile-collision';
import type { BossAIPhase, BossState } from '../components/boss-state';
import { BossStateStore } from '../components/boss-state';
import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import type { Transform } from '../components/transform';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import type { ZombieTag } from '../components/zombie-tag';
import { ZombieTagStore } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ProjectileManager } from '../entities/projectile';
import type { ZombieManager } from '../entities/zombie';
import type { EventBus } from '../events/event-bus';
import { gameRandom } from '../rng';

import { CHARGE_MAX_DISTANCE, PHASE_SHIFT_INVULN_MS, SUMMON_PAUSE_MS, TELEPORT_WINDUP_MS } from './boss-visual-state';
import { applyDamage } from './health-system';
import { followWaypoints, tickStuckDetection } from './waypoint-follow';

const PLAYER_RADIUS = 16;
const RECOVER_DURATION_MS = 500;
const SLAM_TRIGGER_RANGE = 200;
const BOLT_RANGE = 600;
const PHASE_SHIFT_MAX_ATTEMPTS = 30;

/**
 * Boss AI system for all boss types (Brute, Necromancer).
 *
 * Runs before ZombieAISystem (priority 34 < 35) so that boss entities
 * are processed here and skipped by the regular zombie AI.
 *
 * Brute: PURSUE → SLAM_WINDUP → SLAM_IMPACT → RECOVER → PURSUE
 *        PURSUE → CHARGE_WINDUP → CHARGE → RECOVER → PURSUE
 *
 * Necromancer: PURSUE (kite) + bolt/summon on cooldowns
 *              SUMMON → RECOVER → PURSUE
 *              PHASE_SHIFT (one-time at 40% HP)
 *
 * @see Story 11.2, Story 11.3
 */
export class BossAISystem extends System {
  readonly priority = 34; // Before ZombieAISystem (35)

  /** Track summoned entities per boss for max-summon enforcement. */
  private readonly summonedEntities = new Map<EntityId, Set<EntityId>>();

  /** Reset all internal state (call on game restart). */
  reset(): void {
    this.summonedEntities.clear();
  }

  constructor(
    private readonly tileMap?: TileMap,
    private readonly eventBus?: EventBus,
    private readonly zombieManager?: ZombieManager,
    private readonly projectileManager?: ProjectileManager,
    private readonly zombiesConfig?: ZombiesConfig,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    // Gather alive player positions
    const players: { entity: number; x: number; y: number }[] = [];
    for (const [entity, transform] of world.query(TransformStore, PlayerTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current > 0) {
        players.push({ entity, x: transform.x, y: transform.y });
      }
    }

    // No alive players → bosses stand still
    if (players.length === 0) return;

    const dtSec = dt / 1000;

    for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
      if (!zombie.isBoss) continue;

      const boss = BossStateStore.get(entity);
      if (!boss) continue;

      const health = HealthStore.get(entity);
      if (!health || health.current <= 0) continue;

      // Find nearest player
      let nearestDist = Infinity;
      let nearestPlayer: (typeof players)[0] | null = null;
      for (const p of players) {
        const pdx = p.x - transform.x;
        const pdy = p.y - transform.y;
        const dist = Math.sqrt(pdx * pdx + pdy * pdy);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestPlayer = p;
        }
      }

      if (!nearestPlayer) continue;

      // Tick attack cooldown (contact damage)
      if (zombie.attackCooldownTimer > 0) {
        zombie.attackCooldownTimer = Math.max(0, zombie.attackCooldownTimer - dt);
      }

      // A wedged boss must force a route recalculation instead of waiting out the
      // full 400 ms interval (#609).
      tickStuckDetection(ZombiePathStore.get(entity), transform);

      // Dispatch to type-specific AI
      if (zombie.zombieType === 'necromancer') {
        this.updateNecromancer(world, entity, transform, zombie, boss, health, nearestPlayer, nearestDist, players, dt, dtSec);
      } else if (zombie.zombieType === 'hivemind') {
        this.updateHivemind(world, entity, transform, zombie, boss, health, nearestPlayer, nearestDist, players, dt, dtSec);
      } else {
        this.updateBrute(entity, transform, zombie, boss, health, nearestPlayer, nearestDist, players, dt, dtSec);
      }

      // A boss is wider than a tile, so a charge into thick geometry can bury it
      // in solid space. The invariant is restored by WallGuardSystem (priority 37)
      // rather than here, because Separation (36) writes zombie transforms after
      // this system and could undo the rescue in the same tick (#616).
    }
  }

  // ── Brute AI ──

  private updateBrute(
    entity: number,
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    health: Health,
    nearestPlayer: { entity: number; x: number; y: number },
    nearestDist: number,
    players: { entity: number; x: number; y: number }[],
    dt: number,
    dtSec: number,
  ): void {
    // Check enrage (permanent, one-time trigger)
    if (!boss.enraged && health.current / health.max <= boss.enrageHpThreshold) {
      boss.enraged = true;
      zombie.speed = boss.baseSpeed * boss.enrageSpeedMultiplier;
      this.eventBus?.emit('boss:enraged', { entityId: entity });
    }

    // Tick ability cooldowns
    if (boss.slamCooldownTimer > 0) {
      boss.slamCooldownTimer = Math.max(0, boss.slamCooldownTimer - dt);
    }
    if (boss.chargeCooldownTimer > 0) {
      boss.chargeCooldownTimer = Math.max(0, boss.chargeCooldownTimer - dt);
    }

    // State machine
    switch (boss.aiPhase) {
      case 'PURSUE':
        this.updateBrutePursue(entity, transform, zombie, boss, health, nearestPlayer, nearestDist, dtSec);
        break;
      case 'SLAM_WINDUP':
        this.updateSlamWindup(boss, dt);
        break;
      case 'SLAM_IMPACT':
        this.updateSlamImpact(entity, transform, boss, players);
        break;
      case 'CHARGE_WINDUP':
        this.updateChargeWindup(entity, boss, dt, transform);
        break;
      case 'CHARGE':
        this.updateCharge(transform, zombie, boss, dtSec, players);
        break;
      case 'RECOVER':
        this.updateRecover(boss, dt);
        break;
    }
  }

  private updateBrutePursue(
    entity: number,
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    health: { current: number; max: number },
    nearestPlayer: { entity: number; x: number; y: number },
    nearestDist: number,
    dtSec: number,
  ): void {
    const hpRatio = health.current / health.max;
    const contactDist = zombie.size + PLAYER_RADIUS;

    // Charge has priority if available and HP below threshold
    if (
      boss.chargeCooldownTimer <= 0 &&
      hpRatio <= boss.chargeHpThreshold &&
      nearestDist > contactDist + 30
    ) {
      // Lock the charge direction at windup START so the telegraph shows the
      // true lane and players can dodge it (fairness).
      const dx = nearestPlayer.x - transform.x;
      const dy = nearestPlayer.y - transform.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0) {
        boss.chargeVx = dx / dist;
        boss.chargeVy = dy / dist;
      } else {
        boss.chargeVx = 1;
        boss.chargeVy = 0;
      }
      boss.chargeDistanceTraveled = 0;
      this.transitionTo(boss, 'CHARGE_WINDUP', boss.chargeWindupMs);
      return;
    }

    // Slam if cooldown ready and player in range
    if (boss.slamCooldownTimer <= 0 && nearestDist <= SLAM_TRIGGER_RANGE) {
      this.transitionTo(boss, 'SLAM_WINDUP', boss.slamWindupMs);
      this.eventBus?.emit('boss:slamStart', {
        entityId: entity,
        x: transform.x, y: transform.y,
        radius: boss.slamRadius,
      });
      return;
    }

    // Normal movement toward player, along the A* path when one exists. Straight
    // lines used to leave the brute grinding against a wall while the player stood
    // on the other side (#609).
    const brutePath = followWaypoints(
      ZombiePathStore.get(entity), transform, nearestPlayer.x, nearestPlayer.y,
    );
    this.moveToward(transform, zombie, brutePath.x, brutePath.y, dtSec);

    // Contact damage
    if (nearestDist <= contactDist && zombie.attackCooldownTimer <= 0) {
      const playerHealth = HealthStore.get(nearestPlayer.entity);
      if (playerHealth && playerHealth.current > 0) {
        applyDamage(playerHealth, zombie.damage);
        zombie.attackCooldownTimer = zombie.attackCooldownMs;
      }
    }
  }

  private updateSlamWindup(boss: BossState, dt: number): void {
    boss.phaseTimer -= dt;
    if (boss.phaseTimer <= 0) {
      this.transitionTo(boss, 'SLAM_IMPACT', 0);
    }
  }

  private updateSlamImpact(
    entity: number,
    transform: Transform,
    boss: BossState,
    players: { entity: number; x: number; y: number }[],
  ): void {
    const radiusSq = boss.slamRadius * boss.slamRadius;
    for (const p of players) {
      const dx = p.x - transform.x;
      const dy = p.y - transform.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= radiusSq) {
        const playerHealth = HealthStore.get(p.entity);
        if (playerHealth && playerHealth.current > 0) {
          applyDamage(playerHealth, boss.slamDamage);
        }
      }
    }

    this.eventBus?.emit('boss:slamImpact', {
      entityId: entity,
      x: transform.x, y: transform.y,
      radius: boss.slamRadius,
    });

    boss.slamCooldownTimer = boss.slamCooldownMs;
    this.transitionTo(boss, 'RECOVER', RECOVER_DURATION_MS);
  }

  private updateChargeWindup(
    entity: number,
    boss: BossState,
    dt: number,
    transform: Transform,
  ): void {
    boss.phaseTimer -= dt;
    if (boss.phaseTimer <= 0) {
      // Direction was locked at windup start; guard a degenerate lock (0,0).
      if (boss.chargeVx === 0 && boss.chargeVy === 0) {
        boss.chargeVx = 1;
        boss.chargeVy = 0;
      }
      boss.chargeDistanceTraveled = 0;

      this.eventBus?.emit('boss:chargeStart', {
        entityId: entity,
        x: transform.x, y: transform.y,
        vx: boss.chargeVx, vy: boss.chargeVy,
      });

      this.transitionTo(boss, 'CHARGE', 0);
    }
  }

  private updateCharge(
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    dtSec: number,
    players: { entity: number; x: number; y: number }[],
  ): void {
    const chargeSpeed = boss.baseSpeed * boss.chargeSpeedMultiplier;
    const moveAmount = chargeSpeed * dtSec;

    const prevX = transform.x;
    const prevY = transform.y;

    transform.x += boss.chargeVx * moveAmount;
    if (this.tileMap) {
      resolveCircleTileX(transform, zombie.size, this.tileMap);
    }
    transform.y += boss.chargeVy * moveAmount;
    if (this.tileMap) {
      resolveCircleTileY(transform, zombie.size, this.tileMap);
    }

    transform.rotation = Math.atan2(boss.chargeVy, boss.chargeVx);

    const actualDx = transform.x - prevX;
    const actualDy = transform.y - prevY;
    const actualDist = Math.sqrt(actualDx * actualDx + actualDy * actualDy);
    boss.chargeDistanceTraveled += actualDist;

    const blocked = actualDist < moveAmount * 0.5;
    if (blocked || boss.chargeDistanceTraveled >= CHARGE_MAX_DISTANCE) {
      boss.chargeCooldownTimer = boss.chargeCooldownMs;
      this.transitionTo(boss, 'RECOVER', RECOVER_DURATION_MS);
    }

    const contactDist = zombie.size + PLAYER_RADIUS;
    for (const p of players) {
      const pdx = p.x - transform.x;
      const pdy = p.y - transform.y;
      const dist = Math.sqrt(pdx * pdx + pdy * pdy);
      if (dist <= contactDist) {
        const playerHealth = HealthStore.get(p.entity);
        if (playerHealth && playerHealth.current > 0) {
          applyDamage(playerHealth, boss.chargeDamage);
        }
      }
    }
  }

  // ── Necromancer AI ──

  private updateNecromancer(
    world: World,
    entity: number,
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    health: Health,
    nearestPlayer: { entity: number; x: number; y: number },
    nearestDist: number,
    players: { entity: number; x: number; y: number }[],
    dt: number,
    dtSec: number,
  ): void {
    // Tick necromancer cooldowns
    if (boss.summonCooldownTimer > 0) {
      boss.summonCooldownTimer = Math.max(0, boss.summonCooldownTimer - dt);
    }
    if (boss.boltCooldownTimer > 0) {
      boss.boltCooldownTimer = Math.max(0, boss.boltCooldownTimer - dt);
    }

    // Prune dead summons from tracking
    this.pruneSummons(world, entity);

    // Phase Shift check (one-time at HP threshold)
    if (
      !boss.phaseShiftUsed &&
      health.current / health.max <= boss.phaseShiftHpThreshold &&
      boss.aiPhase !== 'PHASE_SHIFT'
    ) {
      this.triggerPhaseShift(entity, transform, boss, health);
      return;
    }

    switch (boss.aiPhase) {
      case 'PURSUE':
        this.updateNecromancerPursue(world, entity, transform, zombie, boss, nearestPlayer, nearestDist, players, dtSec);
        break;
      case 'SUMMON':
        this.updateSummonPause(boss, dt);
        break;
      case 'PHASE_SHIFT':
        this.updatePhaseShift(boss, health, dt);
        break;
      case 'RECOVER':
        this.updateRecover(boss, dt);
        break;
    }
  }

  private updateNecromancerPursue(
    world: World,
    entity: number,
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    nearestPlayer: { entity: number; x: number; y: number },
    nearestDist: number,
    _players: { entity: number; x: number; y: number }[],
    dtSec: number,
  ): void {
    // Summon minions if cooldown ready and under limit
    const activeSummons = this.getActiveSummonCount(entity);
    if (boss.summonCooldownTimer <= 0 && activeSummons < boss.maxSummons) {
      this.summonMinions(world, entity, transform, boss);
      this.transitionTo(boss, 'SUMMON', SUMMON_PAUSE_MS);
      return;
    }

    // Fire shadow bolt if cooldown ready
    if (boss.boltCooldownTimer <= 0) {
      this.fireShadowBolt(entity, transform, nearestPlayer, boss);
    }

    // Kite movement: maintain preferred distance, flee if too close
    if (nearestDist < boss.fleeDistance) {
      // Flee: move away from player
      this.moveAway(transform, zombie, nearestPlayer.x, nearestPlayer.y, dtSec);
    } else if (nearestDist > boss.preferredDistance + 50) {
      // Too far: approach slowly, along the A* path when one exists. Only the
      // approach is pathed — a path leads TO the player, which is the wrong target
      // while fleeing (#609).
      const approach = followWaypoints(
        ZombiePathStore.get(entity), transform, nearestPlayer.x, nearestPlayer.y,
      );
      this.moveToward(transform, zombie, approach.x, approach.y, dtSec);
    }
    // Within preferred range: stand ground (no movement)

    // Contact damage (weak, necromancer has low damage)
    const contactDist = zombie.size + PLAYER_RADIUS;
    if (nearestDist <= contactDist && zombie.attackCooldownTimer <= 0) {
      const playerHealth = HealthStore.get(nearestPlayer.entity);
      if (playerHealth && playerHealth.current > 0) {
        applyDamage(playerHealth, zombie.damage);
        zombie.attackCooldownTimer = zombie.attackCooldownMs;
      }
    }
  }

  private summonMinions(
    world: World,
    bossEntity: number,
    transform: Transform,
    boss: BossState,
  ): void {
    if (!this.zombieManager || !this.zombiesConfig) return;

    const standardConfig = this.zombiesConfig['standard'];
    if (!standardConfig) return;

    const summonSet = this.summonedEntities.get(bossEntity) ?? new Set<EntityId>();
    const activeSummons = summonSet.size;
    const canSpawn = Math.min(boss.summonCount, boss.maxSummons - activeSummons);

    for (let i = 0; i < canSpawn; i++) {
      // Spawn in ring around boss (120px radius, evenly distributed)
      const angle = (i / canSpawn) * Math.PI * 2;
      const spawnX = transform.x + Math.cos(angle) * 120;
      const spawnY = transform.y + Math.sin(angle) * 120;

      const entityId = this.zombieManager.spawn({
        x: spawnX,
        y: spawnY,
        zombieType: 'standard',
        config: standardConfig,
        countsTowardWave: false, // summons are extra, not part of the wave budget (#611)
      });

      if (entityId !== undefined) {
        summonSet.add(entityId);
      }
    }

    this.summonedEntities.set(bossEntity, summonSet);
    boss.summonCooldownTimer = boss.summonCooldownMs;

    this.eventBus?.emit('boss:summon', {
      entityId: bossEntity,
      x: transform.x, y: transform.y,
      count: canSpawn,
    });
  }

  private fireShadowBolt(
    bossEntity: number,
    transform: Transform,
    nearestPlayer: { x: number; y: number },
    boss: BossState,
  ): void {
    if (!this.projectileManager) return;

    const dx = nearestPlayer.x - transform.x;
    const dy = nearestPlayer.y - transform.y;
    const angle = Math.atan2(dy, dx);

    this.projectileManager.spawn({
      x: transform.x,
      y: transform.y,
      angle,
      speed: boss.boltSpeed,
      damage: boss.boltDamage,
      range: BOLT_RANGE,
      ownerId: bossEntity,
      weaponType: 'boss_bolt',
      hitsPlayers: true,
    });

    boss.boltCooldownTimer = boss.boltCooldownMs;

    this.eventBus?.emit('boss:bolt', {
      entityId: bossEntity,
      x: transform.x, y: transform.y,
      angle,
    });
  }

  private triggerPhaseShift(
    entity: number,
    transform: Transform,
    boss: BossState,
    health: Health,
  ): void {
    boss.phaseShiftUsed = true;

    // Find a random walkable tile >200px away
    const fromX = transform.x;
    const fromY = transform.y;
    let targetX = fromX;
    let targetY = fromY;
    let found = false;

    if (this.tileMap) {
      for (let attempt = 0; attempt < PHASE_SHIFT_MAX_ATTEMPTS; attempt++) {
        const tx = Math.floor(gameRandom() * this.tileMap.width);
        const ty = Math.floor(gameRandom() * this.tileMap.height);

        if (this.tileMap.isSolid(tx, ty)) continue;

        const worldX = tx * TILE_SIZE + TILE_SIZE / 2;
        const worldY = ty * TILE_SIZE + TILE_SIZE / 2;
        const ddx = worldX - fromX;
        const ddy = worldY - fromY;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy);

        if (dist >= boss.phaseShiftDistance) {
          targetX = worldX;
          targetY = worldY;
          found = true;
          break;
        }
      }
    }

    if (found) {
      transform.x = targetX;
      transform.y = targetY;
    }

    // Brief invulnerability
    health.iFrameTimer = PHASE_SHIFT_INVULN_MS;

    this.eventBus?.emit('boss:phaseShift', {
      entityId: entity,
      fromX, fromY,
      toX: transform.x, toY: transform.y,
    });

    this.transitionTo(boss, 'PHASE_SHIFT', PHASE_SHIFT_INVULN_MS);
  }

  private updateSummonPause(boss: BossState, dt: number): void {
    boss.phaseTimer -= dt;
    if (boss.phaseTimer <= 0) {
      this.transitionTo(boss, 'PURSUE', 0);
    }
  }

  private updatePhaseShift(boss: BossState, health: Health, dt: number): void {
    boss.phaseTimer -= dt;
    if (boss.phaseTimer <= 0) {
      // Ensure invulnerability is cleared
      health.iFrameTimer = 0;
      this.transitionTo(boss, 'PURSUE', 0);
    }
  }

  // ── Shared helpers ──

  private updateRecover(boss: BossState, dt: number): void {
    boss.phaseTimer -= dt;
    if (boss.phaseTimer <= 0) {
      this.transitionTo(boss, 'PURSUE', 0);
    }
  }

  private transitionTo(boss: BossState, phase: BossAIPhase, timer: number): void {
    boss.aiPhase = phase;
    boss.phaseTimer = timer;
  }

  private moveToward(
    transform: Transform,
    zombie: ZombieTag,
    targetX: number,
    targetY: number,
    dtSec: number,
  ): void {
    const dx = targetX - transform.x;
    const dy = targetY - transform.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= 1) return;

    const nx = dx / dist;
    const ny = dy / dist;

    moveWithSlide(transform, zombie.size, nx, ny, zombie.speed * dtSec, this.tileMap);
    transform.rotation = Math.atan2(dy, dx);
  }

  private moveAway(
    transform: Transform,
    zombie: ZombieTag,
    fromX: number,
    fromY: number,
    dtSec: number,
  ): void {
    const dx = transform.x - fromX;
    const dy = transform.y - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= 0.01) return;

    const nx = dx / dist;
    const ny = dy / dist;

    moveWithSlide(transform, zombie.size, nx, ny, zombie.speed * dtSec, this.tileMap);
    transform.rotation = Math.atan2(-dy, -dx); // Face away from player
  }

  private pruneSummons(world: World, bossEntity: EntityId): void {
    const summonSet = this.summonedEntities.get(bossEntity);
    if (!summonSet) return;

    for (const summonId of summonSet) {
      if (!world.isAlive(summonId)) {
        summonSet.delete(summonId);
        continue;
      }
      const health = HealthStore.get(summonId);
      if (health && health.current <= 0) {
        summonSet.delete(summonId);
      }
    }
  }

  private getActiveSummonCount(bossEntity: EntityId): number {
    return this.summonedEntities.get(bossEntity)?.size ?? 0;
  }

  // ── Hive Mind AI ──

  private updateHivemind(
    world: World,
    entity: EntityId,
    transform: Transform,
    zombie: ZombieTag,
    boss: BossState,
    health: Health,
    nearestPlayer: { entity: number; x: number; y: number },
    nearestDist: number,
    players: { entity: number; x: number; y: number }[],
    dt: number,
    dtSec: number,
  ): void {
    const hpRatio = health.current / health.max;

    // Phase transitions
    if (boss.hivemindPhase === 1 && hpRatio <= boss.phase2HpThreshold) {
      boss.hivemindPhase = 2;
      this.eventBus?.emit('boss:phaseChange', { entityId: entity, phase: 2, x: transform.x, y: transform.y });
    } else if (boss.hivemindPhase === 2 && hpRatio <= boss.phase3HpThreshold) {
      boss.hivemindPhase = 3;
      zombie.speed = zombie.speed * 1.4;
      this.eventBus?.emit('boss:phaseChange', { entityId: entity, phase: 3, x: transform.x, y: transform.y });
    }

    // Tick cooldowns
    if (boss.shockwaveCooldownTimer > 0) boss.shockwaveCooldownTimer = Math.max(0, boss.shockwaveCooldownTimer - dt);
    if (boss.tentacleCooldownTimer > 0) boss.tentacleCooldownTimer = Math.max(0, boss.tentacleCooldownTimer - dt);
    if (boss.teleportCooldownTimer > 0) boss.teleportCooldownTimer = Math.max(0, boss.teleportCooldownTimer - dt);
    if (boss.miniZombieCooldownTimer > 0) boss.miniZombieCooldownTimer = Math.max(0, boss.miniZombieCooldownTimer - dt);

    // Update hazard zones
    this.updateHazardZones(boss.tentacles, dt, players, boss.tentacleDamage);
    this.updateHazardZones(boss.poisonClouds, dt, players, boss.poisonDamage);

    const contactDist = zombie.size + PLAYER_RADIUS;

    switch (boss.aiPhase) {
      case 'PURSUE': {
        const hivePath = followWaypoints(
          ZombiePathStore.get(entity), transform, nearestPlayer.x, nearestPlayer.y,
        );
        this.moveToward(transform, zombie, hivePath.x, hivePath.y, dtSec);

        // Contact damage
        if (nearestDist <= contactDist && zombie.attackCooldownTimer <= 0) {
          const playerHealth = HealthStore.get(nearestPlayer.entity);
          if (playerHealth && playerHealth.current > 0) {
            applyDamage(playerHealth, zombie.damage);
            zombie.attackCooldownTimer = zombie.attackCooldownMs;
          }
        }

        // Shockwave: player within range and cooldown ready
        if (boss.shockwaveCooldownTimer <= 0 && nearestDist <= boss.shockwaveRadius + 40) {
          this.transitionTo(boss, 'SHOCKWAVE_WINDUP', boss.shockwaveWindupMs);
          this.eventBus?.emit('boss:slamStart', { entityId: entity, x: transform.x, y: transform.y, radius: boss.shockwaveRadius });
          break;
        }

        // Tentacles: phase 2+ — pre-generate spawn points at windup START so
        // the telegraph can show players exactly where they will emerge.
        if (boss.hivemindPhase >= 2 && boss.tentacleCooldownTimer <= 0) {
          boss.pendingTentacles = this.generateTentaclePoints(transform, boss);
          this.transitionTo(boss, 'TENTACLE_WINDUP', boss.tentacleWindupMs);
          this.eventBus?.emit('boss:tentacleWindup', {
            entityId: entity,
            positions: boss.pendingTentacles.map((p) => ({ ...p })),
          });
          break;
        }

        // Mini-zombie spawns: phase 3
        if (boss.hivemindPhase >= 3 && boss.miniZombieCooldownTimer <= 0) {
          this.spawnMiniZombies(transform, boss);
          boss.miniZombieCooldownTimer = boss.miniZombieCooldownMs;
        }

        // Teleport: phase 3, when player gets too close
        if (boss.hivemindPhase >= 3 && boss.teleportCooldownTimer <= 0 && nearestDist < 120) {
          this.transitionTo(boss, 'TELEPORT', TELEPORT_WINDUP_MS);
        }
        break;
      }

      case 'SHOCKWAVE_WINDUP':
        boss.phaseTimer -= dt;
        if (boss.phaseTimer <= 0) {
          this.transitionTo(boss, 'SHOCKWAVE', 0);
        }
        break;

      case 'SHOCKWAVE': {
        // Deal shockwave damage to all players in radius
        for (const p of players) {
          const dx = p.x - transform.x;
          const dy = p.y - transform.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist <= boss.shockwaveRadius) {
            const playerHealth = HealthStore.get(p.entity);
            if (playerHealth && playerHealth.current > 0) {
              applyDamage(playerHealth, boss.shockwaveDamage);
            }
          }
        }
        boss.shockwaveCooldownTimer = boss.shockwaveCooldownMs;
        this.eventBus?.emit('boss:slamImpact', { entityId: entity, x: transform.x, y: transform.y, radius: boss.shockwaveRadius });
        this.transitionTo(boss, 'RECOVER', RECOVER_DURATION_MS);
        break;
      }

      case 'TENTACLE_WINDUP':
        boss.phaseTimer -= dt;
        if (boss.phaseTimer <= 0) {
          // Tentacles emerge exactly at the telegraphed points
          for (const p of boss.pendingTentacles) {
            boss.tentacles.push({ x: p.x, y: p.y, radius: p.radius, damageTimer: 0, lifetime: boss.tentacleDurationMs });
          }
          const spawnedCount = boss.pendingTentacles.length;
          boss.pendingTentacles = [];
          boss.tentacleCooldownTimer = boss.tentacleCooldownMs;
          this.eventBus?.emit('boss:tentacleSpawn', { entityId: entity, count: spawnedCount });
          this.transitionTo(boss, 'PURSUE', 0);
        }
        break;

      case 'TELEPORT': {
        // Brief telegraphed windup before vanishing (poison warn circle)
        boss.phaseTimer -= dt;
        if (boss.phaseTimer > 0) break;

        const oldX = transform.x;
        const oldY = transform.y;
        // Leave poison cloud at current position
        boss.poisonClouds.push({
          x: transform.x,
          y: transform.y,
          radius: boss.poisonRadius,
          damageTimer: 0,
          lifetime: boss.poisonDurationMs,
        });
        // Teleport to random position away from current location
        const angle2 = gameRandom() * Math.PI * 2;
        transform.x += Math.cos(angle2) * boss.teleportDistance;
        transform.y += Math.sin(angle2) * boss.teleportDistance;
        if (this.tileMap) {
          resolveCircleTileX(transform, zombie.size, this.tileMap);
          resolveCircleTileY(transform, zombie.size, this.tileMap);
        }
        boss.teleportCooldownTimer = boss.teleportCooldownMs;
        this.eventBus?.emit('boss:phaseShift', { entityId: entity, fromX: oldX, fromY: oldY, toX: transform.x, toY: transform.y });
        this.transitionTo(boss, 'PURSUE', 0);
        break;
      }

      case 'RECOVER':
        this.updateRecover(boss, dt);
        break;

      default:
        this.transitionTo(boss, 'PURSUE', 0);
    }
  }

  private updateHazardZones(
    zones: { x: number; y: number; radius: number; damageTimer: number; lifetime: number }[],
    dt: number,
    players: { entity: number; x: number; y: number }[],
    damagePerSecond: number,
  ): void {
    const DAMAGE_TICK_MS = 500;
    for (let i = zones.length - 1; i >= 0; i--) {
      const zone = zones[i];
      if (!zone) continue;
      zone.lifetime -= dt;
      if (zone.lifetime <= 0) {
        zones.splice(i, 1);
        continue;
      }
      zone.damageTimer -= dt;
      if (zone.damageTimer <= 0) {
        zone.damageTimer = DAMAGE_TICK_MS;
        const tickDamage = damagePerSecond * (DAMAGE_TICK_MS / 1000);
        for (const p of players) {
          const dx = p.x - zone.x;
          const dy = p.y - zone.y;
          if (dx * dx + dy * dy <= zone.radius * zone.radius) {
            const playerHealth = HealthStore.get(p.entity);
            if (playerHealth && playerHealth.current > 0) {
              applyDamage(playerHealth, tickDamage);
            }
          }
        }
      }
    }
  }

  private generateTentaclePoints(
    transform: Transform,
    boss: BossState,
  ): { x: number; y: number; radius: number }[] {
    const points: { x: number; y: number; radius: number }[] = [];
    const count = boss.tentacleCount;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + gameRandom() * 0.5;
      const spawnDist = 80 + gameRandom() * 120;
      points.push({
        x: transform.x + Math.cos(angle) * spawnDist,
        y: transform.y + Math.sin(angle) * spawnDist,
        radius: boss.tentacleRadius,
      });
    }
    return points;
  }

  private spawnMiniZombies(transform: Transform, boss: BossState): void {
    if (!this.zombieManager || !this.zombiesConfig) return;
    const fastConfig = this.zombiesConfig['fast'];
    if (!fastConfig) return;
    const count = boss.miniZombieCount;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const spawnDist = 100 + gameRandom() * 60;
      this.zombieManager.spawn({
        x: transform.x + Math.cos(angle) * spawnDist,
        y: transform.y + Math.sin(angle) * spawnDist,
        zombieType: 'fast',
        config: fastConfig,
        countsTowardWave: false, // phase-3 minis are extra, not part of the wave budget (#611)
      });
    }
  }
}

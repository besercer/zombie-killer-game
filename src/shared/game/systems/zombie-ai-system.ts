import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import { moveWithSlide } from '../collision/move-with-slide';
import { resolveCircleTileX, resolveCircleTileY } from '../collision/tile-collision';
import { BarricadeStore } from '../components/barricade';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import type { ZombieTag } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ProjectileManager } from '../entities/projectile';
import type { EventBus } from '../events/event-bus';

import { applyDamage } from './health-system';
import { followWaypoints, tickStuckDetection } from './waypoint-follow';

const PLAYER_RADIUS = 16;
const BARRICADE_SPEED_FACTOR = 0.6;

/** Returns 0.6 if the entity at (x, y) is on an alive barricade tile, 1 otherwise. */
function getBarricadeSpeedFactor(world: World, x: number, y: number): number {
  const tileX = Math.floor(x / TILE_SIZE);
  const tileY = Math.floor(y / TILE_SIZE);
  for (const [, barricade] of world.query(BarricadeStore)) {
    if (!barricade.destroyed && barricade.tileX === tileX && barricade.tileY === tileY) {
      return BARRICADE_SPEED_FACTOR;
    }
  }
  return 1;
}

/**
 * Zombie AI: follows pathfinding waypoints when available,
 * falls back to direct pursuit when close or no path.
 * Deals contact damage on overlap with an attack cooldown.
 * Resolves wall collisions using tile-based collision.
 * Includes stuck detection to force path recalculation.
 *
 * @see STORY-4.1, STORY-4.2, STORY-6.2
 */
export class ZombieAISystem extends System {
  readonly priority = 35; // After pathfinding (32), before camera (50)

  constructor(
    private readonly tileMap?: TileMap,
    private readonly projectileManager?: ProjectileManager,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  /** Screamer scream: +speed buff for all regular zombies in radius (read-time, no mutation). */
  private performScream(world: World, screamer: number, zombie: ZombieTag): void {
    const transform = TransformStore.get(screamer);
    if (!transform) return;

    const radius = zombie.screamRadius ?? 220;
    const radiusSq = radius * radius;
    for (const [, otherTransform, otherZombie] of world.query(TransformStore, ZombieTagStore)) {
      if (otherZombie.isBoss) continue;
      const dx = otherTransform.x - transform.x;
      const dy = otherTransform.y - transform.y;
      if (dx * dx + dy * dy > radiusSq) continue;
      otherZombie.buffSpeedMultiplier = zombie.screamSpeedBuff ?? 1.35;
      otherZombie.buffTimerMs = zombie.screamBuffDurationMs ?? 4000;
    }

    this.eventBus?.emit('zombie:screamed', {
      entityId: screamer,
      x: transform.x,
      y: transform.y,
      radius,
    });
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

    // No alive players → zombies stand still
    if (players.length === 0) return;

    const dtSec = dt / 1000;

    for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
      // Boss entities are handled by BossAISystem
      if (zombie.isBoss) continue;

      // Skip dead zombies
      const zombieHealth = HealthStore.get(entity);
      if (zombieHealth && zombieHealth.current <= 0) continue;

      // Handle stun timer
      if (zombie.stunTimer > 0) {
        zombie.stunTimer = Math.max(0, zombie.stunTimer - dt);
        if (zombie.stunTimer <= 0 && zombie.originalSpeed > 0) {
          // Restore speed after stun ends
          zombie.speed = zombie.originalSpeed;
        }
        continue; // Skip all movement and attack while stunned
      }

      // Tick attack cooldown
      if (zombie.attackCooldownTimer > 0) {
        zombie.attackCooldownTimer = Math.max(0, zombie.attackCooldownTimer - dt);
      }

      // Tick ranged attack cooldown
      if (zombie.boltCooldownTimer > 0) {
        zombie.boltCooldownTimer = Math.max(0, zombie.boltCooldownTimer - dt);
      }

      // Scream buff wears off (applied by a screamer; read at move time)
      if (zombie.buffTimerMs !== undefined && zombie.buffTimerMs > 0) {
        zombie.buffTimerMs = Math.max(0, zombie.buffTimerMs - dt);
      }

      // Screamer: periodic speed-buff scream for the horde around it
      if (zombie.screamCooldownMs !== undefined) {
        zombie.screamCooldownTimer = Math.max(0, (zombie.screamCooldownTimer ?? 0) - dt);
        if (zombie.screamCooldownTimer <= 0) {
          zombie.screamCooldownTimer = zombie.screamCooldownMs;
          this.performScream(world, entity, zombie);
        }
      }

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

      // Ranged attack: corrupted zombies fire projectiles at players
      if (zombie.boltCooldownMs > 0 && zombie.boltCooldownTimer <= 0 && nearestDist <= zombie.boltRange && this.projectileManager) {
        const boltDx = nearestPlayer.x - transform.x;
        const boltDy = nearestPlayer.y - transform.y;
        const angle = Math.atan2(boltDy, boltDx);

        this.projectileManager.spawn({
          x: transform.x,
          y: transform.y,
          angle,
          speed: zombie.boltSpeed,
          damage: zombie.boltDamage,
          range: zombie.boltRange,
          ownerId: entity,
          weaponType: 'corrupted_bolt',
          hitsPlayers: true,
        });

        zombie.boltCooldownTimer = zombie.boltCooldownMs;
      }

      // Stuck detection: if zombie barely moved since last tick, force a recalc
      const pathComp = ZombiePathStore.get(entity);
      tickStuckDetection(pathComp, transform);

      // Apply and decay knockback
      if (zombie.knockbackVx !== 0 || zombie.knockbackVy !== 0) {
        transform.x += zombie.knockbackVx * dtSec;
        if (this.tileMap) {
          resolveCircleTileX(transform, zombie.size, this.tileMap);
        }
        transform.y += zombie.knockbackVy * dtSec;
        if (this.tileMap) {
          resolveCircleTileY(transform, zombie.size, this.tileMap);
        }
        // Exponential decay (~90% reduction per 100ms at 60Hz)
        const decay = Math.pow(0.001, dtSec);
        zombie.knockbackVx *= decay;
        zombie.knockbackVy *= decay;
        // Zero out small values
        if (Math.abs(zombie.knockbackVx) < 1) zombie.knockbackVx = 0;
        if (Math.abs(zombie.knockbackVy) < 1) zombie.knockbackVy = 0;
      }

      // Determine movement target: waypoint or direct pursuit
      const target = followWaypoints(pathComp, transform, nearestPlayer.x, nearestPlayer.y);
      const targetX = target.x;
      const targetY = target.y;

      const dx = targetX - transform.x;
      const dy = targetY - transform.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Move toward target (axis-separated for wall sliding)
      if (dist > 1) {
        const nx = dx / dist;
        const ny = dy / dist;

        // Slow down on alive barricades (40% speed reduction)
        const speedFactor = getBarricadeSpeedFactor(world, transform.x, transform.y);
        // Screamer buff: read-time multiplier while the buff timer runs
        const screamBuff = zombie.buffTimerMs !== undefined && zombie.buffTimerMs > 0
          ? (zombie.buffSpeedMultiplier ?? 1)
          : 1;
        const effectiveSpeed = zombie.speed * speedFactor * screamBuff;

        moveWithSlide(transform, zombie.size, nx, ny, effectiveSpeed * dtSec, this.tileMap);
        transform.rotation = Math.atan2(dy, dx);
      }

      // The "no body buried in solid space" invariant is restored by
      // WallGuardSystem (priority 37) — after Separation (36), the last writer of
      // zombie transforms. Doing it here was ineffective: Separation could undo the
      // rescue in the same tick, and the stun `continue` plus the no-players-alive
      // `return` above skipped exactly the bodies that needed it (#616).

      // Contact damage check: circle-circle overlap (player has priority)
      const contactDist = zombie.size + PLAYER_RADIUS;

      if (nearestDist <= contactDist && zombie.attackCooldownTimer <= 0) {
        const playerHealth = HealthStore.get(nearestPlayer.entity);
        if (playerHealth && playerHealth.current > 0) {
          applyDamage(playerHealth, zombie.damage);
          zombie.attackCooldownTimer = zombie.attackCooldownMs;
          continue; // Player damage dealt, skip barricade attack
        }
      }

      // Barricade attack: if cooldown ready and adjacent to alive barricade
      if (zombie.attackCooldownTimer <= 0) {
        this.attackNearbyBarricade(world, transform.x, transform.y, zombie);
      }
    }
  }

  /** Attack the nearest alive barricade within range. */
  private attackNearbyBarricade(
    world: World,
    zombieX: number,
    zombieY: number,
    zombie: { damage: number; size: number; attackCooldownMs: number; attackCooldownTimer: number },
  ): void {
    const attackRange = zombie.size + TILE_SIZE / 2;
    const attackRangeSq = attackRange * attackRange;

    for (const [, barricade] of world.query(BarricadeStore)) {
      if (barricade.currentHp <= 0) continue;

      const bx = barricade.tileX * TILE_SIZE + TILE_SIZE / 2;
      const by = barricade.tileY * TILE_SIZE + TILE_SIZE / 2;
      const bdx = bx - zombieX;
      const bdy = by - zombieY;
      const distSq = bdx * bdx + bdy * bdy;

      if (distSq <= attackRangeSq) {
        barricade.currentHp = Math.max(0, barricade.currentHp - zombie.damage);
        zombie.attackCooldownTimer = zombie.attackCooldownMs;
        return; // Attack one barricade per tick
      }
    }
  }
}

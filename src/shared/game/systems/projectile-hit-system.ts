import type { EventBus } from '@shared/game/events/event-bus';
import type { TileMap } from '@shared/map/tile-map';

import { isPointInWall } from '../collision/tile-collision';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import type { Projectile } from '../components/projectile';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ProjectileManager } from '../entities/projectile';
import { SpatialHashGrid } from '../spatial/spatial-hash-grid';

import { applyDamage } from './health-system';

const PROJECTILE_RADIUS = 4;
/** Knockback impulse applied to zombies on projectile hit (px/s). */
const KNOCKBACK_IMPULSE = 250;

/**
 * Detects projectile collisions against:
 * 1. Entities with Health (zombies, barricades) via SpatialHashGrid
 * 2. Wall tiles via tile-map lookup
 *
 * Supports piercing (crossbow) and explosive (rocket launcher) projectiles.
 *
 * @see STORY-3.5, STORY-6.2
 */
export class ProjectileHitSystem extends System {
  readonly priority = 30; // After projectile movement (20)
  private readonly grid = new SpatialHashGrid();

  constructor(
    private readonly projectileManager: ProjectileManager,
    private readonly tileMap?: TileMap,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, _dt: number): void {
    // Rebuild spatial grid with damageable entities
    this.grid.clear();
    for (const [entity, transform, health] of world.query(
      TransformStore,
      HealthStore,
    )) {
      if (health.current <= 0) continue;
      // Use a fixed radius for hit detection (half tile size)
      this.grid.insert(entity, transform.x, transform.y, 16);
    }

    const toDespawn: EntityId[] = [];

    for (const [projectileEntity, transform, projectile] of world.query(
      TransformStore,
      ProjectileStore,
    )) {
      let hit = false;

      // 1. Check against damageable entities via spatial grid
      const nearby = this.grid.queryRadius(
        transform.x,
        transform.y,
        PROJECTILE_RADIUS,
      );

      for (const targetEntity of nearby) {
        // Skip self-hit (owner)
        if (targetEntity === projectile.ownerId) continue;

        // Skip entities already pierced by this projectile
        if (projectile.isPiercing && projectile.piercedEntities.has(targetEntity)) continue;

        // Target filtering: hitsPlayers projectiles only hit players, normal only hit non-players
        const isPlayer = PlayerTagStore.has(targetEntity);
        if (projectile.hitsPlayers && !isPlayer) continue;
        if (!projectile.hitsPlayers && isPlayer) continue;

        const targetTransform = TransformStore.get(targetEntity);
        const targetHealth = HealthStore.get(targetEntity);
        if (!targetTransform || !targetHealth) continue;

        // Narrow-phase: circle-circle distance check
        const dx = transform.x - targetTransform.x;
        const dy = transform.y - targetTransform.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const combinedRadius = PROJECTILE_RADIUS + 16; // projectile + target

        if (dist <= combinedRadius) {
          const zombieTag = ZombieTagStore.get(targetEntity);

          // Shielded: the frontal bone-plate absorbs most ranged damage.
          // Melee bypasses it entirely — melee deals damage directly in the
          // shooting system and never spawns a projectile.
          let damage = projectile.damage;
          if (zombieTag?.frontalDamageReduction !== undefined) {
            const arcRad = ((zombieTag.frontalArcDeg ?? 120) * Math.PI) / 180;
            // Direction the shot comes FROM, compared against the zombie's facing
            const incomingFrom = Math.atan2(-projectile.vy, -projectile.vx);
            let diff = incomingFrom - targetTransform.rotation;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) <= arcRad / 2) {
              damage *= 1 - zombieTag.frontalDamageReduction;
            }
          }

          applyDamage(targetHealth, damage);
          const hitAngle = Math.atan2(projectile.vy, projectile.vx);
          this.eventBus?.emit('projectile:hit', { damage, x: targetTransform.x, y: targetTransform.y, ownerEntityId: projectile.ownerId, angle: hitAngle });

          // Apply knockback to zombies (push in projectile direction);
          // tanks resist most of it (knockbackResistance)
          if (zombieTag && !zombieTag.isBoss) {
            const projSpeed = Math.sqrt(projectile.vx * projectile.vx + projectile.vy * projectile.vy);
            if (projSpeed > 0) {
              const impulse = KNOCKBACK_IMPULSE * (1 - (zombieTag.knockbackResistance ?? 0));
              zombieTag.knockbackVx = (projectile.vx / projSpeed) * impulse;
              zombieTag.knockbackVy = (projectile.vy / projSpeed) * impulse;
            }
          }

          if (projectile.isPiercing) {
            // Pierce: mark entity as hit, continue to next target
            projectile.piercedEntities.add(targetEntity);
            hit = true;
            // Don't break — check remaining targets
          } else {
            hit = true;
            break; // No pierce — first hit only
          }
        }
      }

      // 2. Check against wall tiles (always stops on wall, even piercing)
      if (!hit && this.tileMap) {
        if (isPointInWall(transform.x, transform.y, this.tileMap)) {
          hit = true;
          // Emit ricochet event for VFX (angle = incoming projectile direction)
          const angle = Math.atan2(projectile.vy, projectile.vx);
          this.eventBus?.emit('projectile:wallHit', { x: transform.x, y: transform.y, angle });
        }
      }

      // Explosive projectiles: apply AoE damage on any hit
      if (hit && projectile.isExplosive) {
        this.explode(world, transform.x, transform.y, projectile);
      }

      // Piercing projectiles only despawn on wall hit, not entity hit
      if (hit && !projectile.isPiercing) {
        toDespawn.push(projectileEntity);
      } else if (hit && projectile.isPiercing && this.tileMap && isPointInWall(transform.x, transform.y, this.tileMap)) {
        // Piercing projectile hit a wall — despawn
        toDespawn.push(projectileEntity);
      }
    }

    // Despawn outside iteration
    for (const entity of toDespawn) {
      this.projectileManager.despawn(entity);
    }
  }

  /** Apply AoE explosion damage around impact point. */
  private explode(world: World, x: number, y: number, projectile: Projectile): void {
    const { explosionRadius, explosionDamage, ownerId } = projectile;
    if (explosionRadius <= 0 || explosionDamage <= 0) return;

    this.eventBus?.emit('grenade:exploded', { x, y, radius: explosionRadius });

    for (const [, targetTransform, health] of world.query(
      TransformStore,
      HealthStore,
    )) {
      const dx = targetTransform.x - x;
      const dy = targetTransform.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > explosionRadius) continue;

      // Linear falloff: 100% at center, 25% at edge
      const falloff = 1 - 0.75 * (dist / explosionRadius);
      const damage = Math.round(explosionDamage * falloff);
      if (damage > 0) {
        applyDamage(health, damage);
        this.eventBus?.emit('projectile:hit', { damage, x: targetTransform.x, y: targetTransform.y, ownerEntityId: ownerId, angle: 0 });
      }
    }
  }
}

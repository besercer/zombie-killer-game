import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ProjectileManager } from '../entities/projectile';

/**
 * Moves projectiles each tick and despawns them when they exceed max range.
 *
 * @see STORY-3.1
 */
export class ProjectileMovementSystem extends System {
  readonly priority = 20; // After player movement (10), before collision (30)

  constructor(private readonly projectileManager: ProjectileManager) {
    super();
  }

  update(world: World, dt: number): void {
    const dtSeconds = dt / 1000;
    const toDespawn: EntityId[] = [];

    for (const [entity, transform, projectile] of world.query(
      TransformStore,
      ProjectileStore,
    )) {
      // Move projectile
      const dx = projectile.vx * dtSeconds;
      const dy = projectile.vy * dtSeconds;
      transform.x += dx;
      transform.y += dy;

      // Track distance
      projectile.distanceTraveled += Math.sqrt(dx * dx + dy * dy);

      // Check range
      if (projectile.distanceTraveled >= projectile.maxRange) {
        toDespawn.push(entity);
      }
    }

    // Despawn outside iteration to avoid modifying stores during query
    for (const entity of toDespawn) {
      this.projectileManager.despawn(entity);
    }
  }
}

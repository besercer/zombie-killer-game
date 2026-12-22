import { ExplosiveBarrelStore } from '../components/explosive-barrel';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

import { applyDamage } from './health-system';

/**
 * Explosive Barrel System — detonates barrels when their HP reaches 0.
 *
 * - Barrels are entities with ExplosiveBarrelStore + HealthStore
 * - When HP ≤ 0 → AoE explosion (damage + VFX event)
 * - Chain reactions: barrel explosions can detonate other barrels
 * - Barrel entity is destroyed after explosion
 */
export class ExplosiveBarrelSystem extends System {
  readonly priority = 83; // After BarricadeSystem (82), before ZombieDeathSystem (85)

  constructor(private readonly eventBus?: EventBus) {
    super();
  }

  update(world: World, _dt: number): void {
    const toExplode: { entity: EntityId; x: number; y: number; radius: number; damage: number }[] = [];

    for (const [entity, barrel, health] of world.query(
      ExplosiveBarrelStore,
      HealthStore,
    )) {
      if (health.current > 0) continue;

      const transform = TransformStore.get(entity);
      if (!transform) continue;

      toExplode.push({
        entity,
        x: transform.x,
        y: transform.y,
        radius: barrel.explosionRadius,
        damage: barrel.explosionDamage,
      });
    }

    // Process explosions outside iteration (may destroy entities)
    for (const { entity, x, y, radius, damage } of toExplode) {
      // Emit VFX events
      this.eventBus?.emit('grenade:exploded', { x, y, radius });
      this.eventBus?.emit('barrel:exploded', { entityId: entity, x, y, radius });

      // Apply AoE damage to all entities with health in radius
      for (const [, targetTransform, targetHealth] of world.query(
        TransformStore,
        HealthStore,
      )) {
        const dx = targetTransform.x - x;
        const dy = targetTransform.y - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) continue;

        // Linear falloff: 100% at center, 25% at edge
        const falloff = 1 - 0.75 * (dist / radius);
        const dmg = Math.round(damage * falloff);
        if (dmg > 0) {
          applyDamage(targetHealth, dmg);
        }
      }

      // Destroy the barrel entity
      world.destroyEntity(entity);
    }
  }
}

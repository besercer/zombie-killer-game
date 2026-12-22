import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import { applyDamage } from '@shared/game/systems/health-system';

import type { ServerInputState } from './server-game-instance';

/**
 * Server-side grenade system.
 * Reads grenade throw actions from network InputState.
 *
 * @see GrenadeSystem (client)
 */
export class ServerGrenadeSystem extends System {
  readonly priority = 25;

  constructor(
    private readonly getInput: (entityId: EntityId) => ServerInputState | undefined,
    private readonly grenadeConfig: {
      maxDamage: number;
      radius: number;
      fuseTime: number;
      throwSpeed: number;
      throwRange: number;
      cooldown: number;
    },
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    this.handleThrowInput(world);
    this.updateGrenades(world, dt);
  }

  private handleThrowInput(world: World): void {
    for (const [entity, transform, inv] of world.query(
      TransformStore,
      GrenadeInventoryStore,
      PlayerTagStore,
    )) {
      const input = this.getInput(entity);
      if (!input || input.grenadeAngle === null) continue;

      if (inv.count <= 0) continue;
      if (inv.cooldownTimer > 0) continue;

      const angle = input.grenadeAngle;

      // Spawn grenade entity
      const grenade = world.createEntity();
      world.addComponent(grenade, TransformStore, {
        x: transform.x,
        y: transform.y,
        rotation: angle,
      });
      world.addComponent(grenade, GrenadeStore, {
        vx: Math.cos(angle) * this.grenadeConfig.throwSpeed,
        vy: Math.sin(angle) * this.grenadeConfig.throwSpeed,
        distanceTraveled: 0,
        maxRange: this.grenadeConfig.throwRange,
        fuseTimer: this.grenadeConfig.fuseTime * 1000,
        landed: false,
        explosionRadius: this.grenadeConfig.radius,
        maxDamage: this.grenadeConfig.maxDamage,
        ownerId: entity,
      });

      inv.count--;
      inv.cooldownTimer = this.grenadeConfig.cooldown * 1000;
    }
  }

  private updateGrenades(world: World, dt: number): void {
    const dtSeconds = dt / 1000;
    const toExplode: EntityId[] = [];

    for (const [entity, transform, grenade] of world.query(
      TransformStore,
      GrenadeStore,
    )) {
      if (!grenade.landed) {
        // Flight phase: move toward target
        const gdx = grenade.vx * dtSeconds;
        const gdy = grenade.vy * dtSeconds;
        transform.x += gdx;
        transform.y += gdy;
        grenade.distanceTraveled += Math.sqrt(gdx * gdx + gdy * gdy);

        if (grenade.distanceTraveled >= grenade.maxRange) {
          grenade.landed = true;
          grenade.vx = 0;
          grenade.vy = 0;
        }
      }

      // Fuse countdown (ticks during flight and after landing)
      grenade.fuseTimer = Math.max(0, grenade.fuseTimer - dt);
      if (grenade.fuseTimer <= 0) {
        toExplode.push(entity);
      }
    }

    // Process explosions
    for (const entity of toExplode) {
      this.explode(world, entity);
      world.destroyEntity(entity);
    }

    // Tick grenade inventory cooldowns
    for (const [, inv] of world.query(GrenadeInventoryStore)) {
      if (inv.cooldownTimer > 0) {
        inv.cooldownTimer = Math.max(0, inv.cooldownTimer - dt);
      }
    }
  }

  private explode(world: World, grenadeEntity: EntityId): void {
    const transform = TransformStore.get(grenadeEntity);
    const grenade = GrenadeStore.get(grenadeEntity);
    if (!transform || !grenade) return;

    const { x: gx, y: gy } = transform;
    const { explosionRadius, maxDamage } = grenade;

    // Fire visual callback
    this.eventBus?.emit('grenade:exploded', { x: gx, y: gy, radius: explosionRadius });

    // Apply damage to all entities with Health in radius
    for (const [, targetTransform, health] of world.query(
      TransformStore,
      HealthStore,
    )) {
      const edx = targetTransform.x - gx;
      const edy = targetTransform.y - gy;
      const dist = Math.sqrt(edx * edx + edy * edy);

      if (dist > explosionRadius) continue;

      // Linear falloff: 100% at center, 25% at edge
      const falloff = 1 - 0.75 * (dist / explosionRadius);
      const damage = Math.round(maxDamage * falloff);
      if (damage > 0) {
        applyDamage(health, damage);
      }
    }
  }
}

import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import { applyDamage } from '@shared/game/systems/health-system';

import type { InputManager } from '../../input/input-manager';
import type { Camera } from '../camera';

export interface GrenadeConfig {
  maxDamage: number;
  radius: number;
  fuseTime: number;
  throwSpeed: number;
  throwRange: number;
  cooldown: number;
}

/**
 * Handles grenade throwing, flight, fuse countdown, and explosion damage.
 *
 * Lifecycle: throw → fly → land → fuse countdown → explode → despawn
 * Damage: linear falloff from 100% at center to 25% at edge.
 *
 * @see STORY-3.4
 */
export class GrenadeSystem extends System {
  readonly priority = 25; // After shooting (15), before collision (30)
  private readonly config: GrenadeConfig;

  constructor(
    private readonly input: InputManager,
    private readonly camera: Camera,
    config: GrenadeConfig,
    private viewportWidth: number,
    private viewportHeight: number,
    private readonly eventBus?: EventBus,
  ) {
    super();
    this.config = config;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  update(world: World, dt: number): void {
    this.handleThrowInput(world);
    this.updateGrenades(world, dt);
  }

  private handleThrowInput(world: World): void {
    if (!this.input.isKeyJustDown('g')) return;

    for (const [entity, transform, inv] of world.query(
      TransformStore,
      GrenadeInventoryStore,
      PlayerTagStore,
    )) {
      if (inv.count <= 0) continue;
      if (inv.cooldownTimer > 0) continue;

      // Calculate throw angle toward mouse
      const mouseScreen = this.input.mousePosition;
      const worldMouseX =
        mouseScreen.x + this.camera.x - this.viewportWidth / 2;
      const worldMouseY =
        mouseScreen.y + this.camera.y - this.viewportHeight / 2;
      const angle = Math.atan2(
        worldMouseY - transform.y,
        worldMouseX - transform.x,
      );

      // Spawn grenade entity
      const grenade = world.createEntity();
      world.addComponent(grenade, TransformStore, {
        x: transform.x,
        y: transform.y,
        rotation: angle,
      });
      world.addComponent(grenade, GrenadeStore, {
        vx: Math.cos(angle) * this.config.throwSpeed,
        vy: Math.sin(angle) * this.config.throwSpeed,
        distanceTraveled: 0,
        maxRange: this.config.throwRange,
        fuseTimer: this.config.fuseTime * 1000,
        landed: false,
        explosionRadius: this.config.radius,
        maxDamage: this.config.maxDamage,
        ownerId: entity,
      });

      inv.count--;
      inv.cooldownTimer = this.config.cooldown * 1000;
    }
  }

  private updateGrenades(world: World, dt: number): void {
    const dtSeconds = dt / 1000;
    const toExplode: EntityId[] = [];

    for (const [entity, transform, grenade] of world.query(
      TransformStore,
      GrenadeStore,
    )) {
      // Tick cooldown on inventory (handled separately below)

      if (!grenade.landed) {
        // Flight phase: move toward target
        const dx = grenade.vx * dtSeconds;
        const dy = grenade.vy * dtSeconds;
        transform.x += dx;
        transform.y += dy;
        grenade.distanceTraveled += Math.sqrt(dx * dx + dy * dy);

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
      const dx = targetTransform.x - gx;
      const dy = targetTransform.y - gy;
      const dist = Math.sqrt(dx * dx + dy * dy);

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

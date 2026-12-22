import { DeployableStore } from '../components/deployable';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

import { applyDamage } from './health-system';

/** Max lifetime for a deployable on the ground before auto-despawn (30s). */
const MAX_ALIVE_MS = 30_000;

/**
 * Manages deployable trap entities (mine, banana peel, firecracker).
 *
 * Lifecycle: place/throw → (flight) → land → wait → trigger → effect → despawn
 *
 * Trigger types:
 * - proximity: triggers when a zombie enters the radius
 * - timer: triggers after fuse countdown reaches 0
 *
 * Effects:
 * - mine: AoE explosion damage (like grenade)
 * - banana: stuns zombies in radius (sets stunTimer)
 * - firecracker: emits distraction event (zombies retarget)
 */
export class DeployableSystem extends System {
  readonly priority = 26; // After grenades (25), before collision (30)

  constructor(private readonly eventBus?: EventBus) {
    super();
  }

  update(world: World, dt: number): void {
    const toDespawn: EntityId[] = [];

    for (const [entity, transform, deployable] of world.query(
      TransformStore,
      DeployableStore,
    )) {
      // Handle flight phase (thrown deployables like firecracker)
      if (deployable.inFlight) {
        const dtSec = dt / 1000;
        const dx = deployable.vx * dtSec;
        const dy = deployable.vy * dtSec;
        transform.x += dx;
        transform.y += dy;
        deployable.distanceTraveled += Math.sqrt(dx * dx + dy * dy);

        if (deployable.distanceTraveled >= deployable.maxRange) {
          deployable.inFlight = false;
          deployable.vx = 0;
          deployable.vy = 0;
        }
        continue; // Skip trigger checks while in flight
      }

      deployable.aliveTimer += dt;

      // Auto-despawn after max lifetime
      if (deployable.aliveTimer > MAX_ALIVE_MS) {
        toDespawn.push(entity);
        continue;
      }

      let triggered = false;

      if (deployable.trigger === 'timer') {
        // Timer trigger: count down fuse
        deployable.fuseTimer = Math.max(0, deployable.fuseTimer - dt);
        if (deployable.fuseTimer <= 0) {
          triggered = true;
        }
      } else {
        // Proximity trigger: check if any zombie is within radius
        for (const [zombieEntity, zombieTransform, zombie] of world.query(
          TransformStore,
          ZombieTagStore,
        )) {
          if (zombie.isBoss) continue;
          const zombieHealth = HealthStore.get(zombieEntity);
          if (zombieHealth && zombieHealth.current <= 0) continue;
          const zdx = zombieTransform.x - transform.x;
          const zdy = zombieTransform.y - transform.y;
          const dist = Math.sqrt(zdx * zdx + zdy * zdy);
          if (dist <= deployable.radius) {
            triggered = true;
            break;
          }
        }
      }

      if (triggered) {
        this.triggerEffect(world, transform.x, transform.y, deployable);
        toDespawn.push(entity);
      }
    }

    for (const e of toDespawn) {
      world.destroyEntity(e);
    }
  }

  private triggerEffect(
    world: World,
    x: number,
    y: number,
    deployable: { deployableType: string; radius: number; damage: number; duration: number; ownerId: number },
  ): void {
    const { deployableType, radius, damage, duration } = deployable;

    if (deployableType === 'mine') {
      // Mine: AoE explosion damage (like grenade)
      this.eventBus?.emit('grenade:exploded', { x, y, radius });

      for (const [, targetTransform, health] of world.query(
        TransformStore,
        HealthStore,
      )) {
        const dx = targetTransform.x - x;
        const dy = targetTransform.y - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) continue;

        const falloff = 1 - 0.75 * (dist / radius);
        const dmg = Math.round(damage * falloff);
        if (dmg > 0) {
          applyDamage(health, dmg);
        }
      }
    } else if (deployableType === 'banana') {
      // Banana peel: stun zombies in radius
      this.eventBus?.emit('deployable:triggered', { type: 'banana', x, y, radius });

      for (const [, zombieTransform, zombie] of world.query(
        TransformStore,
        ZombieTagStore,
      )) {
        if (zombie.isBoss) continue;
        const dx = zombieTransform.x - x;
        const dy = zombieTransform.y - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= radius) {
          // Apply stun: save original speed and freeze
          if (zombie.stunTimer <= 0) {
            zombie.originalSpeed = zombie.speed;
          }
          zombie.stunTimer = Math.max(zombie.stunTimer, duration);
          zombie.speed = 0;
        }
      }
    } else if (deployableType === 'firecracker') {
      // Firecracker: distraction — attract zombies to this position
      this.eventBus?.emit('grenade:exploded', { x, y, radius: radius * 0.3 }); // Small visual explosion
      this.eventBus?.emit('deployable:triggered', { type: 'firecracker', x, y, radius });
      this.eventBus?.emit('deployable:distract', { x, y, radius, duration });
    }
  }
}

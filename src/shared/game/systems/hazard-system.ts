import { gameConfig } from '@shared/config';

import { HazardStore } from '../components/hazard';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

import { applyDamage } from './health-system';

/**
 * Hazard System — environmental damage-over-time zones. Currently drives the
 * spore poison puddles baked into hive/lab "spores" sectors at map generation
 * (see map-generator/features.ts `placePoisonPuddles`), but the Hazard
 * component is generic enough for any future TTL-bound hazard.
 *
 * Only players take damage — deliberate. Spore puddles are a threat to the
 * player; zombies are native to the hive, so letting a puddle mow down the
 * horde would turn hive sectors into a free kill zone instead of a hazard.
 *
 * Damage ticks on a fixed cadence (gameConfig.poisonPuddle.tickIntervalMs)
 * rather than per frame — dps * tickIntervalMs / 1000 per tick, not a
 * dt-scaled trickle. A per-entity cadence timer is tracked internally (keyed
 * by entity id) — mirrors BrokenLightSparkSystem's shape.
 *
 * Runs identically on client and server. In multiplayer the client instance
 * is disabled (see setupLobby's solo-only system list, same as HealthSystem)
 * so damage stays server-authoritative — the entities themselves are still
 * created locally from the same seed-deterministic map data, so rendering
 * keeps working while the client's own copy of this system stays idle.
 */
export class HazardSystem extends System {
  readonly priority = 84; // Same tier as BrokenLightSparkSystem — both are environmental hazards

  private readonly timers = new Map<EntityId, number>();

  /** Reset internal cadence timers (call on game restart / map rebuild). */
  reset(): void {
    this.timers.clear();
  }

  update(world: World, dt: number): void {
    const { tickIntervalMs } = gameConfig.poisonPuddle;

    for (const [entity, hazard] of world.query(HazardStore)) {
      if (hazard.ttlMs !== undefined) {
        hazard.ttlMs -= dt;
        if (hazard.ttlMs <= 0) {
          world.destroyEntity(entity);
          this.timers.delete(entity);
          continue;
        }
      }

      const remaining = (this.timers.get(entity) ?? tickIntervalMs) - dt;
      if (remaining > 0) {
        this.timers.set(entity, remaining);
        continue;
      }
      this.timers.set(entity, tickIntervalMs);

      const damage = (hazard.dps * tickIntervalMs) / 1000;
      const radiusSq = hazard.radius * hazard.radius;

      for (const [, transform, health] of world.query(TransformStore, HealthStore, PlayerTagStore)) {
        const dx = transform.x - hazard.x;
        const dy = transform.y - hazard.y;
        if (dx * dx + dy * dy > radiusSq) continue;

        applyDamage(health, damage);
      }
    }
  }
}

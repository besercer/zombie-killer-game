import { gameConfig } from '@shared/config';

import { HealthStore } from '../components/health';
import { LightSourceStore } from '../components/light-source';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import type { EntityId } from '../ecs/Entity';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

import { applyDamage } from './health-system';

/**
 * Broken Light Spark System — an environmental hazard, not a player weapon.
 *
 * Lights rolled "broken" at map generation (ROOM_LIGHT_PROFILES.brokenChance,
 * see map-generator/features.ts) periodically spark: fixed damage to every
 * player/zombie caught within a small radius, on a fixed interval, only while
 * a wave is ACTIVE (paused during PREP/COMPLETE/GAME_OVER, matching the
 * ItemSpawnSystem convention for wave-scoped hazards).
 *
 * A per-light countdown is tracked internally (keyed by entity id) rather than
 * on the shared LightSource component — it is purely this system's runtime
 * bookkeeping and no other consumer (renderer, fog, visibility) needs it.
 *
 * In multiplayer this system is disabled via setupLobby's solo-only list (same
 * treatment as HealthSystem and HazardSystem). Lights exist only on the client,
 * so local damage would be overwritten by the next 20 Hz snapshot — but the HP
 * dip in between would still fire `player:damaged`, giving blood, vignette and
 * hit sound for a hazard that cannot actually hurt anyone. Making sparks
 * server-authoritative is tracked as #613.
 */
export class BrokenLightSparkSystem extends System {
  readonly priority = 84; // After LightInteractionSystem (83), before ZombieDeathSystem (85)

  private active = false;
  private readonly timers = new Map<EntityId, number>();

  constructor(private readonly eventBus: EventBus) {
    super();
    this.eventBus.on('wave:stateChanged', ({ newState }) => {
      this.active = newState === 'ACTIVE';
    });
  }

  /** Reset all internal state (call on game restart). */
  reset(): void {
    this.active = false;
    this.timers.clear();
  }

  update(world: World, dt: number): void {
    if (!this.active) return;

    const { sparkDamage, sparkRadius, sparkIntervalMs } = gameConfig.brokenLight;
    const radiusSq = sparkRadius * sparkRadius;

    for (const [entity, light] of world.query(LightSourceStore)) {
      if (!light.broken) continue;

      const remaining = (this.timers.get(entity) ?? sparkIntervalMs) - dt;
      if (remaining > 0) {
        this.timers.set(entity, remaining);
        continue;
      }
      this.timers.set(entity, sparkIntervalMs);

      for (const [targetEntity, transform, health] of world.query(TransformStore, HealthStore)) {
        if (!PlayerTagStore.has(targetEntity) && !ZombieTagStore.has(targetEntity)) continue;

        const dx = transform.x - light.worldX;
        const dy = transform.y - light.worldY;
        if (dx * dx + dy * dy > radiusSq) continue;

        applyDamage(health, sparkDamage);
      }

      this.eventBus.emit('light:sparked', {
        x: light.worldX,
        y: light.worldY,
        radius: sparkRadius,
      });
    }
  }
}

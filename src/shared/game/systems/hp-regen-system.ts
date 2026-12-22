/**
 * HpRegenSystem — regenerates HP over time for entities with CharacterClassStore passives.
 *
 * The Medic class has hpRegenPerSec (e.g. 0.2 HP/s = 1 HP every 5s).
 * Regen only applies when entity HP < max and HP > 0 (not dead).
 */

import { CharacterClassStore } from '../components/character-class';
import { HealthStore } from '../components/health';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

export class HpRegenSystem extends System {
  readonly priority = 55;
  private accumulated = 0;

  /** Update — dt in milliseconds. */
  override update(world: World, dt: number): void {
    this.accumulated += dt;
    // Process in 250ms batches to reduce overhead
    if (this.accumulated < 250) return;
    const dtSec = this.accumulated / 1000;
    this.accumulated = 0;

    for (const [entity, health] of world.query(HealthStore)) {
      if (health.current <= 0 || health.current >= health.max) continue;
      const cls = CharacterClassStore.get(entity);
      if (!cls?.passives.hpRegenPerSec) continue;
      health.current = Math.min(health.max, health.current + cls.passives.hpRegenPerSec * dtSec);
    }
  }

  reset(): void {
    this.accumulated = 0;
  }
}

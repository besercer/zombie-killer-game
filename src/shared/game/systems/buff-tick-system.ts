import { BuffsStore } from '../components/buffs';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

/**
 * Counts timed buffs down with the simulation clock.
 *
 * Using dt instead of `setTimeout` is what makes buffs deterministic: they tick
 * at the same rate as everything else, pause when the game pauses, and cannot
 * outlive a restart and fire into a fresh entity.
 */
export class BuffTickSystem extends System {
  // Before movement (priority 10) so a buff that expires this frame is already
  // gone when movement reads the multiplier.
  readonly priority = 5;

  update(world: World, dt: number): void {
    for (const [, buffs] of world.query(BuffsStore)) {
      if (buffs.speedTimerMs > 0) {
        buffs.speedTimerMs = Math.max(0, buffs.speedTimerMs - dt);
        if (buffs.speedTimerMs === 0) buffs.speedMultiplier = 1;
      }
      if (buffs.damageTimerMs > 0) {
        buffs.damageTimerMs = Math.max(0, buffs.damageTimerMs - dt);
        if (buffs.damageTimerMs === 0) buffs.damageMultiplier = 1;
      }
    }
  }
}

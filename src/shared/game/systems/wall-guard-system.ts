import type { TileMap } from '@shared/map/tile-map';

import { keepInPlayableArea } from '../collision/tile-collision';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

/**
 * Restores one invariant, once per tick, for every zombie and boss:
 * **no living body's centre sits in a solid tile.**
 *
 * A buried body is not a cosmetic problem, it ends the run. `findPath` rejects a
 * non-walkable start, so the body becomes unroutable and falls back to walking
 * straight into the wall; projectiles collide with that wall before reaching it;
 * and a wave only completes when no zombie is alive. One wedged zombie therefore
 * means a wave that never ends, on every difficulty (#616).
 *
 * Why a system of its own, at priority 37:
 *
 * - It runs **after the last writer of zombie transforms** (Separation, 36).
 *   `keepInPlayableArea` used to be called inside ZombieAI (35) and BossAI (34),
 *   i.e. before Separation had its say — so the rescue could be undone in the same
 *   tick it happened, every tick, and the snapshot always showed a buried body.
 * - It has no early exits. The in-loop calls inherited ZombieAI's: `continue` for
 *   stunned zombies and a `return` when no player is alive. Both are exactly the
 *   situations in which nobody else would fix the body.
 * - It covers bodies that no AI system placed at all — the necromancer's summon
 *   ring writes positions ±120 px away without a walkability check, and the
 *   hivemind's phase-3 minis do the same.
 *
 * Corpses (`hp <= 0`) are skipped on purpose: they are mid-despawn, so rescuing
 * one would be a visible teleport for nothing.
 */
export class WallGuardSystem extends System {
  readonly priority = 37;

  /** Total rescues since construction — read by the balance simulation. */
  private _rescueCount = 0;

  constructor(private readonly tileMap?: TileMap) {
    super();
  }

  get rescueCount(): number {
    return this._rescueCount;
  }

  reset(): void {
    this._rescueCount = 0;
  }

  update(world: World, _dt: number): void {
    const tileMap = this.tileMap;
    if (!tileMap) return;

    for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current <= 0) continue;

      const beforeX = transform.x;
      const beforeY = transform.y;
      keepInPlayableArea(transform, zombie.size, tileMap);
      if (transform.x !== beforeX || transform.y !== beforeY) this._rescueCount++;
    }
  }
}

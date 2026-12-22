import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import {
  isPointInWall,
  resolveCircleTileX,
  resolveCircleTileY,
  segmentCrossesSolid,
} from '../collision/tile-collision';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import { SpatialHashGrid } from '../spatial/spatial-hash-grid';

/**
 * Largest distance a single body may be displaced by separation in one tick.
 *
 * Each overlapping pair contributed its own push directly to the transform, so
 * in a crush the pushes summed: a body with several neighbours could travel far
 * enough to cross a 32 px wall within one tick, and no collision code can catch
 * a body that jumped over the thing it should have collided with. A quarter tile
 * is well above the ~6 px a normal overlap produces and well below a tile.
 *
 * @see #616
 */
export const MAX_PUSH_PER_TICK = TILE_SIZE / 4;

/**
 * Pushes overlapping zombies apart with a soft separation force.
 * Uses SpatialHashGrid for O(n) broad-phase neighbour queries.
 *
 * Separation is the LAST system to write zombie transforms each tick (priority
 * 36, after ZombieAI 35), which makes it the last chance to keep a body out of
 * solid space. It therefore does three things beyond pushing bodies apart:
 *
 * 1. Pushes are accumulated per body and applied once, instead of being written
 *    straight to the transform per pair. As a side effect the result no longer
 *    depends on iteration order (it used to mix a snapshot position for one body
 *    with the live position of the other), which the balance simulation relies on.
 * 2. The accumulated push is capped at {@link MAX_PUSH_PER_TICK}.
 * 3. A push that did not reach its destination through open space is reverted —
 *    either because the body ended up buried, or because it ended on the far side
 *    of a wall it was pressed against. Reverting rather than snapping keeps this
 *    local and invisible: at worst a pair stays overlapping for a tick, which is
 *    cosmetic, instead of a body being teleported. The tile resolver alone is not
 *    enough — it only inspects the tile window it computed before the push, and it
 *    pushes out to `tileRight + radius`, which for a body wider than half a tile
 *    lands past the next tile's centre (characterization test in
 *    `keep-in-playable-area.test.ts`).
 *
 * Runs before camera (50) so positions are stable for rendering.
 *
 * @see STORY-6.2, #616
 */
export class SeparationSystem extends System {
  readonly priority = 36;
  private readonly grid = new SpatialHashGrid();

  /** Separation strength: fraction of overlap resolved per tick (0–1). */
  private readonly strength: number;

  constructor(
    strength = 0.5,
    private readonly tileMap?: TileMap,
  ) {
    super();
    this.strength = strength;
  }

  update(world: World, _dt: number): void {
    // Rebuild spatial grid with alive zombies
    this.grid.clear();

    const zombies: { entity: number; x: number; y: number; radius: number }[] = [];
    /** Accumulated push per body, parallel to `zombies`. */
    const pushX: number[] = [];
    const pushY: number[] = [];
    const indexOf = new Map<number, number>();

    for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current <= 0) continue;

      this.grid.insert(entity, transform.x, transform.y, zombie.size);
      indexOf.set(entity, zombies.length);
      zombies.push({ entity, x: transform.x, y: transform.y, radius: zombie.size });
      pushX.push(0);
      pushY.push(0);
    }

    // Accumulate pairwise overlaps — no transform is written in this pass, so the
    // outcome does not depend on the order bodies happen to be visited in.
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z) continue;
      const nearby = this.grid.queryRadius(z.x, z.y, z.radius * 2);

      for (const otherId of nearby) {
        if (otherId <= z.entity) continue; // each pair once

        const otherIndex = indexOf.get(otherId);
        if (otherIndex === undefined) continue;
        const other = zombies[otherIndex];
        if (!other) continue;

        const dx = other.x - z.x;
        const dy = other.y - z.y;
        const distSq = dx * dx + dy * dy;
        const minDist = z.radius + other.radius;

        if (distSq >= minDist * minDist || distSq === 0) continue;

        const dist = Math.sqrt(distSq);
        const overlap = minDist - dist;
        const push = (overlap * this.strength) / 2;

        const nx = dx / dist;
        const ny = dy / dist;

        pushX[i] = (pushX[i] ?? 0) - nx * push;
        pushY[i] = (pushY[i] ?? 0) - ny * push;
        pushX[otherIndex] = (pushX[otherIndex] ?? 0) + nx * push;
        pushY[otherIndex] = (pushY[otherIndex] ?? 0) + ny * push;
      }
    }

    // Apply, clamp, resolve — and undo anything that ended up in solid space.
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z) continue;
      let dx = pushX[i] ?? 0;
      let dy = pushY[i] ?? 0;
      if (dx === 0 && dy === 0) continue;

      const magnitude = Math.hypot(dx, dy);
      if (magnitude > MAX_PUSH_PER_TICK) {
        const scale = MAX_PUSH_PER_TICK / magnitude;
        dx *= scale;
        dy *= scale;
      }

      const transform = TransformStore.get(z.entity);
      if (!transform) continue;

      // A body that is ALREADY buried must not be pinned there by the rule below —
      // let the resolver work and leave the rescue to WallGuardSystem.
      const startedBuried = this.tileMap
        ? isPointInWall(z.x, z.y, this.tileMap)
        : false;

      transform.x = z.x + dx;
      transform.y = z.y + dy;

      if (!this.tileMap) continue;

      resolveCircleTileX(transform, z.radius, this.tileMap);
      resolveCircleTileY(transform, z.radius, this.tileMap);

      // Give up the push unless the body actually got there through open space.
      // Two ways it does not: it ends buried (the resolver only inspects the tile
      // window it computed before the push, so a wide body can be handed to an
      // unchecked solid tile — a wave-ending state, since A* refuses a
      // non-walkable start and the wall shields it from projectiles), or it ends
      // on open ground on the FAR side of a wall it was pressed against, because
      // the resolver pushes out to `tileRight + radius`. The second case looks
      // fine at the destination and is only visible along the path.
      if (
        !startedBuried &&
        (isPointInWall(transform.x, transform.y, this.tileMap) ||
          segmentCrossesSolid(z.x, z.y, transform.x, transform.y, this.tileMap))
      ) {
        transform.x = z.x;
        transform.y = z.y;
      }
    }
  }
}

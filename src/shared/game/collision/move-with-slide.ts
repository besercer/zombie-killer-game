import type { TileMap } from '@shared/map/tile-map';

import type { Transform } from '../components/transform';

import { resolveCircleTileX, resolveCircleTileY } from './tile-collision';

/** Extra fraction of the step applied along the free axis when one axis is blocked. */
const SLIDE_FACTOR = 0.5;
/** Below this, a movement counts as blocked rather than merely slow. */
const BLOCKED_EPSILON = 0.1;

/**
 * Move a body by `distance` along the unit vector (nx, ny), axis-separated, and
 * slide along a wall when exactly one axis is blocked.
 *
 * Axis separation is what makes bodies slide instead of sticking: move X, resolve
 * X, move Y, resolve Y. The extra slide step on top handles the case where the
 * desired direction is diagonal-ish but one axis is against a wall — without it a
 * body walks into a corner and stops dead, which is how zombies used to get pinned
 * on wall corners.
 *
 * Does **not** write `transform.rotation` — callers disagree about facing
 * (`moveAway` faces away from its target), so that stays with them.
 *
 * One implementation for three former copies: `ZombieAISystem`'s movement block
 * and the boss `moveToward` / `moveAway`, the latter two of which were missing the
 * slide entirely (#609).
 */
export function moveWithSlide(
  transform: Transform,
  radius: number,
  nx: number,
  ny: number,
  distance: number,
  tileMap?: TileMap,
): void {
  const prevX = transform.x;
  const prevY = transform.y;

  transform.x += nx * distance;
  if (tileMap) resolveCircleTileX(transform, radius, tileMap);
  transform.y += ny * distance;
  if (tileMap) resolveCircleTileY(transform, radius, tileMap);

  if (!tileMap) return;

  const blockedX = Math.abs(transform.x - prevX) < BLOCKED_EPSILON && Math.abs(nx) > BLOCKED_EPSILON;
  const blockedY = Math.abs(transform.y - prevY) < BLOCKED_EPSILON && Math.abs(ny) > BLOCKED_EPSILON;

  if (blockedX && !blockedY) {
    transform.y += ny * distance * SLIDE_FACTOR;
    resolveCircleTileY(transform, radius, tileMap);
  } else if (blockedY && !blockedX) {
    transform.x += nx * distance * SLIDE_FACTOR;
    resolveCircleTileX(transform, radius, tileMap);
  }
}

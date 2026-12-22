import { TILE_SIZE } from '@shared/constants';

import type { ZombiePath } from '../components/zombie-path';

/** How close a body must get to a waypoint before it counts as reached. */
export const WAYPOINT_REACH_DIST = TILE_SIZE * 0.5;

const STUCK_THRESHOLD_PX = 1;
const STUCK_TICKS_BEFORE_RECALC = 3;

/**
 * Pick the movement target: the current A* waypoint if there is one, otherwise
 * the fallback (normally the nearest player).
 *
 * Advances `currentWaypoint` when the body has arrived, and falls through to the
 * fallback once the path is exhausted. Mutates the path component, which is what
 * makes it a *step* rather than a query.
 *
 * Extracted from `ZombieAISystem` so bosses can follow the same paths. Every
 * zombie — bosses included — already carries a `ZombiePath` and already gets
 * budgeted A* paths computed for it; before #609 the boss AI simply never read
 * them and walked in a straight line into walls instead.
 */
export function followWaypoints(
  path: ZombiePath | undefined,
  transform: { x: number; y: number },
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number } {
  if (!path || path.waypoints.length === 0 || path.currentWaypoint >= path.waypoints.length) {
    return { x: fallbackX, y: fallbackY };
  }

  const wp = path.waypoints[path.currentWaypoint];
  if (!wp) return { x: fallbackX, y: fallbackY };

  const wpWorldX = wp.x * TILE_SIZE + TILE_SIZE / 2;
  const wpWorldY = wp.y * TILE_SIZE + TILE_SIZE / 2;

  const wpDx = wpWorldX - transform.x;
  const wpDy = wpWorldY - transform.y;
  if (Math.sqrt(wpDx * wpDx + wpDy * wpDy) >= WAYPOINT_REACH_DIST) {
    return { x: wpWorldX, y: wpWorldY };
  }

  // Reached it — advance, and aim at the next one if the path continues.
  path.currentWaypoint++;
  const nextWp = path.waypoints[path.currentWaypoint];
  if (path.currentWaypoint < path.waypoints.length && nextWp) {
    return { x: nextWp.x * TILE_SIZE + TILE_SIZE / 2, y: nextWp.y * TILE_SIZE + TILE_SIZE / 2 };
  }
  return { x: fallbackX, y: fallbackY };
}

/**
 * Flag a path for recalculation when the body has barely moved for a few ticks.
 *
 * Bosses need this too: without it a wedged boss waits out the full 400 ms
 * recalc interval before trying a new route (#609).
 */
export function tickStuckDetection(
  path: ZombiePath | undefined,
  transform: { x: number; y: number },
): void {
  if (!path) return;

  const movedDx = transform.x - path.prevX;
  const movedDy = transform.y - path.prevY;
  const movedDist = Math.sqrt(movedDx * movedDx + movedDy * movedDy);

  if (movedDist < STUCK_THRESHOLD_PX) {
    path.stuckTicks++;
  } else {
    path.stuckTicks = 0;
  }

  if (path.stuckTicks >= STUCK_TICKS_BEFORE_RECALC) {
    path.needsPath = true;
    path.stuckTicks = 0;
  }

  path.prevX = transform.x;
  path.prevY = transform.y;
}

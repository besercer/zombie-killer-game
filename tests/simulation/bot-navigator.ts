import { TILE_SIZE } from '@shared/constants';
import { findPath } from '@shared/game/pathfinding/astar';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';

/**
 * Routes the bot around geometry (#602).
 *
 * Without this the bot walks straight lines: it sticks to walls, never reaches
 * zombies behind cover, and every wave ends in the watchdog instead of a result.
 * Wave duration and boss-fight duration are then unusable as balance evidence.
 *
 * It reuses the same A* the zombies already use, so "the bot can get there"
 * matches "a zombie can get there" — the measurement instrument and the thing
 * being measured share one notion of reachability.
 *
 * Deterministic: no randomness, no wall-clock. The cached route evolves purely
 * from the tick sequence, so two identical runs still produce identical input.
 */

/** Treat a waypoint as reached inside this radius (world units). */
const WAYPOINT_REACHED = TILE_SIZE * 0.5;
/** Recompute when the goal drifted at least this many tiles from the routed one. */
const GOAL_DRIFT_TILES = 2;
/** Force a recompute at least this often, so a stale route cannot strand the bot. */
const REPATH_INTERVAL_TICKS = 30;
/** A* budget. The whole grid is ~2.4k tiles, so this never truncates in practice. */
const MAX_NODES = 8000;
/** How far ahead to string-pull; keeps the walk from zig-zagging tile by tile. */
const SMOOTH_LOOKAHEAD = 12;
/** Bounded spiral used when a goal lands inside a wall. */
const MAX_SNAP_RADIUS = 6;
/**
 * Above this the bot is wedged on something A* cannot see (a corner it grazes,
 * a dynamic blocker). Straight-line shortcuts are then suppressed and the route
 * is followed tile by tile.
 */
const STUCK_STRICT_MS = 300;
/**
 * How far off the tile lane the bot may drift before it has to correct.
 *
 * The player's collision radius is exactly half a tile (`player.size` 16,
 * `TILE_SIZE` 32), so it fills its lane completely: any offset makes the circle
 * clip the neighbouring row, the axis-separated resolver rejects the move, and
 * the bot presses into the wall forever. A* cannot see this — it routes a point.
 */
const LANE_TOLERANCE = 3;
/**
 * Drift that still counts as "on the lane" once wedged.
 *
 * Has to be essentially zero. The body's AABB is exactly one tile, so being a
 * *ninth of a pixel* off centre already makes it overlap the neighbouring row —
 * enough for a wall there to reject the move for good. An observed freeze sat at
 * y=367.91 against a lane centre of 368 and never moved again.
 */
const LANE_EPSILON = 1e-3;

export interface SteerDirection {
  dx: number;
  dy: number;
}

/**
 * Walk every tile the segment crosses (Amanatides–Woo) and report whether all of
 * them are walkable. Exact rather than sampled — a sampled ray misses thin walls
 * and sends the bot straight into them.
 */
function hasLineOfSight(grid: NavGrid, x0: number, y0: number, x1: number, y1: number): boolean {
  let tx = Math.floor(x0 / TILE_SIZE);
  let ty = Math.floor(y0 / TILE_SIZE);
  const goalTx = Math.floor(x1 / TILE_SIZE);
  const goalTy = Math.floor(y1 / TILE_SIZE);

  if (!grid.isWalkable(tx, ty)) return false;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;

  // Ray parameter t runs 0..1 across the segment.
  const tDeltaX = dx === 0 ? Infinity : Math.abs(TILE_SIZE / dx);
  const tDeltaY = dy === 0 ? Infinity : Math.abs(TILE_SIZE / dy);
  let tMaxX = dx === 0 ? Infinity : ((tx + (stepX > 0 ? 1 : 0)) * TILE_SIZE - x0) / dx;
  let tMaxY = dy === 0 ? Infinity : ((ty + (stepY > 0 ? 1 : 0)) * TILE_SIZE - y0) / dy;

  const maxSteps = grid.width + grid.height + 2;
  for (let i = 0; i < maxSteps; i++) {
    if (tx === goalTx && ty === goalTy) return true;
    if (tMaxX < tMaxY) {
      tx += stepX;
      tMaxX += tDeltaX;
    } else {
      ty += stepY;
      tMaxY += tDeltaY;
    }
    if (!grid.isWalkable(tx, ty)) return false;
  }
  return false;
}

/**
 * Nearest walkable tile to (tileX, tileY), searched in a bounded, deterministic
 * ring order. Retreat goals in particular routinely land inside a wall.
 */
function snapToWalkable(grid: NavGrid, tileX: number, tileY: number): { x: number; y: number } | null {
  if (grid.isWalkable(tileX, tileY)) return { x: tileX, y: tileY };

  for (let r = 1; r <= MAX_SNAP_RADIUS; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // Ring only — the interior was covered by a smaller radius.
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tileX + dx;
        const y = tileY + dy;
        if (grid.isWalkable(x, y)) return { x, y };
      }
    }
  }
  return null;
}

function normalise(dx: number, dy: number): SteerDirection | null {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return { dx: dx / len, dy: dy / len };
}

/**
 * Line of sight for a body with width: the centre ray plus one ray down each
 * flank. A single centre ray reports "clear" for gaps the circle cannot fit
 * through, which is how a point-sized A* strands a tile-sized player.
 */
function hasClearance(
  grid: NavGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
): boolean {
  if (!hasLineOfSight(grid, x0, y0, x1, y1)) return false;

  const dir = normalise(x1 - x0, y1 - y0);
  if (!dir) return true;
  // Perpendicular, pulled a hair inside the radius so a body that exactly fills
  // its lane still counts as fitting.
  const off = Math.max(0, radius - 1);
  const px = -dir.dy * off;
  const py = dir.dx * off;

  return (
    hasLineOfSight(grid, x0 + px, y0 + py, x1 + px, y1 + py) &&
    hasLineOfSight(grid, x0 - px, y0 - py, x1 - px, y1 - py)
  );
}

/**
 * True when the lane leading to this waypoint has a wall shoulder, so drifting
 * off it clips that wall. Checked against the grid rather than assumed, so the
 * bot only pays the zig-zag cost of staying centred where it actually matters.
 */
function laneIsTight(grid: NavGrid, tx: number, ty: number, horizontalStep: boolean): boolean {
  const ttx = Math.floor(tx / TILE_SIZE);
  const tty = Math.floor(ty / TILE_SIZE);
  return horizontalStep
    ? !grid.isWalkable(ttx, tty - 1) || !grid.isWalkable(ttx, tty + 1)
    : !grid.isWalkable(ttx - 1, tty) || !grid.isWalkable(ttx + 1, tty);
}

/**
 * Which shoulder of the next step is walled off: +1 for the far side
 * (below / right), -1 for the near side (above / left), 0 for neither.
 */
function blockedShoulder(
  grid: NavGrid,
  x: number,
  y: number,
  stepX: number,
  stepY: number,
  horizontalStep: boolean,
): number {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);

  if (horizontalStep) {
    const column = tx + (stepX === 0 ? 1 : stepX);
    if (!grid.isWalkable(column, ty + 1)) return 1;
    if (!grid.isWalkable(column, ty - 1)) return -1;
    return 0;
  }

  const row = ty + (stepY === 0 ? 1 : stepY);
  if (!grid.isWalkable(tx + 1, row)) return 1;
  if (!grid.isWalkable(tx - 1, row)) return -1;
  return 0;
}

/**
 * Direction to a waypoint that keeps the body on the tile lane.
 *
 * Two failure modes to dodge, both caused by the body being exactly one tile
 * wide (`player.size` 16 vs `TILE_SIZE` 32, collided as an AABB):
 *
 * 1. The 8-way keyboard quantisation drops a small perpendicular component, so
 *    the bot advances while still clipping the shoulder wall. Forcing a diagonal
 *    keeps the correction alive.
 * 2. Worse: the movement system only un-clips an axis it is *moving* on
 *    (`if (vel.vy !== 0)`). A pure cardinal press lets the other axis settle to
 *    exactly zero, so a 1px overlap into the neighbouring row is never resolved
 *    and the bot is pinned against the wall permanently. Once wedged, a pure
 *    perpendicular press is the only thing that gets the resolver to run again.
 */
function laneAlignedDirection(
  grid: NavGrid,
  x: number,
  y: number,
  tx: number,
  ty: number,
  wedged: boolean,
): SteerDirection | null {
  const dx = tx - x;
  const dy = ty - y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const horizontalStep = adx > ady;
  const perp = horizontalStep ? dy : dx;
  const aperp = Math.abs(perp);

  // Wedged: recentre with a pure perpendicular press so the resolver runs on
  // that axis and pops the body out of the row it is clipping. It must be a
  // *pure* press — a diagonal gets quantised straight back to the blocked
  // cardinal, which is how the body got stuck in the first place.
  if (wedged) {
    if (aperp > LANE_EPSILON) {
      return horizontalStep
        ? { dx: 0, dy: Math.sign(perp) }
        : { dx: Math.sign(perp), dy: 0 };
    }

    // Centred and *still* stuck. The body exactly fills its lane, so a
    // floating-point hair past the boundary is enough for its bounding box to
    // touch the next row, and a wall there rejects every step — with an offset
    // far too small for the correction above to notice. Slide away from
    // whichever shoulder is actually blocked instead of guessing an epsilon.
    const shoulder = blockedShoulder(grid, x, y, Math.sign(dx), Math.sign(dy), horizontalStep);
    if (shoulder !== 0) {
      return horizontalStep ? { dx: 0, dy: -shoulder } : { dx: -shoulder, dy: 0 };
    }
  }

  const tolerance = laneIsTight(grid, tx, ty, horizontalStep) ? 0.5 : LANE_TOLERANCE;
  if (aperp > tolerance) return normalise(Math.sign(dx), Math.sign(dy));
  return normalise(dx, dy);
}

export class BotNavigator {
  private path: { x: number; y: number }[] = [];
  private routedGoalTileX = -1;
  private routedGoalTileY = -1;
  private ticksSinceRepath = 0;

  /**
   * @param grid - the same nav grid the zombies path on
   * @param agentRadius - collision radius of the body being steered
   */
  constructor(
    private readonly grid: NavGrid,
    private readonly agentRadius = TILE_SIZE / 2,
  ) {}

  /** Drop the cached route — call when the map underneath changed. */
  reset(): void {
    this.path = [];
    this.routedGoalTileX = -1;
    this.routedGoalTileY = -1;
    this.ticksSinceRepath = 0;
  }

  /**
   * Unit vector from (x, y) toward (goalX, goalY), routed around walls.
   * Straight line when the way is clear, A* otherwise, and strict tile-following
   * while the bot is wedged. Returns null when there is nowhere to go.
   */
  steer(x: number, y: number, goalX: number, goalY: number, stuckMs: number): SteerDirection | null {
    this.ticksSinceRepath++;
    const wedged = stuckMs > STUCK_STRICT_MS;

    // Clear shot with room for the body: walk it. Cheap, and it keeps the kiting
    // feel of open rooms.
    if (!wedged && hasClearance(this.grid, x, y, goalX, goalY, this.agentRadius)) {
      this.path = [];
      return normalise(goalX - x, goalY - y);
    }

    const goalTile = snapToWalkable(
      this.grid,
      Math.floor(goalX / TILE_SIZE),
      Math.floor(goalY / TILE_SIZE),
    );
    if (!goalTile) return normalise(goalX - x, goalY - y);

    const drift = Math.max(
      Math.abs(goalTile.x - this.routedGoalTileX),
      Math.abs(goalTile.y - this.routedGoalTileY),
    );
    const needsRepath =
      this.path.length === 0 ||
      drift >= GOAL_DRIFT_TILES ||
      this.ticksSinceRepath >= REPATH_INTERVAL_TICKS ||
      (wedged && this.ticksSinceRepath >= 6);

    if (needsRepath) {
      const start = snapToWalkable(this.grid, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
      if (!start) return normalise(goalX - x, goalY - y);

      const result = findPath(this.grid, start.x, start.y, goalTile.x, goalTile.y, MAX_NODES);
      this.ticksSinceRepath = 0;
      this.routedGoalTileX = goalTile.x;
      this.routedGoalTileY = goalTile.y;
      // No route at all (goal walled off): head that way anyway rather than freeze.
      this.path = result.found ? result.path.slice(1) : [];
      if (this.path.length === 0) return normalise(goalX - x, goalY - y);
    }

    // Drop waypoints already reached.
    while (this.path.length > 0) {
      const head = this.path[0];
      if (!head) break;
      const w = { x: head.x * TILE_SIZE + TILE_SIZE / 2, y: head.y * TILE_SIZE + TILE_SIZE / 2 };
      if (Math.hypot(w.x - x, w.y - y) > WAYPOINT_REACHED) break;
      this.path.shift();
    }
    if (this.path.length === 0) return normalise(goalX - x, goalY - y);

    // String-pulling: aim at the furthest waypoint still in plain sight. While
    // wedged, follow the route tile by tile instead — the shortcut is exactly
    // what grazes the corner the bot is stuck on.
    let targetIndex = 0;
    if (!wedged) {
      const limit = Math.min(this.path.length, SMOOTH_LOOKAHEAD);
      for (let i = limit - 1; i > 0; i--) {
        const cand = this.path[i];
        if (!cand) continue;
        const wx = cand.x * TILE_SIZE + TILE_SIZE / 2;
        const wy = cand.y * TILE_SIZE + TILE_SIZE / 2;
        if (hasClearance(this.grid, x, y, wx, wy, this.agentRadius)) {
          targetIndex = i;
          break;
        }
      }
    }

    const target = this.path[targetIndex];
    if (!target) return normalise(goalX - x, goalY - y);
    const tx = target.x * TILE_SIZE + TILE_SIZE / 2;
    const ty = target.y * TILE_SIZE + TILE_SIZE / 2;
    return laneAlignedDirection(this.grid, x, y, tx, ty, wedged);
  }
}

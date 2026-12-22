import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import type { Transform } from '../components/transform';

/**
 * Tile-based collision resolution for circle entities.
 *
 * Uses O(1) tile lookups (checking only overlapping tiles) instead of
 * iterating all obstacle entities. For a typical entity, this checks
 * at most 4 tiles per axis resolution.
 *
 * @see STORY-6.2
 */

/**
 * Resolve X-axis collision of a circle against wall tiles.
 * Call AFTER moving the entity on X, BEFORE moving on Y.
 */
export function resolveCircleTileX(
  transform: Transform,
  radius: number,
  tileMap: TileMap,
): void {
  const minTX = Math.floor((transform.x - radius) / TILE_SIZE);
  const maxTX = Math.floor((transform.x + radius) / TILE_SIZE);
  const minTY = Math.floor((transform.y - radius) / TILE_SIZE);
  const maxTY = Math.floor((transform.y + radius) / TILE_SIZE);

  for (let ty = minTY; ty <= maxTY; ty++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      if (!tileMap.isSolid(tx, ty)) continue;

      const tileLeft = tx * TILE_SIZE;
      const tileRight = (tx + 1) * TILE_SIZE;
      const tileTop = ty * TILE_SIZE;
      const tileBottom = (ty + 1) * TILE_SIZE;

      // AABB overlap check (circle approximated as AABB)
      if (
        transform.x + radius > tileLeft &&
        transform.x - radius < tileRight &&
        transform.y + radius > tileTop &&
        transform.y - radius < tileBottom
      ) {
        // Push out on X (minimum penetration direction)
        const overlapLeft = transform.x + radius - tileLeft;
        const overlapRight = tileRight - (transform.x - radius);

        if (overlapLeft < overlapRight) {
          transform.x -= overlapLeft;
        } else {
          transform.x += overlapRight;
        }
      }
    }
  }
}

/**
 * Resolve Y-axis collision of a circle against wall tiles.
 * Call AFTER moving the entity on Y.
 */
export function resolveCircleTileY(
  transform: Transform,
  radius: number,
  tileMap: TileMap,
): void {
  const minTX = Math.floor((transform.x - radius) / TILE_SIZE);
  const maxTX = Math.floor((transform.x + radius) / TILE_SIZE);
  const minTY = Math.floor((transform.y - radius) / TILE_SIZE);
  const maxTY = Math.floor((transform.y + radius) / TILE_SIZE);

  for (let ty = minTY; ty <= maxTY; ty++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      if (!tileMap.isSolid(tx, ty)) continue;

      const tileLeft = tx * TILE_SIZE;
      const tileRight = (tx + 1) * TILE_SIZE;
      const tileTop = ty * TILE_SIZE;
      const tileBottom = (ty + 1) * TILE_SIZE;

      if (
        transform.x + radius > tileLeft &&
        transform.x - radius < tileRight &&
        transform.y + radius > tileTop &&
        transform.y - radius < tileBottom
      ) {
        // Push out on Y (minimum penetration direction)
        const overlapTop = transform.y + radius - tileTop;
        const overlapBottom = tileBottom - (transform.y - radius);

        if (overlapTop < overlapBottom) {
          transform.y -= overlapTop;
        } else {
          transform.y += overlapBottom;
        }
      }
    }
  }
}

/** Check if a point is inside a wall tile. */
export function isPointInWall(
  x: number,
  y: number,
  tileMap: TileMap,
): boolean {
  const tileX = Math.floor(x / TILE_SIZE);
  const tileY = Math.floor(y / TILE_SIZE);
  return tileMap.isSolid(tileX, tileY);
}

/**
 * Does the straight line from (x0,y0) to (x1,y1) pass through solid space?
 *
 * Needed because "the destination is open ground" is not enough to call a move
 * legal. `resolveCircleTileX/Y` push a body out on the minimum-penetration side,
 * and for a body wider than half a tile the landing point is `radius` px beyond
 * the tile edge — so a body pressed against a ONE-tile wall gets ejected to the
 * far side of it. Destination and origin are both walkable; only the line between
 * them reveals that a wall was crossed.
 *
 * Sampled every quarter tile, which cannot skip a 32 px tile, plus the endpoint.
 *
 * @see #616
 */
export function segmentCrossesSolid(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tileMap: TileMap,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return false;

  const step = TILE_SIZE / 4;
  const steps = Math.ceil(distance / step);
  for (let i = 1; i <= steps; i++) {
    const t = Math.min(1, (i * step) / distance);
    if (isPointInWall(x0 + dx * t, y0 + dy * t, tileMap)) return true;
  }
  return false;
}

/** How far the rescue search looks for open ground, in tiles. */
const MAX_RESCUE_TILE_RADIUS = 10;

/**
 * Nearest walkable position to (x, y), searched outward ring by ring.
 * Returns the input unchanged when it is already walkable, or when nothing open
 * is found within the search radius.
 */
export function nearestWalkablePosition(
  x: number,
  y: number,
  tileMap: TileMap,
  maxTileRadius = MAX_RESCUE_TILE_RADIUS,
): { x: number; y: number } {
  const tileX = Math.floor(x / TILE_SIZE);
  const tileY = Math.floor(y / TILE_SIZE);

  if (tileMap.isWalkable(tileX, tileY)) return { x, y };

  for (let radius = 1; radius <= maxTileRadius; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        // Perimeter only — the interior was covered by a smaller radius.
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const nx = tileX + dx;
        const ny = tileY + dy;
        if (tileMap.isWalkable(nx, ny)) {
          return {
            x: nx * TILE_SIZE + TILE_SIZE / 2,
            y: ny * TILE_SIZE + TILE_SIZE / 2,
          };
        }
      }
    }
  }

  return { x, y };
}

/**
 * Keep a body inside the playable area and out of solid space.
 *
 * `resolveCircleTileX/Y` above assume a *shallow* overlap against isolated
 * walls. A body that ends up fully inside solid space breaks that assumption:
 * every overlapped tile pushes it, so each call nudges it a little further out,
 * every tick, in the same direction — it accelerates away and never returns.
 *
 * A boss reaches that state easily because it is wider than a tile (`size` 40+
 * vs `TILE_SIZE` 32), so charging into thick geometry can bury it. The wave then
 * can never complete: the last enemy is millions of pixels off-map and
 * unreachable. Clamping alone is not enough — a body clamped to the border can
 * still sit inside the border wall — so snap it back onto open ground too.
 *
 * **Call site:** `WallGuardSystem` (priority 37) owns this for every zombie and
 * boss, once per tick, after the last transform writer. It used to be called from
 * inside the ZombieAI and BossAI loops, which was ineffective — Separation (36)
 * runs later and could undo the rescue in the same tick, and both loops skipped
 * exactly the bodies that needed it (stunned zombies, and everything when no
 * player is alive). Do not re-add per-system calls; extend the guard instead (#616).
 */
export function keepInPlayableArea(
  transform: { x: number; y: number },
  radius: number,
  tileMap: TileMap,
): void {
  transform.x = Math.max(radius, Math.min(tileMap.pixelWidth - radius, transform.x));
  transform.y = Math.max(radius, Math.min(tileMap.pixelHeight - radius, transform.y));

  const tileX = Math.floor(transform.x / TILE_SIZE);
  const tileY = Math.floor(transform.y / TILE_SIZE);
  if (tileMap.isWalkable(tileX, tileY)) return;

  const rescued = nearestWalkablePosition(transform.x, transform.y, tileMap);
  transform.x = rescued.x;
  transform.y = rescued.y;
}

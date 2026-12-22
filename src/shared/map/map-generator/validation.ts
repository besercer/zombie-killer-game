import { carveCorridor } from './corridors';
import { isWall } from './grid';
import type { TileGrid } from './types';
import { MAP_HEIGHT, MAP_WIDTH } from './types';

/** Find the nearest floor tile to (tx, ty) using spiral search. */
export function findNearestFloor(tiles: TileGrid, tx: number, ty: number): { x: number; y: number } {
  if (!isWall(tiles, tx, ty)) return { x: tx, y: ty };

  for (let radius = 1; radius < Math.max(MAP_WIDTH, MAP_HEIGHT); radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (!isWall(tiles, nx, ny)) return { x: nx, y: ny };
      }
    }
  }
  // Should never happen with a valid BSP map
  return { x: tx, y: ty };
}

/** Check whether all spawn points are reachable from player spawn via flood fill. */
export function validateReachability(
  tiles: TileGrid,
  playerSpawn: { x: number; y: number },
  spawnPoints: { x: number; y: number }[],
): boolean {
  const reachable = floodFill(tiles, playerSpawn.x, playerSpawn.y);

  for (const sp of spawnPoints) {
    if (!reachable.has(`${String(sp.x)},${String(sp.y)}`)) {
      return false;
    }
  }
  return true;
}

/** BFS flood fill from (startX, startY), returning all reachable floor tile keys. */
export function floodFill(tiles: TileGrid, startX: number, startY: number): Set<string> {
  const visited = new Set<string>();
  const queue: [number, number][] = [[startX, startY]];

  while (queue.length > 0) {
    const entry = queue.shift();
    if (!entry) break;
    const [x, y] = entry;
    const key = `${String(x)},${String(y)}`;
    if (visited.has(key)) continue;
    if (isWall(tiles, x, y)) continue;
    visited.add(key);

    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  return visited;
}

/** Iteratively carve wide corridors to unreachable spawn points (up to 3 attempts). */
export function fixReachability(
  tiles: TileGrid,
  playerSpawn: { x: number; y: number },
  spawnPoints: { x: number; y: number }[],
): void {
  for (let attempt = 0; attempt < 3; attempt++) {
    const reachable = floodFill(tiles, playerSpawn.x, playerSpawn.y);
    let allReachable = true;

    for (const sp of spawnPoints) {
      if (reachable.has(`${String(sp.x)},${String(sp.y)}`)) continue;
      allReachable = false;
      carveCorridor(tiles, sp.x, sp.y, playerSpawn.x, playerSpawn.y);
    }

    if (allReachable) break;
  }
}

/** Find the nearest reachable tile to (tx, ty) using spiral search against a reachable set. */
export function findNearestReachable(
  tx: number,
  ty: number,
  reachable: Set<string>,
): { x: number; y: number } {
  const key = `${String(tx)},${String(ty)}`;
  if (reachable.has(key)) return { x: tx, y: ty };

  for (let radius = 1; radius < Math.max(MAP_WIDTH, MAP_HEIGHT); radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const k = `${String(tx + dx)},${String(ty + dy)}`;
        if (reachable.has(k)) return { x: tx + dx, y: ty + dy };
      }
    }
  }
  // Fallback: return original position
  return { x: tx, y: ty };
}

/** Convert numeric tile grid to terrain strings ('.' = floor, 'W' = wall). */
export function tilesToTerrain(tiles: TileGrid, doors?: { x: number; y: number }[]): string[] {
  const doorSet = new Set(doors?.map((d) => `${String(d.x)},${String(d.y)}`));
  return tiles.map((row, y) =>
    row.map((t, x) => {
      if (doorSet.size > 0 && doorSet.has(`${String(x)},${String(y)}`)) return 'D';
      return t === 1 ? 'W' : '.';
    }).join(''),
  );
}

import { setFloor } from './grid';
import { getRoom } from './rooms';
import type { BspNode, Mulberry32, TileGrid } from './types';
import { MAP_HEIGHT, MAP_WIDTH } from './types';

/** Recursively connect rooms in BSP tree with L-shaped corridors. */
export function connectRooms(node: BspNode, tiles: TileGrid, rng: Mulberry32): void {
  if (!node.left || !node.right) return;

  connectRooms(node.left, tiles, rng);
  connectRooms(node.right, tiles, rng);

  const leftRoom = getRoom(node.left);
  const rightRoom = getRoom(node.right);
  if (!leftRoom || !rightRoom) return;

  // Connect centers with L-shaped corridor
  const cx1 = Math.floor(leftRoom.x + leftRoom.w / 2);
  const cy1 = Math.floor(leftRoom.y + leftRoom.h / 2);
  const cx2 = Math.floor(rightRoom.x + rightRoom.w / 2);
  const cy2 = Math.floor(rightRoom.y + rightRoom.h / 2);

  if (rng.chance(0.5)) {
    carveCorridor(tiles, cx1, cy1, cx2, cy1); // Horizontal first
    carveCorridor(tiles, cx2, cy1, cx2, cy2); // Then vertical
  } else {
    carveCorridor(tiles, cx1, cy1, cx1, cy2); // Vertical first
    carveCorridor(tiles, cx1, cy2, cx2, cy2); // Then horizontal
  }
}

/**
 * Carve a 3-tile-wide corridor from (x1,y1) to (x2,y2).
 * Uses L-shaped routing (horizontal first, then vertical) to avoid
 * diagonal-only passages that cause zombie sticking (#306).
 */
export function carveCorridor(tiles: TileGrid, x1: number, y1: number, x2: number, y2: number): void {
  // Horizontal leg
  let x = x1;
  const xDir = x2 > x1 ? 1 : -1;
  while (x !== x2) {
    carveWide(tiles, x, y1);
    x += xDir;
  }
  // Vertical leg (starts at x2, y1)
  let y = y1;
  const yDir = y2 > y1 ? 1 : -1;
  while (y !== y2) {
    carveWide(tiles, x2, y);
    y += yDir;
  }
  carveWide(tiles, x2, y2);
}

/** Carve a 4x4 area around (cx, cy) to ensure corridors are wide enough. */
function carveWide(tiles: TileGrid, cx: number, cy: number): void {
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 2; dx++) {
      setFloor(tiles, cx + dx, cy + dy);
    }
  }
}

/** Ensure all border tiles are walls. */
export function addBorderWalls(tiles: TileGrid): void {
  const topRow = tiles[0];
  const bottomRow = tiles[MAP_HEIGHT - 1];
  for (let x = 0; x < MAP_WIDTH; x++) {
    if (topRow) topRow[x] = 1;
    if (bottomRow) bottomRow[x] = 1;
  }
  for (let y = 0; y < MAP_HEIGHT; y++) {
    const row = tiles[y];
    if (row) {
      row[0] = 1;
      row[MAP_WIDTH - 1] = 1;
    }
  }
}

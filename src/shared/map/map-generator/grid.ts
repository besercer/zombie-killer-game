import type { TileGrid } from './types';
import { MAP_HEIGHT, MAP_WIDTH } from './types';

/** Create a MAP_WIDTH x MAP_HEIGHT grid filled with walls (1). */
export function createEmptyGrid(): TileGrid {
  const grid: TileGrid = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    grid.push(new Array<number>(MAP_WIDTH).fill(1));
  }
  return grid;
}

/** Check whether a tile is a wall or out of bounds. */
export function isWall(tiles: TileGrid, x: number, y: number): boolean {
  if (x < 0 || x >= MAP_WIDTH || y < 0 || y >= MAP_HEIGHT) return true;
  return (tiles[y]?.[x] ?? 1) === 1;
}

/** Set a tile to floor, respecting border walls. */
export function setFloor(tiles: TileGrid, x: number, y: number): void {
  if (x > 0 && x < MAP_WIDTH - 1 && y > 0 && y < MAP_HEIGHT - 1) {
    const row = tiles[y];
    if (row) row[x] = 0;
  }
}

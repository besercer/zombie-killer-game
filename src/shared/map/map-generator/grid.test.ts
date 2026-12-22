import { describe, expect, it } from 'vitest';

import { createEmptyGrid, isWall, setFloor } from './grid';
import { MAP_HEIGHT, MAP_WIDTH } from './types';

describe('createEmptyGrid', () => {
  it('creates a grid of MAP_HEIGHT rows', () => {
    const grid = createEmptyGrid();
    expect(grid).toHaveLength(MAP_HEIGHT);
  });

  it('each row has MAP_WIDTH columns', () => {
    const grid = createEmptyGrid();
    for (const row of grid) {
      expect(row).toHaveLength(MAP_WIDTH);
    }
  });

  it('all tiles are walls (1)', () => {
    const grid = createEmptyGrid();
    for (const row of grid) {
      for (const tile of row) {
        expect(tile).toBe(1);
      }
    }
  });
});

describe('isWall', () => {
  it('returns true for wall tiles', () => {
    const grid = createEmptyGrid();
    expect(isWall(grid, 0, 0)).toBe(true);
  });

  it('returns false for floor tiles', () => {
    const grid = createEmptyGrid();
    const row = grid[5];
    if (row) {
      row[5] = 0;
    }
    expect(isWall(grid, 5, 5)).toBe(false);
  });

  it('returns true for out-of-bounds coordinates (negative)', () => {
    const grid = createEmptyGrid();
    expect(isWall(grid, -1, 0)).toBe(true);
    expect(isWall(grid, 0, -1)).toBe(true);
  });

  it('returns true for out-of-bounds coordinates (too large)', () => {
    const grid = createEmptyGrid();
    expect(isWall(grid, MAP_WIDTH, 0)).toBe(true);
    expect(isWall(grid, 0, MAP_HEIGHT)).toBe(true);
  });
});

describe('setFloor', () => {
  it('sets an interior tile to floor', () => {
    const grid = createEmptyGrid();
    setFloor(grid, 5, 5);
    expect(grid[5]?.[5]).toBe(0);
  });

  it('does not modify border tiles (preserves border walls)', () => {
    const grid = createEmptyGrid();
    setFloor(grid, 0, 5); // left edge
    expect(grid[5]?.[0]).toBe(1);

    setFloor(grid, MAP_WIDTH - 1, 5); // right edge
    expect(grid[5]?.[MAP_WIDTH - 1]).toBe(1);

    setFloor(grid, 5, 0); // top edge
    expect(grid[0]?.[5]).toBe(1);

    setFloor(grid, 5, MAP_HEIGHT - 1); // bottom edge
    expect(grid[MAP_HEIGHT - 1]?.[5]).toBe(1);
  });

  it('allows setting tiles adjacent to border', () => {
    const grid = createEmptyGrid();
    setFloor(grid, 1, 1);
    expect(grid[1]?.[1]).toBe(0);
  });
});

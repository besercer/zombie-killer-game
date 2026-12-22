import { describe, expect, it } from 'vitest';

import { addBorderWalls, carveCorridor } from './corridors';
import { createEmptyGrid, isWall } from './grid';
import { MAP_HEIGHT, MAP_WIDTH } from './types';
import { validateReachability } from './validation';

describe('carveCorridor', () => {
  it('carves floor tiles along a horizontal path', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 5, 10, 15, 10);

    // Center line should be floor
    for (let x = 5; x <= 15; x++) {
      expect(isWall(grid, x, 10)).toBe(false);
    }
  });

  it('carves floor tiles along a vertical path', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 10, 5, 10, 15);

    for (let y = 5; y <= 15; y++) {
      expect(isWall(grid, 10, y)).toBe(false);
    }
  });

  it('carves a 3-tile-wide corridor', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 10, 10, 20, 10);

    // Check width: row above and below should also be floor
    for (let x = 10; x <= 20; x++) {
      expect(isWall(grid, x, 9)).toBe(false);  // row above
      expect(isWall(grid, x, 10)).toBe(false); // center
      expect(isWall(grid, x, 11)).toBe(false); // row below
    }
  });

  it('carves a single point for same start and end', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 10, 10, 10, 10);

    // 3x3 area should be floor
    expect(isWall(grid, 10, 10)).toBe(false);
    expect(isWall(grid, 9, 9)).toBe(false);
    expect(isWall(grid, 11, 11)).toBe(false);
  });

  it('handles diagonal path via L-shape routing', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 5, 5, 10, 10);

    // Start and end should be floor
    expect(isWall(grid, 5, 5)).toBe(false);
    expect(isWall(grid, 10, 10)).toBe(false);
  });

  it('L-shape corridor is fully 4-directionally reachable (#306)', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 5, 5, 15, 15);

    // All points along the L-shape should be reachable from start to end
    const reachable = validateReachability(grid, { x: 5, y: 5 }, [{ x: 15, y: 15 }]);
    expect(reachable).toBe(true);
  });

  it('corridor is at least 3 tiles wide at every point including L-turn (#306)', () => {
    const grid = createEmptyGrid();
    carveCorridor(grid, 5, 10, 20, 25);

    // At the turn point (x=20, y=10), corridor should be 3+ tiles wide
    // Horizontal leg: y=9,10,11 should be floor at the midpoint
    const midX = 12;
    expect(isWall(grid, midX, 9)).toBe(false);
    expect(isWall(grid, midX, 10)).toBe(false);
    expect(isWall(grid, midX, 11)).toBe(false);

    // Vertical leg: x=19,20,21 should be floor at the midpoint
    const midY = 17;
    expect(isWall(grid, 19, midY)).toBe(false);
    expect(isWall(grid, 20, midY)).toBe(false);
    expect(isWall(grid, 21, midY)).toBe(false);
  });
});

describe('addBorderWalls', () => {
  it('sets all top row tiles to walls', () => {
    const grid = createEmptyGrid();
    // Clear some interior tiles
    const topRow = grid[0];
    if (topRow) {
      topRow[5] = 0;
      topRow[10] = 0;
    }

    addBorderWalls(grid);

    for (let x = 0; x < MAP_WIDTH; x++) {
      expect(grid[0]?.[x]).toBe(1);
    }
  });

  it('sets all bottom row tiles to walls', () => {
    const grid = createEmptyGrid();
    const bottomRow = grid[MAP_HEIGHT - 1];
    if (bottomRow) {
      bottomRow[5] = 0;
    }

    addBorderWalls(grid);

    for (let x = 0; x < MAP_WIDTH; x++) {
      expect(grid[MAP_HEIGHT - 1]?.[x]).toBe(1);
    }
  });

  it('sets all left column tiles to walls', () => {
    const grid = createEmptyGrid();
    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = grid[y];
      if (row) {
        row[0] = 0;
      }
    }

    addBorderWalls(grid);

    for (let y = 0; y < MAP_HEIGHT; y++) {
      expect(grid[y]?.[0]).toBe(1);
    }
  });

  it('sets all right column tiles to walls', () => {
    const grid = createEmptyGrid();
    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = grid[y];
      if (row) {
        row[MAP_WIDTH - 1] = 0;
      }
    }

    addBorderWalls(grid);

    for (let y = 0; y < MAP_HEIGHT; y++) {
      expect(grid[y]?.[MAP_WIDTH - 1]).toBe(1);
    }
  });

  it('does not affect interior tiles', () => {
    const grid = createEmptyGrid();
    const row5 = grid[5];
    if (row5) {
      row5[5] = 0;
    }

    addBorderWalls(grid);

    expect(grid[5]?.[5]).toBe(0); // Interior unchanged
  });
});

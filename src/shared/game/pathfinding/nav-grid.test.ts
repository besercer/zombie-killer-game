import { describe, expect, it } from 'vitest';

import { NavGrid } from './nav-grid';

describe('NavGrid', () => {
  it('all tiles walkable by default', () => {
    const grid = new NavGrid(10, 10);
    expect(grid.isWalkable(5, 5)).toBe(true);
    expect(grid.isWalkable(0, 0)).toBe(true);
    expect(grid.isWalkable(9, 9)).toBe(true);
  });

  it('out of bounds returns not walkable', () => {
    const grid = new NavGrid(10, 10);
    expect(grid.isWalkable(-1, 0)).toBe(false);
    expect(grid.isWalkable(0, -1)).toBe(false);
    expect(grid.isWalkable(10, 0)).toBe(false);
    expect(grid.isWalkable(0, 10)).toBe(false);
  });

  it('setWalkable blocks and unblocks tiles', () => {
    const grid = new NavGrid(10, 10);
    grid.setWalkable(5, 5, false);
    expect(grid.isWalkable(5, 5)).toBe(false);

    grid.setWalkable(5, 5, true);
    expect(grid.isWalkable(5, 5)).toBe(true);
  });

  it('getNeighbors returns 8 neighbors in open area', () => {
    const grid = new NavGrid(10, 10);
    const neighbors = grid.getNeighbors(5, 5);
    expect(neighbors).toHaveLength(8);
  });

  it('getNeighbors returns 3 neighbors in corner', () => {
    const grid = new NavGrid(10, 10);
    const neighbors = grid.getNeighbors(0, 0);
    // Right, Down, Down-Right
    expect(neighbors).toHaveLength(3);
  });

  it('diagonal blocked when adjacent cardinal blocked', () => {
    const grid = new NavGrid(10, 10);
    // Block tile to the right of (5,5)
    grid.setWalkable(6, 5, false);

    const neighbors = grid.getNeighbors(5, 5);
    // Should not include (6,4) or (6,6) since (6,5) is blocked
    const diagonalRight = neighbors.filter((n) => n.x === 6);
    expect(diagonalRight).toHaveLength(0);
  });

  it('cardinal costs are 1, diagonal costs are sqrt(2)', () => {
    const grid = new NavGrid(10, 10);
    const neighbors = grid.getNeighbors(5, 5);

    const cardinal = neighbors.filter((n) => n.x === 5 || n.y === 5);
    const diagonal = neighbors.filter((n) => n.x !== 5 && n.y !== 5);

    expect(cardinal.length).toBe(4);
    expect(diagonal.length).toBe(4);

    for (const c of cardinal) expect(c.cost).toBe(1);
    for (const d of diagonal) expect(d.cost).toBeCloseTo(Math.SQRT2, 5);
  });

  it('blockRect marks correct tiles as blocked', () => {
    const grid = new NavGrid(20, 20);
    // Block a 64x64 rect centered at (160, 160) → tiles (4,4) to (5,5)
    grid.blockRect(160, 160, 64, 64);

    expect(grid.isWalkable(4, 4)).toBe(false);
    expect(grid.isWalkable(5, 4)).toBe(false);
    expect(grid.isWalkable(4, 5)).toBe(false);
    expect(grid.isWalkable(5, 5)).toBe(false);

    // Adjacent tiles should still be walkable
    expect(grid.isWalkable(3, 4)).toBe(true);
    expect(grid.isWalkable(6, 4)).toBe(true);
  });

  it('worldToTile converts correctly', () => {
    const grid = new NavGrid(10, 10);
    expect(grid.worldToTile(0, 0)).toEqual({ x: 0, y: 0 });
    expect(grid.worldToTile(31, 31)).toEqual({ x: 0, y: 0 });
    expect(grid.worldToTile(32, 32)).toEqual({ x: 1, y: 1 });
    expect(grid.worldToTile(48, 48)).toEqual({ x: 1, y: 1 });
  });

  it('tileToWorld returns center of tile', () => {
    const grid = new NavGrid(10, 10);
    expect(grid.tileToWorld(0, 0)).toEqual({ x: 16, y: 16 });
    expect(grid.tileToWorld(1, 1)).toEqual({ x: 48, y: 48 });
  });

  it('getNeighbors returns 5 neighbors on edges (non-corner)', () => {
    const grid = new NavGrid(10, 10);
    expect(grid.getNeighbors(0, 5)).toHaveLength(5); // left edge
    expect(grid.getNeighbors(9, 5)).toHaveLength(5); // right edge
    expect(grid.getNeighbors(5, 0)).toHaveLength(5); // top edge
    expect(grid.getNeighbors(5, 9)).toHaveLength(5); // bottom edge
  });

  it('setWalkable ignores out-of-bounds coordinates', () => {
    const grid = new NavGrid(10, 10);
    // Should not throw
    grid.setWalkable(-1, 0, false);
    grid.setWalkable(0, -1, false);
    grid.setWalkable(10, 0, false);
    grid.setWalkable(0, 10, false);
    // Grid should be unaffected
    expect(grid.isWalkable(0, 0)).toBe(true);
    expect(grid.isWalkable(9, 9)).toBe(true);
  });

  it('handles 1x1 grid', () => {
    const grid = new NavGrid(1, 1);
    expect(grid.isWalkable(0, 0)).toBe(true);
    expect(grid.getNeighbors(0, 0)).toHaveLength(0);
  });

  it('blockRect at grid boundary clips correctly', () => {
    const grid = new NavGrid(10, 10);
    // Block rect that extends beyond grid boundaries
    grid.blockRect(16, 16, 32, 32); // Centered at tile (0,0)
    expect(grid.isWalkable(0, 0)).toBe(false);
    // Adjacent should still be walkable (rect only covers tile 0,0)
    expect(grid.isWalkable(1, 1)).toBe(true);
  });
});

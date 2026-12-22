import { describe, expect, it } from 'vitest';

import { findPath } from './astar';
import { NavGrid } from './nav-grid';

describe('findPath (A*)', () => {
  it('finds straight line path in open grid', () => {
    const grid = new NavGrid(10, 10);
    const result = findPath(grid, 0, 0, 5, 0);

    expect(result.found).toBe(true);
    expect(result.path.length).toBeGreaterThan(0);
    expect(result.path[0]).toEqual({ x: 0, y: 0 });
    expect(result.path[result.path.length - 1]).toEqual({ x: 5, y: 0 });
  });

  it('returns trivial path when start equals goal', () => {
    const grid = new NavGrid(10, 10);
    const result = findPath(grid, 3, 3, 3, 3);

    expect(result.found).toBe(true);
    expect(result.path).toEqual([{ x: 3, y: 3 }]);
    expect(result.cost).toBe(0);
  });

  it('finds path around wall', () => {
    const grid = new NavGrid(10, 10);
    // Vertical wall at x=5, y=0..8 (with gap at y=9)
    for (let y = 0; y <= 8; y++) {
      grid.setWalkable(5, y, false);
    }

    const result = findPath(grid, 3, 5, 7, 5);

    expect(result.found).toBe(true);
    // Path should go around the wall bottom
    const lastTile = result.path[result.path.length - 1];
    expect(lastTile).toEqual({ x: 7, y: 5 });
    // Should be longer than straight line (5-3=2 tiles)
    expect(result.path.length).toBeGreaterThan(3);
  });

  it('finds path through U-shaped obstacle', () => {
    const grid = new NavGrid(20, 20);
    // U-shape: walls at x=8..12, y=8 (top), x=8, y=8..12 (left), x=12, y=8..12 (right)
    // Open at bottom (y=12, x=9..11)
    for (let x = 8; x <= 12; x++) grid.setWalkable(x, 8, false);
    for (let y = 8; y <= 12; y++) grid.setWalkable(8, y, false);
    for (let y = 8; y <= 12; y++) grid.setWalkable(12, y, false);

    // Zombie inside the U (10, 10), player above (10, 5)
    const result = findPath(grid, 10, 10, 10, 5);

    expect(result.found).toBe(true);
    // Must go around the U (exit bottom, go up around)
    expect(result.path.length).toBeGreaterThan(8);
  });

  it('returns no path when goal is completely blocked', () => {
    const grid = new NavGrid(10, 10);
    // Surround goal (7,7) with walls
    for (let x = 6; x <= 8; x++) {
      for (let y = 6; y <= 8; y++) {
        if (x !== 7 || y !== 7) grid.setWalkable(x, y, false);
      }
    }

    const result = findPath(grid, 0, 0, 7, 7);
    expect(result.found).toBe(false);
    expect(result.path).toHaveLength(0);
  });

  it('returns no path when start is blocked', () => {
    const grid = new NavGrid(10, 10);
    grid.setWalkable(0, 0, false);

    const result = findPath(grid, 0, 0, 5, 5);
    expect(result.found).toBe(false);
  });

  it('respects maxNodes budget', () => {
    const grid = new NavGrid(50, 50);

    // Very tight budget → may not find path
    const result = findPath(grid, 0, 0, 49, 49, 5);
    // With only 5 nodes, won't reach far corner
    expect(result.found).toBe(false);
  });

  it('diagonal path is shorter than cardinal-only', () => {
    const grid = new NavGrid(10, 10);
    const result = findPath(grid, 0, 0, 3, 3);

    expect(result.found).toBe(true);
    // Diagonal: ~3 * sqrt(2) ≈ 4.24
    // Cardinal only would be 6
    expect(result.cost).toBeLessThan(5);
    expect(result.cost).toBeGreaterThan(4);
  });

  it('uses cardinal when diagonal is blocked', () => {
    const grid = new NavGrid(10, 10);
    // Block diagonal tile
    grid.setWalkable(1, 1, false);

    const result = findPath(grid, 0, 0, 2, 2);

    expect(result.found).toBe(true);
    // Must use cardinal steps to go around (1,1)
    expect(result.path.length).toBeGreaterThan(2);
  });

  it('path consists of valid neighbor steps', () => {
    const grid = new NavGrid(20, 20);
    // Add some walls for a non-trivial path
    for (let y = 2; y <= 8; y++) grid.setWalkable(5, y, false);

    const result = findPath(grid, 2, 5, 8, 5);
    expect(result.found).toBe(true);

    for (let i = 0; i < result.path.length - 1; i++) {
      const curr = result.path[i] ?? { x: 0, y: 0 };
      const next = result.path[i + 1] ?? { x: 0, y: 0 };
      const dx = Math.abs(next.x - curr.x);
      const dy = Math.abs(next.y - curr.y);
      // Each step must be to an adjacent tile (cardinal or diagonal)
      expect(dx).toBeLessThanOrEqual(1);
      expect(dy).toBeLessThanOrEqual(1);
      expect(dx + dy).toBeGreaterThan(0);
    }
  });

  it('reported cost matches sum of step costs', () => {
    const grid = new NavGrid(10, 10);
    const result = findPath(grid, 0, 0, 5, 5);
    expect(result.found).toBe(true);

    let computedCost = 0;
    for (let i = 0; i < result.path.length - 1; i++) {
      const curr = result.path[i] ?? { x: 0, y: 0 };
      const next = result.path[i + 1] ?? { x: 0, y: 0 };
      const dx = Math.abs(next.x - curr.x);
      const dy = Math.abs(next.y - curr.y);
      computedCost += dx + dy === 2 ? Math.SQRT2 : 1;
    }

    expect(result.cost).toBeCloseTo(computedCost, 5);
  });

  it('finds path from opposite corners of large grid', () => {
    const grid = new NavGrid(50, 50);
    const result = findPath(grid, 0, 0, 49, 49);

    expect(result.found).toBe(true);
    expect(result.path[0]).toEqual({ x: 0, y: 0 });
    expect(result.path[result.path.length - 1]).toEqual({ x: 49, y: 49 });
  });

  it('returns no path when grid is divided by wall', () => {
    const grid = new NavGrid(10, 10);
    // Complete vertical wall at x=5
    for (let y = 0; y < 10; y++) {
      grid.setWalkable(5, y, false);
    }

    const result = findPath(grid, 2, 5, 7, 5);
    expect(result.found).toBe(false);
    expect(result.path).toHaveLength(0);
  });

  it('finds path through narrow 1-tile corridor', () => {
    const grid = new NavGrid(10, 10);
    // Horizontal wall at y=5 with gap at x=5
    for (let x = 0; x < 10; x++) {
      if (x !== 5) grid.setWalkable(x, 5, false);
    }

    const result = findPath(grid, 2, 3, 2, 7);
    expect(result.found).toBe(true);
    // Path must pass through the gap
    expect(result.path.some((p) => p.x === 5 && p.y === 5)).toBe(true);
  });
});

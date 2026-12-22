import { describe, expect, it } from 'vitest';

import { createEmptyGrid, setFloor } from './grid';
import { findNearestFloor, findNearestReachable, floodFill, tilesToTerrain, validateReachability } from './validation';

/** Create a grid with a simple 3x3 floor room at center. */
function createSmallRoom(): number[][] {
  const grid = createEmptyGrid();
  for (let y = 5; y <= 7; y++) {
    for (let x = 5; x <= 7; x++) {
      setFloor(grid, x, y);
    }
  }
  return grid;
}

/** Create a grid with two disconnected rooms. */
function createDisconnectedRooms(): number[][] {
  const grid = createEmptyGrid();
  // Room A: top-left
  for (let y = 2; y <= 4; y++) {
    for (let x = 2; x <= 4; x++) {
      setFloor(grid, x, y);
    }
  }
  // Room B: bottom-right (no corridor connecting)
  for (let y = 30; y <= 32; y++) {
    for (let x = 50; x <= 52; x++) {
      setFloor(grid, x, y);
    }
  }
  return grid;
}

describe('floodFill', () => {
  it('finds all connected floor tiles from a starting point', () => {
    const grid = createSmallRoom();
    const reachable = floodFill(grid, 5, 5);

    // 3x3 room = 9 tiles
    expect(reachable.size).toBe(9);
    expect(reachable.has('5,5')).toBe(true);
    expect(reachable.has('7,7')).toBe(true);
  });

  it('does not cross walls', () => {
    const grid = createDisconnectedRooms();
    const reachable = floodFill(grid, 2, 2);

    // Only room A should be reachable
    expect(reachable.has('2,2')).toBe(true);
    expect(reachable.has('50,30')).toBe(false);
  });

  it('returns empty set starting from a wall', () => {
    const grid = createEmptyGrid(); // All walls
    const reachable = floodFill(grid, 0, 0);
    expect(reachable.size).toBe(0);
  });

  it('handles single floor tile', () => {
    const grid = createEmptyGrid();
    setFloor(grid, 10, 10);
    const reachable = floodFill(grid, 10, 10);
    expect(reachable.size).toBe(1);
    expect(reachable.has('10,10')).toBe(true);
  });
});

describe('validateReachability', () => {
  it('returns true when all spawn points are reachable', () => {
    const grid = createSmallRoom();
    const result = validateReachability(grid, { x: 5, y: 5 }, [
      { x: 6, y: 6 },
      { x: 7, y: 7 },
    ]);
    expect(result).toBe(true);
  });

  it('returns false when a spawn point is unreachable', () => {
    const grid = createDisconnectedRooms();
    const result = validateReachability(grid, { x: 2, y: 2 }, [
      { x: 50, y: 30 }, // In disconnected room B
    ]);
    expect(result).toBe(false);
  });

  it('returns true with no spawn points', () => {
    const grid = createSmallRoom();
    const result = validateReachability(grid, { x: 5, y: 5 }, []);
    expect(result).toBe(true);
  });
});

describe('findNearestFloor', () => {
  it('returns same position if already floor', () => {
    const grid = createSmallRoom();
    const result = findNearestFloor(grid, 5, 5);
    expect(result).toEqual({ x: 5, y: 5 });
  });

  it('finds nearest floor tile from a wall', () => {
    const grid = createSmallRoom();
    // Position (4, 5) is wall, nearest floor is (5, 5)
    const result = findNearestFloor(grid, 4, 5);
    expect(result.x).toBeGreaterThanOrEqual(5);
    expect(result.y).toBeGreaterThanOrEqual(5);
  });

  it('returns origin for grid with no floor tiles', () => {
    const grid = createEmptyGrid(); // All walls
    const result = findNearestFloor(grid, 10, 10);
    // Should return input position as fallback
    expect(result).toEqual({ x: 10, y: 10 });
  });
});

describe('findNearestReachable', () => {
  it('returns same position if already in reachable set', () => {
    const reachable = new Set(['5,5', '6,6']);
    const result = findNearestReachable(5, 5, reachable);
    expect(result).toEqual({ x: 5, y: 5 });
  });

  it('finds nearest reachable tile when position is not reachable', () => {
    const reachable = new Set(['10,10', '11,10', '10,11']);
    const result = findNearestReachable(8, 10, reachable);
    expect(result).toEqual({ x: 10, y: 10 });
  });

  it('returns input position as fallback when no reachable tiles exist', () => {
    const reachable = new Set<string>();
    const result = findNearestReachable(5, 5, reachable);
    expect(result).toEqual({ x: 5, y: 5 });
  });
});

describe('tilesToTerrain', () => {
  it('converts walls to W and floors to .', () => {
    const grid = [[1, 0, 1], [0, 0, 0], [1, 0, 1]];
    const terrain = tilesToTerrain(grid);
    expect(terrain).toEqual(['W.W', '...', 'W.W']);
  });

  it('converts an all-wall row', () => {
    const grid = [[1, 1, 1, 1]];
    const terrain = tilesToTerrain(grid);
    expect(terrain).toEqual(['WWWW']);
  });

  it('converts an all-floor row', () => {
    const grid = [[0, 0, 0]];
    const terrain = tilesToTerrain(grid);
    expect(terrain).toEqual(['...']);
  });

  it('marks door positions as D when doors array is provided', () => {
    const grid = [[1, 0, 1], [0, 0, 0], [1, 0, 1]];
    const terrain = tilesToTerrain(grid, [{ x: 1, y: 1 }]);
    expect(terrain).toEqual(['W.W', '.D.', 'W.W']);
  });

  it('outputs unchanged terrain when doors array is empty', () => {
    const grid = [[1, 0, 1], [0, 0, 0]];
    const terrain = tilesToTerrain(grid, []);
    expect(terrain).toEqual(['W.W', '...']);
  });
});

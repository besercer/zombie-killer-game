import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { describe, expect, it } from 'vitest';

import type { Transform } from '../components/transform';

import { isPointInWall, resolveCircleTileX, resolveCircleTileY } from './tile-collision';

// ── Helpers ──

/** Create a test TileMap with specified wall tile positions. */
function createTestTileMap(
  width: number,
  height: number,
  walls: Array<[number, number]>,
): TileMap {
  const wallSet = new Set(walls.map(([x, y]) => String(x) + ',' + String(y)));
  const terrain: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      row += wallSet.has(String(x) + ',' + String(y)) ? 'W' : '.';
    }
    terrain.push(row);
  }
  return tileMapFromJSON({
    name: 'Test',
    width,
    height,
    terrain,
    playerSpawn: { x: 0, y: 0 },
    spawnPoints: [],
    barricades: [],
  });
}

function makeTransform(x: number, y: number): Transform {
  return { x, y, rotation: 0 };
}

// ── Tests ──

describe('resolveCircleTileX', () => {
  it('does nothing when no walls nearby', () => {
    const tileMap = createTestTileMap(10, 10, []);
    const t = makeTransform(160, 160);
    resolveCircleTileX(t, 16, tileMap);
    expect(t.x).toBe(160);
  });

  it('pushes entity left when overlapping wall from the left', () => {
    // Wall tile at (5, 5) → occupies [160, 160] to [192, 192]
    const tileMap = createTestTileMap(10, 10, [[5, 5]]);
    // Entity center at x=150 with radius=16 → right edge at 166, enters wall
    const t = makeTransform(150, 176); // y is within tile range
    resolveCircleTileX(t, 16, tileMap);
    // Should push left: x + radius should equal tileLeft (160)
    expect(t.x).toBe(160 - 16);
  });

  it('pushes entity right when overlapping wall from the right', () => {
    // Wall tile at (5, 5) → [160, 160] to [192, 192]
    const tileMap = createTestTileMap(10, 10, [[5, 5]]);
    // Entity center at x=202, radius=16 → left edge at 186, enters wall
    const t = makeTransform(202, 176);
    resolveCircleTileX(t, 16, tileMap);
    // Should push right: x - radius should equal tileRight (192)
    expect(t.x).toBe(192 + 16);
  });

  it('handles entity exactly at wall boundary (no overlap)', () => {
    // Wall tile at (5, 5) → [160, 160] to [192, 192]
    const tileMap = createTestTileMap(10, 10, [[5, 5]]);
    // Entity right edge exactly at wall left: x + radius = 160
    const t = makeTransform(144, 176);
    resolveCircleTileX(t, 16, tileMap);
    expect(t.x).toBe(144); // No change
  });

  it('handles out-of-bounds (implicit wall border)', () => {
    const tileMap = createTestTileMap(5, 5, []);
    // Entity near the left map edge → tile (-1, y) is solid
    const t = makeTransform(10, 80); // x=10, radius=16 → left edge at -6
    resolveCircleTileX(t, 16, tileMap);
    // Should push right to x=16 (radius from left edge at 0)
    expect(t.x).toBe(16);
  });
});

describe('resolveCircleTileY', () => {
  it('pushes entity up when overlapping wall from above', () => {
    // Wall tile at (5, 5) → [160, 160] to [192, 192]
    const tileMap = createTestTileMap(10, 10, [[5, 5]]);
    // Entity center at y=150, radius=16 → bottom edge at 166, enters wall
    const t = makeTransform(176, 150);
    resolveCircleTileY(t, 16, tileMap);
    // Should push up: y + radius should equal tileTop (160)
    expect(t.y).toBe(160 - 16);
  });

  it('pushes entity down when overlapping wall from below', () => {
    // Wall tile at (5, 5) → [160, 160] to [192, 192]
    const tileMap = createTestTileMap(10, 10, [[5, 5]]);
    // Entity center at y=202, radius=16 → top edge at 186, enters wall
    const t = makeTransform(176, 202);
    resolveCircleTileY(t, 16, tileMap);
    expect(t.y).toBe(192 + 16);
  });

  it('handles multiple wall tiles in a row', () => {
    // Two adjacent wall tiles at (5,5) and (6,5)
    const tileMap = createTestTileMap(10, 10, [[5, 5], [6, 5]]);
    // Entity approaching from below
    const t = makeTransform(176, 202);
    resolveCircleTileY(t, 16, tileMap);
    expect(t.y).toBe(192 + 16);
  });
});

describe('axis-separated resolution (wall sliding)', () => {
  it('slides along horizontal wall when moving diagonally', () => {
    // Horizontal wall: tiles at (4,5), (5,5), (6,5)
    const walls: Array<[number, number]> = [[4, 5], [5, 5], [6, 5]];
    const tileMap = createTestTileMap(10, 10, walls);
    const radius = 16;

    // Wall bottom edge = (5+1)*32 = 192
    // Entity just below wall: y = 192 + radius + 2 = 210
    const t = makeTransform(160, 210);

    // Simulate diagonal movement (up-right)
    const speed = 200;
    const dtSec = 1 / 60;
    const diag = 1 / Math.SQRT2;
    const dx = diag * speed * dtSec;
    const dy = -diag * speed * dtSec;

    // Move X + resolve X
    t.x += dx;
    resolveCircleTileX(t, radius, tileMap);
    const newX = t.x;

    // Move Y + resolve Y
    t.y += dy;
    resolveCircleTileY(t, radius, tileMap);

    // X should have moved right (sliding along wall)
    expect(newX).toBeGreaterThan(160);
    // Y should be clamped at wall bottom + radius = 208
    expect(t.y).toBe(192 + radius);
  });

  it('slides along vertical wall when moving diagonally', () => {
    // Vertical wall: tiles at (5,4), (5,5), (5,6)
    const walls: Array<[number, number]> = [[5, 4], [5, 5], [5, 6]];
    const tileMap = createTestTileMap(10, 10, walls);
    const radius = 16;

    // Wall left edge = 5*32 = 160
    // Entity to the left of wall: x = 160 - radius - 2 = 142
    const t = makeTransform(142, 176);

    // Move right+up
    t.x += 5;
    resolveCircleTileX(t, radius, tileMap);
    // X should be clamped at wall left - radius = 144
    expect(t.x).toBe(160 - radius);

    // Y moves up (sliding)
    t.y -= 5;
    resolveCircleTileY(t, radius, tileMap);
    expect(t.y).toBe(171); // Moved up, no Y wall
  });

  it('blocks in corner (both axes wall)', () => {
    // Horizontal wall at row 4 + vertical wall at column 6
    const walls: Array<[number, number]> = [
      [4, 4], [5, 4], [6, 4], // horizontal
      [6, 5], [6, 6], // vertical
    ];
    const tileMap = createTestTileMap(10, 10, walls);
    const radius = 16;

    // Entity in the corner
    // Horizontal wall bottom = (4+1)*32 = 160
    // Vertical wall left = 6*32 = 192
    // Entity at corner: x = 192-radius-1 = 175, y = 160+radius+1 = 177
    const t = makeTransform(175, 177);

    // Move up-right toward corner
    t.x += 5;
    resolveCircleTileX(t, radius, tileMap);
    expect(t.x).toBe(192 - radius); // Blocked by vertical wall

    t.y -= 5;
    resolveCircleTileY(t, radius, tileMap);
    expect(t.y).toBe(160 + radius); // Blocked by horizontal wall
  });
});

describe('narrow passage', () => {
  it('allows entity through gap exactly matching diameter', () => {
    // Two wall columns with a 1-tile gap at column 5
    // Walls at (4,3),(4,4),(4,5) and (6,3),(6,4),(6,5)
    const walls: Array<[number, number]> = [
      [4, 3], [4, 4], [4, 5],
      [6, 3], [6, 4], [6, 5],
    ];
    const tileMap = createTestTileMap(10, 10, walls);
    const radius = 16;

    // Gap is tile (5,4) center = 5*32+16 = 176
    // Entity exactly centered in gap
    const t = makeTransform(176, 150);

    // Move up through passage
    t.y -= 3;
    resolveCircleTileX(t, radius, tileMap);
    resolveCircleTileY(t, radius, tileMap);

    expect(t.x).toBe(176); // Stays centered
    expect(t.y).toBe(147); // Moved up
  });

  it('corrects entity that drifts off-center in passage', () => {
    const walls: Array<[number, number]> = [
      [4, 3], [4, 4], [4, 5],
      [6, 3], [6, 4], [6, 5],
    ];
    const tileMap = createTestTileMap(10, 10, walls);
    const radius = 16;

    // Entity slightly right of center: x=178 (right edge = 194, which overlaps tile 6)
    const t = makeTransform(178, 150);

    resolveCircleTileX(t, radius, tileMap);

    // Should be pushed left to gap center (176)
    // Right wall left edge = 6*32 = 192. Entity right edge = x+16 must be <= 192.
    expect(t.x).toBe(192 - radius);
  });
});

describe('isPointInWall', () => {
  it('returns true for point inside wall tile', () => {
    const tileMap = createTestTileMap(5, 5, [[2, 2]]);
    // Tile (2,2) center = (80, 80)
    expect(isPointInWall(80, 80, tileMap)).toBe(true);
  });

  it('returns false for point inside floor tile', () => {
    const tileMap = createTestTileMap(5, 5, [[2, 2]]);
    expect(isPointInWall(16, 16, tileMap)).toBe(false);
  });

  it('returns true for point in out-of-bounds (implicit wall)', () => {
    const tileMap = createTestTileMap(5, 5, []);
    expect(isPointInWall(-10, 50, tileMap)).toBe(true);
    expect(isPointInWall(200, 50, tileMap)).toBe(true);
  });

  it('returns true for point at tile boundary (inside wall)', () => {
    const tileMap = createTestTileMap(5, 5, [[2, 2]]);
    // Left edge of tile (2,2) = 64
    expect(isPointInWall(64, 64, tileMap)).toBe(true);
  });

  it('returns false for point just outside wall tile boundary', () => {
    const tileMap = createTestTileMap(5, 5, [[2, 2]]);
    // Right edge of tile (2,2) = 96
    // Point at x=96 is in tile (3,2) which is floor
    expect(isPointInWall(96, 64, tileMap)).toBe(false);
  });
});

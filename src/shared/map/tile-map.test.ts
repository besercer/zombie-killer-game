import { TILE_SIZE } from '@shared/constants';
import { describe, expect, it, vi } from 'vitest';

import { TileType, parseTileChar } from './game-map-data';
import { GameMapDataSchema } from './game-map-schema';
import { tileMapFromJSON } from './tile-map-from-json';

// ── Test Map Data ──

/** Minimal 5x4 map for unit tests. */
const SMALL_MAP = {
  name: 'Test',
  width: 5,
  height: 4,
  terrain: [
    'WWWWW',
    'W...W',
    'W.W.W',
    'WWWWW',
  ],
  playerSpawn: { x: 2, y: 1 },
  spawnPoints: [
    { x: 1, y: 1, weight: 1 },
    { x: 3, y: 2, weight: 2 },
  ],
  barricades: [
    { x: 1, y: 2 },
  ],
};

describe('TileMap', () => {
  // ── Construction & Parsing ──

  describe('construction', () => {
    it('parses a valid map', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.name).toBe('Test');
      expect(map.width).toBe(5);
      expect(map.height).toBe(4);
    });

    it('computes pixel dimensions from tile dimensions', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.pixelWidth).toBe(5 * TILE_SIZE);
      expect(map.pixelHeight).toBe(4 * TILE_SIZE);
    });

    it('converts playerSpawn to world center coordinates', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      // Tile (2,1) → world center: (2*32+16, 1*32+16) = (80, 48)
      expect(map.playerSpawn.x).toBe(2 * TILE_SIZE + TILE_SIZE / 2);
      expect(map.playerSpawn.y).toBe(1 * TILE_SIZE + TILE_SIZE / 2);
    });

    it('converts spawnPoints to world center coordinates', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.spawnPoints).toHaveLength(2);

      const sp0 = map.spawnPoints[0];
      expect(sp0).toBeDefined();
      expect(sp0?.x).toBe(1 * TILE_SIZE + TILE_SIZE / 2);
      expect(sp0?.y).toBe(1 * TILE_SIZE + TILE_SIZE / 2);
      expect(sp0?.weight).toBe(1);

      const sp1 = map.spawnPoints[1];
      expect(sp1).toBeDefined();
      expect(sp1?.x).toBe(3 * TILE_SIZE + TILE_SIZE / 2);
      expect(sp1?.y).toBe(2 * TILE_SIZE + TILE_SIZE / 2);
      expect(sp1?.weight).toBe(2);
    });

    it('converts barricades to world center coordinates', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.barricades).toHaveLength(1);

      const b0 = map.barricades[0];
      expect(b0).toBeDefined();
      expect(b0?.x).toBe(1 * TILE_SIZE + TILE_SIZE / 2);
      expect(b0?.y).toBe(2 * TILE_SIZE + TILE_SIZE / 2);
    });

    it('defaults to no poison puddles when absent from map data', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.poisonPuddles).toHaveLength(0);
    });

    it('converts poison puddles to world center coordinates, carrying radius through', () => {
      const data = { ...SMALL_MAP, poisonPuddles: [{ x: 3, y: 2, radius: 64 }] };
      const map = tileMapFromJSON(data);
      expect(map.poisonPuddles).toHaveLength(1);

      const p0 = map.poisonPuddles[0];
      expect(p0).toBeDefined();
      expect(p0?.x).toBe(3 * TILE_SIZE + TILE_SIZE / 2);
      expect(p0?.y).toBe(2 * TILE_SIZE + TILE_SIZE / 2);
      expect(p0?.radius).toBe(64);
    });
  });

  // ── Validation Errors ──

  describe('validation', () => {
    it('throws on missing name', () => {
      const data = { ...SMALL_MAP, name: '' };
      expect(() => tileMapFromJSON(data)).toThrow();
    });

    it('throws on terrain row count mismatch', () => {
      const data = { ...SMALL_MAP, terrain: ['WWWWW', 'W...W'] }; // 2 rows, height=4
      expect(() => tileMapFromJSON(data)).toThrow(/row count/i);
    });

    it('throws on negative dimensions', () => {
      expect(() => tileMapFromJSON({ ...SMALL_MAP, width: -1 })).toThrow();
      expect(() => tileMapFromJSON({ ...SMALL_MAP, height: 0 })).toThrow();
    });

    it('throws on missing required fields', () => {
      const { playerSpawn: _, ...noSpawn } = SMALL_MAP;
      expect(() => tileMapFromJSON(noSpawn)).toThrow();
    });

    it('throws on completely invalid input', () => {
      expect(() => tileMapFromJSON(null)).toThrow();
      expect(() => tileMapFromJSON('not json')).toThrow();
      expect(() => tileMapFromJSON(42)).toThrow();
    });
  });

  // ── Tile Queries ──

  describe('getTile', () => {
    it('returns WALL for border tiles', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.getTile(0, 0)).toBe(TileType.WALL);
      expect(map.getTile(4, 0)).toBe(TileType.WALL);
      expect(map.getTile(0, 3)).toBe(TileType.WALL);
      expect(map.getTile(4, 3)).toBe(TileType.WALL);
    });

    it('returns FLOOR for open tiles', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.getTile(1, 1)).toBe(TileType.FLOOR);
      expect(map.getTile(2, 1)).toBe(TileType.FLOOR);
      expect(map.getTile(3, 1)).toBe(TileType.FLOOR);
    });

    it('returns WALL for interior wall', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      // Row 2: "W.W.W" — position 2 is wall
      expect(map.getTile(2, 2)).toBe(TileType.WALL);
    });

    it('returns WALL for out-of-bounds coordinates', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.getTile(-1, 0)).toBe(TileType.WALL);
      expect(map.getTile(0, -1)).toBe(TileType.WALL);
      expect(map.getTile(5, 0)).toBe(TileType.WALL);
      expect(map.getTile(0, 4)).toBe(TileType.WALL);
      expect(map.getTile(100, 100)).toBe(TileType.WALL);
    });
  });

  describe('isWalkable / isSolid', () => {
    it('floor is walkable and not solid', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.isWalkable(1, 1)).toBe(true);
      expect(map.isSolid(1, 1)).toBe(false);
    });

    it('wall is not walkable and solid', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.isWalkable(0, 0)).toBe(false);
      expect(map.isSolid(0, 0)).toBe(true);
    });

    it('out-of-bounds is solid', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.isWalkable(-1, -1)).toBe(false);
      expect(map.isSolid(-1, -1)).toBe(true);
    });
  });

  // ── Coordinate Conversion ──

  describe('worldToTile', () => {
    it('converts world origin to tile (0,0)', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.worldToTile(0, 0)).toEqual({ x: 0, y: 0 });
    });

    it('converts tile center to same tile', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      // Center of tile (2,1) = (80, 48)
      expect(map.worldToTile(80, 48)).toEqual({ x: 2, y: 1 });
    });

    it('converts tile edge to correct tile (floor)', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      // Right edge of tile (1,1) = (63, 48) → still tile (1,1)
      expect(map.worldToTile(63, 48)).toEqual({ x: 1, y: 1 });
      // Left edge of tile (2,1) = (64, 48) → tile (2,1)
      expect(map.worldToTile(64, 48)).toEqual({ x: 2, y: 1 });
    });

    it('handles negative world coordinates', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.worldToTile(-1, -1)).toEqual({ x: -1, y: -1 });
    });
  });

  describe('tileToWorld', () => {
    it('converts tile (0,0) to its center', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.tileToWorld(0, 0)).toEqual({
        x: TILE_SIZE / 2,
        y: TILE_SIZE / 2,
      });
    });

    it('converts tile (2,1) to center (80, 48)', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      expect(map.tileToWorld(2, 1)).toEqual({
        x: 2 * TILE_SIZE + TILE_SIZE / 2,
        y: 1 * TILE_SIZE + TILE_SIZE / 2,
      });
    });

    it('round-trips with worldToTile', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      // tileToWorld → worldToTile should return the same tile
      const world = map.tileToWorld(3, 2);
      expect(map.worldToTile(world.x, world.y)).toEqual({ x: 3, y: 2 });
    });
  });

  // ── forEachWall ──

  describe('forEachWall', () => {
    it('iterates all wall tiles', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      const walls: Array<{ x: number; y: number }> = [];
      map.forEachWall((x, y) => walls.push({ x, y }));

      // Count walls manually in the 5x4 map:
      // Row 0: WWWWW = 5
      // Row 1: W...W = 2
      // Row 2: W.W.W = 3
      // Row 3: WWWWW = 5
      // Total = 15
      expect(walls).toHaveLength(15);
    });

    it('includes border and interior walls', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      const walls: Array<{ x: number; y: number }> = [];
      map.forEachWall((x, y) => walls.push({ x, y }));

      // Interior wall at (2,2)
      expect(walls).toContainEqual({ x: 2, y: 2 });
      // Border walls
      expect(walls).toContainEqual({ x: 0, y: 0 });
      expect(walls).toContainEqual({ x: 4, y: 3 });
    });

    it('does not include floor tiles', () => {
      const map = tileMapFromJSON(SMALL_MAP);
      const walls: Array<{ x: number; y: number }> = [];
      map.forEachWall((x, y) => walls.push({ x, y }));

      // Floor at (1,1)
      expect(walls).not.toContainEqual({ x: 1, y: 1 });
    });
  });

  // ── Terrain Parsing Edge Cases ──

  describe('terrain parsing', () => {
    it('short rows pad with floor tiles', () => {
      const data = {
        ...SMALL_MAP,
        terrain: [
          'WW', // Only 2 chars, width=5 → positions 2-4 = floor
          'W...W',
          'W.W.W',
          'WWWWW',
        ],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(0, 0)).toBe(TileType.WALL);
      expect(map.getTile(1, 0)).toBe(TileType.WALL);
      expect(map.getTile(2, 0)).toBe(TileType.FLOOR); // Padded
      expect(map.getTile(3, 0)).toBe(TileType.FLOOR); // Padded
      expect(map.getTile(4, 0)).toBe(TileType.FLOOR); // Padded
    });

    it('long rows ignore extra characters', () => {
      const data = {
        ...SMALL_MAP,
        terrain: [
          'WWWWWWWWWW', // 10 chars, width=5 → extra ignored
          'W...W',
          'W.W.W',
          'WWWWW',
        ],
      };
      const map = tileMapFromJSON(data);
      expect(map.width).toBe(5);
      expect(map.getTile(4, 0)).toBe(TileType.WALL);
      // Only 5 tiles per row, extra chars beyond width are ignored
    });

    it('unknown characters default to FLOOR with warning', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const data = {
        ...SMALL_MAP,
        terrain: [
          'WWWWW',
          'WX..W', // 'X' is unknown
          'W.W.W',
          'WWWWW',
        ],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(1, 1)).toBe(TileType.FLOOR); // Defaults to floor
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unknown tile character'),
      );

      warnSpy.mockRestore();
    });

    it('supports # as wall character', () => {
      const data = {
        ...SMALL_MAP,
        terrain: [
          '#####',
          '#...#',
          '#.#.#',
          '#####',
        ],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(0, 0)).toBe(TileType.WALL);
      expect(map.getTile(1, 1)).toBe(TileType.FLOOR);
    });

    it('supports space as floor character', () => {
      const data = {
        ...SMALL_MAP,
        terrain: [
          'WWWWW',
          'W   W',
          'W W W',
          'WWWWW',
        ],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(1, 1)).toBe(TileType.FLOOR);
      expect(map.getTile(2, 2)).toBe(TileType.WALL);
    });
  });

  // ── rebuild() ──

  describe('rebuild', () => {
    it('replaces poison puddles with the new map data', () => {
      const map = tileMapFromJSON({ ...SMALL_MAP, poisonPuddles: [{ x: 1, y: 1, radius: 64 }] });
      expect(map.poisonPuddles).toHaveLength(1);

      map.rebuild(GameMapDataSchema.parse({ ...SMALL_MAP, poisonPuddles: [{ x: 3, y: 2, radius: 96 }] }));

      expect(map.poisonPuddles).toHaveLength(1);
      expect(map.poisonPuddles[0]?.x).toBe(3 * TILE_SIZE + TILE_SIZE / 2);
      expect(map.poisonPuddles[0]?.radius).toBe(96);
    });

    it('clears poison puddles when the new map data has none', () => {
      const map = tileMapFromJSON({ ...SMALL_MAP, poisonPuddles: [{ x: 1, y: 1, radius: 64 }] });
      map.rebuild(GameMapDataSchema.parse(SMALL_MAP));
      expect(map.poisonPuddles).toHaveLength(0);
    });
  });

  // ── All-Floor / All-Wall ──

  describe('edge case maps', () => {
    it('handles all-floor map', () => {
      const data = {
        name: 'Empty',
        width: 3,
        height: 2,
        terrain: ['...', '...'],
        playerSpawn: { x: 1, y: 1 },
        spawnPoints: [],
        barricades: [],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(0, 0)).toBe(TileType.FLOOR);
      expect(map.getTile(1, 1)).toBe(TileType.FLOOR);
    });

    it('handles all-wall map', () => {
      const data = {
        name: 'Solid',
        width: 3,
        height: 2,
        terrain: ['WWW', 'WWW'],
        playerSpawn: { x: 1, y: 1 },
        spawnPoints: [],
        barricades: [],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(0, 0)).toBe(TileType.WALL);
      expect(map.getTile(1, 1)).toBe(TileType.WALL);
    });

    it('handles 1x1 map', () => {
      const data = {
        name: 'Tiny',
        width: 1,
        height: 1,
        terrain: ['.'],
        playerSpawn: { x: 0, y: 0 },
        spawnPoints: [],
        barricades: [],
      };
      const map = tileMapFromJSON(data);
      expect(map.getTile(0, 0)).toBe(TileType.FLOOR);
      expect(map.pixelWidth).toBe(TILE_SIZE);
      expect(map.pixelHeight).toBe(TILE_SIZE);
    });
  });
});

// ── parseTileChar ──

describe('parseTileChar', () => {
  it('maps . to FLOOR', () => {
    expect(parseTileChar('.')).toBe(TileType.FLOOR);
  });

  it('maps space to FLOOR', () => {
    expect(parseTileChar(' ')).toBe(TileType.FLOOR);
  });

  it('maps W to WALL', () => {
    expect(parseTileChar('W')).toBe(TileType.WALL);
  });

  it('maps # to WALL', () => {
    expect(parseTileChar('#')).toBe(TileType.WALL);
  });

  it('returns FLOOR for unknown characters', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseTileChar('X')).toBe(TileType.FLOOR);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

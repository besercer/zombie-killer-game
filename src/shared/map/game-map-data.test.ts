import { describe, expect, it, vi } from 'vitest';

import { TileType, parseTileChar } from './game-map-data';
import { GameMapDataSchema } from './game-map-schema';

describe('TileType', () => {
  it('defines FLOOR as 0', () => {
    expect(TileType.FLOOR).toBe(0);
  });

  it('defines WALL as 1', () => {
    expect(TileType.WALL).toBe(1);
  });
});

describe('parseTileChar', () => {
  it('parses "." as FLOOR', () => {
    expect(parseTileChar('.')).toBe(TileType.FLOOR);
  });

  it('parses " " (space) as FLOOR', () => {
    expect(parseTileChar(' ')).toBe(TileType.FLOOR);
  });

  it('parses "W" as WALL', () => {
    expect(parseTileChar('W')).toBe(TileType.WALL);
  });

  it('parses "#" as WALL', () => {
    expect(parseTileChar('#')).toBe(TileType.WALL);
  });

  it('defaults unknown characters to FLOOR with warning', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(parseTileChar('X')).toBe(TileType.FLOOR);
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0]?.[0]).toContain("Unknown tile character 'X'");

    warnSpy.mockRestore();
  });
});

describe('GameMapDataSchema', () => {
  const validMap = {
    name: 'test',
    width: 3,
    height: 2,
    terrain: ['WWW', 'W.W'],
    playerSpawn: { x: 1, y: 1 },
    spawnPoints: [{ x: 0, y: 0, weight: 1 }],
    barricades: [],
  };

  it('accepts a valid map', () => {
    const result = GameMapDataSchema.safeParse(validMap);
    expect(result.success).toBe(true);
  });

  it('rejects when terrain rows do not match height', () => {
    const bad = { ...validMap, height: 5 };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects empty name', () => {
    const bad = { ...validMap, name: '' };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects negative width', () => {
    const bad = { ...validMap, width: -1 };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects negative spawn coordinates', () => {
    const bad = { ...validMap, playerSpawn: { x: -1, y: 0 } };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects spawn points with zero weight', () => {
    const bad = { ...validMap, spawnPoints: [{ x: 0, y: 0, weight: 0 }] };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('defaults poisonPuddles to an empty array when absent', () => {
    const result = GameMapDataSchema.safeParse(validMap);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.poisonPuddles).toEqual([]);
    }
  });

  it('accepts explicit poisonPuddles entries', () => {
    const withPuddles = { ...validMap, poisonPuddles: [{ x: 1, y: 1, radius: 64 }] };
    const result = GameMapDataSchema.safeParse(withPuddles);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.poisonPuddles).toEqual([{ x: 1, y: 1, radius: 64 }]);
    }
  });

  it('rejects a poison puddle with a non-positive radius', () => {
    const bad = { ...validMap, poisonPuddles: [{ x: 1, y: 1, radius: 0 }] };
    const result = GameMapDataSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });
});

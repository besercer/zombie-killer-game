/**
 * Tile primitives for map data — deliberately free of zod.
 *
 * The schema and the `GameMapData` type live in `game-map-schema.ts`; this file
 * re-exports the type so existing type-imports keep working. Keeping the two
 * apart is what lets the client use `TileType`/`parseTileChar` without pulling
 * the validation library into its bundle (#622).
 */

// ── Tile Types ──

export const TileType = {
  FLOOR: 0,
  WALL: 1,
  DOOR: 2,
} as const;

export type TileTypeValue = (typeof TileType)[keyof typeof TileType];

// ── Terrain Character Mapping ──

const CHAR_TO_TILE: Record<string, TileTypeValue> = {
  '.': TileType.FLOOR,
  ' ': TileType.FLOOR,
  W: TileType.WALL,
  '#': TileType.WALL,
  D: TileType.DOOR,
};

/**
 * Parse a terrain character to a tile type value.
 * Unknown characters default to FLOOR with a console warning.
 */
export function parseTileChar(char: string): TileTypeValue {
  const tile = CHAR_TO_TILE[char];
  if (tile !== undefined) return tile;

  console.warn(`[tile-map] Unknown tile character '${char}', defaulting to FLOOR`);
  return TileType.FLOOR;
}

// ── Map Data Contract ──

// Type-only re-export: erased at compile time, so importing GameMapData from
// here does NOT pull the schema (and zod) into the graph.
export type { GameMapData } from './game-map-schema';

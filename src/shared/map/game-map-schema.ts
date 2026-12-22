import { z } from 'zod';

/**
 * The zod half of the map data contract.
 *
 * Split out of `game-map-data.ts` so that the tile primitives (`TileType`,
 * `parseTileChar`) can be imported without dragging zod along. The client
 * generates its maps procedurally and never parses map JSON, so it has no use
 * for this module — and now no longer pays 53 kB for it (#622). The server does
 * parse JSON maps; it imports `tileMapFromJSON` from `tile-map-from-json.ts`.
 */

// ── Map Data Schema ──

/**
 * Raw map data as stored in JSON files.
 *
 * Terrain is an array of strings (one per row), where each character represents a tile:
 * - `.` or ` ` = floor (walkable)
 * - `W` or `#` = wall (solid)
 *
 * Coordinates (playerSpawn, spawnPoints, barricades) are in **tile** coordinates.
 */
export const GameMapDataSchema = z
  .object({
    name: z.string().min(1),
    /**
     * Visual world this map belongs to. Optional and defaulting to `bunker` so
     * every map authored before themes existed still parses unchanged.
     */
    theme: z.enum(['bunker', 'lab', 'hive']).optional().default('bunker'),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    terrain: z.array(z.string()),
    playerSpawn: z.object({
      x: z.number().int().nonnegative(),
      y: z.number().int().nonnegative(),
    }),
    spawnPoints: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
        weight: z.number().positive(),
      }),
    ),
    barricades: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
      }),
    ),
    doors: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
      }),
    ).optional().default([]),
    explosiveBarrels: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
      }),
    ).optional().default([]),
    furniture: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
        w: z.number().int().positive(),
        h: z.number().int().positive(),
        furnitureType: z.string(),
      }),
    ).optional().default([]),
    rooms: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
        w: z.number().int().positive(),
        h: z.number().int().positive(),
        roomType: z.enum(['storage', 'lab', 'office', 'hallway', 'armory', 'medbay']).optional(),
        lootBias: z.record(z.string(), z.number()).optional(),
        sectorId: z.number().int().nonnegative().optional(),
      }),
    ).optional().default([]),
    sectors: z.array(
      z.object({
        id: z.number().int().nonnegative(),
        profileId: z.string(),
      }),
    ).optional().default([]),
    lightSources: z.array(
      z.object({
        tileX: z.number().int().nonnegative(),
        tileY: z.number().int().nonnegative(),
        type: z.enum(['barrel_fire', 'wall_lamp', 'ceiling_light']),
        radius: z.number().positive(),
        interactable: z.boolean(),
        flicker: z.number().min(0).max(1),
        glowColor: z.number().int().nonnegative(),
        /** True when this light was rolled as "broken" — sparks at runtime. Defaults false for old/hand-authored maps. */
        broken: z.boolean().optional().default(false),
      }),
    ).optional().default([]),
    /** Spore poison puddles baked into "spores" sectors — see map-generator/features.ts placePoisonPuddles. */
    poisonPuddles: z.array(
      z.object({
        x: z.number().int().nonnegative(),
        y: z.number().int().nonnegative(),
        radius: z.number().positive(),
      }),
    ).optional().default([]),
    /**
     * Linked player-only shortcuts ("maintenance shafts"). One entry is one
     * pair; `a`/`b` are the two ends in tile coordinates. Portals contribute
     * **nothing** to connectivity — the map must be fully walkable without
     * them, so the generator never turns a tile solid for a portal and A*
     * never routes through one. See map-generator/features.ts placePortals.
     */
    portals: z.array(
      z.object({
        ax: z.number().int().nonnegative(),
        ay: z.number().int().nonnegative(),
        bx: z.number().int().nonnegative(),
        by: z.number().int().nonnegative(),
      }),
    ).optional().default([]),
  })
  .refine((data) => data.terrain.length === data.height, {
    message: 'Terrain row count must equal height',
  });

export type GameMapData = z.infer<typeof GameMapDataSchema>;

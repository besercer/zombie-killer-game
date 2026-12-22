import type { GameMapData } from '../game-map-data';
import { Mulberry32 } from '../mulberry32';
import { THEMES, type MapThemeId, type SectorProfile } from '../themes';

import { createBspNode, splitNode } from './bsp';
import { addBorderWalls, connectRooms } from './corridors';
import { placeBarricades, placeCoverBlocks, placeDoors, placeExplosiveBarrels, placeFurniture, placeLightSources, placePoisonPuddles, placePortals, placeSpawnPoints } from './features';
import { createEmptyGrid } from './grid';
import { carveRoom, createRooms } from './rooms';
import { partitionSectors } from './sectors';
import { MAP_HEIGHT, MAP_WIDTH, ROOM_LOOT_BIAS } from './types';
import type { RoomRect } from './types';
import { findNearestFloor, findNearestReachable, fixReachability, floodFill, tilesToTerrain, validateReachability } from './validation';

/**
 * Generate a procedural map using Binary Space Partitioning.
 *
 * The theme deliberately affects **only** lighting and the palette carried in
 * the output — never the layout. Two maps from the same seed have identical
 * rooms and corridors in every theme, which keeps map generation deterministic
 * and lets the server, host and late joiners agree without shipping map data.
 *
 * @param seed - Numeric seed for deterministic generation
 * @param theme - Visual world; defaults to the pre-theme look
 * @returns Valid GameMapData object
 */
/** Minimum number of rooms the generator must produce. */
const MIN_ROOMS = 5;
/** Maximum BSP retries before accepting what we have. */
const MAX_BSP_RETRIES = 20;

export function generateMap(seed: number, theme: MapThemeId = 'bunker'): GameMapData {
  const rng = new Mulberry32(seed);

  // Retry BSP partition until we get enough rooms (most seeds work first try)
  let tiles = createEmptyGrid();
  let rooms: RoomRect[] = [];
  let root = createBspNode(1, 1, MAP_WIDTH - 2, MAP_HEIGHT - 2);

  for (let attempt = 0; attempt < MAX_BSP_RETRIES; attempt++) {
    tiles = createEmptyGrid();
    rooms = [];

    // 1. BSP partition
    root = createBspNode(1, 1, MAP_WIDTH - 2, MAP_HEIGHT - 2);
    splitNode(root, rng, 0);

    // 2. Create rooms in leaf nodes
    createRooms(root, rng, rooms);

    // 3. Carve rooms into tile grid
    for (const room of rooms) {
      carveRoom(tiles, room);
    }

    if (rooms.length >= MIN_ROOMS || attempt === MAX_BSP_RETRIES - 1) {
      break;
    }
    // Not enough rooms — consuming rng state ensures different result next attempt
  }

  // 4. Connect rooms with corridors
  connectRooms(root, tiles, rng);

  // 5. Place border walls
  addBorderWalls(tiles);

  // 6. Add some cover blocks in large rooms
  const coverBlocks = placeCoverBlocks(tiles, rooms, rng);
  void coverBlocks;

  // 6b. Place room-type-specific furniture
  const furnitureItems = placeFurniture(tiles, rooms, rng);

  // 7. Determine player spawn (center of map, nearest floor tile)
  const playerSpawn = findNearestFloor(tiles, Math.floor(MAP_WIDTH / 2), Math.floor(MAP_HEIGHT / 2));

  // 8. Place spawn points around perimeter
  const spawnPoints = placeSpawnPoints(tiles, rng, rooms);

  // 9. Validate: all spawn points must be reachable from player spawn (before barricades)
  if (!validateReachability(tiles, playerSpawn, spawnPoints)) {
    fixReachability(tiles, playerSpawn, spawnPoints);
  }

  // 9b. Post-validate: if fixReachability failed silently, relocate unreachable spawns (#307)
  if (!validateReachability(tiles, playerSpawn, spawnPoints)) {
    const reachable = floodFill(tiles, playerSpawn.x, playerSpawn.y);
    for (let i = 0; i < spawnPoints.length; i++) {
      const sp = spawnPoints[i];
      if (sp && !reachable.has(`${String(sp.x)},${String(sp.y)}`)) {
        // Relocate to nearest reachable floor tile
        spawnPoints[i] = findNearestReachable(sp.x, sp.y, reachable);
      }
    }
  }

  // 10. Place barricades — only where alternate path exists
  const barricades = placeBarricades(tiles, rng, rooms, playerSpawn, spawnPoints);

  // 11. Place interactive doors at corridor chokepoints
  const doors = placeDoors(tiles, rng, playerSpawn, barricades, spawnPoints);

  // 12. Place explosive barrels in rooms (clusters must avoid doors/barricades)
  const explosiveBarrels = placeExplosiveBarrels(tiles, rng, rooms, playerSpawn, barricades, doors);

  // 12b. Partition rooms into 2-3 contiguous sectors. Dedicated rng stream:
  // the main stream's draw order stays untouched, so every layout generated
  // before sectors existed is still byte-identical.
  const sectorRng = new Mulberry32((seed ^ 0x53454354) >>> 0);
  const sectorProfiles = THEMES[theme].sectorProfiles;
  const { sectors } = partitionSectors(root, rooms, sectorProfiles, sectorRng);
  const profileById = new Map(sectors.map((s) => {
    const profile = sectorProfiles.find((p) => p.id === s.profileId);
    return [s.id, profile] as const;
  }));

  // 13. Place environmental light sources for atmosphere (sector-aware)
  const lightSources = placeLightSources(tiles, rng, rooms, theme, profileById);

  // 14. Place spore poison puddles inside sectors with the 'spores' hazard
  const poisonPuddles = placePoisonPuddles(tiles, rng, rooms, profileById, barricades, doors, furnitureItems);

  // 15. Place player-only shortcuts. Last, and on a dedicated rng stream for the
  // same reason the sectors have one: drawing from the main stream here would
  // shift every subsequent draw and silently relocate the puddles, lights and
  // doors of every seed that existed before portals did. Portals never turn a
  // tile solid, so reachability was settled above and stays settled.
  const portalRng = new Mulberry32((seed ^ 0x504f5254) >>> 0);
  const portals = placePortals(tiles, portalRng, rooms, playerSpawn, spawnPoints, doors, furnitureItems, [
    ...barricades,
    ...explosiveBarrels,
    ...poisonPuddles,
    ...lightSources.map((l) => ({ x: l.tileX, y: l.tileY })),
  ]);

  // Convert to terrain strings — doors appear as 'D' (parsed as TileType.DOOR in TileMap)
  const terrain = tilesToTerrain(tiles, doors);

  return {
    name: `Seed-${String(seed)}`,
    theme,
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    terrain,
    playerSpawn,
    spawnPoints: spawnPoints.map((sp) => ({ x: sp.x, y: sp.y, weight: 1 })),
    barricades,
    doors,
    explosiveBarrels,
    furniture: furnitureItems,
    rooms: rooms.map((r) => ({
      x: r.x, y: r.y, w: r.w, h: r.h, roomType: r.roomType,
      lootBias: combineLootBias(
        r.roomType ? ROOM_LOOT_BIAS[r.roomType] : undefined,
        r.sectorId !== undefined ? profileById.get(r.sectorId)?.lootBiasMultiplier : undefined,
      ),
      sectorId: r.sectorId,
    })),
    sectors,
    lightSources,
    poisonPuddles,
    portals,
  };
}

/**
 * Bake room and sector loot bias into one record: effective bias =
 * room bias × sector multiplier. Baked at generation time so the item spawn
 * system keeps reading a single per-room record and needs no sector logic.
 */
function combineLootBias(
  roomBias: Record<string, number> | undefined,
  sectorMultiplier: SectorProfile['lootBiasMultiplier'] | undefined,
): Record<string, number> | undefined {
  if (!sectorMultiplier || Object.keys(sectorMultiplier).length === 0) return roomBias;
  const combined: Record<string, number> = { ...(roomBias ?? {}) };
  for (const [itemType, multiplier] of Object.entries(sectorMultiplier)) {
    combined[itemType] = (combined[itemType] ?? 1) * multiplier;
  }
  return combined;
}

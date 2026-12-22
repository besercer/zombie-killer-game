/**
 * Asset Manager — loads generated image assets via PixiJS Assets, driven by
 * the sprites.json manifest.
 *
 * Every asset is optional: a failed load logs a warning and the consumer
 * falls back to its procedural rendering path. This keeps the game fully
 * playable without any binary assets (dev servers, partial deployments) and
 * makes partial asset drops safe — one missing sprite never breaks the game.
 */

import { spritesConfig } from '@shared/config';
import { Assets, type Texture } from 'pixi.js';

const FLOOR_TYPES = ['storage', 'lab', 'office', 'armory', 'medbay', 'hallway'] as const;

export type FloorTextureType = (typeof FLOOR_TYPES)[number];

/**
 * Theme-specific floor textures.
 *
 * These do **not** fit `FLOOR_TYPES`: that list is keyed by *room type*
 * (storage, medbay, …), while these describe which world the player has
 * descended into. Both axes matter — a storage room in the hive should not look
 * like a storage room in the bunker — so they are a separate lookup that takes
 * precedence, with the room-type texture as the fallback.
 */
const THEME_FLOOR_FILES = [
  'hive-membrane',
  'hive-chitin',
  'lab-server',
  'lab-clean',
] as const;

/**
 * Which theme floor a given (theme, room type) pair uses.
 *
 * `null` room type means corridors and unclassified floor — the base surface of
 * that world. `bunker` is absent on purpose: it keeps the original room-type
 * textures, so nothing looks different before the descent actually starts.
 */
const THEME_FLOOR_MAP: Record<string, { base: string; rooms?: Record<string, string> }> = {
  lab: {
    base: 'lab-clean',
    // The rooms that read as technical get the raised server floor; the rest
    // keeps the world's clean epoxy.
    rooms: { lab: 'lab-server', armory: 'lab-server' },
  },
  hive: {
    base: 'hive-membrane',
    // Rooms are the hardened chambers, corridors the soft living tissue.
    rooms: {
      storage: 'hive-chitin', lab: 'hive-chitin', office: 'hive-chitin',
      armory: 'hive-chitin', medbay: 'hive-chitin',
    },
  },
};

const floorTextures = new Map<string, Texture>();
const entityTextures = new Map<string, Texture>();
const wallTextures = new Map<string, Texture>();

/** Load one optional texture; missing files warn and resolve to nothing. */
async function loadOptional(
  target: Map<string, Texture>,
  id: string,
  file: string,
  kind: string,
  repeat = false,
): Promise<void> {
  try {
    const texture = await Assets.load<Texture>(file);
    if (repeat) {
      // Tiling fills need repeat addressing (sources are power-of-two)
      texture.source.addressMode = 'repeat';
    }
    target.set(id, texture);
  } catch (err) {
    console.warn(`[assets] ${kind} unavailable, using procedural fallback: ${id}`, err);
  }
}

/**
 * Load all game textures. Call once during startup, before the renderer
 * is created. Resolves even when individual assets fail (fallback design).
 */
export async function loadGameAssets(): Promise<void> {
  await Promise.all([
    ...FLOOR_TYPES.map((type) =>
      loadOptional(floorTextures, type, `/sprites/floor-${type}.png`, 'floor texture', true),
    ),
    ...THEME_FLOOR_FILES.map((name) =>
      loadOptional(floorTextures, name, `/sprites/floor-${name}.png`, 'theme floor texture', true),
    ),
    ...Object.entries(spritesConfig.entities).map(([id, entry]) =>
      loadOptional(entityTextures, id, entry.file, 'entity sprite'),
    ),
    ...Object.entries(spritesConfig.walls).map(([id, entry]) =>
      loadOptional(wallTextures, id, entry.file, 'wall texture', true),
    ),
  ]);
}

/** Loaded floor texture for a room type, or null → procedural fallback. */
export function getFloorTexture(roomType: string): Texture | null {
  return floorTextures.get(roomType) ?? null;
}

/**
 * Floor texture for a room in a given world, theme texture winning over the
 * room-type one.
 *
 * Pass `null` as `roomType` for corridors and unclassified floor. Falls through
 * to `getFloorTexture` whenever the theme has no opinion — so `bunker` behaves
 * exactly as before and a missing theme file degrades to the room-type texture
 * rather than to nothing.
 */
export function getThemeFloorTexture(theme: string, roomType: string | null): Texture | null {
  const themeEntry = THEME_FLOOR_MAP[theme];
  if (themeEntry) {
    const name = roomType === null
      ? themeEntry.base
      : themeEntry.rooms?.[roomType] ?? themeEntry.base;
    const themed = floorTextures.get(name);
    if (themed) return themed;
  }
  return getFloorTexture(roomType ?? 'hallway');
}

/** Loaded entity sprite (zombie_standard, boss_brute, …), or null → procedural body. */
export function getEntitySpriteTexture(id: string): Texture | null {
  return entityTextures.get(id) ?? null;
}

/** Sprite-relative draw scale for an entity (see sprites.json `overhang`). */
export function getEntitySpriteOverhang(id: string): number {
  return spritesConfig.entities[id]?.overhang ?? 1;
}

/** Loaded tiling wall texture (wall_bunker, …), or null → flat wall colour. */
export function getWallTexture(id: string): Texture | null {
  return wallTextures.get(id) ?? null;
}

/** Test helper: clear all loaded textures. */
export function resetLoadedAssets(): void {
  floorTextures.clear();
  entityTextures.clear();
  wallTextures.clear();
}

/** Test helper: inject a texture as if it had been loaded from disk. */
export function injectEntityTextureForTest(id: string, texture: Texture): void {
  entityTextures.set(id, texture);
}

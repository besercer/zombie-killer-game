import { spritesConfig } from '@shared/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadMock = vi.hoisted(() => vi.fn<(url: string) => Promise<unknown>>());

vi.mock('pixi.js', () => ({
  Assets: { load: loadMock },
}));

import {
  getEntitySpriteOverhang,
  getEntitySpriteTexture,
  getFloorTexture,
  getThemeFloorTexture,
  getWallTexture,
  loadGameAssets,
  resetLoadedAssets,
} from './asset-manager';

function createMockTexture(): { source: { addressMode: string } } {
  return { source: { addressMode: 'clamp-to-edge' } };
}

/** Room-type floors: storage, lab, office, armory, medbay, hallway. */
const ROOM_FLOOR_COUNT = 6;
/** Theme floors: hive-membrane, hive-chitin, lab-server, lab-clean. */
const THEME_FLOOR_COUNT = 4;
const ENTITY_COUNT = Object.keys(spritesConfig.entities).length;
const WALL_COUNT = Object.keys(spritesConfig.walls).length;

describe('AssetManager', () => {
  beforeEach(() => {
    loadMock.mockReset();
  });

  afterEach(() => {
    resetLoadedAssets();
    vi.restoreAllMocks();
  });

  it('loads floors, manifest entities, and manifest walls', async () => {
    loadMock.mockImplementation(() => Promise.resolve(createMockTexture()));

    await loadGameAssets();

    expect(loadMock).toHaveBeenCalledTimes(
      ROOM_FLOOR_COUNT + THEME_FLOOR_COUNT + ENTITY_COUNT + WALL_COUNT,
    );
    for (const type of ['storage', 'lab', 'office', 'armory', 'medbay', 'hallway']) {
      expect(loadMock).toHaveBeenCalledWith(`/sprites/floor-${type}.png`);
      const texture = getFloorTexture(type);
      expect(texture).not.toBeNull();
      // Floor fills tile the texture — repeat addressing required
      expect(texture?.source.addressMode).toBe('repeat');
    }
    for (const [id, entry] of Object.entries(spritesConfig.entities)) {
      expect(loadMock).toHaveBeenCalledWith(entry.file);
      const texture = getEntitySpriteTexture(id);
      expect(texture).not.toBeNull();
      // Entity sprites are drawn once, not tiled — no repeat addressing
      expect(texture?.source.addressMode).toBe('clamp-to-edge');
    }
    for (const [id, entry] of Object.entries(spritesConfig.walls)) {
      expect(loadMock).toHaveBeenCalledWith(entry.file);
      expect(getWallTexture(id)?.source.addressMode).toBe('repeat');
    }
    for (const name of ['hive-membrane', 'hive-chitin', 'lab-server', 'lab-clean']) {
      expect(loadMock).toHaveBeenCalledWith(`/sprites/floor-${name}.png`);
    }
  });

  it('prefers the theme floor over the room-type floor, and falls back cleanly', async () => {
    loadMock.mockImplementation(() => Promise.resolve(createMockTexture()));
    await loadGameAssets();

    // A room type the hive maps to chitin resolves to the theme texture, not
    // the room-type one. Distinct objects, so identity is a real check.
    expect(getThemeFloorTexture('hive', 'storage')).toBe(getFloorTexture('hive-chitin'));
    expect(getThemeFloorTexture('hive', 'storage')).not.toBe(getFloorTexture('storage'));
    // Corridors take the world's base surface.
    expect(getThemeFloorTexture('hive', null)).toBe(getFloorTexture('hive-membrane'));
    // The lab only overrides its technical rooms; medbay keeps the base.
    expect(getThemeFloorTexture('lab', 'lab')).toBe(getFloorTexture('lab-server'));
    expect(getThemeFloorTexture('lab', 'medbay')).toBe(getFloorTexture('lab-clean'));
    // bunker has no theme entry — behaves exactly as before the theme floors.
    expect(getThemeFloorTexture('bunker', 'storage')).toBe(getFloorTexture('storage'));
    expect(getThemeFloorTexture('bunker', null)).toBe(getFloorTexture('hallway'));
  });

  it('degrades to the room-type floor when a theme file is missing', async () => {
    // The fallback that keeps a partial asset drop safe: no hive texture on
    // disk must not leave the hive with an untextured floor.
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    loadMock.mockImplementation((url) =>
      url.includes('floor-hive-') ? Promise.reject(new Error('404')) : Promise.resolve(createMockTexture()),
    );
    await loadGameAssets();

    expect(getFloorTexture('hive-chitin')).toBeNull();
    expect(getThemeFloorTexture('hive', 'storage')).toBe(getFloorTexture('storage'));
    expect(getThemeFloorTexture('hive', null)).toBe(getFloorTexture('hallway'));
  });

  it('falls back to null for failed loads without rejecting', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Exact filename, not `includes('floor-lab')`: once the theme floors
    // existed that substring also matched floor-lab-clean and floor-lab-server,
    // so the test failed three loads while asserting one warning.
    loadMock.mockImplementation((url) =>
      url === '/sprites/floor-lab.png'
        ? Promise.reject(new Error('404'))
        : Promise.resolve(createMockTexture()),
    );

    await expect(loadGameAssets()).resolves.toBeUndefined();

    expect(getFloorTexture('lab')).toBeNull();
    expect(getFloorTexture('storage')).not.toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps a partial asset drop safe: one missing entity sprite, rest loads', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    loadMock.mockImplementation((url) =>
      url.includes('zombie-tank') ? Promise.reject(new Error('404')) : Promise.resolve(createMockTexture()),
    );

    await loadGameAssets();

    expect(getEntitySpriteTexture('zombie_tank')).toBeNull();
    expect(getEntitySpriteTexture('zombie_standard')).not.toBeNull();
  });

  it('returns null for unknown ids', () => {
    expect(getFloorTexture('bathroom')).toBeNull();
    expect(getEntitySpriteTexture('zombie_unicorn')).toBeNull();
    expect(getWallTexture('wall_castle')).toBeNull();
  });

  it('reports overhang from the manifest with 1 as fallback', () => {
    expect(getEntitySpriteOverhang('zombie_standard')).toBeGreaterThan(1);
    expect(getEntitySpriteOverhang('zombie_unicorn')).toBe(1);
  });

  it('resetLoadedAssets clears all textures', async () => {
    loadMock.mockImplementation(() => Promise.resolve(createMockTexture()));
    await loadGameAssets();
    expect(getFloorTexture('storage')).not.toBeNull();
    expect(getEntitySpriteTexture('zombie_standard')).not.toBeNull();

    resetLoadedAssets();
    expect(getFloorTexture('storage')).toBeNull();
    expect(getEntitySpriteTexture('zombie_standard')).toBeNull();
    expect(getWallTexture('wall_bunker')).toBeNull();
  });
});

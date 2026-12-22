import { TILE_SIZE } from '@shared/constants';
import type { LightSourceType } from '@shared/game/components/light-source';

import {
  TileType,
  parseTileChar,
  type GameMapData,
  type TileTypeValue,
} from './game-map-data';
import type { MapThemeId } from './themes';


/** Light source data stored on TileMap (world-space coordinates). */
interface TileMapLightSource {
  tileX: number;
  tileY: number;
  worldX: number;
  worldY: number;
  type: LightSourceType;
  radius: number;
  interactable: boolean;
  flicker: number;
  glowColor: number;
  /** True when this light is "broken" — sparks (damage + VFX) at runtime. */
  broken: boolean;
}

/**
 * Parsed tile map — provides tile queries and coordinate conversion.
 *
 * Constructed from validated GameMapData. Stores a flat tile array
 * for O(1) lookups. Spawn points and barricades are converted to
 * world-space center positions.
 *
 * @see STORY-6.1
 */
export class TileMap {
  readonly name: string;
  /**
   * Visual world this map belongs to. Mutable because map rotation rebuilds a
   * live TileMap in place rather than constructing a new one.
   */
  theme: MapThemeId;
  readonly width: number;
  readonly height: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  playerSpawn: Readonly<{ x: number; y: number }>;
  spawnPoints: ReadonlyArray<{ x: number; y: number; weight: number }>;
  barricades: ReadonlyArray<{ x: number; y: number }>;
  doors: ReadonlyArray<{ x: number; y: number }>;
  explosiveBarrels: ReadonlyArray<{ x: number; y: number }>;
  lightSources: ReadonlyArray<TileMapLightSource>;
  rooms: ReadonlyArray<{ x: number; y: number; w: number; h: number; roomType?: string; lootBias?: Record<string, number>; sectorId?: number }>;
  sectors: ReadonlyArray<{ id: number; profileId: string }>;
  furniture: ReadonlyArray<{ x: number; y: number; w: number; h: number; furnitureType: string }>;
  poisonPuddles: ReadonlyArray<{ x: number; y: number; radius: number }>;
  /**
   * Linked player-only shortcuts, in **tile** coordinates (like `furniture` and
   * `rooms`). World positions are derived on demand via `tileToWorld` — the
   * interaction system and the renderer both do that already, so caching them
   * here would only be a second thing to keep in sync.
   */
  portals: ReadonlyArray<{ ax: number; ay: number; bx: number; by: number }>;

  private tiles: TileTypeValue[];

  constructor(data: GameMapData) {
    this.name = data.name;
    this.theme = data.theme;
    this.width = data.width;
    this.height = data.height;
    this.pixelWidth = data.width * TILE_SIZE;
    this.pixelHeight = data.height * TILE_SIZE;

    // Parse terrain strings into flat tile array
    this.tiles = this.parseTerrain(data.terrain, data.width, data.height);

    // Convert tile coords to world-space center positions
    this.playerSpawn = this.tileToWorld(data.playerSpawn.x, data.playerSpawn.y);

    this.spawnPoints = data.spawnPoints.map((sp) => ({
      ...this.tileToWorld(sp.x, sp.y),
      weight: sp.weight,
    }));

    this.barricades = data.barricades.map((b) => this.tileToWorld(b.x, b.y));
    this.doors = data.doors.map((d) => this.tileToWorld(d.x, d.y));
    this.explosiveBarrels = data.explosiveBarrels.map((b) => this.tileToWorld(b.x, b.y));

    this.lightSources = data.lightSources.map((ls) => {
      const world = this.tileToWorld(ls.tileX, ls.tileY);
      return {
        tileX: ls.tileX,
        tileY: ls.tileY,
        worldX: world.x,
        worldY: world.y,
        type: ls.type as LightSourceType,
        radius: ls.radius,
        interactable: ls.interactable,
        flicker: ls.flicker,
        glowColor: ls.glowColor,
        broken: ls.broken,
      };
    });

    this.rooms = data.rooms.map((r) => ({
      x: r.x, y: r.y, w: r.w, h: r.h,
      roomType: r.roomType,
      lootBias: r.lootBias,
      sectorId: r.sectorId,
    }));

    this.sectors = data.sectors;

    this.furniture = data.furniture.map((f) => ({
      x: f.x, y: f.y, w: f.w, h: f.h,
      furnitureType: f.furnitureType,
    }));

    this.poisonPuddles = data.poisonPuddles.map((p) => ({
      ...this.tileToWorld(p.x, p.y),
      radius: p.radius,
    }));

    this.portals = data.portals.map((p) => ({ ax: p.ax, ay: p.ay, bx: p.bx, by: p.by }));
  }

  /**
   * Get the tile type at tile coordinates.
   * Out-of-bounds returns WALL (acts as implicit border).
   */
  getTile(tileX: number, tileY: number): TileTypeValue {
    if (tileX < 0 || tileX >= this.width || tileY < 0 || tileY >= this.height) {
      return TileType.WALL;
    }
    return this.tiles[tileY * this.width + tileX] ?? TileType.WALL;
  }

  /** Is the tile at these coordinates walkable (floor)? */
  isWalkable(tileX: number, tileY: number): boolean {
    return this.getTile(tileX, tileY) === TileType.FLOOR;
  }

  /** Is the tile at these coordinates solid (blocks movement)? */
  isSolid(tileX: number, tileY: number): boolean {
    return this.getTile(tileX, tileY) !== TileType.FLOOR;
  }

  /** Convert world coordinates to tile coordinates. */
  worldToTile(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: Math.floor(worldX / TILE_SIZE),
      y: Math.floor(worldY / TILE_SIZE),
    };
  }

  /** Convert tile coordinates to world-space center position. */
  tileToWorld(tileX: number, tileY: number): { x: number; y: number } {
    return {
      x: tileX * TILE_SIZE + TILE_SIZE / 2,
      y: tileY * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  /**
   * Set the tile type at tile coordinates.
   * Used for barricade destruction/repair (toggling WALL ↔ FLOOR).
   * No-op if out of bounds.
   */
  setTile(tileX: number, tileY: number, type: TileTypeValue): void {
    if (tileX < 0 || tileX >= this.width || tileY < 0 || tileY >= this.height) {
      return;
    }
    this.tiles[tileY * this.width + tileX] = type;
  }

  /**
   * Iterate all wall tiles. Callback receives tile coordinates.
   * Useful for populating NavGrid or creating obstacle entities.
   */
  forEachWall(callback: (tileX: number, tileY: number) => void): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.getTile(x, y) === TileType.WALL) {
          callback(x, y);
        }
      }
    }
  }

  /**
   * Iterate all solid tiles (WALL + DOOR).
   * Use this instead of forEachWall when initialising NavGrid,
   * so that closed-door tiles are also treated as non-walkable.
   */
  forEachSolid(callback: (tileX: number, tileY: number) => void): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.isSolid(x, y)) {
          callback(x, y);
        }
      }
    }
  }

  /**
   * Rebuild the tile data from new map data (same dimensions required).
   * Used for procedural map generation between games.
   */
  rebuild(data: GameMapData): void {
    this.theme = data.theme;
    this.tiles = this.parseTerrain(data.terrain, data.width, data.height);
    this.playerSpawn = this.tileToWorld(data.playerSpawn.x, data.playerSpawn.y);
    this.spawnPoints = data.spawnPoints.map((sp) => ({
      ...this.tileToWorld(sp.x, sp.y),
      weight: sp.weight,
    }));
    this.barricades = data.barricades.map((b) => this.tileToWorld(b.x, b.y));
    this.doors = data.doors.map((d) => this.tileToWorld(d.x, d.y));
    this.explosiveBarrels = data.explosiveBarrels.map((b) => this.tileToWorld(b.x, b.y));
    this.lightSources = data.lightSources.map((ls) => {
      const world = this.tileToWorld(ls.tileX, ls.tileY);
      return {
        tileX: ls.tileX,
        tileY: ls.tileY,
        worldX: world.x,
        worldY: world.y,
        type: ls.type as LightSourceType,
        radius: ls.radius,
        interactable: ls.interactable,
        flicker: ls.flicker,
        glowColor: ls.glowColor,
        broken: ls.broken,
      };
    });

    this.rooms = data.rooms.map((r) => ({
      x: r.x, y: r.y, w: r.w, h: r.h,
      roomType: r.roomType,
      lootBias: r.lootBias,
      sectorId: r.sectorId,
    }));

    this.sectors = data.sectors;

    this.furniture = data.furniture.map((f) => ({
      x: f.x, y: f.y, w: f.w, h: f.h,
      furnitureType: f.furnitureType,
    }));

    this.poisonPuddles = data.poisonPuddles.map((p) => ({
      ...this.tileToWorld(p.x, p.y),
      radius: p.radius,
    }));

    this.portals = data.portals.map((p) => ({ ax: p.ax, ay: p.ay, bx: p.bx, by: p.by }));
  }

  /**
   * Find the room containing the given tile coordinates.
   * Returns undefined if the tile is not inside any room (e.g., corridor).
   */
  getRoomAt(tileX: number, tileY: number): typeof this.rooms[number] | undefined {
    return this.rooms.find((r) =>
      tileX >= r.x && tileX < r.x + r.w && tileY >= r.y && tileY < r.y + r.h,
    );
  }

  /**
   * Sector profile id at the given tile, or null outside any sector
   * (corridors deliberately carry no sector — they read as neutral strips).
   */
  getSectorProfileId(tileX: number, tileY: number): string | null {
    const room = this.getRoomAt(tileX, tileY);
    if (room?.sectorId === undefined) return null;
    return this.sectors.find((s) => s.id === room.sectorId)?.profileId ?? null;
  }

  // ── Private ──

  private parseTerrain(
    rows: string[],
    width: number,
    height: number,
  ): TileTypeValue[] {
    const tiles = new Array<TileTypeValue>(width * height).fill(TileType.FLOOR);

    for (let y = 0; y < height; y++) {
      const row = rows[y] ?? '';
      for (let x = 0; x < width; x++) {
        const char = row[x];
        if (char !== undefined) {
          tiles[y * width + x] = parseTileChar(char);
        }
        // Missing characters default to FLOOR (already filled)
      }
    }

    return tiles;
  }
}

import type { Mulberry32 } from '../mulberry32';

/** BSP tree node for recursive room partitioning. */
export interface BspNode {
  x: number;
  y: number;
  w: number;
  h: number;
  left?: BspNode;
  right?: BspNode;
  room?: RoomRect;
}

/** Room types determine furniture, lighting, and loot bias. */
export type RoomType = 'storage' | 'lab' | 'office' | 'hallway' | 'armory' | 'medbay';

/** Rectangle describing a carved room within the BSP tree. */
export interface RoomRect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Room type assigned during generation, used for furniture/loot/lighting. */
  roomType?: RoomType;
  /** Sector the room belongs to (index into the map's sectors array). */
  sectorId?: number;
}

/** Tile grid: 2D array where 1 = wall, 0 = floor. */
export type TileGrid = number[][];

export const MAP_WIDTH = 60;
export const MAP_HEIGHT = 40;
/** Minimum BSP partition size — keeps rooms large enough for comfortable navigation. */
export const MIN_PARTITION = 14;
/** Minimum room dimension — ensures rooms have usable floor space. */
export const MIN_ROOM = 9;
export const ROOM_PADDING = 1;

/** Furniture type determines visual appearance in the renderer. */
export type FurnitureType =
  | 'crate' | 'shelf'
  | 'lab_bench' | 'equipment'
  | 'desk' | 'filing_cabinet'
  | 'weapon_rack' | 'ammo_crate'
  | 'medical_bed' | 'supply_cabinet'
  | 'vending_machine';

/** A furniture item placed inside a room. */
export interface FurnitureItem {
  x: number;
  y: number;
  w: number;
  h: number;
  furnitureType: FurnitureType;
}

/**
 * Room-type loot bias: multipliers for each item type.
 * Applied to base item weights when spawning inside a specific room.
 * Default multiplier is 1.0 (no change).
 */
export const ROOM_LOOT_BIAS: Record<RoomType, Record<string, number>> = {
  storage: { ammo: 1.5, grenade: 1.2, medkit: 0.8, speed: 0.8 },
  lab: { ammo: 0.8, grenade: 0.8, medkit: 1.0, speed: 2.0 },
  office: { ammo: 1.0, grenade: 0.8, medkit: 1.2, speed: 1.0 },
  hallway: { ammo: 1.0, grenade: 1.0, medkit: 1.0, speed: 1.5 },
  armory: { ammo: 2.0, grenade: 2.0, medkit: 0.5, speed: 0.5 },
  medbay: { ammo: 0.5, grenade: 0.3, medkit: 3.0, speed: 1.0 },
};

/**
 * A pair of linked portal tiles — both ends are floor tiles in different rooms.
 *
 * Flat fields rather than nested `a`/`b` objects so the shape matches the
 * `Portal` ECS component one-to-one and the entity factory needs no mapping.
 */
export interface PortalPair {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** Re-export Mulberry32 type for convenience in submodules. */
export type { Mulberry32 };

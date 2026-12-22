import { ComponentStore } from '../ecs/Component';

/**
 * Furniture types that can be looted (#597).
 *
 * Deliberately **not** `crate`: that one is drawn broken/opened on purpose
 * (#565, #580), precisely so testers stop expecting loot from it. Making it
 * lootable would undo that distinction. These three read as intact containers.
 */
export const LOOTABLE_FURNITURE = ['ammo_crate', 'supply_cabinet', 'weapon_rack'] as const;

export type LootableFurnitureType = (typeof LOOTABLE_FURNITURE)[number];

/** True when this furniture type can hold loot. */
export function isLootableFurniture(type: string): type is LootableFurnitureType {
  return (LOOTABLE_FURNITURE as readonly string[]).includes(type);
}

/**
 * Loot table per container type. Item ids match `items.json`.
 *
 * The container tells you roughly what to expect from its silhouette — an ammo
 * crate never yields a medkit.
 */
export const LOOT_TABLES: Record<LootableFurnitureType, readonly string[]> = {
  ammo_crate: ['ammo', 'grenade'],
  supply_cabinet: ['medkit', 'armor'],
  weapon_rack: ['ammo', 'grenade', 'damage_boost'],
};

/** A lootable container bound to a furniture tile. */
export interface LootContainer {
  tileX: number;
  tileY: number;
  /** Which furniture this is — drives the loot table and the "opened" visual. */
  furnitureType: LootableFurnitureType;
  /** False once looted. An emptied container stays as scenery. */
  full: boolean;
}

export const LootContainerStore = new ComponentStore<LootContainer>();

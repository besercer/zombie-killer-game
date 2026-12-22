import { ComponentStore } from '../ecs/Component';

import type { Weapon } from './weapon';

/**
 * Weapon inventory — holds up to 4 weapon slots.
 * The active slot's data is kept in sync with WeaponStore.
 */
export interface WeaponInventory {
  /** Weapon slots (indices 0–3, mapped to keys 1/2/3/4). null = not owned. */
  slots: (Weapon | null)[];
  /** Currently active slot index. */
  activeSlot: number;
}

export const WeaponInventoryStore = new ComponentStore<WeaponInventory>();

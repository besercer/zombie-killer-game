import { ComponentStore } from '../ecs/Component';

/** A map item that can be picked up by players. */
export interface Item {
  itemType: string;
  /** Time remaining before despawn (ms). */
  ttl: number;
}

export const ItemStore = new ComponentStore<Item>();

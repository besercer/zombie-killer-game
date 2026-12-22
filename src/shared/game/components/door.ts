import { ComponentStore } from '../ecs/Component';

/** An interactive door on the map — solid when closed, passable when open. */
export interface Door {
  /** Tile X coordinate. */
  tileX: number;
  /** Tile Y coordinate. */
  tileY: number;
  /** Current HP. When 0, door is destroyed (forced open). */
  currentHp: number;
  /** Maximum HP. */
  maxHp: number;
  /** True once the player or zombie damage has opened the door. */
  isOpen: boolean;
}

export const DoorStore = new ComponentStore<Door>();

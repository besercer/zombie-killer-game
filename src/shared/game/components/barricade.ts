import { ComponentStore } from '../ecs/Component';

/** A destructible and repairable barricade on the map. */
export interface Barricade {
  /** Tile X coordinate. */
  tileX: number;
  /** Tile Y coordinate. */
  tileY: number;
  /** Current HP. When 0, barricade is destroyed. */
  currentHp: number;
  /** Maximum HP (for repair cap). */
  maxHp: number;
  /**
   * True when the barricade HP has reached 0 and the destruction event has been emitted.
   * Used by BarricadeSystem to track state transitions without relying on tile walkability.
   */
  destroyed: boolean;
}

export const BarricadeStore = new ComponentStore<Barricade>();

import { ComponentStore } from '../ecs/Component';

/** Tracks currency earned by an entity (typically the player). */
export interface Currency {
  /** Current amount of currency. */
  amount: number;
}

export const CurrencyStore = new ComponentStore<Currency>();

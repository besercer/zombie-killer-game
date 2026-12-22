import { ComponentStore } from '../ecs/Component';

/**
 * One linked pair of player-only shortcuts — "maintenance shafts" (#596).
 *
 * Modelled as **one entity per pair**, not per end. The cooldown is shared
 * between both ends, and putting it on the pair means there is exactly one place
 * it lives; two end-entities would need to find and update each other every
 * time, which is the kind of cross-entity bookkeeping that drifts.
 *
 * Tile coordinates only, no `TransformStore` — same as `LootContainer`. A portal
 * never moves, and giving it a Transform would make it show up as a body in
 * every `query(TransformStore, …)` scan (the trap #613 documented for lights).
 */
export interface Portal {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Remaining shared cooldown in ms. 0 means usable. */
  cooldownMs: number;
}

export const PortalStore = new ComponentStore<Portal>();

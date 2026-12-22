import { ComponentStore } from '../ecs/Component';

/** Marks an entity as player-controlled. Stores per-player config. */
export interface PlayerTag {
  speed: number; // px/s
}

export const PlayerTagStore = new ComponentStore<PlayerTag>();

import { ComponentStore } from '../ecs/Component';

/** Per-player info for multi-player: color, nickname, downed state, revive progress. */
export interface PlayerInfo {
  playerId: string;
  nickname: string;
  /** Index 0-3 mapping to PLAYER_COLORS. */
  colorIndex: number;
  isDowned: boolean;
  /** Milliseconds remaining before permanent death when downed (max 15000ms). */
  downTimer: number;
  /** Revive progress 0.0–1.0 (increases while a nearby teammate holds E). */
  reviveProgress: number;
}

export const PlayerInfoStore = new ComponentStore<PlayerInfo>();

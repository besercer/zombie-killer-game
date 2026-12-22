import { ComponentStore } from '../ecs/Component';

/** Pathfinding data for a zombie entity. */
export interface ZombiePath {
  /** Tile-coordinate waypoints (from A* result). */
  waypoints: { x: number; y: number }[];
  /** Index of the current waypoint being followed. */
  currentWaypoint: number;
  /** Time since last path recalculation in ms. */
  recalcTimer: number;
  /** Whether this zombie needs a fresh path. */
  needsPath: boolean;
  /** Previous position for stuck detection (world coords). */
  prevX: number;
  prevY: number;
  /** Consecutive ticks where zombie barely moved. */
  stuckTicks: number;
}

export const ZombiePathStore = new ComponentStore<ZombiePath>();

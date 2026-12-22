import type { World } from './World';

/**
 * Base class for all game systems.
 * Systems contain logic that operates on entities with specific component combinations.
 * Execution order is determined by priority (lower = earlier).
 */
export abstract class System {
  /** Execution priority. Lower values run first. */
  abstract readonly priority: number;

  /** Whether this system is active. Disabled systems are skipped by World.update(). */
  enabled = true;

  /** Update this system for one fixed-timestep tick. */
  abstract update(world: World, dt: number): void;
}

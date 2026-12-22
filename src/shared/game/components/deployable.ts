import { ComponentStore } from '../ecs/Component';

/** Trigger type for a deployable trap. */
type DeployTrigger = 'proximity' | 'timer';

/** A deployable trap entity on the ground (mine, banana peel, firecracker). */
export interface Deployable {
  /** Sub-type key (banana, mine, firecracker). */
  deployableType: string;
  /** How the trap triggers. */
  trigger: DeployTrigger;
  /** Trigger/effect radius (px). */
  radius: number;
  /** Effect duration in ms (stun duration for banana, aggro duration for firecracker, 0 for instant). */
  duration: number;
  /** Damage dealt on trigger (0 for banana, high for mine, low for firecracker). */
  damage: number;
  /** Entity that placed this deployable. */
  ownerId: number;
  /** For timer trigger: remaining fuse time in ms. */
  fuseTimer: number;
  /** Whether the deployable is in flight (thrown, not yet landed). */
  inFlight: boolean;
  /** Flight velocity x (px/s). 0 if placed directly. */
  vx: number;
  /** Flight velocity y (px/s). */
  vy: number;
  /** Distance traveled in flight (px). */
  distanceTraveled: number;
  /** Max throw range (px). Lands when exceeded. */
  maxRange: number;
  /** Time alive on ground in ms (for visual pulsing). */
  aliveTimer: number;
}

export const DeployableStore = new ComponentStore<Deployable>();

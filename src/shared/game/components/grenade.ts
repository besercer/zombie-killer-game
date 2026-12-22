import { ComponentStore } from '../ecs/Component';

/** In-flight grenade entity state. */
export interface Grenade {
  /** Velocity x (px/s). */
  vx: number;
  /** Velocity y (px/s). */
  vy: number;
  /** Distance traveled so far (px). */
  distanceTraveled: number;
  /** Maximum throw range (px). Grenade lands when exceeded. */
  maxRange: number;
  /** Fuse timer in ms. Explodes when it reaches 0. */
  fuseTimer: number;
  /** Whether the grenade has landed (stopped moving, waiting for fuse). */
  landed: boolean;
  /** Explosion radius (px). */
  explosionRadius: number;
  /** Maximum damage at center of explosion. */
  maxDamage: number;
  /** Entity that threw this grenade. */
  ownerId: number;
}

export const GrenadeStore = new ComponentStore<Grenade>();

/** Player-side grenade inventory (count + cooldown). */
interface GrenadeInventory {
  /** Grenades remaining. */
  count: number;
  /** Cooldown timer in ms. While > 0, cannot throw. */
  cooldownTimer: number;
  /** Full cooldown duration in ms. */
  cooldownMs: number;
}

export const GrenadeInventoryStore = new ComponentStore<GrenadeInventory>();

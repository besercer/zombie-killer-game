import { ComponentStore } from '../ecs/Component';

/** Projectile flight data for moving bullet entities. */
export interface Projectile {
  /** Velocity x-component (px/s). */
  vx: number;
  /** Velocity y-component (px/s). */
  vy: number;
  /** Damage dealt on hit. */
  damage: number;
  /** Distance traveled so far (px). */
  distanceTraveled: number;
  /** Maximum range before auto-despawn (px). */
  maxRange: number;
  /** Entity that fired this projectile (for friendly-fire prevention). */
  ownerId: number;
  /** Weapon type that created this projectile (for rendering). */
  weaponType: string;
  /** If true, only damages player entities (enemy projectile). Default false. */
  hitsPlayers: boolean;
  /** If true, projectile pierces through enemies instead of despawning on first hit. */
  isPiercing: boolean;
  /** Set of entities already hit by this piercing projectile (avoids double-hits). */
  piercedEntities: Set<number>;
  /** If true, projectile explodes on impact dealing AoE damage. */
  isExplosive: boolean;
  /** Explosion AoE radius (px). Only used when isExplosive is true. */
  explosionRadius: number;
  /** Explosion AoE damage. Only used when isExplosive is true. */
  explosionDamage: number;
}

export const ProjectileStore = new ComponentStore<Projectile>();

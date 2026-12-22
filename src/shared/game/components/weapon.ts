import { ComponentStore } from '../ecs/Component';

/** Active weapon state for an entity that can shoot. */
export interface Weapon {
  /** Weapon type key (e.g. "pistol", "mg"). Maps to weaponsConfig. */
  weaponType: string;
  /** Rounds left in current magazine. */
  ammoInMag: number;
  /** Maximum magazine capacity. */
  magazineSize: number;
  /** Rounds in reserve pool (not including magazine). */
  reserveAmmo: number;
  /** Maximum reserve ammo capacity. */
  maxReserveAmmo: number;
  /** Minimum interval between shots in ms (derived from fireRate). */
  fireCooldownMs: number;
  /** Remaining cooldown until next shot can fire (ms). */
  fireCooldownTimer: number;
  /** Reload duration in ms. */
  reloadTimeMs: number;
  /** Remaining reload time (ms). 0 = not reloading. */
  reloadTimer: number;
  /** Whether this weapon fires continuously when held. */
  automatic: boolean;
  /** Projectile speed (px/s). */
  projectileSpeed: number;
  /** Damage per projectile. */
  damage: number;
  /** Max range per projectile (px). */
  range: number;
  /** Spread angle in degrees (0 = no spread). */
  spread: number;
  /** Number of pellets per shot (1 for most weapons, >1 for shotgun). */
  pellets: number;
  /** True for melee weapons (knife). Melee skips ammo/reload and does instant damage. */
  isMelee: boolean;
  /** Melee attack reach in pixels from player center. Only used when isMelee is true. */
  meleeRange: number;
  /**
   * Swing arc in degrees. 0 = single target (knife); >0 cleaves everything
   * inside the arc (katana). Only used when isMelee is true.
   */
  meleeArc: number;
  /**
   * Movement speed factor while this weapon is held. Composed at read time with
   * base speed and buffs — nothing writes the base stat.
   */
  moveSpeedMultiplier: number;
  /** True if projectiles pierce through enemies (crossbow). */
  isPiercing: boolean;
  /** True if projectiles explode on impact (rocket launcher). */
  isExplosive: boolean;
  /** Explosion area radius in px. Only used when isExplosive is true. */
  explosionRadius: number;
  /** Explosion AoE damage. Only used when isExplosive is true. */
  explosionDamage: number;
  /** True if weapon deploys a ground trap instead of shooting. */
  isDeployable: boolean;
  /** Deployable sub-type key (banana, mine, firecracker). */
  deployableType: string;
}

export const WeaponStore = new ComponentStore<Weapon>();

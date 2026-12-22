import { ComponentStore } from '../ecs/Component';

/** An explosive barrel that detonates when its HP reaches 0. */
interface ExplosiveBarrel {
  /** Tile X coordinate. */
  tileX: number;
  /** Tile Y coordinate. */
  tileY: number;
  /** Explosion radius in pixels. */
  explosionRadius: number;
  /** Maximum damage at center. */
  explosionDamage: number;
}

export const ExplosiveBarrelStore = new ComponentStore<ExplosiveBarrel>();

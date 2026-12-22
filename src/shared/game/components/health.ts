import { ComponentStore } from '../ecs/Component';

/** Health state for damageable entities (players, barricades). */
export interface Health {
  current: number;
  max: number;
  /** Remaining i-frame time in ms. While > 0, entity is invulnerable. */
  iFrameTimer: number;
  /** Full i-frame duration in ms (from config). */
  iFrameDuration: number;
  /** Remaining damage flash time in ms. While > 0, entity shows damage visual. */
  damageFlashTimer: number;
  /** Full damage flash duration in ms (from config). */
  damageFlashDuration: number;
  /**
   * When true, `applyDamage` is a no-op for this entity — permanent
   * invulnerability, independent of i-frames. Drives the dev/tester god mode,
   * which needs a stable player for visual verification runs. Optional so no
   * existing Health creation site has to change.
   */
  invulnerable?: boolean;
  /**
   * Absorbing shield pool (armor pickups). Drains completely before `current`
   * loses a single point — see `applyDamage`. Optional so no existing Health
   * creation site has to change; treat `undefined` as 0.
   */
  shield?: number;
  /** Cap for `shield`. Pickups never push `shield` above this. */
  shieldMax?: number;
}

export const HealthStore = new ComponentStore<Health>();

import { ComponentStore } from '../ecs/Component';

/** Marks an entity as a zombie. Stores type info and attack state. */
export interface ZombieTag {
  /** Zombie type key (e.g. "standard", "fast", "tank", "exploding", "brute", "necromancer"). */
  zombieType: string;
  /** Movement speed in px/s. */
  speed: number;
  /** Contact damage per hit. */
  damage: number;
  /** Full attack cooldown duration in ms. */
  attackCooldownMs: number;
  /** Current attack cooldown timer in ms. While > 0, cannot deal contact damage. */
  attackCooldownTimer: number;
  /** Collision radius in px. */
  size: number;
  /** Currency dropped on death. */
  lootValue: number;
  /** Explosion radius in px (exploding type only). 0 = no explosion. */
  explosionRadius: number;
  /** Explosion damage at center (exploding type only). 0 = no explosion. */
  explosionDamage: number;
  /** Whether this zombie is a boss entity. */
  isBoss: boolean;
  /** Stun timer in ms. While > 0, zombie cannot move or attack. */
  stunTimer: number;
  /** Original speed stored when stunned (restored after stun). */
  originalSpeed: number;
  /** 0–1 probability of dropping an item on death. */
  dropChance: number;
  /** Item types that can be dropped (one chosen at random). */
  dropTable: string[];
  /** Knockback velocity X in px/s (decays rapidly). */
  knockbackVx: number;
  /** Knockback velocity Y in px/s (decays rapidly). */
  knockbackVy: number;
  /** Ranged attack cooldown in ms (corrupted type). 0 = no ranged attack. */
  boltCooldownMs: number;
  /** Current ranged attack cooldown timer in ms. */
  boltCooldownTimer: number;
  /** Ranged projectile speed in px/s. */
  boltSpeed: number;
  /** Ranged projectile damage. */
  boltDamage: number;
  /** Ranged projectile max range in px. */
  boltRange: number;

  /**
   * Whether this zombie belongs to the wave's spawn budget. False for zombies
   * added on top of it (splitter spawnlings, boss summons) — their deaths must
   * not advance the wave counter (#611). Always written by `ZombieManager.spawn`,
   * so a recycled tag can never carry a stale value.
   */
  countsTowardWave?: boolean;

  // ── New-type mechanics (DD2 Phase 5) — optional, only set for their types ──

  /** Zombie type spawned on death (splitter → spawnling). */
  splitInto?: string;
  splitCount?: number;
  /** Scream ability config (screamer). */
  screamCooldownMs?: number;
  screamRadius?: number;
  screamSpeedBuff?: number;
  screamBuffDurationMs?: number;
  /** Live scream cooldown timer (ms). */
  screamCooldownTimer?: number;
  /** Scream buff applied to THIS zombie — read at move time, never mutates speed. */
  buffSpeedMultiplier?: number;
  buffTimerMs?: number;
  /** Frontal shield (shielded): damage reduction inside the frontal arc. */
  frontalDamageReduction?: number;
  frontalArcDeg?: number;
  /** Fraction of knockback resisted (tank). */
  knockbackResistance?: number;
}

export const ZombieTagStore = new ComponentStore<ZombieTag>();

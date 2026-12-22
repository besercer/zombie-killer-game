import { ComponentStore } from '../ecs/Component';

/** Possible AI phases for a boss entity. */
export type BossAIPhase =
  | 'PURSUE'
  | 'SLAM_WINDUP'
  | 'SLAM_IMPACT'
  | 'CHARGE_WINDUP'
  | 'CHARGE'
  | 'RECOVER'
  | 'SUMMON'
  | 'PHASE_SHIFT'
  | 'SHOCKWAVE_WINDUP'
  | 'SHOCKWAVE'
  | 'TENTACLE_WINDUP'
  | 'TENTACLE_ACTIVE'
  | 'TELEPORT'
  | 'POISON_CLOUD'
  | 'MINI_SPAWN';

/** A tentacle spawn point, pre-generated at windup start so telegraphs can show it. */
export interface PendingTentacle {
  x: number;
  y: number;
  radius: number;
}

/** Boss-specific AI state — attached only to boss entities. */
export interface BossState {
  aiPhase: BossAIPhase;
  /** Time remaining in the current phase (ms). */
  phaseTimer: number;

  // ── Brute fields ──

  /** Time until Ground Slam is available again (ms). */
  slamCooldownTimer: number;
  /** Time until Charge is available again (ms). */
  chargeCooldownTimer: number;

  /** Locked charge direction (unit vector X). */
  chargeVx: number;
  /** Locked charge direction (unit vector Y). */
  chargeVy: number;
  /** Distance traveled during current charge (px). */
  chargeDistanceTraveled: number;

  /** Whether the boss has entered permanent enrage. */
  enraged: boolean;
  /** Original speed before enrage boost (px/s). */
  baseSpeed: number;

  // ── Brute config (copied from zombies.json at spawn) ──

  slamRadius: number;
  slamDamage: number;
  slamCooldownMs: number;
  slamWindupMs: number;
  chargeCooldownMs: number;
  chargeWindupMs: number;
  chargeSpeedMultiplier: number;
  chargeDamage: number;
  chargeHpThreshold: number;
  enrageHpThreshold: number;
  enrageSpeedMultiplier: number;

  // ── Necromancer fields ──

  /** Time until next summon is available (ms). */
  summonCooldownTimer: number;
  /** Time until next shadow bolt is available (ms). */
  boltCooldownTimer: number;
  /** Whether Phase Shift has been used (one-time ability). */
  phaseShiftUsed: boolean;

  // ── Necromancer config (copied from zombies.json at spawn) ──

  summonCooldownMs: number;
  summonCount: number;
  maxSummons: number;
  boltCooldownMs: number;
  boltSpeed: number;
  boltDamage: number;
  fleeDistance: number;
  preferredDistance: number;
  phaseShiftHpThreshold: number;
  phaseShiftDistance: number;

  // ── Hive Mind fields ──

  /** Current hive mind phase (1=normal, 2=tentacles, 3=frenzy). */
  hivemindPhase: 1 | 2 | 3;
  /** Cooldown timer for shockwave ability (ms). */
  shockwaveCooldownTimer: number;
  /** Cooldown timer for tentacle spawn ability (ms). */
  tentacleCooldownTimer: number;
  /** Cooldown timer for teleport ability (ms). */
  teleportCooldownTimer: number;
  /** Cooldown timer for mini-zombie spawns (ms). */
  miniZombieCooldownTimer: number;
  /** Telegraphed tentacle spawn points — filled at windup start, consumed at spawn. */
  pendingTentacles: PendingTentacle[];
  /** Active tentacle hazard zones: {x, y, radius, damageTimer, lifetime}. */
  tentacles: { x: number; y: number; radius: number; damageTimer: number; lifetime: number }[];
  /** Active poison cloud zones: {x, y, radius, damageTimer, lifetime}. */
  poisonClouds: { x: number; y: number; radius: number; damageTimer: number; lifetime: number }[];

  // ── Hive Mind config (copied from zombies.json at spawn) ──

  shockwaveRadius: number;
  shockwaveDamage: number;
  shockwaveCooldownMs: number;
  shockwaveWindupMs: number;
  tentacleCount: number;
  tentacleCooldownMs: number;
  tentacleRadius: number;
  tentacleDamage: number;
  tentacleDurationMs: number;
  tentacleWindupMs: number;
  phase2HpThreshold: number;
  phase3HpThreshold: number;
  teleportCooldownMs: number;
  teleportDistance: number;
  poisonRadius: number;
  poisonDamage: number;
  poisonDurationMs: number;
  miniZombieCount: number;
  miniZombieCooldownMs: number;
}

export const BossStateStore = new ComponentStore<BossState>();

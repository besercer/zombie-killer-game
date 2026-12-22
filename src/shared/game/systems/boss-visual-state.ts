import type { BossAIPhase, BossState, PendingTentacle } from '../components/boss-state';

/**
 * Shared boss-ability timings (ms/px). Single source of truth for the AI
 * system AND telegraph rendering — keeps behavior and visuals in sync.
 */
export const SUMMON_PAUSE_MS = 600;
export const TELEPORT_WINDUP_MS = 300;
export const CHARGE_MAX_DISTANCE = 400;
export const PHASE_SHIFT_INVULN_MS = 500;

/** Half-width padding added around the boss body for the charge lane (px). */
const CHARGE_LANE_PADDING = 8;

/** Spawn-ring radius used by the necromancer summon (px) — telegraph matches it. */
export const SUMMON_RING_RADIUS = 120;

export type TelegraphKind = 'slam' | 'shockwave' | 'charge' | 'tentacle' | 'summon' | 'teleport';

/** Pure visual descriptor of a telegraphed boss ability (no Pixi). */
export interface TelegraphVisual {
  kind: TelegraphKind;
  /** Windup progress: 0 = just started, 1 = impact imminent. */
  progress: number;
  x: number;
  y: number;
  /** Impact radius (slam/shockwave/summon/teleport); boss size for charge. */
  radius: number;
  /** Charge lane direction (unit vector) — charge only. */
  dirX?: number;
  dirY?: number;
  /** Charge lane length (px) — charge only. */
  length?: number;
  /** Charge lane width (px) — charge only. */
  width?: number;
  /** Telegraphed tentacle spawn points — tentacle only. */
  points?: PendingTentacle[];
}

/** Active boss-made hazard zone (tentacle field / poison cloud). */
export interface HazardZoneVisual {
  kind: 'poison' | 'tentacle';
  x: number;
  y: number;
  radius: number;
  /** Remaining lifetime fraction 0..1 — drives alpha fade. */
  remaining: number;
}

/**
 * Renderable boss state — built identically by SP renderers (from
 * BossStateStore) and the server snapshot builder (MP), so multiplayer
 * clients see the exact same telegraphs and hazards.
 */
export interface BossVisual {
  entityId: number;
  bossType: string;
  aiPhase: BossAIPhase;
  hivemindPhase?: 1 | 2 | 3;
  enraged: boolean;
  /** Necromancer phase-shift progress 0→1 (drives the invuln transparency). */
  phaseShiftProgress?: number;
  telegraph: TelegraphVisual | null;
  hazards: HazardZoneVisual[];
}

function windupProgress(timerMs: number, durationMs: number): number {
  if (durationMs <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - timerMs / durationMs));
}

function lifetimeFraction(lifetimeMs: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  return Math.min(1, Math.max(0, lifetimeMs / durationMs));
}

function buildTelegraph(boss: BossState, x: number, y: number, size: number): TelegraphVisual | null {
  switch (boss.aiPhase) {
    case 'SLAM_WINDUP':
      return {
        kind: 'slam',
        progress: windupProgress(boss.phaseTimer, boss.slamWindupMs),
        x, y,
        radius: boss.slamRadius,
      };
    case 'SHOCKWAVE_WINDUP':
      return {
        kind: 'shockwave',
        progress: windupProgress(boss.phaseTimer, boss.shockwaveWindupMs),
        x, y,
        radius: boss.shockwaveRadius,
      };
    case 'CHARGE_WINDUP':
      return {
        kind: 'charge',
        progress: windupProgress(boss.phaseTimer, boss.chargeWindupMs),
        x, y,
        radius: size,
        dirX: boss.chargeVx,
        dirY: boss.chargeVy,
        length: CHARGE_MAX_DISTANCE,
        width: 2 * (size + CHARGE_LANE_PADDING),
      };
    case 'TENTACLE_WINDUP':
      return {
        kind: 'tentacle',
        progress: windupProgress(boss.phaseTimer, boss.tentacleWindupMs),
        x, y,
        radius: boss.tentacleRadius,
        points: boss.pendingTentacles.map((p) => ({ ...p })),
      };
    case 'SUMMON':
      return {
        kind: 'summon',
        progress: windupProgress(boss.phaseTimer, SUMMON_PAUSE_MS),
        x, y,
        radius: SUMMON_RING_RADIUS,
      };
    case 'TELEPORT':
      return {
        kind: 'teleport',
        progress: windupProgress(boss.phaseTimer, TELEPORT_WINDUP_MS),
        x, y,
        radius: boss.poisonRadius,
      };
    default:
      return null;
  }
}

/**
 * Build the pure visual descriptor for a boss entity.
 *
 * @param entityId - Entity id (server id when built for snapshots).
 * @param bossType - Zombie type string ('brute' | 'necromancer' | 'hivemind').
 * @param boss - The boss AI state component.
 * @param transform - Current boss position.
 * @param size - Boss body radius (px) — used for the charge lane width.
 */
export function buildBossVisual(
  entityId: number,
  bossType: string,
  boss: BossState,
  transform: { x: number; y: number },
  size: number,
): BossVisual {
  const hazards: HazardZoneVisual[] = [];
  for (const t of boss.tentacles) {
    hazards.push({
      kind: 'tentacle',
      x: t.x, y: t.y,
      radius: t.radius,
      remaining: lifetimeFraction(t.lifetime, boss.tentacleDurationMs),
    });
  }
  for (const c of boss.poisonClouds) {
    hazards.push({
      kind: 'poison',
      x: c.x, y: c.y,
      radius: c.radius,
      remaining: lifetimeFraction(c.lifetime, boss.poisonDurationMs),
    });
  }

  const visual: BossVisual = {
    entityId,
    bossType,
    aiPhase: boss.aiPhase,
    enraged: boss.enraged,
    telegraph: buildTelegraph(boss, transform.x, transform.y, size),
    hazards,
  };
  if (bossType === 'hivemind') {
    visual.hivemindPhase = boss.hivemindPhase;
  }
  if (boss.aiPhase === 'PHASE_SHIFT') {
    visual.phaseShiftProgress = windupProgress(boss.phaseTimer, PHASE_SHIFT_INVULN_MS);
  }
  return visual;
}

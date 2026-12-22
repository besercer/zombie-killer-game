/**
 * Progression repository — CRUD for the player_progression table.
 *
 * Only XP is persisted. Rank and unlocks are always derived from the
 * progression config via the shared xp-calculator.
 */

import type Database from 'better-sqlite3';

import { progressionConfig } from '../../shared/config';

export interface PlayerProgression {
  userId: number;
  xp: number;
  runsCounted: number;
  updatedAt: string;
}

/** Read a user's progression row, or null if they never earned XP. */
export function getProgression(db: Database.Database, userId: number): PlayerProgression | null {
  const row = db
    .prepare('SELECT user_id, xp, runs_counted, updated_at FROM player_progression WHERE user_id = ?')
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    userId: row['user_id'] as number,
    xp: row['xp'] as number,
    runsCounted: row['runs_counted'] as number,
    updatedAt: row['updated_at'] as string,
  };
}

/**
 * Add XP earned by a single run (transactional upsert).
 * xpGained is clamped to [0, xpRules.maxXpPerRun] — the server never
 * trusts a pre-computed value above the per-run cap.
 */
export function addRunXp(db: Database.Database, userId: number, xpGained: number): PlayerProgression {
  const clamped = Math.min(
    Math.max(0, Math.floor(Number.isFinite(xpGained) ? xpGained : 0)),
    progressionConfig.xpRules.maxXpPerRun,
  );

  const apply = db.transaction((uid: number, gained: number) => {
    db.prepare(
      `INSERT INTO player_progression (user_id, xp, runs_counted, updated_at)
       VALUES (?, ?, 1, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         xp = xp + excluded.xp,
         runs_counted = runs_counted + 1,
         updated_at = datetime('now')`,
    ).run(uid, gained);
  });
  apply(userId, clamped);

  const row = getProgression(db, userId);
  if (!row) throw new Error(`addRunXp: progression row missing after upsert for user ${String(userId)}`);
  return row;
}

/**
 * Count daily challenges completed today that have NOT yet been counted
 * towards XP. "Not counted" = completed after the last XP grant
 * (player_progression.updated_at). Ensures each completion is rewarded
 * exactly once, no matter how many runs follow.
 */
export function countNewChallengeCompletions(
  db: Database.Database,
  userId: number,
  date: string,
  sinceUpdatedAt: string | null,
): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM daily_challenge_progress
       WHERE user_id = ? AND challenge_date = ? AND completed = 1
         AND completed_at IS NOT NULL
         AND (? IS NULL OR datetime(completed_at) > datetime(?))`,
    )
    .get(userId, date, sinceUpdatedAt, sinceUpdatedAt) as { c: number };
  return row.c;
}

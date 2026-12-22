/**
 * Challenge repository — CRUD for daily_challenge_progress table.
 */

import type Database from 'better-sqlite3';

export interface ChallengeProgress {
  id: number;
  userId: number;
  challengeId: string;
  challengeDate: string;
  progress: number;
  completed: boolean;
  streakDays: number;
  completedAt: string | null;
}

/**
 * Get today's challenge progress for a user (all 3 challenges).
 */
export function getTodayProgress(db: Database.Database, userId: number, date: string): ChallengeProgress[] {
  const stmt = db.prepare(`
    SELECT * FROM daily_challenge_progress
    WHERE user_id = ? AND challenge_date = ?
  `);
  return (stmt.all(userId, date) as Record<string, unknown>[]).map(mapRow);
}

/**
 * Upsert challenge progress. Creates or updates the progress row.
 */
export function upsertChallengeProgress(
  db: Database.Database,
  userId: number,
  challengeId: string,
  date: string,
  progress: number,
  completed: boolean,
): ChallengeProgress {
  const completedAt = completed ? new Date().toISOString() : null;

  // Get previous streak for this challenge
  const prev = db.prepare(`
    SELECT streak_days FROM daily_challenge_progress
    WHERE user_id = ? AND challenge_id = ? AND challenge_date = date(?, '-1 day') AND completed = 1
  `).get(userId, challengeId, date) as { streak_days: number } | undefined;

  const streakDays = completed ? (prev ? prev.streak_days + 1 : 1) : 0;

  db.prepare(`
    INSERT INTO daily_challenge_progress
      (user_id, challenge_id, challenge_date, progress, completed, streak_days, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, challenge_id, challenge_date) DO UPDATE SET
      progress = excluded.progress,
      completed = excluded.completed,
      streak_days = excluded.streak_days,
      completed_at = COALESCE(completed_at, excluded.completed_at)
  `).run(userId, challengeId, date, progress, completed ? 1 : 0, streakDays, completedAt);

  const row = db.prepare(`
    SELECT * FROM daily_challenge_progress
    WHERE user_id = ? AND challenge_id = ? AND challenge_date = ?
  `).get(userId, challengeId, date);

  return mapRow(row);
}

/**
 * Get a user's maximum streak for any challenge.
 */
export function getMaxStreak(db: Database.Database, userId: number): number {
  const row = db.prepare(`
    SELECT MAX(streak_days) as max_streak FROM daily_challenge_progress
    WHERE user_id = ? AND completed = 1
  `).get(userId) as { max_streak: number | null };
  return row.max_streak ?? 0;
}

function mapRow(row: unknown): ChallengeProgress {
  const r = row as Record<string, unknown>;
  return {
    id: r['id'] as number,
    userId: r['user_id'] as number,
    challengeId: r['challenge_id'] as string,
    challengeDate: r['challenge_date'] as string,
    progress: r['progress'] as number,
    completed: Boolean(r['completed']),
    streakDays: r['streak_days'] as number,
    completedAt: (r['completed_at'] as string | null) ?? null,
  };
}

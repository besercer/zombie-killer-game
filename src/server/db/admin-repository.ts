/**
 * Admin repository — statistics and management queries.
 */
import type Database from 'better-sqlite3';

export interface ServerOverview {
  totalUsers: number;
  totalGames: number;
  totalKills: number;
  gamesLast24h: number;
  activeSessions: number;
}

export interface DailyActivity {
  date: string;
  games: number;
  kills: number;
}

export interface AdminUser {
  id: number;
  username: string;
  role: string;
  createdAt: string;
  lastLogin: string | null;
  isBanned: boolean;
}

export interface DifficultyDistribution {
  difficulty: string;
  count: number;
  percentage: number;
}

/** Get server overview stats. */
export function getServerOverview(db: Database.Database): ServerOverview {
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const gameCount = (
    db.prepare('SELECT COALESCE(SUM(total_games), 0) as c FROM game_stats').get() as { c: number }
  ).c;
  const killCount = (
    db.prepare('SELECT COALESCE(SUM(total_kills), 0) as c FROM game_stats').get() as { c: number }
  ).c;

  // Games in last 24h from highscores
  const recent = (
    db
      .prepare("SELECT COUNT(*) as c FROM highscores WHERE created_at >= datetime('now', '-1 day')")
      .get() as { c: number }
  ).c;

  // Active sessions (created in last hour)
  let activeSessions = 0;
  try {
    activeSessions = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM sessions WHERE created_at >= datetime('now', '-1 hour')",
        )
        .get() as { c: number }
    ).c;
  } catch {
    // sessions table may not exist in some migration states
  }

  return {
    totalUsers: userCount,
    totalGames: gameCount,
    totalKills: killCount,
    gamesLast24h: recent,
    activeSessions,
  };
}

/** Get daily activity for the last N days. */
export function getDailyActivity(db: Database.Database, days = 14): DailyActivity[] {
  try {
    const rows = db
      .prepare(
        `
      SELECT date(created_at) as date, COUNT(*) as games, COALESCE(SUM(kills), 0) as kills
      FROM highscores
      WHERE created_at >= datetime('now', '-${String(days)} days')
      GROUP BY date(created_at)
      ORDER BY date(created_at) ASC
    `,
      )
      .all() as { date: string; games: number; kills: number }[];
    return rows.map((r) => ({ date: r.date, games: r.games, kills: r.kills }));
  } catch {
    return [];
  }
}

/** Get all users for admin list. */
export function getAdminUsers(db: Database.Database, limit = 100): AdminUser[] {
  try {
    const rows = db
      .prepare(
        `
      SELECT id, username, COALESCE(role, 'player') as role, created_at
      FROM users
      ORDER BY created_at DESC
      LIMIT ?
    `,
      )
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: r['id'] as number,
      username: r['username'] as string,
      role: r['role'] as string,
      createdAt: r['created_at'] as string,
      lastLogin: null,
      isBanned: false,
    }));
  } catch {
    return [];
  }
}

/** Get difficulty distribution from highscores. */
export function getDifficultyDistribution(db: Database.Database): DifficultyDistribution[] {
  try {
    const total = (db.prepare('SELECT COUNT(*) as c FROM highscores').get() as { c: number }).c;
    if (total === 0) return [];
    const rows = db
      .prepare(
        `
      SELECT COALESCE(difficulty, 'normal') as difficulty, COUNT(*) as count
      FROM highscores
      GROUP BY difficulty
      ORDER BY count DESC
    `,
      )
      .all() as { difficulty: string; count: number }[];
    return rows.map((r) => ({
      difficulty: r.difficulty,
      count: r.count,
      percentage: Math.round((r.count / total) * 100),
    }));
  } catch {
    return [];
  }
}

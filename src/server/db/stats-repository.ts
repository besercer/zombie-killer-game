/**
 * Game stats repository — aggregated career statistics per player.
 *
 * Uses UPSERT (INSERT ... ON CONFLICT UPDATE) for atomic updates.
 * All queries use parameterized prepared statements.
 */

import type Database from 'better-sqlite3';

interface GameStatsEntry {
  id: number;
  nickname: string;
  totalGames: number;
  totalKills: number;
  totalDeaths: number;
  totalBossKills: number;
  bestWave: number;
  bestKills: number;
  totalPlaytimeSeconds: number;
  userId: number | null;
  updatedAt: string;
}

export interface GameResult {
  kills: number;
  bossKills: number;
  deaths: number;
  wave: number;
  durationSeconds: number;
}

/**
 * Insert or update game stats for a player.
 * Increments counters and updates bests if exceeded.
 */
export function upsertGameStats(
  db: Database.Database,
  nickname: string,
  result: GameResult,
  userId?: number | null,
): GameStatsEntry {
  const stmt = db.prepare(`
    INSERT INTO game_stats (nickname, total_games, total_kills, total_deaths, total_boss_kills, best_wave, best_kills, total_playtime_seconds, user_id, updated_at)
    VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(nickname) DO UPDATE SET
      total_games = total_games + 1,
      total_kills = total_kills + ?,
      total_deaths = total_deaths + ?,
      total_boss_kills = total_boss_kills + ?,
      best_wave = MAX(best_wave, ?),
      best_kills = MAX(best_kills, ?),
      total_playtime_seconds = total_playtime_seconds + ?,
      user_id = COALESCE(?, user_id),
      updated_at = datetime('now')
  `);

  stmt.run(
    nickname,
    // INSERT values
    result.kills,
    result.deaths,
    result.bossKills,
    result.wave,
    result.kills,
    result.durationSeconds,
    userId ?? null,
    // UPDATE values (same order as SET clauses)
    result.kills,
    result.deaths,
    result.bossKills,
    result.wave,
    result.kills,
    result.durationSeconds,
    userId ?? null,
  );

  const entry = getGameStats(db, nickname);
  if (!entry) throw new Error(`Failed to upsert stats for ${nickname}`);
  return entry;
}

/**
 * Get career stats for a specific player. Returns null if not found.
 */
export function getGameStats(db: Database.Database, nickname: string): GameStatsEntry | null {
  const stmt = db.prepare('SELECT * FROM game_stats WHERE nickname = ?');
  const row = stmt.get(nickname) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapRow(row);
}

/**
 * Get top players sorted by a specific column.
 */
export function getTopPlayers(
  db: Database.Database,
  sortBy: 'best_wave' | 'total_kills' | 'total_games' = 'best_wave',
  limit = 100,
): GameStatsEntry[] {
  // Whitelist sortBy to prevent SQL injection
  const allowedColumns = ['best_wave', 'total_kills', 'total_games'] as const;
  const column = allowedColumns.includes(sortBy) ? sortBy : 'best_wave';

  const stmt = db.prepare(`
    SELECT * FROM game_stats
    ORDER BY ${column} DESC
    LIMIT ?
  `);
  return (stmt.all(limit) as Record<string, unknown>[]).map(mapRow);
}

/**
 * Claim unclaimed game stats that match a nickname by setting their user_id.
 * Only updates rows where user_id IS NULL.
 * Returns the number of rows updated.
 */
export function claimStatsByNickname(db: Database.Database, nickname: string, userId: number): number {
  const stmt = db.prepare(`
    UPDATE game_stats
    SET user_id = ?
    WHERE nickname = ? COLLATE NOCASE AND user_id IS NULL
  `);
  const result = stmt.run(userId, nickname);
  return result.changes;
}

/**
 * Map a raw database row to a typed GameStatsEntry.
 */
function mapRow(row: Record<string, unknown>): GameStatsEntry {
  return {
    id: row['id'] as number,
    nickname: row['nickname'] as string,
    totalGames: row['total_games'] as number,
    totalKills: row['total_kills'] as number,
    totalDeaths: row['total_deaths'] as number,
    totalBossKills: row['total_boss_kills'] as number,
    bestWave: row['best_wave'] as number,
    bestKills: row['best_kills'] as number,
    totalPlaytimeSeconds: row['total_playtime_seconds'] as number,
    userId: (row['user_id'] as number | null) ?? null,
    updatedAt: row['updated_at'] as string,
  };
}

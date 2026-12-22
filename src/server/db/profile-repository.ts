/**
 * Profile repository — aggregates user profile data from multiple tables.
 *
 * Combines game_stats, highscores, and users tables to produce a rich
 * player profile view. All queries use parameterized prepared statements.
 */

import type Database from 'better-sqlite3';

export interface ProfileData {
  nickname: string;
  userId: number | null;
  memberSince: string | null;
  /** Career stats */
  totalGames: number;
  totalKills: number;
  totalDeaths: number;
  totalBossKills: number;
  bestWave: number;
  bestKills: number;
  totalPlaytimeSeconds: number;
  /** Computed */
  avgAccuracy: number;
  favoriteClass: string;
  /** Last 10 highscores */
  recentGames: RecentGame[];
}

export interface RecentGame {
  wave: number;
  kills: number;
  accuracy: number;
  characterClass: string;
  difficulty: string;
  createdAt: string;
}

/**
 * Fetch aggregated profile data for a player by nickname.
 * Returns null if no game_stats row exists for that nickname.
 */
export function getProfile(db: Database.Database, nickname: string): ProfileData | null {
  const statsStmt = db.prepare('SELECT * FROM game_stats WHERE nickname = ? COLLATE NOCASE');
  const statsRow = statsStmt.get(nickname) as Record<string, unknown> | undefined;
  if (!statsRow) return null;

  // Get member since date from the users table if the nickname is linked to an account.
  let memberSince: string | null = null;
  const linkedUserId = (statsRow['user_id'] as number | null) ?? null;
  if (linkedUserId !== null) {
    const userStmt = db.prepare('SELECT created_at FROM users WHERE id = ?');
    const user = userStmt.get(linkedUserId) as Record<string, unknown> | undefined;
    memberSince = user !== undefined ? (user['created_at'] as string | null) ?? null : null;
  }

  // Recent games (last 10, newest first).
  const recentStmt = db.prepare(
    `SELECT wave, kills, accuracy, character_class, difficulty, created_at
       FROM highscores
      WHERE nickname = ? COLLATE NOCASE
      ORDER BY created_at DESC
      LIMIT 10`,
  );
  const recentRows = recentStmt.all(nickname) as Record<string, unknown>[];
  const recentGames: RecentGame[] = recentRows.map((row) => ({
    wave: row['wave'] as number,
    kills: row['kills'] as number,
    accuracy: Math.round((row['accuracy'] as number) * 100), // stored as 0-1 float → convert to 0-100 int
    characterClass: (row['character_class'] as string | undefined) ?? 'soldier',
    difficulty: (row['difficulty'] as string | undefined) ?? 'normal',
    createdAt: row['created_at'] as string,
  }));

  // Average accuracy and favorite class from all games.
  const allGamesStmt = db.prepare(
    'SELECT accuracy, character_class FROM highscores WHERE nickname = ? COLLATE NOCASE',
  );
  const allGames = allGamesStmt.all(nickname) as Record<string, unknown>[];

  let avgAccuracy = 0;
  const classCounts: Record<string, number> = {};

  if (allGames.length > 0) {
    const totalAccuracy = allGames.reduce((sum, g) => sum + (g['accuracy'] as number), 0);
    avgAccuracy = Math.round((totalAccuracy / allGames.length) * 100); // convert 0-1 float to 0-100 int

    for (const g of allGames) {
      const cls = (g['character_class'] as string | undefined) ?? 'soldier';
      classCounts[cls] = (classCounts[cls] ?? 0) + 1;
    }
  }

  const favoriteClass =
    Object.entries(classCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'soldier';

  return {
    nickname: statsRow['nickname'] as string,
    userId: linkedUserId,
    memberSince,
    totalGames: statsRow['total_games'] as number,
    totalKills: statsRow['total_kills'] as number,
    totalDeaths: statsRow['total_deaths'] as number,
    totalBossKills: statsRow['total_boss_kills'] as number,
    bestWave: statsRow['best_wave'] as number,
    bestKills: statsRow['best_kills'] as number,
    totalPlaytimeSeconds: statsRow['total_playtime_seconds'] as number,
    avgAccuracy,
    favoriteClass,
    recentGames,
  };
}

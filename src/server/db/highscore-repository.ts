/**
 * Highscore repository — CRUD operations for the highscores table.
 *
 * All queries use parameterized prepared statements (no SQL injection).
 */

import type Database from 'better-sqlite3';

interface HighscoreEntry {
  id: number;
  nickname: string;
  wave: number;
  kills: number;
  bossKills: number;
  accuracy: number;
  damagDealt: number;
  durationSeconds: number;
  playerCount: number;
  userId: number | null;
  createdAt: string;
  characterClass: string;
  difficulty: string;
}

export interface NewHighscore {
  nickname: string;
  wave: number;
  kills: number;
  bossKills: number;
  accuracy: number;
  damageDealt: number;
  durationSeconds: number;
  playerCount: number;
  userId?: number | null;
  characterClass?: string;
  difficulty?: string;
}

export interface HighscoreFilter {
  difficulty?: string;
  characterClass?: string;
  period?: 'week' | 'month' | 'alltime';
  limit?: number;
}

/**
 * Insert a new highscore entry. Returns the inserted row.
 */
export function insertHighscore(db: Database.Database, entry: NewHighscore): HighscoreEntry {
  const stmt = db.prepare(`
    INSERT INTO highscores (nickname, wave, kills, boss_kills, accuracy, damage_dealt, duration_seconds, player_count, user_id, character_class, difficulty)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    entry.nickname,
    entry.wave,
    entry.kills,
    entry.bossKills,
    entry.accuracy,
    entry.damageDealt,
    entry.durationSeconds,
    entry.playerCount,
    entry.userId ?? null,
    entry.characterClass ?? 'soldier',
    entry.difficulty ?? 'normal',
  );

  return getHighscoreById(db, Number(result.lastInsertRowid));
}

/**
 * Get a single highscore by ID.
 */
function getHighscoreById(db: Database.Database, id: number): HighscoreEntry {
  const stmt = db.prepare('SELECT * FROM highscores WHERE id = ?');
  return mapRow(stmt.get(id));
}

/**
 * Get top highscores, sorted by wave DESC then kills DESC.
 */
export function getTopHighscores(db: Database.Database, limit = 100): HighscoreEntry[] {
  const stmt = db.prepare(`
    SELECT * FROM highscores
    ORDER BY wave DESC, kills DESC
    LIMIT ?
  `);
  return (stmt.all(limit) as Record<string, unknown>[]).map(mapRow);
}

/**
 * Get top highscores with optional filters (difficulty, class, time period).
 * Uses parameterized queries — no string interpolation of user input.
 */
export function getTopHighscoresFiltered(db: Database.Database, filter: HighscoreFilter): HighscoreEntry[] {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.difficulty) {
    conditions.push('difficulty = ?');
    params.push(filter.difficulty);
  }

  if (filter.characterClass) {
    conditions.push('character_class = ?');
    params.push(filter.characterClass);
  }

  if (filter.period === 'week') {
    conditions.push("created_at > datetime('now', '-7 days')");
  } else if (filter.period === 'month') {
    conditions.push("created_at > datetime('now', '-30 days')");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const stmt = db.prepare(`
    SELECT * FROM highscores
    ${where}
    ORDER BY wave DESC, kills DESC
    LIMIT ?
  `);

  return (stmt.all(...params, filter.limit ?? 100) as Record<string, unknown>[]).map(mapRow);
}

/**
 * Get highscores for a specific nickname.
 */
export function getHighscoresByNickname(db: Database.Database, nickname: string): HighscoreEntry[] {
  const stmt = db.prepare(`
    SELECT * FROM highscores
    WHERE nickname = ?
    ORDER BY wave DESC, kills DESC
  `);
  return (stmt.all(nickname) as Record<string, unknown>[]).map(mapRow);
}

/**
 * Get total number of highscore entries.
 */
export function getHighscoreCount(db: Database.Database): number {
  const stmt = db.prepare('SELECT COUNT(*) as count FROM highscores');
  const row = stmt.get() as { count: number };
  return row.count;
}

/**
 * Claim unclaimed highscores that match a nickname by setting their user_id.
 * Only updates rows where user_id IS NULL.
 * Returns the number of rows updated.
 */
export function claimHighscoresByNickname(db: Database.Database, nickname: string, userId: number): number {
  const stmt = db.prepare(`
    UPDATE highscores
    SET user_id = ?
    WHERE nickname = ? COLLATE NOCASE AND user_id IS NULL
  `);
  const result = stmt.run(userId, nickname);
  return result.changes;
}

/**
 * Map a raw database row to a typed HighscoreEntry.
 */
function mapRow(row: unknown): HighscoreEntry {
  const r = row as Record<string, unknown>;
  return {
    id: r['id'] as number,
    nickname: r['nickname'] as string,
    wave: r['wave'] as number,
    kills: r['kills'] as number,
    bossKills: r['boss_kills'] as number,
    accuracy: r['accuracy'] as number,
    damagDealt: r['damage_dealt'] as number,
    durationSeconds: r['duration_seconds'] as number,
    playerCount: r['player_count'] as number,
    userId: (r['user_id'] as number | null) ?? null,
    createdAt: r['created_at'] as string,
    characterClass: (r['character_class'] as string | undefined) ?? 'soldier',
    difficulty: (r['difficulty'] as string | undefined) ?? 'normal',
  };
}

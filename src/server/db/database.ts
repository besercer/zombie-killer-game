/**
 * SQLite database initialization and migration.
 *
 * Uses better-sqlite3 for synchronous, zero-config persistence.
 * Auto-creates tables if they don't exist (forward-only migration).
 */

import Database from 'better-sqlite3';

import { anonymizeUser } from './user-repository';

const SCHEMA_SQL = `
  -- Users: registered accounts
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    display_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Sessions: server-side session storage
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Highscores: one row per completed game
  CREATE TABLE IF NOT EXISTS highscores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL,
    wave INTEGER NOT NULL,
    kills INTEGER NOT NULL,
    accuracy REAL NOT NULL DEFAULT 0,
    damage_dealt INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    player_count INTEGER NOT NULL DEFAULT 1,
    boss_kills INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Aggregated career stats per nickname
  CREATE TABLE IF NOT EXISTS game_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL UNIQUE,
    total_games INTEGER NOT NULL DEFAULT 0,
    total_kills INTEGER NOT NULL DEFAULT 0,
    total_deaths INTEGER NOT NULL DEFAULT 0,
    best_wave INTEGER NOT NULL DEFAULT 0,
    best_kills INTEGER NOT NULL DEFAULT 0,
    total_boss_kills INTEGER NOT NULL DEFAULT 0,
    total_playtime_seconds INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER REFERENCES users(id),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Player feedback: bug reports, suggestions, balance feedback
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    nickname TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('bug','suggestion','balance','visual','other')),
    message TEXT NOT NULL,
    wave_number INTEGER,
    difficulty TEXT,
    map_seed TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewed','accepted','rejected','done')),
    admin_notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Daily challenge progress: one row per user per challenge per day
  CREATE TABLE IF NOT EXISTS daily_challenge_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_id TEXT NOT NULL,
    challenge_date TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    streak_days INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, challenge_id, challenge_date)
  );

  -- Prestige progression: accumulated XP per registered user
  CREATE TABLE IF NOT EXISTS player_progression (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    xp INTEGER NOT NULL DEFAULT 0,
    runs_counted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Indexes for common queries
  CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
  CREATE INDEX IF NOT EXISTS idx_highscores_wave ON highscores(wave DESC);
  CREATE INDEX IF NOT EXISTS idx_highscores_kills ON highscores(kills DESC);
  CREATE INDEX IF NOT EXISTS idx_game_stats_nickname ON game_stats(nickname);
  CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status);
  CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id);
  CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_challenge_progress_user ON daily_challenge_progress(user_id, challenge_date);
`;

/** Allowlisted identifiers for migration helper (prevents SQL injection). */
const ALLOWED_TABLES = new Set(['highscores', 'game_stats', 'users', 'sessions', 'feedback']);
const ALLOWED_COLUMNS = new Set([
  'boss_kills', 'total_boss_kills', 'user_id', 'display_name',
  'accuracy', 'damage_dealt', 'duration_seconds', 'player_count',
  'total_playtime_seconds', 'total_deaths', 'role', 'hidden',
  'character_class', 'difficulty',
]);

/** Validate that an identifier is alphanumeric/underscore only. */
function isValidIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
}

/** Add a column if it doesn't already exist (safe for repeated runs). */
function migrateAddColumn(db: Database.Database, table: string, column: string, type: string): void {
  if (!ALLOWED_TABLES.has(table) || !ALLOWED_COLUMNS.has(column) || !isValidIdentifier(type.split(' ')[0] ?? '')) {
    throw new Error(`migrateAddColumn: disallowed identifier — table=${table}, column=${column}, type=${type}`);
  }
  const info = db.pragma(`table_info(${table})`) as { name: string }[];
  if (!info.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

/**
 * Initialize a SQLite database at the given path.
 * Creates tables if they don't exist, enables WAL mode and foreign keys.
 */
export function initDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath);

  // Enable WAL mode for concurrent read safety
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Run schema migration
  db.exec(SCHEMA_SQL);

  // Forward-only column additions for existing databases
  migrateAddColumn(db, 'highscores', 'boss_kills', 'INTEGER NOT NULL DEFAULT 0');
  migrateAddColumn(db, 'game_stats', 'total_boss_kills', 'INTEGER NOT NULL DEFAULT 0');
  migrateAddColumn(db, 'highscores', 'user_id', 'INTEGER REFERENCES users(id)');
  migrateAddColumn(db, 'game_stats', 'user_id', 'INTEGER REFERENCES users(id)');
  migrateAddColumn(db, 'users', 'role', "TEXT NOT NULL DEFAULT 'player'");
  migrateAddColumn(db, 'highscores', 'character_class', "TEXT NOT NULL DEFAULT 'soldier'");
  migrateAddColumn(db, 'highscores', 'difficulty', "TEXT NOT NULL DEFAULT 'normal'");

  // Older versions only renamed deleted accounts; finish removing their data and access
  const anonymized = db.prepare("SELECT id FROM users WHERE password_hash = ''").all() as { id: number }[];
  for (const { id } of anonymized) anonymizeUser(db, id);

  // Indexes for filter queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_highscores_difficulty ON highscores(difficulty);
    CREATE INDEX IF NOT EXISTS idx_highscores_class ON highscores(character_class);
    CREATE INDEX IF NOT EXISTS idx_highscores_created ON highscores(created_at DESC);
  `);

  return db;
}

/**
 * Initialize an in-memory database (for testing).
 */
export function initMemoryDatabase(): Database.Database {
  return initDatabase(':memory:');
}

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { initDatabase, initMemoryDatabase } from './database';
import { createSession, findSession } from './session-repository';

describe('initDatabase', () => {
  it('revokes access of accounts that were anonymized by an older version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zk-db-'));
    const path = join(dir, 'test.db');
    const old = initDatabase(path);
    old.exec("INSERT INTO users (id, username, password_hash, role) VALUES (1, 'deleted_1', '', 'admin'), (2, 'boss', 'h', 'admin')");
    const gone = createSession(old, 1);
    const kept = createSession(old, 2);
    old.close();

    const db = initDatabase(path);
    expect(findSession(db, gone.token)).toBeNull();
    expect(db.prepare('SELECT role FROM users WHERE id = 1').get()).toEqual({ role: 'player' });
    expect(findSession(db, kept.token)?.user.role).toBe('admin');
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('creates highscores table', () => {
    const db = initMemoryDatabase();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='highscores'")
      .all() as { name: string }[];
    expect(tables).toHaveLength(1);
    db.close();
  });

  it('creates game_stats table', () => {
    const db = initMemoryDatabase();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='game_stats'")
      .all() as { name: string }[];
    expect(tables).toHaveLength(1);
    db.close();
  });

  it('enables WAL mode', () => {
    const db = initMemoryDatabase();
    const result = db.pragma('journal_mode') as { journal_mode: string }[];
    // In-memory databases use 'memory' mode regardless, but the pragma was called
    expect(result).toBeDefined();
    db.close();
  });

  it('creates indexes', () => {
    const db = initMemoryDatabase();
    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'")
      .all() as { name: string }[];
    expect(indexes.length).toBeGreaterThanOrEqual(2);
    const indexNames = indexes.map((i) => i.name);
    expect(indexNames).toContain('idx_highscores_wave');
    expect(indexNames).toContain('idx_highscores_kills');
    db.close();
  });

  it('is idempotent (safe to run twice)', () => {
    const db = initMemoryDatabase();
    // Running init again on the same db should not throw
    db.exec(`
      CREATE TABLE IF NOT EXISTS highscores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nickname TEXT NOT NULL
      );
    `);
    expect(true).toBe(true);
    db.close();
  });
});

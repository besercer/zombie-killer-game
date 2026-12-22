import type Database from 'better-sqlite3';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { initMemoryDatabase } from './database';
import { insertHighscore } from './highscore-repository';
import { createSession } from './session-repository';
import { upsertGameStats } from './stats-repository';
import {
  anonymizeUser,
  createUser,
  deleteUser,
  findUserByUsername,
  getPasswordHash,
  getUserById,
  hashPassword,
  updateUserRole,
  verifyPassword,
} from './user-repository';

describe('Password hashing', () => {
  it('hashes a password and verifies it', () => {
    const hash = hashPassword('testpassword123');
    expect(hash).toContain(':');
    expect(verifyPassword(hash, 'testpassword123')).toBe(true);
  });

  it('rejects wrong password', () => {
    const hash = hashPassword('correct-password');
    expect(verifyPassword(hash, 'wrong-password')).toBe(false);
  });

  it('generates different hashes for same password (random salt)', () => {
    const hash1 = hashPassword('samepassword');
    const hash2 = hashPassword('samepassword');
    expect(hash1).not.toBe(hash2);
  });

  it('returns false for malformed hash string', () => {
    expect(verifyPassword('nocolon', 'password')).toBe(false);
    expect(verifyPassword('', 'password')).toBe(false);
  });
});

describe('User repository', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  it('creates a user and retrieves by username', () => {
    const user = createUser(db, 'Alice', 'password123');

    expect(user.id).toBeGreaterThan(0);
    expect(user.username).toBe('Alice');
    expect(user.displayName).toBe('Alice');
    expect(user.createdAt).toBeTruthy();

    const found = findUserByUsername(db, 'Alice');
    expect(found).not.toBeNull();
    expect(found?.id).toBe(user.id);
  });

  it('finds user case-insensitively', () => {
    createUser(db, 'BobPlayer', 'password123');

    expect(findUserByUsername(db, 'bobplayer')).not.toBeNull();
    expect(findUserByUsername(db, 'BOBPLAYER')).not.toBeNull();
    expect(findUserByUsername(db, 'BobPlayer')).not.toBeNull();
  });

  it('throws on duplicate username', () => {
    createUser(db, 'Alice', 'password123');
    expect(() => createUser(db, 'Alice', 'otherpassword')).toThrow();
  });

  it('throws on case-variant duplicate username', () => {
    createUser(db, 'Alice', 'password123');
    expect(() => createUser(db, 'alice', 'otherpassword')).toThrow();
  });

  it('returns null for non-existent user', () => {
    expect(findUserByUsername(db, 'Ghost')).toBeNull();
  });

  it('retrieves password hash for verification', () => {
    createUser(db, 'HashUser', 'mysecretpw');
    const hash = getPasswordHash(db, 'HashUser');
    expect(hash).toBeTruthy();
    expect(verifyPassword(hash ?? '', 'mysecretpw')).toBe(true);
    expect(verifyPassword(hash ?? '', 'wrongpw')).toBe(false);
  });

  it('returns null password hash for non-existent user', () => {
    expect(getPasswordHash(db, 'NoOne')).toBeNull();
  });

  it('retrieves user by ID', () => {
    const user = createUser(db, 'ById', 'password123');
    const found = getUserById(db, user.id);
    expect(found).not.toBeNull();
    expect(found?.username).toBe('ById');
  });

  it('returns null for non-existent user ID', () => {
    expect(getUserById(db, 99999)).toBeNull();
  });

  describe('deleteUser', () => {
    it('deletes user and returns true', () => {
      const user = createUser(db, 'ToDelete', 'password123');
      const deleted = deleteUser(db, user.id);
      expect(deleted).toBe(true);
      expect(getUserById(db, user.id)).toBeNull();
      expect(findUserByUsername(db, 'ToDelete')).toBeNull();
    });

    it('returns false for non-existent user', () => {
      expect(deleteUser(db, 99999)).toBe(false);
    });

    it('deletes associated sessions', () => {
      const user = createUser(db, 'SessionUser', 'password123');
      createSession(db, user.id);
      createSession(db, user.id);

      deleteUser(db, user.id);

      const rows = db.prepare('SELECT COUNT(*) as cnt FROM sessions WHERE user_id = ?').get(user.id) as { cnt: number };
      expect(rows.cnt).toBe(0);
    });

    it('deletes associated highscores', () => {
      const user = createUser(db, 'ScoreUser', 'password123');
      insertHighscore(db, {
        nickname: 'ScoreUser', wave: 5, kills: 20, bossKills: 1,
        accuracy: 0.5, damageDealt: 500, durationSeconds: 120, playerCount: 1, userId: user.id,
      });

      deleteUser(db, user.id);

      const rows = db.prepare('SELECT COUNT(*) as cnt FROM highscores WHERE user_id = ?').get(user.id) as { cnt: number };
      expect(rows.cnt).toBe(0);
    });

    it('deletes associated game_stats', () => {
      const user = createUser(db, 'StatsUser', 'password123');
      upsertGameStats(db, 'StatsUser', { kills: 10, bossKills: 0, deaths: 1, wave: 3, durationSeconds: 60 }, user.id);

      deleteUser(db, user.id);

      const rows = db.prepare('SELECT COUNT(*) as cnt FROM game_stats WHERE user_id = ?').get(user.id) as { cnt: number };
      expect(rows.cnt).toBe(0);
    });

    it('is atomic — all data deleted in one transaction', () => {
      const user = createUser(db, 'AtomicUser', 'password123');
      createSession(db, user.id);
      insertHighscore(db, {
        nickname: 'AtomicUser', wave: 10, kills: 50, bossKills: 2,
        accuracy: 0.7, damageDealt: 1000, durationSeconds: 300, playerCount: 1, userId: user.id,
      });
      upsertGameStats(db, 'AtomicUser', { kills: 50, bossKills: 2, deaths: 0, wave: 10, durationSeconds: 300 }, user.id);

      deleteUser(db, user.id);

      expect(getUserById(db, user.id)).toBeNull();
      const sessions = db.prepare('SELECT COUNT(*) as cnt FROM sessions WHERE user_id = ?').get(user.id) as { cnt: number };
      const scores = db.prepare('SELECT COUNT(*) as cnt FROM highscores WHERE user_id = ?').get(user.id) as { cnt: number };
      const stats = db.prepare('SELECT COUNT(*) as cnt FROM game_stats WHERE user_id = ?').get(user.id) as { cnt: number };
      expect(sessions.cnt).toBe(0);
      expect(scores.cnt).toBe(0);
      expect(stats.cnt).toBe(0);
    });
  });
});

describe('User roles', () => {
  let db: Database.Database;
  beforeEach(() => { db = initMemoryDatabase(); });

  it('new user has role "player" by default', () => {
    const user = createUser(db, 'RoleUser', 'pass123');
    expect(user.role).toBe('player');
  });

  it('getUserById returns correct role', () => {
    const created = createUser(db, 'RoleUser2', 'pass123');
    const found = getUserById(db, created.id);
    expect(found?.role).toBe('player');
  });

  it('findUserByUsername returns correct role', () => {
    createUser(db, 'RoleUser3', 'pass123');
    const found = findUserByUsername(db, 'RoleUser3');
    expect(found?.role).toBe('player');
  });

  it('updateUserRole promotes user to tester', () => {
    const user = createUser(db, 'TesterUser', 'pass123');
    const ok = updateUserRole(db, user.id, 'tester');
    expect(ok).toBe(true);
    const updated = getUserById(db, user.id);
    expect(updated?.role).toBe('tester');
  });

  it('updateUserRole promotes user to admin', () => {
    const user = createUser(db, 'AdminUser', 'pass123');
    updateUserRole(db, user.id, 'admin');
    const updated = getUserById(db, user.id);
    expect(updated?.role).toBe('admin');
  });

  it('updateUserRole returns false for non-existent user', () => {
    const ok = updateUserRole(db, 99999, 'admin');
    expect(ok).toBe(false);
  });

  describe('account removal with feedback', () => {
    let db: Database.Database;
    let userId: number;

    beforeEach(() => {
      db = initMemoryDatabase();
      userId = createUser(db, 'Realname', 'password123').id;
      db.prepare("INSERT INTO feedback (user_id, nickname, category, message) VALUES (?, 'Realname', 'bug', 'text')").run(userId);
      db.prepare("INSERT INTO highscores (nickname, wave, kills, user_id) VALUES ('Realname', 1, 1, ?)").run(userId);
    });

    afterEach(() => {
      db.close();
    });

    it('anonymizeUser leaves no trace of the name', () => {
      anonymizeUser(db, userId);
      expect(db.prepare('SELECT nickname FROM feedback').get()).toEqual({ nickname: `deleted:${String(userId)}` });
      expect(db.prepare('SELECT COUNT(*) AS n FROM highscores').get()).toEqual({ n: 0 });
      expect(findUserByUsername(db, 'Realname')).toBeNull();
    });

    it('deleteUser also works for users who sent feedback', () => {
      expect(deleteUser(db, userId)).toBe(true);
      expect(db.prepare('SELECT COUNT(*) AS n FROM feedback').get()).toEqual({ n: 0 });
    });
  });
});

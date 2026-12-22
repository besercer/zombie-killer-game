import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from './database';
import {
  claimHighscoresByNickname,
  getHighscoreCount,
  getHighscoresByNickname,
  getTopHighscores,
  insertHighscore,
  type NewHighscore,
} from './highscore-repository';

describe('HighscoreRepository', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  const sampleEntry: NewHighscore = {
    nickname: 'TestPlayer',
    wave: 10,
    kills: 42,
    bossKills: 0,
    accuracy: 0.75,
    damageDealt: 1200,
    durationSeconds: 300,
    playerCount: 1,
  };

  describe('insertHighscore', () => {
    it('inserts and returns a highscore entry with id', () => {
      const result = insertHighscore(db, sampleEntry);
      expect(result.id).toBe(1);
      expect(result.nickname).toBe('TestPlayer');
      expect(result.wave).toBe(10);
      expect(result.kills).toBe(42);
      expect(result.accuracy).toBeCloseTo(0.75);
      expect(result.durationSeconds).toBe(300);
      expect(result.bossKills).toBe(0);
      expect(result.playerCount).toBe(1);
      expect(result.createdAt).toBeDefined();
    });

    it('stores and retrieves bossKills', () => {
      const result = insertHighscore(db, { ...sampleEntry, bossKills: 3 });
      expect(result.bossKills).toBe(3);
    });

    it('auto-increments id', () => {
      const r1 = insertHighscore(db, sampleEntry);
      const r2 = insertHighscore(db, { ...sampleEntry, nickname: 'Player2' });
      expect(r2.id).toBe(r1.id + 1);
    });

    it('allows multiple entries for same nickname', () => {
      insertHighscore(db, sampleEntry);
      insertHighscore(db, { ...sampleEntry, wave: 15, kills: 60 });
      const results = getHighscoresByNickname(db, 'TestPlayer');
      expect(results).toHaveLength(2);
    });
  });

  describe('getTopHighscores', () => {
    it('returns empty array when no entries', () => {
      expect(getTopHighscores(db)).toEqual([]);
    });

    it('sorts by wave DESC then kills DESC', () => {
      insertHighscore(db, { ...sampleEntry, wave: 5, kills: 10 });
      insertHighscore(db, { ...sampleEntry, wave: 10, kills: 20 });
      insertHighscore(db, { ...sampleEntry, wave: 10, kills: 30 });
      insertHighscore(db, { ...sampleEntry, wave: 8, kills: 50 });

      const top = getTopHighscores(db);
      expect(top).toHaveLength(4);
      expect(top[0]?.wave).toBe(10);
      expect(top[0]?.kills).toBe(30);
      expect(top[1]?.wave).toBe(10);
      expect(top[1]?.kills).toBe(20);
      expect(top[2]?.wave).toBe(8);
      expect(top[3]?.wave).toBe(5);
    });

    it('respects limit parameter', () => {
      for (let i = 0; i < 10; i++) {
        insertHighscore(db, { ...sampleEntry, wave: i });
      }
      expect(getTopHighscores(db, 5)).toHaveLength(5);
    });

    it('defaults to limit 100', () => {
      // Just verify it doesn't crash with default
      const results = getTopHighscores(db);
      expect(results).toEqual([]);
    });
  });

  describe('getHighscoresByNickname', () => {
    it('returns empty array for unknown nickname', () => {
      expect(getHighscoresByNickname(db, 'Unknown')).toEqual([]);
    });

    it('returns only entries for specified nickname', () => {
      insertHighscore(db, { ...sampleEntry, nickname: 'Alice', wave: 5 });
      insertHighscore(db, { ...sampleEntry, nickname: 'Bob', wave: 10 });
      insertHighscore(db, { ...sampleEntry, nickname: 'Alice', wave: 8 });

      const aliceScores = getHighscoresByNickname(db, 'Alice');
      expect(aliceScores).toHaveLength(2);
      // Sorted by wave DESC
      expect(aliceScores[0]?.wave).toBe(8);
      expect(aliceScores[1]?.wave).toBe(5);
    });
  });

  describe('insertHighscore with userId', () => {
    it('stores null userId by default', () => {
      const result = insertHighscore(db, sampleEntry);
      expect(result.userId).toBeNull();
    });

    it('stores explicit null userId', () => {
      const result = insertHighscore(db, { ...sampleEntry, userId: null });
      expect(result.userId).toBeNull();
    });

    it('stores a valid userId', () => {
      // Create a user first
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('TestUser', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'TestUser'").get() as { id: number };

      const result = insertHighscore(db, { ...sampleEntry, userId: user.id });
      expect(result.userId).toBe(user.id);
    });

    it('retrieves userId in getTopHighscores', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Scorer', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Scorer'").get() as { id: number };

      insertHighscore(db, { ...sampleEntry, userId: user.id });
      insertHighscore(db, { ...sampleEntry, nickname: 'Guest' });

      const top = getTopHighscores(db);
      const authed = top.find((e) => e.nickname === 'TestPlayer');
      const guest = top.find((e) => e.nickname === 'Guest');
      expect(authed?.userId).toBe(user.id);
      expect(guest?.userId).toBeNull();
    });
  });

  describe('claimHighscoresByNickname', () => {
    it('claims unclaimed highscores matching nickname', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Alice', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Alice'").get() as { id: number };

      insertHighscore(db, { ...sampleEntry, nickname: 'Alice' });
      insertHighscore(db, { ...sampleEntry, nickname: 'Alice', wave: 15 });

      const claimed = claimHighscoresByNickname(db, 'Alice', user.id);
      expect(claimed).toBe(2);

      const scores = getHighscoresByNickname(db, 'Alice');
      expect(scores.every((s) => s.userId === user.id)).toBe(true);
    });

    it('does not claim already-owned rows', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Bob', 'hash:hash');
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Charlie', 'hash:hash');
      const bob = db.prepare("SELECT id FROM users WHERE username = 'Bob'").get() as { id: number };
      const charlie = db.prepare("SELECT id FROM users WHERE username = 'Charlie'").get() as { id: number };

      insertHighscore(db, { ...sampleEntry, nickname: 'Bob', userId: bob.id });

      const claimed = claimHighscoresByNickname(db, 'Bob', charlie.id);
      expect(claimed).toBe(0);

      const scores = getHighscoresByNickname(db, 'Bob');
      expect(scores[0]?.userId).toBe(bob.id);
    });

    it('claim is case-insensitive', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('dave', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'dave'").get() as { id: number };

      insertHighscore(db, { ...sampleEntry, nickname: 'Dave' });

      const claimed = claimHighscoresByNickname(db, 'dave', user.id);
      expect(claimed).toBe(1);
    });

    it('does not affect other nicknames', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Eve', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Eve'").get() as { id: number };

      insertHighscore(db, { ...sampleEntry, nickname: 'Eve' });
      insertHighscore(db, { ...sampleEntry, nickname: 'Frank' });

      claimHighscoresByNickname(db, 'Eve', user.id);

      const frankScores = getHighscoresByNickname(db, 'Frank');
      expect(frankScores[0]?.userId).toBeNull();
    });
  });

  describe('getHighscoreCount', () => {
    it('returns 0 for empty table', () => {
      expect(getHighscoreCount(db)).toBe(0);
    });

    it('returns correct count', () => {
      insertHighscore(db, sampleEntry);
      insertHighscore(db, sampleEntry);
      insertHighscore(db, sampleEntry);
      expect(getHighscoreCount(db)).toBe(3);
    });
  });
});

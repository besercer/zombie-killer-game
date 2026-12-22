import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getAdminUsers,
  getDailyActivity,
  getDifficultyDistribution,
  getServerOverview,
} from './admin-repository';
import { initMemoryDatabase } from './database';
import { insertHighscore, type NewHighscore } from './highscore-repository';
import { upsertGameStats } from './stats-repository';

describe('AdminRepository', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  const sampleHighscore: NewHighscore = {
    nickname: 'TestPlayer',
    wave: 10,
    kills: 42,
    bossKills: 0,
    accuracy: 0.75,
    damageDealt: 1200,
    durationSeconds: 300,
    playerCount: 1,
  };

  describe('getServerOverview', () => {
    it('returns zeroes for empty database', () => {
      const overview = getServerOverview(db);
      expect(overview.totalUsers).toBe(0);
      expect(overview.totalGames).toBe(0);
      expect(overview.totalKills).toBe(0);
      expect(overview.gamesLast24h).toBe(0);
      expect(overview.activeSessions).toBe(0);
    });

    it('counts users correctly', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Alice', 'hash:hash');
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Bob', 'hash:hash');

      const overview = getServerOverview(db);
      expect(overview.totalUsers).toBe(2);
    });

    it('aggregates game stats totals', () => {
      upsertGameStats(db, 'Alice', { kills: 50, bossKills: 2, deaths: 1, wave: 10, durationSeconds: 300 });
      upsertGameStats(db, 'Bob', { kills: 30, bossKills: 1, deaths: 2, wave: 5, durationSeconds: 200 });

      const overview = getServerOverview(db);
      expect(overview.totalGames).toBe(2);
      expect(overview.totalKills).toBe(80);
    });

    it('counts recent highscores as gamesLast24h', () => {
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, { ...sampleHighscore, nickname: 'Player2' });

      const overview = getServerOverview(db);
      expect(overview.gamesLast24h).toBe(2);
    });
  });

  describe('getAdminUsers', () => {
    it('returns empty array when no users', () => {
      expect(getAdminUsers(db)).toEqual([]);
    });

    it('returns users with correct fields', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Alice', 'hash:hash');

      const users = getAdminUsers(db);
      expect(users).toHaveLength(1);
      expect(users[0]?.username).toBe('Alice');
      expect(users[0]?.role).toBe('player');
      expect(users[0]?.createdAt).toBeDefined();
      expect(users[0]?.lastLogin).toBeNull();
      expect(users[0]?.isBanned).toBe(false);
    });

    it('respects limit parameter', () => {
      for (let i = 0; i < 5; i++) {
        db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('User' + String(i), 'hash:hash');
      }

      const users = getAdminUsers(db, 3);
      expect(users).toHaveLength(3);
    });

    it('returns all created users', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('First', 'hash:hash');
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Second', 'hash:hash');

      const users = getAdminUsers(db);
      expect(users).toHaveLength(2);
      const usernames = users.map((u) => u.username);
      expect(usernames).toContain('First');
      expect(usernames).toContain('Second');
    });
  });

  describe('getDifficultyDistribution', () => {
    it('returns empty array when no highscores', () => {
      expect(getDifficultyDistribution(db)).toEqual([]);
    });

    it('calculates distribution with percentages', () => {
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, sampleHighscore);

      const dist = getDifficultyDistribution(db);
      expect(dist).toHaveLength(1);
      expect(dist[0]?.difficulty).toBe('normal');
      expect(dist[0]?.count).toBe(3);
      expect(dist[0]?.percentage).toBe(100);
    });
  });

  describe('getDailyActivity', () => {
    it('returns empty array when no highscores', () => {
      expect(getDailyActivity(db)).toEqual([]);
    });

    it('groups activity by date', () => {
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, { ...sampleHighscore, kills: 20 });

      const activity = getDailyActivity(db);
      expect(activity.length).toBeGreaterThanOrEqual(1);
      const today = activity[activity.length - 1];
      expect(today?.games).toBe(2);
      expect(today?.kills).toBe(62);
    });
  });
});

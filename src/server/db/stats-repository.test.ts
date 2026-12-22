import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from './database';
import { claimStatsByNickname, getGameStats, getTopPlayers, upsertGameStats, type GameResult } from './stats-repository';

describe('StatsRepository', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  const sampleResult: GameResult = {
    kills: 42,
    bossKills: 0,
    deaths: 1,
    wave: 10,
    durationSeconds: 300,
  };

  describe('upsertGameStats', () => {
    it('creates new stats for first game', () => {
      const stats = upsertGameStats(db, 'TestPlayer', sampleResult);
      expect(stats.nickname).toBe('TestPlayer');
      expect(stats.totalGames).toBe(1);
      expect(stats.totalKills).toBe(42);
      expect(stats.totalDeaths).toBe(1);
      expect(stats.bestWave).toBe(10);
      expect(stats.bestKills).toBe(42);
      expect(stats.totalBossKills).toBe(0);
      expect(stats.totalPlaytimeSeconds).toBe(300);
    });

    it('accumulates boss kills across games', () => {
      upsertGameStats(db, 'TestPlayer', { ...sampleResult, bossKills: 2 });
      const stats = upsertGameStats(db, 'TestPlayer', { ...sampleResult, bossKills: 1 });
      expect(stats.totalBossKills).toBe(3);
    });

    it('increments totals on second game', () => {
      upsertGameStats(db, 'TestPlayer', sampleResult);
      const stats = upsertGameStats(db, 'TestPlayer', {
        kills: 20,
        bossKills: 0,
        deaths: 2,
        wave: 5,
        durationSeconds: 150,
      });

      expect(stats.totalGames).toBe(2);
      expect(stats.totalKills).toBe(62); // 42 + 20
      expect(stats.totalDeaths).toBe(3); // 1 + 2
      expect(stats.totalPlaytimeSeconds).toBe(450); // 300 + 150
    });

    it('updates best_wave only when exceeded', () => {
      upsertGameStats(db, 'TestPlayer', { ...sampleResult, wave: 10 });
      const stats = upsertGameStats(db, 'TestPlayer', { ...sampleResult, wave: 5 });
      expect(stats.bestWave).toBe(10); // Not lowered
    });

    it('updates best_wave when exceeded', () => {
      upsertGameStats(db, 'TestPlayer', { ...sampleResult, wave: 10 });
      const stats = upsertGameStats(db, 'TestPlayer', { ...sampleResult, wave: 15 });
      expect(stats.bestWave).toBe(15);
    });

    it('updates best_kills only when exceeded', () => {
      upsertGameStats(db, 'TestPlayer', { ...sampleResult, kills: 42 });
      const stats = upsertGameStats(db, 'TestPlayer', { ...sampleResult, kills: 20 });
      expect(stats.bestKills).toBe(42); // Not lowered
    });

    it('handles zero-kill game', () => {
      const stats = upsertGameStats(db, 'TestPlayer', {
        kills: 0,
        bossKills: 0,
        deaths: 1,
        wave: 1,
        durationSeconds: 30,
      });
      expect(stats.totalKills).toBe(0);
      expect(stats.bestKills).toBe(0);
    });
  });

  describe('upsertGameStats with userId', () => {
    it('stores null userId by default', () => {
      const stats = upsertGameStats(db, 'Guest', sampleResult);
      expect(stats.userId).toBeNull();
    });

    it('stores a valid userId on insert', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('AuthPlayer', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'AuthPlayer'").get() as { id: number };

      const stats = upsertGameStats(db, 'AuthPlayer', sampleResult, user.id);
      expect(stats.userId).toBe(user.id);
    });

    it('backfills userId on upsert when guest plays then registers', () => {
      // First game as guest (no userId)
      upsertGameStats(db, 'Player1', sampleResult);
      const guestStats = getGameStats(db, 'Player1');
      expect(guestStats?.userId).toBeNull();

      // Create user and play again with userId
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Player1', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Player1'").get() as { id: number };

      const authStats = upsertGameStats(db, 'Player1', sampleResult, user.id);
      expect(authStats.userId).toBe(user.id);
      expect(authStats.totalGames).toBe(2);
    });

    it('preserves existing userId when null is passed on update', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Keeper', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Keeper'").get() as { id: number };

      upsertGameStats(db, 'Keeper', sampleResult, user.id);
      // Second game without userId (e.g. guest session)
      const stats = upsertGameStats(db, 'Keeper', sampleResult, null);
      expect(stats.userId).toBe(user.id); // COALESCE preserves existing
    });
  });

  describe('claimStatsByNickname', () => {
    it('claims unclaimed stats matching nickname', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Alice', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Alice'").get() as { id: number };

      upsertGameStats(db, 'Alice', sampleResult);

      const claimed = claimStatsByNickname(db, 'Alice', user.id);
      expect(claimed).toBe(1);

      const stats = getGameStats(db, 'Alice');
      expect(stats?.userId).toBe(user.id);
    });

    it('does not claim already-owned stats', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Bob', 'hash:hash');
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Charlie', 'hash:hash');
      const bob = db.prepare("SELECT id FROM users WHERE username = 'Bob'").get() as { id: number };
      const charlie = db.prepare("SELECT id FROM users WHERE username = 'Charlie'").get() as { id: number };

      upsertGameStats(db, 'Bob', sampleResult, bob.id);

      const claimed = claimStatsByNickname(db, 'Bob', charlie.id);
      expect(claimed).toBe(0);

      const stats = getGameStats(db, 'Bob');
      expect(stats?.userId).toBe(bob.id);
    });

    it('claim is case-insensitive', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('dave', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'dave'").get() as { id: number };

      upsertGameStats(db, 'Dave', sampleResult);

      const claimed = claimStatsByNickname(db, 'dave', user.id);
      expect(claimed).toBe(1);
    });
  });

  describe('getGameStats', () => {
    it('returns null for unknown nickname', () => {
      expect(getGameStats(db, 'Unknown')).toBeNull();
    });

    it('returns stats for known player', () => {
      upsertGameStats(db, 'Alice', sampleResult);
      const stats = getGameStats(db, 'Alice');
      expect(stats).not.toBeNull();
      expect(stats?.nickname).toBe('Alice');
    });
  });

  describe('getTopPlayers', () => {
    it('returns empty array when no stats', () => {
      expect(getTopPlayers(db)).toEqual([]);
    });

    it('sorts by best_wave DESC by default', () => {
      upsertGameStats(db, 'Alice', { ...sampleResult, wave: 5 });
      upsertGameStats(db, 'Bob', { ...sampleResult, wave: 15 });
      upsertGameStats(db, 'Charlie', { ...sampleResult, wave: 10 });

      const top = getTopPlayers(db);
      expect(top).toHaveLength(3);
      expect(top[0]?.nickname).toBe('Bob');
      expect(top[1]?.nickname).toBe('Charlie');
      expect(top[2]?.nickname).toBe('Alice');
    });

    it('sorts by total_kills when specified', () => {
      upsertGameStats(db, 'Alice', { ...sampleResult, kills: 100 });
      upsertGameStats(db, 'Bob', { ...sampleResult, kills: 50 });

      const top = getTopPlayers(db, 'total_kills');
      expect(top[0]?.nickname).toBe('Alice');
      expect(top[1]?.nickname).toBe('Bob');
    });

    it('respects limit parameter', () => {
      for (let i = 0; i < 10; i++) {
        upsertGameStats(db, `Player${String(i)}`, { ...sampleResult, wave: i });
      }
      expect(getTopPlayers(db, 'best_wave', 3)).toHaveLength(3);
    });
  });
});

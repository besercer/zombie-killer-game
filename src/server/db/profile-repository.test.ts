import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from './database';
import { insertHighscore, type NewHighscore } from './highscore-repository';
import { getProfile } from './profile-repository';
import { upsertGameStats } from './stats-repository';

describe('ProfileRepository', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  const sampleHighscore: NewHighscore = {
    nickname: 'Alice',
    wave: 10,
    kills: 42,
    bossKills: 2,
    accuracy: 0.8,
    damageDealt: 1200,
    durationSeconds: 300,
    playerCount: 1,
  };

  describe('getProfile', () => {
    it('returns null when no game_stats exist for nickname', () => {
      expect(getProfile(db, 'Unknown')).toBeNull();
    });

    it('returns profile data from game_stats', () => {
      upsertGameStats(db, 'Alice', { kills: 42, bossKills: 2, deaths: 1, wave: 10, durationSeconds: 300 });

      const profile = getProfile(db, 'Alice');
      expect(profile).not.toBeNull();
      expect(profile?.nickname).toBe('Alice');
      expect(profile?.totalGames).toBe(1);
      expect(profile?.totalKills).toBe(42);
      expect(profile?.totalDeaths).toBe(1);
      expect(profile?.totalBossKills).toBe(2);
      expect(profile?.bestWave).toBe(10);
      expect(profile?.bestKills).toBe(42);
      expect(profile?.totalPlaytimeSeconds).toBe(300);
    });

    it('is case-insensitive for nickname lookup', () => {
      upsertGameStats(db, 'Alice', { kills: 10, bossKills: 0, deaths: 0, wave: 5, durationSeconds: 100 });

      const profile = getProfile(db, 'alice');
      expect(profile).not.toBeNull();
      expect(profile?.nickname).toBe('Alice');
    });

    it('includes recent games from highscores', () => {
      upsertGameStats(db, 'Alice', { kills: 42, bossKills: 2, deaths: 1, wave: 10, durationSeconds: 300 });
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, { ...sampleHighscore, wave: 15, kills: 60 });

      const profile = getProfile(db, 'Alice');
      expect(profile?.recentGames).toHaveLength(2);
      const waves = profile?.recentGames.map((g) => g.wave) ?? [];
      expect(waves).toContain(10);
      expect(waves).toContain(15);
    });

    it('limits recent games to 10', () => {
      upsertGameStats(db, 'Alice', { kills: 100, bossKills: 0, deaths: 0, wave: 20, durationSeconds: 600 });
      for (let i = 0; i < 15; i++) {
        insertHighscore(db, { ...sampleHighscore, wave: i + 1, kills: (i + 1) * 5 });
      }

      const profile = getProfile(db, 'Alice');
      expect(profile?.recentGames).toHaveLength(10);
    });

    it('computes average accuracy from highscores', () => {
      upsertGameStats(db, 'Alice', { kills: 10, bossKills: 0, deaths: 0, wave: 5, durationSeconds: 100 });
      insertHighscore(db, { ...sampleHighscore, accuracy: 0.5 });
      insertHighscore(db, { ...sampleHighscore, accuracy: 1.0 });

      const profile = getProfile(db, 'Alice');
      // Average of 0.5 and 1.0 = 0.75, converted to percentage = 75
      expect(profile?.avgAccuracy).toBe(75);
    });

    it('determines favorite class from highscores', () => {
      upsertGameStats(db, 'Alice', { kills: 30, bossKills: 0, deaths: 0, wave: 10, durationSeconds: 300 });
      // Default character_class is 'soldier' from migration
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, sampleHighscore);
      insertHighscore(db, sampleHighscore);

      const profile = getProfile(db, 'Alice');
      expect(profile?.favoriteClass).toBe('soldier');
    });

    it('includes memberSince when linked to a user account', () => {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Alice', 'hash:hash');
      const user = db.prepare("SELECT id FROM users WHERE username = 'Alice'").get() as { id: number };

      upsertGameStats(db, 'Alice', { kills: 10, bossKills: 0, deaths: 0, wave: 5, durationSeconds: 100 }, user.id);

      const profile = getProfile(db, 'Alice');
      expect(profile?.userId).toBe(user.id);
      expect(profile?.memberSince).not.toBeNull();
    });

    it('returns null memberSince when not linked to a user', () => {
      upsertGameStats(db, 'Guest', { kills: 10, bossKills: 0, deaths: 0, wave: 5, durationSeconds: 100 });

      const profile = getProfile(db, 'Guest');
      expect(profile?.userId).toBeNull();
      expect(profile?.memberSince).toBeNull();
    });
  });
});

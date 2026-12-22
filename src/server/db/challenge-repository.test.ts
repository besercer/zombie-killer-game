import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getMaxStreak,
  getTodayProgress,
  upsertChallengeProgress,
} from './challenge-repository';
import { initMemoryDatabase } from './database';

describe('ChallengeRepository', () => {
  let db: Database.Database;
  let userId: number;

  beforeEach(() => {
    db = initMemoryDatabase();
    db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('TestUser', 'hash:hash');
    userId = (db.prepare("SELECT id FROM users WHERE username = 'TestUser'").get() as { id: number }).id;
  });

  afterEach(() => {
    db.close();
  });

  describe('getTodayProgress', () => {
    it('returns empty array when no progress exists', () => {
      const progress = getTodayProgress(db, userId, '2026-03-11');
      expect(progress).toEqual([]);
    });

    it('returns progress for the given date', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 25, false);
      upsertChallengeProgress(db, userId, 'survive_5', '2026-03-11', 3, false);

      const progress = getTodayProgress(db, userId, '2026-03-11');
      expect(progress).toHaveLength(2);
    });

    it('does not return progress from other dates', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-10', 50, true);
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 10, false);

      const progress = getTodayProgress(db, userId, '2026-03-11');
      expect(progress).toHaveLength(1);
      expect(progress[0]?.progress).toBe(10);
    });
  });

  describe('upsertChallengeProgress', () => {
    it('creates a new progress row', () => {
      const result = upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 10, false);
      expect(result.userId).toBe(userId);
      expect(result.challengeId).toBe('kill_50');
      expect(result.challengeDate).toBe('2026-03-11');
      expect(result.progress).toBe(10);
      expect(result.completed).toBe(false);
      expect(result.streakDays).toBe(0);
    });

    it('updates existing progress on conflict', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 10, false);
      const updated = upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 50, true);

      expect(updated.progress).toBe(50);
      expect(updated.completed).toBe(true);
      expect(updated.streakDays).toBe(1);
    });

    it('sets completedAt when completed', () => {
      const result = upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 50, true);
      expect(result.completedAt).not.toBeNull();
    });

    it('increments streak when previous day was completed', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-10', 50, true);
      const result = upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 50, true);
      expect(result.streakDays).toBe(2);
    });

    it('resets streak when not completed', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-10', 50, true);
      const result = upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 10, false);
      expect(result.streakDays).toBe(0);
    });
  });

  describe('getMaxStreak', () => {
    it('returns 0 when no completed challenges', () => {
      expect(getMaxStreak(db, userId)).toBe(0);
    });

    it('returns the highest streak value', () => {
      // Build a 3-day streak
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-09', 50, true);
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-10', 50, true);
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 50, true);

      expect(getMaxStreak(db, userId)).toBe(3);
    });

    it('returns 0 for a different user', () => {
      upsertChallengeProgress(db, userId, 'kill_50', '2026-03-11', 50, true);

      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Other', 'hash:hash');
      const otherUserId = (db.prepare("SELECT id FROM users WHERE username = 'Other'").get() as { id: number }).id;

      expect(getMaxStreak(db, otherUserId)).toBe(0);
    });
  });
});

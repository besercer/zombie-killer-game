/**
 * Unit tests for progression-repository.ts — player_progression CRUD.
 */

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { progressionConfig } from '../../shared/config';

import { upsertChallengeProgress } from './challenge-repository';
import { initMemoryDatabase } from './database';
import { addRunXp, countNewChallengeCompletions, getProgression } from './progression-repository';
import { createUser } from './user-repository';

describe('progression-repository', () => {
  let db: Database.Database;
  let userId: number;

  beforeEach(() => {
    db = initMemoryDatabase();
    userId = createUser(db, 'prestige-tester', 'hash').id;
  });

  afterEach(() => {
    db.close();
  });

  describe('getProgression', () => {
    it('returns null for a user without progression', () => {
      expect(getProgression(db, userId)).toBeNull();
    });
  });

  describe('addRunXp', () => {
    it('creates the row on first grant and accumulates on subsequent grants', () => {
      const first = addRunXp(db, userId, 750);
      expect(first.xp).toBe(750);
      expect(first.runsCounted).toBe(1);

      const second = addRunXp(db, userId, 250);
      expect(second.xp).toBe(1000);
      expect(second.runsCounted).toBe(2);
    });

    it('clamps a single grant at maxXpPerRun', () => {
      const row = addRunXp(db, userId, 999_999);
      expect(row.xp).toBe(progressionConfig.xpRules.maxXpPerRun);
    });

    it('clamps negative and non-finite grants to 0', () => {
      expect(addRunXp(db, userId, -500).xp).toBe(0);
      expect(addRunXp(db, userId, Number.NaN).xp).toBe(0);
      expect(getProgression(db, userId)?.runsCounted).toBe(2);
    });

    it('floors fractional XP grants', () => {
      expect(addRunXp(db, userId, 100.9).xp).toBe(100);
    });
  });

  describe('countNewChallengeCompletions', () => {
    const today = new Date().toISOString().slice(0, 10);

    it('returns 0 when nothing is completed', () => {
      expect(countNewChallengeCompletions(db, userId, today, null)).toBe(0);
    });

    it('counts all of today completions when no prior grant exists', () => {
      upsertChallengeProgress(db, userId, 'c1', today, 10, true);
      upsertChallengeProgress(db, userId, 'c2', today, 5, false);
      expect(countNewChallengeCompletions(db, userId, today, null)).toBe(1);
    });

    it('does not count completions older than the last XP grant', () => {
      upsertChallengeProgress(db, userId, 'c1', today, 10, true);
      // Simulate an XP grant AFTER the completion
      addRunXp(db, userId, 100);
      const future = '2099-01-01 00:00:00';
      expect(countNewChallengeCompletions(db, userId, today, future)).toBe(0);
    });

    it('counts completions newer than the last XP grant exactly once', () => {
      const past = '2000-01-01 00:00:00';
      upsertChallengeProgress(db, userId, 'c1', today, 10, true);
      upsertChallengeProgress(db, userId, 'c2', today, 10, true);
      expect(countNewChallengeCompletions(db, userId, today, past)).toBe(2);
    });

    it('ignores other users and other dates', () => {
      const otherId = createUser(db, 'other-user', 'hash').id;
      upsertChallengeProgress(db, otherId, 'c1', today, 10, true);
      upsertChallengeProgress(db, userId, 'c1', '2020-01-01', 10, true);
      expect(countNewChallengeCompletions(db, userId, today, null)).toBe(0);
    });
  });
});

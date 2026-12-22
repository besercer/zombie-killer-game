import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from './database';
import {
  countRecentFeedbackByUser,
  getFeedbackById,
  insertFeedback,
  listFeedback,
  updateFeedbackStatus,
  type InsertFeedbackParams,
} from './feedback-repository';

describe('FeedbackRepository', () => {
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

  const sampleFeedback: InsertFeedbackParams = {
    userId: 0, // set in beforeEach
    nickname: 'TestUser',
    category: 'bug',
    message: 'The game crashes when opening the shop',
  };

  function createFeedback(overrides?: Partial<InsertFeedbackParams>) {
    return insertFeedback(db, { ...sampleFeedback, userId, ...overrides });
  }

  describe('insertFeedback', () => {
    it('inserts and returns feedback with correct fields', () => {
      const result = createFeedback();
      expect(result.id).toBe(1);
      expect(result.userId).toBe(userId);
      expect(result.nickname).toBe('TestUser');
      expect(result.category).toBe('bug');
      expect(result.message).toBe('The game crashes when opening the shop');
      expect(result.status).toBe('new');
      expect(result.adminNotes).toBeNull();
      expect(result.createdAt).toBeDefined();
    });

    it('stores optional fields', () => {
      const result = createFeedback({
        waveNumber: 5,
        difficulty: 'hard',
        mapSeed: 'ABC123',
      });
      expect(result.waveNumber).toBe(5);
      expect(result.difficulty).toBe('hard');
      expect(result.mapSeed).toBe('ABC123');
    });

    it('stores null for omitted optional fields', () => {
      const result = createFeedback();
      expect(result.waveNumber).toBeNull();
      expect(result.difficulty).toBeNull();
      expect(result.mapSeed).toBeNull();
    });

    it('auto-increments id', () => {
      const r1 = createFeedback();
      const r2 = createFeedback({ message: 'Second feedback' });
      expect(r2.id).toBe(r1.id + 1);
    });
  });

  describe('getFeedbackById', () => {
    it('returns null for non-existent id', () => {
      expect(getFeedbackById(db, 999)).toBeNull();
    });

    it('returns the feedback for a valid id', () => {
      const inserted = createFeedback();
      const fetched = getFeedbackById(db, inserted.id);
      expect(fetched).not.toBeNull();
      expect(fetched?.id).toBe(inserted.id);
      expect(fetched?.message).toBe(inserted.message);
    });
  });

  describe('updateFeedbackStatus', () => {
    it('updates status and admin notes', () => {
      const fb = createFeedback();
      const success = updateFeedbackStatus(db, fb.id, 'reviewed', 'Looking into it');
      expect(success).toBe(true);

      const updated = getFeedbackById(db, fb.id);
      expect(updated?.status).toBe('reviewed');
      expect(updated?.adminNotes).toBe('Looking into it');
    });

    it('returns false for non-existent id', () => {
      const success = updateFeedbackStatus(db, 999, 'reviewed');
      expect(success).toBe(false);
    });

    it('clears admin notes when not provided', () => {
      const fb = createFeedback();
      updateFeedbackStatus(db, fb.id, 'reviewed', 'Some notes');
      updateFeedbackStatus(db, fb.id, 'accepted');

      const updated = getFeedbackById(db, fb.id);
      expect(updated?.adminNotes).toBeNull();
    });
  });

  describe('listFeedback', () => {
    it('returns empty list when no feedback exists', () => {
      const result = listFeedback(db, { limit: 10, offset: 0 });
      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });

    it('returns all feedback', () => {
      createFeedback({ message: 'First' });
      createFeedback({ message: 'Second' });
      createFeedback({ message: 'Third' });

      const result = listFeedback(db, { limit: 10, offset: 0 });
      expect(result.items).toHaveLength(3);
      expect(result.total).toBe(3);
      const messages = result.items.map((f) => f.message);
      expect(messages).toContain('First');
      expect(messages).toContain('Second');
      expect(messages).toContain('Third');
    });

    it('filters by status', () => {
      const fb1 = createFeedback({ message: 'New one' });
      createFeedback({ message: 'Another new' });
      updateFeedbackStatus(db, fb1.id, 'reviewed');

      const result = listFeedback(db, { status: 'reviewed', limit: 10, offset: 0 });
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0]?.message).toBe('New one');
    });

    it('filters by category', () => {
      createFeedback({ category: 'bug', message: 'Bug report' });
      createFeedback({ category: 'suggestion', message: 'A suggestion' });

      const result = listFeedback(db, { category: 'suggestion', limit: 10, offset: 0 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.message).toBe('A suggestion');
    });

    it('respects limit and offset', () => {
      for (let i = 0; i < 5; i++) {
        createFeedback({ message: 'Feedback ' + String(i) });
      }

      const result = listFeedback(db, { limit: 2, offset: 1 });
      expect(result.items).toHaveLength(2);
      expect(result.total).toBe(5);
    });

    it('filters by both status and category', () => {
      const fb = createFeedback({ category: 'bug' });
      createFeedback({ category: 'suggestion' });
      updateFeedbackStatus(db, fb.id, 'accepted');

      const result = listFeedback(db, { status: 'accepted', category: 'bug', limit: 10, offset: 0 });
      expect(result.items).toHaveLength(1);
    });
  });

  describe('countRecentFeedbackByUser', () => {
    it('returns 0 when no feedback from user', () => {
      expect(countRecentFeedbackByUser(db, userId, 3600)).toBe(0);
    });

    it('counts recent feedback within time window', () => {
      createFeedback({ message: 'Recent 1' });
      createFeedback({ message: 'Recent 2' });

      const count = countRecentFeedbackByUser(db, userId, 3600);
      expect(count).toBe(2);
    });

    it('does not count feedback from other users', () => {
      createFeedback({ message: 'My feedback' });

      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run('Other', 'hash:hash');
      const otherUserId = (db.prepare("SELECT id FROM users WHERE username = 'Other'").get() as { id: number }).id;

      expect(countRecentFeedbackByUser(db, otherUserId, 3600)).toBe(0);
    });
  });
});

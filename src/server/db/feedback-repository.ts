/**
 * Feedback repository — CRUD for the feedback table.
 *
 * Feedback is submitted by authenticated players and reviewed by admins.
 */

import type Database from 'better-sqlite3';

export type FeedbackCategory = 'bug' | 'suggestion' | 'balance' | 'visual' | 'other';
export type FeedbackStatus = 'new' | 'reviewed' | 'accepted' | 'rejected' | 'done';

export interface FeedbackRow {
  id: number;
  user_id: number;
  nickname: string;
  category: FeedbackCategory;
  message: string;
  wave_number: number | null;
  difficulty: string | null;
  map_seed: string | null;
  status: FeedbackStatus;
  admin_notes: string | null;
  created_at: string;
}

export interface Feedback {
  id: number;
  userId: number;
  nickname: string;
  category: FeedbackCategory;
  message: string;
  waveNumber: number | null;
  difficulty: string | null;
  mapSeed: string | null;
  status: FeedbackStatus;
  adminNotes: string | null;
  createdAt: string;
}

export interface InsertFeedbackParams {
  userId: number;
  nickname: string;
  category: FeedbackCategory;
  message: string;
  waveNumber?: number | null;
  difficulty?: string | null;
  mapSeed?: string | null;
}

export interface ListFeedbackParams {
  status?: FeedbackStatus;
  category?: FeedbackCategory;
  limit: number;
  offset: number;
}

// ── Write ──

export function insertFeedback(db: Database.Database, params: InsertFeedbackParams): Feedback {
  const stmt = db.prepare(`
    INSERT INTO feedback (user_id, nickname, category, message, wave_number, difficulty, map_seed)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    params.userId,
    params.nickname,
    params.category,
    params.message,
    params.waveNumber ?? null,
    params.difficulty ?? null,
    params.mapSeed ?? null,
  );

  const inserted = getFeedbackById(db, Number(result.lastInsertRowid));
  if (!inserted) throw new Error('Failed to insert feedback');
  return inserted;
}

export function updateFeedbackStatus(
  db: Database.Database,
  id: number,
  status: FeedbackStatus,
  adminNotes?: string | null,
): boolean {
  const result = db.prepare(`
    UPDATE feedback SET status = ?, admin_notes = ? WHERE id = ?
  `).run(status, adminNotes ?? null, id);
  return result.changes > 0;
}

// ── Read ──

export function getFeedbackById(db: Database.Database, id: number): Feedback | null {
  const row = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id) as FeedbackRow | undefined;
  return row ? mapRow(row) : null;
}

export function listFeedback(db: Database.Database, params: ListFeedbackParams): { items: Feedback[]; total: number } {
  const conditions: string[] = [];
  const values: (string | number)[] = [];

  if (params.status) {
    conditions.push('status = ?');
    values.push(params.status);
  }
  if (params.category) {
    conditions.push('category = ?');
    values.push(params.category);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const total = (db.prepare(`SELECT COUNT(*) as cnt FROM feedback ${where}`).get(...values) as { cnt: number }).cnt;

  const rows = db.prepare(`
    SELECT * FROM feedback ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?
  `).all(...values, params.limit, params.offset) as FeedbackRow[];

  return { items: rows.map(mapRow), total };
}

/** Count recent feedback submissions by user for rate limiting. */
export function countRecentFeedbackByUser(db: Database.Database, userId: number, sinceSeconds: number): number {
  const row = db.prepare(`
    SELECT COUNT(*) as cnt FROM feedback
    WHERE user_id = ? AND created_at > datetime('now', ?)
  `).get(userId, `-${String(sinceSeconds)} seconds`) as { cnt: number };
  return row.cnt;
}

// ── Mapping ──

function mapRow(row: FeedbackRow): Feedback {
  return {
    id: row.id,
    userId: row.user_id,
    nickname: row.nickname,
    category: row.category,
    message: row.message,
    waveNumber: row.wave_number,
    difficulty: row.difficulty,
    mapSeed: row.map_seed,
    status: row.status,
    adminNotes: row.admin_notes,
    createdAt: row.created_at,
  };
}

/**
 * Session repository — server-side session storage in SQLite.
 *
 * Sessions use 64-char hex tokens stored as httpOnly cookies.
 * Expired sessions are cleaned up periodically.
 */

import { randomBytes } from 'node:crypto';

import type Database from 'better-sqlite3';

import type { User } from './user-repository';

interface SessionRow {
  id: number;
  token: string;
  user_id: number;
  expires_at: string;
  created_at: string;
}

interface SessionWithUserRow extends SessionRow {
  username: string;
  display_name: string | null;
  role: string;
}

export interface Session {
  id: number;
  token: string;
  userId: number;
  expiresAt: string;
  createdAt: string;
}

interface SessionWithUser extends Session {
  user: User;
}

const TOKEN_BYTES = 32; // 64-char hex string
const DEFAULT_LIFETIME_DAYS = 30;

/**
 * Create a new session for a user. Returns the session with its token.
 */
export function createSession(
  db: Database.Database,
  userId: number,
  lifetimeDays = DEFAULT_LIFETIME_DAYS,
): Session {
  const token = randomBytes(TOKEN_BYTES).toString('hex');

  const stmt = db.prepare(`
    INSERT INTO sessions (token, user_id, expires_at)
    VALUES (?, ?, datetime('now', '+' || ? || ' days'))
  `);

  const result = stmt.run(token, userId, lifetimeDays);

  return {
    id: Number(result.lastInsertRowid),
    token,
    userId,
    expiresAt: getSessionExpiry(db, Number(result.lastInsertRowid)),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Find a valid (non-expired) session by token.
 * Returns session + user data, or null if not found/expired.
 */
export function findSession(db: Database.Database, token: string): SessionWithUser | null {
  const stmt = db.prepare(`
    SELECT s.id, s.token, s.user_id, s.expires_at, s.created_at,
           u.username, u.display_name, u.role
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `);

  const row = stmt.get(token) as SessionWithUserRow | undefined;
  if (!row) return null;

  return {
    id: row.id,
    token: row.token,
    userId: row.user_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    user: {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      role: (row.role === 'tester' || row.role === 'admin') ? row.role : 'player',
      createdAt: '', // not needed for session lookup
    },
  };
}

/**
 * Delete a session by token.
 */
export function deleteSession(db: Database.Database, token: string): boolean {
  const stmt = db.prepare('DELETE FROM sessions WHERE token = ?');
  const result = stmt.run(token);
  return result.changes > 0;
}

/**
 * Delete all sessions for a user.
 */
export function deleteUserSessions(db: Database.Database, userId: number): number {
  const stmt = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  const result = stmt.run(userId);
  return result.changes;
}

/**
 * Remove all expired sessions. Call periodically (e.g., on server start, hourly).
 */
export function cleanExpiredSessions(db: Database.Database): number {
  const stmt = db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  const result = stmt.run();
  return result.changes;
}

/** Helper to read back the expires_at after insert (SQLite computes it). */
function getSessionExpiry(db: Database.Database, sessionId: number): string {
  const stmt = db.prepare('SELECT expires_at FROM sessions WHERE id = ?');
  const row = stmt.get(sessionId) as { expires_at: string };
  return row.expires_at;
}

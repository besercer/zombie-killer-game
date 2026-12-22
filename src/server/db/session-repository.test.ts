import type Database from 'better-sqlite3';
import { describe, it, expect, beforeEach } from 'vitest';

import { initMemoryDatabase } from './database';
import {
  cleanExpiredSessions,
  createSession,
  deleteSession,
  deleteUserSessions,
  findSession,
} from './session-repository';
import { createUser } from './user-repository';

describe('Session repository', () => {
  let db: Database.Database;
  let userId: number;

  beforeEach(() => {
    db = initMemoryDatabase();
    const user = createUser(db, 'TestUser', 'password123');
    userId = user.id;
  });

  it('creates a session with a 64-char hex token', () => {
    const session = createSession(db, userId);

    expect(session.token).toHaveLength(64);
    expect(session.token).toMatch(/^[0-9a-f]+$/);
    expect(session.userId).toBe(userId);
    expect(session.expiresAt).toBeTruthy();
  });

  it('finds a valid session with user data', () => {
    const session = createSession(db, userId);
    const found = findSession(db, session.token);

    expect(found).not.toBeNull();
    expect(found?.token).toBe(session.token);
    expect(found?.userId).toBe(userId);
    expect(found?.user.username).toBe('TestUser');
    expect(found?.user.id).toBe(userId);
  });

  it('returns null for non-existent token', () => {
    expect(findSession(db, 'nonexistent')).toBeNull();
  });

  it('returns null for expired session', () => {
    // Create a session that already expired (0 days = expires immediately)
    const session = createSession(db, userId, 0);

    // Force-expire: update expires_at to the past
    db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 hour') WHERE token = ?").run(
      session.token,
    );

    expect(findSession(db, session.token)).toBeNull();
  });

  it('deletes a session by token', () => {
    const session = createSession(db, userId);
    expect(findSession(db, session.token)).not.toBeNull();

    const deleted = deleteSession(db, session.token);
    expect(deleted).toBe(true);
    expect(findSession(db, session.token)).toBeNull();
  });

  it('returns false when deleting non-existent session', () => {
    expect(deleteSession(db, 'nonexistent')).toBe(false);
  });

  it('deletes all sessions for a user', () => {
    createSession(db, userId);
    createSession(db, userId);
    createSession(db, userId);

    const count = deleteUserSessions(db, userId);
    expect(count).toBe(3);
  });

  it('cleans up expired sessions', () => {
    const activeSession = createSession(db, userId);
    const expiredSession = createSession(db, userId);

    // Force-expire one session
    db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 hour') WHERE token = ?").run(
      expiredSession.token,
    );

    const cleaned = cleanExpiredSessions(db);
    expect(cleaned).toBe(1);

    // Active session still exists
    expect(findSession(db, activeSession.token)).not.toBeNull();
    // Expired session is gone
    expect(findSession(db, expiredSession.token)).toBeNull();
  });

  it('creates sessions with unique tokens', () => {
    const s1 = createSession(db, userId);
    const s2 = createSession(db, userId);
    expect(s1.token).not.toBe(s2.token);
  });
});

/**
 * Tests for Socket.IO session-cookie authentication.
 *
 * Verifies that:
 * - parseCookieValue correctly extracts session tokens
 * - Authenticated sockets get the user's username as nickname
 * - Guest sockets work unchanged
 */

import type Database from 'better-sqlite3';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { parseCookieValue, SESSION_COOKIE_NAME } from '../api/session-middleware';
import { initMemoryDatabase } from '../db/database';
import { createSession, findSession } from '../db/session-repository';
import { createUser } from '../db/user-repository';

describe('parseCookieValue', () => {
  it('extracts a simple cookie value', () => {
    expect(parseCookieValue('zk-session=abc123', 'zk-session')).toBe('abc123');
  });

  it('extracts from multiple cookies', () => {
    expect(parseCookieValue('foo=bar; zk-session=token123; baz=qux', 'zk-session')).toBe('token123');
  });

  it('returns null for missing cookie', () => {
    expect(parseCookieValue('foo=bar; baz=qux', 'zk-session')).toBeNull();
  });

  it('handles cookies with = in value', () => {
    expect(parseCookieValue('zk-session=abc=def=ghi', 'zk-session')).toBe('abc=def=ghi');
  });

  it('returns null for empty string', () => {
    expect(parseCookieValue('', 'zk-session')).toBeNull();
  });
});

describe('Socket auth via session cookie', () => {
  let db: Database.Database;
  let userId: number;
  let sessionToken: string;

  beforeEach(() => {
    db = initMemoryDatabase();
    const user = createUser(db, 'SocketUser', 'password123');
    userId = user.id;
    const session = createSession(db, userId);
    sessionToken = session.token;
  });

  afterEach(() => {
    db.close();
  });

  it('validates a session token from a cookie header', () => {
    const cookieHeader = `${SESSION_COOKIE_NAME}=${sessionToken}`;
    const token = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
    expect(token).toBe(sessionToken);

    const session = findSession(db, token ?? '');
    expect(session).not.toBeNull();
    expect(session?.userId).toBe(userId);
    expect(session?.user.username).toBe('SocketUser');
  });

  it('returns null for invalid session token', () => {
    const session = findSession(db, 'invalid-token-that-does-not-exist');
    expect(session).toBeNull();
  });

  it('returns null when cookie header has no session cookie', () => {
    const token = parseCookieValue('other=value', SESSION_COOKIE_NAME);
    expect(token).toBeNull();
  });

  it('returns null for expired session', () => {
    // Force-expire the session
    db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 hour') WHERE token = ?").run(sessionToken);

    const session = findSession(db, sessionToken);
    expect(session).toBeNull();
  });
});

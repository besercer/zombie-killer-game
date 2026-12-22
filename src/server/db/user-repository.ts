/**
 * User repository — CRUD operations for the users table.
 *
 * Password hashing uses Node.js built-in crypto.scryptSync (no external deps).
 * All queries use parameterized prepared statements.
 */

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

import type Database from 'better-sqlite3';

export type UserRole = 'player' | 'tester' | 'admin';

interface UserRow {
  id: number;
  username: string;
  display_name: string | null;
  role: string;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  displayName: string | null;
  role: UserRole;
  createdAt: string;
}

// ── Password Hashing ──

const SCRYPT_KEYLEN = 64;
const SALT_LEN = 16;

/**
 * Hash a password with a random salt using scrypt.
 * Returns `salt:hash` as hex strings.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LEN);
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

/**
 * Verify a password against a stored `salt:hash` string.
 * Uses timing-safe comparison to prevent timing attacks.
 */
export function verifyPassword(storedHash: string, password: string): boolean {
  const [saltHex, hashHex] = storedHash.split(':');
  if (!saltHex || !hashHex) return false;

  const salt = Buffer.from(saltHex, 'hex');
  const storedKey = Buffer.from(hashHex, 'hex');
  const derivedKey = scryptSync(password, salt, SCRYPT_KEYLEN);

  if (storedKey.length !== derivedKey.length) return false;
  return timingSafeEqual(storedKey, derivedKey);
}

// ── User CRUD ──

/**
 * Create a new user. Returns the created user (without password_hash).
 * Throws if username already exists (UNIQUE constraint).
 */
export function createUser(db: Database.Database, username: string, password: string): User {
  const passwordHash = hashPassword(password);

  const stmt = db.prepare(`
    INSERT INTO users (username, password_hash, display_name)
    VALUES (?, ?, ?)
  `);

  const result = stmt.run(username, passwordHash, username);
  const user = getUserById(db, Number(result.lastInsertRowid));
  if (!user) throw new Error(`Failed to create user: ${username}`);
  return user;
}

/**
 * Find a user by username (case-insensitive via COLLATE NOCASE).
 */
export function findUserByUsername(db: Database.Database, username: string): User | null {
  const stmt = db.prepare('SELECT id, username, display_name, role, created_at FROM users WHERE username = ?');
  const row = stmt.get(username) as UserRow | undefined;
  if (!row) return null;
  return mapRow(row);
}

/**
 * Get the stored password hash for a user (for verification).
 * Returns null if user not found.
 */
export function getPasswordHash(db: Database.Database, username: string): string | null {
  const stmt = db.prepare('SELECT password_hash FROM users WHERE username = ?');
  const row = stmt.get(username) as { password_hash: string } | undefined;
  return row?.password_hash ?? null;
}

/**
 * Find a user by ID.
 */
export function getUserById(db: Database.Database, id: number): User | null {
  const stmt = db.prepare('SELECT id, username, display_name, role, created_at FROM users WHERE id = ?');
  const row = stmt.get(id) as UserRow | undefined;
  if (!row) return null;
  return mapRow(row);
}

/** False for deleted and anonymized accounts (the latter have no password hash). */
export function isActiveUser(db: Database.Database, userId: number): boolean {
  return db.prepare(`SELECT 1 FROM users WHERE id = ? AND password_hash != ''`).get(userId) !== undefined;
}

/**
 * Remove a user's data and access. Only an anonymous row remains, because feedback
 * messages reference it. Idempotent.
 */
export function anonymizeUser(db: Database.Database, userId: number): void {
  db.transaction(() => {
    db.prepare(
      `UPDATE users SET username = ?, display_name = NULL, password_hash = '', role = 'player' WHERE id = ?`,
    ).run(`deleted:${String(userId)}`, userId); // ':' cannot be registered, so no collision
    db.prepare('UPDATE feedback SET nickname = ? WHERE user_id = ?').run(`deleted:${String(userId)}`, userId);
    for (const table of ['sessions', 'highscores', 'game_stats', 'daily_challenge_progress', 'player_progression']) {
      db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
    }
  })();
}

/**
 * Delete a user and all associated data (sessions, highscores, game_stats, feedback).
 * Uses a transaction to ensure atomicity.
 * Returns true if the user was found and deleted.
 */
export function deleteUser(db: Database.Database, userId: number): boolean {
  const txn = db.transaction(() => {
    // Delete associated data first (highscores + game_stats reference user_id without CASCADE)
    db.prepare('DELETE FROM highscores WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM game_stats WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM feedback WHERE user_id = ?').run(userId);
    // Sessions have ON DELETE CASCADE but delete explicitly for clarity
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    // Delete the user
    const result = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    return result.changes > 0;
  });
  return txn();
}

/**
 * Update the role of a user. Only allows valid role values.
 * Returns true if the user was found and updated.
 */
export function updateUserRole(db: Database.Database, userId: number, role: UserRole): boolean {
  const result = db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId);
  return result.changes > 0;
}

function mapRow(row: UserRow): User {
  const role = (row.role === 'tester' || row.role === 'admin') ? row.role : 'player';
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role,
    createdAt: row.created_at,
  };
}

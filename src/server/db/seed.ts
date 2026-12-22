/**
 * Admin seed account — creates an admin user from environment variables.
 * Idempotent: skips if user already exists, upgrades role if needed.
 */

import type Database from 'better-sqlite3';

import { createLogger } from '../logger';

import { createUser, findUserByUsername, getPasswordHash, updateUserRole, verifyPassword } from './user-repository';

const log = createLogger('seed');

/**
 * Seed an admin user if ADMIN_SEED_USERNAME and ADMIN_SEED_PASSWORD are set.
 * Safe to call on every server start — idempotent.
 */
export function seedAdminUser(db: Database.Database): void {
  const username = process.env['ADMIN_SEED_USERNAME'];
  const password = process.env['ADMIN_SEED_PASSWORD'];

  if (!username || !password) return; // Env vars not set — skip silently

  if (password.length < 8) {
    log.warn('ADMIN_SEED_PASSWORD must be at least 8 characters — skipping seed');
    return;
  }

  const existing = findUserByUsername(db, username);
  if (existing) {
    // Ensure existing user has admin role (in case role was changed)
    if (existing.role !== 'admin') {
      // Someone else may have registered the name before it was configured
      if (!verifyPassword(getPasswordHash(db, username) ?? '', password)) {
        log.warn(`User "${username}" exists with a different password — not promoted to admin`);
        return;
      }
      updateUserRole(db, existing.id, 'admin');
      log.info(`Upgraded existing user "${username}" to admin role`);
    }
    return;
  }

  const user = createUser(db, username, password);
  updateUserRole(db, user.id, 'admin');
  log.info(`Seeded admin user: ${username} (ID: ${String(user.id)})`);
}

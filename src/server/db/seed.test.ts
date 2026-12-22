import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initDatabase } from './database';
import { seedAdminUser } from './seed';
import { createUser, findUserByUsername, updateUserRole } from './user-repository';

describe('seedAdminUser', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
    vi.unstubAllEnvs();
  });

  it('does nothing when env vars are not set', () => {
    vi.stubEnv('ADMIN_SEED_USERNAME', '');
    vi.stubEnv('ADMIN_SEED_PASSWORD', '');
    seedAdminUser(db);
    expect(findUserByUsername(db, 'admin')).toBeNull();
  });

  it('creates admin user when both env vars are set', () => {
    vi.stubEnv('ADMIN_SEED_USERNAME', 'superadmin');
    vi.stubEnv('ADMIN_SEED_PASSWORD', 'securepass123');
    seedAdminUser(db);
    const user = findUserByUsername(db, 'superadmin');
    expect(user).not.toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(user!.role).toBe('admin');
  });

  it('skips when password is too short', () => {
    vi.stubEnv('ADMIN_SEED_USERNAME', 'admin');
    vi.stubEnv('ADMIN_SEED_PASSWORD', 'short');
    seedAdminUser(db);
    expect(findUserByUsername(db, 'admin')).toBeNull();
  });

  it('is idempotent — does not duplicate user on second call', () => {
    vi.stubEnv('ADMIN_SEED_USERNAME', 'admin');
    vi.stubEnv('ADMIN_SEED_PASSWORD', 'securepass123');
    seedAdminUser(db);
    seedAdminUser(db); // Second call
    const count = db.prepare('SELECT COUNT(*) as c FROM users WHERE username = ?').get('admin') as { c: number };
    expect(count.c).toBe(1);
  });

  it('does not promote a player who registered the name with another password', () => {
    createUser(db, 'admin', 'players-own-password');
    vi.stubEnv('ADMIN_SEED_USERNAME', 'admin');
    vi.stubEnv('ADMIN_SEED_PASSWORD', 'securepass123');
    seedAdminUser(db);
    expect(findUserByUsername(db, 'admin')?.role).toBe('player');
  });

  it('upgrades role if existing user is not admin', () => {
    vi.stubEnv('ADMIN_SEED_USERNAME', 'admin');
    vi.stubEnv('ADMIN_SEED_PASSWORD', 'securepass123');
    seedAdminUser(db);

    // Demote to player
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const user = findUserByUsername(db, 'admin')!;
    updateUserRole(db, user.id, 'player');
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(findUserByUsername(db, 'admin')!.role).toBe('player');

    // Re-seed should upgrade
    seedAdminUser(db);
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(findUserByUsername(db, 'admin')!.role).toBe('admin');
  });
});

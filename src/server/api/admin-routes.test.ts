// @vitest-environment node
import type Database from 'better-sqlite3';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { createSession, findSession } from '../db/session-repository';

import { createAdminApiRouter } from './admin-routes';

/**
 * Helper: make a GET request to an Express app and return parsed JSON response.
 */
async function requestGet(
  app: express.Express,
  path: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to get server address'));
        return;
      }
      const port = addr.port;
      const url = `http://127.0.0.1:${String(port)}${path}`;
      fetch(url)
        .then(async (res) => {
          const body = (await res.json()) as Record<string, unknown>;
          server.close();
          resolve({ status: res.status, body });
        })
        .catch((err: unknown) => {
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  });
}

/**
 * Helper: make a GET request returning raw response (status, headers, text).
 */
async function requestGetRaw(
  app: express.Express,
  path: string,
): Promise<{ status: number; headers: Record<string, string>; text: string }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to get server address'));
        return;
      }
      const port = addr.port;
      const url = `http://127.0.0.1:${String(port)}${path}`;
      fetch(url)
        .then(async (res) => {
          const text = await res.text();
          const headers: Record<string, string> = {};
          res.headers.forEach((value, key) => { headers[key] = value; });
          server.close();
          resolve({ status: res.status, headers, text });
        })
        .catch((err: unknown) => {
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  });
}

/**
 * Helper: make a DELETE request to an Express app and return parsed JSON response.
 */
async function requestDelete(
  app: express.Express,
  path: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to get server address'));
        return;
      }
      const port = addr.port;
      const url = `http://127.0.0.1:${String(port)}${path}`;
      fetch(url, { method: 'DELETE' })
        .then(async (res) => {
          const body = (await res.json()) as Record<string, unknown>;
          server.close();
          resolve({ status: res.status, body });
        })
        .catch((err: unknown) => {
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  });
}

/**
 * Helper: make a PATCH request with JSON body.
 */
async function requestPatch(
  app: express.Express,
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to get server address'));
        return;
      }
      const port = addr.port;
      const url = `http://127.0.0.1:${String(port)}${path}`;
      fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
        .then(async (res) => {
          const resBody = (await res.json()) as Record<string, unknown>;
          server.close();
          resolve({ status: res.status, body: resBody });
        })
        .catch((err: unknown) => {
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  });
}

/** Build an Express app with mocked admin auth and the admin router. */
function makeApp(db: Database.Database) {
  const app = express();
  app.use(express.json());
  // Mock admin auth: inject req.user so requireRole('admin') passes
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as Request & { user?: { id: number; role: string; username: string; displayName: string | null; createdAt: string } }).user = { id: 1, role: 'admin', username: 'admin', displayName: null, createdAt: new Date().toISOString() };
    next();
  });
  app.use('/api/v1', createAdminApiRouter(db));
  return app;
}

describe('Admin API routes', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  describe('GET /api/v1/admin/overview', () => {
    it('returns server stats with correct shape', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/overview');
      expect(res.status).toBe(200);
      expect(res.body['data']).toHaveProperty('totalUsers');
      expect(res.body['data']).toHaveProperty('totalGames');
      expect(res.body['data']).toHaveProperty('totalKills');
      expect(res.body['data']).toHaveProperty('gamesLast24h');
      expect(res.body['data']).toHaveProperty('activeSessions');
    });

    it('returns zero counts for empty database', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/overview');
      expect(res.status).toBe(200);
      const data = res.body['data'] as Record<string, unknown>;
      expect(data['totalUsers']).toBe(0);
      expect(data['totalGames']).toBe(0);
      expect(data['totalKills']).toBe(0);
    });

    it('counts registered users', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('alice', 'h1'), ('bob', 'h2')`).run();
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/overview');
      const data = res.body['data'] as Record<string, unknown>;
      expect(data['totalUsers']).toBe(2);
    });
  });

  describe('GET /api/v1/admin/activity', () => {
    it('returns an array', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/activity');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('returns empty array when no highscores exist', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/activity');
      expect(res.body['data']).toEqual([]);
    });
  });

  describe('GET /api/v1/admin/users', () => {
    it('returns an array', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/users');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('includes registered users in the list', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('charlie', 'hash')`).run();
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/users');
      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data.length).toBeGreaterThan(0);
      expect(data[0]).toHaveProperty('id');
      expect(data[0]).toHaveProperty('username');
      expect(data[0]).toHaveProperty('role');
      expect(data[0]).toHaveProperty('createdAt');
    });
  });

  describe('DELETE /api/v1/admin/users/:id', () => {
    beforeEach(() => {
      // The acting admin of makeApp() has id 1
      db.prepare(`INSERT INTO users (id, username, password_hash, role) VALUES (1, 'admin', 'hash', 'admin')`).run();
    });

    it('refuses to delete the acting admin', async () => {
      const res = await requestDelete(makeApp(db), '/api/v1/admin/users/1');
      expect(res.status).toBe(403);
      expect(db.prepare('SELECT username FROM users WHERE id = 1').get()).toEqual({ username: 'admin' });
    });

    it('works even if someone registered the name deleted_<id>', async () => {
      db.prepare(`INSERT INTO users (id, username, password_hash) VALUES (2, 'victim', 'h'), (3, 'deleted_2', 'h')`).run();
      const res = await requestDelete(makeApp(db), '/api/v1/admin/users/2');
      expect(res.status).toBe(200);
    });

    it('anonymizes a user (GDPR)', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('victim', 'secrethash')`).run();
      const user = db.prepare('SELECT id FROM users WHERE username = ?').get('victim') as { id: number };

      const app = makeApp(db);
      const res = await requestDelete(app, `/api/v1/admin/users/${String(user.id)}`);
      expect(res.status).toBe(200);
      expect((res.body['data'] as Record<string, unknown>)['deleted']).toBe(true);

      const updated = db.prepare('SELECT username, password_hash FROM users WHERE id = ?').get(user.id) as {
        username: string;
        password_hash: string;
      };
      expect(updated.username).toBe(`deleted:${String(user.id)}`);
      expect(updated.password_hash).toBe('');
    });

    it('ends the sessions and revokes the role of a deleted admin', async () => {
      db.prepare(
        `INSERT INTO users (username, display_name, password_hash, role) VALUES ('ex-admin', 'Real Name', 'hash', 'admin')`,
      ).run();
      const user = db.prepare('SELECT id FROM users WHERE username = ?').get('ex-admin') as { id: number };
      const session = createSession(db, user.id);
      expect(findSession(db, session.token)?.user.role).toBe('admin');

      const res = await requestDelete(makeApp(db), `/api/v1/admin/users/${String(user.id)}`);
      expect(res.status).toBe(200);

      expect(findSession(db, session.token)).toBeNull();
      expect(db.prepare('SELECT role, display_name FROM users WHERE id = ?').get(user.id)).toEqual({
        role: 'player',
        display_name: null,
      });
    });

    it.each(['abc', '2abc', '-1', '1.5', '0x10', '2e1', '2.0000000000000001'])('returns 400 for invalid user ID %s', async (id) => {
      const app = makeApp(db);
      const res = await requestDelete(app, `/api/v1/admin/users/${id}`);
      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/v1/admin/stats/difficulty', () => {
    it('returns an array', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/stats/difficulty');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('returns empty array when no highscores', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/stats/difficulty');
      expect(res.body['data']).toEqual([]);
    });
  });

  describe('GET /api/v1/admin/feedback', () => {
    it('returns an array', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/feedback');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('returns empty array when no feedback', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/feedback');
      expect(res.body['data']).toEqual([]);
    });
  });

  describe('GET /api/v1/admin/feedback/export (CSV injection protection)', () => {
    it('returns CSV content-type', async () => {
      const app = makeApp(db);
      const res = await requestGetRaw(app, '/api/v1/admin/feedback/export');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
    });

    it('escapes newlines in CSV fields to prevent injection', async () => {
      // Need a valid user for FK constraint
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('hacker', 'x')`).run();
      const userId = (db.prepare('SELECT id FROM users WHERE username = ?').get('hacker') as { id: number }).id;
      db.prepare(
        `INSERT INTO feedback (user_id, category, message, status, nickname)
         VALUES (?, 'bug', 'line1\ninjected,row,here', 'new', 'hacker')`,
      ).run(userId);

      const app = makeApp(db);
      const res = await requestGetRaw(app, '/api/v1/admin/feedback/export');
      expect(res.status).toBe(200);
      // Newline inside field should be replaced with space, not create a new row
      expect(res.text).not.toContain('\ninjected');
    });

    it('prevents formula injection by prefixing dangerous chars', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('attacker', 'x')`).run();
      const userId = (db.prepare('SELECT id FROM users WHERE username = ?').get('attacker') as { id: number }).id;
      db.prepare(
        `INSERT INTO feedback (user_id, category, message, status, nickname)
         VALUES (?, 'bug', '=cmd|calc', 'new', 'attacker')`,
      ).run(userId);

      const app = makeApp(db);
      const res = await requestGetRaw(app, '/api/v1/admin/feedback/export');
      expect(res.status).toBe(200);
      // The formula injection char should be prefixed with apostrophe
      expect(res.text).toContain("'=cmd|calc");
    });
  });

  describe('GET /api/v1/admin/users?search=', () => {
    it('filters users by search query', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('alice', 'h1'), ('bob', 'h2'), ('alicia', 'h3')`).run();
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/users?search=ali');
      expect(res.status).toBe(200);
      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data).toHaveLength(2);
      expect(data.map((u) => u['username'])).toContain('alice');
      expect(data.map((u) => u['username'])).toContain('alicia');
    });

    it('returns all users when search is empty', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('alice', 'h1'), ('bob', 'h2')`).run();
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/users?search=');
      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data).toHaveLength(2);
    });
  });

  describe('PATCH /api/v1/admin/users/:id/role', () => {
    it('updates user role', async () => {
      // Insert a dummy user first so the target gets id > 1 (mock admin has id=1)
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('dummy', 'h0')`).run();
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('target', 'h1')`).run();
      const user = db.prepare('SELECT id FROM users WHERE username = ?').get('target') as { id: number };
      expect(user.id).toBeGreaterThan(1); // Ensure not same as mock admin
      const app = makeApp(db);
      const res = await requestPatch(app, `/api/v1/admin/users/${String(user.id)}/role`, { role: 'tester' });
      expect(res.status).toBe(200);
      expect((res.body['data'] as Record<string, unknown>)['updated']).toBe(true);
      const updated = db.prepare('SELECT role FROM users WHERE id = ?').get(user.id) as { role: string };
      expect(updated.role).toBe('tester');
    });

    it('rejects invalid role', async () => {
      const app = makeApp(db);
      const res = await requestPatch(app, '/api/v1/admin/users/999/role', { role: 'superadmin' });
      expect(res.status).toBe(400);
    });

    it('prevents self-role-change (403)', async () => {
      // The mock injects user id=1, so try to change id=1's role
      const app = makeApp(db);
      const res = await requestPatch(app, '/api/v1/admin/users/1/role', { role: 'player' });
      expect(res.status).toBe(403);
      expect(res.body['error']).toContain('Cannot change your own role');
    });
  });

  describe('PATCH /api/v1/admin/feedback/:id/status', () => {
    it('updates feedback status', async () => {
      db.prepare(`INSERT INTO users (username, password_hash) VALUES ('fb-user', 'h1')`).run();
      const userId = (db.prepare('SELECT id FROM users WHERE username = ?').get('fb-user') as { id: number }).id;
      db.prepare(`INSERT INTO feedback (user_id, category, message, status, nickname) VALUES (?, 'bug', 'broken thing', 'new', 'fb-user')`).run(userId);
      const fbId = (db.prepare('SELECT id FROM feedback ORDER BY id DESC LIMIT 1').get() as { id: number }).id;

      const app = makeApp(db);
      const res = await requestPatch(app, `/api/v1/admin/feedback/${String(fbId)}/status`, { status: 'reviewed' });
      expect(res.status).toBe(200);
      expect((res.body['data'] as Record<string, unknown>)['updated']).toBe(true);
    });

    it('rejects invalid status', async () => {
      const app = makeApp(db);
      const res = await requestPatch(app, '/api/v1/admin/feedback/1/status', { status: 'invalid' });
      expect(res.status).toBe(400);
    });

    it('returns 404 for non-existent feedback', async () => {
      const app = makeApp(db);
      const res = await requestPatch(app, '/api/v1/admin/feedback/9999/status', { status: 'done' });
      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/v1/admin/stats/top-players', () => {
    it('returns an array', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/stats/top-players');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('returns player stats when data exists', async () => {
      db.prepare(`INSERT INTO game_stats (nickname, total_games, total_kills, total_deaths, total_boss_kills, best_wave, best_kills, total_playtime_seconds) VALUES ('pro', 50, 2000, 10, 5, 30, 500, 7200)`).run();
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/stats/top-players');
      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data.length).toBeGreaterThan(0);
      expect(data[0]?.['nickname']).toBe('pro');
    });
  });

  describe('GET /api/v1/admin/logs', () => {
    it('returns an array of log entries', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/logs');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body['data'])).toBe(true);
    });

    it('respects limit parameter', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/logs?limit=5');
      expect(res.status).toBe(200);
      const data = res.body['data'] as unknown[];
      expect(data.length).toBeLessThanOrEqual(5);
    });

    it('filters by level parameter', async () => {
      const app = makeApp(db);
      const res = await requestGet(app, '/api/v1/admin/logs?level=error');
      expect(res.status).toBe(200);
      const data = res.body['data'] as Array<Record<string, unknown>>;
      for (const entry of data) {
        expect(entry['level']).toBe('error');
      }
    });
  });

  describe('requireRole enforcement', () => {
    it('returns 401 when no user is set', async () => {
      // Build app WITHOUT injecting req.user
      const app = express();
      app.use(express.json());
      app.use('/api/v1', createAdminApiRouter(db));

      const res = await requestGet(app, '/api/v1/admin/overview');
      expect(res.status).toBe(401);
    });

    it('returns 403 when user is not an admin', async () => {
      const app = express();
      app.use(express.json());
      app.use((req: Request, _res: Response, next: NextFunction) => {
        (req as Request & { user?: { id: number; role: string; username: string; displayName: string | null; createdAt: string } }).user = { id: 2, role: 'player', username: 'player', displayName: null, createdAt: new Date().toISOString() };
        next();
      });
      app.use('/api/v1', createAdminApiRouter(db));

      const res = await requestGet(app, '/api/v1/admin/overview');
      expect(res.status).toBe(403);
    });
  });
});

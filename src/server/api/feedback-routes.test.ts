import type Database from 'better-sqlite3';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { createUser, updateUserRole } from '../db/user-repository';

import { createFeedbackRouter } from './feedback-routes';
import { sessionMiddleware } from './session-middleware';

// ── Test HTTP helper ──

async function request(
  app: express.Express,
  method: string,
  path: string,
  opts: { body?: unknown; cookie?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') { server.close(); reject(new Error('No address')); return; }

      const port = addr.port;
      const url = `http://127.0.0.1:${String(port)}${path}`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (opts.cookie) headers['Cookie'] = opts.cookie;

      fetch(url, {
        method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      })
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

// ── Setup helpers ──

function makeApp(db: Database.Database, userMock: { id: number; username: string; role: string } | null = null) {
  const app = express();
  app.use(express.json());

  // Inject mock user without session cookie overhead
  app.use((req, _res, next) => {
    req.user = userMock
      ? {
          id: userMock.id,
          username: userMock.username,
          displayName: userMock.username,
          role: userMock.role as 'player' | 'tester' | 'admin',
          createdAt: '',
        }
      : null;
    next();
  });

  app.use('/api/v1/feedback', createFeedbackRouter(db));
  return app;
}

// ── Tests ──

describe('POST /api/v1/feedback', () => {
  let db: Database.Database;

  beforeEach(() => { db = initMemoryDatabase(); });
  afterEach(() => { db.close(); });

  it('returns 401 when not authenticated', async () => {
    const app = makeApp(db, null);
    const res = await request(app, 'POST', '/api/v1/feedback', {
      body: { category: 'bug', message: 'Test bug report' },
    });
    expect(res.status).toBe(401);
  });

  it('accepts valid feedback from authenticated player', async () => {
    const user = createUser(db, 'TestPlayer', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });

    const res = await request(app, 'POST', '/api/v1/feedback', {
      body: { category: 'bug', message: 'Something is broken here' },
    });

    expect(res.status).toBe(201);
    const data = res.body['data'] as Record<string, unknown>;
    expect(data['category']).toBe('bug');
    expect(data['status']).toBe('new');
    expect(data['userId']).toBe(user.id);
  });

  it('rejects invalid category', async () => {
    const user = createUser(db, 'TestPlayer2', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });

    const res = await request(app, 'POST', '/api/v1/feedback', {
      body: { category: 'invalid', message: 'Test' },
    });
    expect(res.status).toBe(400);
  });

  it('rejects message too short', async () => {
    const user = createUser(db, 'TestPlayer3', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });

    const res = await request(app, 'POST', '/api/v1/feedback', {
      body: { category: 'bug', message: 'Hi' },
    });
    expect(res.status).toBe(400);
  });

  it('stores optional context fields', async () => {
    const user = createUser(db, 'TestPlayer4', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });

    const res = await request(app, 'POST', '/api/v1/feedback', {
      body: { category: 'balance', message: 'Wave 10 is too hard', waveNumber: 10, difficulty: 'hard', mapSeed: 'ABC123' },
    });

    expect(res.status).toBe(201);
    const data = res.body['data'] as Record<string, unknown>;
    expect(data['waveNumber']).toBe(10);
    expect(data['difficulty']).toBe('hard');
    expect(data['mapSeed']).toBe('ABC123');
  });
});

describe('GET /api/v1/feedback', () => {
  let db: Database.Database;

  beforeEach(() => { db = initMemoryDatabase(); });
  afterEach(() => { db.close(); });

  it('returns 403 for player role', async () => {
    const user = createUser(db, 'PlayerUser', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });
    const res = await request(app, 'GET', '/api/v1/feedback');
    expect(res.status).toBe(403);
  });

  it('returns 403 for tester role', async () => {
    const user = createUser(db, 'TesterUser', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'tester' });
    const res = await request(app, 'GET', '/api/v1/feedback');
    expect(res.status).toBe(403);
  });

  it('returns 200 with empty list for admin', async () => {
    const user = createUser(db, 'AdminUser', 'pass123');
    updateUserRole(db, user.id, 'admin');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'admin' });
    const res = await request(app, 'GET', '/api/v1/feedback');
    expect(res.status).toBe(200);
    expect(res.body['data']).toEqual([]);
    const meta = res.body['meta'] as Record<string, unknown>;
    expect(meta['total']).toBe(0);
  });

  it('returns paginated feedback for admin', async () => {
    const user = createUser(db, 'AdminFeedbackUser', 'pass123');
    updateUserRole(db, user.id, 'admin');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'admin' });

    // Submit 3 feedback items
    const playerApp = makeApp(db, { id: user.id, username: 'AdminFeedbackUser', role: 'player' });
    for (let i = 0; i < 3; i++) {
      await request(playerApp, 'POST', '/api/v1/feedback', {
        body: { category: 'bug', message: `Bug report number ${String(i + 1)}` },
      });
    }

    const res = await request(app, 'GET', '/api/v1/feedback?limit=2&page=1');
    expect(res.status).toBe(200);
    const data = res.body['data'] as unknown[];
    expect(data.length).toBe(2);
    const meta = res.body['meta'] as Record<string, unknown>;
    expect(meta['total']).toBe(3);
    expect(meta['pages']).toBe(2);
  });
});

describe('PATCH /api/v1/feedback/:id', () => {
  let db: Database.Database;

  beforeEach(() => { db = initMemoryDatabase(); });
  afterEach(() => { db.close(); });

  it('returns 404 for non-existent ID', async () => {
    const user = createUser(db, 'AdminPatchUser', 'pass123');
    updateUserRole(db, user.id, 'admin');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'admin' });
    const res = await request(app, 'PATCH', '/api/v1/feedback/99999', { body: { status: 'reviewed' } });
    expect(res.status).toBe(404);
  });

  it('admin can update status and adminNotes', async () => {
    const user = createUser(db, 'AdminUpdateUser', 'pass123');
    updateUserRole(db, user.id, 'admin');

    const playerApp = makeApp(db, { id: user.id, username: user.username, role: 'player' });
    const submitRes = await request(playerApp, 'POST', '/api/v1/feedback', {
      body: { category: 'suggestion', message: 'Add more weapons please!' },
    });
    const feedbackId = (submitRes.body['data'] as Record<string, unknown>)['id'] as number;

    const adminApp = makeApp(db, { id: user.id, username: user.username, role: 'admin' });
    const patchRes = await request(adminApp, 'PATCH', `/api/v1/feedback/${String(feedbackId)}`, {
      body: { status: 'accepted', adminNotes: 'Good idea!' },
    });

    expect(patchRes.status).toBe(200);
    const data = patchRes.body['data'] as Record<string, unknown>;
    expect(data['status']).toBe('accepted');
    expect(data['adminNotes']).toBe('Good idea!');
  });

  it('returns 403 for non-admin', async () => {
    const user = createUser(db, 'PlayerPatchUser', 'pass123');
    const app = makeApp(db, { id: user.id, username: user.username, role: 'player' });
    const res = await request(app, 'PATCH', '/api/v1/feedback/1', { body: { status: 'reviewed' } });
    expect(res.status).toBe(403);
  });

  // Verify session-middleware type augmentation is imported
  void sessionMiddleware;
});

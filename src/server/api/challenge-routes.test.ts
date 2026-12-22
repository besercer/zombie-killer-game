/**
 * Unit tests for challenge-routes.ts — GET /challenges/today + POST /challenges/progress
 */

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { createUser } from '../db/user-repository';

import { createChallengeRouter } from './challenge-routes';

// ------------------------------------------------------------------
// Mini Express-like harness for testing
// ------------------------------------------------------------------

function makeReq(opts: {
  method?: string;
  body?: unknown;
  user?: { id: number; username: string; displayName: string | null; role: string } | null;
}) {
  return {
    method: opts.method ?? 'GET',
    body: opts.body ?? {},
    user: opts.user ?? null,
    headers: {},
    query: {},
    params: {},
  };
}

type StatusCode = number;
interface ResCapture {
  statusCode: StatusCode;
  body: unknown;
  status: (code: number) => ResCapture;
  json: (data: unknown) => ResCapture;
}

function makeRes(): ResCapture {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.body = data;
      return this;
    },
  };
  return res;
}

// ------------------------------------------------------------------

describe('challenge-routes', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  describe('GET /challenges/today (guest)', () => {
    it('returns 3 challenges with progress=0 for guest users', () => {
      const router = createChallengeRouter(db);
      // Find the GET /challenges/today handler
      const handler = (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
        .find((l) => l.route?.path === '/challenges/today')
        ?.route?.stack.at(-1)?.handle;

      expect(handler).toBeDefined();

      const req = makeReq({ user: null });
      const res = makeRes();
      handler?.(req, res);

      const body = res.body as { data: unknown[]; meta: { date: string; total: number } };
      expect(body.data).toHaveLength(3);
      const first = body.data[0] as { progress: number; completed: boolean; streakDays: number };
      expect(first.progress).toBe(0);
      expect(first.completed).toBe(false);
      expect(first.streakDays).toBe(0);
    });

    it('returns challenges with user progress if authenticated', () => {
      // Create a user
      const user = createUser(db, 'testuser', 'hash');
      const router = createChallengeRouter(db);
      const handler = (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
        .find((l) => l.route?.path === '/challenges/today')
        ?.route?.stack.at(-1)?.handle;

      const req = makeReq({ user: { id: user.id, username: 'testuser', displayName: null, role: 'player' } });
      const res = makeRes();
      handler?.(req, res);

      const body = res.body as { data: Array<{ id: string; progress: number; completed: boolean }> };
      expect(body.data).toHaveLength(3);
      // All should have progress 0 initially
      expect(body.data.every((c) => c.progress === 0)).toBe(true);
    });
  });

  describe('POST /challenges/progress', () => {
    it('returns 401 for unauthenticated users', () => {
      const router = createChallengeRouter(db);
      const handler = (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
        .find((l) => l.route?.path === '/challenges/progress')
        ?.route?.stack.at(-1)?.handle;

      const req = makeReq({ user: null, method: 'POST', body: { wave: 10, kills: 50, accuracy: 0.75 } });
      const res = makeRes();
      handler?.(req, res);

      expect(res.statusCode).toBe(401);
    });

    it('returns 400 for invalid input schema', () => {
      const user2 = createUser(db, 'testuser2', 'hash');
      const router = createChallengeRouter(db);
      const handler = (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
        .find((l) => l.route?.path === '/challenges/progress')
        ?.route?.stack.at(-1)?.handle;

      const req = makeReq({
        user: { id: user2.id, username: 'testuser2', displayName: null, role: 'player' },
        method: 'POST',
        body: { wave: -1, kills: 'bad', accuracy: 2 }, // invalid
      });
      const res = makeRes();
      handler?.(req, res);

      expect(res.statusCode).toBe(400);
    });

    it('updates progress for authenticated user on high kills', () => {
      const killer = createUser(db, 'killer', 'hash');
      const router = createChallengeRouter(db);
      const handler = (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
        .find((l) => l.route?.path === '/challenges/progress')
        ?.route?.stack.at(-1)?.handle;

      const req = makeReq({
        user: { id: killer.id, username: 'killer', displayName: null, role: 'player' },
        method: 'POST',
        body: { wave: 20, kills: 250, accuracy: 0.95, bossKills: 0, damageDealt: 12000, noDamageWaves: 0, playerCount: 1 },
      });
      const res = makeRes();
      handler?.(req, res);

      const body = res.body as { data: Array<{ id: string; completed: boolean; progress: number }> };
      expect(res.statusCode).toBe(200);
      expect(body.data).toHaveLength(3);
      // At least some challenges should show progress
      const totalProgress = body.data.reduce((s, c) => s + (c.progress > 0 ? 1 : 0), 0);
      expect(totalProgress).toBeGreaterThan(0);
    });
  });
});

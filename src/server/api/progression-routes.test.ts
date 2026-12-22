/**
 * Unit tests for progression-routes.ts — GET /progression/me + POST /progression/run
 */

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { progressionConfig } from '../../shared/config';
import { upsertChallengeProgress } from '../db/challenge-repository';
import { initMemoryDatabase } from '../db/database';
import { addRunXp } from '../db/progression-repository';
import { createUser } from '../db/user-repository';

import { createProgressionRouter } from './progression-routes';

// ------------------------------------------------------------------
// Mini Express-like harness (same pattern as challenge-routes.test.ts)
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

interface ResCapture {
  statusCode: number;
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

function getHandler(db: Database.Database, path: string) {
  const router = createProgressionRouter(db);
  return (router.stack as { route?: { path: string; stack: Array<{ handle: (req: unknown, res: unknown) => void }> } }[])
    .find((l) => l.route?.path === path)
    ?.route?.stack.at(-1)?.handle;
}

function asUser(id: number, username: string) {
  return { id, username, displayName: null, role: 'player' };
}

// ------------------------------------------------------------------

describe('progression-routes', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  describe('GET /progression/me', () => {
    it('returns 401 for unauthenticated users', () => {
      const handler = getHandler(db, '/progression/me');
      const res = makeRes();
      handler?.(makeReq({ user: null }), res);
      expect(res.statusCode).toBe(401);
    });

    it('returns zero-state for a fresh user', () => {
      const user = createUser(db, 'fresh', 'hash');
      const handler = getHandler(db, '/progression/me');
      const res = makeRes();
      handler?.(makeReq({ user: asUser(user.id, 'fresh') }), res);

      const body = res.body as { data: { xp: number; rank: { id: string }; nextRank: { id: string } } };
      expect(body.data.xp).toBe(0);
      expect(body.data.rank.id).toBe('rekrut');
      expect(body.data.nextRank.id).toBe('ueberlebender');
    });

    it('returns persisted XP with derived rank and unlocks', () => {
      const user = createUser(db, 'veteran-user', 'hash');
      addRunXp(db, user.id, 4000);
      const handler = getHandler(db, '/progression/me');
      const res = makeRes();
      handler?.(makeReq({ user: asUser(user.id, 'veteran-user') }), res);

      const body = res.body as { data: { xp: number; rank: { id: string }; unlocks: Array<{ id: number }> } };
      expect(body.data.xp).toBe(4000);
      expect(body.data.rank.id).toBe('veteran');
      expect(body.data.unlocks.map((u) => u.id)).toEqual([5, 6, 7]);
    });
  });

  describe('POST /progression/run', () => {
    it('returns 401 for unauthenticated users', () => {
      const handler = getHandler(db, '/progression/run');
      const res = makeRes();
      handler?.(makeReq({ user: null, method: 'POST', body: { wave: 5, kills: 10, bossKills: 0 } }), res);
      expect(res.statusCode).toBe(401);
    });

    it('rejects out-of-cap values with 400', () => {
      const user = createUser(db, 'cheater', 'hash');
      const handler = getHandler(db, '/progression/run');

      for (const body of [
        { wave: 999, kills: 10, bossKills: 0 }, // wave > 200
        { wave: 10, kills: 601, bossKills: 0 }, // kills > wave*60
        { wave: 8, kills: 10, bossKills: 3 }, // bossKills > ceil(wave/4)
        { wave: 'x', kills: 10, bossKills: 0 }, // wrong type
      ]) {
        const res = makeRes();
        handler?.(makeReq({ user: asUser(user.id, 'cheater'), method: 'POST', body }), res);
        expect(res.statusCode).toBe(400);
      }
    });

    it('computes XP server-side and ignores any client XP field', () => {
      const user = createUser(db, 'runner', 'hash');
      const handler = getHandler(db, '/progression/run');
      const res = makeRes();
      handler?.(
        makeReq({
          user: asUser(user.id, 'runner'),
          method: 'POST',
          // xp field must be ignored — server derives from run facts
          body: { wave: 10, kills: 100, bossKills: 2, difficulty: 'normal', xp: 999999 },
        }),
        res,
      );

      const body = res.body as { data: { xpGained: number; totalXp: number; rank: { id: string }; rankUp: boolean } };
      expect(res.statusCode).toBe(200);
      // 10*25 + 100*2 + 2*150 = 750
      expect(body.data.xpGained).toBe(750);
      expect(body.data.totalXp).toBe(750);
      expect(body.data.rank.id).toBe('ueberlebender');
      expect(body.data.rankUp).toBe(true);
    });

    it('clamps a huge (but schema-valid) run at maxXpPerRun', () => {
      const user = createUser(db, 'grinder', 'hash');
      const handler = getHandler(db, '/progression/run');
      const res = makeRes();
      handler?.(
        makeReq({
          user: asUser(user.id, 'grinder'),
          method: 'POST',
          body: { wave: 200, kills: 12000, bossKills: 50, difficulty: 'nightmare' },
        }),
        res,
      );

      const body = res.body as { data: { xpGained: number; breakdown: { capped: boolean } } };
      expect(body.data.xpGained).toBe(progressionConfig.xpRules.maxXpPerRun);
      expect(body.data.breakdown.capped).toBe(true);
    });

    it('grants challenge XP from server-side progress exactly once', () => {
      const user = createUser(db, 'challenger', 'hash');
      const today = new Date().toISOString().slice(0, 10);
      upsertChallengeProgress(db, user.id, 'c1', today, 10, true);

      const handler = getHandler(db, '/progression/run');

      // First run: challenge completion counted (+200)
      const res1 = makeRes();
      handler?.(makeReq({ user: asUser(user.id, 'challenger'), method: 'POST', body: { wave: 1, kills: 0, bossKills: 0 } }), res1);
      const body1 = res1.body as { data: { xpGained: number; breakdown: { challengeXp: number } } };
      expect(body1.data.breakdown.challengeXp).toBe(200);
      expect(body1.data.xpGained).toBe(225); // 25 wave XP + 200 challenge XP

      // Second run: same completion must NOT be counted again
      const res2 = makeRes();
      handler?.(makeReq({ user: asUser(user.id, 'challenger'), method: 'POST', body: { wave: 1, kills: 0, bossKills: 0 } }), res2);
      const body2 = res2.body as { data: { xpGained: number; breakdown: { challengeXp: number } } };
      expect(body2.data.breakdown.challengeXp).toBe(0);
      expect(body2.data.xpGained).toBe(25);
    });

    it('never applies the MP bonus via REST', () => {
      const user = createUser(db, 'mp-claimer', 'hash');
      const handler = getHandler(db, '/progression/run');
      const res = makeRes();
      handler?.(
        makeReq({
          user: asUser(user.id, 'mp-claimer'),
          method: 'POST',
          body: { wave: 10, kills: 100, bossKills: 2, isMultiplayer: true },
        }),
        res,
      );
      const body = res.body as { data: { xpGained: number; breakdown: { mpMultiplier: number } } };
      expect(body.data.breakdown.mpMultiplier).toBe(1.0);
      expect(body.data.xpGained).toBe(750);
    });
  });
});

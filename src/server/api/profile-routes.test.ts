// @vitest-environment node
/**
 * Integration tests for GET /api/v1/profile/:nickname
 */

import type Database from 'better-sqlite3';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { insertHighscore } from '../db/highscore-repository';
import { upsertGameStats } from '../db/stats-repository';

import { createProfileRouter } from './profile-routes';

/**
 * Make an HTTP GET request against an ephemeral Express server and return the
 * parsed JSON response and HTTP status code.
 */
async function request(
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

function makeApp(db: Database.Database): express.Express {
  const app = express();
  app.use(express.json());
  // Minimal requestId middleware so req.requestId is defined.
  app.use((_req, _res, next) => {
    (_req as express.Request & { requestId: string }).requestId = 'test-id';
    next();
  });
  app.use('/api/v1', createProfileRouter(db));
  return app;
}

describe('GET /api/v1/profile/:nickname', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initMemoryDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it('returns 404 for an unknown player', async () => {
    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/UnknownXYZ');
    expect(res.status).toBe(404);
    expect(res.body['error']).toBeDefined();
  });

  it('returns 400 for a nickname that is too long', async () => {
    const app = makeApp(db);
    const longNick = 'a'.repeat(33);
    const res = await request(app, `/api/v1/profile/${longNick}`);
    expect(res.status).toBe(400);
  });

  it('returns profile data for an existing player', async () => {
    upsertGameStats(db, 'TestPlayer', {
      kills: 100,
      bossKills: 2,
      deaths: 1,
      wave: 15,
      durationSeconds: 300,
    });
    insertHighscore(db, {
      nickname: 'TestPlayer',
      wave: 15,
      kills: 100,
      bossKills: 2,
      accuracy: 0.72,
      damageDealt: 5000,
      durationSeconds: 300,
      playerCount: 1,
      characterClass: 'soldier',
      difficulty: 'normal',
    });

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/TestPlayer');
    expect(res.status).toBe(200);

    const data = res.body['data'] as Record<string, unknown>;
    expect(data['nickname']).toBe('TestPlayer');
    expect(data['bestWave']).toBe(15);
    expect(data['totalKills']).toBe(100);
    expect(data['totalBossKills']).toBe(2);
    expect(data['totalGames']).toBe(1);
  });

  it('includes recent games in the profile', async () => {
    upsertGameStats(db, 'TestPlayer', {
      kills: 50,
      bossKills: 0,
      deaths: 1,
      wave: 10,
      durationSeconds: 180,
    });
    insertHighscore(db, {
      nickname: 'TestPlayer',
      wave: 10,
      kills: 50,
      bossKills: 0,
      accuracy: 0.6,
      damageDealt: 2000,
      durationSeconds: 180,
      playerCount: 1,
      characterClass: 'medic',
      difficulty: 'easy',
    });

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/TestPlayer');
    expect(res.status).toBe(200);

    const data = res.body['data'] as Record<string, unknown>;
    const recentGames = data['recentGames'] as unknown[];
    expect(recentGames).toHaveLength(1);

    const game = recentGames[0] as Record<string, unknown>;
    expect(game['wave']).toBe(10);
    expect(game['kills']).toBe(50);
    expect(game['characterClass']).toBe('medic');
    expect(game['difficulty']).toBe('easy');
  });

  it('computes avgAccuracy correctly from 0-1 stored values', async () => {
    upsertGameStats(db, 'AccuracyPlayer', {
      kills: 20,
      bossKills: 0,
      deaths: 0,
      wave: 5,
      durationSeconds: 60,
    });
    insertHighscore(db, {
      nickname: 'AccuracyPlayer',
      wave: 5,
      kills: 20,
      bossKills: 0,
      accuracy: 0.5,   // 50%
      damageDealt: 1000,
      durationSeconds: 60,
      playerCount: 1,
    });
    insertHighscore(db, {
      nickname: 'AccuracyPlayer',
      wave: 3,
      kills: 10,
      bossKills: 0,
      accuracy: 0.8,   // 80%
      damageDealt: 500,
      durationSeconds: 40,
      playerCount: 1,
    });

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/AccuracyPlayer');
    expect(res.status).toBe(200);

    const data = res.body['data'] as Record<string, unknown>;
    // Average of 50% and 80% = 65%
    expect(data['avgAccuracy']).toBe(65);
  });

  it('is case-insensitive for the nickname lookup', async () => {
    upsertGameStats(db, 'CaseSensitive', {
      kills: 10,
      bossKills: 0,
      deaths: 0,
      wave: 3,
      durationSeconds: 60,
    });

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/casesensitive');
    expect(res.status).toBe(200);
    const data = res.body['data'] as Record<string, unknown>;
    expect(data['nickname']).toBe('CaseSensitive');
  });

  it('returns favoriteClass based on most-played class', async () => {
    upsertGameStats(db, 'ClassPlayer', {
      kills: 0,
      bossKills: 0,
      deaths: 0,
      wave: 1,
      durationSeconds: 10,
    });
    // 2 soldier games, 1 medic game → favorite should be soldier
    insertHighscore(db, {
      nickname: 'ClassPlayer',
      wave: 1,
      kills: 0,
      bossKills: 0,
      accuracy: 0,
      damageDealt: 0,
      durationSeconds: 10,
      playerCount: 1,
      characterClass: 'soldier',
    });
    insertHighscore(db, {
      nickname: 'ClassPlayer',
      wave: 2,
      kills: 0,
      bossKills: 0,
      accuracy: 0,
      damageDealt: 0,
      durationSeconds: 10,
      playerCount: 1,
      characterClass: 'soldier',
    });
    insertHighscore(db, {
      nickname: 'ClassPlayer',
      wave: 3,
      kills: 0,
      bossKills: 0,
      accuracy: 0,
      damageDealt: 0,
      durationSeconds: 10,
      playerCount: 1,
      characterClass: 'medic',
    });

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/ClassPlayer');
    expect(res.status).toBe(200);
    const data = res.body['data'] as Record<string, unknown>;
    expect(data['favoriteClass']).toBe('soldier');
  });

  it('limits recent games to 10 entries', async () => {
    upsertGameStats(db, 'ManyGames', {
      kills: 0,
      bossKills: 0,
      deaths: 0,
      wave: 1,
      durationSeconds: 1,
    });
    // Insert 15 highscores
    for (let i = 0; i < 15; i++) {
      insertHighscore(db, {
        nickname: 'ManyGames',
        wave: i + 1,
        kills: i,
        bossKills: 0,
        accuracy: 0,
        damageDealt: 0,
        durationSeconds: 10,
        playerCount: 1,
      });
    }

    const app = makeApp(db);
    const res = await request(app, '/api/v1/profile/ManyGames');
    expect(res.status).toBe(200);
    const data = res.body['data'] as Record<string, unknown>;
    const recentGames = data['recentGames'] as unknown[];
    expect(recentGames).toHaveLength(10);
  });
});

import type Database from 'better-sqlite3';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { insertHighscore, type NewHighscore } from '../db/highscore-repository';
import { upsertGameStats } from '../db/stats-repository';

import { createHighscoreRouter } from './highscore-routes';

/**
 * Helper: make a request to an Express app and return parsed JSON response.
 * Uses Node's built-in http module to avoid supertest dependency.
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

describe('Highscore Routes', () => {
  let db: Database.Database;
  let app: express.Express;

  const sampleEntry: NewHighscore = {
    nickname: 'TestPlayer',
    wave: 10,
    kills: 42,
    bossKills: 0,
    accuracy: 0.75,
    damageDealt: 1200,
    durationSeconds: 300,
    playerCount: 1,
  };

  beforeEach(() => {
    db = initMemoryDatabase();
    app = express();
    app.use('/api/v1', createHighscoreRouter(db));
  });

  afterEach(() => {
    db.close();
  });

  describe('GET /api/v1/highscores', () => {
    it('returns empty list when no entries', async () => {
      const res = await request(app, '/api/v1/highscores');
      expect(res.status).toBe(200);
      expect(res.body['data']).toEqual([]);
      expect((res.body['meta'] as Record<string, unknown>)['total']).toBe(0);
    });

    it('returns top highscores sorted by wave DESC, kills DESC', async () => {
      insertHighscore(db, { ...sampleEntry, wave: 5, kills: 10 });
      insertHighscore(db, { ...sampleEntry, wave: 10, kills: 30 });
      insertHighscore(db, { ...sampleEntry, wave: 10, kills: 20 });

      const res = await request(app, '/api/v1/highscores');
      expect(res.status).toBe(200);

      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data).toHaveLength(3);
      expect(data[0]?.['wave']).toBe(10);
      expect(data[0]?.['kills']).toBe(30);
      expect(data[1]?.['wave']).toBe(10);
      expect(data[1]?.['kills']).toBe(20);
      expect(data[2]?.['wave']).toBe(5);
    });

    it('returns total count in meta', async () => {
      insertHighscore(db, sampleEntry);
      insertHighscore(db, { ...sampleEntry, nickname: 'Player2' });

      const res = await request(app, '/api/v1/highscores');
      expect((res.body['meta'] as Record<string, unknown>)['total']).toBe(2);
    });

    it('filters by nickname when query param provided', async () => {
      insertHighscore(db, { ...sampleEntry, nickname: 'Alice', wave: 5 });
      insertHighscore(db, { ...sampleEntry, nickname: 'Bob', wave: 10 });
      insertHighscore(db, { ...sampleEntry, nickname: 'Alice', wave: 8 });

      const res = await request(app, '/api/v1/highscores?nickname=Alice');
      expect(res.status).toBe(200);

      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data).toHaveLength(2);
      expect(data.every((d) => d['nickname'] === 'Alice')).toBe(true);
    });

    it('returns empty list for unknown nickname', async () => {
      insertHighscore(db, sampleEntry);

      const res = await request(app, '/api/v1/highscores?nickname=Unknown');
      expect(res.status).toBe(200);

      const data = res.body['data'] as Array<Record<string, unknown>>;
      expect(data).toHaveLength(0);
    });
  });

  describe('GET /api/v1/stats/:nickname', () => {
    it('returns 404 for unknown player', async () => {
      const res = await request(app, '/api/v1/stats/Unknown');
      expect(res.status).toBe(404);
      expect(res.body['error']).toBe('Player not found');
    });

    it('returns career stats for known player', async () => {
      upsertGameStats(db, 'Alice', {
        kills: 42,
        bossKills: 0,
        deaths: 1,
        wave: 10,
        durationSeconds: 300,
      });

      const res = await request(app, '/api/v1/stats/Alice');
      expect(res.status).toBe(200);

      const data = res.body['data'] as Record<string, unknown>;
      expect(data['nickname']).toBe('Alice');
      expect(data['totalGames']).toBe(1);
      expect(data['totalKills']).toBe(42);
      expect(data['bestWave']).toBe(10);
    });

    it('returns accumulated stats after multiple games', async () => {
      upsertGameStats(db, 'Bob', { kills: 20, bossKills: 0, deaths: 1, wave: 5, durationSeconds: 150 });
      upsertGameStats(db, 'Bob', { kills: 30, bossKills: 0, deaths: 1, wave: 8, durationSeconds: 200 });

      const res = await request(app, '/api/v1/stats/Bob');
      const data = res.body['data'] as Record<string, unknown>;
      expect(data['totalGames']).toBe(2);
      expect(data['totalKills']).toBe(50);
      expect(data['bestWave']).toBe(8);
    });
  });
});

/**
 * REST API routes for highscores and player stats.
 *
 * Routes:
 * - GET /highscores           → top 100, sorted by wave DESC, kills DESC
 * - GET /highscores?nickname=X → scores for a specific player
 * - GET /stats/:nickname      → aggregated career stats
 *
 * Response format:
 * - Lists: { data: [...], meta: { total: number } }
 * - Single: { data: ... }
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';

import { highscoreSubmissionSchema } from '../../shared/network/schemas';
import type { HighscoreFilter } from '../db/highscore-repository';
import { getHighscoreCount, getHighscoresByNickname, getTopHighscores, getTopHighscoresFiltered, insertHighscore } from '../db/highscore-repository';
import { getGameStats } from '../db/stats-repository';
import { createLogger } from '../logger';

import { rateLimit } from './rate-limiter';

const log = createLogger('highscore-routes');

/**
 * Create an Express Router with highscore and stats endpoints.
 */
export function createHighscoreRouter(db: Database.Database): Router {
  const router = Router();

  // Rate limiting: 30 req/min for reads, 5 req/min for writes
  const readLimiter = rateLimit(30);
  const writeLimiter = rateLimit(5);

  /**
   * GET /highscores
   * Query params:
   *   - nickname (optional): filter by player nickname
   *   - difficulty (optional): easy | normal | hard | extreme
   *   - class (optional): soldier | medic | scout | engineer | demolitions
   *   - period (optional): week | month | alltime (default: alltime)
   */
  router.get('/highscores', readLimiter, (_req, res) => {
    try {
      const nickname = _req.query['nickname'];

      if (typeof nickname === 'string' && nickname.length > 0) {
        const entries = getHighscoresByNickname(db, nickname);
        res.json({ data: entries, meta: { total: entries.length } });
        return;
      }

      const difficulty = _req.query['difficulty'];
      const characterClass = _req.query['class'];
      const periodRaw = _req.query['period'];
      const VALID_DIFFICULTIES = new Set(['easy', 'normal', 'hard', 'extreme']);
      const VALID_CLASSES = new Set(['soldier', 'medic', 'scout', 'engineer', 'demolitions']);
      const VALID_PERIODS = new Set(['week', 'month', 'alltime']);

      const limitRaw = _req.query['limit'];
      const limitNum = typeof limitRaw === 'string' ? Math.min(Math.max(1, parseInt(limitRaw, 10) || 100), 100) : 100;

      const filter: HighscoreFilter = {
        difficulty: (typeof difficulty === 'string' && VALID_DIFFICULTIES.has(difficulty)) ? difficulty : undefined,
        characterClass: (typeof characterClass === 'string' && VALID_CLASSES.has(characterClass)) ? characterClass : undefined,
        period: (typeof periodRaw === 'string' && VALID_PERIODS.has(periodRaw)) ? (periodRaw as HighscoreFilter['period']) : undefined,
        limit: limitNum,
      };

      // Use filtered query if any filter is active, otherwise use cached count
      const hasFilter = filter.difficulty ?? filter.characterClass ?? filter.period;
      const entries = hasFilter ? getTopHighscoresFiltered(db, filter) : getTopHighscores(db, limitNum);
      const total = hasFilter ? entries.length : getHighscoreCount(db);
      res.json({ data: entries, meta: { total } });
    } catch (error: unknown) {
      log.error('GET /highscores', error, { requestId: _req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * POST /highscores
   * Submit a solo game score.
   */
  router.post('/highscores', writeLimiter, (req, res) => {
    try {
      const parsed = highscoreSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ data: null, error: parsed.error.message });
        return;
      }

      const userId = req.user?.id ?? null;
      const entry = insertHighscore(db, { ...parsed.data, userId });
      res.status(201).json({ data: entry });
    } catch (error: unknown) {
      log.error('POST /highscores', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * GET /stats/:nickname
   * Returns aggregated career stats for a player.
   */
  router.get('/stats/:nickname', readLimiter, (_req, res) => {
    try {
      const nickname = _req.params['nickname'];
      if (typeof nickname !== 'string' || nickname.length === 0) {
        res.status(400).json({ data: null, error: 'Nickname parameter is required' });
        return;
      }

      const stats = getGameStats(db, nickname);
      if (!stats) {
        res.status(404).json({ data: null, error: 'Player not found' });
        return;
      }

      res.json({ data: stats });
    } catch (error: unknown) {
      log.error('GET /stats/:nickname', error, { requestId: _req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  return router;
}

/**
 * REST API routes for prestige progression.
 *
 * Routes:
 * - GET  /progression/me   → current XP, rank, next rank, unlocks (auth required)
 * - POST /progression/run  → submit a finished SP run; server computes XP itself
 *
 * Trust model mirrors POST /highscores: authenticated, Zod-capped inputs,
 * write rate limit. The server NEVER accepts client-computed XP — it derives
 * XP from the submitted run facts via the shared xp-calculator, and reads
 * challenge completions from today's daily_challenge_progress rows.
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';
import { z } from 'zod';

import {
  calculateRunXp,
  getNewUnlocks,
  getNextRank,
  getRankForXp,
  getUnlocksUpToRank,
} from '../../shared/progression/xp-calculator';
import {
  addRunXp,
  countNewChallengeCompletions,
  getProgression,
} from '../db/progression-repository';
import { createLogger } from '../logger';

import { rateLimit } from './rate-limiter';

const log = createLogger('progression-routes');

/**
 * Schema for POST /progression/run — hard caps plus plausibility refinements.
 * REST submissions are always treated as singleplayer (isMultiplayer=false);
 * multiplayer XP is granted exclusively server-side via the socket game-over
 * path, so the MP bonus can never be claimed through this endpoint.
 */
const runSubmitSchema = z
  .object({
    wave: z.number().int().min(0).max(200),
    kills: z.number().int().min(0).max(12000),
    bossKills: z.number().int().min(0).max(60),
    difficulty: z.enum(['easy', 'normal', 'hard', 'extreme', 'nightmare']).default('normal'),
  })
  .refine((run) => run.kills <= run.wave * 60, {
    message: 'kills implausible for reached wave',
  })
  .refine((run) => run.bossKills <= Math.ceil(run.wave / 4), {
    message: 'bossKills implausible for reached wave',
  });

export function createProgressionRouter(db: Database.Database): Router {
  const router = Router();

  // Rate limiting matches highscores: 30 req/min reads, 5 req/min writes
  const readLimiter = rateLimit(30);
  const writeLimiter = rateLimit(5);

  /**
   * GET /progression/me
   * Requires authentication. Returns persisted XP with derived rank data.
   */
  router.get('/progression/me', readLimiter, (req, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ data: null, error: 'Not authenticated' });
      return;
    }

    try {
      const row = getProgression(db, user.id);
      const xp = row?.xp ?? 0;
      const rank = getRankForXp(xp);
      const next = getNextRank(xp);
      res.json({
        data: {
          xp,
          runsCounted: row?.runsCounted ?? 0,
          rank,
          nextRank: next,
          unlocks: getUnlocksUpToRank(rank.index),
        },
      });
    } catch (error) {
      log.error('GET /progression/me failed', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * POST /progression/run
   * Requires authentication. Submits run facts (never XP); the server
   * computes XP via the shared calculator and clamps at the per-run cap.
   */
  router.post('/progression/run', writeLimiter, (req, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ data: null, error: 'Not authenticated' });
      return;
    }

    try {
      const parsed = runSubmitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ data: null, error: 'Validation failed', details: parsed.error.format() });
        return;
      }

      const run = parsed.data;
      const prev = getProgression(db, user.id);
      const oldXp = prev?.xp ?? 0;

      // Challenge XP comes from today's server-side challenge progress —
      // only completions newer than the last XP grant count (exactly once).
      const today = new Date().toISOString().slice(0, 10);
      const challengeCompletions = countNewChallengeCompletions(db, user.id, today, prev?.updatedAt ?? null);

      const { total, breakdown } = calculateRunXp({
        wave: run.wave,
        kills: run.kills,
        bossKills: run.bossKills,
        isMultiplayer: false,
        difficulty: run.difficulty,
        challengeCompletions,
      });

      const updated = addRunXp(db, user.id, total);
      const oldRank = getRankForXp(oldXp);
      const newRank = getRankForXp(updated.xp);

      res.json({
        data: {
          xpGained: total,
          breakdown,
          totalXp: updated.xp,
          rank: newRank,
          nextRank: getNextRank(updated.xp),
          rankUp: newRank.index > oldRank.index,
          newUnlocks: getNewUnlocks(oldXp, updated.xp),
        },
      });
    } catch (error) {
      log.error('POST /progression/run failed', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  return router;
}

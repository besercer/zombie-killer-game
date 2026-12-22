/**
 * REST API routes for daily challenges.
 *
 * Routes:
 * - GET  /challenges/today     → today's 3 challenges + user progress (if authenticated)
 * - POST /challenges/progress  → submit game result to check/update challenge completion
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';
import { z } from 'zod';

import { getDailyChallenges } from '../../shared/config/challenges';
import { getTodayProgress, upsertChallengeProgress } from '../db/challenge-repository';
import { createLogger } from '../logger';

import { rateLimit } from './rate-limiter';

const log = createLogger('challenge-routes');

/** Schema for POST /challenges/progress */
const progressSubmitSchema = z.object({
  wave: z.number().int().nonnegative(),
  kills: z.number().int().nonnegative(),
  accuracy: z.number().min(0).max(1),
  bossKills: z.number().int().nonnegative().default(0),
  characterClass: z.string().optional(),
  difficulty: z.string().optional(),
  damageDealt: z.number().int().nonnegative().default(0),
  noDamageWaves: z.number().int().nonnegative().default(0),
  playerCount: z.number().int().min(1).default(1),
});

type ProgressSubmit = z.infer<typeof progressSubmitSchema>;

/** Evaluate how much progress was made towards a challenge condition. */
function evaluateChallenge(
  challengeId: string,
  conditionType: string,
  conditionValue: number,
  conditionClass: string | undefined,
  conditionDifficulty: string | undefined,
  result: ProgressSubmit,
): { progress: number; completed: boolean } {
  let progress = 0;
  let completed = false;

  switch (conditionType) {
    case 'reach_wave':
      progress = Math.min(result.wave, conditionValue);
      completed = result.wave >= conditionValue;
      break;

    case 'total_kills':
      progress = Math.min(result.kills, conditionValue);
      completed = result.kills >= conditionValue;
      break;

    case 'min_accuracy':
      // Accuracy stored as 0-1 float, conditionValue as percentage (0-100)
      completed = result.accuracy * 100 >= conditionValue;
      progress = completed ? conditionValue : Math.round(result.accuracy * 100);
      break;

    case 'boss_kills':
      progress = Math.min(result.bossKills, conditionValue);
      completed = result.bossKills >= conditionValue;
      break;

    case 'play_class':
      if (conditionClass && result.characterClass === conditionClass) {
        progress = 1;
        completed = true;
      }
      break;

    case 'no_damage_waves':
      progress = Math.min(result.noDamageWaves, conditionValue);
      completed = result.noDamageWaves >= conditionValue;
      break;

    case 'play_difficulty':
      if (conditionDifficulty && result.difficulty === conditionDifficulty) {
        progress = 1;
        completed = true;
      }
      break;

    case 'damage_dealt':
      progress = Math.min(result.damageDealt, conditionValue);
      completed = result.damageDealt >= conditionValue;
      break;

    case 'multiplayer_wave':
      if (result.playerCount > 1) {
        progress = Math.min(result.wave, conditionValue);
        completed = result.wave >= conditionValue;
      }
      break;

    default:
      log.warn(`Unknown challenge conditionType: ${conditionType} for ${challengeId}`);
  }

  return { progress, completed };
}

/**
 * Create an Express Router with daily challenge endpoints.
 */
export function createChallengeRouter(db: Database.Database): Router {
  const router = Router();
  const readLimiter = rateLimit(30);
  const writeLimiter = rateLimit(10);

  /**
   * GET /challenges/today
   * Returns today's 3 challenges. If authenticated, includes user's progress.
   */
  router.get('/challenges/today', readLimiter, (req, res) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const challenges = getDailyChallenges(today);
      const user = req.user;

      const progressMap: Record<string, { progress: number; completed: boolean; streakDays: number }> = {};

      if (user) {
        const progressRows = getTodayProgress(db, user.id, today);
        for (const row of progressRows) {
          progressMap[row.challengeId] = {
            progress: row.progress,
            completed: row.completed,
            streakDays: row.streakDays,
          };
        }
      }

      const data = challenges.map((c) => ({
        id: c.id,
        difficulty: c.difficulty,
        conditionType: c.conditionType,
        conditionValue: c.conditionValue,
        conditionClass: c.conditionClass,
        conditionDifficulty: c.conditionDifficulty,
        currencyReward: c.currencyReward,
        i18nKey: c.i18nKey,
        progress: progressMap[c.id]?.progress ?? 0,
        completed: progressMap[c.id]?.completed ?? false,
        streakDays: progressMap[c.id]?.streakDays ?? 0,
      }));

      res.json({ data, meta: { date: today, total: data.length } });
    } catch (error) {
      log.error('GET /challenges/today failed', error);
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * POST /challenges/progress
   * Requires authentication. Submits a game result and updates challenge progress.
   * Returns updated challenge statuses.
   */
  router.post('/challenges/progress', writeLimiter, (req, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ data: null, error: 'Not authenticated' });
      return;
    }

    try {
      const parsed = progressSubmitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ data: null, error: 'Validation failed', details: parsed.error.format() });
        return;
      }

      const result = parsed.data;
      const today = new Date().toISOString().slice(0, 10);
      const challenges = getDailyChallenges(today);

      // Get existing progress to avoid overwriting a completed challenge
      const existingProgress = getTodayProgress(db, user.id, today);
      const existingMap: Record<string, boolean> = {};
      for (const row of existingProgress) {
        existingMap[row.challengeId] = row.completed;
      }

      const updated = [];
      for (const c of challenges) {
        // Never downgrade a completed challenge
        if (existingMap[c.id]) {
          updated.push({ id: c.id, completed: true });
          continue;
        }

        const { progress, completed } = evaluateChallenge(
          c.id,
          c.conditionType,
          c.conditionValue,
          c.conditionClass,
          c.conditionDifficulty,
          result,
        );

        const row = upsertChallengeProgress(db, user.id, c.id, today, progress, completed);
        updated.push({
          id: c.id,
          progress: row.progress,
          completed: row.completed,
          streakDays: row.streakDays,
          currencyReward: completed && !existingMap[c.id] ? c.currencyReward : 0,
        });
      }

      res.json({ data: updated, meta: { date: today } });
    } catch (error) {
      log.error('POST /challenges/progress failed', error);
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  return router;
}

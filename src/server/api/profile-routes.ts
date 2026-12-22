/**
 * REST API routes for player profiles.
 *
 * Routes:
 * - GET /profile/:nickname → aggregated profile data for a player (public)
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';

import { getProfile } from '../db/profile-repository.js';
import { createLogger } from '../logger.js';

import { rateLimit } from './rate-limiter.js';

const log = createLogger('profile-routes');

/**
 * Create an Express Router with the profile endpoint.
 */
export function createProfileRouter(db: Database.Database): Router {
  const router = Router();

  const readLimiter = rateLimit(60);

  /**
   * GET /profile/:nickname
   * Returns aggregated profile data for a player.
   * Public endpoint — no authentication required.
   */
  router.get('/profile/:nickname', readLimiter, (req, res) => {
    const nickname = req.params['nickname'];

    if (typeof nickname !== 'string' || nickname.length < 1 || nickname.length > 32) {
      res.status(400).json({ error: 'Invalid nickname', requestId: req.requestId });
      return;
    }

    try {
      const profile = getProfile(db, nickname);
      if (!profile) {
        res.status(404).json({ error: 'Profile not found', requestId: req.requestId });
        return;
      }
      res.json({ data: profile, meta: { requestId: req.requestId } });
    } catch (error: unknown) {
      log.error('GET /profile/:nickname', error, { nickname });
      res.status(500).json({ error: 'Internal server error', requestId: req.requestId });
    }
  });

  return router;
}

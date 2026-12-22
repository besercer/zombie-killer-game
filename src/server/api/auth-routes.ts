/**
 * REST API routes for user authentication.
 *
 * Routes:
 * - POST   /auth/register  → create account, set session cookie
 * - POST   /auth/login     → validate credentials, set session cookie
 * - POST   /auth/logout    → delete session, clear cookie
 * - GET    /auth/me        → return current user from session
 * - DELETE /auth/me        → delete user account and all data (DSGVO Art. 17)
 *
 * All passwords are hashed with crypto.scryptSync (Node.js built-in).
 * Sessions stored server-side in SQLite.
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';

import { loginInputSchema, registerInputSchema } from '../../shared/network/schemas';
import { claimHighscoresByNickname } from '../db/highscore-repository';
import { createSession, deleteSession } from '../db/session-repository';
import { claimStatsByNickname } from '../db/stats-repository';
import { createUser, deleteUser, findUserByUsername, getPasswordHash, verifyPassword } from '../db/user-repository';
import { createLogger } from '../logger';

import { rateLimit } from './rate-limiter';
import { buildClearSessionCookie, buildSessionCookie, SESSION_COOKIE_NAME } from './session-middleware';

const log = createLogger('auth-routes');

/**
 * Create an Express Router with auth endpoints.
 */
export function createAuthRouter(db: Database.Database): Router {
  const router = Router();
  const isProduction = process.env['NODE_ENV'] === 'production';

  const registerLimiter = rateLimit(5);
  const loginLimiter = rateLimit(10);
  const deleteLimiter = rateLimit(3, 60 * 60 * 1000); // 3 per hour

  /**
   * POST /auth/register
   */
  router.post('/auth/register', registerLimiter, (req, res) => {
    try {
      const parsed = registerInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          data: null,
          error: 'Validation failed',
          details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        });
        return;
      }

      const { username, password } = parsed.data;

      // Check if username already taken
      // The seed name is promoted to admin on every start, so it must stay reserved
      const isSeedAdmin = username.toLowerCase() === process.env['ADMIN_SEED_USERNAME']?.toLowerCase();
      const existing = findUserByUsername(db, username);
      if (existing || isSeedAdmin) {
        res.status(409).json({
          data: null,
          error: 'Username already taken',
        });
        return;
      }

      const user = createUser(db, username, password);

      // Auto-claim existing guest highscores/stats matching this username
      claimHighscoresByNickname(db, username, user.id);
      claimStatsByNickname(db, username, user.id);

      const session = createSession(db, user.id);

      res.setHeader('Set-Cookie', buildSessionCookie(session.token, isProduction));
      res.status(201).json({
        data: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
        },
      });
    } catch (error: unknown) {
      log.error('POST /auth/register', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * POST /auth/login
   */
  router.post('/auth/login', loginLimiter, (req, res) => {
    try {
      const parsed = loginInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          data: null,
          error: 'Validation failed',
          details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        });
        return;
      }

      const { username, password } = parsed.data;

      const user = findUserByUsername(db, username);
      if (!user) {
        res.status(401).json({ data: null, error: 'Invalid credentials' });
        return;
      }

      const storedHash = getPasswordHash(db, username);
      if (!storedHash || !verifyPassword(storedHash, password)) {
        res.status(401).json({ data: null, error: 'Invalid credentials' });
        return;
      }

      const session = createSession(db, user.id);

      res.setHeader('Set-Cookie', buildSessionCookie(session.token, isProduction));
      res.json({
        data: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
        },
      });
    } catch (error: unknown) {
      log.error('POST /auth/login', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * POST /auth/logout
   */
  router.post('/auth/logout', (req, res) => {
    try {
      const cookieHeader = req.headers['cookie'];
      if (cookieHeader) {
        const cookies = cookieHeader.split(';');
        for (const cookie of cookies) {
          const [key, ...rest] = cookie.trim().split('=');
          if (key === SESSION_COOKIE_NAME) {
            const token = rest.join('=');
            deleteSession(db, token);
            break;
          }
        }
      }

      res.setHeader('Set-Cookie', buildClearSessionCookie());
      res.json({ data: null });
    } catch (error: unknown) {
      log.error('POST /auth/logout', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  /**
   * GET /auth/me
   */
  router.get('/auth/me', (req, res) => {
    if (!req.user) {
      res.status(401).json({ data: null, error: 'Not authenticated' });
      return;
    }

    res.json({
      data: {
        id: req.user.id,
        username: req.user.username,
        displayName: req.user.displayName,
        role: req.user.role,
      },
    });
  });

  /**
   * DELETE /auth/me — delete the authenticated user and all associated data.
   * DSGVO Article 17: Right to erasure.
   */
  router.delete('/auth/me', deleteLimiter, (req, res) => {
    try {
      if (!req.user) {
        res.status(401).json({ data: null, error: 'Not authenticated' });
        return;
      }

      const deleted = deleteUser(db, req.user.id);
      if (!deleted) {
        res.status(404).json({ data: null, error: 'User not found' });
        return;
      }

      log.info('User account deleted', { userId: req.user.id, username: req.user.username });

      res.setHeader('Set-Cookie', buildClearSessionCookie());
      res.status(204).end();
    } catch (error: unknown) {
      log.error('DELETE /auth/me', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Internal server error' });
    }
  });

  return router;
}

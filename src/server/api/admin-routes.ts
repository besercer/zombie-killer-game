/**
 * Admin API routes.
 *
 * All routes require the 'admin' role via requireRole middleware.
 * Provides server stats, user management, feedback review, and game analytics.
 */
import type Database from 'better-sqlite3';
import { Router } from 'express';

import {
  getAdminUsers,
  getDailyActivity,
  getDifficultyDistribution,
  getServerOverview,
} from '../db/admin-repository.js';
import { listFeedback, updateFeedbackStatus } from '../db/feedback-repository.js';
import type { FeedbackStatus } from '../db/feedback-repository.js';
import { getTopPlayers } from '../db/stats-repository.js';
import { anonymizeUser } from '../db/user-repository.js';
import { createLogger } from '../logger.js';
import { logBuffer } from '../utils/log-ring-buffer.js';

import { requireRole } from './admin-middleware.js';
import { rateLimit } from './rate-limiter.js';

const logger = createLogger('admin-routes');
const adminLimiter = rateLimit(120, 60_000);


const VALID_FEEDBACK_STATUSES: FeedbackStatus[] = ['new', 'reviewed', 'accepted', 'rejected', 'done'];

function isValidFeedbackStatus(s: string): s is FeedbackStatus {
  return (VALID_FEEDBACK_STATUSES as string[]).includes(s);
}

export function createAdminApiRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireRole('admin'));
  router.use(adminLimiter);

  /** GET /api/v1/admin/overview — server stats */
  router.get('/admin/overview', (_req, res) => {
    try {
      const data = getServerOverview(db);
      res.json({ data });
    } catch (error) {
      logger.error('Failed to get overview', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/activity — daily activity (last 14 days) */
  router.get('/admin/activity', (_req, res) => {
    try {
      const data = getDailyActivity(db);
      res.json({ data });
    } catch (error) {
      logger.error('Failed to get activity', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/users — user list (optional ?search= filter) */
  router.get('/admin/users', (req, res) => {
    try {
      const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
      let data = getAdminUsers(db);
      if (search.length > 0) {
        const q = search.toLowerCase();
        data = data.filter((u) => u.username.toLowerCase().includes(q));
      }
      res.json({ data });
    } catch (error) {
      logger.error('Failed to get users', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** DELETE /api/v1/admin/users/:id — GDPR anonymization */
  router.delete('/admin/users/:id', (req, res) => {
    // Digits only: "2abc" or "0x10" must not delete some other user
    const id = /^[1-9]\d*$/.test(req.params['id']) ? Number(req.params['id']) : NaN;
    if (!Number.isSafeInteger(id)) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    // Otherwise the last admin could lock everyone out
    if (req.user?.id === id) {
      res.status(403).json({ error: 'Cannot delete your own account here' });
      return;
    }
    try {
      anonymizeUser(db, id);
      logger.info('User anonymized (GDPR)', { userId: id });
      res.json({ data: { deleted: true } });
    } catch (error) {
      logger.error('Failed to delete user', error, { id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** PATCH /api/v1/admin/users/:id/role — change user role (cannot change own role) */
  router.patch('/admin/users/:id/role', (req, res) => {
    const id = parseInt(req.params['id'] || '0', 10);
    const role = (req.body as { role?: string }).role;
    if (!id || !role || !['player', 'tester', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }
    // Prevent admin from changing their own role (security: no self-demotion/lock-out)
    if (req.user && req.user.id === id) {
      res.status(403).json({ error: 'Cannot change your own role' });
      return;
    }
    try {
      db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, id);
      res.json({ data: { updated: true } });
    } catch (error) {
      logger.error('Failed to update role', error, { id, role });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/feedback — feedback list */
  router.get('/admin/feedback', (_req, res) => {
    try {
      const { items } = listFeedback(db, { limit: 100, offset: 0 });
      res.json({ data: items });
    } catch (error) {
      logger.error('Failed to get feedback', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/feedback/export — CSV export */
  router.get('/admin/feedback/export', (_req, res) => {
    try {
      const { items } = listFeedback(db, { limit: 1000, offset: 0 });
      // Escape CSV field: quote-escape + strip newlines + prevent formula injection
      const csvField = (s: string): string => {
        let v = s.replace(/"/g, '""').replace(/[\r\n]/g, ' ');
        // Prevent spreadsheet formula injection (Excel/Sheets formula start chars)
        if (/^[=+@-]/.test(v)) v = `'${v}`;
        return `"${v}"`;
      };
      const csv = [
        'id,category,message,status,nickname,created_at',
        ...items.map(
          (r) =>
            `${String(r.id)},${csvField(r.category)},${csvField(r.message)},${csvField(r.status)},${csvField(r.nickname)},${csvField(r.createdAt)}`,
        ),
      ].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="feedback.csv"');
      res.send(csv);
    } catch (error) {
      logger.error('Failed to export feedback', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** PATCH /api/v1/admin/feedback/:id/status — update feedback status */
  router.patch('/admin/feedback/:id/status', (req, res) => {
    const id = parseInt(req.params['id'] || '0', 10);
    const status = (req.body as { status?: string }).status;
    if (!id || !status || !isValidFeedbackStatus(status)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }
    try {
      const updated = updateFeedbackStatus(db, id, status);
      if (!updated) {
        res.status(404).json({ error: 'Feedback not found' });
        return;
      }
      res.json({ data: { updated: true } });
    } catch (error) {
      logger.error('Failed to update feedback status', error, { id, status });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/stats/difficulty — difficulty distribution */
  router.get('/admin/stats/difficulty', (_req, res) => {
    try {
      const data = getDifficultyDistribution(db);
      res.json({ data });
    } catch (error) {
      logger.error('Failed to get difficulty stats', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/stats/top-players — top players by kills/wave/games */
  router.get('/admin/stats/top-players', (req, res) => {
    try {
      const sortBy = req.query['sort'] as string | undefined;
      const validSort = ['best_wave', 'total_kills', 'total_games'] as const;
      const sort = validSort.includes(sortBy as (typeof validSort)[number])
        ? (sortBy as (typeof validSort)[number])
        : 'total_kills';
      const data = getTopPlayers(db, sort, 20);
      res.json({ data });
    } catch (error) {
      logger.error('Failed to get top players', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** GET /api/v1/admin/logs — in-memory log entries (ring buffer, ADR-0015) */
  router.get('/admin/logs', (req, res) => {
    const level = typeof req.query['level'] === 'string' ? req.query['level'] : undefined;
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : undefined;
    const rawLimit = typeof req.query['limit'] === 'string' ? req.query['limit'] : '100';
    const limit = Math.min(parseInt(rawLimit, 10) || 100, 500);
    const data = logBuffer.query({ level, search, limit });
    res.json({ data });
  });

  return router;
}

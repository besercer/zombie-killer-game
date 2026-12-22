/**
 * REST API routes for player feedback.
 *
 * Routes:
 * - POST  /feedback       → submit feedback (authenticated, rate limited 5/min)
 * - GET   /feedback       → list feedback (admin only, paginated)
 * - PATCH /feedback/:id   → update status/notes (admin only)
 */

import type Database from 'better-sqlite3';
import { Router } from 'express';
import { z } from 'zod';

import {
  countRecentFeedbackByUser,
  getFeedbackById,
  insertFeedback,
  listFeedback,
  updateFeedbackStatus,
  type FeedbackCategory,
  type FeedbackStatus,
} from '../db/feedback-repository';
import { createLogger } from '../logger';

import { requireRole } from './admin-middleware';
import { rateLimit } from './rate-limiter';

const log = createLogger('feedback-routes');

const FEEDBACK_RATE_LIMIT_WINDOW_MS = 60_000;
const FEEDBACK_RATE_LIMIT_MAX = 5;
const FEEDBACK_RATE_LIMIT_WINDOW_SEC = FEEDBACK_RATE_LIMIT_WINDOW_MS / 1000;

const FEEDBACK_CATEGORIES = ['bug', 'suggestion', 'balance', 'visual', 'other'] as const;
const FEEDBACK_STATUSES = ['new', 'reviewed', 'accepted', 'rejected', 'done'] as const;

const submitSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().min(3).max(1000),
  waveNumber: z.number().int().positive().optional().nullable(),
  difficulty: z.string().max(20).optional().nullable(),
  mapSeed: z.string().max(10).optional().nullable(),
});

const patchSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  adminNotes: z.string().max(2000).optional().nullable(),
});

const listQuerySchema = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function createFeedbackRouter(db: Database.Database): Router {
  const router = Router();

  // Per-endpoint IP-based rate limiting (fallback from user-based check below)
  const submitLimiter = rateLimit(FEEDBACK_RATE_LIMIT_MAX, FEEDBACK_RATE_LIMIT_WINDOW_MS);
  const readLimiter = rateLimit(30);

  /**
   * POST /feedback — submit feedback (authenticated users only).
   */
  router.post('/', submitLimiter, (req, res) => {
    if (!req.user) {
      res.status(401).json({ data: null, error: 'Authentication required' });
      return;
    }

    const parse = submitSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ data: null, error: 'Invalid input', details: parse.error.issues });
      return;
    }

    // User-level rate limit: max FEEDBACK_RATE_LIMIT_MAX per window
    const recentCount = countRecentFeedbackByUser(db, req.user.id, FEEDBACK_RATE_LIMIT_WINDOW_SEC);
    if (recentCount >= FEEDBACK_RATE_LIMIT_MAX) {
      res.status(429).json({ data: null, error: 'Too many feedback submissions. Please wait before submitting again.' });
      return;
    }

    try {
      const feedback = insertFeedback(db, {
        userId: req.user.id,
        nickname: req.user.username,
        category: parse.data.category as FeedbackCategory,
        message: parse.data.message,
        waveNumber: parse.data.waveNumber ?? null,
        difficulty: parse.data.difficulty ?? null,
        mapSeed: parse.data.mapSeed ?? null,
      });

      log.info('Feedback submitted', { userId: req.user.id, category: parse.data.category });
      res.status(201).json({ data: feedback });
    } catch (error) {
      log.error('POST /feedback', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Failed to submit feedback' });
    }
  });

  /**
   * GET /feedback — list all feedback (admin only).
   * Query params: ?status=new&category=bug&page=1&limit=20
   */
  router.get('/', readLimiter, requireRole('admin'), (req, res) => {
    const parse = listQuerySchema.safeParse(req.query);
    if (!parse.success) {
      res.status(400).json({ data: null, error: 'Invalid query parameters' });
      return;
    }

    const { status, category, page, limit } = parse.data;
    const offset = (page - 1) * limit;

    const result = listFeedback(db, {
      status: status as FeedbackStatus | undefined,
      category: category as FeedbackCategory | undefined,
      limit,
      offset,
    });

    res.json({
      data: result.items,
      meta: { total: result.total, page, limit, pages: Math.ceil(result.total / limit) },
    });
  });

  /**
   * PATCH /feedback/:id — update status and/or admin notes (admin only).
   */
  router.patch('/:id', requireRole('admin'), (req, res) => {
    const rawId = req.params['id'];
    const id = parseInt(typeof rawId === 'string' ? rawId : '', 10);
    if (isNaN(id)) {
      res.status(400).json({ data: null, error: 'Invalid feedback ID' });
      return;
    }

    const parse = patchSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ data: null, error: 'Invalid input', details: parse.error.issues });
      return;
    }

    const existing = getFeedbackById(db, id);
    if (!existing) {
      res.status(404).json({ data: null, error: 'Feedback not found' });
      return;
    }

    try {
      const status = (parse.data.status as FeedbackStatus | undefined) ?? existing.status;
      const adminNotes = parse.data.adminNotes !== undefined ? parse.data.adminNotes : existing.adminNotes;

      updateFeedbackStatus(db, id, status, adminNotes);
      const updated = getFeedbackById(db, id);
      res.json({ data: updated });
    } catch (error) {
      log.error('PATCH /feedback/:id', error, { requestId: req.requestId });
      res.status(500).json({ data: null, error: 'Failed to update feedback' });
    }
  });

  return router;
}

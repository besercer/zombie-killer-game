import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import { Server } from 'socket.io';

import { SERVER_PORT } from '../shared/constants.js';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../shared/network/socket-events.js';

import { createAdminApiRouter } from './api/admin-routes.js';
import { createAuthRouter } from './api/auth-routes.js';
import { createChallengeRouter } from './api/challenge-routes.js';
import { createFeedbackRouter } from './api/feedback-routes.js';
import { createHighscoreRouter } from './api/highscore-routes.js';
import { createProfileRouter } from './api/profile-routes.js';
import { createProgressionRouter } from './api/progression-routes.js';
import { requestIdMiddleware } from './api/request-id-middleware.js';
import { sessionMiddleware } from './api/session-middleware.js';
import { initDatabase } from './db/database.js';
import { seedAdminUser } from './db/seed.js';
import { cleanExpiredSessions } from './db/session-repository.js';
import { createLogger } from './logger.js';
import { RoomManager } from './network/room-manager.js';
import { registerSocketHandlers } from './network/socket-handler.js';

const log = createLogger('server');

const isProduction = process.env['NODE_ENV'] === 'production';
const corsOrigin = process.env['CORS_ORIGIN'];

const app = express();
const httpServer = createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
  // In production (same-origin): no CORS needed unless CORS_ORIGIN is set
  // In development: default to localhost:3000 (Vite dev server)
  ...((!isProduction || corsOrigin) && {
    cors: {
      origin: corsOrigin ?? 'http://localhost:3000',
      methods: ['GET', 'POST'],
    },
  }),
});

const roomManager = new RoomManager();
roomManager.startCleanup();

// ── Database ──

const dbPath = process.env['DB_PATH'] ?? 'data/zombie-killer.db';
const dbDir = dirname(dbPath);
if (!existsSync(dbDir)) {
  mkdirSync(dbDir, { recursive: true });
}
const db = initDatabase(dbPath);
seedAdminUser(db);

// ── Security Headers ──

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "media-src 'self'",
      "font-src 'self'",
      "connect-src 'self' ws: wss:",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// ── API Routes ──

app.use(requestIdMiddleware);
app.use(express.json({ limit: '10kb' }));
app.use(sessionMiddleware(db));
app.use('/api/v1', createAuthRouter(db));
app.use('/api/v1', createHighscoreRouter(db));
app.use('/api/v1', createProfileRouter(db));
app.use('/api/v1', createChallengeRouter(db));
app.use('/api/v1', createProgressionRouter(db));
app.use('/api/v1/feedback', createFeedbackRouter(db));
app.use('/api/v1', createAdminApiRouter(db));

// ── Session Cleanup (hourly) ──

const sessionCleanupInterval = setInterval(() => {
  cleanExpiredSessions(db);
}, 60 * 60 * 1000);
sessionCleanupInterval.unref();

// ── Health Check ──

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), rooms: roomManager.roomCount });
});

// ── WebSocket ──

registerSocketHandlers(io, roomManager, db);

// ── Static Files (production) ──

if (isProduction) {
  const serverDir = dirname(fileURLToPath(import.meta.url));
  const publicDir = join(serverDir, '..', 'public');

  // Landing page — root MUST serve landing.html (before static middleware)
  app.get('/', (_req, res) => {
    res.sendFile(join(publicDir, 'landing.html'));
  });

  // Static assets — { index: false } prevents auto-serving index.html for /
  // Hashed JS/CSS bundles are immutable; images/audio/sprites change rarely
  app.use(express.static(publicDir, { index: false, maxAge: '7d' }));

  // Game route — serves the game client
  app.get('/play', (_req, res) => {
    res.sendFile(join(publicDir, 'index.html'));
  });

  // Admin dashboard — served separately (no game client JS loaded)
  app.get('/admin', (_req, res) => {
    res.sendFile(join(publicDir, 'admin.html'));
  });

  // Legal pages
  app.get('/impressum', (_req, res) => {
    res.sendFile(join(publicDir, 'impressum.html'));
  });
  app.get('/datenschutz', (_req, res) => {
    res.sendFile(join(publicDir, 'datenschutz.html'));
  });

  // All other routes — serve landing page (SPA fallback)
  app.get('/{*path}', (_req, res) => {
    res.sendFile(join(publicDir, 'landing.html'));
  });
}

// ── Start ──

const port = String(SERVER_PORT);

httpServer
  .listen(SERVER_PORT, () => {
    log.info(`Zombie-Killer server running on http://localhost:${port}`);
    log.info(`Health: http://localhost:${port}/health`);
  })
  .on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      log.error(`Port ${port} is already in use. Stop the other process or change SERVER_PORT.`, err);
    } else {
      log.error('Failed to start', err);
    }
    process.exit(1);
  });

export { app, httpServer, io, roomManager };

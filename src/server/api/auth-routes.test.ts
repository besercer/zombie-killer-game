import type Database from 'better-sqlite3';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initMemoryDatabase } from '../db/database';
import { createUser } from '../db/user-repository';

import { createAuthRouter } from './auth-routes';
import { SESSION_COOKIE_NAME, sessionMiddleware } from './session-middleware';

/** Helper: make an HTTP request to an Express app. */
async function request(
  app: express.Express,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
  cookie?: string,
): Promise<{ status: number; body: Record<string, unknown>; setCookie: string }> {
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
      const headers: Record<string, string> = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (cookie) headers['Cookie'] = cookie;

      fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'manual',
      })
        .then(async (res) => {
          let responseBody: Record<string, unknown> = {};
          const contentType = res.headers.get('content-type') ?? '';
          if (contentType.includes('application/json') && res.status !== 204) {
            responseBody = (await res.json()) as Record<string, unknown>;
          }
          server.close();
          resolve({
            status: res.status,
            body: responseBody,
            setCookie: res.headers.get('set-cookie') ?? '',
          });
        })
        .catch((err: unknown) => {
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  });
}

/** Extract session token from Set-Cookie header. */
function extractSessionToken(setCookie: string): string {
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match?.[1] ?? '';
}

describe('Auth Routes', () => {
  let db: Database.Database;
  let app: express.Express;

  beforeEach(() => {
    db = initMemoryDatabase();
    app = express();
    app.use(express.json());
    app.use(sessionMiddleware(db));
    app.use('/api/v1', createAuthRouter(db));
  });

  afterEach(() => {
    db.close();
  });

  describe('POST /api/v1/auth/register', () => {
    it('creates a new user and returns session cookie', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'NewPlayer',
        password: 'securepassword',
      });

      expect(res.status).toBe(201);
      expect(res.body['data']).toEqual(
        expect.objectContaining({ username: 'NewPlayer' }),
      );
      expect(res.setCookie).toContain(SESSION_COOKIE_NAME);
      expect(res.setCookie).toContain('HttpOnly');
      expect(res.setCookie).toContain('SameSite=Lax');
    });

    it('rejects duplicate username (409)', async () => {
      createUser(db, 'ExistingUser', 'password123');

      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'ExistingUser',
        password: 'anotherpassword',
      });

      expect(res.status).toBe(409);
      expect(res.body['error']).toBe('Username already taken');
    });

    it('keeps the configured seed admin name reserved (409)', async () => {
      vi.stubEnv('ADMIN_SEED_USERNAME', 'Boss');
      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'boss',
        password: 'password123',
      });
      vi.unstubAllEnvs();
      expect(res.status).toBe(409);
    });

    it('rejects too short username (400)', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'AB',
        password: 'securepassword',
      });

      expect(res.status).toBe(400);
    });

    it('rejects too short password (400)', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'ValidUser',
        password: 'short',
      });

      expect(res.status).toBe(400);
    });

    it('rejects invalid username characters (400)', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'user name!',
        password: 'securepassword',
      });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    beforeEach(() => {
      createUser(db, 'TestUser', 'correctpassword');
    });

    it('logs in with correct credentials', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/login', {
        username: 'TestUser',
        password: 'correctpassword',
      });

      expect(res.status).toBe(200);
      expect(res.body['data']).toEqual(
        expect.objectContaining({ username: 'TestUser' }),
      );
      expect(res.setCookie).toContain(SESSION_COOKIE_NAME);
    });

    it('rejects wrong password (401)', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/login', {
        username: 'TestUser',
        password: 'wrongpassword',
      });

      expect(res.status).toBe(401);
      expect(res.body['error']).toBe('Invalid credentials');
    });

    it('rejects non-existent username (401)', async () => {
      const res = await request(app, 'POST', '/api/v1/auth/login', {
        username: 'GhostUser',
        password: 'anypassword',
      });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns user data when authenticated', async () => {
      // Register to get a session cookie
      const registerRes = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'MeUser',
        password: 'securepassword',
      });

      const token = extractSessionToken(registerRes.setCookie);
      expect(token).toBeTruthy();

      const meRes = await request(
        app,
        'GET',
        '/api/v1/auth/me',
        undefined,
        `${SESSION_COOKIE_NAME}=${token}`,
      );

      expect(meRes.status).toBe(200);
      expect(meRes.body['data']).toEqual(
        expect.objectContaining({ username: 'MeUser' }),
      );
    });

    it('returns 401 without session cookie', async () => {
      const res = await request(app, 'GET', '/api/v1/auth/me');
      expect(res.status).toBe(401);
    });

    it('returns 401 with invalid session token', async () => {
      const res = await request(
        app,
        'GET',
        '/api/v1/auth/me',
        undefined,
        `${SESSION_COOKIE_NAME}=invalidtoken`,
      );
      expect(res.status).toBe(401);
    });
  });

  describe('DELETE /api/v1/auth/me', () => {
    it('deletes user and clears session (204)', async () => {
      const registerRes = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'DeleteMe',
        password: 'securepassword',
      });
      const token = extractSessionToken(registerRes.setCookie);

      const deleteRes = await request(
        app,
        'DELETE',
        '/api/v1/auth/me',
        undefined,
        `${SESSION_COOKIE_NAME}=${token}`,
      );

      expect(deleteRes.status).toBe(204);
      expect(deleteRes.setCookie).toContain('Max-Age=0');

      // Session is now invalid
      const meRes = await request(
        app,
        'GET',
        '/api/v1/auth/me',
        undefined,
        `${SESSION_COOKIE_NAME}=${token}`,
      );
      expect(meRes.status).toBe(401);
    });

    it('returns 401 without session', async () => {
      const res = await request(app, 'DELETE', '/api/v1/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('clears the session cookie', async () => {
      // Register first
      const registerRes = await request(app, 'POST', '/api/v1/auth/register', {
        username: 'LogoutUser',
        password: 'securepassword',
      });
      const token = extractSessionToken(registerRes.setCookie);

      // Logout
      const logoutRes = await request(
        app,
        'POST',
        '/api/v1/auth/logout',
        undefined,
        `${SESSION_COOKIE_NAME}=${token}`,
      );

      expect(logoutRes.status).toBe(200);
      expect(logoutRes.setCookie).toContain('Max-Age=0');

      // Session is now invalid
      const meRes = await request(
        app,
        'GET',
        '/api/v1/auth/me',
        undefined,
        `${SESSION_COOKIE_NAME}=${token}`,
      );
      expect(meRes.status).toBe(401);
    });
  });
});

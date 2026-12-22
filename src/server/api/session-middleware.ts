/**
 * Express middleware that reads the session cookie and attaches the user to the request.
 *
 * If a valid session exists: req.user is set to the authenticated user.
 * If no session or invalid: req.user is null (guest mode).
 */

import type Database from 'better-sqlite3';
import type { NextFunction, Request, Response } from 'express';

import { findSession } from '../db/session-repository';
import type { User } from '../db/user-repository';

export const SESSION_COOKIE_NAME = 'zk-session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user: User | null;
    }
  }
}

/**
 * Parse a specific cookie value from a raw Cookie header string.
 */
export function parseCookieValue(cookieHeader: string, name: string): string | null {
  const cookies = cookieHeader.split(';');
  for (const cookie of cookies) {
    const [key, ...rest] = cookie.trim().split('=');
    if (key === name) {
      return rest.join('=');
    }
  }
  return null;
}

/**
 * Create session middleware that reads the `zk-session` cookie.
 */
export function sessionMiddleware(db: Database.Database) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.user = null;

    const cookieHeader = req.headers['cookie'];
    if (!cookieHeader) {
      next();
      return;
    }

    const token = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
    if (!token) {
      next();
      return;
    }

    const session = findSession(db, token);
    if (session) {
      req.user = session.user;
    }

    next();
  };
}

/**
 * Build a Set-Cookie header value for the session cookie.
 */
export function buildSessionCookie(token: string, isProduction: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=${String(SESSION_MAX_AGE_SECONDS)}`,
  ];
  if (isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Build a Set-Cookie header that clears the session cookie.
 */
export function buildClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

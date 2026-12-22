/**
 * Simple in-memory sliding window rate limiter.
 * No external dependencies (no Redis). Suitable for single-process MVP.
 *
 * @see Issue #75
 */

import type { NextFunction, Request, Response } from 'express';

interface RateLimitEntry {
  timestamps: number[];
}

/**
 * Create an Express middleware that rate-limits requests by IP.
 *
 * @param maxRequests - Maximum number of requests allowed in the window
 * @param windowMs - Time window in milliseconds (default: 60_000 = 1 minute)
 */
export function rateLimit(maxRequests: number, windowMs = 60_000) {
  const clients = new Map<string, RateLimitEntry>();

  // Clean up stale entries every 5 minutes to prevent memory leaks
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of clients) {
      entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);
      if (entry.timestamps.length === 0) {
        clients.delete(ip);
      }
    }
  }, 5 * 60_000);

  // Allow GC to clean up if the server shuts down
  cleanupInterval.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();

    let entry = clients.get(ip);
    if (!entry) {
      entry = { timestamps: [] };
      clients.set(ip, entry);
    }

    // Remove timestamps outside the current window
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);

    if (entry.timestamps.length >= maxRequests) {
      const oldestInWindow = entry.timestamps[0] ?? now;
      const retryAfterMs = windowMs - (now - oldestInWindow);
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);

      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        data: null,
        error: 'Too many requests. Please try again later.',
      });
      return;
    }

    entry.timestamps.push(now);
    next();
  };
}

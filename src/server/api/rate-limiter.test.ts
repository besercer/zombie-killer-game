import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rateLimit } from './rate-limiter';

/** Create a mock Express request with a given IP. */
function mockReq(ip = '127.0.0.1'): Request {
  return { ip, socket: { remoteAddress: ip } } as unknown as Request;
}

/** Create a mock Express response that captures status/json/setHeader calls. */
function mockRes() {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(data: unknown) {
      res.body = data;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
  };
  return res as unknown as Response & {
    statusCode: number;
    headers: Record<string, string>;
    body: unknown;
  };
}

describe('rateLimit middleware', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests under the limit', () => {
    const limiter = rateLimit(3, 60_000);
    const next = vi.fn();

    for (let i = 0; i < 3; i++) {
      limiter(mockReq(), mockRes(), next);
    }

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('blocks requests over the limit with 429', () => {
    const limiter = rateLimit(2, 60_000);
    const next = vi.fn();

    // First two should pass
    limiter(mockReq(), mockRes(), next);
    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);

    // Third should be blocked
    const res = mockRes();
    limiter(mockReq(), res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({
      data: null,
      error: 'Too many requests. Please try again later.',
    });
  });

  it('sets Retry-After header on 429 response', () => {
    const limiter = rateLimit(1, 60_000);
    const next = vi.fn();

    limiter(mockReq(), mockRes(), next);

    const res = mockRes();
    limiter(mockReq(), res, next);
    expect(res.headers['Retry-After']).toBeDefined();
    expect(Number(res.headers['Retry-After'])).toBeGreaterThan(0);
    expect(Number(res.headers['Retry-After'])).toBeLessThanOrEqual(60);
  });

  it('allows requests again after window expires', () => {
    const limiter = rateLimit(1, 60_000);
    const next = vi.fn();

    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // Blocked
    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // Advance past the window
    vi.advanceTimersByTime(61_000);

    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('tracks different IPs separately', () => {
    const limiter = rateLimit(1, 60_000);
    const next = vi.fn();

    limiter(mockReq('1.1.1.1'), mockRes(), next);
    limiter(mockReq('2.2.2.2'), mockRes(), next);

    expect(next).toHaveBeenCalledTimes(2);
  });

  it('blocks one IP without affecting others', () => {
    const limiter = rateLimit(1, 60_000);
    const next = vi.fn();

    limiter(mockReq('1.1.1.1'), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // 1.1.1.1 is now at limit
    const res = mockRes();
    limiter(mockReq('1.1.1.1'), res, next);
    expect(res.statusCode).toBe(429);

    // 2.2.2.2 should still work
    limiter(mockReq('2.2.2.2'), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('uses sliding window (partial expiry)', () => {
    const limiter = rateLimit(2, 60_000);
    const next = vi.fn();

    // First request at t=0
    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // Second request at t=30s
    vi.advanceTimersByTime(30_000);
    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);

    // At t=30s, both requests are in window → blocked
    const res = mockRes();
    limiter(mockReq(), res, next);
    expect(res.statusCode).toBe(429);

    // At t=61s, first request expired but second still in window
    vi.advanceTimersByTime(31_000);
    limiter(mockReq(), mockRes(), next);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('falls back to socket.remoteAddress when ip is undefined', () => {
    const limiter = rateLimit(1, 60_000);
    const next = vi.fn();
    const req = { ip: undefined, socket: { remoteAddress: '10.0.0.1' } } as unknown as Request;

    limiter(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    // Same IP should be tracked
    const res = mockRes();
    limiter(req, res, next);
    expect(res.statusCode).toBe(429);
  });
});

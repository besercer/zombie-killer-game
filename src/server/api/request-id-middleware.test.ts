import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { requestIdMiddleware } from './request-id-middleware';

describe('requestIdMiddleware', () => {
  it('assigns a requestId to the request object', () => {
    const req = {} as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    requestIdMiddleware(req, res, next);

    expect(req.requestId).toBeDefined();
    expect(typeof req.requestId).toBe('string');
    expect(req.requestId.length).toBeGreaterThan(0);
    expect(next).toHaveBeenCalledOnce();
  });

  it('generates unique IDs for each request', () => {
    const req1 = {} as Request;
    const req2 = {} as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    requestIdMiddleware(req1, res, next);
    requestIdMiddleware(req2, res, next);

    expect(req1.requestId).not.toBe(req2.requestId);
  });

  it('generates UUID v4 format', () => {
    const req = {} as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    requestIdMiddleware(req, res, next);

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(req.requestId).toMatch(uuidRegex);
  });
});

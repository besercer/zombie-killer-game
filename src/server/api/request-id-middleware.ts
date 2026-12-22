/**
 * Express middleware that assigns a unique requestId to each incoming request.
 * The requestId can be used for structured logging and request tracing.
 */

import { randomUUID } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

function requestIdMiddleware(req: Request, _res: Response, next: NextFunction): void {
  req.requestId = randomUUID();
  next();
}

export { requestIdMiddleware };

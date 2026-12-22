import { describe, expect, it, vi } from 'vitest';

import type { UserRole } from '../db/user-repository';

import { hasRole, requireRole } from './admin-middleware';

// ── hasRole() unit tests ──

describe('hasRole()', () => {
  it('player has player-level access', () => {
    expect(hasRole('player', 'player')).toBe(true);
  });

  it('player does NOT have tester-level access', () => {
    expect(hasRole('player', 'tester')).toBe(false);
  });

  it('player does NOT have admin-level access', () => {
    expect(hasRole('player', 'admin')).toBe(false);
  });

  it('tester has tester-level access', () => {
    expect(hasRole('tester', 'tester')).toBe(true);
  });

  it('tester does NOT have admin-level access', () => {
    expect(hasRole('tester', 'admin')).toBe(false);
  });

  it('admin has admin-level access', () => {
    expect(hasRole('admin', 'admin')).toBe(true);
  });

  it('admin also passes tester-level check', () => {
    expect(hasRole('admin', 'tester')).toBe(true);
  });

  it('admin also passes player-level check', () => {
    expect(hasRole('admin', 'player')).toBe(true);
  });
});

// ── requireRole() middleware tests ──

function makeReq(role?: UserRole) {
  return {
    user: role ? { id: 1, username: 'test', displayName: null, role, createdAt: '' } : null,
  };
}

function makeRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status: function (code: number) { this.statusCode = code; return this; },
    json: function (body: unknown) { this.body = body; return this; },
  };
  return res;
}

describe('requireRole() middleware', () => {
  it('returns 401 when no user is authenticated', () => {
    const req = makeReq();
    const res = makeRes();
    const next = vi.fn();

    requireRole('tester')(req as never, res as never, next);

    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 403 when player tries to access tester-only endpoint', () => {
    const req = makeReq('player');
    const res = makeRes();
    const next = vi.fn();

    requireRole('tester')(req as never, res as never, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('calls next() when tester accesses tester-level endpoint', () => {
    const req = makeReq('tester');
    const res = makeRes();
    const next = vi.fn();

    requireRole('tester')(req as never, res as never, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(200);
  });

  it('returns 403 when tester tries to access admin-only endpoint', () => {
    const req = makeReq('tester');
    const res = makeRes();
    const next = vi.fn();

    requireRole('admin')(req as never, res as never, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('calls next() when admin accesses admin-level endpoint', () => {
    const req = makeReq('admin');
    const res = makeRes();
    const next = vi.fn();

    requireRole('admin')(req as never, res as never, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it('admin bypasses tester-level check', () => {
    const req = makeReq('admin');
    const res = makeRes();
    const next = vi.fn();

    requireRole('tester')(req as never, res as never, next);

    expect(next).toHaveBeenCalledOnce();
  });
});

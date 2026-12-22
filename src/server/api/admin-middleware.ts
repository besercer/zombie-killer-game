/**
 * Role-based access control middleware.
 *
 * Usage:
 *   router.get('/admin/feedback', requireRole('admin'), handler)
 *   router.post('/dev/spawn', requireRole('tester'), handler)
 *
 * Admin bypasses tester-level gates (admin ⊃ tester for access purposes).
 */

import type { NextFunction, Request, Response } from 'express';

import type { UserRole } from '../db/user-repository';

/**
 * Middleware that requires the authenticated user to have at least the given role.
 * Admin always passes tester-level checks. Non-authenticated requests get 401.
 */
export function requireRole(minimumRole: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ data: null, error: 'Authentication required' });
      return;
    }

    if (!hasRole(req.user.role, minimumRole)) {
      res.status(403).json({ data: null, error: 'Insufficient permissions' });
      return;
    }

    next();
  };
}

/**
 * Check if a user's role meets the minimum required role.
 * Role hierarchy: player < tester < admin
 */
export function hasRole(userRole: UserRole, minimumRole: UserRole): boolean {
  const levels: Record<UserRole, number> = { player: 0, tester: 1, admin: 2 };
  return levels[userRole] >= levels[minimumRole];
}

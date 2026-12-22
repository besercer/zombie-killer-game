# ADR-0013: User Roles & Developer Mode

**Status:** Accepted
**Date:** 2026-03-08
**Deciders:** Backend Engineering, Security

---

## Context

As the game approaches public beta, two needs emerged:
1. **Internal testing:** QA testers need god-mode, wave skip, and zombie spawning without exposing these to regular players
2. **Administration:** Admins need to view feedback, manage users, and see server diagnostics

Three-role system: `player` (default), `tester`, `admin`.

---

## Decision

### Role Storage
- `role TEXT NOT NULL DEFAULT 'player'` column on `users` table
- Allowed values: `'player' | 'tester' | 'admin'` (Zod-validated at API boundary)
- No permission inheritance (admin is NOT a superset of tester by default — admin can explicitly have both if needed via DB)
- Role promotion: only via direct DB edit or future `/api/v1/admin/users` endpoint

### Middleware Pattern
```typescript
// src/server/api/admin-middleware.ts
export function requireRole(role: 'tester' | 'admin') {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    if (req.user.role !== role && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
```

Admin always bypasses tester-level gates (admin ⊃ tester for access purposes).

### Developer Mode (Client)
Dev-mode is a **client-side overlay** that makes HTTP calls to dev-only server endpoints:
- `POST /api/v1/dev/spawn` — spawn zombie type at position
- `POST /api/v1/dev/wave/skip` — advance to next wave
- `POST /api/v1/dev/player/god` — toggle god mode
- `GET /api/v1/dev/diagnostics` — server metrics snapshot

All `/api/v1/dev/*` endpoints protected by `requireRole('tester')`.

Dev-mode UI activation:
- Only rendered when `authUser.role === 'tester' || 'admin'`
- Keyboard shortcut: F9 to toggle overlay
- Overlay is entirely client-side — no special client build needed

### Security Boundaries
| Action | player | tester | admin |
|--------|--------|--------|-------|
| Play game | ✓ | ✓ | ✓ |
| Dev overlay (F9) | ✗ | ✓ | ✓ |
| View feedback | ✗ | ✗ | ✓ |
| Admin dashboard | ✗ | ✗ | ✓ |
| Promote users | ✗ | ✗ | ✓ (future) |

---

## Consequences

**Positive:**
- Simple to implement on existing auth infrastructure
- No permissions table needed — 3 roles cover all current use cases
- Middleware is reusable across any new protected endpoint

**Negative:**
- Not granular (can't give tester feedback-read without admin)
- Role change requires DB edit — acceptable for internal use
- If role count grows beyond 5, migrate to permission table (YAGNI for now)

---

## Alternatives Considered

**Permission-based (rejected):** `permissions TEXT[]` array per user — overkill for 3 roles. Revisit at >5 roles.

**Feature flags per user (rejected):** Too complex to manage. Roles provide clear mental model.

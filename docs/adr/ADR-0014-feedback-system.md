# ADR-0014: Feedback System

**Status:** Accepted
**Date:** 2026-03-08
**Deciders:** Backend Engineering, Product

---

## Context

During beta testing, collecting structured player feedback is critical for game improvement. The system must:
1. Allow authenticated players to submit feedback from within the game
2. Capture gameplay context automatically (wave, score, settings)
3. Allow admins to review and filter feedback
4. Not require external services (keep it self-hosted)

---

## Decision

### Data Model

```sql
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,                    -- NULL for guest (future)
  nickname TEXT NOT NULL,
  category TEXT NOT NULL,             -- 'bug' | 'gameplay' | 'visual' | 'audio' | 'other'
  rating INTEGER,                     -- 1-5 stars, NULL if not provided
  message TEXT NOT NULL,              -- user's text, max 1000 chars
  context_wave INTEGER,               -- wave number when submitted
  context_score INTEGER,              -- kills at submission
  context_weapon TEXT,                -- active weapon
  context_version TEXT NOT NULL,      -- client version (from meta tag)
  created_at INTEGER NOT NULL         -- Unix timestamp
);
```

Context fields are auto-captured client-side — player only writes the message and selects category.

### Retention
- Keep all feedback indefinitely (storage is cheap at SQLite scale)
- Soft-delete column (`hidden BOOLEAN DEFAULT 0`) for admin moderation
- No automatic purge — admin decision

### Rate Limiting
- 5 feedback submissions per user per hour (sliding window, in-memory same as auth)
- Prevents spam without blocking legitimate bug reporters

### API Design
```
POST /api/v1/feedback        — submit feedback (auth required)
GET  /api/v1/feedback        — list feedback (admin only), supports ?category=&limit=&offset=
GET  /api/v1/feedback/:id    — single feedback item (admin only)
```

### Client UX
- Accessible via Pause Menu: "Feedback geben" button
- Modal with: category dropdown, 1-5 star rating, free-text message
- Auto-captures context from game state before submission
- Success/error toast after submission
- Rate-limit exceeded → show cooldown time

### Storage Backend
- SQLite (same DB as highscores/users) — no new infrastructure
- Index on `(created_at DESC)` for admin listing
- Index on `(user_id)` for per-user rate-limit check

---

## Consequences

**Positive:**
- Zero additional infrastructure — fits existing SQLite + Express setup
- Context auto-capture reduces friction — player just types message
- Structured categories enable filtering without full-text search

**Negative:**
- No email notifications for new feedback — admin must poll dashboard
- 1000 char limit may frustrate detailed reporters — acceptable for MVP
- If feedback volume grows to 10k+/day, consider moving to separate DB (YAGNI for beta)

---

## Alternatives Considered

**External service (Canny, UserVoice — rejected):** Privacy concern + SaaS cost + data leaving server.

**Email-based (rejected):** Can't capture context automatically, harder to review in aggregate.

**File-based logging (rejected):** No structured querying, harder to build admin review UI.

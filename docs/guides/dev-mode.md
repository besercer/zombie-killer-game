# Developer Mode — Tester & Admin Guide

> **Classification:** How-to Guide
> **Audience:** Internal testers and admins
> **Freshness trigger:** Update when DevOverlay controls or admin API changes

## What is Dev Mode?

Dev Mode is a in-game debug overlay for users with the `admin` or `tester` role. It provides tools to test game mechanics without playing through the full game normally.

**Dev Mode is never shown to regular players.** Access is gated by the server-side user role assigned in the database.

---

## Accessing Dev Mode

### Prerequisites

Your account must have the role `admin` or `tester` in the database. Ask the project owner to grant it.

```sql
-- Admin grants the role (run directly on the DB)
UPDATE users SET role = 'tester' WHERE username = 'your-username';
```

### In-Game Toggle

Once logged in with a tester account:

1. Start or join a game
2. Press **Backtick (`)** to open the Dev Overlay
3. Press **Backtick (`)** again to close it

The overlay appears in the **top-right corner** as a green terminal panel.

---

## Dev Mode Controls

| Control | What it does |
|---------|-------------|
| **Disable Fog/Darkness** checkbox | Removes the visibility cone — all entities are visible at all times |
| **God Mode** checkbox | Player takes no damage from zombies, contact damage, or explosions |
| **Wave:** input + **GO** button | Immediately skips to the entered wave number (enters PREP phase for that wave) |
| **FPS display** | Shows current render frames per second (from PixiJS ticker) |
| **Entities display** | Shows current ECS entity count |

---

## Common Testing Scenarios

### Testing a specific wave

1. Start a solo game
2. Open Dev Mode (backtick)
3. Enter the wave number in the Wave input
4. Click **GO** — the game enters PREP phase for that wave
5. Close the shop, wave starts

### Testing boss waves

Boss waves appear every 5 waves starting at wave 5. Skip to wave 5, 10, 15, etc. to test boss spawns.

### Testing shop economy

1. Enable God Mode (to survive without fighting)
2. Skip to the desired wave number to apply the late-wave price scaling
3. Check prices in the shop

### Testing fog behavior

1. Toggle **Disable Fog/Darkness** to compare with-fog vs. without-fog rendering
2. Useful for debugging visibility cone artefacts

---

## Feedback System (Tester Workflow)

As a tester, you can submit feedback directly from the game using the Feedback widget.

### Submitting Feedback

1. Click the **Feedback** button (appears in-game for tester accounts)
2. Select a category: Bug, Suggestion, Balance, Visual, Audio, or Other
3. Write a description — be specific: what happened, what you expected, how to reproduce
4. Submit — it is stored server-side and visible to admins

### Feedback Categories

| Category | Use for |
|----------|---------|
| Bug | Something is broken or behaves unexpectedly |
| Suggestion | Feature ideas or improvements |
| Balance | Weapon damage, zombie difficulty, economy feels off |
| Visual | Rendering glitches, UI issues, art feedback |
| Audio | Missing sounds, volume problems, audio glitches |
| Other | Anything that doesn't fit above |

---

## Admin: Reviewing Feedback

Admins can review submitted feedback via the API:

```bash
# List all feedback (paginated)
GET /api/v1/feedback?status=open&limit=20

# Update feedback status
PATCH /api/v1/feedback/:id
Body: { "status": "reviewed" | "resolved" | "wont-fix" }
```

Requires: session cookie with `admin` role.

---

## Known Limitations

- **Wave Skip in Multiplayer:** Wave skip is not synchronized to other clients. Use it only in solo testing.
- **God Mode in Multiplayer:** God Mode only applies to the local client. Other players still take damage.
- **Dev Overlay visibility:** The overlay is hidden via CSS on non-tester accounts. It is not security-sensitive — it purely accelerates testing workflows.

---

## Freshness

Update this document when:
- `src/client/ui/dev/dev-overlay.ts` controls change
- Feedback system categories or API endpoints change
- New tester tools are added

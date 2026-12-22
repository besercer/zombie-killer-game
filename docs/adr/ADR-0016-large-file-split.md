# ADR-0016: Large File Split Strategy

**Status:** Accepted
**Date:** 2026-03-11
**Deciders:** Claude Code (autonomous session)

## Context

Several files in the codebase exceed the 300-line recommendation of the project rules:

| File | Lines | Responsibility |
|------|-------|---------------|
| `menu-manager.ts` | ~800 | Main menu, pause, settings, game over, controls |
| `audio-manager.ts` | ~600 | SYNTH_BANK definitions + AudioManager class |
| `admin-dashboard.ts` | ~500 | Overview, users, feedback, stats, logs views |

These files accumulate logic over sprints without natural refactoring triggers. Each has grown beyond its original single responsibility.

## Decision

Split large files using a **Module-per-View** pattern:

### menu-manager.ts → 4 modules
- `menu-views.ts` — HTML template functions (main menu, pause, game over)
- `settings-views.ts` — Settings + controls overlay HTML
- `menu-events.ts` — Click/keyboard event delegation
- `menu-manager.ts` — Orchestrator (state machine, show/hide, public API)

### audio-manager.ts → 2 modules
- `synth-bank.ts` — SYNTH_BANK constant with all synth definitions
- `audio-manager.ts` — AudioManager class (play, volume, bus routing)

### admin-dashboard.ts → 2 modules
- `admin-views.ts` — HTML render functions per section
- `admin-dashboard.ts` — Orchestrator (tab switching, API calls, events)

### Split principles
1. **Extract data/templates first** — constants and HTML generators are safest to move
2. **Keep orchestrator thin** — the main file becomes a coordinator importing view/event modules
3. **No new public API** — imports change, but the external interface stays the same
4. **Tests follow modules** — co-located test files split accordingly

## Consequences

**Positive:**
- Files under 300 lines each
- Easier to navigate and review in PRs
- HTML templates separated from logic

**Negative:**
- More import statements
- Slightly more files to track

**Risks:**
- Circular dependencies if modules reference each other — mitigated by unidirectional dependency (views → data, orchestrator → views + events)

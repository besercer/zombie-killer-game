# ADR-0011: Character Class System

**Status:** Accepted
**Date:** 2026-03-08
**Deciders:** Game Engineering

---

## Context

Zombie-Killer needs a character class system to add strategic depth and replayability. Players should choose from distinct classes (e.g., Medic, Soldier, Scout, Engineer) each with unique passive abilities affecting gameplay stats. The system must integrate with the existing ECS, work in multiplayer (server-authoritative), and remain data-driven.

Key constraints:
- ECS uses ComponentStore<T> — new system must follow same pattern
- Multiplayer: class choice made in lobby → synchronized to all players
- Passives must affect combat stats without modifying base configs

---

## Decision

### Data Layer
- Character classes defined in `src/shared/config/characters.json` (Zod-validated)
- Each class has: `id`, `name`, `description`, `passives[]` (array of modifiers)
- Config is static — no DB storage needed for class definitions
- Player's chosen class stored in Socket.IO session data during game session

### Modifier Pattern: Multiplicative Stack
Passives are expressed as **stat multipliers** applied at use time, not baked into config:

```typescript
interface PassiveModifier {
  stat: 'speed' | 'damage' | 'maxHp' | 'reloadTime' | 'healAmount' | 'reviveSpeed';
  multiplier: number;  // 1.0 = no change, 1.2 = +20%, 0.8 = -20%
}
```

Advantage: composable, testable, no config mutation. Passives stack multiplicatively.

### ECS Integration
- New `CharacterClassStore` component: `{ classId: string }`
- Added to player entities at game start
- Systems query `CharacterClassStore` to apply stat modifications:
  - `PlayerMovementSystem` — speed modifier
  - `ShootingSystem` — damage, reload modifiers
  - `HealthSystem` — maxHp, heal modifiers
  - `ReviveSystem` — revive speed modifier

### Multiplayer Sync
- Class selection sent in lobby join payload: `{ classId: string }`
- Server validates against `characters.json` config
- `server-game-instance.ts` creates player entity with `CharacterClassStore`
- Class visible to other players via `GameStateSnapshot.players[].classId`
- No separate socket event — class is immutable during a session

---

## Consequences

**Positive:**
- Data-driven: new classes require only config changes + tests
- Modifier pattern is composable — multi-passive classes work without special cases
- MP-authoritative: server applies passives → no cheat surface
- Testable in isolation (multiplier math is pure)

**Negative:**
- Players cannot change class mid-game (design choice — acceptable)
- Passive multipliers must be tuned carefully to avoid breaking balance
- New stats require new modifier keys (small extension cost)

---

## Alternatives Considered

**Trait/Ability Objects (rejected):** Each ability as a class with `apply(world, entity)` — more flexible but harder to test, serialize, and balance.

**DB-stored class config (rejected):** Unnecessary complexity; classes change with updates, not per-player.

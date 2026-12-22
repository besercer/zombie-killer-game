# ADR-0006: Event Architecture & State Machines

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer braucht:
1. **Game Events:** Loose Kopplung zwischen Systemen (Damage, Kill, Wave-Change, etc.)
2. **State Machines:** Deterministische Zustandsübergänge (Game State, Wave State)
3. **UI-Updates:** Game-State → HTML-Overlay kommunizieren

Laut Entscheidungsbaum (Skill-Doc): Brauchen wir Echtzeit-Updates? Ja (Game Events). Read/Write-Patterns unterschiedlich? Nein (nicht bei Singleplayer-MVP). → **Level 1: Event-Driven Architecture.**

## Decision

### 1. Event Bus (Typed EventEmitter)

```typescript
// Typed event definitions
interface GameEvents {
  'entity:damaged':    { entityId: EntityId; damage: number; source: EntityId };
  'entity:killed':     { entityId: EntityId; killedBy: EntityId };
  'zombie:killed':     { zombieId: EntityId; killedBy: EntityId; lootValue: number };
  'player:died':       { playerId: EntityId };
  'wave:started':      { waveNumber: number; totalZombies: number };
  'wave:completed':    { waveNumber: number };
  'wave:allSpawned':   { waveNumber: number };
  'prep:started':      { duration: number };
  'game:stateChanged': { from: GameState; to: GameState };
  'weapon:fired':      { playerId: EntityId; weapon: string };
  'weapon:reloading':  { playerId: EntityId; duration: number };
  'weapon:reloaded':   { playerId: EntityId };
  'currency:earned':   { playerId: EntityId; amount: number; total: number };
  'barricade:damaged': { barricadeId: EntityId; hp: number; maxHp: number };
  'barricade:destroyed': { barricadeId: EntityId };
  'barricade:repaired':  { barricadeId: EntityId; hp: number };
}

class EventBus {
  on<K extends keyof GameEvents>(event: K, handler: (data: GameEvents[K]) => void): void;
  off<K extends keyof GameEvents>(event: K, handler: (data: GameEvents[K]) => void): void;
  emit<K extends keyof GameEvents>(event: K, data: GameEvents[K]): void;
}
```

**Events sind synchron** (kein async/microtask). Handler laufen im selben Tick.
**Kein Event-Queuing** für MVP — einfach genug. Event-Queue erst relevant für Multiplayer-Replay (Sprint 3+).

### 2. Game State Machine

```
                    ┌─────────┐
          ┌────────→│MAIN_MENU│←────────┐
          │         └────┬────┘         │
          │    Start Game │              │ Quit
          │              ▼              │
          │         ┌─────────┐        │
          │    ┌───→│ IN_GAME │───┐    │
          │    │    └────┬────┘   │    │
          │    │   ESC   │   All  │    │
          │    │         ▼  Dead  │    │
          │    │    ┌────────┐    │    │
          │    │    │ PAUSED │    │    │
          │    │    └────┬───┘    │    │
          │    │  Resume │        │    │
          │    └─────────┘        ▼    │
          │              ┌───────────┐ │
          └──────────────│ GAME_OVER │─┘
            Play Again   └───────────┘
```

```typescript
type GameState = 'MAIN_MENU' | 'IN_GAME' | 'PAUSED' | 'GAME_OVER';

interface StateTransition {
  from: GameState;
  to: GameState;
  guard?: () => boolean;  // Optional: Bedingung für Übergang
}

const VALID_TRANSITIONS: StateTransition[] = [
  { from: 'MAIN_MENU', to: 'IN_GAME' },
  { from: 'IN_GAME',   to: 'PAUSED' },
  { from: 'IN_GAME',   to: 'GAME_OVER' },
  { from: 'PAUSED',    to: 'IN_GAME' },
  { from: 'PAUSED',    to: 'MAIN_MENU' },
  { from: 'GAME_OVER', to: 'IN_GAME' },
  { from: 'GAME_OVER', to: 'MAIN_MENU' },
];
```

### 3. Wave State Machine

```
    ┌──────────────────────────────────┐
    │                                  │
    ▼                                  │
┌──────┐  Timer  ┌────────┐  All   ┌──────────┐
│ PREP │────────→│ ACTIVE │───────→│ COMPLETE │
└──────┘         └────┬───┘        └──────────┘
                      │
                      │ All Players Dead
                      ▼
                ┌───────────┐
                │ GAME_OVER │  (triggers GameStateMachine)
                └───────────┘
```

```typescript
type WaveState = 'PREP' | 'ACTIVE' | 'COMPLETE' | 'GAME_OVER';

class WaveStateMachine {
  state: WaveState;
  waveNumber: number;
  zombiesRemaining: number;
  zombiesSpawned: number;
  zombiesTotal: number;
  prepTimer: number;

  update(dt: number, eventBus: EventBus): void;
}
```

### 4. UI-Bridge (Game → HTML Overlay)

```typescript
// Game-Zustand wird pro Frame an UI gepusht (nicht per Event für jeden Wert)
interface UIState {
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;     // 0.0–1.0
  activeWeapon: string;
  waveNumber: number;
  zombiesRemaining: number;
  zombiesTotal: number;
  waveState: WaveState;
  currency: number;
  gameState: GameState;
}

// Pro Frame: UIState updaten → DOM updaten (nur geänderte Werte)
class UIBridge {
  private lastState: UIState;

  update(state: UIState): void {
    // Nur geänderte Felder → DOM-Updates (kein vollständiges Re-Render)
  }
}
```

## Alternatives Considered

- **Direct Function Calls (kein Event Bus):**
  `combatSystem.onZombieKilled()` → tight coupling. Wenn HUD, Wave-System, und Loot-System alle auf Kill reagieren müssen, wird es Spaghetti.

- **RxJS Observables:**
  Mächtiger (Stream-Operatoren, debounce, merge), aber massive Dependency für ein Game. EventEmitter reicht für synchrone In-Process Events.

- **Redux/Zustand für Game State:**
  Designed für UI-State, nicht für 60fps Game Logic. Dispatch + Middleware-Overhead in jedem Tick ist unnötig. Nur für UI-Layer sinnvoll (Menüs, nicht Game Loop).

- **CQRS (Level 2):**
  Getrennte Read/Write Models. Nicht nötig für Singleplayer-MVP. Read-Path = UIState wird direkt aus World/Components abgeleitet. Erst relevant wenn Server separate Read-Models für Leaderboards braucht (Sprint 4).

## Consequences

- Systems kommunizieren über Events, nicht über direkte Referenzen → loose coupling
- State Machines haben explizite Transitions → ungültige Übergänge sind unmöglich
- UI-Bridge aggregiert Game-State pro Frame → minimale DOM-Updates
- Events sind typsicher (`GameEvents` Interface) → TypeScript fängt falsche Event-Namen/Payloads
- Synchrone Events im selben Tick → kein Ordering-Problem, aber Handler müssen schnell sein
- EventBus ist Singleton pro Game-Instanz → in Systems via Dependency Injection übergeben
- Multiplayer-Vorbereitung (Sprint 3): Events können zum Server repliziert werden

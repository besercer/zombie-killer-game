# ADR-0002: Game Loop & Fixed Timestep

**Status:** Accepted
**Date:** 2026-02-26

## Context

Ein Game Loop muss:
1. Logik deterministisch und Frame-Rate-unabhängig updaten
2. Rendering so flüssig wie möglich (60fps+)
3. Bei niedrigem FPS nicht die Logik beschleunigen/verlangsamen
4. Bei Tab-Wechsel kein "Time-Bomb" (aufgestaute Ticks)

## Decision

**Fixed Timestep with Interpolation** (Semi-Fixed Timestep Pattern).

### Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Game Loop                         │
│                                                      │
│  requestAnimationFrame(loop)                         │
│  │                                                   │
│  ├─ accumulator += deltaTime                         │
│  ├─ clamp(accumulator, 0, MAX_FRAME_TIME)           │
│  │                                                   │
│  ├─ while (accumulator >= TICK_DURATION) {           │
│  │     previousState = currentState                  │
│  │     update(TICK_DURATION)   ← fixed 16.67ms      │
│  │     accumulator -= TICK_DURATION                  │
│  │   }                                               │
│  │                                                   │
│  ├─ alpha = accumulator / TICK_DURATION              │
│  └─ render(alpha)              ← interpolated        │
└─────────────────────────────────────────────────────┘
```

### Constants

| Constant | Value | Rationale |
|----------|-------|-----------|
| `TICK_RATE` | 60 | Standard für Action-Games |
| `TICK_DURATION` | 16.667ms (1000/60) | Feste Schrittweite |
| `MAX_FRAME_TIME` | 66.67ms (4 Ticks) | Cap bei < 15fps, verhindert Spiral of Death |
| `MAX_TICKS_PER_FRAME` | 4 | Entspricht MAX_FRAME_TIME |

### System Update Order (pro Tick)

```
1. InputSystem          — Buffered inputs lesen
2. MovementSystem       — Positionen aktualisieren (Player + Zombies)
3. PathfindingSystem    — A* Pfade berechnen (budgetiert, max 10/tick)
4. ZombieAISystem       — Zombie-Verhalten (Target Selection, State)
5. CombatSystem         — Schießen, Granaten, Nahkampf
6. ProjectileSystem     — Projektile bewegen
7. CollisionSystem      — Spatial Grid update, Collision Detection + Resolution
8. HealthSystem         — Damage anwenden, Death prüfen
9. WaveSystem           — Wave State Machine, Spawn-Logik
10. SpawnSystem         — Zombie-Spawning (wenn Wave ACTIVE)
11. BarricadeSystem     — Barrikaden-HP, Reparatur
```

Die **Render-Phase** (nach allen Ticks) interpoliert zwischen `previousState` und `currentState` basierend auf `alpha` (0.0–1.0).

### Pause-Verhalten

- `GameStateMachine.state === 'PAUSED'` → Accumulator wird nicht erhöht, kein `update()` Aufruf
- `requestAnimationFrame` läuft weiter (für UI-Animationen)
- Tab-Wechsel → `document.hidden` prüfen, Accumulator resetten (kein Aufstauen)

## Alternatives Considered

- **Variable Timestep** (`update(deltaTime)`):
  Einfacher, aber nicht deterministisch. Physik-Ergebnisse hängen von der Framerate ab. Schlecht für Multiplayer-Sync (Sprint 3).

- **Fixed Timestep ohne Interpolation:**
  Visuelles Stottern wenn Tickrate ≠ Framerate. Besonders sichtbar bei 144Hz-Monitoren.

- **ECS-Framework mit eingebautem Loop (Phaser, Excalibur):**
  Die Projektregeln definieren Custom Game Systems. PixiJS ist nur Renderer, kein Framework.

## Consequences

- Gameplay-Logik ist deterministisch (gleicher Input → gleiches Ergebnis)
- Rendering ist entkoppelt von Logik-Tickrate
- Multiplayer-Sync (Sprint 3) wird einfacher: Server und Client teilen Tickrate
- `MAX_FRAME_TIME` Cap verhindert "Spiral of Death" bei niedrigem FPS
- Jedes System muss mit fixem `dt` (16.67ms) arbeiten, nicht mit variablem deltaTime
- RenderSystem bekommt `alpha` Parameter für Interpolation
- Components brauchen `previousX/previousY` für Interpolation (oder separater Interpolation-Buffer)

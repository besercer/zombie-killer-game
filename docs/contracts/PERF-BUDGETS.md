# Performance Budgets — Zombie-Killer

> Definiert in Phase 2 (Architecture). Enforced ab Phase 3 (Build) via Profiling + CI.

## Game Loop (60fps Target)

| System | Budget (per Tick) | Notes |
|--------|-------------------|-------|
| Game Loop Overhead | < 1ms | Framework overhead ohne Gameplay-Logik |
| InputSystem | < 0.1ms | Buffer lesen, kein DOM-Zugriff im Tick |
| MovementSystem | < 0.2ms | 300 Entities × Position-Update |
| PathfindingSystem | < 5ms | Max 10 A*-Pfade × 0.5ms pro Pfad |
| ZombieAISystem | < 2ms | 100 Zombies × State + Target Selection |
| CombatSystem | < 0.5ms | Schuss-Events, Cooldown-Checks |
| ProjectileSystem | < 0.3ms | 200 Projektile × Position-Update |
| CollisionSystem | < 2ms | Spatial Grid Query + Narrow Phase (200 Entities + Map) |
| HealthSystem | < 0.2ms | Damage anwenden, Death prüfen |
| WaveSystem | < 0.1ms | State Machine Transition |
| SpawnSystem | < 0.3ms | Pool acquire + Component init |
| BarricadeSystem | < 0.1ms | HP update, Repair check |
| **Total Logic** | **< 11ms** | **Headroom: 5.67ms für Rendering bei 60fps (16.67ms Budget)** |

## Rendering (PixiJS)

| Metric | Budget | Notes |
|--------|--------|-------|
| Render per frame | < 5ms | PixiJS draw calls + GPU sync |
| Visible Sprites | < 500 | Tile culling: nur Viewport rendern |
| Draw Calls | < 50 | Batching via Sprite Sheets |
| Texture Memory | < 64MB | Sprite Sheets optimiert |

## UI / DOM

| Metric | Budget | Notes |
|--------|--------|-------|
| HUD update per frame | < 0.5ms | Nur textContent + CSS transform |
| DOM reflow | 0 per frame | Keine Layout-Änderungen im Game Loop |
| Menu render | < 16ms | Nur bei State-Wechsel, nicht pro Frame |

## Memory

| Metric | Budget | Notes |
|--------|--------|-------|
| Heap (steady state) | < 100MB | Nach Prewarm, keine Leaks |
| GC pauses | < 5ms | Durch Object Pooling minimiert |
| Zombie Pool | 150 initial, 300 max | Pre-allocated |
| Projectile Pool | 200 initial, 500 max | Pre-allocated |
| Spatial Grid | < 1MB | Sparse Map, 4000×4000px Map |

## Network (Sprint 3 — Multiplayer)

| Metric | Budget | Notes |
|--------|--------|-------|
| Tick sync frequency | 20 Hz | Server → Client state updates |
| Packet size | < 1KB per tick | Delta compression |
| Input latency | < 50ms | Client → Server input delivery |
| State interpolation buffer | 100ms | Smooth rendering trotz Jitter |

## Build / Bundle

| Metric | Budget | Notes |
|--------|--------|-------|
| Client JS bundle (gzipped) | < 300KB | PixiJS (~150KB) + Game Code + Tailwind |
| Client build time | < 30s | Vite production build |
| Server build time | < 5s | esbuild single file |
| Dev server start | < 2s | Vite HMR |
| Asset loading | < 2s (local) | Placeholder sprites, configs |

## Core Web Vitals (Menu/Loading)

| Metric | Budget | Notes |
|--------|--------|-------|
| LCP | < 2.5s | Canvas + Main Menu visible |
| INP | < 200ms | Menu button interactions |
| CLS | < 0.1 | Canvas hat feste Größe |

## Profiling Tools

```bash
# Chrome DevTools Performance tab
# - Record 10 seconds of gameplay
# - Check: Main thread busy time per frame
# - Check: GC events frequency + duration

# PixiJS DevTools (Chrome Extension)
# - Draw calls per frame
# - Texture memory usage

# Custom Dev HUD (optional, behind flag)
# - FPS counter
# - Entity count
# - Pool utilization
# - System timing breakdown
```

## API Endpoints (Sprint 58-60)

| Endpoint | Metric | Budget | Notes |
|----------|--------|--------|-------|
| `GET /api/v1/admin/users` | p95 latency | ≤ 100ms | Paginated, LIKE search |
| `PATCH /api/v1/admin/users/:id/role` | p95 latency | ≤ 50ms | Single UPDATE |
| `GET /api/v1/admin/feedback` | p95 latency | ≤ 100ms | Paginated, filtered |
| `PATCH /api/v1/admin/feedback/bulk` | p95 latency | ≤ 200ms | Transaction, max 50 IDs |
| `GET /api/v1/admin/logs` | p95 latency | ≤ 50ms | In-memory ring buffer scan |
| `GET /api/v1/admin/stats/overview` | p95 latency | ≤ 500ms | SQL aggregations |
| Fog overlay update | per frame | ≤ 2ms | Canvas2D draw + GPU upload |

## Enforcement

- **Dev:** Custom timing per system (`performance.now()` wrapper, Dev-Mode only)
- **CI:** Build size check (fail if bundle > budget)
- **Manual:** Profile every sprint with Chrome DevTools
- **Regression:** If system exceeds budget → investigate before adding features

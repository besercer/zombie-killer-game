# Architecture Brief: Zombie-Killer MVP

> Erstellt in Phase 2 (Architecture). Basis für Sprint 1–4 Implementierung.

## Scope

Browser-basierter 2D-Top-Down-Zombie-Survival-Shooter für 1–4 Spieler. Endlos-Wellen mit progressiver Schwierigkeit, datengetriebenes Design, Multiplayer via WebSocket.

## System Diagram (C4 Container Level)

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser (Client)                      │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │                    Vite Bundle                        │   │
│  │                                                       │   │
│  │  ┌─────────────┐    ┌───────────────────────────┐    │   │
│  │  │   HTML/CSS   │    │      PixiJS Canvas         │    │   │
│  │  │   Tailwind   │    │                             │    │   │
│  │  │             │    │  ┌─────────────────────┐   │    │   │
│  │  │  ┌────────┐ │    │  │     Game Engine      │   │    │   │
│  │  │  │Main    │ │    │  │                      │   │    │   │
│  │  │  │Menu    │ │    │  │  ┌────────────────┐  │   │    │   │
│  │  │  ├────────┤ │    │  │  │   Game Loop     │  │   │    │   │
│  │  │  │Pause   │ │    │  │  │  (Fixed 60Hz)   │  │   │    │   │
│  │  │  │Menu    │ │    │  │  └───────┬────────┘  │   │    │   │
│  │  │  ├────────┤ │    │  │          │            │   │    │   │
│  │  │  │HUD     │◄├────┤──│──── ECS World ────────│   │    │   │
│  │  │  │Overlay │ │UIBr│  │  │ Components│Systems │   │    │   │
│  │  │  ├────────┤ │idge│  │  │           │        │   │    │   │
│  │  │  │Game    │ │    │  │  └────────────────────┘  │   │    │   │
│  │  │  │Over    │ │    │  │                      │   │    │   │
│  │  │  └────────┘ │    │  │  ┌──────┐ ┌───────┐  │   │    │   │
│  │  │             │    │  │  │Spatial│ │Object │  │   │    │   │
│  │  │  ┌────────┐ │    │  │  │Hash   │ │Pools  │  │   │    │   │
│  │  │  │ i18n   │ │    │  │  │Grid   │ │       │  │   │    │   │
│  │  │  │(de/en) │ │    │  │  └──────┘ └───────┘  │   │    │   │
│  │  │  └────────┘ │    │  │                      │   │    │   │
│  │  │             │    │  │  ┌──────┐ ┌───────┐  │   │    │   │
│  │  └─────────────┘    │  │  │Event │ │A* Path│  │   │    │   │
│  │                      │  │  │Bus   │ │finding│  │   │    │   │
│  │                      │  │  └──────┘ └───────┘  │   │    │   │
│  │                      │  └─────────────────────┘   │    │   │
│  │                      └───────────────────────────┘    │   │
│  └──────────────────────────────────────────────────────┘   │
│                              │ Socket.io (Sprint 3)          │
└──────────────────────────────┼──────────────────────────────┘
                               │
                    ┌──────────┴──────────┐
                    │  Game Server (Node)  │
                    │  Express + Socket.io │
                    │  Authoritative Logic │
                    │                      │
                    │  ┌────────────────┐  │
                    │  │   SQLite DB    │  │
                    │  │  (Highscores)  │  │
                    │  └────────────────┘  │
                    └─────────────────────┘
                    Docker Container
```

## Key Decisions (ADRs)

| ADR | Decision | Rationale |
|-----|----------|-----------|
| [ADR-0001](adr/ADR-0001-monorepo-structure.md) | Single-Package Monorepo (client/server/shared) | Einfach, shared Types ohne Workspace-Overhead |
| [ADR-0002](adr/ADR-0002-game-loop-fixed-timestep.md) | Fixed Timestep (60Hz) + Interpolation | Determinismus, Frame-Rate-Unabhängigkeit, Multiplayer-Vorbereitung |
| [ADR-0003](adr/ADR-0003-ecs-pattern.md) | Custom Lightweight ECS | Komposition über Vererbung, testbar, flexibel, kein Framework-Lock-in |
| [ADR-0004](adr/ADR-0004-spatial-hash-collision.md) | Spatial Hash Grid + Circle/AABB Collision | O(n) statt O(n²), Layer-basierte Filterung |
| [ADR-0005](adr/ADR-0005-data-driven-config.md) | JSON Config + Zod Validation | Datengetrieben (Projektvorgabe), typsicher, editierbar |
| [ADR-0006](adr/ADR-0006-event-architecture.md) | Typed EventBus + State Machines | Loose Coupling, explizite Transitions, UI-Bridge |
| [ADR-0007](adr/ADR-0007-ui-layer-strategy.md) | HTML/Tailwind Overlay (nicht Canvas-UI) | Accessibility, i18n, native DOM, kein Framework |
| [ADR-0008](adr/ADR-0008-pathfinding.md) | A* auf Tile-Grid mit Budget (10/tick) | Bewährt, debuggbar, skaliert für 100 Zombies |
| [ADR-0009](adr/ADR-0009-object-pooling.md) | Generic Object Pool (Zombie + Projectile) | Kein GC-Druck im Game Loop, Pre-Warming |

## System Update Order (pro Tick)

```
┌─────────────────────────────────────────────────────────┐
│                     Per-Tick Pipeline                     │
│                                                          │
│  1. InputSystem        ─── Read buffered keyboard/mouse  │
│  2. MovementSystem     ─── Apply velocity to position    │
│  3. PathfindingSystem  ─── A* budget (max 10 paths)      │
│  4. ZombieAISystem     ─── Target selection, state        │
│  5. CombatSystem       ─── Fire weapons, grenades         │
│  6. ProjectileSystem   ─── Move projectiles               │
│  7. CollisionSystem    ─── Spatial grid + resolve          │
│  8. HealthSystem       ─── Apply damage, check death      │
│  9. WaveSystem         ─── State machine transitions      │
│ 10. SpawnSystem        ─── Spawn from pool                │
│ 11. BarricadeSystem    ─── Damage/repair logic            │
│                                                          │
│  ─── End of tick: flush destroyed entities ───            │
│                                                          │
│  Render Phase: interpolate(alpha) → PixiJS draw           │
│  UI Phase: UIBridge.update(state) → DOM updates           │
└─────────────────────────────────────────────────────────┘
```

## Component Map

Welche Components hat welcher Entity-Typ:

| Component | Player | Zombie | Projectile | Barricade |
|-----------|--------|--------|------------|-----------|
| Transform | x | x | x | x |
| Velocity | x | x | x | - |
| Health | x | x | - | x |
| Collider | x | x | x | x |
| SpriteComponent | x | x | x | x |
| PlayerInput | x | - | - | - |
| WeaponHolder | x | - | - | - |
| ZombieAI | - | x | - | - |
| ProjectileData | - | - | x | - |
| BarricadeData | - | - | - | x |

## Data Flow

```
JSON Configs ──→ Zod Validation ──→ Typed Config Objects
                                          │
                                          ▼
Map JSON ──→ Parse ──→ NavGrid ──→ Pathfinding
                  └──→ TileMapRenderer ──→ PixiJS
                  └──→ Collision Grid ──→ SpatialHashGrid

Player Input ──→ InputManager ──→ InputSystem ──→ PlayerInput Component
                                                        │
Mouse Position ──→ InputManager ──→ Rotation ──────────┘

EventBus: Systems emit events ──→ Subscribers react
  zombie:killed ──→ WaveSystem (counter--)
                ──→ Currency (loot)
                ──→ Pool (release)
                ──→ UIBridge (update HUD)
```

## Sprint-Architektur-Scope

### Sprint 1 (ZK-1 bis ZK-7): Singleplayer Prototyp
- Client-only Game Loop + ECS + alle Systems
- PixiJS Rendering + HTML UI
- Collision + Pathfinding + Object Pools
- JSON Configs + i18n
- Server: nur Boilerplate (Express + Socket.io Skeleton)

### Sprint 2 (ZK-8): Economy & Shop
- Shop-UI (HTML Overlay)
- Currency-System (Component + Events)
- Weapon Purchase + Upgrades
- Prep-Phase Integration

### Sprint 3 (ZK-9): Multiplayer
- Authoritative Server (Game Loop auf Server)
- Client: Prediction + Interpolation
- Socket.io: Input → Server, State → Client
- Lobby-System
- Server-side Validation

### Sprint 4 (ZK-10, ZK-11): Polish & Persistence
- Audio System
- Visual Effects (Particles, Screen Shake)
- SQLite Highscores
- Docker Deployment

## Security

- Sprint 1 (Singleplayer): Minimale Angriffsfläche (kein Server-Gameplay)
- Sprint 3 (Multiplayer):
  - Autoritativer Server: Client sendet nur Inputs, kein Trust
  - Input Validation: Rate Limiting, Plausibilitäts-Checks
  - Anti-Cheat Basics: Server-side HP/Damage/Position Authority
  - WebSocket: Origin-Check, keine sensiblen Daten in Events

## SLOs

| SLI | Target | Measurement |
|-----|--------|-------------|
| Frame Rate | 60fps (p95 > 55fps) | Chrome DevTools Performance |
| Tick Duration | < 11ms (p95) | Custom timing, Dev HUD |
| Input Latency | < 16ms (1 frame) | Input-to-visual-change measurement |
| Entity Capacity | 300+ concurrent | Stress test: 150 zombies + 200 projectiles |
| Memory (steady) | < 100MB heap | Chrome DevTools Memory |
| GC Pauses | < 5ms (p99) | Chrome DevTools Performance |
| Asset Load | < 2s (local) | Performance timing API |
| Client Bundle | < 300KB gzipped | CI build size check |

## Migration Plan

Kein Migration-Plan nötig — Greenfield-Projekt.

Bei **Sprint 3 (Multiplayer)** wird die größte Architektur-Änderung passieren:
- Game Loop wird auf Server dupliziert
- Client wird zu "dumb terminal" (Input senden, State empfangen)
- Client-side Prediction als Optimierung
- Shared Code in `src/shared/` wird kritisch (Types, Config, Constants müssen synchron bleiben)

Dafür ist die Monorepo-Struktur (ADR-0001) und das ECS-Pattern (ADR-0003) vorbereitet: Systems können sowohl client- als auch serverseitig laufen.

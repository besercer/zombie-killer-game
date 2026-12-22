# ADR-0001: Monorepo Structure & Build Pipeline

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer besteht aus zwei Prozessen:
1. **Client** — PixiJS-basiertes Browser-Spiel (Vite + TypeScript)
2. **Server** — Autoritativer Game-Server (Node.js + Express + Socket.io)

Beide teilen sich Typen, Konstanten und Config-Dateien. Wir brauchen eine Ordnerstruktur die Sharing ermöglicht, ohne den Build zu verkomplizieren.

## Decision

**Single-Package Monorepo** mit `src/client/`, `src/server/`, `src/shared/` — kein Workspace/Lerna.

### Ordnerstruktur

```
zombie-killer/
├── src/
│   ├── client/                 # Browser-Client (Vite entry)
│   │   ├── main.ts             # Vite entry point
│   │   ├── game/               # Game engine core
│   │   │   ├── Game.ts         # Main game orchestrator
│   │   │   ├── ecs/            # Entity-Component-System
│   │   │   │   ├── World.ts    # ECS container
│   │   │   │   ├── Entity.ts   # Entity type + factory
│   │   │   │   ├── Component.ts # Component base types
│   │   │   │   └── System.ts   # System base class
│   │   │   ├── components/     # Concrete components
│   │   │   │   ├── Transform.ts
│   │   │   │   ├── Velocity.ts
│   │   │   │   ├── Health.ts
│   │   │   │   ├── Collider.ts
│   │   │   │   ├── SpriteComponent.ts
│   │   │   │   ├── WeaponHolder.ts
│   │   │   │   ├── ZombieAI.ts
│   │   │   │   ├── Projectile.ts
│   │   │   │   ├── Barricade.ts
│   │   │   │   └── PlayerInput.ts
│   │   │   ├── systems/        # Game systems (update order matters)
│   │   │   │   ├── InputSystem.ts
│   │   │   │   ├── MovementSystem.ts
│   │   │   │   ├── PathfindingSystem.ts
│   │   │   │   ├── ZombieAISystem.ts
│   │   │   │   ├── CombatSystem.ts
│   │   │   │   ├── ProjectileSystem.ts
│   │   │   │   ├── CollisionSystem.ts
│   │   │   │   ├── HealthSystem.ts
│   │   │   │   ├── WaveSystem.ts
│   │   │   │   ├── SpawnSystem.ts
│   │   │   │   ├── BarricadeSystem.ts
│   │   │   │   └── RenderSystem.ts
│   │   │   ├── entities/       # Entity factory functions
│   │   │   │   ├── create-player.ts
│   │   │   │   ├── create-zombie.ts
│   │   │   │   ├── create-projectile.ts
│   │   │   │   └── create-barricade.ts
│   │   │   ├── loop/           # Game loop (fixed timestep)
│   │   │   │   └── GameLoop.ts
│   │   │   ├── spatial/        # Spatial hash grid
│   │   │   │   └── SpatialHashGrid.ts
│   │   │   ├── pathfinding/    # A* pathfinding
│   │   │   │   ├── AStar.ts
│   │   │   │   └── NavGrid.ts
│   │   │   ├── pool/           # Object pooling
│   │   │   │   └── ObjectPool.ts
│   │   │   ├── state/          # State machines
│   │   │   │   ├── GameStateMachine.ts
│   │   │   │   └── WaveStateMachine.ts
│   │   │   └── events/         # Game event bus
│   │   │       └── EventBus.ts
│   │   ├── renderer/           # PixiJS rendering layer
│   │   │   ├── Renderer.ts     # PixiJS setup + render orchestration
│   │   │   ├── Camera.ts       # Camera follow + lerp
│   │   │   ├── SpriteManager.ts
│   │   │   └── TileMapRenderer.ts
│   │   ├── input/              # Input handling
│   │   │   └── InputManager.ts
│   │   ├── assets/             # Asset loading
│   │   │   └── AssetLoader.ts
│   │   ├── ui/                 # HTML overlay UI (Tailwind)
│   │   │   ├── hud/
│   │   │   │   ├── hud.ts
│   │   │   │   ├── hp-bar.ts
│   │   │   │   ├── ammo-display.ts
│   │   │   │   ├── wave-info.ts
│   │   │   │   └── currency-display.ts
│   │   │   ├── menus/
│   │   │   │   ├── main-menu.ts
│   │   │   │   ├── pause-menu.ts
│   │   │   │   └── game-over.ts
│   │   │   └── banners/
│   │   │       └── wave-banner.ts
│   │   └── i18n/               # Internationalization
│   │       ├── i18n.ts         # Translation function
│   │       ├── de.json
│   │       └── en.json
│   ├── server/                 # Game server (Node.js)
│   │   ├── index.ts            # Server entry point
│   │   ├── socket/             # Socket.io event handlers
│   │   │   └── handlers.ts
│   │   └── db/                 # SQLite database
│   │       ├── schema.ts
│   │       └── queries.ts
│   └── shared/                 # Shared between client & server
│       ├── types/              # TypeScript type definitions
│       │   ├── entity.ts
│       │   ├── weapon.ts
│       │   ├── zombie.ts
│       │   ├── wave.ts
│       │   ├── map.ts
│       │   ├── game-state.ts
│       │   └── events.ts
│       ├── config/             # Game config (JSON + schemas)
│       │   ├── weapons.json
│       │   ├── zombies.json
│       │   ├── waves.json
│       │   ├── game.json
│       │   └── schemas.ts      # Zod validation schemas
│       └── constants.ts        # Shared constants
├── public/                     # Static assets (served by Vite)
│   ├── sprites/                # Sprite sheets / images
│   └── maps/                   # Map JSON files
├── tests/                      # Test utilities & fixtures
│   └── fixtures/
├── docs/                       # Documentation
│   ├── adr/                    # Architecture Decision Records
│   ├── contracts/              # API specs (Sprint 3+)
│   ├── security/               # Threat models
│   └── runbooks/               # Deployment guides
├── features/                   # Feature specs
├── index.html                  # Vite HTML entry
├── vite.config.ts              # Vite config (client)
├── tsconfig.json               # TypeScript config (shared)
├── tsconfig.server.json        # TypeScript config (server-specific)
├── tailwind.config.ts          # Tailwind CSS config
├── postcss.config.js           # PostCSS config
├── eslint.config.js            # ESLint flat config
├── .prettierrc                 # Prettier config
├── vitest.config.ts            # Test config
├── package.json
└── README.md
```

### Build Pipeline

| Script | Tool | What |
|--------|------|------|
| `dev` | Vite | Client dev server (HMR) |
| `dev:server` | tsx | Server dev (watch mode) |
| `build` | Vite | Client production build → `dist/client/` |
| `build:server` | esbuild | Server bundle → `dist/server/` |
| `build:all` | npm-run-all | Client + Server build |
| `preview` | Vite | Preview production client |
| `test` | Vitest | Run unit/integration tests |
| `lint` | ESLint | Lint check |
| `typecheck` | tsc --noEmit | Type check |

### Path Alias

```json
// tsconfig.json
{
  "compilerOptions": {
    "paths": {
      "@shared/*": ["./src/shared/*"],
      "@client/*": ["./src/client/*"],
      "@server/*": ["./src/server/*"]
    }
  }
}
```

Vite resolves `@shared/` and `@client/` via `vite.config.ts` alias.
esbuild resolves `@shared/` and `@server/` via alias plugin.

## Alternatives Considered

- **npm Workspaces (packages/client + packages/server + packages/shared):**
  More overhead, overkill for 2 processes. Adds complexity with hoisting, cross-package linking. Better for 5+ packages.

- **Turborepo/Nx:**
  Massive overhead for a 2-person game project. Designed for large teams with many packages.

- **Single flat `src/` without separation:**
  No clear boundary between client/server code. Server code could accidentally end up in client bundle.

## Consequences

- `src/shared/` can be imported by both client and server — must contain only types, configs, constants (no Node.js or browser APIs)
- Server needs separate `tsconfig.server.json` for Node.js-specific settings
- CI must run `build:all` (not just `build`)
- esbuild bundles server with `--packages=external` (node_modules not bundled)
- Path aliases (`@shared/`) must be configured in both Vite and esbuild

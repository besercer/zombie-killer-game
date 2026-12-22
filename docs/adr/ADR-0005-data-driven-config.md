# ADR-0005: Data-Driven Configuration System

**Status:** Accepted
**Date:** 2026-02-26

## Context

Die Projektregeln definieren "Datengetriebenes Design (keine hardcodierten Werte)". Alle Gameplay-Werte (Waffen, Zombies, Wellen, Player-Stats) müssen aus Config-Dateien kommen. Gleichzeitig müssen die Configs typsicher sein und Fehler früh erkennen.

## Decision

**JSON Config Files + Zod Runtime Validation + TypeScript Types.**

### Config-Architektur

```
src/shared/config/
├── schemas.ts          # Zod schemas (Single Source of Truth)
├── weapons.json        # Waffen-Daten
├── zombies.json        # Zombie-Typen
├── waves.json          # Wave-Scaling
├── game.json           # Allgemeine Game-Settings
└── index.ts            # Typed config loader + export
```

### Ablauf

```
1. JSON Files          → Rohdaten (editierbar)
2. Zod Schemas         → Runtime-Validierung beim Laden
3. TypeScript Types    → Abgeleitet aus Zod (z.infer<typeof schema>)
4. Config Objects      → Typsichere, validierte Objekte im Code
```

```typescript
// schemas.ts — Single Source of Truth
import { z } from 'zod';

export const WeaponConfigSchema = z.object({
  damage: z.number().positive(),
  fireRate: z.number().positive(),
  magazineSize: z.number().int().positive(),
  reloadTime: z.number().positive(),
  projectileSpeed: z.number().positive(),
  spread: z.number().min(0),
  range: z.number().positive(),
  automatic: z.boolean(),
  pellets: z.number().int().positive().optional(),  // nur Shotgun
});

export const WeaponsConfigSchema = z.record(z.string(), WeaponConfigSchema);

export type WeaponConfig = z.infer<typeof WeaponConfigSchema>;
export type WeaponsConfig = z.infer<typeof WeaponsConfigSchema>;
```

```typescript
// index.ts — Config loader
import weaponsJson from './weapons.json';
import { WeaponsConfigSchema } from './schemas';

// Validierung beim Import (Build-Time / App-Start)
export const weaponsConfig = WeaponsConfigSchema.parse(weaponsJson);
```

### Config Files

**weapons.json:**
```json
{
  "pistol": { "damage": 25, "fireRate": 3, "magazineSize": 12, "reloadTime": 1.5, "projectileSpeed": 600, "spread": 0, "range": 500, "automatic": false },
  "shotgun": { "damage": 15, "fireRate": 1.2, "magazineSize": 6, "reloadTime": 2.5, "projectileSpeed": 500, "spread": 15, "pellets": 5, "range": 300, "automatic": false },
  "mg": { "damage": 12, "fireRate": 10, "magazineSize": 40, "reloadTime": 3.0, "projectileSpeed": 550, "spread": 3, "range": 400, "automatic": true },
  "sniper": { "damage": 150, "fireRate": 0.5, "magazineSize": 5, "reloadTime": 3.5, "projectileSpeed": 900, "spread": 0, "range": 800, "automatic": false }
}
```

**zombies.json:**
```json
{
  "standard": { "hp": 100, "speed": 80, "damage": 10, "attackCooldown": 1.0, "size": 16, "lootValue": 10 },
  "fast": { "hp": 50, "speed": 180, "damage": 8, "attackCooldown": 0.8, "size": 14, "lootValue": 15 },
  "tank": { "hp": 500, "speed": 40, "damage": 25, "attackCooldown": 1.5, "size": 24, "lootValue": 50 },
  "exploding": { "hp": 60, "speed": 100, "damage": 8, "attackCooldown": 1.0, "size": 16, "lootValue": 20, "explosionRadius": 96, "explosionDamage": 80 }
}
```

**waves.json:**
```json
{
  "baseZombieCount": 10,
  "zombieCountGrowth": 1.15,
  "baseHpMultiplier": 1.0,
  "hpGrowthPerWave": 0.08,
  "spawnIntervalBase": 2.0,
  "spawnIntervalDecay": 0.92,
  "spawnIntervalMin": 0.3,
  "soloScaleFactor": 0.7,
  "prepDuration": 15,
  "startPrepDuration": 3,
  "completeDelay": 2,
  "typeUnlocks": { "fast": 3, "tank": 5, "exploding": 7 },
  "typeWeights": { "standard": 60, "fast": 20, "tank": 10, "exploding": 10 },
  "maxConcurrentZombies": 150
}
```

**game.json:**
```json
{
  "player": {
    "speed": 200,
    "maxHp": 100,
    "iFrameDuration": 500,
    "damageFlashDuration": 200,
    "size": 16
  },
  "camera": {
    "lerpFactor": 0.1
  },
  "barricade": {
    "maxHp": 200,
    "repairRate": 20,
    "interactionRange": 64
  },
  "grenade": {
    "maxDamage": 200,
    "radius": 128,
    "fuseTime": 0.5,
    "throwSpeed": 400,
    "throwRange": 300,
    "cooldown": 5.0,
    "startCount": 2
  },
  "map": {
    "tileSize": 32,
    "spawnSafeDistance": 200
  },
  "pathfinding": {
    "budgetPerTick": 10,
    "recalcInterval": 500
  }
}
```

### Zugriff im Code

```typescript
import { weaponsConfig, gameConfig } from '@shared/config';

// Typsicher — TypeScript kennt alle Felder
const pistol = weaponsConfig.pistol;
const damage = pistol.damage;  // number
```

### Dev-Mode Hot-Reload (optional, Sprint 2+)

In Development: Config-Dateien via Vite HMR nachladen. Gameplay-Werte tunen ohne App-Neustart.

## Alternatives Considered

- **TypeScript-Objekte direkt (kein JSON):**
  Typsicher, aber nicht von Nicht-Programmierern editierbar. JSON ist universell, kann auch von Tools generiert werden.

- **YAML/TOML:**
  Lesbarer als JSON, aber zusätzlicher Parser nötig. JSON ist nativ in JavaScript und hat Vite-Support (`import from './file.json'`).

- **Hardcoded Constants:**
  Schneller Zugriff, aber jede Änderung braucht Code-Edit + Rebuild. Verletzt die Projektvorgabe.

- **Database-backed Config:**
  Overkill für Singleplayer. Sinnvoll erst für Multiplayer-Server (Sprint 3) wenn Admins Werte zur Laufzeit ändern wollen.

## Consequences

- Alle Gameplay-Werte in 4 JSON-Dateien (weapons, zombies, waves, game)
- Zod validiert bei App-Start — fehlerhafte Configs crashen sofort mit klarer Meldung
- Types werden aus Zod Schemas abgeleitet — kein Sync-Problem zwischen Schema und Types
- JSON-Dateien in `src/shared/config/` — von Client und Server importierbar
- Balancing-Änderungen = JSON editieren, kein Code-Change nötig
- Zod ist einzige Runtime-Dependency für Validation (klein, tree-shakeable)

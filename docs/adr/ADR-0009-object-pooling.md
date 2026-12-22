# ADR-0009: Object Pooling Strategy

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer erzeugt und zerstört hochfrequent Entities:
- **Zombies:** 100+ aktiv, ständig spawning/dying (10–30 pro Welle, kürzere Wellen-Intervalle)
- **Projectiles:** 200+ pro Minute (MG feuert 10/s), jedes despawnt nach Treffer/Reichweite

Ohne Pooling: `new Object()` + GC für jedes Entity → GC-Pauses bei 60fps = sichtbares Stottern.

## Decision

**Generic Object Pool** für Zombies und Projectiles.

### Pool Interface

```typescript
class ObjectPool<T> {
  private pool: T[] = [];
  private factory: () => T;
  private reset: (obj: T) => void;
  private activeCount = 0;

  constructor(config: {
    factory: () => T;       // Erzeugt neues Objekt
    reset: (obj: T) => void; // Setzt Objekt auf Initialzustand
    initialSize: number;     // Vorab-Allokation
    maxSize: number;         // Hard-Cap
  });

  acquire(): T | null;       // Objekt aus Pool holen (null wenn max erreicht)
  release(obj: T): void;     // Objekt zurück in Pool
  size: number;              // Verfügbare Objekte
  active: number;            // Aktuell ausgeliehene Objekte
  prewarm(count: number): void; // Vorab-Allokation
}
```

### Integration mit ECS

Object Pools verwalten nicht die Entity-IDs (das macht World), sondern die **Component-Bundles**.

```typescript
// Zombie Pool: Pre-allocated component sets
class ZombiePool {
  private pool: ObjectPool<ZombieComponents>;

  spawn(world: World, type: ZombieType, x: number, y: number): EntityId {
    const components = this.pool.acquire();
    if (!components) {
      console.warn('Zombie pool exhausted');
      return -1;
    }

    const entityId = world.createEntity();

    // Components aus Pool nehmen + mit Typ-Daten initialisieren
    const config = zombieConfigs[type];
    components.transform.x = x;
    components.transform.y = y;
    components.health.current = config.hp;
    components.health.max = config.hp;
    components.velocity.speed = config.speed;
    // ... etc

    world.addComponent(entityId, transforms, components.transform);
    world.addComponent(entityId, velocities, components.velocity);
    // ... etc

    return entityId;
  }

  despawn(world: World, entityId: EntityId): void {
    // Components aus World extrahieren, resetten, zurück in Pool
    const components = this.extractComponents(world, entityId);
    this.pool.release(components);
    world.destroyEntity(entityId);
  }
}
```

### Pool Sizes

| Pool | Initial | Max | Rationale |
|------|---------|-----|-----------|
| Zombie | 150 | 300 | Max concurrent (Config) = 150, Headroom für Burst |
| Projectile | 200 | 500 | MG: 10/s × 3 Spieler = 30/s, ~6s Flugzeit |

### Prewarm

Pools werden beim Spielstart vorallokiert (`prewarm`). Keine Allokation im Game Loop.

```typescript
// Beim Spielstart
zombiePool.prewarm(150);
projectilePool.prewarm(200);
```

### Pool Exhaustion

Wenn ein Pool erschöpft ist (max erreicht):
1. **Warning** in Konsole (Dev-Mode)
2. **Soft Fail:** Spawn wird verzögert (Queue, nächster Tick versuchen)
3. **Kein Crash** — Spiel läuft weiter, nur Spawn-Rate gedrosselt

### Was wird NICHT gepoolt

- **Player:** 1–4 Entities, Lifecycle = Spiellänge → kein Pool nötig
- **Barricades:** < 20 Entities, Lifecycle = Spiellänge → kein Pool nötig
- **UI-Elemente:** HTML DOM, nicht im Game Loop erzeugt → kein Pool nötig

## Alternatives Considered

- **No Pooling (GC-basiert):**
  Einfacher Code, aber GC-Pauses bei 60fps. Modern V8 GC ist gut, aber bei 200+ Objekten pro Sekunde merkbar. Risiko ist nicht akzeptabel für ein Action-Game.

- **Entity Pool in World (ECS-Level Pooling):**
  Entity-IDs recyclen statt Component-Objekte. Generational Index (ADR-0003) macht das schon für IDs. Component-Pooling ist der eigentliche Performance-Gewinn (keine Object-Allokation).

- **TypedArray-basiert (SoA):**
  Components als Float32Arrays, Index = Entity-ID. Keine GC-Allocations überhaupt. Aber: nur Numbers (keine Strings, keine Objekte in Components), deutlich komplexerer Code. Nur nötig bei 10.000+ Entities (bitECS-Ansatz).

## Consequences

- Zombies und Projectiles werden recycled — kein `new` im Game Loop
- Factory Functions (`spawn`/`despawn`) kapseln Pool-Logik
- Pool-Sizes über Config steuerbar (game.json)
- Pre-warming beim Spielstart → gleichmäßige Memory-Allokation
- GC-Pauses minimiert: keine Object-Allocations im Hot Path
- Pool-Exhaustion degraded gracefully (kein Crash)
- Monitoring: `pool.active` und `pool.size` können ins Dev-HUD

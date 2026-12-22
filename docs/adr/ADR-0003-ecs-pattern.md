# ADR-0003: Entity-Component-System (ECS) Pattern

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer hat verschiedene Entity-Typen (Player, Zombie, Projectile, Barricade) mit überlappenden Fähigkeiten (Position, Bewegung, HP, Rendering). Ein flexibles System wird gebraucht das:
- Neue Entity-Typen ohne Vererbungs-Hierarchie erlaubt
- Performant 500+ Entities verwaltet (100 Zombies + 200 Projektile + Barrikaden + Spieler)
- Systeme unabhängig voneinander arbeiten lässt
- Komposition über Vererbung bevorzugt

## Decision

**Custom Lightweight ECS** — kein externes ECS-Framework.

### Core Concepts

```
Entity  = number (uint32 ID)
Component = Plain Object (TypeScript interface) stored in Map<EntityId, T>
System  = Class with update(dt) that queries entities by component combination
World   = Container: entity registry + component stores + system execution order
```

### Entity

```typescript
type EntityId = number;

// World manages entity lifecycle
world.createEntity(): EntityId;
world.destroyEntity(id: EntityId): void;  // deferred to end of tick
world.isAlive(id: EntityId): boolean;
```

Entity IDs werden recycled (Generational Index: ID = index + generation). Verhindert Dangling References nach Entity-Destroy.

### Components

```typescript
// Components sind plain data — keine Methoden, keine Logik
interface Transform {
  x: number;
  y: number;
  rotation: number;
  prevX: number;      // für Render-Interpolation
  prevY: number;
  prevRotation: number;
}

interface Velocity {
  vx: number;
  vy: number;
  speed: number;       // max speed (aus Config)
}

interface Health {
  current: number;
  max: number;
  invulnerableUntil: number;  // timestamp (ms) für i-Frames
}

interface Collider {
  type: 'circle' | 'aabb';
  radius?: number;     // für circle
  width?: number;      // für aabb
  height?: number;
  layer: CollisionLayer;
  mask: CollisionLayer;
}

// Weitere: SpriteComponent, WeaponHolder, ZombieAI,
// ProjectileData, BarricadeData, PlayerInput, etc.
```

### Component Storage

```typescript
class ComponentStore<T> {
  private data: Map<EntityId, T> = new Map();

  set(entity: EntityId, component: T): void;
  get(entity: EntityId): T | undefined;
  has(entity: EntityId): boolean;
  delete(entity: EntityId): void;
  entries(): IterableIterator<[EntityId, T]>;
  size: number;
}
```

`Map<EntityId, T>` statt Array: Sparse entities (nicht alle IDs belegt), einfach zu löschen. Bei 500 Entities ist Map performant genug. Array-of-Structs (SoA) wäre für 10.000+ relevant.

### Systems

```typescript
abstract class System {
  abstract update(world: World, dt: number): void;
  priority: number;  // Execution order (lower = earlier)
}

// Beispiel: MovementSystem
class MovementSystem extends System {
  priority = 20;

  update(world: World, dt: number): void {
    // Query: alle Entities mit Transform + Velocity
    for (const [id, transform, velocity] of world.query(Transform, Velocity)) {
      transform.prevX = transform.x;
      transform.prevY = transform.y;
      transform.x += velocity.vx * dt;
      transform.y += velocity.vy * dt;
    }
  }
}
```

### World

```typescript
class World {
  // Entity management
  createEntity(): EntityId;
  destroyEntity(id: EntityId): void;
  flushDestroyed(): void;  // called at end of tick

  // Component management
  addComponent<T>(entity: EntityId, store: ComponentStore<T>, data: T): void;
  removeComponent<T>(entity: EntityId, store: ComponentStore<T>): void;
  getComponent<T>(entity: EntityId, store: ComponentStore<T>): T | undefined;

  // Querying
  query<A>(a: ComponentStore<A>): Iterable<[EntityId, A]>;
  query<A, B>(a: ComponentStore<A>, b: ComponentStore<B>): Iterable<[EntityId, A, B]>;
  // ... overloads for 3, 4 components

  // System execution
  addSystem(system: System): void;
  update(dt: number): void;  // runs all systems in priority order
}
```

### Entity Factories

```typescript
// Entities werden über Factory Functions erstellt, nicht Klassen
function createPlayer(world: World, x: number, y: number): EntityId {
  const id = world.createEntity();
  world.addComponent(id, transforms, { x, y, rotation: 0, prevX: x, prevY: y, prevRotation: 0 });
  world.addComponent(id, velocities, { vx: 0, vy: 0, speed: 200 });
  world.addComponent(id, healths, { current: 100, max: 100, invulnerableUntil: 0 });
  world.addComponent(id, colliders, { type: 'circle', radius: 16, layer: PLAYER, mask: WALL | ZOMBIE });
  world.addComponent(id, playerInputs, { /* ... */ });
  world.addComponent(id, weaponHolders, { /* ... */ });
  return id;
}
```

### Collision Layers (Bitmask)

```typescript
const enum CollisionLayer {
  NONE       = 0,
  PLAYER     = 1 << 0,   // 1
  ZOMBIE     = 1 << 1,   // 2
  PROJECTILE = 1 << 2,   // 4
  WALL       = 1 << 3,   // 8
  BARRICADE  = 1 << 4,   // 16
}
```

## Alternatives Considered

- **bitECS:**
  Typed Arrays, SoA layout, extrem performant (100k+ Entities). Aber: API ist low-level, Components können nur Numbers sein (keine Strings/Objects), Overkill für 500 Entities.

- **miniplex:**
  Ergonomisches API, reactive Queries. Aber: externe Dependency, eigene Query-Semantik zu lernen, weniger Kontrolle über Iteration.

- **Class-based Inheritance (Player extends Entity):**
  Schnell für Prototypen, aber fragile Hierarchie. "Player hat Waffe" + "Barricade hat HP" → wo kommt HP hin? Diamond-Problem. ECS vermeidet das komplett.

- **Pure Functions ohne ECS:**
  Arrays von Objekten, `forEach` loops. Funktioniert, aber kein formales Query-System, kein Lifecycle-Management. Wird bei 10+ Systemen unübersichtlich.

## Consequences

- Klare Trennung: Daten (Components) vs. Logik (Systems) vs. Identität (Entity ID)
- Neue Entity-Typen = neue Kombination bestehender Components (kein neuer Code nötig)
- Systems sind unabhängig testbar (World mocken, Components setzen, System updaten, Assert)
- Deferred Destruction verhindert Iteration-Bugs (Entity wird erst am Tick-Ende entfernt)
- Generational Index verhindert Use-After-Destroy Bugs
- `Map<EntityId, T>` ist ausreichend performant für MVP (500 Entities). Optimierung auf SoA nur wenn Profiling es zeigt.
- Query-Overloads für Multi-Component-Queries sind typsicher aber etwas Boilerplate

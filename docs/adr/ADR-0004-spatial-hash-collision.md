# ADR-0004: Spatial Hash Grid & Collision System

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer muss Kollisionen zwischen 100+ Zombies, 200 Projektilen, Spielern, Wänden und Barrikaden berechnen. Naiver O(n²) Ansatz ist bei 300+ Entities zu langsam (300² = 90.000 Checks pro Tick). Wir brauchen:
1. **Broad Phase:** Schnell ermitteln welche Entity-Paare überhaupt kollidieren könnten
2. **Narrow Phase:** Exakte Kollisionsprüfung für Kandidaten-Paare
3. **Resolution:** Kollisionen auflösen (Separation, Sliding, Damage)

## Decision

**Spatial Hash Grid** (Broad Phase) + **Circle-AABB Hybrid** (Narrow Phase).

### Spatial Hash Grid

```
┌────┬────┬────┬────┬────┐
│ 0,0│ 1,0│ 2,0│ 3,0│ 4,0│   Cell Size: 64px
├────┼────┼────┼────┼────┤   (2× größter Entity-Radius)
│ 0,1│ 1,1│ 2,1│ 3,1│ 4,1│
├────┼────┼────┼────┼────┤   Entity bei (100, 200)
│ 0,2│ 1,2│●2,2│ 3,2│ 4,2│   → Cell (1, 3)
├────┼────┼────┼────┼────┤
│ 0,3│ 1,3│ 2,3│ 3,3│ 4,3│   queryArea(80, 180, 40, 40)
├────┼────┼────┼────┼────┤   → Cells (1,2)(2,2)(1,3)(2,3)
│ 0,4│ 1,4│ 2,4│ 3,4│ 4,4│
└────┴────┴────┴────┴────┘
```

```typescript
class SpatialHashGrid {
  private cellSize: number;          // 64px default
  private cells: Map<number, Set<EntityId>>;  // hash → entity set

  insert(id: EntityId, x: number, y: number, radius: number): void;
  remove(id: EntityId): void;
  move(id: EntityId, x: number, y: number, radius: number): void;
  queryArea(x: number, y: number, w: number, h: number): EntityId[];
  queryRadius(cx: number, cy: number, radius: number): EntityId[];
  clear(): void;
}
```

**Cell Hash:** `cellX + cellY * MAX_COLS` (integer hash, keine String-Keys).

**Sparse Grid:** Nur Zellen mit Entities werden alloziert (`Map` statt 2D-Array). Spart Speicher bei großen Maps.

### Narrow Phase

| Entity A | Entity B | Test |
|----------|----------|------|
| Circle | Circle | Distanz < r1 + r2 |
| Circle | AABB (Tile) | Nearest-Point-on-AABB zu Circle-Center |
| AABB | AABB | Overlap auf beiden Achsen |

- **Player, Zombie, Projectile:** Circle Collider (natürlicher für runde Sprites)
- **Wall-Tiles, Barricades:** AABB Collider (Tiles sind rechteckig)

### Collision Matrix (Layer-based)

| | Player | Zombie | Projectile | Wall | Barricade |
|--|--------|--------|------------|------|-----------|
| **Player** | - | Damage | - | Block | Block |
| **Zombie** | Damage | Separate | - | Block | Attack |
| **Projectile** | - | Hit | - | Destroy | Stop |
| **Wall** | Block | Block | Destroy | - | - |
| **Barricade** | Block | Attack | Stop | - | - |

Implementiert über Bitmask (siehe ADR-0003 CollisionLayer):
```typescript
// Prüfen ob zwei Entities kollidieren dürfen:
function shouldCollide(a: Collider, b: Collider): boolean {
  return (a.layer & b.mask) !== 0 && (b.layer & a.mask) !== 0;
}
```

### Collision Resolution Order

Pro Tick in dieser Reihenfolge:
1. **Entity → Wall/Barricade** (statisch): Position korrigieren, Sliding
2. **Zombie → Zombie** (dynamisch): Separation Push (verhindern von Overlapping)
3. **Projectile → Zombie** (Trigger): Damage Event, Projectile despawn
4. **Zombie → Player** (Trigger): Damage Event (mit i-Frames Check)
5. **Zombie → Barricade** (Trigger): Attack Event

### Axis-Separated Resolution (Wall Sliding)

```
Bewegung: (dx, dy)
1. Bewege nur X: prüfe Collision → wenn ja: X zurücksetzen
2. Bewege nur Y: prüfe Collision → wenn ja: Y zurücksetzen
→ Ergebnis: Sliding entlang der Wand
```

### Anti-Tunneling

Maximale Bewegung pro Tick: `speed * dt` darf nicht größer sein als halbe Collider-Größe.
Bei `speed=600 px/s` und `dt=16.67ms`: Bewegung = 10px pro Tick (OK für radius=16).
Für sehr schnelle Projektile (600px/s → 10px/tick, 32px collider): kein Problem.
Falls nötig: Raycast von alter zu neuer Position (Continuous Collision Detection).

## Alternatives Considered

- **Quad-Tree:**
  Dynamische Subdivision, gut für ungleichmäßige Verteilung. Aber: höherer Overhead für Insert/Remove (Tree-Rebalancing), komplexer zu implementieren. Spatial Hash ist bei gleichmäßiger Verteilung (Zombies auf Map) effizienter.

- **Brute-Force O(n²):**
  Funktioniert bis ~50 Entities. Bei 300+ wird es zum Bottleneck (~90.000 Checks × 60fps = 5.4M Checks/s).

- **Box2D/Rapier (Physics Engine):**
  Full-featured, aber massiver Overhead für ein 2D Top-Down Game ohne echte Physik (keine Gravitation, keine Joints). Wir brauchen nur Overlap-Detection + Simple Separation.

## Consequences

- O(n) Collision Checks statt O(n²) (nur Entities in gleichen/benachbarten Zellen werden geprüft)
- Cell Size muss zum größten Entity passen (64px = 2× Tank-Zombie Radius 24px + Sicherheitsmarge)
- Grid muss jeden Tick aktualisiert werden (move-Operationen für alle bewegten Entities)
- Entities auf Grid-Grenzen werden in mehreren Zellen registriert (Multi-Cell Insert)
- Collision Layer Bitmask verhindert unnötige Checks (Player-Player, Wall-Wall, etc.)
- Performance Budget: < 2ms pro Tick für 200 Entities + Map (laut NFR in STORY-6.2)

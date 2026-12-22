# ADR-0008: Pathfinding — A* with Budget System

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombies müssen Hindernisse auf der Tile-Map umgehen (STORY-4.2). Anforderungen:
- 100+ Zombies brauchen Pfade zum nächsten Spieler
- Pfade müssen um Wände und durch Durchgänge führen
- Budget: max 10 Pfad-Berechnungen pro Tick (60 Ticks/s)
- Pfad-Recalc alle 500ms pro Zombie (gestaffelt, nicht alle gleichzeitig)
- A* auf 60×40 Grid: < 0.5ms pro Pfad

## Decision

**A* auf Tile-Grid** mit Budget-System und gestaffeltem Recalc.

### Navigation Grid

```
Tile Map (60×40 Tiles, 32px)
  → Navigation Grid (60×40 Nodes)
    → Walkable: floor, zerstörte Barrikade
    → Blocked: wall, intakte Barrikade
    → Dynamic: Barrikade Status ändert sich
```

```typescript
class NavGrid {
  private walkable: boolean[];    // Flat array: index = y * width + x
  private width: number;
  private height: number;

  isWalkable(x: number, y: number): boolean;
  setWalkable(x: number, y: number, value: boolean): void;  // bei Barrikade-Destroy
  getNeighbors(x: number, y: number): { x: number; y: number; cost: number }[];
}
```

**8-Directional Movement:** Nachbarn = 4 Kardinal (cost 1.0) + 4 Diagonal (cost 1.414).
Diagonal nur wenn beide angrenzenden Kardinal-Felder frei (verhindert Corner-Cutting).

### A* Implementation

```typescript
interface PathResult {
  path: { x: number; y: number }[];  // Tile-Koordinaten
  found: boolean;
  cost: number;
}

function findPath(
  grid: NavGrid,
  startX: number, startY: number,
  goalX: number, goalY: number,
  maxNodes?: number   // Optional: frühes Abbrechen bei Budget-Überschreitung
): PathResult;
```

**Heuristik:** Octile Distance (korrekt für 8-Richtungen):
```
dx = abs(goalX - x)
dy = abs(goalY - y)
h = max(dx, dy) + (√2 - 1) * min(dx, dy)
```

**Open Set:** Binary Heap (Priority Queue) für O(log n) Insert/Extract.

### Budget System

```typescript
class PathfindingSystem extends System {
  private budgetPerTick = 10;       // max Pfade pro Tick
  private recalcInterval = 500;     // ms pro Zombie
  private pathQueue: EntityId[] = []; // Priorisierte Queue

  update(world: World, dt: number): void {
    let computed = 0;

    // Queue füllen: Zombies deren Pfad abgelaufen ist
    this.updateQueue(world);

    // Queue priorisieren: näher am Spieler = höhere Priorität
    this.prioritizeQueue(world);

    // Budget: max 10 Pfade pro Tick
    while (computed < this.budgetPerTick && this.pathQueue.length > 0) {
      const zombieId = this.pathQueue.shift()!;
      this.computePath(world, zombieId);
      computed++;
    }
  }
}
```

### Zombie-Pathfinding Lifecycle

```
Zombie spawnt
  → Pfad zum Spieler berechnen (sofort, Priorität)
  → Pfad folgen (Wegpunkte ablaufen)
  → Alle 500ms: Pfad neu berechnen (gestaffelt)
  → Spieler nah genug (< 2 Tiles): Kein Pathfinding, direkte Verfolgung
  → Kein Pfad gefunden: Richtung Spieler gehen, nächste Barrikade angreifen
```

### Path Smoothing (optional, Post-MVP)

A* auf Grid produziert Treppen-Pfade. Line-of-Sight Smoothing reduziert unnötige Wegpunkte:
```
Wegpunkte: A → B → C → D
Wenn LOS(A, C) frei → B entfernen: A → C → D
Wenn LOS(A, D) frei → C entfernen: A → D
```

Für MVP reicht Grid-Path — Zombies bewegen sich in 8 Richtungen, das sieht natürlich genug aus.

### Dynamic Grid Updates

Wenn eine Barrikade zerstört wird:
1. Event `barricade:destroyed` → NavGrid.setWalkable(tileX, tileY, true)
2. Alle Zombies in der Nähe bekommen erhöhte Recalc-Priorität

Wenn eine Barrikade repariert wird:
1. Event `barricade:repaired` (HP > 0) → NavGrid.setWalkable(tileX, tileY, false)
2. Pfade die durch diese Tile führen → invalidieren

## Alternatives Considered

- **Steering Behaviors (kein Grid-Pathfinding):**
  Einfacher: Zombie bewegt sich Richtung Spieler, weicht Hindernissen lokal aus. Aber: kann in Sackgassen steckenbleiben, findet keine Wege um U-förmige Wände.

- **Flow Field:**
  Ein Feld für alle Zombies (zum gleichen Ziel). Effizient für viele Agenten zum selben Punkt. Aber: Bei 1–4 Spielern braucht jeder Spieler ein eigenes Flow Field. Und: weniger flexibel für individuelle Zombie-Targets (Barrikaden).

- **NavMesh (Polygon-basiert):**
  Effizienter für große offene Flächen. Aber: overkill für Tile-basierte Map. NavMesh-Generation ist komplex. Tile-Grid A* ist für 60×40 trivial.

- **Dijkstra (statt A*):**
  Findet kürzesten Pfad, aber exploriert mehr Nodes (kein Heuristik-Guided Search). Bei 60×40 Grid marginal langsamer, aber merkbar bei vielen gleichzeitigen Berechnungen.

## Consequences

- A* auf Tile-Grid: simpel, bewährt, gut debuggbar (Grid visualisieren)
- Budget-System verhindert Frame-Drops: max 10 × 0.5ms = 5ms worst case pro Tick
- Gestaffeltes Recalc: 100 Zombies / 500ms Interval / 60fps = ~3.3 Pfade pro Tick (im Budget)
- NavGrid muss dynamisch updaten bei Barrikaden-Destruction
- Zombies ohne Pfad fallen auf Direct-Pursuit zurück (kein Stillstand)
- Binary Heap als Priority Queue → custom Implementation oder tiny npm-Paket
- Path-Caching nicht nötig: bei gestaffeltem Recalc + Budget ist die Last gleichmäßig

import { GRID_CELL_SIZE } from '@shared/constants';
import type { EntityId } from '@shared/types/entity';

/**
 * Tracks an entity's occupied cells so we can remove/move efficiently.
 */
interface EntityEntry {
  x: number;
  y: number;
  radius: number;
  /** Cell hashes this entity occupies. */
  cells: number[];
}

/**
 * Spatial Hash Grid for broad-phase collision detection.
 *
 * - Sparse grid: only cells containing entities are allocated (Map, not 2D array)
 * - Entities occupy all cells their bounding circle overlaps
 * - Cell hash: `cellX + cellY * MAX_COLS` (integer hash, no string keys)
 * - O(n) collision queries instead of O(n²)
 *
 * @see ADR-0004
 */
export class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  /** Large prime to avoid hash collisions — supports maps up to ~65000 cells wide. */
  private static readonly MAX_COLS = 65537;

  /** hash → set of entity IDs in that cell */
  private cells = new Map<number, Set<EntityId>>();
  /** entity ID → its tracked position/radius/cells */
  private entities = new Map<EntityId, EntityEntry>();

  constructor(cellSize: number = GRID_CELL_SIZE) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  /** Number of entities currently tracked. */
  get size(): number {
    return this.entities.size;
  }

  /** Number of non-empty cells currently allocated. */
  get cellCount(): number {
    return this.cells.size;
  }

  /**
   * Insert an entity at (x, y) with a bounding radius.
   * The entity occupies all cells its bounding box overlaps.
   */
  insert(id: EntityId, x: number, y: number, radius: number): void {
    if (this.entities.has(id)) {
      this.remove(id);
    }

    const cells = this.getCellsForCircle(x, y, radius);
    const entry: EntityEntry = { x, y, radius, cells };
    this.entities.set(id, entry);

    for (const hash of cells) {
      let bucket = this.cells.get(hash);
      if (!bucket) {
        bucket = new Set();
        this.cells.set(hash, bucket);
      }
      bucket.add(id);
    }
  }

  /** Remove an entity from the grid. */
  remove(id: EntityId): void {
    const entry = this.entities.get(id);
    if (!entry) return;

    for (const hash of entry.cells) {
      const bucket = this.cells.get(hash);
      if (bucket) {
        bucket.delete(id);
        if (bucket.size === 0) {
          this.cells.delete(hash);
        }
      }
    }

    this.entities.delete(id);
  }

  /** Update an entity's position and radius. Re-inserts only if cells changed. */
  move(id: EntityId, x: number, y: number, radius: number): void {
    const entry = this.entities.get(id);
    if (!entry) {
      this.insert(id, x, y, radius);
      return;
    }

    const newCells = this.getCellsForCircle(x, y, radius);

    // Fast path: if occupied cells haven't changed, just update position
    if (this.cellsEqual(entry.cells, newCells)) {
      entry.x = x;
      entry.y = y;
      entry.radius = radius;
      return;
    }

    // Remove from old cells, add to new cells
    for (const hash of entry.cells) {
      const bucket = this.cells.get(hash);
      if (bucket) {
        bucket.delete(id);
        if (bucket.size === 0) {
          this.cells.delete(hash);
        }
      }
    }

    for (const hash of newCells) {
      let bucket = this.cells.get(hash);
      if (!bucket) {
        bucket = new Set();
        this.cells.set(hash, bucket);
      }
      bucket.add(id);
    }

    entry.x = x;
    entry.y = y;
    entry.radius = radius;
    entry.cells = newCells;
  }

  /**
   * Query all entities whose bounding cells overlap the given rectangle.
   * Returns unique entity IDs (no duplicates even if entity spans multiple cells).
   */
  queryArea(x: number, y: number, w: number, h: number): EntityId[] {
    const minCX = Math.floor(x * this.invCellSize);
    const minCY = Math.floor(y * this.invCellSize);
    const maxCX = Math.floor((x + w) * this.invCellSize);
    const maxCY = Math.floor((y + h) * this.invCellSize);

    const seen = new Set<EntityId>();
    const result: EntityId[] = [];

    for (let cy = minCY; cy <= maxCY; cy++) {
      for (let cx = minCX; cx <= maxCX; cx++) {
        const hash = this.hash(cx, cy);
        const bucket = this.cells.get(hash);
        if (!bucket) continue;
        for (const id of bucket) {
          if (!seen.has(id)) {
            seen.add(id);
            result.push(id);
          }
        }
      }
    }

    return result;
  }

  /**
   * Query all entities whose bounding cells overlap a circle at (cx, cy) with given radius.
   * Uses the circle's AABB for cell lookup — narrow phase should refine.
   */
  queryRadius(cx: number, cy: number, radius: number): EntityId[] {
    return this.queryArea(cx - radius, cy - radius, radius * 2, radius * 2);
  }

  /** Remove all entities and deallocate all cells. */
  clear(): void {
    this.cells.clear();
    this.entities.clear();
  }

  /** Check if an entity is tracked in the grid. */
  has(id: EntityId): boolean {
    return this.entities.has(id);
  }

  // ── Private ──

  /** Compute the cell hash for a grid coordinate. */
  private hash(cellX: number, cellY: number): number {
    return cellX + cellY * SpatialHashGrid.MAX_COLS;
  }

  /** Get all cell hashes that a circle's bounding box overlaps. */
  private getCellsForCircle(x: number, y: number, radius: number): number[] {
    const minCX = Math.floor((x - radius) * this.invCellSize);
    const minCY = Math.floor((y - radius) * this.invCellSize);
    const maxCX = Math.floor((x + radius) * this.invCellSize);
    const maxCY = Math.floor((y + radius) * this.invCellSize);

    const cells: number[] = [];
    for (let cy = minCY; cy <= maxCY; cy++) {
      for (let cx = minCX; cx <= maxCX; cx++) {
        cells.push(this.hash(cx, cy));
      }
    }
    return cells;
  }

  /** Compare two sorted cell arrays for equality. */
  private cellsEqual(a: number[], b: number[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
}

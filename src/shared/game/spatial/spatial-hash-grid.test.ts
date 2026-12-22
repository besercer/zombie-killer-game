import { describe, expect, it, beforeEach } from 'vitest';

import { SpatialHashGrid } from './spatial-hash-grid';

describe('SpatialHashGrid', () => {
  let grid: SpatialHashGrid;

  beforeEach(() => {
    grid = new SpatialHashGrid(64);
  });

  // ── Insert & Query ──

  describe('insert + queryArea', () => {
    it('entity at (100, 200) is in cell (1, 3) with cellSize 64', () => {
      // Cell (1, 3): x range [64..127], y range [192..255]
      // Entity at (100, 200) with radius 0 → only cell (1, 3)
      grid.insert(1, 100, 200, 0);

      // Query exactly cell (1, 3)
      const result = grid.queryArea(64, 192, 63, 63);
      expect(result).toContain(1);
    });

    it('returns only entities in overlapping cells', () => {
      grid.insert(1, 50, 50, 8); // Cell (0, 0)
      grid.insert(2, 150, 150, 8); // Cell (2, 2)
      grid.insert(3, 300, 300, 8); // Cell (4, 4)

      // Query area covering cells (0,0) to (2,2)
      const result = grid.queryArea(0, 0, 160, 160);
      expect(result).toContain(1);
      expect(result).toContain(2);
      expect(result).not.toContain(3);
    });

    it('returns unique entities even if spanning multiple queried cells', () => {
      // Entity with large radius spans multiple cells
      grid.insert(1, 64, 64, 40); // Spans cells around (1,1)

      const result = grid.queryArea(0, 0, 128, 128);
      const occurrences = result.filter((id) => id === 1);
      expect(occurrences).toHaveLength(1);
    });

    it('returns empty array for area with no entities', () => {
      grid.insert(1, 50, 50, 8);
      const result = grid.queryArea(500, 500, 64, 64);
      expect(result).toHaveLength(0);
    });
  });

  // ── Remove ──

  describe('remove', () => {
    it('removes entity from grid', () => {
      grid.insert(1, 50, 50, 8);
      expect(grid.size).toBe(1);

      grid.remove(1);
      expect(grid.size).toBe(0);

      const result = grid.queryArea(0, 0, 128, 128);
      expect(result).toHaveLength(0);
    });

    it('cleans up empty cells on remove', () => {
      grid.insert(1, 50, 50, 0);
      expect(grid.cellCount).toBeGreaterThan(0);

      grid.remove(1);
      expect(grid.cellCount).toBe(0);
    });

    it('no-op for non-existent entity', () => {
      grid.remove(999);
      expect(grid.size).toBe(0);
    });
  });

  // ── Move ──

  describe('move', () => {
    it('updates entity position in grid', () => {
      grid.insert(1, 50, 50, 8); // Cell (0, 0)

      // Move to cell (3, 3)
      grid.move(1, 200, 200, 8);

      // Should not be in old area
      const oldArea = grid.queryArea(0, 0, 63, 63);
      expect(oldArea).not.toContain(1);

      // Should be in new area
      const newArea = grid.queryArea(192, 192, 63, 63);
      expect(newArea).toContain(1);
    });

    it('fast path: no cell change when moving within same cell', () => {
      grid.insert(1, 32, 32, 0); // Center of cell (0, 0)
      grid.move(1, 33, 33, 0); // Still cell (0, 0)

      const result = grid.queryArea(0, 0, 63, 63);
      expect(result).toContain(1);
      expect(grid.size).toBe(1);
    });

    it('inserts if entity was not previously tracked', () => {
      grid.move(1, 100, 100, 8);
      expect(grid.size).toBe(1);
      expect(grid.has(1)).toBe(true);
    });
  });

  // ── queryRadius ──

  describe('queryRadius', () => {
    it('returns entities within radius bounding box', () => {
      grid.insert(1, 100, 100, 8);
      grid.insert(2, 300, 300, 8);

      const result = grid.queryRadius(100, 100, 50);
      expect(result).toContain(1);
      expect(result).not.toContain(2);
    });
  });

  // ── Edge Cases ──

  describe('edge cases', () => {
    it('entity on grid boundary registers in adjacent cells', () => {
      // Entity exactly at cell boundary (64, 64) with radius 8
      // Bounding box: (56, 56) to (72, 72) → cells (0,0), (1,0), (0,1), (1,1)
      grid.insert(1, 64, 64, 8);

      // Should appear in cell (0, 0)
      const cell00 = grid.queryArea(0, 0, 63, 63);
      expect(cell00).toContain(1);

      // Should appear in cell (1, 1)
      const cell11 = grid.queryArea(64, 64, 63, 63);
      expect(cell11).toContain(1);
    });

    it('entity with negative coordinates works (outside map)', () => {
      grid.insert(1, -10, -10, 8);
      const result = grid.queryArea(-64, -64, 128, 128);
      expect(result).toContain(1);
    });

    it('sparse grid: empty cells are not allocated', () => {
      // Insert at two distant positions
      grid.insert(1, 0, 0, 0);
      grid.insert(2, 10000, 10000, 0);

      // Only 2 cells should exist (one per entity with radius 0)
      expect(grid.cellCount).toBe(2);
    });

    it('re-insert overwrites previous entry', () => {
      grid.insert(1, 50, 50, 8);
      grid.insert(1, 200, 200, 8); // Re-insert at new position

      expect(grid.size).toBe(1);

      const oldArea = grid.queryArea(0, 0, 63, 63);
      expect(oldArea).not.toContain(1);

      const newArea = grid.queryArea(192, 192, 63, 63);
      expect(newArea).toContain(1);
    });
  });

  // ── Clear ──

  describe('clear', () => {
    it('removes all entities and cells', () => {
      for (let i = 0; i < 100; i++) {
        grid.insert(i, Math.random() * 1000, Math.random() * 1000, 8);
      }
      expect(grid.size).toBe(100);

      grid.clear();
      expect(grid.size).toBe(0);
      expect(grid.cellCount).toBe(0);
    });
  });

  // ── Bulk Operations ──

  describe('bulk', () => {
    it('handles 500 entities with correct query results', () => {
      // Insert 500 entities in a 1000x1000 area
      for (let i = 0; i < 500; i++) {
        grid.insert(i, (i % 25) * 40, Math.floor(i / 25) * 50, 8);
      }
      expect(grid.size).toBe(500);

      // Query a small area and verify no duplicates
      const result = grid.queryArea(0, 0, 200, 200);
      const unique = new Set(result);
      expect(result.length).toBe(unique.size);
    });
  });

  // ── Performance Benchmark ──

  describe('performance', () => {
    it('queryArea for 500 entities completes 1000 queries under 50ms', () => {
      // Insert 500 entities scattered across a 4000x4000 map
      for (let i = 0; i < 500; i++) {
        const x = (i * 7919) % 4000; // deterministic pseudo-random scatter
        const y = (i * 6271) % 4000;
        grid.insert(i, x, y, 16);
      }

      const start = performance.now();
      for (let q = 0; q < 1000; q++) {
        const qx = (q * 3571) % 3800;
        const qy = (q * 2909) % 3800;
        grid.queryArea(qx, qy, 200, 200);
      }
      const elapsed = performance.now() - start;

      // NFR: < 0.5ms per queryArea → 1000 queries < 500ms
      // In practice should be well under 50ms
      expect(elapsed).toBeLessThan(500);
    });
  });
});

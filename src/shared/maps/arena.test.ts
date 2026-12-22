import { describe, expect, it } from 'vitest';

import { findPath } from '../game/pathfinding/astar';
import { NavGrid } from '../game/pathfinding/nav-grid';
import { tileMapFromJSON } from '../map/tile-map-from-json';

import arenaJson from './arena.json';

describe('Arena map', () => {
  const tileMap = tileMapFromJSON(arenaJson);

  it('loads without validation errors', () => {
    expect(tileMap).toBeDefined();
    expect(tileMap.width).toBe(60);
    expect(tileMap.height).toBe(40);
  });

  it('has correct pixel dimensions (1920x1280)', () => {
    expect(tileMap.pixelWidth).toBe(1920);
    expect(tileMap.pixelHeight).toBe(1280);
  });

  it('has player spawn at center', () => {
    expect(tileMap.playerSpawn).toBeDefined();
    // Tile 30,20 → world center
    const spawnTile = tileMap.worldToTile(tileMap.playerSpawn.x, tileMap.playerSpawn.y);
    expect(spawnTile.x).toBe(30);
    expect(spawnTile.y).toBe(20);
    expect(tileMap.isWalkable(30, 20)).toBe(true);
  });

  it('has 8 spawn points (2 per side)', () => {
    expect(tileMap.spawnPoints).toHaveLength(8);

    // All spawn points on walkable tiles
    for (const sp of tileMap.spawnPoints) {
      const tile = tileMap.worldToTile(sp.x, sp.y);
      expect(tileMap.isWalkable(tile.x, tile.y)).toBe(true);
    }
  });

  it('has 4 barricade positions on walkable tiles', () => {
    expect(tileMap.barricades).toHaveLength(4);

    for (const b of tileMap.barricades) {
      const tile = tileMap.worldToTile(b.x, b.y);
      // Barricades start as floor in terrain (set to WALL at runtime)
      expect(tileMap.isWalkable(tile.x, tile.y)).toBe(true);
    }
  });

  it('has border walls on all edges', () => {
    for (let x = 0; x < 60; x++) {
      expect(tileMap.isSolid(x, 0)).toBe(true);
      expect(tileMap.isSolid(x, 39)).toBe(true);
    }
    for (let y = 0; y < 40; y++) {
      expect(tileMap.isSolid(0, y)).toBe(true);
      expect(tileMap.isSolid(59, y)).toBe(true);
    }
  });

  it('has open center area around player spawn', () => {
    // 5x5 area around center should be walkable
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        expect(tileMap.isWalkable(30 + dx, 20 + dy)).toBe(true);
      }
    }
  });

  it('has at least 4 wall clusters', () => {
    // Count distinct wall regions (flood-fill approach)
    const visited = new Set<string>();
    let clusters = 0;

    function floodFill(sx: number, sy: number): void {
      const stack: Array<[number, number]> = [[sx, sy]];
      while (stack.length > 0) {
        const entry = stack.pop();
        if (!entry) break;
        const [x, y] = entry;
        const key = String(x) + ',' + String(y);
        if (visited.has(key)) continue;
        if (x < 0 || x >= 60 || y < 0 || y >= 40) continue;
        if (tileMap.isWalkable(x, y)) continue;
        // Skip border walls (row 0, 39, col 0, 59)
        if (x === 0 || x === 59 || y === 0 || y === 39) continue;
        visited.add(key);
        stack.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
      }
    }

    for (let y = 1; y < 39; y++) {
      for (let x = 1; x < 59; x++) {
        if (tileMap.isSolid(x, y) && !visited.has(String(x) + ',' + String(y))) {
          // Not a border wall
          if (x > 0 && x < 59 && y > 0 && y < 39) {
            floodFill(x, y);
            clusters++;
          }
        }
      }
    }

    expect(clusters).toBeGreaterThanOrEqual(4);
  });

  it('has choke points (barriers with narrow gaps)', () => {
    // Check row 17 (north barrier): mostly wall with gaps
    let wallCountRow17 = 0;
    let gapCountRow17 = 0;
    for (let x = 1; x < 59; x++) {
      if (tileMap.isSolid(x, 17)) wallCountRow17++;
      else gapCountRow17++;
    }
    // Most of the row should be wall, with narrow gaps
    expect(wallCountRow17).toBeGreaterThan(40);
    expect(gapCountRow17).toBeGreaterThanOrEqual(4); // At least 2 gaps × 2 tiles each
    expect(gapCountRow17).toBeLessThanOrEqual(12); // Not too many gaps

    // Check row 23 (south barrier): same pattern
    let wallCountRow23 = 0;
    let gapCountRow23 = 0;
    for (let x = 1; x < 59; x++) {
      if (tileMap.isSolid(x, 23)) wallCountRow23++;
      else gapCountRow23++;
    }
    expect(wallCountRow23).toBeGreaterThan(40);
    expect(gapCountRow23).toBeGreaterThanOrEqual(4);
  });

  describe('pathfinding reachability', () => {
    // Build NavGrid from TileMap (same as main.ts does)
    const navGrid = new NavGrid(60, 40);
    tileMap.forEachWall((tx, ty) => {
      navGrid.setWalkable(tx, ty, false);
    });
    // Barricades narrow choke points but don't fully block
    for (const b of tileMap.barricades) {
      const tile = tileMap.worldToTile(b.x, b.y);
      navGrid.setWalkable(tile.x, tile.y, false);
    }

    const playerTile = tileMap.worldToTile(tileMap.playerSpawn.x, tileMap.playerSpawn.y);

    it('all spawn points are pathfinding-reachable to player spawn', () => {
      for (const sp of tileMap.spawnPoints) {
        const spawnTile = tileMap.worldToTile(sp.x, sp.y);
        const result = findPath(
          navGrid, spawnTile.x, spawnTile.y, playerTile.x, playerTile.y, 10000,
        );
        expect(result.found).toBe(true);
        expect(result.path.length).toBeGreaterThan(0);
      }
    });

    it('all spawn points reachable even with barricades alive', () => {
      // Barricades are set as walls above — paths should still exist
      // because each choke point has 2 remaining tiles beside the barricade
      for (const sp of tileMap.spawnPoints) {
        const spawnTile = tileMap.worldToTile(sp.x, sp.y);
        const result = findPath(
          navGrid, spawnTile.x, spawnTile.y, playerTile.x, playerTile.y, 10000,
        );
        expect(result.found).toBe(true);
      }
    });
  });

  it('has at least 2 defensible positions (corner rooms)', () => {
    // Corner rooms: enclosed areas with narrow entrances
    // TL room interior: x=7-10, y=6-7 (walkable inside, walls around)
    expect(tileMap.isSolid(6, 5)).toBe(true); // Top wall
    expect(tileMap.isSolid(11, 5)).toBe(true); // Top wall
    expect(tileMap.isWalkable(8, 6)).toBe(true); // Interior

    // TR room interior
    expect(tileMap.isSolid(48, 5)).toBe(true);
    expect(tileMap.isSolid(53, 5)).toBe(true);
    expect(tileMap.isWalkable(50, 6)).toBe(true);

    // BL room interior
    expect(tileMap.isSolid(6, 34)).toBe(true);
    expect(tileMap.isWalkable(8, 33)).toBe(true);

    // BR room interior
    expect(tileMap.isSolid(53, 34)).toBe(true);
    expect(tileMap.isWalkable(50, 33)).toBe(true);
  });

  it('no dead-end corridors (all walkable tiles have >= 2 walkable neighbors)', () => {
    // Check that no interior walkable tile is a dead-end (only 1 walkable neighbor)
    const deadEnds: Array<{ x: number; y: number; neighbors: number }> = [];

    for (let y = 1; y < 39; y++) {
      for (let x = 1; x < 59; x++) {
        if (!tileMap.isWalkable(x, y)) continue;

        // Count walkable cardinal neighbors
        let walkableNeighbors = 0;
        if (tileMap.isWalkable(x - 1, y)) walkableNeighbors++;
        if (tileMap.isWalkable(x + 1, y)) walkableNeighbors++;
        if (tileMap.isWalkable(x, y - 1)) walkableNeighbors++;
        if (tileMap.isWalkable(x, y + 1)) walkableNeighbors++;

        if (walkableNeighbors < 2) {
          deadEnds.push({ x, y, neighbors: walkableNeighbors });
        }
      }
    }

    expect(deadEnds).toHaveLength(0);
  });
});

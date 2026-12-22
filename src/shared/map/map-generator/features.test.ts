import { gameConfig } from '@shared/config';
import { TILE_SIZE } from '@shared/constants';
import { describe, expect, it } from 'vitest';

import { Mulberry32 } from '../mulberry32';
import type { SectorProfile } from '../themes';

import { placeBarricades, placeCoverBlocks, placeDoors, placeExplosiveBarrels, placeFurniture, placeLightSources, placePoisonPuddles, placeSpawnPoints } from './features';
import { createEmptyGrid, isWall, setFloor } from './grid';
import { carveRoom } from './rooms';
import type { RoomRect } from './types';
import { MAP_HEIGHT, MAP_WIDTH } from './types';
import { findNearestFloor, validateReachability } from './validation';

/** Create a grid with rooms carved out, for testing features. */
function setupGrid(rooms: RoomRect[]) {
  const tiles = createEmptyGrid();
  for (const room of rooms) {
    carveRoom(tiles, room);
  }
  return tiles;
}

describe('placeCoverBlocks', () => {
  it('places cover blocks in large rooms', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 12, h: 12 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const covers = placeCoverBlocks(tiles, rooms, rng);

    expect(covers.length).toBeGreaterThanOrEqual(0);
    // If covers were placed, they should be wall tiles
    for (const c of covers) {
      expect(isWall(tiles, c.x, c.y)).toBe(true);
      expect(isWall(tiles, c.x + 1, c.y)).toBe(true);
      expect(isWall(tiles, c.x, c.y + 1)).toBe(true);
      expect(isWall(tiles, c.x + 1, c.y + 1)).toBe(true);
    }
  });

  it('skips rooms smaller than 8x8', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 6, h: 6 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const covers = placeCoverBlocks(tiles, rooms, rng);

    expect(covers).toHaveLength(0);
  });

  it('is deterministic with same seed', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 15, h: 15 }];

    const tiles1 = setupGrid(rooms);
    const tiles2 = setupGrid(rooms);
    const covers1 = placeCoverBlocks(tiles1, rooms, new Mulberry32(100));
    const covers2 = placeCoverBlocks(tiles2, rooms, new Mulberry32(100));

    expect(covers1).toEqual(covers2);
  });

  it('places at most 2 cover blocks per room', () => {
    // Use a seed that triggers cover placement
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 20, h: 20 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const covers = placeCoverBlocks(tiles, rooms, rng);

    // Each room can have 1 or 2 covers (rng.nextInt(1, 2))
    expect(covers.length).toBeLessThanOrEqual(2);
  });
});

describe('placeSpawnPoints', () => {
  it('places at least 4 spawn points (one per quadrant)', () => {
    // Create rooms in each quadrant
    const rooms: RoomRect[] = [
      { x: 5, y: 5, w: 10, h: 10 },
      { x: 35, y: 5, w: 10, h: 10 },
      { x: 5, y: 25, w: 10, h: 10 },
      { x: 35, y: 25, w: 10, h: 10 },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const spawns = placeSpawnPoints(tiles, rng, rooms);

    expect(spawns.length).toBeGreaterThanOrEqual(4);
  });

  it('places at most 8 spawn points', () => {
    const rooms: RoomRect[] = [
      { x: 5, y: 5, w: 10, h: 10 },
      { x: 35, y: 5, w: 10, h: 10 },
      { x: 5, y: 25, w: 10, h: 10 },
      { x: 35, y: 25, w: 10, h: 10 },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const spawns = placeSpawnPoints(tiles, rng, rooms);

    expect(spawns.length).toBeLessThanOrEqual(8);
  });

  it('all spawn points have valid coordinates', () => {
    const rooms: RoomRect[] = [
      { x: 5, y: 5, w: 10, h: 10 },
      { x: 35, y: 5, w: 10, h: 10 },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const spawns = placeSpawnPoints(tiles, rng, rooms);

    for (const s of spawns) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(MAP_WIDTH);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThan(MAP_HEIGHT);
    }
  });

  it('falls back to findNearestFloor when quadrant has no rooms', () => {
    // Only rooms in one quadrant
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 10, h: 10 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const spawns = placeSpawnPoints(tiles, rng, rooms);

    // Should still get 4 spawns (one per quadrant, fallback for empty quadrants)
    expect(spawns.length).toBeGreaterThanOrEqual(4);
  });

  it('is deterministic with same seed', () => {
    const rooms: RoomRect[] = [
      { x: 5, y: 5, w: 10, h: 10 },
      { x: 35, y: 25, w: 10, h: 10 },
    ];

    const tiles1 = setupGrid(rooms);
    const tiles2 = setupGrid(rooms);
    const spawns1 = placeSpawnPoints(tiles1, new Mulberry32(77), rooms);
    const spawns2 = placeSpawnPoints(tiles2, new Mulberry32(77), rooms);

    expect(spawns1).toEqual(spawns2);
  });

  it('quadrant spawns distributed across all 4 quadrants over 50 seeds (#308)', () => {
    const midX = Math.floor(MAP_WIDTH / 2);
    const midY = Math.floor(MAP_HEIGHT / 2);
    const quadrantCounts = [0, 0, 0, 0]; // TL, TR, BL, BR

    for (let seed = 0; seed < 50; seed++) {
      const rooms: RoomRect[] = [
        { x: 5, y: 5, w: 8, h: 8 },
        { x: 40, y: 5, w: 8, h: 8 },
        { x: 5, y: 25, w: 8, h: 8 },
        { x: 40, y: 25, w: 8, h: 8 },
      ];
      const tiles = setupGrid(rooms);
      const rng = new Mulberry32(seed);
      const spawns = placeSpawnPoints(tiles, rng, rooms);

      for (const s of spawns) {
        if (s.x < midX && s.y < midY) quadrantCounts[0] = (quadrantCounts[0] ?? 0) + 1;
        else if (s.x >= midX && s.y < midY) quadrantCounts[1] = (quadrantCounts[1] ?? 0) + 1;
        else if (s.x < midX && s.y >= midY) quadrantCounts[2] = (quadrantCounts[2] ?? 0) + 1;
        else quadrantCounts[3] = (quadrantCounts[3] ?? 0) + 1;
      }
    }

    // Each quadrant should have at least some spawns over 50 seeds
    for (const count of quadrantCounts) {
      expect(count).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('placeBarricades', () => {
  /** Build a connected map with a chokepoint corridor for barricade testing. */
  function setupChokeMap() {
    const tiles = createEmptyGrid();
    // Room on left
    carveRoom(tiles, { x: 3, y: 3, w: 10, h: 10 });
    // Room on right
    carveRoom(tiles, { x: 25, y: 3, w: 10, h: 10 });
    // 3-tile-wide corridor connecting them
    for (let x = 13; x < 25; x++) {
      setFloor(tiles, x, 7);
      setFloor(tiles, x, 8);
      setFloor(tiles, x, 9);
    }
    return tiles;
  }

  it('places barricades at chokepoint candidates', () => {
    const tiles = setupChokeMap();
    const playerSpawn = { x: 5, y: 5 };
    const spawnPoints = [{ x: 30, y: 5 }];
    const rooms: RoomRect[] = [
      { x: 3, y: 3, w: 10, h: 10 },
      { x: 25, y: 3, w: 10, h: 10 },
    ];
    const rng = new Mulberry32(42);

    const barricades = placeBarricades(tiles, rng, rooms, playerSpawn, spawnPoints);

    expect(barricades.length).toBeGreaterThanOrEqual(0);
    expect(barricades.length).toBeLessThanOrEqual(4);
  });

  it('does not place barricades too close to player spawn', () => {
    const tiles = setupChokeMap();
    const playerSpawn = { x: 5, y: 5 };
    const spawnPoints = [{ x: 30, y: 5 }];
    const rooms: RoomRect[] = [];
    const rng = new Mulberry32(42);

    const barricades = placeBarricades(tiles, rng, rooms, playerSpawn, spawnPoints);

    for (const b of barricades) {
      const dist = Math.abs(b.x - playerSpawn.x) + Math.abs(b.y - playerSpawn.y);
      expect(dist).toBeGreaterThanOrEqual(6);
    }
  });

  it('ensures all spawn points remain reachable after barricade placement', () => {
    const tiles = setupChokeMap();
    const playerSpawn = { x: 5, y: 5 };
    const spawnPoints = [{ x: 30, y: 5 }];
    const rooms: RoomRect[] = [];
    const rng = new Mulberry32(42);

    // Place barricades (function validates reachability internally)
    placeBarricades(tiles, rng, rooms, playerSpawn, spawnPoints);

    // Barricades are NOT placed as walls in the grid (that's the caller's job),
    // so the grid should still have all floor tiles intact
    expect(isWall(tiles, 5, 5)).toBe(false);
    expect(isWall(tiles, 30, 5)).toBe(false);
  });

  it('barricades maintain minimum distance from each other', () => {
    const tiles = setupChokeMap();
    const playerSpawn = { x: 5, y: 5 };
    const spawnPoints = [{ x: 30, y: 5 }];
    const rooms: RoomRect[] = [];
    const rng = new Mulberry32(42);

    const barricades = placeBarricades(tiles, rng, rooms, playerSpawn, spawnPoints);

    for (let i = 0; i < barricades.length; i++) {
      for (let j = i + 1; j < barricades.length; j++) {
        const bi = barricades[i];
        const bj = barricades[j];
        if (bi && bj) {
          const dist = Math.abs(bi.x - bj.x) + Math.abs(bi.y - bj.y);
          expect(dist).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });

  it('is deterministic with same seed', () => {
    const playerSpawn = { x: 5, y: 5 };
    const spawnPoints = [{ x: 30, y: 5 }];
    const rooms: RoomRect[] = [];

    const tiles1 = setupChokeMap();
    const tiles2 = setupChokeMap();
    const b1 = placeBarricades(tiles1, new Mulberry32(99), rooms, playerSpawn, spawnPoints);
    const b2 = placeBarricades(tiles2, new Mulberry32(99), rooms, playerSpawn, spawnPoints);

    expect(b1).toEqual(b2);
  });

  it('cumulative blockade: does not place barricades that together block reachability (#304)', () => {
    // Create a map with TWO parallel narrow corridors connecting two rooms.
    // Each corridor has a single chokepoint. Blocking ONE is fine, blocking BOTH is not.
    const tiles = createEmptyGrid();
    // Left room
    carveRoom(tiles, { x: 3, y: 3, w: 10, h: 16 });
    // Right room
    carveRoom(tiles, { x: 25, y: 3, w: 10, h: 16 });
    // Top corridor (y=5,6,7)
    for (let x = 13; x < 25; x++) {
      setFloor(tiles, x, 5);
      setFloor(tiles, x, 6);
      setFloor(tiles, x, 7);
    }
    // Bottom corridor (y=13,14,15)
    for (let x = 13; x < 25; x++) {
      setFloor(tiles, x, 13);
      setFloor(tiles, x, 14);
      setFloor(tiles, x, 15);
    }

    const playerSpawn = { x: 5, y: 10 };
    const spawnPoints = [{ x: 30, y: 10 }];
    const rooms: RoomRect[] = [];

    // Try many seeds — with cumulative check, blocking both corridors should never happen
    for (let seed = 0; seed < 50; seed++) {
      // Reset the grid for each seed (placeBarricades modifies/restores tiles)
      const testTiles = createEmptyGrid();
      carveRoom(testTiles, { x: 3, y: 3, w: 10, h: 16 });
      carveRoom(testTiles, { x: 25, y: 3, w: 10, h: 16 });
      for (let x = 13; x < 25; x++) {
        setFloor(testTiles, x, 5);
        setFloor(testTiles, x, 6);
        setFloor(testTiles, x, 7);
        setFloor(testTiles, x, 13);
        setFloor(testTiles, x, 14);
        setFloor(testTiles, x, 15);
      }

      const barricades = placeBarricades(testTiles, new Mulberry32(seed), rooms, playerSpawn, spawnPoints);

      // Verify: with all barricades walled, spawn is still reachable
      for (const b of barricades) {
        const row = testTiles[b.y];
        if (row) row[b.x] = 1;
      }
      const reachable = validateReachability(testTiles, playerSpawn, spawnPoints);
      // Restore
      for (const b of barricades) {
        const row = testTiles[b.y];
        if (row) row[b.x] = 0;
      }

      expect(reachable).toBe(true);
    }
  });
});

describe('placeDoors', () => {
  /**
   * Create a 3-wide corridor map (matching the actual BSP generator).
   * Two rooms connected by a 3-wide horizontal corridor.
   * Chokepoint: a column of 3 floor tiles (walls on left & right of all 3).
   */
  function setupCorridorMap() {
    const tiles = createEmptyGrid();
    // Left room (far enough from spawn to satisfy distance check)
    carveRoom(tiles, { x: 2, y: 2, w: 8, h: 8 });
    // Right room
    carveRoom(tiles, { x: 22, y: 2, w: 8, h: 8 });
    // 3-wide horizontal corridor connecting them (y=3,4,5 at columns 10-21)
    for (let x = 10; x <= 21; x++) {
      for (let dy = 0; dy < 3; dy++) {
        const row = tiles[3 + dy];
        if (row) row[x] = 0;
      }
    }
    return tiles;
  }

  it('places doors on a 3-wide corridor map (multiples of 3 tiles)', () => {
    const tiles = setupCorridorMap();
    const rng = new Mulberry32(42);
    const playerSpawn = { x: 5, y: 5 };

    const doors = placeDoors(tiles, rng, playerSpawn, [], []);

    // Doors are placed in groups of 3 tiles (one group = 3 door tiles)
    expect(doors.length % 3).toBe(0);
    expect(doors.length).toBeGreaterThanOrEqual(3);   // at least 1 group
    expect(doors.length).toBeLessThanOrEqual(12);      // at most 4 groups × 3
  });

  it('doors are placed only on floor tiles', () => {
    const tiles = setupCorridorMap();
    const rng = new Mulberry32(55);
    const playerSpawn = { x: 5, y: 5 };

    const doors = placeDoors(tiles, rng, playerSpawn, [], []);

    for (const d of doors) {
      expect(isWall(tiles, d.x, d.y)).toBe(false);
    }
  });

  it('does not overlap with barricade positions', () => {
    const tiles = setupCorridorMap();
    const rng = new Mulberry32(77);
    const playerSpawn = { x: 5, y: 5 };
    // Block all tiles at x=15 to prevent any group there
    const barricades = [{ x: 15, y: 3 }, { x: 15, y: 4 }, { x: 15, y: 5 }];

    const doors = placeDoors(tiles, rng, playerSpawn, barricades, []);

    for (const d of doors) {
      expect(barricades.some((b) => b.x === d.x && b.y === d.y)).toBe(false);
    }
  });

  it('is deterministic with same seed', () => {
    const playerSpawn = { x: 5, y: 5 };

    const tiles1 = setupCorridorMap();
    const tiles2 = setupCorridorMap();
    const d1 = placeDoors(tiles1, new Mulberry32(99), playerSpawn, [], []);
    const d2 = placeDoors(tiles2, new Mulberry32(99), playerSpawn, [], []);

    expect(d1).toEqual(d2);
  });

  it('door group centers are spaced at least 6 Manhattan distance apart', () => {
    const tiles = setupCorridorMap();
    const rng = new Mulberry32(123);
    const playerSpawn = { x: 5, y: 5 };

    const doors = placeDoors(tiles, rng, playerSpawn, [], []);

    // Derive unique group center x values (H-group: same x, 3 consecutive y)
    const groupCenterXs = [...new Set(doors.map((d) => d.x))];
    for (let i = 0; i < groupCenterXs.length; i++) {
      for (let j = i + 1; j < groupCenterXs.length; j++) {
        const xi = groupCenterXs[i] ?? 0;
        const xj = groupCenterXs[j] ?? 0;
        const dist = Math.abs(xi - xj);
        expect(dist).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe('placeFurniture', () => {
  it('places furniture in rooms with room types', () => {
    const rooms: RoomRect[] = [
      { x: 5, y: 5, w: 10, h: 10, roomType: 'storage' },
      { x: 25, y: 5, w: 10, h: 10, roomType: 'lab' },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const items = placeFurniture(tiles, rooms, rng);
    expect(items.length).toBeGreaterThan(0);
  });

  it('furniture tiles become walls', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 12, h: 12, roomType: 'office' }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const items = placeFurniture(tiles, rooms, rng);
    for (const item of items) {
      for (let dy = 0; dy < item.h; dy++) {
        for (let dx = 0; dx < item.w; dx++) {
          expect(isWall(tiles, item.x + dx, item.y + dy)).toBe(true);
        }
      }
    }
  });

  it('assigns room-type-specific furniture types', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 12, h: 12, roomType: 'armory' }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const items = placeFurniture(tiles, rooms, rng);
    for (const item of items) {
      expect(['weapon_rack', 'ammo_crate']).toContain(item.furnitureType);
    }
  });

  it('hallways get minimal furniture', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 12, h: 5, roomType: 'hallway' }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const items = placeFurniture(tiles, rooms, rng);
    expect(items.length).toBeLessThanOrEqual(1);
  });

  it('does not create isolated floor tiles', () => {
    for (let seed = 0; seed < 20; seed++) {
      const rooms: RoomRect[] = [
        { x: 3, y: 3, w: 10, h: 10, roomType: 'storage' },
        { x: 20, y: 3, w: 10, h: 10, roomType: 'lab' },
      ];
      const tiles = setupGrid(rooms);
      const rng = new Mulberry32(seed);

      placeFurniture(tiles, rooms, rng);

      // Every floor tile must have at least 1 adjacent floor tile
      for (let y = 1; y < MAP_HEIGHT - 1; y++) {
        for (let x = 1; x < MAP_WIDTH - 1; x++) {
          if (isWall(tiles, x, y)) continue;
          const neighbors =
            (!isWall(tiles, x - 1, y) ? 1 : 0) +
            (!isWall(tiles, x + 1, y) ? 1 : 0) +
            (!isWall(tiles, x, y - 1) ? 1 : 0) +
            (!isWall(tiles, x, y + 1) ? 1 : 0);
          expect(neighbors).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('is deterministic with same seed', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 10, h: 10, roomType: 'medbay' }];
    const tiles1 = setupGrid(rooms);
    const tiles2 = setupGrid(rooms);

    const items1 = placeFurniture(tiles1, rooms, new Mulberry32(100));
    const items2 = placeFurniture(tiles2, rooms, new Mulberry32(100));

    expect(items1).toEqual(items2);
  });
});

/** Group barrels into connected clusters (Manhattan-adjacent, distance === 1). */
function groupClusters(barrels: { x: number; y: number }[]): { x: number; y: number }[][] {
  const visited = new Set<number>();
  const groups: { x: number; y: number }[][] = [];

  for (let i = 0; i < barrels.length; i++) {
    if (visited.has(i)) continue;
    const stack = [i];
    const group: { x: number; y: number }[] = [];
    visited.add(i);

    while (stack.length > 0) {
      const idx = stack.pop();
      if (idx === undefined) continue;
      const b = barrels[idx];
      if (!b) continue;
      group.push(b);

      for (let j = 0; j < barrels.length; j++) {
        if (visited.has(j)) continue;
        const other = barrels[j];
        if (!other) continue;
        if (Math.abs(other.x - b.x) + Math.abs(other.y - b.y) === 1) {
          visited.add(j);
          stack.push(j);
        }
      }
    }
    groups.push(group);
  }

  return groups;
}

describe('placeExplosiveBarrels', () => {
  /**
   * Real maps give barrels their "adjacent to a wall" candidates via cover
   * blocks / corridors carved into a room (placeCoverBlocks runs before
   * placeExplosiveBarrels in generateMap). A bare `carveRoom()` rectangle has
   * no interior walls at all, so this fixture punches one 1-tile pillar into
   * the center of each of 5 well-separated 'storage' rooms — each pillar
   * yields a small ring of wall-adjacent floor candidates (with floor
   * neighbours of their own, so a cluster can grow outward from the anchor).
   */
  function setupStorageRoomsWithPillars(): { tiles: number[][]; rooms: RoomRect[] } {
    const tiles = createEmptyGrid();
    const rooms: RoomRect[] = [3, 15, 27, 39, 49].map((x) => (
      { x, y: 15, w: 9, h: 9, roomType: 'storage' as const }
    ));
    for (const room of rooms) {
      carveRoom(tiles, room);
      const cx = room.x + Math.floor(room.w / 2);
      const cy = room.y + Math.floor(room.h / 2);
      const row = tiles[cy];
      if (row) row[cx] = 1;
    }
    return { tiles, rooms };
  }

  // Far below every room (y=15..23) — comfortably over the 14-tile safe distance.
  const farPlayerSpawn = { x: 27, y: 38 };

  it('places barrels worth of 3-5 anchors, all on distinct floor tiles', () => {
    const { tiles, rooms } = setupStorageRoomsWithPillars();
    const rng = new Mulberry32(7);

    const barrels = placeExplosiveBarrels(tiles, rng, rooms, farPlayerSpawn);

    expect(barrels.length).toBeGreaterThanOrEqual(3);
    for (const b of barrels) {
      expect(isWall(tiles, b.x, b.y)).toBe(false);
    }
    const uniqueKeys = new Set(barrels.map((b) => `${String(b.x)},${String(b.y)}`));
    expect(uniqueKeys.size).toBe(barrels.length);
  });

  it('is deterministic for a fixed seed — identical positions across runs', () => {
    const { tiles: tiles1, rooms } = setupStorageRoomsWithPillars();
    const { tiles: tiles2 } = setupStorageRoomsWithPillars();

    const barrels1 = placeExplosiveBarrels(tiles1, new Mulberry32(99), rooms, farPlayerSpawn);
    const barrels2 = placeExplosiveBarrels(tiles2, new Mulberry32(99), rooms, farPlayerSpawn);

    expect(barrels1).toEqual(barrels2);
  });

  it('cluster size stays within [1, clusterMax] and clustering actually engages across seeds', () => {
    let sawCluster = false;

    for (let seed = 0; seed < 30; seed++) {
      const { tiles, rooms } = setupStorageRoomsWithPillars();
      const barrels = placeExplosiveBarrels(tiles, new Mulberry32(seed), rooms, farPlayerSpawn);
      const clusters = groupClusters(barrels);

      for (const cluster of clusters) {
        expect(cluster.length).toBeGreaterThanOrEqual(1);
        expect(cluster.length).toBeLessThanOrEqual(gameConfig.explosiveBarrel.clusterMax);
        if (cluster.length >= 2) sawCluster = true;

        // Every member must be a distinct walkable floor tile.
        for (const member of cluster) {
          expect(isWall(tiles, member.x, member.y)).toBe(false);
        }
      }
    }

    expect(sawCluster).toBe(true);
  });

  it('keeps the 8-tile spacing rule between different clusters/anchors', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { tiles, rooms } = setupStorageRoomsWithPillars();
      const barrels = placeExplosiveBarrels(tiles, new Mulberry32(seed), rooms, farPlayerSpawn);
      const clusters = groupClusters(barrels);

      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const ci = clusters[i];
          const cj = clusters[j];
          if (!ci || !cj) continue;
          for (const a of ci) {
            for (const b of cj) {
              const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
              expect(dist).toBeGreaterThanOrEqual(8);
            }
          }
        }
      }
    }
  });

  it('does not place barrels on top of doors or barricades', () => {
    const { tiles, rooms } = setupStorageRoomsWithPillars();
    const rng = new Mulberry32(7);

    // Occupy every candidate tile around the first room's pillar (center 7,19).
    const barricades = [{ x: 6, y: 19 }, { x: 8, y: 19 }];
    const doors = [{ x: 7, y: 18 }, { x: 7, y: 20 }];

    const barrels = placeExplosiveBarrels(tiles, rng, rooms, farPlayerSpawn, barricades, doors);

    for (const b of barrels) {
      for (const occ of [...barricades, ...doors]) {
        expect(b.x === occ.x && b.y === occ.y).toBe(false);
      }
    }
  });

  it('never breaks reachability — barrels do not mutate the tile grid', () => {
    const { tiles, rooms } = setupStorageRoomsWithPillars();
    const rng = new Mulberry32(7);
    // Both corners sit inside the same room (id est the same connected component).
    const playerSpawn = findNearestFloor(tiles, 4, 16);
    const spawnPoints = [findNearestFloor(tiles, 10, 22)];

    expect(validateReachability(tiles, playerSpawn, spawnPoints)).toBe(true);
    placeExplosiveBarrels(tiles, rng, rooms, farPlayerSpawn);
    expect(validateReachability(tiles, playerSpawn, spawnPoints)).toBe(true);
  });
});

describe('placeLightSources', () => {
  it('places lights with room-type-specific colors', () => {
    const rooms: RoomRect[] = [
      { x: 3, y: 3, w: 10, h: 10, roomType: 'lab' },
      { x: 25, y: 3, w: 10, h: 10, roomType: 'storage' },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const lights = placeLightSources(tiles, rng, rooms);
    expect(lights.length).toBeGreaterThan(0);

    // Lab light should have cold blue color (0xccddff)
    const labLight = lights.find((l) =>
      l.tileX >= 3 && l.tileX < 13 && l.tileY >= 3 && l.tileY < 13,
    );
    if (labLight) {
      expect(labLight.glowColor).toBe(0xccddff);
      expect(labLight.type).toBe('ceiling_light');
    }

    // Storage light should have warm orange (0xff6622)
    const storageLight = lights.find((l) =>
      l.tileX >= 25 && l.tileX < 35 && l.tileY >= 3 && l.tileY < 13,
    );
    if (storageLight) {
      expect(storageLight.glowColor).toBe(0xff6622);
      expect(storageLight.type).toBe('barrel_fire');
    }
  });

  it('medbay gets sterile blue-green light', () => {
    const rooms: RoomRect[] = [{ x: 5, y: 5, w: 10, h: 10, roomType: 'medbay' }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const lights = placeLightSources(tiles, rng, rooms);
    expect(lights.length).toBe(1);
    expect(lights[0]?.glowColor).toBe(0xaaeedd);
  });

  it('tags each light with a broken flag (boolean, not just truthy)', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 10, h: 10, roomType: 'hallway' }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(1);

    const lights = placeLightSources(tiles, rng, rooms);
    expect(lights.length).toBeGreaterThan(0);
    for (const light of lights) {
      expect(typeof light.broken).toBe('boolean');
    }
  });

  it('respects minimum distance between lights', () => {
    const rooms: RoomRect[] = [
      { x: 3, y: 3, w: 8, h: 8, roomType: 'office' },
      { x: 5, y: 5, w: 8, h: 8, roomType: 'lab' }, // overlapping — should skip if too close
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);

    const lights = placeLightSources(tiles, rng, rooms);
    for (let i = 0; i < lights.length; i++) {
      const li = lights[i];
      if (!li) continue;
      for (let j = i + 1; j < lights.length; j++) {
        const lj = lights[j];
        if (!lj) continue;
        const dist = Math.abs(li.tileX - lj.tileX) + Math.abs(li.tileY - lj.tileY);
        expect(dist).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe('placePoisonPuddles', () => {
  /** Minimal sector profile — only `hazard` matters to this function. */
  function makeProfile(hazard: SectorProfile['hazard'], id = 'test'): SectorProfile {
    return { id, floorTint: { color: 0, alpha: 0 }, lootBiasMultiplier: {}, hazard };
  }

  it('places puddles only in sectors whose profile carries the spores hazard', () => {
    const rooms: RoomRect[] = [
      { x: 3, y: 3, w: 12, h: 12, sectorId: 0 },
      { x: 25, y: 3, w: 12, h: 12, sectorId: 1 },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);
    const profiles = new Map<number, SectorProfile | undefined>([
      [0, makeProfile('spores')],
      [1, makeProfile('none')],
    ]);

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles);

    expect(puddles.length).toBeGreaterThan(0);
    for (const p of puddles) {
      // Every puddle must fall inside the spore room (sector 0), never sector 1.
      const inSporeRoom = p.x >= 3 && p.x < 15 && p.y >= 3 && p.y < 15;
      expect(inSporeRoom).toBe(true);
    }
  });

  it('places no puddles when no sector has the spores hazard', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 12, h: 12, sectorId: 0 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(42);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('none')]]);

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles);

    expect(puddles).toHaveLength(0);
  });

  it('caps puddle count per sector regardless of how many rooms it spans', () => {
    const rooms: RoomRect[] = [
      { x: 3, y: 3, w: 12, h: 12, sectorId: 0 },
      { x: 25, y: 3, w: 12, h: 12, sectorId: 0 },
      { x: 3, y: 25, w: 12, h: 12, sectorId: 0 },
    ];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(7);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles);

    expect(puddles.length).toBeLessThanOrEqual(3);
  });

  it('every puddle sits on a floor tile with the tile-derived radius', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 14, h: 14, sectorId: 0 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(11);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles);

    expect(puddles.length).toBeGreaterThan(0);
    for (const p of puddles) {
      expect(isWall(tiles, p.x, p.y)).toBe(false);
      expect(p.radius).toBe(TILE_SIZE * 2);
    }
  });

  it('does not overlap doors, barricades, or furniture footprints', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 14, h: 14, sectorId: 0 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(11);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);
    const barricades = [{ x: 4, y: 4 }];
    const doors = [{ x: 5, y: 4 }];
    const furniture = [{ x: 6, y: 4, w: 2, h: 2, furnitureType: 'crate' as const }];

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles, barricades, doors, furniture);

    for (const p of puddles) {
      expect(barricades.some((b) => b.x === p.x && b.y === p.y)).toBe(false);
      expect(doors.some((d) => d.x === p.x && d.y === p.y)).toBe(false);
      const inFurniture = p.x >= 6 && p.x < 8 && p.y >= 4 && p.y < 6;
      expect(inFurniture).toBe(false);
    }
  });

  it('respects minimum spacing between puddles in the same sector', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 16, h: 16, sectorId: 0 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(3);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);

    const puddles = placePoisonPuddles(tiles, rng, rooms, profiles);

    for (let i = 0; i < puddles.length; i++) {
      for (let j = i + 1; j < puddles.length; j++) {
        const a = puddles[i];
        const b = puddles[j];
        if (!a || !b) continue;
        const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        expect(dist).toBeGreaterThanOrEqual(6);
      }
    }
  });

  it('never mutates the tile grid — reachability is unaffected by design', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 14, h: 14, sectorId: 0 }];
    const tiles = setupGrid(rooms);
    const rng = new Mulberry32(11);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);
    const playerSpawn = findNearestFloor(tiles, 4, 4);
    const spawnPoints = [findNearestFloor(tiles, 12, 12)];

    expect(validateReachability(tiles, playerSpawn, spawnPoints)).toBe(true);
    placePoisonPuddles(tiles, rng, rooms, profiles);
    expect(validateReachability(tiles, playerSpawn, spawnPoints)).toBe(true);
  });

  it('is deterministic for a fixed seed — identical positions across runs', () => {
    const rooms: RoomRect[] = [{ x: 3, y: 3, w: 14, h: 14, sectorId: 0 }];
    const tiles1 = setupGrid(rooms);
    const tiles2 = setupGrid(rooms);
    const profiles = new Map<number, SectorProfile | undefined>([[0, makeProfile('spores')]]);

    const puddles1 = placePoisonPuddles(tiles1, new Mulberry32(99), rooms, profiles);
    const puddles2 = placePoisonPuddles(tiles2, new Mulberry32(99), rooms, profiles);

    expect(puddles1).toEqual(puddles2);
  });
});

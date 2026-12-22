import { gameConfig } from '@shared/config';
import { TILE_SIZE } from '@shared/constants';
import type { LightSourceType } from '@shared/game/components/light-source';

import type { MapThemeId, SectorProfile } from '../themes';
import { THEMES } from '../themes';

import { isWall } from './grid';
import type { FurnitureItem, FurnitureType, Mulberry32, PortalPair, RoomRect, RoomType, TileGrid } from './types';
import { MAP_HEIGHT, MAP_WIDTH } from './types';
import { findNearestFloor, validateReachability } from './validation';

/** Light source placement data from map generation. */
interface MapLightSource {
  tileX: number;
  tileY: number;
  type: LightSourceType;
  radius: number;
  interactable: boolean;
  flicker: number;
  glowColor: number;
  /** True when this light was rolled as "broken" (heavy flicker, sparks at runtime). */
  broken: boolean;
}

/** Place 2x2 cover blocks in large rooms (~60% chance per room). */
export function placeCoverBlocks(
  tiles: TileGrid,
  rooms: RoomRect[],
  rng: Mulberry32,
): { x: number; y: number }[] {
  const covers: { x: number; y: number }[] = [];

  for (const room of rooms) {
    if (room.w < 8 || room.h < 8) continue;
    if (!rng.chance(0.6)) continue;

    const count = rng.nextInt(1, 2);
    for (let i = 0; i < count; i++) {
      const cx = rng.nextInt(room.x + 2, room.x + room.w - 3);
      const cy = rng.nextInt(room.y + 2, room.y + room.h - 3);

      const r1 = tiles[cy];
      const r2 = tiles[cy + 1];
      if (r1) { r1[cx] = 1; r1[cx + 1] = 1; }
      if (r2) { r2[cx] = 1; r2[cx + 1] = 1; }
      covers.push({ x: cx, y: cy });
    }
  }

  return covers;
}

/** Room-type to furniture pool mapping. Each entry: [type, width, height, weight]. */
const FURNITURE_POOLS: Record<string, { type: FurnitureType; w: number; h: number; weight: number }[]> = {
  storage: [
    { type: 'crate', w: 1, h: 1, weight: 3 },
    { type: 'shelf', w: 2, h: 1, weight: 2 },
    { type: 'shelf', w: 1, h: 2, weight: 2 },
  ],
  lab: [
    { type: 'lab_bench', w: 2, h: 1, weight: 3 },
    { type: 'lab_bench', w: 1, h: 2, weight: 2 },
    { type: 'equipment', w: 1, h: 1, weight: 2 },
  ],
  office: [
    { type: 'desk', w: 2, h: 1, weight: 3 },
    { type: 'desk', w: 1, h: 2, weight: 2 },
    { type: 'filing_cabinet', w: 1, h: 1, weight: 2 },
  ],
  armory: [
    { type: 'weapon_rack', w: 2, h: 1, weight: 3 },
    { type: 'weapon_rack', w: 1, h: 2, weight: 2 },
    { type: 'ammo_crate', w: 1, h: 1, weight: 2 },
  ],
  medbay: [
    { type: 'medical_bed', w: 2, h: 1, weight: 3 },
    { type: 'medical_bed', w: 1, h: 2, weight: 2 },
    { type: 'supply_cabinet', w: 1, h: 1, weight: 2 },
  ],
  hallway: [
    { type: 'vending_machine', w: 1, h: 1, weight: 1 },
  ],
};

/**
 * Place room-type-specific furniture inside rooms.
 *
 * Rules:
 * - Furniture is placed against walls (adjacent to at least 1 wall tile)
 * - 2-tile padding from room edges to keep movement space
 * - Furniture tiles become walls in the tile grid
 * - Hallways get 0-1 items, small rooms 1-2, large rooms 2-4
 * - No furniture overlaps or blocks the only path through a room
 */
export function placeFurniture(
  tiles: TileGrid,
  rooms: RoomRect[],
  rng: Mulberry32,
): FurnitureItem[] {
  const furniture: FurnitureItem[] = [];

  for (const room of rooms) {
    const pool = FURNITURE_POOLS[room.roomType ?? 'storage'];
    if (!pool) continue;

    const area = room.w * room.h;
    let maxItems: number;
    if (room.roomType === 'hallway') {
      maxItems = rng.chance(0.3) ? 1 : 0;
    } else if (area < 36) {
      maxItems = rng.nextInt(1, 2);
    } else {
      maxItems = rng.nextInt(2, 4);
    }

    let placed = 0;
    const attempts = maxItems * 10;

    for (let attempt = 0; attempt < attempts && placed < maxItems; attempt++) {
      // Pick random furniture from pool by weight
      const totalWeight = pool.reduce((s, p) => s + p.weight, 0);
      let roll = rng.next() * totalWeight;
      let pick = pool[0];
      for (const entry of pool) {
        roll -= entry.weight;
        if (roll <= 0) { pick = entry; break; }
      }
      if (!pick) continue;

      // Pick a random position inside room (can be at room edge = adjacent to wall)
      const maxX = room.x + room.w - pick.w;
      const maxY = room.y + room.h - pick.h;
      const minX = room.x;
      const minY = room.y;
      if (maxX < minX || maxY < minY) continue;

      const fx = rng.nextInt(minX, maxX);
      const fy = rng.nextInt(minY, maxY);

      // Check all tiles are floor
      let allFloor = true;
      for (let dy = 0; dy < pick.h && allFloor; dy++) {
        for (let dx = 0; dx < pick.w && allFloor; dx++) {
          if (isWall(tiles, fx + dx, fy + dy)) allFloor = false;
        }
      }
      if (!allFloor) continue;

      // Must be adjacent to at least 1 wall (placed against a wall)
      let nearWall = false;
      for (let dy = 0; dy < pick.h && !nearWall; dy++) {
        for (let dx = 0; dx < pick.w && !nearWall; dx++) {
          const px = fx + dx;
          const py = fy + dy;
          if (isWall(tiles, px - 1, py) || isWall(tiles, px + 1, py) ||
              isWall(tiles, px, py - 1) || isWall(tiles, px, py + 1)) {
            nearWall = true;
          }
        }
      }
      if (!nearWall) continue;

      // Tentatively place: set tiles to wall
      for (let dy = 0; dy < pick.h; dy++) {
        for (let dx = 0; dx < pick.w; dx++) {
          const row = tiles[fy + dy];
          if (row) row[fx + dx] = 1;
        }
      }

      // Verify no adjacent floor tile becomes isolated (0 floor neighbors)
      let createsIsolation = false;
      for (let dy = -1; dy <= pick.h && !createsIsolation; dy++) {
        for (let dx = -1; dx <= pick.w && !createsIsolation; dx++) {
          if (dx >= 0 && dx < pick.w && dy >= 0 && dy < pick.h) continue; // skip furniture tiles
          const nx = fx + dx;
          const ny = fy + dy;
          if (isWall(tiles, nx, ny)) continue; // already a wall, fine
          const neighbors =
            (!isWall(tiles, nx - 1, ny) ? 1 : 0) +
            (!isWall(tiles, nx + 1, ny) ? 1 : 0) +
            (!isWall(tiles, nx, ny - 1) ? 1 : 0) +
            (!isWall(tiles, nx, ny + 1) ? 1 : 0);
          if (neighbors < 1) createsIsolation = true;
        }
      }

      if (createsIsolation) {
        // Rollback
        for (let dy = 0; dy < pick.h; dy++) {
          for (let dx = 0; dx < pick.w; dx++) {
            const row = tiles[fy + dy];
            if (row) row[fx + dx] = 0;
          }
        }
        continue;
      }

      furniture.push({ x: fx, y: fy, w: pick.w, h: pick.h, furnitureType: pick.type });
      placed++;
    }
  }

  return furniture;
}

/** Place 4-8 zombie spawn points distributed across map quadrants + edges. */
export function placeSpawnPoints(
  tiles: TileGrid,
  rng: Mulberry32,
  rooms: RoomRect[],
): { x: number; y: number }[] {
  const spawns: { x: number; y: number }[] = [];

  const midX = Math.floor(MAP_WIDTH / 2);
  const midY = Math.floor(MAP_HEIGHT / 2);
  const quadrants = [
    { minX: 1, maxX: midX - 1, minY: 1, maxY: midY - 1 },           // top-left
    { minX: midX, maxX: MAP_WIDTH - 2, minY: 1, maxY: midY - 1 },    // top-right
    { minX: 1, maxX: midX - 1, minY: midY, maxY: MAP_HEIGHT - 2 },   // bottom-left
    { minX: midX, maxX: MAP_WIDTH - 2, minY: midY, maxY: MAP_HEIGHT - 2 }, // bottom-right
  ];

  for (const q of quadrants) {
    const qRooms = rooms.filter((r) => {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      return cx >= q.minX && cx <= q.maxX && cy >= q.minY && cy <= q.maxY;
    });

    if (qRooms.length > 0) {
      const room = qRooms[rng.nextInt(0, qRooms.length - 1)];
      if (!room) continue;
      const edge = rng.nextInt(0, 3);
      let sx: number, sy: number;
      if (edge === 0) {
        sx = rng.nextInt(room.x + 1, room.x + room.w - 2);
        sy = room.y;
      } else if (edge === 1) {
        sx = room.x + room.w - 1;
        sy = rng.nextInt(room.y + 1, room.y + room.h - 2);
      } else if (edge === 2) {
        sx = rng.nextInt(room.x + 1, room.x + room.w - 2);
        sy = room.y + room.h - 1;
      } else {
        sx = room.x;
        sy = rng.nextInt(room.y + 1, room.y + room.h - 2);
      }
      spawns.push({ x: sx, y: sy });
    } else {
      const cx = Math.floor((q.minX + q.maxX) / 2);
      const cy = Math.floor((q.minY + q.maxY) / 2);
      spawns.push(findNearestFloor(tiles, cx, cy));
    }
  }

  // Add up to 4 more along edges
  const edgePositions = [
    { x: Math.floor(MAP_WIDTH / 2), y: 2 },
    { x: MAP_WIDTH - 3, y: Math.floor(MAP_HEIGHT / 2) },
    { x: Math.floor(MAP_WIDTH / 2), y: MAP_HEIGHT - 3 },
    { x: 2, y: Math.floor(MAP_HEIGHT / 2) },
  ];

  for (const pos of edgePositions) {
    if (spawns.length >= 8) break;
    const floor = findNearestFloor(tiles, pos.x, pos.y);
    const tooClose = spawns.some((s) => Math.abs(s.x - floor.x) + Math.abs(s.y - floor.y) < 10);
    if (!tooClose) {
      spawns.push(floor);
    }
  }

  return spawns;
}

/** Place 2-4 barricades at chokepoints, ensuring all spawns remain reachable. */
export function placeBarricades(
  tiles: TileGrid,
  rng: Mulberry32,
  _rooms: RoomRect[],
  playerSpawn: { x: number; y: number },
  spawnPoints: { x: number; y: number }[],
): { x: number; y: number }[] {
  const barricades: { x: number; y: number }[] = [];
  const candidates: { x: number; y: number; score: number }[] = [];

  for (let y = 2; y < MAP_HEIGHT - 2; y++) {
    for (let x = 2; x < MAP_WIDTH - 2; x++) {
      if (isWall(tiles, x, y)) continue;
      if (Math.abs(x - playerSpawn.x) + Math.abs(y - playerSpawn.y) < 6) continue;

      const leftFree = !isWall(tiles, x - 1, y);
      const rightFree = !isWall(tiles, x + 1, y);
      const topFree = !isWall(tiles, x, y - 1);
      const botFree = !isWall(tiles, x, y + 1);

      // True corridor: exactly 2 opposite floor neighbors (left+right or top+bottom).
      // These are the best barricade chokepoints — placing a barricade here blocks a passage.
      const isHCorridor = leftFree && rightFree && !topFree && !botFree;
      const isVCorridor = !leftFree && !rightFree && topFree && botFree;
      const isCorridor = isHCorridor || isVCorridor;

      // Also accept T-junctions (3 floor neighbors) as fallback chokepoints.
      const floorNeighbors = (leftFree ? 1 : 0) + (rightFree ? 1 : 0) + (topFree ? 1 : 0) + (botFree ? 1 : 0);
      if (!isCorridor && floorNeighbors !== 3) continue;

      // Corridors score better (lower) than T-junctions.
      const dist = Math.abs(x - MAP_WIDTH / 2) + Math.abs(y - MAP_HEIGHT / 2);
      candidates.push({ x, y, score: dist + (isCorridor ? 0 : 50) });
    }
  }

  rng.shuffle(candidates);
  candidates.sort((a, b) => Math.abs(a.score - 12) - Math.abs(b.score - 12));

  const target = rng.nextInt(2, 4);
  for (const c of candidates) {
    if (barricades.length >= target) break;

    const tooClose = barricades.some((b) => Math.abs(b.x - c.x) + Math.abs(b.y - c.y) < 6);
    if (tooClose) continue;

    const row = tiles[c.y];
    if (!row) continue;

    // Wall this candidate AND all previously accepted barricades for cumulative check (#304)
    row[c.x] = 1;
    for (const b of barricades) {
      const bRow = tiles[b.y];
      if (bRow) bRow[b.x] = 1;
    }

    const stillReachable = validateReachability(tiles, playerSpawn, spawnPoints);

    // Restore all to floor (barricades are logical, not grid walls)
    row[c.x] = 0;
    for (const b of barricades) {
      const bRow = tiles[b.y];
      if (bRow) bRow[b.x] = 0;
    }

    if (stillReachable) {
      barricades.push({ x: c.x, y: c.y });
    }
  }

  return barricades;
}

/** Minimum Manhattan tile distance a new barrel anchor/cluster must keep from existing ones. */
const BARREL_MIN_SPACING = 8;

/**
 * Cluster-chance multipliers biasing clusters toward storage rooms (primary
 * target) and hallways (secondary target) — every other room type uses the
 * base `explosiveBarrel.clusterChance` unmodified.
 */
const CLUSTER_STORAGE_BIAS_MULTIPLIER = 2;
const CLUSTER_HALLWAY_BIAS_MULTIPLIER = 1.4;

/** Orthogonal neighbour offsets used to grow a barrel cluster outward from its anchor. */
const NEIGHBOR_OFFSETS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 },
];

/**
 * Place 3-5 explosive barrel anchors in rooms. Each anchor may roll into a
 * small cluster of `clusterMin`..`clusterMax` barrels (config-driven) instead
 * of staying solo — clusters are biased toward storage rooms, then hallways.
 *
 * Strategy:
 * - Anchor must be on a floor tile, inside a room (not a corridor)
 * - Adjacent to at least 1 wall (near room edges for tactical value)
 * - Minimum 8 Manhattan distance from player spawn (explosion safe zone)
 * - Minimum 8 Manhattan distance between anchors/clusters — cluster members
 *   are exempt from this rule relative to each other, but the cluster as a
 *   whole still respects it against every other barrel/cluster
 * - Must not overlap doors or barricades (tracked explicitly — unlike walls,
 *   those don't mutate the tile grid, so `isWall()` alone can't see them)
 * - Does NOT block movement or the NavGrid (barrels sit on floor tiles,
 *   no collider component), so reachability is unaffected by design
 */
export function placeExplosiveBarrels(
  tiles: TileGrid,
  rng: Mulberry32,
  rooms: RoomRect[],
  playerSpawn: { x: number; y: number },
  barricades: { x: number; y: number }[] = [],
  doors: { x: number; y: number }[] = [],
): { x: number; y: number }[] {
  const barrels: { x: number; y: number }[] = [];
  const occupied = new Set<string>();
  for (const b of barricades) occupied.add(`${String(b.x)},${String(b.y)}`);
  for (const d of doors) occupied.add(`${String(d.x)},${String(d.y)}`);

  // Collect candidates: floor tiles inside rooms, adjacent to a wall, tagged
  // with their room type so cluster bias can read it later.
  const candidates: { x: number; y: number; roomType?: RoomType }[] = [];
  for (const room of rooms) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
        if (isWall(tiles, x, y)) continue;
        if (occupied.has(`${String(x)},${String(y)}`)) continue;
        // Safe distance must exceed explosion radius (~200px = 12.5 tiles)
        if (Math.abs(x - playerSpawn.x) + Math.abs(y - playerSpawn.y) < 14) continue;

        // Must be adjacent to exactly 1-2 walls (near room edges),
        // but not a narrow passage (must have ≥ 2 open neighbours).
        let wallCount = 0;
        if (isWall(tiles, x - 1, y)) wallCount++;
        if (isWall(tiles, x + 1, y)) wallCount++;
        if (isWall(tiles, x, y - 1)) wallCount++;
        if (isWall(tiles, x, y + 1)) wallCount++;

        if (wallCount >= 1 && wallCount <= 2 && (4 - wallCount) >= 2) {
          candidates.push({ x, y, roomType: room.roomType });
        }
      }
    }
  }

  rng.shuffle(candidates);

  const target = rng.nextInt(3, 5);
  for (const c of candidates) {
    if (barrels.length >= target) break;
    if (occupied.has(`${String(c.x)},${String(c.y)}`)) continue; // claimed by an earlier cluster's member

    const tooClose = barrels.some((b) => Math.abs(b.x - c.x) + Math.abs(b.y - c.y) < BARREL_MIN_SPACING);
    if (tooClose) continue;

    barrels.push({ x: c.x, y: c.y });
    occupied.add(`${String(c.x)},${String(c.y)}`);

    // Bias clustering toward storage rooms (primary), then hallways (secondary).
    const biasMultiplier =
      c.roomType === 'storage' ? CLUSTER_STORAGE_BIAS_MULTIPLIER :
      c.roomType === 'hallway' ? CLUSTER_HALLWAY_BIAS_MULTIPLIER : 1;
    const clusterRoll = Math.min(1, gameConfig.explosiveBarrel.clusterChance * biasMultiplier);
    if (!rng.chance(clusterRoll)) continue;

    // Grow a cluster: clusterMin..clusterMax barrels TOTAL (anchor + neighbours).
    const clusterSize = rng.nextInt(gameConfig.explosiveBarrel.clusterMin, gameConfig.explosiveBarrel.clusterMax);
    const wantedExtra = clusterSize - 1;
    if (wantedExtra <= 0) continue;

    const clusterKeys = new Set<string>([`${String(c.x)},${String(c.y)}`]);
    const neighbors = NEIGHBOR_OFFSETS.map((o) => ({ x: c.x + o.dx, y: c.y + o.dy }));
    rng.shuffle(neighbors);

    let added = 0;
    for (const n of neighbors) {
      if (added >= wantedExtra) break;
      if (isWall(tiles, n.x, n.y)) continue;
      const nKey = `${String(n.x)},${String(n.y)}`;
      if (occupied.has(nKey)) continue;

      // Cluster members are exempt from the spacing rule against each other,
      // but the cluster as a whole must still keep it against OTHER barrels.
      const tooCloseToOthers = barrels.some((b) => {
        if (clusterKeys.has(`${String(b.x)},${String(b.y)}`)) return false;
        return Math.abs(b.x - n.x) + Math.abs(b.y - n.y) < BARREL_MIN_SPACING;
      });
      if (tooCloseToOthers) continue;

      barrels.push({ x: n.x, y: n.y });
      occupied.add(nKey);
      clusterKeys.add(nKey);
      added++;
    }
  }

  return barrels;
}

/**
 * Place 2-4 interactive doors at corridor chokepoints.
 *
 * Strategy (same chokepoint detection as barricades):
 * - True corridor: exactly 2 opposite floor neighbors (H or V)
 * - Avoid positions already used by barricades or other doors
 * - Minimum 8 Manhattan distance from player spawn
 * - Minimum 6 Manhattan distance between doors
 * - Reachability: doors are passable when open, so NO wall-temp check needed
 */
/**
 * Detect a 3-wide East-West corridor that can be blocked by a vertical door slice.
 * The door tiles are at (x, y-1), (x, y), (x, y+1) — all floor.
 * Blocked above and below (y-2, y+2 are walls) so nothing can pass around.
 * Corridor continues left AND right (floor on both sides).
 */
/**
 * Detect a 3-wide corridor chokepoint along one axis.
 *
 * @param axis 'H' = East-West corridor (door tiles span vertically), 'V' = North-South (span horizontally)
 *
 * For H: the 3 door tiles are (x, y-1), (x, y), (x, y+1) with walls at y-2/y+2.
 * For V: the 3 door tiles are (x-1, y), (x, y), (x+1, y) with walls at x-2/x+2.
 */
function is3WideChokepoint(tiles: TileGrid, x: number, y: number, axis: 'H' | 'V'): boolean {
  // perpendicular offsets: for H corridor the 3 tiles differ in y; for V they differ in x
  const p = (d: number) => (axis === 'H' ? { x, y: y + d } : { x: x + d, y });
  // parallel offsets: for H the corridor flows in x; for V in y
  const a = (d: number) => (axis === 'H' ? { x: x + d, y } : { x, y: y + d });

  // 3 center tiles must all be floor
  if (isWall(tiles, p(-1).x, p(-1).y) || isWall(tiles, x, y) || isWall(tiles, p(1).x, p(1).y)) return false;
  // Bounded on both perpendicular sides
  if (!isWall(tiles, p(-2).x, p(-2).y) || !isWall(tiles, p(2).x, p(2).y)) return false;
  // Corridor flows in both parallel directions (all 3 tiles open)
  const fwd = !isWall(tiles, a(1).x + (p(-1).x - x), a(1).y + (p(-1).y - y))
           && !isWall(tiles, a(1).x, a(1).y)
           && !isWall(tiles, a(1).x + (p(1).x - x), a(1).y + (p(1).y - y));
  const bwd = !isWall(tiles, a(-1).x + (p(-1).x - x), a(-1).y + (p(-1).y - y))
           && !isWall(tiles, a(-1).x, a(-1).y)
           && !isWall(tiles, a(-1).x + (p(1).x - x), a(-1).y + (p(1).y - y));
  return fwd && bwd;
}

/** Toggle a list of tiles between solid (1) and floor (0) in place. */
function setTilesSolid(tiles: TileGrid, list: { x: number; y: number }[], solid: boolean): void {
  for (const t of list) {
    const row = tiles[t.y];
    if (row) row[t.x] = solid ? 1 : 0;
  }
}

export function placeDoors(
  tiles: TileGrid,
  rng: Mulberry32,
  playerSpawn: { x: number; y: number },
  barricades: { x: number; y: number }[],
  spawnPoints: { x: number; y: number }[],
): { x: number; y: number }[] {
  const occupied = new Set(barricades.map((b) => `${String(b.x)},${String(b.y)}`));

  /** A door group: 3 tiles that together block a full 3-wide corridor. */
  type DoorGroup = { tiles: { x: number; y: number }[]; cx: number; cy: number };
  const groups: DoorGroup[] = [];
  const groupCenters = new Set<string>();

  for (let y = 2; y < MAP_HEIGHT - 2; y++) {
    for (let x = 2; x < MAP_WIDTH - 2; x++) {
      const distToSpawn = Math.abs(x - playerSpawn.x) + Math.abs(y - playerSpawn.y);
      if (distToSpawn < 8) continue;

      // Detect 3-wide H cross-section (doors at (x, y-1), (x, y), (x, y+1))
      if (y >= 3 && y <= MAP_HEIGHT - 3 && is3WideChokepoint(tiles, x, y, 'H')) {
        const groupTiles = [{ x, y: y - 1 }, { x, y }, { x, y: y + 1 }];
        const key = `${String(x)},${String(y)}`;
        if (!groupCenters.has(key) && !groupTiles.some((t) => occupied.has(`${String(t.x)},${String(t.y)}`))) {
          groups.push({ tiles: groupTiles, cx: x, cy: y });
          groupCenters.add(key);
        }
      }

      // Detect 3-wide V cross-section (doors at (x-1, y), (x, y), (x+1, y))
      if (x >= 3 && x <= MAP_WIDTH - 3 && is3WideChokepoint(tiles, x, y, 'V')) {
        const groupTiles = [{ x: x - 1, y }, { x, y }, { x: x + 1, y }];
        const key = `${String(x)},${String(y)}`;
        if (!groupCenters.has(key) && !groupTiles.some((t) => occupied.has(`${String(t.x)},${String(t.y)}`))) {
          groups.push({ tiles: groupTiles, cx: x, cy: y });
          groupCenters.add(key);
        }
      }
    }
  }

  rng.shuffle(groups);

  const target = rng.nextInt(2, 4);
  const selectedGroups: DoorGroup[] = [];

  // A door group blocks a full 3-wide corridor, and a corridor is often the only
  // connection between two parts of the map. Placing one unchecked can therefore
  // partition the level — which is exactly what happened: the generator's
  // reachability pass runs BEFORE doors exist and treats 'D' as passable, while the
  // runtime NavGrid is built from `forEachSolid()`, and that INCLUDES doors. The map
  // validated as connected and was not, so half a horde plus the boss could sit
  // behind a door nobody could reach, and a wave only ends when no zombie is alive.
  // Measured on seed 4242: 3 of 7 spawn points routable (#621).
  //
  // So validate against the state a player actually meets at map start —
  // everything closed: intact barricades plus the doors chosen so far. Same
  // tentative-place / flood-fill / revert pattern `placeBarricades` already uses.
  setTilesSolid(tiles, barricades, true);

  for (const g of groups) {
    if (selectedGroups.length >= target) break;
    const tooClose = selectedGroups.some(
      (sg) => Math.abs(sg.cx - g.cx) + Math.abs(sg.cy - g.cy) < 6,
    );
    if (tooClose) continue;

    setTilesSolid(tiles, g.tiles, true);
    if (!validateReachability(tiles, playerSpawn, spawnPoints)) {
      setTilesSolid(tiles, g.tiles, false);
      continue;
    }

    selectedGroups.push(g);
    for (const t of g.tiles) occupied.add(`${String(t.x)},${String(t.y)}`);
  }

  // Restore the grid: door tiles stay floor here and become 'D' in
  // `tilesToTerrain`, so every later placement step (barrels, lights, puddles) sees
  // the same grid it saw before — no silent behaviour change for those.
  setTilesSolid(tiles, barricades, false);
  for (const g of selectedGroups) setTilesSolid(tiles, g.tiles, false);

  return selectedGroups.flatMap((g) => g.tiles);
}

/** Room-type light profiles: preferred type, glow color, radius range, flicker. */
const ROOM_LIGHT_PROFILES: Record<string, {
  type: LightSourceType;
  glowColor: number;
  radiusMin: number;
  radiusMax: number;
  flicker: number;
  interactable: boolean;
  /** Probability that a light spawns "broken" with heavy flicker. */
  brokenChance: number;
}> = {
  // Radii boosted ~45% (#591 Dark & Readable): local lights carry readability
  // so the global fog can stay dark. Hallways stay deliberately dimmer.
  storage: { type: 'barrel_fire', glowColor: 0xff6622, radiusMin: 116, radiusMax: 160, flicker: 0.6, interactable: false, brokenChance: 0.15 },
  lab: { type: 'ceiling_light', glowColor: 0xccddff, radiusMin: 130, radiusMax: 174, flicker: 0.1, interactable: true, brokenChance: 0.35 },
  office: { type: 'wall_lamp', glowColor: 0xffcc44, radiusMin: 109, radiusMax: 145, flicker: 0.25, interactable: true, brokenChance: 0.25 },
  armory: { type: 'ceiling_light', glowColor: 0xeeeeff, radiusMin: 123, radiusMax: 167, flicker: 0.15, interactable: true, brokenChance: 0.1 },
  medbay: { type: 'ceiling_light', glowColor: 0xaaeedd, radiusMin: 130, radiusMax: 174, flicker: 0.1, interactable: true, brokenChance: 0.2 },
  hallway: { type: 'wall_lamp', glowColor: 0xddaa44, radiusMin: 70, radiusMax: 100, flicker: 0.4, interactable: false, brokenChance: 0.5 },
};

/** Flicker level for a "broken" lamp — deterministic dropout look. */
const BROKEN_LAMP_FLICKER = 0.85;

/** Rooms at least this large (in tiles) may get a second light source. */
const SECOND_LIGHT_MIN_AREA = 48;

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- key 'storage' is always present in the literal above
const DEFAULT_LIGHT_PROFILE = ROOM_LIGHT_PROFILES['storage']!;

/**
 * Place room-type-aware light sources for atmosphere.
 *
 * Each room gets 1 light based on its room type profile (color, type, flicker).
 * Minimum 6 Manhattan distance between lights.
 */
export function placeLightSources(
  tiles: TileGrid,
  rng: Mulberry32,
  rooms: RoomRect[],
  themeId: MapThemeId = 'bunker',
  sectorProfiles?: ReadonlyMap<number, SectorProfile | undefined>,
): MapLightSource[] {
  const lights: MapLightSource[] = [];
  // Theme and sector recolour/rescale lights. Neither changes *where* they go
  // or how many rng draws happen, so placement stays layout-deterministic.
  const theme = THEMES[themeId];

  for (const room of rooms) {
    const roomType = room.roomType ?? 'storage';
    const profile = ROOM_LIGHT_PROFILES[roomType] ?? DEFAULT_LIGHT_PROFILE;
    const sector = room.sectorId !== undefined ? sectorProfiles?.get(room.sectorId) : undefined;
    // Precedence: sector > theme > room-type base
    const glowColor = sector?.lightColorOverride ?? theme.lightColorOverrides[roomType] ?? profile.glowColor;
    const radiusScale = sector?.lightRadiusScale ?? 1;
    const brokenChance = Math.min(1, profile.brokenChance + theme.lightBrokenChanceDelta);

    // Find a wall-adjacent floor tile inside the room.
    // Require exactly 1 wall neighbor so lights are "against the wall" but
    // never placed in narrow corridors or pinched corners.
    const candidates: { x: number; y: number }[] = [];
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        if (isWall(tiles, x, y)) continue;
        let wallCount = 0;
        if (isWall(tiles, x - 1, y)) wallCount++;
        if (isWall(tiles, x + 1, y)) wallCount++;
        if (isWall(tiles, x, y - 1)) wallCount++;
        if (isWall(tiles, x, y + 1)) wallCount++;
        // Exactly 1 wall side: light is flush with the wall but the tile has
        // 3 open neighbours — cannot be inside a wall or a 1-tile corridor.
        if (wallCount === 1) {
          candidates.push({ x, y });
        }
      }
    }

    if (candidates.length === 0) continue;

    rng.shuffle(candidates);

    // Large rooms may get a second light (min 8 Manhattan distance apart)
    const wantedLights = room.w * room.h >= SECOND_LIGHT_MIN_AREA && rng.chance(0.7) ? 2 : 1;
    let placed = 0;

    for (const c of candidates) {
      if (placed >= wantedLights) break;
      const tooClose = lights.some((l) => Math.abs(l.tileX - c.x) + Math.abs(l.tileY - c.y) < (placed > 0 ? 8 : 6));
      if (tooClose) continue;

      const broken = rng.chance(brokenChance);
      lights.push({
        tileX: c.x,
        tileY: c.y,
        type: profile.type,
        radius: Math.max(1, Math.round(rng.nextInt(profile.radiusMin, profile.radiusMax) * radiusScale)),
        interactable: profile.interactable,
        flicker: Math.min(1, (broken ? BROKEN_LAMP_FLICKER : profile.flicker) + theme.lightFlickerDelta),
        glowColor,
        broken,
      });
      placed++;
    }
  }

  return lights;
}

/** Puddle radius: spans two tiles across — a real "step in it" hazard footprint. */
const POISON_PUDDLE_RADIUS = TILE_SIZE * 2;
/** Puddles placed per sector whose profile carries the 'spores' hazard. */
const POISON_PUDDLES_PER_SECTOR = 3;
/** Minimum Manhattan tile distance between two puddles in the same sector. */
const POISON_PUDDLE_MIN_SPACING = 6;

/**
 * Place spore poison puddles inside sectors whose profile carries
 * `hazard: 'spores'` (see themes.ts). Puddles are floor-tile-only, avoid
 * doors/barricades/furniture footprints, and — like explosive barrels —
 * don't mutate the tile grid, so reachability is unaffected by design.
 *
 * Count is capped per sector (not per room) so a sector spanning several
 * rooms doesn't end up carpeted in puddles.
 */
export function placePoisonPuddles(
  tiles: TileGrid,
  rng: Mulberry32,
  rooms: RoomRect[],
  sectorProfiles: ReadonlyMap<number, SectorProfile | undefined>,
  barricades: { x: number; y: number }[] = [],
  doors: { x: number; y: number }[] = [],
  furniture: FurnitureItem[] = [],
): { x: number; y: number; radius: number }[] {
  const puddles: { x: number; y: number; radius: number }[] = [];

  const occupied = new Set<string>();
  for (const b of barricades) occupied.add(`${String(b.x)},${String(b.y)}`);
  for (const d of doors) occupied.add(`${String(d.x)},${String(d.y)}`);
  for (const f of furniture) {
    for (let dy = 0; dy < f.h; dy++) {
      for (let dx = 0; dx < f.w; dx++) {
        occupied.add(`${String(f.x + dx)},${String(f.y + dy)}`);
      }
    }
  }

  // Sectors carrying the 'spores' hazard, in stable order of first appearance.
  const sporeSectorIds: number[] = [];
  for (const room of rooms) {
    if (room.sectorId === undefined) continue;
    if (sporeSectorIds.includes(room.sectorId)) continue;
    if (sectorProfiles.get(room.sectorId)?.hazard === 'spores') {
      sporeSectorIds.push(room.sectorId);
    }
  }

  for (const sectorId of sporeSectorIds) {
    const sectorRooms = rooms.filter((r) => r.sectorId === sectorId);

    const candidates: { x: number; y: number }[] = [];
    for (const room of sectorRooms) {
      for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
        for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
          if (isWall(tiles, x, y)) continue;
          if (occupied.has(`${String(x)},${String(y)}`)) continue;
          candidates.push({ x, y });
        }
      }
    }

    rng.shuffle(candidates);

    let placed = 0;
    for (const c of candidates) {
      if (placed >= POISON_PUDDLES_PER_SECTOR) break;

      const tooClose = puddles.some(
        (p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < POISON_PUDDLE_MIN_SPACING,
      );
      if (tooClose) continue;

      puddles.push({ x: c.x, y: c.y, radius: POISON_PUDDLE_RADIUS });
      occupied.add(`${String(c.x)},${String(c.y)}`);
      placed++;
    }
  }

  return puddles;
}

/** Fewest / most portal pairs a map gets. */
const PORTAL_PAIRS_MIN = 1;
const PORTAL_PAIRS_MAX = 2;
/**
 * Minimum Manhattan tile distance between the two ends of one pair.
 *
 * This is a *game feel* floor — a shortcut has to be worth walking into. The
 * multiplayer snap requirement (see `PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR`) is
 * already guaranteed structurally by the different-rooms rule, so don't read
 * this constant as the thing protecting it.
 */
export const PORTAL_MIN_PAIR_DISTANCE = 12;
/**
 * Hard floor, in pixels, that a pair's Euclidean separation must clear.
 *
 * In multiplayer the hop reaches the client as a position delta, and
 * `state-sync.ts` only *snaps* the local player above its
 * `CORRECTION_SNAP_THRESHOLD` — below that it lerps over 100 ms, which renders
 * as a slide straight through the walls in between. Two ends in different rooms
 * are at least ~3 tiles apart, so the rule holds by construction; this constant
 * exists so `portal-placement.test.ts` can assert the *rule* against the real
 * threshold rather than only observing that generated maps happen to clear it.
 */
export const PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR = 96;
/** Minimum Manhattan tile distance to any other portal tile. */
const PORTAL_MIN_SPACING = 8;
/**
 * Minimum Manhattan tile distance to a door.
 *
 * 3 tiles = 96 px > the 64 px interact range shared by doors, containers and
 * portals, so a single `[E]` press can never be ambiguous between two of them.
 */
export const PORTAL_MIN_DOOR_DISTANCE = 3;
/** Minimum Manhattan tile distance to the player spawn and to every zombie spawn point. */
export const PORTAL_MIN_SPAWN_DISTANCE = 6;
/**
 * A portal end must have at least this many open orthogonal neighbours.
 *
 * Keeps a portal out of a dead-end nook that furniture or a cover block carved
 * out of a room interior. Measured over 90 generated maps (30 seeds × 3 themes)
 * this filter rejected **nothing** — real layouts rarely produce such a nook —
 * so it is exercised by a constructed grid in `portal-placement.test.ts` rather
 * than left as unverified safety theatre.
 */
const PORTAL_MIN_OPEN_NEIGHBOURS = 2;

/** Count open (non-wall) orthogonal neighbours of a tile. */
function openNeighbourCount(tiles: TileGrid, x: number, y: number): number {
  let open = 0;
  if (!isWall(tiles, x + 1, y)) open++;
  if (!isWall(tiles, x - 1, y)) open++;
  if (!isWall(tiles, x, y + 1)) open++;
  if (!isWall(tiles, x, y - 1)) open++;
  return open;
}

/** Manhattan tile distance. */
function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** Straight-line distance between two tile centres, in pixels. */
function euclideanPx(ax: number, ay: number, bx: number, by: number): number {
  const dx = (ax - bx) * TILE_SIZE;
  const dy = (ay - by) * TILE_SIZE;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Place 1–2 pairs of linked player-only shortcuts ("maintenance shafts").
 *
 * Like `placePoisonPuddles` and `placeExplosiveBarrels`, this **never mutates
 * the tile grid**. That is the whole safety argument: the map's connectivity is
 * decided before portals exist and stays decided, so no flood-fill, no
 * `validateReachability` and no A* needs to know about them. Zombies ignore
 * portals entirely, which also keeps them clear of the pathfinding softlocks
 * that #616/#621 were about.
 *
 * Both ends of a pair sit in **different rooms** — a shortcut inside one room
 * would be pointless — and every end is a floor tile with at least two open
 * neighbours, so a portal is never wedged into a dead-end nook.
 *
 * Runs on its own PRNG stream (see map-generator/index.ts): drawing from the
 * main stream here would shift every later draw and silently relocate the
 * puddles, lights and doors of every existing seed.
 */
export function placePortals(
  tiles: TileGrid,
  rng: Mulberry32,
  rooms: RoomRect[],
  playerSpawn: { x: number; y: number },
  spawnPoints: readonly { x: number; y: number }[],
  doors: readonly { x: number; y: number }[],
  furniture: readonly FurnitureItem[] = [],
  blockedTiles: readonly { x: number; y: number }[] = [],
): PortalPair[] {
  const occupied = new Set<string>();
  for (const d of doors) occupied.add(`${String(d.x)},${String(d.y)}`);
  for (const t of blockedTiles) occupied.add(`${String(t.x)},${String(t.y)}`);
  for (const f of furniture) {
    for (let dy = 0; dy < f.h; dy++) {
      for (let dx = 0; dx < f.w; dx++) {
        occupied.add(`${String(f.x + dx)},${String(f.y + dy)}`);
      }
    }
  }

  // Candidate ends, tagged with their room index so a pair can require two
  // different rooms. Room interiors only (inset by 1), as for puddles.
  const candidates: { x: number; y: number; room: number }[] = [];
  for (let roomIndex = 0; roomIndex < rooms.length; roomIndex++) {
    const room = rooms[roomIndex];
    if (!room) continue;
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
        if (isWall(tiles, x, y)) continue;
        if (occupied.has(`${String(x)},${String(y)}`)) continue;
        if (openNeighbourCount(tiles, x, y) < PORTAL_MIN_OPEN_NEIGHBOURS) continue;
        if (manhattan(x, y, playerSpawn.x, playerSpawn.y) < PORTAL_MIN_SPAWN_DISTANCE) continue;
        if (spawnPoints.some((sp) => manhattan(x, y, sp.x, sp.y) < PORTAL_MIN_SPAWN_DISTANCE)) continue;
        if (doors.some((d) => manhattan(x, y, d.x, d.y) < PORTAL_MIN_DOOR_DISTANCE)) continue;
        candidates.push({ x, y, room: roomIndex });
      }
    }
  }

  rng.shuffle(candidates);

  const pairs: PortalPair[] = [];
  const placedEnds: { x: number; y: number }[] = [];
  const wantPairs = rng.nextInt(PORTAL_PAIRS_MIN, PORTAL_PAIRS_MAX);

  const farEnoughFromPlaced = (x: number, y: number): boolean =>
    placedEnds.every((e) => manhattan(x, y, e.x, e.y) >= PORTAL_MIN_SPACING);

  for (const a of candidates) {
    if (pairs.length >= wantPairs) break;
    if (!farEnoughFromPlaced(a.x, a.y)) continue;

    const b = candidates.find(
      (c) =>
        c.room !== a.room &&
        manhattan(a.x, a.y, c.x, c.y) >= PORTAL_MIN_PAIR_DISTANCE &&
        euclideanPx(a.x, a.y, c.x, c.y) >= PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR &&
        farEnoughFromPlaced(c.x, c.y),
    );
    if (!b) continue;

    pairs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    placedEnds.push({ x: a.x, y: a.y }, { x: b.x, y: b.y });
  }

  return pairs;
}

import { TILE_SIZE } from '@shared/constants';
import { findPath } from '@shared/game/pathfinding/astar';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { generateMap } from '@shared/map/map-generator';
import { TileMap } from '@shared/map/tile-map';
import { describe, expect, it } from 'vitest';

/**
 * Guard for #621: the map must be traversable with every door CLOSED.
 *
 * The generator used to validate reachability before doors existed, and its
 * flood-fill treats `'D'` as passable. The runtime NavGrid is built from
 * `tileMap.forEachSolid()`, and that INCLUDES door tiles — so a closed door is a
 * wall for A*. The map therefore validated as connected while being partitioned at
 * map start. Consequence: half a horde and the boss could sit behind a door nobody
 * could route to, and a wave only ends when no zombie is alive.
 *
 * This asserts through the same NavGrid the game uses, not through the generator's
 * own flood-fill — otherwise the test would share the bug's blind spot.
 */
function navGridFor(map: TileMap): NavGrid {
  const nav = new NavGrid(map.width, map.height);
  map.forEachSolid((x, y) => {
    nav.setWalkable(x, y, false);
  });
  return nav;
}

function unroutableSpawnPoints(seed: number, theme?: 'bunker' | 'lab' | 'hive'): number {
  const data = theme === undefined ? generateMap(seed) : generateMap(seed, theme);
  const map = new TileMap(data);
  const nav = navGridFor(map);
  const from = {
    x: Math.floor(map.playerSpawn.x / TILE_SIZE),
    y: Math.floor(map.playerSpawn.y / TILE_SIZE),
  };
  return data.spawnPoints.filter((sp) => !findPath(nav, from.x, from.y, sp.x, sp.y).found).length;
}

describe('door placement keeps the map traversable while closed (#621)', () => {
  it('routes to every spawn point on the seed that used to partition (4242)', () => {
    // Measured before the fix: 3 of 7 spawn points routable, 9 doors placed. The boss
    // never died there on ANY boss wave — not because the fight was hard, but because
    // it was unreachable.
    expect(unroutableSpawnPoints(4242)).toBe(0);
  });

  it('routes to every spawn point across a 60-seed sweep', () => {
    const broken: { seed: number; unroutable: number }[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const unroutable = unroutableSpawnPoints(seed);
      if (unroutable > 0) broken.push({ seed, unroutable });
    }
    expect(broken, `seeds with unroutable spawn points: ${JSON.stringify(broken)}`).toEqual([]);
  });

  it('holds for every theme — doors are placed per generated layout', () => {
    const broken: { seed: number; theme: string }[] = [];
    for (const theme of ['bunker', 'lab', 'hive'] as const) {
      for (const seed of [4242, 1337, 9001, 777, 12345]) {
        if (unroutableSpawnPoints(seed, theme) > 0) broken.push({ seed, theme });
      }
    }
    expect(broken, `partitioned layouts: ${JSON.stringify(broken)}`).toEqual([]);
  });

  it('still places doors — the fix must not simply delete them', () => {
    // A "fix" that rejects every candidate would make this suite green and quietly
    // remove a whole map feature.
    let seedsWithDoors = 0;
    for (let seed = 1; seed <= 30; seed++) {
      if (generateMap(seed).doors.length > 0) seedsWithDoors++;
    }
    expect(seedsWithDoors).toBeGreaterThanOrEqual(20);
  });
});

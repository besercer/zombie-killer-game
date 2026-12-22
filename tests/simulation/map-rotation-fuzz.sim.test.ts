import { TileType } from '@shared/map/game-map-data';
import { themeForWave } from '@shared/map/themes';
import { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';
import { describe, expect, it } from 'vitest';

/**
 * Phase-2 V-Gate fuzz: 100 seeds × the three theme waves (1/10/20).
 *
 * Proves the two properties map rotation stands on:
 * 1. Determinism — mapDataForWave is a pure function of (seed code, wave).
 *    Server, host and late joiners rebuild without exchanging map data, so
 *    any nondeterminism here is a silent multiplayer desync.
 * 2. Reachability — every zombie spawn point can reach the player spawn on
 *    every generated map. A rotation onto a broken map would strand the wave.
 */

const SEED_COUNT = 100;
const THEME_WAVES = [1, 10, 20];

/** Deterministic seed codes — no RNG in the test itself. */
function seedCode(i: number): string {
  return `Z${String(i).padStart(5, '0')}`;
}

/** BFS from the player spawn; doors count as passable (they open). */
function reachableTiles(tileMap: TileMap): Set<number> {
  const start = tileMap.worldToTile(tileMap.playerSpawn.x, tileMap.playerSpawn.y);
  const visited = new Set<number>();
  const queue: { x: number; y: number }[] = [start];
  visited.add(start.y * tileMap.width + start.x);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      const key = ny * tileMap.width + nx;
      if (visited.has(key)) continue;
      if (tileMap.getTile(nx, ny) === TileType.WALL) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

describe('map rotation fuzz (100 seeds x waves 1/10/20)', () => {
  it('generates deterministic, correctly themed, fully reachable maps', () => {
    for (let i = 0; i < SEED_COUNT; i++) {
      const code = seedCode(i);
      for (const wave of THEME_WAVES) {
        const first = mapDataForWave(code, wave);
        const second = mapDataForWave(code, wave);

        // Determinism: byte-identical on repeat generation
        expect(JSON.stringify(second), `${code} wave ${String(wave)} not deterministic`)
          .toBe(JSON.stringify(first));

        // Theme contract
        expect(first.theme).toBe(themeForWave(wave));

        // Reachability: every spawn point reaches the player spawn
        const tileMap = new TileMap(first);
        const reachable = reachableTiles(tileMap);
        for (const spawn of tileMap.spawnPoints) {
          const tile = tileMap.worldToTile(spawn.x, spawn.y);
          expect(
            reachable.has(tile.y * tileMap.width + tile.x),
            `${code} wave ${String(wave)}: spawn (${String(tile.x)},${String(tile.y)}) unreachable`,
          ).toBe(true);
        }
      }
    }
  });

  it('gives each theme wave its own layout for the same seed', () => {
    for (let i = 0; i < 20; i++) {
      const code = seedCode(i);
      const bunker = JSON.stringify(mapDataForWave(code, 1).terrain);
      const lab = JSON.stringify(mapDataForWave(code, 10).terrain);
      const hive = JSON.stringify(mapDataForWave(code, 20).terrain);
      expect(lab, `${code}: lab layout equals bunker`).not.toBe(bunker);
      expect(hive, `${code}: hive layout equals lab`).not.toBe(lab);
    }
  });
});

import { TILE_SIZE } from '@shared/constants';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { describe, expect, it } from 'vitest';

import {
  keepInPlayableArea,
  nearestWalkablePosition,
  resolveCircleTileX,
  resolveCircleTileY,
} from './tile-collision';

/**
 * Regression guard for the escaping-boss soft-lock.
 *
 * A body buried in solid space defeats `resolveCircleTileX/Y`: every overlapped
 * tile pushes it, so it drifts a little further out on every tick and never
 * comes back. Observed in a wave-5 simulation run — the brute ended up 4.8
 * million pixels off-map, so the last enemy was unreachable and the wave could
 * never complete.
 */

/** 10x8 room: solid border, open interior. */
function makeMap(): TileMap {
  const width = 10;
  const height = 8;
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      row += border ? 'W' : '.';
    }
    rows.push(row);
  }
  return tileMapFromJSON({
    name: 'RescueTest',
    width,
    height,
    terrain: rows,
    playerSpawn: { x: 4, y: 4 },
    spawnPoints: [{ x: 2, y: 2, weight: 1 }],
    barricades: [],
  });
}

/** Open room on the left, then a solid band `bandWidth` tiles wide. */
function makeBandMap(bandStart: number, bandWidth: number, width = 20, height = 10): TileMap {
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const band = x >= bandStart && x < bandStart + bandWidth;
      row += border || band ? 'W' : '.';
    }
    rows.push(row);
  }
  return tileMapFromJSON({
    name: 'BandTest',
    width,
    height,
    terrain: rows,
    playerSpawn: { x: 2, y: 5 },
    spawnPoints: [{ x: 2, y: 2, weight: 1 }],
    barricades: [],
  });
}

describe('resolveCircleTileX with a body wider than a tile', () => {
  it('can leave the centre inside a solid tile it never checked (#616)', () => {
    // The checked window minTX..maxTX is computed from the position BEFORE any
    // push. Each overlapped solid tile then pushes the body further along, and a
    // body wider than half a tile ends up `radius` px beyond the tile edge — for
    // radius 24 that is 8 px past the next tile's centre. Walk a 4-tile band and
    // the body leaves the window entirely, landing in a tile that was never part
    // of the loop. If that tile is solid, the centre is now buried — and A*
    // rejects a non-walkable start, so the body is unroutable and unreachable.
    const map = makeBandMap(4, 4);
    const t = { x: 5 * TILE_SIZE + 16, y: 5 * TILE_SIZE + 16, rotation: 0 };

    resolveCircleTileX(t, 24, map);

    const tile = Math.floor(t.x / TILE_SIZE);
    expect(map.isSolid(tile, 5)).toBe(true);
    // The +8 px signature: exactly the sub-tile offset both stuck tanks showed
    // in the sim trace that produced #616.
    expect(t.x - (tile * TILE_SIZE + TILE_SIZE / 2)).toBe(24 - TILE_SIZE / 2);
  });

  it('leaves a tile-sized body on open ground — the defect needs width', () => {
    // radius 16 == half a tile: the push lands the centre exactly on the tile
    // edge, never past the neighbour's centre. This is why players (radius 16)
    // do not suffer #616 and tanks (24), brutes (40) and the hivemind (56) do.
    const map = makeBandMap(4, 4);
    const t = { x: 3 * TILE_SIZE + 16, y: 5 * TILE_SIZE + 16, rotation: 0 };

    resolveCircleTileX(t, 16, map);

    expect(map.isSolid(Math.floor(t.x / TILE_SIZE), 5)).toBe(false);
  });
});

describe('keepInPlayableArea', () => {
  it('leaves a body on open ground untouched', () => {
    const map = makeMap();
    const t = { x: 4 * TILE_SIZE + 16, y: 4 * TILE_SIZE + 16 };
    const before = { ...t };

    keepInPlayableArea(t, 20, map);

    expect(t).toEqual(before);
  });

  it('pulls a body buried in solid space back onto open ground', () => {
    const map = makeMap();
    // Inside the border wall.
    const t = { x: 0 * TILE_SIZE + 16, y: 3 * TILE_SIZE + 16 };

    keepInPlayableArea(t, 20, map);

    expect(map.isWalkable(Math.floor(t.x / TILE_SIZE), Math.floor(t.y / TILE_SIZE))).toBe(true);
  });

  it('rescues a body that already escaped far off-map', () => {
    const map = makeMap();
    const t = { x: 4_821_224, y: 4_820_040 };

    keepInPlayableArea(t, 20, map);

    expect(t.x).toBeLessThanOrEqual(map.pixelWidth);
    expect(t.y).toBeLessThanOrEqual(map.pixelHeight);
    expect(map.isWalkable(Math.floor(t.x / TILE_SIZE), Math.floor(t.y / TILE_SIZE))).toBe(true);
  });

  it('stops the resolver ratchet: a buried body no longer drifts away', () => {
    const map = makeMap();
    // Inside the bottom-right border wall — the ratchet pushes outward from here
    // and, once past the border, every surrounding tile is out of bounds and
    // therefore solid, so nothing ever stops it again.
    const t = { x: 9 * TILE_SIZE + 16, y: 7 * TILE_SIZE + 16, rotation: 0 };
    const bossRadius = 20; // wider than half a tile, like a real boss

    for (let tick = 0; tick < 200; tick++) {
      resolveCircleTileX(t, bossRadius, map);
      resolveCircleTileY(t, bossRadius, map);
      keepInPlayableArea(t, bossRadius, map);
    }

    expect(t.x).toBeLessThanOrEqual(map.pixelWidth);
    expect(t.y).toBeLessThanOrEqual(map.pixelHeight);
    expect(map.isWalkable(Math.floor(t.x / TILE_SIZE), Math.floor(t.y / TILE_SIZE))).toBe(true);
  });

  it('demonstrates the ratchet that the guard prevents', () => {
    const map = makeMap();
    const t = { x: 9 * TILE_SIZE + 16, y: 7 * TILE_SIZE + 16, rotation: 0 };

    // Same loop *without* the guard — the body runs away, which is exactly the
    // defect. If this ever stops being true the resolver itself was fixed and
    // the guard's rationale should be revisited.
    for (let tick = 0; tick < 200; tick++) {
      resolveCircleTileX(t, 20, map);
      resolveCircleTileY(t, 20, map);
    }

    expect(t.x).toBeGreaterThan(map.pixelWidth * 10);
    expect(t.y).toBeGreaterThan(map.pixelHeight * 10);
  });
});

describe('nearestWalkablePosition', () => {
  it('returns the input when it is already walkable', () => {
    const map = makeMap();
    const pos = nearestWalkablePosition(4 * TILE_SIZE + 16, 4 * TILE_SIZE + 16, map);

    expect(pos).toEqual({ x: 4 * TILE_SIZE + 16, y: 4 * TILE_SIZE + 16 });
  });

  it('snaps a wall position to an adjacent open tile centre', () => {
    const map = makeMap();
    const pos = nearestWalkablePosition(0 * TILE_SIZE + 16, 3 * TILE_SIZE + 16, map);

    expect(map.isWalkable(Math.floor(pos.x / TILE_SIZE), Math.floor(pos.y / TILE_SIZE))).toBe(true);
  });

  it('gives up gracefully when nothing open is in range', () => {
    const map = makeMap();
    const pos = nearestWalkablePosition(1e6, 1e6, map, 2);

    expect(pos).toEqual({ x: 1e6, y: 1e6 });
  });
});

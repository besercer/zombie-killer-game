import { CORRECTION_SNAP_THRESHOLD } from '@client/network/state-sync';
import { TILE_SIZE } from '@shared/constants';
import { findPath } from '@shared/game/pathfinding/astar';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { generateMap } from '@shared/map/map-generator';
import { TileMap } from '@shared/map/tile-map';
import { describe, expect, it } from 'vitest';

import type { GameMapData } from './game-map-data';
import { PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR, placePortals } from './map-generator/features';
import { createEmptyGrid } from './map-generator/grid';
import type { RoomRect, TileGrid } from './map-generator/types';
import { Mulberry32 } from './mulberry32';

/**
 * Guards for the portal placement rules (#596).
 *
 * The load-bearing property is a negative one: **portals contribute nothing to
 * connectivity**. The generator settles reachability before portals exist and
 * `placePortals` never turns a tile solid, so a broken portal can cost the
 * player a shortcut but can never partition a map. These tests assert that
 * property directly — through the same NavGrid the game builds, not through the
 * generator's own flood-fill, which would share any blind spot the code has
 * (the lesson from #621).
 */

const THEMES = ['bunker', 'lab', 'hive'] as const;
const SWEEP_SEEDS = Array.from({ length: 30 }, (_, i) => 1000 + i);

function navGridFor(map: TileMap): NavGrid {
  const nav = new NavGrid(map.width, map.height);
  map.forEachSolid((x, y) => {
    nav.setWalkable(x, y, false);
  });
  return nav;
}

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** Every tile occupied by something a portal must not share a tile with. */
function occupiedTiles(data: GameMapData): Set<string> {
  const out = new Set<string>();
  const add = (x: number, y: number) => out.add(`${String(x)},${String(y)}`);
  for (const b of data.barricades) add(b.x, b.y);
  for (const d of data.doors) add(d.x, d.y);
  for (const b of data.explosiveBarrels) add(b.x, b.y);
  for (const p of data.poisonPuddles) add(p.x, p.y);
  for (const l of data.lightSources) add(l.tileX, l.tileY);
  for (const f of data.furniture) {
    for (let dy = 0; dy < f.h; dy++) {
      for (let dx = 0; dx < f.w; dx++) add(f.x + dx, f.y + dy);
    }
  }
  return out;
}

function ends(data: GameMapData): { x: number; y: number }[] {
  return data.portals.flatMap((p) => [
    { x: p.ax, y: p.ay },
    { x: p.bx, y: p.by },
  ]);
}

describe('portal placement (#596)', () => {
  it('places 1-2 pairs on every seed and theme', () => {
    // The anti-vacuous guard. Every rule below is a rejection rule, so an
    // over-strict filter would make the whole suite green by placing nothing at
    // all and quietly removing the feature.
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const count = generateMap(seed, theme).portals.length;
        if (count < 1 || count > 2) bad.push(`${String(seed)}/${theme}=${String(count)}`);
      }
    }
    expect(bad, `seeds outside 1-2 pairs: ${bad.join(', ')}`).toEqual([]);
  });

  it('puts both ends on walkable floor', () => {
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const map = new TileMap(generateMap(seed, theme));
        for (const p of map.portals) {
          if (!map.isWalkable(p.ax, p.ay)) bad.push(`${String(seed)}/${theme} a=(${String(p.ax)},${String(p.ay)})`);
          if (!map.isWalkable(p.bx, p.by)) bad.push(`${String(seed)}/${theme} b=(${String(p.bx)},${String(p.by)})`);
        }
      }
    }
    expect(bad, `portal ends in solid tiles: ${bad.join(', ')}`).toEqual([]);
  });

  it('keeps the pixel floor above the multiplayer snap threshold', () => {
    // THIS is the assertion that guards the rule. The sweep below observes that
    // generated maps clear the threshold, but it cannot *fail* when the rule
    // weakens: two ends in different rooms are structurally ~3 tiles apart, so
    // lowering PORTAL_MIN_PAIR_DISTANCE to 1 leaves every generated pair well
    // clear anyway — verified by mutation, the sweep stayed green.
    //
    // The real risk is the other direction: someone raises the client's snap
    // threshold, and portal hops silently start lerping through walls. Comparing
    // the two imported constants is the only thing that catches that.
    expect(PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR).toBeGreaterThan(CORRECTION_SNAP_THRESHOLD);
  });

  it('separates the two ends far enough that multiplayer snaps instead of lerping', () => {
    // End-to-end observation, not the guard for the rule — see the test above.
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        for (const p of generateMap(seed, theme).portals) {
          const dx = (p.ax - p.bx) * TILE_SIZE;
          const dy = (p.ay - p.by) * TILE_SIZE;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist <= CORRECTION_SNAP_THRESHOLD) {
            bad.push(`${String(seed)}/${theme}=${String(Math.round(dist))}px`);
          }
        }
      }
    }
    expect(bad, `pairs at or below the snap threshold: ${bad.join(', ')}`).toEqual([]);
  });

  it('puts the two ends in different rooms', () => {
    // A shortcut inside one room is not a shortcut.
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const map = new TileMap(generateMap(seed, theme));
        for (const p of map.portals) {
          const a = map.getRoomAt(p.ax, p.ay);
          const b = map.getRoomAt(p.bx, p.by);
          if (a === undefined || b === undefined || a === b) {
            bad.push(`${String(seed)}/${theme} a=${JSON.stringify(a)} b=${JSON.stringify(b)}`);
          }
        }
      }
    }
    expect(bad, `pairs not spanning two rooms: ${bad.join(', ')}`).toEqual([]);
  });

  it('never shares a tile with a door, barricade, barrel, puddle, light or furniture', () => {
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const data = generateMap(seed, theme);
        const occupied = occupiedTiles(data);
        for (const e of ends(data)) {
          if (occupied.has(`${String(e.x)},${String(e.y)}`)) {
            bad.push(`${String(seed)}/${theme} (${String(e.x)},${String(e.y)})`);
          }
        }
      }
    }
    expect(bad, `portal ends overlapping other features: ${bad.join(', ')}`).toEqual([]);
  });

  it('keeps 3 tiles clear of every door so one [E] press is never ambiguous', () => {
    // Doors, containers and portals all use a 64 px interact range. 3 tiles is
    // 96 px, so the player can never be in range of a door and a portal at once.
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const data = generateMap(seed, theme);
        for (const e of ends(data)) {
          for (const d of data.doors) {
            const dist = manhattan(e.x, e.y, d.x, d.y);
            if (dist < 3) bad.push(`${String(seed)}/${theme} dist=${String(dist)}`);
          }
        }
      }
    }
    expect(bad, `portals too close to a door: ${bad.join(', ')}`).toEqual([]);
  });

  it('stays clear of the player spawn and every zombie spawn point', () => {
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const data = generateMap(seed, theme);
        for (const e of ends(data)) {
          if (manhattan(e.x, e.y, data.playerSpawn.x, data.playerSpawn.y) < 6) {
            bad.push(`${String(seed)}/${theme} playerSpawn`);
          }
          for (const sp of data.spawnPoints) {
            if (manhattan(e.x, e.y, sp.x, sp.y) < 6) bad.push(`${String(seed)}/${theme} spawnPoint`);
          }
        }
      }
    }
    expect(bad, `portals too close to a spawn: ${bad.join(', ')}`).toEqual([]);
  });

  it('leaves reachability untouched — every spawn point still routes with doors closed', () => {
    // The property that matters, checked through the NavGrid the game builds.
    const bad: string[] = [];
    for (const seed of SWEEP_SEEDS) {
      for (const theme of THEMES) {
        const data = generateMap(seed, theme);
        const map = new TileMap(data);
        const nav = navGridFor(map);
        const from = {
          x: Math.floor(map.playerSpawn.x / TILE_SIZE),
          y: Math.floor(map.playerSpawn.y / TILE_SIZE),
        };
        const unroutable = data.spawnPoints.filter(
          (sp) => !findPath(nav, from.x, from.y, sp.x, sp.y).found,
        ).length;
        if (unroutable > 0) bad.push(`${String(seed)}/${theme}=${String(unroutable)}`);
      }
    }
    expect(bad, `layouts with unroutable spawn points: ${bad.join(', ')}`).toEqual([]);
  });

  it('is deterministic for the same seed and theme', () => {
    for (const seed of [1337, 4242, 9001]) {
      for (const theme of THEMES) {
        expect(generateMap(seed, theme).portals).toEqual(generateMap(seed, theme).portals);
      }
    }
  });
});

describe('portal ends avoid dead-end nooks', () => {
  /**
   * The 30-seed × 3-theme sweep above never once exercises the
   * open-neighbour filter — measured by disabling it and diffing the output of
   * all 90 maps: byte-identical. Real BSP layouts hardly ever leave a room
   * interior tile with a single open neighbour.
   *
   * So the filter gets a constructed grid where the failure case *can* happen.
   * A fixture in which the error cannot occur makes an assertion worthless, and
   * that is exactly how two guards in Block 4a passed while proving nothing.
   */
  const ROOM_A = { x: 2, y: 2, w: 5, h: 5 };
  const ROOM_B = { x: 40, y: 20, w: 6, h: 6 };

  /** All-wall grid with room B carved out fully. Room A is left to the caller. */
  function gridWithRoomB(): TileGrid {
    const tiles = createEmptyGrid();
    for (let y = ROOM_B.y; y < ROOM_B.y + ROOM_B.h; y++) {
      for (let x = ROOM_B.x; x < ROOM_B.x + ROOM_B.w; x++) {
        const row = tiles[y];
        if (row) row[x] = 0;
      }
    }
    return tiles;
  }

  function carve(tiles: TileGrid, x: number, y: number): void {
    const row = tiles[y];
    if (row) row[x] = 0;
  }

  function pairsFor(tiles: TileGrid): number {
    const rooms = [
      { ...ROOM_A } as RoomRect,
      { ...ROOM_B } as RoomRect,
    ];
    return placePortals(
      tiles,
      new Mulberry32(7),
      rooms,
      { x: 58, y: 38 },
      [],
      [],
    ).length;
  }

  it('rejects a room whose only candidates are 1-neighbour nooks', () => {
    // Room A gets exactly two floor tiles, (4,4) and (4,5). Each has a single
    // open neighbour — the other one. Both are nooks, so room A offers no valid
    // end and no pair can form (a pair needs two different rooms).
    const tiles = gridWithRoomB();
    carve(tiles, 4, 4);
    carve(tiles, 4, 5);
    expect(pairsFor(tiles)).toBe(0);
  });

  it('accepts the same room once a tile has two open neighbours', () => {
    // The control. Without it, an over-strict filter that rejects everything
    // would make the test above green while removing the feature.
    const tiles = gridWithRoomB();
    carve(tiles, 4, 4);
    carve(tiles, 4, 5);
    carve(tiles, 5, 4);
    expect(pairsFor(tiles)).toBe(1);
  });
});

describe('portals do not disturb the pre-existing generator streams', () => {
  /**
   * Golden values, and it matters where they come from: they were captured by
   * running the generator on the commit **before** portals existed (`git stash`
   * the change, dump the layout, restore) and were byte-identical afterwards.
   * That is the evidence that `placePortals` drawing from its own Mulberry32
   * stream shifted nothing — pulling from the main `rng` instead would move
   * every later draw and silently relocate the puddles, lights and doors of
   * every seed that shipped before this feature.
   *
   * If this fails, something changed the main stream's draw order. That may be
   * intended — but it must be a decision, not a surprise.
   */
  const key = (o: { x: number; y: number }) => `${String(o.x)}:${String(o.y)}`;

  it('seed 1337 / hive keeps its barricades, barrels and puddles', () => {
    const m = generateMap(1337, 'hive');
    expect(m.doors.map(key)).toEqual([]);
    expect(m.barricades.map(key)).toEqual(['15:30', '47:7', '55:6']);
    expect(m.explosiveBarrels.map(key)).toEqual(['9:29', '9:30', '11:10', '10:10', '11:11']);
    expect(m.poisonPuddles.map(key)).toEqual(['29:31', '36:6', '33:14']);
    expect(m.rooms).toHaveLength(6);
  });

  it('seed 4242 / bunker keeps the 9 doors that #621 was about', () => {
    const m = generateMap(4242, 'bunker');
    expect(m.doors.map(key)).toEqual([
      '54:27', '55:27', '56:27', '4:19', '5:19', '6:19', '18:7', '18:8', '18:9',
    ]);
    expect(m.barricades.map(key)).toEqual(['46:21', '41:13']);
    expect(m.explosiveBarrels.map(key)).toEqual(['35:6', '36:6', '12:17', '12:18', '13:17']);
    expect(m.rooms).toHaveLength(8);
  });
});

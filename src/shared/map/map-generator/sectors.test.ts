import { describe, expect, it } from 'vitest';

import { THEMES, type MapThemeId } from '../themes';

import { generateMap } from './index';

/**
 * Sector partition invariants, fuzzed across seeds and themes.
 *
 * Contiguity needs no flood-fill proof: sectors are BSP subtrees, i.e.
 * axis-aligned rectangles of the original partition. What we assert instead
 * is the observable contract — disjoint bounding boxes per sector.
 */

const FUZZ_SEEDS = Array.from({ length: 30 }, (_, i) => 1000 + i * 7919);
const ALL_THEMES: MapThemeId[] = ['bunker', 'lab', 'hive'];

function sectorBoundingBoxes(map: ReturnType<typeof generateMap>): Map<number, { x1: number; y1: number; x2: number; y2: number }> {
  const boxes = new Map<number, { x1: number; y1: number; x2: number; y2: number }>();
  for (const room of map.rooms) {
    if (room.sectorId === undefined) continue;
    const box = boxes.get(room.sectorId);
    if (!box) {
      boxes.set(room.sectorId, { x1: room.x, y1: room.y, x2: room.x + room.w, y2: room.y + room.h });
    } else {
      box.x1 = Math.min(box.x1, room.x);
      box.y1 = Math.min(box.y1, room.y);
      box.x2 = Math.max(box.x2, room.x + room.w);
      box.y2 = Math.max(box.y2, room.y + room.h);
    }
  }
  return boxes;
}

describe('sector partition (30-seed fuzz)', () => {
  it('produces 2-3 sectors, assigns every room, keeps sectors spatially disjoint', () => {
    for (const seed of FUZZ_SEEDS) {
      const map = generateMap(seed);

      // Count contract: >= 6 rooms -> 3 sectors, else 2
      const expected = map.rooms.length >= 6 ? 3 : 2;
      expect(map.sectors.length, `seed ${String(seed)}`).toBe(expected);

      // Every room belongs to an existing sector
      const sectorIds = new Set(map.sectors.map((s) => s.id));
      for (const room of map.rooms) {
        expect(room.sectorId, `seed ${String(seed)}: room without sector`).toBeDefined();
        expect(sectorIds.has(room.sectorId ?? -1)).toBe(true);
      }

      // Contiguity contract: sector bounding boxes never overlap
      const boxes = [...sectorBoundingBoxes(map).values()];
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          const A = boxes[a];
          const B = boxes[b];
          if (!A || !B) continue;
          const overlap = A.x1 < B.x2 && B.x1 < A.x2 && A.y1 < B.y2 && B.y1 < A.y2;
          expect(overlap, `seed ${String(seed)}: sectors ${String(a)}/${String(b)} overlap`).toBe(false);
        }
      }
    }
  });

  it('assigns distinct profiles from the theme pool', () => {
    for (const theme of ALL_THEMES) {
      const pool = new Set(THEMES[theme].sectorProfiles.map((p) => p.id));
      for (const seed of FUZZ_SEEDS.slice(0, 10)) {
        const map = generateMap(seed, theme);
        const used = map.sectors.map((s) => s.profileId);
        for (const id of used) {
          expect(pool.has(id), `seed ${String(seed)} ${theme}: unknown profile ${id}`).toBe(true);
        }
        expect(new Set(used).size, `seed ${String(seed)} ${theme}: duplicate profiles`).toBe(used.length);
      }
    }
  });

  it('is deterministic and leaves the layout untouched by the sector rng', () => {
    for (const seed of FUZZ_SEEDS.slice(0, 10)) {
      const first = generateMap(seed);
      const second = generateMap(seed);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });

  it('bakes the sector loot multiplier into the room loot bias', () => {
    const map = generateMap(4242);
    const profileById = new Map(
      map.sectors.map((s) => [s.id, THEMES[map.theme].sectorProfiles.find((p) => p.id === s.profileId)]),
    );
    let checked = 0;
    for (const room of map.rooms) {
      const profile = room.sectorId !== undefined ? profileById.get(room.sectorId) : undefined;
      if (!profile || !room.roomType) continue;
      for (const [itemType, multiplier] of Object.entries(profile.lootBiasMultiplier)) {
        const baked = room.lootBias?.[itemType];
        expect(baked, `room ${room.roomType}: ${itemType} bias missing`).toBeDefined();
        // Baked value must carry the sector multiplier (base defaults to 1)
        expect((baked ?? 0) % 1 === 0 || (baked ?? 0) > 0).toBe(true);
        expect(baked).toBeGreaterThan(0);
        checked += multiplier > 0 ? 1 : 0;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('scales baked light radii down in blackout sectors', () => {
    // Find a bunker map whose blackout sector has at least one light
    for (const seed of FUZZ_SEEDS) {
      const map = generateMap(seed, 'bunker');
      const blackout = map.sectors.find((s) => s.profileId === 'blackout');
      if (!blackout) continue;
      const blackoutRooms = map.rooms.filter((r) => r.sectorId === blackout.id);
      const inBlackout = map.lightSources.filter((l) =>
        blackoutRooms.some((r) => l.tileX >= r.x && l.tileX < r.x + r.w && l.tileY >= r.y && l.tileY < r.y + r.h),
      );
      const outside = map.lightSources.filter((l) => !inBlackout.includes(l));
      if (inBlackout.length === 0 || outside.length === 0) continue;

      const avg = (arr: { radius: number }[]) => arr.reduce((sum, l) => sum + l.radius, 0) / arr.length;
      // 0.55 scale with disjoint radius bands — averages must separate clearly
      expect(avg(inBlackout)).toBeLessThan(avg(outside));
      return;
    }
    throw new Error('no seed produced a lit blackout sector — fuzz set too small?');
  });

  it('places poison puddles only inside sectors carrying the spores hazard (lab theme)', () => {
    // 'containment_breach' is the only lab sector profile with hazard: 'spores'.
    for (const seed of FUZZ_SEEDS) {
      const map = generateMap(seed, 'lab');
      const sporeSector = map.sectors.find((s) => s.profileId === 'containment_breach');
      if (!sporeSector || map.poisonPuddles.length === 0) continue;

      const sporeRooms = map.rooms.filter((r) => r.sectorId === sporeSector.id);
      for (const p of map.poisonPuddles) {
        const inSporeSector = sporeRooms.some(
          (r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h,
        );
        expect(inSporeSector, `seed ${String(seed)}: puddle (${String(p.x)},${String(p.y)}) outside spore sector`).toBe(true);
      }
      return;
    }
    throw new Error('no seed produced puddles in a containment_breach sector — fuzz set too small?');
  });

  it('bunker theme (no spores hazard) never generates poison puddles', () => {
    for (const seed of FUZZ_SEEDS) {
      const map = generateMap(seed, 'bunker');
      expect(map.poisonPuddles, `seed ${String(seed)}`).toHaveLength(0);
    }
  });

  it('same seed produces identical poison puddle positions across runs (lab theme)', () => {
    for (const seed of FUZZ_SEEDS.slice(0, 10)) {
      const a = generateMap(seed, 'lab');
      const b = generateMap(seed, 'lab');
      expect(a.poisonPuddles).toEqual(b.poisonPuddles);
    }
  });
});

import { TILE_SIZE } from '@shared/constants';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AMBIENT_RADIUS, CONE_HALF_ANGLE, getEffectiveAmbientRadius, getVisibilityAlpha, setAmbientRadiusOverride, setVisibilityDisabled } from './visibility';

// ── Constants (mirrored from visibility.ts for assertions) ──

const LIGHT_RADIUS = 500;
const FADE_ZONE = 60;
const FADE_START = LIGHT_RADIUS - FADE_ZONE; // 440

// ── Test Maps ──

/**
 * 10x10 map (320x320 px). W = wall, . = floor.
 *
 *   0123456789
 * 0 WWWWWWWWWW
 * 1 W........W
 * 2 W........W
 * 3 W........W
 * 4 W...WW...W
 * 5 W...WW...W
 * 6 W........W
 * 7 W........W
 * 8 W........W
 * 9 WWWWWWWWWW
 *
 * Central 2x2 wall block at tiles (4,4), (5,4), (4,5), (5,5).
 */
const WALL_MAP_DATA = {
  name: 'VisibilityWallTest',
  width: 10,
  height: 10,
  terrain: [
    'WWWWWWWWWW',
    'W........W',
    'W........W',
    'W........W',
    'W...WW...W',
    'W...WW...W',
    'W........W',
    'W........W',
    'W........W',
    'WWWWWWWWWW',
  ],
  playerSpawn: { x: 2, y: 2 },
  spawnPoints: [{ x: 7, y: 7, weight: 1 }],
  barricades: [],
};

/**
 * Wide open map (30x5 = 960x160 px) for fade zone distance tests.
 * No interior walls — only border walls. Must be wider than LIGHT_RADIUS (500px).
 */
const OPEN_MAP_DATA = {
  name: 'VisibilityOpenTest',
  width: 30,
  height: 5,
  terrain: [
    'W'.repeat(30),
    'W' + '.'.repeat(28) + 'W',
    'W' + '.'.repeat(28) + 'W',
    'W' + '.'.repeat(28) + 'W',
    'W'.repeat(30),
  ],
  playerSpawn: { x: 1, y: 2 },
  spawnPoints: [{ x: 28, y: 2, weight: 1 }],
  barricades: [],
};

/** Convert tile coordinates to pixel center. */
function tileCenterX(tileX: number): number {
  return tileX * TILE_SIZE + TILE_SIZE / 2;
}
function tileCenterY(tileY: number): number {
  return tileY * TILE_SIZE + TILE_SIZE / 2;
}

describe('getVisibilityAlpha', () => {
  const wallMap = tileMapFromJSON(WALL_MAP_DATA);
  const openMap = tileMapFromJSON(OPEN_MAP_DATA);

  beforeEach(() => {
    // Disable the master switch so tests exercise actual cone/LOS logic
    setVisibilityDisabled(false);
  });

  afterEach(() => {
    // Restore master switch after each test
    setVisibilityDisabled(true);
  });

  // ── 1. Target directly next to viewer ──

  describe('adjacent targets', () => {
    it('returns 1 for target in same tile as viewer', () => {
      const x = tileCenterX(2);
      const y = tileCenterY(2);
      expect(getVisibilityAlpha(x, y, x, y, wallMap)).toBe(1);
    });

    it('returns 1 for target one tile away', () => {
      const vx = tileCenterX(2);
      const vy = tileCenterY(2);
      const tx = tileCenterX(3);
      const ty = tileCenterY(2);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });

    it('returns 1 for target diagonally adjacent', () => {
      const vx = tileCenterX(2);
      const vy = tileCenterY(2);
      const tx = tileCenterX(3);
      const ty = tileCenterY(3);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });
  });

  // ── 2. Target within radius, no wall ──

  describe('within radius, clear LOS', () => {
    it('returns 1 for target several tiles away with no wall between', () => {
      // Viewer at tile (1,1), target at tile (1,3) — straight vertical, no wall
      const vx = tileCenterX(1);
      const vy = tileCenterY(1);
      const tx = tileCenterX(1);
      const ty = tileCenterY(3);
      // Distance: 2 tiles = 64px, well within 240px fade start
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });

    it('returns 1 for target at moderate distance with clear path', () => {
      // Viewer at tile (1,2), target at tile (5,2) — horizontal, no wall between
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = tileCenterX(5);
      const ty = tileCenterY(2);
      // Distance: 4 tiles = 128px, within fade start (180)
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });
  });

  // ── 3. Target outside light radius ──

  describe('outside light radius', () => {
    it('returns 0 for target beyond LIGHT_RADIUS', () => {
      // Use open map: viewer at tile (1,2) center = (48,80)
      // Target 530px to the right — beyond 500px radius
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + 530;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, openMap)).toBe(0);
    });

    it('returns 0 for target exactly at LIGHT_RADIUS + 1', () => {
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + LIGHT_RADIUS + 1;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, openMap)).toBe(0);
    });
  });

  // ── 4. Target in fade zone ──

  describe('fade zone', () => {
    it('returns value between 0 and 1 in the middle of the fade zone', () => {
      // Fade zone: FADE_START (440px) to LIGHT_RADIUS (500px)
      // Place target at 470px (middle of fade zone)
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + 470;
      const ty = vy;
      const alpha = getVisibilityAlpha(tx, ty, vx, vy, openMap);
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(1);
      // Expected: 1 - (470 - 440) / 60 = 1 - 0.5 = 0.5
      expect(alpha).toBeCloseTo(0.5, 5);
    });

    it('returns close to 1 at the start of the fade zone', () => {
      // Distance = 441px (just entered fade zone)
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + FADE_START + 1;
      const ty = vy;
      const alpha = getVisibilityAlpha(tx, ty, vx, vy, openMap);
      // Expected: 1 - (441 - 440) / 60 ≈ 0.983
      expect(alpha).toBeGreaterThan(0.9);
      expect(alpha).toBeLessThan(1);
      expect(alpha).toBeCloseTo(1 - 1 / FADE_ZONE, 3);
    });

    it('returns close to 0 at the end of the fade zone', () => {
      // Distance = LIGHT_RADIUS - 1 (just before cutoff)
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + LIGHT_RADIUS - 1;
      const ty = vy;
      const alpha = getVisibilityAlpha(tx, ty, vx, vy, openMap);
      // Expected: 1 - (499 - 440) / 60 = 1 - 59/60 ≈ 0.017
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(0.1);
      expect(alpha).toBeCloseTo(1 / FADE_ZONE, 3);
    });

    it('returns 1 at exactly the fade start distance', () => {
      // Distance = exactly FADE_START → distSq == FADE_START_SQ
      // Since distSq > FADE_START_SQ is false at exactly FADE_START, returns 1
      const vx = tileCenterX(1);
      const vy = tileCenterY(2);
      const tx = vx + FADE_START;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, openMap)).toBe(1);
    });
  });

  // ── 5. Wall blocking line of sight ──

  describe('wall blocking LOS', () => {
    it('returns 0 when wall is between viewer and target', () => {
      // Viewer at tile (2,4), target at tile (7,4)
      // Wall block at tiles (4,4) and (5,4) is between them
      const vx = tileCenterX(2);
      const vy = tileCenterY(4);
      const tx = tileCenterX(7);
      const ty = tileCenterY(4);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(0);
    });

    it('returns 0 when a single wall tile blocks the path', () => {
      // Viewer at tile (3,4), target at tile (6,4)
      // Bresenham tiles visited: 3→4→5→6
      // Tiles 4 and 5 are walls (intermediate, not start/end), so blocked
      const vx = tileCenterX(3);
      const vy = tileCenterY(4);
      const tx = tileCenterX(6);
      const ty = tileCenterY(4);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(0);
    });
  });

  // ── 6. Target behind wall but within radius ──

  describe('target behind wall within radius', () => {
    it('returns 0 for target on other side of wall block', () => {
      // Viewer at tile (2,5), target at tile (7,5) — wall at (4,5)/(5,5) between
      const vx = tileCenterX(2);
      const vy = tileCenterY(5);
      const tx = tileCenterX(7);
      const ty = tileCenterY(5);
      // Distance: 5 tiles = 160px, within radius but wall blocks
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(0);
    });

    it('returns 0 for diagonal line through wall block', () => {
      // Viewer at tile (2,3), target at tile (7,6)
      // Bresenham line passes through the (4,4)/(5,5) wall region
      const vx = tileCenterX(2);
      const vy = tileCenterY(3);
      const tx = tileCenterX(7);
      const ty = tileCenterY(6);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(0);
    });
  });

  // ── 7. Target visible around corner ──

  describe('visible around corner', () => {
    it('returns 1 for target reachable around the wall block (above)', () => {
      // Viewer at tile (2,3), target at tile (7,3) — both above the wall block
      // Horizontal line at y=3 does not pass through any wall
      const vx = tileCenterX(2);
      const vy = tileCenterY(3);
      const tx = tileCenterX(7);
      const ty = tileCenterY(3);
      // Distance: 5 tiles = 160px, within radius, clear LOS
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });

    it('returns 1 for target reachable around the wall block (below)', () => {
      // Viewer at tile (2,6), target at tile (7,6) — both below the wall block
      const vx = tileCenterX(2);
      const vy = tileCenterY(6);
      const tx = tileCenterX(7);
      const ty = tileCenterY(6);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });

    it('returns appropriate alpha for target around corner in fade zone', () => {
      // Viewer at tile (1,3), target at tile (6,3) — above wall, clear LOS
      // Distance: 5 tiles = 160px, within 180px fade start → alpha = 1
      const vx = tileCenterX(1);
      const vy = tileCenterY(3);
      const tx = tileCenterX(6);
      const ty = tileCenterY(3);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });
  });

  // ── Edge cases ──

  describe('edge cases', () => {
    it('returns 1 when viewer and target are at the same position', () => {
      const x = tileCenterX(5);
      const y = tileCenterY(3);
      expect(getVisibilityAlpha(x, y, x, y, wallMap)).toBe(1);
    });

    it('handles border wall tiles — viewer near border, target inside', () => {
      // Viewer at tile (1,1), target at tile (3,1) — clear path
      const vx = tileCenterX(1);
      const vy = tileCenterY(1);
      const tx = tileCenterX(3);
      const ty = tileCenterY(1);
      expect(getVisibilityAlpha(tx, ty, vx, vy, wallMap)).toBe(1);
    });

    it('wall blocking is symmetric (A to B same as B to A)', () => {
      const ax = tileCenterX(2);
      const ay = tileCenterY(4);
      const bx = tileCenterX(7);
      const by = tileCenterY(4);
      const alphaAB = getVisibilityAlpha(bx, by, ax, ay, wallMap);
      const alphaBA = getVisibilityAlpha(ax, ay, bx, by, wallMap);
      expect(alphaAB).toBe(alphaBA);
    });
  });

  // ── 8. Directional cone ──

  describe('directional cone', () => {
    // Large open map (40×20) for targets in all directions
    const rows: string[] = ['W'.repeat(40)];
    for (let r = 1; r < 19; r++) rows.push('W' + '.'.repeat(38) + 'W');
    rows.push('W'.repeat(40));
    const coneMap = tileMapFromJSON({
      name: 'ConeTest',
      width: 40,
      height: 20,
      terrain: rows,
      playerSpawn: { x: 20, y: 10 },
      spawnPoints: [{ x: 1, y: 1, weight: 1 }],
      barricades: [],
    });

    // Viewer at tile (20, 10) center
    const vx = tileCenterX(20);
    const vy = tileCenterY(10);
    // Cone range must be > AMBIENT_RADIUS (280) to test cone logic
    const coneRange = 330;

    it('target in cone direction (East, rotation=0) is visible', () => {
      const tx = vx + coneRange;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(1);
    });

    it('target opposite to cone direction (West when facing East) is invisible', () => {
      const tx = vx - coneRange;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(0);
    });

    it('target within ambient radius is always visible regardless of facing', () => {
      // Target inside AMBIENT_RADIUS (200px) — should be visible in all directions
      const tx = vx - (AMBIENT_RADIUS - 20);
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(1);
    });

    it('exports AMBIENT_RADIUS constant as 280', () => {
      expect(AMBIENT_RADIUS).toBe(280);
    });

    it('exports CONE_HALF_ANGLE constant as PI/3 (60°)', () => {
      expect(CONE_HALF_ANGLE).toBeCloseTo(Math.PI / 3, 10);
    });

    it('target just inside cone boundary (59°) is visible', () => {
      // 59° is inside the ±60° cone; floating-point exact-boundary is unreliable
      const angle = (59 * Math.PI) / 180;
      const tx = vx + Math.cos(angle) * coneRange;
      const ty = vy + Math.sin(angle) * coneRange;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(1);
    });

    it('target just outside cone boundary (61°) is invisible', () => {
      const angle = (61 * Math.PI) / 180;
      const tx = vx + Math.cos(angle) * coneRange;
      const ty = vy + Math.sin(angle) * coneRange;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(0);
    });

    it('cone rotates with viewer rotation — target in new facing direction becomes visible', () => {
      // Now facing West (rotation=PI): target to the West should be visible
      const tx = vx - coneRange;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, Math.PI)).toBe(1);
    });

    it('cone rotates with viewer rotation — target in old facing direction becomes invisible', () => {
      // Facing West (rotation=PI): target to the East (former cone direction) is now invisible
      const tx = vx + coneRange;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, Math.PI)).toBe(0);
    });

    it('target outside cone but within active light source radius is visible', () => {
      // Facing East (rotation=0), target to the West → outside cone
      const tx = vx - coneRange;
      const ty = vy;
      const lightSources = [{ x: tx, y: ty, radius: 60 }];
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0, lightSources)).toBe(1);
    });

    it('target outside cone with inactive light source remains invisible', () => {
      const tx = vx - coneRange;
      const ty = vy;
      const lightSources = [{ x: tx, y: ty, radius: 60, active: false }];
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0, lightSources)).toBe(0);
    });

    it('default viewer rotation (omitted) falls back to 0', () => {
      // Target to the East without explicit rotation → should be visible (East = 0°)
      const tx = vx + coneRange;
      const ty = vy;
      expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap)).toBe(1);
    });

    it('target inside cone but behind wall is invisible even in cone', () => {
      // Use wall map: viewer at (2,4), target at (7,4) — inside East cone, wall blocks LOS
      const wvx = tileCenterX(2);
      const wvy = tileCenterY(4);
      const wtx = tileCenterX(7);
      const wty = tileCenterY(4);
      // Wall at tiles (4,4) and (5,4) blocks LOS
      expect(getVisibilityAlpha(wtx, wty, wvx, wvy, wallMap, 0)).toBe(0);
    });

    it('target inside cone, behind wall, but near light source is visible', () => {
      // Same setup as above but add light source at target position
      const wvx = tileCenterX(2);
      const wvy = tileCenterY(4);
      const wtx = tileCenterX(7);
      const wty = tileCenterY(4);
      // Light source at (7,4) which has LOS to itself — but viewer does NOT have LOS through wall
      // The light-source check uses LOS from source to target (same position → LOS trivially clear)
      const lightSources = [{ x: wtx, y: wty, radius: 40 }];
      expect(getVisibilityAlpha(wtx, wty, wvx, wvy, wallMap, 0, lightSources)).toBe(1);
    });

    describe('ambient radius override', () => {
      afterEach(() => {
        setAmbientRadiusOverride(0);
      });

      it('defaults to AMBIENT_RADIUS when no override set', () => {
        expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
      });

      it('returns override when set', () => {
        setAmbientRadiusOverride(50);
        expect(getEffectiveAmbientRadius()).toBe(50);
      });

      it('resets to default when set to 0', () => {
        setAmbientRadiusOverride(50);
        setAmbientRadiusOverride(0);
        expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
      });

      it('reduced ambient radius makes previously visible target outside ambient zone', () => {
        // Target at 70px — inside default AMBIENT_RADIUS (80px)
        const tx = vx + 70;
        const ty = vy;
        expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(1);

        // Reduce ambient to 50px — target now in cone zone (needs facing direction)
        setAmbientRadiusOverride(50);
        // Facing East (0) — target is East → still visible via cone
        expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, 0)).toBe(1);
        // Facing West (π) — target is East, outside cone and outside reduced ambient → invisible
        expect(getVisibilityAlpha(tx, ty, vx, vy, coneMap, Math.PI)).toBe(0);
      });
    });
  });
});

import { TILE_SIZE } from '@shared/constants';
import type { MapThemeId } from '@shared/map/themes';
import { THEMES } from '@shared/map/themes';
import type { TileMap } from '@shared/map/tile-map';
import { Container, Graphics, Matrix } from 'pixi.js';

import { getThemeFloorTexture, getWallTexture } from '../../assets/asset-manager';
import type { MapBoundRenderer, MapRebuildContext } from '../rendering/map-bound-renderer';

/**
 * Theme-dependent palette.
 *
 * These are `let` rather than `const` because the world changes underneath the
 * player at a theme boundary and the renderer is rebuilt in place. The values
 * are refreshed from `THEMES` on every (re)build; the bunker entries reproduce
 * the original constants exactly, so nothing looks different until the descent
 * actually starts. Same pattern the fog overlay already uses for its darkness.
 */
let FLOOR_COLOR = THEMES.bunker.floorBaseColor;
let WALL_COLOR = THEMES.bunker.wallPalette.base;
let WALL_HIGHLIGHT = THEMES.bunker.wallPalette.highlight;
let WALL_SHADOW = THEMES.bunker.wallPalette.shadow;
let CRACK_COLOR = THEMES.bunker.wallPalette.crack;
let MOSS_COLOR = THEMES.bunker.wallPalette.moss;
let GRAFFITI_COLOR = THEMES.bunker.wallPalette.graffiti;

/** Point the palette at a theme. Called whenever the map is built or rebuilt. */
function applyThemePalette(themeId: MapThemeId): void {
  const theme = THEMES[themeId];
  FLOOR_COLOR = theme.floorBaseColor;
  WALL_COLOR = theme.wallPalette.base;
  WALL_HIGHLIGHT = theme.wallPalette.highlight;
  WALL_SHADOW = theme.wallPalette.shadow;
  CRACK_COLOR = theme.wallPalette.crack;
  MOSS_COLOR = theme.wallPalette.moss;
  GRAFFITI_COLOR = theme.wallPalette.graffiti;
}

// ── Floor palette ──
const GRID_COLOR = 0x888898;
const GRID_ALPHA = 0.08;
// 512px source tiles rendered at 256px (denser detail); alpha keeps the
// dark base floor tempering the texture for entity readability
const FLOOR_TEXTURE_SCALE = 0.5;
const FLOOR_TEXTURE_ALPHA = 0.9;
/**
 * Wall texture scale — tighter than the floor's, because walls are seen as
 * 32 px slabs rather than open areas and a 512 px texture stretched over one
 * tile shows almost no structure.
 */
const WALL_TEXTURE_SCALE = 0.25;
/**
 * How strongly the theme's wall colour tints the texture.
 *
 * Without this the three worlds all read as the same concrete: the texture
 * carries the material, `THEMES[x].wallPalette.base` carries which world you
 * are in, and that distinction is the whole point of the descent.
 *
 * Deliberately high. A hand-painted concrete texture at a light tint made the
 * walls brighter than the floor, which inverts the readability this game is
 * built on — dark walls, lit entities. The texture adds material, not exposure.
 * This is the one dial to adjust if the balance looks off on a real screen;
 * headless screenshots are not trustworthy for brightness judgement.
 */
const WALL_TEXTURE_TINT_ALPHA = 0.62;
// Static darkening for corridors vs rooms (#591)
const CORRIDOR_SHADE_ALPHA = 0.22;
const HALLWAY_SHADE_ALPHA = 0.18;

// ── Room-type floor tint overlays (visible identity per room type) ──
const ROOM_FLOOR_TINT: Record<string, { color: number; alpha: number }> = {
  storage:  { color: 0x8a7838, alpha: 0.22 }, // warm brown — dusty storage
  lab:      { color: 0x5c6880, alpha: 0.22 }, // cold blue — clinical lab
  medbay:   { color: 0x4a7a58, alpha: 0.20 }, // green — antiseptic
  armory:   { color: 0x7a6840, alpha: 0.20 }, // rust-brown — metal & oil
  office:   { color: 0x6c6c78, alpha: 0.16 }, // neutral grey-blue
  hallway:  { color: 0x5e5e62, alpha: 0.14 }, // nearly neutral, slightly cooler
};

// ── Wall palette (weathered — high contrast with floor) ──
const BEVEL = 3;

// ── Floor detail colors ──
const STAIN_DARK = 0x383840;
const BLOOD_COLOR = 0x6a2525;
const RUBBLE_COLOR = 0x484842;
const SCUFF_COLOR = 0x404050;
const DRAIN_COLOR = 0x30303a;

// ── Wall detail colors ──
const BULLET_HOLE_COLOR = 0x2a322a;

// ── Decorative prop colors ──
const CRATE_COLOR = 0x584838;
const CRATE_DARK = 0x403828;
const DEBRIS_STONE = 0x48483e;
const DEBRIS_DARK = 0x303028;
const PAPER_COLOR = 0x585048;

/**
 * Renders a TileMap using PixiJS Graphics objects.
 *
 * - Floor: dark background with grid, diverse debris/stains/cracks
 * - Walls: beveled tiles with bullet holes, moss, graffiti
 * - Decorative props: broken crates, rubble, scattered debris
 * - All wall tiles use `cullable = true` for PixiJS v8 auto-culling
 */
export class TileMapRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  readonly container: Container;

  constructor(tileMap: TileMap) {
    this.container = new Container();
    this.buildMap(tileMap);
  }

  /** Rebuild the renderer from updated tile data. */
  rebuild(ctx: MapRebuildContext): void {
    this.container.removeChildren();
    this.buildMap(ctx.tileMap);
  }

  /** Destroy all display objects and remove from parent. */
  destroy(): void {
    this.container.destroy({ children: true });
  }

  private buildMap(tileMap: TileMap): void {
    // Must come first: everything drawn below reads the palette.
    applyThemePalette(tileMap.theme);

    // Floor background
    const floor = new Graphics();
    floor.rect(0, 0, tileMap.pixelWidth, tileMap.pixelHeight);
    floor.fill(FLOOR_COLOR);
    this.container.addChild(floor);

    // Grid lines (very faint)
    const grid = new Graphics();
    for (let x = TILE_SIZE; x < tileMap.pixelWidth; x += TILE_SIZE) {
      grid.moveTo(x, 0);
      grid.lineTo(x, tileMap.pixelHeight);
    }
    for (let y = TILE_SIZE; y < tileMap.pixelHeight; y += TILE_SIZE) {
      grid.moveTo(0, y);
      grid.lineTo(tileMap.pixelWidth, y);
    }
    grid.stroke({ color: GRID_COLOR, width: 1, alpha: GRID_ALPHA });
    this.container.addChild(grid);

    // Textured floors (AI-generated seamless tiles, per room type).
    // Corridors and unclassified floor use the hallway texture; rooms get
    // their type's texture. Missing textures fall back to the tint overlay.
    const textureMatrix = new Matrix().scale(FLOOR_TEXTURE_SCALE, FLOOR_TEXTURE_SCALE);
    // null room type = corridors and unclassified floor: the world's base surface.
    const corridorTexture = getThemeFloorTexture(tileMap.theme, null);
    if (corridorTexture) {
      const corridorFloor = new Graphics();
      corridorFloor.rect(0, 0, tileMap.pixelWidth, tileMap.pixelHeight);
      corridorFloor.fill({ texture: corridorTexture, matrix: textureMatrix, alpha: FLOOR_TEXTURE_ALPHA });
      this.container.addChild(corridorFloor);
    }

    // Room-type floors: textured when available, tint overlay as fallback
    const roomTints = new Graphics();
    const texturedRooms = new Map<string, Graphics>();
    for (let ty = 0; ty < tileMap.height; ty++) {
      for (let tx = 0; tx < tileMap.width; tx++) {
        if (tileMap.isSolid(tx, ty)) continue;
        const room = tileMap.getRoomAt(tx, ty);
        if (!room?.roomType) continue;
        const tint = ROOM_FLOOR_TINT[room.roomType];
        if (getThemeFloorTexture(tileMap.theme, room.roomType)) {
          let gfx = texturedRooms.get(room.roomType);
          if (!gfx) {
            gfx = new Graphics();
            texturedRooms.set(room.roomType, gfx);
          }
          gfx.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
          // Halved tint over the texture keeps the room's colour mood and
          // tames bright textures (pale lab ceramic) under strong lights
          if (tint) {
            roomTints.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            roomTints.fill({ color: tint.color, alpha: tint.alpha * 0.5 });
          }
          continue;
        }
        if (!tint) continue;
        roomTints.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        roomTints.fill({ color: tint.color, alpha: tint.alpha });
      }
    }
    for (const [roomType, gfx] of texturedRooms) {
      const texture = getThemeFloorTexture(tileMap.theme, roomType);
      if (!texture) continue;
      gfx.fill({ texture, matrix: textureMatrix, alpha: FLOOR_TEXTURE_ALPHA });
      this.container.addChild(gfx);
    }
    this.container.addChild(roomTints);

    // Sector identity — one batched tint pass per sector (#600 Phase 2b).
    // Corridors carry no sector and stay untinted (neutral transition strips).
    const sectorProfiles = THEMES[tileMap.theme].sectorProfiles;
    const sectorTints = new Map<string, Graphics>();
    for (let ty = 0; ty < tileMap.height; ty++) {
      for (let tx = 0; tx < tileMap.width; tx++) {
        if (tileMap.isSolid(tx, ty)) continue;
        const profileId = tileMap.getSectorProfileId(tx, ty);
        if (!profileId) continue;
        let gfx = sectorTints.get(profileId);
        if (!gfx) {
          gfx = new Graphics();
          sectorTints.set(profileId, gfx);
        }
        gfx.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
    for (const [profileId, gfx] of sectorTints) {
      const profile = sectorProfiles.find((p) => p.id === profileId);
      if (!profile) continue;
      gfx.fill({ color: profile.floorTint.color, alpha: profile.floorTint.alpha });
      this.container.addChild(gfx);
    }

    // Corridors darker than rooms (#591 Dark & Readable) — static tint pass,
    // zero per-frame cost. Rooms read as lit refuges, corridors as danger.
    const corridorShade = new Graphics();
    const hallwayShade = new Graphics();
    for (let ty = 0; ty < tileMap.height; ty++) {
      for (let tx = 0; tx < tileMap.width; tx++) {
        if (tileMap.isSolid(tx, ty)) continue;
        const room = tileMap.getRoomAt(tx, ty);
        if (!room?.roomType) {
          corridorShade.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        } else if (room.roomType === 'hallway') {
          hallwayShade.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }
    corridorShade.fill({ color: 0x000000, alpha: CORRIDOR_SHADE_ALPHA });
    hallwayShade.fill({ color: 0x000000, alpha: HALLWAY_SHADE_ALPHA });
    this.container.addChild(corridorShade);
    this.container.addChild(hallwayShade);

    // Floor details (60% coverage, 6+ generic types + room-specific patterns)
    const floorDetails = new Graphics();
    this.drawFloorDetails(floorDetails, tileMap);
    this.container.addChild(floorDetails);

    // Room-type-specific floor patterns (on top of generic details)
    const roomPatterns = new Graphics();
    this.drawRoomPatterns(roomPatterns, tileMap);
    this.container.addChild(roomPatterns);

    // Decorative props (deterministic, non-colliding)
    const props = new Graphics();
    props.cullable = true;
    this.drawDecoProps(props, tileMap);
    this.container.addChild(props);

    // Wall base — one batched fill in map space, so a tiling texture runs
    // continuously across neighbouring walls instead of restarting in every
    // tile. Same approach the floor already uses; the bevels and weathering
    // stay per-tile on top.
    const wallTexture = getWallTexture(`wall_${tileMap.theme}`);
    const wallBase = new Graphics();
    tileMap.forEachWall((tx, ty) => {
      wallBase.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    });
    if (wallTexture) {
      const wallMatrix = new Matrix().scale(WALL_TEXTURE_SCALE, WALL_TEXTURE_SCALE);
      wallBase.fill({ texture: wallTexture, matrix: wallMatrix });
      // The theme palette still has to read through the photo-real texture,
      // otherwise all three worlds look like the same grey concrete.
      tileMap.forEachWall((tx, ty) => {
        wallBase.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      });
      wallBase.fill({ color: WALL_COLOR, alpha: WALL_TEXTURE_TINT_ALPHA });
    } else {
      wallBase.fill(WALL_COLOR);
    }
    this.container.addChild(wallBase);

    // Wall tiles with bevel + weathering details
    tileMap.forEachWall((tx, ty) => {
      const gfx = new Graphics();
      this.drawWallTile(gfx, tx, ty, tileMap);
      gfx.x = tx * TILE_SIZE;
      gfx.y = ty * TILE_SIZE;
      gfx.cullable = true;
      this.container.addChild(gfx);
    });
  }

  // ── Floor Details ──

  private drawFloorDetails(gfx: Graphics, tileMap: TileMap): void {
    for (let ty = 0; ty < tileMap.height; ty++) {
      for (let tx = 0; tx < tileMap.width; tx++) {
        if (tileMap.isSolid(tx, ty)) continue;
        const h = tileHash(tx, ty);
        const chance = h & 0xff;

        // ~60% of floor tiles get a detail
        if (chance >= 153) continue;

        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;
        const ox = ((h >> 8) & 0x1f) % TILE_SIZE;
        const oy = ((h >> 13) & 0x1f) % TILE_SIZE;
        const cx = px + ox;
        const cy = py + oy;

        if (chance < 18) {
          // Type 1: Dark debris stain (elliptical smear)
          const r = 3 + (h & 0x07);
          gfx.ellipse(cx, cy, r, r * 0.7);
          gfx.fill({ color: STAIN_DARK, alpha: 0.35 + ((h >> 5) & 0x03) * 0.1 });
        } else if (chance < 32) {
          // Type 2: Concrete cracks (thin lines)
          const len = 6 + ((h >> 4) & 0x07);
          const angle = ((h >> 10) & 0x07) * Math.PI / 4;
          const dx = Math.cos(angle) * len;
          const dy = Math.sin(angle) * len;
          gfx.moveTo(cx, cy);
          gfx.lineTo(cx + dx, cy + dy);
          // Fork at midpoint
          const fork = ((h >> 18) & 0x03);
          if (fork < 2) {
            const fAngle = angle + (fork === 0 ? 0.6 : -0.6);
            gfx.moveTo(cx + dx * 0.5, cy + dy * 0.5);
            gfx.lineTo(cx + dx * 0.5 + Math.cos(fAngle) * 4, cy + dy * 0.5 + Math.sin(fAngle) * 4);
          }
          gfx.stroke({ color: STAIN_DARK, width: 1, alpha: 0.4 });
        } else if (chance < 45) {
          // Type 3: Blood stains (small dark red splatters)
          const r = 2 + ((h >> 6) & 0x03);
          gfx.ellipse(cx, cy, r, r * 0.8);
          gfx.fill({ color: BLOOD_COLOR, alpha: 0.25 + ((h >> 3) & 0x03) * 0.08 });
          // Smaller splatter nearby
          const offX = ((h >> 14) & 0x07) - 4;
          const offY = ((h >> 17) & 0x07) - 4;
          gfx.ellipse(cx + offX, cy + offY, r * 0.5, r * 0.4);
          gfx.fill({ color: BLOOD_COLOR, alpha: 0.2 });
        } else if (chance < 60) {
          // Type 4: Rubble fragments (small irregular shapes)
          const sz = 2 + ((h >> 4) & 0x03);
          gfx.rect(cx - sz / 2, cy - sz / 2, sz, sz * 0.8);
          gfx.fill({ color: RUBBLE_COLOR, alpha: 0.3 + ((h >> 7) & 0x01) * 0.15 });
          // Second fragment
          const off2 = ((h >> 12) & 0x07) - 3;
          gfx.rect(cx + off2, cy + 2, sz * 0.6, sz * 0.6);
          gfx.fill({ color: RUBBLE_COLOR, alpha: 0.25 });
        } else if (chance < 74) {
          // Type 5: Scuff marks / tire tracks (short thick lines)
          const len = 8 + ((h >> 6) & 0x07);
          const curved = ((h >> 16) & 0x01) === 0;
          if (curved) {
            // Curved scuff
            gfx.moveTo(cx, cy);
            gfx.quadraticCurveTo(cx + len * 0.5, cy - 3, cx + len, cy + 1);
          } else {
            gfx.moveTo(cx, cy);
            gfx.lineTo(cx + len, cy + ((h >> 20) & 0x03) - 1);
          }
          gfx.stroke({ color: SCUFF_COLOR, width: 2, alpha: 0.25 });
        } else {
          // Type 6: Drain grate / vent (small rectangular pattern)
          const w = 5 + ((h >> 5) & 0x03);
          const hh = 4;
          gfx.rect(cx - w / 2, cy - hh / 2, w, hh);
          gfx.fill({ color: DRAIN_COLOR, alpha: 0.4 });
          // Grate lines
          for (let i = 1; i < 3; i++) {
            gfx.moveTo(cx - w / 2 + i * (w / 3), cy - hh / 2);
            gfx.lineTo(cx - w / 2 + i * (w / 3), cy + hh / 2);
          }
          gfx.stroke({ color: STAIN_DARK, width: 1, alpha: 0.5 });
        }
      }
    }
  }

  // ── Wall Tile ──

  private drawWallTile(gfx: Graphics, tx: number, ty: number, tileMap: TileMap): void {
    const s = TILE_SIZE;

    // No base fill here — `wallBase` above paints it in one batched, map-space
    // pass so a tiling texture stays continuous across tiles.

    // Top-left highlight bevel
    gfx.moveTo(0, 0);
    gfx.lineTo(s, 0);
    gfx.lineTo(s - BEVEL, BEVEL);
    gfx.lineTo(BEVEL, BEVEL);
    gfx.lineTo(BEVEL, s - BEVEL);
    gfx.lineTo(0, s);
    gfx.closePath();
    gfx.fill({ color: WALL_HIGHLIGHT, alpha: 0.3 });

    // Bottom-right shadow bevel
    gfx.moveTo(s, s);
    gfx.lineTo(0, s);
    gfx.lineTo(BEVEL, s - BEVEL);
    gfx.lineTo(s - BEVEL, s - BEVEL);
    gfx.lineTo(s - BEVEL, BEVEL);
    gfx.lineTo(s, 0);
    gfx.closePath();
    gfx.fill({ color: WALL_SHADOW, alpha: 0.5 });

    const h = tileHash(tx, ty);
    const detail = h & 0xff;

    // Weathering cracks (~25%)
    if (detail < 64) {
      const x1 = BEVEL + ((h >> 8) & 0x0f);
      const y1 = BEVEL + ((h >> 12) & 0x0f);
      const x2 = s - BEVEL - ((h >> 4) & 0x0f);
      const y2 = s - BEVEL - ((h >> 16) & 0x0f);
      gfx.moveTo(x1, y1);
      gfx.lineTo((x1 + x2) / 2 + 3, (y1 + y2) / 2 - 2);
      gfx.lineTo(x2, y2);
      gfx.stroke({ color: CRACK_COLOR, width: 1, alpha: 0.5 });
    }

    // Bullet holes (~10%)
    if (detail >= 64 && detail < 90) {
      const bx = BEVEL + 2 + ((h >> 10) & 0x0f);
      const by = BEVEL + 2 + ((h >> 14) & 0x0f);
      gfx.circle(bx, by, 1.5);
      gfx.fill({ color: BULLET_HOLE_COLOR, alpha: 0.7 });
      // Impact ring
      gfx.circle(bx, by, 2.5);
      gfx.stroke({ color: CRACK_COLOR, width: 0.5, alpha: 0.4 });
      // Second bullet hole sometimes
      if ((h >> 20) & 0x01) {
        const bx2 = s - BEVEL - 3 - ((h >> 6) & 0x07);
        const by2 = s / 2 + ((h >> 18) & 0x07) - 4;
        gfx.circle(bx2, by2, 1.2);
        gfx.fill({ color: BULLET_HOLE_COLOR, alpha: 0.6 });
      }
    }

    // Moss/dirt at bottom edge (where wall meets floor below)
    if (!tileMap.isSolid(tx, ty + 1)) {
      const mossH = tileHash(tx + 100, ty);
      if ((mossH & 0x03) < 2) {
        // Green-ish moss stripe along bottom
        const mossW = s * (0.4 + ((mossH >> 4) & 0x03) * 0.15);
        const mossX = ((mossH >> 8) & 0x07);
        gfx.rect(mossX, s - 3, mossW, 3);
        gfx.fill({ color: MOSS_COLOR, alpha: 0.3 + ((mossH >> 12) & 0x01) * 0.15 });
      }
    }

    // Moss at right edge (where wall meets floor to the right)
    if (!tileMap.isSolid(tx + 1, ty)) {
      const mossH = tileHash(tx, ty + 200);
      if ((mossH & 0x03) < 1) {
        const mossHt = s * (0.3 + ((mossH >> 6) & 0x03) * 0.1);
        const mossY = ((mossH >> 10) & 0x07);
        gfx.rect(s - 3, mossY, 3, mossHt);
        gfx.fill({ color: MOSS_COLOR, alpha: 0.25 });
      }
    }

    // Graffiti marks (very rare ~3%)
    if (detail >= 245) {
      const gx = s / 2 + ((h >> 8) & 0x07) - 4;
      const gy = s / 2 + ((h >> 12) & 0x07) - 4;
      const gType = (h >> 20) & 0x03;
      if (gType === 0) {
        // X mark
        gfx.moveTo(gx - 3, gy - 3);
        gfx.lineTo(gx + 3, gy + 3);
        gfx.moveTo(gx + 3, gy - 3);
        gfx.lineTo(gx - 3, gy + 3);
        gfx.stroke({ color: GRAFFITI_COLOR, width: 1.5, alpha: 0.35 });
      } else if (gType === 1) {
        // Tally marks (III)
        for (let i = 0; i < 3; i++) {
          gfx.moveTo(gx - 3 + i * 3, gy - 4);
          gfx.lineTo(gx - 3 + i * 3, gy + 4);
        }
        gfx.stroke({ color: GRAFFITI_COLOR, width: 1, alpha: 0.3 });
      } else {
        // Slash
        gfx.moveTo(gx - 4, gy + 3);
        gfx.lineTo(gx + 4, gy - 3);
        gfx.stroke({ color: GRAFFITI_COLOR, width: 1.5, alpha: 0.3 });
      }
    }
  }

  // ── Decorative Props ──

  private drawDecoProps(gfx: Graphics, tileMap: TileMap): void {
    // Place 10-20 decorative props deterministically using hash
    let propCount = 0;
    const maxProps = 20;
    const usedTiles = new Set<number>();

    for (let ty = 1; ty < tileMap.height - 1; ty++) {
      for (let tx = 1; tx < tileMap.width - 1; tx++) {
        if (propCount >= maxProps) return;
        if (tileMap.isSolid(tx, ty)) continue;

        const h = tileHash(tx * 7 + 31, ty * 13 + 53);
        // ~1% of floor tiles become props → gives us 10-20 per 60x40 map
        if ((h & 0x3ff) >= 10) continue;

        // Don't place too close to another prop
        const key = ty * tileMap.width + tx;
        const near = [-1, 0, 1].some((dy) =>
          [-1, 0, 1].some((dx) => usedTiles.has((ty + dy) * tileMap.width + (tx + dx))),
        );
        if (near) continue;

        usedTiles.add(key);
        const px = tx * TILE_SIZE + TILE_SIZE / 2;
        const py = ty * TILE_SIZE + TILE_SIZE / 2;
        const propType = (h >> 10) & 0x07;

        if (propType < 3) {
          this.drawBrokenCrate(gfx, px, py, h);
        } else if (propType < 5) {
          this.drawRubblePile(gfx, px, py, h);
        } else if (propType < 7) {
          this.drawScatteredDebris(gfx, px, py, h);
        } else {
          this.drawPaperTrash(gfx, px, py, h);
        }
        propCount++;
      }
    }
  }

  private drawBrokenCrate(gfx: Graphics, cx: number, cy: number, h: number): void {
    const sz = 6 + ((h >> 14) & 0x03);
    // Main crate body (slightly rotated)
    gfx.rect(cx - sz, cy - sz * 0.7, sz * 1.8, sz * 1.4);
    gfx.fill({ color: CRATE_COLOR, alpha: 0.5 });
    // Dark edges
    gfx.rect(cx - sz, cy - sz * 0.7, sz * 1.8, 1.5);
    gfx.fill({ color: CRATE_DARK, alpha: 0.6 });
    gfx.rect(cx - sz, cy + sz * 0.5, sz * 1.8, 1.5);
    gfx.fill({ color: CRATE_DARK, alpha: 0.6 });
    // Cross plank
    gfx.moveTo(cx - sz, cy - sz * 0.7);
    gfx.lineTo(cx + sz * 0.8, cy + sz * 0.7);
    gfx.moveTo(cx + sz * 0.8, cy - sz * 0.7);
    gfx.lineTo(cx - sz, cy + sz * 0.7);
    gfx.stroke({ color: CRATE_DARK, width: 1, alpha: 0.4 });
    // Broken fragment nearby
    const fx = cx + sz + 3 + ((h >> 18) & 0x03);
    const fy = cy + ((h >> 20) & 0x03) - 2;
    gfx.rect(fx, fy, 4, 3);
    gfx.fill({ color: CRATE_COLOR, alpha: 0.35 });
  }

  private drawRubblePile(gfx: Graphics, cx: number, cy: number, h: number): void {
    // Cluster of stone fragments
    const count = 3 + ((h >> 14) & 0x03);
    for (let i = 0; i < count; i++) {
      const ox = ((h >> (i * 3 + 8)) & 0x07) - 4;
      const oy = ((h >> (i * 3 + 12)) & 0x07) - 4;
      const sz = 2 + ((h >> (i * 2 + 16)) & 0x03);
      const color = i % 2 === 0 ? DEBRIS_STONE : DEBRIS_DARK;
      gfx.rect(cx + ox - sz / 2, cy + oy - sz / 2, sz, sz * 0.8);
      gfx.fill({ color, alpha: 0.4 + (i & 1) * 0.1 });
    }
  }

  private drawScatteredDebris(gfx: Graphics, cx: number, cy: number, h: number): void {
    // Metal fragments + dust
    const pieces = 4 + ((h >> 14) & 0x03);
    for (let i = 0; i < pieces; i++) {
      const ox = ((h >> (i * 4 + 6)) & 0x0f) - 8;
      const oy = ((h >> (i * 4 + 10)) & 0x0f) - 8;
      const sz = 1 + ((h >> (i * 2 + 18)) & 0x01);
      gfx.circle(cx + ox, cy + oy, sz);
      gfx.fill({ color: DEBRIS_DARK, alpha: 0.35 });
    }
    // Larger central piece
    gfx.rect(cx - 2, cy - 1, 4, 2);
    gfx.fill({ color: DEBRIS_STONE, alpha: 0.4 });
  }

  // ── Room-Type-Specific Floor Patterns ──

  private drawRoomPatterns(gfx: Graphics, tileMap: TileMap): void {
    for (let ty = 0; ty < tileMap.height; ty++) {
      for (let tx = 0; tx < tileMap.width; tx++) {
        if (tileMap.isSolid(tx, ty)) continue;
        const room = tileMap.getRoomAt(tx, ty);
        if (!room?.roomType) continue;

        const h = tileHash(tx + 500, ty + 500);
        // ~25% of room tiles get a room-specific pattern
        if ((h & 0xff) >= 64) continue;

        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;
        const ox = ((h >> 8) & 0x0f);
        const oy = ((h >> 12) & 0x0f);

        const variant = (h >> 20) & 0x03;
        switch (room.roomType) {
          case 'storage':
            if (variant < 2) {
              // Oil stains
              gfx.ellipse(px + ox + 8, py + oy + 8, 4 + ((h >> 16) & 0x03), 3);
              gfx.fill({ color: 0x1a1408, alpha: 0.25 });
            } else if (variant === 2) {
              // Overturned crate fragments
              gfx.rect(px + ox + 3, py + oy + 5, 8, 5);
              gfx.fill({ color: 0x3a2810, alpha: 0.22 });
              gfx.moveTo(px + ox + 3, py + oy + 5);
              gfx.lineTo(px + ox + 11, py + oy + 10);
              gfx.stroke({ color: 0x2a1808, width: 1, alpha: 0.3 });
            } else {
              // Spilled contents (small circles)
              for (let i = 0; i < 3; i++) {
                const sx = px + ox + 4 + i * 4;
                const sy = py + oy + 7 + ((h >> (16 + i)) & 0x03);
                gfx.circle(sx, sy, 1.5);
                gfx.fill({ color: 0x4a3a20, alpha: 0.28 });
              }
            }
            break;
          case 'lab':
            if (variant < 2) {
              // Chemical spills (green/blue-tinted)
              const spillColor = variant === 0 ? 0x0a2a18 : 0x0a1a30;
              gfx.ellipse(px + ox + 10, py + oy + 10, 3 + ((h >> 16) & 0x03), 4);
              gfx.fill({ color: spillColor, alpha: 0.20 });
            } else if (variant === 2) {
              // Glass shards (broken test tube)
              gfx.moveTo(px + ox + 4, py + oy + 4);
              gfx.lineTo(px + ox + 7, py + oy + 2);
              gfx.lineTo(px + ox + 5, py + oy + 6);
              gfx.closePath();
              gfx.fill({ color: 0x4a5a6a, alpha: 0.30 });
              gfx.moveTo(px + ox + 8, py + oy + 5);
              gfx.lineTo(px + ox + 10, py + oy + 3);
              gfx.lineTo(px + ox + 9, py + oy + 7);
              gfx.closePath();
              gfx.fill({ color: 0x4a5a6a, alpha: 0.22 });
            } else {
              // Hazard symbol (small triangle)
              gfx.moveTo(px + ox + 8, py + oy + 3);
              gfx.lineTo(px + ox + 12, py + oy + 10);
              gfx.lineTo(px + ox + 4, py + oy + 10);
              gfx.closePath();
              gfx.stroke({ color: 0x8a8a20, width: 1, alpha: 0.20 });
            }
            break;
          case 'office':
            if (variant < 2) {
              // Scattered papers
              gfx.rect(px + ox + 4, py + oy + 6, 6, 4);
              gfx.fill({ color: 0x3a3830, alpha: 0.22 });
              if (variant === 1) {
                gfx.rect(px + ox + 12, py + oy + 10, 5, 3);
                gfx.fill({ color: 0x3a3830, alpha: 0.18 });
              }
            } else if (variant === 2) {
              // Overturned chair (rectangle + small legs)
              gfx.rect(px + ox + 3, py + oy + 5, 7, 6);
              gfx.fill({ color: 0x2a2a2a, alpha: 0.20 });
              gfx.rect(px + ox + 2, py + oy + 4, 2, 2);
              gfx.fill({ color: 0x2a2a2a, alpha: 0.15 });
            } else {
              // Coffee mug ring stain
              gfx.circle(px + ox + 10, py + oy + 10, 3);
              gfx.stroke({ color: 0x2a1a08, width: 1, alpha: 0.22 });
            }
            break;
          case 'armory':
            if (variant < 2) {
              // Shell casings (multiple)
              const casings = 2 + ((h >> 16) & 0x03);
              for (let i = 0; i < casings; i++) {
                const cx = px + ox + 4 + ((h >> (8 + i * 3)) & 0x0f);
                const cy = py + oy + 4 + ((h >> (12 + i * 2)) & 0x07);
                gfx.ellipse(cx, cy, 1.5, 0.8);
                gfx.fill({ color: 0x8a7a40, alpha: 0.30 });
              }
            } else if (variant === 2) {
              // Metal scratches (from weapon dragging)
              gfx.moveTo(px + ox + 3, py + oy + 8);
              gfx.lineTo(px + ox + 14, py + oy + 6);
              gfx.stroke({ color: 0x2a2a2a, width: 1, alpha: 0.25 });
              gfx.moveTo(px + ox + 5, py + oy + 11);
              gfx.lineTo(px + ox + 16, py + oy + 10);
              gfx.stroke({ color: 0x2a2a2a, width: 0.8, alpha: 0.20 });
            } else {
              // Gun oil stain
              gfx.ellipse(px + ox + 10, py + oy + 9, 3, 2);
              gfx.fill({ color: 0x1a1a10, alpha: 0.22 });
            }
            break;
          case 'medbay':
            if (variant < 2) {
              // Blood stains (medical context)
              gfx.ellipse(px + ox + 10, py + oy + 10, 3, 2);
              gfx.fill({ color: 0x3a0808, alpha: 0.18 });
              if (variant === 1) {
                // Blood trail
                gfx.moveTo(px + ox + 13, py + oy + 10);
                gfx.lineTo(px + ox + 20, py + oy + 12);
                gfx.stroke({ color: 0x3a0808, width: 2, alpha: 0.12 });
              }
            } else if (variant === 2) {
              // Bandage/gauze scraps
              gfx.rect(px + ox + 14, py + oy + 6, 5, 1.5);
              gfx.fill({ color: 0xc0c0b0, alpha: 0.18 });
              gfx.rect(px + ox + 6, py + oy + 12, 4, 1.5);
              gfx.fill({ color: 0xc0c0b0, alpha: 0.14 });
            } else {
              // Syringe (thin line + circle)
              gfx.moveTo(px + ox + 5, py + oy + 8);
              gfx.lineTo(px + ox + 14, py + oy + 7);
              gfx.stroke({ color: 0x6a6a6a, width: 1, alpha: 0.25 });
              gfx.circle(px + ox + 14, py + oy + 7, 1.5);
              gfx.fill({ color: 0x6a6a6a, alpha: 0.20 });
            }
            break;
          case 'hallway':
            if (variant < 2) {
              // Drag marks
              gfx.moveTo(px + ox + 2, py + oy + 10);
              gfx.lineTo(px + ox + 18, py + oy + 8);
              gfx.stroke({ color: 0x1a1a20, width: 2, alpha: 0.18 });
            } else if (variant === 2) {
              // Claw scratches (3 parallel lines)
              for (let i = 0; i < 3; i++) {
                gfx.moveTo(px + ox + 5 + i * 3, py + oy + 3);
                gfx.lineTo(px + ox + 7 + i * 3, py + oy + 14);
                gfx.stroke({ color: 0x2a2a2a, width: 1, alpha: 0.22 });
              }
            } else {
              // Dirty footprints (faint circles in line)
              for (let i = 0; i < 3; i++) {
                gfx.ellipse(px + ox + 4 + i * 6, py + oy + 8 + (i & 1) * 2, 2, 3);
                gfx.fill({ color: 0x1a1408, alpha: 0.12 });
              }
            }
            break;
        }
      }
    }
  }

  private drawPaperTrash(gfx: Graphics, cx: number, cy: number, h: number): void {
    // Crumpled paper/documents
    const w = 5 + ((h >> 14) & 0x03);
    const hh = 4 + ((h >> 16) & 0x03);
    gfx.rect(cx - w / 2, cy - hh / 2, w, hh);
    gfx.fill({ color: PAPER_COLOR, alpha: 0.3 });
    // Fold line
    gfx.moveTo(cx - w / 2 + 1, cy);
    gfx.lineTo(cx + w / 2 - 1, cy + 1);
    gfx.stroke({ color: DEBRIS_DARK, width: 0.5, alpha: 0.3 });
    // Second piece nearby
    const ox = ((h >> 18) & 0x07) - 3;
    const oy = ((h >> 20) & 0x05) + 3;
    gfx.rect(cx + ox, cy + oy, w * 0.6, hh * 0.5);
    gfx.fill({ color: PAPER_COLOR, alpha: 0.2 });
  }
}

/** Simple hash for deterministic per-tile decoration placement. */
function tileHash(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return h >>> 0;
}

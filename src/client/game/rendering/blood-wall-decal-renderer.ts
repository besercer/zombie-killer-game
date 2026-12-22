import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';
import { Container } from 'pixi.js';

import type { GoreLevel } from '../../setup/create-effects';

import { BaseDecalRenderer } from './base-decal-renderer';
import type { DecalRendererConfig } from './base-decal-renderer';

/** Max blood wall splatters before oldest eviction. */
const MAX_SPLATTERS = 50;

/** How long splatters persist (ms). */
const SPLATTER_LIFETIME = 20_000;

/** Fade duration before removal (ms). */
const FADE_DURATION = 5_000;

/** Proximity threshold (world units) — zombie must die within this distance of a wall tile. */
const WALL_PROXIMITY = TILE_SIZE;

/** Blood colors for wall splatters. */
const BLOOD_COLORS = [0x5a0000, 0x3a0000, 0x6b0000, 0x800000, 0x2a0000];

/** Cardinal direction offsets for wall detection. */
const CARDINALS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 0, dy: -1 }, // north
  { dx: 0, dy: 1 },  // south
  { dx: -1, dy: 0 }, // west
  { dx: 1, dy: 0 },  // east
];

interface BloodWallSplatter {
  x: number;
  y: number;
  /** Direction the splatter faces (toward the wall). */
  wallAngle: number;
  radiusW: number;
  radiusH: number;
  life: number;
  color: number;
}

/**
 * Renders blood splatter decals on walls when zombies die nearby.
 * Only active when gore level >= 1. Splatters are drawn as
 * half-ellipses against the nearest wall face.
 */
export class BloodWallDecalRenderer extends BaseDecalRenderer<BloodWallSplatter> {
  private level: GoreLevel = 0;

  constructor(
    parent: Container,
    private readonly tileMap: TileMap,
  ) {
    super(parent);
  }

  /** Set gore level (0=off, 1=light, 2=brutal). */
  setLevel(level: GoreLevel): void {
    this.level = level;
    if (level === 0) {
      this.clear();
    }
  }

  /**
   * Attempt to spawn a blood wall splatter at the given world position.
   * Only spawns if there is a wall within WALL_PROXIMITY.
   */
  spawn(x: number, y: number): void {
    if (this.level === 0) return;

    const tile = this.tileMap.worldToTile(x, y);

    // Find nearest adjacent wall
    let wallDir: { dx: number; dy: number } | null = null;
    for (const dir of CARDINALS) {
      if (this.tileMap.isSolid(tile.x + dir.dx, tile.y + dir.dy)) {
        wallDir = dir;
        break;
      }
    }
    if (!wallDir) return;

    // Check actual world distance to the wall edge
    const wallCenterX = (tile.x + wallDir.dx + 0.5) * TILE_SIZE;
    const wallCenterY = (tile.y + wallDir.dy + 0.5) * TILE_SIZE;
    const dist = Math.hypot(x - wallCenterX, y - wallCenterY);
    if (dist > WALL_PROXIMITY) return;

    // Position splatter at the wall face
    const wallAngle = Math.atan2(wallDir.dy, wallDir.dx);
    // Place on the boundary between floor and wall
    const splatX = (tile.x + 0.5) * TILE_SIZE + wallDir.dx * TILE_SIZE * 0.5;
    const splatY = (tile.y + 0.5) * TILE_SIZE + wallDir.dy * TILE_SIZE * 0.5;

    const baseRadius = this.level >= 2 ? 10 : 7;

    this.addDecal({
      x: splatX,
      y: splatY,
      wallAngle,
      radiusW: baseRadius + Math.random() * 6,
      radiusH: (baseRadius * 0.5) + Math.random() * 3,
      life: SPLATTER_LIFETIME,
      color: BLOOD_COLORS[Math.floor(Math.random() * BLOOD_COLORS.length)] ?? 0x5a0000,
    });
  }

  protected override shouldUpdate(): boolean {
    return this.level > 0 && this.decals.length > 0;
  }

  protected override getConfig(): DecalRendererConfig {
    return { maxDecals: MAX_SPLATTERS, fadeDuration: FADE_DURATION };
  }

  protected override getBaseAlpha(): number {
    return this.level >= 2 ? 0.6 : 0.4;
  }

  protected override drawDecal(s: BloodWallSplatter, alpha: number): void {
    // Main splatter ellipse — stretched along the wall
    this.gfx.ellipse(s.x, s.y, s.radiusW, s.radiusH);
    this.gfx.fill({ color: s.color, alpha });

    // Drip streaks going away from the wall (gravity effect)
    const dripAngle = s.wallAngle + Math.PI; // opposite direction
    for (let j = 0; j < 2; j++) {
      const offset = (j - 0.5) * s.radiusW * 0.6;
      const perpX = -Math.sin(s.wallAngle) * offset;
      const perpY = Math.cos(s.wallAngle) * offset;
      const dripLen = 4 + Math.random() * 6;
      const ex = s.x + perpX + Math.cos(dripAngle) * dripLen;
      const ey = s.y + perpY + Math.sin(dripAngle) * dripLen;
      this.gfx.moveTo(s.x + perpX, s.y + perpY);
      this.gfx.lineTo(ex, ey);
      this.gfx.stroke({ color: 0x3a0000, width: 1.5, alpha: alpha * 0.6 });
    }

    // Small droplet near base
    const dropOx = Math.cos(dripAngle) * (s.radiusH + 2);
    const dropOy = Math.sin(dripAngle) * (s.radiusH + 2);
    this.gfx.circle(s.x + dropOx, s.y + dropOy, 2);
    this.gfx.fill({ color: 0x2a0000, alpha: alpha * 0.5 });
  }
}

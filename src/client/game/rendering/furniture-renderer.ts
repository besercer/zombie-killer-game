import { TILE_SIZE } from '@shared/constants';
import { isLootableFurniture } from '@shared/game/components/loot-container';
import type { EventBus } from '@shared/game/events/event-bus';
import type { TileMap } from '@shared/map/tile-map';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import { FURNITURE_COLORS, FURNITURE_COLOR_DEFAULT, FURNITURE_SHADOW_ALPHA, FURNITURE_SHADOW_OFFSET } from './renderer-constants';

/** Rim colour/alpha marking a loot container that has not been emptied yet. */
const LOOT_GLOW_COLOR = 0xffcc55;
const LOOT_GLOW_ALPHA = 0.5;

/**
 * Renders static furniture items on the map.
 *
 * Furniture is drawn once at initialization (no per-frame updates).
 * Each furniture type gets a distinct visual based on its type.
 */
export class FurnitureRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly sprites: Graphics[] = [];
  /** Glow overlays for still-full loot containers, keyed by "tileX,tileY". */
  private readonly lootGlows = new Map<string, Graphics>();

  constructor(
    private readonly container: Container,
    tileMap: TileMap,
    eventBus?: EventBus,
  ) {
    this.build(tileMap);

    // A looted container loses its glow and reads as scenery from then on.
    eventBus?.on('container:looted', ({ tileX, tileY }) => {
      this.clearLootGlow(tileX, tileY);
    });
  }

  /**
   * Re-draw all furniture for the current map.
   *
   * Furniture used to be drawn once in the constructor, which meant a theme
   * rotation left the previous layout's props on screen — the same snapshot bug
   * the light renderer had (#612). Called from the map-rebuild hook.
   */
  rebuild(ctx: MapRebuildContext): void {
    this.build(ctx.tileMap);
  }

  private build(tileMap: TileMap): void {
    for (const sprite of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.length = 0;
    this.lootGlows.clear();

    for (const item of tileMap.furniture) {
      const g = new Graphics();
      this.drawFurniture(g, item.furnitureType, item.w, item.h);
      g.x = item.x * TILE_SIZE;
      g.y = item.y * TILE_SIZE;
      this.container.addChild(g);
      this.sprites.push(g);

      // Lootable containers get a faint rim so the player can tell an intact
      // container from the deliberately broken-open `crate` (#597/#565).
      if (isLootableFurniture(item.furnitureType)) {
        const glow = new Graphics();
        glow.rect(-2, -2, item.w * TILE_SIZE + 4, item.h * TILE_SIZE + 4);
        glow.stroke({ width: 2, color: LOOT_GLOW_COLOR, alpha: LOOT_GLOW_ALPHA });
        glow.x = item.x * TILE_SIZE;
        glow.y = item.y * TILE_SIZE;
        this.container.addChild(glow);
        this.sprites.push(glow);
        this.lootGlows.set(`${String(item.x)},${String(item.y)}`, glow);
      }
    }
  }

  /** Hide the "still full" rim of one container. */
  private clearLootGlow(tileX: number, tileY: number): void {
    const key = `${String(tileX)},${String(tileY)}`;
    const glow = this.lootGlows.get(key);
    if (!glow) return;
    glow.visible = false;
    this.lootGlows.delete(key);
  }

  private drawFurniture(g: Graphics, type: string, tileW: number, tileH: number): void {
    const px = tileW * TILE_SIZE;
    const py = tileH * TILE_SIZE;
    const colors = FURNITURE_COLORS[type] ?? FURNITURE_COLOR_DEFAULT;

    // Drop shadow (offset dark rect behind furniture)
    g.rect(FURNITURE_SHADOW_OFFSET, FURNITURE_SHADOW_OFFSET, px, py);
    g.fill({ color: 0x000000, alpha: FURNITURE_SHADOW_ALPHA });

    // Base shape
    g.rect(0, 0, px, py);
    g.fill(colors.fill);

    // Type-specific details
    switch (type) {
      case 'crate':
        this.drawCrate(g, px, py, colors);
        break;
      case 'shelf':
        this.drawShelf(g, px, py, colors);
        break;
      case 'lab_bench':
        this.drawLabBench(g, px, py, colors);
        break;
      case 'equipment':
        this.drawEquipment(g, px, py, colors);
        break;
      case 'desk':
        this.drawDesk(g, px, py, colors);
        break;
      case 'filing_cabinet':
        this.drawFilingCabinet(g, px, py, colors);
        break;
      case 'weapon_rack':
        this.drawWeaponRack(g, px, py, colors);
        break;
      case 'ammo_crate':
        this.drawAmmoCrate(g, px, py, colors);
        break;
      case 'medical_bed':
        this.drawMedicalBed(g, px, py, colors);
        break;
      case 'supply_cabinet':
        this.drawSupplyCabinet(g, px, py, colors);
        break;
      case 'vending_machine':
        this.drawVendingMachine(g, px, py, colors);
        break;
      default:
        // Generic box
        break;
    }

    // Outline — brighter than walls for visibility
    g.rect(0, 0, px, py);
    g.stroke({ color: colors.outline, width: 2 });

    // Top-left highlight edge (3D bevel — brighter for furniture distinction)
    g.moveTo(0, py);
    g.lineTo(0, 0);
    g.lineTo(px, 0);
    g.stroke({ color: 0xffffff, width: 1.0, alpha: 0.22 });

    // Cool rim light (#591 Dark & Readable): keeps the silhouette readable
    // when the fog darkens — reads as ambient moonlight catching the edge
    g.moveTo(1, py - 1);
    g.lineTo(1, 1);
    g.lineTo(px - 1, 1);
    g.stroke({ color: 0x9fb4c8, width: 1.5, alpha: 0.4 });
  }

  private drawCrate(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Broken/opened crate — lid ajar, planks cracked (signals: not lootable)
    // Broken diagonal plank (only one, snapped midway)
    g.moveTo(2, 2);
    g.lineTo(w * 0.55, h * 0.55);
    g.stroke({ color: c.accent, width: 2 });
    // Loose plank fragment (detached from opposite corner)
    g.moveTo(w - 2, h * 0.3);
    g.lineTo(w * 0.5, h - 2);
    g.stroke({ color: c.accent, width: 1.5, alpha: 0.6 });
    // Empty interior darkness showing through gap
    g.rect(w * 0.25, h * 0.3, w * 0.35, h * 0.35);
    g.fill({ color: 0x1a1208, alpha: 0.5 });
    // Bent nails (only 2, others missing)
    g.circle(3, 3, 1.5);
    g.fill(0x3a3a3a);
    g.circle(w - 3, h - 3, 1.5);
    g.fill(0x3a3a3a);
  }

  private drawShelf(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Horizontal shelf lines
    const shelves = Math.max(2, Math.floor(h / 10));
    for (let i = 1; i < shelves; i++) {
      const y = (h / shelves) * i;
      g.moveTo(1, y);
      g.lineTo(w - 1, y);
      g.stroke({ color: c.accent, width: 1.5 });
    }
    // Items on shelves (small dots)
    for (let i = 0; i < shelves; i++) {
      const y = (h / shelves) * i + h / shelves * 0.5;
      g.circle(w * 0.3, y, 2);
      g.fill(0x8a6a4a);
      g.circle(w * 0.7, y, 2);
      g.fill(0x6a8a5a);
    }
  }

  private drawLabBench(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Top surface highlight
    g.rect(2, 2, w - 4, 3);
    g.fill(c.accent);
    // Beakers/test tubes
    g.rect(w * 0.2, 6, 3, 8);
    g.fill(0x88bbdd);
    g.rect(w * 0.5, 5, 4, 10);
    g.fill(0xdd8888);
    g.rect(w * 0.75, 7, 3, 7);
    g.fill(0x88dd88);
  }

  private drawEquipment(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Screen/display
    g.rect(4, 4, w - 8, h * 0.4);
    g.fill(c.accent);
    // Indicator lights
    g.circle(w * 0.3, h * 0.7, 2);
    g.fill(0x44ff44);
    g.circle(w * 0.5, h * 0.7, 2);
    g.fill(0xff4444);
    g.circle(w * 0.7, h * 0.7, 2);
    g.fill(0xffaa00);
  }

  private drawDesk(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Desktop surface
    g.rect(2, 2, w - 4, h - 4);
    g.fill(c.accent);
    // Paper/keyboard
    g.rect(w * 0.15, h * 0.2, w * 0.3, h * 0.3);
    g.fill(0xeeeedd);
    g.rect(w * 0.55, h * 0.3, w * 0.3, h * 0.15);
    g.fill(0x2a2a2a);
  }

  private drawFilingCabinet(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Drawer lines
    const drawers = 3;
    for (let i = 1; i < drawers; i++) {
      const y = (h / drawers) * i;
      g.moveTo(2, y);
      g.lineTo(w - 2, y);
      g.stroke({ color: c.accent, width: 1 });
    }
    // Handles
    for (let i = 0; i < drawers; i++) {
      const y = (h / drawers) * i + h / drawers * 0.5;
      g.rect(w * 0.35, y - 1, w * 0.3, 2);
      g.fill(c.accent);
    }
  }

  private drawWeaponRack(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Horizontal bars
    g.moveTo(2, h * 0.3);
    g.lineTo(w - 2, h * 0.3);
    g.moveTo(2, h * 0.7);
    g.lineTo(w - 2, h * 0.7);
    g.stroke({ color: c.accent, width: 2 });
    // Weapon silhouettes
    g.rect(w * 0.15, h * 0.35, w * 0.2, 3);
    g.fill(0x5a5a5a);
    g.rect(w * 0.55, h * 0.35, w * 0.25, 3);
    g.fill(0x5a5a5a);
    g.rect(w * 0.3, h * 0.55, w * 0.3, 3);
    g.fill(0x5a5a5a);
  }

  private drawAmmoCrate(g: Graphics, w: number, h: number, _c: { accent: number }): void {
    // Open/emptied ammo crate — lid off, empty inside (signals: already looted)
    // Faded stencil markings
    g.moveTo(w * 0.2, h * 0.3);
    g.lineTo(w * 0.8, h * 0.3);
    g.stroke({ color: 0xcccc44, width: 1.5, alpha: 0.4 });
    g.moveTo(w * 0.2, h * 0.7);
    g.lineTo(w * 0.8, h * 0.7);
    g.stroke({ color: 0xcccc44, width: 1.5, alpha: 0.4 });
    // Open lid (slightly ajar, within tile bounds)
    g.rect(1, 1, w * 0.45, 3);
    g.fill({ color: 0x3a4a22, alpha: 0.5 });
    // Empty dark interior visible
    g.rect(w * 0.15, h * 0.35, w * 0.7, h * 0.3);
    g.fill({ color: 0x1a2210, alpha: 0.4 });
    // One broken latch (other missing)
    g.rect(3, h * 0.45, 4, 3);
    g.fill({ color: 0x8a8a8a, alpha: 0.5 });
  }

  private drawMedicalBed(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Mattress
    g.rect(3, 3, w - 6, h - 6);
    g.fill(0xeeeedd);
    // Medical cross
    const cx = w / 2;
    const cy = h / 2;
    g.rect(cx - 3, cy - 8, 6, 16);
    g.fill(c.accent);
    g.rect(cx - 8, cy - 3, 16, 6);
    g.fill(c.accent);
  }

  private drawSupplyCabinet(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Door line
    g.moveTo(w / 2, 2);
    g.lineTo(w / 2, h - 2);
    g.stroke({ color: 0x999999, width: 1 });
    // Red cross
    const cx = w / 2;
    const cy = h / 2;
    g.rect(cx - 2, cy - 5, 4, 10);
    g.fill(c.accent);
    g.rect(cx - 5, cy - 2, 10, 4);
    g.fill(c.accent);
  }

  private drawVendingMachine(g: Graphics, w: number, h: number, c: { accent: number }): void {
    // Screen glow
    g.rect(4, 3, w - 8, h * 0.35);
    g.fill(c.accent);
    // Product slots (grid)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        g.rect(4 + col * (w - 8) / 2, h * 0.45 + row * h * 0.2, (w - 12) / 2, h * 0.15);
        g.fill(0x2a3a4a);
      }
    }
  }

  destroy(): void {
    for (const sprite of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.length = 0;
  }
}

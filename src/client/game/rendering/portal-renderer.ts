import { TILE_SIZE } from '@shared/constants';
import { PortalStore } from '@shared/game/components/portal';
import type { World } from '@shared/game/ecs/World';
import type { MapThemeId } from '@shared/map/themes';
import type { TileMap } from '@shared/map/tile-map';
import type { Container } from 'pixi.js';
import { Graphics, Text } from 'pixi.js';

import { t } from '../../i18n/translator';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import { PROMPT_DISTANCE } from './renderer-constants';

/**
 * Per-theme look. A portal is a hole in the world, so it borrows the theme's own
 * language rather than being one generic blue pad everywhere: a bolted
 * maintenance hatch down in the bunker, a lit teleporter pad in the lab, a
 * breathing flesh sluice in the hive.
 */
interface PortalSkin {
  /** Glow and rim colour. */
  glow: number;
  /** Inner plate colour. */
  plate: number;
  /** How many spokes/ribs the plate gets — cheap silhouette variation. */
  spokes: number;
}

const PORTAL_SKINS: Record<MapThemeId, PortalSkin> = {
  bunker: { glow: 0xffaa33, plate: 0x4a3a24, spokes: 6 },
  lab: { glow: 0x66bbff, plate: 0x23303c, spokes: 8 },
  hive: { glow: 0x77dd44, plate: 0x2c3a22, spokes: 5 },
};

const PROMPT_RANGE_SQ = PROMPT_DISTANCE * PROMPT_DISTANCE;

/** Glow pulse: slow enough to read as "powered", not as an alarm. */
const PULSE_FREQ = (0.55 * Math.PI * 2) / 1000;
const GLOW_ALPHA_MIN = 0.18;
const GLOW_ALPHA_MAX = 0.55;
/** While a pair is cooling down both pads dim to this fraction of their glow. */
const COOLDOWN_DIM = 0.3;

/** One drawn pad. Keyed by tile, never by entity id — see the class doc. */
interface PadGfx {
  glow: Graphics;
  plate: Graphics;
  tileX: number;
  tileY: number;
}

/**
 * Draws portal pads and the `[E]` prompt (#596).
 *
 * Two deliberate choices, both from bugs this codebase already paid for:
 *
 * - Pads are rebuilt from the TileMap via `rebuild()`, called from the
 *   `onMapRebuilt` hook. Drawing once in the constructor is what left the old
 *   layout's lights (#612) and furniture (#597) on screen after a rotation.
 * - Pads are keyed by **tile**, not by entity id. Entity ids are generational
 *   and every rebuild invalidates them, which is the still-open defect in
 *   `DoorRenderer`, `BarricadeRenderer` and `ExplosiveBarrelRenderer`. Cooldown
 *   state is matched back onto the pads by coordinate each frame.
 */
export class PortalRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly pads: PadGfx[] = [];
  private readonly promptGfx = new Graphics();
  private readonly promptLabel: Text;
  private pulseTimer = 0;
  private skin: PortalSkin = PORTAL_SKINS.bunker;

  constructor(
    private readonly container: Container,
    tileMap: TileMap,
  ) {
    this.promptLabel = new Text({
      text: '',
      style: {
        fontSize: 9,
        fontWeight: 'bold',
        fontFamily: 'monospace',
        fill: 0x88ffcc,
        stroke: { color: 0x000000, width: 2 },
        align: 'center',
      },
    });
    this.promptLabel.anchor.set(0.5, 0.5);
    this.promptGfx.visible = false;
    this.promptLabel.visible = false;
    this.container.addChild(this.promptGfx);
    this.container.addChild(this.promptLabel);

    this.build(tileMap);
  }

  /** Re-draw every pad for the current map. Called from the map-rebuild hook. */
  rebuild(ctx: MapRebuildContext): void {
    this.build(ctx.tileMap);
  }

  private build(tileMap: TileMap): void {
    for (const pad of this.pads) {
      this.container.removeChild(pad.glow);
      this.container.removeChild(pad.plate);
      pad.glow.destroy();
      pad.plate.destroy();
    }
    this.pads.length = 0;
    this.skin = PORTAL_SKINS[tileMap.theme];

    for (const portal of tileMap.portals) {
      for (const end of [
        { x: portal.ax, y: portal.ay },
        { x: portal.bx, y: portal.by },
      ]) {
        const glow = new Graphics();
        const plate = new Graphics();
        this.drawPlate(plate);
        glow.x = plate.x = end.x * TILE_SIZE;
        glow.y = plate.y = end.y * TILE_SIZE;
        // Glow under the plate so the plate stays readable on top of it.
        this.container.addChild(glow);
        this.container.addChild(plate);
        this.pads.push({ glow, plate, tileX: end.x, tileY: end.y });
      }
    }

    // Pads are added after the prompt was created, so without this they cover
    // it — at boot and again after every rebuild.
    this.container.removeChild(this.promptGfx);
    this.container.addChild(this.promptGfx);
    this.container.removeChild(this.promptLabel);
    this.container.addChild(this.promptLabel);
  }

  /**
   * Animate the glow and place the prompt.
   *
   * `world` is read for the shared cooldown so a dimmed pad tells the player
   * "not yet" before they walk over and press E for nothing.
   */
  update(dt: number, world: World, playerX?: number, playerY?: number): void {
    this.pulseTimer += dt;
    const pulse = (Math.sin(this.pulseTimer * PULSE_FREQ) + 1) / 2;
    const baseAlpha = GLOW_ALPHA_MIN + (GLOW_ALPHA_MAX - GLOW_ALPHA_MIN) * pulse;

    // Cooling-down ends, by tile. Coordinates rather than entity ids — see class doc.
    const cooling = new Set<string>();
    for (const [, portal] of world.query(PortalStore)) {
      if (portal.cooldownMs <= 0) continue;
      cooling.add(`${String(portal.ax)},${String(portal.ay)}`);
      cooling.add(`${String(portal.bx)},${String(portal.by)}`);
    }

    for (const pad of this.pads) {
      const dim = cooling.has(`${String(pad.tileX)},${String(pad.tileY)}`);
      this.drawGlow(pad.glow, dim ? baseAlpha * COOLDOWN_DIM : baseAlpha);
      pad.plate.alpha = dim ? 0.6 : 1;
    }

    this.updatePrompt(playerX, playerY);
  }

  private drawGlow(g: Graphics, alpha: number): void {
    g.clear();
    // Three rings rather than one: a single soft rect reads as a stain on dark
    // floors, while nested rings keep a recognisable circular silhouette.
    g.circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE * 0.95);
    g.fill({ color: this.skin.glow, alpha: alpha * 0.25 });
    g.circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE * 0.7);
    g.fill({ color: this.skin.glow, alpha: alpha * 0.4 });
    g.circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE * 0.45);
    g.fill({ color: this.skin.glow, alpha });
  }

  private drawPlate(g: Graphics): void {
    const c = TILE_SIZE / 2;
    const r = TILE_SIZE * 0.36;

    g.circle(c, c, r);
    g.fill({ color: this.skin.plate, alpha: 0.95 });
    g.circle(c, c, r);
    g.stroke({ width: 2, color: this.skin.glow, alpha: 0.85 });

    // Spokes — the "hatch" read.
    for (let i = 0; i < this.skin.spokes; i++) {
      const angle = (i / this.skin.spokes) * Math.PI * 2;
      g.moveTo(c + Math.cos(angle) * r * 0.35, c + Math.sin(angle) * r * 0.35);
      g.lineTo(c + Math.cos(angle) * r * 0.9, c + Math.sin(angle) * r * 0.9);
      g.stroke({ width: 1.5, color: this.skin.glow, alpha: 0.55 });
    }

    g.circle(c, c, r * 0.28);
    g.fill({ color: this.skin.glow, alpha: 0.7 });
  }

  private updatePrompt(playerX?: number, playerY?: number): void {
    if (playerX === undefined || playerY === undefined) {
      this.promptGfx.visible = false;
      this.promptLabel.visible = false;
      return;
    }

    let nearest: PadGfx | null = null;
    let nearestDistSq = PROMPT_RANGE_SQ;
    for (const pad of this.pads) {
      const cx = pad.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = pad.tileY * TILE_SIZE + TILE_SIZE / 2;
      const distSq = (cx - playerX) * (cx - playerX) + (cy - playerY) * (cy - playerY);
      if (distSq > nearestDistSq) continue;
      nearestDistSq = distSq;
      nearest = pad;
    }

    if (!nearest) {
      this.promptGfx.visible = false;
      this.promptLabel.visible = false;
      return;
    }

    this.promptLabel.text = t('hud.promptPortal');
    const w = 74;
    const h = 16;
    const g = this.promptGfx;
    g.clear();
    g.roundRect(-w / 2, -h / 2, w, h, 3);
    g.fill({ color: 0x050e08, alpha: 0.92 });
    g.roundRect(-w / 2, -h / 2, w, h, 3);
    g.stroke({ color: this.skin.glow, width: 1, alpha: 0.9 });

    const x = nearest.tileX * TILE_SIZE + TILE_SIZE / 2;
    const y = nearest.tileY * TILE_SIZE - 14;
    g.x = this.promptLabel.x = x;
    g.y = this.promptLabel.y = y;
    g.visible = true;
    this.promptLabel.visible = true;
  }

  destroy(): void {
    for (const pad of this.pads) {
      this.container.removeChild(pad.glow);
      this.container.removeChild(pad.plate);
      pad.glow.destroy();
      pad.plate.destroy();
    }
    this.pads.length = 0;
    this.container.removeChild(this.promptGfx);
    this.container.removeChild(this.promptLabel);
    this.promptGfx.destroy();
    this.promptLabel.destroy();
  }
}

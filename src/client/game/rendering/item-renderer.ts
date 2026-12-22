import type { ItemConfig } from '@shared/config';
import { ItemStore } from '@shared/game/components/item';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { TileMap } from '@shared/map/tile-map';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import { getVisibilityAlpha } from './visibility';
import type { VisibilityLightSource } from './visibility';

/** Item visual size (radius). */
const ITEM_RADIUS = 22;
/** Floating bob amplitude (pixels). */
const BOB_AMPLITUDE = 8;
/** Floating bob speed. */
const BOB_SPEED = 0.003;
/** Glow pulse speed. */
const GLOW_SPEED = 0.004;

interface ItemSprite {
  gfx: Graphics;
  itemType: string;
}

/**
 * Renders item pickups as floating, glowing circles with type-specific
 * colors, icons, and animations for clear visual distinction.
 */
export class ItemRenderer {
  private readonly sprites = new Map<number, ItemSprite>();
  private readonly tileMap: TileMap;
  private viewerX = 0;
  private viewerY = 0;
  private viewerRotation = 0;
  private lightSources: ReadonlyArray<VisibilityLightSource> = [];

  constructor(
    private readonly container: Container,
    private readonly world: World,
    private readonly config: ItemConfig,
    tileMap: TileMap,
  ) {
    this.tileMap = tileMap;
  }

  /** Set the viewer position and facing direction for fog-of-war visibility checks. */
  setViewerState(x: number, y: number, rotation: number): void {
    this.viewerX = x;
    this.viewerY = y;
    this.viewerRotation = rotation;
  }

  /** Set environmental light sources used as visibility fallback outside the cone. */
  setLightSources(sources: ReadonlyArray<VisibilityLightSource>): void {
    this.lightSources = sources;
  }

  update(): void {
    const active = new Set<number>();
    const now = performance.now();

    for (const [entity, transform, item] of this.world.query(TransformStore, ItemStore)) {
      active.add(entity);

      // Fog of war: check visibility from player position + cone direction
      const visAlpha = getVisibilityAlpha(
        transform.x, transform.y,
        this.viewerX, this.viewerY,
        this.tileMap,
        this.viewerRotation,
        this.lightSources,
      );

      let sprite = this.sprites.get(entity);
      if (visAlpha <= 0) {
        if (sprite) sprite.gfx.visible = false;
        continue;
      }

      if (!sprite) {
        sprite = this.createSprite(entity, item.itemType);
      }
      sprite.gfx.visible = true;

      // Floating bob animation
      const bob = Math.sin(now * BOB_SPEED + entity * 1.7) * BOB_AMPLITUDE;
      sprite.gfx.x = transform.x;
      sprite.gfx.y = transform.y + bob;

      // Base glow pulse
      const glow = 0.7 + Math.sin(now * GLOW_SPEED + entity * 2.3) * 0.3;

      // Type-specific animation modifiers
      let alpha = glow;
      if (item.itemType === 'medkit') {
        // Medkit: gentle pulse (heartbeat-like)
        const pulse = Math.abs(Math.sin(now * 0.005 + entity));
        alpha = 0.75 + pulse * 0.25;
      } else if (item.itemType === 'speed') {
        // Speed: fast shimmer
        const shimmer = Math.sin(now * 0.012 + entity * 3.1);
        alpha = 0.6 + shimmer * 0.4;
      } else if (item.itemType === 'grenade') {
        // Grenade: slow blink (warning)
        const warn = Math.sin(now * 0.006 + entity * 1.5);
        alpha = 0.65 + warn * 0.35;
      }

      // Blink when close to despawn (last 5 seconds)
      if (item.ttl < 5000) {
        const blink = Math.sin(now * 0.01) > 0 ? 1 : 0.3;
        alpha *= blink;
      }

      // Apply fog-of-war edge fade
      sprite.gfx.alpha = alpha * visAlpha;
    }

    // Remove sprites for destroyed items
    for (const [entity, sprite] of this.sprites) {
      if (!active.has(entity)) {
        this.container.removeChild(sprite.gfx);
        sprite.gfx.destroy();
        this.sprites.delete(entity);
      }
    }
  }

  destroy(): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite.gfx);
      sprite.gfx.destroy();
    }
    this.sprites.clear();
  }

  private createSprite(entity: number, itemType: string): ItemSprite {
    const gfx = new Graphics();
    const typeCfg = this.config.types[itemType];
    const color = typeCfg ? parseInt(typeCfg.color, 16) : 0xffffff;

    // Drop shadow for depth
    gfx.circle(2, 3, ITEM_RADIUS - 2);
    gfx.fill({ color: 0x000000, alpha: 0.25 });

    // Outer aura ring (type-specific color, larger for visibility)
    gfx.circle(0, 0, ITEM_RADIUS + 8);
    gfx.fill({ color, alpha: 0.12 });

    // Middle glow ring
    gfx.circle(0, 0, ITEM_RADIUS + 4);
    gfx.fill({ color, alpha: 0.25 });

    // Main circle (dark background for icon contrast)
    gfx.circle(0, 0, ITEM_RADIUS);
    gfx.fill({ color: 0x1a1a2e, alpha: 0.9 });

    // Colored border ring
    gfx.circle(0, 0, ITEM_RADIUS);
    gfx.stroke({ color, width: 2.5, alpha: 0.9 });

    // Icon per type (drawn bright on dark bg)
    this.drawIcon(gfx, itemType, color);

    // Outer white outline
    gfx.circle(0, 0, ITEM_RADIUS + 1);
    gfx.stroke({ color: 0xffffff, width: 1, alpha: 0.3 });

    const sprite: ItemSprite = { gfx, itemType };
    this.sprites.set(entity, sprite);
    this.container.addChild(gfx);
    return sprite;
  }

  private drawIcon(gfx: Graphics, itemType: string, color: number): void {
    if (itemType === 'ammo') {
      // Two bullet shapes side by side
      const bulletW = 3;
      const bulletH = 9;
      gfx.roundRect(-bulletW - 1, -bulletH / 2, bulletW, bulletH, 1);
      gfx.fill({ color, alpha: 0.9 });
      gfx.roundRect(1, -bulletH / 2, bulletW, bulletH, 1);
      gfx.fill({ color, alpha: 0.9 });
      // Tips (darker)
      gfx.rect(-bulletW - 1, -bulletH / 2, bulletW, 3);
      gfx.fill({ color: 0xffffff, alpha: 0.5 });
      gfx.rect(1, -bulletH / 2, bulletW, 3);
      gfx.fill({ color: 0xffffff, alpha: 0.5 });
    } else if (itemType === 'grenade') {
      // Grenade body
      gfx.circle(0, 2, 5);
      gfx.fill({ color, alpha: 0.9 });
      // Handle
      gfx.roundRect(-2, -6, 4, 5, 1);
      gfx.fill({ color, alpha: 0.7 });
      // Pin ring
      gfx.circle(3, -5, 2);
      gfx.stroke({ color: 0xffffff, width: 1.5, alpha: 0.6 });
    } else if (itemType === 'medkit') {
      // Bold cross shape (white on green bg)
      const arm = 3;
      const len = 7;
      gfx.rect(-arm / 2, -len, arm, len * 2);
      gfx.fill({ color: 0xffffff, alpha: 0.9 });
      gfx.rect(-len, -arm / 2, len * 2, arm);
      gfx.fill({ color: 0xffffff, alpha: 0.9 });
      // Green outline on cross for depth
      gfx.rect(-arm / 2, -len, arm, len * 2);
      gfx.stroke({ color, width: 0.5, alpha: 0.5 });
    } else if (itemType === 'armor') {
      // Shield crest: flat top, tapered point
      gfx.moveTo(-6, -6);
      gfx.lineTo(6, -6);
      gfx.lineTo(6, 2);
      gfx.lineTo(0, 8);
      gfx.lineTo(-6, 2);
      gfx.lineTo(-6, -6);
      gfx.fill({ color, alpha: 0.95 });
      // Inner bevel highlight (left half reads as lit)
      gfx.moveTo(-4, -4);
      gfx.lineTo(0, -4);
      gfx.lineTo(0, 5);
      gfx.lineTo(-4, 1);
      gfx.lineTo(-4, -4);
      gfx.fill({ color: 0xffffff, alpha: 0.35 });
    } else if (itemType === 'speed') {
      // Lightning bolt (larger, brighter)
      gfx.moveTo(-1, -8);
      gfx.lineTo(4, -1);
      gfx.lineTo(0, -1);
      gfx.lineTo(1, 8);
      gfx.lineTo(-4, 1);
      gfx.lineTo(0, 1);
      gfx.lineTo(-1, -8);
      gfx.fill({ color, alpha: 0.95 });
      // Highlight
      gfx.moveTo(0, -6);
      gfx.lineTo(3, -1);
      gfx.lineTo(1, -1);
      gfx.lineTo(0, -6);
      gfx.fill({ color: 0xffffff, alpha: 0.4 });
    } else if (itemType === 'coins') {
      // Small stack of overlapping coin discs
      gfx.circle(-2, 4, 5);
      gfx.fill({ color, alpha: 0.85 });
      gfx.circle(1, 1, 5);
      gfx.fill({ color, alpha: 0.9 });
      gfx.circle(-1, -3, 5);
      gfx.fill({ color, alpha: 0.95 });
      // Highlight rim + "$" glint on the top coin
      gfx.circle(-1, -3, 5);
      gfx.stroke({ color: 0xffffff, width: 1, alpha: 0.5 });
      gfx.moveTo(-1, -6);
      gfx.lineTo(-1, 0);
      gfx.stroke({ color: 0xffffff, width: 1, alpha: 0.6 });
    } else if (itemType === 'damage_boost') {
      // Bold upward chevron/arrow — outgoing damage is "up"
      gfx.moveTo(0, -8);
      gfx.lineTo(6, -1);
      gfx.lineTo(2.5, -1);
      gfx.lineTo(2.5, 8);
      gfx.lineTo(-2.5, 8);
      gfx.lineTo(-2.5, -1);
      gfx.lineTo(-6, -1);
      gfx.lineTo(0, -8);
      gfx.fill({ color, alpha: 0.95 });
      // Highlight
      gfx.moveTo(0, -6);
      gfx.lineTo(3.5, -1);
      gfx.lineTo(1, -1);
      gfx.lineTo(0, -6);
      gfx.fill({ color: 0xffffff, alpha: 0.4 });
    } else if (itemType === 'nuke') {
      // Radiation trefoil: center hub + 3 wedge blades
      gfx.circle(0, 0, 2.5);
      gfx.fill({ color: 0x1a1a2e, alpha: 0.9 });
      for (let i = 0; i < 3; i++) {
        const baseAngle = (i / 3) * Math.PI * 2 - Math.PI / 2;
        const a1 = baseAngle - 0.45;
        const a2 = baseAngle + 0.45;
        gfx.moveTo(Math.cos(a1) * 2.6, Math.sin(a1) * 2.6);
        gfx.lineTo(Math.cos(a1) * 7.5, Math.sin(a1) * 7.5);
        gfx.lineTo(Math.cos(a2) * 7.5, Math.sin(a2) * 7.5);
        gfx.lineTo(Math.cos(a2) * 2.6, Math.sin(a2) * 2.6);
        gfx.fill({ color, alpha: 0.9 });
      }
      // Outer ring for the classic trefoil silhouette
      gfx.circle(0, 0, 8);
      gfx.stroke({ color, width: 1, alpha: 0.5 });
    }
  }
}

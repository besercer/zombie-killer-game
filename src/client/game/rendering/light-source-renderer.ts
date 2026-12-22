import { TILE_SIZE } from '@shared/constants';
import { LightSourceStore } from '@shared/game/components/light-source';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';

/** Visual constants for light source rendering. */
const BARREL_BODY_COLOR = 0x4a3828;
const BARREL_RIM_COLOR = 0x6b5030;
const WALL_LAMP_BRACKET_COLOR = 0x555555;
const INACTIVE_TINT = 0x333333;

/** Default colors when no glowColor is set on the light source. */
const DEFAULT_FIRE_COLOR = 0xff6622;
const DEFAULT_LAMP_COLOR = 0xffcc44;
const DEFAULT_CEILING_COLOR = 0xeedd88;

/** Halo radius multiplier for environmental glow around light sources. */
const HALO_RADIUS = 32;

/**
 * Renders light source entities on the map.
 *
 * - Barrel fires: metal drum with animated flame on top
 * - Wall lamps: bracket + bulb with warm glow
 * - Ceiling lights: hanging fixture with cone indicator
 *
 * Per-frame update for flicker animation. Uses glowColor from LightSource
 * component for type-specific tinting.
 */
export class LightSourceRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly sprites = new Map<number, Graphics>();

  constructor(
    private readonly container: Container,
    world: World,
    eventBus: EventBus,
  ) {
    this.build(world);

    eventBus.on('light:toggled', ({ entityId }) => {
      // Will be redrawn on next update()
      void entityId;
    });
  }

  /**
   * Re-scan the world for light entities.
   *
   * The sprite map is a snapshot: entity ids are generational, so after a map
   * rebuild every key points at a dead id and the sprites keep drawing halos
   * of the previous layout. Call this from the map-rebuild hook (#612).
   */
  rebuild(ctx: MapRebuildContext): void {
    this.build(ctx.world);
  }

  private build(world: World): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();

    for (const [entity, light] of world.query(LightSourceStore)) {
      const sprite = new Graphics();
      sprite.x = light.worldX;
      sprite.y = light.worldY;
      this.container.addChild(sprite);
      this.sprites.set(entity, sprite);
    }
  }

  update(): void {
    const now = performance.now();

    for (const [entity, sprite] of this.sprites) {
      const light = LightSourceStore.get(entity);
      if (!light) continue;

      sprite.clear();

      const glowColor = light.glowColor || 0;
      const flickerIntensity = light.flicker;

      switch (light.type) {
        case 'barrel_fire':
          this.drawBarrelFire(sprite, light.active, now + entity * 100, glowColor, flickerIntensity);
          break;
        case 'wall_lamp':
          this.drawWallLamp(sprite, light.active, now + entity * 200, glowColor, flickerIntensity);
          break;
        case 'ceiling_light':
          this.drawCeilingLight(sprite, light.active, now + entity * 150, glowColor, flickerIntensity);
          break;
      }
    }
  }

  /** Extract RGB components from a hex color. */
  private hexToComponents(hex: number): { r: number; g: number; b: number } {
    return {
      r: (hex >> 16) & 0xff,
      g: (hex >> 8) & 0xff,
      b: hex & 0xff,
    };
  }

  /** Blend glow color with base color (60% glow, 40% base). */
  private getEffectiveColor(glowColor: number, baseColor: number): number {
    if (!glowColor) return baseColor;
    const gc = this.hexToComponents(glowColor);
    const bc = this.hexToComponents(baseColor);
    const r = Math.round(gc.r * 0.6 + bc.r * 0.4);
    const g = Math.round(gc.g * 0.6 + bc.g * 0.4);
    const b = Math.round(gc.b * 0.6 + bc.b * 0.4);
    return (r << 16) | (g << 8) | b;
  }

  private drawBarrelFire(g: Graphics, active: boolean, seed: number, glowColor: number, flickerIntensity: number): void {
    const s = TILE_SIZE;
    const halfS = s / 2;
    const color = this.getEffectiveColor(glowColor, DEFAULT_FIRE_COLOR);

    // Barrel body (centered at 0,0)
    g.roundRect(-halfS * 0.4, -halfS * 0.3, s * 0.4, s * 0.6, 2);
    g.fill(active ? BARREL_BODY_COLOR : INACTIVE_TINT);

    // Barrel rim (top + bottom)
    g.rect(-halfS * 0.45, -halfS * 0.3, s * 0.45, 2);
    g.fill(BARREL_RIM_COLOR);
    g.rect(-halfS * 0.45, halfS * 0.25, s * 0.45, 2);
    g.fill(BARREL_RIM_COLOR);

    if (active) {
      const flicker1 = Math.sin(seed * 0.008) * 3 * flickerIntensity;
      const flicker2 = Math.sin(seed * 0.012 + 1.5) * 2 * flickerIntensity;
      const flicker3 = Math.sin(seed * 0.019 + 0.7) * 1.5 * flickerIntensity;

      // Wide ambient halo (larger than before)
      g.circle(0, -halfS * 0.35, HALO_RADIUS + flicker1);
      g.fill({ color, alpha: 0.08 });

      // Mid halo
      g.circle(0, -halfS * 0.35, 18 + flicker1);
      g.fill({ color, alpha: 0.14 });

      // Outer flame glow
      g.circle(0, -halfS * 0.35, 10 + flicker1);
      g.fill({ color, alpha: 0.3 });

      // Core flames
      g.moveTo(-4 + flicker2, -halfS * 0.3);
      g.lineTo(0, -halfS * 0.3 - 10 - flicker1);
      g.lineTo(4 + flicker2, -halfS * 0.3);
      g.fill({ color: 0xff8844, alpha: 0.8 });

      g.moveTo(-2, -halfS * 0.3);
      g.lineTo(0 + flicker3, -halfS * 0.3 - 7 - flicker2);
      g.lineTo(2, -halfS * 0.3);
      g.fill({ color: 0xffcc44, alpha: 0.9 });
    }
  }

  private drawWallLamp(g: Graphics, active: boolean, seed: number, glowColor: number, flickerIntensity: number): void {
    const color = this.getEffectiveColor(glowColor, DEFAULT_LAMP_COLOR);

    // Bracket (L-shape)
    g.rect(-2, -6, 4, 8);
    g.fill(WALL_LAMP_BRACKET_COLOR);
    g.rect(-1, 2, 8, 3);
    g.fill(WALL_LAMP_BRACKET_COLOR);

    if (active) {
      const flicker = Math.sin(seed * 0.006) * 0.1 * flickerIntensity;
      const flicker2 = Math.sin(seed * 0.011 + 2.1) * 0.06 * flickerIntensity;

      // Wide ambient halo
      g.circle(7, 0, HALO_RADIUS);
      g.fill({ color, alpha: 0.05 + flicker * 0.4 });

      // Mid halo
      g.circle(7, 0, 18);
      g.fill({ color, alpha: 0.08 + flicker2 });

      // Warm glow
      g.circle(7, 0, 13);
      g.fill({ color, alpha: 0.15 + flicker });

      // Bulb
      g.circle(7, 0, 4);
      g.fill({ color, alpha: 0.9 });

      // Hot center
      g.circle(7, 0, 2);
      g.fill({ color: 0xffffff, alpha: 0.6 });
    } else {
      // Dark bulb
      g.circle(7, 0, 4);
      g.fill({ color: INACTIVE_TINT, alpha: 0.5 });
    }
  }

  private drawCeilingLight(g: Graphics, active: boolean, seed: number, glowColor: number, flickerIntensity: number): void {
    const color = this.getEffectiveColor(glowColor, DEFAULT_CEILING_COLOR);

    // Mount point
    g.circle(0, 0, 3);
    g.fill(0x666666);

    // Wire
    g.rect(-1, 0, 2, 8);
    g.fill(0x555555);

    if (active) {
      const flicker = Math.sin(seed * 0.005) * 0.08 * flickerIntensity;
      const flicker2 = Math.sin(seed * 0.009 + 1.8) * 0.05 * flickerIntensity;

      // Wide ambient halo
      g.circle(0, 12, HALO_RADIUS + 4);
      g.fill({ color, alpha: 0.04 + flicker * 0.4 });

      // Mid halo
      g.circle(0, 12, 20);
      g.fill({ color, alpha: 0.07 + flicker2 });

      // Light cone (downward triangle glow)
      g.moveTo(-12, 8);
      g.lineTo(0, 8);
      g.lineTo(12, 8);
      g.lineTo(8, 24);
      g.lineTo(-8, 24);
      g.closePath();
      g.fill({ color, alpha: 0.08 + flicker });

      // Bulb
      g.circle(0, 10, 4);
      g.fill({ color, alpha: 0.85 });

      // Hot filament
      g.circle(0, 10, 1.5);
      g.fill({ color: 0xffffff, alpha: 0.5 });
    } else {
      g.circle(0, 10, 4);
      g.fill({ color: INACTIVE_TINT, alpha: 0.4 });
    }
  }

  destroy(): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();
  }
}

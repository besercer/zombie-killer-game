import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { HealthStore } from '@shared/game/components/health';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import {
  BARREL_COLOR_BODY,
  BARREL_COLOR_DAMAGED,
  BARREL_COLOR_RIM,
  BARREL_COLOR_STRIPE,
  BARREL_HP_BAR_HEIGHT,
  BARREL_HP_BAR_OFFSET_Y,
  BARREL_HP_BAR_WIDTH,
} from './renderer-constants';

const BARREL_RADIUS = 12;

/**
 * Renders explosive barrel entities.
 *
 * - Per-frame draw (checks HP for damage state)
 * - Red barrel with hazard stripe
 * - HP bar when damaged
 * - Destroyed barrels removed from scene
 */
export class ExplosiveBarrelRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly sprites = new Map<number, Graphics>();
  private readonly lastHp = new Map<number, number>();

  constructor(
    private readonly container: Container,
    private readonly world: World,
  ) {
    this.build(this.world);
  }

  /**
   * Re-scan the world for barrel entities.
   *
   * Sprites are keyed by entity id, and ids are generational: after a map
   * rebuild the old keys are dead, so the previous layout's barrels stayed on
   * screen and the new ones were never drawn (#627).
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
    this.lastHp.clear();

    for (const [entity] of world.query(ExplosiveBarrelStore)) {
      const transform = TransformStore.get(entity);
      if (!transform) continue;

      const sprite = new Graphics();
      this.drawBarrel(sprite, 1);
      sprite.x = transform.x;
      sprite.y = transform.y;
      this.container.addChild(sprite);
      this.sprites.set(entity, sprite);

      const health = HealthStore.get(entity);
      this.lastHp.set(entity, health?.current ?? 0);
    }
  }

  update(): void {
    // Remove destroyed barrels
    const toRemove: number[] = [];
    for (const [entity, sprite] of this.sprites) {
      const health = HealthStore.get(entity);
      if (!health || health.current <= 0) {
        this.container.removeChild(sprite);
        sprite.destroy();
        toRemove.push(entity);
        continue;
      }

      // Redraw if HP changed
      const lastHp = this.lastHp.get(entity) ?? health.current;
      if (lastHp !== health.current) {
        const hpRatio = health.current / health.max;
        this.drawBarrel(sprite, hpRatio);
        this.lastHp.set(entity, health.current);
      }
    }

    for (const entity of toRemove) {
      this.sprites.delete(entity);
      this.lastHp.delete(entity);
    }
  }

  private drawBarrel(sprite: Graphics, hpRatio: number): void {
    sprite.clear();
    const r = BARREL_RADIUS;
    const bodyColor = hpRatio > 0.5 ? BARREL_COLOR_BODY : BARREL_COLOR_DAMAGED;

    // Barrel body (dark cylinder)
    sprite.circle(0, 0, r);
    sprite.fill(bodyColor);

    // Metal rim
    sprite.circle(0, 0, r);
    sprite.stroke({ color: BARREL_COLOR_RIM, width: 2 });

    // Hazard stripe (horizontal band)
    sprite.rect(-r + 2, -3, (r - 2) * 2, 6);
    sprite.fill(BARREL_COLOR_STRIPE);

    // Hazard cross marks on stripe
    sprite.moveTo(-4, -3);
    sprite.lineTo(-4, 3);
    sprite.moveTo(0, -3);
    sprite.lineTo(0, 3);
    sprite.moveTo(4, -3);
    sprite.lineTo(4, 3);
    sprite.stroke({ color: bodyColor, width: 1.5 });

    // Inner rim highlight (top)
    sprite.arc(0, 0, r - 3, Math.PI + 0.3, Math.PI * 2 - 0.3);
    sprite.stroke({ color: 0x6a3020, width: 1, alpha: 0.5 });

    // HP bar (only when damaged)
    if (hpRatio < 1) {
      const barW = BARREL_HP_BAR_WIDTH;
      const barH = BARREL_HP_BAR_HEIGHT;
      const barY = BARREL_HP_BAR_OFFSET_Y;

      // Background
      sprite.rect(-barW / 2, barY, barW, barH);
      sprite.fill({ color: 0x000000, alpha: 0.6 });

      // Fill (green → yellow → red)
      let barColor = 0x44cc44;
      if (hpRatio < 0.3) barColor = 0xcc4444;
      else if (hpRatio < 0.6) barColor = 0xccaa22;

      sprite.rect(-barW / 2, barY, barW * hpRatio, barH);
      sprite.fill(barColor);
    }
  }

  destroy(): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();
    this.lastHp.clear();
  }
}

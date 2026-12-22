import { TILE_SIZE } from '@shared/constants';
import { BarricadeStore } from '@shared/game/components/barricade';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import {
  BARRICADE_COLOR_ALIVE,
  BARRICADE_COLOR_DESTROYED,
  BARRICADE_METAL_COLOR,
  BARRICADE_PLANK_COLOR,
  BARRICADE_SANDBAG_COLOR,
} from './renderer-constants';

/** Damage stage based on HP percentage. */
export type DamageStage = 'intact' | 'damaged' | 'critical' | 'destroyed';

export function getDamageStage(currentHp: number, maxHp: number): DamageStage {
  if (currentHp <= 0) return 'destroyed';
  const pct = currentHp / maxHp;
  if (pct > 0.65) return 'intact';
  if (pct > 0.32) return 'damaged';
  return 'critical';
}

/**
 * Renders barricade entities with progressive damage stages.
 *
 * - Event-driven for destruction/repair transitions
 * - Polls HP each frame to update damage stage visuals (lightweight — few barricades)
 * - Stages: intact (100-66%), damaged (65-33%), critical (32-1%), destroyed (0%)
 */
export class BarricadeRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly sprites = new Map<number, Graphics>();
  private readonly stages = new Map<number, DamageStage>();
  private readonly unsubscribe: () => void;
  private readonly world: World;

  constructor(
    private readonly container: Container,
    world: World,
    eventBus: EventBus,
  ) {
    this.world = world;

    this.build(world);

    // React to barricade state changes (destruction/repair)
    this.unsubscribe = eventBus.on('barricade:stateChanged', ({ entityId }) => {
      const barricade = BarricadeStore.get(entityId);
      if (!barricade) return;
      const stage = getDamageStage(barricade.currentHp, barricade.maxHp);
      this.stages.set(entityId, stage);
      const sprite = this.sprites.get(entityId);
      if (sprite) {
        this.drawBarricade(sprite, stage);
      }
    });
  }

  /**
   * Re-scan the world for barricade entities.
   *
   * The sprite map is keyed by entity id, and ids are generational: after a map
   * rebuild every key points at a dead id, so the sprites kept drawing the
   * previous layout's barricades while the new ones were never drawn (#627).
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
    this.stages.clear();

    for (const [entity, barricade] of world.query(BarricadeStore)) {
      const sprite = new Graphics();
      const stage = getDamageStage(barricade.currentHp, barricade.maxHp);
      this.drawBarricade(sprite, stage);
      sprite.x = barricade.tileX * TILE_SIZE;
      sprite.y = barricade.tileY * TILE_SIZE;
      this.container.addChild(sprite);
      this.sprites.set(entity, sprite);
      this.stages.set(entity, stage);
    }
  }

  /** Poll HP stages each frame for smooth damage transitions. */
  update(): void {
    for (const [entity, sprite] of this.sprites) {
      const barricade = BarricadeStore.get(entity);
      if (!barricade) continue;
      const newStage = getDamageStage(barricade.currentHp, barricade.maxHp);
      const oldStage = this.stages.get(entity);
      if (newStage !== oldStage) {
        this.stages.set(entity, newStage);
        this.drawBarricade(sprite, newStage);
      }
    }
  }

  private drawBarricade(sprite: Graphics, stage: DamageStage): void {
    sprite.clear();
    const s = TILE_SIZE;
    switch (stage) {
      case 'destroyed':
        this.drawDestroyed(sprite, s);
        break;
      case 'critical':
        this.drawAlive(sprite, s);
        this.drawCracks(sprite, s, true);
        break;
      case 'damaged':
        this.drawAlive(sprite, s);
        this.drawCracks(sprite, s, false);
        break;
      case 'intact':
        this.drawAlive(sprite, s);
        break;
    }
  }

  private drawAlive(g: Graphics, s: number): void {
    // Base: dark military green background
    g.rect(0, 0, s, s);
    g.fill(BARRICADE_COLOR_ALIVE);

    // Bottom sandbag row (3 bags)
    this.drawSandbag(g, 1, s - 10, 9, 8);
    this.drawSandbag(g, 11, s - 10, 10, 8);
    this.drawSandbag(g, 22, s - 10, 9, 8);

    // Middle sandbag row (2 bags, offset)
    this.drawSandbag(g, 4, s - 18, 11, 8);
    this.drawSandbag(g, 17, s - 18, 11, 8);

    // Top sandbag (1 bag, centered)
    this.drawSandbag(g, 8, s - 26, 15, 7);

    // Vertical wood plank reinforcement (left)
    g.rect(2, 3, 3, s - 6);
    g.fill(BARRICADE_PLANK_COLOR);
    g.rect(2, 3, 3, s - 6);
    g.stroke({ color: 0x2a1e10, width: 0.5 });

    // Vertical wood plank reinforcement (right)
    g.rect(s - 5, 3, 3, s - 6);
    g.fill(BARRICADE_PLANK_COLOR);
    g.rect(s - 5, 3, 3, s - 6);
    g.stroke({ color: 0x2a1e10, width: 0.5 });

    // Diagonal support plank
    g.moveTo(5, 4);
    g.lineTo(s - 5, s - 4);
    g.stroke({ color: BARRICADE_PLANK_COLOR, width: 2 });

    // Metal angle brackets at top corners
    g.moveTo(0, 0);
    g.lineTo(6, 0);
    g.lineTo(0, 6);
    g.lineTo(0, 0);
    g.fill(BARRICADE_METAL_COLOR);

    g.moveTo(s, 0);
    g.lineTo(s - 6, 0);
    g.lineTo(s, 6);
    g.lineTo(s, 0);
    g.fill(BARRICADE_METAL_COLOR);

    // Border (dark outline)
    g.rect(0, 0, s, s);
    g.stroke({ color: 0x2a3020, width: 1.5 });
  }

  /** Draw crack overlays for damaged/critical stages. */
  private drawCracks(g: Graphics, s: number, critical: boolean): void {
    const crackColor = critical ? 0x661111 : 0x3a3020;
    const crackAlpha = critical ? 0.8 : 0.5;

    // Crack line 1: diagonal from top-left
    g.moveTo(3, 5);
    g.lineTo(12, 14);
    g.lineTo(10, 20);
    g.stroke({ color: crackColor, width: 1.5, alpha: crackAlpha });

    // Crack line 2: from right side
    g.moveTo(s - 4, 8);
    g.lineTo(s - 12, 16);
    g.lineTo(s - 10, 22);
    g.stroke({ color: crackColor, width: 1, alpha: crackAlpha });

    if (critical) {
      // Extra deep crack through center
      g.moveTo(s / 2 - 2, 2);
      g.lineTo(s / 2 + 3, s / 2);
      g.lineTo(s / 2 - 1, s - 4);
      g.stroke({ color: 0x551111, width: 2, alpha: 0.7 });

      // Red-ish damage tint overlay
      g.rect(0, 0, s, s);
      g.fill({ color: 0x330000, alpha: 0.15 });
    } else {
      // Minor crack bottom
      g.moveTo(8, s - 3);
      g.lineTo(16, s - 10);
      g.stroke({ color: crackColor, width: 1, alpha: crackAlpha * 0.7 });
    }
  }

  private drawSandbag(g: Graphics, x: number, y: number, w: number, h: number): void {
    // Rounded sandbag shape
    g.roundRect(x, y, w, h, 3);
    g.fill(BARRICADE_SANDBAG_COLOR);

    // Fabric fold lines
    g.moveTo(x + 2, y + h / 2);
    g.lineTo(x + w - 2, y + h / 2);
    g.stroke({ color: 0x6a6040, width: 0.5, alpha: 0.6 });

    // Outline
    g.roundRect(x, y, w, h, 3);
    g.stroke({ color: 0x5a5030, width: 0.5 });
  }

  private drawDestroyed(g: Graphics, s: number): void {
    // Dark rubble base
    g.rect(0, 0, s, s);
    g.fill(BARRICADE_COLOR_DESTROYED);

    // Scattered debris pieces
    g.roundRect(3, s - 8, 8, 5, 1);
    g.fill(BARRICADE_SANDBAG_COLOR);
    g.roundRect(3, s - 8, 8, 5, 1);
    g.stroke({ color: 0x5a5030, width: 0.5, alpha: 0.5 });

    g.roundRect(14, s - 6, 6, 4, 1);
    g.fill(0x6a5e42);
    g.roundRect(14, s - 6, 6, 4, 1);
    g.stroke({ color: 0x5a5030, width: 0.5, alpha: 0.5 });

    g.roundRect(22, s - 9, 7, 5, 1);
    g.fill(BARRICADE_SANDBAG_COLOR);
    g.roundRect(22, s - 9, 7, 5, 1);
    g.stroke({ color: 0x5a5030, width: 0.5, alpha: 0.5 });

    // Broken plank fragments
    g.moveTo(5, 6);
    g.lineTo(14, 16);
    g.stroke({ color: BARRICADE_PLANK_COLOR, width: 2, alpha: 0.7 });

    g.moveTo(20, 4);
    g.lineTo(26, 14);
    g.stroke({ color: BARRICADE_PLANK_COLOR, width: 1.5, alpha: 0.6 });

    // Metal scrap
    g.rect(8, 2, 4, 2);
    g.fill({ color: BARRICADE_METAL_COLOR, alpha: 0.6 });

    // X overlay (destroyed marker, subtle)
    g.moveTo(6, 6);
    g.lineTo(s - 6, s - 6);
    g.moveTo(s - 6, 6);
    g.lineTo(6, s - 6);
    g.stroke({ color: 0x3a3a32, width: 1.5, alpha: 0.3 });
  }

  destroy(): void {
    this.unsubscribe();
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();
    this.stages.clear();
  }
}

import { DeployableStore } from '@shared/game/components/deployable';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import { DEPLOYABLE_COLORS, DEPLOYABLE_SIZE } from './renderer-constants';

/**
 * Renders deployable trap entities (mine, banana peel, firecracker).
 *
 * - Mine: dark grey disc with red warning indicator
 * - Banana: yellow crescent shape
 * - Firecracker: red cylinder with sparking fuse
 * - Pulsing glow on proximity traps, fuse spark on timer traps
 */
export class DeployableRenderer {
  private readonly sprites = new Map<number, Graphics>();

  constructor(
    private readonly container: Container,
    private readonly world: World,
  ) {}

  update(): void {
    const active = new Set<number>();

    for (const [entity, transform, deployable] of this.world.query(
      TransformStore,
      DeployableStore,
    )) {
      active.add(entity);
      let sprite = this.sprites.get(entity);
      if (!sprite) {
        sprite = new Graphics();
        this.container.addChild(sprite);
        this.sprites.set(entity, sprite);
      }
      sprite.x = transform.x;
      sprite.y = transform.y;

      // Redraw each frame for animation effects
      sprite.clear();

      // In-flight: draw smaller and semi-transparent
      if (deployable.inFlight) {
        sprite.alpha = 0.7;
        sprite.rotation = performance.now() * 0.01; // spin during flight
      } else {
        sprite.alpha = 1;
        sprite.rotation = 0;
      }

      const color = DEPLOYABLE_COLORS[deployable.deployableType] ?? 0x888888;
      const r = DEPLOYABLE_SIZE;

      if (deployable.deployableType === 'mine') {
        this.drawMine(sprite, r, color, deployable.aliveTimer);
      } else if (deployable.deployableType === 'banana') {
        this.drawBanana(sprite, r, color, deployable.aliveTimer);
      } else if (deployable.deployableType === 'firecracker') {
        this.drawFirecracker(sprite, r, color, deployable.fuseTimer);
      } else {
        // Fallback: simple circle
        sprite.circle(0, 0, r);
        sprite.fill(color);
      }
    }

    // Cleanup destroyed deployables
    for (const [entity, sprite] of this.sprites) {
      if (!active.has(entity)) {
        this.container.removeChild(sprite);
        sprite.destroy();
        this.sprites.delete(entity);
      }
    }
  }

  private drawMine(gfx: Graphics, r: number, color: number, aliveTimer: number): void {
    // Pulsing danger glow
    const pulse = 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(aliveTimer * 0.004));
    gfx.circle(0, 0, r + 3);
    gfx.fill({ color: 0xff0000, alpha: pulse });

    // Dark disc body
    gfx.circle(0, 0, r);
    gfx.fill(color);
    gfx.circle(0, 0, r);
    gfx.stroke({ color: 0x333333, width: 1.5 });

    // Warning indicator (red dot center)
    gfx.circle(0, 0, 3);
    gfx.fill({ color: 0xff2200, alpha: 0.6 + 0.4 * Math.sin(aliveTimer * 0.006) });
  }

  private drawBanana(gfx: Graphics, r: number, color: number, aliveTimer: number): void {
    // Subtle glow
    const pulse = 0.1 + 0.15 * (0.5 + 0.5 * Math.sin(aliveTimer * 0.003));
    gfx.circle(0, 0, r + 2);
    gfx.fill({ color, alpha: pulse });

    // Banana shape: curved arc
    gfx.arc(0, r * 0.5, r, -Math.PI * 0.8, -Math.PI * 0.2);
    gfx.stroke({ color, width: 5 });

    // Dark tips
    gfx.circle(-r * 0.6, -r * 0.2, 2);
    gfx.fill(0x8b6914);
    gfx.circle(r * 0.6, -r * 0.2, 2);
    gfx.fill(0x8b6914);
  }

  private drawFirecracker(gfx: Graphics, r: number, color: number, fuseTimer: number): void {
    // Body: red cylinder
    gfx.rect(-r * 0.4, -r, r * 0.8, r * 2);
    gfx.fill(color);
    gfx.rect(-r * 0.4, -r, r * 0.8, r * 2);
    gfx.stroke({ color: 0xaa1100, width: 1 });

    // Fuse spark (top)
    if (fuseTimer > 0) {
      const sparkPulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.02);
      gfx.circle(0, -r - 3, 3);
      gfx.fill({ color: 0xffcc00, alpha: sparkPulse });
      gfx.circle(0, -r - 3, 5);
      gfx.fill({ color: 0xff8800, alpha: sparkPulse * 0.3 });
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

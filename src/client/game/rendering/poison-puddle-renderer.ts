/**
 * PoisonPuddleRenderer — draws active poison puddles in world space.
 * Uses PixiJS Graphics to render glowing green toxic pools.
 */

import { Graphics } from 'pixi.js';

import type { PuddleSnapshot } from '../effects/poison-puddle-manager';

import { POISON_COLOR, POISON_GLOW_COLOR } from './renderer-constants';

export class PoisonPuddleRenderer {
  readonly container: Graphics;
  private time = 0;

  constructor() {
    this.container = new Graphics();
    this.container.cullable = true;
  }

  update(dt: number, puddles: PuddleSnapshot[]): void {
    this.time += dt;
    this.container.clear();

    for (const p of puddles) {
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 0.003 + p.id);
      const outerAlpha = p.alpha * 0.35 * pulse;
      const innerAlpha = p.alpha * 0.55 * pulse;

      // Outer glow ring
      this.container
        .circle(p.x, p.y, p.radius)
        .fill({ color: POISON_GLOW_COLOR, alpha: outerAlpha });

      // Inner toxic pool
      this.container
        .circle(p.x, p.y, p.radius * 0.65)
        .fill({ color: POISON_COLOR, alpha: innerAlpha });

      // Bubbles — small circles at pseudo-random positions
      const seed = p.id * 137;
      for (let i = 0; i < 5; i++) {
        const angle = ((seed + i * 60 + this.time * 0.05) % 360) * (Math.PI / 180);
        const dist = p.radius * 0.35 * ((((seed + i * 13) % 7) + 1) / 7);
        const bx = p.x + Math.cos(angle) * dist;
        const by = p.y + Math.sin(angle) * dist;
        const br = 3 + ((seed + i * 7) % 3);
        const bubbleAlpha = p.alpha * 0.8;
        this.container
          .circle(bx, by, br)
          .fill({ color: 0xaaffaa, alpha: bubbleAlpha });
      }
    }
  }

  destroy(): void {
    this.container.destroy();
  }
}

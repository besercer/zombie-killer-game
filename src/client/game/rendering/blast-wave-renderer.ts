import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import {
  BLAST_WAVE_COLOR,
  BLAST_WAVE_DURATION_MS,
  BLAST_WAVE_LINE_WIDTH,
} from './renderer-constants';

interface BlastWave {
  x: number;
  y: number;
  maxRadius: number;
  elapsed: number;
}

/**
 * Renders expanding blast-wave rings when grenades explode.
 *
 * Each wave expands from radius 0 to `maxRadius` over BLAST_WAVE_DURATION_MS,
 * fading out and thinning as it grows.
 */
export class BlastWaveRenderer {
  private readonly waves: BlastWave[] = [];
  private readonly gfx: Graphics;

  constructor(container: Container) {
    this.gfx = new Graphics();
    container.addChild(this.gfx);
  }

  /** Spawn a new expanding ring at the given world position. */
  trigger(x: number, y: number, radius: number): void {
    this.waves.push({ x, y, maxRadius: radius, elapsed: 0 });
  }

  /** Advance all active waves and redraw. */
  update(dt: number): void {
    this.gfx.clear();

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      if (!wave) continue;
      wave.elapsed += dt;

      if (wave.elapsed >= BLAST_WAVE_DURATION_MS) {
        this.waves.splice(i, 1);
        continue;
      }

      const progress = wave.elapsed / BLAST_WAVE_DURATION_MS;
      const currentRadius = wave.maxRadius * progress;
      const alpha = 0.6 * (1 - progress);
      const lineWidth = BLAST_WAVE_LINE_WIDTH * (1 - progress * 0.5);

      this.gfx.circle(wave.x, wave.y, currentRadius);
      this.gfx.stroke({ color: BLAST_WAVE_COLOR, width: lineWidth, alpha });
    }
  }

  /** Remove all active blast waves immediately. */
  clear(): void {
    this.waves.length = 0;
    this.gfx.clear();
  }

  destroy(): void {
    this.gfx.destroy();
  }
}

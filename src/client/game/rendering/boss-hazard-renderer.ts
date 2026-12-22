/**
 * BossHazardRenderer — draws active boss-made hazard zones in world space:
 * poison clouds (green, alpha fade over lifetime) and tentacle fields
 * (violet organic pulse with rotating tendril arcs, darker core).
 *
 * Fixes the P0 "invisible AoE kills players" — every boss hazard that deals
 * damage is now visible in SP and MP (visuals come from BossVisual
 * descriptors: world query in SP, snapshot in MP).
 */

import type { BossVisual, HazardZoneVisual } from '@shared/game/systems/boss-visual-state';
import { Graphics } from 'pixi.js';


import {
  HAZARD_TENTACLE_COLOR,
  HAZARD_TENTACLE_CORE,
  POISON_COLOR,
  POISON_GLOW_COLOR,
} from './renderer-constants';

/** Tentacle field pulse rate (Hz). */
const TENTACLE_PULSE_HZ = 2.5;

/** Hazards fade out over the last fraction of their lifetime. */
const FADE_WINDOW = 0.25;

export class BossHazardRenderer {
  readonly container: Graphics;
  private time = 0;

  constructor() {
    this.container = new Graphics();
    this.container.cullable = true;
  }

  update(dt: number, visuals: Iterable<BossVisual>): void {
    this.time += dt;
    this.container.clear();

    for (const visual of visuals) {
      for (const hazard of visual.hazards) {
        if (hazard.kind === 'poison') {
          this.drawPoisonCloud(hazard);
        } else {
          this.drawTentacleField(hazard);
        }
      }
    }
  }

  private fadeAlpha(remaining: number): number {
    return Math.min(1, remaining / FADE_WINDOW);
  }

  private drawPoisonCloud(h: HazardZoneVisual): void {
    const fade = this.fadeAlpha(h.remaining);
    const pulse = 0.85 + 0.15 * Math.sin(this.time * 0.003 + h.x);

    this.container
      .circle(h.x, h.y, h.radius)
      .fill({ color: POISON_GLOW_COLOR, alpha: 0.3 * fade * pulse });
    this.container
      .circle(h.x, h.y, h.radius * 0.65)
      .fill({ color: POISON_COLOR, alpha: 0.45 * fade * pulse });
  }

  private drawTentacleField(h: HazardZoneVisual): void {
    const fade = this.fadeAlpha(h.remaining);
    const pulse = 0.25 + 0.1 * Math.sin((this.time * Math.PI * 2 * TENTACLE_PULSE_HZ) / 1000 + h.y);

    // Pulsing violet field
    this.container
      .circle(h.x, h.y, h.radius)
      .fill({ color: HAZARD_TENTACLE_COLOR, alpha: pulse * fade });

    // Rotating tendril arcs
    const spin = this.time * 0.0012;
    for (let i = 0; i < 4; i++) {
      const start = spin + (i * Math.PI) / 2;
      const arcRadius = h.radius * 0.8;
      const sx = h.x + Math.cos(start) * arcRadius;
      const sy = h.y + Math.sin(start) * arcRadius;
      this.container
        .moveTo(sx, sy)
        .arc(h.x, h.y, arcRadius, start, start + 1.1)
        .stroke({ width: 3, color: HAZARD_TENTACLE_COLOR, alpha: 0.7 * fade });
    }

    // Darker organic core
    this.container
      .circle(h.x, h.y, h.radius * 0.3)
      .fill({ color: HAZARD_TENTACLE_CORE, alpha: 0.6 * fade });
  }

  clear(): void {
    this.container.clear();
  }

  destroy(): void {
    this.container.destroy();
  }
}

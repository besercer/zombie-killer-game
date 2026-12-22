import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import {
  MELEE_ARC_KATANA_ANGLE,
  MELEE_ARC_KATANA_COLOR,
  MELEE_ARC_KATANA_DURATION_MS,
  MELEE_ARC_KATANA_RADIUS,
  MELEE_ARC_KNIFE_ANGLE,
  MELEE_ARC_KNIFE_COLOR,
  MELEE_ARC_KNIFE_DURATION_MS,
  MELEE_ARC_KNIFE_RADIUS,
  MELEE_ARC_LINE_WIDTH_END,
  MELEE_ARC_LINE_WIDTH_START,
} from './renderer-constants';

interface MeleeArc {
  x: number;
  y: number;
  /** Center angle of the swing (player aim direction). */
  baseAngle: number;
  /** Half of the total arc sweep in radians. */
  halfArc: number;
  /** Arc radius in pixels. */
  radius: number;
  /** Arc color. */
  color: number;
  /** Total duration in ms. */
  duration: number;
  /** Elapsed time in ms. */
  elapsed: number;
}

/** Maximum concurrent arcs — prevents unbounded growth on rapid triggers. */
const MAX_ARCS = 8;

/**
 * Renders brief sweep arcs when the player attacks with melee weapons.
 *
 * Each arc sweeps from (baseAngle - halfArc) to (baseAngle + halfArc),
 * fading out and thinning over its duration. Follows the BlastWaveRenderer
 * lifecycle pattern: trigger() → update(dt) → remove when expired.
 */
export class MeleeArcRenderer {
  private readonly arcs: MeleeArc[] = [];
  private readonly gfx: Graphics;

  constructor(container: Container) {
    this.gfx = new Graphics();
    container.addChild(this.gfx);
  }

  private addArc(arc: MeleeArc): void {
    if (this.arcs.length >= MAX_ARCS) {
      this.arcs.shift(); // evict oldest
    }
    this.arcs.push(arc);
  }

  /** Spawn a knife slash arc at the given position and aim direction. */
  triggerKnife(x: number, y: number, angle: number): void {
    this.addArc({
      x, y,
      baseAngle: angle,
      halfArc: MELEE_ARC_KNIFE_ANGLE / 2,
      radius: MELEE_ARC_KNIFE_RADIUS,
      color: MELEE_ARC_KNIFE_COLOR,
      duration: MELEE_ARC_KNIFE_DURATION_MS,
      elapsed: 0,
    });
  }

  /** Spawn a katana slash arc at the given position and aim direction. */
  triggerKatana(x: number, y: number, angle: number): void {
    this.addArc({
      x, y,
      baseAngle: angle,
      halfArc: MELEE_ARC_KATANA_ANGLE / 2,
      radius: MELEE_ARC_KATANA_RADIUS,
      color: MELEE_ARC_KATANA_COLOR,
      duration: MELEE_ARC_KATANA_DURATION_MS,
      elapsed: 0,
    });
  }

  /** Advance all active arcs and redraw. */
  update(dt: number): void {
    this.gfx.clear();

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const arc = this.arcs[i];
      if (!arc) continue;
      arc.elapsed += dt;

      if (arc.elapsed >= arc.duration) {
        this.arcs.splice(i, 1);
        continue;
      }

      const progress = arc.elapsed / arc.duration;
      const alpha = 0.7 * (1 - progress);
      const lineWidth = MELEE_ARC_LINE_WIDTH_START
        + (MELEE_ARC_LINE_WIDTH_END - MELEE_ARC_LINE_WIDTH_START) * progress;

      // The arc sweeps outward: radius grows slightly over the animation
      const currentRadius = arc.radius * (0.6 + 0.4 * progress);

      // Draw the sweep arc
      const startAngle = arc.baseAngle - arc.halfArc;
      const endAngle = arc.baseAngle + arc.halfArc;

      this.gfx.arc(arc.x, arc.y, currentRadius, startAngle, endAngle);
      this.gfx.stroke({ color: arc.color, width: lineWidth, alpha });

      // Inner trail arc (thinner, slightly behind) for depth
      if (progress < 0.6) {
        const innerRadius = currentRadius * 0.65;
        const innerAlpha = alpha * 0.4;
        this.gfx.arc(arc.x, arc.y, innerRadius, startAngle, endAngle);
        this.gfx.stroke({ color: arc.color, width: 1, alpha: innerAlpha });
      }
    }
  }

  /** Remove all active arcs immediately. */
  clear(): void {
    this.arcs.length = 0;
    this.gfx.clear();
  }

  destroy(): void {
    this.arcs.length = 0;
    this.gfx.destroy();
  }
}

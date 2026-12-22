import type { GoreLevel } from '../../setup/create-effects';

import { BaseDecalRenderer } from './base-decal-renderer';
import type { DecalRendererConfig } from './base-decal-renderer';

/** How long corpses persist (ms). */
const CORPSE_LIFETIME = 30_000;

/** Fade duration before removal (ms). */
const FADE_DURATION = 5_000;

/** Max corpses per gore level. */
const MAX_CORPSES: Record<1 | 2, number> = { 1: 40, 2: 120 };

/** Base alpha per gore level. */
const BASE_ALPHA: Record<1 | 2, number> = { 1: 0.45, 2: 0.65 };

/** Half-widths for the body ellipse per zombie type. */
const TYPE_WIDTH: Record<string, number> = {
  standard: 7,
  fast: 5,
  tank: 11,
  exploding: 7,
  brute: 14,
  necromancer: 7,
};

/** Half-heights for the body ellipse per zombie type. */
const TYPE_HEIGHT: Record<string, number> = {
  standard: 13,
  fast: 10,
  tank: 16,
  exploding: 13,
  brute: 20,
  necromancer: 13,
};

/** Dark desaturated body color per zombie type. */
const TYPE_COLOR: Record<string, number> = {
  standard: 0x2a2a1a,
  fast: 0x1a1a2a,
  tank: 0x1e1e1e,
  exploding: 0x2a1a0a,
  brute: 0x151515,
  necromancer: 0x1a0a1a,
};

interface Corpse {
  x: number;
  y: number;
  /** Rotation angle (radians) used for arm/head offsets. */
  angle: number;
  bw: number; // body half-width
  bh: number; // body half-height
  color: number;
  life: number;
}

/**
 * Renders persistent zombie corpse silhouettes on the ground.
 * Only active when gore level >= 1. Corpses fade out over 30 seconds.
 */
export class CorpseDecalRenderer extends BaseDecalRenderer<Corpse> {
  private level: GoreLevel = 0;

  /** Set gore level (0=off, 1=light, 2=brutal). */
  setLevel(level: GoreLevel): void {
    this.level = level;
    if (level === 0) {
      this.clear();
    }
  }

  /** Spawn a corpse silhouette at the given world position. */
  spawn(x: number, y: number, zombieType?: string): void {
    if (this.level === 0) return;

    const type = zombieType ?? 'standard';
    this.addDecal({
      x,
      y,
      angle: Math.random() * Math.PI * 2,
      bw: TYPE_WIDTH[type] ?? 7,
      bh: TYPE_HEIGHT[type] ?? 13,
      color: TYPE_COLOR[type] ?? 0x2a2a1a,
      life: CORPSE_LIFETIME,
    });
  }

  protected override shouldUpdate(): boolean {
    return this.level > 0 && this.decals.length > 0;
  }

  protected override getConfig(): DecalRendererConfig {
    const maxDecals = this.level >= 2 ? MAX_CORPSES[2] : MAX_CORPSES[1];
    return { maxDecals, fadeDuration: FADE_DURATION };
  }

  protected override getBaseAlpha(): number {
    return this.level >= 2 ? BASE_ALPHA[2] : BASE_ALPHA[1];
  }

  protected override drawDecal(c: Corpse, alpha: number): void {
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);

    // Body — elongated ellipse
    this.gfx.ellipse(c.x, c.y, c.bw * 0.7, c.bh);
    this.gfx.fill({ color: c.color, alpha });

    // Head — offset from body center along the angle
    this.gfx.circle(c.x + cos * c.bh * 0.8, c.y + sin * c.bh * 0.8, c.bw * 0.6);
    this.gfx.fill({ color: c.color, alpha: alpha * 0.9 });

    // Arms — perpendicular to body axis, slightly offset toward head
    const perpX = -sin * c.bw * 1.2;
    const perpY = cos * c.bw * 1.2;
    const armOffX = cos * c.bh * 0.1;
    const armOffY = sin * c.bh * 0.1;

    this.gfx.ellipse(
      c.x + perpX + armOffX, c.y + perpY + armOffY,
      c.bw * 0.35, c.bh * 0.25,
    );
    this.gfx.fill({ color: c.color, alpha: alpha * 0.75 });

    this.gfx.ellipse(
      c.x - perpX + armOffX, c.y - perpY + armOffY,
      c.bw * 0.35, c.bh * 0.25,
    );
    this.gfx.fill({ color: c.color, alpha: alpha * 0.75 });
  }
}

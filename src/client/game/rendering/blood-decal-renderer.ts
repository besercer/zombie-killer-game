import type { GoreLevel } from '../../setup/create-effects';

import { BaseDecalRenderer } from './base-decal-renderer';
import type { DecalRendererConfig } from './base-decal-renderer';

/** Level-specific decal configuration. */
const LEVEL_CONFIG = {
  1: { maxDecals: 60, lifetime: 18_000, radiusMin: 8, radiusMax: 18, decalsPerSpawn: 1 },
  2: { maxDecals: 350, lifetime: 90_000, radiusMin: 14, radiusMax: 38, decalsPerSpawn: 4 },
} as const;

/** How long the fade-out takes (ms). */
const FADE_DURATION = 4_000;

interface BloodDecal {
  x: number;
  y: number;
  radius: number;
  scaleY: number;
  rotation: number;
  life: number;
  color: number;
}

/** Color palette for blood decals — dark, unsaturated tones for gritty look. */
const BLOOD_COLORS = [0x5a0000, 0x3a0000, 0x6b0000, 0x800000, 0x2a0000, 0x4a0505, 0x1a0000];

/**
 * Renders persistent blood pool decals on the ground where zombies die.
 * Only active when gore level >= 1. Level 2 (brutal) spawns more/larger
 * decals with blood streaks and longer persistence.
 */
export class BloodDecalRenderer extends BaseDecalRenderer<BloodDecal> {
  private level: GoreLevel = 0;

  /** Set gore level (0=off, 1=light, 2=brutal). */
  setLevel(level: GoreLevel): void {
    this.level = level;
    if (level === 0) {
      this.clear();
    }
  }

  /** Spawn blood decal(s) at the given world position. */
  spawn(x: number, y: number): void {
    if (this.level === 0) return;

    const cfg = LEVEL_CONFIG[this.level];
    const count = cfg.decalsPerSpawn;

    for (let i = 0; i < count; i++) {
      const spread = i === 0 ? 0 : 30;
      const ox = i === 0 ? 0 : (Math.random() - 0.5) * spread;
      const oy = i === 0 ? 0 : (Math.random() - 0.5) * spread;

      this.addDecal({
        x: x + ox,
        y: y + oy,
        radius: cfg.radiusMin + Math.random() * (cfg.radiusMax - cfg.radiusMin),
        scaleY: 0.4 + Math.random() * 0.35,
        rotation: Math.random() * Math.PI * 2,
        life: cfg.lifetime,
        color: BLOOD_COLORS[Math.floor(Math.random() * BLOOD_COLORS.length)] ?? 0x5a0000,
      });
    }
  }

  protected override shouldUpdate(): boolean {
    return this.level > 0 && this.decals.length > 0;
  }

  protected override getConfig(): DecalRendererConfig {
    const lvl = this.level === 0 ? 1 : this.level;
    return { maxDecals: LEVEL_CONFIG[lvl].maxDecals, fadeDuration: FADE_DURATION };
  }

  protected override getBaseAlpha(): number {
    return this.level >= 2 ? 0.6 : 0.35;
  }

  protected override drawDecal(d: BloodDecal, alpha: number): void {
    // Main pool
    this.gfx.ellipse(d.x, d.y, d.radius, d.radius * d.scaleY);
    this.gfx.fill({ color: d.color, alpha });

    // Smaller splatter offset
    const ox = Math.cos(d.rotation) * d.radius * 0.7;
    const oy = Math.sin(d.rotation) * d.radius * 0.7;
    this.gfx.ellipse(d.x + ox, d.y + oy, d.radius * 0.4, d.radius * 0.3);
    this.gfx.fill({ color: 0x3a0000, alpha: alpha * 0.7 });

    // Level 2: blood streaks and extra splatter
    if (this.level >= 2) {
      // Blood streak (elongated splatter in random direction)
      const sx = Math.cos(d.rotation + 1.2) * d.radius * 1.2;
      const sy = Math.sin(d.rotation + 1.2) * d.radius * 1.2;
      this.gfx.ellipse(d.x + sx, d.y + sy, d.radius * 0.6, d.radius * 0.15);
      this.gfx.fill({ color: 0x2a0000, alpha: alpha * 0.5 });

      // Opposite streak
      const sx2 = Math.cos(d.rotation + 3.5) * d.radius * 0.9;
      const sy2 = Math.sin(d.rotation + 3.5) * d.radius * 0.9;
      this.gfx.ellipse(d.x + sx2, d.y + sy2, d.radius * 0.45, d.radius * 0.12);
      this.gfx.fill({ color: 0x1a0000, alpha: alpha * 0.4 });

      // Tiny droplet spray (3 small circles)
      for (let j = 0; j < 3; j++) {
        const angle = d.rotation + j * 2.1;
        const dist = d.radius * (1.0 + j * 0.3);
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist;
        this.gfx.circle(d.x + dx, d.y + dy, 2);
        this.gfx.fill({ color: 0x4a0000, alpha: alpha * 0.6 });
      }
    }
  }
}

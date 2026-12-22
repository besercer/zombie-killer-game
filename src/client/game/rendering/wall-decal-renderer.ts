import { BaseDecalRenderer } from './base-decal-renderer';
import type { DecalRendererConfig } from './base-decal-renderer';

/** Max persisted bullet hole marks. Oldest evicted when exceeded. */
const MAX_HOLES = 100;

/** How long bullet holes persist before fading (ms). */
const HOLE_LIFETIME = 120_000;

/** How long the fade-out takes (ms). */
const FADE_DURATION = 8_000;

interface BulletHole {
  x: number;
  y: number;
  /** Impact angle (radians) — used for crack direction. */
  angle: number;
  life: number;
}

/**
 * Renders dynamic bullet-hole decals when projectiles hit walls.
 * Bullet holes persist for 2 minutes then fade out.
 *
 * Placed above wall tiles in the world container.
 *
 * Overrides update() to use a dirty-flag optimization — only redraws
 * when new holes are spawned or existing holes enter/are-in the fade zone.
 */
export class WallDecalRenderer extends BaseDecalRenderer<BulletHole> {
  private dirty = false;

  /** Record a new bullet-hole impact. */
  spawn(x: number, y: number, angle: number): void {
    this.addDecal({ x, y, angle, life: HOLE_LIFETIME });
    this.dirty = true;
  }

  /** Update hole lifetimes and redraw if needed. */
  override update(dt: number): void {
    if (this.decals.length === 0) return;

    // Age holes
    let writeIdx = 0;
    let changed = false;
    for (let i = 0; i < this.decals.length; i++) {
      const h = this.decals[i];
      if (!h) continue;
      const wasInFade = h.life < FADE_DURATION;
      h.life -= dt;
      if (h.life > 0) {
        this.decals[writeIdx] = h;
        writeIdx++;
        // Mark dirty when entering or during fade
        if (!wasInFade && h.life < FADE_DURATION) changed = true;
        if (wasInFade) changed = true;
      } else {
        changed = true;
      }
    }
    this.decals.length = writeIdx;

    if (changed || this.dirty) {
      this.dirty = false;
      this.redraw();
    }
  }

  protected override getConfig(): DecalRendererConfig {
    return { maxDecals: MAX_HOLES, fadeDuration: FADE_DURATION };
  }

  protected override getBaseAlpha(): number {
    return 1;
  }

  protected override drawDecal(h: BulletHole, alpha: number): void {
    // Dark impact circle
    this.gfx.circle(h.x, h.y, 3);
    this.gfx.fill({ color: 0x080808, alpha: alpha * 0.9 });

    // Inner scorch mark
    this.gfx.circle(h.x, h.y, 1.5);
    this.gfx.fill({ color: 0x000000, alpha });

    // Impact cracks (3 short lines radiating from center)
    const crackAngles = [h.angle, h.angle + 2.1, h.angle + 4.2];
    for (const ca of crackAngles) {
      const ex = h.x + Math.cos(ca) * 5;
      const ey = h.y + Math.sin(ca) * 5;
      this.gfx.moveTo(h.x, h.y);
      this.gfx.lineTo(ex, ey);
      this.gfx.stroke({ color: 0x101010, width: 1, alpha: alpha * 0.6 });
    }

    // Dust ring (faint halo)
    this.gfx.circle(h.x, h.y, 5);
    this.gfx.fill({ color: 0x1a1a1a, alpha: alpha * 0.15 });
  }

  private redraw(): void {
    this.gfx.clear();
    const cfg = this.getConfig();
    const baseAlpha = this.getBaseAlpha();

    for (const h of this.decals) {
      const alpha = h.life < cfg.fadeDuration
        ? Math.max(0, h.life / cfg.fadeDuration) * baseAlpha
        : baseAlpha;
      this.drawDecal(h, alpha);
    }
  }
}

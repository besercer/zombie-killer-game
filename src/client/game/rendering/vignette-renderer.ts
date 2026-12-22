import { CanvasSource, Sprite, Texture } from 'pixi.js';

import type { GoreLevel } from '../../setup/create-effects';

/**
 * Master switch — when true the vignette never renders regardless of gore level.
 * Set to false to re-enable.
 */
// eslint-disable-next-line prefer-const
let VIGNETTE_DISABLED = false;

/** Max combat-intensity alpha for the red border overlay. */
const MAX_COMBAT_ALPHA = 0.35;
/** Lerp speed per second for combat intensity changes. */
const COMBAT_LERP_SPEED = 3;

/**
 * Renders a smooth vignette overlay using Canvas2D linear gradients.
 *
 * Previous approach: 6 overlapping opaque rectangles → visible hard edges.
 * New approach: Canvas2D linear gradient per edge (dark at border → fully
 * transparent toward centre). Zero hard lines, natural photographic vignette.
 *
 * Re-uses the same offscreen-canvas / Sprite pattern as FogOverlay so the
 * existing `app.stage.addChild(vignette.graphics)` call keeps working.
 */
export class VignetteRenderer {
  /** Drop-in replacement for the old Graphics object — still a display object. */
  readonly graphics: Sprite;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private texture: Texture;

  private level: GoreLevel = 0;
  private damageFlashTimer = 0;
  private screenW = 0;
  private screenH = 0;
  private dirty = false;
  private combatIntensity = 0;
  private combatTarget = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;

    // Use CanvasSource for dynamic textures — Texture.from(canvas) creates a
    // static ImageSource in PixiJS v8 that ignores subsequent canvas draws.
    const source = new CanvasSource({ resource: this.canvas });
    this.texture = new Texture(source);
    this.graphics = new Sprite(this.texture);
    this.graphics.visible = false;
  }

  /**
   * Set gore level for damage-flash intensity (0 = no flash, 1 = light, 2 = intense).
   * The base vignette (dark screen edges) is always shown regardless of gore level.
   */
  setLevel(level: GoreLevel): void {
    this.level = level;
    this.graphics.visible = !VIGNETTE_DISABLED;
    if (!VIGNETTE_DISABLED) this.dirty = true;
  }

  /** Reset flash timers and combat intensity (call on game restart). */
  reset(): void {
    this.damageFlashTimer = 0;
    this.combatIntensity = 0;
    this.combatTarget = 0;
    this.dirty = true;
  }

  /** Drive combat intensity from nearby zombie count (0 zombies → 0, 8+ → 1). */
  setCombatTarget(nearbyCount: number): void {
    if (nearbyCount <= 0) {
      this.combatTarget = 0;
    } else if (nearbyCount <= 3) {
      this.combatTarget = (nearbyCount / 3) * 0.25;
    } else {
      this.combatTarget = Math.min(1, 0.25 + ((nearbyCount - 3) / 5) * 0.75);
    }
  }

  /** Trigger a red damage flash that fades out over ~200–450 ms. Only fires when gore is enabled. */
  triggerDamageFlash(): void {
    if (this.level === 0 || VIGNETTE_DISABLED) return; // damage flash is a gore feature
    this.damageFlashTimer = this.level >= 2 ? 450 : 200;
  }

  /** Call every frame. Re-draws canvas only when content changed. */
  update(dt: number, screenWidth: number, screenHeight: number): void {
    if (VIGNETTE_DISABLED) return;

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }

    const prev = this.combatIntensity;
    const t = Math.min(1, COMBAT_LERP_SPEED * (dt / 1000));
    this.combatIntensity += (this.combatTarget - this.combatIntensity) * t;
    if (this.combatIntensity < 0.005) this.combatIntensity = 0;
    const intensityChanged = Math.abs(this.combatIntensity - prev) > 0.001;

    // Resize canvas when screen dimensions change
    const w = Math.round(screenWidth);
    const h = Math.round(screenHeight);
    if (w !== this.screenW || h !== this.screenH) {
      this.screenW = w;
      this.screenH = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this.texture.destroy();
      const resizedSource = new CanvasSource({ resource: this.canvas });
      this.texture = new Texture(resizedSource);
      this.graphics.texture = this.texture;
      this.dirty = true;
    }

    if (this.dirty || this.damageFlashTimer > 0 || intensityChanged) {
      this.dirty = false;
      this.draw(w, h);
      this.texture.source.update();
    }
  }

  // ── Private ──────────────────────────────────────────────────────────────

  private draw(w: number, h: number): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, w, h);

    const baseAlpha = this.level >= 2 ? 0.42 : 0.28;
    // Gradient extents: how far from each edge the fade reaches
    const eh = h * 0.38; // top / bottom gradient height
    const ew = w * 0.28; // left / right gradient width

    this.drawEdge(ctx, 0, 0, w, eh,       0, 0,   0, eh,      baseAlpha,       '0,0,0');
    this.drawEdge(ctx, 0, h - eh, w, eh,  0, h,   0, h - eh,  baseAlpha,       '0,0,0');
    this.drawEdge(ctx, 0, 0, ew, h,       0, 0,   ew, 0,       baseAlpha * 0.75, '0,0,0');
    this.drawEdge(ctx, w - ew, 0, ew, h,  w, 0,   w - ew, 0,   baseAlpha * 0.75, '0,0,0');

    // Red combat pulse at screen edges
    if (this.combatIntensity > 0) {
      const ca = this.combatIntensity * MAX_COMBAT_ALPHA;
      const ceh = h * 0.24;
      const cew = w * 0.18;
      this.drawEdge(ctx, 0, 0,       w,   ceh, 0, 0,   0, ceh,      ca, '136,0,0');
      this.drawEdge(ctx, 0, h - ceh, w,   ceh, 0, h,   0, h - ceh,  ca, '136,0,0');
      this.drawEdge(ctx, 0, 0,       cew, h,   0, 0,   cew, 0,       ca, '136,0,0');
      this.drawEdge(ctx, w - cew, 0, cew, h,   w, 0,   w - cew, 0,   ca, '136,0,0');
    }

    // Full-screen red damage flash
    if (this.damageFlashTimer > 0) {
      const maxDuration = this.level >= 2 ? 450 : 200;
      const maxAlpha   = this.level >= 2 ? 0.40 : 0.15;
      const fa = (this.damageFlashTimer / maxDuration) * maxAlpha;
      ctx.fillStyle = `rgba(255,0,0,${fa.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  /**
   * Draw one gradient edge strip.
   * The gradient runs from (gx0,gy0) [dark, alpha `a`] to (gx1,gy1) [transparent].
   * A steep mid-stop at 45 % keeps the edge crisp without a hard line.
   */
  private drawEdge(
    ctx: CanvasRenderingContext2D,
    rx: number, ry: number, rw: number, rh: number,
    gx0: number, gy0: number, gx1: number, gy1: number,
    a: number,
    rgb: string,
  ): void {
    const grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    grad.addColorStop(0,    `rgba(${rgb},${a.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(${rgb},${(a * 0.22).toFixed(3)})`);
    grad.addColorStop(1,    `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(rx, ry, rw, rh);
  }
}

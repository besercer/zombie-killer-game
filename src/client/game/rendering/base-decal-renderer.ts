import { Container, Graphics } from 'pixi.js';

/**
 * Every decal item must have a `life` field (ms remaining).
 * Subclasses extend this with their own fields.
 */
interface DecalItem {
  life: number;
}

/** Configuration for a BaseDecalRenderer instance. */
export interface DecalRendererConfig {
  /** Maximum number of decals in the pool. Oldest evicted when exceeded. */
  maxDecals: number;
  /** Duration of the fade-out before removal (ms). */
  fadeDuration: number;
}

/**
 * Abstract base class for all decal renderers.
 *
 * Handles the common pool lifecycle: spawn, age, compact, fade, remove, redraw.
 * Subclasses implement `drawDecal()` to render each item and use `addDecal()`
 * to push items into the pool with automatic eviction.
 */
export abstract class BaseDecalRenderer<T extends DecalItem> {
  protected readonly gfx: Graphics;
  protected readonly decals: T[] = [];

  constructor(parent: Container) {
    this.gfx = new Graphics();
    parent.addChild(this.gfx);
  }

  /** Update decal lifetimes and redraw. */
  update(dt: number): void {
    if (!this.shouldUpdate()) {
      this.gfx.clear();
      return;
    }

    // Age decals and compact (remove expired)
    let writeIdx = 0;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d) continue;
      d.life -= dt;
      if (d.life > 0) {
        this.decals[writeIdx] = d;
        writeIdx++;
      }
    }
    this.decals.length = writeIdx;

    if (this.decals.length === 0) {
      this.gfx.clear();
      return;
    }

    // Redraw all
    this.gfx.clear();
    const cfg = this.getConfig();
    const baseAlpha = this.getBaseAlpha();
    for (const d of this.decals) {
      const alpha = d.life < cfg.fadeDuration
        ? Math.max(0, d.life / cfg.fadeDuration) * baseAlpha
        : baseAlpha;
      this.drawDecal(d, alpha);
    }
  }

  /** Remove all decals immediately. */
  clear(): void {
    this.decals.length = 0;
    this.gfx.clear();
  }

  /**
   * Add a decal to the pool. Evicts oldest if pool is full.
   * Called by subclass spawn methods after constructing the decal item.
   */
  protected addDecal(decal: T): void {
    const cfg = this.getConfig();
    if (this.decals.length >= cfg.maxDecals) {
      this.decals.shift();
    }
    this.decals.push(decal);
  }

  /** Whether update() should process. Override for gore-level gating. */
  protected shouldUpdate(): boolean {
    return this.decals.length > 0;
  }

  /** Get the current renderer config (may vary by gore level). */
  protected abstract getConfig(): DecalRendererConfig;

  /** Base alpha for drawing (may vary by gore level). */
  protected abstract getBaseAlpha(): number;

  /** Draw a single decal item at the computed alpha. */
  protected abstract drawDecal(decal: T, alpha: number): void;
}

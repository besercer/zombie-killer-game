import { Graphics } from 'pixi.js';

/** Number of dust particles. */
const DUST_COUNT = 60;

/** Drift speed range (pixels/s). */
const MIN_DRIFT = 3;
const MAX_DRIFT = 12;

/** Particle size range. */
const MIN_SIZE = 0.5;
const MAX_SIZE = 3;

/** Visible area margin around camera center (pixels). */
const SPREAD = 400;

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  /** Phase offset for alpha oscillation. */
  phase: number;
}

/**
 * Renders slowly drifting dust motes in the world space.
 * Creates atmospheric depth and subtle movement even when
 * the game is otherwise still.
 */
export class AmbientDust {
  readonly graphics = new Graphics();
  private readonly particles: DustParticle[] = [];
  private viewerX = 0;
  private viewerY = 0;

  constructor() {
    for (let i = 0; i < DUST_COUNT; i++) {
      this.particles.push(this.spawnParticle());
    }
  }

  /** Update viewer position (call before update). */
  setViewerPosition(x: number, y: number): void {
    this.viewerX = x;
    this.viewerY = y;
  }

  /** Drift particles and redraw. */
  update(dt: number): void {
    const dtSec = dt / 1000;
    const now = performance.now();

    this.graphics.clear();

    for (const p of this.particles) {
      // Drift
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;

      // Respawn if too far from viewer
      const dx = p.x - this.viewerX;
      const dy = p.y - this.viewerY;
      if (Math.abs(dx) > SPREAD || Math.abs(dy) > SPREAD) {
        Object.assign(p, this.spawnParticle());
      }

      // Pulsing alpha
      const alpha = p.alpha * (0.5 + 0.5 * Math.sin(now * 0.002 + p.phase));

      this.graphics.circle(p.x, p.y, p.size);
      this.graphics.fill({ color: 0xaaaaaa, alpha });
    }
  }

  private spawnParticle(): DustParticle {
    return {
      x: this.viewerX + (Math.random() - 0.5) * SPREAD * 2,
      y: this.viewerY + (Math.random() - 0.5) * SPREAD * 2,
      vx: (Math.random() - 0.5) * (MIN_DRIFT + Math.random() * (MAX_DRIFT - MIN_DRIFT)),
      vy: (Math.random() - 0.5) * (MIN_DRIFT + Math.random() * (MAX_DRIFT - MIN_DRIFT)),
      size: MIN_SIZE + Math.random() * (MAX_SIZE - MIN_SIZE),
      alpha: 0.1 + Math.random() * 0.15,
      phase: Math.random() * Math.PI * 2,
    };
  }
}

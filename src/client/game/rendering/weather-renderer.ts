import { weatherConfig } from '@shared/config';
import { Graphics } from 'pixi.js';

/** Weather visuals rendered by this renderer (blackout has no precipitation). */
export type WeatherKind = 'rain' | 'storm';

/** Visible area margin around the viewer (px) — larger than dust to cover the screen. */
const SPREAD = 620;

/** Rain streak parameters. */
const RAIN_SPEED_MIN = 480;
const RAIN_SPEED_MAX = 680;
const RAIN_SLANT = 0.18; // horizontal drift as fraction of fall speed
const RAIN_LENGTH_MIN = 10;
const RAIN_LENGTH_MAX = 22;
const RAIN_COLOR = 0x8899bb;

/** Storm streak parameters (steeper, faster, brighter). */
const STORM_SPEED_MIN = 780;
const STORM_SPEED_MAX = 1050;
const STORM_SLANT = 0.55;
const STORM_LENGTH_MIN = 16;
const STORM_LENGTH_MAX = 30;
const STORM_COLOR = 0x99aacc;

/** Wind gust puffs (storm only). */
const GUST_COUNT = 18;
const GUST_SPEED_MIN = 160;
const GUST_SPEED_MAX = 320;
const GUST_SIZE_MIN = 8;
const GUST_SIZE_MAX = 22;
const GUST_COLOR = 0x777788;

interface RainStreak {
  x: number;
  y: number;
  /** Fall speed (px/s). */
  speed: number;
  length: number;
  alpha: number;
}

interface GustParticle {
  x: number;
  y: number;
  /** Horizontal drift speed (px/s). */
  vx: number;
  size: number;
  alpha: number;
  /** Phase offset for vertical bob. */
  phase: number;
}

/**
 * Renders weather precipitation in world space, following the viewer
 * (same pattern as AmbientDust): rain streaks for 'rain', steeper and
 * faster streaks plus horizontal wind gust puffs for 'storm'.
 *
 * A single Graphics object is redrawn each frame.
 */
export class WeatherRenderer {
  readonly graphics = new Graphics();
  private kind: WeatherKind | undefined;
  private readonly streaks: RainStreak[] = [];
  private readonly gusts: GustParticle[] = [];
  private viewerX = 0;
  private viewerY = 0;

  /** The currently active weather kind (undefined = clear). */
  get activeKind(): WeatherKind | undefined {
    return this.kind;
  }

  /** Switch the active weather. Pass undefined to clear. */
  setWeather(kind: WeatherKind | undefined): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.streaks.length = 0;
    this.gusts.length = 0;

    if (!kind) {
      this.graphics.clear();
      return;
    }

    const count = weatherConfig.rain.particleDensity;
    for (let i = 0; i < count; i++) {
      this.streaks.push(this.spawnStreak(kind, true));
    }
    if (kind === 'storm') {
      for (let i = 0; i < GUST_COUNT; i++) {
        this.gusts.push(this.spawnGust(true));
      }
    }
  }

  /** Update viewer position (call before update). */
  setViewerPosition(x: number, y: number): void {
    this.viewerX = x;
    this.viewerY = y;
  }

  /** Advance particles and redraw. No-op while weather is clear. */
  update(dt: number): void {
    const kind = this.kind;
    if (!kind) return;

    const dtSec = dt / 1000;
    const now = performance.now();
    const slant = kind === 'storm' ? STORM_SLANT : RAIN_SLANT;
    const color = kind === 'storm' ? STORM_COLOR : RAIN_COLOR;

    this.graphics.clear();

    for (const s of this.streaks) {
      s.y += s.speed * dtSec;
      s.x += s.speed * slant * dtSec;

      if (
        s.y > this.viewerY + SPREAD ||
        Math.abs(s.x - this.viewerX) > SPREAD * 1.3
      ) {
        Object.assign(s, this.spawnStreak(kind, false));
      }

      const dx = s.length * slant;
      this.graphics.moveTo(s.x - dx, s.y - s.length);
      this.graphics.lineTo(s.x, s.y);
      this.graphics.stroke({ color, alpha: s.alpha, width: 1 });
    }

    for (const g of this.gusts) {
      g.x += g.vx * dtSec;
      g.y += Math.sin(now * 0.0015 + g.phase) * 12 * dtSec;

      if (Math.abs(g.x - this.viewerX) > SPREAD * 1.3 || Math.abs(g.y - this.viewerY) > SPREAD) {
        Object.assign(g, this.spawnGust(false));
      }

      this.graphics.circle(g.x, g.y, g.size);
      this.graphics.fill({ color: GUST_COLOR, alpha: g.alpha });
    }
  }

  /**
   * Spawn a streak near the viewer.
   * @param anywhere true = anywhere in the spread (initial fill),
   *                 false = in the top band (respawn after falling out).
   */
  private spawnStreak(kind: WeatherKind, anywhere: boolean): RainStreak {
    const speedMin = kind === 'storm' ? STORM_SPEED_MIN : RAIN_SPEED_MIN;
    const speedMax = kind === 'storm' ? STORM_SPEED_MAX : RAIN_SPEED_MAX;
    const lenMin = kind === 'storm' ? STORM_LENGTH_MIN : RAIN_LENGTH_MIN;
    const lenMax = kind === 'storm' ? STORM_LENGTH_MAX : RAIN_LENGTH_MAX;
    return {
      x: this.viewerX + (Math.random() - 0.5) * SPREAD * 2.2,
      y: anywhere
        ? this.viewerY + (Math.random() - 0.5) * SPREAD * 2
        : this.viewerY - SPREAD - Math.random() * 80,
      speed: speedMin + Math.random() * (speedMax - speedMin),
      length: lenMin + Math.random() * (lenMax - lenMin),
      alpha: 0.2 + Math.random() * 0.3,
    };
  }

  /** Spawn a wind gust puff near the viewer (storm only). */
  private spawnGust(anywhere: boolean): GustParticle {
    const dir = 1; // gusts blow in the same direction as the streak slant
    return {
      x: anywhere
        ? this.viewerX + (Math.random() - 0.5) * SPREAD * 2
        : this.viewerX - dir * (SPREAD + Math.random() * 100),
      y: this.viewerY + (Math.random() - 0.5) * SPREAD * 2,
      vx: dir * (GUST_SPEED_MIN + Math.random() * (GUST_SPEED_MAX - GUST_SPEED_MIN)),
      size: GUST_SIZE_MIN + Math.random() * (GUST_SIZE_MAX - GUST_SIZE_MIN),
      alpha: 0.05 + Math.random() * 0.07,
      phase: Math.random() * Math.PI * 2,
    };
  }
}

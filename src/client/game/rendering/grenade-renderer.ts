import { GrenadeStore } from '@shared/game/components/grenade';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import {
  GRENADE_COLOR,
  GRENADE_FUSE_COLOR,
  GRENADE_GLOW_COLOR,
  GRENADE_RADIUS,
  LANDING_MARKER_ALPHA,
  LANDING_MARKER_COLOR,
  LANDING_MARKER_RADIUS,
} from './renderer-constants';

/**
 * Renders in-flight grenade entities with pulsing glow effect,
 * plus a landing-preview marker showing where the next throw will land.
 *
 * - Glow pulses faster as fuse timer runs out
 * - Dark green body with amber fuse indicator dot
 * - Landing marker: circle + center dot at predicted impact point
 * - In-flight landing dots: small target where each airborne grenade will touch down
 */
/** Number of dots in the trajectory arc. */
const ARC_DOTS = 10;
/** Peak height of the parabolic arc (pixels). */
const ARC_HEIGHT = 30;
/** Trajectory dot color. */
const ARC_COLOR = 0xfbbf24;
/** Trajectory dot base alpha. */
const ARC_ALPHA = 0.5;

export class GrenadeRenderer {
  private readonly sprites = new Map<number, Graphics>();
  private readonly landingMarker: Graphics;
  private readonly trajectoryArc: Graphics;
  private readonly flightMarkers = new Map<number, Graphics>();

  constructor(
    private readonly container: Container,
    private readonly world: World,
  ) {
    this.trajectoryArc = new Graphics();
    this.trajectoryArc.visible = false;
    container.addChild(this.trajectoryArc);

    this.landingMarker = new Graphics();
    this.landingMarker.visible = false;
    container.addChild(this.landingMarker);
  }

  update(): void {
    const active = new Set<number>();
    const activeFlightMarkers = new Set<number>();

    for (const [entity, gTransform, grenade] of this.world.query(TransformStore, GrenadeStore)) {
      active.add(entity);
      let sprite = this.sprites.get(entity);
      if (!sprite) {
        sprite = new Graphics();
        this.container.addChild(sprite);
        this.sprites.set(entity, sprite);
      }
      sprite.x = gTransform.x;
      sprite.y = gTransform.y;

      // Redraw each frame for pulsing glow effect
      sprite.clear();

      // Pulsing glow — faster as fuse runs out
      const fuseRatio = Math.max(0, grenade.fuseTimer / 2000);
      const pulseSpeed = 6 + (1 - fuseRatio) * 14; // 6–20 Hz
      const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(performance.now() * pulseSpeed * 0.001 * Math.PI * 2));
      sprite.circle(0, 0, GRENADE_RADIUS + 3);
      sprite.fill({ color: GRENADE_GLOW_COLOR, alpha: pulse * 0.35 });

      // Body
      sprite.circle(0, 0, GRENADE_RADIUS);
      sprite.fill(GRENADE_COLOR);
      sprite.circle(0, 0, GRENADE_RADIUS);
      sprite.stroke({ color: 0x2a3a1a, width: 1.5 });

      // Fuse indicator dot (top)
      sprite.circle(0, -GRENADE_RADIUS + 2, 2);
      sprite.fill({ color: GRENADE_FUSE_COLOR, alpha: pulse });

      // In-flight landing dot — show where this grenade will touch down
      if (!grenade.landed) {
        activeFlightMarkers.add(entity);
        const remaining = grenade.maxRange - grenade.distanceTraveled;
        const speed = Math.sqrt(grenade.vx * grenade.vx + grenade.vy * grenade.vy);
        if (speed > 0 && remaining > 0) {
          const dirX = grenade.vx / speed;
          const dirY = grenade.vy / speed;
          const landX = gTransform.x + dirX * remaining;
          const landY = gTransform.y + dirY * remaining;

          let fMarker = this.flightMarkers.get(entity);
          if (!fMarker) {
            fMarker = new Graphics();
            this.container.addChild(fMarker);
            this.flightMarkers.set(entity, fMarker);
          }
          fMarker.clear();
          fMarker.x = landX;
          fMarker.y = landY;
          fMarker.visible = true;

          // Small target circle
          fMarker.circle(0, 0, 10);
          fMarker.stroke({ color: LANDING_MARKER_COLOR, width: 1, alpha: 0.3 });
          fMarker.circle(0, 0, 2);
          fMarker.fill({ color: LANDING_MARKER_COLOR, alpha: 0.3 });
        }
      }
    }

    // Cleanup grenade sprites
    for (const [entity, sprite] of this.sprites) {
      if (!active.has(entity)) {
        this.container.removeChild(sprite);
        sprite.destroy();
        this.sprites.delete(entity);
      }
    }

    // Cleanup flight markers
    for (const [entity, marker] of this.flightMarkers) {
      if (!activeFlightMarkers.has(entity)) {
        this.container.removeChild(marker);
        marker.destroy();
        this.flightMarkers.delete(entity);
      }
    }
  }

  /**
   * Update the pre-throw landing marker showing where the next grenade would land.
   *
   * @param playerX Player world X position
   * @param playerY Player world Y position
   * @param mouseWorldX Mouse world X position
   * @param mouseWorldY Mouse world Y position
   * @param throwRange Grenade throw range in pixels
   * @param visible Whether to show the marker (false when no grenades or cooldown active)
   */
  updateLandingMarker(
    playerX: number,
    playerY: number,
    mouseWorldX: number,
    mouseWorldY: number,
    throwRange: number,
    visible: boolean,
  ): void {
    if (!visible) {
      this.landingMarker.visible = false;
      this.trajectoryArc.visible = false;
      return;
    }

    const angle = Math.atan2(mouseWorldY - playerY, mouseWorldX - playerX);
    const landX = playerX + Math.cos(angle) * throwRange;
    const landY = playerY + Math.sin(angle) * throwRange;

    // Draw trajectory arc (parabolic dotted line)
    this.trajectoryArc.clear();
    this.trajectoryArc.visible = true;
    this.trajectoryArc.x = 0;
    this.trajectoryArc.y = 0;
    for (let i = 1; i < ARC_DOTS; i++) {
      const t = i / ARC_DOTS;
      const arcX = playerX + (landX - playerX) * t;
      const arcY = playerY + (landY - playerY) * t;
      // Parabolic height offset (peaks at t=0.5)
      const heightOffset = -ARC_HEIGHT * 4 * t * (1 - t);
      const dotSize = 2.5 - t * 1.5; // Dots get smaller toward landing
      const dotAlpha = ARC_ALPHA * (0.4 + 0.6 * t); // Brighter toward landing
      this.trajectoryArc.circle(arcX, arcY + heightOffset, dotSize);
      this.trajectoryArc.fill({ color: ARC_COLOR, alpha: dotAlpha });
    }

    // Landing marker
    this.landingMarker.clear();
    this.landingMarker.visible = true;
    this.landingMarker.x = landX;
    this.landingMarker.y = landY;

    const r = LANDING_MARKER_RADIUS;
    const a = LANDING_MARKER_ALPHA;
    const c = LANDING_MARKER_COLOR;

    // Outer circle
    this.landingMarker.circle(0, 0, r);
    this.landingMarker.stroke({ color: c, width: 1.5, alpha: a });

    // Inner dot
    this.landingMarker.circle(0, 0, 2);
    this.landingMarker.fill({ color: c, alpha: a });
  }

  destroy(): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();

    for (const [, marker] of this.flightMarkers) {
      this.container.removeChild(marker);
      marker.destroy();
    }
    this.flightMarkers.clear();

    this.container.removeChild(this.trajectoryArc);
    this.trajectoryArc.destroy();
    this.container.removeChild(this.landingMarker);
    this.landingMarker.destroy();
  }
}

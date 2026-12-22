import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

/**
 * Master switch — when true all visibility checks return 1.0 (fully lit, no fog).
 * Set to false to re-enable fog-of-war cone logic.
 */
let _visibilityDisabled = false;

/** Read the current value of the master visibility disable switch. */
export function isVisibilityDisabled(): boolean {
  return _visibilityDisabled;
}

/** Set the master visibility disable switch (used by unit tests). */
export function setVisibilityDisabled(value: boolean): void {
  _visibilityDisabled = value;
}

/** Default visibility radius in pixels (how far the player can see in the cone). */
export const LIGHT_RADIUS = 500;

/** Fade-in zone at edge of light radius (pixels). */
export const FADE_ZONE = 60;

/**
 * Runtime override for light radius (used by wave modifiers like "Darkness").
 * 0 = use default LIGHT_RADIUS.
 */
let lightRadiusOverride = 0;

/** Set a runtime light radius override. Pass 0 to restore default. */
export function setLightRadiusOverride(radius: number): void {
  lightRadiusOverride = radius;
}

/** Get the effective light radius (override or default). */
export function getEffectiveLightRadius(): number {
  return lightRadiusOverride > 0 ? lightRadiusOverride : LIGHT_RADIUS;
}

/** Half-angle of the directional light cone in radians (60° = ±60° = 120° total). */
export const CONE_HALF_ANGLE = Math.PI / 3;

/** Default ambient visibility radius around the player (360°, no cone restriction). */
export const AMBIENT_RADIUS = 280;

/**
 * Runtime override for ambient radius (used by wave-based atmosphere dimming).
 * 0 = use default AMBIENT_RADIUS.
 */
let ambientRadiusOverride = 0;

/** Set a runtime ambient radius override. Pass 0 to restore default. */
export function setAmbientRadiusOverride(radius: number): void {
  ambientRadiusOverride = radius;
}

/** Get the effective ambient radius (override or default). */
export function getEffectiveAmbientRadius(): number {
  return ambientRadiusOverride > 0 ? ambientRadiusOverride : AMBIENT_RADIUS;
}

/** A minimal light source used for visibility checks. */
export interface VisibilityLightSource {
  x: number;
  y: number;
  radius: number;
  active?: boolean;
}

/**
 * Normalise an angle difference to the range [-PI, PI].
 */
function normaliseAngle(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Check if a world position is visible from a viewer position.
 *
 * Visibility model:
 *  1. Ambient zone (≤ AMBIENT_RADIUS): always visible if LOS is clear (360°).
 *  2. Cone zone (AMBIENT_RADIUS < dist ≤ LIGHT_RADIUS): visible only if the
 *     target is within ±CONE_HALF_ANGLE of the viewer's facing direction AND
 *     LOS is clear.
 *  3. Light-source fallback: if a target is inside an active environmental
 *     light source's radius with clear LOS, it is visible regardless of the cone.
 *
 * Returns an alpha value: 1.0 (fully lit), 0.0 (hidden), or 0–1 (edge fade).
 */
export function getVisibilityAlpha(
  targetX: number,
  targetY: number,
  viewerX: number,
  viewerY: number,
  tileMap: TileMap,
  viewerRotation = 0,
  lightSources?: ReadonlyArray<VisibilityLightSource>,
): number {
  if (_visibilityDisabled) return 1;
  const dx = targetX - viewerX;
  const dy = targetY - viewerY;
  const distSq = dx * dx + dy * dy;

  // Use effective light radius (may be overridden by wave modifiers)
  const lr = getEffectiveLightRadius();
  const lrSq = lr * lr;
  const fadeStart = lr - FADE_ZONE;
  const fadeStartSq = fadeStart * fadeStart;

  // Outside cone radius → still check light sources before giving up
  if (distSq > lrSq) {
    return checkLightSources(targetX, targetY, lightSources, tileMap);
  }

  // Ambient zone: visible regardless of cone direction (only needs LOS)
  const ar = getEffectiveAmbientRadius();
  const arSq = ar * ar;
  if (distSq <= arSq) {
    if (!hasLineOfSight(viewerX, viewerY, targetX, targetY, tileMap)) {
      return checkLightSources(targetX, targetY, lightSources, tileMap);
    }
    // Full brightness inside ambient zone (no fade-out at this range)
    return 1;
  }

  // Cone zone: check angle to viewer's facing direction
  const angleToTarget = Math.atan2(dy, dx);
  const angleDiff = Math.abs(normaliseAngle(angleToTarget - viewerRotation));

  if (angleDiff > CONE_HALF_ANGLE) {
    // Outside cone — fall back to environmental light sources
    return checkLightSources(targetX, targetY, lightSources, tileMap);
  }

  // Inside cone: check line-of-sight
  if (!hasLineOfSight(viewerX, viewerY, targetX, targetY, tileMap)) {
    return checkLightSources(targetX, targetY, lightSources, tileMap);
  }

  // Inside cone with clear LOS → apply edge fade
  if (distSq > fadeStartSq) {
    const dist = Math.sqrt(distSq);
    return 1 - (dist - fadeStart) / FADE_ZONE;
  }

  return 1;
}

/**
 * Check whether a target position is lit by any active environmental light source.
 * Returns 1 if visible via a light source, 0 otherwise.
 */
function checkLightSources(
  targetX: number,
  targetY: number,
  lightSources: ReadonlyArray<VisibilityLightSource> | undefined,
  tileMap: TileMap,
): number {
  if (!lightSources) return 0;
  for (const src of lightSources) {
    if (src.active === false) continue;
    const lx = targetX - src.x;
    const ly = targetY - src.y;
    if (lx * lx + ly * ly <= src.radius * src.radius) {
      if (hasLineOfSight(src.x, src.y, targetX, targetY, tileMap)) {
        return 1;
      }
    }
  }
  return 0;
}

/**
 * Bresenham-based line-of-sight check through tile map.
 * Returns true if there are no wall tiles between start and end positions.
 */
function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tileMap: TileMap,
): boolean {
  // Convert to tile coordinates
  let tileX0 = Math.floor(x1 / TILE_SIZE);
  let tileY0 = Math.floor(y1 / TILE_SIZE);
  const tileX1 = Math.floor(x2 / TILE_SIZE);
  const tileY1 = Math.floor(y2 / TILE_SIZE);

  const dtx = Math.abs(tileX1 - tileX0);
  const dty = Math.abs(tileY1 - tileY0);
  const sx = tileX0 < tileX1 ? 1 : -1;
  const sy = tileY0 < tileY1 ? 1 : -1;

  let err = dtx - dty;

  // Walk the line in tile space (Bresenham)
  const startTileX = tileX0;
  const startTileY = tileY0;
  for (;;) {
    // Skip the start tile (viewer's own tile) and end tile (target's tile)
    if ((tileX0 !== startTileX || tileY0 !== startTileY)
      && (tileX0 !== tileX1 || tileY0 !== tileY1)) {
      if (tileMap.isSolid(tileX0, tileY0)) {
        return false;
      }
    }

    // Reached end
    if (tileX0 === tileX1 && tileY0 === tileY1) break;

    const e2 = 2 * err;
    if (e2 > -dty) {
      err -= dty;
      tileX0 += sx;
    }
    if (e2 < dtx) {
      err += dtx;
      tileY0 += sy;
    }
  }

  return true;
}

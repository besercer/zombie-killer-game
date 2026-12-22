import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import { getEffectiveAmbientRadius, getEffectiveLightRadius } from './visibility';
import type { VisibilityLightSource } from './visibility';

/**
 * Default fog darkness outside the light radius (0 = transparent, 1 = black).
 * 0.62 restores the "dark descent" identity (spec target 0.6–0.78) — the
 * post-incident retreat to 0.45 is compensated by stronger room lights,
 * corridor shading, furniture rim lights and the player brightness slider.
 */
export const DEFAULT_FOG_DARKNESS = 0.62;

/** Current fog darkness — mutable so the brightness setting can adjust it. */
let fogDarkness = DEFAULT_FOG_DARKNESS;

/** Set the fog darkness (clamped to 0–0.9). Driven by the brightness slider. */
export function setFogDarkness(value: number): void {
  fogDarkness = Math.max(0, Math.min(0.9, value));
}

/** Current fog darkness value. */
export function getFogDarkness(): number {
  return fogDarkness;
}

/** Extra darkness while a boss is alive — cheap "arena feel" (no door locks). */
const BOSS_FOG_BOOST = 0.06;
let bossFogBoost = false;

/** Toggle the boss-fight fog boost (driven per-frame by create-renderer). */
export function setBossFogBoost(active: boolean): void {
  bossFogBoost = active;
}

/** Darkness the fog actually draws with (base + boss boost, clamped). */
function effectiveFogDarkness(): number {
  return Math.min(0.9, fogDarkness + (bossFogBoost ? BOSS_FOG_BOOST : 0));
}

/** Torch flicker amplitude (pixels added/subtracted to radius). */
const FLICKER_AMP = 6;

/** Represents a static or dynamic light source on the map. */
interface LightSourceData {
  x: number;
  y: number;
  radius: number;
  /** Whether this light is currently active (for toggleable lights). */
  active: boolean;
  /** Flicker intensity (0 = steady, 1 = full flicker). Default 0.5. */
  flicker: number;
  /** Color tint for the light glow (hex). Default 0 (no glow). */
  glowColor: number;
}

/** Another player's directional light cone (used in multiplayer). */
interface PlayerLight {
  x: number;
  y: number;
  rotation: number;
}

/** Radius of the small accent light that keeps a door findable in the dark. */
const DOOR_ACCENT_RADIUS = 90;

/**
 * Build the fog light list for a map.
 *
 * Order is load-bearing: map lights first, door accent lights last. The
 * `light:toggled` handler matches a toggled light by its **index** into
 * `tileMap.lightSources`, so anything appended must come after them (#591).
 *
 * Exported because the list has to be rebuilt after a map rotation or a
 * restart — otherwise the fog keeps punching holes into the old layout (#612).
 */
export function fogLightSourcesFromMap(tileMap: {
  lightSources: readonly { worldX: number; worldY: number; radius: number; flicker: number; glowColor: number }[];
  doors: readonly { x: number; y: number }[];
}): LightSourceData[] {
  return [
    ...tileMap.lightSources.map((ls) => ({
      x: ls.worldX, y: ls.worldY, radius: ls.radius,
      active: true, flicker: ls.flicker, glowColor: ls.glowColor,
    })),
    ...tileMap.doors.map((d) => ({
      x: d.x, y: d.y, radius: DOOR_ACCENT_RADIUS, active: true, flicker: 0, glowColor: 0,
    })),
  ];
}

/**
 * Renders fog-of-war using an offscreen Canvas2D.
 *
 * Uses `destination-out` compositing to punch light holes into a dark overlay.
 * The local player's light is a directional cone (±CONE_HALF_ANGLE) plus a
 * small ambient circle (AMBIENT_RADIUS, 360°) for close-range visibility.
 * Environmental lights and other players' cones are also rendered.
 *
 * The fog is rendered in screen space. The container should be added
 * to app.stage (not worldContainer) and positioned at (0,0).
 */
export class FogOverlay implements MapBoundRenderer {
  readonly mapBound = true as const;
  readonly container = new Container();
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sprite: Sprite;
  private texture: Texture;
  private screenW = 0;
  private screenH = 0;

  /** Environmental light sources (set by map generator, toggled by player). */
  private lightSources: LightSourceData[] = [];

  /** Other players' directional light cones (multiplayer). */
  private playerLights: PlayerLight[] = [];

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;

    // Use CanvasSource for dynamic textures — Texture.from(canvas) creates a
    // static ImageSource in PixiJS v8 that ignores subsequent canvas draws.
    const source = new CanvasSource({ resource: this.canvas });
    this.texture = new Texture(source);
    this.sprite = new Sprite(this.texture);
    this.container.addChild(this.sprite);
  }

  /** Replace all environmental light sources (called on map init/rebuild). */
  setLightSources(sources: LightSourceData[]): void {
    this.lightSources = sources;
  }

  /**
   * Re-read the light list from the new map.
   *
   * The list is positional, not entity-keyed, so it is a snapshot of the map it
   * was built from: without this the holes in the fog stay where the *previous*
   * layout had its lamps (#612).
   */
  rebuild(ctx: MapRebuildContext): void {
    this.setLightSources(fogLightSourcesFromMap(ctx.tileMap));
  }

  /**
   * Set other players' directional light cones (multiplayer only).
   * Called each frame with up-to-date positions/rotations.
   */
  setPlayerLights(players: PlayerLight[]): void {
    this.playerLights = players;
  }

  /**
   * Returns active environmental light sources as VisibilityLightSource
   * for use in `getVisibilityAlpha()` light-source fallback checks.
   */
  getLightSources(): VisibilityLightSource[] {
    return this.lightSources
      .filter(src => src.active)
      .map(src => ({ x: src.x, y: src.y, radius: src.radius, active: true }));
  }

  /** Toggle a light source by index. */
  toggleLight(index: number): void {
    const src = this.lightSources[index];
    if (src) {
      src.active = !src.active;
    }
  }

  /** Resize the fog canvas to match the screen (no-op if size unchanged). */
  resize(width: number, height: number): void {
    const w = Math.round(width);
    const h = Math.round(height);
    if (w === this.screenW && h === this.screenH) return;
    this.screenW = w;
    this.screenH = h;
    this.canvas.width = w;
    this.canvas.height = h;
    // Recreate texture with CanvasSource after canvas resize
    this.texture.destroy();
    const source = new CanvasSource({ resource: this.canvas });
    this.texture = new Texture(source);
    this.sprite.texture = this.texture;
  }

  /**
   * Update the fog.
   * @param viewerX Player world X
   * @param viewerY Player world Y
   * @param rotation Player facing direction in radians
   * @param cameraX Camera world X (centre of screen in world coords)
   * @param cameraY Camera world Y
   * @param shakeX Screen shake offset X (from ScreenShake.getOffset)
   * @param shakeY Screen shake offset Y
   */
  update(
    viewerX: number, viewerY: number, rotation: number,
    cameraX: number, cameraY: number,
    shakeX = 0, shakeY = 0,
  ): void {
    const { ctx, screenW, screenH } = this;
    if (screenW === 0 || screenH === 0) return;

    // When fog is fully disabled, hide the sprite and skip all canvas work.
    // Without this guard, the glow pass still draws visible colored circles on
    // the otherwise-transparent canvas, which can appear as horizontal bands.
    if (effectiveFogDarkness() <= 0) {
      this.sprite.visible = false;
      return;
    }
    this.sprite.visible = true;

    const now = performance.now();
    const halfW = screenW / 2;
    const halfH = screenH / 2;

    // Player position in screen space (include shake so cone tracks the sprite)
    const psx = viewerX - cameraX + halfW + shakeX;
    const psy = viewerY - cameraY + halfH + shakeY;

    // Torch flicker
    const flicker = Math.sin(now * 0.004) * FLICKER_AMP * 0.5
      + Math.sin(now * 0.007) * FLICKER_AMP * 0.3
      + Math.sin(now * 0.013) * FLICKER_AMP * 0.2;
    const coneRadius = getEffectiveLightRadius() + flicker;

    // 1. Fill with dark fog
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, screenW, screenH);
    ctx.fillStyle = 'rgba(0, 0, 0, ' + String(effectiveFogDarkness()) + ')';
    ctx.fillRect(0, 0, screenW, screenH);

    // 2. Punch light holes with destination-out
    ctx.globalCompositeOperation = 'destination-out';

    // Local player: directional cone + ambient circle
    this.drawCone(ctx, psx, psy, coneRadius, rotation);
    this.drawAmbientCircle(ctx, psx, psy, getEffectiveAmbientRadius());

    // Other players' cones (multiplayer)
    for (const p of this.playerLights) {
      const sx = p.x - cameraX + halfW + shakeX;
      const sy = p.y - cameraY + halfH + shakeY;
      const pFlicker = Math.sin(now * 0.004 + p.x * 0.1) * FLICKER_AMP * 0.5;
      this.drawCone(ctx, sx, sy, getEffectiveLightRadius() + pFlicker, p.rotation);
      this.drawAmbientCircle(ctx, sx, sy, getEffectiveAmbientRadius());
    }

    // Environmental lights (full circles)
    for (const src of this.lightSources) {
      if (!src.active) continue;
      const srcFlicker = src.flicker > 0
        ? Math.sin(now * 0.005 + src.x * 0.1) * src.radius * src.flicker * 0.08
        : 0;
      const sx = src.x - cameraX + halfW + shakeX;
      const sy = src.y - cameraY + halfH + shakeY;
      const r = src.radius + srcFlicker;
      if (sx + r < 0 || sx - r > screenW || sy + r < 0 || sy - r > screenH) continue;
      this.drawEnvLight(ctx, sx, sy, r);
    }

    // 3. Colored glow for environmental lights
    ctx.globalCompositeOperation = 'source-over';
    for (const src of this.lightSources) {
      if (!src.active || !src.glowColor) continue;
      const sx = src.x - cameraX + halfW + shakeX;
      const sy = src.y - cameraY + halfH + shakeY;
      // Off-screen culling (the hole pass above has the same guard)
      const glowRadius = src.radius * 0.6;
      if (sx + glowRadius < 0 || sx - glowRadius > screenW || sy + glowRadius < 0 || sy - glowRadius > screenH) {
        continue;
      }
      const r = ((src.glowColor >> 16) & 0xff);
      const g = ((src.glowColor >> 8) & 0xff);
      const b = (src.glowColor & 0xff);
      const glowAlpha = 0.10 + Math.sin(now * 0.003 + src.y * 0.1) * 0.03;

      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, src.radius * 0.6);
      const rgb = String(r) + ', ' + String(g) + ', ' + String(b);
      gradient.addColorStop(0, 'rgba(' + rgb + ', ' + String(glowAlpha) + ')');
      gradient.addColorStop(1, 'rgba(' + rgb + ', 0)');

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(sx, sy, src.radius * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Upload the canvas content to GPU.
    // NOTE: texture.update() only refreshes UVs in PixiJS v8 — canvas pixel data
    // requires texture.source.update() to actually re-upload to the GPU.
    this.texture.source.update();
  }

  /**
   * Draw player light using three overlapping full circles whose centres are
   * progressively shifted in the facing direction.
   *
   * Why NOT pie-slices: a wedge path (moveTo → arc → closePath) always has two
   * straight radial edges. Those edges are visually hard regardless of alpha
   * feathering — when facing horizontally the edges form a visible horizontal
   * band in the fog.
   *
   * Shifted-circle approach: all three shapes are full 360° arcs, so there are
   * zero geometric edges. The directional bias comes entirely from WHERE the
   * gradient centre sits, not from clipping.
   *
   *  Circle 1 — wide ambient base, centred on player:
   *    dims in all directions with a soft radial fade.
   *  Circle 2 — mid-range boost, centre shifted 22 % of radius forward:
   *    stronger ahead, falls off naturally to the sides and behind.
   *  Circle 3 — far-field beam, centre shifted 48 % forward:
   *    creates the "flashlight tip" far ahead while leaving the back dark.
   *
   * Effect: bright ahead, medium-lit sides, dim behind, no bar at any rotation.
   */
  private drawCone(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radius: number,
    rotation: number,
  ): void {
    const cx = Math.cos(rotation);
    const cy = Math.sin(rotation);

    // ── Circle 1: wide ambient base (centred on player, full radius) ───────
    const ambGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    ambGrad.addColorStop(0,    'rgba(0,0,0,1)');
    ambGrad.addColorStop(0.22, 'rgba(0,0,0,1)');
    ambGrad.addColorStop(0.48, 'rgba(0,0,0,0.52)');
    ambGrad.addColorStop(0.68, 'rgba(0,0,0,0.18)');
    ambGrad.addColorStop(0.84, 'rgba(0,0,0,0.04)');
    ambGrad.addColorStop(0.95, 'rgba(0,0,0,0.01)');
    ambGrad.addColorStop(1,    'rgba(0,0,0,0)');
    ctx.fillStyle = ambGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();

    // ── Circle 2: near directional boost (centre 22 % forward) ─────────────
    const SHIFT1 = radius * 0.22;
    const bx1 = sx + cx * SHIFT1;
    const by1 = sy + cy * SHIFT1;
    const r1 = radius * 0.82;
    const grad1 = ctx.createRadialGradient(bx1, by1, 0, bx1, by1, r1);
    grad1.addColorStop(0,    'rgba(0,0,0,0.80)');
    grad1.addColorStop(0.30, 'rgba(0,0,0,0.48)');
    grad1.addColorStop(0.58, 'rgba(0,0,0,0.16)');
    grad1.addColorStop(0.80, 'rgba(0,0,0,0.03)');
    grad1.addColorStop(1,    'rgba(0,0,0,0)');
    ctx.fillStyle = grad1;
    ctx.beginPath();
    ctx.arc(bx1, by1, r1, 0, Math.PI * 2);
    ctx.fill();

    // ── Circle 3: far-field beam (centre 48 % forward) ─────────────────────
    const SHIFT2 = radius * 0.48;
    const bx2 = sx + cx * SHIFT2;
    const by2 = sy + cy * SHIFT2;
    const r2 = radius * 0.68;
    const grad2 = ctx.createRadialGradient(bx2, by2, 0, bx2, by2, r2);
    grad2.addColorStop(0,    'rgba(0,0,0,0.65)');
    grad2.addColorStop(0.35, 'rgba(0,0,0,0.30)');
    grad2.addColorStop(0.65, 'rgba(0,0,0,0.06)');
    grad2.addColorStop(0.88, 'rgba(0,0,0,0.01)');
    grad2.addColorStop(1,    'rgba(0,0,0,0)');
    ctx.fillStyle = grad2;
    ctx.beginPath();
    ctx.arc(bx2, by2, r2, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Draw the ambient close-range circle (360°, soft radial fade).
   * Always-visible zone around the player regardless of facing direction.
   * Uses a multi-stop gradient for a natural feathered edge.
   */
  private drawAmbientCircle(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radius: number,
  ): void {
    // Feathered edge: solid core → smooth falloff, near-zero at 94%
    const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    gradient.addColorStop(0,    'rgba(0, 0, 0, 1)');
    gradient.addColorStop(0.45, 'rgba(0, 0, 0, 1)');
    gradient.addColorStop(0.68, 'rgba(0, 0, 0, 0.48)');
    gradient.addColorStop(0.84, 'rgba(0, 0, 0, 0.10)');
    gradient.addColorStop(0.94, 'rgba(0, 0, 0, 0.02)');
    gradient.addColorStop(1,    'rgba(0, 0, 0, 0)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Draw an environmental light source (full circle with fade zone).
   */
  private drawEnvLight(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radius: number,
  ): void {
    // Gradual falloff — near-zero at 92% so the circle boundary is invisible.
    const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    gradient.addColorStop(0,    'rgba(0, 0, 0, 1)');
    gradient.addColorStop(0.15, 'rgba(0, 0, 0, 1)');
    gradient.addColorStop(0.45, 'rgba(0, 0, 0, 0.72)');
    gradient.addColorStop(0.65, 'rgba(0, 0, 0, 0.38)');
    gradient.addColorStop(0.82, 'rgba(0, 0, 0, 0.10)');
    gradient.addColorStop(0.92, 'rgba(0, 0, 0, 0.02)');
    gradient.addColorStop(1,    'rgba(0, 0, 0, 0)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

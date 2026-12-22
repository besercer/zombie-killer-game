/**
 * Radar — Sonar-style circular HUD element replacing the rectangular minimap.
 *
 * A sweep line rotates around the center every SWEEP_PERIOD_MS.
 * Entities (zombies, items) appear as fading dots when the sweep passes over them.
 * Teammates (MP) are always visible. The local player is always at center.
 */

import { TILE_SIZE } from '@shared/constants';
import { ItemStore } from '@shared/game/components/item';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import type { TileMap } from '@shared/map/tile-map';

// ── Constants ──────────────────────────────────────────────────────────────

/** Canvas size (square, clipped to circle). */
const RADAR_SIZE = 140;
const HALF = RADAR_SIZE / 2;

/** World radius covered by the radar (pixels). */
const WORLD_RADIUS = 50 * TILE_SIZE; // ~3200px — full map coverage

/** Sweep period in ms (one full rotation). */
const SWEEP_PERIOD_MS = 3500;

/** Radians swept per millisecond. */
const SWEEP_SPEED = (2 * Math.PI) / SWEEP_PERIOD_MS;

/** Trail arc length behind the sweep line (radians). */
const TRAIL_ARC = Math.PI / 6; // 30 degrees

/** How long a dot stays visible after being swept (ms). */
const DOT_FADE_MS = 2500;

/** Dot radii. */
const DOT_ZOMBIE = 3;
const DOT_BOSS = 6;
const DOT_ITEM = 3;
const DOT_TEAMMATE = 3;
const DOT_PLAYER = 4;

// ── Colors ──────────────────────────────────────────────────────────────────

const BG_COLOR = '#0a1a0f';
const GRID_COLOR = 'rgba(68,255,68,0.10)';
const SWEEP_COLOR = '#44ff44';
const BOSS_COLOR = '#ff4400';
const TEAMMATE_COLOR = '#44ff44';
const PLAYER_COLOR = '#88ff88';
const COMPASS_COLOR = 'rgba(68,255,68,0.55)';
const BORDER_COLOR = '#336633';

// ── Interfaces ───────────────────────────────────────────────────────────────

interface TrackedDot {
  /** Radar-space coordinates (-HALF … HALF). */
  rx: number;
  ry: number;
  /** Timestamp (Date.now()) when this dot was last swept. */
  sweptAt: number;
  kind: 'zombie' | 'boss' | 'item';
}

// ── Radar class ──────────────────────────────────────────────────────────────

export class Radar {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;

  /** Current sweep angle in radians (0 = top/north, clockwise). */
  private sweepAngle = 0;

  /** Entity dots that appeared during the last sweep pass. */
  private readonly dots: Map<number, TrackedDot> = new Map();

  /** Per-frame player world position (set in update()). */
  private playerWorldX = 0;
  private playerWorldY = 0;

  /** Scale: world pixels → radar pixels. */
  private readonly scale: number;

  /** Whether we have a ping audio callback. */
  private pingCooldown = 0;

  constructor(
    private readonly tileMap: TileMap,
    container: HTMLElement,
    private readonly onPing?: () => void,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = RADAR_SIZE;
    this.canvas.height = RADAR_SIZE;
    this.canvas.className = 'hud-radar';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Radar');
    container.appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d');

    this.scale = HALF / WORLD_RADIUS;
  }

  /**
   * Called every frame. dt is delta in ms.
   * playerEntity is the local player entity ID.
   */
  update(dt: number, world: World, playerEntity: number): void {
    const playerT = TransformStore.get(playerEntity);
    if (playerT) {
      this.playerWorldX = playerT.x;
      this.playerWorldY = playerT.y;
    }

    const prevAngle = this.sweepAngle;
    const rawNext = prevAngle + SWEEP_SPEED * dt;
    // Detect wrap by checking if raw angle crossed 2π
    const wrapped = rawNext >= 2 * Math.PI;
    this.sweepAngle = rawNext % (2 * Math.PI);

    // Ping once per full rotation
    this.pingCooldown -= dt;
    if (wrapped && this.pingCooldown <= 0) {
      this.onPing?.();
      this.pingCooldown = SWEEP_PERIOD_MS * 0.9;
    }

    // Sweep-detect entities this frame
    this.sweepEntities(world, playerEntity, prevAngle, this.sweepAngle, wrapped);

    if (this.ctx) {
      this.draw(world, playerEntity);
    }
  }

  /** Reset state (e.g., new map loaded). */
  reset(): void {
    this.sweepAngle = 0;
    this.dots.clear();
    this.playerWorldX = 0;
    this.playerWorldY = 0;
    this.pingCooldown = 0;
  }

  destroy(): void {
    this.canvas.remove();
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * Check whether a world-space angle is within the sweep arc this frame.
   */
  private isSwept(
    worldX: number,
    worldY: number,
    prevAngle: number,
    nextAngle: number,
    wrapped: boolean,
  ): boolean {
    const dx = worldX - this.playerWorldX;
    const dy = worldY - this.playerWorldY;
    // Convert to angle from north (0 = up, CW positive)
    let a = Math.atan2(dx, -dy); // note: atan2(x,-y) for CW-from-north
    if (a < 0) a += 2 * Math.PI;

    if (wrapped) {
      return a >= prevAngle || a < nextAngle;
    }
    return a >= prevAngle && a < nextAngle;
  }

  /** Convert world coords to radar-canvas coords (relative to center). */
  private toRadar(worldX: number, worldY: number): { rx: number; ry: number } {
    const dx = (worldX - this.playerWorldX) * this.scale;
    const dy = (worldY - this.playerWorldY) * this.scale;
    return { rx: dx, ry: dy };
  }

  /** Record dots that the sweep just passed over. */
  private sweepEntities(
    world: World,
    playerEntity: number,
    prevAngle: number,
    nextAngle: number,
    wrapped: boolean,
  ): void {
    const now = Date.now();

    for (const [entity] of world.query(ZombieTagStore)) {
      const t = TransformStore.get(entity);
      if (!t) continue;
      if (!this.isSwept(t.x, t.y, prevAngle, nextAngle, wrapped)) continue;
      const zombie = ZombieTagStore.get(entity);
      const { rx, ry } = this.toRadar(t.x, t.y);
      this.dots.set(entity, {
        rx, ry,
        sweptAt: now,
        kind: zombie?.isBoss ? 'boss' : 'zombie',
      });
    }

    for (const [entity] of world.query(ItemStore)) {
      if (entity === playerEntity) continue;
      const t = TransformStore.get(entity);
      if (!t) continue;
      if (!this.isSwept(t.x, t.y, prevAngle, nextAngle, wrapped)) continue;
      const { rx, ry } = this.toRadar(t.x, t.y);
      this.dots.set(entity, { rx, ry, sweptAt: now, kind: 'item' });
    }

    // Purge dots older than DOT_FADE_MS
    for (const [id, dot] of this.dots) {
      if (now - dot.sweptAt > DOT_FADE_MS) {
        this.dots.delete(id);
      }
    }
  }

  private draw(world: World, playerEntity: number): void {
    const ctx = this.ctx!; // eslint-disable-line @typescript-eslint/no-non-null-assertion
    const now = Date.now();

    // ── Clip to circle ──────────────────────────────────────────────────────
    ctx.clearRect(0, 0, RADAR_SIZE, RADAR_SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF - 1, 0, 2 * Math.PI);
    ctx.clip();

    // ── Background ─────────────────────────────────────────────────────────
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, RADAR_SIZE, RADAR_SIZE);

    // ── Concentric grid circles ─────────────────────────────────────────────
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 1;
    for (const r of [HALF * 0.33, HALF * 0.66, HALF]) {
      ctx.beginPath();
      ctx.arc(HALF, HALF, r, 0, 2 * Math.PI);
      ctx.stroke();
    }
    // Cross-hair lines
    ctx.beginPath();
    ctx.moveTo(0, HALF);
    ctx.lineTo(RADAR_SIZE, HALF);
    ctx.moveTo(HALF, 0);
    ctx.lineTo(HALF, RADAR_SIZE);
    ctx.stroke();

    // ── Sweep trail ─────────────────────────────────────────────────────────
    const trailStart = this.sweepAngle - TRAIL_ARC;
    // Canvas2D has no conical gradient — simulate with arc sectors below

    // Draw trail as filled arc sector with fade
    ctx.save();
    ctx.translate(HALF, HALF);
    // Gradient sector: from sweepAngle-TRAIL_ARC (0 alpha) to sweepAngle (full alpha)
    // We draw N thin sectors to simulate fade
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const frac = i / steps;
      const alpha = frac * 0.35;
      const a0 = trailStart + frac * TRAIL_ARC - Math.PI / 2;
      const a1 = trailStart + ((i + 1) / steps) * TRAIL_ARC - Math.PI / 2;
      ctx.fillStyle = `rgba(68,255,68,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, HALF - 1, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    // Sweep line
    const lineAngle = this.sweepAngle - Math.PI / 2;
    ctx.strokeStyle = SWEEP_COLOR;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = SWEEP_COLOR;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(lineAngle) * (HALF - 1), Math.sin(lineAngle) * (HALF - 1));
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    // ── Entity dots ─────────────────────────────────────────────────────────
    ctx.save();
    ctx.translate(HALF, HALF);

    // Fading zombie/item dots
    for (const dot of this.dots.values()) {
      const age = now - dot.sweptAt;
      const alpha = Math.max(0, 1 - age / DOT_FADE_MS);
      if (alpha <= 0) continue;

      // Clamp to radar circle
      const dist = Math.sqrt(dot.rx * dot.rx + dot.ry * dot.ry);
      let drawX = dot.rx;
      let drawY = dot.ry;
      if (dist > HALF - DOT_BOSS - 1) {
        const scale = (HALF - DOT_BOSS - 1) / dist;
        drawX *= scale;
        drawY *= scale;
      }

      if (dot.kind === 'boss') {
        const pulse = 0.6 + 0.4 * Math.sin(Date.now() * 0.006);
        ctx.fillStyle = `rgba(255,68,0,${(alpha * pulse).toFixed(3)})`;
        ctx.shadowColor = BOSS_COLOR;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(drawX, drawY, DOT_BOSS, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (dot.kind === 'zombie') {
        ctx.fillStyle = `rgba(204,34,34,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, DOT_ZOMBIE, 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255,204,68,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, DOT_ITEM, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    // Teammate dots (always visible in MP)
    for (const [entity] of world.query(PlayerTagStore)) {
      if (entity === playerEntity) continue;
      const t = TransformStore.get(entity);
      if (!t) continue;
      const { rx, ry } = this.toRadar(t.x, t.y);
      const dist = Math.sqrt(rx * rx + ry * ry);
      let drawX = rx;
      let drawY = ry;
      if (dist > HALF - DOT_TEAMMATE - 1) {
        const sc = (HALF - DOT_TEAMMATE - 1) / dist;
        drawX *= sc;
        drawY *= sc;
      }
      ctx.fillStyle = TEAMMATE_COLOR;
      ctx.shadowColor = TEAMMATE_COLOR;
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.arc(drawX, drawY, DOT_TEAMMATE, 0, 2 * Math.PI);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Player dot (always at center)
    ctx.fillStyle = PLAYER_COLOR;
    ctx.shadowColor = PLAYER_COLOR;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(0, 0, DOT_PLAYER, 0, 2 * Math.PI);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();

    // ── Compass markers ─────────────────────────────────────────────────────
    ctx.fillStyle = COMPASS_COLOR;
    ctx.font = '7px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', HALF, 6);
    ctx.fillText('S', HALF, RADAR_SIZE - 6);
    ctx.fillText('W', 6, HALF);
    ctx.fillText('E', RADAR_SIZE - 6, HALF);

    ctx.restore(); // un-clip

    // ── Circular border ─────────────────────────────────────────────────────
    ctx.strokeStyle = BORDER_COLOR;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = SWEEP_COLOR;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF - 1, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
}

import { gameConfig } from '@shared/config';

import type { ParticleSystem } from '../particles/particle-system';

const DUST_INTERVAL_MS = 150; // emit dust every 150ms while running
const SPEED_THRESHOLD = gameConfig.player.speed * 0.5; // 50% max speed
const RECOIL_DURATION_MS = 100; // visual recoil duration
const RECOIL_DISTANCE = 2; // pixels

/**
 * Visual movement effects for the local player:
 * - Running dust particles behind the player
 * - Brake dust clouds when stopping abruptly
 * - Recoil nudge offset when firing (visual only)
 */
export class PlayerMovementVFX {
  private prevX = 0;
  private prevY = 0;
  private prevVx = 0;
  private prevVy = 0;
  private dustTimer = 0;
  private wasMoving = false;
  private enabled = true;

  // Recoil nudge state
  private recoilTimer = 0;
  private recoilAngle = 0;

  constructor(private readonly particles: ParticleSystem) {}

  /**
   * Update movement VFX. Call once per frame.
   * @param x Player world x.
   * @param y Player world y.
   * @param dt Frame delta in ms.
   */
  update(x: number, y: number, dt: number): void {
    if (!this.enabled) return;

    const vx = x - this.prevX;
    const vy = y - this.prevY;
    // Approximate velocity in px/s (dt is in ms)
    const speed = Math.sqrt(vx * vx + vy * vy) / (dt / 1000);
    const isMoving = speed > SPEED_THRESHOLD;

    // Running dust
    if (isMoving) {
      this.dustTimer += dt;
      if (this.dustTimer >= DUST_INTERVAL_MS) {
        this.dustTimer -= DUST_INTERVAL_MS;
        // Emit behind the player (opposite to movement direction)
        const angle = Math.atan2(vy, vx);
        const behindX = x - Math.cos(angle) * 8;
        const behindY = y - Math.sin(angle) * 8;
        this.particles.emit('player_dust', behindX, behindY);
      }
    } else {
      this.dustTimer = 0;
    }

    // Brake dust: was moving fast, now stopped
    if (this.wasMoving && !isMoving) {
      const prevSpeed = Math.sqrt(this.prevVx * this.prevVx + this.prevVy * this.prevVy);
      if (prevSpeed > 0) {
        this.particles.emit('brake_dust', x, y);
      }
    }

    this.wasMoving = isMoving;
    this.prevX = x;
    this.prevY = y;
    this.prevVx = vx;
    this.prevVy = vy;

    // Decay recoil
    if (this.recoilTimer > 0) {
      this.recoilTimer = Math.max(0, this.recoilTimer - dt);
    }
  }

  /** Trigger visual recoil nudge (call on shot:fired). */
  triggerRecoil(angle: number): void {
    if (!this.enabled) return;
    this.recoilAngle = angle;
    this.recoilTimer = RECOIL_DURATION_MS;
  }

  /**
   * Get the current recoil visual offset (px).
   * Apply this to the player sprite position for visual-only nudge.
   */
  getRecoilOffset(): { x: number; y: number } {
    if (this.recoilTimer <= 0) return { x: 0, y: 0 };
    const t = this.recoilTimer / RECOIL_DURATION_MS;
    const dist = RECOIL_DISTANCE * t;
    // Nudge opposite to firing direction
    return {
      x: -Math.cos(this.recoilAngle) * dist,
      y: -Math.sin(this.recoilAngle) * dist,
    };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

/**
 * Hitmarker flash on the crosshair when hitting an enemy.
 *
 * Pure timer — the renderer/HUD checks `isActive` each frame
 * and applies a visual flash (CSS class or alpha pulse).
 */
export class Hitmarker {
  private timer = 0;
  private readonly duration: number;
  private enabled = true;

  constructor(durationMs = 100) {
    this.duration = durationMs;
  }

  /** Trigger a hitmarker flash. */
  trigger(): void {
    if (!this.enabled) return;
    this.timer = this.duration;
  }

  /** Update the timer. Call once per tick with dt in ms. */
  update(dt: number): void {
    if (this.timer > 0) {
      this.timer = Math.max(0, this.timer - dt);
    }
  }

  /** Whether the hitmarker is currently flashing. */
  get isActive(): boolean {
    return this.timer > 0;
  }

  /** Get opacity (1 = full flash, 0 = hidden) for smooth fade. */
  get opacity(): number {
    if (this.timer <= 0) return 0;
    return this.timer / this.duration;
  }

  /** Enable or disable hitmarker. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.timer = 0;
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

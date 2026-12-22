/**
 * Hit-stop effect: brief freeze frames on impactful hits.
 *
 * When triggered, the game loop pauses world updates for a short duration
 * (typically 33-66ms = 2-4 frames at 60Hz). This makes hits feel impactful.
 *
 * Client-side only — does not affect server simulation.
 */
export class HitStop {
  private remaining = 0;
  private enabled = true;

  /** Trigger a hit-stop freeze. Longer duration overrides shorter. */
  trigger(durationMs: number): void {
    if (!this.enabled) return;
    if (durationMs > this.remaining) {
      this.remaining = durationMs;
    }
  }

  /**
   * Consume dt and return the effective dt for this frame.
   * While hit-stop is active, returns 0 (game paused).
   * After hit-stop expires, returns remaining dt.
   */
  consume(dt: number): number {
    if (this.remaining <= 0) return dt;

    this.remaining -= dt;
    if (this.remaining <= 0) {
      // Hit-stop just ended — return leftover dt
      return -this.remaining;
    }
    return 0;
  }

  get isActive(): boolean {
    return this.remaining > 0;
  }

  reset(): void {
    this.remaining = 0;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.remaining = 0;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

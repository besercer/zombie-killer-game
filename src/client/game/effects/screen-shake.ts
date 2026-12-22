/**
 * Screen shake effect with configurable intensity and decay.
 *
 * Produces a camera offset that decays over time.
 * The renderer applies this offset to the world container.
 */
export class ScreenShake {
  private intensity = 0;
  private duration = 0;
  private elapsed = 0;
  private enabled = true;

  /** Trigger a shake with given intensity (pixels) and duration (ms). */
  trigger(intensity: number, durationMs: number): void {
    if (!this.enabled) return;
    // Only override if new shake is stronger
    if (intensity > this.intensity) {
      this.intensity = intensity;
      this.duration = durationMs;
      this.elapsed = 0;
    }
  }

  /** Update the shake timer. Call once per tick with dt in ms. */
  update(dt: number): void {
    if (this.duration <= 0) return;

    this.elapsed += dt;
    if (this.elapsed >= this.duration) {
      this.intensity = 0;
      this.duration = 0;
      this.elapsed = 0;
    }
  }

  /** Get current camera offset (x, y) for this frame. */
  getOffset(): { x: number; y: number } {
    if (this.duration <= 0 || this.intensity <= 0) {
      return { x: 0, y: 0 };
    }

    // Decay factor: linear from 1 → 0 over duration
    const progress = this.elapsed / this.duration;
    const decay = 1 - progress;
    const magnitude = this.intensity * decay;

    // Random direction each frame for jitter effect
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.cos(angle) * magnitude,
      y: Math.sin(angle) * magnitude,
    };
  }

  /** Whether a shake is currently active. */
  get isActive(): boolean {
    return this.duration > 0 && this.elapsed < this.duration;
  }

  /** Reset shake state (for game restart). */
  reset(): void {
    this.intensity = 0;
    this.duration = 0;
    this.elapsed = 0;
  }

  /** Enable or disable screen shake (for prefers-reduced-motion). */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.intensity = 0;
      this.duration = 0;
      this.elapsed = 0;
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

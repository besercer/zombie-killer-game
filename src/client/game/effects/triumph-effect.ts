/**
 * Last-zombie triumph moment: brief slow-motion + zoom when the final
 * zombie of a wave dies.  Client-side only — does not affect server simulation.
 *
 * The effect scales dt (slow-motion) and provides a zoom factor that the
 * renderer applies to the world container.
 */
export class TriumphEffect {
  /** Remaining slow-motion time in ms (real-time). */
  private slowRemaining = 0;
  /** Duration of the slow-motion in ms (real-time). */
  private slowDuration = 0;
  /** Remaining zoom time in ms (real-time). */
  private zoomRemaining = 0;
  /** Duration of the zoom in ms (real-time). */
  private zoomDuration = 0;
  /** Target zoom scale (e.g. 1.05). */
  private zoomTarget = 1;
  /** Time-scale factor during slow-motion (e.g. 0.3). */
  private slowFactor = 0.3;

  private enabled = true;

  /**
   * Trigger the triumph effect.
   * @param slowMs  Duration of slow-motion in real-time ms (default 200).
   * @param zoomMs  Duration of zoom in real-time ms (default 400).
   * @param zoom    Zoom scale (default 1.05).
   * @param factor  Time-scale factor during slow-mo (default 0.3).
   */
  trigger(slowMs = 200, zoomMs = 400, zoom = 1.05, factor = 0.3): void {
    if (!this.enabled) return;
    this.slowRemaining = slowMs;
    this.slowDuration = slowMs;
    this.zoomRemaining = zoomMs;
    this.zoomDuration = zoomMs;
    this.zoomTarget = zoom;
    this.slowFactor = factor;
  }

  /**
   * Scale dt for the current frame.
   * Call this BEFORE accumulating dt in the fixed timestep loop.
   * @param dt Raw frame delta in ms.
   * @returns Scaled dt (slower during triumph).
   */
  scaleTime(dt: number): number {
    if (this.slowRemaining <= 0) return dt;
    this.slowRemaining -= dt; // consume real-time
    return dt * this.slowFactor;
  }

  /** Current zoom factor for the world container (1.0 = no zoom). */
  get zoom(): number {
    if (this.zoomRemaining <= 0) return 1;
    // Ease-out: quick zoom in, slow return
    const t = this.zoomRemaining / this.zoomDuration;
    return 1 + (this.zoomTarget - 1) * t;
  }

  /** Advance zoom timer by raw dt (call once per frame). */
  updateZoom(dt: number): void {
    if (this.zoomRemaining > 0) {
      this.zoomRemaining -= dt;
    }
  }

  get isActive(): boolean {
    return this.slowRemaining > 0 || this.zoomRemaining > 0;
  }

  reset(): void {
    this.slowRemaining = 0;
    this.zoomRemaining = 0;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

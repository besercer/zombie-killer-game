/**
 * Floating damage number that rises and fades out.
 *
 * Pure data — the renderer reads active numbers each frame and draws them.
 */
interface DamageNumber {
  x: number;
  y: number;
  value: number;
  life: number;
  maxLife: number;
}

const FLOAT_SPEED = 40; // pixels per second upward
const DEFAULT_LIFETIME = 600; // ms

/**
 * Manages floating damage numbers above hit targets.
 *
 * Does NOT depend on PixiJS — stores pure data. The renderer reads
 * active numbers each frame and draws them (text or graphics).
 */
export class DamageNumberManager {
  private readonly active: DamageNumber[] = [];
  private enabled = true;

  /** Spawn a damage number at world position. */
  spawn(x: number, y: number, value: number): void {
    if (!this.enabled) return;

    this.active.push({
      x,
      y,
      value,
      life: DEFAULT_LIFETIME,
      maxLife: DEFAULT_LIFETIME,
    });
  }

  /** Update all active damage numbers. Call once per tick with dt in ms. */
  update(dt: number): void {
    const dtSec = dt / 1000;
    let writeIdx = 0;

    for (let i = 0; i < this.active.length; i++) {
      const dn = this.active[i];
      if (!dn) continue;

      dn.life -= dt;
      if (dn.life <= 0) continue;

      // Float upward
      dn.y -= FLOAT_SPEED * dtSec;

      this.active[writeIdx] = dn;
      writeIdx++;
    }

    this.active.length = writeIdx;
  }

  /** Get all active damage numbers for rendering. */
  getActive(): ReadonlyArray<DamageNumber> {
    return this.active;
  }

  /** Number of active damage numbers. */
  get activeCount(): number {
    return this.active.length;
  }

  /** Remove all active damage numbers immediately. */
  clear(): void {
    this.active.length = 0;
  }

  /** Enable or disable damage numbers. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }
}

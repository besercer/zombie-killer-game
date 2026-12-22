/**
 * Interpolation buffer for smoothing remote entity state.
 *
 * Stores timestamped snapshots and interpolates between the two
 * surrounding a given render time. Used for remote players and zombies
 * that are server-authoritative — renders at (currentTime - delay) to
 * always have two snapshots to interpolate between.
 */

/** A single timestamped state entry in the buffer. */
interface BufferEntry<T> {
  /** Server tick number (monotonically increasing). */
  tick: number;
  /** Timestamp in ms when this snapshot was received (performance.now). */
  receivedAt: number;
  /** The state data for this tick. */
  state: T;
}

/** Maximum entries kept in the buffer (older ones are evicted). */
const MAX_BUFFER_SIZE = 10;

/**
 * Generic interpolation buffer that stores timestamped states
 * and produces interpolated values between the two nearest entries.
 *
 * @typeParam T — The state shape stored per tick (e.g. { x, y, rotation }).
 */
export class InterpolationBuffer<T> {
  private readonly entries: BufferEntry<T>[] = [];

  /** Number of entries currently in the buffer. */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Push a new snapshot into the buffer.
   * Entries are kept sorted by tick (ascending).
   * Older entries beyond MAX_BUFFER_SIZE are evicted.
   */
  push(tick: number, state: T, receivedAt?: number): void {
    const timestamp = receivedAt ?? performance.now();

    // Ignore out-of-order or duplicate ticks
    const last = this.entries[this.entries.length - 1];
    if (last && tick <= last.tick) {
      return;
    }

    this.entries.push({ tick, receivedAt: timestamp, state });

    // Evict oldest entries if buffer exceeds max size
    while (this.entries.length > MAX_BUFFER_SIZE) {
      this.entries.shift();
    }
  }

  /**
   * Interpolate state for a given render time.
   *
   * Finds the two entries surrounding renderTime and calls the lerp
   * function with interpolation factor t (0.0 = entry[n-1], 1.0 = entry[n]).
   *
   * @param renderTime — The time to interpolate at (performance.now() - delay).
   * @param lerp — Function that blends two states: lerp(from, to, t).
   * @returns Interpolated state, or null if not enough data.
   */
  interpolate(renderTime: number, lerp: (a: T, b: T, t: number) => T): T | null {
    if (this.entries.length < 2) {
      // With only one entry, return it as-is (no interpolation possible)
      if (this.entries.length === 1) {
        const entry = this.entries[0];
        return entry ? entry.state : null;
      }
      return null;
    }

    // Find the two entries that straddle renderTime
    let from: BufferEntry<T> | undefined;
    let to: BufferEntry<T> | undefined;

    for (let i = 0; i < this.entries.length - 1; i++) {
      const current = this.entries[i];
      const next = this.entries[i + 1];
      if (current && next && current.receivedAt <= renderTime && next.receivedAt >= renderTime) {
        from = current;
        to = next;
        break;
      }
    }

    // If renderTime is beyond all entries, extrapolate from the last two
    if (!from || !to) {
      const last = this.entries[this.entries.length - 1];
      const secondLast = this.entries[this.entries.length - 2];

      if (last && secondLast) {
        if (renderTime >= last.receivedAt) {
          // Beyond newest: clamp to latest state (no extrapolation to avoid jitter)
          return last.state;
        }
        // Before oldest: return oldest
        const oldest = this.entries[0];
        return oldest ? oldest.state : null;
      }
      return null;
    }

    // Calculate interpolation factor
    const range = to.receivedAt - from.receivedAt;
    if (range <= 0) {
      return to.state;
    }

    const t = Math.max(0, Math.min(1, (renderTime - from.receivedAt) / range));
    return lerp(from.state, to.state, t);
  }

  /** Get the latest state in the buffer (if any). */
  getLatest(): T | null {
    const last = this.entries[this.entries.length - 1];
    return last ? last.state : null;
  }

  /** Get the latest tick number, or -1 if empty. */
  getLatestTick(): number {
    const last = this.entries[this.entries.length - 1];
    return last ? last.tick : -1;
  }

  /** Clear all entries. */
  clear(): void {
    this.entries.length = 0;
  }
}

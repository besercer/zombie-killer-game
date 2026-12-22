/**
 * Generic object pool for GC-free entity recycling.
 *
 * Pre-allocates objects via a factory function and recycles them
 * to avoid garbage collection during the game loop.
 *
 * @see ADR-0009
 */
export class ObjectPool<T> {
  private readonly pool: T[] = [];
  private readonly factory: () => T;
  private readonly reset: (obj: T) => void;
  private readonly maxSize: number;
  private activeCount = 0;

  constructor(options: {
    factory: () => T;
    reset: (obj: T) => void;
    initialSize: number;
    maxSize: number;
  }) {
    this.factory = options.factory;
    this.reset = options.reset;
    this.maxSize = options.maxSize;

    // Pre-warm the pool
    for (let i = 0; i < options.initialSize; i++) {
      this.pool.push(this.factory());
    }
  }

  /** Acquire an object from the pool. Returns undefined if max capacity reached. */
  acquire(): T | undefined {
    if (this.pool.length > 0) {
      this.activeCount++;
      return this.pool.pop();
    }

    // Dynamic expansion up to max
    if (this.activeCount < this.maxSize) {
      this.activeCount++;
      return this.factory();
    }

    // Pool exhausted
    return undefined;
  }

  /** Return an object to the pool for reuse. */
  release(obj: T): void {
    this.reset(obj);
    this.pool.push(obj);
    this.activeCount--;
  }

  /** Number of currently active (checked-out) objects. */
  get active(): number {
    return this.activeCount;
  }

  /** Number of available objects in the pool. */
  get available(): number {
    return this.pool.length;
  }

  /** Total capacity (active + available). */
  get capacity(): number {
    return this.activeCount + this.pool.length;
  }
}

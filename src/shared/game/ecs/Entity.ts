/**
 * Generational Index Entity ID system.
 *
 * Packs index (20 bits) + generation (12 bits) into a single number.
 * - Max 1,048,575 entities (2^20 - 1)
 * - Max 4,095 generations per slot (2^12 - 1) before wrap
 * - Prevents dangling references after entity destruction
 */

export type EntityId = number;

const INDEX_BITS = 20;
const INDEX_MASK = (1 << INDEX_BITS) - 1; // 0xFFFFF
const GENERATION_SHIFT = INDEX_BITS;

/** How many distinct entity indices the packed id can express. */
export const INDEX_COUNT = INDEX_MASK + 1;

export function packEntityId(index: number, generation: number): EntityId {
  return (generation << GENERATION_SHIFT) | (index & INDEX_MASK);
}

export function unpackIndex(id: EntityId): number {
  return id & INDEX_MASK;
}

export function unpackGeneration(id: EntityId): number {
  return id >>> GENERATION_SHIFT;
}

/**
 * Manages entity lifecycle with generational indices.
 * Recycles destroyed entity slots with incremented generation.
 *
 * `indexBase` shifts the ids this manager produces into its own region of the index
 * space. Component stores are module singletons, so two managers that both count from
 * zero — one per concurrent game — hand out identical ids and silently share component
 * rows (#623). The bookkeeping arrays stay indexed *locally* (`absolute - indexBase`),
 * so a game with a high base does not allocate a sparse array full of holes; only the
 * packed id is absolute.
 */
export class EntityManager {
  private generations: number[] = [];
  private alive: boolean[] = [];
  private freeIndices: number[] = [];
  private pendingDestroy: EntityId[] = [];
  private entityCount = 0;

  constructor(
    private readonly indexBase = 0,
    private readonly indexCapacity = INDEX_COUNT,
  ) {}

  create(): EntityId {
    let local: number;

    const recycled = this.freeIndices.pop();
    if (recycled !== undefined) {
      local = recycled;
    } else {
      local = this.generations.length;
      if (local >= this.indexCapacity) {
        // Wrapping into the neighbouring slice would reintroduce the very collision
        // the base exists to prevent, so this is a hard edge.
        throw new Error(
          `entity slice at base ${String(this.indexBase)} is full ` +
            `(${String(this.indexCapacity)} indices)`,
        );
      }
      this.generations.push(0);
      this.alive.push(false);
    }

    this.alive[local] = true;
    this.entityCount++;
    const generation = this.generations[local] ?? 0;
    return packEntityId(this.indexBase + local, generation);
  }

  /** Mark entity for deferred destruction. Actual removal happens in flushDestroyed(). */
  destroy(id: EntityId): void {
    if (this.isAlive(id)) {
      this.pendingDestroy.push(id);
    }
  }

  /** Mark every living entity for destruction. */
  destroyAll(): void {
    this.pendingDestroy.length = 0;
    this.alive.forEach((alive, local) => {
      if (alive) {
        this.pendingDestroy.push(packEntityId(this.indexBase + local, this.generations[local] ?? 0));
      }
    });
  }

  isAlive(id: EntityId): boolean {
    const local = unpackIndex(id) - this.indexBase;
    const generation = unpackGeneration(id);
    return (
      local >= 0 &&
      local < this.generations.length &&
      this.alive[local] === true &&
      this.generations[local] === generation
    );
  }

  /**
   * Flush all pending destroys. Call at end of tick.
   * Returns array of destroyed EntityIds for component cleanup.
   */
  flushDestroyed(): EntityId[] {
    const destroyed = this.pendingDestroy.slice();

    for (const id of destroyed) {
      const local = unpackIndex(id) - this.indexBase;
      if (this.alive[local] && this.generations[local] === unpackGeneration(id)) {
        this.alive[local] = false;
        this.generations[local] = ((this.generations[local] ?? 0) + 1) & 0xfff; // 12-bit wrap
        this.freeIndices.push(local);
        this.entityCount--;
      }
    }

    this.pendingDestroy.length = 0;
    return destroyed;
  }

  get count(): number {
    return this.entityCount;
  }

  /** Check if there are pending destroys */
  get hasPendingDestroy(): boolean {
    return this.pendingDestroy.length > 0;
  }
}

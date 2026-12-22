import { INDEX_COUNT } from './Entity';

/**
 * Disjoint slices of the entity index space, one per concurrent game.
 *
 * Component stores are module-level singletons keyed by packed entity id, while every
 * game builds its own `World` — and therefore its own `EntityManager`, which counts
 * indices from zero. Two rooms running at the same time hand out the *same* ids and
 * silently share component rows: room B's player overwrites room A's, and a map
 * rotation in one room deletes entities in the other. It has not been observed in
 * production only because rotation is rare and both rooms allocate in the same order,
 * which is luck rather than a property (#623).
 *
 * A slice per game makes the ids disjoint without moving the stores. The cheap half of
 * the fix — the stores stay shared, so a store that is never cleaned up still leaks
 * across games; what cannot happen any more is two *live* entities answering to one id.
 *
 * Sizing: 20 index bits give 1 048 576 indices. A room's peak population is a few
 * thousand (500 pooled zombies, 500 pooled projectiles, items, doors, barricades,
 * lights, furniture, portals, containers, four players), so 8192 leaves roughly a
 * fourfold margin and yields 128 concurrent games — 512 players at four per room,
 * far past what a self-hosted server is expected to carry.
 */
export const ENTITY_SLICE_SIZE = 8192;

/** How many slices fit in the index space. */
export const ENTITY_SLICE_COUNT = Math.floor(INDEX_COUNT / ENTITY_SLICE_SIZE);

const free: number[] = [];
let nextSlice = 0;

/**
 * Reserve a slice and return its base index.
 *
 * Throws rather than wrapping: handing out a base that is already in use would
 * reintroduce exactly the silent collision this module exists to prevent.
 */
export function allocateEntitySlice(): number {
  const recycled = free.pop();
  if (recycled !== undefined) return recycled;
  if (nextSlice >= ENTITY_SLICE_COUNT) {
    throw new Error(
      `entity index space exhausted: ${String(ENTITY_SLICE_COUNT)} concurrent games is the ` +
        `limit at ${String(ENTITY_SLICE_SIZE)} indices each. Games that were not destroyed ` +
        `keep their slice — check that every ServerGameInstance is destroyed.`,
    );
  }
  const base = nextSlice * ENTITY_SLICE_SIZE;
  nextSlice++;
  return base;
}

/** Return a slice to the pool. Call when a game is destroyed. */
export function releaseEntitySlice(base: number): void {
  if (!free.includes(base)) free.push(base);
}

/** Forget every slice. For tests that need a predictable base. */
export function resetEntitySlices(): void {
  free.length = 0;
  nextSlice = 0;
}

import { Mulberry32 } from '@shared/map/mulberry32';

/**
 * Gameplay RNG.
 *
 * Map generation has always been seeded, but everything that happens *during* a
 * run — which zombie type spawns, which modifier is drawn, weapon spread, loot
 * rolls, boss ability placement — used bare `Math.random()`. Two runs of the
 * same seed therefore played out differently, which makes the balance
 * simulation's before/after comparison meaningless and quietly contradicts the
 * "deterministic replay via seed" the game advertises.
 *
 * Routing those draws through here fixes both. Seed it at game start with the
 * map seed and a run becomes reproducible; leave it unseeded and it falls back
 * to an arbitrary start, which is the old behaviour.
 *
 * Not for anything that must *not* repeat across games — a fresh seed code for
 * a new match still comes from `Math.random()`.
 */
let rng = new Mulberry32(Math.floor(Math.random() * 0xffffffff));

/** Reseed the gameplay RNG. Call once per game start. */
export function seedGameRng(seed: number): void {
  rng = new Mulberry32(seed);
}

/** Float in [0, 1) — the `Math.random()` replacement. */
export function gameRandom(): number {
  return rng.next();
}

/** Integer in [0, maxExclusive). Returns 0 when the range is empty. */
export function gameRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  return Math.floor(rng.next() * maxExclusive);
}

/** Uniform pick, or undefined for an empty array. */
export function gamePick<T>(items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[gameRandomInt(items.length)];
}

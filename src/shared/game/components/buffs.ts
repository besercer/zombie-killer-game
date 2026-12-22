import { ComponentStore } from '../ecs/Component';

/**
 * Timed stat multipliers (speed boost pickups, damage boosts, …).
 *
 * These are deliberately multipliers with their own countdown rather than direct
 * writes to the base stat. The speed pickup used to do
 * `playerTag.speed = base * 1.5` plus a raw `setTimeout` to restore it, which
 * broke in three ways: picking up a second boost captured the already-boosted
 * value as "base" (so the buff never fully wore off), the timer kept running
 * across a restart and reset the speed of a brand-new player entity, and the
 * multiplier was invisible to the client-prediction path.
 *
 * Consumers read `base * multiplier` at use time — nothing ever mutates the base.
 */
export interface Buffs {
  /** Movement speed multiplier. 1 = unbuffed. */
  speedMultiplier: number;
  /** Remaining speed-buff time in ms. 0 = inactive. */
  speedTimerMs: number;
  /** Outgoing damage multiplier. 1 = unbuffed. */
  damageMultiplier: number;
  /** Remaining damage-buff time in ms. 0 = inactive. */
  damageTimerMs: number;
}

export const BuffsStore = new ComponentStore<Buffs>();

/** A fresh, fully-inactive buff state. */
export function createBuffs(): Buffs {
  return { speedMultiplier: 1, speedTimerMs: 0, damageMultiplier: 1, damageTimerMs: 0 };
}

/**
 * Read the active speed multiplier for an entity (1 when it has no buffs).
 * Safe to call for entities without a Buffs component.
 */
export function getSpeedMultiplier(entity: number): number {
  const buffs = BuffsStore.get(entity);
  return buffs && buffs.speedTimerMs > 0 ? buffs.speedMultiplier : 1;
}

/** Read the active damage multiplier for an entity (1 when it has no buffs). */
export function getDamageMultiplier(entity: number): number {
  const buffs = BuffsStore.get(entity);
  return buffs && buffs.damageTimerMs > 0 ? buffs.damageMultiplier : 1;
}

/**
 * Start or refresh the speed buff. Picking up a second boost refreshes the
 * duration instead of stacking the multiplier.
 */
export function applySpeedBuff(buffs: Buffs, multiplier: number, durationMs: number): void {
  buffs.speedMultiplier = multiplier;
  buffs.speedTimerMs = Math.max(buffs.speedTimerMs, durationMs);
}

/** Start or refresh the damage buff (same refresh semantics as speed). */
export function applyDamageBuff(buffs: Buffs, multiplier: number, durationMs: number): void {
  buffs.damageMultiplier = multiplier;
  buffs.damageTimerMs = Math.max(buffs.damageTimerMs, durationMs);
}

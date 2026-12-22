import { getDamageMultiplier } from './components/buffs';

/**
 * The one place outgoing player damage is composed from the base weapon value
 * and any active buffs (e.g. the damage_boost pickup).
 *
 * Read-time composition, mirroring `composePlayerSpeed`: client-side prediction
 * and the authoritative server must land on the exact same number from the same
 * inputs (base weapon damage + the buff's live countdown) or a hit registers
 * differently on each side and the two diverge.
 */
export function composeOutgoingDamage(entity: number, baseDamage: number): number {
  return Math.round(baseDamage * getDamageMultiplier(entity));
}

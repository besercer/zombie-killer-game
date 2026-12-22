import { getSpeedMultiplier } from './components/buffs';
import { WeaponStore } from './components/weapon';

/**
 * The one place player movement speed is composed.
 *
 * Client prediction and the authoritative server have to agree exactly — a
 * mismatch shows up as rubber-banding, which is miserable to diagnose. They used
 * to hold two copies of this formula with a comment asking future editors to
 * keep them in sync; this is that promise made structural.
 *
 * Everything here is read-time composition. Nothing writes the base stat: the
 * speed pickup used to do exactly that and a second pickup then captured the
 * already-boosted value as its "base".
 */
export function composePlayerSpeed(
  entity: number,
  baseSpeed: number,
  terrainFactor: number,
): number {
  const weapon = WeaponStore.get(entity);
  const weaponFactor = weapon?.moveSpeedMultiplier ?? 1;
  return baseSpeed * terrainFactor * weaponFactor * getSpeedMultiplier(entity);
}

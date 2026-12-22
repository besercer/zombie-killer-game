import type { WeaponConfig } from '@shared/config';

import type { Weapon } from '../components/weapon';

/** Create a Weapon component from config data.
 *  @param ammoMultiplier — scales maxReserveAmmo (from difficulty preset, default 1).
 */
export function createWeaponData(
  weaponType: string,
  config: WeaponConfig,
  ammoMultiplier = 1,
): Weapon {
  const scaledMaxReserve = Math.round(config.maxReserveAmmo * ammoMultiplier);
  return {
    weaponType,
    ammoInMag: config.magazineSize,
    magazineSize: config.magazineSize,
    reserveAmmo: scaledMaxReserve - config.magazineSize,
    maxReserveAmmo: scaledMaxReserve,
    fireCooldownMs: 1000 / config.fireRate,
    fireCooldownTimer: 0,
    reloadTimeMs: config.reloadTime * 1000,
    reloadTimer: 0,
    automatic: config.automatic,
    projectileSpeed: config.projectileSpeed,
    damage: config.damage,
    range: config.range,
    spread: config.spread,
    pellets: config.pellets ?? 1,
    isMelee: config.isMelee ?? false,
    meleeRange: config.meleeRange ?? 0,
    meleeArc: config.meleeArc ?? 0,
    moveSpeedMultiplier: config.moveSpeedMultiplier ?? 1,
    isPiercing: config.isPiercing ?? false,
    isExplosive: config.isExplosive ?? false,
    explosionRadius: config.explosionRadius ?? 0,
    explosionDamage: config.explosionDamage ?? 0,
    isDeployable: config.isDeployable ?? false,
    deployableType: config.deployableType ?? '',
  };
}

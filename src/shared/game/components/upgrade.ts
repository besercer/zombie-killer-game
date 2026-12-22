import { ComponentStore } from '../ecs/Component';

/** Tracks weapon upgrade levels per weapon type per upgrade stat. */
interface WeaponUpgrades {
  /** Upgrade levels: { weaponType: { damage: 0-3, fireRate: 0-3, magazineSize: 0-3 } } */
  levels: Record<string, Record<string, number>>;
}

export const UpgradeStore = new ComponentStore<WeaponUpgrades>();

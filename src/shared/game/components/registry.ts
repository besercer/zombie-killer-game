import type { ComponentStore } from '../ecs/Component';

import { BarricadeStore } from './barricade';
import { BossStateStore } from './boss-state';
import { BuffsStore } from './buffs';
import { CharacterClassStore } from './character-class';
import { CurrencyStore } from './currency';
import { DeployableStore } from './deployable';
import { DoorStore } from './door';
import { ExplosiveBarrelStore } from './explosive-barrel';
import { GrenadeInventoryStore, GrenadeStore } from './grenade';
import { HazardStore } from './hazard';
import { HealthStore } from './health';
import { ItemStore } from './item';
import { LightSourceStore } from './light-source';
import { LootContainerStore } from './loot-container';
import { PlayerInfoStore } from './player-info';
import { PlayerTagStore } from './player-tag';
import { PortalStore } from './portal';
import { ProjectileStore } from './projectile';
import { TransformStore } from './transform';
import { UpgradeStore } from './upgrade';
import { WeaponStore } from './weapon';
import { WeaponInventoryStore } from './weapon-inventory';
import { ZombiePathStore } from './zombie-path';
import { ZombieTagStore } from './zombie-tag';

/**
 * Every component store, in one place.
 *
 * The stores are module-level singletons, so anything that runs more than one
 * game in a process (the balance simulation, integration tests) has to wipe all
 * of them between runs. Entity ids are recycled, so a store that gets missed
 * hands stale components to a fresh entity — which showed up as two identical
 * simulation seeds producing different wave lengths.
 *
 * Hand-maintained lists are what caused that, so `registry.test.ts` fails if a
 * store exists in this folder and is not listed here.
 */
export const ALL_COMPONENT_STORES: ComponentStore<unknown>[] = [
  BarricadeStore,
  BossStateStore,
  BuffsStore,
  CharacterClassStore,
  CurrencyStore,
  DeployableStore,
  DoorStore,
  ExplosiveBarrelStore,
  GrenadeInventoryStore,
  GrenadeStore,
  HazardStore,
  HealthStore,
  ItemStore,
  LightSourceStore,
  LootContainerStore,
  PlayerInfoStore,
  PlayerTagStore,
  PortalStore,
  ProjectileStore,
  TransformStore,
  UpgradeStore,
  WeaponInventoryStore,
  WeaponStore,
  ZombiePathStore,
  ZombieTagStore,
] as ComponentStore<unknown>[];

/** Wipe every component store. Use between games in the same process. */
export function resetAllComponentStores(): void {
  for (const store of ALL_COMPONENT_STORES) store.clear();
}

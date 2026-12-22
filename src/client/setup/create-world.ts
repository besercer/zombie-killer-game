import { BarricadeStore } from '@shared/game/components/barricade';
import { BossStateStore } from '@shared/game/components/boss-state';
import { BuffsStore } from '@shared/game/components/buffs';
import { CurrencyStore } from '@shared/game/components/currency';
import { DoorStore } from '@shared/game/components/door';
import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { ItemStore } from '@shared/game/components/item';
import { LightSourceStore } from '@shared/game/components/light-source';
import { LootContainerStore } from '@shared/game/components/loot-container';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { PortalStore } from '@shared/game/components/portal';
import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { ZombiePathStore } from '@shared/game/components/zombie-path';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import { World } from '@shared/game/ecs/World';

/** Create ECS World and register all component stores. */
export function createWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(BuffsStore);
  world.registerStore(PlayerInfoStore);
  world.registerStore(HealthStore);
  world.registerStore(ProjectileStore);
  world.registerStore(WeaponStore);
  world.registerStore(WeaponInventoryStore);
  world.registerStore(GrenadeStore);
  world.registerStore(GrenadeInventoryStore);
  world.registerStore(ZombiePathStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(CurrencyStore);
  world.registerStore(UpgradeStore);
  world.registerStore(BarricadeStore);
  world.registerStore(DoorStore);
  world.registerStore(ItemStore);
  world.registerStore(BossStateStore);
  world.registerStore(HazardStore);
  // Registered so a map rebuild actually frees the components of the destroyed
  // light entities — without this every rotation leaks one entry per light (#612).
  world.registerStore(LightSourceStore);
  world.registerStore(LootContainerStore);
  world.registerStore(PortalStore);
  return world;
}

import { gameConfig } from '@shared/config';
import { BarricadeStore } from '@shared/game/components/barricade';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { LightSourceStore } from '@shared/game/components/light-source';
import { isLootableFurniture, LootContainerStore } from '@shared/game/components/loot-container';
import { PortalStore } from '@shared/game/components/portal';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import type { HazardSystem } from '@shared/game/systems/hazard-system';
import type { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import type { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import type { SpawnSystem } from '@shared/game/systems/spawn-system';
import type { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';

/**
 * Rebuilding the world under a running game.
 *
 * Used both when restarting (wave 1) and when the descent moves to a new theme
 * at a wave boundary. The map itself is never transmitted or stored — it is
 * derived from (seed code, wave) via `mapDataForWave`, so the server, the host
 * and a late joiner all land on the same geometry.
 */
export interface RebuildMapDeps {
  world: World;
  tileMap: TileMap;
  navGrid: NavGrid;
  spawnSystem: SpawnSystem;
  hazardSystem: HazardSystem;
  brokenLightSparkSystem: BrokenLightSparkSystem;
  lootContainerSystem: LootContainerSystem;
  portalInteractionSystem: PortalInteractionSystem;
  onMapRebuilt?: (() => void) | undefined;
}

/**
 * Create one entity per lootable furniture item the current map declares (#597).
 *
 * Furniture is tile-bound like doors and lights, so the same lifecycle applies:
 * these must not outlive the layout they belong to.
 */
export function createLootContainerEntities(world: World, tileMap: TileMap): void {
  for (const item of tileMap.furniture) {
    if (!isLootableFurniture(item.furnitureType)) continue;
    const entity = world.createEntity();
    world.addComponent(entity, LootContainerStore, {
      tileX: item.x, tileY: item.y,
      furnitureType: item.furnitureType,
      full: true,
    });
  }
}

/**
 * Create one entity per portal pair the current map declares (#596).
 *
 * One entity per **pair**, not per end — the cooldown is shared, so it lives in
 * one place. Tile-bound like doors and containers: these must not outlive the
 * layout they belong to.
 */
export function createPortalEntities(world: World, tileMap: TileMap): void {
  for (const p of tileMap.portals) {
    const entity = world.createEntity();
    world.addComponent(entity, PortalStore, {
      ax: p.ax, ay: p.ay,
      bx: p.bx, by: p.by,
      cooldownMs: 0,
    });
  }
}

/**
 * Create one entity per light source the current map declares.
 *
 * Shared by client boot and every map rebuild — lights are tile-bound, so they
 * belong to a layout and must not outlive it (#612). Kept next to the rebuild
 * teardown on purpose: the two have to stay in step.
 */
export function createLightSourceEntities(world: World, tileMap: TileMap): void {
  for (const ls of tileMap.lightSources) {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: ls.worldX, y: ls.worldY, rotation: 0 });
    world.addComponent(entity, LightSourceStore, {
      tileX: ls.tileX, tileY: ls.tileY,
      worldX: ls.worldX, worldY: ls.worldY,
      radius: ls.radius, active: true,
      interactable: ls.interactable,
      type: ls.type, flicker: ls.flicker,
      glowColor: ls.glowColor,
      broken: ls.broken,
    });
  }
}

/**
 * Regenerate the map for a wave: tiles, NavGrid, and the entities that are
 * bound to specific tiles (barricades, doors, barrels).
 *
 * Does **not** move players — see `relocatePlayersToSpawn`. Restarting already
 * repositions the player itself, while rotation has to do it explicitly.
 */
export function rebuildMapForWave(deps: RebuildMapDeps, seedCode: string, wave: number): void {
  const mapData = mapDataForWave(seedCode, wave);

  // Tile-bound entities describe the *old* layout — none of them survive.
  for (const [entity] of deps.world.query(BarricadeStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(DoorStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(ExplosiveBarrelStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(HazardStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(LightSourceStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(LootContainerStore)) deps.world.destroyEntity(entity);
  for (const [entity] of deps.world.query(PortalStore)) deps.world.destroyEntity(entity);
  deps.world.update(0); // Flush destructions
  // Stale cadence timers would otherwise reference destroyed hazard entities.
  deps.hazardSystem.reset();
  // Same for the spark countdowns — they are keyed by light entity id.
  deps.brokenLightSparkSystem.reset();
  deps.lootContainerSystem.reset();
  // The portal system holds an edge-detection flag, and its cooldowns live on
  // entities that just died — a stale "held" would swallow the first press on
  // the new layout.
  deps.portalInteractionSystem.reset();

  deps.tileMap.rebuild(mapData);

  // Doors are solid while closed, so walkability comes from isSolid, not isWalkable.
  for (let y = 0; y < deps.tileMap.height; y++) {
    for (let x = 0; x < deps.tileMap.width; x++) {
      deps.navGrid.setWalkable(x, y, !deps.tileMap.isSolid(x, y));
    }
  }

  for (const pos of deps.tileMap.barricades) {
    const tile = deps.tileMap.worldToTile(pos.x, pos.y);
    const entity = deps.world.createEntity();
    deps.world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    deps.world.addComponent(entity, BarricadeStore, {
      tileX: tile.x, tileY: tile.y,
      currentHp: gameConfig.barricade.maxHp, maxHp: gameConfig.barricade.maxHp,
      destroyed: false,
    });
  }

  for (const pos of deps.tileMap.doors) {
    const tile = deps.tileMap.worldToTile(pos.x, pos.y);
    const entity = deps.world.createEntity();
    deps.world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    deps.world.addComponent(entity, DoorStore, {
      tileX: tile.x, tileY: tile.y,
      currentHp: gameConfig.door.maxHp, maxHp: gameConfig.door.maxHp,
      isOpen: false,
    });
  }

  for (const pos of deps.tileMap.explosiveBarrels) {
    const tile = deps.tileMap.worldToTile(pos.x, pos.y);
    const entity = deps.world.createEntity();
    deps.world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    deps.world.addComponent(entity, HealthStore, {
      current: gameConfig.explosiveBarrel.maxHp,
      max: gameConfig.explosiveBarrel.maxHp,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    deps.world.addComponent(entity, ExplosiveBarrelStore, {
      tileX: tile.x, tileY: tile.y,
      explosionRadius: gameConfig.explosiveBarrel.explosionRadius,
      explosionDamage: gameConfig.explosiveBarrel.explosionDamage,
    });
  }

  for (const puddle of deps.tileMap.poisonPuddles) {
    const entity = deps.world.createEntity();
    deps.world.addComponent(entity, HazardStore, {
      x: puddle.x, y: puddle.y,
      radius: puddle.radius,
      dps: gameConfig.poisonPuddle.dps,
    });
  }

  createLightSourceEntities(deps.world, deps.tileMap);
  createLootContainerEntities(deps.world, deps.tileMap);
  createPortalEntities(deps.world, deps.tileMap);

  deps.spawnSystem.setSpawnPoints([...deps.tileMap.spawnPoints]);
  deps.onMapRebuilt?.();
}

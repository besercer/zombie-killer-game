import { gameConfig, itemsConfig, waveConfig, weaponsConfig, zombiesConfig } from '@shared/config';
import { BarricadeStore } from '@shared/game/components/barricade';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import { ProjectileManager } from '@shared/game/entities/projectile';
import { ZombieManager } from '@shared/game/entities/zombie';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { BarricadeSystem } from '@shared/game/systems/barricade-system';
import { BossAISystem } from '@shared/game/systems/boss-ai-system';
import { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import { BuffTickSystem } from '@shared/game/systems/buff-tick-system';
import { DeployableSystem } from '@shared/game/systems/deployable-system';
import { DoorDamageSystem } from '@shared/game/systems/door-damage-system';
import { DoorInteractionSystem } from '@shared/game/systems/door-interaction-system';
import { ExplosiveBarrelSystem } from '@shared/game/systems/explosive-barrel-system';
import { HazardSystem } from '@shared/game/systems/hazard-system';
import { HealthSystem } from '@shared/game/systems/health-system';
import { HpRegenSystem } from '@shared/game/systems/hp-regen-system';
import { ItemPickupSystem } from '@shared/game/systems/item-pickup-system';
import { ItemSpawnSystem } from '@shared/game/systems/item-spawn-system';
import { LightInteractionSystem } from '@shared/game/systems/light-interaction-system';
import { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import { PathfindingSystem } from '@shared/game/systems/pathfinding-system';
import { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import { ProjectileHitSystem } from '@shared/game/systems/projectile-hit-system';
import { ProjectileMovementSystem } from '@shared/game/systems/projectile-movement-system';
import { SeparationSystem } from '@shared/game/systems/separation-system';
import { SpawnSystem } from '@shared/game/systems/spawn-system';
import { WallGuardSystem } from '@shared/game/systems/wall-guard-system';
import { WaveSystem } from '@shared/game/systems/wave-system';
import { ZombieAISystem } from '@shared/game/systems/zombie-ai-system';
import { ZombieDeathSystem } from '@shared/game/systems/zombie-death-system';
import type { TileMap } from '@shared/map/tile-map';

import type { Camera } from '../game/camera';
import { CameraFollowSystem } from '../game/systems/camera-follow-system';
import { GrenadeSystem } from '../game/systems/grenade-system';
import { PlayerMovementSystem } from '../game/systems/player-movement-system';
import { ShootingSystem } from '../game/systems/shooting-system';
import { WeaponSwitchSystem } from '../game/systems/weapon-switch-system';
import type { InputManager } from '../input/input-manager';

import { createLightSourceEntities, createLootContainerEntities, createPortalEntities } from './rebuild-map';

export interface SessionStats {
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  gameStartTime: number;
  bossesKilled: number;
}

export interface SystemsBundle {
  eventBus: EventBus;
  waveSystem: WaveSystem;
  movementSystem: PlayerMovementSystem;
  shootingSystem: ShootingSystem;
  grenadeSystem: GrenadeSystem;
  cameraSystem: CameraFollowSystem;
  barricadeSystem: BarricadeSystem;
  projectileHitSystem: ProjectileHitSystem;
  zombieDeathSystem: ZombieDeathSystem;
  healthSystem: HealthSystem;
  zombieManager: ZombieManager;
  projectileManager: ProjectileManager;
  navGrid: NavGrid;
  sessionStats: SessionStats;
  // Exposed for multiplayer system disabling
  weaponSwitchSystem: WeaponSwitchSystem;
  spawnSystem: SpawnSystem;
  bossAISystem: BossAISystem;
  zombieAISystem: ZombieAISystem;
  separationSystem: SeparationSystem;
  wallGuardSystem: WallGuardSystem;
  pathfindingSystem: PathfindingSystem;
  projectileMovementSystem: ProjectileMovementSystem;
  itemSpawnSystem: ItemSpawnSystem;
  itemPickupSystem: ItemPickupSystem;
  doorDamageSystem: DoorDamageSystem;
  doorInteractionSystem: DoorInteractionSystem;
  lightInteractionSystem: LightInteractionSystem;
  brokenLightSparkSystem: BrokenLightSparkSystem;
  hazardSystem: HazardSystem;
  lootContainerSystem: LootContainerSystem;
  /**
   * Exposed only so multiplayer can switch them off: both emit
   * `grenade:exploded`, which the server now relays as a snapshot effect. Left
   * running client-side, a mine or a barrel would bang twice (#610).
   */
  deployableSystem: DeployableSystem;
  explosiveBarrelSystem: ExplosiveBarrelSystem;
  /**
   * Same reason: it emits `portal:used`, which the server relays. Left running
   * client-side the hop would flash twice, and the client would also move the
   * player itself instead of taking the authoritative position (#596).
   */
  portalInteractionSystem: PortalInteractionSystem;
}

/** Create all game systems, wire callbacks, and register with the world. */
export function createSystems(
  world: World,
  tileMap: TileMap,
  input: InputManager,
  camera: Camera,
  viewportWidth: number,
  viewportHeight: number,
): SystemsBundle {
  const { player } = gameConfig;
  const mapWidth = tileMap.pixelWidth;
  const mapHeight = tileMap.pixelHeight;

  const eventBus = new EventBus();

  const movementSystem = new PlayerMovementSystem(
    input, camera, mapWidth, mapHeight, player.size,
    viewportWidth, viewportHeight, tileMap,
  );
  const cameraSystem = new CameraFollowSystem(
    camera, gameConfig.camera.lerpFactor, gameConfig.camera.lookAheadFactor,
    () => input.mousePosition,
    mapWidth, mapHeight, viewportWidth, viewportHeight,
  );
  const projectileManager = new ProjectileManager(world);
  const weaponSwitchSystem = new WeaponSwitchSystem(input, eventBus);
  const shootingSystem = new ShootingSystem(
    input, camera, projectileManager, viewportWidth, viewportHeight, eventBus, weaponsConfig,
  );
  const projectileMovementSystem = new ProjectileMovementSystem(projectileManager);
  const projectileHitSystem = new ProjectileHitSystem(projectileManager, tileMap, eventBus);
  const grenadeSystem = new GrenadeSystem(
    input, camera, gameConfig.grenade, viewportWidth, viewportHeight, eventBus,
  );

  // Navigation grid from tile map (includes DOOR tiles as non-walkable)
  const navGrid = new NavGrid(tileMap.width, tileMap.height);
  tileMap.forEachSolid((tx, ty) => {
    navGrid.setWalkable(tx, ty, false);
  });

  const zombieManager = new ZombieManager(world);
  const bossAISystem = new BossAISystem(tileMap, eventBus, zombieManager, projectileManager, zombiesConfig);
  const zombieAISystem = new ZombieAISystem(tileMap, projectileManager, eventBus);
  const separationSystem = new SeparationSystem(0.5, tileMap);
  const wallGuardSystem = new WallGuardSystem(tileMap);
  const pathfindingSystem = new PathfindingSystem(
    navGrid, gameConfig.pathfinding.budgetPerTick, gameConfig.pathfinding.recalcInterval,
  );
  // Item spawn system is constructed before ZombieDeathSystem so kill drops
  // can delegate to it (shared map cap, TTL, and creation path).
  const itemSpawnSystem = new ItemSpawnSystem(itemsConfig, tileMap, eventBus);
  const zombieDeathSystem = new ZombieDeathSystem(zombieManager, itemSpawnSystem, eventBus);
  const healthSystem = new HealthSystem(eventBus);

  // Barricade system + entities
  const barricadeSystem = new BarricadeSystem(
    input, gameConfig.barricade.repairRate, gameConfig.barricade.interactionRange, eventBus,
  );
  for (const pos of tileMap.barricades) {
    const tile = tileMap.worldToTile(pos.x, pos.y);
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    world.addComponent(entity, BarricadeStore, {
      tileX: tile.x, tileY: tile.y,
      currentHp: gameConfig.barricade.maxHp, maxHp: gameConfig.barricade.maxHp,
      destroyed: false,
    });
  }

  // Door entities from map data
  for (const pos of tileMap.doors) {
    const tile = tileMap.worldToTile(pos.x, pos.y);
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    world.addComponent(entity, DoorStore, {
      tileX: tile.x, tileY: tile.y,
      currentHp: gameConfig.door.maxHp, maxHp: gameConfig.door.maxHp,
      isOpen: false,
    });
  }

  // Explosive barrel entities from map data
  const explosiveBarrelSystem = new ExplosiveBarrelSystem(eventBus);
  for (const pos of tileMap.explosiveBarrels) {
    const tile = tileMap.worldToTile(pos.x, pos.y);
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
    world.addComponent(entity, HealthStore, {
      current: gameConfig.explosiveBarrel.maxHp,
      max: gameConfig.explosiveBarrel.maxHp,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    world.addComponent(entity, ExplosiveBarrelStore, {
      tileX: tile.x, tileY: tile.y,
      explosionRadius: gameConfig.explosiveBarrel.explosionRadius,
      explosionDamage: gameConfig.explosiveBarrel.explosionDamage,
    });
  }

  // Light source entities from map data (same factory the rebuild uses — #612)
  createLightSourceEntities(world, tileMap);

  // Lootable container entities from map furniture (#597)
  createLootContainerEntities(world, tileMap);

  // Portal pair entities from map data (#596)
  createPortalEntities(world, tileMap);

  // Door interaction system (E key opens/closes nearby doors)
  const doorInteractionSystem = new DoorInteractionSystem(
    tileMap, navGrid, () => input.isKeyDown('e'), eventBus,
  );

  // Light interaction system (E key toggles nearby light switches)
  const lightInteractionSystem = new LightInteractionSystem(eventBus, () => input.isKeyDown('e'));

  // Lootable containers (E next to an intact crate/cabinet/rack) — #597
  const lootContainerSystem = new LootContainerSystem(
    tileMap, itemSpawnSystem, () => input.isKeyDown('e'), eventBus,
  );

  // Portals (E on a maintenance shaft crosses to its twin) — #596
  const portalInteractionSystem = new PortalInteractionSystem(
    tileMap, () => input.isKeyDown('e'), eventBus,
  );

  // Broken light spark system (environmental hazard — damages nearby players/zombies)
  const brokenLightSparkSystem = new BrokenLightSparkSystem(eventBus);

  // Poison puddle hazard entities from map data (spore sectors)
  const hazardSystem = new HazardSystem();
  for (const puddle of tileMap.poisonPuddles) {
    const entity = world.createEntity();
    world.addComponent(entity, HazardStore, {
      x: puddle.x, y: puddle.y,
      radius: puddle.radius,
      dps: gameConfig.poisonPuddle.dps,
    });
  }

  // Wave + spawn systems
  const waveSystem = new WaveSystem(waveConfig, eventBus);
  const spawnSystem = new SpawnSystem(
    waveSystem, zombieManager, zombiesConfig, waveConfig,
    gameConfig.map.spawnSafeDistance, [...tileMap.spawnPoints], eventBus, tileMap,
  );

  // Item pickup (itemSpawnSystem constructed earlier, alongside ZombieDeathSystem)
  const itemPickupSystem = new ItemPickupSystem(itemsConfig, eventBus);

  // Session stats tracker (callbacks wired in create-effects.ts)
  const sessionStats: SessionStats = { shotsFired: 0, shotsHit: 0, damageDealt: 0, bossesKilled: 0, gameStartTime: 0 };

  // Register all systems with world
  world.addSystem(new BuffTickSystem());
  world.addSystem(waveSystem);
  world.addSystem(spawnSystem);
  world.addSystem(movementSystem);
  world.addSystem(weaponSwitchSystem);
  world.addSystem(shootingSystem);
  world.addSystem(projectileMovementSystem);
  world.addSystem(projectileHitSystem);
  world.addSystem(grenadeSystem);
  const deployableSystem = new DeployableSystem(eventBus);
  world.addSystem(deployableSystem);
  world.addSystem(pathfindingSystem);
  world.addSystem(bossAISystem);
  world.addSystem(zombieAISystem);
  world.addSystem(separationSystem);
  world.addSystem(wallGuardSystem);
  world.addSystem(cameraSystem);
  world.addSystem(healthSystem);
  const hpRegenSystem = new HpRegenSystem();
  world.addSystem(hpRegenSystem);
  const doorDamageSystem = new DoorDamageSystem(tileMap, navGrid, eventBus);
  world.addSystem(doorDamageSystem);
  world.addSystem(barricadeSystem);
  world.addSystem(doorInteractionSystem);
  world.addSystem(explosiveBarrelSystem);
  world.addSystem(lightInteractionSystem);
  world.addSystem(lootContainerSystem);
  world.addSystem(portalInteractionSystem);
  world.addSystem(brokenLightSparkSystem);
  world.addSystem(hazardSystem);
  world.addSystem(zombieDeathSystem);
  world.addSystem(itemSpawnSystem);
  world.addSystem(itemPickupSystem);

  return {
    eventBus, waveSystem, movementSystem, shootingSystem, grenadeSystem,
    cameraSystem, barricadeSystem, projectileHitSystem, zombieDeathSystem,
    healthSystem, zombieManager, projectileManager,
    navGrid, sessionStats,
    weaponSwitchSystem, spawnSystem, bossAISystem, zombieAISystem, separationSystem,
    wallGuardSystem,
    pathfindingSystem, projectileMovementSystem,
    itemSpawnSystem, itemPickupSystem,
    doorDamageSystem, doorInteractionSystem, lightInteractionSystem, brokenLightSparkSystem,
    hazardSystem, lootContainerSystem,
    deployableSystem, explosiveBarrelSystem,
    portalInteractionSystem,
  };
}

/** Bind viewport resize to all viewport-aware systems. */
export function bindResizeHandler(
  app: { screen: { width: number; height: number } },
  systems: Pick<SystemsBundle, 'movementSystem' | 'shootingSystem' | 'grenadeSystem' | 'cameraSystem'>,
): void {
  window.addEventListener('resize', () => {
    const w = app.screen.width;
    const h = app.screen.height;
    systems.movementSystem.setViewport(w, h);
    systems.shootingSystem.setViewport(w, h);
    systems.grenadeSystem.setViewport(w, h);
    systems.cameraSystem.setViewport(w, h);
  });
}

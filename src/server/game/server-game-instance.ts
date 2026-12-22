import { gameConfig, itemsConfig, waveConfig, weaponsConfig, zombiesConfig } from '@shared/config';
import { DIFFICULTY_PRESETS } from '@shared/config/difficulty';
import type { DifficultyLevel } from '@shared/config/difficulty';
import { TICK_DURATION, TILE_SIZE } from '@shared/constants';
import { BarricadeStore } from '@shared/game/components/barricade';
import { BossStateStore } from '@shared/game/components/boss-state';
import { BuffsStore } from '@shared/game/components/buffs';
import { CharacterClassStore } from '@shared/game/components/character-class';
import { CurrencyStore } from '@shared/game/components/currency';
import { DeployableStore } from '@shared/game/components/deployable';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { ItemStore } from '@shared/game/components/item';
import { LightSourceStore } from '@shared/game/components/light-source';
import { isLootableFurniture, LootContainerStore } from '@shared/game/components/loot-container';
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
import type { EntityId } from '@shared/game/ecs/Entity';
import { World } from '@shared/game/ecs/World';
import {
  allocateEntitySlice,
  ENTITY_SLICE_SIZE,
  releaseEntitySlice,
} from '@shared/game/ecs/entity-slices';
import { ProjectileManager } from '@shared/game/entities/projectile';
import { ZombieManager } from '@shared/game/entities/zombie';
import { EventBus } from '@shared/game/events/event-bus';
import { clearTransientEntities, relocatePlayersToSpawn } from '@shared/game/map-rotation';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { seedGameRng } from '@shared/game/rng';
import {
  buyAmmoForSlot,
  buyAmmoRefill,
  buyGrenades,
  buyHealthPack,
  buyWeapon,
  repairAllBarricades,
  upgradeWeapon,
} from '@shared/game/shop/shop-actions';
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
import { ItemPickupSystem } from '@shared/game/systems/item-pickup-system';
import { ItemSpawnSystem } from '@shared/game/systems/item-spawn-system';
import { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import { PathfindingSystem } from '@shared/game/systems/pathfinding-system';
import { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import { ProjectileHitSystem } from '@shared/game/systems/projectile-hit-system';
import { ProjectileMovementSystem } from '@shared/game/systems/projectile-movement-system';
import { ReviveSystem } from '@shared/game/systems/revive-system';
import { SeparationSystem } from '@shared/game/systems/separation-system';
import { SpawnSystem } from '@shared/game/systems/spawn-system';
import { WallGuardSystem } from '@shared/game/systems/wall-guard-system';
import { WaveState, WaveSystem } from '@shared/game/systems/wave-system';
import { ZombieAISystem } from '@shared/game/systems/zombie-ai-system';
import { ZombieDeathSystem } from '@shared/game/systems/zombie-death-system';
import { themeForWave } from '@shared/map/themes';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { mapDataForWave } from '@shared/maps';
import type { GameStateSnapshot, InputMessage } from '@shared/network/protocol';
import { SNAPSHOT_INTERVAL } from '@shared/network/protocol';
import type { MapRotatePayload } from '@shared/network/socket-events';

import { ServerEffectCollector } from './server-effect-collector';
import type { ServerInputState } from './server-input-handler';
import { processInputQueues } from './server-input-handler';
import { ServerPlayerManager } from './server-player-manager';
import { buildSnapshot } from './server-snapshot-builder';
import {
  ServerGrenadeSystem,
  ServerPlayerMovementSystem,
  ServerShootingSystem,
  ServerWeaponSwitchSystem,
} from './server-systems';

// Re-export for consumers that import from this module
export type { ServerInputState } from './server-input-handler';

/**
 * Authoritative server-side game simulation.
 *
 * Orchestrates shared game systems at 60Hz, delegates input processing
 * to ServerInputHandler, player lifecycle to ServerPlayerManager, and
 * snapshot building to ServerSnapshotBuilder.
 *
 * @see Story #60
 */
export class ServerGameInstance {
  readonly world: World;
  readonly tileMap: TileMap;
  readonly navGrid: NavGrid;
  readonly eventBus: EventBus;

  /** This game's region of the shared entity index space (#623). */
  private readonly entitySliceBase: number;
  private readonly waveSystem: WaveSystem;
  private readonly pm: ServerPlayerManager;
  private readonly ammoMultiplier: number;
  private readonly zombieManager: ZombieManager;
  private readonly zombieDeathSystem: ZombieDeathSystem;
  private readonly doorDamageSystem: DoorDamageSystem;
  private readonly hazardSystem: HazardSystem;
  private readonly brokenLightSparkSystem: BrokenLightSparkSystem;
  private readonly lootContainerSystem: LootContainerSystem;
  private readonly portalInteractionSystem: PortalInteractionSystem;
  private readonly effects: ServerEffectCollector;
  /** Public so the balance simulation can read how often bodies had to be rescued (#616). */
  readonly wallGuardSystem: WallGuardSystem;
  private readonly projectileManager: ProjectileManager;
  private readonly spawnSystem: SpawnSystem;
  /** Seed code of this run; without it map rotation is disabled. */
  private readonly seedCode: string | null;

  private _tick = 0;
  private _running = false;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private snapshotAccumulator = 0;
  /**
   * Wave whose theme boundary was crossed. wave:stateChanged fires from
   * inside world.update(), so the rebuild is deferred to the top of the next
   * tick — rotating mid-tick would re-enter the running system loop.
   */
  private pendingRotationWave: number | null = null;

  private onSnapshot: ((snapshot: GameStateSnapshot) => void) | null = null;
  private onGameOver: ((wave: number, kills: Record<string, number>) => void) | null = null;
  private onMapRotate: ((payload: MapRotatePayload) => void) | null = null;
  private destroyed = false;

  /**
   * @param seed - when given, seeds the gameplay RNG so spawns, modifiers, loot
   * and spread replay identically for the same seed. Omit for an arbitrary run.
   * @param seedCode - the run's seed code. Required for map rotation: the
   * theme boundary rebuild derives later maps from (seed code, wave).
   */
  constructor(mapJson: unknown, difficulty: DifficultyLevel = 'normal', seed?: number, seedCode?: string) {
    // Every concurrent game gets its own region of the entity index space. Component
    // stores are module singletons, so two rooms whose worlds both count from zero
    // hand out identical entity ids: room B's player overwrites room A's, and a map
    // rotation in one room deletes the other room's entities (#623, ADR-0020).
    // Released again in `destroy()`.
    this.entitySliceBase = allocateEntitySlice();
    this.world = new World(this.entitySliceBase, ENTITY_SLICE_SIZE);
    this.eventBus = new EventBus();
    this.pm = new ServerPlayerManager();
    // Subscribed before any system exists so no effect of the first tick is missed.
    this.effects = new ServerEffectCollector(this.eventBus);
    this.ammoMultiplier = DIFFICULTY_PRESETS[difficulty].ammoMultiplier;
    this.seedCode = seedCode ?? null;

    if (seed !== undefined) seedGameRng(seed);

    // Parse and validate tile map
    this.tileMap = tileMapFromJSON(mapJson);

    // Build navigation grid from tile map
    this.navGrid = new NavGrid(this.tileMap.width, this.tileMap.height);
    this.tileMap.forEachSolid((tx, ty) => {
      this.navGrid.setWalkable(tx, ty, false);
    });

    // Register all component stores for automatic cleanup
    this.registerComponentStores();

    // Create entity managers
    this.zombieManager = new ZombieManager(this.world);
    const zombieManager = this.zombieManager;
    this.projectileManager = new ProjectileManager(this.world);
    const projectileManager = this.projectileManager;

    // Create shared systems
    this.waveSystem = new WaveSystem(waveConfig, this.eventBus);

    // Build input accessor
    const getInput = (entityId: EntityId): ServerInputState | undefined => {
      return this.pm.inputStates.get(entityId);
    };

    // Build barricade input adapter (checks if ANY player is pressing E)
    const barricadeInput = {
      isKeyDown: (key: string): boolean => {
        for (const input of this.pm.inputStates.values()) {
          if (input.wantsInteract && key === 'e') return true;
          if (input.keys.includes(key)) return true;
        }
        return false;
      },
    };

    // Server-side player systems
    this.world.addSystem(new BuffTickSystem());
    this.world.addSystem(new ServerPlayerMovementSystem(
      getInput, this.tileMap.pixelWidth, this.tileMap.pixelHeight,
      gameConfig.player.size, this.tileMap,
    ));
    this.world.addSystem(new ServerWeaponSwitchSystem(getInput));
    this.world.addSystem(new ServerShootingSystem(getInput, projectileManager, this.eventBus, weaponsConfig));
    this.world.addSystem(new ServerGrenadeSystem(getInput, gameConfig.grenade, this.eventBus));
    this.world.addSystem(new DeployableSystem(this.eventBus));

    // Shared systems (same as client)
    this.world.addSystem(this.waveSystem);
    this.spawnSystem = new SpawnSystem(
      this.waveSystem, zombieManager, zombiesConfig, waveConfig,
      gameConfig.map.spawnSafeDistance, [...this.tileMap.spawnPoints], this.eventBus, this.tileMap,
    );
    this.world.addSystem(this.spawnSystem);
    this.world.addSystem(new ProjectileMovementSystem(projectileManager));
    this.world.addSystem(new ProjectileHitSystem(projectileManager, this.tileMap, this.eventBus));
    this.world.addSystem(new PathfindingSystem(
      this.navGrid, gameConfig.pathfinding.budgetPerTick, gameConfig.pathfinding.recalcInterval,
    ));
    this.world.addSystem(new BossAISystem(this.tileMap, this.eventBus, zombieManager, projectileManager, zombiesConfig));
    this.world.addSystem(new ZombieAISystem(this.tileMap, projectileManager, this.eventBus));
    this.world.addSystem(new SeparationSystem(0.5, this.tileMap));
    this.wallGuardSystem = new WallGuardSystem(this.tileMap);
    this.world.addSystem(this.wallGuardSystem);
    this.world.addSystem(new HealthSystem(this.eventBus));
    this.world.addSystem(new ReviveSystem(
      (entityId: number) => this.pm.inputStates.get(entityId)?.wantsInteract ?? false,
      () => { this.handleGameOver(); },
      this.eventBus,
    ));
    this.doorDamageSystem = new DoorDamageSystem(this.tileMap, this.navGrid, this.eventBus);
    this.world.addSystem(this.doorDamageSystem);
    this.world.addSystem(new BarricadeSystem(
      barricadeInput,
      gameConfig.barricade.repairRate, gameConfig.barricade.interactionRange, this.eventBus,
    ));
    this.world.addSystem(new ExplosiveBarrelSystem(this.eventBus));
    this.hazardSystem = new HazardSystem();
    this.world.addSystem(this.hazardSystem);
    // Broken lights spark for real damage here (#613). Client-side the system
    // stays in the solo-only list: local damage would be overwritten by the next
    // snapshot, but the HP dip in between still fires player:damaged — blood,
    // vignette and hit sound for a hazard that cannot hurt anyone.
    this.brokenLightSparkSystem = new BrokenLightSparkSystem(this.eventBus);
    this.world.addSystem(this.brokenLightSparkSystem);
    // ItemSpawnSystem is constructed before ZombieDeathSystem so kill drops
    // can delegate to it (shared map cap, TTL, and creation path).
    const itemSpawnSystem = new ItemSpawnSystem(itemsConfig, this.tileMap, this.eventBus);
    this.zombieDeathSystem = new ZombieDeathSystem(zombieManager, itemSpawnSystem, this.eventBus);
    this.world.addSystem(this.zombieDeathSystem);
    this.world.addSystem(itemSpawnSystem);
    this.world.addSystem(new ItemPickupSystem(itemsConfig, this.eventBus));
    // Lootable containers — server-authoritative, driven by the existing
    // `interact` action just like DoorInteractionSystem (#597).
    this.lootContainerSystem = new LootContainerSystem(
      this.tileMap, itemSpawnSystem,
      () => {
        for (const input of this.pm.inputStates.values()) {
          if (input.wantsInteract) return true;
        }
        return false;
      },
      this.eventBus,
    );
    this.world.addSystem(this.lootContainerSystem);

    // Add door interaction system (server: wantsInteract from any player)
    this.world.addSystem(new DoorInteractionSystem(
      this.tileMap, this.navGrid,
      () => {
        for (const input of this.pm.inputStates.values()) {
          if (input.wantsInteract) return true;
        }
        return false;
      },
      this.eventBus,
    ));

    // Portals — server-authoritative, driven by the same `interact` action. The
    // client's copy is switched off in multiplayer (see getSoloOnlySystems), so
    // this is the only thing that moves a player through a shaft; the position
    // reaches them through the snapshot and the flash through the effect channel.
    this.portalInteractionSystem = new PortalInteractionSystem(
      this.tileMap,
      () => {
        for (const input of this.pm.inputStates.values()) {
          if (input.wantsInteract) return true;
        }
        return false;
      },
      this.eventBus,
    );
    this.world.addSystem(this.portalInteractionSystem);

    // Create barricade + barrel + door + hazard entities from map data
    this.createBarricades();
    this.createExplosiveBarrels();
    this.createDoors();
    this.createPoisonPuddles();
    this.createLightSources();
    this.createLootContainers();
    this.createPortals();

    // Listen for zombie deaths to track kill counts
    this.eventBus.on('zombie:died', ({ countsTowardWave }) => {
      this.waveSystem.notifyZombieDeath(countsTowardWave);
      for (const [playerId] of this.pm.players) {
        this.pm.kills.set(playerId, (this.pm.kills.get(playerId) ?? 0) + 1);
      }
    });

    // Listen for wave state changes
    this.eventBus.on('wave:stateChanged', (data) => {
      if (data.newState === 'GAME_OVER') {
        this.handleGameOver();
      } else if (data.newState === 'COMPLETE') {
        // Clear remaining zombies (dying + alive) so the map is clean during PREP
        this.zombieDeathSystem.reset();
        this.zombieManager.despawnAll();
        this.doorDamageSystem.reset();
      } else if (data.newState === 'PREP') {
        // The descent crosses into a new theme at wave 10/20 — rebuild at the
        // top of the next tick and announce via map:rotate.
        if (this.seedCode !== null && themeForWave(data.waveNumber) !== this.tileMap.theme) {
          this.pendingRotationWave = data.waveNumber;
        }
      }
    });
  }

  // ── Public API ──

  get tick(): number { return this._tick; }
  isRunning(): boolean { return this._running; }
  get playerCount(): number { return this.pm.playerCount; }

  setSnapshotCallback(cb: (snapshot: GameStateSnapshot) => void): void {
    this.onSnapshot = cb;
  }

  setGameOverCallback(cb: (wave: number, kills: Record<string, number>) => void): void {
    this.onGameOver = cb;
  }

  setMapRotateCallback(cb: (payload: MapRotatePayload) => void): void {
    this.onMapRotate = cb;
  }

  addPlayer(playerId: string, nickname: string, colorIndex = 0, classId = 'soldier'): EntityId {
    return this.pm.addPlayer(this.world, this.tileMap, playerId, nickname, colorIndex, classId);
  }

  removePlayer(playerId: string): void {
    this.pm.removePlayer(this.world, playerId);
  }

  applyInput(playerId: string, input: InputMessage): void {
    this.pm.applyInput(playerId, input);
  }

  getPlayerEntityId(playerId: string): EntityId | undefined {
    return this.pm.getPlayerEntityId(playerId);
  }

  start(): void {
    if (this._running) return;
    this._running = true;
    this.snapshotAccumulator = 0;
    this.tickInterval = setInterval(() => { this.tickOnce(); }, TICK_DURATION);
  }

  tickOnce(): void {
    // Deferred map rotation from the last tick's PREP transition
    if (this.pendingRotationWave !== null) {
      const wave = this.pendingRotationWave;
      this.pendingRotationWave = null;
      this.rotateMap(wave);
    }

    processInputQueues(
      this.pm.inputQueues, this.pm.players,
      this.pm.inputStates, this.pm.prevMouseDown,
    );

    // Check if any player signaled ready for next wave
    for (const [, state] of this.pm.inputStates) {
      if (state.wantsReady) {
        this.waveSystem.markReady();
        break;
      }
    }

    // Process shop actions during PREP phase (max 4 actions per tick per player)
    if (this.waveSystem.state === WaveState.PREP) {
      const maxActionsPerTick = 4;
      for (const [, player] of this.pm.players) {
        const state = this.pm.inputStates.get(player.entityId);
        if (!state) continue;
        const purchases = state.shopPurchases.slice(0, maxActionsPerTick);
        for (const purchase of purchases) {
          this.processShopPurchase(player.entityId, purchase.category, purchase.itemId);
        }
        const upgrades = state.shopUpgrades.slice(0, maxActionsPerTick);
        for (const upgrade of upgrades) {
          upgradeWeapon(this.world, player.entityId, upgrade.weaponType, upgrade.stat, this.waveSystem.waveNumber);
        }
      }
    }

    this.world.update(TICK_DURATION);
    this._tick++;

    this.snapshotAccumulator += TICK_DURATION;
    if (this.snapshotAccumulator >= SNAPSHOT_INTERVAL) {
      this.snapshotAccumulator -= SNAPSHOT_INTERVAL;
      if (this.onSnapshot) {
        this.onSnapshot(this.getSnapshot());
      }
      // Flushed here, not in getSnapshot(): that getter has to stay free of
      // side effects because the balance simulation calls it repeatedly per
      // tick. Flushing unconditionally (even without a listener) keeps effects
      // from piling up to the cap in a headless run.
      this.effects.flush();
    }
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    this._running = false;
  }

  destroy(): void {
    // A second call would release a slice that may already belong to another game.
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    this.eventBus.clear();
    this.effects.reset();
    this.pm.clear();
    this.onSnapshot = null;
    this.onGameOver = null;
    this.onMapRotate = null;
    this.world.destroyAllEntities();
    // Without this a long-running server leaks one slice per finished room and
    // eventually refuses to start a game at all.
    releaseEntitySlice(this.entitySliceBase);
  }

  getSnapshot(): GameStateSnapshot {
    return buildSnapshot(
      this._tick, this.pm.players, this.pm.inputStates,
      this.waveSystem, this.world, this.effects.pending,
    );
  }

  /**
   * Test affordance for the balance simulation: jump straight to a wave.
   *
   * Deliberately narrow — the harness gets a wave jump, not the wave system. It
   * exists because measuring a boss fight by playing the 24 waves in front of it
   * measures the bot's endurance, not the boss: three separate straggler stalls
   * erased the wave-25 measurement from three different waves (#614). Callers must
   * hand the player an era-appropriate loadout themselves; a jump alone would drop
   * a pistol-armed bot into a finale no player ever enters that way.
   */
  jumpToWave(wave: number): void {
    this.waveSystem.skipToWave(wave);
  }

  // ── Private ──

  private static readonly VALID_SHOP_CATEGORIES = new Set(['weapon', 'ammo', 'ammo-slot', 'grenade', 'health', 'repair']);

  private processShopPurchase(entityId: EntityId, category: string, itemId: string): void {
    // Validate category is a known shop action
    if (!ServerGameInstance.VALID_SHOP_CATEGORIES.has(category)) return;

    switch (category) {
      case 'weapon':
        buyWeapon(this.world, entityId, itemId, this.waveSystem.waveNumber, this.ammoMultiplier);
        break;
      case 'ammo':
        buyAmmoRefill(this.world, entityId, this.waveSystem.waveNumber);
        break;
      case 'ammo-slot': {
        const slotIdx = parseInt(itemId, 10);
        if (!isNaN(slotIdx) && slotIdx >= 0 && slotIdx < 4) {
          buyAmmoForSlot(this.world, entityId, slotIdx, this.waveSystem.waveNumber);
        }
        break;
      }
      case 'grenade':
        buyGrenades(this.world, entityId, this.waveSystem.waveNumber);
        break;
      case 'health':
        buyHealthPack(this.world, entityId, this.waveSystem.waveNumber);
        break;
      case 'repair':
        repairAllBarricades(this.world, entityId, this.waveSystem.waveNumber);
        break;
    }
  }

  private handleGameOver(): void {
    if (this.onGameOver) {
      this.onGameOver(this.waveSystem.waveNumber, this.pm.getKillRecord());
    }
    this.stop();
  }

  /**
   * Rebuild the world for a new theme's map (same seed code, new wave set).
   *
   * Mirrors the client's rebuildMapForWave: everything bound to the old
   * layout is destroyed, the TileMap is rebuilt in place from
   * (seed code, wave), NavGrid and spawn points follow, and the players are
   * teleported onto the new spawn. Runs at the top of a tick — never from
   * inside world.update().
   */
  private rotateMap(wave: number): void {
    if (this.seedCode === null) return;

    // Tile-bound entities describe the *old* layout — none of them survive.
    for (const [entity] of this.world.query(BarricadeStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(DoorStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(ExplosiveBarrelStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(HazardStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(LightSourceStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(LootContainerStore)) this.world.destroyEntity(entity);
    for (const [entity] of this.world.query(PortalStore)) this.world.destroyEntity(entity);
    clearTransientEntities(this.world);
    this.projectileManager.despawnAll();
    this.world.update(0); // Flush destructions
    // Stale cadence timers would otherwise reference destroyed hazard entities.
    this.hazardSystem.reset();
    // Spark countdowns are keyed by light entity id — same reasoning (#613).
    this.brokenLightSparkSystem.reset();
    this.lootContainerSystem.reset();
    // Edge-detection flag plus cooldowns keyed to entities that just died.
    this.portalInteractionSystem.reset();
    // Effects queued for the old layout would otherwise land on the new one —
    // a blast ring in a room that no longer exists, right after the fade.
    this.effects.reset();

    this.tileMap.rebuild(mapDataForWave(this.seedCode, wave));

    // Doors are solid while closed, so walkability comes from isSolid.
    for (let y = 0; y < this.tileMap.height; y++) {
      for (let x = 0; x < this.tileMap.width; x++) {
        this.navGrid.setWalkable(x, y, !this.tileMap.isSolid(x, y));
      }
    }

    this.createBarricades();
    this.createExplosiveBarrels();
    this.createDoors();
    this.createPoisonPuddles();
    this.createLightSources();
    this.createLootContainers();
    this.createPortals();
    this.spawnSystem.setSpawnPoints([...this.tileMap.spawnPoints]);
    relocatePlayersToSpawn(this.world, this.tileMap);

    this.onMapRotate?.({ wave, theme: this.tileMap.theme });
  }

  private createBarricades(): void {
    for (const barricadePos of this.tileMap.barricades) {
      const tileX = Math.floor(barricadePos.x / TILE_SIZE);
      const tileY = Math.floor(barricadePos.y / TILE_SIZE);
      const entity = this.world.createEntity();
      this.world.addComponent(entity, BarricadeStore, {
        tileX, tileY,
        currentHp: gameConfig.barricade.maxHp,
        maxHp: gameConfig.barricade.maxHp,
        destroyed: false,
      });
    }
  }

  private createExplosiveBarrels(): void {
    for (const pos of this.tileMap.explosiveBarrels) {
      const tileX = Math.floor(pos.x / TILE_SIZE);
      const tileY = Math.floor(pos.y / TILE_SIZE);
      const entity = this.world.createEntity();
      this.world.addComponent(entity, TransformStore, { x: pos.x, y: pos.y, rotation: 0 });
      this.world.addComponent(entity, HealthStore, {
        current: gameConfig.explosiveBarrel.maxHp,
        max: gameConfig.explosiveBarrel.maxHp,
        iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });
      this.world.addComponent(entity, ExplosiveBarrelStore, {
        tileX, tileY,
        explosionRadius: gameConfig.explosiveBarrel.explosionRadius,
        explosionDamage: gameConfig.explosiveBarrel.explosionDamage,
      });
    }
  }

  private createDoors(): void {
    for (const pos of this.tileMap.doors) {
      const tileX = Math.floor(pos.x / TILE_SIZE);
      const tileY = Math.floor(pos.y / TILE_SIZE);
      const entity = this.world.createEntity();
      this.world.addComponent(entity, DoorStore, {
        tileX, tileY,
        currentHp: gameConfig.door.maxHp,
        maxHp: gameConfig.door.maxHp,
        isOpen: false,
      });
    }
  }

  /**
   * Create hazard entities for spore poison puddles from map data. Damage is
   * server-authoritative here — this is the instance HazardSystem actually
   * runs unconditionally (the client's copy is disabled in MP, see
   * setupLobby's solo-only system list).
   */
  private createPoisonPuddles(): void {
    for (const puddle of this.tileMap.poisonPuddles) {
      const entity = this.world.createEntity();
      this.world.addComponent(entity, HazardStore, {
        x: puddle.x, y: puddle.y,
        radius: puddle.radius,
        dps: gameConfig.poisonPuddle.dps,
      });
    }
  }

  /**
   * Light entities for the spark hazard (#613).
   *
   * `LightSourceStore` only — deliberately **no** `TransformStore`. The spark
   * system reads `worldX`/`worldY` off the component itself, and a server light
   * carrying a transform would show up in future `query(TransformStore, …)`
   * scans as a body that moves and collides.
   */
  /** Lootable container entities from map furniture (#597). */
  private createLootContainers(): void {
    for (const item of this.tileMap.furniture) {
      if (!isLootableFurniture(item.furnitureType)) continue;
      const entity = this.world.createEntity();
      this.world.addComponent(entity, LootContainerStore, {
        tileX: item.x, tileY: item.y,
        furnitureType: item.furnitureType,
        full: true,
      });
    }
  }

  /**
   * Portal pair entities from map data (#596).
   *
   * One entity per pair — the cooldown is shared, so it lives in one place. No
   * transform, for the same reason the lights have none.
   */
  private createPortals(): void {
    for (const p of this.tileMap.portals) {
      const entity = this.world.createEntity();
      this.world.addComponent(entity, PortalStore, {
        ax: p.ax, ay: p.ay,
        bx: p.bx, by: p.by,
        cooldownMs: 0,
      });
    }
  }

  private createLightSources(): void {
    for (const ls of this.tileMap.lightSources) {
      const entity = this.world.createEntity();
      this.world.addComponent(entity, LightSourceStore, {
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

  private registerComponentStores(): void {
    this.world.registerStore(TransformStore);
    this.world.registerStore(PlayerTagStore);
    this.world.registerStore(BuffsStore);
    this.world.registerStore(PlayerInfoStore);
    this.world.registerStore(CharacterClassStore);
    this.world.registerStore(HealthStore);
    this.world.registerStore(WeaponStore);
    this.world.registerStore(WeaponInventoryStore);
    this.world.registerStore(CurrencyStore);
    this.world.registerStore(GrenadeInventoryStore);
    this.world.registerStore(GrenadeStore);
    this.world.registerStore(UpgradeStore);
    this.world.registerStore(ZombieTagStore);
    this.world.registerStore(ZombiePathStore);
    this.world.registerStore(ProjectileStore);
    this.world.registerStore(BarricadeStore);
    this.world.registerStore(DoorStore);
    this.world.registerStore(ExplosiveBarrelStore);
    this.world.registerStore(HazardStore);
    this.world.registerStore(BossStateStore);
    this.world.registerStore(ItemStore);
    this.world.registerStore(DeployableStore);
    this.world.registerStore(LightSourceStore);
    this.world.registerStore(LootContainerStore);
    this.world.registerStore(PortalStore);
  }
}

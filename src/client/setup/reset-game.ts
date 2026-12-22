import { gameConfig, shopConfig, weaponsConfig, type DifficultyPreset } from '@shared/config';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeStore, GrenadeInventoryStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { ItemStore } from '@shared/game/components/item';
import { TransformStore } from '@shared/game/components/transform';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import type { World } from '@shared/game/ecs/World';
import type { ProjectileManager } from '@shared/game/entities/projectile';
import { createWeaponData } from '@shared/game/entities/weapon-factory';
import type { ZombieManager } from '@shared/game/entities/zombie';
import type { EventBus } from '@shared/game/events/event-bus';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BossAISystem } from '@shared/game/systems/boss-ai-system';
import type { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import type { DoorDamageSystem } from '@shared/game/systems/door-damage-system';
import type { DoorInteractionSystem } from '@shared/game/systems/door-interaction-system';
import type { HazardSystem } from '@shared/game/systems/hazard-system';
import type { HealthSystem } from '@shared/game/systems/health-system';
import type { ItemSpawnSystem } from '@shared/game/systems/item-spawn-system';
import type { LightInteractionSystem } from '@shared/game/systems/light-interaction-system';
import type { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import type { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import type { SpawnSystem } from '@shared/game/systems/spawn-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import type { ZombieDeathSystem } from '@shared/game/systems/zombie-death-system';
import type { TileMap } from '@shared/map/tile-map';

import { weatherLighting } from '../game/rendering/lighting-controller';
import type { HudOverlay } from '../ui/hud/hud-overlay';

import type { EffectsBundle } from './create-effects';
import type { SessionStats } from './create-systems';
import { rebuildMapForWave } from './rebuild-map';

interface ResetGameDeps {
  world: World;
  playerId: number;
  tileMap: TileMap;
  navGrid: NavGrid;
  eventBus: EventBus;
  waveSystem: WaveSystem;
  spawnSystem: SpawnSystem;
  zombieDeathSystem: ZombieDeathSystem;
  doorDamageSystem: DoorDamageSystem;
  doorInteractionSystem: DoorInteractionSystem;
  lightInteractionSystem: LightInteractionSystem;
  hazardSystem: HazardSystem;
  brokenLightSparkSystem: BrokenLightSparkSystem;
  lootContainerSystem: LootContainerSystem;
  portalInteractionSystem: PortalInteractionSystem;
  bossAISystem: BossAISystem;
  itemSpawnSystem: ItemSpawnSystem;
  healthSystem: HealthSystem;
  zombieManager: ZombieManager;
  projectileManager: ProjectileManager;
  sessionStats: SessionStats;
  effects: EffectsBundle;
  hud: HudOverlay;
  /** Current map seed code. */
  mapSeed: string;
  /**
   * Wave whose map to build. Defaults to 1 (a restart starts the descent
   * over). MP passes the server's wave so a late joiner lands on the right
   * theme instead of the wave-1 bunker.
   */
  initialWave?: number;
  /** Called after map tiles are rebuilt (for renderer update). */
  onMapRebuilt?: () => void;
  /** Active difficulty preset (affects starting currency). */
  difficulty?: DifficultyPreset;
  /** Scene renderers that need clearing on restart. */
  bloodDecals?: { clear(): void };
  bloodWallDecals?: { clear(): void };
  blastWaveRenderer?: { clear(): void };
  meleeArcRenderer?: { clear(): void };
  bossHazardRenderer?: { clear(): void };
  bossTelegraphRenderer?: { clear(): void };
  vignette?: { reset(): void };
}

/**
 * Reset all game state for a "Play Again" restart.
 *
 * Performs in-place cleanup: despawns entities, resets systems,
 * restores player to starting state, and clears VFX.
 * Entity renderers auto-clean stale sprites on next frame.
 */
export function resetGame(deps: ResetGameDeps): void {
  // 1. Stop all audio loops (ambient music, etc.)
  deps.effects.audio.stopAllLoops();

  // 2. Clear dying zombies first (they hold entity references)
  deps.zombieDeathSystem.reset();

  // 3. Despawn all active zombies and projectiles via managers (returns to pool)
  deps.zombieManager.despawnAll();
  deps.projectileManager.despawnAll();

  // 4. Destroy in-flight grenade entities and map items (no pool — just ECS entities)
  for (const [entity] of deps.world.query(GrenadeStore)) {
    deps.world.destroyEntity(entity);
  }
  for (const [entity] of deps.world.query(ItemStore)) {
    deps.world.destroyEntity(entity);
  }

  // 5. Flush all pending entity destructions
  deps.world.update(0);

  // 6. Reset systems
  weatherLighting.resetProfile(); // Restore default visibility (light + ambient) on reset
  deps.eventBus.emit('weather:changed', { kind: undefined, waveNumber: 0 }); // Clear weather visuals
  deps.waveSystem.reset();
  deps.spawnSystem.reset();
  deps.healthSystem.reset();
  deps.doorDamageSystem.reset();
  deps.bossAISystem.reset();
  deps.doorInteractionSystem.reset();
  deps.itemSpawnSystem.reset();
  deps.lightInteractionSystem.reset();
  deps.hazardSystem.reset();
  // Idempotent — rebuildMapForWave resets it again once the new lights exist.
  // Listed here so the "everything a restart clears" block stays complete.
  deps.brokenLightSparkSystem.reset();
  deps.lootContainerSystem.reset();
  deps.portalInteractionSystem.reset();

  // 6b. Restore player health BEFORE map rebuild — rebuildMap() calls
  // world.update(0) which runs WaveSystem. If the player is still dead,
  // WaveSystem detects allPlayersDead() → instant GAME_OVER.
  const health = deps.world.getComponent(deps.playerId, HealthStore);
  if (health) {
    health.current = gameConfig.player.maxHp;
    health.max = gameConfig.player.maxHp;
  }

  // 7. Regenerate map from seed (wave decides the theme — 1 unless MP says otherwise)
  rebuildMapForWave(deps, deps.mapSeed, deps.initialWave ?? 1);

  // 8. Set difficulty on wave and spawn systems
  deps.waveSystem.setDifficulty(deps.difficulty);
  deps.spawnSystem.setDifficulty(deps.difficulty);

  // 9. Reset player to starting state (after map rebuild so spawn position is correct)
  resetPlayerComponents(deps.world, deps.playerId, deps.tileMap, deps.difficulty);

  // 10. Reset session stats
  deps.sessionStats.shotsFired = 0;
  deps.sessionStats.shotsHit = 0;
  deps.sessionStats.damageDealt = 0;
  deps.sessionStats.bossesKilled = 0;
  deps.sessionStats.gameStartTime = Date.now();

  // 11. Clear VFX
  deps.effects.particles.clear();
  deps.effects.damageNumbers.clear();
  deps.effects.screenShake.reset();
  deps.effects.hitStop.reset();
  deps.effects.poisonPuddles.reset();

  // 12. Clear scene renderer state from previous game
  deps.bloodDecals?.clear();
  deps.bloodWallDecals?.clear();
  deps.blastWaveRenderer?.clear();
  deps.meleeArcRenderer?.clear();
  deps.bossHazardRenderer?.clear();
  deps.bossTelegraphRenderer?.clear();
  deps.vignette?.reset();

  // 13. Reset HUD cached values
  deps.hud.resetCache();
}


/** Reset player HP, currency, weapons, upgrades, grenades, and position. */
function resetPlayerComponents(world: World, playerId: number, tileMap: TileMap, difficulty?: DifficultyPreset): void {
  const { player } = gameConfig;

  // Health — full HP, clear timers
  const health = world.getComponent(playerId, HealthStore);
  if (health) {
    health.current = player.maxHp;
    health.max = player.maxHp;
    health.iFrameTimer = 0;
    health.damageFlashTimer = 0;
  }

  // Position — back to spawn
  const transform = world.getComponent(playerId, TransformStore);
  if (transform) {
    transform.x = tileMap.playerSpawn.x;
    transform.y = tileMap.playerSpawn.y;
    transform.rotation = 0;
  }

  // Currency — starting amount (difficulty-aware)
  const currency = world.getComponent(playerId, CurrencyStore);
  if (currency) {
    currency.amount = difficulty?.startingCurrency ?? shopConfig.startingCurrency;
  }

  // Upgrades — clear all
  const upgrades = world.getComponent(playerId, UpgradeStore);
  if (upgrades) {
    upgrades.levels = {};
  }

  // Weapon — reset to knife + pistol (matches initial game start)
  const ammoMul = difficulty?.ammoMultiplier ?? 1;
  const knifeCfg = weaponsConfig['knife'];
  const pistolCfg = weaponsConfig['pistol'];
  const knife = knifeCfg ? createWeaponData('knife', knifeCfg, ammoMul) : null;
  const pistol = pistolCfg ? createWeaponData('pistol', pistolCfg, ammoMul) : null;
  if (pistol) {
    pistol.reserveAmmo = Math.round(18 * ammoMul);
  }
  const activeWeapon = pistol ?? knife;

  const weapon = world.getComponent(playerId, WeaponStore);
  if (weapon && activeWeapon) {
    Object.assign(weapon, activeWeapon);
  }

  const inventory = world.getComponent(playerId, WeaponInventoryStore);
  if (inventory) {
    inventory.slots = [knife, pistol, null, null];
    inventory.activeSlot = pistol ? 1 : 0;
  }

  // Grenades — starting count, clear cooldown
  const grenadeInv = world.getComponent(playerId, GrenadeInventoryStore);
  if (grenadeInv) {
    grenadeInv.count = gameConfig.grenade.startCount;
    grenadeInv.cooldownTimer = 0;
  }
}


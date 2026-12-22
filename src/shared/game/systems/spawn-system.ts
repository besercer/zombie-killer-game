import type { WaveConfig, ZombiesConfig } from '@shared/config';
import type { DifficultyPreset } from '@shared/config/difficulty';
import type { EventBus } from '@shared/game/events/event-bus';
import type { TileMap } from '@shared/map/tile-map';

import { nearestWalkablePosition } from '../collision/tile-collision';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ZombieManager } from '../entities/zombie';
import { gameRandom } from '../rng';

import { applyHpScaling, applyLootScaling, applySpeedScaling, calculateWaveScaling, selectZombieType } from './wave-scaling';
import { WaveState, type WaveSystem } from './wave-system';

/** A map position where zombies can spawn. */
export interface SpawnPoint {
  x: number;
  y: number;
  weight: number;
}

/**
 * Spawn System — places zombies on the map during ACTIVE waves.
 *
 * - Timer-based interval spawning (one zombie per timer fire)
 * - Safe distance: avoids spawning near players
 * - Max concurrent cap: queues spawns when cap is reached
 * - Weighted random spawn point selection
 * - Boss spawn: delayed boss spawn on boss waves (configurable delay)
 *
 * @see STORY-5.2
 */
export class SpawnSystem extends System {
  readonly priority = 6; // After WaveSystem (5), before movement (10)

  private spawnTimer = 0;
  private spawnsClaimed = 0;
  private _pendingSpawns = 0;
  private lastWaveNumber = 0;
  private _difficulty: DifficultyPreset | undefined;
  private bossSpawnTimer = 0;
  private bossSpawnTriggered = false;
  /** Retry delay in ms after a failed boss spawn attempt (no spawn point / pool full). */
  private bossSpawnRetryTimer = 0;
  private static readonly BOSS_SPAWN_RETRY_DELAY_MS = 500;

  constructor(
    private readonly waveSystem: WaveSystem,
    private readonly zombieManager: ZombieManager,
    private readonly zombiesConfig: ZombiesConfig,
    private readonly waveConfig: WaveConfig,
    private readonly safeDistance: number,
    private _spawnPoints: SpawnPoint[],
    private readonly eventBus?: EventBus,
    private readonly tileMap?: TileMap,
  ) {
    super();
  }

  // ── Read-only State ──

  /** Number of spawns waiting for cap room. */
  get pendingSpawns(): number {
    return this._pendingSpawns;
  }

  /** Number of spawns claimed this wave (on map + pending). */
  get claimed(): number {
    return this.spawnsClaimed;
  }

  // ── Configuration ──

  setSpawnPoints(points: SpawnPoint[]): void {
    this._spawnPoints = points;
  }

  setDifficulty(preset: DifficultyPreset | undefined): void {
    this._difficulty = preset;
  }

  get spawnPoints(): ReadonlyArray<SpawnPoint> {
    return this._spawnPoints;
  }

  /** Reset all internal state for a new game (Play Again). */
  reset(): void {
    this.spawnTimer = 0;
    this.spawnsClaimed = 0;
    this._pendingSpawns = 0;
    this.lastWaveNumber = 0;
    this.bossSpawnTimer = 0;
    this.bossSpawnTriggered = false;
    this.bossSpawnRetryTimer = 0;
  }

  // ── System Update ──

  update(world: World, dt: number): void {
    // Detect new wave → reset spawn tracking
    if (this.waveSystem.waveNumber !== this.lastWaveNumber) {
      this.lastWaveNumber = this.waveSystem.waveNumber;
      this.spawnsClaimed = 0;
      this._pendingSpawns = 0;
      this.spawnTimer = 0;
      this.bossSpawnTimer = (this.waveConfig.bossSpawnDelay ?? 3.0) * 1000;
      this.bossSpawnTriggered = false;
      this.bossSpawnRetryTimer = 0;
    }

    // Always try to flush pending spawns (even outside ACTIVE, cap may free up)
    this.processPendingSpawns(world);

    // Only claim new spawns during ACTIVE
    if (this.waveSystem.state !== WaveState.ACTIVE) return;

    // Boss spawn logic: delayed spawn on boss waves, with retry on failure
    if (this.waveSystem.currentWaveIsBoss && !this.bossSpawnTriggered) {
      if (this.bossSpawnRetryTimer > 0) {
        this.bossSpawnRetryTimer -= dt;
      } else {
        this.bossSpawnTimer -= dt;
        if (this.bossSpawnTimer <= 0) {
          const spawned = this.spawnBoss(world);
          if (spawned) {
            this.bossSpawnTriggered = true;
          } else {
            // Retry after a short delay (spawn point unavailable or pool full)
            this.bossSpawnRetryTimer = SpawnSystem.BOSS_SPAWN_RETRY_DELAY_MS;
            this.bossSpawnTimer = 0;
          }
        }
      }
    }

    if (this.spawnsClaimed >= this.waveSystem.zombiesTotal) return;

    // Tick spawn timer
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    // Claim a spawn
    this.spawnsClaimed++;
    this._pendingSpawns++;
    this.spawnTimer = this.calculateSpawnInterval();

    // Try to place immediately
    this.processPendingSpawns(world);
  }

  // ── Private ──

  /** Try to place pending zombies on the map (respecting concurrent cap). */
  private processPendingSpawns(world: World): void {
    while (this._pendingSpawns > 0) {
      if (this.zombieManager.activeCount >= this.waveConfig.maxConcurrentZombies) {
        break;
      }

      const point = this.selectSpawnPoint(world);
      if (!point) break;

      this.spawnZombieAt(point);
      this._pendingSpawns--;
      this.waveSystem.notifyZombieSpawned();
    }
  }

  /**
   * Spawn the boss for the current boss wave.
   * Returns true if the boss was successfully spawned, false if it should be retried.
   */
  private spawnBoss(world: World): boolean {
    const bossType = this.waveSystem.bossType;
    if (!bossType) return true; // No boss type = nothing to do, don't retry

    const baseConfig = this.zombiesConfig[bossType];
    if (!baseConfig) {
      console.warn(`[SpawnSystem] Boss type "${bossType}" not found in zombiesConfig`);
      return true; // Config error, retrying won't help
    }

    const wave = this.waveSystem.waveNumber;
    const scaling = calculateWaveScaling(wave, this.waveConfig, this.getPlayerCount(), this._difficulty);
    const hpScaled = applyHpScaling(baseConfig, scaling.hpMultiplier);
    const speedScaled = applySpeedScaling(hpScaled, scaling.speedMultiplier);
    const scaledConfig = applyLootScaling(speedScaled, wave, this.waveConfig.lootGrowthPerWave, scaling.lootMultiplier);

    // Pick farthest spawn point from all players for dramatic entrance
    const point = this.getFarthestSpawnPointFromPlayers(world);
    if (!point) return false; // No spawn point — retry later

    // #514: Ensure boss spawns on walkable tile (not inside wall/furniture/door)
    const safePos = this.ensureWalkableSpawn(point.x, point.y);

    const entityId = this.zombieManager.spawn({
      x: safePos.x,
      y: safePos.y,
      zombieType: bossType,
      config: scaledConfig,
    });

    if (entityId !== undefined) {
      this.spawnsClaimed++; // Boss takes one of the allocated spawn slots
      this.waveSystem.notifyZombieSpawned(); // Count boss toward spawned total
      this.waveSystem.notifyBossSpawned();
      this.eventBus?.emit('boss:spawned', { entityId, bossType, x: safePos.x, y: safePos.y });
      return true;
    }

    // Pool exhausted — retry after a short delay
    return false;
  }

  /** Get farthest spawn point from players, or first available. */
  private getFarthestSpawnPointFromPlayers(world: World): SpawnPoint | undefined {
    if (this._spawnPoints.length === 0) return undefined;

    const playerPositions = this.getPlayerPositions(world);
    if (playerPositions.length === 0) {
      return this._spawnPoints[0];
    }
    return this.getFarthestSpawnPoint(playerPositions);
  }

  /** Calculate spawn interval for the current wave (ms). */
  private calculateSpawnInterval(): number {
    const scaling = calculateWaveScaling(
      this.waveSystem.waveNumber,
      this.waveConfig,
      this.getPlayerCount(),
      this._difficulty,
    );
    // A horde surge compresses the interval for its duration (1 when idle).
    return scaling.spawnInterval * 1000 * this.waveSystem.spawnIntervalMultiplier;
  }

  /** Count active players for scaling purposes. */
  private getPlayerCount(): number {
    let count = 0;
    for (const _ of PlayerTagStore.entries()) {
      void _;
      count++;
    }
    return count;
  }

  /**
   * Select a spawn point using safe-distance + weighted random.
   * If all points are unsafe (player nearby), picks the farthest one.
   */
  private selectSpawnPoint(world: World): SpawnPoint | undefined {
    if (this._spawnPoints.length === 0) return undefined;

    const playerPositions = this.getPlayerPositions(world);

    // If no players, any point is fine
    if (playerPositions.length === 0) {
      return this.weightedRandom(this._spawnPoints);
    }

    // Filter to safe spawn points (no player within safeDistance)
    const safePoints = this._spawnPoints.filter(
      (point) =>
        !playerPositions.some(
          (p) => this.distanceSq(point, p) < this.safeDistance * this.safeDistance,
        ),
    );

    if (safePoints.length > 0) {
      return this.weightedRandom(safePoints);
    }

    // All points unsafe → pick farthest from nearest player
    return this.getFarthestSpawnPoint(playerPositions);
  }

  /** Get all living player positions. */
  private getPlayerPositions(world: World): Array<{ x: number; y: number }> {
    const positions: Array<{ x: number; y: number }> = [];
    for (const [, transform] of world.query(TransformStore, PlayerTagStore)) {
      positions.push({ x: transform.x, y: transform.y });
    }
    return positions;
  }

  /** Pick the spawn point with the greatest minimum distance to any player. */
  private getFarthestSpawnPoint(
    playerPositions: Array<{ x: number; y: number }>,
  ): SpawnPoint {
    const first = this._spawnPoints[0];
    if (!first) throw new Error('No spawn points available');
    let bestPoint: SpawnPoint = first;
    let bestMinDistSq = -1;

    for (const point of this._spawnPoints) {
      let minDistSq = Infinity;
      for (const p of playerPositions) {
        const dSq = this.distanceSq(point, p);
        if (dSq < minDistSq) minDistSq = dSq;
      }
      if (minDistSq > bestMinDistSq) {
        bestMinDistSq = minDistSq;
        bestPoint = point;
      }
    }

    return bestPoint;
  }

  /** Weighted random selection from an array of spawn points. */
  private weightedRandom(points: ReadonlyArray<SpawnPoint>): SpawnPoint {
    const totalWeight = points.reduce((sum, p) => sum + p.weight, 0);
    let roll = gameRandom() * totalWeight;

    for (const point of points) {
      roll -= point.weight;
      if (roll < 0) return point;
    }

    // Fallback: last point (reached due to floating point edge case)
    const last = points[points.length - 1];
    if (!last) throw new Error('No spawn points for weighted random');
    return last;
  }

  /**
   * Ensure spawn coordinates land on a walkable tile (#514).
   * If the tile at (x, y) is solid, searches outward in a spiral for the nearest floor tile.
   * Returns adjusted pixel coordinates or the originals if no tileMap is available.
   */
  private ensureWalkableSpawn(x: number, y: number): { x: number; y: number } {
    if (!this.tileMap) return { x, y };
    return nearestWalkablePosition(x, y, this.tileMap);
  }

  /** Squared distance (avoids sqrt for comparisons). */
  private distanceSq(
    a: { x: number; y: number },
    b: { x: number; y: number },
  ): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return dx * dx + dy * dy;
  }

  /** Spawn a zombie at the given point with scaling-aware type + HP + speed + loot. */
  private spawnZombieAt(point: SpawnPoint): void {
    const wave = this.waveSystem.waveNumber;
    const modifier = this.waveSystem.currentModifier;
    const typeName = selectZombieType(wave, this.waveConfig, this.zombiesConfig, modifier);
    const baseConfig = this.zombiesConfig[typeName];
    if (!baseConfig) return;

    const scaling = calculateWaveScaling(wave, this.waveConfig, this.getPlayerCount(), this._difficulty, modifier);
    const hpScaled = applyHpScaling(baseConfig, scaling.hpMultiplier);
    const speedScaled = applySpeedScaling(hpScaled, scaling.speedMultiplier);
    const scaledConfig = applyLootScaling(speedScaled, wave, this.waveConfig.lootGrowthPerWave, scaling.lootMultiplier);

    // #514: Ensure zombie spawns on walkable tile
    const safePos = this.ensureWalkableSpawn(point.x, point.y);

    this.zombieManager.spawn({
      x: safePos.x,
      y: safePos.y,
      zombieType: typeName,
      config: scaledConfig,
    });
  }
}

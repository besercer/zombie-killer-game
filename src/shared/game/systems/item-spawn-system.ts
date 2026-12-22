import type { ItemConfig } from '@shared/config';
import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import { ItemStore } from '../components/item';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';
import { gameRandom } from '../rng';

/** Minimum Manhattan distance in tiles between spawned items to prevent clustering. */
const MIN_ITEM_DISTANCE_TILES = 3;

/**
 * Spawns collectible items on the map during active waves.
 *
 * - Timer-based interval spawning
 * - Max concurrent items on map
 * - Weighted random item type selection
 * - Random valid floor position
 * - Despawns items after TTL expires
 */
export class ItemSpawnSystem extends System {
  readonly priority = 85;

  private spawnTimer = 0;
  private active = false;
  /** Current wave number, tracked from `wave:stateChanged` (drives the wave-scaled cap + minWave gating). */
  private currentWave = 1;

  /** Reset all internal state (call on game restart). */
  reset(): void {
    this.spawnTimer = 0;
    this.active = false;
    this.currentWave = 1;
  }

  constructor(
    private readonly config: ItemConfig,
    private readonly tileMap: TileMap,
    private readonly eventBus: EventBus,
  ) {
    super();
    this.eventBus.on('wave:stateChanged', ({ newState, waveNumber }) => {
      this.active = newState === 'ACTIVE';
      this.currentWave = waveNumber;
      if (newState === 'ACTIVE') {
        this.spawnTimer = this.config.spawnInterval * 0.5; // First spawn faster
      }
    });
  }

  update(world: World, dt: number): void {
    // Despawn expired items
    for (const [entity, item] of world.query(ItemStore)) {
      item.ttl -= dt;
      if (item.ttl <= 0) {
        world.destroyEntity(entity);
      }
    }

    if (!this.active) return;

    if (this.countItemsOnMap(world) >= this.effectiveMaxOnMap) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.config.spawnInterval;

    // Find random floor position first (needed for room-based loot bias)
    const pos = this.randomFloorPosition(world);
    if (!pos) return;

    // Determine loot bias from room type at spawn position
    const tileX = Math.floor(pos.x / TILE_SIZE);
    const tileY = Math.floor(pos.y / TILE_SIZE);
    const room = this.tileMap.getRoomAt(tileX, tileY);
    const lootBias = room?.lootBias;

    // Pick random item type by weight (biased by room type)
    const itemType = this.selectItemType(lootBias);
    if (!itemType) return;

    this.createItem(world, itemType, pos.x, pos.y);
  }

  /**
   * Roll and spawn a kill-drop at a zombie's death position, sharing the map
   * cap, TTL and creation path with the timed spawn above.
   *
   * Kill drops land on the corpse — no min-distance rule and no floor-tile
   * search, unlike the timed spawn.
   */
  trySpawnKillDrop(world: World, x: number, y: number, dropChance: number, dropTable: string[]): void {
    if (dropChance <= 0 || dropTable.length === 0) return;

    const eligible = dropTable.filter((name) => this.isEligibleType(name));
    if (eligible.length === 0) return;

    if (gameRandom() > dropChance) return;

    if (this.countItemsOnMap(world) >= this.effectiveMaxOnMap + this.config.killDropCapBonus) return;

    const itemType = eligible[Math.floor(gameRandom() * eligible.length)];
    if (!itemType) return;

    this.createItem(world, itemType, x, y);
  }

  /** Concurrent item cap for the current wave: base cap + 1 per `capWavesPerBonus` waves. */
  private get effectiveMaxOnMap(): number {
    return this.config.maxOnMap + Math.floor(this.currentWave / this.config.capWavesPerBonus);
  }

  /** Whether an item type exists in config and its (optional) minWave has been reached. */
  private isEligibleType(typeName: string): boolean {
    const type = this.config.types[typeName];
    if (!type) return false;
    return type.minWave === undefined || type.minWave <= this.currentWave;
  }

  private countItemsOnMap(world: World): number {
    let count = 0;
    for (const [_entity] of world.query(ItemStore)) {
      count++;
    }
    return count;
  }

  /** Create an item entity with the shared despawn TTL and emit `item:spawned`. */
  private createItem(world: World, itemType: string, x: number, y: number): void {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, ItemStore, { itemType, ttl: this.config.despawnTime });

    this.eventBus.emit('item:spawned', { entityId: entity, itemType, x, y });
  }

  private selectItemType(lootBias?: Record<string, number>): string | null {
    const types = Object.entries(this.config.types).filter(([name]) => this.isEligibleType(name));
    const biasedWeights = types.map(([name, t]) => ({
      name,
      weight: t.weight * (lootBias?.[name] ?? 1),
    }));
    const totalWeight = biasedWeights.reduce((sum, t) => sum + t.weight, 0);
    if (totalWeight <= 0) return null;

    let roll = gameRandom() * totalWeight;
    for (const t of biasedWeights) {
      roll -= t.weight;
      if (roll <= 0) return t.name;
    }
    return biasedWeights[0]?.name ?? null;
  }

  private randomFloorPosition(world: World): { x: number; y: number } | null {
    // Collect existing item tile positions for minimum distance check
    const occupiedTiles: Array<{ tx: number; ty: number }> = [];
    for (const [entity] of world.query(ItemStore)) {
      const t = TransformStore.get(entity);
      if (t) {
        occupiedTiles.push({
          tx: Math.floor(t.x / TILE_SIZE),
          ty: Math.floor(t.y / TILE_SIZE),
        });
      }
    }

    // Try up to 20 random positions
    for (let attempt = 0; attempt < 20; attempt++) {
      const tileX = Math.floor(gameRandom() * this.tileMap.width);
      const tileY = Math.floor(gameRandom() * this.tileMap.height);
      if (!this.tileMap.isWalkable(tileX, tileY) || !this.hasEnoughWalkableNeighbors(tileX, tileY)) {
        continue;
      }

      // Enforce minimum 3-tile Manhattan distance between items
      const tooClose = occupiedTiles.some(
        (o) => Math.abs(o.tx - tileX) + Math.abs(o.ty - tileY) < MIN_ITEM_DISTANCE_TILES,
      );
      if (tooClose) continue;

      return {
        x: tileX * TILE_SIZE + TILE_SIZE / 2,
        y: tileY * TILE_SIZE + TILE_SIZE / 2,
      };
    }
    return null;
  }

  /**
   * Check that at least 2 orthogonal neighbor tiles are walkable.
   * Prevents items from spawning in tight wall corners where they
   * visually overlap walls (#303).
   */
  private hasEnoughWalkableNeighbors(tileX: number, tileY: number): boolean {
    let count = 0;
    if (this.tileMap.isWalkable(tileX - 1, tileY)) count++;
    if (this.tileMap.isWalkable(tileX + 1, tileY)) count++;
    if (this.tileMap.isWalkable(tileX, tileY - 1)) count++;
    if (this.tileMap.isWalkable(tileX, tileY + 1)) count++;
    return count >= 2;
  }
}

import { itemsConfig, type ItemConfig } from '@shared/config';
import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ItemStore } from '../components/item';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';
import { gameRandom } from '../rng';

import { ItemSpawnSystem } from './item-spawn-system';

// Item type and tile selection draw from the seeded gameplay RNG.
vi.mock('../rng', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rng')>();
  return { ...actual, gameRandom: vi.fn(actual.gameRandom) };
});

// Minimal TileMap stub
function makeTileMap(width = 10, height = 10) {
  return {
    width,
    height,
    isWalkable: vi.fn().mockReturnValue(true),
    getRoomAt: vi.fn().mockReturnValue(undefined),
  } as unknown as import('@shared/map/tile-map').TileMap;
}

describe('ItemSpawnSystem', () => {
  let world: World;
  let eventBus: EventBus;
  let system: ItemSpawnSystem;
  let tileMap: ReturnType<typeof makeTileMap>;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(ItemStore);
    eventBus = new EventBus();
    tileMap = makeTileMap();
    system = new ItemSpawnSystem(itemsConfig, tileMap, eventBus);
    world.addSystem(system);
  });

  it('does not spawn items when wave is not active', () => {
    // Wave never set to ACTIVE → no items
    world.update(itemsConfig.spawnInterval + 1000);
    let count = 0;
    for (const [_e] of world.query(ItemStore)) { count++; }
    expect(count).toBe(0);
  });

  it('spawns an item after wave becomes ACTIVE and timer elapses', () => {
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    // First spawn timer is 50% of interval
    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    let count = 0;
    for (const [_e] of world.query(ItemStore)) { count++; }
    expect(count).toBe(1);
  });

  it('emits item:spawned event when spawning', () => {
    const handler = vi.fn();
    eventBus.on('item:spawned', handler);
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    expect(handler).toHaveBeenCalledTimes(1);
    const event: unknown = handler.mock.calls[0]?.[0];
    expect(event).toBeDefined();
    expect(event).toHaveProperty('itemType');
    expect(event).toHaveProperty('x');
    expect(event).toHaveProperty('y');
  });

  it('does not exceed maxOnMap items', () => {
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    // Spawn many items by advancing time a lot
    for (let i = 0; i < 10; i++) {
      world.update(itemsConfig.spawnInterval + 100);
    }

    let count = 0;
    for (const [_e] of world.query(ItemStore)) { count++; }
    expect(count).toBeLessThanOrEqual(itemsConfig.maxOnMap);
  });

  it('despawns items when TTL expires', () => {
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    // Spawn one item
    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    let count = 0;
    for (const [_e] of world.query(ItemStore)) { count++; }
    expect(count).toBe(1);

    // Stop wave so no new items spawn, then advance past despawn time
    eventBus.emit('wave:stateChanged', { newState: 'COMPLETE', waveNumber: 1 });
    world.update(itemsConfig.despawnTime + 1000);

    count = 0;
    for (const [_e] of world.query(ItemStore)) { count++; }
    expect(count).toBe(0);
  });

  it('places items at valid floor tile positions', () => {
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(tileMap.isWalkable).toHaveBeenCalled();

    // Item should be placed at tile center
    for (const [_entity, transform] of world.query(TransformStore, ItemStore)) {
      expect(transform.x % TILE_SIZE).toBe(TILE_SIZE / 2);
      expect(transform.y % TILE_SIZE).toBe(TILE_SIZE / 2);
    }
  });

  it('stops spawning when wave becomes non-active', () => {
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    // Spawn one
    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    // Wave completes
    eventBus.emit('wave:stateChanged', { newState: 'COMPLETE', waveNumber: 1 });

    // Wait another full interval — no new item
    const beforeCount = countItems(world);
    world.update(itemsConfig.spawnInterval + 100);

    // Items may have despawned but none should be added
    // (we can't easily distinguish, so just check no more than maxOnMap)
    expect(countItems(world)).toBeLessThanOrEqual(beforeCount);
  });

  it('does not spawn items on isolated floor tiles (no walkable neighbor)', () => {
    // Only one tile (5,5) is walkable but has no walkable neighbors
    tileMap.isWalkable = vi.fn().mockImplementation((x: number, y: number) => {
      return x === 5 && y === 5;
    });

    // Force the roll to always pick tile (5,5) — random * 10 floored
    vi.mocked(gameRandom).mockReturnValue(0.55);

    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    const halfInterval = itemsConfig.spawnInterval * 0.5;
    world.update(halfInterval + 100);

    // Should NOT spawn because tile (5,5) has no walkable neighbors
    expect(countItems(world)).toBe(0);

    vi.restoreAllMocks();
  });

  it('applies room loot bias to item type selection', () => {
    // Make getRoomAt return an armory room (ammo 2x, grenade 2x, medkit 0.5x)
    tileMap.getRoomAt = vi.fn().mockReturnValue({
      x: 0, y: 0, w: 10, h: 10, roomType: 'armory',
      lootBias: { ammo: 2, grenade: 2, medkit: 0.5, speed: 0.5 },
    });

    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });

    // Spawn multiple items and verify getRoomAt is called
    for (let i = 0; i < 5; i++) {
      world.update(itemsConfig.spawnInterval + 100);
    }

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(tileMap.getRoomAt).toHaveBeenCalled();
  });

  it('reset() clears spawnTimer, active flag and currentWave', () => {
    // Activate via wave:stateChanged
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 12 });

    // Advance timer
    world.update(1000);

    // After reset, system should be inactive with zero timer, wave back to 1
    system.reset();

    const sys = system as unknown as { spawnTimer: number; active: boolean; currentWave: number };
    expect(sys.spawnTimer).toBe(0);
    expect(sys.active).toBe(false);
    expect(sys.currentWave).toBe(1);
  });

  describe('wave-scaled cap (effectiveMaxOnMap)', () => {
    function makeConfig(overrides: Partial<ItemConfig> = {}): ItemConfig {
      return {
        spawnInterval: 1000,
        maxOnMap: 3,
        pickupRadius: 32,
        despawnTime: 30000,
        capWavesPerBonus: 5,
        killDropCapBonus: 2,
        types: {
          ammo: { weight: 40, ammoPercent: 0.5, color: '0xfbbf24' },
        },
        ...overrides,
      };
    }

    it('grows +1 per capWavesPerBonus waves (wave 10 -> 5, wave 20 -> 7)', () => {
      const config = makeConfig();
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);
      const internal = sys as unknown as { currentWave: number; readonly effectiveMaxOnMap: number };

      internal.currentWave = 10;
      expect(internal.effectiveMaxOnMap).toBe(5); // 3 + floor(10/5)

      internal.currentWave = 20;
      expect(internal.effectiveMaxOnMap).toBe(7); // 3 + floor(20/5)
    });
  });

  describe('minWave gating on type selection', () => {
    function makeConfigWithLateType(): ItemConfig {
      return {
        spawnInterval: 1000,
        maxOnMap: 3,
        pickupRadius: 32,
        despawnTime: 30000,
        capWavesPerBonus: 5,
        killDropCapBonus: 2,
        types: {
          ammo: { weight: 40, ammoPercent: 0.5, color: '0xfbbf24' },
          lateItem: { weight: 40, ammoPercent: 0.5, color: '0x123456', minWave: 15 },
        },
      };
    }

    it('never selects a type whose minWave is above the current wave', () => {
      const config = makeConfigWithLateType();
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);
      const internal = sys as unknown as {
        currentWave: number;
        selectItemType(lootBias?: Record<string, number>): string | null;
      };

      internal.currentWave = 10; // below lateItem's minWave (15)
      for (let i = 0; i < 10; i++) {
        expect(internal.selectItemType()).not.toBe('lateItem');
      }
    });

    it('selects the type once its minWave is reached', () => {
      const config = makeConfigWithLateType();
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);
      const internal = sys as unknown as {
        currentWave: number;
        selectItemType(lootBias?: Record<string, number>): string | null;
      };

      internal.currentWave = 15; // exactly lateItem's minWave
      // Both types now eligible with equal weight (40/40, total 80) — push the
      // roll past ammo's half to land on lateItem deterministically.
      vi.mocked(gameRandom).mockReturnValue(0.99);
      expect(internal.selectItemType()).toBe('lateItem');
      vi.restoreAllMocks();
    });
  });

  describe('trySpawnKillDrop', () => {
    function makeConfig(overrides: Partial<ItemConfig> = {}): ItemConfig {
      return {
        spawnInterval: 1000,
        maxOnMap: 1,
        pickupRadius: 32,
        despawnTime: 30000,
        capWavesPerBonus: 5,
        killDropCapBonus: 2,
        types: {
          ammo: { weight: 40, ammoPercent: 0.5, color: '0xfbbf24' },
          medkit: { weight: 25, healAmount: 50, color: '0x44ff44' },
        },
        ...overrides,
      };
    }

    it('spawns the item when dropChance is 1, with ttl equal to despawnTime', () => {
      const config = makeConfig();
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);

      sys.trySpawnKillDrop(world, 120, 240, 1, ['medkit']);

      expect(countItems(world)).toBe(1);
      for (const [_entity, item] of world.query(ItemStore)) {
        expect(item.itemType).toBe('medkit');
        expect(item.ttl).toBe(config.despawnTime);
      }
    });

    it('no-ops when dropChance is 0', () => {
      const config = makeConfig();
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);

      sys.trySpawnKillDrop(world, 120, 240, 0, ['medkit']);

      expect(countItems(world)).toBe(0);
    });

    it('filters an ineligible minWave entry out of the drop table', () => {
      const config = makeConfig({
        types: {
          ammo: { weight: 40, ammoPercent: 0.5, color: '0xfbbf24' },
          lateItem: { weight: 40, ammoPercent: 0.5, color: '0x123456', minWave: 15 },
        },
      });
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);

      // currentWave defaults to 1 — lateItem is not eligible yet, and it's the
      // only entry in the drop table, so nothing is left to roll for.
      sys.trySpawnKillDrop(world, 0, 0, 1, ['lateItem']);

      expect(countItems(world)).toBe(0);
    });

    it('no-ops once the map cap (effectiveMaxOnMap + killDropCapBonus) is reached', () => {
      const config = makeConfig({ maxOnMap: 1, capWavesPerBonus: 5, killDropCapBonus: 0 });
      // currentWave defaults to 1 -> effectiveMaxOnMap = 1 + floor(1/5) = 1; +0 bonus = 1
      const sys = new ItemSpawnSystem(config, tileMap, eventBus);

      sys.trySpawnKillDrop(world, 0, 0, 1, ['ammo']);
      expect(countItems(world)).toBe(1);

      sys.trySpawnKillDrop(world, 10, 10, 1, ['ammo']);
      expect(countItems(world)).toBe(1); // cap reached — no second item
    });
  });
});

function countItems(world: World): number {
  let count = 0;
  for (const [_e] of world.query(ItemStore)) { count++; }
  return count;
}

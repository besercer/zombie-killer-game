import { itemsConfig } from '@shared/config';
import { TILE_SIZE } from '@shared/constants';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ItemStore } from '../components/item';
import {
  isLootableFurniture,
  LootContainerStore,
  LOOTABLE_FURNITURE,
  LOOT_TABLES,
} from '../components/loot-container';
import { PlayerTagStore } from '../components/player-tag';
import { resetAllComponentStores } from '../components/registry';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { ItemSpawnSystem } from './item-spawn-system';
import { LootContainerSystem } from './loot-container-system';

/**
 * #597 — intact crates, cabinets and racks can be looted with E.
 *
 * The deliberately broken-looking `crate` stays scenery (#565/#580): the whole
 * point of drawing it opened was to stop players expecting loot from it.
 */

/**
 * 10×10 arena. The furniture tile (4,4) is a WALL, exactly as the map generator
 * leaves it — the player therefore always stands *next to* the container, and
 * loot has to land on a floor neighbour.
 */
function makeMap(): ReturnType<typeof tileMapFromJSON> {
  return tileMapFromJSON({
    name: 'LootArena',
    width: 10,
    height: 10,
    terrain: [
      'WWWWWWWWWW',
      'W........W',
      'W........W',
      'W........W',
      'W...W....W',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'WWWWWWWWWW',
    ],
    playerSpawn: { x: 5, y: 5 },
    spawnPoints: [{ x: 1, y: 1, weight: 1 }],
    barricades: [],
  });
}

/** Tile centre in world coordinates. */
const centre = (t: number): number => t * TILE_SIZE + TILE_SIZE / 2;

interface Ctx {
  world: World;
  bus: EventBus;
  system: LootContainerSystem;
  player: number;
  container: number;
  interact: { held: boolean };
}

function setup(furnitureType: 'ammo_crate' | 'supply_cabinet' | 'weapon_rack' = 'ammo_crate'): Ctx {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(ItemStore);
  world.registerStore(LootContainerStore);

  const bus = new EventBus();
  const tileMap = makeMap();
  const itemSpawnSystem = new ItemSpawnSystem(itemsConfig, tileMap, bus);
  const interact = { held: false };
  const system = new LootContainerSystem(tileMap, itemSpawnSystem, () => interact.held, bus);

  const player = world.createEntity();
  // Standing on (4,5), directly below the container at (4,4).
  world.addComponent(player, TransformStore, { x: centre(4), y: centre(5), rotation: 0 });
  world.addComponent(player, PlayerTagStore, { speed: 220 });

  const container = world.createEntity();
  world.addComponent(container, LootContainerStore, {
    tileX: 4, tileY: 4, furnitureType, full: true,
  });

  return { world, bus, system, player, container, interact };
}

/** One press-and-release of E. */
function pressE(ctx: Ctx): void {
  ctx.interact.held = true;
  ctx.system.update(ctx.world);
  ctx.interact.held = false;
  ctx.system.update(ctx.world);
}

function itemTypes(world: World): string[] {
  return [...world.query(ItemStore)].map(([, item]) => item.itemType);
}

describe('LootContainerSystem (#597)', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('drops an item from the container table on E', () => {
    const ctx = setup('ammo_crate');

    pressE(ctx);

    const types = itemTypes(ctx.world);
    expect(types).toHaveLength(1);
    expect(LOOT_TABLES.ammo_crate).toContain(types[0]);
  });

  it('marks the container empty and refuses a second time', () => {
    const ctx = setup();

    pressE(ctx);
    expect(LootContainerStore.get(ctx.container)?.full).toBe(false);

    pressE(ctx);

    expect(itemTypes(ctx.world)).toHaveLength(1);
  });

  it('does not loot while E is merely held down', () => {
    const ctx = setup();
    // A SECOND container in reach is what makes this test able to fail. With
    // only one, its `full` flag alone would stop the second loot and the
    // assertion would hold even without edge detection.
    const second = ctx.world.createEntity();
    ctx.world.addComponent(second, LootContainerStore, {
      tileX: 5, tileY: 5, furnitureType: 'supply_cabinet', full: true,
    });

    ctx.interact.held = true;
    ctx.system.update(ctx.world);
    ctx.system.update(ctx.world);
    ctx.system.update(ctx.world);

    expect(itemTypes(ctx.world)).toHaveLength(1);
  });

  it('does nothing when the player is out of range', () => {
    const ctx = setup();
    const t = TransformStore.get(ctx.player);
    if (t) { t.x = centre(9); t.y = centre(8); }

    pressE(ctx);

    expect(itemTypes(ctx.world)).toHaveLength(0);
    expect(LootContainerStore.get(ctx.container)?.full).toBe(true);
  });

  it('drops the item on a walkable neighbour, skipping solid tiles', () => {
    // Purpose-built so the FIRST candidate offset is solid. In the default
    // fixture the first offset already lands on floor, so the solid check could
    // be deleted without the assertion noticing — verified by mutation.
    const tileMap = tileMapFromJSON({
      name: 'WalledLoot',
      width: 10,
      height: 10,
      terrain: [
        'WWWWWWWWWW',
        'W........W',
        'W........W',
        'W........W',
        'W...W....W', // container at (4,4)
        'W...W....W', // (4,5) solid — the first offset [0,+1]
        'W........W',
        'W........W',
        'W........W',
        'WWWWWWWWWW',
      ],
      playerSpawn: { x: 5, y: 5 },
      spawnPoints: [{ x: 1, y: 1, weight: 1 }],
      barricades: [],
    });

    const world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(ItemStore);
    world.registerStore(LootContainerStore);
    const bus = new EventBus();
    const interact = { held: false };
    const system = new LootContainerSystem(
      tileMap, new ItemSpawnSystem(itemsConfig, tileMap, bus), () => interact.held, bus,
    );

    const player = world.createEntity();
    // Standing to the right of the container, on floor.
    world.addComponent(player, TransformStore, { x: centre(5), y: centre(4), rotation: 0 });
    world.addComponent(player, PlayerTagStore, { speed: 220 });
    const container = world.createEntity();
    world.addComponent(container, LootContainerStore, {
      tileX: 4, tileY: 4, furnitureType: 'ammo_crate', full: true,
    });

    interact.held = true;
    system.update(world);

    const [entry] = [...world.query(ItemStore, TransformStore)];
    expect(entry).toBeDefined();
    const transform = entry?.[2];
    const tileX = Math.floor((transform?.x ?? 0) / TILE_SIZE);
    const tileY = Math.floor((transform?.y ?? 0) / TILE_SIZE);
    expect(tileMap.isSolid(tileX, tileY)).toBe(false);
    // Neither the container's own tile nor the solid tile below it.
    expect([tileX, tileY]).not.toEqual([4, 4]);
    expect([tileX, tileY]).not.toEqual([4, 5]);
  });

  it('emits container:looted with the drop position', () => {
    const ctx = setup('weapon_rack');
    const seen = vi.fn();
    ctx.bus.on('container:looted', seen);

    pressE(ctx);

    expect(seen).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: ctx.container, furnitureType: 'weapon_rack' }),
    );
  });

  it('empties only one container per keypress', () => {
    const ctx = setup();
    const second = ctx.world.createEntity();
    ctx.world.addComponent(second, LootContainerStore, {
      tileX: 4, tileY: 5, furnitureType: 'supply_cabinet', full: true,
    });

    pressE(ctx);

    const stillFull = [...ctx.world.query(LootContainerStore)].filter(([, c]) => c.full);
    expect(stillFull).toHaveLength(1);
  });

  it('reset clears the key-edge state', () => {
    const ctx = setup();
    ctx.interact.held = true;
    ctx.system.update(ctx.world);
    expect(itemTypes(ctx.world)).toHaveLength(1);

    // Without reset, the still-held key would count as "already pressed".
    ctx.system.reset();
    const third = ctx.world.createEntity();
    ctx.world.addComponent(third, LootContainerStore, {
      tileX: 4, tileY: 3, furnitureType: 'ammo_crate', full: true,
    });
    ctx.system.update(ctx.world);

    expect(itemTypes(ctx.world)).toHaveLength(2);
  });
});

describe('lootable furniture set', () => {
  it('covers exactly the three intact container types', () => {
    expect([...LOOTABLE_FURNITURE]).toEqual(['ammo_crate', 'supply_cabinet', 'weapon_rack']);
  });

  it('leaves the deliberately broken crate as scenery', () => {
    // #565/#580 redrew `crate` as broken open so testers stop expecting loot.
    expect(isLootableFurniture('crate')).toBe(false);
  });

  it('has a non-empty loot table for every lootable type', () => {
    for (const type of LOOTABLE_FURNITURE) {
      expect(LOOT_TABLES[type].length).toBeGreaterThan(0);
    }
  });

  it('only references item types that exist in items.json', () => {
    for (const type of LOOTABLE_FURNITURE) {
      for (const item of LOOT_TABLES[type]) {
        expect(itemsConfig.types[item], `${type} → ${item}`).toBeDefined();
      }
    }
  });
});

import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { TileType } from '@shared/map/game-map-data';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DoorStore } from '../components/door';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { DoorDamageSystem } from './door-damage-system';

/** Create a 10x10 TileMap with a door tile at (5,5). */
function createTestMap(): TileMap {
  const terrain: string[] = [];
  for (let y = 0; y < 10; y++) {
    let row = '';
    for (let x = 0; x < 10; x++) {
      row += x === 5 && y === 5 ? 'D' : '.';
    }
    terrain.push(row);
  }
  return tileMapFromJSON({
    name: 'Test', width: 10, height: 10, terrain,
    playerSpawn: { x: 0, y: 0 }, spawnPoints: [], barricades: [],
    doors: [{ x: 5, y: 5 }],
  });
}

const ZOMBIE_DAMAGE = 10;
const ZOMBIE_SIZE = 12;
const ZOMBIE_ATTACK_COOLDOWN_MS = 1000;

describe('DoorDamageSystem', () => {
  let world: World;
  let tileMap: TileMap;
  let navGrid: NavGrid;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(HealthStore);
    world.registerStore(DoorStore);

    tileMap = createTestMap();
    navGrid = new NavGrid(10, 10);
    navGrid.setWalkable(5, 5, false);
    eventBus = new EventBus();
  });

  function createSystem(): DoorDamageSystem {
    const system = new DoorDamageSystem(tileMap, navGrid, eventBus);
    world.addSystem(system);
    return system;
  }

  function createZombie(wx: number, wy: number, isBoss = false): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: wx, y: wy, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, {
      speed: 80, damage: ZOMBIE_DAMAGE, size: ZOMBIE_SIZE,
      attackCooldownTimer: 0, attackCooldownMs: ZOMBIE_ATTACK_COOLDOWN_MS,
      explosionDamage: 0, explosionRadius: 0, stunTimer: 0, originalSpeed: 80, isBoss,
      zombieType: isBoss ? 'brute' : 'standard',
      lootValue: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  function createDoor(tileX: number, tileY: number, hp = 80): number {
    const entity = world.createEntity();
    world.addComponent(entity, DoorStore, {
      tileX, tileY, currentHp: hp, maxHp: hp, isOpen: false,
    });
    return entity;
  }

  /** Door world-center for tile (5,5). */
  const DOOR_WX = 5 * TILE_SIZE + TILE_SIZE / 2;
  const DOOR_WY = 5 * TILE_SIZE + TILE_SIZE / 2;

  it('deals damage to a closed door when zombie is adjacent', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY); // At door center
    const doorEntity = createDoor(5, 5, 80);

    world.update(16);

    expect(DoorStore.get(doorEntity)?.currentHp).toBe(80 - ZOMBIE_DAMAGE);
  });

  it('forces door open when HP reaches 0', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    const doorEntity = createDoor(5, 5, 5); // Low HP

    world.update(16);

    expect(DoorStore.get(doorEntity)?.isOpen).toBe(true);
    expect(DoorStore.get(doorEntity)?.currentHp).toBe(0);
  });

  it('updates TileMap tile to FLOOR when door forced open', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    createDoor(5, 5, 5);

    world.update(16);

    expect(tileMap.getTile(5, 5)).toBe(TileType.FLOOR);
  });

  it('marks NavGrid walkable when door forced open', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    createDoor(5, 5, 5);

    world.update(16);

    expect(navGrid.isWalkable(5, 5)).toBe(true);
  });

  it('emits door:stateChanged when door forced open', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    const doorEntity = createDoor(5, 5, 5);
    const handler = vi.fn();
    eventBus.on('door:stateChanged', handler);

    world.update(16);

    expect(handler).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith({
      entityId: doorEntity, tileX: 5, tileY: 5, isOpen: true,
    });
  });

  it('boss zombie instantly destroys the door', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY, true); // isBoss
    const doorEntity = createDoor(5, 5, 80);

    world.update(16);

    expect(DoorStore.get(doorEntity)?.isOpen).toBe(true);
    expect(DoorStore.get(doorEntity)?.currentHp).toBe(0);
  });

  it('does not damage door that is already open', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    const doorEntity = createDoor(5, 5, 80);

    // Manually open the door
    const door = DoorStore.get(doorEntity);
    if (door) door.isOpen = true;

    world.update(16);

    expect(DoorStore.get(doorEntity)?.currentHp).toBe(80); // Unchanged
  });

  it('does not damage door when zombie is out of range', () => {
    createSystem();
    createZombie(10, 10); // Far away from door at (176, 176)
    const doorEntity = createDoor(5, 5, 80);

    world.update(16);

    expect(DoorStore.get(doorEntity)?.currentHp).toBe(80);
  });

  it('respects hit cooldown — only one hit per DOOR_HIT_COOLDOWN_MS', () => {
    createSystem();
    createZombie(DOOR_WX, DOOR_WY);
    const doorEntity = createDoor(5, 5, 80);

    // First tick hits
    world.update(16);
    const hpAfterFirstHit = DoorStore.get(doorEntity)?.currentHp ?? 0;

    // Second tick (within cooldown) — no hit
    world.update(16);
    expect(DoorStore.get(doorEntity)?.currentHp).toBe(hpAfterFirstHit);
  });

  it('skips zombie that is on its own attack cooldown', () => {
    createSystem();
    const zombieEntity = createZombie(DOOR_WX, DOOR_WY);

    // Put zombie on attack cooldown
    const tag = ZombieTagStore.get(zombieEntity);
    if (tag) tag.attackCooldownTimer = 500;

    const doorEntity = createDoor(5, 5, 80);

    world.update(16);

    expect(DoorStore.get(doorEntity)?.currentHp).toBe(80); // No damage
  });
});

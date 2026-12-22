import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DoorStore } from '../components/door';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';

import { DoorInteractionSystem } from './door-interaction-system';

/** Create a 10x10 TileMap with a door tile at (5,5). */
function createTestMap(): TileMap {
  const terrain: string[] = [];
  for (let y = 0; y < 10; y++) {
    let row = '';
    for (let x = 0; x < 10; x++) {
      if (x === 5 && y === 5) row += 'D';
      else row += '.';
    }
    terrain.push(row);
  }
  return tileMapFromJSON({
    name: 'Test',
    width: 10,
    height: 10,
    terrain,
    playerSpawn: { x: 0, y: 0 },
    spawnPoints: [],
    barricades: [],
    doors: [{ x: 5, y: 5 }],
  });
}

describe('DoorInteractionSystem', () => {
  let world: World;
  let tileMap: TileMap;
  let navGrid: NavGrid;
  let eventBus: EventBus;
  let interactPressed: boolean;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(DoorStore);

    tileMap = createTestMap();
    navGrid = new NavGrid(10, 10);
    // Mark door tile as non-walkable (closed)
    navGrid.setWalkable(5, 5, false);

    eventBus = new EventBus();
    interactPressed = false;
  });

  function createSystem(): DoorInteractionSystem {
    const system = new DoorInteractionSystem(tileMap, navGrid, () => interactPressed, eventBus);
    world.addSystem(system);
    return system;
  }

  function createPlayer(wx: number, wy: number): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: wx, y: wy, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    return entity;
  }

  function createDoor(tileX: number, tileY: number): number {
    const entity = world.createEntity();
    world.addComponent(entity, DoorStore, {
      tileX, tileY, currentHp: 80, maxHp: 80, isOpen: false,
    });
    return entity;
  }

  it('opens a closed door when player presses E within range', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    const doorWy = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, doorWy); // Same tile center — range 0
    const doorEntity = createDoor(5, 5);

    interactPressed = true;
    world.update(16);

    const door = DoorStore.get(doorEntity);
    expect(door?.isOpen).toBe(true);
  });

  it('sets tile to FLOOR when door is opened', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    createDoor(5, 5);

    interactPressed = true;
    world.update(16);

    expect(tileMap.isWalkable(5, 5)).toBe(true);
  });

  it('marks NavGrid tile walkable when door opens', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    createDoor(5, 5);

    interactPressed = true;
    world.update(16);

    expect(navGrid.isWalkable(5, 5)).toBe(true);
  });

  it('emits door:stateChanged event on open', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    const doorEntity = createDoor(5, 5);

    const handler = vi.fn();
    eventBus.on('door:stateChanged', handler);

    interactPressed = true;
    world.update(16);

    expect(handler).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith({
      entityId: doorEntity,
      tileX: 5,
      tileY: 5,
      isOpen: true,
    });
  });

  it('toggles door closed again on second E press', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    const doorEntity = createDoor(5, 5);

    // First press — open
    interactPressed = true;
    world.update(16);
    expect(DoorStore.get(doorEntity)?.isOpen).toBe(true);

    // Release + re-press
    interactPressed = false;
    world.update(16);
    interactPressed = true;
    world.update(16);

    expect(DoorStore.get(doorEntity)?.isOpen).toBe(false);
    expect(tileMap.isWalkable(5, 5)).toBe(false);
    expect(navGrid.isWalkable(5, 5)).toBe(false);
  });

  it('does NOT open door when player is out of range', () => {
    createSystem();
    // Door at tile (5,5) = world center (176, 176). Place player far away.
    createPlayer(10, 10); // ~235px away — beyond 64px range
    const doorEntity = createDoor(5, 5);

    interactPressed = true;
    world.update(16);

    expect(DoorStore.get(doorEntity)?.isOpen).toBe(false);
  });

  it('does not toggle while E key is held (key-down edge detection)', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    const doorEntity = createDoor(5, 5);

    // Hold E for 3 ticks
    interactPressed = true;
    world.update(16);
    world.update(16);
    world.update(16);

    // Door should only have opened once
    expect(DoorStore.get(doorEntity)?.isOpen).toBe(true);
  });

  it('does nothing when no doors are present', () => {
    createSystem();
    createPlayer(5 * TILE_SIZE + TILE_SIZE / 2, 5 * TILE_SIZE + TILE_SIZE / 2);
    // No door entity created

    const handler = vi.fn();
    eventBus.on('door:stateChanged', handler);

    interactPressed = true;
    world.update(16);

    expect(handler).not.toHaveBeenCalled();
  });

  it('does nothing when E key is not pressed', () => {
    createSystem();
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    const doorEntity = createDoor(5, 5);

    interactPressed = false;
    world.update(16);

    expect(DoorStore.get(doorEntity)?.isOpen).toBe(false);
  });

  it('reset() clears interactHeld flag', () => {
    const sys = createSystem();
    // Simulate held state by pressing E
    interactPressed = true;
    const doorWx = 5 * TILE_SIZE + TILE_SIZE / 2;
    createPlayer(doorWx, 5 * TILE_SIZE + TILE_SIZE / 2);
    createDoor(5, 5);
    world.update(16);

    // interactHeld is now true — next E press without release would be ignored
    sys.reset();

    // After reset, interactHeld is false — next E press should work
    const sys2 = sys as unknown as { interactHeld: boolean };
    expect(sys2.interactHeld).toBe(false);
  });
});

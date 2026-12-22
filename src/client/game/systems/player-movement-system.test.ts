import { TILE_SIZE, TICK_DURATION } from '@shared/constants';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import type { Transform } from '@shared/game/components/transform';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it } from 'vitest';

import type { InputManager, Vec2 } from '../../input/input-manager';
import type { Camera } from '../camera';

import { PlayerMovementSystem } from './player-movement-system';

// ── Helpers ──

interface MockInputConfig {
  keys?: Set<string>;
  mouseX?: number;
  mouseY?: number;
}

function createMockInput(config: MockInputConfig = {}): InputManager {
  const keys = config.keys ?? new Set<string>();
  const mousePos: Vec2 = { x: config.mouseX ?? 0, y: config.mouseY ?? 0 };

  return {
    isKeyDown: (key: string) => keys.has(key),
    get mousePosition() {
      return mousePos;
    },
    update: () => {},
    enabled: true,
  } as unknown as InputManager;
}

/** Create a TileMap for collision tests. */
function createTestTileMap(
  width: number,
  height: number,
  walls: Array<[number, number]>,
): TileMap {
  const wallSet = new Set(walls.map(([x, y]) => String(x) + ',' + String(y)));
  const terrain: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      row += wallSet.has(String(x) + ',' + String(y)) ? 'W' : '.';
    }
    terrain.push(row);
  }
  return tileMapFromJSON({
    name: 'Test',
    width,
    height,
    terrain,
    playerSpawn: { x: 0, y: 0 },
    spawnPoints: [],
    barricades: [],
  });
}

function setupWorld(
  input: InputManager,
  options: {
    mapWidth?: number;
    mapHeight?: number;
    playerRadius?: number;
    tileMap?: TileMap;
  } = {},
): { world: World; system: PlayerMovementSystem; camera: Camera } {
  const mapWidth = options.mapWidth ?? 1000;
  const mapHeight = options.mapHeight ?? 1000;
  const playerRadius = options.playerRadius ?? 16;

  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);

  // Camera at map center, viewport = map size (screen coords = world coords)
  const camera: Camera = { x: mapWidth / 2, y: mapHeight / 2 };
  const system = new PlayerMovementSystem(
    input,
    camera,
    mapWidth,
    mapHeight,
    playerRadius,
    mapWidth,
    mapHeight,
    options.tileMap,
  );
  world.addSystem(system);

  return { world, system, camera };
}

function createTestPlayer(world: World, x: number, y: number, speed = 200): number {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed });
  return entity;
}

function getTransform(entity: number): Transform {
  const t = TransformStore.get(entity);
  expect(t).toBeDefined();
  return t as Transform;
}

// ── Tests ──

describe('PlayerMovementSystem', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  describe('cardinal movement', () => {
    it('moves up when W is pressed', () => {
      const input = createMockInput({ keys: new Set(['w']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBe(500);
      expect(t.y).toBeLessThan(500);
    });

    it('moves down when S is pressed', () => {
      const input = createMockInput({ keys: new Set(['s']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBe(500);
      expect(t.y).toBeGreaterThan(500);
    });

    it('moves left when A is pressed', () => {
      const input = createMockInput({ keys: new Set(['a']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeLessThan(500);
      expect(t.y).toBe(500);
    });

    it('moves right when D is pressed', () => {
      const input = createMockInput({ keys: new Set(['d']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeGreaterThan(500);
      expect(t.y).toBe(500);
    });

    it('reaches near-full speed after acceleration ramp (~240ms)', () => {
      const speed = 200;
      const input = createMockInput({ keys: new Set(['d']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500, speed);

      // Run enough ticks to reach ~95% of max speed (3 * ACCEL_TAU = 240ms ~ 15 ticks)
      const ticksForRamp = 15;
      for (let i = 0; i < ticksForRamp; i++) {
        world.update(TICK_DURATION);
      }

      const t = getTransform(entity);
      // Player should have moved significantly
      expect(t.x).toBeGreaterThan(500);
      // After 15 ticks, per-tick displacement should be near full speed
      const prevX = t.x;
      world.update(TICK_DURATION);
      const perTickDelta = getTransform(entity).x - prevX;
      const fullSpeedDelta = speed * (TICK_DURATION / 1000);
      expect(perTickDelta).toBeGreaterThan(fullSpeedDelta * 0.9);
    });

    it('first tick is slower than full speed (acceleration ramp)', () => {
      const speed = 200;
      const input = createMockInput({ keys: new Set(['d']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500, speed);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      const fullSpeedDelta = speed * (TICK_DURATION / 1000);
      // With acceleration, first-tick displacement is less than full speed
      expect(t.x - 500).toBeGreaterThan(0);
      expect(t.x - 500).toBeLessThan(fullSpeedDelta);
    });
  });

  describe('diagonal movement normalization', () => {
    it('normalizes W+D so diagonal speed equals cardinal speed', () => {
      const speed = 200;

      // Run multiple ticks so acceleration ramp reaches near-full speed
      const ticks = 15;

      const inputCardinal = createMockInput({ keys: new Set(['d']) });
      const { world: w1 } = setupWorld(inputCardinal);
      const eCardinal = createTestPlayer(w1, 500, 500, speed);
      for (let i = 0; i < ticks; i++) w1.update(TICK_DURATION);
      const cardinalDist = getTransform(eCardinal).x - 500;

      resetAllComponentStores();

      const inputDiag = createMockInput({ keys: new Set(['w', 'd']) });
      const { world: w2 } = setupWorld(inputDiag);
      const eDiag = createTestPlayer(w2, 500, 500, speed);
      for (let i = 0; i < ticks; i++) w2.update(TICK_DURATION);
      const diagT = getTransform(eDiag);
      const diagDx = diagT.x - 500;
      const diagDy = 500 - diagT.y;
      const diagDist = Math.sqrt(diagDx * diagDx + diagDy * diagDy);

      // Diagonal total distance should match cardinal total distance
      expect(diagDist).toBeCloseTo(cardinalDist, 1);
    });
  });

  describe('no momentum', () => {
    it('does not move when no keys are pressed', () => {
      const input = createMockInput({ keys: new Set() });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBe(500);
      expect(t.y).toBe(500);
    });

    it('stops immediately when all 4 direction keys cancel out', () => {
      const input = createMockInput({ keys: new Set(['w', 'a', 's', 'd']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBe(500);
      expect(t.y).toBe(500);
    });

    it('W+S cancel out vertically, A still moves left', () => {
      const input = createMockInput({ keys: new Set(['w', 's', 'a']) });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeLessThan(500);
      expect(t.y).toBe(500);
    });
  });

  describe('map boundary clamping', () => {
    it('clamps player to left boundary', () => {
      const playerRadius = 16;
      const input = createMockInput({ keys: new Set(['a']) });
      const { world } = setupWorld(input, { mapWidth: 1000, mapHeight: 1000, playerRadius });
      const entity = createTestPlayer(world, playerRadius, 500, 10000);

      world.update(TICK_DURATION);

      expect(getTransform(entity).x).toBe(playerRadius);
    });

    it('clamps player to right boundary', () => {
      const playerRadius = 16;
      const mapWidth = 1000;
      const input = createMockInput({ keys: new Set(['d']) });
      const { world } = setupWorld(input, { mapWidth, mapHeight: 1000, playerRadius });
      const entity = createTestPlayer(world, mapWidth - playerRadius, 500, 10000);

      world.update(TICK_DURATION);

      expect(getTransform(entity).x).toBe(mapWidth - playerRadius);
    });

    it('clamps player to top boundary', () => {
      const playerRadius = 16;
      const input = createMockInput({ keys: new Set(['w']) });
      const { world } = setupWorld(input, { mapWidth: 1000, mapHeight: 1000, playerRadius });
      const entity = createTestPlayer(world, 500, playerRadius, 10000);

      world.update(TICK_DURATION);

      expect(getTransform(entity).y).toBe(playerRadius);
    });

    it('clamps player to bottom boundary', () => {
      const playerRadius = 16;
      const mapHeight = 1000;
      const input = createMockInput({ keys: new Set(['s']) });
      const { world } = setupWorld(input, { mapWidth: 1000, mapHeight, playerRadius });
      const entity = createTestPlayer(world, 500, mapHeight - playerRadius, 10000);

      world.update(TICK_DURATION);

      expect(getTransform(entity).y).toBe(mapHeight - playerRadius);
    });
  });

  describe('tile-based wall collision', () => {
    it('stops player when moving into wall tile', () => {
      const playerRadius = 16;
      // Wall tiles at row 6, columns 10-20
      const walls: Array<[number, number]> = [];
      for (let x = 10; x <= 20; x++) walls.push([x, 6]);
      const tileMap = createTestTileMap(32, 32, walls);

      const input = createMockInput({ keys: new Set(['w']) });
      const { world } = setupWorld(input, { mapWidth: 1024, mapHeight: 1024, playerRadius, tileMap });
      // Wall bottom edge = (6+1)*32 = 224. Player stops at 224 + 16 = 240.
      const entity = createTestPlayer(world, 15 * TILE_SIZE + 16, 242, 200);

      // Run multiple ticks so acceleration ramp pushes player into wall
      for (let i = 0; i < 10; i++) world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.y).toBeCloseTo(240, 0);
    });

    it('slides along horizontal wall when moving diagonally (W+D)', () => {
      const playerRadius = 16;
      const walls: Array<[number, number]> = [];
      for (let x = 10; x <= 20; x++) walls.push([x, 6]);
      const tileMap = createTestTileMap(32, 32, walls);

      const input = createMockInput({ keys: new Set(['w', 'd']) });
      const { world } = setupWorld(input, { mapWidth: 1024, mapHeight: 1024, playerRadius, tileMap });
      const startX = 15 * TILE_SIZE + 16;
      const entity = createTestPlayer(world, startX, 242, 200);

      // Run multiple ticks so acceleration pushes player into wall
      for (let i = 0; i < 10; i++) world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeGreaterThan(startX); // Sliding right
      expect(t.y).toBeCloseTo(240, 0); // Blocked by wall
    });

    it('slides along vertical wall when moving diagonally (W+D)', () => {
      const playerRadius = 16;
      const walls: Array<[number, number]> = [];
      for (let y = 5; y <= 15; y++) walls.push([18, y]);
      const tileMap = createTestTileMap(32, 32, walls);

      const input = createMockInput({ keys: new Set(['w', 'd']) });
      const { world } = setupWorld(input, { mapWidth: 1024, mapHeight: 1024, playerRadius, tileMap });
      // Wall left = 18*32 = 576. Player stops at 576 - 16 = 560.
      const startY = 10 * TILE_SIZE + 16;
      const entity = createTestPlayer(world, 558, startY, 200);

      // Run multiple ticks so acceleration pushes player into wall
      for (let i = 0; i < 10; i++) world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeCloseTo(560, 0); // Blocked by wall
      expect(t.y).toBeLessThan(startY); // Sliding up
    });

    it('blocks player in corner', () => {
      const playerRadius = 16;
      const walls: Array<[number, number]> = [];
      for (let x = 10; x <= 20; x++) walls.push([x, 6]);
      for (let y = 7; y <= 15; y++) walls.push([18, y]);
      const tileMap = createTestTileMap(32, 32, walls);

      const input = createMockInput({ keys: new Set(['w', 'd']) });
      const { world } = setupWorld(input, { mapWidth: 1024, mapHeight: 1024, playerRadius, tileMap });
      const entity = createTestPlayer(world, 558, 242, 200);

      // Run multiple ticks so acceleration pushes player into corner
      for (let i = 0; i < 10; i++) world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.x).toBeCloseTo(560, 0); // Vertical wall
      expect(t.y).toBeCloseTo(240, 0); // Horizontal wall
    });

    it('passes through gap matching player diameter', () => {
      const playerRadius = 16;
      const walls: Array<[number, number]> = [];
      for (let y = 5; y <= 15; y++) { walls.push([14, y]); walls.push([16, y]); }
      const tileMap = createTestTileMap(32, 32, walls);

      const input = createMockInput({ keys: new Set(['w']) });
      const { world } = setupWorld(input, { mapWidth: 1024, mapHeight: 1024, playerRadius, tileMap });
      const gapCenter = 15 * TILE_SIZE + 16;
      const entity = createTestPlayer(world, gapCenter, 10 * TILE_SIZE + 16);

      world.update(TICK_DURATION);

      const t = getTransform(entity);
      expect(t.y).toBeLessThan(10 * TILE_SIZE + 16); // Moved through
      expect(t.x).toBe(gapCenter); // Stays centered
    });
  });

  describe('aiming (mouse rotation)', () => {
    it('rotates toward mouse to the right', () => {
      const input = createMockInput({ mouseX: 600, mouseY: 500 });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      expect(getTransform(entity).rotation).toBeCloseTo(0, 1);
    });

    it('rotates toward mouse below', () => {
      const input = createMockInput({ mouseX: 500, mouseY: 600 });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      expect(getTransform(entity).rotation).toBeCloseTo(Math.PI / 2, 1);
    });

    it('rotates toward mouse to the left', () => {
      const input = createMockInput({ mouseX: 400, mouseY: 500 });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);

      world.update(TICK_DURATION);

      expect(Math.abs(getTransform(entity).rotation)).toBeCloseTo(Math.PI, 1);
    });

    it('does not rotate when mouse is on player', () => {
      const input = createMockInput({ mouseX: 500, mouseY: 500 });
      const { world } = setupWorld(input);
      const entity = createTestPlayer(world, 500, 500);
      getTransform(entity).rotation = 1.5;

      world.update(TICK_DURATION);

      expect(getTransform(entity).rotation).toBe(1.5);
    });
  });

  describe('setMapBounds', () => {
    it('updates map bounds for clamping', () => {
      const playerRadius = 16;
      const input = createMockInput({ keys: new Set(['d']) });
      const { world, system } = setupWorld(input, { mapWidth: 200, mapHeight: 200, playerRadius });
      const entity = createTestPlayer(world, 180, 100, 10000);

      world.update(TICK_DURATION);
      expect(getTransform(entity).x).toBe(200 - playerRadius);

      system.setMapBounds(500, 500);
      getTransform(entity).x = 300;
      world.update(TICK_DURATION);
      expect(getTransform(entity).x).toBeGreaterThan(300);
    });
  });
});

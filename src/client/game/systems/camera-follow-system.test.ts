import { TICK_DURATION } from '@shared/constants';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Camera } from '../camera';

import { CameraFollowSystem } from './camera-follow-system';

// ── Helpers ──

function setupCamera(
  lerpFactor = 0.1,
  mapWidth = 2000,
  mapHeight = 1500,
  viewportWidth = 800,
  viewportHeight = 600,
  lookAheadFactor = 0,
  mousePosition: { x: number; y: number } = { x: viewportWidth / 2, y: viewportHeight / 2 },
): { world: World; camera: Camera; system: CameraFollowSystem } {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);

  const camera: Camera = { x: mapWidth / 2, y: mapHeight / 2 };
  const system = new CameraFollowSystem(
    camera,
    lerpFactor,
    lookAheadFactor,
    () => mousePosition,
    mapWidth,
    mapHeight,
    viewportWidth,
    viewportHeight,
  );
  world.addSystem(system);

  return { world, camera, system };
}

function createTestPlayer(world: World, x: number, y: number): number {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed: 200 });
  return entity;
}

// ── Tests ──

describe('CameraFollowSystem', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  describe('lerp following', () => {
    it('moves camera toward player position', () => {
      const { world, camera } = setupCamera(0.1, 2000, 1500, 800, 600);
      // Camera starts at map center (1000, 750)
      // Player is offset from center
      createTestPlayer(world, 1200, 750);

      world.update(TICK_DURATION);

      // Camera should have moved toward player (lerp 10%)
      expect(camera.x).toBeGreaterThan(1000);
      expect(camera.x).toBeLessThan(1200);
      expect(camera.x).toBeCloseTo(1000 + (1200 - 1000) * 0.1, 5);
    });

    it('converges to player position over multiple ticks', () => {
      const { world, camera } = setupCamera(0.1, 2000, 1500, 800, 600);
      createTestPlayer(world, 1200, 750);

      // Run many ticks
      for (let i = 0; i < 100; i++) {
        world.update(TICK_DURATION);
      }

      // Should have converged very close to player
      expect(camera.x).toBeCloseTo(1200, 0);
      expect(camera.y).toBeCloseTo(750, 0);
    });

    it('uses configurable lerp factor', () => {
      const { world: w1, camera: c1 } = setupCamera(0.1, 2000, 1500, 800, 600);
      createTestPlayer(w1, 1200, 750);
      w1.update(TICK_DURATION);
      const slowDist = c1.x - 1000;

      resetAllComponentStores();

      const { world: w2, camera: c2 } = setupCamera(0.5, 2000, 1500, 800, 600);
      createTestPlayer(w2, 1200, 750);
      w2.update(TICK_DURATION);
      const fastDist = c2.x - 1000;

      // Higher lerp factor = faster camera movement
      expect(fastDist).toBeGreaterThan(slowDist);
    });
  });

  describe('map edge clamping', () => {
    it('clamps camera so viewport does not show past left edge', () => {
      const viewportWidth = 800;
      const { world, camera } = setupCamera(1.0, 2000, 1500, viewportWidth, 600);
      // Player near left edge
      createTestPlayer(world, 100, 750);

      world.update(TICK_DURATION);

      // Camera x should be at minimum halfViewport
      expect(camera.x).toBe(viewportWidth / 2);
    });

    it('clamps camera so viewport does not show past right edge', () => {
      const mapWidth = 2000;
      const viewportWidth = 800;
      const { world, camera } = setupCamera(1.0, mapWidth, 1500, viewportWidth, 600);
      // Player near right edge
      createTestPlayer(world, 1900, 750);

      world.update(TICK_DURATION);

      expect(camera.x).toBe(mapWidth - viewportWidth / 2);
    });

    it('clamps camera so viewport does not show past top edge', () => {
      const viewportHeight = 600;
      const { world, camera } = setupCamera(1.0, 2000, 1500, 800, viewportHeight);
      // Player near top edge
      createTestPlayer(world, 1000, 100);

      world.update(TICK_DURATION);

      expect(camera.y).toBe(viewportHeight / 2);
    });

    it('clamps camera so viewport does not show past bottom edge', () => {
      const mapHeight = 1500;
      const viewportHeight = 600;
      const { world, camera } = setupCamera(1.0, 2000, mapHeight, 800, viewportHeight);
      // Player near bottom edge
      createTestPlayer(world, 1000, 1400);

      world.update(TICK_DURATION);

      expect(camera.y).toBe(mapHeight - viewportHeight / 2);
    });

    it('centers camera when map is smaller than viewport', () => {
      const mapWidth = 400;
      const mapHeight = 300;
      const { world, camera } = setupCamera(1.0, mapWidth, mapHeight, 800, 600);
      createTestPlayer(world, 200, 150);

      world.update(TICK_DURATION);

      expect(camera.x).toBe(mapWidth / 2);
      expect(camera.y).toBe(mapHeight / 2);
    });
  });

  describe('look-ahead', () => {
    it('offsets camera target toward mouse direction', () => {
      const viewportWidth = 800;
      const viewportHeight = 600;
      // Mouse at right side of screen (200px right of center)
      const mousePos = { x: 600, y: 300 };
      const { world, camera } = setupCamera(
        1.0, 2000, 1500, viewportWidth, viewportHeight, 0.2, mousePos,
      );
      createTestPlayer(world, 1000, 750);

      world.update(TICK_DURATION);

      // Target = player.x + (600 - 400) * 0.2 = 1000 + 40 = 1040
      // With lerp 1.0, camera should snap to 1040
      expect(camera.x).toBeCloseTo(1040, 0);
      expect(camera.y).toBeCloseTo(750, 0); // Mouse Y is at center, no offset
    });

    it('no offset when lookAheadFactor is 0', () => {
      const mousePos = { x: 800, y: 600 }; // far from center
      const { world, camera } = setupCamera(
        1.0, 2000, 1500, 800, 600, 0, mousePos,
      );
      createTestPlayer(world, 1000, 750);

      world.update(TICK_DURATION);

      expect(camera.x).toBeCloseTo(1000, 0);
      expect(camera.y).toBeCloseTo(750, 0);
    });

    it('look-ahead is still clamped to map bounds', () => {
      // Mouse far right, player near right edge
      const mousePos = { x: 800, y: 300 };
      const { world, camera } = setupCamera(
        1.0, 2000, 1500, 800, 600, 0.5, mousePos,
      );
      createTestPlayer(world, 1900, 750);

      world.update(TICK_DURATION);

      // Should be clamped to mapWidth - halfViewport = 2000 - 400 = 1600
      expect(camera.x).toBe(1600);
    });
  });

  describe('setViewport', () => {
    it('updates viewport dimensions for clamping', () => {
      const { world, camera, system } = setupCamera(1.0, 2000, 1500, 800, 600);
      createTestPlayer(world, 100, 750);

      world.update(TICK_DURATION);
      expect(camera.x).toBe(400); // 800/2

      // Shrink viewport
      system.setViewport(400, 300);
      world.update(TICK_DURATION);
      expect(camera.x).toBe(200); // 400/2 = smaller clamp
    });
  });
});

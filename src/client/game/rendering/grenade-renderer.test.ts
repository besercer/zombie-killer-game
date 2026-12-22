import { GrenadeStore } from '@shared/game/components/grenade';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { describe, expect, it, vi } from 'vitest';

// Minimal PixiJS mock for headless tests
vi.mock('pixi.js', () => {
  class MockGraphics {
    x = 0;
    y = 0;
    visible = true;
    clear = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    destroy = vi.fn();
  }
  return { Graphics: MockGraphics };
});

import { GrenadeRenderer } from './grenade-renderer';

function makeContainerMock() {
  return {
    addChild: vi.fn(),
    removeChild: vi.fn(),
  };
}

describe('GrenadeRenderer', () => {
  function setup() {
    resetAllComponentStores();
    const world = new World();
    world.registerStore(GrenadeStore);
    world.registerStore(TransformStore);
    const container = makeContainerMock();
    const renderer = new GrenadeRenderer(container as never, world);
    return { world, container, renderer };
  }

  describe('landing marker', () => {
    it('is hidden when visible=false', () => {
      const { renderer } = setup();
      renderer.updateLandingMarker(100, 100, 200, 100, 300, false);
      const marker = (renderer as unknown as { landingMarker: { visible: boolean } }).landingMarker;
      expect(marker.visible).toBe(false);
    });

    it('is shown when visible=true', () => {
      const { renderer } = setup();
      renderer.updateLandingMarker(100, 100, 200, 100, 300, true);
      const marker = (renderer as unknown as { landingMarker: { visible: boolean } }).landingMarker;
      expect(marker.visible).toBe(true);
    });

    it('positions marker at throwRange distance from player toward mouse', () => {
      const { renderer } = setup();
      // Mouse is directly to the right of the player
      renderer.updateLandingMarker(100, 100, 500, 100, 300, true);
      const marker = (renderer as unknown as { landingMarker: { x: number; y: number; visible: boolean } }).landingMarker;
      // Landing position: 100 + cos(0) * 300 = 400, 100 + sin(0) * 300 = 100
      expect(marker.x).toBeCloseTo(400);
      expect(marker.y).toBeCloseTo(100);
    });

    it('calculates correct position for diagonal aim', () => {
      const { renderer } = setup();
      // Mouse is at 45 degrees from player
      renderer.updateLandingMarker(0, 0, 100, 100, 200, true);
      const marker = (renderer as unknown as { landingMarker: { x: number; y: number } }).landingMarker;
      // angle = atan2(100, 100) = π/4
      // landX = cos(π/4) * 200 ≈ 141.42
      // landY = sin(π/4) * 200 ≈ 141.42
      expect(marker.x).toBeCloseTo(141.42, 0);
      expect(marker.y).toBeCloseTo(141.42, 0);
    });

    it('draws circle ring and center dot on marker', () => {
      const { renderer } = setup();
      renderer.updateLandingMarker(100, 100, 200, 100, 300, true);
      const marker = (renderer as unknown as { landingMarker: { circle: ReturnType<typeof vi.fn>; moveTo: ReturnType<typeof vi.fn> } }).landingMarker;
      // Outer ring + center dot = 2 circle calls, no crosshair tick lines
      expect(marker.circle.mock.calls.length).toBe(2);
      expect(marker.moveTo.mock.calls.length).toBe(0);
    });
  });

  describe('in-flight landing dots', () => {
    it('shows landing dot for airborne grenade', () => {
      const { world, renderer } = setup();
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, { x: 100, y: 100, rotation: 0 });
      world.addComponent(entity, GrenadeStore, {
        vx: 400, vy: 0, distanceTraveled: 100, maxRange: 300,
        fuseTimer: 1000, landed: false, explosionRadius: 128, maxDamage: 200, ownerId: 0,
      });

      renderer.update();

      // Should have created a flight marker for this entity
      const flightMarkers = (renderer as unknown as { flightMarkers: Map<number, unknown> }).flightMarkers;
      expect(flightMarkers.size).toBe(1);
    });

    it('does not show landing dot for landed grenade', () => {
      const { world, renderer } = setup();
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, { x: 100, y: 100, rotation: 0 });
      world.addComponent(entity, GrenadeStore, {
        vx: 0, vy: 0, distanceTraveled: 300, maxRange: 300,
        fuseTimer: 500, landed: true, explosionRadius: 128, maxDamage: 200, ownerId: 0,
      });

      renderer.update();

      const flightMarkers = (renderer as unknown as { flightMarkers: Map<number, unknown> }).flightMarkers;
      expect(flightMarkers.size).toBe(0);
    });
  });

  describe('cleanup', () => {
    it('removes sprites when grenade entity is destroyed', () => {
      const { world, container, renderer } = setup();
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, { x: 100, y: 100, rotation: 0 });
      world.addComponent(entity, GrenadeStore, {
        vx: 0, vy: 0, distanceTraveled: 300, maxRange: 300,
        fuseTimer: 500, landed: true, explosionRadius: 128, maxDamage: 200, ownerId: 0,
      });

      renderer.update();
      expect(container.addChild).toHaveBeenCalled();

      // Destroy entity (deferred), flush via world.update(), then render
      world.destroyEntity(entity);
      world.update(0);
      renderer.update();

      expect(container.removeChild).toHaveBeenCalled();
    });

    it('destroy() cleans up all resources', () => {
      const { renderer } = setup();
      // Should not throw
      expect(() => { renderer.destroy(); }).not.toThrow();
    });
  });
});

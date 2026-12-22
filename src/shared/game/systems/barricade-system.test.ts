import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BarricadeStore } from '../components/barricade';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';

import { BarricadeSystem } from './barricade-system';

// Minimal mock InputManager
function createMockInput(keysDown: Set<string> = new Set()): {
  isKeyDown: (key: string) => boolean;
  isKeyJustDown: (key: string) => boolean;
  isKeyJustUp: (key: string) => boolean;
  mousePosition: { x: number; y: number };
  update: () => void;
} {
  return {
    isKeyDown: (key: string) => keysDown.has(key),
    isKeyJustDown: () => false,
    isKeyJustUp: () => false,
    mousePosition: { x: 0, y: 0 },
    update: () => {},
  };
}

const REPAIR_RATE = 20; // HP/s
const INTERACTION_RANGE = 64; // px

describe('BarricadeSystem', () => {
  let world: World;
  let keysDown: Set<string>;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(BarricadeStore);

    keysDown = new Set();
    eventBus = new EventBus();
  });

  function createSystem(): BarricadeSystem {
    const input = createMockInput(keysDown);
    const system = new BarricadeSystem(
      input as never, REPAIR_RATE, INTERACTION_RANGE, eventBus,
    );
    world.addSystem(system);
    return system;
  }

  function createBarricade(tileX: number, tileY: number, hp = 200): number {
    const entity = world.createEntity();
    const wx = tileX * TILE_SIZE + TILE_SIZE / 2;
    const wy = tileY * TILE_SIZE + TILE_SIZE / 2;
    world.addComponent(entity, TransformStore, { x: wx, y: wy, rotation: 0 });
    world.addComponent(entity, BarricadeStore, {
      tileX, tileY, currentHp: hp, maxHp: 200, destroyed: false,
    });
    return entity;
  }

  function createPlayer(x: number, y: number): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  // ── Destruction ──

  describe('destruction', () => {
    it('marks barricade as destroyed when HP reaches 0', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 0); // Already at 0 HP

      world.update(16);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.destroyed).toBe(true);
    });

    it('does not mark barricade as destroyed with positive HP', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 100);

      world.update(16);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.destroyed).toBe(false);
    });

    it('emits barricade:stateChanged event on destruction', () => {
      createSystem();
      const callback = vi.fn();
      eventBus.on('barricade:stateChanged', callback);

      const barricadeId = createBarricade(3, 3, 0);

      world.update(16);

      expect(callback).toHaveBeenCalledWith({
        entityId: barricadeId,
        tileX: 3,
        tileY: 3,
        destroyed: true,
      });
    });

    it('only emits destroyed event once (no re-trigger)', () => {
      createSystem();
      const callback = vi.fn();
      eventBus.on('barricade:stateChanged', callback);

      createBarricade(3, 3, 0);

      world.update(16);
      world.update(16);
      world.update(16);

      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  // ── Repair ──

  describe('repair', () => {
    it('repairs destroyed barricade when player holds E in range', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 0);
      world.update(16); // detect destroyed state

      // Place player in range (center of tile 3,3 = 112, 112)
      createPlayer(112, 112);
      keysDown.add('e');

      // Repair for 1 second = 20 HP
      world.update(1000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBeGreaterThan(0);
      // System should flip destroyed back to false
      expect(barricade?.destroyed).toBe(false);
    });

    it('does not repair when E is not held', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 0);
      world.update(16);

      createPlayer(112, 112);
      // E not pressed

      world.update(1000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(0);
    });

    it('does not repair when player is out of range', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 0);
      world.update(16);

      // Player far away
      createPlayer(500, 500);
      keysDown.add('e');

      world.update(1000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(0);
    });

    it('caps repair at maxHp', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 100); // Damaged but not destroyed

      createPlayer(112, 112);
      keysDown.add('e');

      // Repair for 10 seconds (200 HP worth, but cap is 200)
      world.update(10000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(200);
    });

    it('emits barricade:stateChanged event on rebuild', () => {
      createSystem();
      const callback = vi.fn();
      eventBus.on('barricade:stateChanged', callback);

      createBarricade(3, 3, 0);
      world.update(16); // destroy
      callback.mockClear();

      createPlayer(112, 112);
      keysDown.add('e');
      world.update(1000); // repair

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ tileX: 3, tileY: 3, destroyed: false }),
      );
    });

    it('does not repair fully healed barricade', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 200); // Full HP

      createPlayer(112, 112);
      keysDown.add('e');

      world.update(1000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(200);
    });

    it('dead player cannot repair', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 0);
      world.update(16); // destroy

      const playerId = createPlayer(112, 112);
      const health = HealthStore.get(playerId);
      if (health) health.current = 0;
      keysDown.add('e');

      world.update(1000);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBe(0);
    });
  });

  // ── External Damage ──

  describe('external damage', () => {
    it('marks barricade destroyed when HP reduced externally to 0', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 200);

      const barricade = BarricadeStore.get(barricadeId);
      if (barricade) barricade.currentHp = 0;

      world.update(16);

      expect(BarricadeStore.get(barricadeId)?.destroyed).toBe(true);
    });

    it('marks barricade destroyed when HP driven below 0', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 50);

      const barricade = BarricadeStore.get(barricadeId);
      if (barricade) barricade.currentHp -= 30; // Source 1
      if (barricade) barricade.currentHp -= 25; // Source 2 → below 0

      world.update(16);

      expect(BarricadeStore.get(barricadeId)?.destroyed).toBe(true);
    });

    it('repair during damage results in net HP change', () => {
      createSystem();
      const barricadeId = createBarricade(3, 3, 100); // Damaged

      createPlayer(112, 112);
      keysDown.add('e');

      // Repair for 500ms = 10 HP
      world.update(500);

      const barricade = BarricadeStore.get(barricadeId);
      expect(barricade?.currentHp).toBeCloseTo(110, 0);
    });
  });

  // ── Priority ──

  it('has priority 82 (after HealthSystem 80, before ZombieDeathSystem 85)', () => {
    const system = createSystem();
    expect(system.priority).toBe(82);
  });
});

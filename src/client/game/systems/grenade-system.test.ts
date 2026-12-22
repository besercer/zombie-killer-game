import type { Grenade } from '@shared/game/components/grenade';
import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import type { Health } from '@shared/game/components/health';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Camera } from '../camera';

import type { GrenadeConfig } from './grenade-system';
import { GrenadeSystem } from './grenade-system';

class MockInput {
  private keysJustDown = new Set<string>();
  mousePosition = { x: 600, y: 500 }; // Aim right of center

  isKeyJustDown(key: string): boolean {
    return this.keysJustDown.has(key);
  }

  isMouseDown(): boolean {
    return false;
  }

  pressKey(key: string): void {
    this.keysJustDown.add(key);
  }

  clear(): void {
    this.keysJustDown.clear();
  }
}

const TEST_CONFIG: GrenadeConfig = {
  maxDamage: 200,
  radius: 128,
  fuseTime: 0.5,
  throwSpeed: 400,
  throwRange: 300,
  cooldown: 5.0,
};

describe('GrenadeSystem', () => {
  let world: World;
  let input: MockInput;
  let camera: Camera;
  let system: GrenadeSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(GrenadeStore);
    world.registerStore(GrenadeInventoryStore);
    world.registerStore(HealthStore);

    camera = { x: 500, y: 500 };
    input = new MockInput();
    eventBus = new EventBus();
    // viewport 1000x1000, camera at center → screen=world coords
    system = new GrenadeSystem(input as never, camera, TEST_CONFIG, 1000, 1000, eventBus);
  });

  function createPlayer(): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 2,
      cooldownTimer: 0,
      cooldownMs: 5000,
    });
    return entity;
  }

  function getGrenadeCount(): number {
    let count = 0;
    for (const [,] of world.query(GrenadeStore)) {
      count++;
    }
    return count;
  }

  it('throws a grenade on G key press', () => {
    createPlayer();
    input.pressKey('g');
    system.update(world, 16);
    expect(getGrenadeCount()).toBe(1);
  });

  it('does not throw without G key', () => {
    createPlayer();
    system.update(world, 16);
    expect(getGrenadeCount()).toBe(0);
  });

  it('consumes grenade count on throw', () => {
    const player = createPlayer();
    input.pressKey('g');
    system.update(world, 16);

    const inv = GrenadeInventoryStore.get(player);
    expect(inv).toBeDefined();
    expect(inv?.count).toBe(1);
  });

  it('does not throw when count is 0', () => {
    const player = createPlayer();
    const inv = GrenadeInventoryStore.get(player);
    if (inv) inv.count = 0;

    input.pressKey('g');
    system.update(world, 16);
    expect(getGrenadeCount()).toBe(0);
  });

  it('starts cooldown after throw', () => {
    const player = createPlayer();
    input.pressKey('g');
    system.update(world, 16);

    const inv = GrenadeInventoryStore.get(player);
    expect(inv).toBeDefined();
    // Cooldown set to 5000, then ticked down by dt=16 in the same update
    expect(inv?.cooldownTimer).toBe(5000 - 16);
  });

  it('does not throw during cooldown', () => {
    const player = createPlayer();
    const inv = GrenadeInventoryStore.get(player);
    if (inv) inv.cooldownTimer = 2000;

    input.pressKey('g');
    system.update(world, 16);
    expect(getGrenadeCount()).toBe(0);
  });

  it('ticks down cooldown timer', () => {
    const player = createPlayer();
    const inv = GrenadeInventoryStore.get(player);
    if (inv) inv.cooldownTimer = 2000;

    system.update(world, 500);
    expect(inv?.cooldownTimer).toBe(1500);
  });

  it('grenade moves during flight', () => {
    createPlayer();
    input.pressKey('g');
    system.update(world, 16); // Spawn grenade

    input.clear();
    system.update(world, 100); // Move grenade

    // Find the grenade transform
    for (const [, t] of world.query(TransformStore, GrenadeStore)) {
      // Grenade was spawned at (500,500), should have moved right
      expect(t.x).toBeGreaterThan(500);
    }
  });

  it('grenade lands when max range reached', () => {
    createPlayer();
    input.pressKey('g');
    system.update(world, 16); // Spawn

    input.clear();
    // throwSpeed=400, range=300, time to reach = 300/400 = 0.75s = 750ms
    system.update(world, 800); // Should have landed

    for (const [, grenade] of world.query(GrenadeStore)) {
      expect((grenade as unknown as Grenade).landed).toBe(true);
    }
  });

  it('grenade explodes when fuse expires', () => {
    createPlayer();
    input.pressKey('g');
    system.update(world, 16); // Spawn

    input.clear();
    // fuseTime = 0.5s = 500ms. Already 16ms passed.
    system.update(world, 500); // Fuse should expire
    // Flush deferred entity destruction
    world.update(0);

    // Grenade entity should be destroyed
    expect(getGrenadeCount()).toBe(0);
  });

  it('emits grenade:exploded event on detonation', () => {
    const onExplosion = vi.fn();
    eventBus.on('grenade:exploded', onExplosion);

    createPlayer();
    input.pressKey('g');
    system.update(world, 16);

    input.clear();
    system.update(world, 500);

    expect(onExplosion).toHaveBeenCalledTimes(1);
    expect(onExplosion).toHaveBeenCalledWith(
      expect.objectContaining({ radius: 128 }),
    );
  });

  it('deals full damage at explosion center', () => {
    // Create target at explosion position
    const target = world.createEntity();
    world.addComponent(target, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(target, HealthStore, {
      current: 500, max: 500,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    // Create grenade directly at target position (bypass throw)
    const grenade = world.createEntity();
    world.addComponent(grenade, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(grenade, GrenadeStore, {
      vx: 0, vy: 0, distanceTraveled: 0, maxRange: 300,
      fuseTimer: 16, landed: true,
      explosionRadius: 128, maxDamage: 200, ownerId: 0,
    });

    system.update(world, 16); // Fuse expires → explosion at (500,500)

    const h = HealthStore.get(target) as Health;
    // Distance = 0, falloff = 1.0, damage = 200
    expect(h.current).toBe(300);
  });

  it('deals reduced damage at edge of radius', () => {
    createPlayer();

    // Create target at edge of explosion radius
    const target = world.createEntity();
    world.addComponent(target, TransformStore, { x: 500, y: 500 + 120, rotation: 0 });
    world.addComponent(target, HealthStore, {
      current: 500, max: 500,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    // Create grenade directly (not via throw, to control position)
    const grenade = world.createEntity();
    world.addComponent(grenade, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(grenade, GrenadeStore, {
      vx: 0, vy: 0, distanceTraveled: 0, maxRange: 300,
      fuseTimer: 16, landed: true,
      explosionRadius: 128, maxDamage: 200, ownerId: 0,
    });

    system.update(world, 16); // Fuse expires → explosion

    const h = HealthStore.get(target) as Health;
    // At 120px from center in 128px radius: falloff = 1 - 0.75*(120/128) ≈ 0.297
    // damage ≈ 200 * 0.297 ≈ 59
    expect(h.current).toBeGreaterThan(400); // Less than 100 damage
    expect(h.current).toBeLessThan(500); // Some damage dealt
  });

  it('deals no damage outside explosion radius', () => {
    createPlayer();

    const target = world.createEntity();
    world.addComponent(target, TransformStore, { x: 500, y: 500 + 200, rotation: 0 });
    world.addComponent(target, HealthStore, {
      current: 500, max: 500,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });

    // Create grenade at (500,500), target at (500,700) = 200px away > 128px radius
    const grenade = world.createEntity();
    world.addComponent(grenade, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(grenade, GrenadeStore, {
      vx: 0, vy: 0, distanceTraveled: 0, maxRange: 300,
      fuseTimer: 16, landed: true,
      explosionRadius: 128, maxDamage: 200, ownerId: 0,
    });

    system.update(world, 16);

    const h = HealthStore.get(target) as Health;
    expect(h.current).toBe(500); // No damage
  });
});

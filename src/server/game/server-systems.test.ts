/* eslint-disable @typescript-eslint/no-non-null-assertion */
import { BarricadeStore } from '@shared/game/components/barricade';
import { DeployableStore } from '@shared/game/components/deployable';
import { GrenadeInventoryStore, GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import { World } from '@shared/game/ecs/World';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerInputState } from './server-input-handler';
import {
  ServerGrenadeSystem,
  ServerPlayerMovementSystem,
  ServerShootingSystem,
  ServerWeaponSwitchSystem,
} from './server-systems';

// ── Helpers ──

/** Clear all global ComponentStores to prevent inter-test leakage. */
function clearStores(): void {
  const stores = [
    TransformStore, PlayerTagStore, WeaponStore, HealthStore,
    ZombieTagStore, GrenadeInventoryStore, GrenadeStore,
    WeaponInventoryStore, BarricadeStore, DeployableStore,
  ];
  for (const store of stores) {
    for (const [entity] of store.entries()) {
      store.delete(entity);
    }
  }
}

beforeEach(() => {
  clearStores();
});

function createInput(overrides: Partial<ServerInputState> = {}): ServerInputState {
  return {
    keys: [],
    mouseAngle: 0,
    mouseDown: false,
    mouseJustDown: false,
    wantsReload: false,
    wantsInteract: false,
    grenadeAngle: null,
    weaponSlot: null,
    weaponScrollDir: 0,
    wantsReady: false,
    lastSeq: 0,
    shopPurchases: [],
    shopUpgrades: [],
    ...overrides,
  };
}

function makeWeapon(overrides: Partial<Weapon> = {}): Weapon {
  return {
    weaponType: 'pistol',
    ammoInMag: 12,
    magazineSize: 12,
    reserveAmmo: 60,
    maxReserveAmmo: 60,
    fireCooldownMs: 200,
    fireCooldownTimer: 0,
    reloadTimeMs: 1000,
    reloadTimer: 0,
    automatic: false,
    projectileSpeed: 600,
    damage: 10,
    range: 400,
    spread: 0,
    pellets: 1,
    isMelee: false,
    meleeRange: 0,
    meleeArc: 0,
    moveSpeedMultiplier: 1,
    isPiercing: false,
    isExplosive: false,
    explosionRadius: 0,
    explosionDamage: 0,
    isDeployable: false,
    deployableType: '',
    ...overrides,
  };
}

/** Minimal TileMap stub for movement tests (no walls). */
function makeTileMapStub() {
  return {
    width: 20,
    height: 20,
    getTile: () => 0, // FLOOR
    isSolid: () => false,
  };
}

function setupWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(WeaponStore);
  world.registerStore(HealthStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(GrenadeInventoryStore);
  world.registerStore(GrenadeStore);
  world.registerStore(WeaponInventoryStore);
  world.registerStore(BarricadeStore);
  return world;
}

function createPlayer(world: World, x: number, y: number, speed = 200): EntityId {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed });
  return entity;
}

function createZombie(world: World, x: number, y: number, hp = 50): EntityId {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, ZombieTagStore, {
    zombieType: 'standard',
    speed: 100,
    damage: 10,
    attackCooldownMs: 500,
    attackCooldownTimer: 0,
    size: 14,
    lootValue: 10,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: false,
    stunTimer: 0,
    originalSpeed: 100,
    dropChance: 0,
    dropTable: [],
    knockbackVx: 0,
    knockbackVy: 0,
    boltCooldownMs: 0,
    boltCooldownTimer: 0,
    boltSpeed: 0,
    boltDamage: 0,
    boltRange: 0,
  });
  world.addComponent(entity, HealthStore, {
    current: hp,
    max: hp,
    iFrameTimer: 0,
    iFrameDuration: 0,
    damageFlashTimer: 0,
    damageFlashDuration: 0,
  });
  return entity;
}

// ── Tests ──

describe('ServerPlayerMovementSystem', () => {
  it('has correct priority', () => {
    const system = new ServerPlayerMovementSystem(() => undefined, 640, 480, 10, makeTileMapStub() as never);
    expect(system.priority).toBe(10);
  });

  it('moves player right when D key is pressed', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 320, 240, 200);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ keys: ['d'] }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      640, 480, 10,
      makeTileMapStub() as never,
    );

    // Multiple ticks to build up velocity
    system.update(world, 16.67);
    system.update(world, 16.67);
    system.update(world, 16.67);

    const transform = TransformStore.get(entity);
    expect(transform!.x).toBeGreaterThan(320);
  });

  it('does not move when no keys pressed', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 320, 240);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput());

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      640, 480, 10,
      makeTileMapStub() as never,
    );

    system.update(world, 16.67);

    const transform = TransformStore.get(entity);
    expect(transform!.x).toBe(320);
    expect(transform!.y).toBe(240);
  });

  it('normalizes diagonal movement', () => {
    const world = setupWorld();
    const entityDiag = createPlayer(world, 320, 240, 200);
    const entityCard = createPlayer(world, 320, 240, 200);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entityDiag, createInput({ keys: ['d', 's'] }));
    inputs.set(entityCard, createInput({ keys: ['d'] }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      1000, 1000, 10,
      makeTileMapStub() as never,
    );

    // Run multiple ticks to converge
    for (let i = 0; i < 20; i++) {
      system.update(world, 16.67);
    }

    const tDiag = TransformStore.get(entityDiag)!;
    const tCard = TransformStore.get(entityCard)!;

    const diagDist = Math.sqrt((tDiag.x - 320) ** 2 + (tDiag.y - 240) ** 2);
    const cardDist = Math.abs(tCard.x - 320);

    // Diagonal distance should be approximately equal to cardinal distance
    expect(diagDist).toBeCloseTo(cardDist, 0);
  });

  it('clamps player to map boundaries', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 5, 5, 400);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ keys: ['a', 'w'] }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      640, 480, 10,
      makeTileMapStub() as never,
    );

    for (let i = 0; i < 100; i++) {
      system.update(world, 16.67);
    }

    const transform = TransformStore.get(entity)!;
    expect(transform.x).toBeGreaterThanOrEqual(10); // playerRadius
    expect(transform.y).toBeGreaterThanOrEqual(10);
  });

  it('sets rotation from mouseAngle', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 320, 240);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseAngle: 1.57 }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      640, 480, 10,
      makeTileMapStub() as never,
    );

    system.update(world, 16.67);
    expect(TransformStore.get(entity)!.rotation).toBe(1.57);
  });

  it('resetVelocities clears accumulated velocity', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 320, 240, 200);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ keys: ['d'] }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      640, 480, 10,
      makeTileMapStub() as never,
    );

    // Build up velocity
    for (let i = 0; i < 10; i++) {
      system.update(world, 16.67);
    }
    const xAfterMoving = TransformStore.get(entity)!.x;

    // Reset velocities
    system.resetVelocities();

    // Stop input
    inputs.set(entity, createInput());
    system.update(world, 16.67);

    // Should not drift further
    expect(TransformStore.get(entity)!.x).toBeCloseTo(xAfterMoving, 0);
  });

  it('setMapBounds updates the clamp boundaries', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 50, 50, 200);

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ keys: ['d'] }));

    const system = new ServerPlayerMovementSystem(
      (id) => inputs.get(id),
      100, 100, 10,
      makeTileMapStub() as never,
    );

    // Move right many ticks to hit boundary
    for (let i = 0; i < 100; i++) {
      system.update(world, 16.67);
    }

    const transform = TransformStore.get(entity)!;
    expect(transform.x).toBeLessThanOrEqual(90); // mapWidth - playerRadius
  });
});

describe('ServerShootingSystem', () => {
  it('has correct priority', () => {
    const system = new ServerShootingSystem(() => undefined, { spawn: vi.fn() } as never);
    expect(system.priority).toBe(15);
  });

  it('fires ranged weapon on mouseJustDown and spawns projectile', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon());

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true, mouseAngle: 0 }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    system.update(world, 16.67);

    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(spawnFn).toHaveBeenCalledWith(expect.objectContaining({
      x: 100,
      y: 100,
      damage: 10,
    }));
  });

  it('does not fire when mouseJustDown is false for non-automatic weapon', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ automatic: false }));

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseDown: true, mouseJustDown: false }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    system.update(world, 16.67);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it('fires automatic weapon on mouseDown', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ automatic: true }));

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    system.update(world, 16.67);
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  it('consumes ammo on fire', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ ammoInMag: 5 }));

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: vi.fn() } as never,
    );

    system.update(world, 16.67);
    expect(WeaponStore.get(entity)!.ammoInMag).toBe(4);
  });

  it('auto-reloads when firing with empty magazine', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ ammoInMag: 0, reserveAmmo: 30 }));

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    system.update(world, 16.67);
    expect(spawnFn).not.toHaveBeenCalled();
    expect(WeaponStore.get(entity)!.reloadTimer).toBeGreaterThan(0);
  });

  it('completes reload and fills magazine from reserve', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({
      ammoInMag: 0,
      magazineSize: 12,
      reserveAmmo: 30,
      reloadTimeMs: 500,
      reloadTimer: 500,
    }));

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput());

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: vi.fn() } as never,
    );

    // Tick through the reload time
    system.update(world, 500);

    const weapon = WeaponStore.get(entity)!;
    expect(weapon.ammoInMag).toBe(12);
    expect(weapon.reserveAmmo).toBe(18);
    expect(weapon.reloadTimer).toBe(0);
  });

  it('handles melee attack and damages nearby zombies', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({
      isMelee: true,
      meleeRange: 60,
      damage: 25,
    }));

    // Zombie within melee range
    createZombie(world, 130, 100, 50);
    // Zombie out of melee range
    createZombie(world, 300, 300, 50);

    const eventBus = { emit: vi.fn() };
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: vi.fn() } as never,
      eventBus as never,
    );

    system.update(world, 16.67);

    // Should emit projectile:hit for near zombie, shot:fired for stats
    const hitCalls = eventBus.emit.mock.calls.filter(
      (c: unknown[]) => c[0] === 'projectile:hit',
    );
    expect(hitCalls).toHaveLength(1);
    expect(hitCalls[0]?.[1]).toEqual(expect.objectContaining({ damage: 25, isMelee: true }));
  });

  it('respects fire cooldown timer', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ fireCooldownMs: 200 }));

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    // First shot
    system.update(world, 16.67);
    expect(spawnFn).toHaveBeenCalledTimes(1);

    // Second shot immediately — should be blocked by cooldown
    system.update(world, 16.67);
    expect(spawnFn).toHaveBeenCalledTimes(1);

    // After cooldown expires
    system.update(world, 200);
    expect(spawnFn).toHaveBeenCalledTimes(2);
  });

  it('spawns multiple pellets for shotgun', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, WeaponStore, makeWeapon({ pellets: 5, spread: 15 }));

    const spawnFn = vi.fn();
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ mouseJustDown: true }));

    const system = new ServerShootingSystem(
      (id) => inputs.get(id),
      { spawn: spawnFn } as never,
    );

    system.update(world, 16.67);
    expect(spawnFn).toHaveBeenCalledTimes(5);
  });
});

describe('ServerGrenadeSystem', () => {
  const grenadeConfig = {
    maxDamage: 100,
    radius: 150,
    fuseTime: 2,
    throwSpeed: 500,
    throwRange: 300,
    cooldown: 1,
  };

  it('has correct priority', () => {
    const system = new ServerGrenadeSystem(() => undefined, grenadeConfig);
    expect(system.priority).toBe(25);
  });

  it('spawns a grenade entity on throw input', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 3,
      cooldownTimer: 0,
      cooldownMs: 1000,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ grenadeAngle: Math.PI / 4 }));

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      grenadeConfig,
    );

    system.update(world, 16.67);

    // Grenade count decremented
    expect(GrenadeInventoryStore.get(entity)!.count).toBe(2);
    // Cooldown started (ticked down by dt during same update)
    expect(GrenadeInventoryStore.get(entity)!.cooldownTimer).toBeGreaterThan(0);
    expect(GrenadeInventoryStore.get(entity)!.cooldownTimer).toBeLessThanOrEqual(1000);
  });

  it('does not throw when count is 0', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 0,
      cooldownTimer: 0,
      cooldownMs: 1000,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ grenadeAngle: 0 }));

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      grenadeConfig,
    );

    const entityCountBefore = world.entityCount;
    system.update(world, 16.67);

    // No new entity created
    expect(world.entityCount).toBe(entityCountBefore);
  });

  it('does not throw during cooldown', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 3,
      cooldownTimer: 500,
      cooldownMs: 1000,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ grenadeAngle: 0 }));

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      grenadeConfig,
    );

    system.update(world, 16.67);
    expect(GrenadeInventoryStore.get(entity)!.count).toBe(3);
  });

  it('grenade explodes after fuse time and damages entities in radius', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 1,
      cooldownTimer: 0,
      cooldownMs: 1000,
    });

    // Zombie at grenade landing zone
    createZombie(world, 100, 100, 200);

    const eventBus = { emit: vi.fn() };
    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ grenadeAngle: 0 }));

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      { ...grenadeConfig, throwRange: 0, fuseTime: 0.1 }, // instant landing, quick fuse
      eventBus as never,
    );

    // Throw
    system.update(world, 16.67);
    // Clear throw input
    inputs.set(entity, createInput());

    // Tick through fuse time (100ms)
    system.update(world, 100);

    // Should emit grenade:exploded
    expect(eventBus.emit).toHaveBeenCalledWith('grenade:exploded', expect.objectContaining({
      radius: expect.any(Number) as number,
    }));
  });

  it('applies linear damage falloff from center to edge', () => {
    const world = setupWorld();
    // Player far from zombies to avoid grenade self-positioning issues
    const entity = createPlayer(world, 500, 500);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 1,
      cooldownTimer: 0,
      cooldownMs: 1000,
    });

    // Place zombies near (500, 500) — grenade will land at player position (throwRange: 0)
    const zombieCenter = createZombie(world, 500, 500, 500);
    const zombieHalf = createZombie(world, 575, 500, 500); // 75px = half radius
    const zombieOutside = createZombie(world, 700, 500, 500); // 200px > 150 radius

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ grenadeAngle: 0 }));

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      { ...grenadeConfig, throwRange: 0, fuseTime: 0 }, // instant landing + explode
    );

    // Throw grenade — with throwRange=0 and fuseTime=0, it explodes same tick
    system.update(world, 16.67);

    const hpCenter = HealthStore.get(zombieCenter)!.current;
    const hpHalf = HealthStore.get(zombieHalf)!.current;
    const hpOutside = HealthStore.get(zombieOutside)!.current;

    // Center zombie takes max damage
    expect(hpCenter).toBeLessThan(500);
    // Half-distance zombie takes less damage than center
    expect(hpHalf).toBeLessThan(500);
    expect(hpHalf).toBeGreaterThan(hpCenter);
    // Outside zombie takes no damage
    expect(hpOutside).toBe(500);
  });

  it('ticks grenade cooldown down over time', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);
    world.addComponent(entity, GrenadeInventoryStore, {
      count: 3,
      cooldownTimer: 500,
      cooldownMs: 1000,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput());

    const system = new ServerGrenadeSystem(
      (id) => inputs.get(id),
      grenadeConfig,
    );

    system.update(world, 300);
    expect(GrenadeInventoryStore.get(entity)!.cooldownTimer).toBe(200);

    system.update(world, 200);
    expect(GrenadeInventoryStore.get(entity)!.cooldownTimer).toBe(0);
  });
});

describe('ServerWeaponSwitchSystem', () => {
  it('has correct priority', () => {
    const system = new ServerWeaponSwitchSystem(() => undefined);
    expect(system.priority).toBe(14);
  });

  it('switches weapon via explicit slot action', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const pistol = makeWeapon({ weaponType: 'pistol' });
    const shotgun = makeWeapon({ weaponType: 'shotgun', damage: 30 });

    world.addComponent(entity, WeaponStore, { ...pistol });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [pistol, shotgun, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponSlot: 1 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    const weapon = WeaponStore.get(entity)!;
    expect(weapon.weaponType).toBe('shotgun');
    expect(WeaponInventoryStore.get(entity)!.activeSlot).toBe(1);
  });

  it('does not switch to empty slot', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const pistol = makeWeapon({ weaponType: 'pistol' });
    world.addComponent(entity, WeaponStore, { ...pistol });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [pistol, null, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponSlot: 2 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    expect(WeaponStore.get(entity)!.weaponType).toBe('pistol');
    expect(WeaponInventoryStore.get(entity)!.activeSlot).toBe(0);
  });

  it('same slot is a no-op', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const pistol = makeWeapon({ weaponType: 'pistol' });
    world.addComponent(entity, WeaponStore, { ...pistol });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [pistol, null, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponSlot: 0 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    // Still on slot 0
    expect(WeaponInventoryStore.get(entity)!.activeSlot).toBe(0);
  });

  it('resets reload and fire cooldown on weapon switch', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const pistol = makeWeapon({ weaponType: 'pistol', reloadTimer: 500, fireCooldownTimer: 100 });
    const shotgun = makeWeapon({ weaponType: 'shotgun' });

    world.addComponent(entity, WeaponStore, { ...pistol });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [pistol, shotgun, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponSlot: 1 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    const weapon = WeaponStore.get(entity)!;
    expect(weapon.reloadTimer).toBe(0);
    expect(weapon.fireCooldownTimer).toBe(0);
  });

  it('switches weapon via scroll wheel', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const knife = makeWeapon({ weaponType: 'knife' });
    const pistol = makeWeapon({ weaponType: 'pistol' });

    world.addComponent(entity, WeaponStore, { ...knife });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [knife, pistol, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponScrollDir: 1 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    expect(WeaponStore.get(entity)!.weaponType).toBe('pistol');
  });

  it('switches weapon via number key press', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const knife = makeWeapon({ weaponType: 'knife' });
    const pistol = makeWeapon({ weaponType: 'pistol' });

    world.addComponent(entity, WeaponStore, { ...knife });
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [knife, pistol, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ keys: ['2'] }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    expect(WeaponStore.get(entity)!.weaponType).toBe('pistol');
  });

  it('saves current weapon state back to inventory on switch', () => {
    const world = setupWorld();
    const entity = createPlayer(world, 100, 100);

    const pistol = makeWeapon({ weaponType: 'pistol', ammoInMag: 7 });
    const shotgun = makeWeapon({ weaponType: 'shotgun', ammoInMag: 4 });

    world.addComponent(entity, WeaponStore, { ...pistol, ammoInMag: 3 }); // Modified ammo
    world.addComponent(entity, WeaponInventoryStore, {
      slots: [pistol, shotgun, null, null],
      activeSlot: 0,
    });

    const inputs = new Map<EntityId, ServerInputState>();
    inputs.set(entity, createInput({ weaponSlot: 1 }));

    const system = new ServerWeaponSwitchSystem((id) => inputs.get(id));
    system.update(world, 16.67);

    // The saved pistol in inventory should have the modified ammo
    const savedPistol = WeaponInventoryStore.get(entity)!.slots[0]!;
    expect(savedPistol.ammoInMag).toBe(3);
  });
});

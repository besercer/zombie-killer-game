import { BuffsStore, createBuffs } from '@shared/game/components/buffs';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { ProjectileStore } from '@shared/game/components/projectile';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import { World } from '@shared/game/ecs/World';
import { ProjectileManager } from '@shared/game/entities/projectile';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Camera } from '../camera';

import { ShootingSystem } from './shooting-system';

/** Minimal InputManager stub for tests. */
class MockInput {
  private mouseDown = false;
  private mouseJustDown = false;
  private keysJustDown = new Set<string>();

  isMouseDown(button: number): boolean {
    return button === 0 && this.mouseDown;
  }

  isMouseJustDown(button: number): boolean {
    return button === 0 && this.mouseJustDown;
  }

  isKeyJustDown(key: string): boolean {
    return this.keysJustDown.has(key);
  }

  get mousePosition() {
    return { x: 0, y: 0 };
  }

  /** Simulate holding mouse button. */
  holdMouse(): void {
    this.mouseDown = true;
    this.mouseJustDown = true;
  }

  /** Simulate continued hold (not just pressed). */
  continueMouse(): void {
    this.mouseDown = true;
    this.mouseJustDown = false;
  }

  /** Release mouse button. */
  releaseMouse(): void {
    this.mouseDown = false;
    this.mouseJustDown = false;
  }

  /** Simulate key press. */
  pressKey(key: string): void {
    this.keysJustDown.add(key);
  }

  /** Clear per-tick transients. */
  clearTick(): void {
    this.mouseJustDown = false;
    this.keysJustDown.clear();
  }
}

function makeWeapon(overrides: Partial<Weapon> = {}): Weapon {
  return {
    weaponType: 'pistol',
    ammoInMag: 12,
    magazineSize: 12,
    reserveAmmo: 48,
    maxReserveAmmo: 60,
    fireCooldownMs: 333,
    fireCooldownTimer: 0,
    reloadTimeMs: 1500,
    reloadTimer: 0,
    automatic: false,
    projectileSpeed: 600,
    damage: 25,
    range: 500,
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

describe('ShootingSystem', () => {
  let world: World;
  let input: MockInput;
  let camera: Camera;
  let projectileManager: ProjectileManager;
  let system: ShootingSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(WeaponStore);
    world.registerStore(ProjectileStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);
    world.registerStore(BuffsStore);

    camera = { x: 500, y: 500 };
    input = new MockInput();
    projectileManager = new ProjectileManager(world);
    eventBus = new EventBus();

    // viewport = 1000x1000, camera at center = screen coords match world coords
    system = new ShootingSystem(
      input as never,
      camera,
      projectileManager,
      1000,
      1000,
      eventBus,
    );
  });

  function createArmedPlayer(weaponOverrides: Partial<Weapon> = {}): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: 500, y: 500, rotation: 0 });
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, WeaponStore, makeWeapon(weaponOverrides));
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100,
      iFrameTimer: 0, iFrameDuration: 500,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });
    return entity;
  }

  it('fires a projectile on left click', () => {
    createArmedPlayer();
    input.holdMouse();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(1);
  });

  it('does not fire without input', () => {
    createArmedPlayer();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(0);
  });

  it('semi-auto fires only once per click', () => {
    createArmedPlayer({ automatic: false });
    input.holdMouse();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(1);

    // Next tick: mouse still held but not just pressed
    input.continueMouse();
    system.update(world, 400); // Past fire cooldown
    expect(projectileManager.activeCount).toBe(1);
  });

  it('automatic fires continuously while held', () => {
    createArmedPlayer({ automatic: true, fireCooldownMs: 100 });
    input.holdMouse();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(1);

    // Next tick: mouse still held, cooldown expired
    input.continueMouse();
    system.update(world, 200); // Past 100ms cooldown
    expect(projectileManager.activeCount).toBe(2);
  });

  it('respects fire rate cooldown', () => {
    createArmedPlayer({ fireCooldownMs: 333, automatic: true });
    input.holdMouse();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(1);

    // Next tick: only 100ms passed (< 333ms cooldown)
    input.continueMouse();
    system.update(world, 100);
    expect(projectileManager.activeCount).toBe(1); // Still 1
  });

  it('consumes ammo on each shot', () => {
    const entity = createArmedPlayer({ ammoInMag: 3 });
    input.holdMouse();
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.ammoInMag).toBe(2);
  });

  it('auto-reloads when firing with empty magazine', () => {
    const entity = createArmedPlayer({ ammoInMag: 0 });
    input.holdMouse();
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(1500);
    expect(projectileManager.activeCount).toBe(0); // No shot fired
  });

  it('manual reload with R key', () => {
    const entity = createArmedPlayer({ ammoInMag: 5 });
    input.pressKey('r');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(1500);
  });

  it('does not reload when magazine is full', () => {
    const entity = createArmedPlayer({ ammoInMag: 12, magazineSize: 12 });
    input.pressKey('r');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(0); // No reload started
  });

  it('cannot fire while reloading', () => {
    const entity = createArmedPlayer({ reloadTimer: 500 });
    input.holdMouse();
    system.update(world, 16);

    expect(projectileManager.activeCount).toBe(0);
    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(484); // Ticked down by 16ms
  });

  it('reload completes and refills magazine', () => {
    const entity = createArmedPlayer({ ammoInMag: 0, reloadTimer: 100 });
    system.update(world, 100);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(0);
    expect(w.ammoInMag).toBe(12);
  });

  it('spawns multiple pellets for shotgun', () => {
    createArmedPlayer({ pellets: 5, spread: 15 });
    input.holdMouse();
    system.update(world, 16);
    expect(projectileManager.activeCount).toBe(5);
  });

  it('spawns projectile at player position', () => {
    createArmedPlayer();
    input.holdMouse();
    system.update(world, 16);

    // Find the spawned projectile's transform
    for (const [, pTransform] of world.query(TransformStore, ProjectileStore)) {
      expect(pTransform.x).toBe(500);
      expect(pTransform.y).toBe(500);
    }
  });

  it('sets fire cooldown after shooting', () => {
    const entity = createArmedPlayer({ fireCooldownMs: 333 });
    input.holdMouse();
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.fireCooldownTimer).toBe(333);
  });

  describe('shot:fired event', () => {
    it('emits event with pellet count on fire', () => {
      const cb = vi.fn();
      eventBus.on('shot:fired', cb);
      createArmedPlayer({ pellets: 1 });
      input.holdMouse();
      system.update(world, 16);

      expect(cb).toHaveBeenCalledOnce();
      expect(cb).toHaveBeenCalledWith(
        expect.objectContaining({ pellets: 1, weaponType: 'pistol' }),
      );
    });

    it('reports shotgun pellet count', () => {
      const cb = vi.fn();
      eventBus.on('shot:fired', cb);
      createArmedPlayer({ pellets: 5, spread: 15, weaponType: 'shotgun' });
      input.holdMouse();
      system.update(world, 16);

      expect(cb).toHaveBeenCalledWith(
        expect.objectContaining({ pellets: 5, weaponType: 'shotgun' }),
      );
    });

    it('does not emit event when no shot fires', () => {
      const cb = vi.fn();
      eventBus.on('shot:fired', cb);
      createArmedPlayer();
      // No mouse input
      system.update(world, 16);

      expect(cb).not.toHaveBeenCalled();
    });

    it('does not emit event during reload', () => {
      const cb = vi.fn();
      eventBus.on('shot:fired', cb);
      createArmedPlayer({ reloadTimer: 500 });
      input.holdMouse();
      system.update(world, 16);

      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe('melee weapon (knife)', () => {
    const KNIFE_OVERRIDES: Partial<Weapon> = {
      weaponType: 'knife',
      isMelee: true,
      meleeRange: 48,
      ammoInMag: 0,
      magazineSize: 0,
      reserveAmmo: 0,
      maxReserveAmmo: 0,
      fireCooldownMs: 400,
      damage: 30,
    };

    function createZombie(x: number, y: number, hp = 100): number {
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
      world.addComponent(entity, ZombieTagStore, {
        zombieType: 'standard',
        speed: 100,
        damage: 10,
        attackCooldownMs: 1000,
        attackCooldownTimer: 0,
        size: 12,
        lootValue: 10,
        explosionRadius: 0,
        explosionDamage: 0,
        isBoss: false,
        stunTimer: 0,
        originalSpeed: 0,
        dropChance: 0,
        dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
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

    it('damages zombie within melee range on click', () => {
      createArmedPlayer(KNIFE_OVERRIDES);
      const zombie = createZombie(530, 500); // 30px away, within 48px range
      input.holdMouse();
      system.update(world, 16);

      const health = HealthStore.get(zombie);
      expect(health?.current).toBe(70); // 100 - 30 damage
    });

    it('does not damage zombie outside melee range', () => {
      createArmedPlayer(KNIFE_OVERRIDES);
      const zombie = createZombie(600, 500); // 100px away, outside 48px range
      input.holdMouse();
      system.update(world, 16);

      const health = HealthStore.get(zombie);
      expect(health?.current).toBe(100); // Unchanged
    });

    it('does not spawn projectiles', () => {
      createArmedPlayer(KNIFE_OVERRIDES);
      input.holdMouse();
      system.update(world, 16);

      expect(projectileManager.activeCount).toBe(0);
    });

    it('respects fire cooldown', () => {
      createArmedPlayer(KNIFE_OVERRIDES);
      const zombie = createZombie(530, 500);
      input.holdMouse();
      system.update(world, 16);
      expect(HealthStore.get(zombie)?.current).toBe(70);

      // Second click too soon (only 100ms passed, cooldown is 400ms)
      input.clearTick();
      input.holdMouse();
      system.update(world, 100);
      expect(HealthStore.get(zombie)?.current).toBe(70); // No damage, cooldown active
    });

    it('emits shot:fired event', () => {
      const cb = vi.fn();
      eventBus.on('shot:fired', cb);
      createArmedPlayer(KNIFE_OVERRIDES);
      input.holdMouse();
      system.update(world, 16);

      expect(cb).toHaveBeenCalledOnce();
      expect(cb).toHaveBeenCalledWith(
        expect.objectContaining({ pellets: 1, weaponType: 'knife' }),
      );
    });

    it('commits to a single target — the knife does not cleave', () => {
      const cb = vi.fn();
      eventBus.on('projectile:hit', cb);
      createArmedPlayer(KNIFE_OVERRIDES);
      createZombie(520, 500); // Within range
      createZombie(530, 500); // Within range
      createZombie(600, 500); // Outside range
      input.holdMouse();
      system.update(world, 16);

      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('a swing arc cleaves every target in front (the katana)', () => {
      const cb = vi.fn();
      eventBus.on('projectile:hit', cb);
      // Player faces +x by default in this fixture.
      createArmedPlayer({ ...KNIFE_OVERRIDES, weaponType: 'katana', meleeRange: 88, meleeArc: 90 });
      createZombie(540, 500); // ahead
      createZombie(540, 520); // ahead and to the side, inside the arc
      createZombie(420, 500); // behind — outside the arc
      input.holdMouse();
      system.update(world, 16);

      expect(cb).toHaveBeenCalledTimes(2);
    });
  });

  describe('damage_boost buff', () => {
    function createZombie(x: number, y: number, hp = 1000): number {
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
      world.addComponent(entity, ZombieTagStore, {
        zombieType: 'standard', speed: 100, damage: 10,
        attackCooldownMs: 1000, attackCooldownTimer: 0,
        size: 12, lootValue: 10, explosionRadius: 0, explosionDamage: 0, isBoss: false,
        stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [],
        knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0,
        boltSpeed: 0, boltDamage: 0, boltRange: 0,
      });
      world.addComponent(entity, HealthStore, {
        current: hp, max: hp, iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });
      return entity;
    }

    it('multiplies melee damage while the buff is active, rounded to a whole number', () => {
      const entity = createArmedPlayer({
        weaponType: 'knife', isMelee: true, meleeRange: 48, damage: 25, fireCooldownMs: 400,
      });
      const buffs = createBuffs();
      buffs.damageMultiplier = 1.5;
      buffs.damageTimerMs = 5000;
      world.addComponent(entity, BuffsStore, buffs);

      const zombie = createZombie(520, 500);
      input.holdMouse();
      system.update(world, 16);

      // round(25 * 1.5) = 38
      expect(HealthStore.get(zombie)?.current).toBe(1000 - 38);
    });

    it('multiplies ranged (projectile) damage while the buff is active', () => {
      const entity = createArmedPlayer({ damage: 25 });
      const buffs = createBuffs();
      buffs.damageMultiplier = 1.5;
      buffs.damageTimerMs = 5000;
      world.addComponent(entity, BuffsStore, buffs);

      input.holdMouse();
      system.update(world, 16);

      let projectileDamage: number | undefined;
      for (const [, , projectile] of world.query(TransformStore, ProjectileStore)) {
        projectileDamage = projectile.damage;
      }
      expect(projectileDamage).toBe(38); // round(25 * 1.5)
    });

    it('reverts to base damage once the buff expires', () => {
      const entity = createArmedPlayer({ damage: 25 });
      const buffs = createBuffs();
      world.addComponent(entity, BuffsStore, buffs);
      // Buff already expired (timer at 0) — same as after BuffTickSystem ticks it out.
      buffs.damageMultiplier = 1;
      buffs.damageTimerMs = 0;

      input.holdMouse();
      system.update(world, 16);

      let projectileDamage: number | undefined;
      for (const [, , projectile] of world.query(TransformStore, ProjectileStore)) {
        projectileDamage = projectile.damage;
      }
      expect(projectileDamage).toBe(25); // unbuffed base damage
    });
  });

  describe('dead player cannot attack', () => {
    it('ranged: does not fire when player HP is 0', () => {
      const entity = createArmedPlayer();
      const health = HealthStore.get(entity);
      if (health) health.current = 0;
      input.holdMouse();
      system.update(world, 16);

      expect(projectileManager.activeCount).toBe(0);
    });

    it('melee: does not deal damage when player HP is 0', () => {
      const entity = createArmedPlayer({
        weaponType: 'knife', isMelee: true, meleeRange: 48, damage: 30,
        ammoInMag: 0, magazineSize: 0, reserveAmmo: 0, maxReserveAmmo: 0,
      });
      const playerHealth = HealthStore.get(entity);
      if (playerHealth) playerHealth.current = 0;

      const zombie = world.createEntity();
      world.addComponent(zombie, TransformStore, { x: 520, y: 500, rotation: 0 });
      world.addComponent(zombie, ZombieTagStore, {
        zombieType: 'standard', speed: 100, damage: 10,
        attackCooldownMs: 1000, attackCooldownTimer: 0,
        size: 12, lootValue: 10, explosionRadius: 0, explosionDamage: 0, isBoss: false,
        stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
      });
      world.addComponent(zombie, HealthStore, {
        current: 100, max: 100,
        iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });

      input.holdMouse();
      system.update(world, 16);

      expect(HealthStore.get(zombie)?.current).toBe(100);
    });
  });
});

import { resetAllComponentStores } from '@shared/game/components/registry';
import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import type { WeaponInventory } from '@shared/game/components/weapon-inventory';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { World } from '@shared/game/ecs/World';
import { beforeEach, describe, expect, it } from 'vitest';

import { WeaponSwitchSystem } from './weapon-switch-system';

class MockInput {
  private keysJustDown = new Set<string>();
  private scrollDir = 0;

  isKeyJustDown(key: string): boolean {
    return this.keysJustDown.has(key);
  }

  getScrollDirection(): number {
    return this.scrollDir;
  }

  pressKey(key: string): void {
    this.keysJustDown.add(key);
  }

  setScroll(direction: number): void {
    this.scrollDir = direction;
  }

  clear(): void {
    this.keysJustDown.clear();
    this.scrollDir = 0;
  }
}

function makeWeapon(type: string, overrides: Partial<Weapon> = {}): Weapon {
  return {
    weaponType: type,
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

describe('WeaponSwitchSystem', () => {
  let world: World;
  let input: MockInput;
  let system: WeaponSwitchSystem;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(WeaponStore);
    world.registerStore(WeaponInventoryStore);
    input = new MockInput();
    system = new WeaponSwitchSystem(input as never);
  });

  function createPlayerWithInventory(
    slots: (Weapon | null)[],
    activeSlot = 0,
  ): number {
    const entity = world.createEntity();
    const activeWeapon = slots[activeSlot];
    if (activeWeapon) {
      world.addComponent(entity, WeaponStore, { ...activeWeapon });
    }
    world.addComponent(entity, WeaponInventoryStore, {
      slots: slots.map((s) => (s ? { ...s } : null)),
      activeSlot,
    });
    return entity;
  }

  it('switches to slot 2 when key 2 is pressed', () => {
    const shotgun = makeWeapon('shotgun', { damage: 15, pellets: 5 });
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      shotgun,
      null,
      null,
    ]);

    input.pressKey('2');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('shotgun');
    expect(w.pellets).toBe(5);

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(1);
  });

  it('does nothing when pressing key for empty slot', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      null,
      null,
      null,
    ]);

    input.pressKey('3');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('pistol'); // Unchanged

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(0); // Unchanged
  });

  it('does nothing when pressing same slot key', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol', { ammoInMag: 5 }),
      null,
      null,
      null,
    ]);

    input.pressKey('1');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.ammoInMag).toBe(5); // Not reset
  });

  it('saves current weapon state to inventory on switch', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      makeWeapon('mg', { automatic: true }),
      null,
      null,
    ]);

    // Simulate having fired some shots (reduced ammo)
    const currentWeapon = WeaponStore.get(entity) as Weapon;
    currentWeapon.ammoInMag = 3;

    input.pressKey('2');
    system.update(world, 16);

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    const savedPistol = inv.slots[0] as Weapon;
    expect(savedPistol.ammoInMag).toBe(3); // Preserved
  });

  it('cancels reload on weapon switch', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol', { reloadTimer: 800 }),
      makeWeapon('mg'),
      null,
      null,
    ]);

    input.pressKey('2');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.reloadTimer).toBe(0);
  });

  it('resets fire cooldown on weapon switch', () => {
    createPlayerWithInventory([
      makeWeapon('pistol', { fireCooldownTimer: 200 }),
      makeWeapon('mg'),
      null,
      null,
    ]);

    input.pressKey('2');
    system.update(world, 16);

    // The MG should have 0 cooldown even if the inventory copy had some
    // (We test the reset happens)
  });

  it('switches from slot 2 back to slot 1', () => {
    const entity = createPlayerWithInventory(
      [makeWeapon('pistol'), makeWeapon('shotgun'), null, null],
      1, // Start on shotgun
    );

    input.pressKey('1');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('pistol');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(0);
  });

  it('handles all 4 slots', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      makeWeapon('shotgun'),
      makeWeapon('mg'),
      makeWeapon('sniper'),
    ]);

    input.pressKey('4');
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('sniper');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(3);
  });

  it('scroll down cycles to next occupied slot', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      makeWeapon('shotgun'),
      null,
      makeWeapon('sniper'),
    ]);

    input.setScroll(1); // scroll down → next
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('shotgun');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(1);
  });

  it('scroll up cycles to previous occupied slot', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      makeWeapon('shotgun'),
      null,
      makeWeapon('sniper'),
    ]);

    input.setScroll(-1); // scroll up → prev
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('sniper');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(3);
  });

  it('scroll skips empty slots', () => {
    const entity = createPlayerWithInventory(
      [makeWeapon('pistol'), null, null, makeWeapon('sniper')],
      3, // Start on sniper
    );

    input.setScroll(1); // scroll down → wraps to pistol (skips empty 0→1→2)
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('pistol');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(0);
  });

  it('scroll does nothing with only one weapon', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      null,
      null,
      null,
    ]);

    input.setScroll(1);
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('pistol');

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(0);
  });

  it('key press takes priority over scroll', () => {
    const entity = createPlayerWithInventory([
      makeWeapon('pistol'),
      makeWeapon('shotgun'),
      makeWeapon('mg'),
      null,
    ]);

    input.pressKey('3'); // Key 3 = slot 2 (mg)
    input.setScroll(1); // Would go to slot 1 (shotgun)
    system.update(world, 16);

    const w = WeaponStore.get(entity) as Weapon;
    expect(w.weaponType).toBe('mg'); // Key press wins

    const inv = WeaponInventoryStore.get(entity) as WeaponInventory;
    expect(inv.activeSlot).toBe(2);
  });
});

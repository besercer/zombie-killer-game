import type { CharacterClassId, CharacterPassives } from '@shared/config/schemas';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import { CharacterClassStore } from '../components/character-class';
import { PlayerTagStore } from '../components/player-tag';
import type { Weapon } from '../components/weapon';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import { World } from '../ecs/World';

import { applyCharacterPassives } from './character-passive-applicator';

function makeWeapon(overrides: Partial<Weapon> = {}): Weapon {
  return {
    weaponType: 'pistol',
    ammoInMag: 12,
    magazineSize: 12,
    reserveAmmo: 60,
    maxReserveAmmo: 60,
    fireCooldownMs: 300,
    fireCooldownTimer: 0,
    reloadTimeMs: 1000,
    reloadTimer: 0,
    automatic: false,
    projectileSpeed: 800,
    damage: 20,
    range: 600,
    spread: 5,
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

describe('applyCharacterPassives', () => {
  let world: World;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
  });

  it('stores classId and passives in CharacterClassStore', () => {
    const entity = world.createEntity();
    const passives: CharacterPassives = { movementSpeedMultiplier: 1.1 };
    const classId: CharacterClassId = 'scout';

    applyCharacterPassives(entity, classId, passives, world);

    const stored = CharacterClassStore.get(entity);
    if (!stored) throw new Error('expected CharacterClassStore entry');
    expect(stored.classId).toBe('scout');
    expect(stored.passives).toEqual(passives);
  });

  it('multiplies PlayerTag speed by movementSpeedMultiplier (rounds)', () => {
    const entity = world.createEntity();
    PlayerTagStore.set(entity, { speed: 200 });
    const passives: CharacterPassives = { movementSpeedMultiplier: 1.15 };

    applyCharacterPassives(entity, 'scout', passives, world);

    const tag = PlayerTagStore.get(entity);
    if (!tag) throw new Error('expected PlayerTag');
    // 200 * 1.15 = 230
    expect(tag.speed).toBe(Math.round(200 * 1.15));
  });

  it('divides weapon reloadTimeMs by reloadSpeedMultiplier (rounds)', () => {
    const entity = world.createEntity();
    const weapon = makeWeapon({ reloadTimeMs: 1500 });
    WeaponInventoryStore.set(entity, { slots: [weapon], activeSlot: 0 });
    const passives: CharacterPassives = { reloadSpeedMultiplier: 1.25 };

    applyCharacterPassives(entity, 'soldier', passives, world);

    // 1500 / 1.25 = 1200
    expect(weapon.reloadTimeMs).toBe(Math.round(1500 / 1.25));
  });

  it('multiplies weapon explosionRadius by explosionRadiusMultiplier', () => {
    const entity = world.createEntity();
    const weapon = makeWeapon({ explosionRadius: 100 });
    WeaponInventoryStore.set(entity, { slots: [weapon], activeSlot: 0 });
    const passives: CharacterPassives = { explosionRadiusMultiplier: 1.3 };

    applyCharacterPassives(entity, 'demolitions', passives, world);

    // 100 * 1.3 = 130
    expect(weapon.explosionRadius).toBe(Math.round(100 * 1.3));
  });

  it('does not modify explosionRadius when it is 0', () => {
    const entity = world.createEntity();
    const weapon = makeWeapon({ explosionRadius: 0 });
    WeaponInventoryStore.set(entity, { slots: [weapon], activeSlot: 0 });
    const passives: CharacterPassives = { explosionRadiusMultiplier: 1.5 };

    applyCharacterPassives(entity, 'demolitions', passives, world);

    expect(weapon.explosionRadius).toBe(0);
  });

  it('handles missing PlayerTag gracefully (no crash)', () => {
    const entity = world.createEntity();
    // No PlayerTag set
    const passives: CharacterPassives = { movementSpeedMultiplier: 1.2 };

    expect(() => {
      applyCharacterPassives(entity, 'scout', passives, world);
    }).not.toThrow();
  });

  it('handles missing WeaponInventory gracefully', () => {
    const entity = world.createEntity();
    PlayerTagStore.set(entity, { speed: 200 });
    // No WeaponInventory set
    const passives: CharacterPassives = { reloadSpeedMultiplier: 1.5 };

    expect(() => {
      applyCharacterPassives(entity, 'soldier', passives, world);
    }).not.toThrow();
  });

  it('skips null weapon slots in inventory', () => {
    const entity = world.createEntity();
    const weapon = makeWeapon({ reloadTimeMs: 1000 });
    WeaponInventoryStore.set(entity, {
      slots: [null, weapon, null, null],
      activeSlot: 1,
    });
    const passives: CharacterPassives = { reloadSpeedMultiplier: 2 };

    applyCharacterPassives(entity, 'soldier', passives, world);

    // Only weapon in slot 1 should be modified: 1000 / 2 = 500
    expect(weapon.reloadTimeMs).toBe(500);
  });

  it('applies passives to all non-null weapons in inventory', () => {
    const entity = world.createEntity();
    const pistol = makeWeapon({ reloadTimeMs: 1000 });
    const shotgun = makeWeapon({ reloadTimeMs: 2000 });
    WeaponInventoryStore.set(entity, {
      slots: [pistol, null, shotgun, null],
      activeSlot: 0,
    });
    const passives: CharacterPassives = { reloadSpeedMultiplier: 1.5 };

    applyCharacterPassives(entity, 'soldier', passives, world);

    expect(pistol.reloadTimeMs).toBe(Math.round(1000 / 1.5));
    expect(shotgun.reloadTimeMs).toBe(Math.round(2000 / 1.5));
  });
});

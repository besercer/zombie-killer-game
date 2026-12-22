import { describe, expect, it } from 'vitest';

import { createWeaponData } from './weapon-factory';

const PISTOL_CONFIG = {
  damage: 25,
  fireRate: 3,
  magazineSize: 12,
  maxReserveAmmo: 60,
  reloadTime: 1.5,
  projectileSpeed: 600,
  spread: 0,
  range: 500,
  automatic: false,
};

const SHOTGUN_CONFIG = {
  damage: 15,
  fireRate: 1.2,
  magazineSize: 6,
  maxReserveAmmo: 30,
  reloadTime: 2.5,
  projectileSpeed: 500,
  spread: 15,
  pellets: 5,
  range: 300,
  automatic: false,
};

describe('createWeaponData', () => {
  it('sets weapon type', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.weaponType).toBe('pistol');
  });

  it('initializes ammo at full magazine with reserve', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.ammoInMag).toBe(12);
    expect(w.magazineSize).toBe(12);
    expect(w.reserveAmmo).toBe(48); // 60 - 12
    expect(w.maxReserveAmmo).toBe(60);
  });

  it('converts fireRate to cooldown in ms', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    // 3 shots/s → 333.33ms cooldown
    expect(w.fireCooldownMs).toBeCloseTo(1000 / 3, 1);
  });

  it('initializes fire cooldown timer at 0', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.fireCooldownTimer).toBe(0);
  });

  it('converts reloadTime to ms', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.reloadTimeMs).toBe(1500);
  });

  it('initializes reload timer at 0', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.reloadTimer).toBe(0);
  });

  it('carries automatic flag', () => {
    expect(createWeaponData('pistol', PISTOL_CONFIG).automatic).toBe(false);
    expect(createWeaponData('mg', { ...PISTOL_CONFIG, automatic: true, maxReserveAmmo: 200 }).automatic).toBe(true);
  });

  it('defaults pellets to 1 when not specified', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.pellets).toBe(1);
  });

  it('uses pellets from config when specified', () => {
    const w = createWeaponData('shotgun', SHOTGUN_CONFIG);
    expect(w.pellets).toBe(5);
  });

  it('carries damage, speed, range, spread from config', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.damage).toBe(25);
    expect(w.projectileSpeed).toBe(600);
    expect(w.range).toBe(500);
    expect(w.spread).toBe(0);
  });

  it('defaults isMelee to false and meleeRange to 0', () => {
    const w = createWeaponData('pistol', PISTOL_CONFIG);
    expect(w.isMelee).toBe(false);
    expect(w.meleeRange).toBe(0);
  });

  it('sets isMelee and meleeRange from config', () => {
    const w = createWeaponData('knife', {
      damage: 30,
      fireRate: 2.5,
      magazineSize: 0,
      maxReserveAmmo: 0,
      reloadTime: 0,
      projectileSpeed: 0,
      spread: 0,
      range: 0,
      automatic: false,
      isMelee: true,
      meleeRange: 48,
    });
    expect(w.isMelee).toBe(true);
    expect(w.meleeRange).toBe(48);
    expect(w.ammoInMag).toBe(0);
    expect(w.reserveAmmo).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';

import { CHARACTER_CLASS_IDS } from './enums';

import { charactersConfig } from './index';

describe('Character Class Config', () => {
  it('has 5 character classes', () => {
    expect(Object.keys(charactersConfig)).toHaveLength(5);
  });

  it('all classes are in CHARACTER_CLASS_IDS', () => {
    for (const id of Object.keys(charactersConfig)) {
      expect(CHARACTER_CLASS_IDS).toContain(id);
    }
  });

  it.each(CHARACTER_CLASS_IDS)('%s has an id field matching key', (id) => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(charactersConfig[id]!.id).toBe(id);
  });

  it.each(CHARACTER_CLASS_IDS)('%s has a startWeapon', (id) => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const cls = charactersConfig[id]!;
    expect(typeof cls.startWeapon).toBe('string');
    expect(cls.startWeapon.length).toBeGreaterThan(0);
  });

  it('soldier has reloadSpeedMultiplier >= 1', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.soldier!;
    expect(passives.reloadSpeedMultiplier).toBeGreaterThanOrEqual(1);
  });

  it('medic has hpRegenPerSec > 0', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.medic!;
    expect(passives.hpRegenPerSec).toBeGreaterThan(0);
  });

  it('scout has movementSpeedMultiplier > 1', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.scout!;
    expect(passives.movementSpeedMultiplier).toBeGreaterThan(1);
  });

  it('engineer has barricadeHpMultiplier > 1', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.engineer!;
    expect(passives.barricadeHpMultiplier).toBeGreaterThan(1);
  });

  it('demolitions has startGrenades >= 4', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.demolitions!;
    expect(passives.startGrenades).toBeGreaterThanOrEqual(4);
  });

  it('demolitions has explosionRadiusMultiplier > 1', () => {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const { passives } = charactersConfig.demolitions!;
    expect(passives.explosionRadiusMultiplier).toBeGreaterThan(1);
  });
});

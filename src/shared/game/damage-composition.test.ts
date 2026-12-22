import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import { BuffsStore, createBuffs } from './components/buffs';
import { composeOutgoingDamage } from './damage-composition';

describe('composeOutgoingDamage', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('returns the base damage unchanged when the entity has no buff', () => {
    expect(composeOutgoingDamage(1, 30)).toBe(30);
  });

  it('multiplies base damage by an active damage buff, rounded to a whole number', () => {
    const buffs = createBuffs();
    buffs.damageMultiplier = 1.5;
    buffs.damageTimerMs = 5000;
    BuffsStore.set(2, buffs);

    expect(composeOutgoingDamage(2, 30)).toBe(45); // 30 * 1.5 = 45 exactly
    expect(composeOutgoingDamage(2, 25)).toBe(38); // 25 * 1.5 = 37.5 -> rounds to 38
  });

  it('ignores an expired damage buff (timer at 0)', () => {
    const buffs = createBuffs();
    buffs.damageMultiplier = 2;
    buffs.damageTimerMs = 0;
    BuffsStore.set(3, buffs);

    expect(composeOutgoingDamage(3, 30)).toBe(30);
  });
});

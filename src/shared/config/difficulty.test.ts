import { describe, expect, it, vi, afterEach } from 'vitest';

import { DIFFICULTY_PRESETS, getSavedDifficulty, isNightmareUnlocked, unlockNightmare, NIGHTMARE_UNLOCK_WAVE } from './difficulty';
import type { DifficultyLevel } from './difficulty';

describe('DIFFICULTY_PRESETS', () => {
  it('defines five presets including nightmare', () => {
    expect(Object.keys(DIFFICULTY_PRESETS)).toEqual(['easy', 'normal', 'hard', 'extreme', 'nightmare']);
  });

  it('easy has lower zombie stats than normal', () => {
    expect(DIFFICULTY_PRESETS.easy.zombieHpMultiplier).toBeLessThan(DIFFICULTY_PRESETS.normal.zombieHpMultiplier);
    expect(DIFFICULTY_PRESETS.easy.zombieCountMultiplier).toBeLessThan(DIFFICULTY_PRESETS.normal.zombieCountMultiplier);
    expect(DIFFICULTY_PRESETS.easy.zombieSpeedMultiplier).toBeLessThan(DIFFICULTY_PRESETS.normal.zombieSpeedMultiplier);
  });

  it('hard has higher zombie stats than normal', () => {
    expect(DIFFICULTY_PRESETS.hard.zombieHpMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.normal.zombieHpMultiplier);
    expect(DIFFICULTY_PRESETS.hard.zombieCountMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.normal.zombieCountMultiplier);
    expect(DIFFICULTY_PRESETS.hard.zombieSpeedMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.normal.zombieSpeedMultiplier);
  });

  it('extreme has higher zombie stats than hard', () => {
    expect(DIFFICULTY_PRESETS.extreme.zombieHpMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.hard.zombieHpMultiplier);
    expect(DIFFICULTY_PRESETS.extreme.zombieCountMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.hard.zombieCountMultiplier);
    expect(DIFFICULTY_PRESETS.extreme.zombieSpeedMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.hard.zombieSpeedMultiplier);
  });

  it('easy gives more loot than hard', () => {
    expect(DIFFICULTY_PRESETS.easy.lootMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.hard.lootMultiplier);
  });

  it('easy gives more starting currency than hard', () => {
    expect(DIFFICULTY_PRESETS.easy.startingCurrency).toBeGreaterThan(DIFFICULTY_PRESETS.hard.startingCurrency);
  });

  it('ammo multiplier scales with difficulty', () => {
    expect(DIFFICULTY_PRESETS.easy.ammoMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.normal.ammoMultiplier);
    expect(DIFFICULTY_PRESETS.normal.ammoMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.hard.ammoMultiplier);
    expect(DIFFICULTY_PRESETS.hard.ammoMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.extreme.ammoMultiplier);
    expect(DIFFICULTY_PRESETS.extreme.ammoMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.nightmare.ammoMultiplier);
  });

  it('nightmare has higher zombie stats than extreme', () => {
    expect(DIFFICULTY_PRESETS.nightmare.zombieHpMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.extreme.zombieHpMultiplier);
    expect(DIFFICULTY_PRESETS.nightmare.zombieCountMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.extreme.zombieCountMultiplier);
    expect(DIFFICULTY_PRESETS.nightmare.zombieSpeedMultiplier).toBeGreaterThan(DIFFICULTY_PRESETS.extreme.zombieSpeedMultiplier);
  });

  it('nightmare has 0 starting currency', () => {
    expect(DIFFICULTY_PRESETS.nightmare.startingCurrency).toBe(0);
  });

  it('normal has 1.0 multipliers as baseline', () => {
    expect(DIFFICULTY_PRESETS.normal.zombieHpMultiplier).toBe(1.0);
    expect(DIFFICULTY_PRESETS.normal.zombieCountMultiplier).toBe(1.0);
    expect(DIFFICULTY_PRESETS.normal.zombieSpeedMultiplier).toBe(1.0);
    expect(DIFFICULTY_PRESETS.normal.lootMultiplier).toBe(1.0);
  });

  it('each preset label matches its key', () => {
    for (const [key, preset] of Object.entries(DIFFICULTY_PRESETS)) {
      expect(preset.label).toBe(key);
    }
  });
});

describe('getSavedDifficulty', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns "normal" when nothing stored', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(getSavedDifficulty()).toBe('normal');
  });

  it('returns stored difficulty level', () => {
    const levels: DifficultyLevel[] = ['easy', 'normal', 'hard', 'extreme', 'nightmare'];
    for (const level of levels) {
      vi.stubGlobal('localStorage', { getItem: () => level });
      expect(getSavedDifficulty()).toBe(level);
    }
  });

  it('returns "normal" for invalid stored value', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'invalid' });
    expect(getSavedDifficulty()).toBe('normal');
  });

  it('returns "normal" when localStorage is unavailable', () => {
    // Simulate server-side environment
    vi.stubGlobal('localStorage', undefined);
    expect(getSavedDifficulty()).toBe('normal');
  });
});

describe('isNightmareUnlocked / unlockNightmare', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns false when flag is not set', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(isNightmareUnlocked()).toBe(false);
  });

  it('returns true after unlockNightmare()', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
    });
    expect(isNightmareUnlocked()).toBe(false);
    unlockNightmare();
    expect(isNightmareUnlocked()).toBe(true);
  });

  it('NIGHTMARE_UNLOCK_WAVE is a positive integer', () => {
    expect(Number.isInteger(NIGHTMARE_UNLOCK_WAVE)).toBe(true);
    expect(NIGHTMARE_UNLOCK_WAVE).toBeGreaterThan(0);
  });
});

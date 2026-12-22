import { describe, expect, it } from 'vitest';

import { deriveSetSeed, setIndexForWave, THEMES, themeForWave } from './themes';

describe('themeForWave', () => {
  it('keeps the bunker for the first nine waves', () => {
    for (const wave of [1, 2, 5, 9]) {
      expect(themeForWave(wave)).toBe('bunker');
    }
  });

  it('descends into the lab at wave 10 and the hive at wave 20', () => {
    expect(themeForWave(9)).toBe('bunker');
    expect(themeForWave(10)).toBe('lab');
    expect(themeForWave(19)).toBe('lab');
    expect(themeForWave(20)).toBe('hive');
  });

  it('stays in the hive — the descent does not loop back', () => {
    expect(themeForWave(35)).toBe('hive');
    expect(themeForWave(100)).toBe('hive');
  });
});

describe('setIndexForWave', () => {
  it('groups waves into sets of ten', () => {
    expect(setIndexForWave(1)).toBe(0);
    expect(setIndexForWave(9)).toBe(0);
    expect(setIndexForWave(10)).toBe(1);
    expect(setIndexForWave(20)).toBe(2);
  });
});

describe('deriveSetSeed', () => {
  it('leaves the first set on the original seed', () => {
    // Guarantees an existing seed code still produces the map it always did.
    expect(deriveSetSeed(1337, 0)).toBe(1337);
    expect(deriveSetSeed(0, 0)).toBe(0);
  });

  it('gives each later set a different seed', () => {
    const seeds = [0, 1, 2, 3].map((i) => deriveSetSeed(1337, i));
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  it('is deterministic', () => {
    expect(deriveSetSeed(4242, 2)).toBe(deriveSetSeed(4242, 2));
  });

  it('returns an unsigned 32-bit value even for negative seeds', () => {
    // seedFromCode can produce negatives; Mulberry32 must not receive NaN.
    const seed = deriveSetSeed(-99999, 1);
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThanOrEqual(0xffffffff);
  });

  it('decorrelates neighbouring seeds', () => {
    const a = deriveSetSeed(1000, 1);
    const b = deriveSetSeed(1001, 1);
    expect(Math.abs(a - b)).toBeGreaterThan(0);
  });
});

describe('THEMES', () => {
  it('reproduces the pre-theme constants for the bunker', () => {
    // Waves 1-9 must render exactly as before, otherwise this whole layer is a
    // visual regression rather than an addition.
    const bunker = THEMES.bunker;
    expect(bunker.wallPalette.base).toBe(0x3a4a42);
    expect(bunker.wallPalette.highlight).toBe(0x506050);
    expect(bunker.wallPalette.shadow).toBe(0x283832);
    expect(bunker.wallPalette.crack).toBe(0x2e382e);
    expect(bunker.wallPalette.moss).toBe(0x304030);
    expect(bunker.wallPalette.graffiti).toBe(0x584040);
    expect(bunker.floorBaseColor).toBe(0x555565);
    expect(bunker.fogDarkness).toBe(0.62);
    expect(bunker.lightColorOverrides).toEqual({});
    expect(bunker.lightBrokenChanceDelta).toBe(0);
    expect(bunker.lightFlickerDelta).toBe(0);
  });

  it('gets progressively darker on the way down', () => {
    expect(THEMES.hive.fogDarkness).toBeGreaterThan(THEMES.bunker.fogDarkness);
  });

  it('gives every theme its own wall texture and palette', () => {
    const ids = Object.values(THEMES).map((t) => t.wallTextureId);
    expect(new Set(ids).size).toBe(ids.length);

    const bases = Object.values(THEMES).map((t) => t.wallPalette.base);
    expect(new Set(bases).size).toBe(bases.length);
  });

  it('keys each theme by its own id', () => {
    for (const [key, theme] of Object.entries(THEMES)) {
      expect(theme.id).toBe(key);
    }
  });
});

import { describe, expect, it } from 'vitest';

import { generateSeedCode, Mulberry32, seedFromCode } from './mulberry32';

describe('Mulberry32', () => {
  it('produces values in [0, 1)', () => {
    const rng = new Mulberry32(12345);
    for (let i = 0; i < 100; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('is deterministic — same seed produces same sequence', () => {
    const a = new Mulberry32(42);
    const b = new Mulberry32(42);
    for (let i = 0; i < 50; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('different seeds produce different sequences', () => {
    const a = new Mulberry32(1);
    const b = new Mulberry32(2);
    // Very unlikely to match all 10
    let matches = 0;
    for (let i = 0; i < 10; i++) {
      if (a.next() === b.next()) matches++;
    }
    expect(matches).toBeLessThan(10);
  });

  it('nextInt returns integers in [min, max]', () => {
    const rng = new Mulberry32(999);
    for (let i = 0; i < 100; i++) {
      const v = rng.nextInt(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('chance(1) always returns true', () => {
    const rng = new Mulberry32(1);
    for (let i = 0; i < 20; i++) {
      expect(rng.chance(1)).toBe(true);
    }
  });

  it('chance(0) always returns false', () => {
    const rng = new Mulberry32(1);
    for (let i = 0; i < 20; i++) {
      expect(rng.chance(0)).toBe(false);
    }
  });

  it('shuffle is deterministic', () => {
    const a = new Mulberry32(777);
    const b = new Mulberry32(777);
    const arr1 = [1, 2, 3, 4, 5];
    const arr2 = [1, 2, 3, 4, 5];
    a.shuffle(arr1);
    b.shuffle(arr2);
    expect(arr1).toEqual(arr2);
  });
});

describe('seedFromCode', () => {
  it('produces same seed for same code', () => {
    expect(seedFromCode('ABC123')).toBe(seedFromCode('ABC123'));
  });

  it('produces different seeds for different codes', () => {
    expect(seedFromCode('ABC123')).not.toBe(seedFromCode('XYZ789'));
  });
});

describe('generateSeedCode', () => {
  it('returns 6-character uppercase alphanumeric string', () => {
    const code = generateSeedCode();
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
  });
});

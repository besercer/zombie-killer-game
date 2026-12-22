import { afterEach, describe, expect, it, vi } from 'vitest';

import { brightnessToFogDarkness, getBrightness, initBrightness, setBrightness } from './brightness';
import { DEFAULT_FOG_DARKNESS, getFogDarkness, setFogDarkness } from './fog-overlay';

const storageMap = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => { storageMap.set(key, value); },
  removeItem: (key: string) => { storageMap.delete(key); },
});

describe('brightness', () => {
  afterEach(() => {
    storageMap.clear();
    setFogDarkness(DEFAULT_FOG_DARKNESS);
  });

  describe('brightnessToFogDarkness', () => {
    it('maps the 0.5 default to DEFAULT_FOG_DARKNESS', () => {
      expect(brightnessToFogDarkness(0.5)).toBeCloseTo(DEFAULT_FOG_DARKNESS);
    });

    it('is monotonically decreasing (brighter slider → less fog)', () => {
      const values = [0, 0.25, 0.5, 0.75, 1].map(brightnessToFogDarkness);
      for (let i = 1; i < values.length; i++) {
        const prev = values[i - 1];
        const curr = values[i];
        if (prev === undefined || curr === undefined) throw new Error('expected values');
        expect(curr).toBeLessThan(prev);
      }
    });

    it('clamps to the safe darkness range', () => {
      expect(brightnessToFogDarkness(-5)).toBeLessThanOrEqual(0.85);
      expect(brightnessToFogDarkness(0)).toBeLessThanOrEqual(0.85);
      expect(brightnessToFogDarkness(1)).toBeGreaterThanOrEqual(0.05);
      expect(brightnessToFogDarkness(99)).toBeGreaterThanOrEqual(0.05);
    });
  });

  describe('setBrightness / getBrightness', () => {
    it('persists to localStorage and applies fog darkness', () => {
      setBrightness(0.8);
      expect(storageMap.get('zk-brightness')).toBe('0.8');
      expect(getFogDarkness()).toBeCloseTo(brightnessToFogDarkness(0.8));
    });

    it('clamps input to 0..1', () => {
      setBrightness(3);
      expect(getBrightness()).toBe(1);
      setBrightness(-1);
      expect(getBrightness()).toBe(0);
    });

    it('defaults to 0.5 for missing or corrupt values', () => {
      expect(getBrightness()).toBe(0.5);
      storageMap.set('zk-brightness', 'garbage');
      expect(getBrightness()).toBe(0.5);
    });
  });

  describe('initBrightness', () => {
    it('applies the saved value on startup', () => {
      storageMap.set('zk-brightness', '0.2');
      initBrightness();
      expect(getFogDarkness()).toBeCloseTo(brightnessToFogDarkness(0.2));
    });
  });
});

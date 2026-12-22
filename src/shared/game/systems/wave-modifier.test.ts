import { weatherConfig } from '@shared/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { gameRandom } from '../rng';

import {
  COMBAT_MODIFIERS,
  getModifierScaling,
  MODIFIER_COLORS,
  MODIFIER_START_WAVE,
  selectWaveModifier,
  WAVE_MODIFIERS,
  WEATHER_MODIFIER_SHARE,
  WEATHER_MODIFIERS,
  type WaveModifier,
} from './wave-modifier';

// Modifier draws go through the seeded gameplay RNG, not Math.random. Keep the
// real implementation as the default so unmocked tests still see real spread,
// and override individual draws where a specific roll is the point of the test.
vi.mock('../rng', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rng')>();
  return { ...actual, gameRandom: vi.fn(actual.gameRandom) };
});

describe('wave-modifier', () => {
  afterEach(() => {
    vi.mocked(gameRandom).mockReset();
    vi.restoreAllMocks();
  });

  describe('WAVE_MODIFIERS', () => {
    it('contains 11 modifier types (8 combat + 3 weather)', () => {
      expect(WAVE_MODIFIERS).toHaveLength(11);
      expect(COMBAT_MODIFIERS).toHaveLength(8);
      expect(WEATHER_MODIFIERS).toHaveLength(3);
    });

    it('includes all expected modifiers', () => {
      expect(WAVE_MODIFIERS).toContain('horde');
      expect(WAVE_MODIFIERS).toContain('armored');
      expect(WAVE_MODIFIERS).toContain('chaotic');
      expect(WAVE_MODIFIERS).toContain('darkness');
      expect(WAVE_MODIFIERS).toContain('speed_surge');
      expect(WAVE_MODIFIERS).toContain('swarm');
      expect(WAVE_MODIFIERS).toContain('berserker');
      expect(WAVE_MODIFIERS).toContain('fortified');
      expect(WAVE_MODIFIERS).toContain('rain');
      expect(WAVE_MODIFIERS).toContain('storm');
      expect(WAVE_MODIFIERS).toContain('blackout');
    });

    it('weather modifiers are not part of the combat pool', () => {
      for (const m of WEATHER_MODIFIERS) {
        expect(COMBAT_MODIFIERS).not.toContain(m);
      }
    });
  });

  describe('MODIFIER_START_WAVE', () => {
    it('is 5', () => {
      expect(MODIFIER_START_WAVE).toBe(5);
    });
  });

  describe('MODIFIER_COLORS', () => {
    it('has a color for every modifier', () => {
      for (const mod of WAVE_MODIFIERS) {
        expect(MODIFIER_COLORS[mod]).toBeDefined();
        expect(typeof MODIFIER_COLORS[mod]).toBe('string');
      }
    });
  });

  describe('selectWaveModifier', () => {
    it('returns undefined for waves below 5', () => {
      for (let w = 1; w < 5; w++) {
        expect(selectWaveModifier(w)).toBeUndefined();
      }
    });

    it('returns undefined or a valid modifier for wave 5 (probabilistic)', () => {
      let someModifier = false;
      for (let i = 0; i < 100; i++) {
        const mod = selectWaveModifier(5);
        if (mod !== undefined) {
          someModifier = true;
          expect(WAVE_MODIFIERS).toContain(mod);
        }
      }
      // At 33% probability, out of 100 tries we should get at least 1
      expect(someModifier).toBe(true);
    });

    it('returns a valid modifier for high waves (80% probability)', () => {
      let modCount = 0;
      for (let i = 0; i < 100; i++) {
        const mod = selectWaveModifier(50);
        if (mod !== undefined) {
          modCount++;
          expect(WAVE_MODIFIERS).toContain(mod);
        }
      }
      // At 80% probability, out of 100 tries we expect ~80 modifiers
      expect(modCount).toBeGreaterThan(50);
    });

    // gameRandom() call order: 1. probability roll, 2. weather-vs-combat roll, 3. index roll
    it('picks a weather modifier when the weather roll is below the 25% share', () => {
      const roll = vi.mocked(gameRandom);
      roll.mockReturnValueOnce(0); // probability roll → modifier happens
      roll.mockReturnValueOnce(WEATHER_MODIFIER_SHARE - 0.01); // weather branch
      roll.mockReturnValueOnce(0); // index 0 → rain
      expect(selectWaveModifier(20)).toBe('rain');
    });

    it('picks a combat modifier when the weather roll is above the 25% share', () => {
      const roll = vi.mocked(gameRandom);
      roll.mockReturnValueOnce(0); // probability roll
      roll.mockReturnValueOnce(WEATHER_MODIFIER_SHARE + 0.01); // combat branch
      roll.mockReturnValueOnce(0); // index 0 → horde
      expect(selectWaveModifier(20)).toBe('horde');
    });

    it('never selects blackout below its minWave', () => {
      const wave = weatherConfig.blackout.minWave - 1;
      const roll = vi.mocked(gameRandom);
      roll.mockReturnValueOnce(0); // probability roll
      roll.mockReturnValueOnce(0.1); // weather branch
      roll.mockReturnValueOnce(0.99); // last index of the filtered pool
      // Pool below minWave is [rain, storm] → highest index is storm
      expect(selectWaveModifier(wave)).toBe('storm');
    });

    it('selects blackout from its minWave onwards', () => {
      const wave = weatherConfig.blackout.minWave;
      const roll = vi.mocked(gameRandom);
      roll.mockReturnValueOnce(0); // probability roll
      roll.mockReturnValueOnce(0.1); // weather branch
      roll.mockReturnValueOnce(0.99); // last index → blackout
      expect(selectWaveModifier(wave)).toBe('blackout');
    });
  });

  describe('getModifierScaling', () => {
    it('horde: +50% count, -30% HP', () => {
      const s = getModifierScaling('horde');
      expect(s.zombieCountMultiplier).toBe(1.5);
      expect(s.hpMultiplier).toBe(0.7);
      expect(s.speedMultiplier).toBe(1.0);
      expect(s.lightRadiusOverride).toBe(0);
      expect(s.allTypesAvailable).toBe(false);
    });

    it('armored: 2x HP, -30% count', () => {
      const s = getModifierScaling('armored');
      expect(s.zombieCountMultiplier).toBe(0.7);
      expect(s.hpMultiplier).toBe(2.0);
      expect(s.speedMultiplier).toBe(1.0);
    });

    it('chaotic: all types available', () => {
      const s = getModifierScaling('chaotic');
      expect(s.allTypesAvailable).toBe(true);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.hpMultiplier).toBe(1.0);
    });

    it('darkness: reduced FOV radius', () => {
      const s = getModifierScaling('darkness');
      expect(s.lightRadiusOverride).toBe(60);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.speedMultiplier).toBe(1.0);
    });

    it('speed_surge: +40% speed', () => {
      const s = getModifierScaling('speed_surge');
      expect(s.speedMultiplier).toBe(1.4);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.hpMultiplier).toBe(1.0);
    });

    it('swarm: 2x count, 0.4x HP, faster', () => {
      const s = getModifierScaling('swarm');
      expect(s.zombieCountMultiplier).toBe(2.0);
      expect(s.hpMultiplier).toBe(0.4);
      expect(s.speedMultiplier).toBe(1.2);
    });

    it('berserker: all types, faster and tougher', () => {
      const s = getModifierScaling('berserker');
      expect(s.allTypesAvailable).toBe(true);
      expect(s.speedMultiplier).toBe(1.3);
      expect(s.hpMultiplier).toBe(1.3);
    });

    it('fortified: very few, 3x HP, slower', () => {
      const s = getModifierScaling('fortified');
      expect(s.zombieCountMultiplier).toBe(0.5);
      expect(s.hpMultiplier).toBe(3.0);
      expect(s.speedMultiplier).toBe(0.85);
    });

    it('rain: purely atmospheric (neutral scaling)', () => {
      const s = getModifierScaling('rain');
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.hpMultiplier).toBe(1.0);
      expect(s.speedMultiplier).toBe(1.0);
      expect(s.lightRadiusOverride).toBe(0);
      expect(s.allTypesAvailable).toBe(false);
    });

    it('storm: +10% speed, otherwise neutral', () => {
      const s = getModifierScaling('storm');
      expect(s.speedMultiplier).toBe(1.1);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.hpMultiplier).toBe(1.0);
      expect(s.lightRadiusOverride).toBe(0);
    });

    it('blackout: light radius from weather.json, more generous than darkness', () => {
      const s = getModifierScaling('blackout');
      expect(s.lightRadiusOverride).toBe(weatherConfig.blackout.lightRadiusOverride);
      expect(s.lightRadiusOverride).toBeGreaterThan(getModifierScaling('darkness').lightRadiusOverride);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.speedMultiplier).toBe(1.0);
    });

    it('returns neutral scaling for unknown modifiers (version-skew guard)', () => {
      const s = getModifierScaling('mystery_future_modifier' as unknown as WaveModifier);
      expect(s.zombieCountMultiplier).toBe(1.0);
      expect(s.hpMultiplier).toBe(1.0);
      expect(s.speedMultiplier).toBe(1.0);
      expect(s.lightRadiusOverride).toBe(0);
      expect(s.allTypesAvailable).toBe(false);
    });

    it('covers all modifiers', () => {
      for (const mod of WAVE_MODIFIERS) {
        const s = getModifierScaling(mod);
        expect(s).toBeDefined();
        expect(typeof s.zombieCountMultiplier).toBe('number');
        expect(typeof s.hpMultiplier).toBe('number');
        expect(typeof s.speedMultiplier).toBe('number');
      }
    });
  });
});

import type { WaveConfig, ZombiesConfig } from '@shared/config';
import { waveConfig } from '@shared/config';
import type { DifficultyPreset } from '@shared/config/difficulty';
import { DIFFICULTY_PRESETS } from '@shared/config/difficulty';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gameRandom } from '../rng';

import {
  applyHpScaling,
  applyLootScaling,
  applySpeedScaling,
  calculateWaveScaling,
  getAvailableTypes,
  getBossTypeForWave,
  isBossWave,
  lootWaveFactor,
  selectZombieType,
} from './wave-scaling';

// Type selection draws from the seeded gameplay RNG, not Math.random. Default to
// the real implementation so unmocked tests keep real behaviour.
vi.mock('../rng', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rng')>();
  return { ...actual, gameRandom: vi.fn(actual.gameRandom) };
});

const WAVE_CONFIG: WaveConfig = {
  baseZombieCount: 10,
  zombieCountGrowth: 1.15,
  taperStartWave: 12,
  postTaperZombiesPerWave: 6,
  maxCombinedHpMultiplier: 4.0,
  maxCombinedCountMultiplier: 2.5,
  baseHpMultiplier: 1.0,
  hpGrowthPerWave: 0.08,
  spawnIntervalBase: 2.0,
  spawnIntervalDecay: 0.92,
  spawnIntervalMin: 0.3,
  soloScaleFactor: 0.7,
  prepDuration: 15,
  startPrepDuration: 3,
  completeDelay: 2,
  // Mirrors the production spread on purpose: without a LATE unlock in the
  // fixture, no test here can see whether a modifier bypasses the table (#615).
  typeUnlocks: { fast: 3, tank: 5, exploding: 7, splitter: 12, shielded: 20 },
  // Late types deliberately carry no weight — weighted selection must stay on
  // the four types the existing expectations are built on.
  typeWeights: { standard: 60, fast: 20, tank: 10, exploding: 10 },
  maxConcurrentZombies: 150,
  lootGrowthPerWave: 0.05,
};

const ZOMBIES_CONFIG: ZombiesConfig = {
  standard: { hp: 100, speed: 80, damage: 10, attackCooldown: 1.0, size: 16, lootValue: 10, dropChance: 0, dropTable: [] },
  fast: { hp: 50, speed: 180, damage: 8, attackCooldown: 0.8, size: 14, lootValue: 15, dropChance: 0, dropTable: [] },
  tank: { hp: 500, speed: 40, damage: 25, attackCooldown: 1.5, size: 24, lootValue: 50, dropChance: 0, dropTable: [] },
  exploding: {
    hp: 60, speed: 100, damage: 8, attackCooldown: 1.0, size: 16, lootValue: 20,
    explosionRadius: 96, explosionDamage: 80, dropChance: 0, dropTable: [],
  },
  splitter: { hp: 120, speed: 90, damage: 10, attackCooldown: 1.0, size: 18, lootValue: 25, dropChance: 0, dropTable: [] },
  shielded: {
    hp: 200, speed: 70, damage: 14, attackCooldown: 1.1, size: 18, lootValue: 40,
    dropChance: 0, dropTable: [], frontalDamageReduction: 0.75, frontalArcDeg: 120,
  },
};

describe('Wave Scaling', () => {
  beforeEach(() => {
    vi.mocked(gameRandom).mockReturnValue(0);
  });

  afterEach(() => {
    vi.mocked(gameRandom).mockReset();
    vi.restoreAllMocks();
  });

  // ── Zombie Count ──

  describe('zombie count', () => {
    it('wave 1 = base count (10) for full multiplayer (4p)', () => {
      const scaling = calculateWaveScaling(1, WAVE_CONFIG, 4);
      expect(scaling.zombieCount).toBe(10);
    });

    it('wave 1 solo = base * soloFactor (ceil(7))', () => {
      const scaling = calculateWaveScaling(1, WAVE_CONFIG, 1);
      expect(scaling.zombieCount).toBe(7); // ceil(10 * 0.7)
    });

    it('graduated scaling: 2 players = 0.8x, 3 players = 0.9x (#251)', () => {
      const solo = calculateWaveScaling(1, WAVE_CONFIG, 1);
      const duo = calculateWaveScaling(1, WAVE_CONFIG, 2);
      const trio = calculateWaveScaling(1, WAVE_CONFIG, 3);
      const quad = calculateWaveScaling(1, WAVE_CONFIG, 4);

      expect(solo.zombieCount).toBe(7);  // ceil(10 * 0.7)
      expect(duo.zombieCount).toBe(8);   // ceil(10 * 0.8)
      expect(trio.zombieCount).toBe(9);   // ceil(10 * 0.9)
      expect(quad.zombieCount).toBe(10);  // ceil(10 * 1.0)
    });

    it('wave 2 grows exponentially', () => {
      const scaling = calculateWaveScaling(2, WAVE_CONFIG, 4);
      // 10 * 1.15^1 = 11.5 → ceil = 12
      expect(scaling.zombieCount).toBe(12);
    });

    it('wave 5 continues exponential growth', () => {
      const scaling = calculateWaveScaling(5, WAVE_CONFIG, 4);
      // 10 * 1.15^4 = 10 * 1.74900... = 17.49 → ceil = 18
      expect(scaling.zombieCount).toBe(18);
    });

    it('wave 10 continues exponential growth', () => {
      const scaling = calculateWaveScaling(10, WAVE_CONFIG, 4);
      // 10 * 1.15^9 = 10 * 3.517... = 35.17 → ceil = 36
      expect(scaling.zombieCount).toBe(36);
    });

    it('switches from exponential to a flat increment at taperStartWave', () => {
      // Below the taper the curve compounds; above it each wave adds a constant.
      const atTaper = calculateWaveScaling(12, WAVE_CONFIG, 4).zombieCount;
      const plusOne = calculateWaveScaling(13, WAVE_CONFIG, 4).zombieCount;
      const plusTwo = calculateWaveScaling(14, WAVE_CONFIG, 4).zombieCount;

      expect(plusOne - atTaper).toBe(WAVE_CONFIG.postTaperZombiesPerWave);
      expect(plusTwo - plusOne).toBe(WAVE_CONFIG.postTaperZombiesPerWave);
    });

    it('keeps the shipped curve off the concurrent cap', () => {
      // Guards the real waves.json, not a synthetic fixture: pure exponential
      // growth put wave 20 solo at 244 against a cap of 200, so the extra
      // difficulty never reached the player at all.
      const wave20Solo = calculateWaveScaling(20, waveConfig, 1);
      const wave30FourPlayers = calculateWaveScaling(30, waveConfig, 4);

      expect(wave20Solo.zombieCount).toBeLessThan(waveConfig.maxConcurrentZombies);
      expect(wave30FourPlayers.zombieCount).toBeLessThan(waveConfig.maxConcurrentZombies);
    });

    it('matches the intended solo curve', () => {
      // Measured without boss waves, because 10/15/20/25/30 are all boss waves
      // and carry the separate 0.5 reduction — the plan's targets describe the
      // underlying curve. Wave 5 lands on 20 rather than the planned 19 purely
      // because 19.0117 gets ceil'd: a rounding artefact, not a different curve.
      const noBoss: WaveConfig = { ...waveConfig, bossWaves: [] };
      const solo = (w: number): number => calculateWaveScaling(w, noBoss, 1).zombieCount;

      expect(solo(10)).toBe(40);
      expect(solo(15)).toBe(67);
      expect(solo(20)).toBe(88);
      expect(solo(25)).toBe(109);
      expect(solo(30)).toBe(130);
    });

    it('thins out regular zombies on boss waves', () => {
      const noBoss: WaveConfig = { ...waveConfig, bossWaves: [] };
      const raw = calculateWaveScaling(10, noBoss, 1).zombieCount;
      const bossWave = calculateWaveScaling(10, waveConfig, 1).zombieCount;

      // Reduced horde (bossWaveZombieReduction, 0.35 since DD2 —
      // boss fights are duels, not marathons), plus the boss itself.
      expect(bossWave).toBe(Math.ceil(raw * (waveConfig.bossWaveZombieReduction ?? 0.5)) + 1);
    });

    it('growth slows down over time and stays bounded', () => {
      const wave30 = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const wave50 = calculateWaveScaling(50, WAVE_CONFIG, 4);
      const wave100 = calculateWaveScaling(100, WAVE_CONFIG, 4);

      // Linear growth means the *ratio* between waves keeps shrinking.
      const growth30to50 = wave50.zombieCount / wave30.zombieCount;
      const growth50to100 = wave100.zombieCount / wave50.zombieCount;
      expect(growth50to100).toBeLessThan(growth30to50 * 2);

      expect(wave100.zombieCount).toBeLessThan(1000);
    });

    it('caps the combined difficulty x modifier count multiplier', () => {
      // extreme (1.6) x horde would stack past the ceiling if left unbounded.
      const extreme = DIFFICULTY_PRESETS.extreme;
      const capped = calculateWaveScaling(10, WAVE_CONFIG, 4, extreme, 'horde');
      const base = calculateWaveScaling(10, WAVE_CONFIG, 4);

      const effective = capped.zombieCount / base.zombieCount;
      expect(effective).toBeLessThanOrEqual((WAVE_CONFIG.maxCombinedCountMultiplier ?? Infinity) + 0.05);
    });

    it('caps the combined difficulty x modifier HP multiplier', () => {
      // The pairing that motivated the cap: extreme x fortified reached 6x HP.
      const extreme = DIFFICULTY_PRESETS.extreme;
      const capped = calculateWaveScaling(10, WAVE_CONFIG, 4, extreme, 'fortified');
      const unmodified = calculateWaveScaling(10, WAVE_CONFIG, 4);

      const effective = capped.hpMultiplier / unmodified.hpMultiplier;
      expect(effective).toBeLessThanOrEqual(WAVE_CONFIG.maxCombinedHpMultiplier ?? Infinity);
    });

    it('is deterministic (same inputs = same outputs)', () => {
      const a = calculateWaveScaling(15, WAVE_CONFIG, 4);
      const b = calculateWaveScaling(15, WAVE_CONFIG, 4);
      expect(a.zombieCount).toBe(b.zombieCount);
      expect(a.hpMultiplier).toBe(b.hpMultiplier);
      expect(a.spawnInterval).toBe(b.spawnInterval);
    });
  });

  // ── HP Multiplier ──

  describe('HP multiplier', () => {
    it('wave 1 = base HP multiplier (1.0)', () => {
      const scaling = calculateWaveScaling(1, WAVE_CONFIG, 4);
      expect(scaling.hpMultiplier).toBe(1.0);
    });

    it('wave 2 increases by hpGrowthPerWave (0.08)', () => {
      const scaling = calculateWaveScaling(2, WAVE_CONFIG, 4);
      expect(scaling.hpMultiplier).toBeCloseTo(1.08, 2);
    });

    it('wave 5 has noticeable HP increase', () => {
      const scaling = calculateWaveScaling(5, WAVE_CONFIG, 4);
      // 1.0 + 0.08 * (5-1) = 1.32
      expect(scaling.hpMultiplier).toBeCloseTo(1.32, 2);
    });

    it('wave 10 has significant HP increase', () => {
      const scaling = calculateWaveScaling(10, WAVE_CONFIG, 4);
      // 1.0 + 0.08 * (10-1) = 1.72
      expect(scaling.hpMultiplier).toBeCloseTo(1.72, 2);
    });

    it('HP growth uses diminishing returns above wave 30', () => {
      const wave30 = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const wave50 = calculateWaveScaling(50, WAVE_CONFIG, 4);

      // wave 30: 1.0 + 0.08 * 29 = 3.32
      expect(wave30.hpMultiplier).toBeCloseTo(3.32, 2);

      // wave 50: effective wave = 30 + sqrt(20) ≈ 34.47
      // 1.0 + 0.08 * (34.47 - 1) ≈ 3.68
      expect(wave50.hpMultiplier).toBeLessThan(5.0);
      expect(wave50.hpMultiplier).toBeGreaterThan(wave30.hpMultiplier);
    });

    it('HP multiplier is independent of player count', () => {
      const solo = calculateWaveScaling(10, WAVE_CONFIG, 1);
      const multi = calculateWaveScaling(10, WAVE_CONFIG, 4);
      expect(solo.hpMultiplier).toBe(multi.hpMultiplier);
    });
  });

  // ── Spawn Interval ──

  describe('spawn interval', () => {
    it('wave 1 = base interval (2.0s)', () => {
      const scaling = calculateWaveScaling(1, WAVE_CONFIG, 4);
      expect(scaling.spawnInterval).toBe(2.0);
    });

    it('wave 2 decays by spawnIntervalDecay (0.92)', () => {
      const scaling = calculateWaveScaling(2, WAVE_CONFIG, 4);
      // 2.0 * 0.92 = 1.84
      expect(scaling.spawnInterval).toBeCloseTo(1.84, 2);
    });

    it('interval never goes below minimum (0.3s)', () => {
      const scaling = calculateWaveScaling(100, WAVE_CONFIG, 4);
      expect(scaling.spawnInterval).toBe(0.3);
    });

    it('reaches minimum around wave 23', () => {
      // 2.0 * 0.92^22 ≈ 0.335 (just above 0.3)
      const wave22 = calculateWaveScaling(22, WAVE_CONFIG, 4);
      expect(wave22.spawnInterval).toBeGreaterThan(0.3);

      // 2.0 * 0.92^24 ≈ 0.268 (below 0.3, clamped to 0.3)
      const wave25 = calculateWaveScaling(25, WAVE_CONFIG, 4);
      expect(wave25.spawnInterval).toBe(0.3);
    });
  });

  // ── Type Availability ──

  describe('type availability', () => {
    it('wave 1: only standard available', () => {
      const types = getAvailableTypes(1, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toEqual(['standard']);
    });

    it('wave 2: still only standard', () => {
      const types = getAvailableTypes(2, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toEqual(['standard']);
    });

    it('wave 3: standard + fast unlocked', () => {
      const types = getAvailableTypes(3, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toContain('standard');
      expect(types).toContain('fast');
      expect(types).not.toContain('tank');
    });

    it('wave 5: standard + fast + tank unlocked', () => {
      const types = getAvailableTypes(5, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toContain('standard');
      expect(types).toContain('fast');
      expect(types).toContain('tank');
      expect(types).not.toContain('exploding');
    });

    it('wave 7: the early tier is unlocked, the late tier is not', () => {
      const types = getAvailableTypes(7, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toHaveLength(4);
      expect(types).toContain('standard');
      expect(types).toContain('fast');
      expect(types).toContain('tank');
      expect(types).toContain('exploding');
      expect(types).not.toContain('splitter');
      expect(types).not.toContain('shielded');
    });

    it('wave 100: every type is available', () => {
      const types = getAvailableTypes(100, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(types).toHaveLength(Object.keys(ZOMBIES_CONFIG).length);
    });
  });

  // ── Type Selection ──

  describe('type selection', () => {
    it('wave 1: always selects standard', () => {
      const type = selectZombieType(1, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('standard');
    });

    it('wave 7: selects based on weights (Math.random=0 → standard)', () => {
      // With Math.random()=0: roll=0, standard has weight 60
      // 0 - 60 = -60 < 0 → standard
      const type = selectZombieType(7, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('standard');
    });

    it('wave 7: selects fast when roll falls in fast range', () => {
      // Weights at wave 7: standard=60, fast=20, tank=10, exploding=10
      // Total = 100. Fast range: 60-80 → need roll in [60, 80) / 100
      vi.mocked(gameRandom).mockReturnValue(0.65); // roll = 65
      const type = selectZombieType(7, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('fast');
    });

    it('wave 7: selects tank when roll falls in tank range', () => {
      // Tank range: 80-90 → need roll in [80, 90) / 100
      vi.mocked(gameRandom).mockReturnValue(0.85);
      const type = selectZombieType(7, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('tank');
    });

    it('wave 7: selects exploding when roll falls in exploding range', () => {
      // Exploding range: 90-100 → need roll in [90, 100) / 100
      vi.mocked(gameRandom).mockReturnValue(0.95);
      const type = selectZombieType(7, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('exploding');
    });

    it('wave 3: only selects from available types (standard + fast)', () => {
      // At wave 3: standard(60) + fast(20) = total 80
      // roll = 0.9 * 80 = 72 → 72-60=12, 12-20=-8 < 0 → fast
      vi.mocked(gameRandom).mockReturnValue(0.9);
      const type = selectZombieType(3, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(type).toBe('fast');
    });
  });

  // ── HP Scaling Application ──

  describe('applyHpScaling', () => {
    it('applies HP multiplier to zombie config', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyHpScaling(base, 1.5);
      expect(scaled.hp).toBe(150); // ceil(100 * 1.5)
    });

    it('preserves other stats', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyHpScaling(base, 2.0);
      expect(scaled.speed).toBe(80);
      expect(scaled.damage).toBe(10);
      expect(scaled.size).toBe(16);
      expect(scaled.lootValue).toBe(10);
    });

    it('rounds HP up (ceil)', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyHpScaling(base, 1.08);
      expect(scaled.hp).toBe(108); // ceil(100 * 1.08) = 108
    });

    it('handles tank zombie HP scaling', () => {
      const base = ZOMBIES_CONFIG['tank'];
      if (!base) throw new Error('Missing tank config');
      const scaled = applyHpScaling(base, 1.32); // wave 5
      expect(scaled.hp).toBe(660); // ceil(500 * 1.32)
    });

    it('does not mutate original config', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      applyHpScaling(base, 2.0);
      expect(base.hp).toBe(100); // Unchanged
    });
  });

  // ── Loot Scaling ──

  describe('applyLootScaling', () => {
    it('returns base config unchanged at wave 1', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 1, 0.05);
      expect(scaled.lootValue).toBe(10);
    });

    it('increases loot at wave 5', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 5, 0.05);
      // round(10 * (1 + 4 * 0.05)) = round(10 * 1.2) = 12
      expect(scaled.lootValue).toBe(12);
    });

    it('scales loot at wave 10', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 10, 0.05);
      // round(10 * (1 + 9 * 0.05)) = round(10 * 1.45) = 15
      expect(scaled.lootValue).toBe(15);
    });

    it('scales higher loot values proportionally (tank)', () => {
      const base = ZOMBIES_CONFIG['tank'];
      if (!base) throw new Error('Missing tank config');
      const scaled = applyLootScaling(base, 10, 0.05);
      // round(50 * (1 + 9 * 0.05)) = round(50 * 1.45) = 73
      expect(scaled.lootValue).toBe(73);
    });

    it('returns base config when growth is 0', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 10, 0);
      expect(scaled.lootValue).toBe(10);
    });

    it('does not mutate original config', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      applyLootScaling(base, 10, 0.05);
      expect(base.lootValue).toBe(10);
    });
  });

  // ── Loot Wave Factor (shared helper, also used by the coins item pickup) ──

  describe('lootWaveFactor', () => {
    it('is 1 at wave 1 regardless of growth rate', () => {
      expect(lootWaveFactor(1, 0.05)).toBe(1);
    });

    it('is 1 when growth is 0, regardless of wave', () => {
      expect(lootWaveFactor(10, 0)).toBe(1);
    });

    it('grows linearly with wave number', () => {
      // 1 + (5 - 1) * 0.05 = 1.2
      expect(lootWaveFactor(5, 0.05)).toBeCloseTo(1.2);
      // 1 + (10 - 1) * 0.05 = 1.45
      expect(lootWaveFactor(10, 0.05)).toBeCloseTo(1.45);
    });

    it('matches the multiplier applyLootScaling derives internally', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const factor = lootWaveFactor(10, 0.05);
      const scaled = applyLootScaling(base, 10, 0.05);
      expect(scaled.lootValue).toBe(Math.round(base.lootValue * factor));
    });
  });

  // ── Difficulty Presets ──

  describe('difficulty presets', () => {
    const EASY: DifficultyPreset = {
      label: 'easy', zombieHpMultiplier: 0.7, zombieCountMultiplier: 0.7,
      zombieSpeedMultiplier: 0.9, lootMultiplier: 1.5, startingCurrency: 250, ammoMultiplier: 1.5,
    };
    const HARD: DifficultyPreset = {
      label: 'hard', zombieHpMultiplier: 1.5, zombieCountMultiplier: 1.3,
      zombieSpeedMultiplier: 1.15, lootMultiplier: 0.7, startingCurrency: 75, ammoMultiplier: 0.75,
    };

    it('easy difficulty reduces zombie count', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const easy = calculateWaveScaling(5, WAVE_CONFIG, 4, EASY);
      expect(easy.zombieCount).toBeLessThan(normal.zombieCount);
      expect(easy.zombieCount).toBe(Math.ceil(normal.zombieCount * 0.7));
    });

    it('hard difficulty increases zombie count', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const hard = calculateWaveScaling(5, WAVE_CONFIG, 4, HARD);
      expect(hard.zombieCount).toBeGreaterThan(normal.zombieCount);
      expect(hard.zombieCount).toBe(Math.ceil(normal.zombieCount * 1.3));
    });

    it('easy difficulty reduces HP multiplier', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const easy = calculateWaveScaling(5, WAVE_CONFIG, 4, EASY);
      expect(easy.hpMultiplier).toBeCloseTo(normal.hpMultiplier * 0.7, 2);
    });

    it('hard difficulty increases HP multiplier', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const hard = calculateWaveScaling(5, WAVE_CONFIG, 4, HARD);
      expect(hard.hpMultiplier).toBeCloseTo(normal.hpMultiplier * 1.5, 2);
    });

    it('difficulty returns speedMultiplier and lootMultiplier', () => {
      const easy = calculateWaveScaling(5, WAVE_CONFIG, 4, EASY);
      expect(easy.speedMultiplier).toBe(0.9);
      expect(easy.lootMultiplier).toBe(1.5);

      const hard = calculateWaveScaling(5, WAVE_CONFIG, 4, HARD);
      expect(hard.speedMultiplier).toBe(1.15);
      expect(hard.lootMultiplier).toBe(0.7);
    });

    it('default (no difficulty) has neutral multipliers', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      expect(normal.speedMultiplier).toBe(1);
      expect(normal.lootMultiplier).toBe(1);
    });

    it('difficulty combines with solo scaling', () => {
      const soloEasy = calculateWaveScaling(5, WAVE_CONFIG, 1, EASY);
      const soloNormal = calculateWaveScaling(5, WAVE_CONFIG, 1);
      // Solo + easy should be fewer zombies than solo alone
      expect(soloEasy.zombieCount).toBeLessThan(soloNormal.zombieCount);
    });
  });

  // ── Speed Scaling ──

  describe('applySpeedScaling', () => {
    it('applies speed multiplier to zombie config', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applySpeedScaling(base, 1.15);
      expect(scaled.speed).toBe(92); // round(80 * 1.15)
    });

    it('returns same config when multiplier is 1', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applySpeedScaling(base, 1);
      expect(scaled).toBe(base); // Same reference (no copy)
    });

    it('preserves other stats', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applySpeedScaling(base, 0.9);
      expect(scaled.hp).toBe(100);
      expect(scaled.damage).toBe(10);
      expect(scaled.lootValue).toBe(10);
    });
  });

  // ── Loot Scaling with Difficulty ──

  describe('applyLootScaling with difficulty multiplier', () => {
    it('applies difficulty loot multiplier on top of wave scaling', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 5, 0.05, 1.5);
      // waveFactor = 1 + 4 * 0.05 = 1.2, total = 1.2 * 1.5 = 1.8
      // round(10 * 1.8) = 18
      expect(scaled.lootValue).toBe(18);
    });

    it('applies difficulty loot multiplier even at wave 1', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 1, 0.05, 1.5);
      // waveFactor = 1 (wave 1), total = 1 * 1.5 = 1.5
      // round(10 * 1.5) = 15
      expect(scaled.lootValue).toBe(15);
    });

    it('hard difficulty reduces loot', () => {
      const base = ZOMBIES_CONFIG['standard'];
      if (!base) throw new Error('Missing standard config');
      const scaled = applyLootScaling(base, 5, 0.05, 0.7);
      // waveFactor = 1.2, total = 1.2 * 0.7 = 0.84
      // round(10 * 0.84) = 8
      expect(scaled.lootValue).toBe(8);
    });
  });

  // ── Boss Wave Detection ──

  describe('boss wave detection', () => {
    const BOSS_CONFIG: WaveConfig = {
      ...WAVE_CONFIG,
      bossWaves: [
        { wave: 5, bossType: 'brute' },
        { wave: 10, bossType: 'necromancer' },
      ],
      bossWaveZombieReduction: 0.5,
    };

    it('isBossWave returns false for waves 1-4', () => {
      for (let w = 1; w <= 4; w++) {
        expect(isBossWave(w, BOSS_CONFIG)).toBe(false);
      }
    });

    it('isBossWave returns true for wave 5 (brute)', () => {
      expect(isBossWave(5, BOSS_CONFIG)).toBe(true);
    });

    it('isBossWave returns true for wave 10 (necromancer)', () => {
      expect(isBossWave(10, BOSS_CONFIG)).toBe(true);
    });

    it('isBossWave returns false for wave 6-9', () => {
      for (let w = 6; w <= 9; w++) {
        expect(isBossWave(w, BOSS_CONFIG)).toBe(false);
      }
    });

    it('boss waves cycle: wave 15 = brute again', () => {
      expect(isBossWave(15, BOSS_CONFIG)).toBe(true);
      expect(getBossTypeForWave(15, BOSS_CONFIG)).toBe('brute');
    });

    it('boss waves cycle: wave 20 = necromancer again', () => {
      expect(isBossWave(20, BOSS_CONFIG)).toBe(true);
      expect(getBossTypeForWave(20, BOSS_CONFIG)).toBe('necromancer');
    });

    it('getBossTypeForWave returns correct type', () => {
      expect(getBossTypeForWave(5, BOSS_CONFIG)).toBe('brute');
      expect(getBossTypeForWave(10, BOSS_CONFIG)).toBe('necromancer');
      expect(getBossTypeForWave(3, BOSS_CONFIG)).toBeUndefined();
    });

    it('isBossWave returns false when bossWaves is undefined', () => {
      expect(isBossWave(5, WAVE_CONFIG)).toBe(false);
    });

    it('isBossWave returns false when bossWaves is empty', () => {
      const emptyConfig = { ...WAVE_CONFIG, bossWaves: [] };
      expect(isBossWave(5, emptyConfig)).toBe(false);
    });
  });

  // ── Boss Wave Zombie Count ──

  describe('boss wave zombie count', () => {
    const BOSS_CONFIG: WaveConfig = {
      ...WAVE_CONFIG,
      bossWaves: [
        { wave: 5, bossType: 'brute' },
        { wave: 10, bossType: 'necromancer' },
      ],
      bossWaveZombieReduction: 0.5,
    };

    it('boss wave has reduced zombie count + 1 for boss', () => {
      const normal = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const boss = calculateWaveScaling(5, BOSS_CONFIG, 4);
      const expectedReduced = Math.ceil(normal.zombieCount * 0.5) + 1;
      expect(boss.zombieCount).toBe(expectedReduced);
    });

    it('non-boss waves have normal zombie count with boss config', () => {
      const withBoss = calculateWaveScaling(3, BOSS_CONFIG, 4);
      const withoutBoss = calculateWaveScaling(3, WAVE_CONFIG, 4);
      expect(withBoss.zombieCount).toBe(withoutBoss.zombieCount);
    });
  });

  // ── Boss Types Excluded from Random Selection ──

  describe('boss types excluded from random selection', () => {
    const ZOMBIES_WITH_BOSS: ZombiesConfig = {
      ...ZOMBIES_CONFIG,
      brute: { hp: 2000, speed: 35, damage: 40, attackCooldown: 2.0, size: 40, lootValue: 300, isBoss: true, dropChance: 1, dropTable: ['medkit'] },
    };

    it('getAvailableTypes excludes boss types', () => {
      const types = getAvailableTypes(10, WAVE_CONFIG, ZOMBIES_WITH_BOSS);
      expect(types).not.toContain('brute');
      expect(types).toContain('standard');
    });

    it('selectZombieType never returns a boss type', () => {
      for (let i = 0; i < 20; i++) {
        vi.mocked(gameRandom).mockReturnValue(i / 20);
        const type = selectZombieType(10, WAVE_CONFIG, ZOMBIES_WITH_BOSS);
        expect(type).not.toBe('brute');
      }
    });
  });

  // ── Config Modularity ──

  describe('config modularity', () => {
    it('changing baseZombieCount only affects zombie count', () => {
      const modified = { ...WAVE_CONFIG, baseZombieCount: 20 };
      const original = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const changed = calculateWaveScaling(5, modified, 4);

      // Zombie count should double
      expect(changed.zombieCount).toBeGreaterThan(original.zombieCount);

      // HP and interval should be identical
      expect(changed.hpMultiplier).toBe(original.hpMultiplier);
      expect(changed.spawnInterval).toBe(original.spawnInterval);
    });

    it('changing hpGrowthPerWave only affects HP multiplier', () => {
      const modified = { ...WAVE_CONFIG, hpGrowthPerWave: 0.16 };
      const original = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const changed = calculateWaveScaling(5, modified, 4);

      expect(changed.hpMultiplier).toBeGreaterThan(original.hpMultiplier);
      expect(changed.zombieCount).toBe(original.zombieCount);
      expect(changed.spawnInterval).toBe(original.spawnInterval);
    });

    it('changing spawnIntervalDecay only affects interval', () => {
      const modified = { ...WAVE_CONFIG, spawnIntervalDecay: 0.8 };
      const original = calculateWaveScaling(5, WAVE_CONFIG, 4);
      const changed = calculateWaveScaling(5, modified, 4);

      expect(changed.spawnInterval).toBeLessThan(original.spawnInterval);
      expect(changed.zombieCount).toBe(original.zombieCount);
      expect(changed.hpMultiplier).toBe(original.hpMultiplier);
    });

    it('fallback: missing config values default gracefully', () => {
      // typeUnlocks with unknown types → no crash
      const configWithExtra = {
        ...WAVE_CONFIG,
        typeUnlocks: { ...WAVE_CONFIG.typeUnlocks, unknown_type: 2 },
      };
      const types = getAvailableTypes(10, configWithExtra, ZOMBIES_CONFIG);
      // unknown_type is not in zombiesConfig, so not included
      expect(types).not.toContain('unknown_type');
    });
  });

  // ── Wave Modifiers ──

  describe('wave modifiers', () => {
    it('horde modifier increases zombie count and decreases HP', () => {
      const base = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const modified = calculateWaveScaling(30, WAVE_CONFIG, 4, undefined, 'horde');
      expect(modified.zombieCount).toBeGreaterThan(base.zombieCount);
      expect(modified.hpMultiplier).toBeLessThan(base.hpMultiplier);
    });

    it('armored modifier increases HP and decreases zombie count', () => {
      const base = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const modified = calculateWaveScaling(30, WAVE_CONFIG, 4, undefined, 'armored');
      expect(modified.zombieCount).toBeLessThan(base.zombieCount);
      expect(modified.hpMultiplier).toBeGreaterThan(base.hpMultiplier);
    });

    it('speed_surge modifier increases speed multiplier', () => {
      const base = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const modified = calculateWaveScaling(30, WAVE_CONFIG, 4, undefined, 'speed_surge');
      expect(modified.speedMultiplier).toBeGreaterThan(base.speedMultiplier);
    });

    it('chaotic modifier pulls the unlock schedule forward — but not past it', () => {
      // Wave 1 normally only has 'standard'
      const normal = getAvailableTypes(1, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(normal).not.toContain('fast');
      expect(normal).not.toContain('tank');

      const chaotic = getAvailableTypes(1, WAVE_CONFIG, ZOMBIES_CONFIG, 'chaotic');
      // Within the lookahead: fast (3) and tank (5)
      expect(chaotic).toContain('fast');
      expect(chaotic).toContain('tank');
      // Beyond it: splitter (12) stays locked — the modifier is a head start,
      // not a master key (#615)
      expect(chaotic).not.toContain('splitter');
      expect(chaotic).not.toContain('shielded');
    });

    it('keeps shielded out of reach until its own unlock is near (#615)', () => {
      // shielded (unlock 20) checks its frontal arc against the zombie's facing,
      // which IS its travel direction — so every frontal shot lands in the arc and
      // deals 25 %. On extreme that is ~245 MG hits against a 125-round total
      // reserve. Reachable from wave 5 via chaotic/berserker, it made a wave
      // unfinishable: melee and explosives ignore the plate, but a wave-5 player
      // owns neither.
      for (const modifier of ['chaotic', 'berserker'] as const) {
        expect(getAvailableTypes(5, WAVE_CONFIG, ZOMBIES_CONFIG, modifier)).not.toContain('shielded');
        expect(getAvailableTypes(14, WAVE_CONFIG, ZOMBIES_CONFIG, modifier)).not.toContain('shielded');
        // Five waves out it becomes reachable — by then the counters are affordable
        expect(getAvailableTypes(15, WAVE_CONFIG, ZOMBIES_CONFIG, modifier)).toContain('shielded');
      }

      // Without a modifier the table is untouched
      expect(getAvailableTypes(19, WAVE_CONFIG, ZOMBIES_CONFIG)).not.toContain('shielded');
      expect(getAvailableTypes(20, WAVE_CONFIG, ZOMBIES_CONFIG)).toContain('shielded');
    });

    it('a modifier without allTypesAvailable never widens the pool', () => {
      // Only chaotic and berserker carry the flag; armored must not smuggle
      // late types into an early wave.
      const armored = getAvailableTypes(5, WAVE_CONFIG, ZOMBIES_CONFIG, 'armored');
      const plain = getAvailableTypes(5, WAVE_CONFIG, ZOMBIES_CONFIG);
      expect(armored).toEqual(plain);
    });

    it('modifier stacks with difficulty preset', () => {
      const diff: DifficultyPreset = {
        label: 'hard' as const,
        zombieHpMultiplier: 1.5,
        zombieCountMultiplier: 1.2,
        zombieSpeedMultiplier: 1.3,
        lootMultiplier: 0.7,
        startingCurrency: 100,
        ammoMultiplier: 0.8,
      };
      const withDiff = calculateWaveScaling(30, WAVE_CONFIG, 4, diff);
      const withBoth = calculateWaveScaling(30, WAVE_CONFIG, 4, diff, 'horde');
      // Horde adds +50% count on top of difficulty
      expect(withBoth.zombieCount).toBeGreaterThan(withDiff.zombieCount);
      // Horde reduces HP by 0.7x on top of difficulty
      expect(withBoth.hpMultiplier).toBeLessThan(withDiff.hpMultiplier);
    });

    it('no modifier has no effect on scaling', () => {
      const base = calculateWaveScaling(30, WAVE_CONFIG, 4);
      const noMod = calculateWaveScaling(30, WAVE_CONFIG, 4, undefined, undefined);
      expect(noMod.zombieCount).toBe(base.zombieCount);
      expect(noMod.hpMultiplier).toBe(base.hpMultiplier);
      expect(noMod.speedMultiplier).toBe(base.speedMultiplier);
    });
  });
});

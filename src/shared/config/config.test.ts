import { describe, expect, it } from 'vitest';

import {
  GameConfigSchema,
  WaveConfigSchema,
  WeaponConfigSchema,
  WeaponsConfigSchema,
  WeatherConfigSchema,
  ZombieConfigSchema,
  ZombiesConfigSchema,
} from './schemas';

import { gameConfig, getScaledCost, getUpgradeCost, shopConfig, waveConfig, weaponsConfig, weatherConfig, zombiesConfig } from './index';

describe('Config validation', () => {
  describe('weapons.json', () => {
    it('parses without errors', () => {
      expect(() => WeaponsConfigSchema.parse(weaponsConfig)).not.toThrow();
    });

    it('contains pistol with expected fields', () => {
      const pistol = weaponsConfig['pistol'];
      expect(pistol).toBeDefined();
      expect(pistol?.damage).toBe(30);
      expect(pistol?.automatic).toBe(false);
    });

    it('contains all 4 weapon types', () => {
      expect(Object.keys(weaponsConfig)).toEqual(
        expect.arrayContaining(['pistol', 'shotgun', 'mg', 'sniper']),
      );
    });

    it('shotgun has pellets defined', () => {
      expect(weaponsConfig['shotgun']?.pellets).toBe(5);
    });

    it('rejects invalid weapon config', () => {
      expect(() =>
        WeaponConfigSchema.parse({ damage: -1, fireRate: 0 }),
      ).toThrow();
    });

    it('every weapon declares a hold-stance category', () => {
      for (const [name, weapon] of Object.entries(weaponsConfig)) {
        expect(weapon.category, `${name} has no category`).toBeDefined();
      }
      // Melee flag and category must not contradict each other
      for (const [name, weapon] of Object.entries(weaponsConfig)) {
        if (weapon.isMelee) {
          expect(weapon.category, name).toBe('melee');
        }
      }
    });
  });

  describe('zombies.json', () => {
    it('parses without errors', () => {
      expect(() => ZombiesConfigSchema.parse(zombiesConfig)).not.toThrow();
    });

    it('contains all 4 zombie types', () => {
      expect(Object.keys(zombiesConfig)).toEqual(
        expect.arrayContaining(['standard', 'fast', 'tank', 'exploding']),
      );
    });

    it('exploding zombie has explosion fields', () => {
      const exploding = zombiesConfig['exploding'];
      expect(exploding?.explosionRadius).toBe(96);
      expect(exploding?.explosionDamage).toBe(60);
    });

    it('rejects invalid zombie config', () => {
      expect(() =>
        ZombieConfigSchema.parse({ hp: 0 }),
      ).toThrow();
    });
  });

  describe('weather.json', () => {
    it('parses without errors', () => {
      expect(() => WeatherConfigSchema.parse(weatherConfig)).not.toThrow();
    });

    it('has sensible rain values', () => {
      expect(weatherConfig.rain.particleDensity).toBe(140);
      expect(weatherConfig.rain.ambientRadiusFactor).toBeLessThanOrEqual(1);
      expect(weatherConfig.rain.soundLoop).toBe('weather_rain');
    });

    it('storm lightning intervals are ordered and positive', () => {
      const { lightning } = weatherConfig.storm;
      expect(lightning.minIntervalMs).toBeGreaterThan(0);
      expect(lightning.maxIntervalMs).toBeGreaterThanOrEqual(lightning.minIntervalMs);
      expect(lightning.flashDurationMs).toBeGreaterThan(0);
      expect(lightning.fullSightMs).toBeGreaterThan(0);
    });

    it('blackout starts at wave 10 with a generous light radius', () => {
      expect(weatherConfig.blackout.minWave).toBe(10);
      expect(weatherConfig.blackout.lightRadiusOverride).toBe(110);
    });

    it('rejects an ambientRadiusFactor above 1', () => {
      expect(() =>
        WeatherConfigSchema.parse({
          ...weatherConfig,
          rain: { ...weatherConfig.rain, ambientRadiusFactor: 1.5 },
        }),
      ).toThrow();
    });
  });

  describe('waves.json', () => {
    it('parses without errors', () => {
      expect(() => WaveConfigSchema.parse(waveConfig)).not.toThrow();
    });

    it('has sensible base values', () => {
      expect(waveConfig.baseZombieCount).toBe(15);
      expect(waveConfig.zombieCountGrowth).toBeGreaterThan(1);
      expect(waveConfig.maxConcurrentZombies).toBe(200);
    });

    it('type unlocks are in ascending order', () => {
      const unlocks = waveConfig.typeUnlocks;
      const fast = unlocks['fast'] ?? 0;
      const tank = unlocks['tank'] ?? 0;
      const exploding = unlocks['exploding'] ?? 0;
      expect(fast).toBeLessThan(tank);
      expect(tank).toBeLessThan(exploding);
    });
  });

  describe('game.json', () => {
    it('parses without errors', () => {
      expect(() => GameConfigSchema.parse(gameConfig)).not.toThrow();
    });

    it('player has expected defaults', () => {
      expect(gameConfig.player.speed).toBe(200);
      expect(gameConfig.player.maxHp).toBe(100);
      expect(gameConfig.player.size).toBe(16);
    });

    it('map tile size matches TILE_SIZE constant', () => {
      expect(gameConfig.map.tileSize).toBe(32);
    });
  });

  // ── Cost helper functions ──

  describe('getScaledCost', () => {
    it('returns base cost at wave 0', () => {
      expect(getScaledCost(100, 0)).toBe(100);
    });

    it('increases cost with higher wave', () => {
      const wave1 = getScaledCost(100, 1);
      const wave5 = getScaledCost(100, 5);
      expect(wave5).toBeGreaterThan(wave1);
    });

    it('caps multiplier at maxMultiplier × late-wave tier', () => {
      const veryHighWave = getScaledCost(100, 1000);
      // At wave 1000: capped at maxMultiplier (3.0) × highest tier multiplier (2.0)
      const tiers = shopConfig.costScaling.waveCostTiers;
      const highestTier = tiers.length > 0 ? tiers[tiers.length - 1]?.multiplier ?? 1 : 1;
      const maxCost = Math.round(100 * shopConfig.costScaling.maxMultiplier * highestTier);
      expect(veryHighWave).toBe(maxCost);
    });

    it('rounds to nearest integer', () => {
      const cost = getScaledCost(13, 3);
      expect(Number.isInteger(cost)).toBe(true);
    });

    it('returns 0 for base cost of 0', () => {
      expect(getScaledCost(0, 10)).toBe(0);
    });
  });

  describe('getUpgradeCost', () => {
    it('returns 0 for unknown upgrade key', () => {
      expect(getUpgradeCost('nonexistent', 0, 1)).toBe(0);
    });

    it('returns base cost at level 0 wave 0', () => {
      const upgradeKey = Object.keys(shopConfig.upgrades)[0] ?? '';
      const upgrade = shopConfig.upgrades[upgradeKey];
      const cost = getUpgradeCost(upgradeKey, 0, 0);
      expect(cost).toBe(upgrade?.baseCost);
    });

    it('increases with higher level due to costMultiplier', () => {
      const upgradeKey = Object.keys(shopConfig.upgrades)[0] ?? '';
      const lvl0 = getUpgradeCost(upgradeKey, 0, 1);
      const lvl2 = getUpgradeCost(upgradeKey, 2, 1);
      expect(lvl2).toBeGreaterThan(lvl0);
    });

    it('increases with higher wave', () => {
      const upgradeKey = Object.keys(shopConfig.upgrades)[0] ?? '';
      const wave1 = getUpgradeCost(upgradeKey, 0, 1);
      const wave10 = getUpgradeCost(upgradeKey, 0, 10);
      expect(wave10).toBeGreaterThan(wave1);
    });
  });
});

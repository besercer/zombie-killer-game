import { describe, expect, it } from 'vitest';

import { ShopConfigSchema } from './schemas';

import { getScaledCost, getUpgradeCost, getWaveCostMultiplier, shopConfig } from './index';

describe('Shop Config', () => {
  describe('shop.json validation', () => {
    it('parses without errors', () => {
      expect(() => ShopConfigSchema.parse(shopConfig)).not.toThrow();
    });

    it('contains all 11 weapon entries', () => {
      expect(Object.keys(shopConfig.weapons)).toEqual(
        expect.arrayContaining([
          'pistol', 'shotgun', 'mg', 'sniper',
          'katana', 'throwing_stars', 'crossbow', 'rocket_launcher',
          'banana_peel', 'mine', 'firecracker',
        ]),
      );
    });

    it('pistol costs 200 and is unlocked from wave 0', () => {
      const pistol = shopConfig.weapons['pistol'];
      expect(pistol?.price).toBe(200);
      expect(pistol?.unlockWave).toBe(0);
    });

    it('weapons are ordered by ascending price', () => {
      const prices = Object.values(shopConfig.weapons).map((w) => w.price);
      for (let i = 1; i < prices.length; i++) {
        const prev = prices[i - 1];
        if (prev !== undefined) {
          expect(prices[i]).toBeGreaterThanOrEqual(prev);
        }
      }
    });

    it('contains all 3 upgrade types', () => {
      expect(Object.keys(shopConfig.upgrades)).toEqual(
        expect.arrayContaining(['damage', 'fireRate', 'magazineSize']),
      );
    });

    it('each upgrade type has 5 levels', () => {
      for (const upgrade of Object.values(shopConfig.upgrades)) {
        expect(upgrade.levels).toBe(5);
      }
    });

    it('ammo refill has positive cost', () => {
      expect(shopConfig.ammoRefill.cost).toBeGreaterThan(0);
    });

    it('grenade refill has positive cost and count', () => {
      expect(shopConfig.grenadeRefill.cost).toBeGreaterThan(0);
      expect(shopConfig.grenadeRefill.count).toBeGreaterThan(0);
    });

    it('barricade repair has positive costs', () => {
      expect(shopConfig.barricadeRepair.costPerBarricade).toBeGreaterThan(0);
      expect(shopConfig.barricadeRepair.repairAllCost).toBeGreaterThan(0);
    });

    it('rejects invalid shop config', () => {
      expect(() =>
        ShopConfigSchema.parse({ weapons: {}, upgrades: {} }),
      ).toThrow();
    });
  });

  describe('getScaledCost', () => {
    it('returns base cost at wave 0', () => {
      expect(getScaledCost(100, 0)).toBe(100);
    });

    it('increases cost with wave number', () => {
      const wave0 = getScaledCost(100, 0);
      const wave10 = getScaledCost(100, 10);
      expect(wave10).toBeGreaterThan(wave0);
    });

    it('calculates correct multiplier at wave 10', () => {
      // 100 × (1 + 10 × 0.04) = 100 × 1.4 = 140
      expect(getScaledCost(100, 10)).toBe(140);
    });

    it('caps at maxMultiplier and applies wave cost tier', () => {
      // maxMultiplier = 2.0, so wave 100 linear is capped at 2.0
      // wave 100 tier multiplier = 1.5 (fromWave 21)
      // 100 × 2.0 × 1.5 = 300
      expect(getScaledCost(100, 100)).toBe(300);
    });

    it('rounds to nearest integer', () => {
      // 75 × (1 + 1 × 0.04) = 75 × 1.04 = 78 → 78
      expect(getScaledCost(75, 1)).toBe(78);
    });

    it('handles zero base cost', () => {
      expect(getScaledCost(0, 10)).toBe(0);
    });
  });

  describe('getWaveCostMultiplier', () => {
    it('returns 1.0 for waves below first tier', () => {
      expect(getWaveCostMultiplier(1)).toBe(1);
      expect(getWaveCostMultiplier(10)).toBe(1);
    });

    it('returns 1.15 for waves 11-15', () => {
      expect(getWaveCostMultiplier(11)).toBe(1.15);
      expect(getWaveCostMultiplier(15)).toBe(1.15);
    });

    it('returns 1.3 for waves 16-20', () => {
      expect(getWaveCostMultiplier(16)).toBe(1.3);
      expect(getWaveCostMultiplier(20)).toBe(1.3);
    });

    it('returns 1.5 for waves 21+', () => {
      expect(getWaveCostMultiplier(21)).toBe(1.5);
      expect(getWaveCostMultiplier(50)).toBe(1.5);
    });

    it('returns 1.0 for wave 0', () => {
      expect(getWaveCostMultiplier(0)).toBe(1);
    });
  });

  describe('getScaledCost with wave cost tiers', () => {
    it('applies tier multiplier at wave 12', () => {
      // wave 12: linear = 1 + 12 × 0.04 = 1.48, tier = 1.15
      // 100 × 1.48 × 1.15 = 170.2 → 170
      expect(getScaledCost(100, 12)).toBe(170);
    });

    it('applies tier multiplier at wave 18', () => {
      // wave 18: linear = 1 + 18 × 0.04 = 1.72, tier = 1.3
      // 100 × 1.72 × 1.3 = 223.6 → 224
      expect(getScaledCost(100, 18)).toBe(224);
    });

    it('applies tier multiplier at wave 25', () => {
      // wave 25: linear = 1 + 25 × 0.04 = 2.0 (at cap), tier = 1.5
      // 100 × 2.0 × 1.5 = 300
      expect(getScaledCost(100, 25)).toBe(300);
    });
  });

  describe('getUpgradeCost', () => {
    it('returns base cost at level 0 wave 0', () => {
      // damage: baseCost=150, costMultiplier=1.5
      // 150 × 1.5^0 = 150, wave-scaled at wave 0 = 150
      expect(getUpgradeCost('damage', 0, 0)).toBe(150);
    });

    it('scales cost by 1.5x per level (before wave scaling)', () => {
      // Doubling per level put the level-5 damage upgrade at 2400 base, which
      // no realistic income could reach. 1.5x keeps late upgrades affordable.
      // Level 0: 150 × 1.5^0 = 150
      // Level 1: 150 × 1.5^1 = 225
      // Level 2: 150 × 1.5^2 = 337.5 → 338
      expect(getUpgradeCost('damage', 0, 0)).toBe(150);
      expect(getUpgradeCost('damage', 1, 0)).toBe(225);
      expect(getUpgradeCost('damage', 2, 0)).toBe(338);
    });

    it('applies wave scaling on top of level scaling', () => {
      // Level 1 at wave 10: 225 × (1 + 10 × 0.04) = 225 × 1.4 = 315
      expect(getUpgradeCost('damage', 1, 10)).toBe(315);
    });

    it('keeps a maxed damage upgrade within reach late', () => {
      // The change that motivated the rework: level 5 at wave 21+ used to cost
      // 14,400 credits — several waves of income for one upgrade.
      expect(getUpgradeCost('damage', 4, 25)).toBeLessThan(2500);
    });

    it('returns 0 for unknown upgrade key', () => {
      expect(getUpgradeCost('nonexistent', 0, 0)).toBe(0);
    });

    it('works for all upgrade types', () => {
      expect(getUpgradeCost('fireRate', 0, 0)).toBe(175);
      expect(getUpgradeCost('magazineSize', 0, 0)).toBe(150);
    });
  });
});

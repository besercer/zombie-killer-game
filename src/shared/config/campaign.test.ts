import { describe, expect, it } from 'vitest';

import { CAMPAIGN_MISSIONS, getMission, getMissionByNumber } from './campaign';
import { CHARACTER_CLASS_IDS } from './enums';

describe('Campaign config', () => {
  it('has 7 missions', () => {
    expect(CAMPAIGN_MISSIONS).toHaveLength(7);
  });

  it('all missions have unique IDs', () => {
    const ids = CAMPAIGN_MISSIONS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all missions have unique numbers (1-7)', () => {
    const numbers = CAMPAIGN_MISSIONS.map((m) => m.number);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('assigns every mission to an act, and the acts run in order', () => {
    const acts = CAMPAIGN_MISSIONS.map((m) => m.act);
    expect(acts).toEqual([1, 1, 2, 2, 3, 3, 3]);
    // Non-decreasing: a mission may not belong to an earlier act than its
    // predecessor, or the mission-select grouping would interleave.
    for (let i = 1; i < acts.length; i++) {
      expect(acts[i]).toBeGreaterThanOrEqual(acts[i - 1] as number);
    }
  });

  it('all missions have positive multipliers', () => {
    for (const m of CAMPAIGN_MISSIONS) {
      expect(m.zombieHpMultiplier).toBeGreaterThan(0);
      expect(m.zombieCountMultiplier).toBeGreaterThan(0);
      expect(m.zombieSpeedMultiplier).toBeGreaterThan(0);
      expect(m.lootMultiplier).toBeGreaterThan(0);
      expect(m.ammoMultiplier).toBeGreaterThan(0);
      expect(m.startingCurrency).toBeGreaterThanOrEqual(0);
    }
  });

  it('all missions have a valid objective type', () => {
    const validTypes = ['survive', 'collect', 'protect', 'killQuota', 'boss'];
    for (const m of CAMPAIGN_MISSIONS) {
      expect(validTypes).toContain(m.objective.type);
    }
  });

  it('all missions have a map seed', () => {
    for (const m of CAMPAIGN_MISSIONS) {
      expect(m.mapSeed).toBeDefined();
      expect(m.mapSeed?.length).toBeGreaterThan(0);
    }
  });

  describe('getMission', () => {
    it('finds mission by ID', () => {
      const mission = getMission('ground_zero');
      expect(mission).toBeDefined();
      expect(mission?.number).toBe(1);
    });

    it('returns undefined for unknown ID', () => {
      expect(getMission('nonexistent')).toBeUndefined();
    });
  });

  describe('getMissionByNumber', () => {
    it('finds mission by number', () => {
      const mission = getMissionByNumber(3);
      expect(mission).toBeDefined();
      expect(mission?.id).toBe('the_barricade');
    });

    it('returns undefined for invalid number', () => {
      expect(getMissionByNumber(0)).toBeUndefined();
      expect(getMissionByNumber(8)).toBeUndefined();
    });

    it('returns the finale for number 7', () => {
      expect(getMissionByNumber(7)?.id).toBe('the_swarm');
    });
  });

  it('mission progression: difficulty increases over missions', () => {
    const first = CAMPAIGN_MISSIONS[0] as (typeof CAMPAIGN_MISSIONS)[number];
    const last = CAMPAIGN_MISSIONS[CAMPAIGN_MISSIONS.length - 1] as (typeof CAMPAIGN_MISSIONS)[number];

    // Last mission should be harder than first
    expect(last.zombieHpMultiplier).toBeGreaterThan(first.zombieHpMultiplier);
    expect(last.zombieCountMultiplier).toBeGreaterThan(first.zombieCountMultiplier);
  });

  describe('recommendedClass', () => {
    it('each mission has a recommended class', () => {
      for (const m of CAMPAIGN_MISSIONS) {
        expect(m.recommendedClass).toBeDefined();
        expect(typeof m.recommendedClass).toBe('string');
      }
    });

    it('recommended classes are valid class IDs', () => {
      // Derived from the canonical ID list, so a renamed class fails here instead
      // of silently showing a missing icon and a raw i18n key in the UI.
      const validClasses = new Set<string>(CHARACTER_CLASS_IDS);
      for (const m of CAMPAIGN_MISSIONS) {
        if (m.recommendedClass !== undefined) {
          expect(validClasses.has(m.recommendedClass)).toBe(true);
        }
      }
    });
  });

  describe('storyKey', () => {
    it('each mission has a storyKey', () => {
      for (const m of CAMPAIGN_MISSIONS) {
        expect(m.storyKey).toBeDefined();
        expect(m.storyKey).toContain('campaign.');
      }
    });

    it('storyKey includes the mission id', () => {
      for (const m of CAMPAIGN_MISSIONS) {
        expect(m.storyKey).toContain(m.id.replace(/_/g, '_'));
      }
    });
  });

  describe('bonusObjective', () => {
    it('missions 1-4 have bonus objectives', () => {
      for (let i = 1; i <= 4; i++) {
        const m = getMissionByNumber(i);
        expect(m?.bonusObjective).toBeDefined();
      }
    });

    it('every mission has a bonus objective', () => {
      // Missions 5 and 6 had none until the Phase-6 overhaul; a mission without
      // one can only ever earn bronze, which made two of six unwinnable for gold.
      for (const m of CAMPAIGN_MISSIONS) {
        expect(m.bonusObjective, `mission ${m.id} has no bonus objective`).toBeDefined();
      }
    });

    it('no mission uses the removed headshots bonus type', () => {
      // There is no hit-location mechanic, so the variant was unsatisfiable.
      for (const m of CAMPAIGN_MISSIONS) {
        expect(m.bonusObjective?.type).not.toBe('headshots');
      }
    });

    it('bonus objectives have positive rewards', () => {
      for (const m of CAMPAIGN_MISSIONS) {
        if (m.bonusObjective) {
          expect(m.bonusObjective.reward).toBeGreaterThan(0);
        }
      }
    });

    it('bonus objectives have a descKey containing campaign.bonus.', () => {
      for (const m of CAMPAIGN_MISSIONS) {
        if (m.bonusObjective) {
          expect(m.bonusObjective.descKey).toContain('campaign.bonus.');
        }
      }
    });
  });

  describe('the_hive boss type', () => {
    it('the_hive uses necromancer boss type', () => {
      const hiveMission = getMission('the_hive');
      expect(hiveMission?.objective.bossType).toBe('necromancer');
    });
  });
});

import { describe, expect, it } from 'vitest';

import { progressionConfig } from '../config';

import {
  calculateRunXp,
  getNewUnlocks,
  getNextRank,
  getRankForColorUnlock,
  getRankForXp,
  getUnlocksUpToRank,
  isColorUnlockedAtXp,
  type ProgressionRunResult,
} from './xp-calculator';

function makeRun(overrides: Partial<ProgressionRunResult> = {}): ProgressionRunResult {
  return {
    wave: 10,
    kills: 100,
    bossKills: 2,
    isMultiplayer: false,
    difficulty: 'normal',
    challengeCompletions: 0,
    ...overrides,
  };
}

describe('calculateRunXp', () => {
  it('computes the documented example: wave 10, 100 kills, 2 bosses, normal SP', () => {
    // 10*25 + 100*2 + 2*150 = 250 + 200 + 300 = 750
    const { total, breakdown } = calculateRunXp(makeRun());
    expect(total).toBe(750);
    expect(breakdown.waveXp).toBe(250);
    expect(breakdown.killXp).toBe(200);
    expect(breakdown.bossXp).toBe(300);
    expect(breakdown.challengeXp).toBe(0);
    expect(breakdown.capped).toBe(false);
  });

  it('applies the difficulty multiplier per XP source', () => {
    const { total } = calculateRunXp(makeRun({ difficulty: 'hard' }));
    // 250*1.3 + 200*1.3 + 300*1.3 = 325 + 260 + 390 = 975
    expect(total).toBe(975);
  });

  it('applies the MP bonus multiplier on top of difficulty', () => {
    const { total, breakdown } = calculateRunXp(makeRun({ isMultiplayer: true }));
    // each source × 1.15: 288 + 230 + 345 = 863
    expect(breakdown.mpMultiplier).toBe(progressionConfig.xpRules.mpBonusMultiplier);
    expect(total).toBe(Math.round(250 * 1.15) + Math.round(200 * 1.15) + Math.round(300 * 1.15));
  });

  it('adds flat challenge XP without multipliers', () => {
    const { total, breakdown } = calculateRunXp(makeRun({ challengeCompletions: 2, difficulty: 'easy' }));
    expect(breakdown.challengeXp).toBe(400);
    expect(total).toBe(breakdown.waveXp + breakdown.killXp + breakdown.bossXp + 400);
  });

  it('clamps the total at maxXpPerRun', () => {
    const { total, breakdown } = calculateRunXp(
      makeRun({ wave: 200, kills: 12000, bossKills: 50, difficulty: 'nightmare' }),
    );
    expect(total).toBe(progressionConfig.xpRules.maxXpPerRun);
    expect(breakdown.capped).toBe(true);
    expect(breakdown.uncappedTotal).toBeGreaterThan(progressionConfig.xpRules.maxXpPerRun);
  });

  it('falls back to 1.0 for unknown difficulties', () => {
    const known = calculateRunXp(makeRun()).total;
    const unknown = calculateRunXp(makeRun({ difficulty: 'impossible' })).total;
    expect(unknown).toBe(known);
  });

  it('sanitizes negative and non-finite inputs to 0', () => {
    const { total } = calculateRunXp(
      makeRun({ wave: -5, kills: Number.NaN, bossKills: Number.POSITIVE_INFINITY, challengeCompletions: -1 }),
    );
    expect(total).toBe(0);
  });

  it('is deterministic for identical inputs', () => {
    const a = calculateRunXp(makeRun({ wave: 33, kills: 812, bossKills: 6, difficulty: 'extreme' }));
    const b = calculateRunXp(makeRun({ wave: 33, kills: 812, bossKills: 6, difficulty: 'extreme' }));
    expect(a).toEqual(b);
  });
});

describe('getRankForXp / getNextRank', () => {
  it('returns the first rank at 0 XP', () => {
    const rank = getRankForXp(0);
    expect(rank.index).toBe(0);
    expect(rank.id).toBe('rekrut');
  });

  it('returns the correct rank exactly at a threshold boundary', () => {
    expect(getRankForXp(499).index).toBe(0);
    expect(getRankForXp(500).index).toBe(1);
    expect(getRankForXp(500).id).toBe('ueberlebender');
  });

  it('returns the max rank at and beyond the top threshold', () => {
    const top = progressionConfig.ranks[progressionConfig.ranks.length - 1];
    expect(getRankForXp(top?.xpRequired ?? 0).id).toBe(top?.id);
    expect(getRankForXp(10_000_000).id).toBe(top?.id);
  });

  it('getNextRank returns the following rank and null at max', () => {
    expect(getNextRank(0)?.id).toBe('ueberlebender');
    expect(getNextRank(10_000_000)).toBeNull();
  });

  it('the full curve is strictly ascending', () => {
    for (let i = 1; i < progressionConfig.ranks.length; i++) {
      const prev = progressionConfig.ranks[i - 1];
      const curr = progressionConfig.ranks[i];
      expect(curr?.xpRequired ?? 0).toBeGreaterThan(prev?.xpRequired ?? Number.MAX_SAFE_INTEGER);
    }
  });
});

describe('unlocks', () => {
  it('getUnlocksUpToRank accumulates unlocks of all reached ranks', () => {
    expect(getUnlocksUpToRank(0)).toEqual([]);
    const upTo3 = getUnlocksUpToRank(3);
    expect(upTo3.map((u) => u.id)).toEqual([5, 6, 7]);
  });

  it('getNewUnlocks returns only unlocks gained by the XP delta', () => {
    // 0 XP (rekrut) → 1600 XP (kundschafter, index 2): colors 5 + 6
    expect(getNewUnlocks(0, 1600).map((u) => u.id)).toEqual([5, 6]);
    // No rank change → no unlocks
    expect(getNewUnlocks(600, 700)).toEqual([]);
    // XP loss (should never happen) → no unlocks
    expect(getNewUnlocks(2000, 100)).toEqual([]);
  });

  it('isColorUnlockedAtXp gates configured colors and frees the rest', () => {
    // Colors 0-4 are never listed → always free
    expect(isColorUnlockedAtXp(0, 0)).toBe(true);
    expect(isColorUnlockedAtXp(4, 0)).toBe(true);
    // Color 5 requires rank 1 (500 XP)
    expect(isColorUnlockedAtXp(5, 0)).toBe(false);
    expect(isColorUnlockedAtXp(5, 500)).toBe(true);
    // Color 9 requires kriegsherr (30000 XP)
    expect(isColorUnlockedAtXp(9, 29_999)).toBe(false);
    expect(isColorUnlockedAtXp(9, 30_000)).toBe(true);
  });

  it('getRankForColorUnlock maps colors to their gate rank', () => {
    expect(getRankForColorUnlock(0)).toBeNull();
    expect(getRankForColorUnlock(5)?.id).toBe('ueberlebender');
    expect(getRankForColorUnlock(9)?.id).toBe('kriegsherr');
  });
});

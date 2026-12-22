/**
 * Prestige XP calculator — pure, deterministic functions shared by the
 * authoritative server and the guest client (localStorage fallback).
 *
 * XP is the only persisted value. Rank and unlocks are ALWAYS derived
 * from the progression config — no save migration needed when the rank
 * curve changes.
 */

import { progressionConfig, type ProgressionConfig, type ProgressionUnlock } from '../config';

/** Result of a single finished run (endless or campaign, SP or MP). */
export interface ProgressionRunResult {
  wave: number;
  kills: number;
  bossKills: number;
  isMultiplayer: boolean;
  difficulty: string;
  challengeCompletions: number;
}

/** Per-source XP breakdown for UI display. */
export interface XpBreakdown {
  waveXp: number;
  killXp: number;
  bossXp: number;
  challengeXp: number;
  difficultyMultiplier: number;
  mpMultiplier: number;
  uncappedTotal: number;
  capped: boolean;
}

/** A rank resolved from a total XP value. */
export interface RankInfo {
  index: number;
  id: string;
  xpRequired: number;
}

/** Clamp to a non-negative integer (defensive against bad inputs). */
function sanitize(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/**
 * Calculate the XP earned by a single run.
 * Wave/kill/boss XP is scaled by difficulty and the MP bonus;
 * challenge XP is a flat per-completion reward.
 * The total is clamped to xpRules.maxXpPerRun.
 */
export function calculateRunXp(
  result: ProgressionRunResult,
  config: ProgressionConfig = progressionConfig,
): { total: number; breakdown: XpBreakdown } {
  const rules = config.xpRules;
  const wave = sanitize(result.wave);
  const kills = sanitize(result.kills);
  const bossKills = sanitize(result.bossKills);
  const challengeCompletions = sanitize(result.challengeCompletions);

  const difficultyMultiplier = rules.difficultyMultipliers[result.difficulty] ?? 1.0;
  const mpMultiplier = result.isMultiplayer ? rules.mpBonusMultiplier : 1.0;

  const waveXp = Math.round(wave * rules.perWave * difficultyMultiplier * mpMultiplier);
  const killXp = Math.round(kills * rules.perKill * difficultyMultiplier * mpMultiplier);
  const bossXp = Math.round(bossKills * rules.perBossKill * difficultyMultiplier * mpMultiplier);
  const challengeXp = challengeCompletions * rules.perChallengeCompletion;

  const uncappedTotal = waveXp + killXp + bossXp + challengeXp;
  const total = Math.min(uncappedTotal, rules.maxXpPerRun);

  return {
    total,
    breakdown: {
      waveXp,
      killXp,
      bossXp,
      challengeXp,
      difficultyMultiplier,
      mpMultiplier,
      uncappedTotal,
      capped: uncappedTotal > rules.maxXpPerRun,
    },
  };
}

/** Highest rank whose xpRequired is ≤ the given total XP. */
export function getRankForXp(xp: number, config: ProgressionConfig = progressionConfig): RankInfo {
  const total = sanitize(xp);
  let index = 0;
  for (let i = config.ranks.length - 1; i >= 0; i--) {
    const rank = config.ranks[i];
    if (rank && total >= rank.xpRequired) {
      index = i;
      break;
    }
  }
  const rank = config.ranks[index];
  return { index, id: rank?.id ?? 'rekrut', xpRequired: rank?.xpRequired ?? 0 };
}

/** Next rank above the given XP, or null when already at max rank. */
export function getNextRank(xp: number, config: ProgressionConfig = progressionConfig): RankInfo | null {
  const current = getRankForXp(xp, config);
  const next = config.ranks[current.index + 1];
  if (!next) return null;
  return { index: current.index + 1, id: next.id, xpRequired: next.xpRequired };
}

/** All unlocks granted by ranks 0..rankIndex (inclusive). */
export function getUnlocksUpToRank(
  rankIndex: number,
  config: ProgressionConfig = progressionConfig,
): ProgressionUnlock[] {
  const unlocks: ProgressionUnlock[] = [];
  const maxIndex = Math.min(Math.max(0, Math.floor(rankIndex)), config.ranks.length - 1);
  for (let i = 0; i <= maxIndex; i++) {
    unlocks.push(...(config.ranks[i]?.unlocks ?? []));
  }
  return unlocks;
}

/** Unlocks newly gained when XP moves from oldXp to newXp. */
export function getNewUnlocks(
  oldXp: number,
  newXp: number,
  config: ProgressionConfig = progressionConfig,
): ProgressionUnlock[] {
  const oldRank = getRankForXp(oldXp, config);
  const newRank = getRankForXp(newXp, config);
  if (newRank.index <= oldRank.index) return [];
  const unlocks: ProgressionUnlock[] = [];
  for (let i = oldRank.index + 1; i <= newRank.index; i++) {
    unlocks.push(...(config.ranks[i]?.unlocks ?? []));
  }
  return unlocks;
}

/**
 * Check whether a player color palette index is unlocked at the given XP.
 * Colors that never appear in any rank's unlock list are free for everyone.
 */
export function isColorUnlockedAtXp(
  colorIndex: number,
  xp: number,
  config: ProgressionConfig = progressionConfig,
): boolean {
  let requiredRankIndex = -1;
  for (let i = 0; i < config.ranks.length; i++) {
    if (config.ranks[i]?.unlocks.some((u) => u.id === colorIndex)) {
      requiredRankIndex = i;
      break;
    }
  }
  if (requiredRankIndex === -1) return true;
  return getRankForXp(xp, config).index >= requiredRankIndex;
}

/** The rank that unlocks a given color index, or null if the color is free. */
export function getRankForColorUnlock(
  colorIndex: number,
  config: ProgressionConfig = progressionConfig,
): RankInfo | null {
  for (let i = 0; i < config.ranks.length; i++) {
    const rank = config.ranks[i];
    if (rank?.unlocks.some((u) => u.id === colorIndex)) {
      return { index: i, id: rank.id, xpRequired: rank.xpRequired };
    }
  }
  return null;
}

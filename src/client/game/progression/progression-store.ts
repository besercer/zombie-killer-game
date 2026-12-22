/**
 * Client facade for prestige progression.
 *
 * Logged-in users: XP lives server-side (GET /progression/me, POST /progression/run).
 * Guests: XP lives in localStorage and is computed locally via the shared
 * xp-calculator — same formula, same config.
 *
 * A small localStorage cache ('zk-prestige-cache') mirrors the last known
 * XP so synchronous UI (main-menu badge, color locks) can render without
 * awaiting the network. API failures degrade gracefully to the cache.
 */

import { progressionConfig } from '@shared/config';
import type { ProgressionUpdatePayload } from '@shared/network/socket-events';
import {
  calculateRunXp,
  getNewUnlocks,
  getNextRank,
  getRankForColorUnlock,
  getRankForXp,
  isColorUnlockedAtXp,
  type ProgressionRunResult,
  type RankInfo,
} from '@shared/progression/xp-calculator';

import { checkAuthStatus } from '../../ui/auth/auth-overlay';

const GUEST_XP_KEY = 'zk-prestige-xp';
const CACHE_KEY = 'zk-prestige-cache';

export interface ProgressionState {
  xp: number;
  rank: RankInfo;
  next: RankInfo | null;
}

export interface ProgressionRunUpdate {
  xpGained: number;
  totalXp: number;
  rank: RankInfo;
  nextRankXp: number | null;
  rankUp: boolean;
  newUnlocks: { type: 'color'; id: number }[];
}

function readNumber(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    const value = raw === null ? 0 : parseInt(raw, 10);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeCache(xp: number): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ xp }));
  } catch {
    // localStorage unavailable — badge falls back to 0 XP
  }
}

/** Last known total XP (synchronous, for menu badge + color locks). */
export function getCachedProgressionXp(): number {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { xp?: number };
      if (typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) && parsed.xp >= 0) {
        return parsed.xp;
      }
    }
  } catch {
    // fall through to guest XP
  }
  return readNumber(GUEST_XP_KEY);
}

/** Synchronous color gate for settings/lobby swatches (soft, cosmetic). */
export function isColorUnlocked(colorIndex: number): boolean {
  return isColorUnlockedAtXp(colorIndex, getCachedProgressionXp());
}

/** Rank gating a color, or null when the color is free. */
export function getColorUnlockRank(colorIndex: number): RankInfo | null {
  return getRankForColorUnlock(colorIndex);
}

function stateForXp(xp: number): ProgressionState {
  return { xp, rank: getRankForXp(xp), next: getNextRank(xp) };
}

function guestApplyRun(result: ProgressionRunResult): ProgressionRunUpdate {
  const oldXp = readNumber(GUEST_XP_KEY);
  const { total } = calculateRunXp(result);
  const newXp = Math.min(oldXp + total, Number.MAX_SAFE_INTEGER);
  try {
    localStorage.setItem(GUEST_XP_KEY, String(newXp));
  } catch {
    // ignore — progression simply won't persist
  }
  writeCache(newXp);
  const oldRank = getRankForXp(oldXp);
  const newRank = getRankForXp(newXp);
  return {
    xpGained: total,
    totalXp: newXp,
    rank: newRank,
    nextRankXp: getNextRank(newXp)?.xpRequired ?? null,
    rankUp: newRank.index > oldRank.index,
    newUnlocks: getNewUnlocks(oldXp, newXp),
  };
}

export const progressionStore = {
  /**
   * Current progression state. Logged-in: fetched from the server and
   * cached; guest: from localStorage. Falls back to the last cached
   * value when the API is unreachable.
   */
  async getState(): Promise<ProgressionState> {
    const user = await checkAuthStatus();
    if (!user) {
      const xp = readNumber(GUEST_XP_KEY);
      writeCache(xp);
      return stateForXp(xp);
    }
    try {
      const response = await fetch('/api/v1/progression/me');
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      const body = (await response.json()) as { data: { xp: number } | null };
      const xp = body.data?.xp ?? 0;
      writeCache(xp);
      return stateForXp(xp);
    } catch {
      return stateForXp(getCachedProgressionXp());
    }
  },

  /**
   * Apply a finished run.
   * - Guest (SP or MP): local calculation + localStorage.
   * - Logged-in SP: POST /progression/run (server computes XP).
   * - Logged-in MP: returns null — the server grants XP via the
   *   'progression:update' socket event (prevents double grants).
   */
  async applyRunResult(result: ProgressionRunResult): Promise<ProgressionRunUpdate | null> {
    const user = await checkAuthStatus();
    if (!user) {
      return guestApplyRun(result);
    }
    if (result.isMultiplayer) {
      return null;
    }
    try {
      const response = await fetch('/api/v1/progression/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wave: result.wave,
          kills: result.kills,
          bossKills: result.bossKills,
          difficulty: result.difficulty,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      const body = (await response.json()) as { data: ProgressionRunUpdate | null };
      if (!body.data) return null;
      writeCache(body.data.totalXp);
      return body.data;
    } catch {
      // Graceful degradation: keep last known state, no fake local grant
      // (the server remains the source of truth for logged-in users).
      return null;
    }
  },

  /** Apply a server-side MP grant received via 'progression:update'. */
  applyServerUpdate(payload: ProgressionUpdatePayload): ProgressionRunUpdate {
    writeCache(payload.totalXp);
    return {
      xpGained: payload.xpGained,
      totalXp: payload.totalXp,
      rank: payload.rank,
      nextRankXp: payload.nextRankXp,
      rankUp: payload.rankUp,
      newUnlocks: payload.newUnlocks,
    };
  },

  /** Max XP a single run can grant (for UI hints). */
  get maxXpPerRun(): number {
    return progressionConfig.xpRules.maxXpPerRun;
  },
};

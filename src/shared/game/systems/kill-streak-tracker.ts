/**
 * Kill-streak tracker (UT99-style announcements).
 *
 * Tracks rapid kills within a time window and emits streak tier events.
 * Pure logic — no rendering, no audio. Consumer wires effects.
 *
 * Tiers:
 *   2 kills = Double Kill
 *   3 kills = Multi Kill
 *   4 kills = Mega Kill
 *   5 kills = Ultra Kill
 *   6 kills = Monster Kill
 *   7+ kills = God Like
 */

/** Streak tier definition. */
interface StreakTier {
  readonly kills: number;
  readonly key: string;
}

/** All streak tiers in ascending order. */
export const STREAK_TIERS: readonly StreakTier[] = [
  { kills: 2, key: 'double_kill' },
  { kills: 3, key: 'multi_kill' },
  { kills: 4, key: 'mega_kill' },
  { kills: 5, key: 'ultra_kill' },
  { kills: 6, key: 'monster_kill' },
  { kills: 7, key: 'god_like' },
] as const;

/** Time window in ms — kills within this window count as a streak. */
const STREAK_WINDOW_MS = 3000;

/** Callback when a streak tier is reached. */
type StreakCallback = (tier: StreakTier, totalKills: number) => void;

/**
 * Tracks rapid kills and announces streak tiers.
 *
 * Usage:
 *   const tracker = new KillStreakTracker();
 *   tracker.onStreak((tier, kills) => showBanner(tier.key));
 *   // On each zombie death:
 *   tracker.recordKill();
 */
export class KillStreakTracker {
  private killTimestamps: number[] = [];
  private lastAnnouncedKills = 0;
  private listeners: StreakCallback[] = [];

  /** Register a streak callback. */
  onStreak(cb: StreakCallback): void {
    this.listeners.push(cb);
  }

  /** Record a kill. Checks if a new streak tier is reached. */
  recordKill(now = performance.now()): void {
    this.killTimestamps.push(now);

    // Prune kills outside the window
    const cutoff = now - STREAK_WINDOW_MS;
    while (this.killTimestamps.length > 0 && (this.killTimestamps[0] ?? 0) < cutoff) {
      this.killTimestamps.shift();
    }

    const killCount = this.killTimestamps.length;

    // Reset announced count when kills drop (streak broken → new streak can start)
    if (killCount < this.lastAnnouncedKills) {
      this.lastAnnouncedKills = 0;
    }

    // Only announce if we crossed a new tier threshold
    if (killCount > this.lastAnnouncedKills && killCount >= 2) {
      const tier = this.getTier(killCount);
      if (tier) {
        this.lastAnnouncedKills = killCount;
        for (const cb of this.listeners) {
          cb(tier, killCount);
        }
      }
    }
  }

  /** Reset streak state (e.g., on wave end or game over). */
  reset(): void {
    this.killTimestamps = [];
    this.lastAnnouncedKills = 0;
  }

  /** Get the streak tier for a given kill count (highest matching). */
  private getTier(kills: number): StreakTier | null {
    let best: StreakTier | null = null;
    for (const tier of STREAK_TIERS) {
      if (kills >= tier.kills) {
        best = tier;
      }
    }
    return best;
  }
}

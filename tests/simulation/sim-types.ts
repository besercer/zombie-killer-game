import type { DifficultyLevel } from '@shared/config';

/** What a single simulation run should do. */
export interface SimOptions {
  /** Numeric map seed — deterministic map generation. */
  seed: number;
  difficulty: DifficultyLevel;
  /** Last wave to play. */
  endWave: number;
  /**
   * Start the run AT this wave instead of playing up to it, with the documented
   * `JUMP_KIT` loadout (four guns, damage upgrades, full magazines).
   *
   * For boss measurements. Playing the 24 waves in front of a finale measures the
   * bot's endurance, not the boss — three separate straggler stalls erased the
   * wave-25 number from three different waves (#614). The predecessor of this
   * option, `startWave`, was never read at all: `startWave: 25` silently meant
   * "play 1 through 25".
   *
   * Numbers measured with a jump are NOT comparable to numbers measured by playing
   * through. The kit is a convention, and the ceilings describe a fight against it.
   */
  jumpToWave?: number;
  /** Number of bot players (1 = solo). */
  playerCount?: number;
  /** Bot is invulnerable — measures the curve without the run ending early. */
  godMode?: boolean;
  /** Watchdog: abort a wave after this many ticks (default 300s of game time). */
  maxTicksPerWave?: number;
}

/** Everything measured for one wave. */
export interface WaveMetrics {
  waveNumber: number;
  /** Zombies the wave system planned to spawn. */
  plannedZombies: number;
  killed: number;
  durationTicks: number;
  durationSec: number;
  hpStart: number;
  hpEnd: number;
  damageTaken: number;
  currencyStart: number;
  currencyEnd: number;
  /** Currency gained during the wave (kills + pickups), before shop spending. */
  earned: number;
  spent: number;
  purchases: string[];
  isBossWave: boolean;
  bossType?: string;
  modifier?: string;
  /** Ticks between the boss appearing and dying (0 = no boss fight). */
  bossFightTicks: number;
  /**
   * A boss was seen during this wave and is gone by the end of it.
   *
   * This — not `timedOut` — is what makes `bossFightTicks` a measurement instead of a
   * lower bound. The two come apart routinely: a necromancer's summons never count
   * toward the wave budget (#611), so the boss can be long dead while three scattered
   * summons keep the wave open past the watchdog. It is also the stricter guard, because
   * it catches a boss that was despawned rather than killed — exactly the #611 failure.
   */
  bossKilled: boolean;
  /**
   * A path from the bot to the boss was found at least once while the boss was
   * alive. `undefined` when no boss appeared.
   *
   * `bossKilled` is only a *proxy* for reachability, and the proxy has a false
   * positive of its own: anything that stops the bot from finishing the fight —
   * running out of ammo, for instance — makes a perfectly reachable boss look
   * like a pathfinding regression. That is the mirror image of #611, where a
   * threshold without a validity check produced a false negative. So the
   * pathfinding canary asserts this instead of the proxy.
   */
  bossReachable?: boolean;
  /**
   * True when the watchdog cut the wave short. Always surfaced in the report —
   * a silently truncated wave would look like a fast, healthy wave.
   */
  timedOut: boolean;
}

/** Result of a whole run. */
export interface SimResult {
  options: SimOptions;
  waves: WaveMetrics[];
  /** Wave the bot died on, or null if it survived the requested range. */
  diedAtWave: number | null;
  /** Weapon the bot held when the run ended — reveals whether fallbacks kicked in. */
  finalWeapon: string;
  finalAmmo: number;
  totalTicks: number;
}

/** Read-only view the bot policy decides from. */
export interface BotView {
  playerEntity: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  currency: number;
  weaponType: string;
  ammoInMag: number;
  reserveAmmo: number;
  /**
   * Reserve capacity of the held weapon. Needed because magazine upgrades raise
   * `magazineSize` but not this cap, so "keep N magazines in reserve" can ask for
   * more rounds than the weapon is able to hold (#624).
   */
  maxReserveAmmo: number;
  magazineSize: number;
  isReloading: boolean;
  range: number;
  isMelee: boolean;
  /** Semi-automatic weapons only fire on a press edge, not while held. */
  automatic: boolean;
  /** Alive zombies, nearest first. */
  zombies: {
    x: number;
    y: number;
    dist: number;
    isBoss: boolean;
    /**
     * Target carries a frontal damage plate (`shielded`). Ranged fire from the
     * front is reduced by 75 %, melee ignores it — the bot needs to know, or it
     * empties four magazines into an arc that eats them.
     */
    frontShield: boolean;
  }[];
  /**
   * True when no zombie has died for a while. The bot then stops kiting and
   * pushes toward the nearest target — otherwise stragglers stuck behind geometry
   * stall the wave and every measurement becomes a watchdog abort.
   */
  pressure: boolean;
  /**
   * How long the bot has been trying to move without actually moving (ms).
   * A* handles walls, but it cannot see what it does not model — a grazed corner
   * or a dynamic blocker. Above a threshold the navigator drops its straight-line
   * shortcuts and follows the route tile by tile instead.
   */
  stuckMs: number;
  wavePrep: boolean;
  waveNumber: number;
  ownedWeapons: string[];
  /** Inventory slots by index (null = empty) with ammo state, for weapon switching. */
  slots: ({ weaponType: string; ammo: number; isMelee: boolean } | null)[];
  activeSlot: number;
}

export interface BotConfig {
  /** Keep at least this distance from the nearest zombie when possible. */
  kiteDistance: number;
  /** Buy a health pack below this HP fraction. */
  healBelowHpFraction: number;
  /**
   * Buy ammo when the reserve drops below this many magazines. Generous on
   * purpose: running dry turns the run into a knife-fight and stops measuring
   * the curve.
   */
  refillAmmoBelowMags: number;
}

export const DEFAULT_BOT_CONFIG: BotConfig = {
  kiteDistance: 160,
  healBelowHpFraction: 0.5,
  refillAmmoBelowMags: 4,
};

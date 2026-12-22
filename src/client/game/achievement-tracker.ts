/**
 * Achievement Tracker — localStorage-based achievement system.
 *
 * Tracks per-session stats and cumulative totals. Fires onUnlock callbacks
 * when achievements are earned for the first time.
 *
 * All state persists via localStorage keys prefixed with `zk-ach-`.
 */

export type AchievementType =
  | 'kills_single'
  | 'kills_total'
  | 'wave_reached'
  | 'bosses_killed'
  | 'perfect_waves'
  | 'accuracy_75'
  | 'god_like_streak'
  | 'currency_spent'
  | 'weapons_owned'
  | 'melee_kills_single'
  | 'grenade_multikill'
  | 'revives'
  | 'weapon_maxed'
  | 'campaign_finished';

export interface AchievementDef {
  id: string;
  titleKey: string;
  descKey: string;
  icon: string;
  type: AchievementType;
  threshold: number;
  secret: boolean;
}

export interface AchievementState {
  unlocked: boolean;
  unlockedAt?: number; // timestamp
  progress: number;    // current progress toward threshold
}

const STORAGE_PREFIX = 'zk-ach-';
const TOTAL_KILLS_KEY = 'zk-total-kills';
const TOTAL_BOSSES_KEY = 'zk-total-bosses';
const TOTAL_REVIVES_KEY = 'zk-total-revives';
const TOTAL_CURRENCY_KEY = 'zk-total-currency';
const TOTAL_PERFECT_KEY = 'zk-total-perfect';

function readInt(key: string): number {
  return parseInt(localStorage.getItem(key) ?? '0', 10) || 0;
}

function writeInt(key: string, value: number): void {
  localStorage.setItem(key, String(value));
}

/** Load persisted achievement state for one id. */
function loadState(id: string): AchievementState {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    if (raw) return JSON.parse(raw) as AchievementState;
  } catch {
    // ignore parse errors
  }
  return { unlocked: false, progress: 0 };
}

/** Persist achievement state. */
function saveState(id: string, state: AchievementState): void {
  localStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(state));
}

/** Check and maybe unlock an achievement. Returns true if newly unlocked. */
function checkUnlock(def: AchievementDef, progress: number): boolean {
  const state = loadState(def.id);
  if (state.unlocked) return false;

  const newState: AchievementState = { ...state, progress };
  if (progress >= def.threshold) {
    newState.unlocked = true;
    newState.unlockedAt = Date.now();
  }

  saveState(def.id, newState);
  // state.unlocked was false (guarded above), so return true iff we just unlocked
  return newState.unlocked;
}

export class AchievementTracker {
  private readonly defs: ReadonlyArray<AchievementDef>;
  private readonly onUnlock: (def: AchievementDef) => void;

  /** Per-session stats reset on each game start. */
  private sessionKills = 0;
  private sessionMeleeKills = 0;
  private sessionCurrencySpent = 0;
  private sessionGrenadeKill = 0; // max single-grenade kill in session

  constructor(defs: ReadonlyArray<AchievementDef>, onUnlock: (def: AchievementDef) => void) {
    this.defs = defs;
    this.onUnlock = onUnlock;
  }

  /** Reset per-session counters on game start. */
  resetSession(): void {
    this.sessionKills = 0;
    this.sessionMeleeKills = 0;
    this.sessionCurrencySpent = 0;
    this.sessionGrenadeKill = 0;
  }

  /** Called when a zombie is killed. isMelee: killed with knife/katana. */
  onZombieKilled(isMelee: boolean): void {
    this.sessionKills++;
    if (isMelee) this.sessionMeleeKills++;

    const totalKills = readInt(TOTAL_KILLS_KEY) + 1;
    writeInt(TOTAL_KILLS_KEY, totalKills);

    this.checkType('kills_single', this.sessionKills);
    this.checkType('kills_total', totalKills);
    this.checkType('melee_kills_single', this.sessionMeleeKills);
  }

  /** Called when a boss is killed. */
  onBossKilled(): void {
    const total = readInt(TOTAL_BOSSES_KEY) + 1;
    writeInt(TOTAL_BOSSES_KEY, total);
    this.checkType('bosses_killed', total);
  }

  /** Called when a wave is fully completed. waveNumber: the wave that was completed. */
  onWaveComplete(waveNumber: number, noDamageTaken: boolean): void {
    this.checkType('wave_reached', waveNumber);
    if (noDamageTaken) {
      const total = readInt(TOTAL_PERFECT_KEY) + 1;
      writeInt(TOTAL_PERFECT_KEY, total);
      this.checkType('perfect_waves', total);
    }
  }

  /** Called when game ends with final stats. */
  onGameOver(params: {
    wavesReached: number;
    accuracy: number; // 0–100
    currentWeaponsCount: number;
    hasMaxedWeapon: boolean;
  }): void {
    this.checkType('wave_reached', params.wavesReached);
    if (params.accuracy >= 75 && this.sessionKills >= 20) {
      this.checkType('accuracy_75', 1);
    }
    if (params.currentWeaponsCount >= 4) {
      this.checkType('weapons_owned', 4);
    }
    if (params.hasMaxedWeapon) {
      this.checkType('weapon_maxed', 1);
    }
  }

  /** Called when a kill-streak announcement reaches "God Like". */
  onGodLike(): void {
    this.checkType('god_like_streak', 1);
  }

  /** Called when currency is spent in the shop. amount: the amount spent. */
  onCurrencySpent(amount: number): void {
    this.sessionCurrencySpent += amount;
    const total = readInt(TOTAL_CURRENCY_KEY) + amount;
    writeInt(TOTAL_CURRENCY_KEY, total);
    this.checkType('currency_spent', total);
  }

  /** Called when a grenade kills multiple zombies. count: zombies killed in blast. */
  onGrenadeKill(count: number): void {
    if (count > this.sessionGrenadeKill) {
      this.sessionGrenadeKill = count;
      this.checkType('grenade_multikill', count);
    }
  }

  /** Called when a player is revived. */
  onRevive(): void {
    const total = readInt(TOTAL_REVIVES_KEY) + 1;
    writeInt(TOTAL_REVIVES_KEY, total);
    this.checkType('revives', total);
  }

  /** Called when all campaign missions are complete. */
  onCampaignFinished(): void {
    this.checkType('campaign_finished', 1);
  }

  /** Get the current progress + unlock state for all achievements. */
  getAllStates(): Map<string, AchievementState> {
    const map = new Map<string, AchievementState>();
    for (const def of this.defs) {
      map.set(def.id, this.getProgressForDef(def));
    }
    return map;
  }

  private getProgressForDef(def: AchievementDef): AchievementState {
    const state = loadState(def.id);
    if (state.unlocked) return state;
    // Compute live progress from persistent counters
    let progress = 0;
    switch (def.type) {
      case 'kills_single':       progress = this.sessionKills; break;
      case 'kills_total':        progress = readInt(TOTAL_KILLS_KEY); break;
      case 'bosses_killed':      progress = readInt(TOTAL_BOSSES_KEY); break;
      case 'perfect_waves':      progress = readInt(TOTAL_PERFECT_KEY); break;
      case 'revives':            progress = readInt(TOTAL_REVIVES_KEY); break;
      case 'currency_spent':     progress = readInt(TOTAL_CURRENCY_KEY); break;
      case 'melee_kills_single': progress = this.sessionMeleeKills; break;
      case 'grenade_multikill':  progress = this.sessionGrenadeKill; break;
      // These are checked only at event time — no live counter
      default:                   progress = state.progress; break;
    }
    return { ...state, progress };
  }

  private checkType(type: AchievementType, value: number): void {
    for (const def of this.defs) {
      if (def.type !== type) continue;
      const newlyUnlocked = checkUnlock(def, value);
      if (newlyUnlocked) {
        this.onUnlock(def);
      }
    }
  }
}

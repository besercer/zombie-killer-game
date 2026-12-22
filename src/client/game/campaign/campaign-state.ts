import { CAMPAIGN_MISSIONS, type CampaignMission } from '@shared/config';

const STORAGE_KEY = 'zk-campaign';

/** Current schema version of the persisted payload. */
const PROGRESS_VERSION = 2;

/**
 * Medal earned for a mission, in ascending order of quality.
 *
 * - `bronze` — mission completed
 * - `silver` — bonus objective met as well
 * - `gold` — bonus objective met **and** no damage taken for the whole mission
 */
export type Medal = 'bronze' | 'silver' | 'gold';

const MEDAL_RANK: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };

interface CampaignProgress {
  /**
   * Schema version. Absent in v1 payloads, which had no medals — `load()`
   * migrates those by keeping `completed` and starting with no medals, so a
   * returning player never loses progress.
   */
  version: number;
  /** IDs of completed missions. */
  completed: string[];
  /** Best medal per mission id. Only ever upgraded, never downgraded. */
  medals: Record<string, Medal>;
}

/**
 * Tracks campaign progress and active mission state.
 * Progress is persisted in localStorage.
 */
export class CampaignState {
  private progress: CampaignProgress;
  private activeMission: CampaignMission | null = null;

  // Live objective tracking during a mission
  private itemsCollected = 0;
  private killCount = 0;
  private bossDefeated = false;
  private allBarricadesDestroyed = false;
  /** Kills per zombie type this mission — feeds the `kill_type` bonus. */
  private killsByType = new Map<string, number>();
  /** True once the player has taken any damage this mission — gold requires none. */
  private damageTaken = false;
  /** True if a wave was finished without damage — feeds `no_damage_wave`. */
  private hadPerfectWave = false;
  /** True if the objective was met before the mission's last allotted wave. */
  private speedCleared = false;

  constructor() {
    this.progress = this.load();
  }

  // ── Progress ──

  /** Get list of completed mission IDs. */
  get completedMissions(): string[] {
    return [...this.progress.completed];
  }

  /** Check if a specific mission is completed. */
  isCompleted(missionId: string): boolean {
    return this.progress.completed.includes(missionId);
  }

  /** Check if a mission is unlocked (previous mission completed or first mission). */
  isUnlocked(missionId: string): boolean {
    const mission = CAMPAIGN_MISSIONS.find((m) => m.id === missionId);
    if (!mission) return false;
    if (mission.number === 1) return true;
    const prevMission = CAMPAIGN_MISSIONS.find((m) => m.number === mission.number - 1);
    return prevMission ? this.isCompleted(prevMission.id) : false;
  }

  /** Mark a mission as completed and save. */
  completeMission(missionId: string): void {
    if (!this.progress.completed.includes(missionId)) {
      this.progress.completed.push(missionId);
      this.save();
    }
  }

  /** Best medal earned for a mission, or null if none yet. */
  getMedal(missionId: string): Medal | null {
    return this.progress.medals[missionId] ?? null;
  }

  /**
   * Record a medal, keeping the better of old and new.
   *
   * Never downgrades: replaying a mission sloppily must not take away a gold
   * that was already earned.
   */
  awardMedal(missionId: string, medal: Medal): void {
    const current = this.progress.medals[missionId];
    if (current !== undefined && MEDAL_RANK[current] >= MEDAL_RANK[medal]) return;
    this.progress.medals[missionId] = medal;
    this.save();
  }

  /**
   * The medal the *current* run has earned, from the live trackers.
   *
   * Only meaningful right after the objective was met. Returns null outside a
   * mission.
   */
  earnedMedal(): Medal | null {
    if (!this.activeMission) return null;
    if (!this.isBonusObjectiveMet()) return 'bronze';
    return this.damageTaken ? 'silver' : 'gold';
  }

  /**
   * Whether the active mission's bonus objective is satisfied.
   *
   * Missions without a bonus objective count as unmet — there is nothing extra
   * to earn, so the ceiling for them is bronze.
   */
  isBonusObjectiveMet(): boolean {
    const bonus = this.activeMission?.bonusObjective;
    if (!bonus) return false;

    switch (bonus.type) {
      case 'kill_type':
        return (this.killsByType.get(bonus.zombieType ?? '') ?? 0) >= (bonus.target ?? 0);
      case 'no_damage_wave':
        return this.hadPerfectWave;
      case 'speed_clear':
        // "Finish early": the objective was met before the last allotted wave.
        // Evaluated by the caller at conclusion time via notifySpeedClear().
        return this.speedCleared;
      default:
        return false;
    }
  }

  /** Check if the entire campaign is completed. */
  get isCampaignComplete(): boolean {
    return CAMPAIGN_MISSIONS.every((m) => this.isCompleted(m.id));
  }

  // ── Active Mission ──

  /** Get the currently active mission (null if not in campaign mode). */
  get mission(): CampaignMission | null {
    return this.activeMission;
  }

  /** Start a campaign mission. Resets all objective trackers. */
  startMission(mission: CampaignMission): void {
    this.activeMission = mission;
    this.itemsCollected = 0;
    this.killCount = 0;
    this.bossDefeated = false;
    this.allBarricadesDestroyed = false;
    this.killsByType.clear();
    this.damageTaken = false;
    this.hadPerfectWave = false;
    this.speedCleared = false;
  }

  /** Clear the active mission (return to menu). */
  clearMission(): void {
    this.activeMission = null;
  }

  /** Whether we're currently in campaign mode. */
  get isActive(): boolean {
    return this.activeMission !== null;
  }

  // ── Objective Tracking ──

  /** Notify that an item was collected. */
  notifyItemCollected(): void {
    this.itemsCollected++;
  }

  /** Notify that a zombie was killed. `zombieType` feeds the kill_type bonus. */
  notifyKill(zombieType?: string): void {
    this.killCount++;
    if (zombieType !== undefined) {
      this.killsByType.set(zombieType, (this.killsByType.get(zombieType) ?? 0) + 1);
    }
  }

  /**
   * Notify that the player took damage — disqualifies gold for this mission.
   *
   * Deliberately *not* "0 downs", which the plan originally called for:
   * `player:downed` is emitted only by `ReviveSystem`, and that system is
   * registered server-side only. In the single-player campaign it never fires,
   * so the criterion would always have been true.
   */
  notifyDamageTaken(): void {
    this.damageTaken = true;
  }

  /** Notify that a wave ended with no damage taken (feeds no_damage_wave). */
  notifyPerfectWave(): void {
    this.hadPerfectWave = true;
  }

  /** Notify that the objective was met before the last allotted wave. */
  notifySpeedClear(): void {
    this.speedCleared = true;
  }

  /** Whether the player has taken damage during this mission. */
  get hasTakenDamage(): boolean {
    return this.damageTaken;
  }

  /** Notify that a boss was defeated. */
  notifyBossDefeated(): void {
    this.bossDefeated = true;
  }

  /** Notify that all barricades are destroyed. */
  notifyAllBarricadesDestroyed(): void {
    this.allBarricadesDestroyed = true;
  }

  /** Get current objective progress as fraction (0-1). */
  getProgress(): number {
    if (!this.activeMission) return 0;
    const obj = this.activeMission.objective;

    switch (obj.type) {
      case 'survive':
        return 0; // Progress tracked via wave count externally
      case 'collect':
        return obj.target ? Math.min(this.itemsCollected / obj.target, 1) : 0;
      case 'killQuota':
        return obj.target ? Math.min(this.killCount / obj.target, 1) : 0;
      case 'boss':
        return this.bossDefeated ? 1 : 0;
      case 'protect':
        return 0; // Pass/fail — tracked via wave count + barricade status
      default:
        return 0;
    }
  }

  /** Check if the objective is met (given current wave number). */
  isObjectiveMet(currentWave: number): boolean {
    if (!this.activeMission) return false;
    const obj = this.activeMission.objective;

    switch (obj.type) {
      case 'survive':
        return currentWave > (obj.waves ?? 0);
      case 'collect':
        return this.itemsCollected >= (obj.target ?? 0);
      case 'killQuota':
        return this.killCount >= (obj.target ?? 0);
      case 'boss':
        return this.bossDefeated;
      case 'protect':
        return currentWave > (obj.waves ?? 0) && !this.allBarricadesDestroyed;
      default:
        return false;
    }
  }

  /** Check if the mission has failed its objective (before game over). */
  isObjectiveFailed(): boolean {
    if (!this.activeMission) return false;
    const obj = this.activeMission.objective;

    // Protect objective fails if all barricades are destroyed
    if (obj.type === 'protect' && this.allBarricadesDestroyed) return true;

    return false;
  }

  /** Get a human-readable objective status string for the HUD. */
  getObjectiveStatus(): { label: string; current: number; target: number } | null {
    if (!this.activeMission) return null;
    const obj = this.activeMission.objective;

    switch (obj.type) {
      case 'collect':
        return { label: 'collect', current: this.itemsCollected, target: obj.target ?? 0 };
      case 'killQuota':
        return { label: 'kills', current: this.killCount, target: obj.target ?? 0 };
      default:
        return null;
    }
  }

  // ── Persistence ──

  /** A fresh, empty progress record. */
  private static empty(): CampaignProgress {
    return { version: PROGRESS_VERSION, completed: [], medals: {} };
  }

  /**
   * Read persisted progress, migrating a v1 payload if that is what is stored.
   *
   * v1 was `{ completed: string[] }` with no version field. Such a payload is
   * migrated by keeping `completed` and starting with an empty medal set — a
   * player who finished the campaign before medals existed keeps every unlock
   * and simply has no medals yet. Treating a missing `version` as corrupt would
   * silently wipe their campaign.
   */
  private load(): CampaignProgress {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return CampaignState.empty();

      const parsed = JSON.parse(raw) as Partial<CampaignProgress> | null;
      if (!parsed || typeof parsed !== 'object') return CampaignState.empty();
      if (!Array.isArray(parsed.completed)) return CampaignState.empty();

      const completed = parsed.completed.filter((id): id is string => typeof id === 'string');

      // v1 (no version field): keep completions, no medals.
      if (typeof parsed.version !== 'number') {
        return { version: PROGRESS_VERSION, completed, medals: {} };
      }

      const medals: Record<string, Medal> = {};
      const rawMedals: unknown = parsed.medals;
      if (rawMedals !== null && typeof rawMedals === 'object') {
        for (const [id, medal] of Object.entries(rawMedals as Record<string, unknown>)) {
          if (medal === 'bronze' || medal === 'silver' || medal === 'gold') {
            medals[id] = medal;
          }
        }
      }
      return { version: PROGRESS_VERSION, completed, medals };
    } catch {
      // Corrupted data — start fresh
    }
    return CampaignState.empty();
  }

  private save(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
  }
}

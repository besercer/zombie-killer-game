/** Ping threshold (ms) above which the display turns orange/red. */
export const PING_WARN_THRESHOLD = 150;

/** Duration of wave banners in ms. */
export const BANNER_DURATION = 2000;

/** Remote player data for multi-player mini HP bars. */
export interface RemotePlayerHudData {
  nickname: string;
  colorIndex: number;
  currentHp: number;
  maxHp: number;
  isDowned: boolean;
}

/** Data required to update the HUD each frame. */
export interface HudData {
  currentHp: number;
  maxHp: number;
  /** Absorbing shield from armor pickups (0 = none). */
  shield?: number;
  /** Shield capacity — drives how many armor pips the HUD draws. */
  shieldMax?: number;
  ammoInMag: number;
  reserveAmmo: number;
  magazineSize: number;
  weaponName: string;
  /** Internal weapon type key (e.g. 'pistol', 'shotgun') for silhouette lookup. */
  weaponType?: string;
  reloadTimer: number;
  reloadTimeMs: number;
  waveNumber: number;
  zombiesRemaining: number;
  zombiesTotal: number;
  currency: number;
  /** Grenade count for the local player. */
  grenadeCount: number;
  /** Total zombies killed in this game session. */
  killCount: number;
  /** Total shots fired this session (for accuracy calculation). */
  shotsFired: number;
  /** Total shots that hit a target this session. */
  shotsHit: number;
  /** Total damage dealt this session. */
  damageDealt: number;
  /** Game start timestamp (Date.now() at game start, 0 if not started). */
  gameStartTime: number;
  /** Upgrade levels for the active weapon (damage, fireRate, magazineSize). */
  upgradeLevels?: Record<string, number>;
  /** Whether the local player is currently downed. */
  isDowned?: boolean;
  /** Whether to show the "[E] Revive (hold)" prompt. */
  showRevivePrompt?: boolean;
  /** HP data for remote players (multi-player only). */
  remotePlayers?: RemotePlayerHudData[];
  /** Current wave state for prep countdown display. */
  waveState?: string;
  /** Remaining prep timer in ms (for countdown). */
  prepTimerMs?: number;
  /** Map seed code to display. */
  seedCode?: string;
  /** Boss name (localized) for boss HP bar. Empty/undefined = no boss active. */
  bossName?: string;
  /** Boss current HP. */
  bossHp?: number;
  /** Boss max HP. */
  bossMaxHp?: number;
  /** Whether the boss is currently in enrage state. */
  bossEnraged?: boolean;
  /** Frame delta in ms (for boss bar fade-out timer). */
  deltaMs?: number;
  /** Campaign objective status (null = no active campaign objective to display). */
  campaignObjective?: { label: string; current: number; target: number } | null;
  /** Campaign wave progress text, e.g. "2/5" (null = not in campaign). */
  campaignWaveProgress?: string | null;
}

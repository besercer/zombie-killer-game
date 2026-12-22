import type { DifficultyLevel } from '@shared/config/difficulty';

import type { Locale } from '../../i18n/translator';
import { t } from '../../i18n/translator';
import type { GoreLevel } from '../../setup/create-effects';

/** Core game lifecycle callbacks (required). */
export interface MenuGameCallbacks {
  onStart: () => void;
  onResume: () => void;
  onQuit: () => void;
}

/** Navigation callbacks for switching between game modes and overlays. */
export interface MenuNavigationCallbacks {
  onMultiplayer?: () => void;
  onLeaderboard?: () => void;
  onChallenges?: () => void;
  onAchievements?: () => void;
  onCampaign?: () => void;
  onCampaignSelect?: () => void;
  onRetryCampaign?: () => void;
  onReturnToLobby?: () => void;
  onProfile?: () => void;
}

/** Settings-related callbacks for audio, visual, and game configuration. */
export interface MenuSettingsCallbacks {
  onToggleMute?: (muted: boolean) => void;
  onVolumeChange?: (channel: 'master' | 'sfx' | 'music', volume: number) => void;
  onToggleVFX?: (disabled: boolean) => void;
  onGoreChange?: (level: GoreLevel) => void;
  onLanguageChange?: (locale: Locale) => void;
  onSeedChange?: (seed: string) => void;
  onDifficultyChange?: (level: DifficultyLevel) => void;
}

/** Authentication callbacks. */
export interface MenuAuthCallbacks {
  onAuth?: () => void;
  onLogout?: () => void;
  onDeleteAccount?: () => void;
}

/** Score persistence callbacks. */
export interface MenuScoreCallbacks {
  onSaveScore?: (nickname: string) => Promise<boolean>;
}

/** Feedback callback — opens the feedback form. */
export interface MenuFeedbackCallbacks {
  onFeedback?: () => void;
}

/** All callback groups accepted by MenuManager. */
export interface MenuCallbacks {
  game: MenuGameCallbacks;
  navigation?: MenuNavigationCallbacks;
  settings?: MenuSettingsCallbacks;
  auth?: MenuAuthCallbacks;
  score?: MenuScoreCallbacks;
  feedback?: MenuFeedbackCallbacks;
}

/** Stats displayed on the Game Over screen. */
export interface GameOverStats {
  wave: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  isMultiplayer?: boolean;
  /** Campaign result: 'success' or 'failure'. Absent for endless mode. */
  campaignResult?: 'success' | 'failure';
  /** Mission name (localized) for campaign game-over screens. */
  missionName?: string;
  /** True when the entire campaign was just completed (all missions). */
  campaignMastered?: boolean;
  /** Medal earned by the mission that just concluded (bronze/silver/gold). */
  campaignMedal?: 'bronze' | 'silver' | 'gold' | null;
  /** Map seed code for seed sharing. */
  seedCode?: string;
  /** Duration of the game in milliseconds. */
  durationMs?: number;
  /** Character class ID played. */
  classId?: string;
  /** Kills per wave array. */
  killsPerWave?: readonly number[];
}

/** Colorblind mode options. */
export type ColorblindMode = 'off' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export const COLORBLIND_MODES: readonly ColorblindMode[] = ['off', 'protanopia', 'deuteranopia', 'tritanopia'];
const COLORBLIND_CSS_CLASSES = ['colorblind-protanopia', 'colorblind-deuteranopia', 'colorblind-tritanopia'] as const;

/** Read the saved colorblind mode from localStorage. */
export function getSavedColorblindMode(): ColorblindMode {
  const saved = localStorage.getItem('zk-colorblind-mode');
  if (saved && COLORBLIND_MODES.includes(saved as ColorblindMode)) {
    return saved as ColorblindMode;
  }
  return 'off';
}

/** Cycle to the next colorblind mode. */
export function cycleColorblindMode(current: ColorblindMode): ColorblindMode {
  const idx = COLORBLIND_MODES.indexOf(current);
  return COLORBLIND_MODES[(idx + 1) % COLORBLIND_MODES.length] ?? 'off';
}

/** Get the i18n key for the colorblind mode label. */
export function getColorblindLabelKey(mode: ColorblindMode): string {
  switch (mode) {
    case 'protanopia': return 'settings.colorblindProtanopia';
    case 'deuteranopia': return 'settings.colorblindDeuteranopia';
    case 'tritanopia': return 'settings.colorblindTritanopia';
    default: return 'settings.colorblindOff';
  }
}

/** Apply a colorblind mode: update body CSS class and persist to localStorage. */
export function applyColorblindMode(mode: ColorblindMode): void {
  // Remove all colorblind classes
  for (const cls of COLORBLIND_CSS_CLASSES) {
    document.body.classList.remove(cls);
  }
  // Apply new class (if not off)
  if (mode !== 'off') {
    document.body.classList.add(`colorblind-${mode}`);
  }
  localStorage.setItem('zk-colorblind-mode', mode);
}

/** Format a duration in milliseconds as "Xm Ys" or "Ys". */
export function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return minutes > 0 ? `${String(minutes)}m ${String(seconds)}s` : `${String(seconds)}s`;
}

/** Unicode icons for known class IDs. */
export const CLASS_ICONS: Record<string, string> = {
  soldier: '\u2295',
  medic: '\u271a',
  scout: '\u25c8',
  engineer: '\u2699',
  demolitions: '\ud83d\udca5',
};

/** Render a mini bar chart for kills per wave. */
export function renderKillGraph(killsPerWave: readonly number[]): string {
  const maxKills = Math.max(...killsPerWave, 1);
  const bars = killsPerWave.slice(0, 30).map((waveKills, i) => {
    const height = Math.max(2, Math.round((waveKills / maxKills) * 40));
    const label = `W${String(i + 1)}: ${String(waveKills)}`;
    return `<div title="${label}" style="display:inline-block;width:6px;height:${String(height)}px;background:var(--accent-primary);margin:0 1px;border-radius:1px 1px 0 0;opacity:0.85"></div>`;
  }).join('');
  return `<div style="margin:0.5rem 0 0.75rem;padding:0.5rem;background:var(--bg-elevated);border-radius:6px;border:1px solid var(--border-default)">
    <div style="font-size:var(--text-caption);color:var(--text-tertiary);margin-bottom:4px">${t('gameOver.killsPerWave')}</div>
    <div style="display:flex;align-items:flex-end;height:44px;gap:0">${bars}</div>
  </div>`;
}

/** Calculate accuracy percentage, or translated "N/A" if no shots fired. */
export function formatAccuracy(shotsFired: number, shotsHit: number): string {
  if (shotsFired <= 0) return t('gameOver.accuracyNA');
  const pct = Math.round((shotsHit / shotsFired) * 100);
  return String(pct) + '%';
}

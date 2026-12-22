/**
 * Difficulty presets that scale zombie stats, economy, and spawning.
 *
 * Applied as multipliers on top of the base wave-scaling config.
 */
export type DifficultyLevel = 'easy' | 'normal' | 'hard' | 'extreme' | 'nightmare';

export interface DifficultyPreset {
  label: DifficultyLevel;
  zombieHpMultiplier: number;
  zombieCountMultiplier: number;
  zombieSpeedMultiplier: number;
  lootMultiplier: number;
  startingCurrency: number;
  /** Multiplier for reserve ammo capacity (1.0 = normal). */
  ammoMultiplier: number;
}

/** Wave threshold on Extreme required to unlock Nightmare difficulty. */
export const NIGHTMARE_UNLOCK_WAVE = 20;
/** localStorage key for nightmare unlock flag. */
export const NIGHTMARE_UNLOCK_KEY = 'zk-nightmare-unlocked';

export const DIFFICULTY_PRESETS: Record<DifficultyLevel, DifficultyPreset> = {
  easy: {
    label: 'easy',
    zombieHpMultiplier: 0.7,
    zombieCountMultiplier: 0.7,
    zombieSpeedMultiplier: 0.9,
    lootMultiplier: 1.5,
    startingCurrency: 250,
    ammoMultiplier: 1.5,
  },
  normal: {
    label: 'normal',
    zombieHpMultiplier: 1.0,
    zombieCountMultiplier: 1.0,
    zombieSpeedMultiplier: 1.0,
    lootMultiplier: 1.0,
    startingCurrency: 150,
    ammoMultiplier: 1.0,
  },
  hard: {
    label: 'hard',
    zombieHpMultiplier: 1.5,
    zombieCountMultiplier: 1.3,
    zombieSpeedMultiplier: 1.15,
    lootMultiplier: 0.85,
    startingCurrency: 100,
    ammoMultiplier: 0.75,
  },
  extreme: {
    label: 'extreme',
    zombieHpMultiplier: 2.0,
    zombieCountMultiplier: 1.6,
    zombieSpeedMultiplier: 1.3,
    lootMultiplier: 0.6,
    startingCurrency: 50,
    ammoMultiplier: 0.5,
  },
  nightmare: {
    label: 'nightmare',
    zombieHpMultiplier: 2.6,
    zombieCountMultiplier: 1.8,
    zombieSpeedMultiplier: 1.5,
    lootMultiplier: 0.5,
    startingCurrency: 0,
    ammoMultiplier: 0.3,
  },
};

/** Check whether the player has unlocked Nightmare mode. */
export function isNightmareUnlocked(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(NIGHTMARE_UNLOCK_KEY) === 'true';
  } catch {
    return false;
  }
}

/** Unlock Nightmare mode and persist to localStorage. */
export function unlockNightmare(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NIGHTMARE_UNLOCK_KEY, 'true');
    }
  } catch {
    // ignore
  }
}

/** Read saved difficulty preference from localStorage, default: normal. */
export function getSavedDifficulty(): DifficultyLevel {
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('zk-difficulty') : null;
  if (stored === 'easy' || stored === 'normal' || stored === 'hard' || stored === 'extreme' || stored === 'nightmare') return stored;
  return 'normal';
}

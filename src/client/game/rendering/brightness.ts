/**
 * Brightness setting — maps a user-facing 0..1 slider value onto fog darkness.
 *
 * 0.5 (default) keeps DEFAULT_FOG_DARKNESS; lower values darken, higher
 * values brighten. Persisted to localStorage under `zk-brightness`.
 * This is the "rescue anchor" of the Dark & Readable overhaul (#591):
 * whatever the tuned default becomes, the player can always adjust.
 */

import { DEFAULT_FOG_DARKNESS, setFogDarkness } from './fog-overlay';

const STORAGE_KEY = 'zk-brightness';

/** Slider value (0 = darkest, 1 = brightest) → fog darkness. */
export function brightnessToFogDarkness(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return Math.max(0.05, Math.min(0.85, DEFAULT_FOG_DARKNESS + (0.5 - clamped) * 0.7));
}

/** Persist and apply a new brightness value (0..1). */
export function setBrightness(value: number): void {
  const clamped = Math.max(0, Math.min(1, value));
  localStorage.setItem(STORAGE_KEY, String(clamped));
  setFogDarkness(brightnessToFogDarkness(clamped));
}

/** Saved brightness (0..1), defaulting to 0.5. */
export function getBrightness(): number {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === null) return 0.5;
  const value = parseFloat(saved);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

/** Apply the saved brightness on startup. */
export function initBrightness(): void {
  setFogDarkness(brightnessToFogDarkness(getBrightness()));
}

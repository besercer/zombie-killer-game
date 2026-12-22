import { setAmbientRadiusOverride, setLightRadiusOverride } from './visibility';

/**
 * A named lighting configuration applied by weather effects.
 * Undefined fields leave the current override untouched when applied,
 * and reset to the engine default when restored.
 */
export interface LightingProfile {
  /** Light cone radius override in px (undefined = keep current). */
  lightRadiusOverride?: number;
  /** Ambient radius override in px (undefined = keep current). */
  ambientRadiusOverride?: number;
}

/**
 * Small facade that decouples weather code from the visibility module.
 *
 * Weather effects (rain dimming, blackout, lightning full-sight) call ONLY
 * this controller — never the visibility overrides directly. This keeps the
 * weather system stable while the underlying lighting implementation evolves.
 */
export class VisibilityLightingController {
  private current: LightingProfile | null = null;

  /** Apply and remember a lighting profile (only defined fields are set). */
  setProfile(profile: LightingProfile): void {
    this.current = profile;
    if (profile.lightRadiusOverride !== undefined) {
      setLightRadiusOverride(profile.lightRadiusOverride);
    }
    if (profile.ambientRadiusOverride !== undefined) {
      setAmbientRadiusOverride(profile.ambientRadiusOverride);
    }
  }

  /** Clear the stored profile and restore engine default lighting. */
  resetProfile(): void {
    this.current = null;
    setLightRadiusOverride(0);
    setAmbientRadiusOverride(0);
  }

  /** Apply a profile WITHOUT storing it (e.g. lightning full-sight flash). */
  applyTransient(profile: LightingProfile): void {
    if (profile.lightRadiusOverride !== undefined) {
      setLightRadiusOverride(profile.lightRadiusOverride);
    }
    if (profile.ambientRadiusOverride !== undefined) {
      setAmbientRadiusOverride(profile.ambientRadiusOverride);
    }
  }

  /** Re-apply the stored profile after a transient, or reset if none is stored. */
  restore(): void {
    setLightRadiusOverride(this.current?.lightRadiusOverride ?? 0);
    setAmbientRadiusOverride(this.current?.ambientRadiusOverride ?? 0);
  }
}

/**
 * Shared controller instance for weather effects.
 * The visibility overrides are module-global state, so a single shared
 * controller mirrors that lifecycle (set on wave ACTIVE, reset on
 * COMPLETE/GAME_OVER/menu/restart).
 */
export const weatherLighting = new VisibilityLightingController();

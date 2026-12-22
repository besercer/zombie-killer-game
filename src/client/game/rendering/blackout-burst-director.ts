import { weatherConfig } from '@shared/config';

import type { LightingProfile } from './lighting-controller';

/** Minimal lighting interface required by the director (matches VisibilityLightingController). */
interface BlackoutBurstLighting {
  applyTransient(profile: LightingProfile): void;
  restore(): void;
}

/** Pre-flicker warning duration before the burst darkness lands (ms). */
const PRE_FLICKER_MS = 1000;

/** How often the light radius alternates during the pre-flicker warning (ms). */
const FLICKER_TOGGLE_MS = 120;

/**
 * Burst radius is derived from the base blackout radius — roughly half,
 * clearly darker — without needing a second config field.
 */
const BURST_RADIUS_FACTOR = 0.5;

/**
 * Random delay window before a won burst roll actually fires (ms), so it
 * doesn't always land the instant blackout starts.
 */
const BURST_DELAY_MIN_MS = 4000;
const BURST_DELAY_MAX_MS = 20000;

/** True when the user prefers reduced motion (checked live — mirrors lightning-director's pattern). */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type Phase = 'idle' | 'scheduled' | 'preFlicker' | 'burst';

/**
 * Schedules and applies the 'blackout' weather burst: a temporary, much
 * darker light radius during an active blackout wave (wave >=
 * `weatherConfig.blackout.burstMinWave`), warned by a 1s flicker that
 * alternates the light radius before the sustained darkness lands.
 *
 * `prefers-reduced-motion`: the darkness change still happens (same
 * `burstDurationSec` of darker visibility), but the flicker warning is
 * skipped — the burst starts immediately once won.
 *
 * Client-side lighting only — not synced across multiplayer clients (each
 * client rolls and times its own burst independently, matching how lights
 * and their toggle state are already client-local, unsynced state).
 */
export class BlackoutBurstDirector {
  private phase: Phase = 'idle';
  private active = false;

  private scheduleRemainingMs = 0;
  private preFlickerRemainingMs = 0;
  private flickerToggleRemainingMs = 0;
  private flickerOn = false;
  private burstRemainingMs = 0;

  constructor(private readonly lighting: BlackoutBurstLighting) {}

  /**
   * Enable/disable blackout burst scheduling for the current wave. Called
   * whenever the weather modifier is (re)applied — rolls at most one burst
   * attempt per activation (i.e. per blackout wave).
   */
  setActive(active: boolean, waveNumber = 0): void {
    const wasBursting = this.phase === 'preFlicker' || this.phase === 'burst';
    this.active = active;

    if (!active) {
      if (wasBursting) this.lighting.restore();
      this.phase = 'idle';
      return;
    }

    if (waveNumber < weatherConfig.blackout.burstMinWave) {
      this.phase = 'idle';
      return;
    }

    if (Math.random() >= weatherConfig.blackout.burstChance) {
      this.phase = 'idle';
      return;
    }

    this.scheduleRemainingMs = BURST_DELAY_MIN_MS + Math.random() * (BURST_DELAY_MAX_MS - BURST_DELAY_MIN_MS);
    this.phase = 'scheduled';
  }

  /** Force-start a burst right now, bypassing the chance roll and delay (test hook + internal reuse). */
  triggerBurst(): void {
    if (prefersReducedMotion()) {
      this.startBurst();
      return;
    }
    this.phase = 'preFlicker';
    this.preFlickerRemainingMs = PRE_FLICKER_MS;
    this.flickerToggleRemainingMs = FLICKER_TOGGLE_MS;
    this.flickerOn = false;
  }

  /** Advance timers. No-op unless a burst is scheduled, warning, or active. */
  update(dt: number): void {
    if (!this.active) return;

    if (this.phase === 'scheduled') {
      this.scheduleRemainingMs -= dt;
      if (this.scheduleRemainingMs <= 0) this.triggerBurst();
      return;
    }

    if (this.phase === 'preFlicker') {
      this.preFlickerRemainingMs -= dt;
      this.flickerToggleRemainingMs -= dt;
      if (this.flickerToggleRemainingMs <= 0) {
        this.flickerToggleRemainingMs += FLICKER_TOGGLE_MS;
        this.flickerOn = !this.flickerOn;
        this.lighting.applyTransient({
          lightRadiusOverride: this.flickerOn ? this.burstRadius() : weatherConfig.blackout.lightRadiusOverride,
        });
      }
      if (this.preFlickerRemainingMs <= 0) {
        this.startBurst();
      }
      return;
    }

    if (this.phase === 'burst') {
      this.burstRemainingMs -= dt;
      if (this.burstRemainingMs <= 0) {
        this.lighting.restore();
        this.phase = 'idle';
      }
    }
  }

  private startBurst(): void {
    this.phase = 'burst';
    this.burstRemainingMs = weatherConfig.blackout.burstDurationSec * 1000;
    this.lighting.applyTransient({ lightRadiusOverride: this.burstRadius() });
  }

  private burstRadius(): number {
    return Math.round(weatherConfig.blackout.lightRadiusOverride * BURST_RADIUS_FACTOR);
  }
}

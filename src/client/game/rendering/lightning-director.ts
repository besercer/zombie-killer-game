import { weatherConfig } from '@shared/config';
import { TICK_DURATION } from '@shared/constants';
import { Mulberry32 } from '@shared/map/mulberry32';
import { Graphics } from 'pixi.js';

import type { LightingProfile } from './lighting-controller';

/** Minimal audio interface required by the director. */
interface LightningAudio {
  play(soundId: string): void;
}

/** Minimal lighting interface required by the director (matches VisibilityLightingController). */
interface LightningLighting {
  applyTransient(profile: LightingProfile): void;
  restore(): void;
}

/** Effectively unlimited radius used for the full-sight flash window. */
const FULL_SIGHT_RADIUS = 100_000;

/** Peak alpha of the white screen flash. */
const FLASH_PEAK_ALPHA = 0.75;

/** Thunder follows the flash by 300-800ms (distance illusion). */
const THUNDER_DELAY_MIN_MS = 300;
const THUNDER_DELAY_MAX_MS = 800;

/** Ticks per lightning scheduling slot (uses the max interval so slots never overlap). */
export function slotLengthTicks(): number {
  return Math.max(1, Math.round(weatherConfig.storm.lightning.maxIntervalMs / TICK_DURATION));
}

/**
 * Deterministic flash tick for a scheduling slot (absolute server tick).
 * Pure: the same (slotIndex, waveNumber) always yields the same tick, so
 * all multiplayer clients flash on the same authoritative tick without
 * any extra network traffic.
 *
 * The flash lands at least `minIntervalMs` into its slot, keeping
 * consecutive flashes roughly within [min, max + max - min] apart.
 */
export function computeFlashTick(slotIndex: number, waveNumber: number): number {
  const slotLen = slotLengthTicks();
  const minTicks = Math.min(
    slotLen - 1,
    Math.round(weatherConfig.storm.lightning.minIntervalMs / TICK_DURATION),
  );
  const rng = new Mulberry32(waveNumber * 100_003 + slotIndex);
  const offset = minTicks + Math.floor(rng.next() * Math.max(1, slotLen - minTicks));
  return slotIndex * slotLen + Math.min(offset, slotLen - 1);
}

/** True when the visual flash may be shown (photosensitivity safeguards). */
function isFlashVfxAllowed(): boolean {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('zk-vfx-disabled') === 'true') {
    return false;
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  return true;
}

/**
 * Schedules and renders lightning flashes during the 'storm' weather modifier.
 *
 * - SP: local timer with random intervals from weather.json.
 * - MP: deterministic schedule derived from the authoritative snapshot tick
 *   via {@link computeFlashTick} (feed ticks with setServerTick).
 * - Effect: white screen flash (alpha decay) + brief full-sight window via
 *   the lighting controller + delayed thunder audio.
 * - When VFX are disabled (zk-vfx-disabled) or prefers-reduced-motion is set,
 *   only the thunder audio plays — no screen flash, no full-sight.
 */
export class LightningDirector {
  /** Screen-space flash overlay (add to app.stage above the fog). */
  readonly graphics = new Graphics();

  private stormActive = false;
  private waveNumber = 0;

  /** SP: countdown to next flash (ms). */
  private nextFlashMs = 0;
  /** MP: last processed server tick (-1 = no baseline yet). */
  private lastServerTick = -1;
  /** MP mode is enabled once server ticks arrive. */
  private useServerTicks = false;

  /** Remaining white-overlay time (ms). */
  private flashRemainingMs = 0;
  /** Remaining full-sight window (ms). */
  private fullSightRemainingMs = 0;
  /** Pending thunder audio. */
  private thunderPending = false;
  private thunderDelayMs = 0;

  constructor(
    private readonly audio: LightningAudio,
    private readonly lighting: LightningLighting,
  ) {}

  /** Enable/disable storm scheduling. Called on wave weather changes. */
  setStorm(active: boolean, waveNumber = 0): void {
    this.stormActive = active;
    this.waveNumber = waveNumber;
    this.lastServerTick = -1;
    this.useServerTicks = false;
    if (active) {
      this.nextFlashMs = this.randomIntervalMs();
    } else {
      // Clear any in-progress flash state
      if (this.fullSightRemainingMs > 0) {
        this.lighting.restore();
      }
      this.flashRemainingMs = 0;
      this.fullSightRemainingMs = 0;
      this.thunderPending = false;
      this.graphics.clear();
    }
  }

  /**
   * MP: feed the authoritative snapshot tick (~20Hz). Triggers a flash when
   * the deterministic schedule has a flash tick inside (prevTick, tick].
   */
  setServerTick(tick: number): void {
    if (!this.stormActive) return;
    this.useServerTicks = true;
    const prev = this.lastServerTick;
    this.lastServerTick = tick;
    if (prev < 0 || tick <= prev) return; // first snapshot = baseline only

    const slotLen = slotLengthTicks();
    const firstSlot = Math.floor(prev / slotLen);
    const lastSlot = Math.floor(tick / slotLen);
    for (let slot = firstSlot; slot <= lastSlot; slot++) {
      const flashTick = computeFlashTick(slot, this.waveNumber);
      if (flashTick > prev && flashTick <= tick) {
        this.triggerFlash();
        break;
      }
    }
  }

  /** Advance timers, trigger SP flashes, and redraw the flash overlay. */
  update(dt: number, screenWidth: number, screenHeight: number): void {
    // SP scheduling (MP uses server ticks instead)
    if (this.stormActive && !this.useServerTicks) {
      this.nextFlashMs -= dt;
      if (this.nextFlashMs <= 0) {
        this.triggerFlash();
        this.nextFlashMs = this.randomIntervalMs();
      }
    }

    // Delayed thunder
    if (this.thunderPending) {
      this.thunderDelayMs -= dt;
      if (this.thunderDelayMs <= 0) {
        this.thunderPending = false;
        this.audio.play(weatherConfig.storm.thunderSound);
      }
    }

    // Full-sight window
    if (this.fullSightRemainingMs > 0) {
      this.fullSightRemainingMs -= dt;
      if (this.fullSightRemainingMs <= 0) {
        this.lighting.restore();
      }
    }

    // Flash overlay (alpha decay)
    this.graphics.clear();
    if (this.flashRemainingMs > 0) {
      this.flashRemainingMs -= dt;
      const progress = Math.max(0, this.flashRemainingMs / weatherConfig.storm.lightning.flashDurationMs);
      if (progress > 0) {
        this.graphics.rect(0, 0, screenWidth, screenHeight);
        this.graphics.fill({ color: 0xffffff, alpha: progress * FLASH_PEAK_ALPHA });
      }
    }
  }

  /** Fire a lightning strike now (thunder always, visuals only when allowed). */
  triggerFlash(): void {
    this.thunderPending = true;
    this.thunderDelayMs =
      THUNDER_DELAY_MIN_MS + Math.random() * (THUNDER_DELAY_MAX_MS - THUNDER_DELAY_MIN_MS);

    if (!isFlashVfxAllowed()) return;

    const { flashDurationMs, fullSightMs } = weatherConfig.storm.lightning;
    this.flashRemainingMs = flashDurationMs;
    this.fullSightRemainingMs = fullSightMs;
    this.lighting.applyTransient({
      lightRadiusOverride: FULL_SIGHT_RADIUS,
      ambientRadiusOverride: FULL_SIGHT_RADIUS,
    });
  }

  private randomIntervalMs(): number {
    const { minIntervalMs, maxIntervalMs } = weatherConfig.storm.lightning;
    return minIntervalMs + Math.random() * (maxIntervalMs - minIntervalMs);
  }
}

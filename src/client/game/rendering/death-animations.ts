/**
 * Pure death-animation math for zombie deaths (STORY-47.1, #590).
 *
 * Maps (zombieType, elapsedMs, reducedMotion) to renderer-agnostic
 * transform + overlay parameters. The ZombieRenderer applies the result
 * to PixiJS sprites; keeping the math pure makes phase boundaries and
 * end states unit-testable without a WebGL context.
 *
 * Timing is performance.now()-based (driven by the renderer's
 * deathStartTimes map), NOT tick-based — animations continue smoothly
 * even after game logic despawns the entity (renderer ghost sprites).
 */

export type DeathAnimPhase =
  | 'fade' // reduced-motion: simple alpha fade
  | 'collapse' // standard: crumple
  | 'spin' // fast: spin-fall
  | 'fall' // tank: heavy forward fall
  | 'convulse' // exploding: brief convulsion (explosion VFX is particle-driven)
  | 'melt' // corrupted: melt with green tint
  | 'kneel' // brute phase 1
  | 'crack' // brute phase 2: shudder + brightening crack glow
  | 'slam' // brute phase 3: collapse + ground shockwave
  | 'dissolve' // necromancer: bottom-up dissolve
  | 'flash' // hivemind phase 1: core flash build-up
  | 'implode' // hivemind phase 2: massive collapse
  | 'done';

export interface DeathAnimResult {
  /** Overall animation progress 0..1 (clamped). */
  progress: number;
  scaleX: number;
  scaleY: number;
  /** Additive rotation offset in radians. */
  rotation: number;
  /** Alpha multiplier 0..1. */
  alpha: number;
  /** Deterministic shudder offsets in px (brute crack phase). */
  jitterX: number;
  jitterY: number;
  phase: DeathAnimPhase;
  /** True once elapsed >= duration — renderer removes the sprite. */
  done: boolean;
  /** 0 = no ring; else 0..1 expanding ground shockwave progress. */
  ringProgress: number;
  /** 0..1 boss glow overlay intensity (brute crack, hivemind flash). */
  glowIntensity: number;
  /** 0..1 bottom-up dissolve progress (necromancer). */
  dissolveProgress: number;
  /** Scale anchored at body top (head stays, lower body vanishes first). */
  anchorTop: boolean;
  /** Tint color override (corrupted green melt), or null for none. */
  tint: number | null;
}

/** Per-type death animation durations in ms. */
export const DEATH_ANIM_DURATION: Record<string, number> = {
  standard: 350,
  fast: 250,
  tank: 500,
  exploding: 120,
  corrupted: 450,
  brute: 1100,
  necromancer: 900,
  hivemind: 1200,
};

/** Fallback duration for unknown zombie types (matches standard). */
const DEFAULT_DURATION = 350;

/** Brute boss phase lengths (ms): kneel → crack → slam fills the rest. */
export const BRUTE_KNEEL_MS = 350;
export const BRUTE_CRACK_MS = 350;

/** Hivemind boss core-flash length (ms); implosion fills the rest. */
export const HIVEMIND_FLASH_MS = 400;

/** Total death animation duration for a zombie type in ms. */
export function getDeathAnimDuration(zombieType: string): number {
  return DEATH_ANIM_DURATION[zombieType] ?? DEFAULT_DURATION;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

function easeInCubic(t: number): number {
  return t * t * t;
}

/** Linear RGB interpolation between two 0xRRGGBB colors. */
function lerpColor(from: number, to: number, t: number): number {
  const fr = (from >> 16) & 0xff;
  const fg = (from >> 8) & 0xff;
  const fb = from & 0xff;
  const tr = (to >> 16) & 0xff;
  const tg = (to >> 8) & 0xff;
  const tb = to & 0xff;
  const r = Math.round(fr + (tr - fr) * t);
  const g = Math.round(fg + (tg - fg) * t);
  const b = Math.round(fb + (tb - fb) * t);
  return (r << 16) | (g << 8) | b;
}

/** Neutral result — identity transform, full alpha, no overlays. */
function baseResult(progress: number, done: boolean, phase: DeathAnimPhase): DeathAnimResult {
  return {
    progress,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    alpha: 1,
    jitterX: 0,
    jitterY: 0,
    phase,
    done,
    ringProgress: 0,
    glowIntensity: 0,
    dissolveProgress: 0,
    anchorTop: false,
    tint: null,
  };
}

/**
 * Compute the death animation state for a zombie type at a given
 * elapsed time. Pure function — same inputs always yield the same output.
 */
export function computeDeathAnim(
  zombieType: string,
  elapsedMs: number,
  reducedMotion: boolean,
): DeathAnimResult {
  const duration = getDeathAnimDuration(zombieType);
  const elapsed = Math.max(0, elapsedMs);
  const t = clamp01(elapsed / duration);
  const done = elapsed >= duration;

  // Reduced motion: no spin/jitter/collapse choreography — simple fade.
  if (reducedMotion) {
    const result = baseResult(t, done, 'fade');
    result.alpha = 1 - t;
    if (done) result.phase = 'done';
    return result;
  }

  const result = baseResult(t, done, 'collapse');

  switch (zombieType) {
    case 'fast': {
      // Rapid spin-fall: full revolution while shrinking away.
      const e = easeOutQuad(t);
      result.phase = 'spin';
      result.rotation = Math.PI * 2 * e;
      result.scaleX = 1 - 0.9 * t;
      result.scaleY = 1 - 0.9 * t;
      result.alpha = 1 - t;
      break;
    }
    case 'tank': {
      // Heavy forward fall — ease-in for weight, slams down late.
      const e = easeInCubic(t);
      result.phase = 'fall';
      result.scaleY = 1 - 0.65 * e;
      result.scaleX = 1 + 0.2 * e;
      result.rotation = 0.25 * e;
      result.alpha = 1 - t * t;
      break;
    }
    case 'exploding': {
      // Brief convulsion — explosion VFX handled by the particle system.
      result.phase = 'convulse';
      result.scaleX = 1 - 0.4 * t;
      result.scaleY = 1 - 0.4 * t;
      result.rotation = 0.1 * t;
      result.alpha = 1 - t;
      break;
    }
    case 'corrupted': {
      // Melt down — accelerating slump, spreading base, greening tint.
      const e = t * t;
      result.phase = 'melt';
      result.scaleY = 1 - 0.85 * e;
      result.scaleX = 1 + 0.35 * e;
      result.alpha = 1 - t;
      result.tint = lerpColor(0xffffff, 0x55ff66, t * 0.85);
      break;
    }
    case 'brute': {
      if (elapsed < BRUTE_KNEEL_MS) {
        // Phase 1: kneel — drops to 70% height.
        const k = easeOutQuad(elapsed / BRUTE_KNEEL_MS);
        result.phase = 'kneel';
        result.scaleY = 1 - 0.3 * k;
        result.scaleX = 1 + 0.05 * k;
      } else if (elapsed < BRUTE_KNEEL_MS + BRUTE_CRACK_MS) {
        // Phase 2: crack — shudder + brightening fissure glow.
        const c = (elapsed - BRUTE_KNEEL_MS) / BRUTE_CRACK_MS;
        result.phase = 'crack';
        result.scaleY = 0.7;
        result.scaleX = 1.05;
        result.jitterX = Math.sin(elapsed * 0.12) * 2;
        result.jitterY = Math.cos(elapsed * 0.15) * 2;
        result.glowIntensity = c;
      } else {
        // Phase 3: slam — collapse + expanding ground shockwave.
        const slamMs = duration - BRUTE_KNEEL_MS - BRUTE_CRACK_MS;
        const s = clamp01((elapsed - BRUTE_KNEEL_MS - BRUTE_CRACK_MS) / slamMs);
        const e = easeOutQuad(s);
        result.phase = 'slam';
        result.scaleY = 0.7 - 0.6 * e;
        result.scaleX = 1.05 + 0.35 * e;
        result.alpha = 1 - s;
        result.ringProgress = s;
        result.glowIntensity = 1 - s;
      }
      break;
    }
    case 'necromancer': {
      // Bottom-up dissolve — lower body vanishes first, head lingers.
      result.phase = 'dissolve';
      result.scaleY = 1 - 0.95 * t;
      result.scaleX = 1 - 0.35 * t;
      result.alpha = 1 - t * t;
      result.dissolveProgress = t;
      result.anchorTop = true;
      break;
    }
    case 'hivemind': {
      if (elapsed < HIVEMIND_FLASH_MS) {
        // Phase 1: core flash build-up — pulsing purple glow.
        const f = elapsed / HIVEMIND_FLASH_MS;
        result.phase = 'flash';
        result.glowIntensity = f * (0.6 + 0.4 * Math.sin(elapsed * 0.03));
        const wobble = 1 + 0.06 * Math.sin(elapsed * 0.02);
        result.scaleX = wobble;
        result.scaleY = wobble;
      } else {
        // Phase 2: implosion — massive collapse + shockwave.
        const implodeMs = duration - HIVEMIND_FLASH_MS;
        const s = clamp01((elapsed - HIVEMIND_FLASH_MS) / implodeMs);
        const e = easeInCubic(s);
        result.phase = 'implode';
        result.scaleX = 1 - e;
        result.scaleY = 1 - e;
        result.rotation = 0.4 * e;
        result.alpha = 1 - s;
        result.ringProgress = s;
        result.glowIntensity = 1 - s;
      }
      break;
    }
    default: {
      // Standard (and unknown types): crumple with slight twist.
      const e = easeOutQuad(t);
      result.phase = 'collapse';
      result.scaleY = 1 - 0.75 * e;
      result.scaleX = 1 + 0.08 * e;
      result.rotation = 0.35 * e;
      result.alpha = 1 - t;
      break;
    }
  }

  if (done) result.phase = 'done';
  return result;
}

/**
 * Unit tests for the pure death-animation math (STORY-47.1, #590).
 *
 * Covers phase boundaries, end states, reduced-motion fallback and
 * per-type choreography for all 8 zombie types.
 */
import { describe, expect, it } from 'vitest';

import {
  BRUTE_CRACK_MS,
  BRUTE_KNEEL_MS,
  DEATH_ANIM_DURATION,
  HIVEMIND_FLASH_MS,
  computeDeathAnim,
  getDeathAnimDuration,
} from './death-animations';

const ALL_TYPES = [
  'standard',
  'fast',
  'tank',
  'exploding',
  'corrupted',
  'brute',
  'necromancer',
  'hivemind',
] as const;

describe('death animation durations', () => {
  it('defines a positive duration for all 8 zombie types', () => {
    for (const type of ALL_TYPES) {
      expect(DEATH_ANIM_DURATION[type], type).toBeGreaterThan(0);
    }
  });

  it('bosses have the longest animations', () => {
    const bossMin = Math.min(
      getDeathAnimDuration('brute'),
      getDeathAnimDuration('necromancer'),
      getDeathAnimDuration('hivemind'),
    );
    for (const type of ['standard', 'fast', 'tank', 'exploding', 'corrupted']) {
      expect(getDeathAnimDuration(type), type).toBeLessThan(bossMin);
    }
  });

  it('falls back to the standard duration for unknown types', () => {
    expect(getDeathAnimDuration('mutant-xyz')).toBe(getDeathAnimDuration('standard'));
  });

  it('brute phases fit within the total duration', () => {
    expect(BRUTE_KNEEL_MS + BRUTE_CRACK_MS).toBeLessThan(getDeathAnimDuration('brute'));
  });

  it('hivemind flash fits within the total duration', () => {
    expect(HIVEMIND_FLASH_MS).toBeLessThan(getDeathAnimDuration('hivemind'));
  });
});

describe('animation start and end states', () => {
  it('starts at identity transform with full alpha for all types', () => {
    for (const type of ALL_TYPES) {
      const anim = computeDeathAnim(type, 0, false);
      expect(anim.done, type).toBe(false);
      expect(anim.progress, type).toBe(0);
      expect(anim.scaleX, type).toBeCloseTo(1, 5);
      expect(anim.scaleY, type).toBeCloseTo(1, 5);
      expect(anim.rotation, type).toBeCloseTo(0, 5);
      expect(anim.alpha, type).toBeCloseTo(1, 5);
      expect(anim.jitterX, type).toBe(0);
      expect(anim.jitterY, type).toBe(0);
    }
  });

  it('reports done with zero alpha at the full duration for all types', () => {
    for (const type of ALL_TYPES) {
      const anim = computeDeathAnim(type, getDeathAnimDuration(type), false);
      expect(anim.done, type).toBe(true);
      expect(anim.phase, type).toBe('done');
      expect(anim.progress, type).toBe(1);
      expect(anim.alpha, type).toBeCloseTo(0, 5);
    }
  });

  it('stays done past the duration', () => {
    const anim = computeDeathAnim('standard', 10_000, false);
    expect(anim.done).toBe(true);
    expect(anim.progress).toBe(1);
  });

  it('clamps negative elapsed time to the start state', () => {
    const anim = computeDeathAnim('standard', -500, false);
    expect(anim.done).toBe(false);
    expect(anim.progress).toBe(0);
    expect(anim.alpha).toBeCloseTo(1, 5);
  });
});

describe('standard: crumple collapse', () => {
  it('collapses scale-Y toward 0.25 with a slight twist', () => {
    const end = computeDeathAnim('standard', getDeathAnimDuration('standard'), false);
    expect(end.scaleY).toBeCloseTo(0.25, 3);
    expect(end.scaleX).toBeCloseTo(1.08, 3);
    expect(end.rotation).toBeCloseTo(0.35, 3);
  });

  it('is in the collapse phase mid-animation', () => {
    const anim = computeDeathAnim('standard', 175, false);
    expect(anim.phase).toBe('collapse');
    expect(anim.scaleY).toBeLessThan(1);
    expect(anim.scaleY).toBeGreaterThan(0.25);
  });

  it('alpha decreases monotonically', () => {
    let prev = 1.01;
    for (let ms = 0; ms <= 350; ms += 50) {
      const anim = computeDeathAnim('standard', ms, false);
      expect(anim.alpha).toBeLessThan(prev);
      prev = anim.alpha;
    }
  });

  it('unknown types use the standard choreography', () => {
    const anim = computeDeathAnim('mutant-xyz', 350, false);
    expect(anim.scaleY).toBeCloseTo(0.25, 3);
    expect(anim.done).toBe(true);
  });
});

describe('fast: spin-fall', () => {
  it('completes a full revolution by the end', () => {
    const end = computeDeathAnim('fast', getDeathAnimDuration('fast'), false);
    expect(end.rotation).toBeCloseTo(Math.PI * 2, 3);
    expect(end.scaleX).toBeCloseTo(0.1, 3);
    expect(end.scaleY).toBeCloseTo(0.1, 3);
  });

  it('uses the spin phase', () => {
    expect(computeDeathAnim('fast', 100, false).phase).toBe('spin');
  });

  it('rotation grows fastest early (ease-out)', () => {
    const early = computeDeathAnim('fast', 125, false).rotation;
    expect(early).toBeGreaterThan(Math.PI); // > half revolution at half time
  });
});

describe('tank: heavy ease-in fall', () => {
  it('barely moves at half time (weight), slams late', () => {
    const half = computeDeathAnim('tank', 250, false);
    // easeInCubic(0.5) = 0.125 → scaleY = 1 - 0.65*0.125
    expect(half.scaleY).toBeGreaterThan(0.9);
    const end = computeDeathAnim('tank', 500, false);
    expect(end.scaleY).toBeCloseTo(0.35, 3);
  });

  it('uses the fall phase and widens as it topples', () => {
    const anim = computeDeathAnim('tank', 400, false);
    expect(anim.phase).toBe('fall');
    expect(anim.scaleX).toBeGreaterThan(1);
  });
});

describe('exploding: preserved convulsion (explosion VFX is particle-driven)', () => {
  it('keeps the original 120ms duration and 0.6 end scale', () => {
    expect(getDeathAnimDuration('exploding')).toBe(120);
    const end = computeDeathAnim('exploding', 120, false);
    expect(end.scaleX).toBeCloseTo(0.6, 3);
    expect(end.scaleY).toBeCloseTo(0.6, 3);
    expect(end.rotation).toBeCloseTo(0.1, 3);
  });

  it('never emits a shockwave ring or glow (explosion handled elsewhere)', () => {
    for (let ms = 0; ms <= 120; ms += 20) {
      const anim = computeDeathAnim('exploding', ms, false);
      expect(anim.ringProgress).toBe(0);
      expect(anim.glowIntensity).toBe(0);
    }
  });
});

describe('corrupted: melt with green tint', () => {
  it('melts down while spreading its base', () => {
    const end = computeDeathAnim('corrupted', 450, false);
    expect(end.scaleY).toBeCloseTo(0.15, 3);
    expect(end.scaleX).toBeCloseTo(1.35, 3);
    expect(end.phase).toBe('done');
  });

  it('tint becomes green-dominant as the melt progresses', () => {
    const anim = computeDeathAnim('corrupted', 450, false);
    expect(anim.tint).not.toBeNull();
    const tint = anim.tint ?? 0;
    const r = (tint >> 16) & 0xff;
    const g = (tint >> 8) & 0xff;
    expect(g).toBeGreaterThan(r);
  });

  it('tint is neutral white at the start', () => {
    expect(computeDeathAnim('corrupted', 0, false).tint).toBe(0xffffff);
  });

  it('no other type sets a tint', () => {
    for (const type of ALL_TYPES) {
      if (type === 'corrupted') continue;
      expect(computeDeathAnim(type, 100, false).tint, type).toBeNull();
    }
  });
});

describe('brute: 3-phase kneel → crack → slam', () => {
  it('kneels first: scale-Y drops to 0.7, no glow, no ring', () => {
    const anim = computeDeathAnim('brute', 100, false);
    expect(anim.phase).toBe('kneel');
    expect(anim.glowIntensity).toBe(0);
    expect(anim.ringProgress).toBe(0);
    expect(anim.jitterX).toBe(0);
    const kneelEnd = computeDeathAnim('brute', BRUTE_KNEEL_MS - 1, false);
    expect(kneelEnd.scaleY).toBeCloseTo(0.7, 2);
  });

  it('cracks second: holds the kneel, shudders, glow ramps up', () => {
    const anim = computeDeathAnim('brute', BRUTE_KNEEL_MS + 175, false);
    expect(anim.phase).toBe('crack');
    expect(anim.scaleY).toBeCloseTo(0.7, 5);
    expect(Math.abs(anim.jitterX)).toBeLessThanOrEqual(2);
    expect(Math.abs(anim.jitterY)).toBeLessThanOrEqual(2);
    expect(anim.glowIntensity).toBeCloseTo(0.5, 2);

    const lateCrack = computeDeathAnim('brute', BRUTE_KNEEL_MS + BRUTE_CRACK_MS - 10, false);
    expect(lateCrack.glowIntensity).toBeGreaterThan(0.9);
  });

  it('slams last: collapses with an expanding shockwave ring', () => {
    const slamStart = BRUTE_KNEEL_MS + BRUTE_CRACK_MS;
    const slamMs = getDeathAnimDuration('brute') - slamStart;
    const anim = computeDeathAnim('brute', slamStart + slamMs / 2, false);
    expect(anim.phase).toBe('slam');
    expect(anim.ringProgress).toBeCloseTo(0.5, 2);
    expect(anim.alpha).toBeCloseTo(0.5, 2);
    expect(anim.scaleY).toBeLessThan(0.7);
    expect(anim.scaleY).toBeGreaterThanOrEqual(0.1);
  });

  it('finishes at 1100ms with the ring fully expanded', () => {
    const end = computeDeathAnim('brute', 1100, false);
    expect(end.done).toBe(true);
    expect(end.ringProgress).toBe(1);
    expect(end.alpha).toBeCloseTo(0, 5);
  });
});

describe('necromancer: bottom-up dissolve', () => {
  it('reports dissolve progress and anchors the scale at the body top', () => {
    const anim = computeDeathAnim('necromancer', 450, false);
    expect(anim.phase).toBe('dissolve');
    expect(anim.dissolveProgress).toBeCloseTo(0.5, 5);
    expect(anim.anchorTop).toBe(true);
    expect(anim.scaleY).toBeCloseTo(1 - 0.95 * 0.5, 5);
  });

  it('shrinks to a sliver over 900ms', () => {
    const end = computeDeathAnim('necromancer', 900, false);
    expect(end.scaleY).toBeCloseTo(0.05, 3);
    expect(end.alpha).toBeCloseTo(0, 5);
    expect(end.done).toBe(true);
  });

  it('no other type anchors at the top', () => {
    for (const type of ALL_TYPES) {
      if (type === 'necromancer') continue;
      expect(computeDeathAnim(type, 100, false).anchorTop, type).toBe(false);
    }
  });
});

describe('hivemind: core flash → implosion', () => {
  it('flashes first: glow pulses, no ring, near-full scale', () => {
    const anim = computeDeathAnim('hivemind', 200, false);
    expect(anim.phase).toBe('flash');
    expect(anim.glowIntensity).toBeGreaterThan(0);
    expect(anim.ringProgress).toBe(0);
    expect(anim.scaleX).toBeGreaterThan(0.9);
    expect(anim.scaleX).toBeLessThan(1.1);
    expect(anim.alpha).toBe(1);
  });

  it('implodes second: massive collapse with shockwave', () => {
    const anim = computeDeathAnim('hivemind', 800, false);
    expect(anim.phase).toBe('implode');
    expect(anim.ringProgress).toBeCloseTo(0.5, 2);
    expect(anim.alpha).toBeCloseTo(0.5, 2);
    // easeInCubic(0.5) = 0.125 → scale = 0.875
    expect(anim.scaleX).toBeCloseTo(0.875, 3);
    expect(anim.scaleY).toBeCloseTo(0.875, 3);
  });

  it('collapses fully at 1200ms', () => {
    const end = computeDeathAnim('hivemind', 1200, false);
    expect(end.done).toBe(true);
    expect(end.scaleX).toBeCloseTo(0, 5);
    expect(end.scaleY).toBeCloseTo(0, 5);
    expect(end.ringProgress).toBe(1);
  });
});

describe('reduced motion: simple fade for every type', () => {
  it('suppresses all motion and overlays, keeps the alpha fade', () => {
    for (const type of ALL_TYPES) {
      const duration = getDeathAnimDuration(type);
      const anim = computeDeathAnim(type, duration / 2, true);
      expect(anim.phase, type).toBe('fade');
      expect(anim.scaleX, type).toBe(1);
      expect(anim.scaleY, type).toBe(1);
      expect(anim.rotation, type).toBe(0);
      expect(anim.jitterX, type).toBe(0);
      expect(anim.jitterY, type).toBe(0);
      expect(anim.ringProgress, type).toBe(0);
      expect(anim.glowIntensity, type).toBe(0);
      expect(anim.dissolveProgress, type).toBe(0);
      expect(anim.anchorTop, type).toBe(false);
      expect(anim.tint, type).toBeNull();
      expect(anim.alpha, type).toBeCloseTo(0.5, 5);
    }
  });

  it('still completes on time', () => {
    for (const type of ALL_TYPES) {
      const anim = computeDeathAnim(type, getDeathAnimDuration(type), true);
      expect(anim.done, type).toBe(true);
      expect(anim.phase, type).toBe('done');
      expect(anim.alpha, type).toBeCloseTo(0, 5);
    }
  });
});

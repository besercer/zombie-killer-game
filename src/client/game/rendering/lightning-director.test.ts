// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated */
import { weatherConfig } from '@shared/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Mock PixiJS Graphics
vi.mock('pixi.js', () => ({
  Graphics: class {
    clear = vi.fn();
    rect = vi.fn();
    fill = vi.fn();
  },
}));

import { computeFlashTick, LightningDirector, slotLengthTicks } from './lightning-director';

function createDirector() {
  const audio = { play: vi.fn() };
  const lighting = { applyTransient: vi.fn(), restore: vi.fn() };
  const director = new LightningDirector(audio, lighting);
  return { director, audio, lighting };
}

describe('computeFlashTick', () => {
  it('is deterministic: same slot + wave → same tick', () => {
    for (let slot = 0; slot < 10; slot++) {
      expect(computeFlashTick(slot, 7)).toBe(computeFlashTick(slot, 7));
    }
  });

  it('stays within its slot boundaries', () => {
    const slotLen = slotLengthTicks();
    for (let slot = 0; slot < 20; slot++) {
      const tick = computeFlashTick(slot, 12);
      expect(tick).toBeGreaterThanOrEqual(slot * slotLen);
      expect(tick).toBeLessThan((slot + 1) * slotLen);
    }
  });

  it('different waves produce different schedules', () => {
    const a: number[] = [];
    const b: number[] = [];
    for (let slot = 0; slot < 10; slot++) {
      a.push(computeFlashTick(slot, 5));
      b.push(computeFlashTick(slot, 6));
    }
    expect(a).not.toEqual(b);
  });

  it('respects the minimum interval offset within a slot', () => {
    const slotLen = slotLengthTicks();
    const minTicks = Math.min(
      slotLen - 1,
      Math.round(weatherConfig.storm.lightning.minIntervalMs / (1000 / 60)),
    );
    for (let slot = 0; slot < 20; slot++) {
      const offset = computeFlashTick(slot, 9) - slot * slotLen;
      expect(offset).toBeGreaterThanOrEqual(minTicks);
    }
  });
});

describe('LightningDirector', () => {
  afterEach(() => {
    localStorage.removeItem('zk-vfx-disabled');
    vi.restoreAllMocks();
  });

  it('SP mode schedules flashes from the configured interval', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { director, lighting } = createDirector();
    director.setStorm(true, 5);
    // Interval with random=0.5 → 6000 + 0.5 × 8000 = 10000ms
    for (let i = 0; i < 6; i++) {
      director.update(2000, 800, 600);
    }
    expect(lighting.applyTransient).toHaveBeenCalledTimes(1);
    expect(lighting.applyTransient).toHaveBeenCalledWith({
      lightRadiusOverride: 100_000,
      ambientRadiusOverride: 100_000,
    });
  });

  it('plays delayed thunder after a flash', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { director, audio } = createDirector();
    director.setStorm(true, 5);
    director.triggerFlash();
    expect(audio.play).not.toHaveBeenCalled();
    // Delay with random=0.5 → 300 + 0.5 × 500 = 550ms
    director.update(600, 800, 600);
    expect(audio.play).toHaveBeenCalledWith(weatherConfig.storm.thunderSound);
  });

  it('draws the white flash overlay while the flash decays', () => {
    const { director } = createDirector();
    director.setStorm(true, 5);
    director.triggerFlash();
    director.update(16, 800, 600);
    expect(director.graphics.rect).toHaveBeenCalledWith(0, 0, 800, 600);
    expect(director.graphics.fill).toHaveBeenCalled();
  });

  it('restores lighting after the full-sight window ends', () => {
    const { director, lighting } = createDirector();
    director.setStorm(true, 5);
    director.triggerFlash();
    director.update(weatherConfig.storm.lightning.fullSightMs + 50, 800, 600);
    expect(lighting.restore).toHaveBeenCalledTimes(1);
  });

  it('vfx-disabled: no screen flash and no full-sight, but thunder still plays', () => {
    localStorage.setItem('zk-vfx-disabled', 'true');
    const { director, audio, lighting } = createDirector();
    director.setStorm(true, 5);
    director.triggerFlash();
    director.update(1000, 800, 600);
    expect(lighting.applyTransient).not.toHaveBeenCalled();
    expect(director.graphics.rect).not.toHaveBeenCalled();
    expect(audio.play).toHaveBeenCalledWith(weatherConfig.storm.thunderSound);
  });

  it('MP mode triggers deterministically from server ticks', () => {
    const wave = 12;
    const flashTick = computeFlashTick(0, wave);

    const run = () => {
      const { director, lighting } = createDirector();
      director.setStorm(true, wave);
      director.setServerTick(Math.max(0, flashTick - 5)); // baseline
      director.setServerTick(flashTick - 2); // before the flash tick
      const before = lighting.applyTransient.mock.calls.length;
      director.setServerTick(flashTick + 2); // crosses the flash tick
      return { before, after: lighting.applyTransient.mock.calls.length };
    };

    const first = run();
    const second = run();
    expect(first.before).toBe(0);
    expect(first.after).toBe(1);
    // Same tick sequence → same result on a fresh director
    expect(second).toEqual(first);
  });

  it('MP mode does not flash while storm is inactive', () => {
    const { director, lighting } = createDirector();
    director.setStorm(false);
    director.setServerTick(0);
    director.setServerTick(slotLengthTicks() * 3);
    expect(lighting.applyTransient).not.toHaveBeenCalled();
  });

  it('setStorm(false) during full-sight restores lighting', () => {
    const { director, lighting } = createDirector();
    director.setStorm(true, 5);
    director.triggerFlash();
    director.setStorm(false);
    expect(lighting.restore).toHaveBeenCalledTimes(1);
  });
});

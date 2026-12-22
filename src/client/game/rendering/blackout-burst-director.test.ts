// @vitest-environment jsdom
import { weatherConfig } from '@shared/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BlackoutBurstDirector } from './blackout-burst-director';

function createDirector() {
  const lighting = { applyTransient: vi.fn(), restore: vi.fn() };
  const director = new BlackoutBurstDirector(lighting);
  return { director, lighting };
}

/** White-box helper — bypasses the chance roll/scheduling to test phase transitions directly. */
function forceActive(director: BlackoutBurstDirector): void {
  (director as unknown as { active: boolean }).active = true;
}

function getPhase(director: BlackoutBurstDirector): string {
  return (director as unknown as { phase: string }).phase;
}

const BURST_RADIUS = Math.round(weatherConfig.blackout.lightRadiusOverride * 0.5);
const BURST_DURATION_MS = weatherConfig.blackout.burstDurationSec * 1000;

describe('BlackoutBurstDirector', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not schedule a burst below burstMinWave, even when the chance roll would win', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { director, lighting } = createDirector();

    director.setActive(true, weatherConfig.blackout.burstMinWave - 1);
    director.update(10 * 60 * 1000); // generous upper bound — no scheduling window is this long

    expect(lighting.applyTransient).not.toHaveBeenCalled();
    expect(lighting.restore).not.toHaveBeenCalled();
  });

  it('schedules and fires a burst at/above burstMinWave when the chance roll wins', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { director, lighting } = createDirector();

    director.setActive(true, weatherConfig.blackout.burstMinWave);
    director.update(60_000); // consume the scheduled delay (bounded window, well under 60s)
    director.update(2000); // finish the 1s pre-flicker warning, land in sustained burst

    expect(lighting.applyTransient).toHaveBeenCalledWith({ lightRadiusOverride: BURST_RADIUS });
  });

  it('does not roll a burst when the chance roll loses', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { director, lighting } = createDirector();

    director.setActive(true, weatherConfig.blackout.burstMinWave);
    director.update(10 * 60 * 1000);

    expect(lighting.applyTransient).not.toHaveBeenCalled();
  });

  it('pre-flicker precedes the sustained darkness (burst phase)', () => {
    const { director } = createDirector();
    forceActive(director);

    director.triggerBurst();
    expect(getPhase(director)).toBe('preFlicker');

    director.update(999); // 1ms short of the 1s warning
    expect(getPhase(director)).toBe('preFlicker');

    director.update(1); // warning window elapses
    expect(getPhase(director)).toBe('burst');
  });

  it('applies the darker burst radius once the burst phase starts', () => {
    const { director, lighting } = createDirector();
    forceActive(director);

    director.triggerBurst();
    director.update(1000);

    expect(lighting.applyTransient).toHaveBeenCalledWith({ lightRadiusOverride: BURST_RADIUS });
  });

  it('honours the configured burst duration before restoring', () => {
    const { director, lighting } = createDirector();
    forceActive(director);

    director.triggerBurst();
    director.update(1000); // finish pre-flicker, enter burst phase
    lighting.restore.mockClear();

    director.update(BURST_DURATION_MS - 1);
    expect(lighting.restore).not.toHaveBeenCalled();

    director.update(1);
    expect(lighting.restore).toHaveBeenCalledTimes(1);
    expect(getPhase(director)).toBe('idle');
  });

  it('restores lighting immediately when deactivated mid-burst', () => {
    const { director, lighting } = createDirector();
    forceActive(director);

    director.triggerBurst();
    director.update(1000); // enter burst phase
    lighting.restore.mockClear();

    director.setActive(false);

    expect(lighting.restore).toHaveBeenCalledTimes(1);
  });

  it('under prefers-reduced-motion, skips the flicker warning and starts the darkness immediately', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;

    const { director, lighting } = createDirector();
    forceActive(director);

    director.triggerBurst();

    expect(getPhase(director)).toBe('burst');
    expect(lighting.applyTransient).toHaveBeenCalledWith({ lightRadiusOverride: BURST_RADIUS });

    vi.unstubAllGlobals();
  });

  it('does nothing while inactive', () => {
    const { director, lighting } = createDirector();
    director.triggerBurst(); // active is still false — update() must no-op
    director.update(999999);

    expect(lighting.applyTransient).not.toHaveBeenCalled();
    expect(lighting.restore).not.toHaveBeenCalled();
  });
});

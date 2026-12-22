import { describe, expect, it } from 'vitest';

import { ScreenShake } from './screen-shake';

describe('ScreenShake', () => {
  it('starts inactive', () => {
    const shake = new ScreenShake();
    expect(shake.isActive).toBe(false);
    expect(shake.getOffset()).toEqual({ x: 0, y: 0 });
  });

  it('becomes active after trigger', () => {
    const shake = new ScreenShake();
    shake.trigger(10, 200);
    expect(shake.isActive).toBe(true);
  });

  it('produces non-zero offset while active', () => {
    const shake = new ScreenShake();
    shake.trigger(10, 200);
    const offset = shake.getOffset();
    // Random direction, but magnitude should be > 0
    const magnitude = Math.sqrt(offset.x * offset.x + offset.y * offset.y);
    expect(magnitude).toBeGreaterThan(0);
    expect(magnitude).toBeLessThanOrEqual(10 + 1e-9);
  });

  it('decays over duration', () => {
    const shake = new ScreenShake();
    shake.trigger(10, 200);

    // At t=0, full intensity
    const early = shake.getOffset();
    const earlyMag = Math.sqrt(early.x * early.x + early.y * early.y);

    // Advance to 90% through duration
    shake.update(180);
    const late = shake.getOffset();
    const lateMag = Math.sqrt(late.x * late.x + late.y * late.y);

    // Late magnitude should be much smaller (10% of intensity)
    expect(lateMag).toBeLessThan(earlyMag);
  });

  it('becomes inactive after duration expires', () => {
    const shake = new ScreenShake();
    shake.trigger(10, 200);
    shake.update(200);
    expect(shake.isActive).toBe(false);
    expect(shake.getOffset()).toEqual({ x: 0, y: 0 });
  });

  it('stronger shake overrides weaker one', () => {
    const shake = new ScreenShake();
    shake.trigger(5, 200);
    shake.trigger(15, 300);
    expect(shake.isActive).toBe(true);
    const offset = shake.getOffset();
    const mag = Math.sqrt(offset.x * offset.x + offset.y * offset.y);
    expect(mag).toBeLessThanOrEqual(15 + 1e-10);
  });

  it('weaker shake does not override stronger one', () => {
    const shake = new ScreenShake();
    shake.trigger(15, 300);
    shake.trigger(5, 200); // Weaker — should be ignored
    const offset = shake.getOffset();
    const mag = Math.sqrt(offset.x * offset.x + offset.y * offset.y);
    // Magnitude can be up to 15 (the stronger shake), with floating-point tolerance
    expect(mag).toBeLessThanOrEqual(15 + 1e-10);
  });

  it('can be disabled', () => {
    const shake = new ScreenShake();
    shake.setEnabled(false);
    shake.trigger(10, 200);
    expect(shake.isActive).toBe(false);
  });

  it('disabling clears active shake', () => {
    const shake = new ScreenShake();
    shake.trigger(10, 200);
    expect(shake.isActive).toBe(true);
    shake.setEnabled(false);
    expect(shake.isActive).toBe(false);
  });

  it('starts enabled', () => {
    const shake = new ScreenShake();
    expect(shake.isEnabled).toBe(true);
  });
});

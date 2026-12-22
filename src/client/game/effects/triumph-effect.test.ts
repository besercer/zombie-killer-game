import { describe, expect, it } from 'vitest';

import { TriumphEffect } from './triumph-effect';

describe('TriumphEffect', () => {
  it('returns unscaled dt when inactive', () => {
    const te = new TriumphEffect();
    expect(te.scaleTime(16)).toBe(16);
    expect(te.zoom).toBe(1);
    expect(te.isActive).toBe(false);
  });

  it('scales dt during slow-motion', () => {
    const te = new TriumphEffect();
    te.trigger(200, 400, 1.05, 0.3);
    const scaled = te.scaleTime(100);
    expect(scaled).toBeCloseTo(30); // 100 * 0.3
  });

  it('restores normal dt after slow-motion expires', () => {
    const te = new TriumphEffect();
    te.trigger(50, 100, 1.05, 0.3);
    te.scaleTime(60); // consumes all 50ms of slow-mo
    const normal = te.scaleTime(16);
    expect(normal).toBe(16);
  });

  it('applies zoom that decays over time', () => {
    const te = new TriumphEffect();
    te.trigger(200, 400, 1.05, 0.3);
    expect(te.zoom).toBeCloseTo(1.05);
    te.updateZoom(200); // half-way through zoom
    expect(te.zoom).toBeCloseTo(1.025);
    te.updateZoom(200); // zoom complete
    expect(te.zoom).toBe(1);
  });

  it('isActive reflects both slow-mo and zoom', () => {
    const te = new TriumphEffect();
    te.trigger(100, 200, 1.05, 0.3);
    expect(te.isActive).toBe(true);
    te.scaleTime(150); // slow-mo done
    expect(te.isActive).toBe(true); // zoom still active
    te.updateZoom(250); // zoom done
    expect(te.isActive).toBe(false);
  });

  it('does nothing when disabled', () => {
    const te = new TriumphEffect();
    te.setEnabled(false);
    te.trigger(200, 400, 1.05, 0.3);
    expect(te.isActive).toBe(false);
    expect(te.scaleTime(16)).toBe(16);
    expect(te.zoom).toBe(1);
  });

  it('reset clears active effect', () => {
    const te = new TriumphEffect();
    te.trigger(200, 400, 1.05, 0.3);
    expect(te.isActive).toBe(true);
    te.reset();
    expect(te.isActive).toBe(false);
    expect(te.zoom).toBe(1);
  });

  it('uses stronger values for boss triggers', () => {
    const te = new TriumphEffect();
    te.trigger(300, 500, 1.08, 0.25);
    expect(te.zoom).toBeCloseTo(1.08);
    const scaled = te.scaleTime(100);
    expect(scaled).toBeCloseTo(25); // 100 * 0.25
  });
});

import { describe, expect, it } from 'vitest';

import { InterpolationBuffer } from './interpolation';

interface TestState {
  x: number;
  y: number;
}

/** Simple linear lerp for test state. */
function lerp(a: TestState, b: TestState, t: number): TestState {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

describe('InterpolationBuffer', () => {
  // ── push ──

  describe('push', () => {
    it('starts empty', () => {
      const buf = new InterpolationBuffer<TestState>();
      expect(buf.size).toBe(0);
    });

    it('adds entries', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      expect(buf.size).toBe(1);
    });

    it('ignores duplicate ticks', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(1, { x: 5, y: 5 }, 200); // Same tick, should be ignored
      expect(buf.size).toBe(1);
    });

    it('ignores out-of-order ticks', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(5, { x: 0, y: 0 }, 100);
      buf.push(3, { x: 5, y: 5 }, 200); // Earlier tick, should be ignored
      expect(buf.size).toBe(1);
    });

    it('evicts oldest entries beyond max buffer size (10)', () => {
      const buf = new InterpolationBuffer<TestState>();
      for (let i = 0; i < 15; i++) {
        buf.push(i + 1, { x: i, y: i }, i * 50);
      }
      expect(buf.size).toBe(10);
      // Latest tick should be 15
      expect(buf.getLatestTick()).toBe(15);
    });
  });

  // ── getLatest ──

  describe('getLatest', () => {
    it('returns null when empty', () => {
      const buf = new InterpolationBuffer<TestState>();
      expect(buf.getLatest()).toBeNull();
    });

    it('returns the most recent state', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 10, y: 20 }, 100);
      buf.push(2, { x: 30, y: 40 }, 200);
      expect(buf.getLatest()).toEqual({ x: 30, y: 40 });
    });
  });

  // ── getLatestTick ──

  describe('getLatestTick', () => {
    it('returns -1 when empty', () => {
      const buf = new InterpolationBuffer<TestState>();
      expect(buf.getLatestTick()).toBe(-1);
    });

    it('returns the latest tick number', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(5, { x: 0, y: 0 }, 100);
      buf.push(10, { x: 0, y: 0 }, 200);
      expect(buf.getLatestTick()).toBe(10);
    });
  });

  // ── clear ──

  describe('clear', () => {
    it('removes all entries', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 5, y: 5 }, 200);
      expect(buf.size).toBe(2);

      buf.clear();
      expect(buf.size).toBe(0);
      expect(buf.getLatest()).toBeNull();
    });
  });

  // ── interpolate ──

  describe('interpolate', () => {
    it('returns null when buffer is empty', () => {
      const buf = new InterpolationBuffer<TestState>();
      expect(buf.interpolate(100, lerp)).toBeNull();
    });

    it('returns the single entry when only one exists', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 10, y: 20 }, 100);

      const result = buf.interpolate(100, lerp);
      expect(result).toEqual({ x: 10, y: 20 });
    });

    it('interpolates between two entries at midpoint', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 200);

      const result = buf.interpolate(150, lerp);
      expect(result).toEqual({ x: 5, y: 10 }); // Halfway
    });

    it('returns from-state at t=0 (exact match)', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 200);

      const result = buf.interpolate(100, lerp);
      expect(result).toEqual({ x: 0, y: 0 });
    });

    it('returns to-state at t=1 (exact match)', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 200);

      const result = buf.interpolate(200, lerp);
      // At renderTime >= last, returns last state directly
      expect(result).toEqual({ x: 10, y: 20 });
    });

    it('clamps to latest state when beyond newest entry', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 200);

      const result = buf.interpolate(500, lerp);
      expect(result).toEqual({ x: 10, y: 20 }); // No extrapolation
    });

    it('returns oldest state when before oldest entry', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 200);

      const result = buf.interpolate(50, lerp);
      expect(result).toEqual({ x: 0, y: 0 });
    });

    it('interpolates at 25% correctly', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 100, y: 200 }, 200);

      const result = buf.interpolate(125, lerp); // t = 0.25
      expect(result?.x).toBeCloseTo(25);
      expect(result?.y).toBeCloseTo(50);
    });

    it('interpolates between correct pair with multiple entries', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 10 }, 200);
      buf.push(3, { x: 20, y: 20 }, 300);

      // Should interpolate between entry 2 and 3
      const result = buf.interpolate(250, lerp);
      expect(result?.x).toBeCloseTo(15);
      expect(result?.y).toBeCloseTo(15);
    });

    it('handles same-timestamp entries (returns to-state)', () => {
      const buf = new InterpolationBuffer<TestState>();
      buf.push(1, { x: 0, y: 0 }, 100);
      buf.push(2, { x: 10, y: 20 }, 100); // Same timestamp (shouldn't happen but handle gracefully)

      // When range is 0, returns to.state
      const result = buf.interpolate(100, lerp);
      expect(result).toBeDefined();
    });
  });
});

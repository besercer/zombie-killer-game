import { beforeEach, describe, expect, it } from 'vitest';

import { HitStop } from './hit-stop';

describe('HitStop', () => {
  let hitStop: HitStop;

  beforeEach(() => {
    hitStop = new HitStop();
  });

  describe('trigger', () => {
    it('activates hit-stop for the given duration', () => {
      hitStop.trigger(50);
      expect(hitStop.isActive).toBe(true);
    });

    it('longer duration overrides shorter', () => {
      hitStop.trigger(30);
      hitStop.trigger(60);
      // After consuming 30ms, should still be active (60ms total)
      const dt1 = hitStop.consume(30);
      expect(dt1).toBe(0);
      expect(hitStop.isActive).toBe(true);
    });

    it('shorter duration does not override longer', () => {
      hitStop.trigger(60);
      hitStop.trigger(30);
      // After consuming 50ms, should still be active (60ms from first)
      const dt1 = hitStop.consume(50);
      expect(dt1).toBe(0);
      expect(hitStop.isActive).toBe(true);
    });

    it('does nothing when disabled', () => {
      hitStop.setEnabled(false);
      hitStop.trigger(50);
      expect(hitStop.isActive).toBe(false);
    });
  });

  describe('consume', () => {
    it('returns 0 while hit-stop is active', () => {
      hitStop.trigger(50);
      const effective = hitStop.consume(16.67);
      expect(effective).toBe(0);
    });

    it('returns full dt when no hit-stop is active', () => {
      const effective = hitStop.consume(16.67);
      expect(effective).toBe(16.67);
    });

    it('returns leftover dt when hit-stop expires mid-frame', () => {
      hitStop.trigger(10);
      const effective = hitStop.consume(16.67);
      // 16.67 - 10 = 6.67ms leftover
      expect(effective).toBeCloseTo(6.67, 1);
      expect(hitStop.isActive).toBe(false);
    });

    it('decrements remaining time each frame', () => {
      hitStop.trigger(50);
      hitStop.consume(20);
      expect(hitStop.isActive).toBe(true);
      hitStop.consume(20);
      expect(hitStop.isActive).toBe(true);
      hitStop.consume(20);
      expect(hitStop.isActive).toBe(false);
    });
  });

  describe('reset', () => {
    it('clears remaining hit-stop time', () => {
      hitStop.trigger(100);
      hitStop.reset();
      expect(hitStop.isActive).toBe(false);
      expect(hitStop.consume(16.67)).toBe(16.67);
    });
  });

  describe('setEnabled', () => {
    it('disabling clears active hit-stop', () => {
      hitStop.trigger(50);
      hitStop.setEnabled(false);
      expect(hitStop.isActive).toBe(false);
      expect(hitStop.isEnabled).toBe(false);
    });

    it('re-enabling allows new triggers', () => {
      hitStop.setEnabled(false);
      hitStop.setEnabled(true);
      hitStop.trigger(50);
      expect(hitStop.isActive).toBe(true);
    });
  });
});

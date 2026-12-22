import { describe, expect, it } from 'vitest';

import type { MeleeCandidate } from './melee';
import { selectMeleeTargets } from './melee';

/** Facing right (+x), matching the renderer's rotation convention. */
const FACING_RIGHT = 0;

const east: MeleeCandidate = { entity: 1, x: 40, y: 0 };
const eastFar: MeleeCandidate = { entity: 2, x: 60, y: 0 };
const north: MeleeCandidate = { entity: 3, x: 0, y: -40 };
const west: MeleeCandidate = { entity: 4, x: -40, y: 0 };

describe('selectMeleeTargets', () => {
  describe('single target (arc 0, the knife)', () => {
    it('hits only the nearest of several targets in range', () => {
      const hit = selectMeleeTargets(0, 0, FACING_RIGHT, 80, 0, [eastFar, east, north]);

      expect(hit).toHaveLength(1);
      expect(hit[0]?.entity).toBe(east.entity);
    });

    it('ignores direction — a knife connects with whatever is closest', () => {
      const hit = selectMeleeTargets(0, 0, FACING_RIGHT, 80, 0, [west]);

      expect(hit).toHaveLength(1);
      expect(hit[0]?.entity).toBe(west.entity);
    });

    it('hits nothing when everything is out of range', () => {
      expect(selectMeleeTargets(0, 0, FACING_RIGHT, 20, 0, [east, north])).toEqual([]);
    });
  });

  describe('arc cleave (the katana)', () => {
    it('hits every target inside the arc', () => {
      const second: MeleeCandidate = { entity: 5, x: 40, y: 20 };
      const hit = selectMeleeTargets(0, 0, FACING_RIGHT, 80, 90, [east, second]);

      expect(hit.map((h) => h.entity).sort()).toEqual([east.entity, second.entity].sort());
    });

    it('does not reach behind the swing', () => {
      const hit = selectMeleeTargets(0, 0, FACING_RIGHT, 80, 90, [east, west]);

      expect(hit).toHaveLength(1);
      expect(hit[0]?.entity).toBe(east.entity);
    });

    it('excludes targets just outside the arc edge', () => {
      // 90 degrees total = 45 either side. This one sits at 60 degrees.
      const outside: MeleeCandidate = { entity: 6, x: 20, y: 34.6 };
      expect(selectMeleeTargets(0, 0, FACING_RIGHT, 80, 90, [outside])).toEqual([]);
    });

    it('includes targets just inside the arc edge', () => {
      // 30 degrees off centre, comfortably within 45.
      const inside: MeleeCandidate = { entity: 7, x: 34.6, y: 20 };
      expect(selectMeleeTargets(0, 0, FACING_RIGHT, 80, 90, [inside])).toHaveLength(1);
    });

    it('follows the aim direction rather than a fixed axis', () => {
      const facingNorth = -Math.PI / 2;
      const hit = selectMeleeTargets(0, 0, facingNorth, 80, 90, [north, east]);

      expect(hit).toHaveLength(1);
      expect(hit[0]?.entity).toBe(north.entity);
    });

    it('still connects with a target standing exactly on top of you', () => {
      const overlapping: MeleeCandidate = { entity: 8, x: 0, y: 0 };
      expect(selectMeleeTargets(0, 0, FACING_RIGHT, 80, 90, [overlapping])).toHaveLength(1);
    });

    it('respects range', () => {
      expect(selectMeleeTargets(0, 0, FACING_RIGHT, 30, 90, [east])).toEqual([]);
    });
  });
});

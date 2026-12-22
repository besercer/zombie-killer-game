import { TILE_SIZE } from '@shared/constants';
import { describe, expect, it } from 'vitest';

import type { ZombiePath } from '../components/zombie-path';

import { WAYPOINT_REACH_DIST, followWaypoints, tickStuckDetection } from './waypoint-follow';

function makePath(waypoints: { x: number; y: number }[], currentWaypoint = 0): ZombiePath {
  return {
    waypoints,
    currentWaypoint,
    recalcTimer: 0,
    needsPath: false,
    prevX: 0,
    prevY: 0,
    stuckTicks: 0,
  };
}

/** Tile centre in world pixels — waypoints are tile coordinates. */
function centreOf(tileX: number, tileY: number): { x: number; y: number } {
  return { x: tileX * TILE_SIZE + TILE_SIZE / 2, y: tileY * TILE_SIZE + TILE_SIZE / 2 };
}

describe('followWaypoints', () => {
  it('falls back to the given target without a path', () => {
    expect(followWaypoints(undefined, { x: 0, y: 0 }, 500, 600)).toEqual({ x: 500, y: 600 });
  });

  it('falls back when the path has no waypoints', () => {
    expect(followWaypoints(makePath([]), { x: 0, y: 0 }, 500, 600)).toEqual({ x: 500, y: 600 });
  });

  it('falls back when the path is exhausted', () => {
    const path = makePath([{ x: 1, y: 1 }], 1);
    expect(followWaypoints(path, { x: 0, y: 0 }, 500, 600)).toEqual({ x: 500, y: 600 });
  });

  it('aims at the current waypoint, not at the fallback', () => {
    const path = makePath([{ x: 4, y: 3 }]);
    expect(followWaypoints(path, { x: 0, y: 0 }, 500, 600)).toEqual(centreOf(4, 3));
  });

  it('advances and aims at the next waypoint once the current one is reached', () => {
    const path = makePath([
      { x: 4, y: 3 },
      { x: 5, y: 3 },
    ]);
    const atFirst = centreOf(4, 3);

    const target = followWaypoints(path, atFirst, 500, 600);

    expect(path.currentWaypoint).toBe(1);
    expect(target).toEqual(centreOf(5, 3));
  });

  it('advances to the fallback when the last waypoint is reached', () => {
    const path = makePath([{ x: 4, y: 3 }]);

    const target = followWaypoints(path, centreOf(4, 3), 500, 600);

    expect(path.currentWaypoint).toBe(1);
    expect(target).toEqual({ x: 500, y: 600 });
  });

  it('does not advance while still outside the reach distance', () => {
    const path = makePath([{ x: 4, y: 3 }]);
    const centre = centreOf(4, 3);

    followWaypoints(path, { x: centre.x + WAYPOINT_REACH_DIST + 1, y: centre.y }, 0, 0);

    expect(path.currentWaypoint).toBe(0);
  });
});

describe('tickStuckDetection', () => {
  it('does nothing without a path', () => {
    expect(() => { tickStuckDetection(undefined, { x: 1, y: 1 }); }).not.toThrow();
  });

  it('flags a recalculation after three barely-moving ticks', () => {
    const path = makePath([]);
    const transform = { x: 100, y: 100 };
    path.prevX = 100;
    path.prevY = 100;

    tickStuckDetection(path, transform);
    expect(path.needsPath).toBe(false);
    tickStuckDetection(path, transform);
    expect(path.needsPath).toBe(false);
    tickStuckDetection(path, transform);

    expect(path.needsPath).toBe(true);
    // Counter resets so the next stall is measured from scratch.
    expect(path.stuckTicks).toBe(0);
  });

  it('resets the counter as soon as the body moves', () => {
    const path = makePath([]);
    path.prevX = 100;
    path.prevY = 100;

    tickStuckDetection(path, { x: 100, y: 100 });
    tickStuckDetection(path, { x: 140, y: 100 });

    expect(path.stuckTicks).toBe(0);
    expect(path.needsPath).toBe(false);
    // prev tracks the latest position, not the first.
    expect(path.prevX).toBe(140);
  });
});

import { describe, expect, it } from 'vitest';

import {
  GRID_CELL_SIZE,
  MAX_TICKS_PER_FRAME,
  TICK_DURATION,
  TILE_SIZE,
} from './constants';

describe('Game Constants', () => {
  it('has correct tick duration', () => {
    expect(TICK_DURATION).toBeCloseTo(16.667, 2);
  });

  it('has correct max ticks per frame', () => {
    expect(MAX_TICKS_PER_FRAME).toBe(4);
  });

  it('has correct spatial and map sizes', () => {
    expect(GRID_CELL_SIZE).toBe(64);
    expect(TILE_SIZE).toBe(32);
  });
});

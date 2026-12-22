import { TILE_SIZE } from '@shared/constants';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { describe, expect, it } from 'vitest';

import { BotNavigator } from './bot-navigator';

/**
 * The navigator is the instrument that makes wave-duration numbers trustworthy
 * (#602). If it silently regresses to straight lines, the balance reports still
 * *look* fine — they just stop measuring the game. Hence these guards.
 */

const W = 20;
const H = 20;

/** World centre of a tile. */
function world(tx: number, ty: number): { x: number; y: number } {
  return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
}

/** Open grid with a full-height wall at x=wallX, except a gap at y=gapY. */
function gridWithWall(wallX: number, gapY: number): NavGrid {
  const grid = new NavGrid(W, H);
  for (let y = 0; y < H; y++) {
    if (y !== gapY) grid.setWalkable(wallX, y, false);
  }
  return grid;
}

describe('BotNavigator', () => {
  it('walks straight when nothing is in the way', () => {
    const nav = new BotNavigator(new NavGrid(W, H));
    const from = world(5, 10);
    const to = world(15, 10);

    const dir = nav.steer(from.x, from.y, to.x, to.y, 0);

    expect(dir).not.toBeNull();
    expect(dir?.dx).toBeCloseTo(1, 5);
    expect(dir?.dy).toBeCloseTo(0, 5);
  });

  it('routes around a wall instead of pushing into it', () => {
    // Wall at x=10 with the only gap at the top (y=1). The goal sits straight
    // east, so a straight-line bot would grind against the wall forever.
    const nav = new BotNavigator(gridWithWall(10, 1));
    const from = world(5, 10);
    const to = world(15, 10);

    const dir = nav.steer(from.x, from.y, to.x, to.y, 0);

    expect(dir).not.toBeNull();
    // Must head upward toward the gap, not due east into the wall.
    expect(dir?.dy).toBeLessThan(-0.2);
  });

  it('reaches the far side of a wall by following the route', () => {
    const nav = new BotNavigator(gridWithWall(10, 1));
    const goal = world(15, 10);
    let pos = world(5, 10);
    const speed = 6; // world units per step

    // Walk the route and check the bot actually gets there.
    for (let step = 0; step < 4000; step++) {
      const dir = nav.steer(pos.x, pos.y, goal.x, goal.y, 0);
      if (!dir) break;
      pos = { x: pos.x + dir.dx * speed, y: pos.y + dir.dy * speed };
      if (Math.hypot(pos.x - goal.x, pos.y - goal.y) < TILE_SIZE) break;
    }

    expect(Math.hypot(pos.x - goal.x, pos.y - goal.y)).toBeLessThan(TILE_SIZE);
  });

  it('never routes a step through a blocked tile', () => {
    const grid = gridWithWall(10, 1);
    const nav = new BotNavigator(grid);
    const goal = world(15, 10);
    let pos = world(5, 10);

    for (let step = 0; step < 2000; step++) {
      const dir = nav.steer(pos.x, pos.y, goal.x, goal.y, 0);
      if (!dir) break;
      pos = { x: pos.x + dir.dx * 6, y: pos.y + dir.dy * 6 };
      const tx = Math.floor(pos.x / TILE_SIZE);
      const ty = Math.floor(pos.y / TILE_SIZE);
      expect(grid.isWalkable(tx, ty)).toBe(true);
      if (Math.hypot(pos.x - goal.x, pos.y - goal.y) < TILE_SIZE) break;
    }
  });

  it('snaps a goal that lands inside a wall to a reachable tile', () => {
    const grid = gridWithWall(10, 1);
    const nav = new BotNavigator(grid);
    const from = world(5, 10);
    const insideWall = world(10, 10);

    const dir = nav.steer(from.x, from.y, insideWall.x, insideWall.y, 0);

    // A wall goal must still produce a usable direction, not a freeze.
    expect(dir).not.toBeNull();
    expect(Math.hypot(dir?.dx ?? 0, dir?.dy ?? 0)).toBeCloseTo(1, 5);
  });

  it('falls back to a straight line when the goal is walled off entirely', () => {
    const grid = new NavGrid(W, H);
    // Seal tile (15,10) on all sides.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        grid.setWalkable(15 + dx, 10 + dy, false);
      }
    }
    const nav = new BotNavigator(grid);
    const from = world(5, 10);
    const to = world(15, 10);

    const dir = nav.steer(from.x, from.y, to.x, to.y, 0);

    expect(dir).not.toBeNull();
    expect(dir?.dx).toBeGreaterThan(0);
  });

  it('holds position when already standing on the goal', () => {
    const nav = new BotNavigator(new NavGrid(W, H));
    const at = world(7, 7);

    expect(nav.steer(at.x, at.y, at.x, at.y, 0)).toBeNull();
  });

  it('is deterministic — same inputs, same route', () => {
    const run = (): (number | null)[] => {
      const nav = new BotNavigator(gridWithWall(10, 1));
      const goal = world(15, 10);
      let pos = world(5, 10);
      const trace: (number | null)[] = [];
      for (let step = 0; step < 300; step++) {
        const dir = nav.steer(pos.x, pos.y, goal.x, goal.y, 0);
        trace.push(dir ? Math.round(Math.atan2(dir.dy, dir.dx) * 1e6) : null);
        if (!dir) break;
        pos = { x: pos.x + dir.dx * 6, y: pos.y + dir.dy * 6 };
      }
      return trace;
    };

    expect(run()).toEqual(run());
  });

  it('drops straight-line shortcuts while wedged', () => {
    // Same open grid, but a high stuckMs must force strict route following
    // rather than the line-of-sight shortcut.
    const grid = gridWithWall(10, 1);
    const from = world(5, 10);
    const to = world(15, 10);

    const relaxed = new BotNavigator(grid).steer(from.x, from.y, to.x, to.y, 0);
    const wedged = new BotNavigator(grid).steer(from.x, from.y, to.x, to.y, 5000);

    expect(relaxed).not.toBeNull();
    expect(wedged).not.toBeNull();
    // Strict following aims at the very next tile, so the headings differ.
    expect(wedged?.dx).not.toBeCloseTo(relaxed?.dx ?? 0, 3);
  });

  it('slides off a blocked shoulder when centred and still stuck', () => {
    // The body is exactly one tile wide, so sitting a floating-point hair below
    // the lane centre is enough for its bounding box to touch the row below. A
    // wall there rejects every forward step, and the offset is far too small for
    // an epsilon-based correction to see. Observed on wave 8 of a real run.
    const grid = new NavGrid(W, H);
    grid.setWalkable(11, 11, false); // shoulder below the next tile east
    const nav = new BotNavigator(grid, TILE_SIZE / 2);

    const from = world(10, 10);
    const goal = world(14, 10);
    const dir = nav.steer(from.x, from.y, goal.x, goal.y, 5000);

    // Must step away from the blocked shoulder, not into the wall.
    expect(dir).not.toBeNull();
    expect(dir?.dy).toBeLessThan(0);
    expect(dir?.dx).toBeCloseTo(0, 5);
  });

  it('does not sidestep when both shoulders are clear', () => {
    const nav = new BotNavigator(new NavGrid(W, H), TILE_SIZE / 2);
    const from = world(10, 10);
    const goal = world(14, 10);

    const dir = nav.steer(from.x, from.y, goal.x, goal.y, 5000);

    expect(dir?.dx).toBeGreaterThan(0);
  });

  it('reset clears the cached route', () => {
    const nav = new BotNavigator(gridWithWall(10, 1));
    const from = world(5, 10);
    const to = world(15, 10);

    const first = nav.steer(from.x, from.y, to.x, to.y, 0);
    nav.reset();
    const afterReset = nav.steer(from.x, from.y, to.x, to.y, 0);

    expect(afterReset?.dx).toBeCloseTo(first?.dx ?? 0, 5);
    expect(afterReset?.dy).toBeCloseTo(first?.dy ?? 0, 5);
  });
});

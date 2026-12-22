import { TILE_SIZE } from '@shared/constants';
import { Container } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BloodWallDecalRenderer } from './blood-wall-decal-renderer';

// Minimal PixiJS mocks
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    ellipse = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
  }
  class MockContainer {
    children: unknown[] = [];
    addChild(child: unknown): void { this.children.push(child); }
  }
  return { Graphics: MockGraphics, Container: MockContainer };
});

/** Create a mock TileMap with specified wall tiles. */
function makeTileMap(walls: Array<{ x: number; y: number }> = []) {
  const wallSet = new Set(walls.map((w) => `${String(w.x)},${String(w.y)}`));
  return {
    worldToTile: (wx: number, wy: number) => ({
      x: Math.floor(wx / TILE_SIZE),
      y: Math.floor(wy / TILE_SIZE),
    }),
    isSolid: (tx: number, ty: number) => wallSet.has(`${String(tx)},${String(ty)}`),
  } as unknown as import('@shared/map/tile-map').TileMap;
}

describe('BloodWallDecalRenderer', () => {
  let parent: Container;

  beforeEach(() => {
    parent = new Container();
  });

  // ── spawn() ──

  it('does not spawn when gore level is 0', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]); // wall north of (5,5)
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(0);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'].length).toBe(0);
  });

  it('spawns splatter when zombie dies next to a wall (north)', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]); // wall north of (5,5)
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'].length).toBe(1);
  });

  it('spawns splatter when wall is east', () => {
    const tileMap = makeTileMap([{ x: 6, y: 5 }]); // wall east of (5,5)
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'].length).toBe(1);
  });

  it('does NOT spawn when no adjacent wall', () => {
    const tileMap = makeTileMap([]); // no walls
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'].length).toBe(0);
  });

  // ── pool ──

  it('caps at 50 splatters — oldest evicted', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    for (let i = 0; i < 55; i++) {
      renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    }
    expect(renderer['decals'].length).toBe(50);
  });

  // ── lifetime / fade ──

  it('initialises splatter with 20s lifetime', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'][0]?.life).toBe(20_000);
  });

  it('removes expired splatters after lifetime', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    renderer.update(21_000); // exceed 20s lifetime
    expect(renderer['decals'].length).toBe(0);
  });

  it('keeps splatters alive before lifetime expires', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    renderer.update(10_000);
    expect(renderer['decals'].length).toBe(1);
  });

  // ── clear ──

  it('clear() removes all splatters', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(2);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    renderer.clear();
    expect(renderer['decals'].length).toBe(0);
  });

  // ── gore level gate ──

  it('setLevel(0) clears existing splatters', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(1);

    renderer.spawn(5 * TILE_SIZE + 16, 5 * TILE_SIZE + 16);
    expect(renderer['decals'].length).toBe(1);

    renderer.setLevel(0);
    expect(renderer['decals'].length).toBe(0);
  });

  it('update() with level 0 clears graphics', () => {
    const tileMap = makeTileMap([{ x: 5, y: 4 }]);
    const renderer = new BloodWallDecalRenderer(parent, tileMap);
    renderer.setLevel(0);

    renderer.update(100);
    // Should not throw and should clear
    expect(renderer['decals'].length).toBe(0);
  });
});

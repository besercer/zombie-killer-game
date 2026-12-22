import { Container } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WallDecalRenderer } from './wall-decal-renderer';

// Minimal PixiJS mocks
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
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

describe('WallDecalRenderer', () => {
  let parent: Container;
  let renderer: WallDecalRenderer;

  beforeEach(() => {
    parent = new Container();
    renderer = new WallDecalRenderer(parent);
  });

  // ── spawn() ──

  it('records a bullet hole on spawn()', () => {
    renderer.spawn(100, 200, 1.5);
    expect(renderer['decals'].length).toBe(1);
    expect(renderer['decals'][0]?.x).toBe(100);
    expect(renderer['decals'][0]?.y).toBe(200);
    expect(renderer['decals'][0]?.angle).toBeCloseTo(1.5);
  });

  it('initialises hole with full HOLE_LIFETIME', () => {
    renderer.spawn(0, 0, 0);
    const hole = renderer['decals'][0];
    expect(hole?.life).toBe(120_000);
  });

  it('caps at MAX_HOLES (100) — oldest evicted', () => {
    for (let i = 0; i < 105; i++) renderer.spawn(i, 0, 0);
    expect(renderer['decals'].length).toBe(100);
  });

  it('evicts the oldest hole when cap exceeded', () => {
    for (let i = 0; i < 100; i++) renderer.spawn(i * 10, 0, 0);
    // x=0 is oldest
    renderer.spawn(9999, 9999, 0);
    const xs = renderer['decals'].map((h) => h.x);
    expect(xs).not.toContain(0);
    expect(xs).toContain(9999);
  });

  it('sets dirty flag on spawn()', () => {
    expect(renderer['dirty']).toBe(false);
    renderer.spawn(0, 0, 0);
    expect(renderer['dirty']).toBe(true);
  });

  // ── update() ──

  it('does nothing on update() with no holes', () => {
    expect(() => { renderer.update(16); }).not.toThrow();
  });

  it('removes holes that have expired', () => {
    renderer.spawn(0, 0, 0);
    renderer.update(121_000); // past 120s lifetime
    expect(renderer['decals'].length).toBe(0);
  });

  it('keeps holes that have not yet expired', () => {
    renderer.spawn(0, 0, 0);
    renderer.update(10_000);
    expect(renderer['decals'].length).toBe(1);
  });

  it('reduces hole life on each update', () => {
    renderer.spawn(0, 0, 0);
    const lifeBefore = renderer['decals'][0]?.life ?? 0;
    renderer.update(5_000);
    const lifeAfter = renderer['decals'][0]?.life ?? 0;
    expect(lifeAfter).toBe(lifeBefore - 5_000);
  });

  it('triggers redraw when dirty flag is set (new spawn)', () => {
    renderer.spawn(0, 0, 0);
    const gfx = renderer['gfx'] as unknown as { clear: ReturnType<typeof vi.fn> };
    renderer.update(16);
    expect(gfx.clear).toHaveBeenCalled();
    expect(renderer['dirty']).toBe(false);
  });

  it('triggers redraw when hole enters fade zone', () => {
    renderer.spawn(0, 0, 0);
    renderer.update(16); // consume initial dirty flag
    const gfx = renderer['gfx'] as unknown as { clear: ReturnType<typeof vi.fn> };
    const callsBefore = (gfx.clear).mock.calls.length;

    // Advance past fade threshold (HOLE_LIFETIME - FADE_DURATION = 112_000ms)
    renderer.update(113_000);
    expect((gfx.clear).mock.calls.length).toBeGreaterThan(callsBefore);
  });

  // ── clear() ──

  it('clear() removes all holes', () => {
    renderer.spawn(10, 10, 0);
    renderer.spawn(20, 20, 1);
    renderer.clear();
    expect(renderer['decals'].length).toBe(0);
  });

  it('clear() calls gfx.clear()', () => {
    renderer.spawn(10, 10, 0);
    const gfx = renderer['gfx'] as unknown as { clear: ReturnType<typeof vi.fn> };
    renderer.clear();
    expect(gfx.clear).toHaveBeenCalled();
  });

  // ── Multiple holes ──

  it('tracks multiple holes independently', () => {
    renderer.spawn(10, 10, 0);
    renderer.spawn(20, 20, Math.PI);
    renderer.spawn(30, 30, Math.PI / 2);
    expect(renderer['decals'].length).toBe(3);
    expect(renderer['decals'][0]?.x).toBe(10);
    expect(renderer['decals'][1]?.x).toBe(20);
    expect(renderer['decals'][2]?.x).toBe(30);
  });

  it('selectively removes expired holes while keeping active ones', () => {
    renderer.spawn(0, 0, 0); // will expire
    renderer.update(60_000); // half lifetime elapsed for hole[0]
    renderer.spawn(999, 999, 0); // fresh hole — 120s to live
    renderer.update(65_000); // hole[0] total: 125s → expired; hole[1] total: 65s → alive
    expect(renderer['decals'].length).toBe(1);
    expect(renderer['decals'][0]?.x).toBe(999);
  });
});

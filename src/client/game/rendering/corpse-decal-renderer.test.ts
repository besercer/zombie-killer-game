import { Container } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CorpseDecalRenderer } from './corpse-decal-renderer';

// Minimal PixiJS mocks
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    ellipse = vi.fn().mockReturnThis();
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

describe('CorpseDecalRenderer', () => {
  let parent: Container;
  let renderer: CorpseDecalRenderer;

  beforeEach(() => {
    parent = new Container();
    renderer = new CorpseDecalRenderer(parent);
  });

  // ── Gore level gate ──

  it('does not spawn corpses at level 0 (off, default)', () => {
    renderer.spawn(100, 100);
    expect(renderer['decals'].length).toBe(0);
  });

  it('spawns corpses at level 1 (light)', () => {
    renderer.setLevel(1);
    renderer.spawn(100, 200);
    expect(renderer['decals'].length).toBe(1);
    expect(renderer['decals'][0]?.x).toBe(100);
    expect(renderer['decals'][0]?.y).toBe(200);
  });

  it('spawns corpses at level 2 (brutal)', () => {
    renderer.setLevel(2);
    renderer.spawn(50, 75);
    expect(renderer['decals'].length).toBe(1);
  });

  // ── Type-specific shapes ──

  it('applies correct dimensions for standard zombie', () => {
    renderer.setLevel(1);
    renderer.spawn(0, 0, 'standard');
    const c = renderer['decals'][0];
    expect(c?.bw).toBe(7);
    expect(c?.bh).toBe(13);
  });

  it('applies correct dimensions for tank zombie', () => {
    renderer.setLevel(1);
    renderer.spawn(0, 0, 'tank');
    const c = renderer['decals'][0];
    expect(c?.bw).toBe(11);
    expect(c?.bh).toBe(16);
  });

  it('applies correct dimensions for fast zombie', () => {
    renderer.setLevel(1);
    renderer.spawn(0, 0, 'fast');
    const c = renderer['decals'][0];
    expect(c?.bw).toBe(5);
    expect(c?.bh).toBe(10);
  });

  it('falls back to standard dimensions for unknown type', () => {
    renderer.setLevel(1);
    renderer.spawn(0, 0, 'unknown_type');
    const c = renderer['decals'][0];
    expect(c?.bw).toBe(7);
    expect(c?.bh).toBe(13);
  });

  it('uses standard dimensions when zombieType is not provided', () => {
    renderer.setLevel(1);
    renderer.spawn(0, 0);
    const c = renderer['decals'][0];
    expect(c?.bw).toBe(7);
    expect(c?.bh).toBe(13);
  });

  // ── Pool cap (level 1: 40, level 2: 120) ──

  it('caps at 40 corpses at level 1', () => {
    renderer.setLevel(1);
    for (let i = 0; i < 50; i++) renderer.spawn(i, i);
    expect(renderer['decals'].length).toBe(40);
  });

  it('caps at 120 corpses at level 2', () => {
    renderer.setLevel(2);
    for (let i = 0; i < 130; i++) renderer.spawn(i, i);
    expect(renderer['decals'].length).toBe(120);
  });

  it('evicts oldest corpse when cap is exceeded', () => {
    renderer.setLevel(1);
    // Fill to cap with known position
    for (let i = 0; i < 40; i++) renderer.spawn(i * 10, 0);
    // Add one more — the first (x=0) should be evicted
    renderer.spawn(9999, 9999);
    const xs = renderer['decals'].map((c) => c.x);
    expect(xs).not.toContain(0);
    expect(xs).toContain(9999);
  });

  // ── Lifetime and fade ──

  it('removes corpses after lifetime (30s)', () => {
    renderer.setLevel(1);
    renderer.spawn(50, 50);
    renderer.update(31_000);
    expect(renderer['decals'].length).toBe(0);
  });

  it('keeps corpses that have not yet expired', () => {
    renderer.setLevel(1);
    renderer.spawn(50, 50);
    renderer.update(10_000); // well within 30s
    expect(renderer['decals'].length).toBe(1);
  });

  it('reduces corpse life on each update call', () => {
    renderer.setLevel(1);
    renderer.spawn(50, 50);
    const lifeBefore = renderer['decals'][0]?.life ?? 0;
    renderer.update(1000);
    const lifeAfter = renderer['decals'][0]?.life ?? 0;
    expect(lifeAfter).toBe(lifeBefore - 1000);
  });

  // ── clear() ──

  it('clear() removes all corpses', () => {
    renderer.setLevel(1);
    renderer.spawn(10, 10);
    renderer.spawn(20, 20);
    renderer.clear();
    expect(renderer['decals'].length).toBe(0);
  });

  it('setLevel(0) clears existing corpses', () => {
    renderer.setLevel(1);
    renderer.spawn(10, 10);
    renderer.setLevel(0);
    expect(renderer['decals'].length).toBe(0);
  });

  // ── update() with level 0 ──

  it('update() with level 0 does nothing (no throw)', () => {
    renderer.setLevel(0);
    expect(() => { renderer.update(16); }).not.toThrow();
  });

  it('update() with empty corpse list does not throw', () => {
    renderer.setLevel(1);
    expect(() => { renderer.update(16); }).not.toThrow();
  });

  // ── Graphics calls ──

  it('calls gfx.clear() on each update', () => {
    renderer.setLevel(1);
    renderer.spawn(10, 10);
    const gfx = renderer['gfx'] as unknown as { clear: ReturnType<typeof vi.fn> };
    renderer.update(16);
    expect(gfx.clear).toHaveBeenCalled();
  });
});

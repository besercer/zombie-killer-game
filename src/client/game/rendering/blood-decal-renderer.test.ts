import { Container } from 'pixi.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { BloodDecalRenderer } from './blood-decal-renderer';

// Minimal PixiJS mocks
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    ellipse = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
  }
  class MockContainer {
    children: unknown[] = [];
    addChild(child: unknown) { this.children.push(child); }
  }
  return { Graphics: MockGraphics, Container: MockContainer };
});

describe('BloodDecalRenderer', () => {
  let parent: Container;
  let renderer: BloodDecalRenderer;

  beforeEach(() => {
    parent = new Container();
    renderer = new BloodDecalRenderer(parent);
  });

  it('does not spawn decals at level 0 (off)', () => {
    renderer.spawn(100, 100);
    renderer.update(16);
    expect(renderer['decals'].length).toBe(0);
  });

  it('spawns decals at level 1 (light)', () => {
    renderer.setLevel(1);
    renderer.spawn(100, 200);
    expect(renderer['decals'].length).toBe(1);
    expect(renderer['decals'][0]?.x).toBe(100);
    expect(renderer['decals'][0]?.y).toBe(200);
  });

  it('spawns multiple decals at level 2 (brutal)', () => {
    renderer.setLevel(2);
    renderer.spawn(100, 200);
    // Level 2 config: decalsPerSpawn = 4
    expect(renderer['decals'].length).toBe(4);
  });

  it('limits decals to max pool size at level 1 (60)', () => {
    renderer.setLevel(1);
    for (let i = 0; i < 70; i++) {
      renderer.spawn(i, i);
    }
    expect(renderer['decals'].length).toBe(60);
  });

  it('limits decals to max pool size at level 2 (350)', () => {
    renderer.setLevel(2);
    for (let i = 0; i < 100; i++) {
      renderer.spawn(i, i);
    }
    // 100 spawns × 4 per spawn = 400 → capped at 350
    expect(renderer['decals'].length).toBe(350);
  });

  it('removes expired decals after lifetime', () => {
    renderer.setLevel(1);
    renderer.spawn(50, 50);
    // Advance past lifetime (18000ms)
    renderer.update(19000);
    expect(renderer['decals'].length).toBe(0);
  });

  it('clear() removes all decals', () => {
    renderer.setLevel(1);
    renderer.spawn(10, 10);
    renderer.spawn(20, 20);
    renderer.clear();
    expect(renderer['decals'].length).toBe(0);
  });

  it('setting level to 0 clears existing decals', () => {
    renderer.setLevel(1);
    renderer.spawn(10, 10);
    renderer.setLevel(0);
    expect(renderer['decals'].length).toBe(0);
  });
});

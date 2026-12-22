import { Container } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DecalRendererConfig } from './base-decal-renderer';
import { BaseDecalRenderer } from './base-decal-renderer';

// Minimal PixiJS mocks
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
  }
  class MockContainer {
    children: unknown[] = [];
    addChild(child: unknown): void { this.children.push(child); }
  }
  return { Graphics: MockGraphics, Container: MockContainer };
});

// ── Concrete test subclass ──

interface TestDecal {
  life: number;
  x: number;
  y: number;
}

class TestDecalRenderer extends BaseDecalRenderer<TestDecal> {
  drawCalls: Array<{ decal: TestDecal; alpha: number }> = [];

  private config: DecalRendererConfig = { maxDecals: 5, fadeDuration: 1000 };

  spawn(x: number, y: number, life = 5000): void {
    this.addDecal({ life, x, y });
  }

  get count(): number {
    return this.decals.length;
  }

  protected getConfig(): DecalRendererConfig {
    return this.config;
  }

  protected getBaseAlpha(): number {
    return 0.8;
  }

  protected drawDecal(decal: TestDecal, alpha: number): void {
    this.drawCalls.push({ decal, alpha });
  }
}

describe('BaseDecalRenderer', () => {
  let parent: Container;
  let renderer: TestDecalRenderer;

  beforeEach(() => {
    parent = new Container();
    renderer = new TestDecalRenderer(parent);
  });

  describe('addDecal', () => {
    it('adds decals to the pool', () => {
      renderer.spawn(10, 20);
      renderer.spawn(30, 40);
      expect(renderer.count).toBe(2);
    });

    it('evicts oldest decal when pool is full', () => {
      for (let i = 0; i < 6; i++) {
        renderer.spawn(i * 10, 0);
      }
      // maxDecals is 5, so first one should be evicted
      expect(renderer.count).toBe(5);
      // First decal (x=0) evicted, second (x=10) is now first
      renderer.update(0);
      expect(renderer.drawCalls[0]?.decal.x).toBe(10);
    });
  });

  describe('update', () => {
    it('ages decals by dt and removes expired ones', () => {
      renderer.spawn(10, 20, 100); // 100ms lifetime
      renderer.spawn(30, 40, 5000); // 5000ms lifetime

      renderer.update(200); // ages by 200ms — first expires

      expect(renderer.count).toBe(1);
    });

    it('calls drawDecal for each surviving decal', () => {
      renderer.spawn(10, 20);
      renderer.spawn(30, 40);

      renderer.update(16);

      expect(renderer.drawCalls).toHaveLength(2);
    });

    it('applies fade alpha when life is below fadeDuration', () => {
      renderer.spawn(10, 20, 500); // life=500, fadeDuration=1000 → fading

      renderer.update(16);

      // life after update: 500 - 16 = 484ms. Fade alpha = (484/1000) * 0.8
      const alpha = renderer.drawCalls[0]?.alpha ?? 0;
      expect(alpha).toBeLessThan(0.8);
      expect(alpha).toBeGreaterThan(0);
    });

    it('uses full base alpha when life is above fadeDuration', () => {
      renderer.spawn(10, 20, 5000); // well above fadeDuration

      renderer.update(16);

      expect(renderer.drawCalls[0]?.alpha).toBe(0.8);
    });

    it('clears graphics when no decals remain', () => {
      renderer.spawn(10, 20, 10);
      renderer.update(20); // expires the single decal

      expect(renderer.count).toBe(0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
      expect((renderer as any).gfx.clear).toHaveBeenCalled();
    });
  });

  describe('clear', () => {
    it('removes all decals immediately', () => {
      renderer.spawn(10, 20);
      renderer.spawn(30, 40);
      renderer.spawn(50, 60);

      renderer.clear();

      expect(renderer.count).toBe(0);
    });
  });
});

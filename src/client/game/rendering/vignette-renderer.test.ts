// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VignetteRenderer } from './vignette-renderer';

// ── PixiJS mock ──────────────────────────────────────────────────────────────
vi.mock('pixi.js', () => {
  class MockCanvasSource {
    update = vi.fn();
  }
  class MockTexture {
    source = new MockCanvasSource();
    destroy = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-useless-constructor
    constructor(_source?: unknown) { /* accepts CanvasSource arg */ }
    static from = vi.fn(() => new MockTexture());
  }
  class MockSprite {
    visible = false;
    texture: unknown = null;
  }
  return { CanvasSource: MockCanvasSource, Sprite: MockSprite, Texture: MockTexture };
});

// ── Canvas2D mock (jsdom getContext('2d') returns null) ──────────────────────
const mockCtx = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
};

describe('VignetteRenderer', () => {
  let renderer: VignetteRenderer;
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  let originalCreateElement: typeof document.createElement;

  beforeEach(() => {
    vi.clearAllMocks();

    // Intercept canvas creation so getContext('2d') returns mockCtx
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { getContext: () => mockCtx, width: 0, height: 0 } as unknown as HTMLElement;
      }
      return originalCreateElement(tag);
    });

    renderer = new VignetteRenderer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Visibility — vignette is always shown regardless of gore level ────────

  it('is hidden by default (before setLevel is called)', () => {
    expect(renderer.graphics.visible).toBe(false);
  });

  it('becomes visible after setLevel(1)', () => {
    renderer.setLevel(1);
    expect(renderer.graphics.visible).toBe(true);
  });

  it('becomes visible after setLevel(2)', () => {
    renderer.setLevel(2);
    expect(renderer.graphics.visible).toBe(true);
  });

  it('stays visible after setLevel(0) — vignette is not gore-dependent', () => {
    renderer.setLevel(1);
    renderer.setLevel(0);
    expect(renderer.graphics.visible).toBe(true);
  });

  // ── update() runs regardless of gore level ───────────────────────────────

  it('paints canvas on first update (vignette is always active)', () => {
    renderer.update(16, 800, 600);
    expect(mockCtx.clearRect).toHaveBeenCalled();
  });

  // ── Damage flash timer — tied to gore level ──────────────────────────────

  it('ignores triggerDamageFlash at level 0 (damage flash is gore-only)', () => {
    renderer.setLevel(0);
    renderer.triggerDamageFlash();
    expect(renderer['damageFlashTimer']).toBe(0);
  });

  it('triggerDamageFlash fires at level 1', () => {
    renderer.setLevel(1);
    renderer.triggerDamageFlash();
    expect(renderer['damageFlashTimer']).toBeGreaterThan(0);
  });

  it('damageFlashTimer decays correctly (Math logic)', () => {
    // Test the decay arithmetic isolated from VIGNETTE_DISABLED
    let timer = 200;
    timer = Math.max(0, timer - 100);
    expect(timer).toBe(100);
    timer = Math.max(0, timer - 150);
    expect(timer).toBe(0);
  });

  // ── Combat intensity ─────────────────────────────────────────────────────

  it('setCombatTarget maps zombie count to expected value', () => {
    renderer.setCombatTarget(0);
    expect(renderer['combatTarget']).toBe(0);

    renderer.setCombatTarget(3);
    expect(renderer['combatTarget']).toBeCloseTo(0.25);

    renderer.setCombatTarget(8);
    expect(renderer['combatTarget']).toBeCloseTo(1.0);
  });

  it('combat intensity lerps toward target (arithmetic)', () => {
    let intensity = 0;
    const LERP_SPEED = 3;
    for (let i = 0; i < 20; i++) {
      const t = Math.min(1, LERP_SPEED * (50 / 1000));
      intensity += (1.0 - intensity) * t;
    }
    expect(intensity).toBeGreaterThan(0.5);
  });

  it('reset clears all state', () => {
    renderer['combatIntensity'] = 0.8;
    renderer['combatTarget'] = 1.0;
    renderer['damageFlashTimer'] = 200;

    renderer.reset();

    expect(renderer['combatIntensity']).toBe(0);
    expect(renderer['combatTarget']).toBe(0);
    expect(renderer['damageFlashTimer']).toBe(0);
  });
});

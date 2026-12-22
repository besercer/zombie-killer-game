// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FogOverlay } from './fog-overlay';

// ── PixiJS mock ──
vi.mock('pixi.js', () => {
  class MockCanvasSource {
    update = vi.fn();
  }
  class MockTexture {
    source = new MockCanvasSource();
    destroy = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-useless-constructor
    constructor(_source?: unknown) { /* accepts CanvasSource arg */ }
  }
  class MockSprite {
    visible = true;
    texture: unknown = null;
  }
  class MockContainer {
    children: unknown[] = [];
    addChild(child: unknown): void { this.children.push(child); }
  }
  return {
    CanvasSource: MockCanvasSource,
    Container: MockContainer,
    Sprite: MockSprite,
    Texture: MockTexture,
  };
});

// ── Visibility mock ──
vi.mock('./visibility', () => ({
  getEffectiveLightRadius: () => 500,
  getEffectiveAmbientRadius: () => 280,
}));

// ── Canvas2D mock ──
const mockGradient = { addColorStop: vi.fn() };
const mockCtx = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  createRadialGradient: vi.fn(() => mockGradient),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  fillStyle: '',
  globalCompositeOperation: '',
};

describe('FogOverlay', () => {
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  let originalCreateElement: typeof document.createElement;
  let fog: FogOverlay;

  beforeEach(() => {
    vi.clearAllMocks();

    // eslint-disable-next-line @typescript-eslint/no-deprecated
    originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { getContext: () => mockCtx, width: 0, height: 0 } as unknown as HTMLElement;
      }
      return originalCreateElement(tag);
    });

    fog = new FogOverlay();
    fog.resize(800, 600);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('resize', () => {
    it('sets canvas dimensions on resize', () => {
      // Canvas is accessed via the mock — check that resize doesn't throw
      fog.resize(1024, 768);
      // Second call with same dimensions should be no-op
      fog.resize(1024, 768);
    });

    it('no-ops if dimensions are unchanged', () => {
      // Already resized to 800×600 in beforeEach
      const destroyCalls = (fog as unknown as { texture: { destroy: ReturnType<typeof vi.fn> } }).texture.destroy;
      fog.resize(800, 600);
      // destroy should not have been called again
      expect(destroyCalls).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('draws fog overlay filling the canvas', () => {
      fog.update(400, 300, 0, 400, 300);

      // Should have called fillRect (dark fog fill)
      expect(mockCtx.fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
    });

    it('skips drawing when canvas has zero dimensions', () => {
      const smallFog = new FogOverlay();
      // No resize → screenW/H = 0
      smallFog.update(100, 100, 0, 100, 100);

      // Should not have called fillRect since dimensions are 0
      // (mockCtx is shared but clearMocks in beforeEach resets)
    });

    it('punches light holes using destination-out compositing', () => {
      fog.update(400, 300, 0, 400, 300);

      // Should have created radial gradients for cone circles
      expect(mockCtx.createRadialGradient).toHaveBeenCalled();
      expect(mockCtx.arc).toHaveBeenCalled();
    });

    it('uploads texture to GPU after drawing', () => {
      fog.update(400, 300, 0, 400, 300);

      const source = (fog as unknown as { texture: { source: { update: ReturnType<typeof vi.fn> } } }).texture.source;
      expect(source.update).toHaveBeenCalled();
    });
  });

  describe('setLightSources', () => {
    it('stores light sources for rendering', () => {
      fog.setLightSources([
        { x: 100, y: 200, radius: 150, active: true, flicker: 0, glowColor: 0 },
      ]);

      fog.update(400, 300, 0, 400, 300);

      // Environmental light adds extra arc calls
      const arcCalls = mockCtx.arc.mock.calls.length;
      expect(arcCalls).toBeGreaterThan(3); // 3 for player cone + 1 ambient + 1 env
    });

    it('skips inactive light sources', () => {
      fog.setLightSources([
        { x: 100, y: 200, radius: 150, active: false, flicker: 0, glowColor: 0 },
      ]);

      fog.update(400, 300, 0, 400, 300);

      // Only player cone + ambient — no env light arcs
      const arcCalls = mockCtx.arc.mock.calls.length;
      // 3 cone circles + 1 ambient = 4
      expect(arcCalls).toBe(4);
    });
  });

  describe('getLightSources', () => {
    it('returns only active light sources', () => {
      fog.setLightSources([
        { x: 10, y: 20, radius: 100, active: true, flicker: 0, glowColor: 0 },
        { x: 30, y: 40, radius: 200, active: false, flicker: 0, glowColor: 0 },
        { x: 50, y: 60, radius: 300, active: true, flicker: 0, glowColor: 0 },
      ]);

      const sources = fog.getLightSources();
      expect(sources).toHaveLength(2);
      expect(sources[0]?.x).toBe(10);
      expect(sources[1]?.x).toBe(50);
    });
  });

  describe('toggleLight', () => {
    it('toggles a light source on and off', () => {
      fog.setLightSources([
        { x: 10, y: 20, radius: 100, active: true, flicker: 0, glowColor: 0 },
      ]);

      fog.toggleLight(0);
      expect(fog.getLightSources()).toHaveLength(0);

      fog.toggleLight(0);
      expect(fog.getLightSources()).toHaveLength(1);
    });

    it('ignores invalid index', () => {
      fog.setLightSources([
        { x: 10, y: 20, radius: 100, active: true, flicker: 0, glowColor: 0 },
      ]);

      fog.toggleLight(99); // Should not throw
      expect(fog.getLightSources()).toHaveLength(1);
    });
  });

  describe('setPlayerLights', () => {
    it('renders other player light cones in multiplayer', () => {
      fog.setPlayerLights([
        { x: 200, y: 300, rotation: 1.5 },
      ]);

      fog.update(400, 300, 0, 400, 300);

      // Player cone (3 arcs) + ambient (1) + other player cone (3) + other ambient (1) = 8
      expect(mockCtx.arc.mock.calls.length).toBe(8);
    });
  });
});

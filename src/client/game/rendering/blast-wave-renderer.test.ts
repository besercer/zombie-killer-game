import { describe, expect, it, vi } from 'vitest';

// We test the blast-wave logic without PixiJS by mocking Graphics
vi.mock('pixi.js', () => {
  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
    destroy = vi.fn();
  }
  return { Graphics: MockGraphics };
});

import { BlastWaveRenderer } from './blast-wave-renderer';
import { BLAST_WAVE_DURATION_MS } from './renderer-constants';

// Minimal Container mock for headless tests
function makeContainerMock() {
  return { addChild: vi.fn() };
}

describe('BlastWaveRenderer', () => {
  it('creates without errors', () => {
    const container = makeContainerMock();
    const renderer = new BlastWaveRenderer(container as never);
    expect(renderer).toBeDefined();
  });

  it('trigger adds a wave and update draws it', () => {
    const container = makeContainerMock();
    const renderer = new BlastWaveRenderer(container as never);

    renderer.trigger(100, 200, 128);
    renderer.update(100);

    // Graphics.circle should have been called (wave is active)
    const gfx = (renderer as unknown as { gfx: { circle: ReturnType<typeof vi.fn> } }).gfx;
    expect(gfx.circle).toHaveBeenCalled();
  });

  it('removes wave after duration expires', () => {
    const container = makeContainerMock();
    const renderer = new BlastWaveRenderer(container as never);

    renderer.trigger(100, 200, 128);
    // Advance past full duration
    renderer.update(BLAST_WAVE_DURATION_MS + 1);

    // Reset mock to check next frame draws nothing
    const gfx = (renderer as unknown as { gfx: { circle: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> } }).gfx;
    gfx.circle.mockClear();
    gfx.clear.mockClear();

    renderer.update(16);
    // clear() is called but circle() should NOT be called (no active waves)
    expect(gfx.clear).toHaveBeenCalled();
    expect(gfx.circle).not.toHaveBeenCalled();
  });

  it('handles multiple concurrent waves', () => {
    const container = makeContainerMock();
    const renderer = new BlastWaveRenderer(container as never);

    renderer.trigger(100, 200, 128);
    renderer.trigger(300, 400, 64);
    renderer.update(100);

    const gfx = (renderer as unknown as { gfx: { circle: ReturnType<typeof vi.fn> } }).gfx;
    // circle called once per wave per frame
    expect(gfx.circle.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('destroy cleans up graphics', () => {
    const container = makeContainerMock();
    const renderer = new BlastWaveRenderer(container as never);
    const gfx = (renderer as unknown as { gfx: { destroy: ReturnType<typeof vi.fn> } }).gfx;

    renderer.destroy();
    expect(gfx.destroy).toHaveBeenCalled();
  });
});

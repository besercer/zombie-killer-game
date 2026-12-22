/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated */
import { describe, expect, it, vi } from 'vitest';

// Mock PixiJS Graphics
vi.mock('pixi.js', () => ({
  Graphics: class {
    clear = vi.fn();
    circle = vi.fn();
    fill = vi.fn();
  },
}));

import { AmbientDust } from './ambient-dust';

describe('AmbientDust', () => {
  it('creates a Graphics instance', () => {
    const dust = new AmbientDust();
    expect(dust.graphics).toBeDefined();
  });

  it('update draws particles', () => {
    const dust = new AmbientDust();
    dust.update(16);
    // 60 particles = 60 circle + 60 fill calls
    expect(dust.graphics.circle).toHaveBeenCalledTimes(60);
    expect(dust.graphics.fill).toHaveBeenCalledTimes(60);
  });

  it('clears graphics each frame', () => {
    const dust = new AmbientDust();
    dust.update(16);
    dust.update(16);
    expect(dust.graphics.clear).toHaveBeenCalledTimes(2);
  });

  it('setViewerPosition updates spawn center', () => {
    const dust = new AmbientDust();
    // Should not throw
    dust.setViewerPosition(500, 300);
    dust.update(16);
    expect(dust.graphics.circle).toHaveBeenCalled();
  });

  it('respawns particles far from viewer', () => {
    const dust = new AmbientDust();
    dust.setViewerPosition(0, 0);
    // Move viewer very far — all particles should be respawned
    dust.setViewerPosition(10000, 10000);
    dust.update(16);
    // After respawn, particles should still be drawn
    expect(dust.graphics.circle).toHaveBeenCalledTimes(60);
  });
});

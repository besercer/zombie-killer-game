/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated */
import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi.js', () => ({
  Graphics: class {
    x = 0;
    y = 0;
    zIndex = 0;
    visible = true;
    clear = vi.fn();
    setStrokeStyle = vi.fn();
    moveTo = vi.fn();
    lineTo = vi.fn();
    stroke = vi.fn();
    circle = vi.fn();
    fill = vi.fn();
  },
}));

import { CrosshairRenderer } from './crosshair-renderer';

describe('CrosshairRenderer', () => {
  it('creates a Graphics instance with high zIndex', () => {
    const renderer = new CrosshairRenderer();
    expect(renderer.graphics).toBeDefined();
    expect(renderer.graphics.zIndex).toBe(1000);
  });

  it('draws crosshair lines on construction', () => {
    const renderer = new CrosshairRenderer();
    // 8 stroke calls (4 outline + 4 white) + clear
    expect(renderer.graphics.stroke).toHaveBeenCalledTimes(8);
    // Center dot
    expect(renderer.graphics.circle).toHaveBeenCalledTimes(1);
    expect(renderer.graphics.fill).toHaveBeenCalledTimes(1);
  });

  it('update sets position', () => {
    const renderer = new CrosshairRenderer();
    renderer.update(320, 240);
    expect(renderer.graphics.x).toBe(320);
    expect(renderer.graphics.y).toBe(240);
  });

  it('show makes graphics visible', () => {
    const renderer = new CrosshairRenderer();
    renderer.hide();
    expect(renderer.graphics.visible).toBe(false);
    renderer.show();
    expect(renderer.graphics.visible).toBe(true);
  });

  it('hide makes graphics invisible', () => {
    const renderer = new CrosshairRenderer();
    renderer.hide();
    expect(renderer.graphics.visible).toBe(false);
  });
});

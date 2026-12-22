// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Radar } from './radar';

// Mock shared modules
vi.mock('@shared/constants', () => ({ TILE_SIZE: 64 }));
vi.mock('@shared/game/components/item', () => ({ ItemStore: { entries: () => [] } }));
vi.mock('@shared/game/components/player-tag', () => ({ PlayerTagStore: { entries: () => [] } }));
vi.mock('@shared/game/components/transform', () => ({
  TransformStore: { get: vi.fn(() => ({ x: 1600, y: 1600, rotation: 0 })) },
}));
vi.mock('@shared/game/components/zombie-tag', () => ({ ZombieTagStore: { entries: () => [] } }));
vi.mock('@shared/map/tile-map', () => ({}));

const makeTileMap = () => ({ width: 60, height: 40, getTile: vi.fn(() => 0) } as unknown as import('@shared/map/tile-map').TileMap);

const makeWorld = () =>
  ({
    query: vi.fn(() => []),
  }) as unknown as import('@shared/game/ecs/World').World;

describe('Radar', () => {
  let container: HTMLElement;
  let tileMap: ReturnType<typeof makeTileMap>;
  let radar: Radar;
  let world: ReturnType<typeof makeWorld>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    tileMap = makeTileMap();
    world = makeWorld();
    radar = new Radar(tileMap, container);
  });

  afterEach(() => {
    radar.destroy();
    container.remove();
  });

  it('appends a canvas to the container', () => {
    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
  });

  it('canvas has class hud-radar', () => {
    const canvas = container.querySelector('canvas');
    expect(canvas?.className).toBe('hud-radar');
  });

  it('canvas is 140x140', () => {
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).toBe(140);
    expect(canvas.height).toBe(140);
  });

  it('canvas has aria-label Radar', () => {
    const canvas = container.querySelector('canvas');
    expect(canvas?.getAttribute('aria-label')).toBe('Radar');
  });

  it('update() does not throw with empty world', () => {
    expect(() => { radar.update(16, world, 1); }).not.toThrow();
  });

  it('reset() does not throw', () => {
    radar.update(16, world, 1);
    expect(() => { radar.reset(); }).not.toThrow();
  });

  it('destroy() removes canvas from DOM', () => {
    radar.destroy();
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('onPing callback is called after sweep completes', () => {
    const ping = vi.fn();
    const r = new Radar(tileMap, container, ping);
    // 3500ms = one full rotation → should trigger ping
    r.update(3600, world, 1);
    expect(ping).toHaveBeenCalledOnce();
    r.destroy();
  });

  it('onPing is not called on partial sweep', () => {
    const ping = vi.fn();
    const r = new Radar(tileMap, container, ping);
    r.update(100, world, 1);
    expect(ping).not.toHaveBeenCalled();
    r.destroy();
  });
});

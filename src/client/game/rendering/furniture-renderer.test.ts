import { TILE_SIZE } from '@shared/constants';
import { describe, expect, it, vi } from 'vitest';

import { FurnitureRenderer } from './furniture-renderer';

function makeMockContainer() {
  return {
    addChild: vi.fn(),
    removeChild: vi.fn(),
  };
}

function makeMockTileMap(furniture: Array<{ x: number; y: number; w: number; h: number; furnitureType: string }> = []) {
  return {
    width: 60,
    height: 40,
    furniture,
  } as unknown as import('@shared/map/tile-map').TileMap;
}

describe('FurnitureRenderer', () => {
  it('creates a sprite for each furniture item', () => {
    const container = makeMockContainer();
    const tileMap = makeMockTileMap([
      { x: 5, y: 5, w: 1, h: 1, furnitureType: 'crate' },
      { x: 10, y: 10, w: 2, h: 1, furnitureType: 'desk' },
    ]);

    const renderer = new FurnitureRenderer(container as never, tileMap);

    expect(container.addChild).toHaveBeenCalledTimes(2);
    renderer.destroy();
  });

  it('positions sprites at correct world coordinates', () => {
    const container = makeMockContainer();
    const tileMap = makeMockTileMap([
      { x: 3, y: 7, w: 1, h: 1, furnitureType: 'crate' },
    ]);

    new FurnitureRenderer(container as never, tileMap);

    const sprite = container.addChild.mock.calls[0]?.[0] as { x: number; y: number } | undefined;
    expect(sprite?.x).toBe(3 * TILE_SIZE);
    expect(sprite?.y).toBe(7 * TILE_SIZE);
  });

  it('handles empty furniture array', () => {
    const container = makeMockContainer();
    const tileMap = makeMockTileMap([]);

    const renderer = new FurnitureRenderer(container as never, tileMap);

    expect(container.addChild).not.toHaveBeenCalled();
    renderer.destroy();
  });

  it('renders all furniture types without errors', () => {
    const types = [
      'crate', 'shelf', 'lab_bench', 'equipment', 'desk', 'filing_cabinet',
      'weapon_rack', 'ammo_crate', 'medical_bed', 'supply_cabinet', 'vending_machine',
    ];
    const container = makeMockContainer();
    const furniture = types.map((t, i) => ({ x: i * 3, y: 5, w: 1, h: 1, furnitureType: t }));
    const tileMap = makeMockTileMap(furniture);

    const renderer = new FurnitureRenderer(container as never, tileMap);

    // One sprite per item, plus a "still full" rim for each of the three
    // lootable container types (#597).
    const lootable = types.filter((t) => ['ammo_crate', 'supply_cabinet', 'weapon_rack'].includes(t));
    expect(container.addChild).toHaveBeenCalledTimes(types.length + lootable.length);
    renderer.destroy();
  });

  it('rims exactly the lootable containers, not the broken crate', () => {
    const container = makeMockContainer();
    // `crate` is drawn broken open on purpose (#565) — it must get no rim.
    const furniture = [
      { x: 0, y: 5, w: 1, h: 1, furnitureType: 'crate' },
      { x: 3, y: 5, w: 1, h: 1, furnitureType: 'ammo_crate' },
    ];
    const renderer = new FurnitureRenderer(container as never, makeMockTileMap(furniture));

    // 2 sprites + 1 rim for the ammo crate only.
    expect(container.addChild).toHaveBeenCalledTimes(3);
    renderer.destroy();
  });

  it('destroy removes all sprites from container', () => {
    const container = makeMockContainer();
    const tileMap = makeMockTileMap([
      { x: 5, y: 5, w: 1, h: 1, furnitureType: 'crate' },
      { x: 10, y: 10, w: 2, h: 1, furnitureType: 'desk' },
    ]);

    const renderer = new FurnitureRenderer(container as never, tileMap);
    renderer.destroy();

    expect(container.removeChild).toHaveBeenCalledTimes(2);
  });
});

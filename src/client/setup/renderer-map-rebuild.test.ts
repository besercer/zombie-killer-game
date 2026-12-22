import { TILE_SIZE } from '@shared/constants';
import { BarricadeStore } from '@shared/game/components/barricade';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { resetAllComponentStores } from '@shared/game/components/registry';
import type { ComponentStore } from '@shared/game/ecs/Component';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import type { HazardSystem } from '@shared/game/systems/hazard-system';
import type { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import type { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import type { SpawnSystem } from '@shared/game/systems/spawn-system';
import { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BarricadeRenderer } from '../game/rendering/barricade-renderer';
import { DoorRenderer } from '../game/rendering/door-renderer';
import { ExplosiveBarrelRenderer } from '../game/rendering/explosive-barrel-renderer';
import {
  rebuildMapBoundRenderers,
  type MapBoundRenderer,
  type MapRebuildContext,
} from '../game/rendering/map-bound-renderer';

import { createWorld } from './create-world';
import { rebuildMapForWave, type RebuildMapDeps } from './rebuild-map';

/**
 * #627 — barricade, door and barrel sprites are keyed by entity id. Entity ids
 * are generational, so after a theme rotation or "play again" every key was
 * dead: the previous layout's props stayed on screen and the new map's were
 * never drawn.
 *
 * These assertions count the *display objects actually in the container* and
 * compare them against the tiles the new map declares — deliberately not
 * "rebuild() was called", which would hold even if rebuild did nothing.
 */

vi.mock('pixi.js', () => {
  class MockGraphics {
    x = 0;
    y = 0;
    visible = false;
    destroyed = false;
    clear = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    roundRect = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    arc = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    destroy = vi.fn(function (this: MockGraphics) { this.destroyed = true; });
  }
  class MockText {
    text = '';
    x = 0;
    y = 0;
    visible = false;
    anchor = { set: vi.fn() };
    destroy = vi.fn();
  }
  class MockContainer {
    children: unknown[] = [];
    addChild = vi.fn((child: unknown) => { this.children.push(child); });
    removeChild = vi.fn((child: unknown) => {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
    });
  }
  return { Graphics: MockGraphics, Text: MockText, Container: MockContainer };
});

const SEED = 'AAAAAA';
/** Wave 1 is the bunker theme, wave 20 the hive — different layouts. */
const FIRST_WAVE = 1;
const SECOND_WAVE = 20;

interface Ctx {
  deps: RebuildMapDeps;
  world: World;
  tileMap: TileMap;
  eventBus: EventBus;
}

function makeCtx(): Ctx {
  const world = createWorld();
  const tileMap = new TileMap(mapDataForWave(SEED, FIRST_WAVE));
  const navGrid = new NavGrid(tileMap.width, tileMap.height);
  const deps: RebuildMapDeps = {
    world,
    tileMap,
    navGrid,
    spawnSystem: { setSpawnPoints: vi.fn() } as unknown as SpawnSystem,
    hazardSystem: { reset: vi.fn() } as unknown as HazardSystem,
    brokenLightSparkSystem: { reset: vi.fn() } as unknown as BrokenLightSparkSystem,
    lootContainerSystem: { reset: vi.fn() } as unknown as LootContainerSystem,
    portalInteractionSystem: { reset: vi.fn() } as unknown as PortalInteractionSystem,
  };
  // Wave 1 through the same path the game takes, so the entities exist.
  rebuildMapForWave(deps, SEED, FIRST_WAVE);
  return { deps, world, tileMap, eventBus: new EventBus() };
}

interface FakeContainer {
  children: unknown[];
  addChild: (c: unknown) => void;
  removeChild: (c: unknown) => void;
}

function makeContainer(): FakeContainer {
  const children: unknown[] = [];
  return {
    children,
    addChild: (c: unknown) => { children.push(c); },
    removeChild: (c: unknown) => {
      const i = children.indexOf(c);
      if (i !== -1) children.splice(i, 1);
    },
  };
}

/** Tile coordinates of every sprite currently parented to the container. */
function spriteTiles(container: FakeContainer): string[] {
  return container.children
    .filter((c): c is { x: number; y: number } =>
      typeof (c as { x?: unknown }).x === 'number' && typeof (c as { y?: unknown }).y === 'number')
    .map((c) => `${String(Math.round(c.x / TILE_SIZE))},${String(Math.round(c.y / TILE_SIZE))}`)
    .sort();
}

/** Tile coordinates the store currently holds, one entry per sprite drawn. */
function storeTiles<T extends { tileX: number; tileY: number }>(
  world: World,
  store: ComponentStore<T>,
  spritesPerEntity: number,
): string[] {
  const keys: string[] = [];
  for (const [, c] of world.query(store)) {
    for (let i = 0; i < spritesPerEntity; i++) keys.push(`${String(c.tileX)},${String(c.tileY)}`);
  }
  return keys.sort();
}

describe('map-bound renderers survive a map rebuild (#627)', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('barricade sprites describe the new map, not the old one', () => {
    const ctx = makeCtx();
    const container = makeContainer();
    const renderer = new BarricadeRenderer(container as never, ctx.world, ctx.eventBus);
    const before = spriteTiles(container);
    expect(before).toEqual(storeTiles(ctx.world, BarricadeStore, 1));
    expect(before.length).toBeGreaterThan(0);

    rebuildMapForWave(ctx.deps, SEED, SECOND_WAVE);
    renderer.rebuild({ world: ctx.world, tileMap: ctx.tileMap });

    const after = spriteTiles(container);
    expect(after).toEqual(storeTiles(ctx.world, BarricadeStore, 1));
    // Nothing from the previous layout left parented to the container.
    expect(container.children).toHaveLength(after.length);
    expect(after).not.toEqual(before);
  });

  it('door sprites describe the new map and keep the prompt on top', () => {
    const ctx = makeCtx();
    const container = makeContainer();
    const renderer = new DoorRenderer(container as never, ctx.world, ctx.eventBus);
    // Two display objects per door (glow + panel) plus prompt gfx and label.
    const doorsBefore = storeTiles(ctx.world, DoorStore, 2);
    expect(doorsBefore.length).toBeGreaterThan(0);
    expect(container.children).toHaveLength(doorsBefore.length + 2);

    const promptGfx = container.children[container.children.length - 2];
    const promptLabel = container.children[container.children.length - 1];

    rebuildMapForWave(ctx.deps, SEED, SECOND_WAVE);
    renderer.rebuild({ world: ctx.world, tileMap: ctx.tileMap });

    const doorsAfter = storeTiles(ctx.world, DoorStore, 2);
    expect(container.children).toHaveLength(doorsAfter.length + 2);
    // The prompt has to stay the topmost pair, or it renders under the doors.
    expect(container.children[container.children.length - 2]).toBe(promptGfx);
    expect(container.children[container.children.length - 1]).toBe(promptLabel);
  });

  it('barrel sprites describe the new map, not the old one', () => {
    const ctx = makeCtx();
    const container = makeContainer();
    const renderer = new ExplosiveBarrelRenderer(container as never, ctx.world);
    const before = container.children.length;
    expect(before).toBe([...ctx.world.query(ExplosiveBarrelStore)].length);
    expect(before).toBeGreaterThan(0);

    rebuildMapForWave(ctx.deps, SEED, SECOND_WAVE);
    renderer.rebuild({ world: ctx.world, tileMap: ctx.tileMap });

    expect(container.children).toHaveLength([...ctx.world.query(ExplosiveBarrelStore)].length);
  });

  it('leaves nothing behind across repeated rebuilds', () => {
    const ctx = makeCtx();
    const container = makeContainer();
    const renderer = new BarricadeRenderer(container as never, ctx.world, ctx.eventBus);

    for (const wave of [10, 20, 1, 10]) {
      rebuildMapForWave(ctx.deps, SEED, wave);
      renderer.rebuild({ world: ctx.world, tileMap: ctx.tileMap });
      expect(spriteTiles(container)).toEqual(storeTiles(ctx.world, BarricadeStore, 1));
    }
  });
});

describe('rebuildMapBoundRenderers', () => {
  function fakeRenderer(): MapBoundRenderer & { rebuild: ReturnType<typeof vi.fn> } {
    return { mapBound: true, rebuild: vi.fn() };
  }

  it('rebuilds every marked renderer and passes the context through', () => {
    const a = fakeRenderer();
    const b = fakeRenderer();
    const ctx = { world: {}, tileMap: {} } as unknown as MapRebuildContext;

    const rebuilt = rebuildMapBoundRenderers({ a, b }, ctx);

    expect(a.rebuild).toHaveBeenCalledWith(ctx);
    expect(b.rebuild).toHaveBeenCalledWith(ctx);
    expect(rebuilt).toHaveLength(2);
  });

  it('ignores scene members that are not marked map-bound', () => {
    // A PixiJS object that happens to grow a `rebuild()` must not be swept in,
    // and neither must plain data members of the scene bundle.
    const unmarked = { rebuild: vi.fn() };
    const marked = fakeRenderer();

    const rebuilt = rebuildMapBoundRenderers(
      { unmarked, marked, texts: [], nothing: null, count: 3 },
      {} as unknown as MapRebuildContext,
    );

    expect(unmarked.rebuild).not.toHaveBeenCalled();
    expect(rebuilt).toEqual([marked]);
  });

  it('picks up the real renderers by their marker', () => {
    const ctx = makeCtx();
    const container = makeContainer();
    const scene = {
      barricadeRenderer: new BarricadeRenderer(container as never, ctx.world, ctx.eventBus),
      doorRenderer: new DoorRenderer(container as never, ctx.world, ctx.eventBus),
      explosiveBarrelRenderer: new ExplosiveBarrelRenderer(container as never, ctx.world),
    };

    const rebuilt = rebuildMapBoundRenderers(scene as unknown as Record<string, unknown>, {
      world: ctx.world,
      tileMap: ctx.tileMap,
    });

    // All three used to be invisible to the hook — that was the bug.
    expect(rebuilt).toHaveLength(3);
  });
});

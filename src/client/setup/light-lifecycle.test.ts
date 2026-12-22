// @vitest-environment jsdom
import { LightSourceStore } from '@shared/game/components/light-source';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { World } from '@shared/game/ecs/World';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import type { HazardSystem } from '@shared/game/systems/hazard-system';
import type { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import type { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import type { SpawnSystem } from '@shared/game/systems/spawn-system';
import { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from './create-world';
import { createLightSourceEntities, rebuildMapForWave, type RebuildMapDeps } from './rebuild-map';

/**
 * #612 — light entities used to be created once at client boot and never
 * again. After a theme rotation or "play again" they described the *old*
 * layout: halos in the void, and (since the broken-light hazard of phase 5c)
 * an invisible damage source sitting inside a wall.
 *
 * The assertions below go through the same path the game takes —
 * `rebuildMapForWave` — not through a hand-rolled reimplementation of it.
 */

const SEED = 'AAAAAA';

interface Ctx {
  deps: RebuildMapDeps;
  world: World;
  tileMap: TileMap;
  hazardReset: ReturnType<typeof vi.fn>;
  sparkReset: ReturnType<typeof vi.fn>;
}

function makeCtx(): Ctx {
  const world = createWorld();
  const tileMap = new TileMap(mapDataForWave(SEED, 1));
  const navGrid = new NavGrid(tileMap.width, tileMap.height);
  const hazardReset = vi.fn();
  const sparkReset = vi.fn();
  const deps: RebuildMapDeps = {
    world,
    tileMap,
    navGrid,
    spawnSystem: { setSpawnPoints: vi.fn() } as unknown as SpawnSystem,
    hazardSystem: { reset: hazardReset } as unknown as HazardSystem,
    brokenLightSparkSystem: { reset: sparkReset } as unknown as BrokenLightSparkSystem,
    lootContainerSystem: { reset: vi.fn() } as unknown as LootContainerSystem,
    portalInteractionSystem: { reset: vi.fn() } as unknown as PortalInteractionSystem,
  };
  return { deps, world, tileMap, hazardReset, sparkReset };
}

const tileKey = (x: number, y: number): string => `${String(x)},${String(y)}`;

/** Tile keys of every live light entity, as the systems see them. */
function liveLightTiles(world: World): string[] {
  const keys: string[] = [];
  for (const [, light] of world.query(LightSourceStore)) {
    keys.push(tileKey(light.tileX, light.tileY));
  }
  return keys.sort();
}

/** Tile keys the *current* map declares. */
function mapLightTiles(tileMap: TileMap): string[] {
  return tileMap.lightSources.map((ls) => tileKey(ls.tileX, ls.tileY)).sort();
}

describe('light source lifecycle (#612)', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('creates one entity per declared light source', () => {
    const { world, tileMap } = makeCtx();
    createLightSourceEntities(world, tileMap);

    expect(tileMap.lightSources.length).toBeGreaterThan(0);
    expect(liveLightTiles(world)).toEqual(mapLightTiles(tileMap));
  });

  it('rebuilds lights so they describe the new map, not the old one', () => {
    const ctx = makeCtx();
    createLightSourceEntities(ctx.world, ctx.tileMap);
    const before = liveLightTiles(ctx.world);

    // Wave 20 is the hive theme — a different layout with different lights.
    rebuildMapForWave(ctx.deps, SEED, 20);

    const after = liveLightTiles(ctx.world);
    expect(after).toEqual(mapLightTiles(ctx.tileMap));
    // Guards against a rebuild that silently keeps the old entities alive.
    expect(after).not.toEqual(before);
  });

  it('leaves no light entity behind across repeated rebuilds', () => {
    const ctx = makeCtx();
    createLightSourceEntities(ctx.world, ctx.tileMap);

    for (const wave of [10, 20, 1, 10]) {
      rebuildMapForWave(ctx.deps, SEED, wave);
      expect(liveLightTiles(ctx.world)).toEqual(mapLightTiles(ctx.tileMap));
      // No orphaned components: the store holds exactly the live lights.
      expect(LightSourceStore.size).toBe(ctx.tileMap.lightSources.length);
    }
  });

  it('resets the spark timers, which are keyed by entity id', () => {
    const ctx = makeCtx();
    createLightSourceEntities(ctx.world, ctx.tileMap);

    rebuildMapForWave(ctx.deps, SEED, 10);

    expect(ctx.sparkReset).toHaveBeenCalled();
  });

  it('registers LightSourceStore on the world so destroys clean up', () => {
    const world = createWorld();
    const entity = world.createEntity();
    world.addComponent(entity, LightSourceStore, {
      tileX: 1, tileY: 1, worldX: 48, worldY: 48, radius: 100,
      active: true, interactable: false, type: 'wall_lamp',
      flicker: 0, glowColor: 0, broken: false,
    });

    world.destroyEntity(entity);
    world.update(0);

    expect(LightSourceStore.size).toBe(0);
  });
});

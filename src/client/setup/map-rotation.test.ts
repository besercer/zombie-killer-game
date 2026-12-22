// @vitest-environment jsdom
import { HazardStore } from '@shared/game/components/hazard';
import { ItemStore } from '@shared/game/components/item';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BrokenLightSparkSystem } from '@shared/game/systems/broken-light-spark-system';
import type { HazardSystem } from '@shared/game/systems/hazard-system';
import type { LootContainerSystem } from '@shared/game/systems/loot-container-system';
import type { PortalInteractionSystem } from '@shared/game/systems/portal-interaction-system';
import type { SpawnSystem } from '@shared/game/systems/spawn-system';
import { themeForWave } from '@shared/map/themes';
import { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import deJson from '../i18n/de.json';
import { registerLocale, setLocale } from '../i18n/translator';

import {
  DESCEND_FADE_TO_BLACK_MS,
  DESCEND_FADE_TOTAL_MS,
  maybeRotateMapForWave,
  type MapRotationDeps,
} from './map-rotation';

const SEED = 'AAAAAA';

interface TestContext {
  deps: MapRotationDeps;
  world: World;
  tileMap: TileMap;
  despawnAll: ReturnType<typeof vi.fn>;
  showBanner: ReturnType<typeof vi.fn>;
  clearSpies: Record<string, ReturnType<typeof vi.fn>>;
  onMapRebuilt: ReturnType<typeof vi.fn>;
  hazardReset: ReturnType<typeof vi.fn>;
}

function makeContext(): TestContext {
  const world = new World();
  const tileMap = new TileMap(mapDataForWave(SEED, 1));
  const navGrid = new NavGrid(tileMap.width, tileMap.height);
  const spawnSystem = { setSpawnPoints: vi.fn() } as unknown as SpawnSystem;
  const hazardReset = vi.fn();
  const hazardSystem = { reset: hazardReset } as unknown as HazardSystem;
  const sparkReset = vi.fn();
  const brokenLightSparkSystem = { reset: sparkReset } as unknown as BrokenLightSparkSystem;
  const lootContainerSystem = { reset: vi.fn() } as unknown as LootContainerSystem;
  const portalInteractionSystem = { reset: vi.fn() } as unknown as PortalInteractionSystem;
  const despawnAll = vi.fn();
  const showBanner = vi.fn();
  const onMapRebuilt = vi.fn();
  const clearSpies = {
    bloodDecals: vi.fn(),
    bloodWallDecals: vi.fn(),
    corpseDecals: vi.fn(),
    wallDecals: vi.fn(),
    poisonPuddles: vi.fn(),
  };

  const deps: MapRotationDeps = {
    world,
    tileMap,
    navGrid,
    spawnSystem,
    hazardSystem,
    brokenLightSparkSystem,
    lootContainerSystem,
    portalInteractionSystem,
    onMapRebuilt,
    projectileManager: { despawnAll },
    poisonPuddles: { reset: clearSpies['poisonPuddles'] as () => void },
    visuals: {
      bloodDecals: { clear: clearSpies['bloodDecals'] as () => void },
      bloodWallDecals: { clear: clearSpies['bloodWallDecals'] as () => void },
      corpseDecals: { clear: clearSpies['corpseDecals'] as () => void },
      wallDecals: { clear: clearSpies['wallDecals'] as () => void },
    },
    showBanner,
  };

  return { deps, world, tileMap, despawnAll, showBanner, clearSpies, onMapRebuilt, hazardReset };
}

/** Component stores are module singletons — scrub them between tests. */
function clearStores(): void {
  resetAllComponentStores();
}

describe('maybeRotateMapForWave', () => {
  beforeEach(() => {
    registerLocale('de', deJson);
    setLocale('de');
    clearStores();
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('does nothing while the wave stays in the current theme', () => {
    const ctx = makeContext();
    for (const wave of [1, 2, 5, 9]) {
      expect(maybeRotateMapForWave(ctx.deps, SEED, wave)).toBe(false);
    }
    expect(document.querySelector('.theme-descend-fade')).toBeNull();
    expect(ctx.tileMap.theme).toBe('bunker');
  });

  it('rotates exactly once per theme boundary across waves 1-19', () => {
    const ctx = makeContext();
    let rotations = 0;
    for (let wave = 1; wave <= 19; wave++) {
      if (maybeRotateMapForWave(ctx.deps, SEED, wave)) rotations++;
      vi.advanceTimersByTime(DESCEND_FADE_TOTAL_MS);
    }
    expect(rotations).toBe(1);
    expect(ctx.tileMap.theme).toBe('lab');
  });

  it('rotates again at the hive boundary', () => {
    const ctx = makeContext();
    maybeRotateMapForWave(ctx.deps, SEED, 10);
    vi.advanceTimersByTime(DESCEND_FADE_TOTAL_MS);
    expect(ctx.tileMap.theme).toBe('lab');

    expect(maybeRotateMapForWave(ctx.deps, SEED, 20)).toBe(true);
    vi.advanceTimersByTime(DESCEND_FADE_TOTAL_MS);
    expect(ctx.tileMap.theme).toBe('hive');
  });

  it('swaps the world at the black midpoint of the fade', () => {
    const ctx = makeContext();
    maybeRotateMapForWave(ctx.deps, SEED, 10);

    // Fade overlay is up, but the world has not been touched yet
    expect(document.querySelector('.theme-descend-fade')).not.toBeNull();
    expect(ctx.tileMap.theme).toBe('bunker');

    vi.advanceTimersByTime(DESCEND_FADE_TO_BLACK_MS);
    expect(ctx.tileMap.theme).toBe('lab');
    expect(ctx.onMapRebuilt).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(DESCEND_FADE_TOTAL_MS - DESCEND_FADE_TO_BLACK_MS);
    expect(document.querySelector('.theme-descend-fade')).toBeNull();
  });

  it('ignores a second trigger while a rotation is in flight', () => {
    const ctx = makeContext();
    expect(maybeRotateMapForWave(ctx.deps, SEED, 10)).toBe(true);
    expect(maybeRotateMapForWave(ctx.deps, SEED, 10)).toBe(false);
    vi.advanceTimersByTime(DESCEND_FADE_TOTAL_MS);
    expect(ctx.onMapRebuilt).toHaveBeenCalledTimes(1);
  });

  it('clears transient entities, projectiles, and layout-bound visuals', () => {
    const ctx = makeContext();
    const item = ctx.world.createEntity();
    ctx.world.addComponent(item, ItemStore, { itemType: 'ammo', ttl: 5000 });

    maybeRotateMapForWave(ctx.deps, SEED, 10);
    vi.advanceTimersByTime(DESCEND_FADE_TO_BLACK_MS);

    expect([...ctx.world.query(ItemStore)]).toHaveLength(0);
    expect(ctx.despawnAll).toHaveBeenCalledTimes(1);
    for (const spy of Object.values(ctx.clearSpies)) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
  });

  it('destroys old hazard puddle entities and resets cadence timers on rotation', () => {
    const ctx = makeContext();
    const oldPuddle = ctx.world.createEntity();
    ctx.world.addComponent(oldPuddle, HazardStore, { x: 10, y: 10, radius: 64, dps: 6 });

    maybeRotateMapForWave(ctx.deps, SEED, 10);
    vi.advanceTimersByTime(DESCEND_FADE_TO_BLACK_MS);

    expect(ctx.world.isAlive(oldPuddle)).toBe(false);
    expect(ctx.hazardReset).toHaveBeenCalledTimes(1);
  });

  it('teleports players onto the new spawn', () => {
    const ctx = makeContext();
    const player = ctx.world.createEntity();
    ctx.world.addComponent(player, TransformStore, { x: 33, y: 44, rotation: 0 });
    ctx.world.addComponent(player, PlayerTagStore, { speed: 220 });

    maybeRotateMapForWave(ctx.deps, SEED, 10);
    vi.advanceTimersByTime(DESCEND_FADE_TO_BLACK_MS);

    const transform = ctx.world.getComponent(player, TransformStore);
    expect(transform?.x).toBe(ctx.tileMap.playerSpawn.x);
    expect(transform?.y).toBe(ctx.tileMap.playerSpawn.y);
  });

  it('announces the descent with the localized theme name', () => {
    const ctx = makeContext();
    maybeRotateMapForWave(ctx.deps, SEED, 10);
    vi.advanceTimersByTime(DESCEND_FADE_TO_BLACK_MS);

    expect(ctx.showBanner).toHaveBeenCalledTimes(1);
    const [text] = ctx.showBanner.mock.calls[0] as [string, number];
    expect(themeForWave(10)).toBe('lab');
    expect(text).not.toContain('theme.'); // keys resolved, not echoed
    expect(text).toContain(deJson['theme.lab.name']);
  });
});

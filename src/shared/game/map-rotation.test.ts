import { resetAllComponentStores } from '@shared/game/components/registry';
import { TileMap } from '@shared/map/tile-map';
import { mapDataForWave } from '@shared/maps';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Deployable } from './components/deployable';
import { DeployableStore } from './components/deployable';
import { GrenadeStore } from './components/grenade';
import { ItemStore } from './components/item';
import { PlayerTagStore } from './components/player-tag';
import { TransformStore } from './components/transform';
import { World } from './ecs/World';
import { clearTransientEntities, relocatePlayersToSpawn } from './map-rotation';

/** Component stores are module singletons — scrub them between tests. */
function clearStores(): void {
  resetAllComponentStores();
}

function makeDeployable(): Deployable {
  return {
    deployableType: 'mine', trigger: 'proximity', radius: 80, duration: 0,
    damage: 100, ownerId: 0, fuseTimer: 0, inFlight: false, vx: 0, vy: 0,
    distanceTraveled: 0, maxRange: 300, aliveTimer: 0,
  };
}

function addPlayer(world: World, x: number, y: number): number {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed: 220 });
  return entity;
}

describe('clearTransientEntities', () => {
  let world: World;

  beforeEach(() => {
    clearStores();
    world = new World();
  });

  it('destroys items, grenades, and deployables', () => {
    const item = world.createEntity();
    world.addComponent(item, ItemStore, { itemType: 'ammo', ttl: 5000 });
    const grenade = world.createEntity();
    world.addComponent(grenade, GrenadeStore, {
      vx: 0, vy: 0, distanceTraveled: 0, maxRange: 300, fuseTimer: 1000,
      landed: false, explosionRadius: 100, maxDamage: 80, ownerId: 0,
    });
    const deployable = world.createEntity();
    world.addComponent(deployable, DeployableStore, makeDeployable());

    clearTransientEntities(world);
    world.update(0);

    expect([...world.query(ItemStore)]).toHaveLength(0);
    expect([...world.query(GrenadeStore)]).toHaveLength(0);
    expect([...world.query(DeployableStore)]).toHaveLength(0);
  });

  it('leaves players alive', () => {
    const player = addPlayer(world, 100, 100);
    const item = world.createEntity();
    world.addComponent(item, ItemStore, { itemType: 'medkit', ttl: 5000 });

    clearTransientEntities(world);
    world.update(0);

    expect(world.isAlive(player)).toBe(true);
    expect([...world.query(TransformStore, PlayerTagStore)]).toHaveLength(1);
  });
});

describe('relocatePlayersToSpawn', () => {
  let world: World;
  let tileMap: TileMap;

  beforeEach(() => {
    clearStores();
    world = new World();
    tileMap = new TileMap(mapDataForWave('AAAAAA', 1));
  });

  it('moves a single player exactly onto the spawn', () => {
    const player = addPlayer(world, -500, -500);

    relocatePlayersToSpawn(world, tileMap);

    const transform = world.getComponent(player, TransformStore);
    expect(transform?.x).toBe(tileMap.playerSpawn.x);
    expect(transform?.y).toBe(tileMap.playerSpawn.y);
  });

  it('fans multiple players out on a ring around the spawn', () => {
    addPlayer(world, 0, 0);
    addPlayer(world, 10, 10);
    addPlayer(world, 20, 20);

    relocatePlayersToSpawn(world, tileMap);

    const positions = [...world.query(TransformStore, PlayerTagStore)]
      .map(([, transform]) => ({ x: transform.x, y: transform.y }));

    for (const pos of positions) {
      const dist = Math.hypot(pos.x - tileMap.playerSpawn.x, pos.y - tileMap.playerSpawn.y);
      expect(dist).toBeGreaterThan(0);
      expect(dist).toBeLessThanOrEqual(28 + 1e-9);
    }
    // No two players share a position
    const unique = new Set(positions.map((p) => `${String(p.x)},${String(p.y)}`));
    expect(unique.size).toBe(3);
  });
});

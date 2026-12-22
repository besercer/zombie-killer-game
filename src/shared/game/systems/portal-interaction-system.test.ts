import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TileMap } from '@shared/map/tile-map';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PlayerTagStore } from '../components/player-tag';
import { PortalStore } from '../components/portal';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { EventBus } from '../events/event-bus';

import { PORTAL_COOLDOWN_MS, PortalInteractionSystem } from './portal-interaction-system';

/** 12×6 all-floor map with a solid border, two portal ends far apart. */
function makeTileMap(): TileMap {
  const width = 12;
  const height = 6;
  const terrain: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      row += border ? 'W' : '.';
    }
    terrain.push(row);
  }
  return new TileMap({
    name: 'portal-test',
    theme: 'bunker',
    width,
    height,
    terrain,
    playerSpawn: { x: 1, y: 1 },
    spawnPoints: [],
    barricades: [],
    doors: [],
    explosiveBarrels: [],
    furniture: [],
    rooms: [],
    sectors: [],
    lightSources: [],
    poisonPuddles: [],
    portals: [{ ax: 2, ay: 2, bx: 9, by: 3 }],
  });
}

const centreOf = (tileX: number, tileY: number) => ({
  x: tileX * TILE_SIZE + TILE_SIZE / 2,
  y: tileY * TILE_SIZE + TILE_SIZE / 2,
});

interface Harness {
  world: World;
  bus: EventBus;
  press: (down: boolean) => void;
  tick: (dt?: number) => void;
  player: { x: number; y: number; rotation: number };
  portalEntity: number;
}

function setup(playerAt: { x: number; y: number }): Harness {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(PortalStore);
  world.registerStore(ZombieTagStore);

  const bus = new EventBus();
  let held = false;
  const system = new PortalInteractionSystem(makeTileMap(), () => held, bus);
  world.addSystem(system);

  const portalEntity = world.createEntity();
  world.addComponent(portalEntity, PortalStore, { ax: 2, ay: 2, bx: 9, by: 3, cooldownMs: 0 });

  const playerEntity = world.createEntity();
  const player = { x: playerAt.x, y: playerAt.y, rotation: 0 };
  world.addComponent(playerEntity, TransformStore, player);
  world.addComponent(playerEntity, PlayerTagStore, { isPlayer: true } as never);

  return {
    world,
    bus,
    press: (down: boolean) => {
      held = down;
    },
    tick: (dt = 16) => {
      world.update(dt);
    },
    player,
    portalEntity,
  };
}

describe('PortalInteractionSystem (#596)', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('teleports the player to the far end on a fresh E press', () => {
    const h = setup(centreOf(2, 2));
    h.press(true);
    h.tick();

    expect(h.player).toMatchObject(centreOf(9, 3));
  });

  it('works in both directions', () => {
    const h = setup(centreOf(9, 3));
    h.press(true);
    h.tick();

    expect(h.player).toMatchObject(centreOf(2, 2));
  });

  it('does nothing when the player is out of range', () => {
    // 3 tiles away is 96 px > the 64 px range. This is the fixture that makes
    // the range check falsifiable — placing the player on the pad would pass
    // whether or not the check exists.
    const h = setup(centreOf(5, 2));
    const before = { ...h.player };
    h.press(true);
    h.tick();

    expect(h.player).toMatchObject(before);
  });

  it('ignores a held key — one hop per press', () => {
    const h = setup(centreOf(2, 2));
    h.press(true);
    h.tick();
    const afterFirst = { ...h.player };

    // Still holding. Clear the cooldown so ONLY the edge detection can stop a
    // second hop — otherwise the cooldown would make this pass either way.
    const portal = h.world.getComponent(h.portalEntity, PortalStore);
    if (portal) portal.cooldownMs = 0;
    h.tick();

    expect(h.player).toMatchObject(afterFirst);
  });

  it('blocks the return trip until the shared cooldown expires', () => {
    const h = setup(centreOf(2, 2));
    h.press(true);
    h.tick();
    expect(h.player).toMatchObject(centreOf(9, 3));

    // Release and press again: edge detection is satisfied, so only the cooldown
    // can stop the bounce-back.
    h.press(false);
    h.tick();
    h.press(true);
    h.tick();
    expect(h.player, 'bounced back while on cooldown').toMatchObject(centreOf(9, 3));
  });

  it('allows the trip again once the cooldown has ticked away', () => {
    const h = setup(centreOf(2, 2));
    h.press(true);
    h.tick();
    h.press(false);

    // Cooldown ticks down on input-free frames too.
    h.tick(PORTAL_COOLDOWN_MS);
    h.press(true);
    h.tick();

    expect(h.player).toMatchObject(centreOf(2, 2));
  });

  it('emits portal:used with both ends so a bystander sees where the player went', () => {
    const h = setup(centreOf(2, 2));
    const seen = vi.fn();
    h.bus.on('portal:used', seen);

    h.press(true);
    h.tick();

    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0]?.[0]).toMatchObject({
      x: centreOf(2, 2).x,
      y: centreOf(2, 2).y,
      toX: centreOf(9, 3).x,
      toY: centreOf(9, 3).y,
    });
  });

  it('never teleports a zombie standing on a portal', () => {
    // Zombies ignoring portals is the reason this feature needs no A* change.
    // A zombie sitting exactly on the pad is the fixture that can show a
    // regression — a query widened to TransformStore alone would move it.
    const h = setup(centreOf(5, 2));
    const zombieEntity = h.world.createEntity();
    const zombie = { ...centreOf(2, 2), rotation: 0 };
    h.world.addComponent(zombieEntity, TransformStore, zombie);
    h.world.addComponent(zombieEntity, ZombieTagStore, { zombieType: 'standard' } as never);

    h.press(true);
    h.tick();

    expect(zombie).toMatchObject(centreOf(2, 2));
  });
});

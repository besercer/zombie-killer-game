// @vitest-environment jsdom
import { resetAllComponentStores } from '@shared/game/components/registry';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { generateMap } from '@shared/map/map-generator';
import { TileMap } from '@shared/map/tile-map';
import type { GameStateSnapshot, SnapshotEffect } from '@shared/network/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StateSync } from './state-sync';

/**
 * #610 — in multiplayer, a teammate's grenade, a pickup or a spark produced no
 * feedback at all on the other clients: multiplayer relays no events, and these
 * leave no state behind for the client to derive them from.
 *
 * The replay side of the effect channel (ADR-0017). Asserted through
 * `applySnapshot`, the path the socket listener actually takes.
 */

function makeSnapshot(tick: number, effects?: SnapshotEffect[]): GameStateSnapshot {
  return {
    tick,
    lastProcessedInput: {},
    gameState: 'IN_GAME',
    wave: {
      waveNumber: 1, waveState: 'ACTIVE', zombiesRemaining: 0,
      zombiesTotal: 0, prepTimeLeft: 0, isBossWave: false,
    },
    players: [], zombies: [], projectiles: [], barricades: [], grenades: [],
    ...(effects ? { effects } : {}),
  };
}

describe('server effect replay (#610)', () => {
  let world: World;
  let bus: EventBus;
  let sync: StateSync;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    bus = new EventBus();
    const tileMap = new TileMap(generateMap(1337));
    sync = new StateSync(world, 'p1', bus, tileMap, new NavGrid(tileMap.width, tileMap.height));
  });

  it('replays each effect kind as its local event', () => {
    const seen: string[] = [];
    for (const name of [
      'explosion:visual', 'grenade:exploded', 'item:picked',
      'light:sparked', 'deployable:triggered', 'deployable:distract',
    ] as const) {
      bus.on(name, () => { seen.push(name); });
    }

    sync.applySnapshot(makeSnapshot(1, [
      { kind: 'explosion', x: 1, y: 1, r: 100 },
      { kind: 'blast', x: 2, y: 2, r: 90 },
      { kind: 'pickup', x: 3, y: 3, id: 'medkit', by: 5 },
      { kind: 'spark', x: 4, y: 4, r: 40 },
      { kind: 'trap', x: 5, y: 5, r: 80, id: 'mine' },
      { kind: 'distract', x: 6, y: 6, r: 200 },
    ]));

    expect(seen).toEqual([
      'explosion:visual', 'grenade:exploded', 'item:picked',
      'light:sparked', 'deployable:triggered', 'deployable:distract',
    ]);
  });

  it('carries position, radius and the pickup discriminator through', () => {
    const blast = vi.fn();
    const pickup = vi.fn();
    bus.on('grenade:exploded', blast);
    bus.on('item:picked', pickup);

    sync.applySnapshot(makeSnapshot(1, [
      { kind: 'blast', x: 320, y: 480, r: 140 },
      { kind: 'pickup', x: 64, y: 96, id: 'coins', by: 12 },
    ]));

    expect(blast).toHaveBeenCalledWith({ x: 320, y: 480, radius: 140 });
    expect(pickup).toHaveBeenCalledWith(
      expect.objectContaining({ x: 64, y: 96, itemType: 'coins', playerEntityId: 12 }),
    );
  });

  it('replays a given tick only once — a duplicated snapshot must not bang twice', () => {
    const blast = vi.fn();
    bus.on('grenade:exploded', blast);
    const snapshot = makeSnapshot(7, [{ kind: 'blast', x: 1, y: 1, r: 50 }]);

    sync.applySnapshot(snapshot);
    sync.applySnapshot(snapshot);

    expect(blast).toHaveBeenCalledTimes(1);
  });

  it('ignores a snapshot that arrives out of order', () => {
    const blast = vi.fn();
    bus.on('grenade:exploded', blast);

    sync.applySnapshot(makeSnapshot(10, [{ kind: 'blast', x: 1, y: 1, r: 50 }]));
    sync.applySnapshot(makeSnapshot(9, [{ kind: 'blast', x: 2, y: 2, r: 50 }]));

    expect(blast).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the snapshot carries no effects key', () => {
    const blast = vi.fn();
    bus.on('grenade:exploded', blast);

    sync.applySnapshot(makeSnapshot(1));

    expect(blast).not.toHaveBeenCalled();
  });

  it('accepts effects again after reset — a new session restarts the tick counter', () => {
    const blast = vi.fn();
    bus.on('grenade:exploded', blast);

    sync.applySnapshot(makeSnapshot(500, [{ kind: 'blast', x: 1, y: 1, r: 50 }]));
    sync.reset();
    sync.applySnapshot(makeSnapshot(3, [{ kind: 'blast', x: 1, y: 1, r: 50 }]));

    expect(blast).toHaveBeenCalledTimes(2);
  });
});

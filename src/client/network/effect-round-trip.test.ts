// @vitest-environment jsdom
import { RELAYED_EFFECT_EVENTS, ServerEffectCollector } from '@server/game/server-effect-collector';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { generateMap } from '@shared/map/map-generator';
import { TileMap } from '@shared/map/tile-map';
import type { GameStateSnapshot, SnapshotEffect, SnapshotEffectKind } from '@shared/network/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StateSync } from './state-sync';

/**
 * The guard `RELAYED_EFFECT_KINDS` promised and never had.
 *
 * The effect channel has two halves in two files: the server collector decides
 * which EventBus events become a `SnapshotEffect`, and the client switch decides
 * which kinds become an event again. Nothing connected them. A kind added on one
 * side compiled clean on the other and did nothing — the client switch has no
 * `default`, and the export whose comment advertised "used by the round-trip
 * guard test" was dead code.
 *
 * So this asserts the property itself, in both directions, for every kind in the
 * union — not for a hand-kept list that would drift the same way.
 */

/** Minimal snapshot carrying exactly the given effects. */
function snapshotWith(tick: number, effects: SnapshotEffect[]): GameStateSnapshot {
  return {
    tick,
    lastProcessedInput: {},
    gameState: 'IN_GAME',
    wave: {
      waveNumber: 1, waveState: 'ACTIVE', zombiesRemaining: 0,
      zombiesTotal: 0, prepTimeLeft: 0, isBossWave: false,
    },
    players: [], zombies: [], projectiles: [], barricades: [], grenades: [],
    effects,
  };
}

/** A StateSync wired to the given bus, as the socket listener builds it. */
function syncFor(bus: EventBus): StateSync {
  const world = new World();
  const tileMap = new TileMap(generateMap(1337));
  return new StateSync(world, 'p1', bus, tileMap, new NavGrid(tileMap.width, tileMap.height));
}

/** One representative effect per kind, with every field that kind uses. */
const SAMPLES: Record<SnapshotEffectKind, SnapshotEffect> = {
  explosion: { kind: 'explosion', x: 10, y: 20, r: 64 },
  blast: { kind: 'blast', x: 30, y: 40, r: 96 },
  pickup: { kind: 'pickup', x: 50, y: 60, id: 'ammo', by: 7 },
  spark: { kind: 'spark', x: 70, y: 80, r: 32 },
  trap: { kind: 'trap', x: 90, y: 100, r: 48, id: 'mine' },
  distract: { kind: 'distract', x: 110, y: 120, r: 200 },
  portal: { kind: 'portal', x: 130, y: 140, x2: 400, y2: 300 },
};

describe('effect channel round trip (ADR-0017)', () => {
  beforeEach(() => {
    resetAllComponentStores();
  });

  it('covers every kind in the union with a sample', () => {
    // Guards the fixture itself: a kind added to the union without a sample here
    // would silently skip both directions below.
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(RELAYED_EFFECT_EVENTS).sort());
  });

  it('replays every kind as its declared event on the client', () => {
    const missing: string[] = [];
    for (const [kind, eventName] of Object.entries(RELAYED_EFFECT_EVENTS)) {
      const bus = new EventBus();
      const seen = vi.fn();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- event name comes from the map under test
      bus.on(eventName as any, seen);

      syncFor(bus).applySnapshot(snapshotWith(1, [SAMPLES[kind as SnapshotEffectKind]]));

      if (seen.mock.calls.length !== 1) missing.push(`${kind} -> ${eventName}`);
    }
    expect(missing, `kinds the client does not replay: ${missing.join(', ')}`).toEqual([]);
  });

  it('produces every kind on the server from its declared event', () => {
    // The other direction: a kind in the union that no server event can create
    // is either dead or a forgotten subscription.
    const bus = new EventBus();
    const collector = new ServerEffectCollector(bus);

    // Fire one of each source event with a payload broad enough for all of them.
    const payload = {
      x: 1, y: 2, radius: 3, itemType: 'ammo', playerEntityId: 4,
      type: 'mine', duration: 0, entityId: 5, toX: 500, toY: 600,
    };
    for (const eventName of Object.values(RELAYED_EFFECT_EVENTS)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same reason as above
      bus.emit(eventName as any, payload as any);
    }

    const produced = new Set(collector.pending.map((e) => e.kind));
    const missing = Object.keys(RELAYED_EFFECT_EVENTS).filter((k) => !produced.has(k as SnapshotEffectKind));
    expect(missing, `kinds no server event produces: ${missing.join(', ')}`).toEqual([]);
  });

  it('carries the portal exit through to the client event', () => {
    // The field-level check: `x2`/`y2` were added for portals, and dropping them
    // in transit would still fire the event — just at the wrong place, with the
    // exit flash landing on the entrance.
    const bus = new EventBus();
    const seen = vi.fn();
    bus.on('portal:used', seen);

    syncFor(bus).applySnapshot(snapshotWith(1, [SAMPLES.portal]));

    expect(seen.mock.calls[0]?.[0]).toMatchObject({ x: 130, y: 140, toX: 400, toY: 300 });
  });
});

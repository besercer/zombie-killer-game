import { EventBus } from '@shared/game/events/event-bus';
import { EFFECT_MERGE_DIST, MAX_SNAPSHOT_EFFECTS } from '@shared/network/protocol';
import { beforeEach, describe, expect, it } from 'vitest';

import { ServerEffectCollector } from './server-effect-collector';

describe('ServerEffectCollector (#610)', () => {
  let bus: EventBus;
  let collector: ServerEffectCollector;

  beforeEach(() => {
    bus = new EventBus();
    collector = new ServerEffectCollector(bus);
  });

  it('maps each subscribed event to its effect kind', () => {
    bus.emit('explosion:visual', { x: 10, y: 20, radius: 100 });
    bus.emit('grenade:exploded', { x: 30, y: 40, radius: 90 });
    bus.emit('item:picked', { entityId: 7, itemType: 'medkit', playerEntityId: 3, x: 50, y: 60 });
    bus.emit('light:sparked', { x: 70, y: 80, radius: 40 });
    bus.emit('deployable:triggered', { type: 'mine', x: 90, y: 100, radius: 80 });
    bus.emit('deployable:distract', { x: 110, y: 120, radius: 200, duration: 3000 });

    expect(collector.pending.map((e) => e.kind)).toEqual([
      'explosion', 'blast', 'pickup', 'spark', 'trap', 'distract',
    ]);
    const pickup = collector.pending.find((e) => e.kind === 'pickup');
    expect(pickup).toMatchObject({ x: 50, y: 60, id: 'medkit', by: 3 });
  });

  it('does not relay barrel:exploded — the same barrel already sends a blast', () => {
    bus.emit('barrel:exploded', { x: 10, y: 10, radius: 120, entityId: 1 });
    expect(collector.pending).toHaveLength(0);
  });

  it('reading pending twice yields the same effects (getSnapshot is side-effect free)', () => {
    bus.emit('grenade:exploded', { x: 1, y: 2, radius: 50 });

    const first = [...collector.pending];
    const second = [...collector.pending];

    expect(first).toEqual(second);
    expect(second).toHaveLength(1);
  });

  it('flush is what clears — not reading', () => {
    bus.emit('grenade:exploded', { x: 1, y: 2, radius: 50 });
    expect(collector.pending).toHaveLength(1);

    collector.flush();

    expect(collector.pending).toHaveLength(0);
  });

  it('merges same kind and id within the merge distance, keeping the larger radius', () => {
    bus.emit('grenade:exploded', { x: 100, y: 100, radius: 60 });
    bus.emit('grenade:exploded', { x: 100 + EFFECT_MERGE_DIST - 1, y: 100, radius: 140 });

    expect(collector.pending).toHaveLength(1);
    expect(collector.pending[0]?.r).toBe(140);
  });

  it('keeps effects apart beyond the merge distance', () => {
    bus.emit('grenade:exploded', { x: 100, y: 100, radius: 60 });
    bus.emit('grenade:exploded', { x: 100 + EFFECT_MERGE_DIST + 1, y: 100, radius: 60 });

    expect(collector.pending).toHaveLength(2);
  });

  it('does not merge different ids of the same kind', () => {
    bus.emit('deployable:triggered', { type: 'mine', x: 100, y: 100, radius: 80 });
    bus.emit('deployable:triggered', { type: 'banana', x: 100, y: 100, radius: 80 });

    expect(collector.pending).toHaveLength(2);
  });

  it('caps at MAX_SNAPSHOT_EFFECTS and drops the newest, keeping the causal first', () => {
    // Spread far enough apart that nothing merges.
    for (let i = 0; i < MAX_SNAPSHOT_EFFECTS + 10; i++) {
      bus.emit('explosion:visual', { x: i * 200, y: 0, radius: 10 + i });
    }

    expect(collector.pending).toHaveLength(MAX_SNAPSHOT_EFFECTS);
    // First event survives; the overflow at the end is what was dropped.
    expect(collector.pending[0]?.x).toBe(0);
    expect(collector.pending.at(-1)?.x).toBe((MAX_SNAPSHOT_EFFECTS - 1) * 200);
  });

  it('reset clears everything', () => {
    bus.emit('grenade:exploded', { x: 1, y: 2, radius: 50 });
    collector.reset();
    expect(collector.pending).toHaveLength(0);
  });
});

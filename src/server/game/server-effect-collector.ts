import type { EventBus } from '@shared/game/events/event-bus';
import {
  EFFECT_MERGE_DIST,
  MAX_SNAPSHOT_EFFECTS,
  type SnapshotEffect,
  type SnapshotEffectKind,
} from '@shared/network/protocol';

/**
 * Collects one-off presentation effects for the next snapshot.
 *
 * Multiplayer relays no gameplay events. Everything with state that survives a
 * snapshot is derived client-side; what has no state has to be carried, and this
 * is the carrier. See ADR-0017.
 *
 * **`pending` is a read, `flush()` is the write.** `getSnapshot()` must stay free
 * of side effects — the balance simulation calls it several times per tick, and a
 * consuming getter would hand the effects to whichever call happened to come
 * first and starve the rest. The tick loop flushes explicitly, once, after the
 * snapshot has gone out.
 */
export class ServerEffectCollector {
  private effects: SnapshotEffect[] = [];

  constructor(eventBus: EventBus) {
    eventBus.on('explosion:visual', ({ x, y, radius }) => {
      this.add({ kind: 'explosion', x, y, r: radius });
    });
    eventBus.on('grenade:exploded', ({ x, y, radius }) => {
      this.add({ kind: 'blast', x, y, r: radius });
    });
    eventBus.on('item:picked', ({ x, y, itemType, playerEntityId }) => {
      this.add({ kind: 'pickup', x, y, id: itemType, by: playerEntityId });
    });
    eventBus.on('light:sparked', ({ x, y, radius }) => {
      this.add({ kind: 'spark', x, y, r: radius });
    });
    eventBus.on('deployable:triggered', ({ type, x, y, radius }) => {
      this.add({ kind: 'trap', x, y, r: radius, id: type });
    });
    eventBus.on('deployable:distract', ({ x, y, radius }) => {
      this.add({ kind: 'distract', x, y, r: radius });
    });
    eventBus.on('portal:used', ({ x, y, toX, toY }) => {
      // Both ends travel: the flash at the exit is how a teammate sees where the
      // player reappeared. `by` stays unset — the arriving player is already
      // visible at the exit in the same snapshot.
      this.add({ kind: 'portal', x, y, x2: toX, y2: toY });
    });

    // Deliberately NOT subscribed: 'barrel:exploded'. The same barrel already
    // emits 'grenade:exploded' at the same position, so relaying both would
    // double every barrel's particles and its screen shake.
  }

  /** Effects gathered since the last flush. Never mutates — safe to call twice. */
  get pending(): readonly SnapshotEffect[] {
    return this.effects;
  }

  /** Drop the collected effects. Called once per broadcast, after the snapshot. */
  flush(): void {
    if (this.effects.length > 0) this.effects = [];
  }

  /** Clear everything — map rotation and teardown. */
  reset(): void {
    this.effects = [];
  }

  private add(effect: SnapshotEffect): void {
    if (this.mergeInto(effect)) return;

    // Overflow drops the newest, not the oldest: the event that caused the
    // cascade is the one the player needs to see.
    if (this.effects.length >= MAX_SNAPSHOT_EFFECTS) return;
    this.effects.push(effect);
  }

  /**
   * Fold an effect into a near-identical neighbour, keeping the larger radius.
   * A shotgun blast into a barrel cluster otherwise sends a dozen rings that
   * land on top of each other.
   */
  private mergeInto(effect: SnapshotEffect): boolean {
    for (const existing of this.effects) {
      if (existing.kind !== effect.kind) continue;
      if (existing.id !== effect.id) continue;
      const dx = existing.x - effect.x;
      const dy = existing.y - effect.y;
      if (dx * dx + dy * dy > EFFECT_MERGE_DIST * EFFECT_MERGE_DIST) continue;
      if ((effect.r ?? 0) > (existing.r ?? 0)) existing.r = effect.r;
      return true;
    }
    return false;
  }
}

/**
 * Every kind this collector can produce, paired with the EventBus event the
 * client must re-emit for it.
 *
 * This used to be a bare list of kinds whose doc comment claimed it was "used by
 * the round-trip guard test" — a test that did not exist, so the export was dead
 * and a new kind could be added on the server while the client silently ignored
 * it. `effect-round-trip.test.ts` now consumes this and fails if a kind is
 * missing on either side.
 */
export const RELAYED_EFFECT_EVENTS: Readonly<Record<SnapshotEffectKind, string>> = {
  explosion: 'explosion:visual',
  blast: 'grenade:exploded',
  pickup: 'item:picked',
  spark: 'light:sparked',
  trap: 'deployable:triggered',
  distract: 'deployable:distract',
  portal: 'portal:used',
};

/** Kinds the client knows how to replay — derived, so it cannot drift. */
export const RELAYED_EFFECT_KINDS: readonly SnapshotEffectKind[] =
  Object.keys(RELAYED_EFFECT_EVENTS) as SnapshotEffectKind[];

import type { EntityId } from '../../types/entity';
import type { GameState, WaveState } from '../../types/game-state';

/** All game events with their payloads. */
interface GameEvents {
  'shot:fired': { pellets: number; x: number; y: number; angle: number; weaponType: string; ownerEntityId?: EntityId };
  'weapon:reloadStart': { reloadTimeMs: number };
  'projectile:hit': { damage: number; x: number; y: number; ownerEntityId?: EntityId; isMelee?: boolean; angle?: number };
  /**
   * `countsTowardWave` is false for zombies added on top of the wave budget
   * (splitter spawnlings, boss summons) — the wave counter must ignore them (#611).
   * Absent means "counts", so synthesized MP deaths behave like before.
   */
  'zombie:died': { entityId: EntityId; lootValue: number; x: number; y: number; zombieType?: string; countsTowardWave?: boolean };
  'explosion:visual': { x: number; y: number; radius: number };
  'grenade:exploded': { x: number; y: number; radius: number };
  'barricade:stateChanged': { entityId: EntityId; tileX: number; tileY: number; destroyed: boolean };
  'wave:stateChanged': { newState: WaveState; waveNumber: number };
  /**
   * Mid-wave horde surge. `warning` announces it, `started` begins the surge,
   * `ended` releases the pressure. In MP this is synthesized in state-sync from
   * the snapshot's `WaveInfo.hordePhase` — there is no event relay.
   */
  'wave:hordeEvent': { phase: 'warning' | 'started' | 'ended'; waveNumber: number };
  'game:stateChanged': { newState: GameState; prevState: GameState };
  'entity:died': { entityId: EntityId };
  /** Fired when a player enters downed state (HP reached 0). */
  'player:downed': { entityId: EntityId; playerId: string; x: number; y: number };
  /** Fired when a downed player is successfully revived by a teammate. */
  'player:revived': { entityId: EntityId; playerId: string; reviverEntityId: EntityId; x: number; y: number };
  /** Fired when a downed player's down timer expires — permanent death for this wave. */
  'player:permanentDeath': { entityId: EntityId; playerId: string };
  /** Fired when a player switches to a different weapon slot. */
  'weapon:switched': { weaponType: string };
  /** Fired when an item spawns on the map. */
  'item:spawned': { entityId: EntityId; itemType: string; x: number; y: number };
  /** Fired when a player picks up an item. */
  'item:picked': { entityId: EntityId; itemType: string; playerEntityId: EntityId; x: number; y: number };
  /** Fired when a boss zombie spawns on the map. */
  'boss:spawned': { entityId: EntityId; bossType: string; x: number; y: number };
  /** Fired when a boss zombie is killed. */
  'boss:died': { entityId: EntityId; bossType: string; lootValue: number; x: number; y: number };
  /** Fired when a boss starts Ground Slam windup. */
  'boss:slamStart': { entityId: EntityId; x: number; y: number; radius: number };
  /** Fired when a boss Ground Slam hits. */
  'boss:slamImpact': { entityId: EntityId; x: number; y: number; radius: number };
  /** Fired when a boss starts Charge windup. */
  'boss:chargeStart': { entityId: EntityId; x: number; y: number; vx: number; vy: number };
  /** Fired when a boss enters permanent enrage. */
  'boss:enraged': { entityId: EntityId };
  /** Fired when a necromancer summons minions. */
  'boss:summon': { entityId: EntityId; x: number; y: number; count: number };
  /** Fired when a necromancer fires a shadow bolt. */
  'boss:bolt': { entityId: EntityId; x: number; y: number; angle: number };
  /** Fired when a necromancer phase-shifts. */
  'boss:phaseShift': { entityId: EntityId; fromX: number; fromY: number; toX: number; toY: number };
  /** Fired when the Hive Mind transitions to a new phase. */
  'boss:phaseChange': { entityId: EntityId; phase: number; x: number; y: number };
  /** Fired when the Hive Mind begins tentacle windup — positions are the telegraphed spawn points. */
  'boss:tentacleWindup': { entityId: EntityId; positions: { x: number; y: number; radius: number }[] };
  /** Fired when telegraphed tentacles actually emerge from the ground. */
  'boss:tentacleSpawn': { entityId: EntityId; count: number };
  /** Fired when a screamer buffs the horde around it (+speed for a few seconds). */
  'zombie:screamed': { entityId: EntityId; x: number; y: number; radius: number };
  /** Fired when a deployable trap triggers (banana slip, firecracker pop). */
  'deployable:triggered': { type: string; x: number; y: number; radius: number };
  /** Fired when a firecracker emits a distraction pulse. */
  'deployable:distract': { x: number; y: number; radius: number; duration: number };
  /**
   * A broken ceiling light discharges — small environmental hazard pulse.
   * Deliberately its own event: reusing `deployable:distract` would make broken
   * lights start luring zombies the moment anything wires zombie attraction to
   * that event, which is precisely what its name invites.
   */
  'light:sparked': { x: number; y: number; radius: number };
  /** Fired when an explosive barrel detonates. */
  'barrel:exploded': { entityId: EntityId; x: number; y: number; radius: number };
  /** Fired when a player toggles an interactable light source. */
  'light:toggled': { entityId: EntityId; tileX: number; tileY: number; active: boolean };
  /**
   * Fired when the local player takes damage (detected via snapshot delta in MP,
   * or direct system event in SP). Used to trigger vignette flash + gore effects.
   */
  'player:damaged': { amount: number };
  /** Fired when a projectile hits a wall tile. Triggers ricochet VFX + audio. */
  'projectile:wallHit': { x: number; y: number; angle: number };
  /** Fired when a door opens or closes. Renderer + NavGrid consumers update on this. */
  'door:stateChanged': { entityId: EntityId; tileX: number; tileY: number; isOpen: boolean };
  /** A lootable container was emptied — drives sound, particles and the opened visual (#597). */
  'container:looted': { entityId: EntityId; furnitureType: string; tileX: number; tileY: number; x: number; y: number };
  /**
   * A player took a portal (#596). `x`/`y` is the departure point and `toX`/`toY`
   * the arrival, so both ends can flash — that is what tells a bystander where
   * the player went.
   */
  'portal:used': { entityId: EntityId; x: number; y: number; toX: number; toY: number };
  /** Fired when a zombie damages a closed door (for audio/VFX). */
  'door:damaged': { entityId: EntityId; tileX: number; tileY: number; currentHp: number; maxHp: number };
  /** Fired when a door is destroyed (forced open by zombies). */
  'door:destroyed': { entityId: EntityId; tileX: number; tileY: number };
  /** Fired when the active weather visual changes ('rain'/'storm') or clears (undefined). */
  'weather:changed': { kind: 'rain' | 'storm' | undefined; waveNumber: number };
}

type EventHandler<T> = (data: T) => void;

/**
 * Typed, synchronous event bus for decoupled system communication.
 *
 * - Handlers run synchronously in the same tick
 * - Multiple handlers per event
 * - Type-safe event names and payloads
 *
 * @see ADR-0006
 */
export class EventBus {
  private handlers = new Map<string, EventHandler<never>[]>();

  /** Subscribe to an event. Returns an unsubscribe function. */
  on<K extends keyof GameEvents>(event: K, handler: EventHandler<GameEvents[K]>): () => void {
    const list = this.handlers.get(event);
    if (list) {
      list.push(handler as EventHandler<never>);
    } else {
      this.handlers.set(event, [handler as EventHandler<never>]);
    }
    return () => { this.off(event, handler); };
  }

  /** Unsubscribe a specific handler. */
  off<K extends keyof GameEvents>(event: K, handler: EventHandler<GameEvents[K]>): void {
    const list = this.handlers.get(event);
    if (!list) return;
    const idx = list.indexOf(handler as EventHandler<never>);
    if (idx >= 0) {
      list.splice(idx, 1);
    }
  }

  /** Emit an event synchronously to all subscribers. */
  emit<K extends keyof GameEvents>(event: K, data: GameEvents[K]): void {
    const list = this.handlers.get(event);
    if (!list || list.length === 0) return;
    for (let i = 0; i < list.length; i++) {
      (list[i] as EventHandler<GameEvents[K]>)(data);
    }
  }

  /** Remove all handlers (useful for cleanup between games). */
  clear(): void {
    this.handlers.clear();
  }

  /** Number of handlers for a given event (for testing). */
  listenerCount(event: keyof GameEvents): number {
    return this.handlers.get(event)?.length ?? 0;
  }
}

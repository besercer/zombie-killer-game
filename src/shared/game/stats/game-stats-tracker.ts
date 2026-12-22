/**
 * In-game stats tracker — collects per-player performance data
 * via EventBus subscriptions.
 *
 * Works on both client (singleplayer) and server (multiplayer).
 * Stats are accumulated in-memory and read out at game-over.
 */

import type { EntityId } from '../../types/entity';
import type { EventBus } from '../events/event-bus';

interface PlayerGameStats {
  kills: number;
  bossesKilled: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  deaths: number;
  revives: number;
  waveReached: number;
  durationMs: number;
}

function createEmptyStats(): PlayerGameStats {
  return {
    kills: 0,
    bossesKilled: 0,
    shotsFired: 0,
    shotsHit: 0,
    damageDealt: 0,
    deaths: 0,
    revives: 0,
    waveReached: 0,
    durationMs: 0,
  };
}

/**
 * Tracks per-player game stats via EventBus events.
 *
 * Uses an entityId → playerId mapping to attribute events
 * to the correct player.
 */
export class GameStatsTracker {
  private stats = new Map<string, PlayerGameStats>();
  private entityToPlayer = new Map<EntityId, string>();
  private unsubscribers: (() => void)[] = [];
  private startTime = 0;
  private currentWave = 1;

  /** Register a player for tracking. */
  registerPlayer(playerId: string, entityId: EntityId): void {
    this.stats.set(playerId, createEmptyStats());
    this.entityToPlayer.set(entityId, playerId);
  }

  /** Remove a player from tracking (disconnect). Stats are kept. */
  unregisterEntity(entityId: EntityId): void {
    this.entityToPlayer.delete(entityId);
  }

  /** Subscribe to EventBus events for stat tracking. */
  subscribe(eventBus: EventBus): void {
    this.startTime = Date.now();

    this.unsubscribers.push(
      eventBus.on('shot:fired', (data) => {
        if (data.ownerEntityId === undefined) return;
        const playerId = this.entityToPlayer.get(data.ownerEntityId);
        if (!playerId) return;
        const s = this.stats.get(playerId);
        if (s) {
          s.shotsFired += data.pellets;
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('projectile:hit', (data) => {
        if (data.ownerEntityId === undefined) return;
        const playerId = this.entityToPlayer.get(data.ownerEntityId);
        if (!playerId) return;
        const s = this.stats.get(playerId);
        if (s) {
          s.shotsHit++;
          s.damageDealt += data.damage;
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('zombie:died', (data) => {
        // Award kill to all players (simplified — same as server-game-instance)
        void data;
        for (const s of this.stats.values()) {
          s.kills++;
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('boss:died', (data) => {
        void data;
        for (const s of this.stats.values()) {
          s.bossesKilled++;
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('player:downed', (data) => {
        const s = this.stats.get(data.playerId);
        if (s) {
          s.deaths++;
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('player:revived', (data) => {
        // Credit the reviver
        const reviverId = this.entityToPlayer.get(data.reviverEntityId);
        if (reviverId) {
          const s = this.stats.get(reviverId);
          if (s) {
            s.revives++;
          }
        }
      }),
    );

    this.unsubscribers.push(
      eventBus.on('wave:stateChanged', (data) => {
        this.currentWave = data.waveNumber;
      }),
    );
  }

  /** Get stats for a specific player. */
  getStats(playerId: string): PlayerGameStats | undefined {
    const s = this.stats.get(playerId);
    if (!s) return undefined;

    // Update duration and wave on read
    s.durationMs = Date.now() - this.startTime;
    s.waveReached = this.currentWave;
    return { ...s };
  }

  /** Get stats for all tracked players. */
  getAllStats(): Map<string, PlayerGameStats> {
    const now = Date.now();
    const result = new Map<string, PlayerGameStats>();

    for (const [playerId, s] of this.stats) {
      result.set(playerId, {
        ...s,
        durationMs: now - this.startTime,
        waveReached: this.currentWave,
      });
    }

    return result;
  }

  /** Calculate accuracy for a player (0-1, 0 if no shots). */
  getAccuracy(playerId: string): number {
    const s = this.stats.get(playerId);
    if (!s || s.shotsFired === 0) return 0;
    return s.shotsHit / s.shotsFired;
  }

  /** Unsubscribe from all events and reset state. */
  destroy(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.stats.clear();
    this.entityToPlayer.clear();
  }
}

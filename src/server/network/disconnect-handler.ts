import { DISCONNECT_GRACE_MS } from '../../shared/network/protocol';
import type { ServerGameInstance } from '../game/server-game-instance';

/** Callback invoked when a player's grace period expires and they are removed. */
type PlayerRemovedCallback = (playerId: string) => void;

/**
 * Manages disconnect grace periods for in-game players.
 *
 * When a player disconnects during an active game, their entity is kept alive
 * for DISCONNECT_GRACE_MS (5 s). If they reconnect in time their timeout is
 * cancelled; otherwise they are permanently removed and the callback fires.
 */
export class DisconnectHandler {
  /** Active grace-period timers keyed by playerId. */
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();

  /**
   * Start (or restart) the grace-period timer for a player.
   *
   * @param playerId  The disconnecting player.
   * @param gameInstance  The authoritative game instance owning the player entity.
   * @param onRemoved  Called after the grace period expires with the removed playerId.
   */
  startGrace(
    playerId: string,
    gameInstance: ServerGameInstance,
    onRemoved: PlayerRemovedCallback,
  ): void {
    // Cancel any existing timer for this player (restart on re-disconnect)
    this.cancel(playerId);

    const timer = setTimeout(() => {
      this.pending.delete(playerId);
      gameInstance.removePlayer(playerId);
      onRemoved(playerId);
    }, DISCONNECT_GRACE_MS);

    this.pending.set(playerId, timer);
  }

  /**
   * Cancel an active grace-period timer (player reconnected in time).
   * Returns true if a timer was cancelled, false if none was pending.
   */
  cancel(playerId: string): boolean {
    const timer = this.pending.get(playerId);
    if (timer === undefined) return false;
    clearTimeout(timer);
    this.pending.delete(playerId);
    return true;
  }

  /** Whether a grace-period is currently active for the given player. */
  isPending(playerId: string): boolean {
    return this.pending.has(playerId);
  }

  /** Cancel all active timers (call on game destroy). */
  cancelAll(): void {
    for (const timer of this.pending.values()) {
      clearTimeout(timer);
    }
    this.pending.clear();
  }

  /** Number of active grace-period timers. */
  get pendingCount(): number {
    return this.pending.size;
  }
}

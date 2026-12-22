import { createLogger } from '../logger';

const log = createLogger('afk');

/** Time (ms) before a player receives an AFK warning. */
export const AFK_WARNING_MS = 120_000; // 2 minutes

/** Time (ms) before an AFK player is kicked. */
export const AFK_KICK_MS = 180_000; // 3 minutes

type AfkCallback = (playerId: string) => void;

/**
 * Tracks player activity in a game room and fires callbacks
 * when players are idle too long.
 *
 * - Warning after AFK_WARNING_MS of inactivity
 * - Kick after AFK_KICK_MS of inactivity
 * - Host-specific AFK triggers host migration callback
 */
export class AfkTracker {
  private readonly lastActivity = new Map<string, number>();
  private hostId: string | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private onWarning: AfkCallback | null = null;
  private onKick: AfkCallback | null = null;
  private onHostAfk: AfkCallback | null = null;
  private warned = new Set<string>();

  /** Set the current host player ID (for host-specific AFK handling). */
  setHost(hostId: string): void {
    this.hostId = hostId;
  }

  /** Register AFK event callbacks. */
  setCallbacks(
    onWarning: AfkCallback,
    onKick: AfkCallback,
    onHostAfk: AfkCallback,
  ): void {
    this.onWarning = onWarning;
    this.onKick = onKick;
    this.onHostAfk = onHostAfk;
  }

  /** Begin tracking a player. */
  addPlayer(playerId: string): void {
    this.lastActivity.set(playerId, Date.now());
  }

  /** Remove a player from tracking. */
  removePlayer(playerId: string): void {
    this.lastActivity.delete(playerId);
    this.warned.delete(playerId);
  }

  /** Record activity for a player (resets their AFK timer). */
  recordActivity(playerId: string): void {
    this.lastActivity.set(playerId, Date.now());
    this.warned.delete(playerId);
  }

  /** Start the periodic AFK check (runs every 10s). */
  start(): void {
    if (this.intervalId) return;
    this.intervalId = setInterval(() => { this.check(); }, 10_000);
  }

  /** Stop tracking and clear all state. */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.lastActivity.clear();
    this.warned.clear();
  }

  private check(): void {
    const now = Date.now();
    for (const [playerId, lastTime] of this.lastActivity) {
      const idle = now - lastTime;

      if (idle >= AFK_KICK_MS) {
        log.info(`Kicking AFK player ${playerId} (idle ${String(Math.round(idle / 1000))}s)`);
        this.onKick?.(playerId);
        this.removePlayer(playerId);
      } else if (idle >= AFK_WARNING_MS && !this.warned.has(playerId)) {
        log.info(`AFK warning for player ${playerId}`);
        this.warned.add(playerId);
        this.onWarning?.(playerId);

        // Host-specific: trigger migration if host is AFK
        if (playerId === this.hostId) {
          this.onHostAfk?.(playerId);
        }
      }
    }
  }
}

import { io, Socket } from 'socket.io-client';

import type { InputMessage } from '../../shared/network/protocol';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/network/socket-events';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Interval between automated ping measurements (ms). */
const PING_INTERVAL_MS = 2000;

/**
 * Client-side connection manager for multiplayer.
 *
 * Wraps Socket.IO with typed events and reconnection handling.
 * Does NOT auto-connect — call connect() explicitly.
 */
export class ConnectionManager {
  private socket: GameSocket | null = null;
  private _playerId: string | null = null;
  private _connected = false;
  private _ping = -1;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disconnectListeners: Array<(reason: string) => void> = [];

  /** Whether the socket is currently connected. */
  get connected(): boolean {
    return this._connected;
  }

  /** Server-assigned player ID (available after 'connected' event). */
  get playerId(): string | null {
    return this._playerId;
  }

  /** The underlying typed socket (null if not connected). */
  get raw(): GameSocket | null {
    return this.socket;
  }

  /**
   * Last measured round-trip ping in milliseconds.
   * Returns -1 when not connected or before the first measurement.
   */
  get ping(): number {
    return this._ping;
  }

  /** Connect to the game server. */
  connect(url?: string): GameSocket {
    if (this.socket) return this.socket;

    const serverUrl = url ?? window.location.origin;
    this.socket = io(serverUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      timeout: 10000,
    });

    this.socket.on('connected', (data) => {
      this._playerId = data.playerId;
      this._connected = true;
    });

    this.socket.on('connect', () => {
      this._connected = true;
      this.startPingLoop();
    });

    this.socket.on('disconnect', (reason) => {
      this._connected = false;
      this._ping = -1;
      this.stopPingLoop();
      for (const listener of this.disconnectListeners) {
        listener(reason);
      }
    });

    return this.socket;
  }

  /** Register a listener for socket disconnect events. Returns unsubscribe function. */
  onDisconnect(listener: (reason: string) => void): () => void {
    this.disconnectListeners.push(listener);
    return () => {
      const idx = this.disconnectListeners.indexOf(listener);
      if (idx >= 0) this.disconnectListeners.splice(idx, 1);
    };
  }

  /** Send player input to server. */
  sendInput(input: InputMessage): void {
    this.socket?.emit('input', input);
  }

  /** Create a lobby room. */
  createRoom(nickname: string, isPublic = false): void {
    this.socket?.emit('lobby:create', { nickname, isPublic });
  }

  /** Request the list of public rooms from the server. */
  listPublicRooms(): void {
    this.socket?.emit('lobby:listPublic');
  }

  /** Join an existing room. */
  joinRoom(nickname: string, roomCode: string): void {
    this.socket?.emit('lobby:join', { nickname, roomCode });
  }

  /** Toggle ready state. */
  toggleReady(): void {
    this.socket?.emit('lobby:ready');
  }

  /** Select a player color in the lobby. */
  selectColor(colorIndex: number): void {
    this.socket?.emit('lobby:colorSelect', colorIndex);
  }

  /** Select a character class in the lobby. */
  selectClass(classId: string): void {
    this.socket?.emit('lobby:classSelect', classId);
  }

  /** Host starts the game. */
  startGame(difficulty?: string): void {
    this.socket?.emit('lobby:start', difficulty ? { difficulty } : undefined);
  }

  /** Leave current room. */
  leaveRoom(): void {
    this.socket?.emit('lobby:leave');
  }

  /** Disconnect from server. */
  disconnect(): void {
    this.stopPingLoop();
    this.socket?.disconnect();
    this.socket = null;
    this._playerId = null;
    this._connected = false;
    this._ping = -1;
  }

  // ── Private: Ping measurement ──

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = setInterval(() => {
      this.measurePing();
    }, PING_INTERVAL_MS);
    // Measure immediately on connect
    this.measurePing();
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private measurePing(): void {
    if (!this.socket?.connected) return;
    const start = performance.now();
    // Socket.IO's built-in volatile emit round-trip via the server's `ping` event
    this.socket.volatile.emit('input', {
      seq: -1,
      keys: [],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    });
    // Approximate: measure the time between now and when the next server
    // snapshot arrives (rough RTT). For a simpler approach we use the
    // Socket.IO internal ping latency when available.
    const rawPing = (this.socket as unknown as { _pingMs?: number })._pingMs;
    if (typeof rawPing === 'number' && rawPing > 0) {
      this._ping = rawPing;
    } else {
      // Fallback: stamp the difference when the next event arrives
      const handler = (): void => {
        this._ping = Math.round(performance.now() - start);
        this.socket?.off('state', handler);
      };
      this.socket.once('state', handler);
    }
  }
}

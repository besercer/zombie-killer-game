import type { ConnectionManager } from './connection';
import type { StateSync } from './state-sync';

/**
 * Tracks client-side multiplayer network state.
 * Wraps the ConnectionManager + active StateSync session.
 */
export class NetworkState {
  readonly connection: ConnectionManager;
  stateSync: StateSync | null = null;
  lastServerWaveState: string | null = null;

  constructor(connection: ConnectionManager) {
    this.connection = connection;
  }

  /** Start a multiplayer session with the given StateSync. */
  startSession(stateSync: StateSync): void {
    this.stateSync = stateSync;
    this.lastServerWaveState = null;
  }

  /** Stop the current multiplayer session. */
  stopSession(): void {
    this.stateSync = null;
    this.lastServerWaveState = null;
  }

  /** Whether a multiplayer session is currently active. */
  get isMultiplayer(): boolean {
    return this.stateSync !== null;
  }
}

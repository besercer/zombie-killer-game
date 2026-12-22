/**
 * Typed Socket.IO event maps for type-safe emit/on.
 *
 * Usage (server):
 *   const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);
 *
 * Usage (client):
 *   const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(...);
 */

import type { MapThemeId } from '@shared/map/themes';

import type {
  GameOverPayload,
  GameStartPayload,
  GameStateSnapshot,
  HostMigratedPayload,
  InputMessage,
  LobbyState,
  PlayerJoinedPayload,
  PlayerLeftPayload,
  PublicRoom,
} from './protocol';

/** Events the client sends to the server. */
export interface ClientToServerEvents {
  /** Per-tick player input. */
  'input': (data: InputMessage) => void;

  /** Create a new lobby room. */
  'lobby:create': (data: { nickname: string; isPublic?: boolean }) => void;

  /** Join an existing room by code. */
  'lobby:join': (data: { nickname: string; roomCode: string }) => void;

  /** Toggle ready state in lobby. */
  'lobby:ready': () => void;

  /** Select a player color in the lobby (index 0-9). */
  'lobby:colorSelect': (colorIndex: number) => void;

  /** Select a character class in the lobby. */
  'lobby:classSelect': (classId: string) => void;

  /** Host starts the game (requires all players ready). */
  'lobby:start': (options?: { difficulty?: string }) => void;

  /** Leave the current lobby. */
  'lobby:leave': () => void;

  /** Request the list of public rooms. */
  'lobby:listPublic': () => void;

  /** Join a room as a spectator (no input, view-only). */
  'lobby:spectate': (data: { roomCode: string; nickname: string }) => void;

  /** Spectator sends a ping/marker to all players in the room. */
  'spectator:ping': (data: { x: number; y: number }) => void;
}

/** Events the server sends to clients. */
export interface ServerToClientEvents {
  /** Authoritative game state snapshot (20Hz). */
  'state': (data: GameStateSnapshot) => void;

  /** Lobby state update (player list, ready status, etc.). */
  'lobby:update': (data: LobbyState) => void;

  /** Game is starting — all clients should init the game world. */
  'game:start': (data: GameStartPayload) => void;

  /** Game over — final stats. */
  'game:over': (data: GameOverPayload) => void;

  /** A player joined the room. */
  'player:joined': (data: PlayerJoinedPayload) => void;

  /** A player left the room. */
  'player:left': (data: PlayerLeftPayload) => void;

  /** Host has been migrated to a new player. */
  'host:migrated': (data: HostMigratedPayload) => void;

  /** Connection confirmed with assigned player ID. */
  'connected': (data: { playerId: string }) => void;

  /** List of joinable public rooms. */
  'lobby:publicRooms': (data: PublicRoom[]) => void;

  /** Current spectator count in the room changed. */
  'spectator:count': (count: number) => void;

  /** A spectator joined the room. */
  'spectator:joined': (data: { nickname: string }) => void;

  /** A spectator left the room. */
  'spectator:left': (data: { nickname: string }) => void;

  /** A spectator placed a ping marker. */
  'spectator:ping': (data: { x: number; y: number; nickname: string }) => void;

  /** AFK warning — player will be kicked for inactivity soon. */
  'afk:warning': (data: { secondsLeft: number }) => void;

  /** AFK kick — player was removed for inactivity. */
  'afk:kicked': () => void;

  /** Server-side error message. */
  'error': (data: { code: string; message: string }) => void;

  /** Per-player prestige XP grant after a game (authenticated players only). */
  'progression:update': (data: ProgressionUpdatePayload) => void;

  /**
   * The descent moved to a new theme — clients must rebuild the map.
   * Deliberately carries no map data: everyone derives the identical layout
   * from (seed code, wave) via mapDataForWave.
   */
  'map:rotate': (data: MapRotatePayload) => void;
}

/** Payload for the 'map:rotate' event. */
export interface MapRotatePayload {
  /** Wave whose map is now active. */
  wave: number;
  /** Theme of the new map (informational — clients derive it themselves). */
  theme: MapThemeId;
}

/** Payload for the per-player 'progression:update' event. */
export interface ProgressionUpdatePayload {
  xpGained: number;
  totalXp: number;
  rank: { index: number; id: string; xpRequired: number };
  nextRankXp: number | null;
  rankUp: boolean;
  newUnlocks: { type: 'color'; id: number }[];
}

/** Server-internal events (between Socket.IO server instances, if scaled). */
export interface InterServerEvents {
  ping: () => void;
}

/** Data attached to each socket. */
export interface SocketData {
  playerId: string;
  nickname: string;
  roomId: string | null;
  /** Authenticated user ID (null for guest connections). */
  userId: number | null;
}

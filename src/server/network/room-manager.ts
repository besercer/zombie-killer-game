import { randomBytes } from 'node:crypto';

import type { LobbyPlayer, LobbyState, PublicRoom } from '../../shared/network/protocol';
import { MAX_PLAYERS, MAX_SPECTATORS, ROOM_CODE_LENGTH } from '../../shared/network/protocol';

type RoomState = 'waiting' | 'starting' | 'in_game';

export interface Room {
  id: string;
  code: string;
  players: Map<string, LobbyPlayer>;
  hostId: string;
  state: RoomState;
  createdAt: number;
  isPublic: boolean;
  /** Map of spectatorId -> nickname */
  spectators: Map<string, string>;
}

/**
 * Manages multiplayer rooms (lobbies).
 *
 * - Create/join/leave rooms
 * - Ready state tracking
 * - Auto-cleanup of empty rooms
 */
export class RoomManager {
  private rooms = new Map<string, Room>();
  private playerToRoom = new Map<string, string>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private cleanupIntervalMs = 30_000) {}

  /** Start the auto-cleanup timer for empty rooms. */
  startCleanup(): void {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setInterval(() => {
      this.removeEmptyRooms();
    }, this.cleanupIntervalMs);
  }

  /** Stop the auto-cleanup timer. */
  stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  /** Create a new room. Returns the room or null if player is already in a room. */
  createRoom(playerId: string, nickname: string, isPublic = false): Room | null {
    if (this.playerToRoom.has(playerId)) return null;

    const code = this.generateUniqueCode();
    const id = code; // Use code as room ID for simplicity

    const player: LobbyPlayer = {
      playerId,
      nickname,
      colorIndex: 0,
      classId: 'soldier',
      isReady: false,
      isHost: true,
    };

    const room: Room = {
      id,
      code,
      players: new Map([[playerId, player]]),
      hostId: playerId,
      state: 'waiting',
      createdAt: Date.now(),
      isPublic,
      spectators: new Map(),
    };

    this.rooms.set(id, room);
    this.playerToRoom.set(playerId, id);
    return room;
  }

  /** Join an existing room by code. Returns the room or null. */
  joinRoom(playerId: string, nickname: string, roomCode: string): Room | null {
    if (this.playerToRoom.has(playerId)) return null;

    const room = this.rooms.get(roomCode);
    if (!room) return null;
    if (room.state !== 'waiting') return null;
    if (room.players.size >= MAX_PLAYERS) return null;

    const player: LobbyPlayer = {
      playerId,
      nickname,
      colorIndex: this.nextAvailableColor(room),
      classId: 'soldier',
      isReady: false,
      isHost: false,
    };

    room.players.set(playerId, player);
    this.playerToRoom.set(playerId, room.id);
    return room;
  }

  /** Remove a player from their room. Returns the room (or null if room was deleted). */
  leaveRoom(playerId: string): Room | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) {
      this.playerToRoom.delete(playerId);
      return null;
    }

    room.players.delete(playerId);
    this.playerToRoom.delete(playerId);

    // Room empty → remove it
    if (room.players.size === 0) {
      this.rooms.delete(roomId);
      return null;
    }

    // Host left → migrate to next player
    if (room.hostId === playerId) {
      const nextPlayer = room.players.values().next().value;
      if (nextPlayer) {
        room.hostId = nextPlayer.playerId;
        nextPlayer.isHost = true;
      }
    }

    return room;
  }

  /** Toggle a player's ready state. Returns updated room or null. */
  toggleReady(playerId: string): Room | null {
    const room = this.getPlayerRoom(playerId);
    if (!room) return null;

    const player = room.players.get(playerId);
    if (!player) return null;

    player.isReady = !player.isReady;
    return room;
  }

  /** Check if all players are ready (host excluded from ready requirement). */
  canStart(room: Room): boolean {
    if (room.players.size < 1) return false;
    for (const [id, player] of room.players) {
      if (id === room.hostId) continue;
      if (!player.isReady) return false;
    }
    return true;
  }

  /** Get the room a player is in. */
  getPlayerRoom(playerId: string): Room | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    return this.rooms.get(roomId) ?? null;
  }

  /** Get room by code. */
  getRoomByCode(code: string): Room | null {
    return this.rooms.get(code) ?? null;
  }

  /** Convert a Room to the serializable LobbyState. */
  toLobbyState(room: Room): LobbyState {
    return {
      roomId: room.id,
      roomCode: room.code,
      players: Array.from(room.players.values()),
      maxPlayers: MAX_PLAYERS,
      canStart: this.canStart(room),
      spectatorCount: room.spectators.size,
    };
  }

  /** Get all joinable public rooms. */
  getPublicRooms(): PublicRoom[] {
    const result: PublicRoom[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic) continue;
      if (room.state !== 'waiting') continue;
      if (room.players.size >= MAX_PLAYERS) continue;
      const host = room.players.get(room.hostId);
      result.push({
        code: room.code,
        hostNickname: host?.nickname ?? 'Unknown',
        playerCount: room.players.size,
        maxPlayers: MAX_PLAYERS,
        spectatorCount: room.spectators.size,
      });
    }
    return result;
  }

  /** Add a spectator to a room. Returns the room or null if not found / at spectator limit. */
  addSpectator(roomCode: string, spectatorId: string, nickname: string): Room | null {
    const room = this.getRoomByCode(roomCode);
    if (!room) return null;
    if (room.spectators.size >= MAX_SPECTATORS) return null;
    room.spectators.set(spectatorId, nickname);
    this.playerToRoom.set(spectatorId, room.id);
    return room;
  }

  /** Remove a spectator from their room. Returns the room or null if not found. */
  removeSpectator(spectatorId: string): Room | null {
    const roomId = this.playerToRoom.get(spectatorId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) return null;
    room.spectators.delete(spectatorId);
    this.playerToRoom.delete(spectatorId);
    return room;
  }

  /** Whether a socket ID is a spectator (not a player). */
  isSpectator(socketId: string): boolean {
    const roomId = this.playerToRoom.get(socketId);
    if (!roomId) return false;
    const room = this.rooms.get(roomId);
    return room?.spectators.has(socketId) ?? false;
  }

  /** Get the room a spectator is watching. */
  getSpectatorRoom(spectatorId: string): Room | null {
    const roomId = this.playerToRoom.get(spectatorId);
    return roomId ? (this.rooms.get(roomId) ?? null) : null;
  }

  /** Get total number of active rooms. */
  get roomCount(): number {
    return this.rooms.size;
  }

  /** Remove all empty or stale rooms. */
  private removeEmptyRooms(): void {
    for (const [id, room] of this.rooms) {
      if (room.players.size === 0) {
        this.rooms.delete(id);
      }
    }
  }

  /** Change a player's color. Returns the room or null if color is taken. */
  selectColor(playerId: string, colorIndex: number): Room | null {
    const room = this.getPlayerRoom(playerId);
    if (!room) return null;

    const player = room.players.get(playerId);
    if (!player) return null;

    // Check if color is already taken by another player
    for (const [id, p] of room.players) {
      if (id !== playerId && p.colorIndex === colorIndex) return null;
    }

    player.colorIndex = colorIndex;
    return room;
  }

  /** Change a player's character class. Returns the room or null if player not found. */
  selectClass(playerId: string, classId: string): Room | null {
    const room = this.getPlayerRoom(playerId);
    if (!room) return null;

    const player = room.players.get(playerId);
    if (!player) return null;

    player.classId = classId;
    return room;
  }

  /** Find the lowest color index not used by any player in the room. */
  private nextAvailableColor(room: Room): number {
    const used = new Set<number>();
    for (const p of room.players.values()) {
      used.add(p.colorIndex);
    }
    for (let i = 0; i < 10; i++) {
      if (!used.has(i)) return i;
    }
    return room.players.size;
  }

  /** Generate a unique 6-character alphanumeric room code. */
  private generateUniqueCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No 0/O/1/I to avoid confusion
    let code: string;
    let attempts = 0;
    do {
      const bytes = randomBytes(ROOM_CODE_LENGTH);
      code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        const byte = bytes[i] ?? 0;
        code += chars[byte % chars.length] ?? 'A';
      }
      attempts++;
    } while (this.rooms.has(code) && attempts < 100);
    return code;
  }
}

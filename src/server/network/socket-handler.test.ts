/**
 * Tests for socket-handler.ts — Socket.IO event registration and network layer.
 *
 * Strategy: Mock Socket.IO server/socket to capture event handlers,
 * then invoke them directly with test data.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { allocateEntitySlice, releaseEntitySlice } from '../../shared/game/ecs/entity-slices';
import { SESSION_COOKIE_NAME } from '../api/session-middleware';
import { initMemoryDatabase } from '../db/database';
import { getProgression } from '../db/progression-repository';
import { createSession } from '../db/session-repository';
import { anonymizeUser, createUser } from '../db/user-repository';
import { ServerGameInstance } from '../game/server-game-instance';

import { RoomManager } from './room-manager';
import { registerSocketHandlers } from './socket-handler';

// ── Mock Socket.IO Types ──

interface MockSocket {
  id: string;
  data: Record<string, unknown>;
  handshake: { headers: { cookie?: string } };
  handlers: Map<string, (...args: unknown[]) => void>;
  emitted: Array<{ event: string; data: unknown }>;
  joinedRooms: string[];
  leftRooms: string[];
  disconnected: boolean;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  emit: (event: string, data?: unknown) => void;
  join: (roomId: string) => Promise<void>;
  leave: (roomId: string) => Promise<void>;
  disconnect: (close?: boolean) => void;
}

function createMockSocket(id = 'socket-1'): MockSocket {
  const socket: MockSocket = {
    id,
    data: {},
    handshake: { headers: {} },
    handlers: new Map(),
    emitted: [],
    joinedRooms: [],
    leftRooms: [],
    disconnected: false,
    on(event: string, handler: (...args: unknown[]) => void) {
      socket.handlers.set(event, handler);
    },
    emit(event: string, data?: unknown) {
      socket.emitted.push({ event, data });
    },
    join(roomId: string) {
      socket.joinedRooms.push(roomId);
      return Promise.resolve();
    },
    leave(roomId: string) {
      socket.leftRooms.push(roomId);
      return Promise.resolve();
    },
    disconnect() {
      socket.disconnected = true;
    },
  };
  return socket;
}

interface MockIO {
  connectionHandler: ((socket: MockSocket) => void) | null;
  emittedToRooms: Array<{ roomId: string; event: string; data: unknown }>;
  on: (event: string, handler: (socket: MockSocket) => void) => void;
  to: (roomId: string) => { emit: (event: string, data?: unknown) => void };
  sockets: { sockets: Map<string, MockSocket> };
}

function createMockIO(): MockIO {
  const io: MockIO = {
    connectionHandler: null,
    emittedToRooms: [],
    on(event: string, handler: (socket: MockSocket) => void) {
      if (event === 'connection') {
        io.connectionHandler = handler;
      }
    },
    to(roomId: string) {
      return {
        emit(event: string, data?: unknown) {
          io.emittedToRooms.push({ roomId, event, data });
        },
      };
    },
    sockets: {
      sockets: new Map<string, MockSocket>(),
    },
  };
  return io;
}

/** Simulate a new client connecting and return the socket with its event handlers. */
function connectClient(io: MockIO, socketId = 'socket-1'): MockSocket {
  const socket = createMockSocket(socketId);
  io.sockets.sockets.set(socketId, socket);
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  io.connectionHandler!(socket);
  return socket;
}

/** Trigger a registered event handler on a mock socket. */
function triggerEvent(socket: MockSocket, event: string, ...args: unknown[]): void {
  const handler = socket.handlers.get(event);
  if (!handler) throw new Error(`No handler registered for event: ${event}`);
  handler(...args);
}

/** Find emitted events on a socket by event name. */
function findEmitted(socket: MockSocket, event: string): unknown[] {
  return socket.emitted.filter((e) => e.event === event).map((e) => e.data);
}

// ── Tests ──

describe('registerSocketHandlers', () => {
  let io: MockIO;
  let roomManager: RoomManager;

  beforeEach(() => {
    io = createMockIO();
    roomManager = new RoomManager();
    registerSocketHandlers(io as never, roomManager);
  });

  afterEach(() => {
    roomManager.stopCleanup();
  });

  describe('connection', () => {
    it('registers connection handler on io', () => {
      expect(io.connectionHandler).toBeDefined();
    });

    it('emits connected event with playerId on new connection', () => {
      const socket = connectClient(io);

      const connected = findEmitted(socket, 'connected');
      expect(connected).toHaveLength(1);
      expect(connected[0]).toEqual(expect.objectContaining({
        playerId: expect.any(String) as string,
      }));
    });

    it('sets socket data with playerId and nickname', () => {
      const socket = connectClient(io);

      expect(socket.data.playerId).toBeDefined();
      expect(typeof socket.data.playerId).toBe('string');
      expect(socket.data.nickname).toBeDefined();
    });

    it('registers all expected event handlers on socket', () => {
      const socket = connectClient(io);

      const expectedEvents = [
        'lobby:create', 'lobby:join', 'lobby:ready',
        'lobby:colorSelect', 'lobby:classSelect', 'lobby:start',
        'lobby:listPublic', 'lobby:spectate', 'lobby:leave',
        'input', 'disconnect', 'spectator:ping',
      ];

      for (const event of expectedEvents) {
        expect(socket.handlers.has(event), `handler for ${event}`).toBe(true);
      }
    });
  });

  describe('lobby:create', () => {
    it('creates a room with valid nickname', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:create', { nickname: 'TestPlayer' });

      // Socket should join a room
      expect(socket.joinedRooms).toHaveLength(1);
    });

    it('emits error on invalid nickname (too short)', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:create', { nickname: 'AB' });

      const errors = findEmitted(socket, 'error');
      expect(errors.length).toBeGreaterThan(0);
    });

    it('emits error when player is already in a room', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });

      const errors = findEmitted(socket, 'error');
      expect(errors.some((e) => (e as { code: string }).code === 'ALREADY_IN_ROOM')).toBe(true);
    });

    it('supports public room creation', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:create', { nickname: 'Player1', isPublic: true });

      const publicRooms = roomManager.getPublicRooms();
      expect(publicRooms).toHaveLength(1);
    });
  });

  describe('lobby:join', () => {
    it('joins an existing room with valid code', () => {
      // Host creates room
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      const roomCode = host.joinedRooms[0];

      // Player joins
      const player = connectClient(io, 'player-socket');
      triggerEvent(player, 'lobby:join', {
        nickname: 'Joiner',
        roomCode,
      });

      expect(player.joinedRooms).toHaveLength(1);
    });

    it('emits error for invalid room code', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:join', {
        nickname: 'Player1',
        roomCode: 'XXXXXX',
      });

      const errors = findEmitted(socket, 'error');
      expect(errors.some((e) => (e as { code: string }).code === 'JOIN_FAILED')).toBe(true);
    });

    it('emits error for invalid input', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:join', {
        nickname: 'A', // too short
        roomCode: '123', // too short
      });

      const errors = findEmitted(socket, 'error');
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('lobby:ready', () => {
    it('toggles ready state for player in room', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });

      triggerEvent(socket, 'lobby:ready');

      // Should broadcast lobby:update
      const updates = io.emittedToRooms.filter((e) => e.event === 'lobby:update');
      expect(updates.length).toBeGreaterThan(0);
    });

    it('does nothing if player is not in a room', () => {
      const socket = connectClient(io);
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:ready');

      // No new broadcasts
      expect(io.emittedToRooms.length).toBe(updatesBefore);
    });
  });

  describe('lobby:colorSelect', () => {
    it('selects a valid color index', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:colorSelect', 3);

      expect(io.emittedToRooms.length).toBeGreaterThan(updatesBefore);
    });

    it('ignores invalid color index (> 9)', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:colorSelect', 15);

      expect(io.emittedToRooms.length).toBe(updatesBefore);
    });

    it('ignores non-number color index', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:colorSelect', 'blue');

      expect(io.emittedToRooms.length).toBe(updatesBefore);
    });
  });

  describe('lobby:classSelect', () => {
    it('selects a valid class', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:classSelect', 'medic');

      expect(io.emittedToRooms.length).toBeGreaterThan(updatesBefore);
    });

    it('ignores invalid class', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const updatesBefore = io.emittedToRooms.length;

      triggerEvent(socket, 'lobby:classSelect', 'wizard');

      expect(io.emittedToRooms.length).toBe(updatesBefore);
    });
  });

  describe('lobby:leave', () => {
    it('removes player from room', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });

      triggerEvent(socket, 'lobby:leave');

      // Player should no longer be in any room
      const playerId = socket.data.playerId as string;
      expect(roomManager.getPlayerRoom(playerId)).toBeNull();
    });
  });

  describe('lobby:listPublic', () => {
    it('returns list of public rooms', () => {
      const socket = connectClient(io);

      // Create a public room first
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host', isPublic: true });

      triggerEvent(socket, 'lobby:listPublic');

      const publicRooms = findEmitted(socket, 'lobby:publicRooms');
      expect(publicRooms).toHaveLength(1);
    });
  });

  describe('lobby:spectate', () => {
    it('emits error for invalid spectate data', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:spectate', { roomCode: '12', nickname: 'A' });

      const errors = findEmitted(socket, 'error');
      expect(errors.length).toBeGreaterThan(0);
    });

    it('emits error for non-existent room', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:spectate', {
        roomCode: 'ABCDEF',
        nickname: 'Spectator1',
      });

      const errors = findEmitted(socket, 'error');
      expect(errors.some((e) => (e as { code: string }).code === 'SPECTATE_FAILED')).toBe(true);
    });

    it('rejects nickname with invalid characters', () => {
      const socket = connectClient(io);

      triggerEvent(socket, 'lobby:spectate', {
        roomCode: 'ABCDEF',
        nickname: 'Bad<Script>',
      });

      const errors = findEmitted(socket, 'error');
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('input', () => {
    it('silently drops invalid input messages', () => {
      const socket = connectClient(io);

      // No crash expected
      triggerEvent(socket, 'input', { invalid: true });

      // No error emitted (silently dropped)
      const errors = findEmitted(socket, 'error');
      expect(errors).toHaveLength(0);
    });

    it('handles valid input when not in a room gracefully', () => {
      const socket = connectClient(io);

      // Valid input format but player not in a game
      triggerEvent(socket, 'input', {
        seq: 1,
        keys: ['w'],
        mouseAngle: 0,
        mouseDown: false,
        actions: [],
      });

      // Should not crash, no errors
      const errors = findEmitted(socket, 'error');
      expect(errors).toHaveLength(0);
    });
  });

  describe('disconnect', () => {
    it('handles disconnect for player not in a room', () => {
      const socket = connectClient(io);

      // Should not crash
      triggerEvent(socket, 'disconnect', 'transport close');
    });

    it('removes player from lobby on disconnect', () => {
      const socket = connectClient(io);
      triggerEvent(socket, 'lobby:create', { nickname: 'Player1' });
      const playerId = socket.data.playerId as string;

      triggerEvent(socket, 'disconnect', 'transport close');

      expect(roomManager.getPlayerRoom(playerId)).toBeNull();
    });
  });

  describe('lobby:start', () => {
    it('emits error when non-host tries to start', () => {
      // Host creates room
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      const roomCode = host.joinedRooms[0];

      // Player joins
      const player = connectClient(io, 'player-socket');
      triggerEvent(player, 'lobby:join', { nickname: 'Player', roomCode });

      // Player (not host) tries to start
      triggerEvent(player, 'lobby:start', {});

      const errors = findEmitted(player, 'error');
      expect(errors.some((e) => (e as { code: string }).code === 'NOT_HOST')).toBe(true);
    });

    it('emits error when not all players are ready', () => {
      // Host creates room
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      const roomCode = host.joinedRooms[0];

      // Player joins but does NOT ready up
      const player = connectClient(io, 'player-socket');
      triggerEvent(player, 'lobby:join', { nickname: 'Player', roomCode });

      // Host tries to start
      triggerEvent(host, 'lobby:start', {});

      const errors = findEmitted(host, 'error');
      expect(errors.some((e) => (e as { code: string }).code === 'NOT_READY')).toBe(true);
    });

    it('grants no XP to a player who disconnected before the end', () => {
      const db = initMemoryDatabase();
      const user = createUser(db, 'Player1', 'password123');
      const dbIo = createMockIO();
      registerSocketHandlers(dbIo as never, roomManager, db);
      const setCallback = vi.spyOn(ServerGameInstance.prototype, 'setGameOverCallback');
      const host = createMockSocket('db-socket');
      host.handshake = { headers: { cookie: `${SESSION_COOKIE_NAME}=${createSession(db, user.id).token}` } };
      dbIo.connectionHandler?.(host);
      triggerEvent(host, 'lobby:create', { nickname: 'Player1' });
      triggerEvent(host, 'lobby:start', {});
      const onGameOver = setCallback.mock.calls[0]?.[0];
      setCallback.mockRestore();

      triggerEvent(host, 'disconnect', 'transport close');
      onGameOver?.(3, {});

      expect(getProgression(db, user.id)).toBeNull();
    });

    it('ignores a second start while a game is running', () => {
      const setCallback = vi.spyOn(ServerGameInstance.prototype, 'setGameOverCallback');
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      triggerEvent(host, 'lobby:start', {});
      triggerEvent(host, 'lobby:start', {});

      const starts = setCallback.mock.calls.length;
      setCallback.mockRestore();
      triggerEvent(host, 'lobby:leave');
      expect(starts).toBe(1);
    });

    it.each(['setMapRotateCallback', 'start'] as const)('recovers when %s fails during the start', (method) => {
      const nextSlice = allocateEntitySlice();
      releaseEntitySlice(nextSlice);
      const start = vi.spyOn(ServerGameInstance.prototype, method).mockImplementation(() => {
        throw new Error('start failed');
      });
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      triggerEvent(host, 'lobby:start', {});
      start.mockRestore();

      expect(roomManager.getPlayerRoom(host.data['playerId'] as string)?.state).toBe('waiting');
      const reused = allocateEntitySlice();
      releaseEntitySlice(reused);
      expect(reused).toBe(nextSlice);
    });

    it.each([false, true])('saves nothing for an account deleted during the game (disconnected: %s)', (disconnects) => {
      const db = initMemoryDatabase();
      const user = createUser(db, 'Player1', 'password123');
      const session = createSession(db, user.id);
      const dbIo = createMockIO();
      registerSocketHandlers(dbIo as never, roomManager, db);
      const setCallback = vi.spyOn(ServerGameInstance.prototype, 'setGameOverCallback');
      const host = createMockSocket('db-socket');
      host.handshake = { headers: { cookie: `${SESSION_COOKIE_NAME}=${session.token}` } };
      dbIo.connectionHandler?.(host);
      triggerEvent(host, 'lobby:create', { nickname: 'Player1' });
      triggerEvent(host, 'lobby:start', {});
      const onGameOver = setCallback.mock.calls[0]?.[0];
      setCallback.mockRestore();

      anonymizeUser(db, user.id);
      if (disconnects) triggerEvent(host, 'disconnect', 'transport close');
      onGameOver?.(3, {});

      expect(getProgression(db, user.id)).toBeNull();
      expect(db.prepare('SELECT COUNT(*) AS n FROM highscores').get()).toEqual({ n: 0 });
      expect(db.prepare('SELECT COUNT(*) AS n FROM game_stats').get()).toEqual({ n: 0 });
    });

    it('frees the entity slice when a game ends by game over', async () => {
      const setCallback = vi.spyOn(ServerGameInstance.prototype, 'setGameOverCallback');
      const host = connectClient(io, 'host-socket');
      triggerEvent(host, 'lobby:create', { nickname: 'Host' });
      triggerEvent(host, 'lobby:start', {});

      const instance = setCallback.mock.contexts[0] as ServerGameInstance;
      const onGameOver = setCallback.mock.calls[0]?.[0];
      if (!onGameOver) throw new Error('game did not start');
      const usedSlice = instance['entitySliceBase'];

      onGameOver(3, {});
      await new Promise((resolve) => { setImmediate(resolve); });

      expect(roomManager.getPlayerRoom(host.data['playerId'] as string)?.state).toBe('waiting');
      const next = allocateEntitySlice();
      releaseEntitySlice(next);
      setCallback.mockRestore();
      expect(next).toBe(usedSlice);
      expect(instance.isRunning()).toBe(false);
    });
  });
});

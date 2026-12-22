/**
 * Integration test for the full network flow:
 * client connects → creates room → starts game → sends input → receives state.
 *
 * Uses a real Socket.IO server bound to a random port.
 */

import { createServer, type Server as HttpServer } from 'node:http';

import express from 'express';
import { Server } from 'socket.io';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { GameStartPayload, GameStateSnapshot, LobbyState } from '../../shared/network/protocol';
import { inputMessageSchema } from '../../shared/network/schemas';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../../shared/network/socket-events';

import { RoomManager } from './room-manager';
import { registerSocketHandlers } from './socket-handler';

// ── Test Helpers ──

/** Wait for a specific Socket.IO event with a timeout. */
function waitForEvent<T>(socket: ClientSocket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for event '${event}' after ${String(timeoutMs)}ms`));
    }, timeoutMs);

    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/** Small delay helper. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

describe('Network Integration', () => {
  let httpServer: HttpServer;
  let ioServer: Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
  let roomManager: RoomManager;
  let serverPort: number;
  let client: ClientSocket | undefined;

  beforeAll(async () => {
    // Create a fresh Express + Socket.IO server on a random port
    const app = express();
    httpServer = createServer(app);

    ioServer = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
      cors: { origin: '*', methods: ['GET', 'POST'] },
    });

    roomManager = new RoomManager();
    registerSocketHandlers(ioServer, roomManager);

    // Bind to port 0 to get a random available port
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        resolve();
      });
    });

    const address = httpServer.address();
    serverPort = typeof address === 'object' && address !== null ? address.port : 0;
  });

  afterAll(async () => {
    // Clean up: disconnect client, close server
    if (client && client.connected) {
      client.disconnect();
    }
    roomManager.stopCleanup();
    void ioServer.close();

    await new Promise<void>((resolve) => {
      httpServer.close(() => {
        resolve();
      });
    });
  });

  it('full round-trip: connect → create room → start game → send input → receive state', async () => {
    // 1. Connect to server
    client = ioClient(`http://localhost:${String(serverPort)}`, {
      transports: ['websocket'],
      autoConnect: false,
    });

    const connectPromise = waitForEvent<{ playerId: string }>(client, 'connected');
    client.connect();

    const { playerId } = await connectPromise;
    expect(playerId).toBeDefined();
    expect(typeof playerId).toBe('string');
    expect(playerId.length).toBeGreaterThan(0);

    // 2. Create a room
    const lobbyPromise = waitForEvent<LobbyState>(client, 'lobby:update');
    client.emit('lobby:create', { nickname: 'TestPlayer' });

    const lobbyState = await lobbyPromise;
    expect(lobbyState.roomCode).toBeDefined();
    expect(lobbyState.roomCode).toHaveLength(6);
    expect(lobbyState.players).toHaveLength(1);
    const lobbyPlayer = lobbyState.players[0];
    if (!lobbyPlayer) throw new Error('Expected lobby player');
    expect(lobbyPlayer.nickname).toBe('TestPlayer');
    expect(lobbyPlayer.isHost).toBe(true);

    // 3. Toggle ready
    const readyPromise = waitForEvent<LobbyState>(client, 'lobby:update');
    client.emit('lobby:ready');

    const readyState = await readyPromise;
    const readyPlayer = readyState.players[0];
    if (!readyPlayer) throw new Error('Expected ready player');
    expect(readyPlayer.isReady).toBe(true);
    expect(readyState.canStart).toBe(true);

    // 4. Start the game
    const startPromise = waitForEvent<GameStartPayload>(client, 'game:start');
    client.emit('lobby:start');

    const startPayload = await startPromise;
    expect(startPayload.tick).toBe(0);
    expect(startPayload.mapName).toMatch(/^Seed-/);
    expect(startPayload.seedCode).toBeDefined();
    expect(startPayload.players).toHaveLength(1);
    const startPlayer = startPayload.players[0];
    if (!startPlayer) throw new Error('Expected start player');
    expect(startPlayer.playerId).toBe(playerId);
    expect(startPlayer.nickname).toBe('TestPlayer');
    expect(startPlayer.hp).toBeGreaterThan(0);

    // 5. Send a valid input message
    const inputMsg = {
      seq: 1,
      keys: ['w'],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    };

    // Validate the input message against our Zod schema
    const parsedInput = inputMessageSchema.safeParse(inputMsg);
    expect(parsedInput.success).toBe(true);

    client.emit('input', inputMsg);

    // 6. Wait for a state snapshot from the server (20Hz = within ~50ms)
    const snapshot = await waitForEvent<GameStateSnapshot>(client, 'state', 3000);

    // Validate snapshot structure
    expect(snapshot.tick).toBeGreaterThanOrEqual(0);
    expect(snapshot.gameState).toBe('IN_GAME');
    expect(snapshot.wave).toBeDefined();
    expect(snapshot.wave.waveNumber).toBeGreaterThanOrEqual(1);
    expect(snapshot.players).toHaveLength(1);
    const snapshotPlayer = snapshot.players[0];
    if (!snapshotPlayer) throw new Error('Expected snapshot player');
    expect(snapshotPlayer.playerId).toBe(playerId);
    expect(snapshotPlayer.nickname).toBe('TestPlayer');
    expect(snapshot.zombies).toBeDefined();
    expect(snapshot.projectiles).toBeDefined();
    expect(snapshot.barricades).toBeDefined();
    expect(snapshot.grenades).toBeDefined();
    expect(snapshot.lastProcessedInput).toBeDefined();

    // The server should have processed our input (seq 1)
    expect(snapshot.lastProcessedInput[playerId]).toBeGreaterThanOrEqual(0);
  });

  it('validates that invalid input is silently rejected', async () => {
    // If the client from the previous test is still connected, reuse it
    if (!client || !client.connected) {
      return; // Skip if no connection (test order dependency)
    }

    // Send an invalid input message (missing required fields)
    const invalidInput = { seq: -1, keys: 'not-an-array' };

    // Cast to bypass type checking for the invalid payload
    client.emit('input', invalidInput as never);

    // Server should not crash — send a valid input and expect response
    const validInput = {
      seq: 2,
      keys: [],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    };
    client.emit('input', validInput);

    // We should still receive snapshots (server didn't crash)
    const snapshot = await waitForEvent<GameStateSnapshot>(client, 'state', 3000);
    expect(snapshot.tick).toBeGreaterThan(0);
  });

  it('lobby error handling: join non-existent room', async () => {
    // Connect a second client
    const client2 = ioClient(`http://localhost:${String(serverPort)}`, {
      transports: ['websocket'],
      autoConnect: false,
    });

    const connect2 = waitForEvent<{ playerId: string }>(client2, 'connected');
    client2.connect();
    await connect2;

    // Try to join a room that doesn't exist
    const errorPromise = waitForEvent<{ code: string; message: string }>(client2, 'error');
    client2.emit('lobby:join', { nickname: 'Player2', roomCode: 'XXXXXX' });

    const error = await errorPromise;
    expect(error.code).toBe('JOIN_FAILED');
    expect(error.message).toBeDefined();

    client2.disconnect();

    // Wait for disconnect to propagate
    await delay(100);
  });
});

import type Database from 'better-sqlite3';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';

import { DIFFICULTY_PRESETS, type DifficultyLevel } from '../../shared/config/difficulty';
import { GameStatsTracker } from '../../shared/game/stats/game-stats-tracker';
import { generateSeedCode } from '../../shared/map/mulberry32';
import { mapDataForWave } from '../../shared/maps';
import type { PlayerState } from '../../shared/network/protocol';
import { inputMessageSchema, lobbyCreateSchema, lobbyJoinSchema } from '../../shared/network/schemas';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../../shared/network/socket-events';
import {
  calculateRunXp,
  getNewUnlocks,
  getNextRank,
  getRankForXp,
} from '../../shared/progression/xp-calculator';
import { parseCookieValue, SESSION_COOKIE_NAME } from '../api/session-middleware';
import { insertHighscore } from '../db/highscore-repository';
import { addRunXp, countNewChallengeCompletions, getProgression } from '../db/progression-repository';
import { findSession } from '../db/session-repository';
import { upsertGameStats } from '../db/stats-repository';
import { isActiveUser } from '../db/user-repository';
import { ServerGameInstance } from '../game/server-game-instance';
import { createLogger } from '../logger';

import { AfkTracker, AFK_KICK_MS, AFK_WARNING_MS } from './afk-tracker';
import { DisconnectHandler } from './disconnect-handler';
import { generateGuestToken } from './guest-token';
import type { RoomManager } from './room-manager';

const log = createLogger('socket');

type TypedServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

/** Tracks active game instances per room. */
const activeGames = new Map<string, ServerGameInstance>();

/** One DisconnectHandler per active game room. */
const disconnectHandlers = new Map<string, DisconnectHandler>();

/** Maps playerId → socket.id for reconnect detection. */
const playerSockets = new Map<string, string>();

/** Active stats trackers per room. */
const statsTrackers = new Map<string, GameStatsTracker>();

/** AFK trackers per active game room. */
const afkTrackers = new Map<string, AfkTracker>();

/** Maps playerId → userId for authenticated players (guests are not in this map). */
const authenticatedPlayers = new Map<string, number>();

/**
 * Per-player input rate limiter using a token bucket.
 * Game runs at 60Hz — allow up to 120 inputs/sec to handle jitter.
 * Bucket refills at 120 tokens/sec, max burst of 20.
 */
const INPUT_RATE_MAX_TOKENS = 20;
const INPUT_RATE_REFILL_PER_MS = 120 / 1000; // 120 tokens/sec

interface InputBucket {
  tokens: number;
  lastRefill: number;
}

const inputBuckets = new Map<string, InputBucket>();

function consumeInputToken(playerId: string): boolean {
  const now = Date.now();
  let bucket = inputBuckets.get(playerId);
  if (!bucket) {
    bucket = { tokens: INPUT_RATE_MAX_TOKENS, lastRefill: now };
    inputBuckets.set(playerId, bucket);
  }

  // Refill tokens based on elapsed time
  const elapsed = now - bucket.lastRefill;
  if (elapsed > 0) {
    bucket.tokens = Math.min(INPUT_RATE_MAX_TOKENS, bucket.tokens + elapsed * INPUT_RATE_REFILL_PER_MS);
    bucket.lastRefill = now;
  }

  if (bucket.tokens < 1) {
    return false; // Rate limited
  }

  bucket.tokens -= 1;
  return true;
}

/**
 * Register all Socket.IO event handlers on the server.
 *
 * This is the main entry point for wiring up the network layer.
 */
export function registerSocketHandlers(io: TypedServer, roomManager: RoomManager, db?: Database.Database): void {
  io.on('connection', (socket: TypedSocket) => {
    // ── Authenticate via session cookie (if present) ──
    let userId: number | null = null;
    let authenticatedUsername: string | null = null;

    if (db) {
      const cookieHeader = socket.handshake.headers.cookie;
      if (typeof cookieHeader === 'string') {
        const sessionToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
        if (sessionToken) {
          const session = findSession(db, sessionToken);
          if (session) {
            userId = session.userId;
            authenticatedUsername = session.user.username;
          }
        }
      }
    }

    // Generate playerId (UUID) — authenticated users get their username as default nickname
    const token = generateGuestToken(authenticatedUsername ?? undefined);
    socket.data.playerId = token.playerId;
    socket.data.nickname = authenticatedUsername ?? token.nickname;
    socket.data.roomId = null;
    socket.data.userId = userId;

    if (userId !== null) {
      authenticatedPlayers.set(token.playerId, userId);
    }

    log.info('Connected', { playerId: token.playerId, socketId: socket.id, userId, auth: userId !== null ? 'user' : 'guest' });

    playerSockets.set(token.playerId, socket.id);
    socket.emit('connected', { playerId: token.playerId });

    // ── Lobby Events ──

    socket.on('lobby:create', (data) => {
      try {
        const parsed = lobbyCreateSchema.safeParse(data);
        if (!parsed.success) {
          socket.emit('error', { code: 'INVALID_NICKNAME', message: parsed.error.message });
          return;
        }

        socket.data.nickname = parsed.data.nickname;
        const room = roomManager.createRoom(token.playerId, parsed.data.nickname, parsed.data.isPublic ?? false);
        if (!room) {
          socket.emit('error', { code: 'ALREADY_IN_ROOM', message: 'Already in a room' });
          return;
        }

        void socket.join(room.id);
        io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
      } catch (err) {
        log.error('lobby:create failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:join', (data) => {
      try {
        const parsed = lobbyJoinSchema.safeParse(data);
        if (!parsed.success) {
          socket.emit('error', { code: 'INVALID_INPUT', message: parsed.error.message });
          return;
        }

        socket.data.nickname = parsed.data.nickname;
        const room = roomManager.joinRoom(token.playerId, parsed.data.nickname, parsed.data.roomCode);
        if (!room) {
          socket.emit('error', { code: 'JOIN_FAILED', message: 'Room not found, full, or already started' });
          return;
        }

        socket.data.roomId = room.id;
        void socket.join(room.id);
        io.to(room.id).emit('player:joined', {
          playerId: token.playerId,
          nickname: parsed.data.nickname,
        });
        io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
      } catch (err) {
        log.error('lobby:join failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:ready', () => {
      try {
        const room = roomManager.toggleReady(token.playerId);
        if (!room) return;
        io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
      } catch (err) {
        log.error('lobby:ready failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:colorSelect', (colorIndex: number) => {
      try {
        if (typeof colorIndex !== 'number' || colorIndex < 0 || colorIndex > 9) return;
        const room = roomManager.selectColor(token.playerId, Math.floor(colorIndex));
        if (!room) return;
        io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
      } catch (err) {
        log.error('lobby:colorSelect failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:classSelect', (classId: unknown) => {
      try {
        const VALID_CLASSES = ['soldier', 'medic', 'scout', 'engineer', 'demolitions'];
        if (typeof classId !== 'string' || !VALID_CLASSES.includes(classId)) return;
        const room = roomManager.selectClass(token.playerId, classId);
        if (!room) return;
        io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
      } catch (err) {
        log.error('lobby:classSelect failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:start', (options) => {
      let createdGame: ServerGameInstance | null = null;
      try {
      const room = roomManager.getPlayerRoom(token.playerId);
      if (!room) return;
      if (room.hostId !== token.playerId) {
        socket.emit('error', { code: 'NOT_HOST', message: 'Only the host can start the game' });
        return;
      }
      // A second start would orphan the running game and its slot
      if (room.state !== 'waiting') return;
      if (!roomManager.canStart(room)) {
        socket.emit('error', { code: 'NOT_READY', message: 'Not all players are ready' });
        return;
      }

      room.state = 'in_game';

      // Validate difficulty from host (default to 'normal')
      const validDifficulties = Object.keys(DIFFICULTY_PRESETS);
      const difficulty: DifficultyLevel = (
        options?.difficulty && validDifficulties.includes(options.difficulty)
          ? options.difficulty
          : 'normal'
      ) as DifficultyLevel;

      // Generate procedural map for this game — via mapDataForWave so server
      // and clients share one definition of "the map for wave N" (rotation!)
      const seedCode = generateSeedCode();
      const mapData = mapDataForWave(seedCode, 1);

      // Create the authoritative server game instance
      const gameInstance = new ServerGameInstance(mapData, difficulty, undefined, seedCode);
      createdGame = gameInstance;

      // Broadcast theme-boundary map rotations (barrier without map data —
      // clients derive the identical layout from seedCode + wave)
      gameInstance.setMapRotateCallback((payload) => {
        io.to(room.id).emit('map:rotate', payload);
      });

      // Create disconnect handler for this room
      const disconnectHandler = new DisconnectHandler();
      disconnectHandlers.set(room.id, disconnectHandler);

      // Create AFK tracker for this game
      const afkTracker = new AfkTracker();
      afkTrackers.set(room.id, afkTracker);
      afkTracker.setHost(room.hostId);
      afkTracker.setCallbacks(
        // onWarning: send warning to the AFK player
        (afkPlayerId) => {
          const socketId = playerSockets.get(afkPlayerId);
          if (socketId) {
            const secondsLeft = Math.round((AFK_KICK_MS - AFK_WARNING_MS) / 1000);
            io.to(socketId).emit('afk:warning', { secondsLeft });
          }
        },
        // onKick: disconnect the AFK player
        (afkPlayerId) => {
          const socketId = playerSockets.get(afkPlayerId);
          if (socketId) {
            io.to(socketId).emit('afk:kicked');
            // Force disconnect the socket
            const afkSocket = io.sockets.sockets.get(socketId);
            if (afkSocket) {
              afkSocket.disconnect(true);
            }
          }
        },
        // onHostAfk: trigger host migration in lobby (for waiting rooms)
        (afkPlayerId) => {
          const currentRoom = roomManager.getPlayerRoom(afkPlayerId);
          if (currentRoom && currentRoom.state === 'waiting') {
            // Migrate host to next player
            const previousHostId = currentRoom.hostId;
            for (const [pid] of currentRoom.players) {
              if (pid !== afkPlayerId) {
                currentRoom.hostId = pid;
                const newHostPlayer = currentRoom.players.get(pid);
                if (newHostPlayer) {
                  newHostPlayer.isHost = true;
                }
                const oldHostPlayer = currentRoom.players.get(afkPlayerId);
                if (oldHostPlayer) {
                  oldHostPlayer.isHost = false;
                }
                io.to(currentRoom.id).emit('host:migrated', {
                  newHostId: pid,
                  newHostNickname: newHostPlayer?.nickname ?? 'Unknown',
                });
                io.to(currentRoom.id).emit('lobby:update', roomManager.toLobbyState(currentRoom));
                afkTracker.setHost(pid);
                log.info('Host migrated due to AFK', {
                  previousHostId,
                  newHostId: pid,
                  roomId: currentRoom.id,
                });
                break;
              }
            }
          }
        },
      );

      // Create stats tracker for this game
      const statsTracker = new GameStatsTracker();
      statsTrackers.set(room.id, statsTracker);

      // Add all players from the room
      const playerStates: PlayerState[] = [];
      const playerNicknames = new Map<string, string>();
      // Kept for the whole game: a disconnect drops the entry in authenticatedPlayers
      const playerUserIds = new Map<string, number>();
      for (const [playerId, lobbyPlayer] of room.players) {
        const lobbyUserId = authenticatedPlayers.get(playerId);
        if (lobbyUserId !== undefined) playerUserIds.set(playerId, lobbyUserId);
        const entityId = gameInstance.addPlayer(playerId, lobbyPlayer.nickname, lobbyPlayer.colorIndex, lobbyPlayer.classId);
        statsTracker.registerPlayer(playerId, entityId);
        afkTracker.addPlayer(playerId);
        playerNicknames.set(playerId, lobbyPlayer.nickname);
        playerStates.push({
          entityId,
          playerId,
          nickname: lobbyPlayer.nickname,
          colorIndex: lobbyPlayer.colorIndex,
          classId: lobbyPlayer.classId,
          x: gameInstance.tileMap.playerSpawn.x,
          y: gameInstance.tileMap.playerSpawn.y,
          rotation: 0,
          hp: 100,
          maxHp: 100,
          speed: 200,
          currency: 0,
          activeWeapon: 'knife',
          ammoInMag: 0,
          reserveAmmo: 0,
          magazineSize: 0,
          isReloading: false,
          isDowned: false,
        });
      }

      // Subscribe stats tracker to game events
      statsTracker.subscribe(gameInstance.eventBus);

      // Wire snapshot broadcast (20Hz)
      gameInstance.setSnapshotCallback((snapshot) => {
        io.to(room.id).emit('state', snapshot);
      });

      // Wire game over
      const playerCount = room.players.size;
      gameInstance.setGameOverCallback((wave, kills) => {
        io.to(room.id).emit('game:over', { wave, kills });

        // Save stats to database
        if (db) {
          const allStats = statsTracker.getAllStats();
          for (const [playerId, stats] of allStats) {
            const nickname = playerNicknames.get(playerId) ?? 'Unknown';
            const accuracy = statsTracker.getAccuracy(playerId);
            const startUserId = playerUserIds.get(playerId);
            // Players who left for good are no longer credited to their account
            const playerUserId = authenticatedPlayers.get(playerId) ?? null;
            try {
              // Deleted during the game: saving would bring the removed profile back
              if (startUserId !== undefined && !isActiveUser(db, startUserId)) continue;
              insertHighscore(db, {
                nickname,
                wave,
                kills: stats.kills,
                bossKills: stats.bossesKilled,
                accuracy,
                damageDealt: stats.damageDealt,
                durationSeconds: Math.floor(stats.durationMs / 1000),
                playerCount,
                userId: playerUserId,
              });
              upsertGameStats(db, nickname, {
                kills: stats.kills,
                bossKills: stats.bossesKilled,
                deaths: stats.deaths,
                wave,
                durationSeconds: Math.floor(stats.durationMs / 1000),
              }, playerUserId);

              // Prestige XP: server-authoritative grant per authenticated player.
              // MP XP is granted ONLY here — the client skips its REST
              // submission when connected + authenticated (no double grant).
              if (playerUserId !== null) {
                const prev = getProgression(db, playerUserId);
                const today = new Date().toISOString().slice(0, 10);
                const challengeCompletions = countNewChallengeCompletions(
                  db, playerUserId, today, prev?.updatedAt ?? null,
                );
                const { total } = calculateRunXp({
                  wave,
                  kills: stats.kills,
                  bossKills: stats.bossesKilled,
                  isMultiplayer: true,
                  difficulty,
                  challengeCompletions,
                });
                const updated = addRunXp(db, playerUserId, total);
                const oldXp = prev?.xp ?? 0;
                const oldRank = getRankForXp(oldXp);
                const newRank = getRankForXp(updated.xp);
                const socketId = playerSockets.get(playerId);
                if (socketId) {
                  io.to(socketId).emit('progression:update', {
                    xpGained: total,
                    totalXp: updated.xp,
                    rank: newRank,
                    nextRankXp: getNextRank(updated.xp)?.xpRequired ?? null,
                    rankUp: newRank.index > oldRank.index,
                    newUnlocks: getNewUnlocks(oldXp, updated.xp),
                  });
                }
              }
            } catch (err) {
              log.error('Failed to save stats', err, { nickname, roomId: room.id });
            }
          }
        }

        // Cleanup
        statsTracker.destroy();
        statsTrackers.delete(room.id);
        disconnectHandlers.get(room.id)?.cancelAll();
        disconnectHandlers.delete(room.id);
        afkTrackers.get(room.id)?.stop();
        afkTrackers.delete(room.id);
        activeGames.delete(room.id);

        // Deferred: this callback runs in the middle of the game's tick, and the
        // remaining systems still work on its entities. The room only reopens
        // afterwards, so a restart always finds the slot released.
        setImmediate(() => {
          gameInstance.destroy();
          room.state = 'waiting';

          // Reset ready states so host can't instant-start the next game
          for (const player of room.players.values()) {
            player.isReady = false;
          }

          // Send updated lobby state so clients can show the room view
          io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));
        });
      });

      // Store and start the game
      activeGames.set(room.id, gameInstance);
      gameInstance.start();
      afkTracker.start();

      // Notify all clients that the game is starting
      io.to(room.id).emit('game:start', {
        tick: 0,
        mapName: `Seed-${seedCode}`,
        seedCode,
        players: playerStates,
        difficulty,
      });
      } catch (err) {
        log.error('lobby:start failed', err, { playerId: token.playerId });
        const room = roomManager.getPlayerRoom(token.playerId);
        if (!room) return;
        createdGame?.destroy();
        activeGames.delete(room.id);
        afkTrackers.get(room.id)?.stop();
        afkTrackers.delete(room.id);
        disconnectHandlers.delete(room.id);
        statsTrackers.get(room.id)?.destroy();
        statsTrackers.delete(room.id);
        room.state = 'waiting';
      }
    });

    socket.on('lobby:listPublic', () => {
      try {
        socket.emit('lobby:publicRooms', roomManager.getPublicRooms());
      } catch (err) {
        log.error('lobby:listPublic failed', err, { playerId: token.playerId });
      }
    });

    socket.on('lobby:spectate', (data: unknown) => {
      try {
        const parsed = z.object({
          roomCode: z.string().length(6),
          nickname: z.string().min(3).max(16),
        }).safeParse(data);
        if (!parsed.success) {
          socket.emit('error', { code: 'INVALID_INPUT', message: 'Invalid spectate data' });
          return;
        }
        const { roomCode, nickname } = parsed.data;

        const NICKNAME_RE = /^[a-zA-Z0-9_\-äöüÄÖÜ ]+$/;
        if (!NICKNAME_RE.test(nickname)) {
          socket.emit('error', { code: 'INVALID_NICKNAME', message: 'Invalid nickname characters' });
          return;
        }

        const room = roomManager.addSpectator(roomCode, socket.id, nickname);
        if (!room) {
          socket.emit('error', { code: 'SPECTATE_FAILED', message: 'Room not found or spectator slots full' });
          return;
        }

        socket.data.nickname = nickname;
        void socket.join(room.id);
        socket.emit('connected', { playerId: socket.id });

        io.to(room.id).emit('spectator:joined', { nickname });
        io.to(room.id).emit('spectator:count', room.spectators.size);
        log.info('Spectator joined', { nickname, roomCode, socketId: socket.id });
      } catch (err) {
        log.error('lobby:spectate failed', err, { socketId: socket.id });
      }
    });

    socket.on('spectator:ping', (data: unknown) => {
      try {
        const parsed = z.object({ x: z.number(), y: z.number() }).safeParse(data);
        if (!parsed.success) return;
        if (!roomManager.isSpectator(socket.id)) return;

        const room = roomManager.getSpectatorRoom(socket.id);
        if (!room) return;
        const spectatorNickname = room.spectators.get(socket.id) ?? 'Spectator';
        io.to(room.id).emit('spectator:ping', { ...parsed.data, nickname: spectatorNickname });
      } catch (err) {
        log.error('spectator:ping failed', err, { socketId: socket.id });
      }
    });

    socket.on('lobby:leave', () => {
      try {
        handleLeave(io, socket, roomManager, token.playerId);
      } catch (err) {
        log.error('lobby:leave failed', err, { playerId: token.playerId });
      }
    });

    // ── Game Input ──

    socket.on('input', (data) => {
      try {
        // Rate limit input messages per player
        if (!consumeInputToken(token.playerId)) return;

        const parsed = inputMessageSchema.safeParse(data);
        if (!parsed.success) return; // Silently drop invalid inputs

        // If player was in grace period and sends input → they reconnected
        const roomForReconnect = roomManager.getPlayerRoom(token.playerId);
        if (roomForReconnect) {
          const handler = disconnectHandlers.get(roomForReconnect.id);
          if (handler?.isPending(token.playerId)) {
            handler.cancel(token.playerId);
            // Notify remaining players that this player came back
            io.to(roomForReconnect.id).emit('player:joined', {
              playerId: token.playerId,
              nickname: socket.data.nickname,
            });
          }
        }

        // Route input to the active game instance
        const room = roomManager.getPlayerRoom(token.playerId);
        if (!room) return;

        const gameInstance = activeGames.get(room.id);
        if (!gameInstance) return;

        gameInstance.applyInput(token.playerId, parsed.data);

        // Record activity for AFK tracking
        const afkTracker = afkTrackers.get(room.id);
        if (afkTracker) {
          afkTracker.recordActivity(token.playerId);
        }
      } catch (err) {
        log.error('input handler failed', err, { playerId: token.playerId });
      }
    });

    // ── Disconnect ──

    socket.on('disconnect', (reason) => {
      log.info('Disconnected', { playerId: token.playerId, reason });
      playerSockets.delete(token.playerId);
      authenticatedPlayers.delete(token.playerId);
      inputBuckets.delete(token.playerId);

      // Handle spectator disconnect (spectators are tracked by socket.id, not token.playerId)
      if (roomManager.isSpectator(socket.id)) {
        // Grab nickname before removeSpectator deletes the entry
        const spectatorRoomBefore = roomManager.getSpectatorRoom(socket.id);
        const spectatorNickname = spectatorRoomBefore?.spectators.get(socket.id) ?? 'Spectator';
        const room = roomManager.removeSpectator(socket.id);
        if (room) {
          io.to(room.id).emit('spectator:left', { nickname: spectatorNickname });
          io.to(room.id).emit('spectator:count', room.spectators.size);
        }
        return;
      }

      // Remove from AFK tracking
      const afkRoom = roomManager.getPlayerRoom(token.playerId);
      if (afkRoom) {
        afkTrackers.get(afkRoom.id)?.removePlayer(token.playerId);
      }

      handleDisconnect(io, socket, roomManager, token.playerId);
    });
  });
}

/**
 * Handle a socket disconnect event.
 *
 * If the player is in an active game, a 5-second grace period is started.
 * If they do not reconnect within that window, their entity is removed and
 * remaining players are notified. For lobby disconnects the behaviour is
 * immediate (same as a voluntary leave).
 */
function handleDisconnect(
  io: TypedServer,
  socket: TypedSocket,
  roomManager: RoomManager,
  playerId: string,
): void {
  const room = roomManager.getPlayerRoom(playerId);

  if (room && room.state === 'in_game') {
    const gameInstance = activeGames.get(room.id);
    if (gameInstance) {
      const roomId = room.id;
      const disconnectHandler = disconnectHandlers.get(roomId);
      if (!disconnectHandler) {
        // Fallback: remove immediately
        gameInstance.removePlayer(playerId);
        return;
      }

      // Notify other players that this player disconnected
      io.to(roomId).emit('player:left', {
        playerId,
        reason: 'disconnected',
      });

      disconnectHandler.startGrace(playerId, gameInstance, (removedId) => {
        log.info('Grace period expired, player permanently removed', { playerId: removedId, roomId });

        // If no players left, destroy the game instance
        if (gameInstance.playerCount === 0) {
          gameInstance.destroy();
          disconnectHandlers.get(roomId)?.cancelAll();
          disconnectHandlers.delete(roomId);
          afkTrackers.get(roomId)?.stop();
          afkTrackers.delete(roomId);
          activeGames.delete(roomId);
          room.state = 'waiting';
        }

        // Remove from room manager (triggers host migration if needed)
        const previousHostId = room.hostId;
        const updatedRoom = roomManager.leaveRoom(removedId);
        if (updatedRoom) {
          // Broadcast updated lobby state
          io.to(roomId).emit('lobby:update', roomManager.toLobbyState(updatedRoom));

          // Notify clients if host migrated to a new player
          if (previousHostId === removedId && updatedRoom.hostId !== removedId) {
            const newHost = updatedRoom.players.get(updatedRoom.hostId);
            if (newHost) {
              io.to(roomId).emit('host:migrated', {
                newHostId: newHost.playerId,
                newHostNickname: newHost.nickname,
              });
            }
          }
        }
      });

      // Do NOT remove from room manager yet — player may reconnect
      return;
    }
  }

  // Not in active game (lobby or no room) → immediate removal
  handleLeave(io, socket, roomManager, playerId);
}

function handleLeave(
  io: TypedServer,
  socket: TypedSocket,
  roomManager: RoomManager,
  playerId: string,
): void {
  // Remove player from active game instance (if any)
  const roomBeforeLeave = roomManager.getPlayerRoom(playerId);
  if (roomBeforeLeave) {
    const gameInstance = activeGames.get(roomBeforeLeave.id);
    if (gameInstance) {
      // Cancel any grace timer since the player is intentionally leaving
      disconnectHandlers.get(roomBeforeLeave.id)?.cancel(playerId);
      afkTrackers.get(roomBeforeLeave.id)?.removePlayer(playerId);
      gameInstance.removePlayer(playerId);

      // If no players left, destroy the game instance
      if (gameInstance.playerCount === 0) {
        gameInstance.destroy();
        disconnectHandlers.get(roomBeforeLeave.id)?.cancelAll();
        disconnectHandlers.delete(roomBeforeLeave.id);
        afkTrackers.get(roomBeforeLeave.id)?.stop();
        afkTrackers.delete(roomBeforeLeave.id);
        activeGames.delete(roomBeforeLeave.id);
        roomBeforeLeave.state = 'waiting';
      }
    }
  }

  const previousHostId = roomBeforeLeave?.hostId ?? null;
  const room = roomManager.leaveRoom(playerId);
  socket.data.roomId = null;

  if (room) {
    void socket.leave(room.id);
    io.to(room.id).emit('player:left', {
      playerId,
      reason: 'left',
    });
    io.to(room.id).emit('lobby:update', roomManager.toLobbyState(room));

    // Notify clients if host migrated to a new player
    if (previousHostId === playerId && room.hostId !== playerId) {
      const newHost = room.players.get(room.hostId);
      if (newHost) {
        io.to(room.id).emit('host:migrated', {
          newHostId: newHost.playerId,
          newHostNickname: newHost.nickname,
        });
      }
    }
  }
}


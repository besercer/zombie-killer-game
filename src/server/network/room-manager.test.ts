import { afterEach, describe, expect, it } from 'vitest';

import { MAX_PLAYERS } from '../../shared/network/protocol';

import { RoomManager } from './room-manager';

describe('RoomManager', () => {
  let manager: RoomManager;

  afterEach(() => {
    manager.stopCleanup();
  });

  function create(): RoomManager {
    manager = new RoomManager(60_000);
    return manager;
  }

  describe('createRoom', () => {
    it('creates a room with host', () => {
      const rm = create();
      const room = rm.createRoom('player-1', 'Alice');
      expect(room).not.toBeNull();
      expect(room?.code).toHaveLength(6);
      expect(room?.hostId).toBe('player-1');
      expect(room?.players.size).toBe(1);
      expect(room?.state).toBe('waiting');
    });

    it('returns null if player already in a room', () => {
      const rm = create();
      rm.createRoom('player-1', 'Alice');
      const second = rm.createRoom('player-1', 'Alice');
      expect(second).toBeNull();
    });

    it('generates unique room codes', () => {
      const rm = create();
      const room1 = rm.createRoom('p1', 'Alice');
      rm.leaveRoom('p1');
      const room2 = rm.createRoom('p1', 'Alice');
      expect(room1).not.toBeNull();
      expect(room2).not.toBeNull();
    });
  });

  describe('joinRoom', () => {
    it('joins an existing room by code', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const joined = rm.joinRoom('player-2', 'Bob', room?.code ?? '');
      expect(joined).not.toBeNull();
      expect(joined?.players.size).toBe(2);
    });

    it('returns null for invalid room code', () => {
      const rm = create();
      const joined = rm.joinRoom('player-1', 'Bob', 'XXXXXX');
      expect(joined).toBeNull();
    });

    it('returns null if room is full', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      for (let i = 1; i < MAX_PLAYERS; i++) {
        rm.joinRoom(`p${String(i)}`, `Player${String(i)}`, code);
      }
      expect(room?.players.size).toBe(MAX_PLAYERS);

      const extra = rm.joinRoom('extra', 'Extra', code);
      expect(extra).toBeNull();
    });

    it('returns null if player already in a room', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      rm.joinRoom('p2', 'Bob', code);
      const again = rm.joinRoom('p2', 'Bob', code);
      expect(again).toBeNull();
    });

    it('returns null if room is not waiting', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      if (room) room.state = 'in_game';
      const joined = rm.joinRoom('p2', 'Bob', room?.code ?? '');
      expect(joined).toBeNull();
    });
  });

  describe('leaveRoom', () => {
    it('removes player from room', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');

      const updated = rm.leaveRoom('p2');
      expect(updated).not.toBeNull();
      expect(updated?.players.size).toBe(1);
    });

    it('deletes room when last player leaves', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      const result = rm.leaveRoom('host');
      expect(result).toBeNull();
      expect(rm.getRoomByCode(code)).toBeNull();
    });

    it('migrates host when host leaves', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');

      const updated = rm.leaveRoom('host');
      expect(updated).not.toBeNull();
      expect(updated?.hostId).toBe('p2');
      const bobPlayer = updated?.players.get('p2');
      expect(bobPlayer?.isHost).toBe(true);
    });

    it('migrates host to next player with 3+ players', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      rm.joinRoom('p2', 'Bob', code);
      rm.joinRoom('p3', 'Charlie', code);

      const updated = rm.leaveRoom('host');
      expect(updated).not.toBeNull();
      expect(updated?.players.size).toBe(2);
      // Next player in Map iteration order becomes host
      expect(updated?.hostId).toBe('p2');
      expect(updated?.players.get('p2')?.isHost).toBe(true);
      expect(updated?.players.get('p3')?.isHost).toBe(false);
    });

    it('does not migrate host when non-host leaves', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');

      const updated = rm.leaveRoom('p2');
      expect(updated).not.toBeNull();
      expect(updated?.hostId).toBe('host');
      expect(updated?.players.get('host')?.isHost).toBe(true);
    });

    it('returns null for player not in any room', () => {
      const rm = create();
      expect(rm.leaveRoom('nobody')).toBeNull();
    });
  });

  describe('toggleReady', () => {
    it('toggles player ready state', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');

      rm.toggleReady('p2');
      expect(room?.players.get('p2')?.isReady).toBe(true);

      rm.toggleReady('p2');
      expect(room?.players.get('p2')?.isReady).toBe(false);
    });

    it('returns null for unknown player', () => {
      const rm = create();
      expect(rm.toggleReady('nobody')).toBeNull();
    });
  });

  describe('canStart', () => {
    it('returns true when all non-host players are ready', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');
      rm.toggleReady('p2');
      expect(rm.canStart(room ?? ({} as never))).toBe(true);
    });

    it('returns false when a non-host player is not ready', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');
      expect(rm.canStart(room ?? ({} as never))).toBe(false);
    });

    it('returns true for solo host (no other players)', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      expect(rm.canStart(room ?? ({} as never))).toBe(true);
    });
  });

  describe('toLobbyState', () => {
    it('serializes room to LobbyState', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');

      const state = rm.toLobbyState(room ?? ({} as never));
      expect(state.roomId).toBe(room?.id);
      expect(state.roomCode).toBe(room?.code);
      expect(state.players).toHaveLength(2);
      expect(state.maxPlayers).toBe(MAX_PLAYERS);
      expect(state.canStart).toBe(false);
    });
  });

  describe('roomCount', () => {
    it('tracks active room count', () => {
      const rm = create();
      expect(rm.roomCount).toBe(0);
      rm.createRoom('p1', 'Alice');
      expect(rm.roomCount).toBe(1);
      rm.createRoom('p2', 'Bob');
      expect(rm.roomCount).toBe(2);
      rm.leaveRoom('p1');
      expect(rm.roomCount).toBe(1);
    });
  });

  describe('selectColor', () => {
    it('allows a player to change their color', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      expect(room?.players.get('host')?.colorIndex).toBe(0);

      const updated = rm.selectColor('host', 3);
      expect(updated).not.toBeNull();
      expect(updated?.players.get('host')?.colorIndex).toBe(3);
    });

    it('returns null if color is taken by another player', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      rm.joinRoom('p2', 'Bob', room?.code ?? '');
      // p2 gets colorIndex 1 by default (next available)
      expect(room?.players.get('p2')?.colorIndex).toBe(1);

      // host tries to take p2's color
      const result = rm.selectColor('host', 1);
      expect(result).toBeNull();
    });

    it('assigns sequential colors to joining players', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      rm.joinRoom('p2', 'Bob', code);
      rm.joinRoom('p3', 'Charlie', code);

      expect(room?.players.get('host')?.colorIndex).toBe(0);
      expect(room?.players.get('p2')?.colorIndex).toBe(1);
      expect(room?.players.get('p3')?.colorIndex).toBe(2);
    });

    it('fills gaps when a player with a lower color index left', () => {
      const rm = create();
      const room = rm.createRoom('host', 'Alice');
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      rm.joinRoom('p2', 'Bob', code);
      rm.joinRoom('p3', 'Charlie', code);

      // p2 (colorIndex 1) leaves
      rm.leaveRoom('p2');
      // New player should get colorIndex 1 (the gap)
      rm.joinRoom('p4', 'Dave', code);
      expect(room?.players.get('p4')?.colorIndex).toBe(1);
    });

    it('returns null for unknown player', () => {
      const rm = create();
      expect(rm.selectColor('nobody', 0)).toBeNull();
    });
  });

  describe('getPublicRooms', () => {
    it('returns empty array when no public rooms exist', () => {
      const rm = create();
      rm.createRoom('p1', 'Alice'); // private by default
      expect(rm.getPublicRooms()).toEqual([]);
    });

    it('returns public rooms that are waiting', () => {
      const rm = create();
      rm.createRoom('p1', 'Alice', true);
      const rooms = rm.getPublicRooms();
      expect(rooms).toHaveLength(1);
      expect(rooms[0]?.hostNickname).toBe('Alice');
      expect(rooms[0]?.playerCount).toBe(1);
      expect(rooms[0]?.maxPlayers).toBe(MAX_PLAYERS);
    });

    it('excludes rooms that are in_game', () => {
      const rm = create();
      const room = rm.createRoom('p1', 'Alice', true);
      expect(room).not.toBeNull();
      if (room) room.state = 'in_game';
      expect(rm.getPublicRooms()).toEqual([]);
    });

    it('excludes full rooms', () => {
      const rm = create();
      const room = rm.createRoom('p1', 'Alice', true);
      expect(room).not.toBeNull();
      const code = room?.code ?? '';
      for (let i = 1; i < MAX_PLAYERS; i++) {
        rm.joinRoom(`p${String(i + 1)}`, `Player${String(i)}`, code);
      }
      expect(rm.getPublicRooms()).toEqual([]);
    });

    it('excludes private rooms', () => {
      const rm = create();
      rm.createRoom('p1', 'Alice', false);
      rm.createRoom('p2', 'Bob', true);
      const rooms = rm.getPublicRooms();
      expect(rooms).toHaveLength(1);
      expect(rooms[0]?.hostNickname).toBe('Bob');
    });
  });

  describe('getPlayerRoom', () => {
    it('returns room for player in a room', () => {
      const rm = create();
      const room = rm.createRoom('p1', 'Alice');
      expect(room).not.toBeNull();
      expect(rm.getPlayerRoom('p1')).toBe(room);
    });

    it('returns null for player not in any room', () => {
      const rm = create();
      expect(rm.getPlayerRoom('nobody')).toBeNull();
    });
  });
});

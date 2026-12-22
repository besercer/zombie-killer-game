// @vitest-environment jsdom
import type { LobbyState } from '@shared/network/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerLocale, setLocale } from '../../i18n/translator';

import { LobbyManager } from './lobby-manager';

// Minimal translations for tests
const testTranslations: Record<string, string> = {
  'lobby.title': 'MULTIPLAYER',
  'lobby.createRoom': 'Create Room',
  'lobby.joinRoom': 'Join Room',
  'lobby.nickname': 'Nickname',
  'lobby.roomCode': 'Room Code',
  'lobby.join': 'Join',
  'lobby.back': 'Back',
  'lobby.leave': 'Leave',
  'lobby.ready': 'Ready',
  'lobby.notReady': 'Not Ready',
  'lobby.start': 'Start Game',
  'lobby.waiting': 'Waiting for players...',
  'lobby.host': 'Host',
  'lobby.code': 'Code: {code}',
  'lobby.players': 'Players ({count}/{max})',
  'lobby.connecting': 'Connecting...',
  'lobby.error': 'Error: {message}',
  'lobby.invalidCode': 'Invalid room code',
  'lobby.browseRooms': 'Browse Rooms',
  'lobby.publicRooms': 'Public Rooms',
  'lobby.noPublicRooms': 'No public rooms available',
  'lobby.makePublic': 'Public room',
  'lobby.refresh': 'Refresh',
  'lobby.playerCount': '{count}/{max}',
  'lobby.pickColor': 'Pick your color',
  'menu.multiplayer': 'Multiplayer',
};

describe('LobbyManager', () => {
  let container: HTMLElement;
  let callbacks: {
    onCreateRoom: ReturnType<typeof vi.fn>;
    onJoinRoom: ReturnType<typeof vi.fn>;
    onReady: ReturnType<typeof vi.fn>;
    onStart: ReturnType<typeof vi.fn>;
    onLeave: ReturnType<typeof vi.fn>;
    onBack: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    registerLocale('en', testTranslations);
    setLocale('en');

    container = document.createElement('div');
    container.style.display = 'none';
    document.body.appendChild(container);

    callbacks = {
      onCreateRoom: vi.fn(),
      onJoinRoom: vi.fn(),
      onReady: vi.fn(),
      onStart: vi.fn(),
      onLeave: vi.fn(),
      onBack: vi.fn(),
    };
  });

  afterEach(() => {
    container.remove();
  });

  function createLobby(): LobbyManager {
    return new LobbyManager(container, callbacks);
  }

  describe('show/hide', () => {
    it('shows the choose screen', () => {
      const lobby = createLobby();
      lobby.show();
      expect(lobby.isVisible).toBe(true);
      expect(container.style.display).toBe('');
      expect(container.innerHTML).toContain('MULTIPLAYER');
      expect(container.innerHTML).toContain('Create Room');
      expect(container.innerHTML).toContain('Join Room');
    });

    it('hides the overlay', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.hide();
      expect(lobby.isVisible).toBe(false);
      expect(container.style.display).toBe('none');
      expect(container.innerHTML).toBe('');
    });
  });

  describe('choose screen', () => {
    it('switches to create form on Create Room click', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-create')?.click();
      expect(container.querySelector('#input-nickname')).not.toBeNull();
      expect(container.querySelector('#btn-confirm-create')).not.toBeNull();
    });

    it('switches to join form on Join Room click', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-join')?.click();
      expect(container.querySelector('#input-nickname')).not.toBeNull();
      expect(container.querySelector('#input-room-code')).not.toBeNull();
      expect(container.querySelector('#btn-confirm-join')).not.toBeNull();
    });

    it('calls onBack when Back is clicked', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-back')?.click();
      expect(callbacks.onBack).toHaveBeenCalled();
    });
  });

  describe('create form', () => {
    it('calls onCreateRoom with nickname', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-create')?.click();

      const input = container.querySelector<HTMLInputElement>('#input-nickname');
      if (input) input.value = 'TestPlayer';

      container.querySelector<HTMLButtonElement>('#btn-confirm-create')?.click();
      expect(callbacks.onCreateRoom).toHaveBeenCalledWith('TestPlayer', false);
    });

    it('rejects too short nickname', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-create')?.click();

      const input = container.querySelector<HTMLInputElement>('#input-nickname');
      if (input) input.value = 'AB';

      container.querySelector<HTMLButtonElement>('#btn-confirm-create')?.click();
      expect(callbacks.onCreateRoom).not.toHaveBeenCalled();
    });
  });

  describe('join form', () => {
    it('calls onJoinRoom with nickname and code', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-join')?.click();

      const nickInput = container.querySelector<HTMLInputElement>('#input-nickname');
      const codeInput = container.querySelector<HTMLInputElement>('#input-room-code');
      if (nickInput) nickInput.value = 'TestPlayer';
      if (codeInput) codeInput.value = 'ABC123';

      container.querySelector<HTMLButtonElement>('#btn-confirm-join')?.click();
      expect(callbacks.onJoinRoom).toHaveBeenCalledWith('TestPlayer', 'ABC123');
    });

    it('rejects invalid room code', () => {
      const lobby = createLobby();
      lobby.show();
      container.querySelector<HTMLButtonElement>('#btn-join')?.click();

      const nickInput = container.querySelector<HTMLInputElement>('#input-nickname');
      const codeInput = container.querySelector<HTMLInputElement>('#input-room-code');
      if (nickInput) nickInput.value = 'TestPlayer';
      if (codeInput) codeInput.value = 'AB';

      container.querySelector<HTMLButtonElement>('#btn-confirm-join')?.click();
      expect(callbacks.onJoinRoom).not.toHaveBeenCalled();
    });
  });

  describe('room view', () => {
    const mockLobbyState: LobbyState = {
      roomId: 'ABC123',
      roomCode: 'ABC123',
      players: [
        { playerId: 'host-1', nickname: 'Alice', colorIndex: 0, classId: 'soldier', isReady: false, isHost: true },
        { playerId: 'p2', nickname: 'Bob', colorIndex: 1, classId: 'medic', isReady: true, isHost: false },
      ],
      maxPlayers: 4,
      canStart: true,
    };

    it('renders player list', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby(mockLobbyState);

      expect(container.innerHTML).toContain('Alice');
      expect(container.innerHTML).toContain('Bob');
      expect(container.innerHTML).toContain('ABC123');
    });

    it('shows Start button for host', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby(mockLobbyState);

      expect(container.querySelector('#btn-start-game')).not.toBeNull();
      expect(container.querySelector('#btn-toggle-ready')).toBeNull();
    });

    it('shows Ready toggle for non-host', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('p2');
      lobby.updateLobby(mockLobbyState);

      expect(container.querySelector('#btn-toggle-ready')).not.toBeNull();
      expect(container.querySelector('#btn-start-game')).toBeNull();
    });

    it('calls onStart when Start button clicked', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby(mockLobbyState);

      container.querySelector<HTMLButtonElement>('#btn-start-game')?.click();
      expect(callbacks.onStart).toHaveBeenCalled();
    });

    it('calls onReady when Ready button clicked', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('p2');
      lobby.updateLobby(mockLobbyState);

      container.querySelector<HTMLButtonElement>('#btn-toggle-ready')?.click();
      expect(callbacks.onReady).toHaveBeenCalled();
    });

    it('calls onLeave when Leave button clicked', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby(mockLobbyState);

      container.querySelector<HTMLButtonElement>('#btn-leave')?.click();
      expect(callbacks.onLeave).toHaveBeenCalled();
    });

    it('shows empty slots', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby(mockLobbyState);

      // 4 max - 2 players = 2 empty slots
      const waitingSlots = container.querySelectorAll('[style*="dashed"]');
      expect(waitingSlots.length).toBe(2);
    });

    it('disables Start button when canStart is false', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.setPlayerId('host-1');
      lobby.updateLobby({ ...mockLobbyState, canStart: false });

      const btn = container.querySelector<HTMLButtonElement>('#btn-start-game');
      expect(btn?.disabled).toBe(true);
    });
  });

  describe('error display', () => {
    it('shows error message', () => {
      const lobby = createLobby();
      lobby.show();
      lobby.showError('Something went wrong');
      expect(container.innerHTML).toContain('Something went wrong');
    });
  });
});

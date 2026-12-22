import type { LobbyState, PublicRoom } from '@shared/network/protocol';
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from '@shared/network/protocol';

import { t } from '../../i18n/translator';

import { renderBrowseView, renderChooseView, renderCreateForm, renderJoinForm, renderRoomView } from './lobby-views';

type LobbyView = 'choose' | 'create' | 'join' | 'room' | 'browse';

interface LobbyCallbacks {
  onCreateRoom: (nickname: string, isPublic: boolean) => void;
  onJoinRoom: (nickname: string, roomCode: string) => void;
  onReady: () => void;
  onStart: () => void;
  onLeave: () => void;
  onBack: () => void;
  onColorSelect?: (colorIndex: number) => void;
  onBrowseRooms?: () => void;
  onSpectate?: (roomCode: string) => void;
}

/**
 * Manages the multiplayer lobby HTML overlay.
 * Renders into `#lobby-overlay` div. Uses Tailwind + design tokens.
 *
 * Views: choose → create/join → room (player list + ready toggle)
 */
export class LobbyManager {
  private readonly root: HTMLElement;
  private readonly callbacks: LobbyCallbacks;
  private view: LobbyView = 'choose';
  private lobbyState: LobbyState | null = null;
  private localPlayerId: string | null = null;
  private errorMessage: string | null = null;
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;
  private _visible = false;
  private publicRooms: PublicRoom[] = [];

  constructor(container: HTMLElement, callbacks: LobbyCallbacks) {
    this.root = container;
    this.callbacks = callbacks;
  }

  get isVisible(): boolean {
    return this._visible;
  }

  /** Show the lobby starting at the choose screen. */
  show(): void {
    this.view = 'choose';
    this.lobbyState = null;
    this.errorMessage = null;
    this._visible = true;
    this.render();
  }

  /** Show the lobby room view directly (e.g. after game over → return to lobby). */
  showRoom(): void {
    this.view = 'room';
    this.errorMessage = null;
    this._visible = true;
    this.render();
  }

  /** Hide the lobby overlay. */
  hide(): void {
    this.cleanup();
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this._visible = false;
  }

  /** Set the local player ID (for identifying host / self). */
  setPlayerId(playerId: string): void {
    this.localPlayerId = playerId;
  }

  /** Update lobby state from server and re-render the room view. */
  updateLobby(state: LobbyState): void {
    this.lobbyState = state;
    this.errorMessage = null;
    this.view = 'room';
    this.render();
  }

  /** Show an error message on the current view. */
  showError(message: string): void {
    this.errorMessage = message;
    this.render();
  }

  /** Update the list of public rooms and re-render the browse view. */
  updatePublicRooms(rooms: PublicRoom[]): void {
    this.publicRooms = rooms;
    if (this.view === 'browse') {
      this.render();
    }
  }

  private render(): void {
    this.cleanup();
    let html: string;

    switch (this.view) {
      case 'choose':
        html = renderChooseView(this.errorMessage);
        break;
      case 'create':
        html = renderCreateForm(this.errorMessage);
        break;
      case 'join':
        html = renderJoinForm(this.errorMessage);
        break;
      case 'room':
        html = this.lobbyState
          ? renderRoomView(this.lobbyState, this.localPlayerId, this.errorMessage, this.isLocalReady())
          : '';
        break;
      case 'browse':
        html = renderBrowseView(this.publicRooms, this.errorMessage);
        break;
    }

    this.root.innerHTML = html;
    this.root.style.display = '';
    this.bindEvents();
    this.focusFirst();
  }

  private bindEvents(): void {
    // Choose screen
    this.root.querySelector('#btn-create')?.addEventListener('click', () => {
      this.view = 'create';
      this.errorMessage = null;
      this.render();
    });
    this.root.querySelector('#btn-join')?.addEventListener('click', () => {
      this.view = 'join';
      this.errorMessage = null;
      this.render();
    });
    this.root.querySelector('#btn-browse')?.addEventListener('click', () => {
      this.view = 'browse';
      this.errorMessage = null;
      this.publicRooms = [];
      this.render();
      if (this.callbacks.onBrowseRooms) {
        this.callbacks.onBrowseRooms();
      }
    });
    this.root.querySelector('#btn-back')?.addEventListener('click', () => {
      this.callbacks.onBack();
    });

    // Create / Join forms
    this.root.querySelector('#btn-confirm-create')?.addEventListener('click', () => {
      this.handleCreate();
    });
    this.root.querySelector('#btn-confirm-join')?.addEventListener('click', () => {
      this.handleJoin();
    });
    this.root.querySelector('#btn-form-back')?.addEventListener('click', () => {
      this.view = 'choose';
      this.errorMessage = null;
      this.render();
    });

    // Enter key submits forms
    this.root.querySelector('#input-nickname')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        if (this.view === 'create') {
          this.handleCreate();
        }
      }
    });
    this.root.querySelector('#input-room-code')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        this.handleJoin();
      }
    });

    // Color picker swatches
    this.root.querySelectorAll('.lobby-color-swatch').forEach((el) => {
      el.addEventListener('click', () => {
        if ((el as HTMLElement).dataset.locked === 'true') return; // rank-gated color
        const idx = Number((el as HTMLElement).dataset.colorIndex);
        if (!isNaN(idx) && this.callbacks.onColorSelect) {
          this.callbacks.onColorSelect(idx);
        }
      });
    });

    // Browse screen: room rows
    this.root.querySelectorAll('.lobby-room-row').forEach((el) => {
      el.addEventListener('click', () => {
        const code = (el as HTMLElement).dataset.roomCode;
        if (code) {
          // Switch to join form with pre-filled code
          this.view = 'join';
          this.errorMessage = null;
          this.render();
          const codeInput = this.root.querySelector<HTMLInputElement>('#input-room-code');
          if (codeInput) {
            codeInput.value = code;
          }
        }
      });
    });
    // Browse screen: spectate buttons
    this.root.querySelectorAll('.lobby-spectate-btn').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = (el as HTMLElement).dataset.spectateCode;
        if (code && this.callbacks.onSpectate) {
          this.callbacks.onSpectate(code);
        }
      });
    });

    // Browse screen: refresh
    this.root.querySelector('#btn-refresh')?.addEventListener('click', () => {
      if (this.callbacks.onBrowseRooms) {
        this.callbacks.onBrowseRooms();
      }
    });

    // Room screen
    this.root.querySelector('#btn-start-game')?.addEventListener('click', () => {
      this.callbacks.onStart();
    });
    this.root.querySelector('#btn-toggle-ready')?.addEventListener('click', () => {
      this.callbacks.onReady();
    });
    this.root.querySelector('#btn-leave')?.addEventListener('click', () => {
      this.callbacks.onLeave();
    });
    this.root.querySelector('#btn-copy-code')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const code = btn.dataset.code ?? '';
      navigator.clipboard.writeText(code).then(
        () => {
          btn.textContent = '✓';
          setTimeout(() => { btn.textContent = '📋'; }, 2000);
        },
        () => {
          // Silent failure hurts more here than elsewhere: without the room
          // code nobody can join (#595).
          btn.textContent = '✕';
          setTimeout(() => { btn.textContent = '📋'; }, 2500);
        },
      );
    });

    // ESC key
    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this._visible) {
        e.stopPropagation();
        if (this.view === 'room') {
          this.callbacks.onLeave();
        } else if (this.view === 'create' || this.view === 'join' || this.view === 'browse') {
          this.view = 'choose';
          this.errorMessage = null;
          this.render();
        } else {
          this.callbacks.onBack();
        }
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);
  }

  private handleCreate(): void {
    const nickname = this.getNicknameValue();
    if (!nickname) return;
    const isPublic = this.root.querySelector<HTMLInputElement>('#input-public')?.checked ?? false;
    localStorage.setItem('zk-nickname', nickname);
    this.callbacks.onCreateRoom(nickname, isPublic);
  }

  private handleJoin(): void {
    const nickname = this.getNicknameValue();
    if (!nickname) return;

    const codeInput = this.root.querySelector<HTMLInputElement>('#input-room-code');
    const code = codeInput?.value.trim().toUpperCase() ?? '';
    if (code.length !== 6 || !/^[A-Z0-9]+$/.test(code)) {
      this.errorMessage = t('lobby.invalidCode');
      this.render();
      return;
    }

    localStorage.setItem('zk-nickname', nickname);
    this.callbacks.onJoinRoom(nickname, code);
  }

  private getNicknameValue(): string | null {
    const input = this.root.querySelector<HTMLInputElement>('#input-nickname');
    const val = input?.value.trim() ?? '';
    if (val.length < NICKNAME_MIN_LENGTH || val.length > NICKNAME_MAX_LENGTH) {
      this.errorMessage = t('lobby.invalidNickname', { min: NICKNAME_MIN_LENGTH, max: NICKNAME_MAX_LENGTH });
      this.render();
      return null;
    }
    return val;
  }

  private isLocalReady(): boolean {
    if (!this.lobbyState || !this.localPlayerId) return false;
    const local = this.lobbyState.players.find((p) => p.playerId === this.localPlayerId);
    return local?.isReady ?? false;
  }

  private cleanup(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown, true);
      this.boundKeydown = null;
    }
  }

  private focusFirst(): void {
    const input = this.root.querySelector<HTMLElement>('input:not([disabled])');
    if (input) {
      input.focus();
      return;
    }
    const btn = this.root.querySelector<HTMLElement>('button:not([disabled])');
    btn?.focus();
  }

}

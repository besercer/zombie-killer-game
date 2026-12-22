/**
 * Pure HTML rendering functions for the lobby overlay.
 *
 * Each function returns an HTML string for a specific lobby view.
 * State is passed in as arguments — no side effects, no DOM access.
 */

import { PLAYER_COLORS_CSS } from '@shared/game/components/player-colors';
import type { LobbyPlayer, LobbyState, PublicRoom } from '@shared/network/protocol';
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from '@shared/network/protocol';

import { getColorUnlockRank, isColorUnlocked } from '../../game/progression/progression-store';
import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

// ── Error Banner ──

export function renderErrorBanner(errorMessage: string | null): string {
  if (!errorMessage) return '';
  return `
    <p style="color: var(--danger-text); font-size: var(--text-caption)" class="w-full text-center">
      ${t('lobby.error', { message: escapeHtml(errorMessage) })}
    </p>
  `;
}

// ── Choose View ──

export function renderChooseView(errorMessage: string | null): string {
  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('lobby.title')}"
         style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-8 select-none">
        <h1 class="font-bold tracking-tight"
            style="font-size: var(--text-title); color: var(--accent-primary);
                   text-shadow: 0 0 30px var(--accent-glow-strong)">
          ${t('lobby.title')}
        </h1>
        ${renderErrorBanner(errorMessage)}
        <div class="flex flex-col gap-3">
          <button id="btn-create" class="menu-btn menu-btn-primary">
            ${t('lobby.createRoom')}
          </button>
          <button id="btn-join" class="menu-btn menu-btn-ghost">
            ${t('lobby.joinRoom')}
          </button>
          <button id="btn-browse" class="menu-btn menu-btn-ghost">
            ${t('lobby.browseRooms')}
          </button>
          <button id="btn-back" class="menu-btn menu-btn-ghost">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    </div>
  `;
}

// ── Create Room Form ──

export function renderCreateForm(errorMessage: string | null): string {
  const savedNick = localStorage.getItem('zk-nickname') ?? '';
  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('lobby.title')}"
         style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-md)">
        <h2 class="font-semibold"
            style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('lobby.createRoom')}
        </h2>
        ${renderErrorBanner(errorMessage)}
        <div class="flex flex-col gap-3 w-full">
          <label style="color: var(--text-secondary); font-size: var(--text-caption)">
            ${t('lobby.nickname')}
          </label>
          <input id="input-nickname" type="text"
                 class="w-full px-4 py-2 rounded"
                 style="background: var(--bg-elevated); color: var(--text-primary);
                        border: 1px solid var(--border-default); font-size: var(--text-body);
                        outline: none"
                 placeholder="${t('lobby.nickname')}"
                 minlength="${String(NICKNAME_MIN_LENGTH)}"
                 maxlength="${String(NICKNAME_MAX_LENGTH)}"
                 value="${escapeHtml(savedNick)}"
                 data-mode="create" />
          <label class="flex items-center gap-2 cursor-pointer"
                 style="color: var(--text-secondary); font-size: var(--text-caption)">
            <input id="input-public" type="checkbox"
                   style="accent-color: var(--accent-primary); width: 16px; height: 16px" />
            ${t('lobby.makePublic')}
          </label>
        </div>
        <div class="flex gap-3 w-full">
          <button id="btn-confirm-create" class="menu-btn menu-btn-primary flex-1">
            ${t('lobby.createRoom')}
          </button>
          <button id="btn-form-back" class="menu-btn menu-btn-ghost flex-1">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    </div>
  `;
}

// ── Join Room Form ──

export function renderJoinForm(errorMessage: string | null): string {
  const savedNick = localStorage.getItem('zk-nickname') ?? '';
  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('lobby.title')}"
         style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-md)">
        <h2 class="font-semibold"
            style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('lobby.joinRoom')}
        </h2>
        ${renderErrorBanner(errorMessage)}
        <div class="flex flex-col gap-3 w-full">
          <label style="color: var(--text-secondary); font-size: var(--text-caption)">
            ${t('lobby.nickname')}
          </label>
          <input id="input-nickname" type="text"
                 class="w-full px-4 py-2 rounded"
                 style="background: var(--bg-elevated); color: var(--text-primary);
                        border: 1px solid var(--border-default); font-size: var(--text-body);
                        outline: none"
                 placeholder="${t('lobby.nickname')}"
                 minlength="${String(NICKNAME_MIN_LENGTH)}"
                 maxlength="${String(NICKNAME_MAX_LENGTH)}"
                 value="${escapeHtml(savedNick)}" />
          <label style="color: var(--text-secondary); font-size: var(--text-caption)">
            ${t('lobby.roomCode')}
          </label>
          <input id="input-room-code" type="text"
                 class="w-full px-4 py-2 rounded uppercase tracking-widest text-center"
                 style="background: var(--bg-elevated); color: var(--text-primary);
                        border: 1px solid var(--border-default); font-size: var(--text-body);
                        outline: none; letter-spacing: 0.25em"
                 placeholder="ABC123"
                 maxlength="6" />
        </div>
        <div class="flex gap-3 w-full">
          <button id="btn-confirm-join" class="menu-btn menu-btn-primary flex-1">
            ${t('lobby.join')}
          </button>
          <button id="btn-form-back" class="menu-btn menu-btn-ghost flex-1">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    </div>
  `;
}

// ── Room View ──

export function renderPlayerRow(player: LobbyPlayer, localPlayerId: string | null): string {
  const isLocal = player.playerId === localPlayerId;
  const borderColor = isLocal ? 'var(--accent-primary)' : 'var(--border-default)';
  const colorCss = PLAYER_COLORS_CSS[player.colorIndex] ?? '#44cc44';
  return `
    <div class="flex items-center justify-between px-4 py-3 rounded"
         style="background: var(--bg-elevated); border: 1px solid ${borderColor}">
      <div class="flex items-center gap-2">
        <span style="display:inline-block; width:14px; height:14px; border-radius:50%;
                     background:${colorCss}; border:2px solid rgba(255,255,255,0.3); flex-shrink:0"></span>
        <span style="color: var(--text-primary); font-size: var(--text-body)">
          ${escapeHtml(player.nickname)}
        </span>
        ${player.isHost ? `<span class="px-2 py-0.5 rounded text-xs font-semibold"
            style="background: var(--accent-primary); color: var(--bg-base)">
            ${t('lobby.host')}
          </span>` : ''}
      </div>
      <span style="color: ${player.isReady || player.isHost ? 'var(--hp-full)' : 'var(--text-tertiary)'}; font-size: var(--text-caption)">
        ${player.isReady || player.isHost ? t('lobby.ready') : t('lobby.notReady')}
      </span>
    </div>
  `;
}

export function renderColorPicker(state: LobbyState, localPlayerId: string | null): string {
  const localPlayer = state.players.find((p) => p.playerId === localPlayerId);
  if (!localPlayer) return '';

  const takenColors = new Set(
    state.players
      .filter((p) => p.playerId !== localPlayerId)
      .map((p) => p.colorIndex),
  );

  const swatches = PLAYER_COLORS_CSS.map((css, i) => {
    const isSelected = localPlayer.colorIndex === i;
    const isTaken = takenColors.has(i);
    const isLocked = !isColorUnlocked(i);
    const border = isSelected ? '2px solid white' : '2px solid transparent';
    const opacity = isTaken || isLocked ? '0.25' : '1';
    const cursor = isTaken || isLocked ? 'not-allowed' : 'pointer';
    const size = isSelected ? '28px' : '24px';
    if (isLocked) {
      const gateRank = getColorUnlockRank(i);
      const tooltip = t('prestige.locked', { rank: gateRank ? t(`rank.${gateRank.id}`) : '' });
      return `<span class="lobby-color-swatch" data-color-index="${String(i)}" data-locked="true"
                  role="img" aria-label="${tooltip}" title="${tooltip}"
                  style="display:inline-block; position:relative; width:${size}; height:${size}; border-radius:50%;
                         background:${css}; border:${border}; opacity:${opacity}; filter:grayscale(0.6);
                         cursor:${cursor}; transition: all 0.15s ease">
                  <span aria-hidden="true" style="position:absolute; inset:0; display:flex;
                        align-items:center; justify-content:center; font-size:11px">&#128274;</span>
                </span>`;
    }
    return `<span class="lobby-color-swatch" data-color-index="${String(i)}"
                  style="display:inline-block; width:${size}; height:${size}; border-radius:50%;
                         background:${css}; border:${border}; opacity:${opacity};
                         cursor:${cursor}; transition: all 0.15s ease"></span>`;
  }).join('');

  return `
    <div class="flex flex-col items-center gap-2 w-full">
      <span style="color: var(--text-secondary); font-size: var(--text-caption)">
        ${t('lobby.pickColor')}
      </span>
      <div class="flex gap-2 justify-center flex-wrap">${swatches}</div>
    </div>
  `;
}

function renderEmptySlots(count: number): string {
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `
      <div class="flex items-center justify-center px-4 py-3 rounded"
           style="background: var(--bg-elevated); border: 1px dashed var(--border-default); opacity: 0.4">
        <span style="color: var(--text-tertiary); font-size: var(--text-caption)">
          ${t('lobby.waiting')}
        </span>
      </div>
    `;
  }
  return html;
}

export function renderRoomView(
  state: LobbyState,
  localPlayerId: string | null,
  errorMessage: string | null,
  isLocalReady: boolean,
): string {
  const isHost = state.players.some(
    (p) => p.playerId === localPlayerId && p.isHost,
  );

  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('lobby.title')}"
         style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-md)">
        <h2 class="font-semibold"
            style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('lobby.title')}
        </h2>
        <div class="flex items-center gap-2">
          <span class="font-mono font-bold tracking-widest px-4 py-2 rounded"
                style="background: var(--bg-elevated); color: var(--accent-primary);
                       font-size: var(--text-heading); border: 1px solid var(--accent-primary);
                       letter-spacing: 0.2em">
            ${escapeHtml(state.roomCode)}
          </span>
          <button id="btn-copy-code" class="px-2 py-2 rounded"
                  data-code="${escapeHtml(state.roomCode)}"
                  aria-label="${t('lobby.copyCode')}"
                  style="background: var(--bg-elevated); border: 1px solid var(--border-default);
                         color: var(--text-secondary); cursor: pointer; font-size: 1.1rem;
                         transition: border-color 0.15s ease"
                  title="${t('lobby.copyCode')}">📋</button>
        </div>
        <p style="color: var(--text-secondary); font-size: var(--text-caption)">
          ${t('lobby.players', { count: state.players.length, max: state.maxPlayers })}
          ${state.spectatorCount ? ` &nbsp;&#128065; ${String(state.spectatorCount)}` : ''}
        </p>
        ${renderErrorBanner(errorMessage)}
        <div class="flex flex-col gap-2 w-full">
          ${state.players.map((p) => renderPlayerRow(p, localPlayerId)).join('')}
          ${renderEmptySlots(state.maxPlayers - state.players.length)}
        </div>
        ${renderColorPicker(state, localPlayerId)}
        <div class="flex gap-3 w-full">
          ${isHost ? `
            <button id="btn-start-game" class="menu-btn menu-btn-primary flex-1"
                    ${state.canStart ? '' : 'disabled'}>
              ${t('lobby.start')}
            </button>
          ` : `
            <button id="btn-toggle-ready" class="menu-btn menu-btn-primary flex-1">
              ${isLocalReady ? t('lobby.notReady') : t('lobby.ready')}
            </button>
          `}
          <button id="btn-leave" class="menu-btn menu-btn-ghost flex-1">
            ${t('lobby.leave')}
          </button>
        </div>
      </div>
    </div>
  `;
}

// ── Browse View ──

export function renderBrowseView(rooms: PublicRoom[], errorMessage: string | null): string {
  const roomRows = rooms.length > 0
    ? rooms.map((room) => `
        <div class="flex items-center justify-between px-4 py-3 rounded lobby-room-row"
             data-room-code="${escapeHtml(room.code)}"
             style="background: var(--bg-elevated); border: 1px solid var(--border-default);
                    cursor: pointer; transition: border-color 0.15s ease">
          <div class="flex flex-col gap-1">
            <span style="color: var(--text-primary); font-size: var(--text-body)">
              ${escapeHtml(room.hostNickname)}
            </span>
            <span class="font-mono" style="color: var(--text-tertiary); font-size: var(--text-caption)">
              ${escapeHtml(room.code)}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <span style="color: var(--accent-primary); font-size: var(--text-caption)">
              ${t('lobby.playerCount', { count: room.playerCount, max: room.maxPlayers })}
              ${room.spectatorCount ? ` &#128065; ${String(room.spectatorCount)}` : ''}
            </span>
            <button class="lobby-spectate-btn px-2 py-1 rounded"
                    data-spectate-code="${escapeHtml(room.code)}"
                    style="background: var(--bg-base); border: 1px solid var(--border-default);
                           color: var(--text-secondary); cursor: pointer; font-size: var(--text-caption);
                           pointer-events: all"
                    onclick="event.stopPropagation()">
              ${t('spectator.joinAs')}
            </button>
          </div>
        </div>
      `).join('')
    : `<p class="text-center py-4" style="color: var(--text-tertiary); font-size: var(--text-caption)">
         ${t('lobby.noPublicRooms')}
       </p>`;

  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('lobby.title')}"
         style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-md)">
        <h2 class="font-semibold"
            style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('lobby.publicRooms')}
        </h2>
        ${renderErrorBanner(errorMessage)}
        <div class="flex flex-col gap-2 w-full" style="max-height: 300px; overflow-y: auto">
          ${roomRows}
        </div>
        <div class="flex gap-3 w-full">
          <button id="btn-refresh" class="menu-btn menu-btn-primary flex-1">
            ${t('lobby.refresh')}
          </button>
          <button id="btn-form-back" class="menu-btn menu-btn-ghost flex-1">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    </div>
  `;
}

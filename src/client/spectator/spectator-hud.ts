import { t } from '../i18n/translator';
import { escapeHtml } from '../ui/escape-html';

/**
 * Minimal HUD for spectators: shows current view mode, player list,
 * and spectator controls hint.
 */
export class SpectatorHUD {
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  show(): void {
    this.container.style.display = '';
    this.container.innerHTML = this.render(0, false, [], 0);
  }

  hide(): void {
    this.container.style.display = 'none';
    this.container.innerHTML = '';
  }

  update(watchedIndex: number, isFreeCam: boolean, playerNicknames: string[], spectatorCount: number): void {
    this.container.innerHTML = this.render(watchedIndex, isFreeCam, playerNicknames, spectatorCount);
  }

  private render(watchedIndex: number, isFreeCam: boolean, playerNicknames: string[], spectatorCount: number): string {
    const watchedNick = playerNicknames[watchedIndex];
    const viewLabel = isFreeCam
      ? t('spectator.freeCam')
      : (watchedNick
        ? `${t('spectator.watching')}: ${escapeHtml(watchedNick)}`
        : t('spectator.watching'));

    const playerBtns = playerNicknames.map((nick, i) => `
      <button class="spectator-player-btn${i === watchedIndex && !isFreeCam ? ' active' : ''}"
              data-spectator-idx="${String(i)}"
              style="background:${i === watchedIndex && !isFreeCam ? 'var(--accent-primary)' : 'var(--bg-elevated)'};
                     color:var(--text-primary); border:1px solid var(--border-default);
                     border-radius:4px; padding:2px 8px; cursor:pointer; font-size:var(--text-caption)">
        ${String(i + 1)}: ${escapeHtml(nick)}
      </button>`).join('');

    return `
      <div class="spectator-hud" role="status" aria-label="${t('spectator.spectating')}">
        <div class="spectator-view-label">${viewLabel}</div>
        ${playerBtns ? `<div class="spectator-player-list">${playerBtns}</div>` : ''}
        <div class="spectator-controls">
          <span>1-4: ${t('spectator.switchPlayer')}</span>
          <span>F: ${t('spectator.freeCam')}</span>
          ${spectatorCount > 0 ? `<span>&#128065; ${String(spectatorCount)}</span>` : ''}
        </div>
      </div>`;
  }
}

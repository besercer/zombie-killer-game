/**
 * Profile page — shows career stats and recent games for a given nickname.
 *
 * Accessed from:
 * - Leaderboard: clicking a nickname
 * - Main menu: "Mein Profil" button for logged-in users
 */

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

const CLASS_ICONS: Record<string, string> = {
  soldier: '⊕',
  medic: '✚',
  scout: '◈',
  engineer: '⚙',
  demolitions: '💥',
};

function formatPlaytime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${String(hours)}h ${String(minutes)}m`;
  return `${String(minutes)}m`;
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

interface RecentGame {
  wave: number;
  kills: number;
  accuracy: number;
  characterClass: string;
  difficulty: string;
  createdAt: string;
}

interface ProfileData {
  nickname: string;
  memberSince: string | null;
  totalGames: number;
  totalKills: number;
  totalBossKills: number;
  bestWave: number;
  bestKills: number;
  totalPlaytimeSeconds: number;
  avgAccuracy: number;
  favoriteClass: string;
  recentGames: RecentGame[];
}

/**
 * Player profile overlay — renders into a provided container element.
 * Fetches profile data from GET /api/v1/profile/:nickname on show().
 */
export class ProfilePage {
  private readonly container: HTMLElement;
  private readonly onClose: () => void;
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;

  constructor(container: HTMLElement, onClose: () => void) {
    this.container = container;
    this.onClose = onClose;
    container.style.display = 'none';
  }

  async show(nickname: string): Promise<void> {
    // Remove previous keydown listener if still attached.
    this.removeKeydownListener();

    this.container.style.display = '';
    this.container.innerHTML = this.renderLoading(nickname);
    this.bindCloseButton();
    this.attachKeydownListener();

    try {
      const res = await fetch(`/api/v1/profile/${encodeURIComponent(nickname)}`);
      if (!res.ok) {
        this.container.innerHTML = this.renderError(nickname);
        this.bindCloseButton();
        return;
      }
      const json = (await res.json()) as { data: ProfileData };
      this.container.innerHTML = this.renderProfile(json.data);
    } catch {
      this.container.innerHTML = this.renderError(nickname);
    }
    this.bindCloseButton();
  }

  hide(): void {
    this.removeKeydownListener();
    this.container.style.display = 'none';
    this.container.innerHTML = '';
  }

  private close(): void {
    this.hide();
    this.onClose();
  }

  private attachKeydownListener(): void {
    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    };
    document.addEventListener('keydown', this.boundKeydown, true);
  }

  private removeKeydownListener(): void {
    if (this.boundKeydown) {
      document.removeEventListener('keydown', this.boundKeydown, true);
      this.boundKeydown = null;
    }
  }

  private bindCloseButton(): void {
    this.container.querySelectorAll('.btn-profile-close').forEach((btn) => {
      btn.addEventListener('click', () => { this.close(); });
    });
  }

  private renderLoading(nickname: string): string {
    return `
      <div class="profile-overlay" role="dialog" aria-label="${escapeHtml(t('profile.title'))}" aria-modal="true">
        <div class="profile-panel">
          ${this.renderHeader(nickname)}
          <div style="color: var(--text-tertiary); text-align: center; padding: 2rem">
            ${escapeHtml(t('leaderboard.loading'))}
          </div>
        </div>
      </div>`;
  }

  private renderError(nickname: string): string {
    return `
      <div class="profile-overlay" role="dialog" aria-label="${escapeHtml(t('profile.title'))}" aria-modal="true">
        <div class="profile-panel">
          ${this.renderHeader(nickname)}
          <div style="color: var(--danger-text); text-align: center; padding: 2rem">
            ${escapeHtml(t('leaderboard.error'))}
          </div>
          <div style="display:flex;justify-content:center;margin-top:1rem">
            <button class="btn-profile-close menu-btn menu-btn-primary">
              ${escapeHtml(t('leaderboard.close'))}
            </button>
          </div>
        </div>
      </div>`;
  }

  private renderHeader(nickname: string): string {
    return `
      <div class="profile-header">
        <h2 style="margin:0;font-size:var(--text-heading);color:var(--text-primary)">${escapeHtml(nickname)}</h2>
        <button class="btn-profile-close menu-btn menu-btn-ghost" aria-label="${escapeHtml(t('leaderboard.close'))}">✕</button>
      </div>`;
  }

  private renderProfile(data: ProfileData): string {
    const icon = CLASS_ICONS[data.favoriteClass] ?? '⊕';
    const classKey = `character.class.${data.favoriteClass}`;
    const classLabel = t(classKey) !== classKey ? t(classKey) : data.favoriteClass;

    const recentGamesHtml =
      data.recentGames.length === 0
        ? `<div style="color:var(--text-tertiary);padding:0.5rem 0">${escapeHtml(t('profile.noGames'))}</div>`
        : data.recentGames
            .map((g) => {
              const gIcon = CLASS_ICONS[g.characterClass] ?? '⊕';
              const diffKey = `difficulty.${g.difficulty}`;
              const diffLabel = t(diffKey) !== diffKey ? t(diffKey) : g.difficulty;
              return `
            <div class="profile-game-row" data-testid="profile-game-row">
              <span title="${escapeHtml(diffLabel)}">${gIcon}</span>
              <span>${escapeHtml(t('leaderboard.wave'))} ${String(g.wave)}</span>
              <span>☠ ${String(g.kills)}</span>
              <span>${String(g.accuracy)}%</span>
              <span style="color:var(--text-tertiary)">${formatDate(g.createdAt)}</span>
            </div>`;
            })
            .join('');

    return `
      <div class="profile-overlay" role="dialog" aria-label="${escapeHtml(t('profile.title'))}" aria-modal="true">
        <div class="profile-panel">
          <div class="profile-header">
            <div style="display:flex;align-items:center;gap:1rem">
              <div class="profile-avatar" aria-hidden="true">${icon}</div>
              <div>
                <h2 style="margin:0;font-size:var(--text-heading);color:var(--text-primary)">${escapeHtml(data.nickname)}</h2>
                ${data.memberSince
                  ? `<div style="color:var(--text-tertiary);font-size:var(--text-caption)">
                       ${escapeHtml(t('profile.memberSince'))} ${formatDate(data.memberSince)}
                     </div>`
                  : ''}
              </div>
            </div>
            <button class="btn-profile-close menu-btn menu-btn-ghost" aria-label="${escapeHtml(t('leaderboard.close'))}">✕</button>
          </div>

          <div class="profile-stats-grid" data-testid="profile-stats-grid">
            <div class="profile-stat">
              <div class="profile-stat-value" data-testid="profile-total-games">${String(data.totalGames)}</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.totalGames'))}</div>
            </div>
            <div class="profile-stat">
              <div class="profile-stat-value" data-testid="profile-total-kills">${String(data.totalKills)}</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.totalKills'))}</div>
            </div>
            <div class="profile-stat">
              <div class="profile-stat-value" data-testid="profile-best-wave">${String(data.bestWave)}</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.bestWave'))}</div>
            </div>
            <div class="profile-stat">
              <div class="profile-stat-value" data-testid="profile-accuracy">${String(data.avgAccuracy)}%</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.accuracy'))}</div>
            </div>
            <div class="profile-stat">
              <div class="profile-stat-value" data-testid="profile-playtime">${formatPlaytime(data.totalPlaytimeSeconds)}</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.playtime'))}</div>
            </div>
            <div class="profile-stat">
              <div class="profile-stat-value">${icon} ${escapeHtml(classLabel)}</div>
              <div class="profile-stat-label">${escapeHtml(t('profile.stats.favoriteClass'))}</div>
            </div>
          </div>

          <div class="profile-section">
            <h3>${escapeHtml(t('profile.recentGames'))}</h3>
            <div class="profile-games-list" data-testid="profile-games-list">
              ${recentGamesHtml}
            </div>
          </div>

          <div style="display:flex;justify-content:center;margin-top:1.25rem">
            <button class="btn-profile-close menu-btn menu-btn-primary">
              ${escapeHtml(t('leaderboard.close'))}
            </button>
          </div>
        </div>
      </div>`;
  }
}

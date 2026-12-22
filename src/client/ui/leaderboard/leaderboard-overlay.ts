/**
 * Leaderboard overlay — full-screen table of top highscores.
 *
 * Fetches from GET /api/v1/highscores (same origin, proxied in dev).
 * Supports sorting by wave or kills, loading/empty/error states.
 * Uses Tailwind + design tokens, same overlay pattern as ShopManager.
 */

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

/** Shape of a highscore entry returned by the API. */
export interface LeaderboardEntry {
  id: number;
  nickname: string;
  wave: number;
  kills: number;
  bossKills: number;
  accuracy: number;
  damagDealt: number;
  durationSeconds: number;
  playerCount: number;
  createdAt: string;
  characterClass?: string;
  difficulty?: string;
}

/** API response shape for highscore list endpoints. */
interface HighscoreListResponse {
  data: LeaderboardEntry[];
  meta: { total: number };
}

type SortMode = 'wave' | 'kills';
type PeriodFilter = 'alltime' | 'month' | 'week';

interface LeaderboardFilter {
  period: PeriodFilter;
  difficulty: string;
  characterClass: string;
}

/**
 * Manages the leaderboard HTML overlay.
 * Renders into a provided container element. Uses Tailwind + design tokens.
 */
export class LeaderboardOverlay {
  private readonly root: HTMLElement;
  private readonly onClose: () => void;
  private readonly onViewProfile: ((nickname: string) => void) | null;
  private readonly apiBaseUrl: string;
  private visible = false;
  private entries: LeaderboardEntry[] = [];
  private sortMode: SortMode = 'wave';
  private loading = false;
  private errorMessage = '';
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;
  private filter: LeaderboardFilter = { period: 'alltime', difficulty: '', characterClass: '' };

  constructor(
    container: HTMLElement,
    callbacks: { onClose: () => void; onViewProfile?: (nickname: string) => void },
    apiBaseUrl = '',
  ) {
    this.root = container;
    this.onClose = callbacks.onClose;
    this.onViewProfile = callbacks.onViewProfile ?? null;
    this.apiBaseUrl = apiBaseUrl;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  async show(): Promise<void> {
    this.visible = true;
    this.loading = true;
    this.errorMessage = '';
    this.entries = [];
    this.filter = { period: 'alltime', difficulty: '', characterClass: '' };
    this.renderState();
    this.root.style.display = '';
    this.bindEvents();

    await this.fetchHighscores();
  }

  hide(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
      this.boundKeydown = null;
    }
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this.visible = false;
  }

  /** Sort entries and re-render. */
  setSort(mode: SortMode): void {
    this.sortMode = mode;
    this.sortEntries();
    this.renderState();
    this.bindEvents();
  }

  private async fetchHighscores(): Promise<void> {
    try {
      const params = new URLSearchParams();
      if (this.filter.period !== 'alltime') params.append('period', this.filter.period);
      if (this.filter.difficulty) params.append('difficulty', this.filter.difficulty);
      if (this.filter.characterClass) params.append('class', this.filter.characterClass);

      const qs = params.toString();
      const url = `${this.apiBaseUrl}/api/v1/highscores${qs ? `?${qs}` : ''}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${String(response.status)}`);
      }

      const body = (await response.json()) as HighscoreListResponse;
      this.entries = body.data;
      this.sortEntries();
      this.loading = false;
    } catch (error: unknown) {
      console.error('[leaderboard] Failed to fetch highscores', error);
      this.loading = false;
      this.errorMessage = t('leaderboard.error');
    }

    this.renderState();
    this.bindEvents();
  }

  /** Apply a filter and refetch. */
  applyFilter(key: keyof LeaderboardFilter, value: string): void {
    this.filter = { ...this.filter, [key]: value };
    this.loading = true;
    this.entries = [];
    this.errorMessage = '';
    this.renderState();
    this.bindEvents();
    void this.fetchHighscores();
  }

  private sortEntries(): void {
    if (this.sortMode === 'kills') {
      this.entries.sort((a, b) => b.kills - a.kills || b.wave - a.wave);
    } else {
      this.entries.sort((a, b) => b.wave - a.wave || b.kills - a.kills);
    }
  }

  private renderState(): void {
    if (this.loading) {
      this.root.innerHTML = this.renderFrame(this.renderLoading());
    } else if (this.errorMessage.length > 0) {
      this.root.innerHTML = this.renderFrame(this.renderError());
    } else if (this.entries.length === 0) {
      this.root.innerHTML = this.renderFrame(this.renderEmpty());
    } else {
      this.root.innerHTML = this.renderFrame(this.renderTable());
    }
  }

  private renderFrame(content: string): string {
    return `
      <div class="flex items-center justify-center w-full h-full" data-testid="leaderboard-backdrop"
           style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop); z-index: 50; position: fixed; inset: 0">
        <div class="flex flex-col items-center gap-4 select-none w-full" style="max-width: var(--modal-width-lg); max-height: 88vh; padding: 2rem">
          <h2 class="font-bold" style="font-size: var(--text-title); color: var(--accent-primary); text-shadow: 0 0 30px var(--accent-glow-strong)"
              data-testid="leaderboard-title">
            ${t('leaderboard.title')}
          </h2>
          ${this.renderFilterControls()}
          ${this.renderSortButtons()}
          <div class="w-full overflow-y-auto" style="flex: 1; min-height: 0">
            ${content}
          </div>
          <div class="flex flex-col items-center gap-2">
            <button id="leaderboard-close" class="menu-btn menu-btn-ghost" data-testid="leaderboard-close">
              ${t('leaderboard.close')}
            </button>
            <span style="font-size: var(--text-caption); color: var(--text-tertiary)" data-testid="leaderboard-hint">
              ${t('leaderboard.hint')}
            </span>
          </div>
        </div>
      </div>
    `;
  }

  private renderFilterControls(): string {
    const periods: [PeriodFilter, string][] = [
      ['alltime', t('leaderboard.periodAllTime')],
      ['month', t('leaderboard.periodMonth')],
      ['week', t('leaderboard.periodWeek')],
    ];
    const periodBtns = periods.map(([val, label]) => {
      const active = this.filter.period === val;
      return `<button class="menu-btn menu-btn-compact ${active ? 'menu-btn-primary' : 'menu-btn-ghost'}"
                      data-filter-period="${val}">${label}</button>`;
    }).join('');

    const diffOpts = (
      [['', t('leaderboard.allDifficulties')],
      ['easy', t('difficulty.easy')],
      ['normal', t('difficulty.normal')],
      ['hard', t('difficulty.hard')],
      ['extreme', t('difficulty.extreme')]] as [string, string][]
    ).map(([val, label]) =>
      `<option value="${val}" ${this.filter.difficulty === val ? 'selected' : ''}>${escapeHtml(label)}</option>`
    ).join('');

    const classOpts = (
      [['', t('leaderboard.allClasses')],
      ['soldier', t('character.class.soldier')],
      ['medic', t('character.class.medic')],
      ['scout', t('character.class.scout')],
      ['engineer', t('character.class.engineer')],
      ['demolitions', t('character.class.demolitions')]] as [string, string][]
    ).map(([val, label]) =>
      `<option value="${val}" ${this.filter.characterClass === val ? 'selected' : ''}>${escapeHtml(label)}</option>`
    ).join('');

    return `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center" data-testid="leaderboard-filters">
        <div class="flex gap-1">${periodBtns}</div>
        <select id="lb-filter-difficulty" class="menu-btn menu-btn-ghost menu-btn-compact"
                style="min-width:185px" data-testid="filter-difficulty">
          ${diffOpts}
        </select>
        <select id="lb-filter-class" class="menu-btn menu-btn-ghost menu-btn-compact"
                style="min-width:185px" data-testid="filter-class">
          ${classOpts}
        </select>
      </div>
    `;
  }

  private renderSortButtons(): string {
    const waveActive = this.sortMode === 'wave';
    const killsActive = this.sortMode === 'kills';

    return `
      <div class="flex gap-2" data-testid="leaderboard-sort">
        <button class="menu-btn ${waveActive ? 'menu-btn-primary' : 'menu-btn-ghost'}"
                data-sort="wave" data-testid="sort-wave">
          ${t('leaderboard.sortByWave')}
        </button>
        <button class="menu-btn ${killsActive ? 'menu-btn-primary' : 'menu-btn-ghost'}"
                data-sort="kills" data-testid="sort-kills">
          ${t('leaderboard.sortByKills')}
        </button>
      </div>
    `;
  }

  private renderLoading(): string {
    return `
      <p class="text-center" style="font-size: var(--text-body); color: var(--text-secondary)"
         data-testid="leaderboard-loading">
        ${t('leaderboard.loading')}
      </p>
    `;
  }

  private renderEmpty(): string {
    return `
      <p class="text-center" style="font-size: var(--text-body); color: var(--text-secondary)"
         data-testid="leaderboard-empty">
        ${t('leaderboard.empty')}
      </p>
    `;
  }

  private renderError(): string {
    return `
      <p class="text-center" style="font-size: var(--text-body); color: var(--danger-text)"
         data-testid="leaderboard-error">
        ${this.errorMessage}
      </p>
    `;
  }

  private renderTable(): string {
    const rows = this.entries.map((entry, index) => {
      const rank = index + 1;
      const accuracyDisplay = formatAccuracyPercent(entry.accuracy);
      const dateDisplay = formatDate(entry.createdAt);

      const bossDisplay = entry.bossKills > 0 ? String(entry.bossKills) : '-';

      const classLabel = entry.characterClass ? escapeHtml(t(`character.class.${entry.characterClass}`)) : '—';
      const diffLabel = entry.difficulty ? escapeHtml(t(`difficulty.${entry.difficulty}`)) : '—';

      const nicknameCell = this.onViewProfile
        ? `<button class="lb-profile-link" data-profile-nick="${escapeHtml(entry.nickname)}"
                   style="background:none;border:none;cursor:pointer;color:var(--accent-primary);
                          font-weight:600;padding:0;text-align:left;font-size:inherit;
                          text-decoration:underline;text-underline-offset:2px"
                   data-testid="leaderboard-nickname-btn">
             ${escapeHtml(entry.nickname)}
           </button>`
        : escapeHtml(entry.nickname);

      return `
        <tr style="border-bottom: 1px solid var(--border-subtle)" data-testid="leaderboard-row">
          <td class="px-3 py-2 text-center" style="color: var(--text-tertiary)">${String(rank)}</td>
          <td class="px-3 py-2 font-semibold" style="color: var(--text-primary)">${nicknameCell}</td>
          <td class="px-3 py-2 text-center" style="color: var(--accent-primary)">${String(entry.wave)}</td>
          <td class="px-3 py-2 text-center" style="color: var(--text-primary)">${String(entry.kills)}</td>
          <td class="px-3 py-2 text-center" style="color: var(--danger-text)">${bossDisplay}</td>
          <td class="px-3 py-2 text-center" style="color: var(--text-secondary)">${accuracyDisplay}</td>
          <td class="px-3 py-2 text-center" style="color: var(--text-tertiary); font-size: var(--text-caption)">${classLabel}</td>
          <td class="px-3 py-2 text-center" style="color: var(--text-tertiary); font-size: var(--text-caption)">${diffLabel}</td>
          <td class="px-3 py-2 text-center" style="color: var(--text-tertiary); font-size: var(--text-caption)">${dateDisplay}</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="w-full" style="border-collapse: collapse" data-testid="leaderboard-table">
        <thead>
          <tr style="border-bottom: 2px solid var(--border-default)">
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.rank')}</th>
            <th class="px-3 py-2 text-left" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.nickname')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.wave')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.kills')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.bossKills')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.accuracy')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.class')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.difficulty')}</th>
            <th class="px-3 py-2 text-center" style="color: var(--text-secondary); font-size: var(--text-caption)">${t('leaderboard.date')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    `;
  }

  private bindEvents(): void {
    // Remove old keydown listener if any
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
    }

    this.root.querySelector('#leaderboard-close')?.addEventListener('click', () => {
      this.onClose();
    });

    // Sort button delegation
    this.root.querySelectorAll<HTMLElement>('[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sort = btn.getAttribute('data-sort');
        if (sort === 'wave' || sort === 'kills') {
          this.setSort(sort);
        }
      });
    });

    // Period filter buttons
    this.root.querySelectorAll<HTMLElement>('[data-filter-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const period = btn.getAttribute('data-filter-period');
        if (period === 'alltime' || period === 'month' || period === 'week') {
          this.applyFilter('period', period);
        }
      });
    });

    // Difficulty filter select
    const diffSelect = this.root.querySelector<HTMLSelectElement>('#lb-filter-difficulty');
    diffSelect?.addEventListener('change', () => {
      this.applyFilter('difficulty', diffSelect.value);
    });

    // Class filter select
    const classSelect = this.root.querySelector<HTMLSelectElement>('#lb-filter-class');
    classSelect?.addEventListener('change', () => {
      this.applyFilter('characterClass', classSelect.value);
    });

    // Profile links — clicking a nickname opens the player profile.
    if (this.onViewProfile) {
      const onViewProfile = this.onViewProfile;
      this.root.querySelectorAll<HTMLElement>('[data-profile-nick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nick = btn.getAttribute('data-profile-nick');
          if (nick) onViewProfile(nick);
        });
      });
    }

    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.visible) {
        e.stopPropagation();
        this.onClose();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);

    // Focus close button
    const closeBtn = this.root.querySelector<HTMLElement>('#leaderboard-close');
    closeBtn?.focus();
  }
}

/** Format accuracy (0-1 float) as percentage string. */
export function formatAccuracyPercent(accuracy: number): string {
  const pct = Math.round(accuracy * 100);
  return t('leaderboard.accuracyValue', { value: pct });
}

/** Format ISO date string to localized short date. */
export function formatDate(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return isoDate;
  }
}


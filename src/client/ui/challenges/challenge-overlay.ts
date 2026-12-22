/**
 * Daily Challenges overlay — shows today's 3 challenges with progress bars.
 *
 * Fetches from GET /api/v1/challenges/today.
 * Shows progress bars, completion status, streak, and currency rewards.
 * If user is not logged in, shows a "sign in" hint.
 *
 * Redesigned in #535 to match achievements terminal aesthetic.
 */

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

interface ChallengeData {
  id: string;
  difficulty: 'easy' | 'medium' | 'hard';
  conditionType: string;
  conditionValue: number;
  conditionClass?: string;
  conditionDifficulty?: string;
  currencyReward: number;
  i18nKey: string;
  progress: number;
  completed: boolean;
  streakDays: number;
}

interface ChallengesResponse {
  data: ChallengeData[];
  meta: { date: string; total: number };
}

/**
 * Full-screen overlay for daily challenges.
 */
export class ChallengeOverlay {
  private readonly root: HTMLElement;
  private readonly onClose: () => void;
  private readonly apiBaseUrl: string;
  private visible = false;
  private loading = false;
  private errorMessage = '';
  private challenges: ChallengeData[] = [];
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    container: HTMLElement,
    callbacks: { onClose: () => void },
    apiBaseUrl = '',
  ) {
    this.root = container;
    this.onClose = callbacks.onClose;
    this.apiBaseUrl = apiBaseUrl;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  async show(): Promise<void> {
    this.visible = true;
    this.loading = true;
    this.errorMessage = '';
    this.challenges = [];
    this.renderState();
    this.root.style.display = '';
    this.bindEvents();
    await this.fetchChallenges();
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

  private async fetchChallenges(): Promise<void> {
    try {
      const url = `${this.apiBaseUrl}/api/v1/challenges/today`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`HTTP ${String(response.status)}`);
      }
      const body = (await response.json()) as ChallengesResponse;
      this.challenges = body.data;
      this.loading = false;
    } catch (error: unknown) {
      console.error('[challenges] Failed to fetch', error);
      this.loading = false;
      this.errorMessage = t('challenge.error');
    }
    this.renderState();
    this.bindEvents();
  }

  private renderState(): void {
    if (this.loading) {
      this.root.innerHTML = this.renderFrame(this.renderLoading());
    } else if (this.errorMessage.length > 0) {
      this.root.innerHTML = this.renderFrame(this.renderError());
    } else if (this.challenges.length === 0) {
      this.root.innerHTML = this.renderFrame(this.renderEmpty());
    } else {
      this.root.innerHTML = this.renderFrame(this.renderChallenges());
    }
  }

  private renderFrame(content: string): string {
    return `
      <div class="chal-backdrop" data-testid="challenge-backdrop">
        <div class="chal-panel">
          <div class="chal-header">
            <h2 data-testid="challenge-title">${t('challenge.title')}</h2>
            <p>${t('challenge.subtitle')}</p>
          </div>
          <div class="chal-list">
            ${content}
          </div>
          <div class="flex flex-col items-center gap-2">
            <button id="challenge-close" class="menu-btn menu-btn-ghost" data-testid="challenge-close">
              ${t('challenge.close')}
            </button>
            <span class="chal-hint" data-testid="challenge-hint">
              ${t('challenge.hint')}
            </span>
          </div>
        </div>
      </div>
    `;
  }

  private renderLoading(): string {
    return `<p class="text-center" style="color: var(--text-secondary)" data-testid="challenge-loading">${t('challenge.loading')}</p>`;
  }

  private renderEmpty(): string {
    return `<p class="text-center" style="color: var(--text-secondary)" data-testid="challenge-empty">${t('challenge.empty')}</p>`;
  }

  private renderError(): string {
    return `<p class="text-center" style="color: var(--danger-text)" data-testid="challenge-error">${escapeHtml(this.errorMessage)}</p>`;
  }

  private renderChallenges(): string {
    return this.challenges.map((c) => this.renderCard(c)).join('');
  }

  private renderCard(c: ChallengeData): string {
    const diffClass = `chal-difficulty chal-difficulty--${c.difficulty}`;
    const diffLabel = t(`challenge.difficulty.${c.difficulty}`);
    const descLabel = escapeHtml(t(c.i18nKey));
    const progressPct = c.completed ? 100 : Math.round((c.progress / Math.max(c.conditionValue, 1)) * 100);

    const fillClass = c.completed ? 'chal-progress-fill chal-progress-fill--done' : 'chal-progress-fill';

    const statusClass = c.completed ? 'chal-status chal-status--done' : 'chal-status chal-status--progress';
    const statusText = c.completed
      ? `✓ ${t('challenge.completed')}`
      : t('challenge.progress', { current: String(c.progress), target: String(c.conditionValue) });

    const streakHtml = c.streakDays > 1
      ? `<span class="chal-streak">🔥 ${escapeHtml(t('challenge.streak', { days: String(c.streakDays) }))}</span>`
      : '';

    const cardClass = c.completed ? 'chal-card chal-card--done' : 'chal-card';

    return `
      <div class="${cardClass}" data-testid="challenge-card">
        <div class="chal-card-top">
          <span class="${diffClass}">${escapeHtml(diffLabel)}</span>
          <span class="chal-reward">${escapeHtml(t('challenge.reward', { amount: String(c.currencyReward) }))}</span>
        </div>
        <p class="chal-desc">${descLabel}</p>
        <div class="chal-progress-bar">
          <div class="${fillClass}" style="width: ${String(progressPct)}%"></div>
        </div>
        <div class="chal-card-bottom">
          <span class="${statusClass}">${statusText}</span>
          ${streakHtml}
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
    }

    this.root.querySelector('#challenge-close')?.addEventListener('click', () => {
      this.onClose();
    });

    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.visible) {
        e.stopPropagation();
        this.onClose();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);

    const closeBtn = this.root.querySelector<HTMLElement>('#challenge-close');
    closeBtn?.focus();
  }
}

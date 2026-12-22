/**
 * Achievement UI — two components:
 *
 * 1. AchievementToast: brief popup (bottom-right) when an achievement unlocks in-game.
 * 2. AchievementOverlay: full-screen overlay accessible from main menu showing all achievements.
 */

import type { AchievementDef, AchievementState } from '../../game/achievement-tracker';
import { t } from '../../i18n/translator';

// ── Toast ──────────────────────────────────────────────────────────────────

const TOAST_DURATION_MS = 4000;

export class AchievementToast {
  private readonly container: HTMLElement;

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'achievement-toast-container';
    this.container.setAttribute('aria-live', 'polite');
    this.container.setAttribute('aria-label', t('ach.toast.region'));
    document.body.appendChild(this.container);
  }

  show(def: AchievementDef): void {
    const toast = document.createElement('div');
    toast.className = 'achievement-toast';
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `
      <div class="achievement-toast-icon" aria-hidden="true">${def.icon}</div>
      <div class="achievement-toast-body">
        <div class="achievement-toast-label">${t('ach.toast.unlocked')}</div>
        <div class="achievement-toast-title">${t(def.titleKey)}</div>
        <div class="achievement-toast-desc">${t(def.descKey)}</div>
      </div>
    `;
    this.container.appendChild(toast);

    // Animate in (trigger after DOM insertion)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        toast.classList.add('achievement-toast--visible');
      });
    });

    // Auto-remove
    setTimeout(() => {
      toast.classList.remove('achievement-toast--visible');
      toast.classList.add('achievement-toast--hiding');
      setTimeout(() => { toast.remove(); }, 400);
    }, TOAST_DURATION_MS);
  }

  destroy(): void {
    this.container.remove();
  }
}

// ── Full Overlay ───────────────────────────────────────────────────────────

export class AchievementOverlay {
  private readonly el: HTMLDialogElement;
  private defs: ReadonlyArray<AchievementDef> = [];
  private states: Map<string, AchievementState> = new Map();
  private onClose: (() => void) | null = null;
  /** AbortController for listeners active while overlay is open. */
  private openAbort: AbortController | null = null;

  constructor() {
    this.el = document.createElement('dialog');
    this.el.id = 'achievement-overlay';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-labelledby', 'ach-overlay-title');
    document.body.appendChild(this.el);
  }

  open(
    defs: ReadonlyArray<AchievementDef>,
    states: Map<string, AchievementState>,
    onClose: () => void,
  ): void {
    this.defs = defs;
    this.states = states;
    this.onClose = onClose;

    // Abort previous listeners before adding new ones
    this.openAbort?.abort();
    this.openAbort = new AbortController();
    const { signal } = this.openAbort;

    this.render(signal);
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.close(); }
    }, { signal });

    this.el.showModal();
  }

  close(): void {
    this.openAbort?.abort();
    this.openAbort = null;
    this.el.close();
    this.onClose?.();
  }

  destroy(): void {
    this.openAbort?.abort();
    this.el.remove();
  }

  private render(signal: AbortSignal): void {
    const unlocked = [...this.states.values()].filter((s) => s.unlocked).length;
    const total = this.defs.length;
    const pctFill = total > 0 ? ((unlocked / total) * 100).toFixed(1) : '0';

    this.el.innerHTML = `
      <div class="ach-overlay-inner">
        <header class="ach-overlay-header">
          <h2 id="ach-overlay-title">${t('ach.overlay.title')}</h2>
          <div class="ach-overlay-progress">
            <span class="ach-progress-count">${String(unlocked)} / ${String(total)}</span>
            <div class="ach-progress-bar" role="progressbar"
                 aria-valuenow="${String(unlocked)}" aria-valuemin="0" aria-valuemax="${String(total)}">
              <div class="ach-progress-fill" style="width:${pctFill}%"></div>
            </div>
          </div>
          <button class="ach-overlay-close menu-btn menu-btn-compact" aria-label="${t('menu.back')}">
            ${t('menu.back')}
          </button>
        </header>
        <div class="ach-grid" role="list">
          ${this.defs.map((def) => this.renderCard(def)).join('')}
        </div>
      </div>
    `;

    this.el.querySelector('.ach-overlay-close')?.addEventListener('click', () => { this.close(); }, { signal });
  }

  private renderCard(def: AchievementDef): string {
    const state = this.states.get(def.id) ?? { unlocked: false, progress: 0 };
    const isSecret = def.secret && !state.unlocked;
    const pct = Math.min(100, Math.round((state.progress / def.threshold) * 100));

    if (isSecret) {
      return `
        <div class="ach-card ach-card--secret ach-card--locked" role="listitem" aria-label="${t('ach.secret')}">
          <div class="ach-card-icon" aria-hidden="true">🔒</div>
          <div class="ach-card-body">
            <div class="ach-card-title">${t('ach.secret')}</div>
            <div class="ach-card-desc">${t('ach.secret.hint')}</div>
          </div>
        </div>
      `;
    }

    const lockedClass = state.unlocked ? '' : 'ach-card--locked';
    const unlockedDate = state.unlockedAt
      ? new Date(state.unlockedAt).toLocaleDateString()
      : '';

    const progressHtml = !state.unlocked ? `
      <div class="ach-card-progress" role="progressbar"
           aria-valuenow="${String(state.progress)}" aria-valuemin="0" aria-valuemax="${String(def.threshold)}">
        <div class="ach-card-progress-fill" style="width:${String(pct)}%"></div>
        <span class="ach-card-progress-text">${String(state.progress)} / ${String(def.threshold)}</span>
      </div>
    ` : `<div class="ach-card-date">${unlockedDate}</div>`;

    const checkHtml = state.unlocked ? '<div class="ach-card-check" aria-hidden="true">✓</div>' : '';
    const ariaLabel = `${t(def.titleKey)}${state.unlocked ? ' — ' + t('ach.unlocked') : ''}`;

    return `
      <div class="ach-card ${lockedClass}" role="listitem" aria-label="${ariaLabel}">
        <div class="ach-card-icon" aria-hidden="true">${def.icon}</div>
        <div class="ach-card-body">
          <div class="ach-card-title">${t(def.titleKey)}</div>
          <div class="ach-card-desc">${t(def.descKey)}</div>
          ${progressHtml}
        </div>
        ${checkHtml}
      </div>
    `;
  }
}

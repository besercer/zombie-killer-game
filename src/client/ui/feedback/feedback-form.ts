/**
 * FeedbackForm — in-game feedback modal for authenticated players.
 *
 * Opened from the Pause Menu. Captures category + message, auto-attaches
 * game context (wave, difficulty, mapSeed) from callbacks.
 */

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

export type FeedbackCategory = 'bug' | 'suggestion' | 'balance' | 'visual' | 'other';

export interface FeedbackContext {
  waveNumber: number | null;
  difficulty: string | null;
  mapSeed: string | null;
}

export interface FeedbackFormCallbacks {
  getContext: () => FeedbackContext;
  onClose: () => void;
  onSuccess: () => void;
}

const MAX_MESSAGE_LEN = 1000;

export class FeedbackForm {
  private readonly el: HTMLElement;
  private submitting = false;
  private readonly boundKeydown: (e: KeyboardEvent) => void;

  constructor(private readonly callbacks: FeedbackFormCallbacks) {
    this.el = document.createElement('div');
    this.el.id = 'feedback-form-overlay';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', t('feedback.title'));
    this.el.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:8000',
      'display:flex', 'align-items:center', 'justify-content:center',
      'background:var(--bg-overlay-heavy)', 'backdrop-filter:var(--menu-backdrop)',
      '-webkit-backdrop-filter:var(--menu-backdrop)',
    ].join(';');

    this.el.innerHTML = this.buildHtml();
    document.body.appendChild(this.el);

    // Capture-phase keydown to prevent game input leaking (grenade on ESC)
    this.boundKeydown = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);

    this.bind();
  }

  private buildHtml(): string {
    const categories: FeedbackCategory[] = ['bug', 'suggestion', 'balance', 'visual', 'other'];
    const categoryOptions = categories.map((c) =>
      `<option value="${c}">${escapeHtml(t(`feedback.category.${c}`))}</option>`,
    ).join('');

    const inputStyle = 'width:100%;padding:8px;background:oklch(0.08 0.015 145 / 0.9);color:var(--terminal-text);border:1px solid var(--terminal-border);border-radius:2px;font-family:\'Courier New\',\'Consolas\',monospace;font-size:var(--text-caption)';

    return `
      <div style="background:var(--terminal-bg);border:1px solid var(--terminal-border);border-radius:var(--radius-md);padding:24px;min-width:340px;max-width:480px;width:90vw;box-shadow:inset 0 0 30px var(--terminal-glow),0 0 40px oklch(0.65 0.170 145 / 0.08);font-family:'Courier New','Consolas',monospace">
        <h3 style="margin:0 0 16px;color:var(--terminal-text-bright);font-family:'Courier New','Consolas',monospace;font-size:clamp(1rem,2vw,1.2rem);font-weight:900;letter-spacing:0.1em;text-transform:uppercase;text-shadow:0 0 6px var(--terminal-glow)">${t('feedback.title')}</h3>

        <label style="display:block;margin-bottom:4px;color:var(--text-secondary);font-size:var(--text-caption)" for="fb-category">
          ${t('feedback.category')}
        </label>
        <select id="fb-category" style="${inputStyle};margin-bottom:12px;cursor:pointer">
          ${categoryOptions}
        </select>

        <label style="display:block;margin-bottom:4px;color:var(--text-secondary);font-size:var(--text-caption)" for="fb-message">
          ${t('feedback.message')}
        </label>
        <textarea id="fb-message" maxlength="${String(MAX_MESSAGE_LEN)}" rows="5"
          placeholder="${t('feedback.messagePlaceholder')}"
          style="${inputStyle};resize:vertical;box-sizing:border-box"></textarea>
        <div id="fb-charcount" style="text-align:right;font-size:0.7rem;color:var(--text-tertiary);margin-bottom:16px;font-family:var(--font-mono)">
          ${t('feedback.charCount', { count: '0' })}
        </div>

        <div id="fb-status" style="display:none;margin-bottom:12px;padding:8px;border-radius:4px;font-size:var(--text-caption);font-family:var(--font-mono)"></div>

        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button id="fb-cancel" class="menu-btn menu-btn-ghost">
            ${t('feedback.cancel')}
          </button>
          <button id="fb-submit" class="menu-btn menu-btn-primary">
            ${t('feedback.submit')}
          </button>
        </div>
      </div>
    `;
  }

  private bind(): void {
    const textarea = this.el.querySelector<HTMLTextAreaElement>('#fb-message');
    const charcount = this.el.querySelector<HTMLElement>('#fb-charcount');

    textarea?.addEventListener('input', () => {
      const len = textarea.value.length;
      if (charcount) {
        charcount.textContent = t('feedback.charCount', { count: String(len) });
      }
    });

    this.el.querySelector('#fb-cancel')?.addEventListener('click', () => {
      this.close();
    });

    this.el.querySelector('#fb-submit')?.addEventListener('click', () => {
      void this.submit();
    });

    // Close on backdrop click
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
  }

  private async submit(): Promise<void> {
    if (this.submitting) return;

    const category = this.el.querySelector<HTMLSelectElement>('#fb-category')?.value as FeedbackCategory | undefined;
    const message = this.el.querySelector<HTMLTextAreaElement>('#fb-message')?.value.trim() ?? '';

    if (!category || message.length < 3) {
      this.showStatus(t('feedback.error'), 'error');
      return;
    }

    this.submitting = true;
    const submitBtn = this.el.querySelector<HTMLButtonElement>('#fb-submit');
    if (submitBtn) submitBtn.disabled = true;

    const ctx = this.callbacks.getContext();

    try {
      const res = await fetch('/api/v1/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message,
          waveNumber: ctx.waveNumber,
          difficulty: ctx.difficulty,
          mapSeed: ctx.mapSeed,
        }),
      });

      if (res.status === 429) {
        this.showStatus(t('feedback.rateLimited'), 'error');
      } else if (res.ok) {
        this.showStatus(t('feedback.success'), 'success');
        setTimeout(() => {
          this.close();
          this.callbacks.onSuccess();
        }, 1500);
        return;
      } else {
        this.showStatus(t('feedback.error'), 'error');
      }
    } catch {
      this.showStatus(t('feedback.error'), 'error');
    }

    this.submitting = false;
    if (submitBtn) submitBtn.disabled = false;
  }

  private showStatus(msg: string, type: 'success' | 'error'): void {
    const el = this.el.querySelector<HTMLElement>('#fb-status');
    if (!el) return;
    el.style.display = 'block';
    el.style.background = type === 'success' ? 'oklch(0.15 0.04 145 / 0.8)' : 'oklch(0.15 0.04 25 / 0.8)';
    el.style.color = type === 'success' ? 'oklch(0.65 0.18 145)' : 'oklch(0.65 0.18 25)';
    el.style.border = `1px solid ${type === 'success' ? 'oklch(0.35 0.1 145)' : 'oklch(0.35 0.1 25)'}`;
    el.textContent = msg;
  }

  close(): void {
    window.removeEventListener('keydown', this.boundKeydown, true);
    this.el.remove();
    this.callbacks.onClose();
  }

  destroy(): void {
    window.removeEventListener('keydown', this.boundKeydown, true);
    this.el.remove();
  }
}

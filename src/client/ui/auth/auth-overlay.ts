/**
 * Auth overlay — login / register forms for persistent accounts.
 *
 * Renders into `#auth-overlay` div (z-index 48).
 * Two views: login and register, switchable inline.
 * On success: calls onAuthSuccess with user data.
 * ESC or back button → closes overlay.
 */

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

export type AuthUserRole = 'player' | 'tester' | 'admin';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string | null;
  role: AuthUserRole;
}

interface AuthCallbacks {
  onClose: () => void;
  onAuthSuccess: (user: AuthUser) => void;
}

type AuthView = 'login' | 'register';

export class AuthOverlay {
  private readonly root: HTMLElement;
  private view: AuthView = 'login';
  private _visible = false;
  private errorMessage: string | null = null;
  private loading = false;
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;
  private readonly onClose: () => void;
  private readonly onAuthSuccess: (user: AuthUser) => void;

  constructor(container: HTMLElement, callbacks: AuthCallbacks) {
    this.root = container;
    this.onClose = callbacks.onClose;
    this.onAuthSuccess = callbacks.onAuthSuccess;
  }

  get isVisible(): boolean {
    return this._visible;
  }

  show(view?: AuthView): void {
    this.view = view ?? 'login';
    this.errorMessage = null;
    this.loading = false;
    this._visible = true;
    this.render();
  }

  hide(): void {
    this.cleanup();
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this._visible = false;
  }

  private render(): void {
    this.cleanup();
    this.root.innerHTML = this.view === 'login'
      ? this.renderLogin()
      : this.renderRegister();
    this.root.style.display = '';
    this.bindEvents();
    this.focusFirst();
  }

  private renderLogin(): string {
    const savedUsername = localStorage.getItem('zk-username') ?? '';
    return `
      <div class="flex items-center justify-center w-full h-full"
           style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
        <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-sm)">
          <h2 class="font-semibold" style="font-size: var(--text-heading); color: var(--text-primary)">
            ${t('auth.login')}
          </h2>
          ${this.renderError()}
          <div class="flex flex-col gap-3 w-full">
            <input id="auth-username" type="text" autocomplete="username"
                   class="px-3 py-2 rounded w-full"
                   style="background: var(--bg-elevated); color: var(--text-primary);
                          border: 1px solid var(--border-default); font-size: var(--text-body); outline: none"
                   placeholder="${t('auth.username')}"
                   maxlength="20"
                   value="${escapeHtml(savedUsername)}" />
            <input id="auth-password" type="password" autocomplete="current-password"
                   class="px-3 py-2 rounded w-full"
                   style="background: var(--bg-elevated); color: var(--text-primary);
                          border: 1px solid var(--border-default); font-size: var(--text-body); outline: none"
                   placeholder="${t('auth.password')}" />
            <button id="btn-auth-submit" class="menu-btn menu-btn-primary w-full" ${this.loading ? 'disabled' : ''}>
              ${t('auth.loginButton')}
            </button>
          </div>
          <button id="btn-auth-switch" style="background: none; border: none; cursor: pointer;
                  color: var(--text-tertiary); font-size: var(--text-caption); text-decoration: underline">
            ${t('auth.switchToRegister')}
          </button>
          <button id="btn-auth-close" class="menu-btn menu-btn-ghost">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    `;
  }

  private renderRegister(): string {
    return `
      <div class="flex items-center justify-center w-full h-full"
           style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
        <div class="flex flex-col items-center gap-6 select-none" style="width: var(--modal-width-sm)">
          <h2 class="font-semibold" style="font-size: var(--text-heading); color: var(--text-primary)">
            ${t('auth.register')}
          </h2>
          ${this.renderError()}
          <div class="flex flex-col gap-3 w-full">
            <input id="auth-username" type="text" autocomplete="username"
                   class="px-3 py-2 rounded w-full"
                   style="background: var(--bg-elevated); color: var(--text-primary);
                          border: 1px solid var(--border-default); font-size: var(--text-body); outline: none"
                   placeholder="${t('auth.username')}"
                   maxlength="20" />
            <input id="auth-password" type="password" autocomplete="new-password"
                   class="px-3 py-2 rounded w-full"
                   style="background: var(--bg-elevated); color: var(--text-primary);
                          border: 1px solid var(--border-default); font-size: var(--text-body); outline: none"
                   placeholder="${t('auth.password')}" />
            <input id="auth-confirm" type="password" autocomplete="new-password"
                   class="px-3 py-2 rounded w-full"
                   style="background: var(--bg-elevated); color: var(--text-primary);
                          border: 1px solid var(--border-default); font-size: var(--text-body); outline: none"
                   placeholder="${t('auth.confirmPassword')}" />
            <button id="btn-auth-submit" class="menu-btn menu-btn-primary w-full" ${this.loading ? 'disabled' : ''}>
              ${t('auth.registerButton')}
            </button>
          </div>
          <button id="btn-auth-switch" style="background: none; border: none; cursor: pointer;
                  color: var(--text-tertiary); font-size: var(--text-caption); text-decoration: underline">
            ${t('auth.switchToLogin')}
          </button>
          <button id="btn-auth-close" class="menu-btn menu-btn-ghost">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    `;
  }

  private renderError(): string {
    if (!this.errorMessage) return '';
    return `
      <p style="color: var(--danger-text); font-size: var(--text-caption); text-align: center; max-width: 280px">
        ${escapeHtml(this.errorMessage)}
      </p>
    `;
  }

  private bindEvents(): void {
    // ESC key closes overlay (capture phase to prevent global ESC handler)
    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this._visible) {
        e.stopPropagation();
        this.onClose();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);

    // Switch between login/register
    this.root.querySelector('#btn-auth-switch')?.addEventListener('click', () => {
      this.view = this.view === 'login' ? 'register' : 'login';
      this.errorMessage = null;
      this.render();
    });

    // Close button
    this.root.querySelector('#btn-auth-close')?.addEventListener('click', () => {
      this.onClose();
    });

    // Submit button
    this.root.querySelector('#btn-auth-submit')?.addEventListener('click', () => {
      if (this.view === 'login') {
        void this.handleLogin();
      } else {
        void this.handleRegister();
      }
    });

    // Enter key submits form
    const inputs = this.root.querySelectorAll('input');
    for (const input of inputs) {
      input.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          if (this.view === 'login') {
            void this.handleLogin();
          } else {
            void this.handleRegister();
          }
        }
      });
    }
  }

  private async handleLogin(): Promise<void> {
    const username = this.getInputValue('auth-username');
    const password = this.getInputValue('auth-password');

    if (!username || username.length < 1) {
      this.errorMessage = t('auth.error.tooShort', { min: 3 });
      this.render();
      return;
    }
    if (!password || password.length < 1) {
      this.errorMessage = t('auth.error.tooShort', { min: 8 });
      this.render();
      return;
    }

    this.loading = true;
    this.render();

    try {
      const response = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const body = await response.json() as { data: AuthUser | null; error?: string };

      if (!response.ok || !body.data) {
        this.loading = false;
        this.errorMessage = body.error === 'Invalid credentials'
          ? t('auth.error.invalidCredentials')
          : (body.error ?? t('auth.error.serverError'));
        this.render();
        return;
      }

      localStorage.setItem('zk-username', body.data.username);
      this.onAuthSuccess(body.data);
    } catch {
      this.loading = false;
      this.errorMessage = t('auth.error.serverError');
      this.render();
    }
  }

  private async handleRegister(): Promise<void> {
    const username = this.getInputValue('auth-username');
    const password = this.getInputValue('auth-password');
    const confirm = this.getInputValue('auth-confirm');

    if (!username || username.length < 3) {
      this.errorMessage = t('auth.error.tooShort', { min: 3 });
      this.render();
      return;
    }
    if (!password || password.length < 8) {
      this.errorMessage = t('auth.error.tooShort', { min: 8 });
      this.render();
      return;
    }
    if (password !== confirm) {
      this.errorMessage = t('auth.error.passwordMismatch');
      this.render();
      return;
    }

    this.loading = true;
    this.render();

    try {
      const response = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const body = await response.json() as { data: AuthUser | null; error?: string };

      if (!response.ok || !body.data) {
        this.loading = false;
        this.errorMessage = body.error === 'Username already taken'
          ? t('auth.error.usernameTaken')
          : (body.error ?? t('auth.error.serverError'));
        this.render();
        return;
      }

      localStorage.setItem('zk-username', body.data.username);
      this.onAuthSuccess(body.data);
    } catch {
      this.loading = false;
      this.errorMessage = t('auth.error.serverError');
      this.render();
    }
  }

  private getInputValue(id: string): string {
    const input = this.root.querySelector<HTMLInputElement>(`#${id}`);
    return input?.value.trim() ?? '';
  }

  private cleanup(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown, true);
      this.boundKeydown = null;
    }
  }

  private focusFirst(): void {
    const input = this.root.querySelector<HTMLElement>('input:not([disabled])');
    input?.focus();
  }
}

/**
 * Check if the current user is authenticated by calling GET /api/v1/auth/me.
 * Returns the user if authenticated, null otherwise.
 */
export async function checkAuthStatus(): Promise<AuthUser | null> {
  try {
    const response = await fetch('/api/v1/auth/me');
    if (!response.ok) return null;
    const body = await response.json() as { data: AuthUser | null };
    return body.data ?? null;
  } catch {
    return null;
  }
}

/**
 * Log out by calling POST /api/v1/auth/logout.
 */
export async function logout(): Promise<void> {
  try {
    await fetch('/api/v1/auth/logout', { method: 'POST' });
  } catch {
    // Ignore errors — cookie will be cleared on next page load
  }
  localStorage.removeItem('zk-username');
}

/** Delete the current user's account and all associated data. */
export async function deleteAccount(): Promise<boolean> {
  try {
    const response = await fetch('/api/v1/auth/me', { method: 'DELETE' });
    if (response.status === 204) {
      localStorage.removeItem('zk-username');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

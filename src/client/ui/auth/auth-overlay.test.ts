// @vitest-environment jsdom
/**
 * Tests for AuthOverlay — login/register form behavior.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

import de from '../../i18n/de.json';
import { registerLocale, setLocale } from '../../i18n/translator';

import { AuthOverlay, type AuthUser } from './auth-overlay';

// Initialize i18n for template rendering
registerLocale('de', de as Record<string, string>);
setLocale('de');

function createContainer(): HTMLElement {
  const el = document.createElement('div');
  el.id = 'auth-overlay';
  el.style.display = 'none';
  document.body.appendChild(el);
  return el;
}

describe('AuthOverlay', () => {
  let container: HTMLElement;
  let onClose: ReturnType<typeof vi.fn>;
  let onAuthSuccess: ReturnType<typeof vi.fn>;
  let overlay: AuthOverlay;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = createContainer();
    onClose = vi.fn();
    onAuthSuccess = vi.fn();
    overlay = new AuthOverlay(container, { onClose, onAuthSuccess });
  });

  describe('show/hide', () => {
    it('starts hidden', () => {
      expect(overlay.isVisible).toBe(false);
      expect(container.style.display).toBe('none');
    });

    it('shows login view by default', () => {
      overlay.show();
      expect(overlay.isVisible).toBe(true);
      expect(container.style.display).toBe('');
      expect(container.querySelector('#auth-username')).not.toBeNull();
      expect(container.querySelector('#auth-password')).not.toBeNull();
      expect(container.querySelector('#auth-confirm')).toBeNull(); // No confirm field in login
    });

    it('shows register view when specified', () => {
      overlay.show('register');
      expect(overlay.isVisible).toBe(true);
      expect(container.querySelector('#auth-confirm')).not.toBeNull();
    });

    it('hides and clears content', () => {
      overlay.show();
      overlay.hide();
      expect(overlay.isVisible).toBe(false);
      expect(container.innerHTML).toBe('');
      expect(container.style.display).toBe('none');
    });
  });

  describe('view switching', () => {
    it('switches from login to register', () => {
      overlay.show('login');
      expect(container.querySelector('#auth-confirm')).toBeNull();

      const switchBtn = container.querySelector<HTMLElement>('#btn-auth-switch');
      expect(switchBtn).not.toBeNull();
      switchBtn?.click();

      // After switch, confirm field should be present
      expect(container.querySelector('#auth-confirm')).not.toBeNull();
    });

    it('switches from register to login', () => {
      overlay.show('register');
      expect(container.querySelector('#auth-confirm')).not.toBeNull();

      container.querySelector<HTMLElement>('#btn-auth-switch')?.click();

      expect(container.querySelector('#auth-confirm')).toBeNull();
    });
  });

  describe('close behavior', () => {
    it('calls onClose when close button clicked', () => {
      overlay.show();
      container.querySelector<HTMLElement>('#btn-auth-close')?.click();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('calls onClose on ESC key', () => {
      overlay.show();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not call onClose on ESC when hidden', () => {
      overlay.show();
      overlay.hide();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('login validation', () => {
    it('shows error for empty username', () => {
      overlay.show('login');
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      // Should show error message
      const errorEl = container.querySelector('[style*="danger-text"]');
      expect(errorEl).not.toBeNull();
    });
  });

  describe('register validation', () => {
    it('shows error for short username', () => {
      overlay.show('register');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      if (usernameInput) usernameInput.value = 'ab';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      const errorEl = container.querySelector('[style*="danger-text"]');
      expect(errorEl).not.toBeNull();
    });

    it('shows error for short password', () => {
      overlay.show('register');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      if (usernameInput) usernameInput.value = 'TestUser';
      if (passwordInput) passwordInput.value = 'short';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      const errorEl = container.querySelector('[style*="danger-text"]');
      expect(errorEl).not.toBeNull();
    });

    it('shows error for password mismatch', () => {
      overlay.show('register');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      const confirmInput = container.querySelector<HTMLInputElement>('#auth-confirm');
      if (usernameInput) usernameInput.value = 'TestUser';
      if (passwordInput) passwordInput.value = 'password123';
      if (confirmInput) confirmInput.value = 'different123';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      const errorEl = container.querySelector('[style*="danger-text"]');
      expect(errorEl).not.toBeNull();
      expect(errorEl?.textContent).toContain('Passwörter');
    });
  });

  describe('successful login', () => {
    it('calls onAuthSuccess after successful login API call', async () => {
      const mockUser: AuthUser = { id: 1, username: 'TestUser', displayName: 'TestUser', role: 'player' as const };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: mockUser }),
      }));

      overlay.show('login');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      if (usernameInput) usernameInput.value = 'TestUser';
      if (passwordInput) passwordInput.value = 'password123';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      // Wait for async login
      await vi.waitFor(() => {
        expect(onAuthSuccess).toHaveBeenCalledWith(mockUser);
      });

      vi.unstubAllGlobals();
    });

    it('shows error on invalid credentials', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ data: null, error: 'Invalid credentials' }),
      }));

      overlay.show('login');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      if (usernameInput) usernameInput.value = 'TestUser';
      if (passwordInput) passwordInput.value = 'wrongpass';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      await vi.waitFor(() => {
        const errorEl = container.querySelector('[style*="danger-text"]');
        expect(errorEl).not.toBeNull();
        expect(errorEl?.textContent).toContain('Ungültige');
      });

      vi.unstubAllGlobals();
    });
  });

  describe('successful register', () => {
    it('calls onAuthSuccess after successful register API call', async () => {
      const mockUser: AuthUser = { id: 1, username: 'NewUser', displayName: 'NewUser', role: 'player' as const };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: mockUser }),
      }));

      overlay.show('register');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      const confirmInput = container.querySelector<HTMLInputElement>('#auth-confirm');
      if (usernameInput) usernameInput.value = 'NewUser';
      if (passwordInput) passwordInput.value = 'password123';
      if (confirmInput) confirmInput.value = 'password123';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      await vi.waitFor(() => {
        expect(onAuthSuccess).toHaveBeenCalledWith(mockUser);
      });

      vi.unstubAllGlobals();
    });

    it('shows error for taken username', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ data: null, error: 'Username already taken' }),
      }));

      overlay.show('register');
      const usernameInput = container.querySelector<HTMLInputElement>('#auth-username');
      const passwordInput = container.querySelector<HTMLInputElement>('#auth-password');
      const confirmInput = container.querySelector<HTMLInputElement>('#auth-confirm');
      if (usernameInput) usernameInput.value = 'TakenUser';
      if (passwordInput) passwordInput.value = 'password123';
      if (confirmInput) confirmInput.value = 'password123';
      container.querySelector<HTMLElement>('#btn-auth-submit')?.click();

      await vi.waitFor(() => {
        const errorEl = container.querySelector('[style*="danger-text"]');
        expect(errorEl).not.toBeNull();
        expect(errorEl?.textContent).toContain('bereits vergeben');
      });

      vi.unstubAllGlobals();
    });
  });
});

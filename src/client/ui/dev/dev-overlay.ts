/**
 * Developer Mode Overlay — only visible to admin/tester users.
 *
 * Toggle with Backtick (`) key.
 * Provides: fog toggle, wave skip, god mode, spawn info, FPS counter.
 */

import { setVisibilityDisabled } from '../../game/rendering/visibility';
import type { AuthUserRole } from '../auth/auth-overlay';
import { escapeHtml } from '../escape-html';

export interface DevCallbacks {
  /** Skip to a specific wave number (enters PREP for that wave). */
  onWaveSkip: (wave: number) => void;
  /** Toggle god mode — player takes no damage. */
  onGodModeToggle: (enabled: boolean) => void;
  /** Get current entity count for display. */
  getEntityCount: () => number;
  /** Get current FPS for display (from PixiJS ticker). */
  getFps: () => number;
}

export class DevOverlay {
  private readonly el: HTMLElement;
  private visible = false;
  private godMode = false;
  private fogDisabled = false;
  private fpsInterval: ReturnType<typeof setInterval> | null = null;
  private readonly abort = new AbortController();

  private readonly callbacks: DevCallbacks;

  constructor(callbacks: DevCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.id = 'dev-overlay';
    this.el.setAttribute('aria-label', 'Developer Mode Overlay');
    this.el.style.cssText = [
      'position:fixed',
      'top:8px',
      'right:8px',
      'z-index:9000',
      'background:rgba(0,0,0,0.85)',
      'border:1px solid #0f0',
      'color:#0f0',
      'font:13px/1.5 monospace',
      'padding:10px 14px',
      'min-width:220px',
      'border-radius:4px',
      'display:none',
      'user-select:none',
    ].join(';');

    this.el.innerHTML = this.buildHtml();
    this.el.style.display = 'none'; // explicit for jsdom compatibility
    document.body.appendChild(this.el);

    this.el.addEventListener('click', (e) => { this.handleClick(e); }, { signal: this.abort.signal });
    this.el.addEventListener('keydown', (e) => { e.stopPropagation(); }, { signal: this.abort.signal });
  }

  private buildHtml(): string {
    return `
      <div style="font-weight:bold;color:#0f0;margin-bottom:8px;letter-spacing:2px">⚙ DEV MODE</div>

      <div style="margin-bottom:6px">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="dev-fog-toggle" style="cursor:pointer">
          <span>Disable Fog/Darkness</span>
        </label>
      </div>

      <div style="margin-bottom:6px">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="dev-god-toggle" style="cursor:pointer">
          <span>God Mode (no damage)</span>
        </label>
      </div>

      <div style="margin-bottom:8px;display:flex;align-items:center;gap:6px">
        <span>Wave:</span>
        <input id="dev-wave-input" type="number" min="1" max="999" value="1"
          style="width:54px;background:#111;color:#0f0;border:1px solid #0f0;padding:2px 4px;font:13px monospace">
        <button id="dev-wave-skip" style="background:#0f0;color:#000;border:none;padding:2px 8px;cursor:pointer;font:bold 13px monospace">GO</button>
      </div>

      <div style="border-top:1px solid #0f0;padding-top:6px;font-size:11px;color:#8f8">
        <div id="dev-fps">FPS: —</div>
        <div id="dev-entities">Entities: —</div>
      </div>

      <div style="margin-top:6px;font-size:10px;color:#555">Backtick (\`) to close</div>
    `;
  }

  /** Handle keyboard toggle — only responds to backtick. */
  handleKeyDown(e: KeyboardEvent): void {
    if (e.key === '`' || e.key === 'Dead') {
      e.preventDefault();
      this.toggle();
    }
  }

  private toggle(): void {
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';

    if (this.visible) {
      this.startFpsUpdate();
    } else {
      this.stopFpsUpdate();
    }
  }

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement;

    if (target.id === 'dev-fog-toggle') {
      this.fogDisabled = (target as HTMLInputElement).checked;
      setVisibilityDisabled(this.fogDisabled);
    }

    if (target.id === 'dev-god-toggle') {
      this.godMode = (target as HTMLInputElement).checked;
      this.callbacks.onGodModeToggle(this.godMode);
    }

    if (target.id === 'dev-wave-skip') {
      const input = this.el.querySelector<HTMLInputElement>('#dev-wave-input');
      const wave = parseInt(input?.value ?? '1', 10);
      if (!isNaN(wave) && wave >= 1) {
        this.callbacks.onWaveSkip(wave);
        this.showFlash(`→ Wave ${escapeHtml(String(wave))}`);
      }
    }
  }

  private showFlash(msg: string): void {
    const el = this.el.querySelector<HTMLElement>('#dev-fps');
    if (!el) return;
    const prev = el.textContent;
    el.textContent = msg;
    setTimeout(() => { if (el.textContent === msg) el.textContent = prev; }, 1500);
  }

  private startFpsUpdate(): void {
    this.stopFpsUpdate();
    this.fpsInterval = setInterval(() => {
      const fpsEl = this.el.querySelector<HTMLElement>('#dev-fps');
      const entEl = this.el.querySelector<HTMLElement>('#dev-entities');
      if (fpsEl) fpsEl.textContent = `FPS: ${String(Math.round(this.callbacks.getFps()))}`;
      if (entEl) entEl.textContent = `Entities: ${String(this.callbacks.getEntityCount())}`;
    }, 500);
  }

  private stopFpsUpdate(): void {
    if (this.fpsInterval !== null) {
      clearInterval(this.fpsInterval);
      this.fpsInterval = null;
    }
  }

  /** Clean up event listeners and DOM element. */
  destroy(): void {
    this.abort.abort();
    this.stopFpsUpdate();
    if (this.fogDisabled) setVisibilityDisabled(false);
    this.el.remove();
  }

  /** Returns true if god mode is currently active. */
  isGodMode(): boolean {
    return this.godMode;
  }
}

/** Returns true if the given role can access developer mode. */
export function canAccessDevMode(role: AuthUserRole): boolean {
  return role === 'tester' || role === 'admin';
}

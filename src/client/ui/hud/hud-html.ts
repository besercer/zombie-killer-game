import { getSavedClass } from '@shared/config';
import { classColor } from '@shared/config/class-colors';

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

// Character class display metadata
export const CLASS_ICONS: Record<string, string> = { soldier: '⊕', medic: '✚', scout: '◈', engineer: '⚙', demolitions: '💥' };
export { CLASS_COLORS } from '@shared/config/class-colors';

/** Render the full HUD HTML structure. */
export function renderHudHtml(): string {
  return `
    <div class="hud-container">
      <!-- Wave banner (centered, animated) -->
      <div id="hud-banner" class="hud-banner" role="status" aria-live="polite" style="display: none"></div>

      <!-- Prep phase UI (centered) -->
      <div id="hud-prep-bar" class="hud-prep-bar" style="display: none">
        <div id="hud-prep-bar-fill" class="hud-prep-bar-fill"></div>
      </div>
      <div id="hud-prep-countdown" class="hud-prep-countdown" style="display: none"></div>
      <button id="hud-ready-prompt" class="hud-ready-btn" style="display: none">${t('hud.ready')}</button>
      <div id="hud-shop-hint" class="hud-shop-hint hud-shop-hint-pulse" style="display: none">${t('hud.shopHint')}</div>
      <div id="hud-low-ammo" class="hud-low-ammo" style="display: none"></div>

      <!-- Downed overlay (full screen, shown when local player is downed) -->
      <div id="hud-downed-overlay" class="hud-downed-overlay" style="display: none">
        <span class="hud-downed-text" data-i18n="hud.downed"></span>
      </div>

      <!-- Disconnect overlay (shown when server connection is lost) -->
      <div id="hud-disconnect-overlay" class="hud-disconnect-overlay" role="alertdialog" aria-modal="true" style="display: none">
        <div class="hud-disconnect-box">
          <p id="hud-disconnect-title" class="hud-disconnect-title"></p>
          <p id="hud-disconnect-detail" class="hud-disconnect-detail"></p>
          <button id="hud-disconnect-btn" class="hud-disconnect-btn"></button>
        </div>
      </div>

      <!-- Revive prompt (shown when a teammate is nearby and downed) -->
      <div id="hud-revive-prompt" class="hud-revive-prompt" style="display: none">
        <span data-i18n="hud.revivePrompt"></span>
      </div>

      <!-- Campaign objective (centered, below banner) -->
      <div id="hud-objective" class="hud-objective" style="display: none">
        <span id="hud-objective-text" class="hud-objective-text"></span>
        <div class="hud-objective-bar-bg">
          <div id="hud-objective-bar" class="hud-objective-bar-fill"></div>
        </div>
      </div>

      <!-- Boss HP bar (centered, below banner) -->
      <div id="hud-boss-bar" class="hud-boss-bar" style="display: none">
        <span id="hud-boss-name" class="hud-boss-name"></span>
        <div class="hud-boss-bar-bg">
          <div id="hud-boss-bar-fill" class="hud-boss-bar-fill"></div>
        </div>
      </div>

      <!-- Top bar: Wave info + Currency + Ping -->
      <div class="hud-top">
        <div class="hud-top-center" aria-live="polite" aria-atomic="true">
          <span id="hud-wave" class="hud-wave-text">WAVE 1</span>
          <span id="hud-modifier" class="hud-modifier-text" style="display:none"></span>
          <span id="hud-zombies" class="hud-zombie-text">0 / 0</span>
        </div>
        <div class="hud-top-right">
          <span id="hud-kills" class="hud-kills-text">KILLS 0</span>
          <span id="hud-currency" class="hud-currency-text">$ 0</span>
          <span id="hud-spectator-count" class="hud-spectator-count" style="display:none"></span>
          <span id="hud-ping" class="hud-ping-text" style="display:none"></span>
        </div>
      </div>

      <!-- Seed code display (top-left) -->
      <div class="hud-top-left">
        <span id="hud-seed" class="hud-seed-text" style="display:none"></span>
      </div>

      <!-- Team panel: mini HP bars for remote players (top-left, below seed) -->
      <div id="hud-team-panel" class="hud-team-panel" style="display: none"></div>

      <!-- Kill-streak banner (bottom-center, above bottom bar) -->
      <div id="hud-streak-banner" class="hud-streak-banner" role="status" aria-live="polite" style="display: none"></div>

      <!-- Live stats (bottom-right, above bottom bar) -->
      <div id="hud-live-stats" class="hud-live-stats">
        <span id="hud-live-accuracy" class="hud-live-stats-line"></span>
        <span id="hud-live-damage" class="hud-live-stats-line"></span>
        <span id="hud-live-kpm" class="hud-live-stats-line"></span>
      </div>

      <!-- Bottom bar: HP + Weapon/Ammo -->
      <div class="hud-bottom">
        <div class="hud-bottom-left">
          <div id="hud-hp" class="hud-hp-group">
            ${(() => {
              const cls = getSavedClass();
              const icon = CLASS_ICONS[cls] ?? '?';
              const color = classColor(cls);
              const name = escapeHtml(t(`character.class.${cls}`));
              return `<div class="hud-class-badge" style="color:${color}" title="${name}" aria-label="${name}">
                <span aria-hidden="true">${icon}</span>
              </div>`;
            })()}
            <div class="hud-hp-bar-bg">
              <div id="hud-hp-bar" class="hud-hp-bar-fill" role="progressbar" aria-label="Health" aria-valuemin="0" aria-valuemax="100"></div>
            </div>
            <span id="hud-hp-text" class="hud-hp-value">100</span>
            <div id="hud-shield-pips" class="hud-shield-pips" style="display:none" aria-label="Shield"></div>
          </div>
          <span id="hud-hp-sr-alert" aria-live="assertive" class="sr-only"></span>
        </div>
        <div class="hud-bottom-right">
          <span id="hud-weapon-silhouette" class="hud-weapon-silhouette"></span>
          <span id="hud-weapon" class="hud-weapon-text">PISTOL</span>
          <div class="hud-ammo-row" aria-live="polite" aria-atomic="true">
            <div id="hud-ammo-pips" class="hud-ammo-pips" style="display:none"></div>
            <span id="hud-ammo" class="hud-ammo-text">/ 18</span>
          </div>
          <span id="hud-grenades" class="hud-grenade-text">GRN 0</span>
          <div id="hud-reload" class="hud-reload-group">
            <div class="hud-reload-bar-bg">
              <div id="hud-reload-bar" class="hud-reload-bar-fill"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Build ammo pip HTML: small rectangles showing loaded bullets vs empty slots.
 * - Up to 30 pips max (covers all weapon types)
 * - Large mags (>20): smaller pips to avoid overflow
 * - Empty slots are dim, filled slots are bright
 */
export function buildAmmoPips(inMag: number, magSize: number): string {
  if (magSize <= 0) return '';
  const count = Math.min(magSize, 30);
  const loaded = Math.min(inMag, count);
  const pipW = count > 20 ? 2 : count > 15 ? 2.5 : 3;
  const pipH = count > 20 ? 7 : 8;
  const gap = count > 20 ? 1 : 1.5;
  let html = '';
  for (let i = 0; i < count; i++) {
    const filled = i < loaded;
    html += `<span class="hud-ammo-pip${filled ? '' : ' hud-ammo-pip--empty'}" style="width:${String(pipW)}px;height:${String(pipH)}px"></span>`;
    if (i < count - 1) html += `<span style="display:inline-block;width:${String(gap)}px"></span>`;
  }
  return html;
}

/** Shield points represented by one pip — one armor pickup is worth one full pip. */
export const SHIELD_PER_PIP = 25;

/**
 * Builds the armor pips shown next to the HP value. One pip per
 * `SHIELD_PER_PIP` points of capacity; the pip currently draining is
 * partially filled so the last few points stay readable.
 */
export function buildShieldPips(shield: number, shieldMax: number): string {
  if (shieldMax <= 0 || shield <= 0) return '';
  const count = Math.ceil(shieldMax / SHIELD_PER_PIP);
  let html = '';
  for (let i = 0; i < count; i++) {
    const fill = Math.max(0, Math.min(1, (shield - i * SHIELD_PER_PIP) / SHIELD_PER_PIP));
    html += `<span class="hud-shield-pip"><span class="hud-shield-pip-fill" style="transform:scaleX(${String(fill)})"></span></span>`;
  }
  return html;
}

/** Returns the appropriate HP bar color based on percentage. */
export function hpColor(percent: number): string {
  if (percent > 0.5) return 'var(--hp-full)';
  if (percent > 0.25) return 'var(--hp-medium)';
  return 'var(--hp-critical)';
}

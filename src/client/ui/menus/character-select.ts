/**
 * CharacterSelect — fullscreen overlay for choosing a character class.
 *
 * Shown before solo game start. In multiplayer, class is shown in lobby.
 * Saves selection to localStorage via saveClass().
 */

import { charactersConfig, CHARACTER_CLASS_IDS, saveClass, getSavedClass } from '@shared/config';
import type { CharacterClassId } from '@shared/config';
import { CLASS_COLORS } from '@shared/config/class-colors';

import { t } from '../../i18n/translator';
import { classIconSvg } from '../class-icons';
import { escapeHtml } from '../escape-html';

export interface CharacterSelectCallbacks {
  onStart: (classId: CharacterClassId) => void;
  onBack: () => void;
  onPlaySound?: (soundId: string) => void;
}



// ── Passive description ─────────────────────────────────────────────────────

function passiveLines(classId: CharacterClassId): string[] {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const p = charactersConfig[classId]!.passives;
  const lines: string[] = [];
  if (p.reloadSpeedMultiplier) lines.push(t('character.passive.reloadSpeed', { v: `+${String(Math.round((p.reloadSpeedMultiplier - 1) * 100))}%` }));
  if (p.accuracyBonus) lines.push(t('character.passive.accuracy', { v: `+${String(Math.round(p.accuracyBonus * 100))}%` }));
  if (p.medkitEffectivenessMultiplier) lines.push(t('character.passive.medkit', { v: `+${String(Math.round((p.medkitEffectivenessMultiplier - 1) * 100))}%` }));
  if (p.hpRegenPerSec) lines.push(t('character.passive.hpRegen', { v: `${String(p.hpRegenPerSec)}/s` }));
  if (p.movementSpeedMultiplier) lines.push(t('character.passive.moveSpeed', { v: `+${String(Math.round((p.movementSpeedMultiplier - 1) * 100))}%` }));
  if (p.visibilityRadiusMultiplier) lines.push(t('character.passive.visionRadius', { v: `+${String(Math.round((p.visibilityRadiusMultiplier - 1) * 100))}%` }));
  if (p.barricadeHpMultiplier) lines.push(t('character.passive.barricadeHp', { v: `+${String(Math.round((p.barricadeHpMultiplier - 1) * 100))}%` }));
  if (p.repairSpeedMultiplier) lines.push(t('character.passive.repairSpeed', { v: `+${String(Math.round((p.repairSpeedMultiplier - 1) * 100))}%` }));
  if (p.explosionRadiusMultiplier) lines.push(t('character.passive.explosionRadius', { v: `+${String(Math.round((p.explosionRadiusMultiplier - 1) * 100))}%` }));
  if ((p.startGrenades ?? 2) > 2) lines.push(t('character.passive.startGrenades', { v: String(p.startGrenades) }));
  return lines;
}

// ── CharacterSelect class ───────────────────────────────────────────────────

export class CharacterSelect {
  private readonly el: HTMLElement;
  private selected: CharacterClassId;

  constructor(
    private readonly callbacks: CharacterSelectCallbacks,
    container: HTMLElement,
  ) {
    this.selected = getSavedClass();

    this.el = document.createElement('div');
    this.el.id = 'character-select-overlay';
    this.el.className = 'char-overlay';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', t('character.title'));

    this.el.innerHTML = this.buildHtml();
    container.appendChild(this.el);
    this.bind();
  }

  private buildHtml(): string {
    const cards = CHARACTER_CLASS_IDS.map((id) => {
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const cls = charactersConfig[id]!;
      const isSelected = id === this.selected;
      const color = CLASS_COLORS[id];
      const icon = classIconSvg(id);
      const passives = passiveLines(id)
        .map((l) => `<li>${escapeHtml(l)}</li>`)
        .join('');

      return `
        <div class="char-card" data-class="${id}" data-selected="${String(isSelected)}" tabindex="0">
          <div class="char-portrait" style="--class-color:${color}">
            <img src="/images/class-${id}.webp" alt="" loading="lazy" />
            <div class="char-portrait-badge" style="background:${color};color:#fff" aria-hidden="true">${icon}</div>
          </div>
          <div class="char-name">${escapeHtml(t(`character.class.${id}`))}</div>
          <div class="char-weapon">${escapeHtml(t(`character.startWeapon.${cls.startWeapon}`))}</div>
          <ul class="char-passives">${passives}</ul>
        </div>`;
    }).join('');

    return `
      <div class="char-panel">
        <h2 class="char-panel-title">${escapeHtml(t('character.title'))}</h2>
        <div class="char-cards">${cards}</div>
        <div class="char-actions">
          <button id="char-back" class="char-btn-back">
            ${escapeHtml(t('character.back'))}
          </button>
          <button id="char-start" class="char-btn-start">
            ${escapeHtml(t('character.start'))}
          </button>
        </div>
      </div>`;
  }

  private bind(): void {
    this.el.querySelectorAll<HTMLElement>('.char-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.class as CharacterClassId | undefined;
        if (!id) return;
        this.selected = id;
        saveClass(id);
        this.callbacks.onPlaySound?.('char_select_click');
        this.refreshSelection();
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          card.click();
        }
      });
    });

    this.el.querySelector('#char-back')?.addEventListener('click', () => {
      this.destroy();
      this.callbacks.onBack();
    });

    this.el.querySelector('#char-start')?.addEventListener('click', () => {
      this.destroy();
      this.callbacks.onStart(this.selected);
    });

    // ESC = back
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onKey);
        this.destroy();
        this.callbacks.onBack();
      }
    };
    document.addEventListener('keydown', onKey);
  }

  private refreshSelection(): void {
    this.el.querySelectorAll<HTMLElement>('.char-card').forEach((card) => {
      card.dataset.selected = String(card.dataset.class === this.selected);
    });
  }

  destroy(): void {
    this.el.remove();
  }

  getSelected(): CharacterClassId {
    return this.selected;
  }
}

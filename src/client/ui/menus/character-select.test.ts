// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/config', () => ({
  charactersConfig: {
    soldier: { id: 'soldier', startWeapon: 'pistol', passives: { reloadSpeedMultiplier: 1.15 } },
    medic: { id: 'medic', startWeapon: 'pistol', passives: { hpRegenPerSec: 0.2 } },
    scout: { id: 'scout', startWeapon: 'knife', passives: { movementSpeedMultiplier: 1.2 } },
    engineer: { id: 'engineer', startWeapon: 'pistol', passives: { barricadeHpMultiplier: 1.5 } },
    demolitions: { id: 'demolitions', startWeapon: 'pistol', passives: { explosionRadiusMultiplier: 1.25, startGrenades: 4 } },
  },
  CHARACTER_CLASS_IDS: ['soldier', 'medic', 'scout', 'engineer', 'demolitions'],
  saveClass: vi.fn(),
  getSavedClass: vi.fn(() => 'soldier'),
}));

vi.mock('../../i18n/translator', () => ({
  t: (key: string, vars?: Record<string, string>) => vars ? `${key}(${JSON.stringify(vars)})` : key,
}));

vi.mock('../escape-html', () => ({ escapeHtml: (s: string) => s }));

import { CharacterSelect } from './character-select';

function makeCallbacks() {
  return { onStart: vi.fn(), onBack: vi.fn() };
}

describe('CharacterSelect', () => {
  let container: HTMLElement;
  let callbacks: ReturnType<typeof makeCallbacks>;
  let select: CharacterSelect;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    callbacks = makeCallbacks();
    select = new CharacterSelect(callbacks, container);
  });

  afterEach(() => {
    select.destroy();
    container.remove();
  });

  it('renders overlay in container', () => {
    expect(document.getElementById('character-select-overlay')).not.toBeNull();
  });

  it('renders 5 character cards', () => {
    const cards = document.querySelectorAll('.char-card');
    expect(cards).toHaveLength(5);
  });

  it('back button calls onBack and destroys overlay', () => {
    const btn = document.querySelector<HTMLButtonElement>('#char-back');
    btn?.click();
    expect(callbacks.onBack).toHaveBeenCalledOnce();
    expect(document.getElementById('character-select-overlay')).toBeNull();
  });

  it('start button calls onStart', () => {
    const btn = document.querySelector<HTMLButtonElement>('#char-start');
    btn?.click();
    expect(callbacks.onStart).toHaveBeenCalledOnce();
  });

  it('clicking a card updates selected class', () => {
    const medicCard = document.querySelector<HTMLElement>('[data-class="medic"]');
    medicCard?.click();
    expect(select.getSelected()).toBe('medic');
  });

  it('destroy() removes overlay from DOM', () => {
    select.destroy();
    expect(document.getElementById('character-select-overlay')).toBeNull();
  });
});

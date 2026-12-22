// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AchievementDef, AchievementState } from '../../game/achievement-tracker';

import { AchievementOverlay, AchievementToast } from './achievement-overlay';

// Mock i18n
vi.mock('../../i18n/translator', () => ({
  t: (key: string) => key,
}));

const TEST_DEF: AchievementDef = {
  id: 'first_blood',
  titleKey: 'ach.firstBlood.title',
  descKey: 'ach.firstBlood.desc',
  icon: '🩸',
  type: 'kills_single',
  threshold: 1,
  secret: false,
};

const SECRET_DEF: AchievementDef = {
  id: 'secret_one',
  titleKey: 'ach.secret.title',
  descKey: 'ach.secret.desc',
  icon: '🤫',
  type: 'god_like_streak',
  threshold: 1,
  secret: true,
};

describe('AchievementToast', () => {
  let toast: AchievementToast;

  beforeEach(() => {
    vi.useFakeTimers();
    toast = new AchievementToast();
  });

  afterEach(() => {
    toast.destroy();
    vi.useRealTimers();
  });

  it('creates container in document.body', () => {
    const container = document.getElementById('achievement-toast-container');
    expect(container).toBeTruthy();
    expect(container?.getAttribute('aria-live')).toBe('polite');
  });

  it('appends toast element on show()', () => {
    toast.show(TEST_DEF);
    const toasts = document.querySelectorAll('.achievement-toast');
    expect(toasts.length).toBe(1);
  });

  it('removes container on destroy()', () => {
    toast.destroy();
    expect(document.getElementById('achievement-toast-container')).toBeNull();
  });
});

describe('AchievementOverlay', () => {
  let overlay: AchievementOverlay;
  let onClose: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Stub showModal/close on HTMLDialogElement (jsdom doesn't implement these)
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    overlay = new AchievementOverlay();
    onClose = vi.fn();
  });

  afterEach(() => {
    overlay.destroy();
  });

  it('creates dialog element in document.body', () => {
    const dialog = document.getElementById('achievement-overlay');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('role')).toBe('dialog');
  });

  it('renders achievement cards on open()', () => {
    const states = new Map<string, AchievementState>();
    states.set('first_blood', { unlocked: true, progress: 1 });

    overlay.open([TEST_DEF], states, onClose);

    const dialog = document.getElementById('achievement-overlay');
    expect(dialog?.innerHTML).toContain('ach-grid');
  });

  it('renders secret achievements as locked', () => {
    const states = new Map<string, AchievementState>();
    states.set('secret_one', { unlocked: false, progress: 0 });

    overlay.open([SECRET_DEF], states, onClose);

    const dialog = document.getElementById('achievement-overlay');
    expect(dialog?.innerHTML).toContain('ach-card--secret');
  });

  it('calls onClose when close() is called', () => {
    overlay.open([TEST_DEF], new Map(), onClose);
    overlay.close();
    expect(onClose).toHaveBeenCalled();
  });

  it('removes dialog on destroy()', () => {
    overlay.destroy();
    expect(document.getElementById('achievement-overlay')).toBeNull();
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { canAccessDevMode, DevOverlay } from './dev-overlay';

// jsdom environment assumed (vitest default)

function makeCallbacks() {
  return {
    onWaveSkip: vi.fn(),
    onGodModeToggle: vi.fn(),
    getEntityCount: vi.fn(() => 42),
    getFps: vi.fn(() => 60),
  };
}

describe('canAccessDevMode()', () => {
  it('player cannot access dev mode', () => {
    expect(canAccessDevMode('player')).toBe(false);
  });

  it('tester can access dev mode', () => {
    expect(canAccessDevMode('tester')).toBe(true);
  });

  it('admin can access dev mode', () => {
    expect(canAccessDevMode('admin')).toBe(true);
  });
});

describe('DevOverlay', () => {
  let callbacks: ReturnType<typeof makeCallbacks>;
  let overlay: DevOverlay;

  beforeEach(() => {
    callbacks = makeCallbacks();
    overlay = new DevOverlay(callbacks);
  });

  afterEach(() => {
    overlay.destroy();
    document.getElementById('dev-overlay')?.remove();
  });

  it('creates overlay element in document body', () => {
    const el = document.getElementById('dev-overlay');
    expect(el).not.toBeNull();
  });

  it('overlay starts hidden', () => {
    const el = document.getElementById('dev-overlay') as HTMLElement;
    expect(el.style.display).toBe('none');
  });

  it('toggles visible on backtick keydown', () => {
    const el = document.getElementById('dev-overlay') as HTMLElement;
    const event = new KeyboardEvent('keydown', { key: '`' });
    overlay.handleKeyDown(event);
    expect(el.style.display).toBe('block');
  });

  it('hides again on second backtick', () => {
    const el = document.getElementById('dev-overlay') as HTMLElement;
    overlay.handleKeyDown(new KeyboardEvent('keydown', { key: '`' }));
    overlay.handleKeyDown(new KeyboardEvent('keydown', { key: '`' }));
    expect(el.style.display).toBe('none');
  });

  it('god mode starts false', () => {
    expect(overlay.isGodMode()).toBe(false);
  });

  it('clicking wave GO calls onWaveSkip with parsed number', () => {
    const el = document.getElementById('dev-overlay') as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#dev-wave-input');
    if (input) input.value = '10';
    const btn = el.querySelector<HTMLElement>('#dev-wave-skip');
    btn?.click();
    expect(callbacks.onWaveSkip).toHaveBeenCalledWith(10);
  });

  it('clicking wave GO with invalid value does not call onWaveSkip', () => {
    const el = document.getElementById('dev-overlay') as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#dev-wave-input');
    if (input) input.value = 'abc';
    const btn = el.querySelector<HTMLElement>('#dev-wave-skip');
    btn?.click();
    expect(callbacks.onWaveSkip).not.toHaveBeenCalled();
  });

  it('destroy() removes overlay from DOM', () => {
    overlay.destroy();
    expect(document.getElementById('dev-overlay')).toBeNull();
  });
});

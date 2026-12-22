import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TouchActionButtons } from './touch-action-buttons';

// Stub DOM APIs
vi.stubGlobal('document', {
  createElement: () => ({
    className: '',
    textContent: '',
    dataset: {},
    style: { cssText: '', display: '' },
    appendChild: vi.fn(),
    remove: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }),
  body: { appendChild: vi.fn() },
});

vi.stubGlobal('window', {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

describe('TouchActionButtons', () => {
  let touch: TouchActionButtons;

  beforeEach(() => {
    touch = new TouchActionButtons();
  });

  // ── Initial state ──

  it('starts with aim inactive and not shooting', () => {
    expect(touch.aimActive).toBe(false);
    expect(touch.shooting).toBe(false);
    expect(touch.shootingJustDown).toBe(false);
  });

  it('starts with empty simulated keys', () => {
    expect(touch.getSimulatedKeys().size).toBe(0);
    expect(touch.getJustPressedKeys().size).toBe(0);
  });

  // ── Aim zone ──

  it('aimActive and shooting reflect touch state', () => {
    // Simulate aim down
    touch.aimActive = true;
    touch.shooting = true;
    touch.shootingJustDown = true;
    touch.aimX = 500;
    touch.aimY = 300;

    expect(touch.aimActive).toBe(true);
    expect(touch.shooting).toBe(true);
    expect(touch.shootingJustDown).toBe(true);
    expect(touch.aimX).toBe(500);
    expect(touch.aimY).toBe(300);
  });

  // ── update() consumes transient state ──

  it('update clears shootingJustDown', () => {
    touch.shootingJustDown = true;
    touch.update();
    expect(touch.shootingJustDown).toBe(false);
  });

  it('update clears just pressed keys', () => {
    // Simulate a key press
    touch.getJustPressedKeys().add('r');
    expect(touch.getJustPressedKeys().has('r')).toBe(true);
    touch.update();
    expect(touch.getJustPressedKeys().size).toBe(0);
  });

  it('update does not clear held keys', () => {
    touch.getSimulatedKeys().add('e');
    touch.update();
    expect(touch.getSimulatedKeys().has('e')).toBe(true);
  });

  // ── show/hide ──

  it('hide resets aim and held keys', () => {
    touch.aimActive = true;
    touch.shooting = true;
    touch.getSimulatedKeys().add('r');
    touch.hide();
    expect(touch.aimActive).toBe(false);
    expect(touch.shooting).toBe(false);
    expect(touch.getSimulatedKeys().size).toBe(0);
  });

  it('show does not throw', () => {
    expect(() => { touch.show(); }).not.toThrow();
  });

  it('destroy does not throw', () => {
    expect(() => { touch.destroy(); }).not.toThrow();
  });
});

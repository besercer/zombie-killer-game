import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VirtualJoystick } from './virtual-joystick';

// Stub DOM APIs
const mockElement = {
  className: '',
  style: { cssText: '', display: '', left: '', top: '' },
  appendChild: vi.fn(),
  remove: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

vi.stubGlobal('document', {
  createElement: () => ({
    ...mockElement,
    style: { ...mockElement.style },
    appendChild: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    remove: vi.fn(),
  }),
  body: { appendChild: vi.fn() },
});

vi.stubGlobal('window', {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

describe('VirtualJoystick', () => {
  let joystick: VirtualJoystick;

  beforeEach(() => {
    joystick = new VirtualJoystick();
  });

  it('starts inactive with zero dx/dy', () => {
    expect(joystick.active).toBe(false);
    expect(joystick.dx).toBe(0);
    expect(joystick.dy).toBe(0);
  });

  it('getSimulatedKeys returns empty set when inactive', () => {
    const keys = joystick.getSimulatedKeys();
    expect(keys.size).toBe(0);
  });

  it('getSimulatedKeys returns "w" for up movement', () => {
    // Simulate active joystick tilted up
    joystick.active = true;
    joystick.dx = 0;
    joystick.dy = -0.8;
    const keys = joystick.getSimulatedKeys();
    expect(keys.has('w')).toBe(true);
    expect(keys.has('s')).toBe(false);
    expect(keys.has('a')).toBe(false);
    expect(keys.has('d')).toBe(false);
  });

  it('getSimulatedKeys returns "s" for down movement', () => {
    joystick.active = true;
    joystick.dx = 0;
    joystick.dy = 0.8;
    const keys = joystick.getSimulatedKeys();
    expect(keys.has('s')).toBe(true);
    expect(keys.has('w')).toBe(false);
  });

  it('getSimulatedKeys returns "a" for left movement', () => {
    joystick.active = true;
    joystick.dx = -0.8;
    joystick.dy = 0;
    const keys = joystick.getSimulatedKeys();
    expect(keys.has('a')).toBe(true);
    expect(keys.has('d')).toBe(false);
  });

  it('getSimulatedKeys returns "d" for right movement', () => {
    joystick.active = true;
    joystick.dx = 0.8;
    joystick.dy = 0;
    const keys = joystick.getSimulatedKeys();
    expect(keys.has('d')).toBe(true);
    expect(keys.has('a')).toBe(false);
  });

  it('getSimulatedKeys returns diagonal keys', () => {
    joystick.active = true;
    joystick.dx = 0.7;
    joystick.dy = -0.7;
    const keys = joystick.getSimulatedKeys();
    expect(keys.has('w')).toBe(true);
    expect(keys.has('d')).toBe(true);
    expect(keys.has('s')).toBe(false);
    expect(keys.has('a')).toBe(false);
  });

  it('respects deadzone — small values return no keys', () => {
    joystick.active = true;
    joystick.dx = 0.1; // Below DEADZONE (0.15)
    joystick.dy = -0.1;
    const keys = joystick.getSimulatedKeys();
    expect(keys.size).toBe(0);
  });

  it('show makes element visible', () => {
    joystick.show();
    // Internally sets el.style.display = ''
    // We test via the public API — show/hide should not throw
    expect(() => { joystick.show(); }).not.toThrow();
  });

  it('hide resets state', () => {
    joystick.active = true;
    joystick.dx = 0.5;
    joystick.dy = -0.5;
    joystick.hide();
    expect(joystick.active).toBe(false);
    expect(joystick.dx).toBe(0);
    expect(joystick.dy).toBe(0);
  });

  it('destroy does not throw', () => {
    expect(() => { joystick.destroy(); }).not.toThrow();
  });
});

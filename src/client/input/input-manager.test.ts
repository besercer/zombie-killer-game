// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { InputManager } from './input-manager';

/** Helper to create a PointerEvent with common defaults. */
function pointerEvent(type: string, init: PointerEventInit & { clientX?: number; clientY?: number } = {}): PointerEvent {
  return new PointerEvent(type, { pointerId: 1, ...init });
}

describe('InputManager', () => {
  let target: HTMLDivElement;
  let input: InputManager;

  beforeEach(() => {
    target = document.createElement('div');
    // Simulate a positioned canvas element
    target.getBoundingClientRect = () =>
      ({
        left: 50,
        top: 30,
        right: 850,
        bottom: 630,
        width: 800,
        height: 600,
        x: 50,
        y: 30,
        toJSON: () => ({}),
      }) as DOMRect;
    document.body.appendChild(target);
    input = new InputManager(target);
  });

  afterEach(() => {
    input.destroy();
    document.body.removeChild(target);
  });

  // ── Keyboard ──

  describe('keyboard', () => {
    it('tracks key down state', () => {
      expect(input.isKeyDown('w')).toBe(false);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      expect(input.isKeyDown('w')).toBe(true);
    });

    it('tracks key up state', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }));
      expect(input.isKeyDown('w')).toBe(false);
    });

    it('normalizes keys to lowercase', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'W' }));
      expect(input.isKeyDown('w')).toBe(true);
    });

    it('tracks just-pressed state until update()', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      expect(input.isKeyJustDown('w')).toBe(true);

      input.update();
      expect(input.isKeyJustDown('w')).toBe(false);
      // Key is still held
      expect(input.isKeyDown('w')).toBe(true);
    });

    it('tracks just-released state until update()', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }));
      expect(input.isKeyJustUp('w')).toBe(true);

      input.update();
      expect(input.isKeyJustUp('w')).toBe(false);
    });

    it('ignores key repeat events', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      input.update(); // consume first just-down

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', repeat: true }));
      expect(input.isKeyJustDown('w')).toBe(false);
      // Key is still considered held
      expect(input.isKeyDown('w')).toBe(true);
    });

    it('tracks multiple simultaneous keys', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));

      expect(input.isKeyDown('w')).toBe(true);
      expect(input.isKeyDown('a')).toBe(true);
      expect(input.isKeyDown('shift')).toBe(true);
      expect(input.isKeyDown('d')).toBe(false);
    });
  });

  // ── Pointer (mouse/touch) ──

  describe('pointer', () => {
    it('tracks pointer button down', () => {
      expect(input.isMouseDown(0)).toBe(false);
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      expect(input.isMouseDown(0)).toBe(true);
    });

    it('tracks pointer button up', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      window.dispatchEvent(pointerEvent('pointerup', { button: 0 }));
      expect(input.isMouseDown(0)).toBe(false);
    });

    it('tracks canvas-relative pointer position', () => {
      // target.getBoundingClientRect returns left: 50, top: 30
      window.dispatchEvent(pointerEvent('pointermove', { clientX: 200, clientY: 130 }));
      expect(input.mousePosition).toEqual({ x: 150, y: 100 });
    });

    it('tracks pointer position from window-level events (#528)', () => {
      // Regression: pointermove must fire on window, not just canvas
      window.dispatchEvent(pointerEvent('pointermove', { clientX: 300, clientY: 230 }));
      expect(input.mousePosition).toEqual({ x: 250, y: 200 });

      // Moving further — still updates via window
      window.dispatchEvent(pointerEvent('pointermove', { clientX: 400, clientY: 330 }));
      expect(input.mousePosition).toEqual({ x: 350, y: 300 });
    });

    it('updates position on pointerdown', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 300, clientY: 230 }));
      expect(input.mousePosition).toEqual({ x: 250, y: 200 });
    });

    it('tracks pointer just-pressed until update()', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      expect(input.isMouseJustDown(0)).toBe(true);

      input.update();
      expect(input.isMouseJustDown(0)).toBe(false);
      // Button still held
      expect(input.isMouseDown(0)).toBe(true);
    });

    it('tracks pointer just-released until update()', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      window.dispatchEvent(pointerEvent('pointerup', { button: 0 }));
      expect(input.isMouseJustUp(0)).toBe(true);

      input.update();
      expect(input.isMouseJustUp(0)).toBe(false);
    });

    it('distinguishes left, middle, and right buttons', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      target.dispatchEvent(pointerEvent('pointerdown', { button: 2, clientX: 100, clientY: 100, pointerId: 2 }));

      expect(input.isMouseDown(0)).toBe(true);
      expect(input.isMouseDown(1)).toBe(false);
      expect(input.isMouseDown(2)).toBe(true);
    });

    it('only tracks primary pointer for position (multi-touch)', () => {
      // First touch becomes primary
      target.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: 100, clientY: 100 }));
      expect(input.mousePosition).toEqual({ x: 50, y: 70 });

      // Second touch should not update position
      window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientX: 400, clientY: 400 }));
      expect(input.mousePosition).toEqual({ x: 50, y: 70 });

      // Primary touch movement updates position
      window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 130 }));
      expect(input.mousePosition).toEqual({ x: 150, y: 100 });
    });
  });

  // ── Enabled (Pause) ──

  describe('enabled (pause state)', () => {
    it('returns false for all key queries when disabled', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      input.enabled = false;

      expect(input.isKeyDown('w')).toBe(false);
      expect(input.isKeyJustDown('w')).toBe(false);
    });

    it('returns false for all pointer queries when disabled', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      input.enabled = false;

      expect(input.isMouseDown(0)).toBe(false);
      expect(input.isMouseJustDown(0)).toBe(false);
    });

    it('still tracks pointer position when disabled', () => {
      input.enabled = false;
      window.dispatchEvent(pointerEvent('pointermove', { clientX: 200, clientY: 130 }));
      // mousePosition is always available (for UI cursor during pause)
      expect(input.mousePosition).toEqual({ x: 150, y: 100 });
    });

    it('resumes returning true when re-enabled', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      input.enabled = false;
      expect(input.isKeyDown('w')).toBe(false);

      input.enabled = true;
      expect(input.isKeyDown('w')).toBe(true);
    });
  });

  // ── Edge Cases ──

  describe('edge cases', () => {
    it('resets all keys on window blur (tab switch)', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      expect(input.isKeyDown('w')).toBe(true);
      expect(input.isKeyDown('a')).toBe(true);

      window.dispatchEvent(new Event('blur'));
      expect(input.isKeyDown('w')).toBe(false);
      expect(input.isKeyDown('a')).toBe(false);
    });

    it('resets all pointer buttons on window blur', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      expect(input.isMouseDown(0)).toBe(true);

      window.dispatchEvent(new Event('blur'));
      expect(input.isMouseDown(0)).toBe(false);
    });

    it('suppresses context menu on right-click', () => {
      const event = new Event('contextmenu', { cancelable: true });
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });

    it('stops tracking after destroy()', () => {
      input.destroy();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      expect(input.isKeyDown('x')).toBe(false);
    });

    it('pointerup on window clears button even if pointerdown was on target', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      expect(input.isMouseDown(0)).toBe(true);

      // User drags outside canvas and releases
      window.dispatchEvent(pointerEvent('pointerup', { button: 0 }));
      expect(input.isMouseDown(0)).toBe(false);
    });

    it('handles pointercancel as pointerup', () => {
      target.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      expect(input.isMouseDown(0)).toBe(true);

      window.dispatchEvent(pointerEvent('pointercancel', { button: 0 }));
      expect(input.isMouseDown(0)).toBe(false);
    });
  });
});

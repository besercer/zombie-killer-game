/**
 * Virtual joystick for touch-based movement input.
 *
 * Appears on touch in the left half of the screen.
 * Provides normalized dx/dy values that the InputManager
 * reads as simulated WASD key presses.
 *
 * Design:
 * - Dynamic placement: base appears at touch-start position
 * - Knob follows finger within max radius
 * - 15% deadzone to prevent accidental micro-moves
 * - Semi-transparent HTML overlay (no PixiJS dependency)
 */

/** Joystick radius in CSS pixels. */
const JOYSTICK_RADIUS = 56;
/** Deadzone as fraction of radius. */
const DEADZONE = 0.15;

export class VirtualJoystick {
  /** Normalized movement (-1 to 1). */
  dx = 0;
  /** Normalized movement (-1 to 1). */
  dy = 0;
  /** Whether the joystick is currently being touched. */
  active = false;

  private pointerId: number | null = null;
  private baseX = 0;
  private baseY = 0;
  private knobX = 0;
  private knobY = 0;

  private readonly el: HTMLElement;
  private readonly baseEl: HTMLElement;
  private readonly knobEl: HTMLElement;

  private readonly handlePointerDown: (e: PointerEvent) => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handlePointerUp: (e: PointerEvent) => void;

  constructor() {
    // Create DOM elements
    this.el = document.createElement('div');
    this.el.className = 'vjoystick-container';
    this.el.style.cssText = 'position:fixed;inset:0;width:50%;height:100%;z-index:30;pointer-events:auto;touch-action:none;display:none;';

    this.baseEl = document.createElement('div');
    this.baseEl.className = 'vjoystick-base';
    this.baseEl.style.cssText = `position:absolute;width:${String(JOYSTICK_RADIUS * 2)}px;height:${String(JOYSTICK_RADIUS * 2)}px;border-radius:50%;border:2px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.06);display:none;transform:translate(-50%,-50%);`;

    this.knobEl = document.createElement('div');
    this.knobEl.className = 'vjoystick-knob';
    this.knobEl.style.cssText = 'position:absolute;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,0.3);border:2px solid rgba(255,255,255,0.5);display:none;transform:translate(-50%,-50%);';

    this.el.appendChild(this.baseEl);
    this.el.appendChild(this.knobEl);
    document.body.appendChild(this.el);

    // Bind handlers
    this.handlePointerDown = this.onPointerDown.bind(this);
    this.handlePointerMove = this.onPointerMove.bind(this);
    this.handlePointerUp = this.onPointerUp.bind(this);

    this.el.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  /** Show the joystick touch zone (call when entering IN_GAME state). */
  show(): void {
    this.el.style.display = '';
  }

  /** Hide the joystick touch zone (call when leaving IN_GAME state). */
  hide(): void {
    this.el.style.display = 'none';
    this.release();
  }

  /** Clean up DOM and listeners. */
  destroy(): void {
    this.el.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.el.remove();
  }

  /** Map joystick dx/dy to WASD key names that are "down". */
  getSimulatedKeys(): Set<string> {
    const keys = new Set<string>();
    if (!this.active) return keys;
    if (this.dy < -DEADZONE) keys.add('w');
    if (this.dy > DEADZONE) keys.add('s');
    if (this.dx < -DEADZONE) keys.add('a');
    if (this.dx > DEADZONE) keys.add('d');
    return keys;
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.pointerId !== null) return; // Only track one finger
    e.preventDefault();

    this.pointerId = e.pointerId;
    this.active = true;
    this.baseX = e.clientX;
    this.baseY = e.clientY;
    this.knobX = e.clientX;
    this.knobY = e.clientY;
    this.dx = 0;
    this.dy = 0;

    this.baseEl.style.left = `${String(e.clientX)}px`;
    this.baseEl.style.top = `${String(e.clientY)}px`;
    this.baseEl.style.display = '';

    this.knobEl.style.left = `${String(e.clientX)}px`;
    this.knobEl.style.top = `${String(e.clientY)}px`;
    this.knobEl.style.display = '';
  }

  private onPointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;

    const rawDx = e.clientX - this.baseX;
    const rawDy = e.clientY - this.baseY;
    const dist = Math.sqrt(rawDx * rawDx + rawDy * rawDy);

    // Clamp knob within radius
    if (dist > JOYSTICK_RADIUS) {
      this.knobX = this.baseX + (rawDx / dist) * JOYSTICK_RADIUS;
      this.knobY = this.baseY + (rawDy / dist) * JOYSTICK_RADIUS;
    } else {
      this.knobX = e.clientX;
      this.knobY = e.clientY;
    }

    // Normalize to -1..1
    const clampedDist = Math.min(dist, JOYSTICK_RADIUS);
    const normalizedDist = clampedDist / JOYSTICK_RADIUS;

    if (normalizedDist < DEADZONE) {
      this.dx = 0;
      this.dy = 0;
    } else {
      // Remap from [deadzone, 1] to [0, 1]
      const remapped = (normalizedDist - DEADZONE) / (1 - DEADZONE);
      const angle = Math.atan2(rawDy, rawDx);
      this.dx = Math.cos(angle) * remapped;
      this.dy = Math.sin(angle) * remapped;
    }

    this.knobEl.style.left = `${String(this.knobX)}px`;
    this.knobEl.style.top = `${String(this.knobY)}px`;
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.release();
  }

  private release(): void {
    this.pointerId = null;
    this.active = false;
    this.dx = 0;
    this.dy = 0;
    this.baseEl.style.display = 'none';
    this.knobEl.style.display = 'none';
  }
}

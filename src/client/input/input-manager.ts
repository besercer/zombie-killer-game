import type { TouchActionButtons } from './touch-action-buttons';
import type { VirtualJoystick } from './virtual-joystick';

/**
 * Canvas-relative 2D position.
 */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/**
 * Manages keyboard and pointer input state for the game.
 *
 * - Uses PointerEvents (superset of MouseEvent) for unified mouse + touch + pen support
 * - Tracks held, just-pressed, and just-released states for keys and pointer buttons
 * - Provides canvas-relative pointer position
 * - `enabled` flag gates all query methods (for pause state)
 * - Window blur resets all held keys to prevent "stuck key" bugs
 * - Right-click context menu suppressed on target element
 *
 * Call `update()` at the start of each tick to consume transient states.
 * Call `destroy()` on cleanup to remove all event listeners.
 *
 * @see ADR-0002 (system execution order: Input runs first)
 */
export class InputManager {
  private keysDown = new Set<string>();
  private keysJustDown = new Set<string>();
  private keysJustUp = new Set<string>();

  private buttonsDown = new Set<number>();
  private buttonsJustDown = new Set<number>();
  private buttonsJustUp = new Set<number>();

  private mouse: Vec2 = { x: 0, y: 0 };

  /** Accumulated scroll delta since last update(). Positive = scroll down, negative = scroll up. */
  private scrollDelta = 0;

  /** The primary pointerId currently being tracked (first touch or mouse). */
  private primaryPointerId: number | null = null;

  private _enabled = true;
  private target: HTMLElement;

  /** Optional virtual joystick for touch movement. */
  joystick: VirtualJoystick | null = null;
  /** Optional touch action buttons for mobile gameplay. */
  touchActions: TouchActionButtons | null = null;

  // Bound handlers for cleanup
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;
  private readonly handlePointerDown: (e: PointerEvent) => void;
  private readonly handlePointerUp: (e: PointerEvent) => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handleWheel: (e: WheelEvent) => void;
  private readonly handleContextMenu: (e: Event) => void;
  private readonly handleBlur: () => void;

  constructor(target: HTMLElement) {
    this.target = target;

    this.handleKeyDown = this.onKeyDown.bind(this);
    this.handleKeyUp = this.onKeyUp.bind(this);
    this.handlePointerDown = this.onPointerDown.bind(this);
    this.handlePointerUp = this.onPointerUp.bind(this);
    this.handlePointerMove = this.onPointerMove.bind(this);
    this.handleWheel = this.onWheel.bind(this);
    this.handleContextMenu = (e: Event) => {
      e.preventDefault();
    };
    this.handleBlur = this.onBlur.bind(this);

    this.bindEvents();
  }

  /** Consume transient (just-pressed / just-released) states. Call at the start of each tick. */
  update(): void {
    this.keysJustDown.clear();
    this.keysJustUp.clear();
    this.buttonsJustDown.clear();
    this.buttonsJustUp.clear();
    this.scrollDelta = 0;
    this.touchActions?.update();
  }

  // ── Keyboard Queries ──

  /** True if key is currently held down (or simulated by joystick/touch). Returns false when disabled. */
  isKeyDown(key: string): boolean {
    if (!this._enabled) return false;
    if (this.keysDown.has(key)) return true;
    if (this.joystick?.getSimulatedKeys().has(key)) return true;
    if (this.touchActions?.getSimulatedKeys().has(key)) return true;
    return false;
  }

  /** True if key was pressed this tick. Consumed by `update()`. */
  isKeyJustDown(key: string): boolean {
    if (!this._enabled) return false;
    if (this.keysJustDown.has(key)) return true;
    if (this.touchActions?.getJustPressedKeys().has(key)) return true;
    return false;
  }

  /** True if key was released this tick. Consumed by `update()`. */
  isKeyJustUp(key: string): boolean {
    return this._enabled && this.keysJustUp.has(key);
  }

  // ── Mouse Queries ──

  /** True if mouse button is currently held (or touch aim zone for button 0). */
  isMouseDown(button: number): boolean {
    if (!this._enabled) return false;
    if (this.buttonsDown.has(button)) return true;
    if (button === 0 && this.touchActions?.shooting) return true;
    return false;
  }

  /** True if mouse button was pressed this tick. */
  isMouseJustDown(button: number): boolean {
    if (!this._enabled) return false;
    if (this.buttonsJustDown.has(button)) return true;
    if (button === 0 && this.touchActions?.shootingJustDown) return true;
    return false;
  }

  /** True if mouse button was released this tick. */
  isMouseJustUp(button: number): boolean {
    return this._enabled && this.buttonsJustUp.has(button);
  }

  /** Scroll direction this tick: -1 = up, +1 = down, 0 = none. Consumed by `update()`. */
  getScrollDirection(): number {
    if (!this._enabled || this.scrollDelta === 0) return 0;
    return this.scrollDelta > 0 ? 1 : -1;
  }

  /** Canvas-relative pointer position (mouse or touch aim zone). */
  get mousePosition(): Vec2 {
    if (this.touchActions?.aimActive) {
      const rect = this.target.getBoundingClientRect();
      return {
        x: this.touchActions.aimX - rect.left,
        y: this.touchActions.aimY - rect.top,
      };
    }
    return this.mouse;
  }

  // ── Enable / Disable ──

  /** When disabled, all query methods return false. Mouse position still tracks. */
  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(value: boolean) {
    this._enabled = value;
  }

  // ── Lifecycle ──

  /** Remove all event listeners. Call on cleanup. */
  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handleBlur);
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.target.removeEventListener('wheel', this.handleWheel);
    this.target.removeEventListener('contextmenu', this.handleContextMenu);
  }

  // ── Private ──

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handleBlur);
    this.target.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    this.target.addEventListener('wheel', this.handleWheel, { passive: false });
    this.target.addEventListener('contextmenu', this.handleContextMenu);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    this.keysDown.add(key);
    this.keysJustDown.add(key);
  }

  private onKeyUp(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    this.keysDown.delete(key);
    this.keysJustUp.add(key);
  }

  private onPointerDown(e: PointerEvent): void {
    // Track the first pointer as primary (for aim)
    if (this.primaryPointerId === null) {
      this.primaryPointerId = e.pointerId;
    }
    this.buttonsDown.add(e.button);
    this.buttonsJustDown.add(e.button);
    this.updatePointerPosition(e);
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId === this.primaryPointerId) {
      this.primaryPointerId = null;
    }
    this.buttonsDown.delete(e.button);
    this.buttonsJustUp.add(e.button);
  }

  private onPointerMove(e: PointerEvent): void {
    // Only track primary pointer for position (avoids multi-touch jitter)
    if (this.primaryPointerId !== null && e.pointerId !== this.primaryPointerId) return;
    this.updatePointerPosition(e);
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.scrollDelta += e.deltaY;
  }

  private updatePointerPosition(e: PointerEvent): void {
    const rect = this.target.getBoundingClientRect();
    this.mouse = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  /** Reset all held keys and buttons. Prevents stuck inputs after tab switch. */
  private onBlur(): void {
    this.keysDown.clear();
    this.buttonsDown.clear();
    this.primaryPointerId = null;
  }
}

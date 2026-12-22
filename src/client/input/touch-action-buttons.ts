/**
 * Touch action buttons and aim zone for mobile gameplay.
 *
 * - Right 50% of screen = aim zone (finger position = aim direction, hold = shoot)
 * - Bottom-right: action buttons (Reload, Grenade, Interact)
 * - Right edge: weapon slot buttons (1-4)
 * - Semi-transparent HTML overlay, consistent with VirtualJoystick design
 * - Multi-touch: works simultaneously with joystick on left half
 */

/** Button size in CSS pixels. */
const BUTTON_SIZE = 48;
/** Gap between buttons. */
const BUTTON_GAP = 12;

export class TouchActionButtons {
  /** Aim finger position (client coordinates). */
  aimX = 0;
  /** Aim finger position (client coordinates). */
  aimY = 0;
  /** Whether the aim zone is actively being touched. */
  aimActive = false;
  /** Whether the player is shooting (finger held in aim zone). */
  shooting = false;
  /** Whether shooting just started this tick. */
  shootingJustDown = false;

  private heldKeys = new Set<string>();
  private justDownKeys = new Set<string>();

  private aimPointerId: number | null = null;

  private readonly aimZone: HTMLElement;
  private readonly buttonContainer: HTMLElement;
  private readonly weaponContainer: HTMLElement;

  private readonly handleAimDown: (e: PointerEvent) => void;
  private readonly handleAimMove: (e: PointerEvent) => void;
  private readonly handleAimUp: (e: PointerEvent) => void;

  constructor() {
    // Aim zone: right 50% of screen
    this.aimZone = document.createElement('div');
    this.aimZone.className = 'touch-aim-zone';
    this.aimZone.style.cssText =
      'position:fixed;top:0;right:0;width:50%;height:100%;z-index:30;pointer-events:auto;touch-action:none;display:none;';

    // Action button container (bottom-right)
    this.buttonContainer = document.createElement('div');
    this.buttonContainer.className = 'touch-action-buttons';
    this.buttonContainer.style.cssText =
      `position:fixed;bottom:20px;right:20px;z-index:31;display:none;pointer-events:auto;touch-action:none;` +
      `display:none;flex-direction:row;align-items:center;gap:${String(BUTTON_GAP)}px;`;

    // Weapon slot container (right edge, vertically centered)
    this.weaponContainer = document.createElement('div');
    this.weaponContainer.className = 'touch-weapon-slots';
    this.weaponContainer.style.cssText =
      `position:fixed;right:12px;top:50%;transform:translateY(-50%);z-index:31;display:none;` +
      `pointer-events:auto;touch-action:none;flex-direction:column;gap:${String(BUTTON_GAP)}px;`;

    // Create action buttons
    this.createButton('R', 'r', this.buttonContainer);
    this.createButton('G', 'g', this.buttonContainer);
    this.createButton('E', 'e', this.buttonContainer);

    // Create weapon slot buttons
    for (let i = 1; i <= 4; i++) {
      this.createButton(String(i), String(i), this.weaponContainer);
    }

    document.body.appendChild(this.aimZone);
    document.body.appendChild(this.buttonContainer);
    document.body.appendChild(this.weaponContainer);

    // Bind handlers
    this.handleAimDown = this.onAimDown.bind(this);
    this.handleAimMove = this.onAimMove.bind(this);
    this.handleAimUp = this.onAimUp.bind(this);

    this.aimZone.addEventListener('pointerdown', this.handleAimDown);
    window.addEventListener('pointermove', this.handleAimMove);
    window.addEventListener('pointerup', this.handleAimUp);
    window.addEventListener('pointercancel', this.handleAimUp);
  }

  /** Consume transient state. Call at start of each tick. */
  update(): void {
    this.justDownKeys.clear();
    this.shootingJustDown = false;
  }

  /** Keys currently held down (for isKeyDown). */
  getSimulatedKeys(): Set<string> {
    return this.heldKeys;
  }

  /** Keys just pressed this tick (for isKeyJustDown). */
  getJustPressedKeys(): Set<string> {
    return this.justDownKeys;
  }

  /** Show all touch controls. */
  show(): void {
    this.aimZone.style.display = '';
    this.buttonContainer.style.display = 'flex';
    this.weaponContainer.style.display = 'flex';
  }

  /** Hide all touch controls and reset state. */
  hide(): void {
    this.aimZone.style.display = 'none';
    this.buttonContainer.style.display = 'none';
    this.weaponContainer.style.display = 'none';
    this.releaseAim();
    this.heldKeys.clear();
  }

  /** Clean up DOM and listeners. */
  destroy(): void {
    this.aimZone.removeEventListener('pointerdown', this.handleAimDown);
    window.removeEventListener('pointermove', this.handleAimMove);
    window.removeEventListener('pointerup', this.handleAimUp);
    window.removeEventListener('pointercancel', this.handleAimUp);
    this.aimZone.remove();
    this.buttonContainer.remove();
    this.weaponContainer.remove();
  }

  private onAimDown(e: PointerEvent): void {
    if (this.aimPointerId !== null) return; // Only track one aim finger
    e.preventDefault();

    this.aimPointerId = e.pointerId;
    this.aimActive = true;
    this.shooting = true;
    this.shootingJustDown = true;
    this.aimX = e.clientX;
    this.aimY = e.clientY;
  }

  private onAimMove(e: PointerEvent): void {
    if (e.pointerId !== this.aimPointerId) return;
    this.aimX = e.clientX;
    this.aimY = e.clientY;
  }

  private onAimUp(e: PointerEvent): void {
    if (e.pointerId !== this.aimPointerId) return;
    this.releaseAim();
  }

  private releaseAim(): void {
    this.aimPointerId = null;
    this.aimActive = false;
    this.shooting = false;
  }

  private createButton(label: string, key: string, container: HTMLElement): void {
    const btn = document.createElement('div');
    btn.className = 'touch-btn';
    btn.textContent = label;
    btn.dataset.action = key;
    btn.style.cssText =
      `width:${String(BUTTON_SIZE)}px;height:${String(BUTTON_SIZE)}px;border-radius:50%;` +
      'background:rgba(255,255,255,0.12);border:2px solid rgba(255,255,255,0.3);' +
      'color:rgba(255,255,255,0.7);display:flex;align-items:center;justify-content:center;' +
      'font-size:16px;font-weight:bold;font-family:monospace;user-select:none;touch-action:none;';

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.heldKeys.add(key);
      this.justDownKeys.add(key);
      btn.style.background = 'rgba(255,255,255,0.3)';
    });

    const release = () => {
      this.heldKeys.delete(key);
      btn.style.background = 'rgba(255,255,255,0.12)';
    };
    btn.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      release();
    });
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);

    container.appendChild(btn);
  }
}

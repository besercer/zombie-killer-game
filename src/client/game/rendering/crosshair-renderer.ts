import { Graphics } from 'pixi.js';

const LINE_LENGTH = 10;
const LINE_GAP = 4;
const LINE_WIDTH = 2;
const DOT_RADIUS = 1.5;
const OUTLINE_WIDTH = 1;

/**
 * Custom crosshair cursor rendered as a PixiJS Graphics overlay.
 * Drawn in screen-space (not world-space) for zero-delay tracking.
 * White lines with black outline for visibility on any background.
 */
export class CrosshairRenderer {
  readonly graphics: Graphics;

  constructor() {
    this.graphics = new Graphics();
    this.graphics.zIndex = 1000;
    this.draw();
  }

  /** Update crosshair position to follow the mouse cursor. */
  update(screenX: number, screenY: number): void {
    this.graphics.x = screenX;
    this.graphics.y = screenY;
  }

  show(): void {
    this.graphics.visible = true;
  }

  hide(): void {
    this.graphics.visible = false;
  }

  private draw(): void {
    const g = this.graphics;
    g.clear();

    // Black outline (drawn first, slightly larger)
    g.setStrokeStyle({ width: LINE_WIDTH + OUTLINE_WIDTH * 2, color: 0x000000, alpha: 0.8 });

    // Top line
    g.moveTo(0, -(LINE_GAP + LINE_LENGTH));
    g.lineTo(0, -LINE_GAP);
    g.stroke();
    // Bottom line
    g.moveTo(0, LINE_GAP);
    g.lineTo(0, LINE_GAP + LINE_LENGTH);
    g.stroke();
    // Left line
    g.moveTo(-(LINE_GAP + LINE_LENGTH), 0);
    g.lineTo(-LINE_GAP, 0);
    g.stroke();
    // Right line
    g.moveTo(LINE_GAP, 0);
    g.lineTo(LINE_GAP + LINE_LENGTH, 0);
    g.stroke();

    // White crosshair lines (drawn on top)
    g.setStrokeStyle({ width: LINE_WIDTH, color: 0xffffff, alpha: 1.0 });

    // Top line
    g.moveTo(0, -(LINE_GAP + LINE_LENGTH));
    g.lineTo(0, -LINE_GAP);
    g.stroke();
    // Bottom line
    g.moveTo(0, LINE_GAP);
    g.lineTo(0, LINE_GAP + LINE_LENGTH);
    g.stroke();
    // Left line
    g.moveTo(-(LINE_GAP + LINE_LENGTH), 0);
    g.lineTo(-LINE_GAP, 0);
    g.stroke();
    // Right line
    g.moveTo(LINE_GAP, 0);
    g.lineTo(LINE_GAP + LINE_LENGTH, 0);
    g.stroke();

    // Center dot
    g.circle(0, 0, DOT_RADIUS);
    g.fill({ color: 0xffffff, alpha: 1.0 });
  }
}

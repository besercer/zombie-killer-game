import { TILE_SIZE } from '@shared/constants';
import { DoorStore } from '@shared/game/components/door';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { Container } from 'pixi.js';
import { Graphics, Text } from 'pixi.js';

import { t } from '../../i18n/translator';

import type { MapBoundRenderer, MapRebuildContext } from './map-bound-renderer';
import {
  DOOR_COLOR_CLOSED,
  DOOR_COLOR_OPEN,
  DOOR_FRAME_COLOR,
  DOOR_HANDLE_COLOR,
  DOOR_HINGE_COLOR,
  DOOR_HP_BAR_HEIGHT,
  DOOR_HP_BAR_OFFSET_Y,
  DOOR_HP_BAR_WIDTH,
  DOOR_LED_CLOSED,
  DOOR_LED_OPEN,
  DOOR_OPEN_FRAME_COLOR,
  DOOR_PANEL_COLOR,
  PROMPT_DISTANCE,
} from './renderer-constants';

interface DoorGfx {
  sprite: Graphics;
  /** Animated status glow behind the door (closed: red, open: green). */
  glow: Graphics;
  isOpen: boolean;
  maxHp: number;
  tileX: number;
  tileY: number;
  /** Remaining flash time in ms after toggle interaction. */
  flashTimer: number;
}

const PROMPT_RANGE_SQ = PROMPT_DISTANCE * PROMPT_DISTANCE;

/** Glow pulse frequency (radians per ms). ~0.5 Hz for slow threat indicator. */
const GLOW_PULSE_FREQ = 0.5 * Math.PI * 2 / 1000;
const GLOW_ALPHA_MIN = 0.12;
const GLOW_ALPHA_MAX = 0.45;
const GLOW_COLOR_CLOSED = 0xff4400;  // amber-red: locked — visible on dark maps
const GLOW_COLOR_OPEN   = 0x22dd55; // green: passage clear

/**
 * Renders door entities as tactical security blast doors.
 *
 * - Event-driven: redraws on `door:stateChanged`
 * - Closed: dark steel panel with rivets, security panel, red LED indicator
 * - Open: amber doorframe outline with green clearance indicator
 * - Shows HP bar when door is damaged (HP < maxHp)
 * - `update(dt, playerX, playerY)`: animates glow + updates [E] prompt
 */
export class DoorRenderer implements MapBoundRenderer {
  readonly mapBound = true as const;
  private readonly doors = new Map<number, DoorGfx>();
  private readonly promptGfx: Graphics;
  private readonly promptLabel: Text;
  private promptVisible = false;
  private readonly unsubscribe: () => void;
  private pulseTimer = 0;

  constructor(
    private readonly container: Container,
    world: World,
    eventBus: EventBus,
  ) {
    this.build(world);

    // Interaction prompt "[E] Open/Close" — rendered on top of doors
    this.promptGfx = new Graphics();
    this.promptGfx.visible = false;
    container.addChild(this.promptGfx);

    this.promptLabel = new Text({
      text: '[E]',
      style: {
        fontSize: 9,
        fontWeight: 'bold',
        fontFamily: 'monospace',
        fill: 0x88ffcc,
        stroke: { color: 0x000000, width: 2 },
        align: 'center',
      },
    });
    this.promptLabel.anchor.set(0.5, 0.5);
    this.promptLabel.visible = false;
    container.addChild(this.promptLabel);

    // The prompt is created after the first build, so it already sits on top.
    // Later rebuilds have to re-raise it — see `rebuild`.

    const unsub1 = eventBus.on('door:stateChanged', ({ entityId, isOpen }) => {
      const entry = this.doors.get(entityId);
      if (!entry) return;
      entry.isOpen = isOpen;
      const door = DoorStore.get(entityId);
      const hp = door?.currentHp ?? 0;
      this.drawDoor(entry.sprite, isOpen, hp, entry.maxHp);
      // Bright flash on toggle for clear visual feedback (#538)
      entry.flashTimer = 300;
    });

    const unsub2 = eventBus.on('door:damaged', ({ entityId, currentHp, maxHp }) => {
      const entry = this.doors.get(entityId);
      if (!entry) return;
      this.drawDoor(entry.sprite, false, currentHp, maxHp);
    });

    this.unsubscribe = () => { unsub1(); unsub2(); };
  }

  /**
   * Re-scan the world for door entities.
   *
   * The sprite map is keyed by entity id, and ids are generational: after a map
   * rebuild every key points at a dead id, so the previous layout's doors kept
   * hanging in the void while the new ones were never drawn (#627).
   */
  rebuild(ctx: MapRebuildContext): void {
    this.build(ctx.world);
    // Freshly added door sprites sit above whatever was already in the
    // container, so without this the prompt ends up buried under them. The
    // constructor's first build does not need it — the prompt is created after.
    this.container.removeChild(this.promptGfx);
    this.container.addChild(this.promptGfx);
    this.container.removeChild(this.promptLabel);
    this.container.addChild(this.promptLabel);
  }

  private build(world: World): void {
    for (const [, door] of this.doors) {
      this.container.removeChild(door.glow);
      this.container.removeChild(door.sprite);
      door.glow.destroy();
      door.sprite.destroy();
    }
    this.doors.clear();

    for (const [entity, door] of world.query(DoorStore)) {
      // Glow layer (behind door sprite)
      const glow = new Graphics();
      glow.x = door.tileX * TILE_SIZE;
      glow.y = door.tileY * TILE_SIZE;
      this.drawGlow(glow, GLOW_ALPHA_MIN, door.isOpen);
      this.container.addChild(glow);

      const sprite = new Graphics();
      sprite.x = door.tileX * TILE_SIZE;
      sprite.y = door.tileY * TILE_SIZE;
      this.drawDoor(sprite, door.isOpen, door.currentHp, door.maxHp);
      this.container.addChild(sprite);

      this.doors.set(entity, {
        sprite, glow,
        isOpen: door.isOpen,
        maxHp: door.maxHp,
        tileX: door.tileX,
        tileY: door.tileY,
        flashTimer: 0,
      });
    }

  }

  /**
   * Call every render frame to animate glow pulse and update proximity prompt.
   *
   * @param dt - Delta time in ms
   * @param playerX - Player world X (optional — if omitted, prompt stays hidden)
   * @param playerY - Player world Y (optional)
   */
  update(dt: number, playerX?: number, playerY?: number): void {
    this.pulseTimer += dt;
    const baseAlpha = GLOW_ALPHA_MIN + (GLOW_ALPHA_MAX - GLOW_ALPHA_MIN)
      * (0.5 + 0.5 * Math.sin(this.pulseTimer * GLOW_PULSE_FREQ));

    for (const [, door] of this.doors) {
      // Bright flash fades over 300ms after toggle interaction (#538)
      let alpha = baseAlpha;
      if (door.flashTimer > 0) {
        door.flashTimer = Math.max(0, door.flashTimer - dt);
        const flashAlpha = 0.6 * (door.flashTimer / 300);
        alpha = Math.max(alpha, flashAlpha);
      }
      this.drawGlow(door.glow, alpha, door.isOpen);
    }

    if (playerX !== undefined && playerY !== undefined) {
      this.updatePrompt(playerX, playerY);
    }
  }

  private drawGlow(g: Graphics, alpha: number, isOpen: boolean): void {
    g.clear();
    const s = TILE_SIZE;
    const color = isOpen ? GLOW_COLOR_OPEN : GLOW_COLOR_CLOSED;
    // Outer glow — wide halo for visibility at distance
    const outerPad = 8;
    g.roundRect(-outerPad, -outerPad, s + outerPad * 2, s + outerPad * 2, 4);
    g.fill({ color, alpha: alpha * 0.4 });
    // Mid glow
    const midPad = 4;
    g.roundRect(-midPad, -midPad, s + midPad * 2, s + midPad * 2, 3);
    g.fill({ color, alpha: alpha * 0.7 });
    // Inner glow — bright border
    g.roundRect(-1, -1, s + 2, s + 2, 2);
    g.fill({ color, alpha });
  }

  private drawDoor(g: Graphics, isOpen: boolean, hp: number, maxHp: number): void {
    g.clear();
    const s = TILE_SIZE;

    if (isOpen) {
      this.drawOpen(g, s);
    } else {
      const hpFraction = maxHp > 0 ? hp / maxHp : 1;
      this.drawClosed(g, s, hpFraction);
      if (hp < maxHp && maxHp > 0) {
        this.drawHpBar(g, s, hp, maxHp);
      }
    }
  }

  /**
   * Tactical security blast door:
   * - Dark steel outer frame
   * - Recessed steel panel with horizontal seam lines
   * - Corner rivets
   * - Security panel (top-right) with LED indicator
   * - Handle recess (left side)
   * - Damage: bent metal, exposed internals, sparks
   */
  private drawClosed(g: Graphics, s: number, hpFraction = 1): void {
    // ── Outer frame ──
    const frameColor = hpFraction > 0.33 ? DOOR_FRAME_COLOR : 0x443a3a;
    g.rect(0, 0, s, s);
    g.fill(frameColor);

    // ── Main steel panel ──
    const panelColor = hpFraction > 0.65
      ? DOOR_COLOR_CLOSED
      : hpFraction > 0.33 ? 0x2e3636 : 0x1e2626;
    const panelBorder = hpFraction > 0.33 ? 0x1a2020 : 0x301010;
    g.rect(3, 3, s - 6, s - 6);
    g.fill(panelColor);
    g.rect(3, 3, s - 6, s - 6);
    g.stroke({ color: panelBorder, width: 1.5 });

    // ── Highlight edge (top-left bevel) ──
    g.moveTo(3, s - 3);
    g.lineTo(3, 3);
    g.lineTo(s - 3, 3);
    g.stroke({ color: 0x5a6a6a, width: 0.8, alpha: 0.6 });

    // ── Horizontal seam lines (metal panel detail) ──
    const seamColor = hpFraction > 0.65 ? 0x283030 : 0x1e2828;
    const seamY1 = Math.floor(s * 0.33);
    const seamY2 = Math.floor(s * 0.67);
    g.moveTo(4, seamY1);
    g.lineTo(s - 4, seamY1);
    g.stroke({ color: seamColor, width: 1.0, alpha: 0.7 });
    g.moveTo(4, seamY2);
    g.lineTo(s - 4, seamY2);
    g.stroke({ color: seamColor, width: 1.0, alpha: 0.7 });

    // ── Corner rivets (4 circles) ──
    const rivetColor = DOOR_HINGE_COLOR;
    const rivetOff = 5;
    for (const [rx, ry] of [[rivetOff, rivetOff], [s - rivetOff, rivetOff], [rivetOff, s - rivetOff], [s - rivetOff, s - rivetOff]] as [number, number][]) {
      g.circle(rx, ry, 2);
      g.fill(rivetColor);
      g.circle(rx, ry, 1);
      g.fill(0x606a6a);
    }

    // ── Security panel (top-right quadrant) ──
    const panelX = s - 13;
    const panelY = 8;
    g.rect(panelX, panelY, 9, 10);
    g.fill(DOOR_PANEL_COLOR);
    g.rect(panelX, panelY, 9, 10);
    g.stroke({ color: 0x1a2020, width: 0.8 });

    // LED indicator — red when locked (larger for visibility)
    const ledColor = hpFraction > 0 ? DOOR_LED_CLOSED : 0x440000;
    g.circle(panelX + 4.5, panelY + 5, 3);
    g.fill({ color: ledColor, alpha: 0.95 });
    // LED bright core
    g.circle(panelX + 4.5, panelY + 5, 1.5);
    g.fill({ color: 0xff8866, alpha: 0.7 });

    // ── Handle recess (left-center) ──
    const handleY = Math.floor(s / 2) - 5;
    g.rect(4, handleY, 4, 10);
    g.fill(DOOR_HANDLE_COLOR);
    g.rect(4, handleY, 4, 10);
    g.stroke({ color: 0x304040, width: 0.8 });

    // ── Shadow at bottom (depth) ──
    g.rect(1, s - 3, s - 2, 3);
    g.fill({ color: 0x000000, alpha: 0.4 });

    // ── Damage effects ──
    if (hpFraction <= 0.65) {
      const crackColor = hpFraction > 0.33 ? 0x1a1010 : 0x301010;
      const crackAlpha = hpFraction > 0.33 ? 0.7 : 0.9;
      // Bent-metal crack 1
      g.moveTo(5, 7);
      g.lineTo(s * 0.55, s * 0.6);
      g.stroke({ color: crackColor, width: 1.5, alpha: crackAlpha });
      // Bent-metal crack 2
      g.moveTo(s * 0.35, 4);
      g.lineTo(s * 0.75, s * 0.45);
      g.stroke({ color: crackColor, width: 1.0, alpha: crackAlpha * 0.8 });
    }

    if (hpFraction <= 0.33) {
      // Heavy damage: exposed internals (horizontal bent line)
      g.moveTo(s - 5, 8);
      g.lineTo(s * 0.25, s - 5);
      g.stroke({ color: 0x3a0808, width: 2.0, alpha: 0.95 });
      g.moveTo(s * 0.5, 3);
      g.lineTo(s * 0.35, s * 0.85);
      g.stroke({ color: 0x2a0606, width: 1.2, alpha: 0.75 });

      // Exposed wiring: orange trace
      g.moveTo(7, s * 0.45);
      g.lineTo(s * 0.4, s * 0.55);
      g.stroke({ color: 0xff6600, width: 1.0, alpha: 0.5 });
    }
  }

  private drawOpen(g: Graphics, s: number): void {
    const fc = DOOR_OPEN_FRAME_COLOR;
    const cs = 4;

    // Doorway frame strips
    g.rect(0, 0, cs, s);         g.fill(fc);
    g.rect(s - cs, 0, cs, s);    g.fill(fc);
    g.rect(cs, 0, s - cs * 2, cs);       g.fill(fc);
    g.rect(cs, s - cs, s - cs * 2, cs);  g.fill(fc);

    // Interior shadow (depth)
    g.rect(cs, cs, s - cs * 2, s - cs * 2);
    g.fill({ color: DOOR_COLOR_OPEN, alpha: 0.4 });

    // Green clearance light strips at left edge
    g.rect(0, cs, cs, s - cs * 2);
    g.fill({ color: DOOR_LED_OPEN, alpha: 0.25 });

    // Frame edge highlight
    g.rect(0, 0, 2, s);
    g.stroke({ color: 0x44aa66, width: 1.0, alpha: 0.5 });
  }

  private drawHpBar(g: Graphics, s: number, hp: number, maxHp: number): void {
    const fraction = Math.max(0, hp / maxHp);
    const barX = (s - DOOR_HP_BAR_WIDTH) / 2;
    const barY = s + DOOR_HP_BAR_OFFSET_Y;
    g.rect(barX, barY, DOOR_HP_BAR_WIDTH, DOOR_HP_BAR_HEIGHT);
    g.fill({ color: 0x000000, alpha: 0.5 });
    const barColor = fraction > 0.5 ? 0x5aaa44 : fraction > 0.25 ? 0xd4a020 : 0xcc3333;
    g.rect(barX, barY, DOOR_HP_BAR_WIDTH * fraction, DOOR_HP_BAR_HEIGHT);
    g.fill(barColor);
  }

  /**
   * Update the [E] interaction prompt based on player proximity.
   * Called from `update()` each frame.
   */
  private updatePrompt(playerX: number, playerY: number): void {
    let nearestDistSq = PROMPT_RANGE_SQ;
    let nearestDoor: DoorGfx | null = null;

    for (const [, door] of this.doors) {
      const wx = door.tileX * TILE_SIZE + TILE_SIZE / 2;
      const wy = door.tileY * TILE_SIZE + TILE_SIZE / 2;
      const dx = wx - playerX;
      const dy = wy - playerY;
      const distSq = dx * dx + dy * dy;
      if (distSq < nearestDistSq) {
        nearestDistSq = distSq;
        nearestDoor = door;
      }
    }

    if (nearestDoor) {
      if (!this.promptVisible) {
        this.promptVisible = true;
        this.promptGfx.visible = true;
        this.promptLabel.visible = true;
      }
      const px = nearestDoor.tileX * TILE_SIZE + TILE_SIZE / 2;
      const py = nearestDoor.tileY * TILE_SIZE - 14;
      this.promptGfx.x = px;
      this.promptGfx.y = py;
      this.promptLabel.x = px;
      this.promptLabel.y = py;
      this.drawPrompt(nearestDoor.isOpen);
    } else if (this.promptVisible) {
      this.promptVisible = false;
      this.promptGfx.visible = false;
      this.promptLabel.visible = false;
    }
  }

  private drawPrompt(isOpen: boolean): void {
    const g = this.promptGfx;
    g.clear();
    // Was hardcoded English until #596 added a second interaction prompt —
    // one translated prompt next to one untranslated one is worse than either.
    const label = isOpen ? t('hud.promptDoorClose') : t('hud.promptDoorOpen');
    this.promptLabel.text = label;

    // Terminal-style pill
    const w = 64;
    const h = 16;
    g.roundRect(-w / 2, -h / 2, w, h, 3);
    g.fill({ color: 0x050e08, alpha: 0.92 });
    // Border: green (open) or amber (closed)
    const borderColor = isOpen ? 0x22cc44 : 0xcc8822;
    g.roundRect(-w / 2, -h / 2, w, h, 3);
    g.stroke({ color: borderColor, width: 1.0, alpha: 0.9 });
  }

  destroy(): void {
    this.unsubscribe();
    this.promptGfx.destroy();
    this.promptLabel.destroy();
    for (const [, { sprite, glow }] of this.doors) {
      this.container.removeChild(glow);
      this.container.removeChild(sprite);
      glow.destroy();
      sprite.destroy();
    }
    this.doors.clear();
  }
}

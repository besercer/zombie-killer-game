import { getWeaponCategory, type WeaponCategory } from '@shared/config';
import { CharacterClassStore } from '@shared/game/components/character-class';
import { HealthStore } from '@shared/game/components/health';
import { PLAYER_COLORS } from '@shared/game/components/player-colors';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import type { World } from '@shared/game/ecs/World';
import type { Container } from 'pixi.js';
import { Graphics, Text } from 'pixi.js';

import {
  DOWNED_ALPHA,
  NICKNAME_OFFSET_Y,
  PLAYER_BODY_H,
  PLAYER_BODY_W,
  PLAYER_HEAD_R,
  PLAYER_OUTLINE,
  PLAYER_SHADOW_RX,
  PLAYER_SHADOW_RY,
  REVIVE_BAR_HEIGHT,
  REVIVE_BAR_OFFSET_Y,
  REVIVE_BAR_WIDTH,
  WEAPON_VISUALS,
  WEAPON_VISUAL_DEFAULT,
  lightenColor,
} from './renderer-constants';

/**
 * Distance from the player center to the weapon muzzle along the aim
 * direction, in px. Muzzle flash and tracer VFX spawn here instead of the
 * body center, so shots visibly leave the barrel.
 */
export function getMuzzleOffset(weaponType: string): number {
  const vis = WEAPON_VISUALS[weaponType] ?? WEAPON_VISUAL_DEFAULT;
  return PLAYER_BODY_H / 2 - 2 + vis.len;
}

/** Duration of the downed tilt animation in ms. */
const DOWNED_TILT_MS = 200;
/** Downed rotation offset in radians (~90 degrees). */
const DOWNED_TILT_ANGLE = Math.PI / 2;

/** Leg animation constants. */
const LEG_LENGTH = 8;
const LEG_WIDTH = 4;
const LEG_STRIDE = 3;   // max oscillation offset
const ARM_WIDTH = 3;
const ARM_LENGTH = 10;
/** Tactical gear colors (muted military tones). */
const GEAR_DARK = 0x1a1a1a;     // straps, buckles
const GEAR_OLIVE = 0x3a3e2a;    // pouches, knee pads
const BOOT_COLOR = 0x1e1e1e;    // combat boots
const BELT_COLOR = 0x2a2a22;    // tactical belt

/**
 * Player sprite bundle — "Stare Figure" design.
 *
 * Split into three Graphics layers for independent rotation:
 * - `legs`: lower body (cargo pants, boots, belt) — rotates with movement direction
 * - `torso`: upper body (vest, arms, class badge) — rotates with movement direction
 * - `head`: helmet + weapon — rotates with aim direction (mouse cursor)
 *
 * This creates a rigid figure where the body always faces the walk direction
 * while only the head and weapon track the cursor. (#530)
 */
interface PlayerSprites {
  shadow: Graphics;
  /** Lower-body layer — rotates with movement direction. */
  legs: Graphics;
  /** Torso layer (vest, arms, badge) — rotates with movement direction. */
  torso: Graphics;
  /** Head + weapon layer — rotates with aim direction (mouse). */
  head: Graphics;
  nicknameLabel: Text;
  reviveBar: Graphics;
  lastWeaponType: string;
  /** Previous position for movement detection. */
  lastX: number;
  lastY: number;
  /** Is the entity currently moving (used for walk animation). */
  isMoving: boolean;
  /** Whether the entity was downed last frame (for transition detection). */
  wasDowned: boolean;
  /** Timestamp when downed transition started (for tilt animation). */
  downedStartTime: number;
  /** Cached movement angle in radians (atan2 of velocity). Defaults to initial aim angle. */
  lastMoveAngle: number;
}

/**
 * Renders player entities as soldiers with split body/leg rotation.
 *
 * - Legs (lower body) rotate with movement direction for natural walk feel.
 * - Torso + weapon rotate with aim direction (mouse cursor).
 * - Walking animation: legs oscillate when the player is moving.
 *
 * @see #403
 */
export class PlayerRenderer {
  private readonly sprites = new Map<number, PlayerSprites>();

  constructor(
    private readonly container: Container,
    private readonly world: World,
  ) {}

  /**
   * Set a visual-only offset for a player entity (e.g., recoil nudge).
   * Applied to legs, torso, and head layers.
   */
  setVisualOffset(entity: number, dx: number, dy: number): void {
    const sprites = this.sprites.get(entity);
    if (sprites) {
      sprites.legs.x += dx;
      sprites.legs.y += dy;
      sprites.torso.x += dx;
      sprites.torso.y += dy;
      sprites.head.x += dx;
      sprites.head.y += dy;
    }
  }

  update(): void {
    const active = new Set<number>();
    for (const [entity, transform] of this.world.query(TransformStore, PlayerTagStore)) {
      active.add(entity);

      const sprites = this.getOrCreate(entity);
      const info = PlayerInfoStore.get(entity);
      const health = HealthStore.get(entity);
      const weapon = WeaponStore.get(entity);
      const colorIndex = info?.colorIndex ?? 0;
      const baseColor = PLAYER_COLORS[colorIndex] ?? PLAYER_COLORS[0] ?? 0x44cc44;
      const isDowned = info?.isDowned ?? false;
      const currentWeaponType = weapon?.weaponType ?? 'pistol';

      // ── Movement detection ──
      const dx = transform.x - sprites.lastX;
      const dy = transform.y - sprites.lastY;
      const movedSq = dx * dx + dy * dy;
      sprites.isMoving = movedSq > 0.5;
      // Update movement angle only when actually moving (preserves last direction when stopped)
      if (sprites.isMoving) {
        sprites.lastMoveAngle = Math.atan2(dy, dx);
      }
      sprites.lastX = transform.x;
      sprites.lastY = transform.y;

      // ── Redraw all three layers ──
      const classComp = CharacterClassStore.get(entity);
      this.drawLegs(sprites.legs, baseColor, sprites.isMoving);
      this.drawTorso(sprites.torso, baseColor, classComp?.classId);
      this.drawHead(sprites.head, baseColor, currentWeaponType);
      sprites.lastWeaponType = currentWeaponType;

      // ── Shadow (no rotation, fixed under body) ──
      sprites.shadow.x = transform.x;
      sprites.shadow.y = transform.y;
      sprites.shadow.alpha = isDowned ? 0.15 : 0.3;

      // ── Position all layers at entity location ──
      sprites.legs.x = transform.x;
      sprites.legs.y = transform.y;
      sprites.torso.x = transform.x;
      sprites.torso.y = transform.y;
      sprites.head.x = transform.x;
      sprites.head.y = transform.y;

      // ── Downed tilt animation ──
      if (isDowned && !sprites.wasDowned) {
        sprites.downedStartTime = performance.now();
      }
      sprites.wasDowned = isDowned;

      if (isDowned) {
        const elapsed = performance.now() - sprites.downedStartTime;
        const tiltProgress = Math.min(1, elapsed / DOWNED_TILT_MS);
        const downedAngle = transform.rotation + DOWNED_TILT_ANGLE * tiltProgress;
        sprites.legs.rotation = downedAngle;
        sprites.torso.rotation = downedAngle;
        sprites.head.rotation = downedAngle;
      } else {
        // KEY FEATURE (#530): legs + torso follow movement, head follows aim (mouse)
        sprites.legs.rotation = sprites.lastMoveAngle;
        sprites.torso.rotation = sprites.lastMoveAngle;
        sprites.head.rotation = transform.rotation;
      }

      // ── Tint & alpha: applies to all layers ──
      const tintColor = isDowned ? 0x888888 : (health && health.damageFlashTimer > 0 ? 0xff4444 : 0xffffff);
      const alpha = isDowned ? DOWNED_ALPHA : 1;
      sprites.legs.tint = tintColor;
      sprites.legs.alpha = alpha;
      sprites.torso.tint = tintColor;
      sprites.torso.alpha = alpha;
      sprites.head.tint = tintColor;
      sprites.head.alpha = alpha;

      // ── Nickname label ──
      sprites.nicknameLabel.x = transform.x;
      sprites.nicknameLabel.y = transform.y + NICKNAME_OFFSET_Y;
      sprites.nicknameLabel.alpha = isDowned ? 0.5 : 1;

      // ── Revive bar: visible when downed ──
      sprites.reviveBar.clear();
      if (isDowned && info) {
        const barX = transform.x - REVIVE_BAR_WIDTH / 2;
        const barY = transform.y + REVIVE_BAR_OFFSET_Y;

        sprites.reviveBar.rect(barX, barY, REVIVE_BAR_WIDTH, REVIVE_BAR_HEIGHT);
        sprites.reviveBar.fill(0x333333);

        if (info.reviveProgress > 0) {
          sprites.reviveBar.rect(barX, barY, REVIVE_BAR_WIDTH * info.reviveProgress, REVIVE_BAR_HEIGHT);
          sprites.reviveBar.fill(0x44ff44);
        }

        const downFraction = info.downTimer > 0 ? info.downTimer / 15_000 : 0;
        const timerBarY = barY + REVIVE_BAR_HEIGHT + 2;
        sprites.reviveBar.rect(barX, timerBarY, REVIVE_BAR_WIDTH * downFraction, REVIVE_BAR_HEIGHT);
        sprites.reviveBar.fill(0xff4444);
      }
    }

    // Remove sprites for disconnected players
    for (const [entity, sprites] of this.sprites) {
      if (!active.has(entity)) {
        this.container.removeChild(sprites.shadow);
        this.container.removeChild(sprites.legs);
        this.container.removeChild(sprites.torso);
        this.container.removeChild(sprites.head);
        this.container.removeChild(sprites.nicknameLabel);
        this.container.removeChild(sprites.reviveBar);
        sprites.shadow.destroy();
        sprites.legs.destroy();
        sprites.torso.destroy();
        sprites.head.destroy();
        sprites.nicknameLabel.destroy();
        sprites.reviveBar.destroy();
        this.sprites.delete(entity);
      }
    }
  }

  destroy(): void {
    for (const [, sprites] of this.sprites) {
      this.container.removeChild(sprites.shadow);
      this.container.removeChild(sprites.legs);
      this.container.removeChild(sprites.torso);
      this.container.removeChild(sprites.head);
      this.container.removeChild(sprites.nicknameLabel);
      this.container.removeChild(sprites.reviveBar);
      sprites.shadow.destroy();
      sprites.legs.destroy();
      sprites.torso.destroy();
      sprites.head.destroy();
      sprites.nicknameLabel.destroy();
      sprites.reviveBar.destroy();
    }
    this.sprites.clear();
  }

  private getOrCreate(entity: number): PlayerSprites {
    const existing = this.sprites.get(entity);
    if (existing) return existing;

    const info = PlayerInfoStore.get(entity);
    const colorIndex = info?.colorIndex ?? 0;
    const color = PLAYER_COLORS[colorIndex] ?? PLAYER_COLORS[0] ?? 0x44cc44;
    const nickname = info?.nickname ?? '';
    const weapon = WeaponStore.get(entity);
    const weaponType = weapon?.weaponType ?? 'pistol';
    const transform = TransformStore.get(entity);
    const initialAngle = transform?.rotation ?? 0;

    // Shadow ellipse (non-rotating)
    const shadow = new Graphics();
    shadow.ellipse(0, 4, PLAYER_SHADOW_RX, PLAYER_SHADOW_RY);
    shadow.fill({ color: 0x000000, alpha: 0.3 });

    // Lower body graphic (movement rotation)
    const legs = new Graphics();
    this.drawLegs(legs, color, false);

    const classComp = CharacterClassStore.get(entity);

    // Torso graphic (movement rotation — vest, arms, badge)
    const torso = new Graphics();
    this.drawTorso(torso, color, classComp?.classId);

    // Head + weapon graphic (aim rotation — helmet, weapon)
    const head = new Graphics();
    this.drawHead(head, color, weaponType);

    const nicknameLabel = new Text({
      text: nickname,
      style: {
        fontSize: 11,
        fontWeight: 'bold',
        fill: color,
        stroke: { color: 0x000000, width: 2 },
        align: 'center',
      },
    });
    nicknameLabel.anchor.set(0.5, 1);

    const reviveBar = new Graphics();

    // Render order: shadow → legs → torso → head (head on top for weapon visibility)
    this.container.addChild(shadow);
    this.container.addChild(legs);
    this.container.addChild(torso);
    this.container.addChild(head);
    this.container.addChild(nicknameLabel);
    this.container.addChild(reviveBar);

    const sprites: PlayerSprites = {
      shadow, legs, torso, head, nicknameLabel, reviveBar,
      lastWeaponType: weaponType,
      lastX: transform?.x ?? 0,
      lastY: transform?.y ?? 0,
      isMoving: false,
      wasDowned: false,
      downedStartTime: 0,
      lastMoveAngle: initialAngle,
    };
    this.sprites.set(entity, sprites);
    return sprites;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Lower body: legs, boots, cargo pants, belt
  // Rotates with MOVEMENT direction.
  // ─────────────────────────────────────────────────────────────────────────

  private drawLegs(g: Graphics, color: number, isMoving: boolean): void {
    g.clear();
    const bw = PLAYER_BODY_W;
    const bh = PLAYER_BODY_H;
    const darkColor = lightenColor(color, -0.18);
    const darkerColor = lightenColor(color, -0.28);

    // Walking oscillation
    const walkPhase = isMoving ? performance.now() * 0.012 : 0;
    const legOffset = isMoving ? Math.sin(walkPhase) * LEG_STRIDE : 0;

    // ── Legs ──
    // Left leg
    g.rect(-bh / 2 - LEG_LENGTH + 2, -bw / 2 + 1 - legOffset, LEG_LENGTH, LEG_WIDTH);
    g.fill(darkerColor);
    // Right leg (opposite phase)
    g.rect(-bh / 2 - LEG_LENGTH + 2, bw / 2 - LEG_WIDTH - 1 + legOffset, LEG_LENGTH, LEG_WIDTH);
    g.fill(darkerColor);

    // ── Combat boots ──
    g.roundRect(-bh / 2 - LEG_LENGTH + 1, -bw / 2 + 0.5 - legOffset, 4, LEG_WIDTH + 1, 1);
    g.roundRect(-bh / 2 - LEG_LENGTH + 1, bw / 2 - LEG_WIDTH - 1.5 + legOffset, 4, LEG_WIDTH + 1, 1);
    g.fill(BOOT_COLOR);
    // Boot sole
    g.rect(-bh / 2 - LEG_LENGTH + 1, -bw / 2 + 0.5 - legOffset, 1.5, LEG_WIDTH + 1);
    g.rect(-bh / 2 - LEG_LENGTH + 1, bw / 2 - LEG_WIDTH - 1.5 + legOffset, 1.5, LEG_WIDTH + 1);
    g.fill(0x0a0a0a);

    // ── Lower body (cargo pants) ──
    g.roundRect(-bh / 2, -bw / 2, bh * 0.48, bw, 3);
    g.fill(darkerColor);
    // Cargo pockets
    g.rect(-bh / 2 + 3, -bw / 2 + 1, 4, 3);
    g.rect(-bh / 2 + 3, bw / 2 - 4, 4, 3);
    g.fill({ color: darkColor, alpha: 0.5 });

    // Knee pads
    g.roundRect(-bh / 2, -bw / 2, 3, bw * 0.3, 1);
    g.roundRect(-bh / 2, bw / 2 - bw * 0.3, 3, bw * 0.3, 1);
    g.fill(GEAR_OLIVE);

    // ── Tactical belt ──
    g.rect(-bh / 2 + bh * 0.38, -bw / 2 - 0.5, 3, bw + 1);
    g.fill(BELT_COLOR);
    // Belt buckle
    g.rect(-bh / 2 + bh * 0.38, -1, 3, 2);
    g.fill(0x888866);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Torso: vest, arms, class badge
  // Rotates with MOVEMENT direction (same as legs).
  // ─────────────────────────────────────────────────────────────────────────

  private drawTorso(g: Graphics, color: number, classId?: string): void {
    g.clear();
    const bw = PLAYER_BODY_W;
    const bh = PLAYER_BODY_H;
    const darkColor = lightenColor(color, -0.18);
    const darkerColor = lightenColor(color, -0.28);

    // ── Upper body (plate carrier vest) ──
    g.roundRect(-bh / 2 + bh * 0.4, -bw / 2 + 0.5, bh * 0.6, bw - 1, 2);
    g.fill(color);
    // MOLLE webbing lines
    for (let row = 0; row < 3; row++) {
      const ry = -bw / 2 + 3 + row * 4;
      g.moveTo(-bh / 2 + bh * 0.45, ry).lineTo(bh / 2 - 4, ry);
    }
    g.stroke({ color: darkColor, width: 0.8, alpha: 0.35 });
    // Center plate
    g.rect(-bh / 2 + bh * 0.5, -bw / 4, bh * 0.3, bw / 2);
    g.fill({ color: lightenColor(color, 0.06), alpha: 0.5 });

    // Magazine pouches (side of vest)
    g.rect(bh * 0.05, -bw / 2 - 1, 4, 3);
    g.rect(bh * 0.05, bw / 2 - 2, 4, 3);
    g.fill(GEAR_OLIVE);

    // ── Arms with tactical gloves ──
    const armStartX = 3;
    g.rect(armStartX, -bw / 2 - ARM_WIDTH, ARM_LENGTH, ARM_WIDTH);
    g.fill(color);
    g.rect(armStartX, bw / 2, ARM_LENGTH, ARM_WIDTH);
    g.fill(color);
    // Tactical gloves (dark tips)
    g.rect(armStartX + ARM_LENGTH - 3, -bw / 2 - ARM_WIDTH, 3, ARM_WIDTH);
    g.rect(armStartX + ARM_LENGTH - 3, bw / 2, 3, ARM_WIDTH);
    g.fill(GEAR_DARK);

    // ── Class badge on center plate ──
    const classBadgeColors: Record<string, number> = {
      soldier: 0x44cc44,
      medic: 0xff4444,
      scout: 0x44aaff,
      engineer: 0xffaa00,
      demolitions: 0xff6600,
    };
    if (classId && classId in classBadgeColors) {
      const bc = classBadgeColors[classId] ?? 0xffffff;
      g.circle(-bh / 2 + bh * 0.65, 0, 2.5);
      g.fill({ color: bc, alpha: 0.9 });
      g.circle(-bh / 2 + bh * 0.65, 0, 2.5);
      g.stroke({ color: 0xffffff, width: 0.5, alpha: 0.5 });
    }

    // ── Vest outline ──
    g.roundRect(-bh / 2 + bh * 0.38, -bw / 2, bh * 0.62, bw, 2);
    g.stroke({ color: darkerColor, width: PLAYER_OUTLINE });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Head: helmet + weapon
  // Rotates with AIM direction (mouse cursor). (#530)
  // ─────────────────────────────────────────────────────────────────────────

  private drawHead(g: Graphics, color: number, weaponType: string): void {
    g.clear();
    const bh = PLAYER_BODY_H;
    const headR = PLAYER_HEAD_R;
    const darkerColor = lightenColor(color, -0.28);

    // ── Helmet (angular tactical shape with NVG mount) ──
    const helmetColor = lightenColor(color, 0.08);
    const helmetW = headR * 2 + 3;
    const helmetH = headR * 2;
    g.roundRect(bh / 2 - 2, -helmetH / 2, helmetW, helmetH, headR * 0.4);
    g.fill(helmetColor);
    // Helmet band
    g.rect(bh / 2, -helmetH / 2 + 1, helmetW - 3, 2);
    g.fill({ color: GEAR_DARK, alpha: 0.6 });
    // NVG mount
    g.rect(bh / 2 + headR - 1, -helmetH / 2 - 1.5, 3, 2);
    g.fill(GEAR_DARK);
    // Visor
    g.rect(bh / 2 + headR, -2.5, 3, 5);
    g.fill({ color: 0x111111, alpha: 0.85 });
    // Chin strap
    g.moveTo(bh / 2, helmetH / 2 - 1).lineTo(bh / 2 + headR, helmetH / 2);
    g.stroke({ color: GEAR_DARK, width: 1, alpha: 0.5 });
    // Helmet outline
    g.roundRect(bh / 2 - 2, -helmetH / 2, helmetW, helmetH, headR * 0.4);
    g.stroke({ color: darkerColor, width: 1 });

    // ── Arms (hold stance per weapon category, under the weapon) ──
    const aimPhase = (performance.now() % 2400) / 2400;
    this.drawArms(g, color, getWeaponCategory(weaponType), aimPhase);

    // ── Weapon ──
    const vis = WEAPON_VISUALS[weaponType] ?? WEAPON_VISUAL_DEFAULT;
    g.rect(bh / 2 - 2, -vis.w / 2, vis.len, vis.w);
    g.fill(vis.color);
    // White outline for silhouette visibility
    g.rect(bh / 2 - 2, -vis.w / 2, vis.len, vis.w);
    g.stroke({ color: 0xffffff, width: 1, alpha: 0.35 });
    // Barrel highlight
    g.moveTo(bh / 2 + vis.len * 0.3, -vis.w / 2).lineTo(bh / 2 + vis.len - 1, -vis.w / 2);
    g.stroke({ color: lightenColor(vis.color, 0.15), width: 0.7, alpha: 0.5 });

    // Weapon details per type
    if (weaponType === 'sniper') {
      g.rect(bh / 2 + vis.len * 0.25, -vis.w / 2 - 1, 6, 1);
      g.fill(0x333333);
      g.circle(bh / 2 + vis.len * 0.4, -vis.w / 2 - 2, 2.5);
      g.fill(0x222222);
      g.circle(bh / 2 + vis.len * 0.4, -vis.w / 2 - 2, 1.5);
      g.fill({ color: 0x4488ff, alpha: 0.3 });
      g.moveTo(bh / 2 + vis.len * 0.7, vis.w / 2).lineTo(bh / 2 + vis.len * 0.75, vis.w / 2 + 3);
      g.stroke({ color: 0x333333, width: 1 });
    } else if (weaponType === 'shotgun') {
      g.roundRect(bh / 2 + vis.len * 0.3, -vis.w / 2 - 1, 4, vis.w + 2, 1);
      g.fill(0x4a3516);
      g.rect(bh / 2 + 2, vis.w / 2 - 1, vis.len * 0.6, 2);
      g.fill(0x3a3a3a);
    } else if (weaponType === 'mg') {
      for (let v = 0; v < 3; v++) {
        g.rect(bh / 2 + vis.len * (0.6 + v * 0.1), -vis.w / 2 + 1, 1, vis.w - 2);
        g.fill({ color: 0x222222, alpha: 0.6 });
      }
      g.rect(bh / 2 + vis.len * 0.35, vis.w / 2, 3, 3);
      g.fill(GEAR_DARK);
    } else if (weaponType === 'knife' || weaponType === 'katana') {
      g.moveTo(bh / 2, 0).lineTo(bh / 2 + vis.len + 1, -vis.w * 0.4);
      g.stroke({ color: 0xdddddd, width: 0.7, alpha: 0.7 });
      g.rect(bh / 2 - 1, -vis.w - 1, 2, vis.w * 2 + 2);
      g.fill(0x555555);
    } else if (weaponType === 'crossbow') {
      g.rect(bh / 2 + 3, -vis.w - 4, 2, vis.w * 2 + 8);
      g.fill(0x3a2818);
      g.moveTo(bh / 2 + 3, -vis.w - 4).lineTo(bh / 2 + 1, 0).lineTo(bh / 2 + 3, vis.w + 4);
      g.stroke({ color: 0x888888, width: 0.5 });
    } else if (weaponType === 'rocket_launcher') {
      g.circle(bh / 2 + vis.len, 0, vis.w / 2);
      g.fill(0x111111);
      g.rect(bh / 2 + 4, -vis.w / 2 - 2, 2, 2);
      g.fill(0x333333);
    }
  }

  /**
   * Arms in the aim layer, holding the weapon per category stance.
   * Drawn before the weapon so the barrel overlaps the hands.
   * `aimPhase` (0..1) adds a subtle breathing offset to the lead hand;
   * it is sampled when the layer is redrawn (weapon switch), not per frame.
   */
  private drawArms(g: Graphics, color: number, category: WeaponCategory, aimPhase: number): void {
    const bh = PLAYER_BODY_H;
    const sleeve = lightenColor(color, -0.18);
    const glove = GEAR_DARK;
    const sway = Math.sin(aimPhase * Math.PI * 2) * 0.6;

    const arm = (fromX: number, fromY: number, toX: number, toY: number): void => {
      g.moveTo(fromX, fromY).lineTo(toX, toY);
      g.stroke({ color: sleeve, width: ARM_WIDTH, alpha: 0.95 });
      g.circle(toX, toY, 2);
      g.fill(glove);
    };

    if (category === 'rifle') {
      // Two-handed: rear hand at the grip, lead hand on the foregrip
      arm(0, 6, bh / 2 + 5, 1.5);
      arm(0, -6, bh / 2 + 12, -1 + sway);
    } else if (category === 'pistol') {
      // One extended arm, support hand cupped just behind the grip
      arm(0, 5, bh / 2 + 8, 0 + sway);
      g.circle(bh / 2 + 5, 2, 2);
      g.fill(glove);
    } else if (category === 'melee') {
      // Blade arm forward and low, off arm out wide for balance
      arm(0, 6, bh / 2 + 4, 3);
      arm(0, -6, -3, -11);
    } else {
      // Launcher: tube rides the shoulder — rear hand near the shoulder,
      // lead arm stretched to the tube's balance point
      arm(0, 5, 4, 3);
      arm(0, -6, bh / 2 + 10, -1 + sway);
    }
  }
}

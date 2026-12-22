import { HealthStore } from '@shared/game/components/health';
import { TransformStore } from '@shared/game/components/transform';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import type { BossVisual } from '@shared/game/systems/boss-visual-state';
import type { TileMap } from '@shared/map/tile-map';
import { Container, Graphics, Sprite } from 'pixi.js';

import { getEntitySpriteOverhang, getEntitySpriteTexture } from '../../assets/asset-manager';
import type { GoreLevel } from '../../setup/create-effects';

import { computeDeathAnim, getDeathAnimDuration } from './death-animations';
import type { DeathAnimResult } from './death-animations';
import {
  BOSS_HP_BAR_HEIGHT,
  BOSS_HP_BAR_OFFSET_Y,
  BOSS_HP_BAR_WIDTH,
  TANK_HP_BAR_HEIGHT,
  TANK_HP_BAR_OFFSET_Y,
  TANK_HP_BAR_WIDTH,
  ZOMBIE_ACCENTS,
  ZOMBIE_BONE_COLOR,
  ZOMBIE_CLOTH_COLOR,
  ZOMBIE_COLORS,
  ZOMBIE_COLOR_DEFAULT,
  ZOMBIE_EYE_COLORS,
} from './renderer-constants';
import { getVisibilityAlpha } from './visibility';
import type { VisibilityLightSource } from './visibility';

/**
 * Renders zombie entities with type-specific procedural graphics.
 *
 * - Standard: decaying humanoid, exposed ribs, glowing eyes, jaw
 * - Fast: predatory lean shape, extended claws, speed lines
 * - Tank: hulking body, thick bone armor, scars, HP bar
 * - Exploding: bloated volatile body, toxic glow, pulsing cracks
 *
 * All types redrawn each frame (tank HP bar, exploding glow + jitter).
 * All rotate in their movement direction.
 *
 * Death choreography (STORY-47.1): per-type animations computed by the
 * pure `death-animations` module. Game logic despawns dead zombies after
 * 300ms (ZombieDeathSystem DEATH_DELAY_MS) — animations longer than that
 * continue on renderer-local "ghost" sprites that outlive the ECS entity.
 */
/** Sentinel entity id for dying/ghost draws — component lookups miss on
 * purpose, suppressing HP bars and boss-state FX on corpses. */
const GHOST_ENTITY = -1;

/** Safety cap for simultaneous ghost sprites (oldest evicted first). */
const MAX_GHOSTS = 16;

/** Types that spray extra blood spatter while dying (gore level >= 1). */
const BLOOD_SPATTER_TYPES: ReadonlySet<string> = new Set(['standard', 'fast', 'tank', 'brute']);

/** Last-known entity state, captured while dying, used to seed a ghost. */
interface DyingSnapshot {
  zombieType: string;
  size: number;
  color: number;
  isBoss: boolean;
  x: number;
  y: number;
  rotation: number;
}

/**
 * Per-zombie display object. `root` carries every transform (position,
 * rotation, scale, alpha) so a manifest sprite and the procedural graphics
 * behave identically. When `base` is set the body comes from the sprite and
 * `gfx` only draws overlays (HP bars, boss FX, wounds); when it is null the
 * whole body is drawn procedurally into `gfx` — per-type mixed mode for free,
 * so partial asset drops never break the game.
 */
export interface ZombieView {
  root: Container;
  base: Sprite | null;
  gfx: Graphics;
}

/** A death animation that outlives its ECS entity. */
interface DeathGhost extends DyingSnapshot {
  view: ZombieView;
  deathStart: number;
  /** Deterministic per-corpse variation seed (the former entity id). */
  seed: number;
}

/** Whether the user prefers reduced motion (checked once at load). */
const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tint the visible parts of a view (Container itself carries no tint). */
function setViewTint(view: ZombieView, color: number): void {
  if (view.base) view.base.tint = color;
  view.gfx.tint = color;
}

/** Per-type spawn animation durations in ms. */
const SPAWN_ANIM_DURATION: Record<string, number> = {
  standard: 350,
  fast: 200,
  tank: 500,
  exploding: 300,
  corrupted: 350,
  brute: 600,
  necromancer: 450,
  hivemind: 800,
};

export class ZombieRenderer {
  private readonly views = new Map<number, ZombieView>();
  /** Tracks when each zombie started dying (performance.now() timestamp). */
  private readonly deathStartTimes = new Map<number, number>();
  /** Tracks when each zombie first appeared for spawn animation. */
  private readonly spawnStartTimes = new Map<number, number>();
  /** Last-known state of dying zombies (seeds ghosts after ECS despawn). */
  private readonly dyingSnapshots = new Map<number, DyingSnapshot>();
  /** Death animations that outlive their ECS entity. */
  private readonly ghosts: DeathGhost[] = [];
  /** Ground-level death FX layer (shockwave rings, dissolve motes, blood spatter). */
  private readonly overlayGfx: Graphics;
  private readonly tileMap: TileMap;
  private goreLevel: GoreLevel = 0;
  private viewerX = 0;
  private viewerY = 0;
  private viewerRotation = 0;
  private lightSources: ReadonlyArray<VisibilityLightSource> = [];
  /**
   * Boss visual descriptors keyed by local entity id — set each frame by
   * create-renderer (SP: world query, MP: snapshot). Single source for all
   * boss FX so they work identically in both modes.
   */
  private bossVisuals: ReadonlyMap<number, BossVisual> = new Map();

  constructor(
    private readonly container: Container,
    private readonly world: World,
    tileMap: TileMap,
  ) {
    this.tileMap = tileMap;
    // Added before any zombie sprite → stays below entities (ground effects)
    this.overlayGfx = new Graphics();
    container.addChild(this.overlayGfx);
  }

  /** Set the viewer position and facing direction for fog-of-war visibility checks. */
  setViewerState(x: number, y: number, rotation: number): void {
    this.viewerX = x;
    this.viewerY = y;
    this.viewerRotation = rotation;
  }

  /** Set environmental light sources used as visibility fallback outside the cone. */
  setLightSources(sources: ReadonlyArray<VisibilityLightSource>): void {
    this.lightSources = sources;
  }

  /** Set the per-frame boss visual descriptors (SP: world query, MP: snapshot). */
  setBossVisuals(visuals: ReadonlyMap<number, BossVisual>): void {
    this.bossVisuals = visuals;
  }

  /** Set gore level (0=off, 1=light, 2=brutal) — gates extra death blood spatter. */
  setGoreLevel(level: GoreLevel): void {
    this.goreLevel = level;
  }

  update(): void {
    const now = performance.now();
    this.overlayGfx.clear();

    const active = new Set<number>();
    for (const [entity, zTransform, zombie] of this.world.query(TransformStore, ZombieTagStore)) {
      active.add(entity);
      let view = this.views.get(entity);
      if (!view) {
        view = this.createView(zombie.zombieType, zombie.isBoss, zombie.size);
        this.container.addChild(view.root);
        this.views.set(entity, view);
        this.spawnStartTimes.set(entity, performance.now());
      }

      // Fog of war: check visibility from player position + cone direction
      let visAlpha = getVisibilityAlpha(
        zTransform.x, zTransform.y,
        this.viewerX, this.viewerY,
        this.tileMap,
        this.viewerRotation,
        this.lightSources,
      );

      // #513: Boss entities always have minimum visibility (silhouette)
      if (visAlpha <= 0 && zombie.isBoss) {
        visAlpha = 0.3;
      }

      // #513: Regular zombies get a faint silhouette within detection range (800px)
      if (visAlpha <= 0) {
        const detectionRangeSq = 800 * 800;
        const dx = zTransform.x - this.viewerX;
        const dy = zTransform.y - this.viewerY;
        if (dx * dx + dy * dy <= detectionRangeSq) {
          visAlpha = 0.12;
        }
      }

      if (visAlpha <= 0) {
        view.root.visible = false;
        continue;
      }
      const root = view.root;
      root.visible = true;

      root.x = zTransform.x;
      root.y = zTransform.y;
      root.rotation = zTransform.rotation;

      // Apply visibility alpha (1.0 = fully lit, <1.0 = fog silhouette / edge fade)
      // Necromancer drawNecromancer() may further override for phase shift
      root.alpha = visAlpha;

      // Redraw each frame (needed for tank HP bar, exploding glow + jitter).
      // Idle-motion offsets from the draw functions accumulate on the gfx
      // child now — reset them so sway/twitch stays an offset, not a drift.
      view.gfx.clear();
      view.gfx.position.set(0, 0);
      view.gfx.rotation = 0;
      view.gfx.alpha = 1;

      const zSize = zombie.size;
      const color = ZOMBIE_COLORS[zombie.zombieType] ?? ZOMBIE_COLOR_DEFAULT;
      const zHealth = HealthStore.get(entity);
      const isDying = zHealth !== undefined && zHealth.current <= 0;

      const distToPlayer = zombie.zombieType === 'exploding'
        ? Math.hypot(zTransform.x - this.viewerX, zTransform.y - this.viewerY)
        : 999;
      // Dying zombies draw with the ghost sentinel: suppresses HP bars
      // and live boss-state FX (enrage glow, slam windup) on corpses.
      if (view.base) {
        this.drawSpriteOverlays(
          view, isDying ? GHOST_ENTITY : entity,
          zombie.zombieType, zSize, distToPlayer,
        );
      } else {
        this.drawBody(
          view.gfx, view.root, isDying ? GHOST_ENTITY : entity,
          zombie.zombieType, zSize, color, distToPlayer,
        );
      }

      // Damage flash + hit-reaction jitter
      if (zHealth && zHealth.damageFlashTimer > 0) {
        setViewTint(view, 0xff4444);
        // Hit-reaction position jitter: vibrate shortly after being hit
        if (!REDUCED_MOTION && zHealth.damageFlashDuration > 0) {
          const jitterT = zHealth.damageFlashTimer / zHealth.damageFlashDuration;
          const jitterAmt = jitterT * 2.5;
          const freq = performance.now() * 0.08;
          root.x += Math.sin(freq) * jitterAmt;
          root.y += Math.cos(freq * 1.2) * jitterAmt;
        }
      } else {
        setViewTint(view, 0xffffff);
      }

      // HP-based wound overlay: extra gashes/blood when health drops below 50%
      if (zHealth && zHealth.current > 0) {
        const hpFrac = zHealth.current / Math.max(zHealth.max, 1);
        if (hpFrac < 0.5) {
          this.drawWoundOverlay(view.gfx, zombie.zombieType, hpFrac);
        }
      }

      // Death choreography — per-type animation via pure death-animations math
      if (isDying) {
        if (!this.deathStartTimes.has(entity)) {
          this.deathStartTimes.set(entity, now);
        }
        const elapsed = now - (this.deathStartTimes.get(entity) ?? now);
        const anim = computeDeathAnim(zombie.zombieType, elapsed, REDUCED_MOTION);
        this.applyDeathAnim(view, zombie.zombieType, zSize, anim);
        this.drawDeathOverlays(
          zTransform.x, zTransform.y, zombie.zombieType, zSize, anim, entity,
        );
        // Snapshot state so the animation can continue as a ghost after
        // ZombieDeathSystem despawns the entity (300ms after death).
        this.dyingSnapshots.set(entity, {
          zombieType: zombie.zombieType,
          size: zSize,
          color,
          isBoss: zombie.isBoss,
          x: zTransform.x,
          y: zTransform.y,
          rotation: zTransform.rotation,
        });
      } else {
        root.scale.y = 1;
        root.scale.x = 1;
        this.deathStartTimes.delete(entity);
        this.dyingSnapshots.delete(entity);
      }

      // Spawn emergence — scale/alpha ramp from ground. Runs AFTER the death
      // branch: its else-arm resets the scale, which used to swallow the
      // emergence squash entirely (only the alpha ramp ever showed).
      const spawnStart = this.spawnStartTimes.get(entity);
      if (spawnStart !== undefined && zHealth && zHealth.current > 0) {
        const spawnElapsed = now - spawnStart;
        const spawnDur = SPAWN_ANIM_DURATION[zombie.zombieType] ?? 350;
        const st = Math.min(1, spawnElapsed / spawnDur);

        if (st < 1) {
          // Ease-out: fast start, smooth finish
          const ease = 1 - (1 - st) * (1 - st);
          // Scale Y leads (emerge upward), X follows
          root.scale.y = 0.15 + 0.85 * ease;
          root.scale.x = 0.4 + 0.6 * ease;
          root.alpha *= 0.3 + 0.7 * ease;
        } else {
          this.spawnStartTimes.delete(entity);
        }
      }

      // Apply fog-of-war edge fade (multiplied with necromancer phase-shift alpha)
      if (visAlpha < 1) {
        root.alpha *= visAlpha;
      }
    }

    for (const [entity, view] of this.views) {
      if (active.has(entity)) continue;
      const promoted = this.tryPromoteGhost(entity, view, now);
      this.views.delete(entity);
      this.deathStartTimes.delete(entity);
      this.spawnStartTimes.delete(entity);
      this.dyingSnapshots.delete(entity);
      if (!promoted) {
        this.container.removeChild(view.root);
        view.root.destroy({ children: true });
      }
    }

    this.updateGhosts(now);
  }

  /** Build the display object for one zombie: sprite when the manifest has
   *  one, procedural graphics otherwise (per-type mixed mode). */
  private createView(zombieType: string, isBoss: boolean, zSize: number): ZombieView {
    const spriteId = `${isBoss ? 'boss' : 'zombie'}_${zombieType}`;
    const texture = getEntitySpriteTexture(spriteId);
    const root = new Container();
    let base: Sprite | null = null;
    if (texture) {
      base = new Sprite(texture);
      base.anchor.set(0.5);
      // Sprites slightly overhang the gameplay size so bodies don't look
      // vacuum-sealed against their hitbox (see sprites.json `overhang`).
      const drawSize = zSize * 2 * getEntitySpriteOverhang(spriteId);
      base.width = drawSize;
      base.height = drawSize;
      root.addChild(base);
    }
    const gfx = new Graphics();
    root.addChild(gfx);
    return { root, base, gfx };
  }

  /**
   * If the removed entity was mid-death-animation, keep its sprite alive
   * as a renderer-local ghost until the animation completes.
   * Returns true when the sprite was adopted (must not be destroyed).
   */
  private tryPromoteGhost(entity: number, view: ZombieView, now: number): boolean {
    const deathStart = this.deathStartTimes.get(entity);
    const snapshot = this.dyingSnapshots.get(entity);
    if (deathStart === undefined || snapshot === undefined) return false;
    if (now - deathStart >= getDeathAnimDuration(snapshot.zombieType)) return false;

    this.ghosts.push({ ...snapshot, view, deathStart, seed: entity });
    if (this.ghosts.length > MAX_GHOSTS) {
      const oldest = this.ghosts.shift();
      if (oldest) {
        this.container.removeChild(oldest.view.root);
        oldest.view.root.destroy({ children: true });
      }
    }
    return true;
  }

  /** Advance ghost death animations; destroy sprites once finished. */
  private updateGhosts(now: number): void {
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const ghost = this.ghosts[i];
      if (!ghost) continue;

      const elapsed = now - ghost.deathStart;
      const anim = computeDeathAnim(ghost.zombieType, elapsed, REDUCED_MOTION);
      if (anim.done) {
        this.container.removeChild(ghost.view.root);
        ghost.view.root.destroy({ children: true });
        this.ghosts.splice(i, 1);
        continue;
      }

      // Same fog-of-war rules as live zombies
      let visAlpha = getVisibilityAlpha(
        ghost.x, ghost.y,
        this.viewerX, this.viewerY,
        this.tileMap,
        this.viewerRotation,
        this.lightSources,
      );
      if (visAlpha <= 0 && ghost.isBoss) {
        visAlpha = 0.3;
      }
      if (visAlpha <= 0) {
        const detectionRangeSq = 800 * 800;
        const dx = ghost.x - this.viewerX;
        const dy = ghost.y - this.viewerY;
        if (dx * dx + dy * dy <= detectionRangeSq) {
          visAlpha = 0.12;
        }
      }
      if (visAlpha <= 0) {
        ghost.view.root.visible = false;
        continue;
      }

      const { root, gfx } = ghost.view;
      root.visible = true;
      root.x = ghost.x;
      root.y = ghost.y;
      root.rotation = ghost.rotation;
      root.alpha = visAlpha;
      setViewTint(ghost.view, 0xffffff);
      gfx.clear();
      gfx.position.set(0, 0);
      gfx.rotation = 0;
      gfx.alpha = 1;

      const distToPlayer = ghost.zombieType === 'exploding'
        ? Math.hypot(ghost.x - this.viewerX, ghost.y - this.viewerY)
        : 999;
      if (!ghost.view.base) {
        this.drawBody(gfx, root, GHOST_ENTITY, ghost.zombieType, ghost.size, ghost.color, distToPlayer);
      }
      this.applyDeathAnim(ghost.view, ghost.zombieType, ghost.size, anim);
      this.drawDeathOverlays(ghost.x, ghost.y, ghost.zombieType, ghost.size, anim, ghost.seed);

      if (visAlpha < 1) {
        root.alpha *= visAlpha;
      }
    }
  }

  destroy(): void {
    for (const [, view] of this.views) {
      this.container.removeChild(view.root);
      view.root.destroy({ children: true });
    }
    for (const ghost of this.ghosts) {
      this.container.removeChild(ghost.view.root);
      ghost.view.root.destroy({ children: true });
    }
    this.ghosts.length = 0;
    this.container.removeChild(this.overlayGfx);
    this.overlayGfx.destroy();
    this.views.clear();
    this.deathStartTimes.clear();
    this.spawnStartTimes.clear();
    this.dyingSnapshots.clear();
  }

  /** Dispatch to the type-specific body draw function. */
  private drawBody(
    sprite: Graphics,
    alphaHost: { alpha: number },
    entity: number,
    zombieType: string,
    zSize: number,
    color: number,
    distToPlayer: number,
  ): void {
    if (zombieType === 'brute') {
      this.drawBrute(sprite, entity, zSize, color);
    } else if (zombieType === 'necromancer') {
      this.drawNecromancer(sprite, alphaHost, entity, zSize, color);
    } else if (zombieType === 'hivemind') {
      this.drawHivemind(sprite, entity, zSize, color);
    } else if (zombieType === 'fast') {
      this.drawFast(sprite, zSize, color);
    } else if (zombieType === 'tank') {
      this.drawTank(sprite, entity, zSize, color);
    } else if (zombieType === 'exploding') {
      this.drawExploding(sprite, zSize, color, distToPlayer);
    } else if (zombieType === 'corrupted') {
      this.drawCorrupted(sprite, zSize, color);
    } else {
      this.drawStandard(sprite, zSize, color);
    }
  }

  /**
   * Overlays for sprite-backed bodies: everything dynamic that a static
   * texture cannot carry — HP bars, boss-state FX, proximity pulses.
   * The wound overlay and death glows are added by the shared code paths.
   */
  private drawSpriteOverlays(
    view: ZombieView,
    entity: number,
    zombieType: string,
    zSize: number,
    distToPlayer: number,
  ): void {
    const gfx = view.gfx;
    if (zombieType === 'tank') {
      this.drawHpBar(gfx, entity, TANK_HP_BAR_WIDTH, TANK_HP_BAR_HEIGHT, TANK_HP_BAR_OFFSET_Y, 0x333333);
    } else if (zombieType === 'brute') {
      this.drawBruteStateFx(gfx, entity, zSize);
      this.drawHpBar(gfx, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, BOSS_HP_BAR_OFFSET_Y, 0x444444);
    } else if (zombieType === 'necromancer') {
      this.applyNecromancerPhaseAlpha(view.root, entity);
      this.drawHpBar(gfx, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, BOSS_HP_BAR_OFFSET_Y, 0x444444);
    } else if (zombieType === 'hivemind') {
      this.drawHpBar(gfx, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, zSize + 10, 0x444444);
    } else if (zombieType === 'exploding') {
      this.drawExplodingProximityGlow(gfx, zSize, distToPlayer);
    }
  }

  /** Shared HP bar (tank + bosses); entity misses (ghost sentinel) draw nothing. */
  private drawHpBar(
    gfx: Graphics,
    entity: number,
    width: number,
    height: number,
    offsetY: number,
    strokeColor: number,
  ): void {
    const health = HealthStore.get(entity);
    if (!health) return;
    const hpFrac = Math.max(0, health.current / health.max);
    const barX = -width / 2;
    gfx.rect(barX, offsetY, width, height);
    gfx.fill(0x1a1a1a);
    gfx.rect(barX, offsetY, width * hpFrac, height);
    gfx.fill(hpFrac > 0.5 ? 0x22c55e : hpFrac > 0.25 ? 0xfbbf24 : 0xef4444);
    gfx.rect(barX, offsetY, width, height);
    gfx.stroke({ color: strokeColor, width: 1 });
  }

  /** Brute live-state FX (enrage pulse, slam windup ring) for sprite mode. */
  private drawBruteStateFx(gfx: Graphics, entity: number, zSize: number): void {
    const visual = this.bossVisuals.get(entity);
    if (!visual) return;
    const w = zSize * 1.5;
    const now = performance.now();
    if (visual.enraged) {
      const pulse = 0.25 + 0.35 * Math.sin(now * 0.006);
      gfx.circle(0, 0, w + 16);
      gfx.fill({ color: 0xff2200, alpha: pulse });
      gfx.circle(0, 0, w + 8);
      gfx.fill({ color: 0xff4400, alpha: pulse * 0.5 });
    }
    if (visual.telegraph?.kind === 'slam') {
      const progress = visual.telegraph.progress;
      const indicatorR = visual.telegraph.radius * progress;
      gfx.circle(0, 0, indicatorR);
      gfx.stroke({ color: 0xff4400, width: 2.5, alpha: 0.4 + progress * 0.3 });
      gfx.circle(0, 0, indicatorR * 0.7);
      gfx.stroke({ color: 0xff6600, width: 1.5, alpha: 0.2 + progress * 0.2 });
    }
  }

  /** Necromancer phase-shift transparency, shared by both body modes. */
  private applyNecromancerPhaseAlpha(alphaHost: { alpha: number }, entity: number): void {
    const visual = this.bossVisuals.get(entity);
    if (visual?.aiPhase === 'PHASE_SHIFT') {
      // Fades from 1.0 → 0.3 over the invuln window (progress 0 → 1)
      alphaHost.alpha = 0.3 + (1 - (visual.phaseShiftProgress ?? 1)) * 0.7;
    } else {
      alphaHost.alpha = 1;
    }
  }

  /** Exploding proximity danger glow for sprite mode (faster pulse when close). */
  private drawExplodingProximityGlow(gfx: Graphics, zSize: number, distToPlayer: number): void {
    const now = performance.now();
    const pulseSpeed = distToPlayer < 150 ? 0.02 : 0.008;
    const pulseBase = distToPlayer < 150 ? 0.6 : 0.5;
    const pulse = pulseBase + (1 - pulseBase) * Math.sin(now * pulseSpeed);
    const bloat = zSize + 4;
    gfx.circle(0, 0, bloat + 10);
    gfx.fill({ color: 0x11ff11, alpha: pulse * 0.15 });
    gfx.circle(0, 0, bloat + 5);
    gfx.fill({ color: 0x0acc0a, alpha: pulse * 0.12 });
  }

  /** Apply a computed death animation to the view (transform + boss glow). */
  private applyDeathAnim(
    view: ZombieView,
    zombieType: string,
    zSize: number,
    anim: DeathAnimResult,
  ): void {
    // Boss glow overlays are drawn into the view so they scale with the body
    if (anim.glowIntensity > 0) {
      if (zombieType === 'brute') {
        this.drawBruteCrackGlow(view.gfx, zSize, anim.glowIntensity);
      } else if (zombieType === 'hivemind') {
        this.drawHivemindCoreFlash(view.gfx, zSize, anim.glowIntensity);
      }
    }

    const root = view.root;
    root.scale.set(anim.scaleX, anim.scaleY);
    root.alpha *= anim.alpha;
    root.rotation += anim.rotation;
    root.x += anim.jitterX;
    root.y += anim.jitterY;
    if (anim.tint !== null) {
      setViewTint(view, anim.tint);
    }
    if (anim.anchorTop) {
      // Keep the body top fixed while scaling — lower body vanishes first
      // (necromancer bottom-up dissolve). Offset compensates center scaling.
      const bodyH = zSize * 1.15;
      const offset = bodyH * (1 - anim.scaleY);
      root.x += Math.sin(root.rotation) * offset;
      root.y -= Math.cos(root.rotation) * offset;
    }
  }

  /** Brute crack phase: brightening fissure glow bleeding through the body. */
  private drawBruteCrackGlow(sprite: Graphics, zSize: number, glow: number): void {
    const w = zSize * 1.5;
    // Heat glow bleeding through the fractures
    sprite.circle(0, 0, w * 0.9);
    sprite.fill({ color: 0xff6622, alpha: glow * 0.25 });
    // Radiating cracks, brightening as the collapse nears
    sprite.moveTo(0, 0).lineTo(-w * 0.9, -w * 0.55);
    sprite.moveTo(0, 0).lineTo(w * 0.85, -w * 0.4);
    sprite.moveTo(0, 0).lineTo(w * 0.5, w * 0.7);
    sprite.moveTo(0, 0).lineTo(-w * 0.6, w * 0.6);
    sprite.moveTo(0, 0).lineTo(w * 0.15, -w * 0.9);
    sprite.stroke({ color: 0xffcc44, width: 2.5, alpha: 0.25 + glow * 0.75 });
  }

  /** Hivemind flash phase: purple core pulse building to the implosion. */
  private drawHivemindCoreFlash(sprite: Graphics, zSize: number, glow: number): void {
    sprite.circle(0, 0, zSize * 1.4);
    sprite.fill({ color: 0xbb44ff, alpha: glow * 0.3 });
    sprite.circle(0, 0, zSize * 0.75);
    sprite.fill({ color: 0xeeaaff, alpha: glow * 0.45 });
    sprite.circle(0, 0, zSize * 0.4);
    sprite.fill({ color: 0xffffff, alpha: glow * 0.6 });
  }

  /**
   * Ground-level death FX drawn in world coordinates on the overlay layer
   * (unaffected by the collapsing sprite's scale): boss shockwave rings,
   * necromancer dissolve motes, and gore-gated blood spatter.
   */
  private drawDeathOverlays(
    x: number,
    y: number,
    zombieType: string,
    zSize: number,
    anim: DeathAnimResult,
    seed: number,
  ): void {
    // Expanding ground shockwave (brute slam, hivemind implosion)
    if (anim.ringProgress > 0 && anim.ringProgress < 1) {
      const p = anim.ringProgress;
      const maxR = zombieType === 'hivemind' ? zSize * 6 : zSize * 4.5;
      const ringColor = zombieType === 'hivemind' ? 0xbb44ff : 0xffaa44;
      this.overlayGfx.circle(x, y, maxR * p);
      this.overlayGfx.stroke({ color: ringColor, width: 4 * (1 - p * 0.5), alpha: 0.6 * (1 - p) });
      this.overlayGfx.circle(x, y, maxR * p * 0.7);
      this.overlayGfx.stroke({ color: 0xffffff, width: 1.5, alpha: 0.3 * (1 - p) });
    }

    // Necromancer dissolve motes (green wisps drifting upward)
    if (anim.dissolveProgress > 0 && anim.dissolveProgress < 1) {
      const d = anim.dissolveProgress;
      for (let k = 0; k < 5; k++) {
        const a = seed * 0.7 + k * 1.256 + d * 2;
        const r = zSize * (0.4 + 0.6 * (((seed + k * 37) % 10) / 10));
        this.overlayGfx.circle(
          x + Math.cos(a) * r,
          y + Math.sin(a) * r - d * zSize * 1.2,
          1.5,
        );
        this.overlayGfx.fill({ color: 0x66ff88, alpha: 0.5 * (1 - d) });
      }
    }

    // Extra blood spatter — base animation always runs, blood only gore >= 1.
    // Transient renderer-side flecks; persistent blood/corpse decals are
    // handled by the zombie:died event path (no particle events duplicated).
    if (
      this.goreLevel >= 1 &&
      !REDUCED_MOTION &&
      BLOOD_SPATTER_TYPES.has(zombieType) &&
      anim.progress > 0 &&
      anim.progress < 1
    ) {
      const p = anim.progress;
      const spread = p * (2 - p); // ease-out expansion
      const count = this.goreLevel >= 2 ? 8 : 4;
      for (let k = 0; k < count; k++) {
        const a = (seed % 17) * 0.37 + k * ((Math.PI * 2) / count) + 0.4;
        const dist = zSize * (0.7 + 1.5 * spread) * (0.6 + ((seed + k * 13) % 7) / 10);
        this.overlayGfx.circle(
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist,
          1 + ((seed + k) % 3),
        );
        this.overlayGfx.fill({ color: 0x8a0f0f, alpha: 0.55 * (1 - p) });
      }
    }
  }

  /**
   * Draws additional wound marks / blood on zombies below 50% HP.
   * woundAlpha scales from 0 (at 50% HP) to ~0.8 (at 0% HP).
   */
  private drawWoundOverlay(sprite: Graphics, zombieType: string, hpFrac: number): void {
    const woundAlpha = Math.min(0.8, (0.5 - hpFrac) * 1.8);
    if (zombieType === 'tank' || zombieType === 'brute') {
      // Cracks in bone armor + blood pooling
      sprite.moveTo(-8, -12).lineTo(8, 4);
      sprite.moveTo(-3, 8).lineTo(10, -2);
      sprite.stroke({ color: 0xcc2222, width: 1.5, alpha: woundAlpha });
      sprite.circle(-5, 7, 3);
      sprite.fill({ color: 0x880000, alpha: woundAlpha * 0.55 });
    } else if (zombieType === 'fast' || zombieType === 'corrupted') {
      // Torn tendons, snapped limbs
      sprite.moveTo(-5, -8).lineTo(4, 0);
      sprite.moveTo(0, -6).lineTo(-5, 4);
      sprite.stroke({ color: 0xbb1111, width: 1, alpha: woundAlpha });
    } else {
      // Standard / necromancer: seeping wounds, blood drips
      sprite.moveTo(-5, -3).lineTo(-2, 8);
      sprite.moveTo(3, -6).lineTo(7, 4);
      sprite.stroke({ color: 0x991111, width: 1.5, alpha: woundAlpha });
      sprite.circle(-3, 10, 2);
      sprite.circle(5, 5, 1.5);
      sprite.fill({ color: 0x770000, alpha: woundAlpha * 0.65 });
    }
  }

  /** Standard: hunched humanoid corpse, torn clothing, exposed ribs, glowing eyes, jaw. */
  private drawStandard(sprite: Graphics, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['standard'] ?? 0x2a0505;
    const eyeColor = ZOMBIE_EYE_COLORS['standard'] ?? 0xff4422;
    const r = zSize * 1.15;
    const now = performance.now();

    // Idle twitch: subtle body jerk every 2-4s (irregular sine combo)
    if (!REDUCED_MOTION) {
      const twitch = Math.sin(now * 0.0015) * Math.sin(now * 0.0037) > 0.7
        ? Math.sin(now * 0.05) * 0.06
        : 0;
      sprite.rotation += twitch;
    }

    // Drop shadow
    sprite.ellipse(0, r * 0.45, r * 0.95, r * 0.35);
    sprite.fill({ color: 0x000000, alpha: 0.35 });

    // Dragging leg (behind body — one leg drags behind, shambling gait)
    sprite.ellipse(-r - 2, 3, 4, 3);
    sprite.fill(color);
    sprite.ellipse(-r - 2, 3, 4, 3);
    sprite.stroke({ color: accent, width: 1 });

    // Main body — hunched torso shape (wider at top, narrower waist)
    sprite.moveTo(-r * 0.7, -r);
    sprite.lineTo(r * 0.8, -r * 0.85);
    sprite.lineTo(r * 0.6, r * 0.9);
    sprite.lineTo(-r * 0.6, r);
    sprite.closePath();
    sprite.fill(color);

    // Torn shirt remnants (ragged cloth patches)
    sprite.rect(-r * 0.3, -r * 0.6, r * 0.5, r * 0.4);
    sprite.fill({ color: ZOMBIE_CLOTH_COLOR, alpha: 0.5 });
    // Torn edge (jagged line at shirt bottom)
    sprite.moveTo(-r * 0.3, -r * 0.2)
      .lineTo(-r * 0.1, -r * 0.15)
      .lineTo(r * 0.05, -r * 0.25)
      .lineTo(r * 0.2, -r * 0.18);
    sprite.stroke({ color: ZOMBIE_CLOTH_COLOR, width: 1, alpha: 0.4 });

    // Arms reaching forward (asymmetric — one extended, one bent)
    sprite.ellipse(r + 4, -5, 8, 3);
    sprite.fill(color);
    sprite.ellipse(r + 6, 5, 6, 3.5);
    sprite.fill(color);
    // Bony fingers on extended arm
    sprite.moveTo(r + 11, -6).lineTo(r + 15, -8);
    sprite.moveTo(r + 11, -5).lineTo(r + 14, -4);
    sprite.moveTo(r + 11, -4).lineTo(r + 13, -2);
    sprite.stroke({ color: ZOMBIE_BONE_COLOR, width: 1, alpha: 0.6 });
    // Arm outlines
    sprite.ellipse(r + 4, -5, 8, 3);
    sprite.ellipse(r + 6, 5, 6, 3.5);
    sprite.stroke({ color: accent, width: 1.5 });

    // Body outline
    sprite.moveTo(-r * 0.7, -r);
    sprite.lineTo(r * 0.8, -r * 0.85);
    sprite.lineTo(r * 0.6, r * 0.9);
    sprite.lineTo(-r * 0.6, r);
    sprite.closePath();
    sprite.stroke({ color: accent, width: 2.5 });

    // Exposed ribs (bone-colored curves on torso)
    for (let i = -2; i <= 2; i++) {
      const ry = i * 3.5;
      sprite.moveTo(-r * 0.35, ry).quadraticCurveTo(0, ry - 1.5, r * 0.25, ry);
    }
    sprite.stroke({ color: ZOMBIE_BONE_COLOR, width: 1.2, alpha: 0.4 });

    // Wound / flesh tear (dark gash on side)
    sprite.moveTo(r * 0.2, -r * 0.3)
      .lineTo(r * 0.4, -r * 0.1)
      .lineTo(r * 0.25, r * 0.15);
    sprite.stroke({ color: 0x220000, width: 2, alpha: 0.7 });

    // Decay cracks across face
    sprite.moveTo(-5, -r + 3).lineTo(-2, -1).lineTo(-5, r * 0.3);
    sprite.moveTo(4, -r + 4).lineTo(6, -4).lineTo(3, 0);
    sprite.stroke({ color: accent, width: 1.5, alpha: 0.6 });

    // Eye sockets (deep dark recesses)
    sprite.circle(-4, -5, 4);
    sprite.circle(4, -5, 4);
    sprite.fill({ color: 0x0a0000, alpha: 0.75 });

    // Glowing eyes (intense burning glow — +50% radius, +0.2 alpha #356)
    sprite.circle(-4, -5, 7);
    sprite.circle(4, -5, 7);
    sprite.fill({ color: eyeColor, alpha: 0.48 }); // wide ambient glow
    sprite.circle(-4, -5, 4.5);
    sprite.circle(4, -5, 4.5);
    sprite.fill({ color: eyeColor, alpha: 0.85 }); // core glow
    sprite.circle(-4, -5, 2.7);
    sprite.circle(4, -5, 2.7);
    sprite.fill(eyeColor); // bright pupil

    // Jaw with teeth (wider, more grotesque)
    const jawY = 4;
    sprite.moveTo(-6, jawY).lineTo(6, jawY);
    sprite.stroke({ color: accent, width: 1.5 });
    for (let tx = -5; tx <= 5; tx += 2.5) {
      sprite.moveTo(tx, jawY).lineTo(tx - 0.5, jawY + 4).lineTo(tx + 1, jawY);
    }
    sprite.fill(ZOMBIE_BONE_COLOR);
  }

  /** Fast: emaciated predator, elongated limbs, exposed spine, claws, speed lines. */
  private drawFast(sprite: Graphics, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['fast'] ?? 0x3a2206;
    const eyeColor = ZOMBIE_EYE_COLORS['fast'] ?? 0xffdd00;
    const stretch = 1.5;
    const now = performance.now();

    // Idle nervous sway: rapid side-to-side pendulum
    if (!REDUCED_MOTION) {
      const sway = Math.sin(now * 0.01) * 3;
      sprite.x += sway * Math.cos(sprite.rotation + Math.PI / 2);
      sprite.y += sway * Math.sin(sprite.rotation + Math.PI / 2);
    }

    // Drop shadow (elongated, like a sprinting figure)
    sprite.ellipse(0, 0, zSize * 0.7, zSize * 0.25);
    sprite.fill({ color: 0x000000, alpha: 0.25 });

    // Emaciated legs (thin, bent backward)
    sprite.moveTo(-zSize * 0.6, -zSize * 0.5)
      .lineTo(-zSize * 1.1, -zSize * 0.7)
      .lineTo(-zSize * 1.0, -zSize * 0.4);
    sprite.moveTo(-zSize * 0.6, zSize * 0.5)
      .lineTo(-zSize * 1.1, zSize * 0.6)
      .lineTo(-zSize * 0.9, zSize * 0.3);
    sprite.stroke({ color, width: 2.5 });

    // Lean body (aggressive wedge — hunched forward)
    sprite.moveTo(zSize * 0.3, -zSize * stretch * 0.3);
    sprite.lineTo(zSize * 0.8, -zSize * 0.15);
    sprite.lineTo(zSize * 0.6, zSize * stretch * 0.3);
    sprite.lineTo(-zSize * 0.7, zSize * stretch * 0.4);
    sprite.lineTo(-zSize * 0.8, -zSize * 0.1);
    sprite.lineTo(-zSize * 0.3, -zSize * stretch * 0.4);
    sprite.closePath();
    sprite.fill(color);

    // Exposed spine ridge (bone bumps along back)
    for (let i = 0; i < 5; i++) {
      const sx = -zSize * 0.4 + i * (zSize * 0.25);
      sprite.circle(sx, 0, 1.5);
    }
    sprite.fill({ color: ZOMBIE_BONE_COLOR, alpha: 0.5 });

    // Outline
    sprite.moveTo(zSize * 0.3, -zSize * stretch * 0.3);
    sprite.lineTo(zSize * 0.8, -zSize * 0.15);
    sprite.lineTo(zSize * 0.6, zSize * stretch * 0.3);
    sprite.lineTo(-zSize * 0.7, zSize * stretch * 0.4);
    sprite.lineTo(-zSize * 0.8, -zSize * 0.1);
    sprite.lineTo(-zSize * 0.3, -zSize * stretch * 0.4);
    sprite.closePath();
    sprite.stroke({ color: accent, width: 2 });

    // Extended claws (longer, sharper — bone-colored talons)
    const clawBase = zSize * 0.8;
    // Upper claw set
    sprite.moveTo(clawBase, -5).lineTo(clawBase + 10, -9).lineTo(clawBase + 4, -3);
    sprite.fill(ZOMBIE_BONE_COLOR);
    sprite.moveTo(clawBase, -2).lineTo(clawBase + 11, -3).lineTo(clawBase + 5, 0);
    sprite.fill(ZOMBIE_BONE_COLOR);
    // Lower claw set
    sprite.moveTo(clawBase - 1, 1).lineTo(clawBase + 9, 2).lineTo(clawBase + 3, 4);
    sprite.fill(ZOMBIE_BONE_COLOR);
    sprite.moveTo(clawBase - 3, 4).lineTo(clawBase + 7, 7).lineTo(clawBase + 1, 6);
    sprite.fill(ZOMBIE_BONE_COLOR);
    // Claw outlines
    sprite.moveTo(clawBase, -5).lineTo(clawBase + 10, -9);
    sprite.moveTo(clawBase, -2).lineTo(clawBase + 11, -3);
    sprite.moveTo(clawBase - 1, 1).lineTo(clawBase + 9, 2);
    sprite.moveTo(clawBase - 3, 4).lineTo(clawBase + 7, 7);
    sprite.stroke({ color: accent, width: 0.8, alpha: 0.5 });

    // Torn flesh / slash marks
    sprite.moveTo(-4, -6).lineTo(5, 2);
    sprite.moveTo(-2, -9).lineTo(6, -2);
    sprite.moveTo(-5, -1).lineTo(2, 6);
    sprite.stroke({ color: 0x220a00, width: 1.5, alpha: 0.5 });

    // Exposed tendons on arms (thin red lines)
    sprite.moveTo(zSize * 0.5, -4).lineTo(clawBase + 2, -5);
    sprite.moveTo(zSize * 0.4, 3).lineTo(clawBase, 4);
    sprite.stroke({ color: 0x661111, width: 0.8, alpha: 0.5 });

    // Sunken eye sockets (deeper, darker)
    sprite.circle(-3, -4, 3);
    sprite.circle(3, -4, 3);
    sprite.fill({ color: 0x080400, alpha: 0.8 });

    // Fierce glowing eyes (blazing, predatory — +50% radius, +0.2 alpha #356)
    sprite.circle(-3, -4, 5.5);
    sprite.circle(3, -4, 5.5);
    sprite.fill({ color: eyeColor, alpha: 0.45 }); // ambient glow
    sprite.circle(-3, -4, 3.8);
    sprite.circle(3, -4, 3.8);
    sprite.fill({ color: eyeColor, alpha: 0.7 });
    sprite.circle(-3, -4, 2.3);
    sprite.circle(3, -4, 2.3);
    sprite.fill(eyeColor);

    // Speed lines trailing behind (6 lines, longer + brighter #356)
    sprite.moveTo(-zSize - 4, -7).lineTo(-zSize - 20, -7);
    sprite.moveTo(-zSize - 3, -3).lineTo(-zSize - 18, -3);
    sprite.moveTo(-zSize - 2, 0).lineTo(-zSize - 16, 0);
    sprite.moveTo(-zSize - 3, 3).lineTo(-zSize - 19, 3);
    sprite.moveTo(-zSize - 5, 6).lineTo(-zSize - 17, 6);
    sprite.moveTo(-zSize - 4, 9).lineTo(-zSize - 14, 9);
    sprite.stroke({ color, alpha: 0.45, width: 1.8 });
  }

  /** Tank: hulking mutant, exposed muscle mass, bone armor plates, heavy scars, HP bar. */
  private drawTank(sprite: Graphics, entity: number, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['tank'] ?? 0x140828;
    const eyeColor = ZOMBIE_EYE_COLORS['tank'] ?? 0xff0808;
    const h = zSize * 1.2;
    const w = zSize * 1.4;

    // Idle sway: slow heavy breathing oscillation
    if (!REDUCED_MOTION) {
      const breathe = Math.sin(performance.now() * 0.002) * 0.03;
      sprite.rotation += breathe;
    }

    // Drop shadow (large, imposing)
    sprite.ellipse(0, h * 0.5, w * 0.95, h * 0.35);
    sprite.fill({ color: 0x000000, alpha: 0.35 });

    // Massive arms (thick, muscular, reaching forward)
    sprite.ellipse(w + 6, -7, 10, 5);
    sprite.ellipse(w + 8, 6, 9, 5.5);
    sprite.fill(color);
    // Exposed muscle fibers on arms
    sprite.moveTo(w + 1, -8).lineTo(w + 10, -6);
    sprite.moveTo(w + 2, -6).lineTo(w + 9, -4);
    sprite.moveTo(w + 3, 4).lineTo(w + 11, 6);
    sprite.moveTo(w + 2, 7).lineTo(w + 10, 9);
    sprite.stroke({ color: 0x4a1838, width: 1, alpha: 0.4 });
    // Fist details
    sprite.circle(w + 14, -7, 4);
    sprite.circle(w + 15, 6, 3.5);
    sprite.fill(color);
    sprite.circle(w + 14, -7, 4);
    sprite.circle(w + 15, 6, 3.5);
    sprite.stroke({ color: accent, width: 1.5 });

    // Massive body (hunched trapezoid — wider shoulders, narrower waist)
    sprite.moveTo(-w * 0.85, -h * 1.05);
    sprite.lineTo(w, -h);
    sprite.lineTo(w * 0.75, h);
    sprite.lineTo(-w * 0.6, h * 0.95);
    sprite.closePath();
    sprite.fill(color);

    // Exposed muscle tissue (reddish patches showing through skin)
    sprite.ellipse(w * 0.2, -h * 0.3, 5, 3);
    sprite.ellipse(-w * 0.3, h * 0.2, 4, 2.5);
    sprite.fill({ color: 0x5a1828, alpha: 0.45 });

    // Bone armor plates (shoulder pads — lighter fill for visibility #356)
    sprite.moveTo(-w - 4, -h + 2).lineTo(-w - 10, 0).lineTo(-w - 4, h - 2);
    sprite.closePath();
    sprite.fill(0x4a2868);
    sprite.moveTo(w, -h + 3).lineTo(w + 8, 0).lineTo(w, h - 3);
    sprite.closePath();
    sprite.fill(0x4a2868);
    // Plate ridges / bone texture
    sprite.moveTo(-w - 7, -h * 0.4).lineTo(-w - 5, h * 0.3);
    sprite.moveTo(w + 3, -h * 0.3).lineTo(w + 5, h * 0.2);
    sprite.stroke({ color: 0x9a78b0, width: 1.2, alpha: 0.5 });
    // Armor outline (bright edge for silhouette #356)
    sprite.moveTo(-w - 4, -h + 2).lineTo(-w - 10, 0).lineTo(-w - 4, h - 2).closePath();
    sprite.stroke({ color: 0x7a58a0, width: 1, alpha: 0.6 });
    sprite.moveTo(w, -h + 3).lineTo(w + 8, 0).lineTo(w, h - 3).closePath();
    sprite.stroke({ color: 0x7a58a0, width: 1, alpha: 0.6 });

    // Heavy outline
    sprite.moveTo(-w * 0.85, -h * 1.05);
    sprite.lineTo(w, -h);
    sprite.lineTo(w * 0.75, h);
    sprite.lineTo(-w * 0.6, h * 0.95);
    sprite.closePath();
    sprite.stroke({ color: accent, width: 3 });

    // Deep scars (crossing the body)
    sprite.moveTo(-w * 0.5, -h + 5).lineTo(w * 0.4, h - 4);
    sprite.moveTo(-w * 0.2, h - 5).lineTo(w * 0.5, -h + 6);
    sprite.moveTo(-w * 0.4, -h * 0.2).lineTo(w * 0.3, h * 0.3);
    sprite.stroke({ color: 0x1a0620, width: 2.5, alpha: 0.5 });

    // Exposed bone patches (rib cage showing through)
    for (let i = -1; i <= 1; i++) {
      sprite.moveTo(-w * 0.3, i * 4).quadraticCurveTo(0, i * 4 - 2, w * 0.2, i * 4);
    }
    sprite.stroke({ color: ZOMBIE_BONE_COLOR, width: 1.5, alpha: 0.35 });

    // Sunken eye sockets (deep, cavernous)
    sprite.circle(-7, -7, 5);
    sprite.circle(7, -7, 5);
    sprite.fill({ color: 0x060006, alpha: 0.8 });

    // Menacing red eyes (large, burning — +50% radius, +0.2 alpha #356)
    sprite.circle(-7, -7, 8);
    sprite.circle(7, -7, 8);
    sprite.fill({ color: eyeColor, alpha: 0.35 }); // wide glow
    sprite.circle(-7, -7, 6);
    sprite.circle(7, -7, 6);
    sprite.fill({ color: eyeColor, alpha: 0.6 });
    sprite.circle(-7, -7, 3.8);
    sprite.circle(7, -7, 3.8);
    sprite.fill(eyeColor);

    // HP bar below (wider for tank)
    this.drawHpBar(sprite, entity, TANK_HP_BAR_WIDTH, TANK_HP_BAR_HEIGHT, TANK_HP_BAR_OFFSET_Y, 0x333333);
  }

  /** Brute boss: massive mutant, grotesque musculature, bone armor, ground-shaking presence. */
  private drawBrute(sprite: Graphics, entity: number, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['brute'] ?? 0x2a0606;
    const eyeColor = ZOMBIE_EYE_COLORS['brute'] ?? 0xff3300;
    const h = zSize * 1.3;
    const w = zSize * 1.5;
    const visual = this.bossVisuals.get(entity);
    const now = performance.now();

    // Enrage glow (pulsing, more intense)
    if (visual?.enraged) {
      const pulse = 0.25 + 0.35 * Math.sin(now * 0.006);
      sprite.circle(0, 0, w + 16);
      sprite.fill({ color: 0xff2200, alpha: pulse });
      sprite.circle(0, 0, w + 8);
      sprite.fill({ color: 0xff4400, alpha: pulse * 0.5 });
    }

    // Slam windup indicator
    if (visual?.telegraph?.kind === 'slam') {
      const progress = visual.telegraph.progress;
      const indicatorR = visual.telegraph.radius * progress;
      sprite.circle(0, 0, indicatorR);
      sprite.stroke({ color: 0xff4400, width: 2.5, alpha: 0.4 + progress * 0.3 });
      sprite.circle(0, 0, indicatorR * 0.7);
      sprite.stroke({ color: 0xff6600, width: 1.5, alpha: 0.2 + progress * 0.2 });
    }

    // Drop shadow (massive)
    sprite.ellipse(0, h * 0.45, w * 1.0, h * 0.35);
    sprite.fill({ color: 0x000000, alpha: 0.4 });

    // Massive arms (gorilla-like, dragging along ground)
    sprite.ellipse(w + 8, -9, 12, 6);
    sprite.ellipse(w + 10, 8, 11, 6.5);
    sprite.fill(color);
    // Exposed muscle fibers
    sprite.moveTo(w + 2, -10).lineTo(w + 14, -8);
    sprite.moveTo(w + 3, -7).lineTo(w + 12, -5);
    sprite.moveTo(w + 4, 5).lineTo(w + 14, 8);
    sprite.moveTo(w + 3, 9).lineTo(w + 13, 11);
    sprite.stroke({ color: 0x6a1818, width: 1, alpha: 0.4 });
    // Massive fists
    sprite.circle(w + 18, -9, 6);
    sprite.circle(w + 19, 8, 5.5);
    sprite.fill(color);
    sprite.circle(w + 18, -9, 6);
    sprite.circle(w + 19, 8, 5.5);
    sprite.stroke({ color: accent, width: 2 });
    // Knuckle details
    sprite.circle(w + 20, -11, 1.5);
    sprite.circle(w + 21, -8, 1.5);
    sprite.circle(w + 21, 6, 1.5);
    sprite.circle(w + 20, 9, 1.5);
    sprite.fill({ color: ZOMBIE_BONE_COLOR, alpha: 0.5 });

    // Massive hunched body
    sprite.moveTo(-w, -h * 1.1);
    sprite.lineTo(w * 0.95, -h);
    sprite.lineTo(w * 0.8, h);
    sprite.lineTo(-w * 0.7, h * 0.95);
    sprite.closePath();
    sprite.fill(color);

    // Exposed muscle mass (bulging areas)
    sprite.ellipse(w * 0.3, -h * 0.4, 6, 4);
    sprite.ellipse(-w * 0.4, h * 0.2, 5, 3);
    sprite.fill({ color: 0x5a1010, alpha: 0.4 });

    // Shoulder armor / bone growths (jagged, organic)
    sprite.moveTo(-w - 5, -h + 3)
      .lineTo(-w - 14, -h * 0.3)
      .lineTo(-w - 8, 0)
      .lineTo(-w - 12, h * 0.3)
      .lineTo(-w - 5, h - 3);
    sprite.closePath();
    sprite.fill(0x3a1010);
    sprite.moveTo(w - 1, -h + 4)
      .lineTo(w + 10, -h * 0.2)
      .lineTo(w + 6, 0)
      .lineTo(w + 8, h * 0.2)
      .lineTo(w - 1, h - 4);
    sprite.closePath();
    sprite.fill(0x3a1010);

    // Heavy outline
    sprite.moveTo(-w, -h * 1.1);
    sprite.lineTo(w * 0.95, -h);
    sprite.lineTo(w * 0.8, h);
    sprite.lineTo(-w * 0.7, h * 0.95);
    sprite.closePath();
    sprite.stroke({ color: accent, width: 3.5 });

    // Deep scars (thicker, angrier)
    sprite.moveTo(-w * 0.6, -h + 7).lineTo(w * 0.4, h - 5);
    sprite.moveTo(-w * 0.3, h - 7).lineTo(w * 0.6, -h + 8);
    sprite.moveTo(-w * 0.1, -h + 9).lineTo(w * 0.3, -2);
    sprite.stroke({ color: 0x1a0404, width: 3, alpha: 0.5 });

    // Deep eye sockets
    sprite.circle(-9, -9, 6);
    sprite.circle(9, -9, 6);
    sprite.fill({ color: 0x0a0000, alpha: 0.8 });

    // Burning eyes
    sprite.circle(-9, -9, 5);
    sprite.circle(9, -9, 5);
    sprite.fill({ color: eyeColor, alpha: 0.45 });
    sprite.circle(-9, -9, 3);
    sprite.circle(9, -9, 3);
    sprite.fill(eyeColor);

    // Boss HP bar
    this.drawHpBar(sprite, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, BOSS_HP_BAR_OFFSET_Y, 0x444444);
  }

  /** Necromancer boss: sinister hooded wraith, skull face, void aura, floating. */
  private drawNecromancer(sprite: Graphics, alphaHost: { alpha: number }, entity: number, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['necromancer'] ?? 0x100420;
    const eyeColor = ZOMBIE_EYE_COLORS['necromancer'] ?? 0xbb33ff;
    const h = zSize * 1.15;
    const w = zSize * 0.95;
    const now = performance.now();
    const visual = this.bossVisuals.get(entity);

    // Floating bob
    const bobY = Math.sin(now * 0.003) * 4;

    // Void aura (dark, pulsing, layered)
    const auraPulse = 0.12 + 0.08 * Math.sin(now * 0.005);
    sprite.circle(0, bobY, w + 16);
    sprite.fill({ color: 0x5511aa, alpha: auraPulse });
    sprite.circle(0, bobY, w + 10);
    sprite.fill({ color: 0x7722cc, alpha: auraPulse * 0.7 });
    sprite.circle(0, bobY, w + 5);
    sprite.fill({ color: 0x9933dd, alpha: auraPulse * 0.4 });

    // Phase shift fade effect (replaces the accumulated alpha on purpose —
    // the caller re-applies the fog fade afterwards, same as before)
    this.applyNecromancerPhaseAlpha(alphaHost, entity);

    // Drop shadow (smaller — floating)
    sprite.ellipse(0, h * 0.7, w * 0.5, h * 0.15);
    sprite.fill({ color: 0x000000, alpha: 0.2 });

    // Tattered robe (wider at bottom, ragged edges)
    sprite.moveTo(-w * 0.45, bobY - h);
    sprite.lineTo(w * 0.45, bobY - h);
    sprite.lineTo(w * 0.95, bobY + h);
    // Ragged bottom edge
    sprite.lineTo(w * 0.7, bobY + h - 2);
    sprite.lineTo(w * 0.5, bobY + h + 1);
    sprite.lineTo(w * 0.2, bobY + h - 1);
    sprite.lineTo(-w * 0.1, bobY + h + 2);
    sprite.lineTo(-w * 0.4, bobY + h - 1);
    sprite.lineTo(-w * 0.7, bobY + h + 1);
    sprite.lineTo(-w * 0.95, bobY + h);
    sprite.closePath();
    sprite.fill(color);

    // Hood (darker, deeper, more ominous)
    sprite.ellipse(0, bobY - h + 3, w * 0.6, h * 0.55);
    sprite.fill(accent);
    // Hood shadow inside
    sprite.ellipse(0, bobY - h + 5, w * 0.45, h * 0.4);
    sprite.fill({ color: 0x050005, alpha: 0.6 });

    // Robe outline
    sprite.moveTo(-w * 0.45, bobY - h);
    sprite.lineTo(w * 0.45, bobY - h);
    sprite.lineTo(w * 0.95, bobY + h);
    sprite.lineTo(-w * 0.95, bobY + h);
    sprite.closePath();
    sprite.stroke({ color: accent, width: 2.5 });

    // Rune markings (more elaborate, pulsing)
    const runeAlpha = 0.25 + 0.2 * Math.sin(now * 0.004);
    // Vertical rune lines
    sprite.moveTo(-w * 0.25, bobY - h * 0.3).lineTo(-w * 0.08, bobY + h * 0.4);
    sprite.moveTo(w * 0.25, bobY - h * 0.2).lineTo(w * 0.08, bobY + h * 0.5);
    // Horizontal rune band
    sprite.moveTo(-w * 0.5, bobY).lineTo(w * 0.5, bobY);
    // Arcane symbol (small diamond on chest)
    sprite.moveTo(0, bobY - h * 0.15);
    sprite.lineTo(w * 0.1, bobY);
    sprite.lineTo(0, bobY + h * 0.15);
    sprite.lineTo(-w * 0.1, bobY);
    sprite.closePath();
    sprite.stroke({ color: eyeColor, width: 1, alpha: runeAlpha });

    // Skeletal hands reaching out (bony fingers)
    sprite.ellipse(w * 0.75, bobY + h * 0.1, 5, 3);
    sprite.ellipse(-w * 0.75, bobY + h * 0.15, 5, 3);
    sprite.fill(ZOMBIE_BONE_COLOR);
    // Finger bones
    sprite.moveTo(w * 0.8, bobY + h * 0.08).lineTo(w * 0.85 + 4, bobY + h * 0.05);
    sprite.moveTo(w * 0.8, bobY + h * 0.1).lineTo(w * 0.85 + 5, bobY + h * 0.1);
    sprite.moveTo(w * 0.8, bobY + h * 0.12).lineTo(w * 0.85 + 4, bobY + h * 0.15);
    sprite.stroke({ color: ZOMBIE_BONE_COLOR, width: 0.8, alpha: 0.6 });

    // Skull face inside hood (bone-colored)
    sprite.circle(0, bobY - h + 7, 5);
    sprite.fill({ color: ZOMBIE_BONE_COLOR, alpha: 0.3 });
    // Nose hole
    sprite.moveTo(-1, bobY - h + 8).lineTo(0, bobY - h + 10).lineTo(1, bobY - h + 8);
    sprite.fill({ color: 0x050005, alpha: 0.5 });

    // Deep eye sockets in skull
    sprite.circle(-4, bobY - h + 6, 3.5);
    sprite.circle(4, bobY - h + 6, 3.5);
    sprite.fill({ color: 0x050005, alpha: 0.85 });

    // Glowing void eyes
    sprite.circle(-4, bobY - h + 6, 3);
    sprite.circle(4, bobY - h + 6, 3);
    sprite.fill({ color: eyeColor, alpha: 0.5 });
    sprite.circle(-4, bobY - h + 6, 1.8);
    sprite.circle(4, bobY - h + 6, 1.8);
    sprite.fill(eyeColor);

    // Summon ground circle effect (more elaborate)
    if (visual?.aiPhase === 'SUMMON') {
      const summonPulse = 0.3 + 0.3 * Math.sin(now * 0.01);
      sprite.circle(0, 0, 60);
      sprite.stroke({ color: 0xbb33ff, width: 2, alpha: summonPulse });
      sprite.circle(0, 0, 45);
      sprite.stroke({ color: 0x8822cc, width: 1.5, alpha: summonPulse * 0.7 });
      sprite.circle(0, 0, 30);
      sprite.stroke({ color: 0x5511aa, width: 1, alpha: summonPulse * 0.4 });
    }

    // Boss HP bar (follows the floating bob)
    this.drawHpBar(sprite, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, BOSS_HP_BAR_OFFSET_Y + bobY, 0x444444);
  }

  /** Exploding: grotesquely bloated infected body, boils, bile drips, toxic glow, jitter. */
  private drawExploding(sprite: Graphics, zSize: number, color: number, distToPlayer = 999): void {
    const accent = ZOMBIE_ACCENTS['exploding'] ?? 0x051e0e;
    const eyeColor = ZOMBIE_EYE_COLORS['exploding'] ?? 0x44ff44;
    const now = performance.now();
    // Faster + brighter pulsing when < 150px to player (#356)
    const pulseSpeed = distToPlayer < 150 ? 0.02 : 0.008;
    const pulseBase = distToPlayer < 150 ? 0.6 : 0.5;
    const pulse = pulseBase + (1 - pulseBase) * Math.sin(now * pulseSpeed);
    const bloat = zSize + 4;

    // Unstable jitter (more violent trembling)
    const jitterX = (Math.sin(now * 0.023) + Math.sin(now * 0.037)) * 1.8;
    const jitterY = (Math.cos(now * 0.019) + Math.cos(now * 0.041)) * 1.8;

    // Outer danger glow (radioactive haze)
    sprite.circle(jitterX, jitterY, bloat + 10);
    sprite.fill({ color: 0x11ff11, alpha: pulse * 0.15 });
    sprite.circle(jitterX, jitterY, bloat + 5);
    sprite.fill({ color: 0x0acc0a, alpha: pulse * 0.12 });

    // Stumpy legs (barely visible under bloated mass)
    sprite.ellipse(jitterX - bloat * 0.3, jitterY + bloat * 0.7, 3, 4);
    sprite.ellipse(jitterX + bloat * 0.3, jitterY + bloat * 0.7, 3, 4);
    sprite.fill(color);

    // Bloated body (irregular polygon — wobbling pustule-like)
    const segments = 12;
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wobble = 1 + 0.12 * Math.sin(now * 0.006 + i * 1.3);
      const r = bloat * wobble;
      const px = jitterX + Math.cos(angle) * r;
      const py = jitterY + Math.sin(angle) * r;
      if (i === 0) {
        sprite.moveTo(px, py);
      } else {
        sprite.lineTo(px, py);
      }
    }
    sprite.closePath();
    sprite.fill(color);

    // Distended belly (lighter patch, stretched skin)
    sprite.ellipse(jitterX, jitterY + 2, bloat * 0.6, bloat * 0.5);
    sprite.fill({ color: 0x0f5530, alpha: 0.3 });

    // Boils / pustules (multiple, varying sizes, pulsing)
    sprite.circle(jitterX + bloat * 0.45, jitterY - bloat * 0.25, 4);
    sprite.circle(jitterX - bloat * 0.35, jitterY + bloat * 0.35, 3.5);
    sprite.circle(jitterX + bloat * 0.15, jitterY + bloat * 0.5, 3);
    sprite.circle(jitterX - bloat * 0.5, jitterY - bloat * 0.1, 2.5);
    sprite.fill({ color: 0x22bb22, alpha: 0.35 + pulse * 0.25 });
    // Boil highlights (bright spot on each)
    sprite.circle(jitterX + bloat * 0.45, jitterY - bloat * 0.28, 1.5);
    sprite.circle(jitterX - bloat * 0.35, jitterY + bloat * 0.32, 1.2);
    sprite.fill({ color: 0x55ff55, alpha: 0.25 + pulse * 0.2 });

    // Bile drip (thin lines hanging from body bottom)
    const dripPhase = now * 0.003;
    const dripLen = 3 + Math.sin(dripPhase) * 2;
    sprite.moveTo(jitterX - 3, jitterY + bloat * 0.8).lineTo(jitterX - 4, jitterY + bloat * 0.8 + dripLen);
    sprite.moveTo(jitterX + 2, jitterY + bloat * 0.7).lineTo(jitterX + 1, jitterY + bloat * 0.7 + dripLen + 1);
    sprite.stroke({ color: 0x33cc33, width: 1.5, alpha: 0.4 });

    // Toxic veins through body (pulsing)
    const crackGlow = 0.4 + pulse * 0.6;
    sprite.moveTo(jitterX - 5, jitterY - bloat + 3)
      .lineTo(jitterX - 2, jitterY - 2)
      .lineTo(jitterX - 6, jitterY + bloat - 4);
    sprite.moveTo(jitterX + 4, jitterY - bloat + 4)
      .lineTo(jitterX + 1, jitterY + 3)
      .lineTo(jitterX + 5, jitterY + bloat - 3);
    sprite.moveTo(jitterX - bloat + 3, jitterY - 2)
      .lineTo(jitterX + 1, jitterY + 1)
      .lineTo(jitterX + bloat - 3, jitterY - 1);
    sprite.moveTo(jitterX - 2, jitterY - 2).lineTo(jitterX - 7, jitterY - 5);
    sprite.moveTo(jitterX + 1, jitterY + 3).lineTo(jitterX + 6, jitterY + 7);
    sprite.stroke({ color: 0x33ee33, width: 1.5, alpha: crackGlow });

    // Outline
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wobble = 1 + 0.12 * Math.sin(now * 0.006 + i * 1.3);
      const r = bloat * wobble;
      const px = jitterX + Math.cos(angle) * r;
      const py = jitterY + Math.sin(angle) * r;
      if (i === 0) {
        sprite.moveTo(px, py);
      } else {
        sprite.lineTo(px, py);
      }
    }
    sprite.closePath();
    sprite.stroke({ color: accent, width: 2.5 });

    // Eye sockets (single cyclopean eye or two asymmetric)
    sprite.circle(jitterX - 4, jitterY - 5, 3.5);
    sprite.circle(jitterX + 3, jitterY - 4, 3);
    sprite.fill({ color: 0x001a00, alpha: 0.75 });

    // Glowing eyes (toxic green, pulsing — +50% radius, +0.2 alpha #356)
    sprite.circle(jitterX - 4, jitterY - 5, 6);
    sprite.circle(jitterX + 3, jitterY - 4, 5);
    sprite.fill({ color: eyeColor, alpha: 0.45 + pulse * 0.3 }); // ambient glow
    sprite.circle(jitterX - 4, jitterY - 5, 4.5);
    sprite.circle(jitterX + 3, jitterY - 4, 3.8);
    sprite.fill({ color: eyeColor, alpha: 0.7 + pulse * 0.3 });
    sprite.circle(jitterX - 4, jitterY - 5, 2.7);
    sprite.circle(jitterX + 3, jitterY - 4, 2.3);
    sprite.fill(eyeColor);
  }

  /** Hive Mind mega-boss: vast psionic entity, tentacle appendages, pulsing core, phase-reactive glow. */
  private drawHivemind(sprite: Graphics, entity: number, zSize: number, _color: number): void {
    const now = performance.now();
    const visual = this.bossVisuals.get(entity);

    // Phase-based color scheme
    const phase = visual?.hivemindPhase ?? 1;
    const bodyColor = phase === 3 ? 0x3d0a0a : phase === 2 ? 0x1a0a3a : 0x2a0a3a;
    const coreColor = phase === 3 ? 0xff3060 : phase === 2 ? 0xcc44ff : 0x9b30ff;
    const glowColor = phase === 3 ? 0xff1040 : phase === 2 ? 0xaa22ee : 0x7722cc;
    const eyeColor = phase === 3 ? 0xff6060 : 0xff8844;

    // Pulse timing + glow escalation per phase (+30 % / +60 % radius, pulse ×1.5 / ×2)
    const pulseSpeed = 0.006 * (phase === 3 ? 2 : phase === 2 ? 1.5 : 1);
    const glowScale = phase === 3 ? 1.6 : phase === 2 ? 1.3 : 1;
    const pulse = 0.5 + 0.5 * Math.sin(now * pulseSpeed);

    // Outer ambient glow (layered, pulsing)
    const glowR = (zSize + 18 + pulse * 8) * glowScale;
    sprite.circle(0, 0, glowR);
    sprite.fill({ color: glowColor, alpha: 0.15 + pulse * 0.1 });
    sprite.circle(0, 0, (zSize + 10) * glowScale);
    sprite.fill({ color: glowColor, alpha: 0.1 + pulse * 0.08 });

    // Drop shadow
    sprite.ellipse(0, zSize * 0.5, zSize * 1.0, zSize * 0.35);
    sprite.fill({ color: 0x000000, alpha: 0.4 });

    // 6 tentacle appendages radiating outward
    const tentacleCount = 6;
    for (let i = 0; i < tentacleCount; i++) {
      const angle = (i / tentacleCount) * Math.PI * 2;
      const tentLen = zSize * 1.1 + Math.sin(now * 0.004 + i * 1.1) * 6;
      const tentW = zSize * 0.18;
      const tx = Math.cos(angle);
      const ty = Math.sin(angle);
      const cx = tx * tentLen;
      const cy = ty * tentLen;
      // Tentacle body
      const perpX = -ty * tentW;
      const perpY = tx * tentW;
      sprite.moveTo(perpX, perpY);
      sprite.lineTo(cx + perpX * 0.3, cy + perpY * 0.3);
      sprite.lineTo(cx, cy);
      sprite.lineTo(cx - perpX * 0.3, cy - perpY * 0.3);
      sprite.lineTo(-perpX, -perpY);
      sprite.closePath();
      sprite.fill({ color: bodyColor, alpha: 0.9 });
      sprite.moveTo(perpX, perpY);
      sprite.lineTo(cx + perpX * 0.3, cy + perpY * 0.3);
      sprite.lineTo(cx, cy);
      sprite.lineTo(cx - perpX * 0.3, cy - perpY * 0.3);
      sprite.lineTo(-perpX, -perpY);
      sprite.closePath();
      sprite.stroke({ color: glowColor, width: 1, alpha: 0.4 + pulse * 0.2 });
      // Tentacle tip glow
      sprite.circle(cx, cy, tentW * 0.5);
      sprite.fill({ color: coreColor, alpha: 0.5 + pulse * 0.3 });
    }

    // Main body (dark purple irregular mass)
    const segments = 10;
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wobble = 1 + 0.08 * Math.sin(now * 0.005 + i * 0.9);
      const r = zSize * wobble;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) sprite.moveTo(px, py);
      else sprite.lineTo(px, py);
    }
    sprite.closePath();
    sprite.fill(bodyColor);

    // Body outline
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wobble = 1 + 0.08 * Math.sin(now * 0.005 + i * 0.9);
      const r = zSize * wobble;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) sprite.moveTo(px, py);
      else sprite.lineTo(px, py);
    }
    sprite.closePath();
    sprite.stroke({ color: glowColor, width: 2.5, alpha: 0.6 });

    // Psionic vein lines across the body
    const veinAlpha = 0.35 + pulse * 0.25;
    sprite.moveTo(-zSize * 0.6, -zSize * 0.4).lineTo(-zSize * 0.1, 0).lineTo(-zSize * 0.5, zSize * 0.5);
    sprite.moveTo(zSize * 0.5, -zSize * 0.3).lineTo(zSize * 0.2, zSize * 0.1).lineTo(zSize * 0.6, zSize * 0.4);
    sprite.moveTo(-zSize * 0.2, -zSize * 0.6).lineTo(0, -zSize * 0.2).lineTo(zSize * 0.3, -zSize * 0.5);
    sprite.stroke({ color: coreColor, width: 1.5, alpha: veinAlpha });

    // Glowing central core
    const coreR = zSize * 0.35;
    sprite.circle(0, 0, coreR + 4 + pulse * 5);
    sprite.fill({ color: coreColor, alpha: 0.25 + pulse * 0.2 });
    sprite.circle(0, 0, coreR);
    sprite.fill({ color: coreColor, alpha: 0.8 + pulse * 0.2 });
    sprite.circle(0, 0, coreR * 0.5);
    sprite.fill({ color: 0xffffff, alpha: 0.5 + pulse * 0.4 });

    // Two glowing eyes flanking the core
    const eyeY = -zSize * 0.15;
    const eyeX = zSize * 0.28;
    // Eye sockets
    sprite.circle(-eyeX, eyeY, 5);
    sprite.circle(eyeX, eyeY, 5);
    sprite.fill({ color: 0x0a0005, alpha: 0.85 });
    // Eye ambient glow
    sprite.circle(-eyeX, eyeY, 8);
    sprite.circle(eyeX, eyeY, 8);
    sprite.fill({ color: eyeColor, alpha: 0.4 + pulse * 0.2 });
    // Eye core
    sprite.circle(-eyeX, eyeY, 4.5);
    sprite.circle(eyeX, eyeY, 4.5);
    sprite.fill({ color: eyeColor, alpha: 0.8 });
    // Eye pupil
    sprite.circle(-eyeX, eyeY, 2.5);
    sprite.circle(eyeX, eyeY, 2.5);
    sprite.fill(eyeColor);

    // Phase indicator ring (phase 2: inner ring, phase 3: double ring)
    if (phase >= 2) {
      sprite.circle(0, 0, zSize * 0.85);
      sprite.stroke({ color: coreColor, width: 1.5, alpha: 0.4 + pulse * 0.3 });
    }
    if (phase >= 3) {
      sprite.circle(0, 0, zSize * 0.7);
      sprite.stroke({ color: 0xff4040, width: 1, alpha: 0.5 + pulse * 0.3 });
    }

    // Boss HP bar
    this.drawHpBar(sprite, entity, BOSS_HP_BAR_WIDTH, BOSS_HP_BAR_HEIGHT, zSize + 10, 0x444444);
  }

  /** Corrupted: cyber-enhanced zombie with pulsing purple glow, tech implants. */
  private drawCorrupted(sprite: Graphics, zSize: number, color: number): void {
    const accent = ZOMBIE_ACCENTS['corrupted'] ?? 0x150520;
    const eyeColor = ZOMBIE_EYE_COLORS['corrupted'] ?? 0xcc44ff;
    const now = performance.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

    // Outer glow (pulsing purple aura)
    sprite.circle(0, 0, zSize + 8);
    sprite.fill({ color: 0x9944ff, alpha: pulse * 0.12 });
    sprite.circle(0, 0, zSize + 4);
    sprite.fill({ color: 0x7733cc, alpha: pulse * 0.08 });

    // Drop shadow
    sprite.ellipse(0, zSize * 0.7, zSize * 0.8, zSize * 0.3);
    sprite.fill({ color: 0x000000, alpha: 0.3 });

    // Legs
    sprite.ellipse(-zSize * 0.3, zSize * 0.7, 3, 5);
    sprite.ellipse(zSize * 0.3, zSize * 0.7, 3, 5);
    sprite.fill(color);

    // Main body (angular, slightly larger than standard)
    const bodySize = zSize + 2;
    sprite.roundRect(-bodySize, -bodySize, bodySize * 2, bodySize * 2, 3);
    sprite.fill(color);

    // Tech implant plates (metallic patches)
    sprite.roundRect(-bodySize * 0.7, -bodySize * 0.5, bodySize * 0.5, bodySize * 0.6, 1);
    sprite.fill({ color: 0x3a3a4a, alpha: 0.7 });
    sprite.roundRect(bodySize * 0.2, -bodySize * 0.3, bodySize * 0.6, bodySize * 0.5, 1);
    sprite.fill({ color: 0x3a3a4a, alpha: 0.6 });

    // Circuit lines (glowing purple veins)
    const circuitGlow = 0.5 + pulse * 0.5;
    sprite.moveTo(-bodySize * 0.5, -bodySize * 0.8)
      .lineTo(-bodySize * 0.3, -bodySize * 0.2)
      .lineTo(-bodySize * 0.6, bodySize * 0.4);
    sprite.moveTo(bodySize * 0.4, -bodySize * 0.6)
      .lineTo(bodySize * 0.2, bodySize * 0.1)
      .lineTo(bodySize * 0.5, bodySize * 0.5);
    sprite.stroke({ color: 0x9944ff, width: 1.5, alpha: circuitGlow });

    // Core energy node (center chest, bright pulse)
    sprite.circle(0, -2, 3);
    sprite.fill({ color: 0xcc66ff, alpha: 0.6 + pulse * 0.4 });
    sprite.circle(0, -2, 1.5);
    sprite.fill({ color: 0xeeccff, alpha: 0.8 });

    // Outline
    sprite.roundRect(-bodySize, -bodySize, bodySize * 2, bodySize * 2, 3);
    sprite.stroke({ color: accent, width: 2.5 });

    // Eye sockets
    sprite.circle(-4, -bodySize * 0.4, 3);
    sprite.circle(4, -bodySize * 0.4, 3);
    sprite.fill({ color: 0x0a0020, alpha: 0.8 });

    // Glowing eyes (intense purple, pulsing)
    sprite.circle(-4, -bodySize * 0.4, 2.5);
    sprite.circle(4, -bodySize * 0.4, 2.5);
    sprite.fill({ color: eyeColor, alpha: 0.6 + pulse * 0.4 });
    sprite.circle(-4, -bodySize * 0.4, 1.2);
    sprite.circle(4, -bodySize * 0.4, 1.2);
    sprite.fill(eyeColor);
  }
}

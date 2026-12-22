/**
 * BossTelegraphRenderer — draws boss attack telegraphs on the ground in
 * world space, driven purely by BossVisual descriptors (SP: world query,
 * MP: snapshot). Color language:
 *   TELEGRAPH_PHYSICAL (orange) — slam impact zone
 *   TELEGRAPH_DANGER  (red)     — shockwave, charge lane
 *   TELEGRAPH_MAGIC   (violet)  — tentacles, summon, teleport implosion
 *
 * reduced-motion: the decals STAY (dodge fairness!) — only their animation
 * (marching chevrons, rotation, pulsing) freezes.
 */

import type { BossVisual, TelegraphVisual } from '@shared/game/systems/boss-visual-state';
import { Graphics } from 'pixi.js';


import {
  POISON_GLOW_COLOR,
  TELEGRAPH_DANGER,
  TELEGRAPH_MAGIC,
  TELEGRAPH_PHYSICAL,
} from './renderer-constants';

const SUMMON_DASHES = 12;
const SUMMON_RUNES = 6;
const CHARGE_CHEVRONS = 3;

export class BossTelegraphRenderer {
  readonly container: Graphics;
  private time = 0;
  private readonly reducedMotion: boolean;

  constructor() {
    this.container = new Graphics();
    this.container.cullable = true;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  update(dt: number, visuals: Iterable<BossVisual>): void {
    // Fairness: keep the danger zones visible, only freeze the animation
    if (!this.reducedMotion) {
      this.time += dt;
    }
    this.container.clear();

    for (const visual of visuals) {
      const telegraph = visual.telegraph;
      if (!telegraph) continue;

      switch (telegraph.kind) {
        case 'slam':
          this.drawImpactDisc(telegraph, TELEGRAPH_PHYSICAL);
          break;
        case 'shockwave':
          this.drawImpactDisc(telegraph, TELEGRAPH_DANGER);
          break;
        case 'charge':
          this.drawChargeLane(telegraph);
          break;
        case 'tentacle':
          this.drawTentaclePoints(telegraph);
          break;
        case 'summon':
          this.drawSummonCircle(telegraph);
          break;
        case 'teleport':
          this.drawTeleportWarning(telegraph);
          break;
      }
    }
  }

  /** Filled impact disc + contracting ring (slam/shockwave). */
  private drawImpactDisc(t: TelegraphVisual, color: number): void {
    this.container
      .circle(t.x, t.y, t.radius)
      .fill({ color, alpha: 0.1 + 0.25 * t.progress });
    this.container
      .circle(t.x, t.y, t.radius)
      .stroke({ width: 2, color, alpha: 0.5 });

    const ringRadius = t.radius * (1.4 - 0.4 * t.progress);
    this.container
      .circle(t.x, t.y, ringRadius)
      .stroke({ width: 3, color, alpha: 0.8 });
  }

  /** Red lane rectangle with marching chevrons (charge). */
  private drawChargeLane(t: TelegraphVisual): void {
    const dirX = t.dirX ?? 1;
    const dirY = t.dirY ?? 0;
    const length = t.length ?? 400;
    const halfWidth = (t.width ?? 60) / 2;
    const perpX = -dirY;
    const perpY = dirX;

    this.container
      .poly([
        t.x + perpX * halfWidth, t.y + perpY * halfWidth,
        t.x + perpX * halfWidth + dirX * length, t.y + perpY * halfWidth + dirY * length,
        t.x - perpX * halfWidth + dirX * length, t.y - perpY * halfWidth + dirY * length,
        t.x - perpX * halfWidth, t.y - perpY * halfWidth,
      ])
      .fill({ color: TELEGRAPH_DANGER, alpha: 0.08 + 0.17 * t.progress });
    this.container
      .moveTo(t.x + perpX * halfWidth, t.y + perpY * halfWidth)
      .lineTo(t.x + perpX * halfWidth + dirX * length, t.y + perpY * halfWidth + dirY * length)
      .stroke({ width: 2, color: TELEGRAPH_DANGER, alpha: 0.6 });
    this.container
      .moveTo(t.x - perpX * halfWidth, t.y - perpY * halfWidth)
      .lineTo(t.x - perpX * halfWidth + dirX * length, t.y - perpY * halfWidth + dirY * length)
      .stroke({ width: 2, color: TELEGRAPH_DANGER, alpha: 0.6 });

    // Chevrons marching along the lane toward the impact end
    const march = this.reducedMotion ? 0.5 : (this.time * 0.0006) % 1;
    const size = halfWidth * 0.6;
    for (let k = 0; k < CHARGE_CHEVRONS; k++) {
      const d = (((k + 1) / (CHARGE_CHEVRONS + 1) + march) % 1) * length;
      const cx = t.x + dirX * d;
      const cy = t.y + dirY * d;
      this.container
        .moveTo(cx - dirX * size * 0.6 + perpX * size, cy - dirY * size * 0.6 + perpY * size)
        .lineTo(cx + dirX * size * 0.6, cy + dirY * size * 0.6)
        .lineTo(cx - dirX * size * 0.6 - perpX * size, cy - dirY * size * 0.6 - perpY * size)
        .stroke({ width: 3, color: TELEGRAPH_DANGER, alpha: 0.65 });
    }
  }

  /** Pulsing circles + clockwise-filling progress arc per pending point (tentacles). */
  private drawTentaclePoints(t: TelegraphVisual): void {
    const points = t.points ?? [];
    for (const p of points) {
      const pulse = this.reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(this.time * 0.008 + p.x);

      this.container
        .circle(p.x, p.y, p.radius * pulse)
        .fill({ color: TELEGRAPH_MAGIC, alpha: 0.12 + 0.2 * t.progress });
      this.container
        .circle(p.x, p.y, p.radius)
        .stroke({ width: 2, color: TELEGRAPH_MAGIC, alpha: 0.55 });

      // Clockwise progress arc — full circle = tentacle emerges NOW
      if (t.progress > 0.01) {
        const arcRadius = p.radius + 5;
        const start = -Math.PI / 2;
        const end = start + Math.PI * 2 * Math.min(1, t.progress);
        this.container
          .moveTo(p.x + Math.cos(start) * arcRadius, p.y + Math.sin(start) * arcRadius)
          .arc(p.x, p.y, arcRadius, start, end)
          .stroke({ width: 3, color: TELEGRAPH_MAGIC, alpha: 0.9 });
      }
    }
  }

  /** Ring with rotating dash stroke + rune dots (necromancer summon). */
  private drawSummonCircle(t: TelegraphVisual): void {
    this.container
      .circle(t.x, t.y, t.radius)
      .stroke({ width: 2, color: TELEGRAPH_MAGIC, alpha: 0.5 });

    const spin = this.reducedMotion ? 0 : this.time * 0.002;
    for (let i = 0; i < SUMMON_DASHES; i++) {
      const a0 = spin + (i / SUMMON_DASHES) * Math.PI * 2;
      const a1 = a0 + ((Math.PI * 2) / SUMMON_DASHES) * 0.55;
      this.container
        .moveTo(t.x + Math.cos(a0) * t.radius, t.y + Math.sin(a0) * t.radius)
        .arc(t.x, t.y, t.radius, a0, a1)
        .stroke({ width: 3, color: TELEGRAPH_MAGIC, alpha: 0.35 + 0.4 * t.progress });
    }

    const runeRadius = t.radius * 0.75;
    for (let i = 0; i < SUMMON_RUNES; i++) {
      const a = (i / SUMMON_RUNES) * Math.PI * 2 + spin * 0.5;
      this.container
        .circle(t.x + Math.cos(a) * runeRadius, t.y + Math.sin(a) * runeRadius, 4)
        .fill({ color: TELEGRAPH_MAGIC, alpha: 0.4 + 0.5 * t.progress });
    }
  }

  /** Green poison warning + violet implosion ring (hivemind teleport). */
  private drawTeleportWarning(t: TelegraphVisual): void {
    this.container
      .circle(t.x, t.y, t.radius)
      .fill({ color: POISON_GLOW_COLOR, alpha: 0.1 + 0.15 * t.progress });
    this.container
      .circle(t.x, t.y, t.radius)
      .stroke({ width: 2, color: POISON_GLOW_COLOR, alpha: 0.6 });

    const implodeRadius = t.radius * 1.3 * (1 - t.progress) + 10;
    this.container
      .circle(t.x, t.y, implodeRadius)
      .stroke({ width: 3, color: TELEGRAPH_MAGIC, alpha: 0.5 + 0.4 * t.progress });
  }

  clear(): void {
    this.container.clear();
  }

  destroy(): void {
    this.container.destroy();
  }
}

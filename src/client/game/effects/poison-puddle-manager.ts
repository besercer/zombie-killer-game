/**
 * PoisonPuddleManager — tracks active poison puddles left by corrupted zombies.
 *
 * Each puddle damages the local player if they stand in it.
 * Visual rendering is handled by the PixiJS PoisonPuddleRenderer.
 */

import { HealthStore } from '@shared/game/components/health';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';

const PUDDLE_RADIUS = 64;
const PUDDLE_DURATION_MS = 6000;
const PUDDLE_DAMAGE_PER_SECOND = 6;
const PUDDLE_TICK_MS = 500; // damage tick every 500ms

interface PoisonPuddle {
  id: number;
  x: number;
  y: number;
  radius: number;
  remainingMs: number;
  damageTickTimer: number;
}

export interface PuddleSnapshot {
  id: number;
  x: number;
  y: number;
  radius: number;
  alpha: number; // 0–1, based on remaining lifetime
}

let nextId = 1;

export class PoisonPuddleManager {
  private readonly puddles: PoisonPuddle[] = [];
  private readonly world: World;
  private readonly playerId: number;

  constructor(world: World, playerId: number) {
    this.world = world;
    this.playerId = playerId;
  }

  spawn(x: number, y: number): void {
    this.puddles.push({
      id: nextId++,
      x,
      y,
      radius: PUDDLE_RADIUS,
      remainingMs: PUDDLE_DURATION_MS,
      damageTickTimer: PUDDLE_TICK_MS,
    });
  }

  update(dt: number): void {
    const playerTransform = TransformStore.get(this.playerId);
    const playerHealth = HealthStore.get(this.playerId);

    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i];
      if (!p) continue;

      p.remainingMs -= dt;
      if (p.remainingMs <= 0) {
        this.puddles.splice(i, 1);
        continue;
      }

      // Tick damage to player if in range
      if (playerTransform && playerHealth && playerHealth.current > 0) {
        const dx = playerTransform.x - p.x;
        const dy = playerTransform.y - p.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= p.radius * p.radius) {
          p.damageTickTimer -= dt;
          if (p.damageTickTimer <= 0) {
            p.damageTickTimer = PUDDLE_TICK_MS;
            const dmg = Math.round((PUDDLE_DAMAGE_PER_SECOND * PUDDLE_TICK_MS) / 1000);
            playerHealth.current = Math.max(0, playerHealth.current - dmg);
          }
        }
      }
    }
  }

  /** Snapshot for rendering — returns alpha per puddle based on remaining lifetime. */
  getSnapshots(): PuddleSnapshot[] {
    return this.puddles.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      radius: p.radius,
      alpha: Math.min(1, p.remainingMs / (PUDDLE_DURATION_MS * 0.4)), // fade last 40%
    }));
  }

  reset(): void {
    this.puddles.length = 0;
  }

  get activePuddleCount(): number {
    return this.puddles.length;
  }
}

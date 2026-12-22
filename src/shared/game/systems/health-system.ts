import type { EventBus } from '@shared/game/events/event-bus';

import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

/**
 * Ticks down i-frame and damage flash timers on all Health components.
 * Emits 'entity:died' via EventBus when an entity's HP first reaches 0.
 *
 * @see STORY-2.3
 */
export class HealthSystem extends System {
  readonly priority = 80; // After movement + collision
  private deadEntities = new Set<number>();
  private prevPlayerHp = new Map<number, number>();
  private prevPlayerShield = new Map<number, number>();

  constructor(private readonly eventBus?: EventBus) {
    super();
  }

  update(world: World, dt: number): void {
    for (const [entity, health] of world.query(HealthStore)) {
      // Tick down timers
      if (health.iFrameTimer > 0) {
        health.iFrameTimer = Math.max(0, health.iFrameTimer - dt);
      }
      if (health.damageFlashTimer > 0) {
        health.damageFlashTimer = Math.max(0, health.damageFlashTimer - dt);
      }

      // Check for death (only fire once per entity)
      if (health.current <= 0 && !this.deadEntities.has(entity)) {
        this.deadEntities.add(entity);
        this.eventBus?.emit('entity:died', { entityId: entity });
      }
    }

    // Detect player HP drops and emit player:damaged (SP parity with MP StateSync).
    // Shield loss counts as damage taken — otherwise a hit that armor absorbs
    // would produce no feedback at all (no flash, no shake, no hit sound).
    for (const [entity, health] of world.query(HealthStore, PlayerTagStore)) {
      const prevHp = this.prevPlayerHp.get(entity);
      const prevShield = this.prevPlayerShield.get(entity);
      const shield = health.shield ?? 0;
      if (prevHp !== undefined) {
        const lost = Math.max(0, prevHp - health.current)
          + Math.max(0, (prevShield ?? shield) - shield);
        if (lost > 0) {
          this.eventBus?.emit('player:damaged', { amount: lost });
        }
      }
      this.prevPlayerHp.set(entity, health.current);
      this.prevPlayerShield.set(entity, shield);
    }
  }

  /** Reset dead entity tracking (e.g., on game restart). */
  reset(): void {
    this.deadEntities.clear();
    this.prevPlayerHp.clear();
    this.prevPlayerShield.clear();
  }
}

/**
 * Apply damage to a Health component, respecting i-frames.
 *
 * A shield (armor pickup) soaks damage first and only the overflow reaches HP.
 * Returns the damage actually taken — shield absorption included, so a fully
 * absorbed hit still reads as a hit and not as an i-frame no-op (0).
 */
export function applyDamage(health: Health, amount: number): number {
  if (health.current <= 0) return 0;
  if (health.invulnerable === true) return 0;
  if (health.iFrameTimer > 0) return 0;

  health.iFrameTimer = health.iFrameDuration;
  health.damageFlashTimer = health.damageFlashDuration;

  let remaining = amount;
  const shield = health.shield ?? 0;
  let absorbed = 0;
  if (shield > 0) {
    absorbed = Math.min(shield, remaining);
    health.shield = shield - absorbed;
    remaining -= absorbed;
  }

  const actual = Math.min(health.current, remaining);
  health.current -= actual;

  return absorbed + actual;
}

/**
 * Grant shield points from an armor pickup, capped at `max`.
 * Returns the amount actually added (0 when already full).
 */
export function applyShield(health: Health, amount: number, max: number): number {
  const current = health.shield ?? 0;
  const granted = Math.min(max - current, amount);
  if (granted <= 0) {
    health.shieldMax = Math.max(health.shieldMax ?? 0, max);
    return 0;
  }
  health.shield = current + granted;
  health.shieldMax = Math.max(health.shieldMax ?? 0, max);
  return granted;
}

/**
 * Toggle permanent invulnerability for an entity (dev/tester god mode).
 * No-op when the entity has no Health component.
 */
export function setInvulnerable(world: World, entity: number, enabled: boolean): void {
  const health = world.getComponent(entity, HealthStore);
  if (health) health.invulnerable = enabled;
}

/**
 * Heal a Health component. Cannot exceed max HP.
 * Returns the actual amount healed.
 */
export function healHealth(health: Health, amount: number): number {
  const actual = Math.min(health.max - health.current, amount);
  health.current += actual;
  return actual;
}

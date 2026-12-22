import { TILE_SIZE } from '@shared/constants';
import type { EventBus } from '@shared/game/events/event-bus';

import { BarricadeStore } from '../components/barricade';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

/** Minimal input interface for barricade repair (E key check). */
interface BarricadeInput {
  isKeyDown(key: string): boolean;
}

/**
 * Barricade System — handles barricade damage, destruction, and player repair.
 *
 * Barricades are passable FLOOR tiles that slow entities crossing them (40% speed
 * reduction). This system tracks the destroyed/alive state transition via the
 * `Barricade.destroyed` flag and emits `barricade:stateChanged` whenever the
 * state changes (HP hits 0 → destroyed, or HP restored → alive).
 *
 * - Destruction and restoration are detected by comparing `currentHp` to the
 *   `destroyed` flag each tick (checkStateChanges).
 * - Player can repair by holding E key within interaction range.
 * - Shop "Repair All" sets HP directly; this system emits the event next tick.
 *
 * @see STORY-6.3
 */
export class BarricadeSystem extends System {
  readonly priority = 82; // After HealthSystem (80), before ZombieDeathSystem (85)

  constructor(
    private readonly input: BarricadeInput,
    private readonly repairRate: number,
    private readonly interactionRange: number,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    this.handleRepair(world, dt);
    this.checkStateChanges(world);
  }

  /**
   * Detect HP↔destroyed mismatches and emit barricade:stateChanged events.
   * Runs every tick so it catches both E-key repair and shop "Repair All" HP changes.
   */
  private checkStateChanges(world: World): void {
    for (const [entity, barricade] of world.query(BarricadeStore)) {
      const shouldBeDestroyed = barricade.currentHp <= 0;
      if (shouldBeDestroyed === barricade.destroyed) continue; // No change

      barricade.destroyed = shouldBeDestroyed;
      this.eventBus?.emit('barricade:stateChanged', {
        entityId: entity,
        tileX: barricade.tileX,
        tileY: barricade.tileY,
        destroyed: shouldBeDestroyed,
      });
    }
  }

  /** Handle player repair of barricades via E key hold within interaction range. */
  private handleRepair(world: World, dt: number): void {
    if (!this.input.isKeyDown('e')) return;

    // Find living players
    for (const [, playerTransform, playerHealth] of world.query(
      TransformStore,
      HealthStore,
      PlayerTagStore,
    )) {
      if (playerHealth.current <= 0) continue;

      // Check each barricade for repair eligibility
      for (const [, barricade] of world.query(BarricadeStore)) {
        if (barricade.currentHp >= barricade.maxHp) continue;

        // Check range (world-space center of barricade tile)
        const bx = barricade.tileX * TILE_SIZE + TILE_SIZE / 2;
        const by = barricade.tileY * TILE_SIZE + TILE_SIZE / 2;
        const dx = playerTransform.x - bx;
        const dy = playerTransform.y - by;
        const distSq = dx * dx + dy * dy;

        if (distSq > this.interactionRange * this.interactionRange) continue;

        // Repair — checkStateChanges emits the event on the next tick
        const repairAmount = this.repairRate * (dt / 1000);
        barricade.currentHp = Math.min(barricade.maxHp, barricade.currentHp + repairAmount);
      }
    }
  }
}

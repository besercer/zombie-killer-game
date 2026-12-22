import { LightSourceStore } from '../components/light-source';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

/** Interaction range for toggling light switches (pixels). */
const INTERACT_RANGE = 64;
const INTERACT_RANGE_SQ = INTERACT_RANGE * INTERACT_RANGE;

/**
 * Allows players to toggle interactable light sources by pressing E.
 * Emits 'light:toggled' event when a light is switched on/off.
 */
export class LightInteractionSystem extends System {
  readonly priority = 83; // After barricade system (82)

  private interactHeld = false;

  /** Reset all internal state (call on game restart). */
  reset(): void {
    this.interactHeld = false;
  }

  constructor(
    private readonly eventBus?: EventBus,
    private readonly getInteractKey?: () => boolean,
  ) {
    super();
  }

  update(world: World, _dt: number): void {
    const interact = this.getInteractKey?.() ?? false;

    // Only trigger on key-down edge (not while held)
    if (!interact) {
      this.interactHeld = false;
      return;
    }
    if (this.interactHeld) return;
    this.interactHeld = true;

    // Find nearest interactable light to any player
    for (const [, playerTransform] of world.query(TransformStore, PlayerTagStore)) {
      let nearestEntity = -1;
      let nearestDistSq = INTERACT_RANGE_SQ;

      for (const [entity, light] of world.query(LightSourceStore)) {
        if (!light.interactable) continue;
        const dx = light.worldX - playerTransform.x;
        const dy = light.worldY - playerTransform.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < nearestDistSq) {
          nearestDistSq = distSq;
          nearestEntity = entity;
        }
      }

      if (nearestEntity >= 0) {
        const light = LightSourceStore.get(nearestEntity);
        if (light) {
          light.active = !light.active;
          this.eventBus?.emit('light:toggled', {
            entityId: nearestEntity,
            tileX: light.tileX,
            tileY: light.tileY,
            active: light.active,
          });
        }
        break; // Only one toggle per E press
      }
    }
  }
}

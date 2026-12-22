import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';

import type { InputManager } from '../../input/input-manager';

const SLOT_KEYS = ['1', '2', '3', '4'];

/**
 * Handles weapon switching via 1/2/3/4 keys.
 * Saves current weapon state to inventory, loads new slot, cancels reload.
 *
 * @see STORY-3.3
 */
export class WeaponSwitchSystem extends System {
  readonly priority = 14; // After movement (10), before shooting (15)

  constructor(
    private readonly input: InputManager,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, _dt: number): void {
    // Check which slot key was pressed (if any)
    let requestedSlot = -1;
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const key = SLOT_KEYS[i];
      if (key && this.input.isKeyJustDown(key)) {
        requestedSlot = i;
        break;
      }
    }

    // Check scroll wheel for cycling (if no key was pressed)
    const scrollDir = this.input.getScrollDirection();
    if (requestedSlot === -1 && scrollDir !== 0) {
      // Resolve per-entity below (need activeSlot + inventory)
      requestedSlot = -2; // sentinel: scroll-based
    }

    if (requestedSlot === -1) return;

    for (const [entity, inventory] of world.query(WeaponInventoryStore)) {
      let targetSlot = requestedSlot;

      // For scroll: find next/prev occupied slot
      if (targetSlot === -2) {
        targetSlot = this.findNextOccupiedSlot(inventory.slots, inventory.activeSlot, scrollDir);
        if (targetSlot === -1) continue;
      }

      // Same slot → no-op
      if (targetSlot === inventory.activeSlot) continue;

      // Target slot must have a weapon
      const targetWeapon = inventory.slots[targetSlot];
      if (!targetWeapon) continue;

      // Save current weapon state back to inventory
      const currentWeapon = WeaponStore.get(entity);
      if (currentWeapon) {
        inventory.slots[inventory.activeSlot] = { ...currentWeapon };
      }

      // Load new weapon from inventory
      const newWeapon: Weapon = { ...targetWeapon };
      // Cancel reload and reset fire cooldown on switch
      newWeapon.reloadTimer = 0;
      newWeapon.fireCooldownTimer = 0;

      world.addComponent(entity, WeaponStore, newWeapon);
      inventory.activeSlot = targetSlot;
      this.eventBus?.emit('weapon:switched', { weaponType: newWeapon.weaponType });
    }
  }

  /** Find next occupied slot in the given direction, wrapping around. Returns -1 if none found. */
  private findNextOccupiedSlot(slots: (Weapon | null)[], current: number, direction: number): number {
    const len = slots.length;
    const step = direction > 0 ? 1 : -1;
    for (let i = 1; i < len; i++) {
      const idx = ((current + step * i) % len + len) % len;
      if (slots[idx]) return idx;
    }
    return -1;
  }
}

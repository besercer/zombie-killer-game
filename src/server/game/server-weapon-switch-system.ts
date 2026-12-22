import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';

import type { ServerInputState } from './server-game-instance';

const SLOT_KEYS = ['1', '2', '3', '4'];

/** Find next occupied slot in the given direction, wrapping around. Returns -1 if none found. */
function findNextOccupiedSlot(slots: (Weapon | null)[], current: number, direction: number): number {
  const len = slots.length;
  const step = direction > 0 ? 1 : -1;
  for (let i = 1; i < len; i++) {
    const idx = ((current + step * i) % len + len) % len;
    if (slots[idx]) return idx;
  }
  return -1;
}

/**
 * Server-side weapon switch system.
 * Reads weapon switch actions from network InputState.
 *
 * @see WeaponSwitchSystem (client)
 */
export class ServerWeaponSwitchSystem extends System {
  readonly priority = 14;

  constructor(
    private readonly getInput: (entityId: EntityId) => ServerInputState | undefined,
  ) {
    super();
  }

  update(world: World, _dt: number): void {
    for (const [entity, inventory] of world.query(WeaponInventoryStore)) {
      const input = this.getInput(entity);
      if (!input) continue;

      // Check which slot to switch to
      let requestedSlot = -1;

      // From explicit slot action
      if (input.weaponSlot !== null) {
        requestedSlot = input.weaponSlot;
      } else if (input.weaponScrollDir !== 0) {
        // Scroll wheel: find next/prev occupied slot
        requestedSlot = findNextOccupiedSlot(inventory.slots, inventory.activeSlot, input.weaponScrollDir);
      } else {
        // From key presses (1/2/3/4)
        for (let i = 0; i < SLOT_KEYS.length; i++) {
          const key = SLOT_KEYS[i];
          if (key && input.keys.includes(key)) {
            requestedSlot = i;
            break;
          }
        }
      }

      if (requestedSlot === -1) continue;

      // Same slot -> no-op
      if (requestedSlot === inventory.activeSlot) continue;

      // Target slot must have a weapon
      const targetWeapon = inventory.slots[requestedSlot];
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
      inventory.activeSlot = requestedSlot;
    }
  }
}

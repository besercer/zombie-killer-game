/**
 * characterPassiveApplicator — applies CharacterClass passive modifiers to a player entity.
 *
 * Called once after a player entity is created and equipped.
 * Modifies component values in-place (movement speed, weapon reload, etc.).
 */

import type { CharacterClassId, CharacterPassives } from '@shared/config/schemas';

import { CharacterClassStore } from '../components/character-class';
import { PlayerTagStore } from '../components/player-tag';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import type { World } from '../ecs/World';

/**
 * Apply passives to an entity. Safe to call after weapons are equipped.
 */
export function applyCharacterPassives(
  entity: number,
  classId: CharacterClassId,
  passives: CharacterPassives,
  world: World,
): void {
  // Store class on entity for runtime lookups (medkit healing, HpRegen)
  CharacterClassStore.set(entity, { classId, passives });

  // Movement speed multiplier
  const playerTag = PlayerTagStore.get(entity);
  if (playerTag && passives.movementSpeedMultiplier) {
    playerTag.speed = Math.round(playerTag.speed * passives.movementSpeedMultiplier);
  }

  // Weapon modifiers — slots contain Weapon objects directly
  const inventory = WeaponInventoryStore.get(entity);
  if (inventory) {
    for (const weapon of inventory.slots) {
      if (weapon === null) continue;

      // Reload speed: divide reload time by multiplier (faster = lower time)
      if (passives.reloadSpeedMultiplier) {
        weapon.reloadTimeMs = Math.round(weapon.reloadTimeMs / passives.reloadSpeedMultiplier);
      }

      // Explosion radius multiplier
      if (passives.explosionRadiusMultiplier && weapon.explosionRadius > 0) {
        weapon.explosionRadius = Math.round(weapon.explosionRadius * passives.explosionRadiusMultiplier);
      }
    }
  }

  void world; // world available for future extensions
}

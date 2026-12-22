import type { CharacterClassId, CharacterPassives } from '@shared/config/schemas';

import { ComponentStore } from '../ecs/Component';

/** Stores the active character class and resolved passives for a player entity. */
export interface CharacterClassComponent {
  classId: CharacterClassId;
  passives: CharacterPassives;
}

export const CharacterClassStore = new ComponentStore<CharacterClassComponent>();

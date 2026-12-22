import type { CharacterClassId } from './enums';
import { CHARACTER_CLASS_IDS } from './enums';

const STORAGE_KEY = 'zk-character-class';
export const DEFAULT_CLASS: CharacterClassId = 'soldier';

export function getSavedClass(): CharacterClassId {
  if (typeof localStorage === 'undefined') return DEFAULT_CLASS;
  const saved = localStorage.getItem(STORAGE_KEY);
  return (CHARACTER_CLASS_IDS as readonly string[]).includes(saved ?? '')
    ? (saved as CharacterClassId)
    : DEFAULT_CLASS;
}

export function saveClass(id: CharacterClassId): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, id);
  }
}

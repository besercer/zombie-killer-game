/**
 * SVG icons for character classes.
 *
 * Each icon is a 24x24 inline SVG string — crisp, scalable, and style-consistent.
 * Colors are inherited via `currentColor` so the parent element's color applies.
 */

import type { CharacterClassId } from '@shared/config';

/** Soldier — crosshair target icon */
function soldierIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>`;
}

/** Medic — medical cross */
function medicIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7V2z" opacity="0.9"/><rect x="10" y="3" width="4" height="5" fill="currentColor" opacity="0.15" rx="0.5"/><rect x="10" y="16" width="4" height="5" fill="currentColor" opacity="0.15" rx="0.5"/><rect x="3" y="10" width="5" height="4" fill="currentColor" opacity="0.15" rx="0.5"/><rect x="16" y="10" width="5" height="4" fill="currentColor" opacity="0.15" rx="0.5"/></svg>`;
}

/** Scout — diamond/compass eye icon */
function scoutIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2 L22 12 L12 22 L2 12 Z"/><circle cx="12" cy="12" r="4" fill="currentColor" opacity="0.2"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>`;
}

/** Engineer — gear/cog icon */
function engineerIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" opacity="0.3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
}

/** Demolitions — explosion/blast icon */
function demolitionsIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 L14 8 L20 6 L16 11 L22 12 L16 14 L19 20 L13 16 L12 22 L11 16 L5 20 L8 14 L2 12 L8 11 L4 6 L10 8 Z" opacity="0.85"/><circle cx="12" cy="12" r="3" fill="currentColor" opacity="0.4"/></svg>`;
}

/** Map of class IDs to their SVG icon functions. */
const CLASS_ICON_MAP: Record<CharacterClassId, () => string> = {
  soldier: soldierIcon,
  medic: medicIcon,
  scout: scoutIcon,
  engineer: engineerIcon,
  demolitions: demolitionsIcon,
};

/**
 * Get the SVG icon for a character class.
 * Returns an inline SVG string (no wrapper element).
 */
export function classIconSvg(classId: CharacterClassId): string {
  return CLASS_ICON_MAP[classId]();
}

/**
 * Config enums that are plain data, deliberately zod-free.
 *
 * These live apart from `schemas.ts` because they are the only *values* it used
 * to export. Anything importing them from there dragged zod (53 kB) into the
 * bundle along with them, which defeats keeping the config validation out of the
 * client entirely (#622). `schemas.ts` imports them for its `z.enum()` calls;
 * the dependency runs in that direction only.
 */

/** How the player holds a weapon — drives arm stance and muzzle position. */
export const WEAPON_CATEGORIES = ['melee', 'pistol', 'rifle', 'launcher'] as const;
export type WeaponCategory = (typeof WEAPON_CATEGORIES)[number];

/** The five playable character classes, in menu order. */
export const CHARACTER_CLASS_IDS = ['soldier', 'medic', 'scout', 'engineer', 'demolitions'] as const;
export type CharacterClassId = (typeof CHARACTER_CLASS_IDS)[number];

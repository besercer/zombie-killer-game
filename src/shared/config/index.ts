import audioJson from './audio.json';
import charactersJson from './characters.json';
import type { WeaponCategory } from './enums';
import gameJson from './game.json';
import itemsJson from './items.json';
import particlesJson from './particles.json';
import progressionJson from './progression.json';
import type {
  AudioConfigSchema,
  CharactersConfigSchema,
  GameConfigSchema,
  ItemConfigSchema,
  ParticleConfigSchema,
  ProgressionConfigSchema,
  ShopConfigSchema,
  SpritesConfigSchema,
  WaveConfigSchema,
  WeaponsConfigSchema,
  WeatherConfigSchema,
  ZombiesConfigSchema,
} from './schemas';
import shopJson from './shop.json';
import spritesJson from './sprites.json';
import wavesJson from './waves.json';
import weaponsJson from './weapons.json';
import weatherJson from './weather.json';
import zombiesJson from './zombies.json';

// `export type { … }`, not `export { type … }`: only the former is a
// declaration esbuild is guaranteed to erase together with its module
// specifier. The inline form left a side-effect import of `schemas.ts` in the
// bundle, which is how zod kept shipping after the parses were gone (#622).
export type { SoundEntry } from './schemas';
export type { SpriteEntry, SpritesConfig } from './schemas';
export { WEAPON_CATEGORIES, type WeaponCategory } from './enums';
export type { WaveConfig, WeaponConfig } from './schemas';
export type { ItemConfig } from './schemas';
export type { ParticleEffect } from './schemas';
export type { ZombieConfig, ZombiesConfig } from './schemas';
export type { WeatherConfig } from './schemas';
export type { ProgressionConfig, ProgressionRank, ProgressionUnlock } from './schemas';
export { CHARACTER_CLASS_IDS, type CharacterClassId } from './enums';
export type {
  CharacterClass,
  CharacterPassives,
  CharactersConfig,
} from './schemas';
export { DIFFICULTY_PRESETS, getSavedDifficulty, isNightmareUnlocked, unlockNightmare, NIGHTMARE_UNLOCK_WAVE, NIGHTMARE_UNLOCK_KEY, type DifficultyLevel, type DifficultyPreset } from './difficulty';
export { DEFAULT_CLASS, getSavedClass, saveClass } from './characters';
export {
  CAMPAIGN_ACTS,
  CAMPAIGN_MISSIONS,
  getMission,
  getMissionByNumber,
  type BonusObjective,
  type CampaignMission,
  type MissionObjective,
  type ObjectiveType,
} from './campaign';

/**
 * Config values, typed by their schema but **not** parsed at runtime.
 *
 * These JSON files are compiled into the bundle, so nothing can change between
 * build and load — a `Schema.parse()` here re-verified constants on every page
 * load and cost ~70 kB of shipped JavaScript (zod plus the schema definitions
 * it pulls in). Validation moved to build time instead; see ADR-0018.
 *
 * The cast is only equivalent to `parse()` because every config file is already
 * written in parsed shape (all `.default()` fields explicit, no keys the schema
 * would strip). That is not an assumption — `config-is-normalized.test.ts`
 * asserts `parse(json)` is strictly equal to `json` for all twelve files, so
 * the moment someone omits a defaulted field the suite goes red.
 *
 * `z.infer` is used via `typeof Schema` on a type-only import, which is what
 * keeps zod out of the emitted graph. Do not turn these back into value imports.
 */
type Parsed<S extends { _output: unknown }> = S['_output'];

export const audioConfig = audioJson as Parsed<typeof AudioConfigSchema>;
export const spritesConfig = spritesJson as Parsed<typeof SpritesConfigSchema>;
export const charactersConfig = charactersJson as Parsed<typeof CharactersConfigSchema>;
export const particleConfig = particlesJson as Parsed<typeof ParticleConfigSchema>;
export const itemsConfig = itemsJson as Parsed<typeof ItemConfigSchema>;
export const weaponsConfig = weaponsJson as Parsed<typeof WeaponsConfigSchema>;
export const zombiesConfig = zombiesJson as Parsed<typeof ZombiesConfigSchema>;
export const waveConfig = wavesJson as Parsed<typeof WaveConfigSchema>;
export const gameConfig = gameJson as Parsed<typeof GameConfigSchema>;
export const shopConfig = shopJson as Parsed<typeof ShopConfigSchema>;
export const weatherConfig = weatherJson as Parsed<typeof WeatherConfigSchema>;
export const progressionConfig = progressionJson as Parsed<typeof ProgressionConfigSchema>;

/**
 * True when the given zombie type is a boss, read from zombies.json.
 *
 * Use this instead of comparing type names. A hardcoded
 * `type === 'brute' || type === 'necromancer'` check in the multiplayer state
 * sync silently excluded the Hive Mind, which cost it its boss HP bar and boss
 * visuals in multiplayer entirely.
 */
export function isBossType(zombieType: string): boolean {
  return zombiesConfig[zombieType]?.isBoss === true;
}

/**
 * Hold stance for a weapon type, read from weapons.json.
 * Falls back on the melee flag so an entry without a category stays sane.
 */
export function getWeaponCategory(weaponType: string): WeaponCategory {
  const cfg = weaponsConfig[weaponType];
  if (!cfg) return 'rifle';
  return cfg.category ?? (cfg.isMelee ? 'melee' : 'rifle');
}

/**
 * Look up the late-wave cost tier multiplier for the given wave.
 * Returns 1.0 for waves below the first tier threshold.
 * Tiers are defined in shop.json → costScaling.waveCostTiers.
 */
export function getWaveCostMultiplier(wave: number): number {
  const tiers = shopConfig.costScaling.waveCostTiers;
  let multiplier = 1;
  for (const tier of tiers) {
    if (wave >= tier.fromWave) {
      multiplier = tier.multiplier;
    }
  }
  return multiplier;
}

/**
 * Calculate cost scaled by current wave.
 * Formula: baseCost × min(1 + wave × waveMultiplier, maxMultiplier) × waveCostTierMultiplier
 */
export function getScaledCost(baseCost: number, wave: number): number {
  const { waveMultiplier, maxMultiplier } = shopConfig.costScaling;
  const linearMultiplier = Math.min(1 + wave * waveMultiplier, maxMultiplier);
  const tierMultiplier = getWaveCostMultiplier(wave);
  return Math.round(baseCost * linearMultiplier * tierMultiplier);
}

/**
 * Calculate upgrade cost for a given upgrade type at a given level.
 * Formula: baseCost × costMultiplier^currentLevel, then wave-scaled.
 */
export function getUpgradeCost(upgradeKey: string, currentLevel: number, wave: number): number {
  const upgrade = shopConfig.upgrades[upgradeKey];
  if (!upgrade) return 0;
  const baseCost = Math.round(upgrade.baseCost * Math.pow(upgrade.costMultiplier, currentLevel));
  return getScaledCost(baseCost, wave);
}

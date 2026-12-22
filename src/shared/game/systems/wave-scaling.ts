import type { WaveConfig, ZombieConfig, ZombiesConfig } from '@shared/config';
import type { DifficultyPreset } from '@shared/config/difficulty';

import { gameRandom } from '../rng';

import type { WaveModifier } from './wave-modifier';
import { getModifierScaling } from './wave-modifier';

/**
 * Wave Scaling — calculates progressive difficulty values per wave.
 *
 * - Zombie count: exponential growth with configurable rate
 * - HP multiplier: linear increase per wave
 * - Spawn interval: exponential decay with minimum floor
 * - Type distribution: weighted random with wave-gated unlocks
 * - Solo scaling: reduced difficulty for single player
 * - Boss waves: milestone waves with guaranteed boss spawn + reduced regular zombies
 *
 * All formulas are deterministic: same wave + config = same result.
 *
 * @see STORY-5.3
 */

/** Result of scaling calculations for a specific wave. */
interface WaveScaling {
  zombieCount: number;
  hpMultiplier: number;
  spawnInterval: number; // in seconds
  speedMultiplier: number;
  lootMultiplier: number;
}

/** Calculate zombie count, HP multiplier, and spawn interval for a wave. */
export function calculateWaveScaling(
  wave: number,
  config: WaveConfig,
  playerCount: number,
  difficulty?: DifficultyPreset,
  modifier?: WaveModifier,
): WaveScaling {
  // Graduated scaling: solo uses soloScaleFactor, then linearly scales up to 1.0 at 4 players (#251)
  // 1p: soloScale, 2p: lerp(soloScale, 1.0, 1/3), 3p: lerp(soloScale, 1.0, 2/3), 4p: 1.0
  const clampedPlayers = Math.max(1, Math.min(4, playerCount));
  const scaleFactor = config.soloScaleFactor + (1 - config.soloScaleFactor) * ((clampedPlayers - 1) / 3);
  const dm = difficulty ?? { zombieHpMultiplier: 1, zombieCountMultiplier: 1, zombieSpeedMultiplier: 1, lootMultiplier: 1, startingCurrency: 150, ammoMultiplier: 1, label: 'normal' as const };

  // Apply modifier scaling on top of difficulty.
  //
  // Both stack multiplicatively, and unbounded that produced absurd combinations:
  // extreme x fortified reached 6x HP, which is not "hard", just unkillable. Cap
  // the *combined* factor so difficulty and modifier stay meaningful together.
  const ms = modifier ? getModifierScaling(modifier) : undefined;
  const modCountMul = ms?.zombieCountMultiplier ?? 1;
  const modHpMul = ms?.hpMultiplier ?? 1;
  const modSpeedMul = ms?.speedMultiplier ?? 1;

  const combinedCountMul = capMultiplier(
    dm.zombieCountMultiplier * modCountMul,
    config.maxCombinedCountMultiplier,
  );
  const combinedHpMul = capMultiplier(
    dm.zombieHpMultiplier * modHpMul,
    config.maxCombinedHpMultiplier,
  );

  let zombieCount = Math.max(1, Math.ceil(calculateZombieCount(wave, config, scaleFactor) * combinedCountMul));

  // Boss waves have reduced regular zombie count
  if (isBossWave(wave, config)) {
    zombieCount = Math.ceil(zombieCount * (config.bossWaveZombieReduction ?? 0.5));
    // +1 for the boss itself
    zombieCount += 1;
  }

  return {
    zombieCount,
    hpMultiplier: calculateHpMultiplier(wave, config) * combinedHpMul,
    spawnInterval: calculateSpawnInterval(wave, config),
    speedMultiplier: dm.zombieSpeedMultiplier * modSpeedMul,
    lootMultiplier: dm.lootMultiplier,
  };
}

/** Clamp a stacked multiplier to its configured ceiling (no ceiling = no clamp). */
function capMultiplier(value: number, max: number | undefined): number {
  return max === undefined ? value : Math.min(value, max);
}

// ── Boss Wave Helpers ──

/**
 * Check whether a given wave number is a boss wave.
 * Boss waves cycle through the bossWaves config entries.
 * E.g., bossWaves=[{wave:5,bossType:'brute'},{wave:10,bossType:'necromancer'}]
 * means wave 5,15,25... = brute; wave 10,20,30... = necromancer.
 */
export function isBossWave(wave: number, config: WaveConfig): boolean {
  return getBossTypeForWave(wave, config) !== undefined;
}

/**
 * Get the boss type for a specific wave, or undefined if not a boss wave.
 * Uses cyclic matching: each bossWaves entry defines a modular trigger.
 * The cycle length is the highest boss wave number in the config.
 */
export function getBossTypeForWave(wave: number, config: WaveConfig): string | undefined {
  const bossWaves = config.bossWaves;
  if (!bossWaves || bossWaves.length === 0) return undefined;

  const cycleLength = Math.max(...bossWaves.map(bw => bw.wave));
  if (cycleLength <= 0) return undefined;

  for (const entry of bossWaves) {
    if (wave >= entry.wave && wave % cycleLength === entry.wave % cycleLength) {
      return entry.bossType;
    }
  }

  return undefined;
}

// ── Zombie Count / HP / Spawn Interval ──

/**
 * Calculate zombie count for a given wave — exponential, then linear.
 *
 * Formula:
 *   ceil(base * growth^(min(w, taper) - 1) * scale
 *        + max(0, w - taper) * postTaperPerWave * scale)
 *
 * Pure exponential growth blew past the concurrent cap: wave 20 solo produced
 * 244 zombies against a cap of 200, so the extra difficulty never even reached
 * the player and later waves felt identical. Growth now stops compounding at
 * `taperStartWave` and continues as a flat increment, which keeps the curve
 * rising without running into the ceiling (4 players, wave 30: 185 < 200).
 *
 * Without the taper fields configured this is the old pure-exponential curve.
 */
function calculateZombieCount(
  wave: number,
  config: WaveConfig,
  scaleFactor: number,
): number {
  const taper = config.taperStartWave;
  if (taper === undefined) {
    return Math.ceil(config.baseZombieCount * Math.pow(config.zombieCountGrowth, wave - 1) * scaleFactor);
  }

  const exponentialPart =
    config.baseZombieCount * Math.pow(config.zombieCountGrowth, Math.min(wave, taper) - 1);
  const linearPart = Math.max(0, wave - taper) * (config.postTaperZombiesPerWave ?? 0);
  return Math.ceil((exponentialPart + linearPart) * scaleFactor);
}

/**
 * Calculate HP multiplier for a given wave.
 * Formula: baseHpMultiplier + hpGrowthPerWave * (wave - 1)
 * Linear growth capped at diminishing returns above wave 30.
 */
function calculateHpMultiplier(wave: number, config: WaveConfig): number {
  const effectiveWave = getEffectiveWave(wave);
  return config.baseHpMultiplier + config.hpGrowthPerWave * (effectiveWave - 1);
}

/**
 * Calculate spawn interval for a given wave (seconds).
 * Formula: max(min, base * decay^(wave-1))
 */
function calculateSpawnInterval(wave: number, config: WaveConfig): number {
  const interval =
    config.spawnIntervalBase *
    Math.pow(config.spawnIntervalDecay, wave - 1);
  return Math.max(config.spawnIntervalMin, interval);
}

/**
 * Effective wave for linear scaling with diminishing returns.
 * Above wave 30: grows at sqrt(wave/30) * 30 rate.
 */
function getEffectiveWave(wave: number): number {
  if (wave <= 30) return wave;
  return 30 + Math.sqrt(wave - 30);
}

// ── Type Selection ──

/**
 * Select a zombie type based on wave number and config weights/unlocks.
 * Boss types (isBoss in zombiesConfig) are excluded from random selection.
 *
 * @param modifier - Active wave modifier (if any). 'chaotic' unlocks all types.
 * @returns The zombie type key (e.g., 'standard', 'fast', 'tank')
 */
export function selectZombieType(
  wave: number,
  config: WaveConfig,
  zombiesConfig: ZombiesConfig,
  modifier?: WaveModifier,
): string {
  const available = getAvailableTypes(wave, config, zombiesConfig, modifier);
  return weightedRandomType(available, config.typeWeights);
}

/**
 * How many waves early an `allTypesAvailable` modifier (chaotic, berserker) may
 * reach into the unlock table.
 *
 * It used to bypass the table entirely, which put `shielded` — unlock wave 20 —
 * into wave 5, because modifiers start at MODIFIER_START_WAVE. That is not a
 * spike in difficulty, it is a wall: the frontal arc is checked against the
 * zombie's facing, which IS its travel direction, so every frontal shot lands in
 * the arc for 25 % damage. On extreme a single shielded then needs ~245 MG hits
 * against a 125-round total reserve. Melee and explosives ignore the plate, but a
 * wave-5 player owns neither and does not know they would help — and a wave only
 * ends when no zombie is alive. See #615.
 *
 * A head start keeps the modifier's character ("anything can show up") without
 * handing out a type whose counters are still unaffordable.
 */
export const ALL_TYPES_LOOKAHEAD_WAVES = 5;

/**
 * Get zombie types available at a given wave.
 * A type is available if:
 * 1. It exists in zombiesConfig
 * 2. It has no unlock requirement OR the wave has reached its unlock — where an
 *    `allTypesAvailable` modifier may look ALL_TYPES_LOOKAHEAD_WAVES ahead
 * 3. It is NOT a boss type (bosses are spawned separately)
 */
export function getAvailableTypes(
  wave: number,
  config: WaveConfig,
  zombiesConfig: ZombiesConfig,
  modifier?: WaveModifier,
): string[] {
  const types: string[] = [];
  const allTypes = modifier ? getModifierScaling(modifier).allTypesAvailable : false;
  // A modifier pulls the unlock schedule forward, it does not switch it off.
  const effectiveWave = allTypes ? wave + ALL_TYPES_LOOKAHEAD_WAVES : wave;

  for (const typeName of Object.keys(zombiesConfig)) {
    const typeConfig = zombiesConfig[typeName];
    // Skip boss types — they are spawned via dedicated boss spawn logic
    if (typeConfig?.isBoss) continue;

    const unlockWave = config.typeUnlocks[typeName];
    // No unlock requirement = always available (e.g., 'standard')
    if (unlockWave === undefined || effectiveWave >= unlockWave) {
      types.push(typeName);
    }
  }

  // Fallback: at least 'standard' must be available
  if (types.length === 0 && zombiesConfig['standard']) {
    types.push('standard');
  }

  return types;
}

// ── Scaling Helpers ──

/**
 * Apply HP multiplier to a zombie config, returning a modified copy.
 * Only modifies hp — all other stats remain unchanged.
 */
export function applyHpScaling(
  baseConfig: ZombieConfig,
  hpMultiplier: number,
): ZombieConfig {
  return {
    ...baseConfig,
    hp: Math.ceil(baseConfig.hp * hpMultiplier),
  };
}

/**
 * Wave-based loot growth factor — shared by zombie loot scaling (`applyLootScaling`)
 * and the coins item pickup, so both grow at the same rate.
 * Formula: 1 + (wave - 1) * lootGrowthPerWave (no growth below wave 2 or when disabled).
 */
export function lootWaveFactor(wave: number, lootGrowthPerWave: number): number {
  return (lootGrowthPerWave > 0 && wave > 1)
    ? (1 + (wave - 1) * lootGrowthPerWave)
    : 1;
}

/**
 * Apply loot scaling to a zombie config, returning a modified copy.
 * Formula: round(baseLoot * (1 + (wave - 1) * lootGrowthPerWave) * difficultyLootMultiplier)
 */
export function applyLootScaling(
  baseConfig: ZombieConfig,
  wave: number,
  lootGrowthPerWave: number,
  difficultyLootMultiplier = 1,
): ZombieConfig {
  const waveFactor = lootWaveFactor(wave, lootGrowthPerWave);
  const totalMultiplier = waveFactor * difficultyLootMultiplier;
  if (totalMultiplier === 1) return baseConfig;
  return {
    ...baseConfig,
    lootValue: Math.round(baseConfig.lootValue * totalMultiplier),
  };
}

/**
 * Apply speed multiplier to a zombie config, returning a modified copy.
 */
export function applySpeedScaling(
  baseConfig: ZombieConfig,
  speedMultiplier: number,
): ZombieConfig {
  if (speedMultiplier === 1) return baseConfig;
  return {
    ...baseConfig,
    speed: Math.round(baseConfig.speed * speedMultiplier),
  };
}

/** Weighted random selection from available types. */
function weightedRandomType(
  types: string[],
  weights: Record<string, number>,
): string {
  let totalWeight = 0;
  for (const type of types) {
    totalWeight += weights[type] ?? 0;
  }

  // Fallback: if all weights are 0, uniform random
  if (totalWeight <= 0) {
    return types[Math.floor(gameRandom() * types.length)] ?? 'standard';
  }

  let roll = gameRandom() * totalWeight;
  for (const type of types) {
    roll -= weights[type] ?? 0;
    if (roll < 0) return type;
  }

  // Fallback for floating point edge case
  return types[types.length - 1] ?? 'standard';
}

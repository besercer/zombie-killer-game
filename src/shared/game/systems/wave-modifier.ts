/**
 * Wave Modifiers — random gameplay mutations applied to waves.
 *
 * Each modifier adjusts zombie stats or environmental parameters
 * to keep waves varied and challenging.
 */
import { weatherConfig } from '@shared/config';

import { gameRandom } from '../rng';

/** Available wave modifier types. */
export type WaveModifier =
  | 'horde'
  | 'armored'
  | 'chaotic'
  | 'darkness'
  | 'speed_surge'
  | 'swarm'
  | 'berserker'
  | 'fortified'
  | 'rain'
  | 'storm'
  | 'blackout';

/** Combat-focused modifiers (stat mutations). */
export const COMBAT_MODIFIERS: readonly WaveModifier[] = [
  'horde',
  'armored',
  'chaotic',
  'darkness',
  'speed_surge',
  'swarm',
  'berserker',
  'fortified',
] as const;

/** Atmospheric weather modifiers (visual/audio-driven, light gameplay impact). */
export const WEATHER_MODIFIERS: readonly WaveModifier[] = [
  'rain',
  'storm',
  'blackout',
] as const;

/** All valid modifier values (for random selection). */
export const WAVE_MODIFIERS: readonly WaveModifier[] = [
  ...COMBAT_MODIFIERS,
  ...WEATHER_MODIFIERS,
] as const;

/** The wave number at which modifiers start appearing. */
export const MODIFIER_START_WAVE = 5;

/**
 * Combined selection weight of all weather modifiers (~25%).
 * Combat modifiers keep the remaining share so they are not diluted.
 */
export const WEATHER_MODIFIER_SHARE = 0.25;

/** Visual accent color per modifier (CSS OKLCH string). */
export const MODIFIER_COLORS: Record<WaveModifier, string> = {
  horde: 'oklch(0.65 0.18 25)',       // red-orange
  armored: 'oklch(0.6 0.12 260)',     // steel blue
  chaotic: 'oklch(0.65 0.22 310)',    // purple
  darkness: 'oklch(0.35 0.08 270)',   // dark indigo
  speed_surge: 'oklch(0.7 0.2 140)', // toxic green
  swarm: 'oklch(0.6 0.16 50)',       // amber
  berserker: 'oklch(0.55 0.25 20)',  // deep red
  fortified: 'oklch(0.55 0.1 220)',  // grey-blue
  rain: 'oklch(0.65 0.08 240)',      // rain blue-grey
  storm: 'oklch(0.5 0.14 265)',      // storm blue
  blackout: 'oklch(0.3 0.05 280)',   // near-black violet
};

/** Scaling multipliers applied by each modifier. */
interface ModifierScaling {
  zombieCountMultiplier: number;
  hpMultiplier: number;
  speedMultiplier: number;
  /** If > 0, overrides the light radius for this wave. */
  lightRadiusOverride: number;
  /** If true, all zombie types are available (ignores unlock waves). */
  allTypesAvailable: boolean;
}

/** Get the scaling adjustments for a given modifier. */
export function getModifierScaling(modifier: WaveModifier): ModifierScaling {
  switch (modifier) {
    case 'horde':
      return {
        zombieCountMultiplier: 1.5,
        hpMultiplier: 0.7,
        speedMultiplier: 1.0,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'armored':
      return {
        zombieCountMultiplier: 0.7,
        hpMultiplier: 2.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'chaotic':
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: 0,
        allTypesAvailable: true,
      };
    case 'darkness':
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: 60,
        allTypesAvailable: false,
      };
    case 'speed_surge':
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.4,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'swarm':
      // Many weak fast zombies
      return {
        zombieCountMultiplier: 2.0,
        hpMultiplier: 0.4,
        speedMultiplier: 1.2,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'berserker':
      // Fewer but all types, faster and tougher
      return {
        zombieCountMultiplier: 0.8,
        hpMultiplier: 1.3,
        speedMultiplier: 1.3,
        lightRadiusOverride: 0,
        allTypesAvailable: true,
      };
    case 'fortified':
      // Very few but extremely tanky zombies
      return {
        zombieCountMultiplier: 0.5,
        hpMultiplier: 3.0,
        speedMultiplier: 0.85,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'rain':
      // Purely atmospheric — visuals + audio only
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'storm':
      // Wind pushes the horde: slightly faster zombies
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.1,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
    case 'blackout':
      // Lights out — deliberately more generous than 'darkness' (60)
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: weatherConfig.blackout.lightRadiusOverride,
        allTypesAvailable: false,
      };
    default:
      // Version-skew guard: an unknown modifier string from a newer server
      // must degrade to neutral scaling instead of crashing the client.
      return {
        zombieCountMultiplier: 1.0,
        hpMultiplier: 1.0,
        speedMultiplier: 1.0,
        lightRadiusOverride: 0,
        allTypesAvailable: false,
      };
  }
}

/**
 * Select a random modifier for a given wave.
 * Returns undefined if the wave is below the modifier start threshold.
 * Not every wave gets a modifier — probability increases with wave number.
 *
 * Weather modifiers share {@link WEATHER_MODIFIER_SHARE} of the selection
 * weight so combat modifiers are not diluted. Blackout only appears from
 * `weatherConfig.blackout.minWave` onwards.
 *
 * gameRandom() call order (relevant for tests):
 * 1. modifier probability roll, 2. weather-vs-combat roll, 3. index roll.
 */
export function selectWaveModifier(wave: number): WaveModifier | undefined {
  if (wave < MODIFIER_START_WAVE) return undefined;

  // Probability: 33% at wave 5, scales up to 80% by wave 20+
  const probability = Math.min(0.8, 0.33 + (wave - MODIFIER_START_WAVE) * 0.025);
  if (gameRandom() > probability) return undefined;

  const weatherPool = WEATHER_MODIFIERS.filter(
    (m) => m !== 'blackout' || wave >= weatherConfig.blackout.minWave,
  );
  if (weatherPool.length > 0 && gameRandom() < WEATHER_MODIFIER_SHARE) {
    return weatherPool[Math.floor(gameRandom() * weatherPool.length)];
  }

  return COMBAT_MODIFIERS[Math.floor(gameRandom() * COMBAT_MODIFIERS.length)];
}

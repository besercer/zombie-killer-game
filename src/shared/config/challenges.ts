/**
 * Daily Challenges config — loads and validates challenges.json.
 *
 * getDailyChallenges() uses a date-based deterministic seed so all players
 * see the same 3 challenges each day.
 */

import { z } from 'zod';

import challengesRaw from './challenges.json';

const challengeSchema = z.object({
  id: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  conditionType: z.enum([
    'reach_wave',
    'total_kills',
    'min_accuracy',
    'boss_kills',
    'play_class',
    'no_damage_waves',
    'play_difficulty',
    'damage_dealt',
    'multiplayer_wave',
  ]),
  conditionValue: z.number(),
  conditionClass: z.string().optional(),
  conditionDifficulty: z.string().optional(),
  currencyReward: z.number().int().nonnegative(),
  i18nKey: z.string(),
});

const challengesConfigSchema = z.object({
  challenges: z.array(challengeSchema),
  dailyCount: z.number().int().min(1).max(10),
  streakBonusMultiplier: z.number().nonnegative(),
});

export type Challenge = z.infer<typeof challengeSchema>;
export type ChallengesConfig = z.infer<typeof challengesConfigSchema>;

const config = challengesConfigSchema.parse(challengesRaw);

export function getChallengesConfig(): ChallengesConfig {
  return config;
}

/**
 * Returns today's challenges. Uses YYYY-MM-DD as seed for deterministic selection.
 * All players see the same 3 challenges on the same day.
 */
export function getDailyChallenges(dateStr?: string): Challenge[] {
  const { challenges, dailyCount } = config;

  // Deterministic seed from date string (YYYY-MM-DD)
  const date = dateStr ?? new Date().toISOString().slice(0, 10);
  let seed = dateSeed(date);

  // Fisher-Yates shuffle with seeded RNG
  const pool = [...challenges];
  for (let i = pool.length - 1; i > 0; i--) {
    seed = lcg(seed);
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j] as Challenge, pool[i] as Challenge];
  }

  return pool.slice(0, dailyCount);
}

/** Hash a YYYY-MM-DD string to a numeric seed. */
function dateSeed(date: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < date.length; i++) {
    h ^= date.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Linear congruential generator (mod 2^32). */
function lcg(s: number): number {
  return (Math.imul(s, 1664525) + 1013904223) >>> 0;
}

/**
 * Zod validation schemas for network messages.
 *
 * Server validates all incoming client messages.
 * Client validates server messages only at debug level.
 */

import { z } from 'zod';

import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from './protocol';

// ── Player Actions ──

const reloadActionSchema = z.object({ type: z.literal('reload') });
const grenadeActionSchema = z.object({
  type: z.literal('grenade'),
  angle: z.number().finite(),
});
const interactActionSchema = z.object({ type: z.literal('interact') });
const weaponSwitchActionSchema = z.object({
  type: z.literal('weaponSwitch'),
  slot: z.number().int().min(0).max(3),
});
const weaponScrollActionSchema = z.object({
  type: z.literal('weaponScroll'),
  direction: z.number().int().min(-1).max(1),
});
const shopPurchaseActionSchema = z.object({
  type: z.literal('shopPurchase'),
  category: z.string().min(1).max(32),
  itemId: z.string().max(32),
});
const shopUpgradeActionSchema = z.object({
  type: z.literal('shopUpgrade'),
  weaponType: z.string().min(1).max(32),
  stat: z.string().min(1).max(32),
});

const readyActionSchema = z.object({ type: z.literal('ready') });

export const playerActionSchema = z.discriminatedUnion('type', [
  reloadActionSchema,
  grenadeActionSchema,
  interactActionSchema,
  weaponSwitchActionSchema,
  weaponScrollActionSchema,
  shopPurchaseActionSchema,
  shopUpgradeActionSchema,
  readyActionSchema,
]);

// ── InputMessage ──

export const inputMessageSchema = z.object({
  seq: z.number().int().nonnegative(),
  keys: z.array(z.string().max(16)).max(8),
  mouseAngle: z.number().finite(),
  mouseDown: z.boolean(),
  actions: z.array(playerActionSchema).max(8),
});

// ── Lobby ──

export const nicknameSchema = z
  .string()
  .min(NICKNAME_MIN_LENGTH)
  .max(NICKNAME_MAX_LENGTH)
  .regex(/^[a-zA-Z0-9_\-äöüÄÖÜß]+$/, 'Invalid characters in nickname');

export const lobbyCreateSchema = z.object({
  nickname: nicknameSchema,
  isPublic: z.boolean().optional(),
});

export const lobbyJoinSchema = z.object({
  nickname: nicknameSchema,
  roomCode: z.string().length(6).regex(/^[A-Z0-9]+$/),
});

// ── Auth ──

export const registerInputSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, _ and -'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
});

export const loginInputSchema = z.object({
  username: z.string().min(1).max(20),
  password: z.string().min(1).max(72),
});

// ── Highscore Submission ──

export const highscoreSubmissionSchema = z.object({
  nickname: nicknameSchema,
  wave: z.number().int().min(1).max(9999),
  kills: z.number().int().nonnegative().max(999999),
  bossKills: z.number().int().nonnegative().max(999).default(0),
  accuracy: z.number().min(0).max(1),
  damageDealt: z.number().nonnegative().max(99999999),
  durationSeconds: z.number().int().nonnegative().max(86400),
  playerCount: z.number().int().min(1).max(4),
  characterClass: z.enum(['soldier', 'medic', 'scout', 'engineer', 'demolitions']).default('soldier'),
  difficulty: z.enum(['easy', 'normal', 'hard', 'extreme', 'nightmare']).default('normal'),
});

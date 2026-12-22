/**
 * Network protocol types for multiplayer communication.
 *
 * All types here are shared between client and server.
 * Every field must be JSON-serializable (no functions, classes, or symbols).
 */

import type { DifficultyLevel } from '../config/difficulty';
import type { BossVisual } from '../game/systems/boss-visual-state';
import type { GameState, WaveState } from '../types/game-state';

// ── Player Actions (discrete, non-continuous inputs) ──

export type PlayerAction =
  | { type: 'reload' }
  | { type: 'grenade'; angle: number }
  | { type: 'interact' }
  | { type: 'weaponSwitch'; slot: number }
  | { type: 'weaponScroll'; direction: number }
  | { type: 'shopPurchase'; category: string; itemId: string }
  | { type: 'shopUpgrade'; weaponType: string; stat: string }
  | { type: 'ready' };

// ── Client → Server Messages ──

/** Per-tick input from a single client. */
export interface InputMessage {
  /** Client-side sequence number for reconciliation. */
  seq: number;
  /** Currently held movement keys (e.g. ['w', 'a']). */
  keys: string[];
  /** Mouse angle in radians (aim direction). */
  mouseAngle: number;
  /** Whether the mouse button is held down. */
  mouseDown: boolean;
  /** Discrete actions triggered this tick. */
  actions: PlayerAction[];
}

// ── Server → Client: Entity State Snapshots ──

export interface PlayerState {
  entityId: number;
  playerId: string;
  nickname: string;
  colorIndex: number;
  classId: string;
  x: number;
  y: number;
  rotation: number;
  hp: number;
  maxHp: number;
  /**
   * Absorbing shield from armor pickups. Optional purely for version skew —
   * an older client simply renders no shield pips instead of breaking.
   */
  shield?: number;
  shieldMax?: number;
  speed: number;
  currency: number;
  activeWeapon: string;
  ammoInMag: number;
  reserveAmmo: number;
  magazineSize: number;
  isReloading: boolean;
  isDowned: boolean;
}

export interface ZombieState {
  entityId: number;
  zombieType: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /**
   * Boss visual descriptor (telegraphs, hazards, phase) — only set for boss
   * entities (max 1 per wave, ~300 B @ 20 Hz). Additive and optional, so
   * older clients simply ignore it.
   */
  boss?: BossVisual;
}

export interface ProjectileState {
  entityId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  weaponType: string;
  /** If true, only damages players (enemy projectile). */
  hitsPlayers?: boolean;
}

export interface BarricadeState {
  entityId: number;
  tileX: number;
  tileY: number;
  hp: number;
  maxHp: number;
}

export interface GrenadeState {
  entityId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  landed: boolean;
}

export interface ItemState {
  entityId: number;
  x: number;
  y: number;
  itemType: string;
  ttl: number;
}

export interface ExplosiveBarrelState {
  entityId: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

export interface DeployableState {
  entityId: number;
  x: number;
  y: number;
  deployableType: string;
  inFlight: boolean;
}

export interface DoorState {
  entityId: number;
  tileX: number;
  tileY: number;
  hp: number;
  maxHp: number;
  isOpen: boolean;
}

/** Full game state snapshot broadcast by server at 20Hz. */
export interface GameStateSnapshot {
  /** Server tick number. */
  tick: number;
  /** Last processed input sequence per player. */
  lastProcessedInput: Record<string, number>;
  /** Current game state. */
  gameState: GameState;
  /** Wave info. */
  wave: WaveInfo;
  /** All player states. */
  players: PlayerState[];
  /** All zombie states. */
  zombies: ZombieState[];
  /** All projectile states. */
  projectiles: ProjectileState[];
  /** All barricade states. */
  barricades: BarricadeState[];
  /** All grenade states. */
  grenades: GrenadeState[];
  /** All item states. */
  items?: ItemState[];
  /** All explosive barrel states. */
  explosiveBarrels?: ExplosiveBarrelState[];
  /** All deployable trap states. */
  deployables?: DeployableState[];
  /** All door states. */
  doors?: DoorState[];
  /**
   * One-off presentation events that happened since the last snapshot.
   * Absent when nothing happened — see SnapshotEffect and ADR-0017.
   */
  effects?: SnapshotEffect[];
}

/**
 * What kind of one-off presentation event a SnapshotEffect describes.
 *
 * - `explosion` — generic explosion VFX (`explosion:visual`)
 * - `blast` — grenade/barrel blast ring (`grenade:exploded`)
 * - `pickup` — an item was collected (`item:picked`), `id` carries the item type
 * - `spark` — a broken light discharged (`light:sparked`)
 * - `trap` — a deployable fired (`deployable:triggered`), `id` carries its type
 * - `distract` — a noise decoy pulled zombies (`deployable:distract`)
 * - `portal` — a player took a shortcut (`portal:used`), `x2`/`y2` is the exit
 *
 * Adding a kind here without a `case` in `replayServerEffects` is a **compile
 * error** (that switch is exhaustive) and fails the round-trip guard in
 * `effect-round-trip.test.ts`. Both exist because the first version of this
 * union shipped with a dead `RELAYED_EFFECT_KINDS` export whose doc comment
 * promised a guard that was never written.
 */
export type SnapshotEffectKind =
  | 'explosion'
  | 'blast'
  | 'pickup'
  | 'spark'
  | 'trap'
  | 'distract'
  | 'portal';

/**
 * A single presentation effect, replayed client-side as the matching local event.
 *
 * Multiplayer has no event relay by design: state that outlives a snapshot is
 * derived on the client (see `BossVisual`). But these effects leave **no state
 * behind** — an exploder's death, a launcher's splash and a light's spark are
 * gone by the next snapshot, and a heuristic on vanished entities cannot tell a
 * pickup from a TTL expiry, or a grenade that detonated from one a map rotation
 * cleaned up. So they travel explicitly. ADR-0017 has the full rule.
 */
export interface SnapshotEffect {
  kind: SnapshotEffectKind;
  x: number;
  y: number;
  /** Effect radius in pixels, where the kind has one. */
  r?: number;
  /** Kind-specific discriminator: item type for `pickup`, trap type for `trap`. */
  id?: string;
  /** Entity id of the player who caused it, where that matters (`pickup`). */
  by?: number;
  /**
   * Second point, for effects that connect two places (`portal`: the exit).
   *
   * Both ends flash — that is what tells a bystander where the player went, so
   * the arrival coordinate is presentation data and belongs here rather than
   * being re-derived from the next snapshot's player position.
   */
  x2?: number;
  y2?: number;
}

/**
 * Hard cap on effects per snapshot.
 *
 * A nuke clearing a horde is the realistic worst case. Overflow drops from the
 * back so the causally first event always survives.
 */
export const MAX_SNAPSHOT_EFFECTS = 24;

/** Effects of the same kind and id within this distance are merged into one. */
export const EFFECT_MERGE_DIST = 32;

export interface WaveInfo {
  waveNumber: number;
  waveState: WaveState;
  zombiesRemaining: number;
  zombiesTotal: number;
  prepTimeLeft: number;
  isBossWave: boolean;
  bossType?: string;
  /** Active wave modifier (undefined if none, typically wave < 30). */
  modifier?: string;
  /**
   * Mid-wave horde surge phase. Absent when no surge is running. MP clients
   * derive the `wave:hordeEvent` effects from changes to this field.
   */
  hordePhase?: 'warning' | 'active';
}

// ── Lobby Types ──

export interface LobbyPlayer {
  playerId: string;
  nickname: string;
  colorIndex: number;
  classId: string;
  isReady: boolean;
  isHost: boolean;
}

export interface LobbyState {
  roomId: string;
  roomCode: string;
  players: LobbyPlayer[];
  maxPlayers: number;
  canStart: boolean;
  /** Number of spectators currently watching. */
  spectatorCount?: number;
}

/** Public room listing shown in the room browser. */
export interface PublicRoom {
  code: string;
  hostNickname: string;
  playerCount: number;
  maxPlayers: number;
  /** Number of current spectators. */
  spectatorCount?: number;
}

// ── Connection ──

export interface GuestToken {
  playerId: string;
  nickname: string;
}

// ── Server → Client Events ──

export interface GameOverPayload {
  wave: number;
  kills: Record<string, number>;
}

export interface PlayerJoinedPayload {
  playerId: string;
  nickname: string;
}

export interface PlayerLeftPayload {
  playerId: string;
  reason: string;
}

export interface HostMigratedPayload {
  newHostId: string;
  newHostNickname: string;
}

export interface GameStartPayload {
  tick: number;
  mapName: string;
  players: PlayerState[];
  /** Seed code for procedural map generation. */
  seedCode?: string;
  /** Difficulty level for this game session. */
  difficulty?: DifficultyLevel;
}

// ── Constants ──

/** Interval between snapshots (ms). */
export const SNAPSHOT_INTERVAL = 1000 / 20;

/** Maximum players per room. */
export const MAX_PLAYERS = 4;

/** Maximum spectators allowed per room. */
export const MAX_SPECTATORS = 4;

/** Room code length. */
export const ROOM_CODE_LENGTH = 6;

/** Nickname constraints. */
export const NICKNAME_MIN_LENGTH = 3;
export const NICKNAME_MAX_LENGTH = 16;

/** Disconnect grace period before removing player entity (ms). */
export const DISCONNECT_GRACE_MS = 5000;

/** Maximum input messages queued per player per tick. */
export const MAX_QUEUED_INPUTS = 10;

/**
 * Client-side state synchronization.
 *
 * Receives server GameStateSnapshot at 20Hz and applies it to the local ECS world:
 * - Local player: client-side prediction with server reconciliation
 * - Remote players: interpolation between last two snapshots
 * - Zombies: interpolation between last two snapshots
 * - Projectiles: direct position update (fast-moving, no interpolation)
 * - Barricades: HP/destroyed state from server
 * - Wave state, currency, HP, ammo: always server-authoritative
 */

import { isBossType } from '@shared/config';
import { CurrencyStore } from '@shared/game/components/currency';
import { HealthStore } from '@shared/game/components/health';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { BossVisual } from '@shared/game/systems/boss-visual-state';
import type { TileMap } from '@shared/map/tile-map';
import type {
  GameStateSnapshot,
  PlayerState,
  WaveInfo,
  ZombieState,
} from '@shared/network/protocol';

import { syncBarricades, syncDeployables, syncDoors, syncGrenades, syncItems, syncProjectiles } from './entity-sync';
import { InterpolationBuffer } from './interpolation';

// ── Thresholds ──

/** Below this distance (px), ignore server correction for local player. */
const CORRECTION_IGNORE_THRESHOLD = 2;

/**
 * Above this distance (px), snap to server position instantly.
 *
 * Exported because map generation depends on it: a portal pair has to be
 * farther apart than this, or the multiplayer hop arrives as a sub-threshold
 * delta and gets lerped over `CORRECTION_LERP_MS` — a visible slide through
 * whatever walls lie between the two ends. `portal-placement.test.ts` asserts
 * against this constant instead of a copy of the number, so raising it here
 * fails there rather than silently breaking the hop.
 */
export const CORRECTION_SNAP_THRESHOLD = 50;

/** Duration to lerp correction over (ms). */
const CORRECTION_LERP_MS = 100;

/** Interpolation delay for remote entities (ms). */
const INTERPOLATION_DELAY_MS = 100;

/**
 * Position jump between consecutive snapshots (px, squared) above which a
 * boss movement is treated as a teleport → synthesize boss:phaseShift.
 * Normal boss movement is < 10 px per 50 ms snapshot; teleports are 200+ px.
 */
const BOSS_TELEPORT_JUMP_SQ = 100 * 100;

/** Previous boss snapshot state per server entity id — basis for boss:* delta synthesis. */
interface PreviousBossState {
  bossType: string;
  aiPhase: BossVisual['aiPhase'];
  enraged: boolean;
  hivemindPhase: number;
  x: number;
  y: number;
  telegraph: BossVisual['telegraph'];
}

// ── Interpolatable state shapes ──

interface TransformState {
  x: number;
  y: number;
  rotation: number;
}

function lerpTransform(a: TransformState, b: TransformState, t: number): TransformState {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    rotation: lerpAngle(a.rotation, b.rotation, t),
  };
}

/** Lerp between two angles taking the shortest path. */
function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  // Normalize to [-PI, PI]
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// ── Prediction correction state ──

interface CorrectionState {
  /** Remaining lerp time in ms. */
  remaining: number;
  /** Total lerp duration in ms. */
  duration: number;
  /** Offset to apply (decreasing over time). */
  offsetX: number;
  offsetY: number;
}

/**
 * Synchronizes server game state snapshots with the local ECS world.
 *
 * Usage:
 * 1. Construct with the ECS world and local player ID.
 * 2. Call applySnapshot() each time a server snapshot arrives.
 * 3. Call interpolate() every frame to update remote entity positions.
 */
export class StateSync {
  private readonly world: World;
  private readonly localPlayerId: string;

  /** Map of server playerId -> local ECS entityId. */
  private readonly playerEntityMap = new Map<string, EntityId>();

  /** Map of server zombie entityId -> local ECS entityId. */
  private readonly zombieEntityMap = new Map<number, EntityId>();

  /** Map of server projectile entityId -> local ECS entityId. */
  private readonly projectileEntityMap = new Map<number, EntityId>();

  /** Map of server grenade entityId -> local ECS entityId. */
  private readonly grenadeEntityMap = new Map<number, EntityId>();

  /** Map of server barricade entityId -> local ECS entityId. */
  private readonly barricadeEntityMap = new Map<number, EntityId>();
  private readonly itemEntityMap = new Map<number, EntityId>();
  private readonly deployableEntityMap = new Map<number, EntityId>();
  private readonly doorEntityMap = new Map<number, EntityId>();

  /** Interpolation buffers for remote players (keyed by playerId). */
  private readonly playerInterpolation = new Map<string, InterpolationBuffer<TransformState>>();

  /** Interpolation buffers for zombies (keyed by server entityId). */
  private readonly zombieInterpolation = new Map<number, InterpolationBuffer<TransformState>>();

  /** Active correction lerp for local player. */
  private correction: CorrectionState | null = null;

  /** Last applied wave info. */
  private _lastWaveInfo: WaveInfo | null = null;

  /** Last received snapshot (for external reads). */
  private _lastSnapshot: GameStateSnapshot | null = null;

  /**
   * Tick of the last snapshot whose effects were replayed — guards against a
   * duplicated or reordered delivery firing the same blast twice (#610).
   */
  private lastEffectTick: number | null = null;

  /**
   * EventBus for emitting synthetic game events derived from snapshot deltas.
   * When set, HP decreases detected in snapshots fire 'projectile:hit',
   * 'zombie:died', and 'player:damaged' events so gore/hitmarker effects
   * work in multiplayer without needing client-side game systems.
   */
  private readonly eventBus: EventBus | undefined;

  /** Last known HP per zombie (server entity ID), for delta detection. */
  private readonly previousZombieHp = new Map<number, number>();

  /** Last known HP for local player, for delta detection. */
  private previousLocalPlayerHp: number | null = null;

  /** Last known shield for local player — armor absorption must feel like a hit too. */
  private previousLocalPlayerShield = 0;

  /**
   * Latest boss visuals keyed by LOCAL entity id — MP source for the boss
   * telegraph/hazard renderers and boss overlays (rebuilt each snapshot).
   */
  private readonly bossVisuals = new Map<EntityId, BossVisual>();

  /** Previous boss snapshot state per SERVER entity id, for boss:* synthesis. */
  private readonly previousBossStates = new Map<number, PreviousBossState>();

  /** TileMap + NavGrid for door state sync (needed to update collision/pathfinding). */
  private readonly tileMap: TileMap | undefined;
  private readonly navGrid: NavGrid | undefined;

  constructor(world: World, localPlayerId: string, eventBus?: EventBus, tileMap?: TileMap, navGrid?: NavGrid) {
    this.world = world;
    this.localPlayerId = localPlayerId;
    this.eventBus = eventBus;
    this.tileMap = tileMap;
    this.navGrid = navGrid;
  }

  // ── Public API ──

  /** Pre-register the local player entity so StateSync reuses it instead of creating a new one. */
  registerLocalEntity(entityId: EntityId): void {
    this.playerEntityMap.set(this.localPlayerId, entityId);
  }

  /** The local player's ECS entity ID, or null if not yet created. */
  getLocalEntityId(): EntityId | null {
    return this.playerEntityMap.get(this.localPlayerId) ?? null;
  }

  /** Map of playerId -> entityId for all players. */
  getPlayerEntityMap(): ReadonlyMap<string, EntityId> {
    return this.playerEntityMap;
  }

  /** Latest wave info from server. */
  get lastWaveInfo(): WaveInfo | null {
    return this._lastWaveInfo;
  }

  /** Latest full snapshot from server. */
  get lastSnapshot(): GameStateSnapshot | null {
    return this._lastSnapshot;
  }

  /** Latest boss visuals (keyed by local entity id) for boss renderers in MP. */
  getBossVisuals(): ReadonlyMap<EntityId, BossVisual> {
    return this.bossVisuals;
  }

  /**
   * Apply an incoming server snapshot to the local ECS world.
   * Called when a 'state' event is received (~20Hz).
   */
  applySnapshot(snapshot: GameStateSnapshot, receivedAt?: number): void {
    this._lastSnapshot = snapshot;

    // Detect wave state transitions and emit event — mirrors what WaveSystem does in SP.
    // Allows setup-game-events.ts to react to PREP/ACTIVE/COMPLETE/GAME_OVER in multiplayer.
    const prevWaveState = this._lastWaveInfo?.waveState;
    const prevHordePhase = this._lastWaveInfo?.hordePhase;
    this._lastWaveInfo = snapshot.wave;
    if (this.eventBus && snapshot.wave.waveState !== prevWaveState) {
      this.eventBus.emit('wave:stateChanged', {
        newState: snapshot.wave.waveState,
        waveNumber: snapshot.wave.waveNumber,
      });
    }
    this.synthesizeHordeEvents(prevHordePhase, snapshot.wave);

    const now = receivedAt ?? performance.now();

    this.syncPlayers(snapshot.players, snapshot.tick, now);
    this.syncZombies(snapshot.zombies, snapshot.tick, now);
    syncProjectiles(this.world, this.projectileEntityMap, snapshot.projectiles);
    syncGrenades(this.world, this.grenadeEntityMap, snapshot.grenades);
    syncBarricades(this.world, this.barricadeEntityMap, snapshot.barricades);
    if (snapshot.items) {
      syncItems(this.world, this.itemEntityMap, snapshot.items);
    }
    if (snapshot.deployables) {
      syncDeployables(this.world, this.deployableEntityMap, snapshot.deployables);
    }
    if (snapshot.doors) {
      syncDoors(this.world, this.doorEntityMap, snapshot.doors, this.tileMap, this.navGrid, this.eventBus);
    }

    // Last, deliberately: world state first, presentation after. An explosion
    // ring drawn before the entities it belongs to have moved reads as a
    // mis-timed effect.
    this.replayServerEffects(snapshot);
  }

  /**
   * Replay the server's one-off presentation effects as local events (#610).
   *
   * Emits the *existing* event names, so `create-effects.ts` lights up in
   * multiplayer exactly as it does in solo, with no second wiring to maintain.
   *
   * The tick guard matters in practice, not just in theory:
   * `startMultiplayerSession()` can register a second `state` listener, and a
   * snapshot delivered twice would double every blast ring and every pickup
   * sound.
   */
  private replayServerEffects(snapshot: GameStateSnapshot): void {
    const bus = this.eventBus;
    if (!bus || !snapshot.effects || snapshot.effects.length === 0) return;
    if (this.lastEffectTick !== null && snapshot.tick <= this.lastEffectTick) return;
    this.lastEffectTick = snapshot.tick;

    for (const effect of snapshot.effects) {
      const radius = effect.r ?? 0;
      switch (effect.kind) {
        case 'explosion':
          bus.emit('explosion:visual', { x: effect.x, y: effect.y, radius });
          break;
        case 'blast':
          bus.emit('grenade:exploded', { x: effect.x, y: effect.y, radius });
          break;
        case 'pickup':
          bus.emit('item:picked', {
            // The item entity is already gone from the snapshot; the ids are
            // only used for attribution, and the local listeners key off
            // itemType and position.
            entityId: 0,
            itemType: effect.id ?? 'unknown',
            playerEntityId: effect.by ?? 0,
            x: effect.x, y: effect.y,
          });
          break;
        case 'spark':
          bus.emit('light:sparked', { x: effect.x, y: effect.y, radius });
          break;
        case 'trap':
          bus.emit('deployable:triggered', {
            type: effect.id ?? 'unknown', x: effect.x, y: effect.y, radius,
          });
          break;
        case 'distract':
          bus.emit('deployable:distract', {
            x: effect.x, y: effect.y, radius, duration: 0,
          });
          break;
        case 'portal':
          bus.emit('portal:used', {
            // The hopping player's id is not needed locally — both ends flash
            // regardless of who used the shaft.
            entityId: effect.by ?? 0,
            x: effect.x, y: effect.y,
            toX: effect.x2 ?? effect.x,
            toY: effect.y2 ?? effect.y,
          });
          break;
        default: {
          // Exhaustiveness guard: a new SnapshotEffectKind without a case above
          // makes this assignment a compile error. Without it, a kind added on
          // the server compiles clean here and silently does nothing — which is
          // exactly what the missing round-trip test failed to catch.
          const unhandled: never = effect.kind;
          void unhandled;
          break;
        }
      }
    }
  }

  /**
   * Update interpolation for remote entities. Call every frame.
   * @param dt — Frame delta in ms (unused currently, renderTime is clock-based).
   */
  interpolate(_dt: number): void {
    const renderTime = performance.now() - INTERPOLATION_DELAY_MS;

    // Interpolate remote players
    for (const [playerId, buffer] of this.playerInterpolation) {
      if (playerId === this.localPlayerId) continue;

      const entityId = this.playerEntityMap.get(playerId);
      if (entityId === undefined) continue;

      const interpolated = buffer.interpolate(renderTime, lerpTransform);
      if (interpolated) {
        const transform = this.world.getComponent(entityId, TransformStore);
        if (transform) {
          transform.x = interpolated.x;
          transform.y = interpolated.y;
          transform.rotation = interpolated.rotation;
        }
      }
    }

    // Interpolate zombies
    for (const [serverEntityId, buffer] of this.zombieInterpolation) {
      const localEntityId = this.zombieEntityMap.get(serverEntityId);
      if (localEntityId === undefined) continue;

      const interpolated = buffer.interpolate(renderTime, lerpTransform);
      if (interpolated) {
        const transform = this.world.getComponent(localEntityId, TransformStore);
        if (transform) {
          transform.x = interpolated.x;
          transform.y = interpolated.y;
          transform.rotation = interpolated.rotation;
        }
      }
    }

    // Apply local player correction lerp
    this.updateCorrection(_dt);
  }

  // ── Player Sync ──

  private syncPlayers(players: PlayerState[], tick: number, now: number): void {
    const serverPlayerIds = new Set<string>();

    for (const playerState of players) {
      serverPlayerIds.add(playerState.playerId);

      if (playerState.playerId === this.localPlayerId) {
        this.reconcileLocalPlayer(playerState);
      } else {
        this.syncRemotePlayer(playerState, tick, now);
      }
    }

    // Remove players no longer in snapshot
    for (const [playerId, entityId] of this.playerEntityMap) {
      if (!serverPlayerIds.has(playerId)) {
        this.world.destroyEntity(entityId);
        this.playerEntityMap.delete(playerId);
        this.playerInterpolation.get(playerId)?.clear();
        this.playerInterpolation.delete(playerId);
      }
    }
  }

  /**
   * Rebuild `wave:hordeEvent` from snapshot deltas — the server never relays
   * gameplay events, so without this the surge would be silent in multiplayer:
   * no siren, no banner, just a sudden flood of zombies.
   *
   * The three transitions map 1:1 onto the SP event sequence. A phase jump
   * (snapshot loss over the 20 Hz wire, or a reconnect landing mid-surge) still
   * yields `started`, so the surge is never announced without being started.
   */
  private synthesizeHordeEvents(prev: 'warning' | 'active' | undefined, wave: WaveInfo): void {
    const next = wave.hordePhase;
    if (!this.eventBus || next === prev) return;

    if (next === 'warning') {
      this.eventBus.emit('wave:hordeEvent', { phase: 'warning', waveNumber: wave.waveNumber });
    } else if (next === 'active') {
      this.eventBus.emit('wave:hordeEvent', { phase: 'started', waveNumber: wave.waveNumber });
    } else if (prev === 'active' || prev === 'warning') {
      this.eventBus.emit('wave:hordeEvent', { phase: 'ended', waveNumber: wave.waveNumber });
    }
  }

  /**
   * Reconcile local player: server-authoritative for HP/currency/ammo,
   * prediction reconciliation for position.
   */
  private reconcileLocalPlayer(state: PlayerState): void {
    let entityId = this.playerEntityMap.get(this.localPlayerId);

    if (entityId === undefined) {
      // First time seeing our player — create entity
      entityId = this.createPlayerEntity(state);
      this.playerEntityMap.set(this.localPlayerId, entityId);
      this.previousLocalPlayerHp = state.hp;
      this.previousLocalPlayerShield = state.shield ?? 0;
      return;
    }

    // Local player damage detection (snapshot delta → 'player:damaged' event).
    // Shield loss counts: a hit fully absorbed by armor changes no HP at all, so
    // without this the MP client would show no damage feedback whatsoever.
    const shield = state.shield ?? 0;
    if (this.eventBus && this.previousLocalPlayerHp !== null) {
      const lost = Math.max(0, this.previousLocalPlayerHp - state.hp)
        + Math.max(0, this.previousLocalPlayerShield - shield);
      if (lost > 0) {
        this.eventBus.emit('player:damaged', { amount: lost });
      }
    }
    this.previousLocalPlayerHp = state.hp;
    this.previousLocalPlayerShield = shield;

    // Position reconciliation: compare predicted vs server
    const transform = this.world.getComponent(entityId, TransformStore);
    if (transform) {
      const dx = state.x - transform.x;
      const dy = state.y - transform.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > CORRECTION_SNAP_THRESHOLD) {
        // Large error: snap instantly
        transform.x = state.x;
        transform.y = state.y;
        transform.rotation = state.rotation;
        this.correction = null;
      } else if (dist > CORRECTION_IGNORE_THRESHOLD) {
        // Medium error: smooth correction over CORRECTION_LERP_MS
        this.correction = {
          remaining: CORRECTION_LERP_MS,
          duration: CORRECTION_LERP_MS,
          offsetX: dx,
          offsetY: dy,
        };
      }
      // dist <= CORRECTION_IGNORE_THRESHOLD: do nothing (prediction is good enough)
    }

    // Server-authoritative values: HP, currency, ammo, weapon state
    this.updatePlayerAuthoritativeState(entityId, state);
  }

  private syncRemotePlayer(state: PlayerState, tick: number, now: number): void {
    let entityId = this.playerEntityMap.get(state.playerId);

    if (entityId === undefined) {
      entityId = this.createPlayerEntity(state);
      this.playerEntityMap.set(state.playerId, entityId);
    }

    // Push to interpolation buffer
    let buffer = this.playerInterpolation.get(state.playerId);
    if (!buffer) {
      buffer = new InterpolationBuffer<TransformState>();
      this.playerInterpolation.set(state.playerId, buffer);
    }
    buffer.push(tick, { x: state.x, y: state.y, rotation: state.rotation }, now);

    // Update non-positional authoritative state
    this.updatePlayerAuthoritativeState(entityId, state);
  }

  private createPlayerEntity(state: PlayerState): EntityId {
    const entity = this.world.createEntity();

    this.world.addComponent(entity, TransformStore, {
      x: state.x,
      y: state.y,
      rotation: state.rotation,
    });
    this.world.addComponent(entity, PlayerTagStore, {
      speed: state.speed,
    });
    this.world.addComponent(entity, HealthStore, {
      current: state.hp,
      max: state.maxHp,
      shield: state.shield ?? 0,
      shieldMax: state.shieldMax ?? 0,
      iFrameTimer: 0,
      iFrameDuration: 0,
      damageFlashTimer: 0,
      damageFlashDuration: 200,
    });
    this.world.addComponent(entity, CurrencyStore, {
      amount: state.currency,
    });

    // Player info (color, nickname, downed state) for rendering
    this.world.addComponent(entity, PlayerInfoStore, {
      playerId: state.playerId,
      nickname: state.nickname,
      colorIndex: state.colorIndex,
      isDowned: state.isDowned,
      downTimer: 0,
      reviveProgress: 0,
    });

    return entity;
  }

  private updatePlayerAuthoritativeState(entityId: EntityId, state: PlayerState): void {
    // Health
    const health = this.world.getComponent(entityId, HealthStore);
    if (health) {
      health.current = state.hp;
      health.max = state.maxHp;
      health.shield = state.shield ?? 0;
      health.shieldMax = state.shieldMax ?? 0;
    }

    // Currency
    const currency = this.world.getComponent(entityId, CurrencyStore);
    if (currency) {
      currency.amount = state.currency;
    }

    // Weapon (ammo, reload state)
    const weapon = this.world.getComponent(entityId, WeaponStore);
    if (weapon) {
      weapon.weaponType = state.activeWeapon;
      weapon.ammoInMag = state.ammoInMag;
      weapon.reserveAmmo = state.reserveAmmo;
      weapon.magazineSize = state.magazineSize;
      weapon.reloadTimer = state.isReloading ? weapon.reloadTimer : 0;
    }

    // Speed
    const playerTag = this.world.getComponent(entityId, PlayerTagStore);
    if (playerTag) {
      playerTag.speed = state.speed;
    }

    // Player info (downed state, color)
    const info = this.world.getComponent(entityId, PlayerInfoStore);
    if (info) {
      info.isDowned = state.isDowned;
      info.colorIndex = state.colorIndex;
    }
  }

  // ── Zombie Sync ──

  private syncZombies(zombies: ZombieState[], tick: number, now: number): void {
    const serverZombieIds = new Set<number>();

    // Rebuilt from scratch each snapshot — holds only currently alive bosses.
    this.bossVisuals.clear();

    for (const zState of zombies) {
      serverZombieIds.add(zState.entityId);

      let localId = this.zombieEntityMap.get(zState.entityId);
      const isNew = localId === undefined;
      if (localId === undefined) {
        localId = this.createZombieEntity(zState);
        this.zombieEntityMap.set(zState.entityId, localId);
        this.previousZombieHp.set(zState.entityId, zState.hp);
      }

      // Boss descriptor: store visual for renderers + synthesize boss:* events
      if (zState.boss) {
        this.syncBossState(zState, zState.boss, localId, isNew);
      }

      // HP delta detection (emit 'projectile:hit' when zombie takes damage in MP)
      if (!isNew && this.eventBus) {
        const prevHp = this.previousZombieHp.get(zState.entityId) ?? zState.hp;
        if (zState.hp < prevHp) {
          this.eventBus.emit('projectile:hit', {
            damage: prevHp - zState.hp,
            x: zState.x,
            y: zState.y,
          });
        }
      }
      this.previousZombieHp.set(zState.entityId, zState.hp);

      // Push to interpolation buffer
      let buffer = this.zombieInterpolation.get(zState.entityId);
      if (!buffer) {
        buffer = new InterpolationBuffer<TransformState>();
        this.zombieInterpolation.set(zState.entityId, buffer);
      }
      buffer.push(tick, { x: zState.x, y: zState.y, rotation: 0 }, now);

      // Update HP
      const health = this.world.getComponent(localId, HealthStore);
      if (health) {
        health.current = zState.hp;
        health.max = zState.maxHp;
      }
    }

    // Remove zombies no longer in snapshot → emit 'zombie:died' for death effects
    for (const [serverEntityId, localEntityId] of this.zombieEntityMap) {
      if (!serverZombieIds.has(serverEntityId)) {
        const transform = this.world.getComponent(localEntityId, TransformStore);
        if (this.eventBus) {
          this.eventBus.emit('zombie:died', {
            entityId: localEntityId,
            lootValue: 0, // Loot is server-authoritative in MP; 0 prevents client double-award
            x: transform?.x ?? 0,
            y: transform?.y ?? 0,
          });
        }
        // Removed boss → synthesize boss:died (mirrors zombie-death-system in SP)
        const prevBoss = this.previousBossStates.get(serverEntityId);
        if (prevBoss) {
          this.eventBus?.emit('boss:died', {
            entityId: localEntityId,
            bossType: prevBoss.bossType,
            lootValue: 0,
            x: transform?.x ?? prevBoss.x,
            y: transform?.y ?? prevBoss.y,
          });
          this.previousBossStates.delete(serverEntityId);
        }
        this.world.destroyEntity(localEntityId);
        this.zombieEntityMap.delete(serverEntityId);
        this.zombieInterpolation.get(serverEntityId)?.clear();
        this.zombieInterpolation.delete(serverEntityId);
        this.previousZombieHp.delete(serverEntityId);
      }
    }
  }

  // ── Boss Sync (MP boss:* event synthesis from snapshot deltas) ──

  /**
   * Track the boss descriptor for renderers and synthesize the boss:* events
   * that fire on the server EventBus but never reach clients (MP has no
   * event relay — everything is derived from snapshot deltas).
   */
  private syncBossState(zState: ZombieState, boss: BossVisual, localId: EntityId, isNew: boolean): void {
    // Re-key the visual to the local entity id for renderer lookups
    this.bossVisuals.set(localId, { ...boss, entityId: localId });

    const prev = this.previousBossStates.get(zState.entityId);
    if (this.eventBus) {
      if (isNew || !prev) {
        this.eventBus.emit('boss:spawned', {
          entityId: localId,
          bossType: boss.bossType,
          x: zState.x,
          y: zState.y,
        });
      } else {
        this.synthesizeBossEvents(zState, boss, localId, prev);
      }
    }

    this.previousBossStates.set(zState.entityId, {
      bossType: boss.bossType,
      aiPhase: boss.aiPhase,
      enraged: boss.enraged,
      hivemindPhase: boss.hivemindPhase ?? 1,
      x: zState.x,
      y: zState.y,
      telegraph: boss.telegraph,
    });
  }

  private synthesizeBossEvents(
    zState: ZombieState,
    boss: BossVisual,
    localId: EntityId,
    prev: PreviousBossState,
  ): void {
    const bus = this.eventBus;
    if (!bus) return;

    // Enrage rising edge
    if (boss.enraged && !prev.enraged) {
      bus.emit('boss:enraged', { entityId: localId });
    }

    // Hive Mind phase escalation
    const phase = boss.hivemindPhase ?? 1;
    if (phase > prev.hivemindPhase) {
      bus.emit('boss:phaseChange', { entityId: localId, phase, x: zState.x, y: zState.y });
    }

    if (boss.aiPhase !== prev.aiPhase) {
      // Entering a windup — telegraph begins
      if (boss.aiPhase === 'SLAM_WINDUP' || boss.aiPhase === 'SHOCKWAVE_WINDUP') {
        bus.emit('boss:slamStart', {
          entityId: localId,
          x: zState.x,
          y: zState.y,
          radius: boss.telegraph?.radius ?? 0,
        });
      } else if (boss.aiPhase === 'TENTACLE_WINDUP') {
        bus.emit('boss:tentacleWindup', {
          entityId: localId,
          positions: boss.telegraph?.points ?? [],
        });
      } else if (boss.aiPhase === 'SUMMON') {
        // Count is server-side knowledge; listeners only use position/audio.
        bus.emit('boss:summon', { entityId: localId, x: zState.x, y: zState.y, count: 0 });
      }

      // Leaving a windup — the ability has fired on the server. The brief
      // impact phases (1 tick @ 60 Hz) are usually skipped by 20 Hz snapshots,
      // so the windup EXIT is the reliable signal.
      if (prev.aiPhase === 'SLAM_WINDUP' || prev.aiPhase === 'SHOCKWAVE_WINDUP') {
        bus.emit('boss:slamImpact', {
          entityId: localId,
          x: zState.x,
          y: zState.y,
          radius: prev.telegraph?.radius ?? 0,
        });
      } else if (prev.aiPhase === 'CHARGE_WINDUP') {
        bus.emit('boss:chargeStart', {
          entityId: localId,
          x: zState.x,
          y: zState.y,
          vx: prev.telegraph?.dirX ?? 1,
          vy: prev.telegraph?.dirY ?? 0,
        });
      } else if (prev.aiPhase === 'TENTACLE_WINDUP') {
        bus.emit('boss:tentacleSpawn', {
          entityId: localId,
          count: prev.telegraph?.points?.length ?? 0,
        });
      }
    }

    // Teleport / phase shift → large position jump between consecutive snapshots
    const dx = zState.x - prev.x;
    const dy = zState.y - prev.y;
    if (dx * dx + dy * dy > BOSS_TELEPORT_JUMP_SQ) {
      bus.emit('boss:phaseShift', {
        entityId: localId,
        fromX: prev.x,
        fromY: prev.y,
        toX: zState.x,
        toY: zState.y,
      });
    }
  }

  private createZombieEntity(state: ZombieState): EntityId {
    const entity = this.world.createEntity();

    this.world.addComponent(entity, TransformStore, {
      x: state.x,
      y: state.y,
      rotation: 0,
    });
    this.world.addComponent(entity, ZombieTagStore, {
      zombieType: state.zombieType,
      speed: 0,
      damage: 0,
      attackCooldownMs: 0,
      attackCooldownTimer: 0,
      size: 12, // Default visual size; server doesn't send it
      lootValue: 0,
      explosionRadius: 0,
      explosionDamage: 0,
      isBoss: isBossType(state.zombieType),
      stunTimer: 0,
      originalSpeed: 0,
      dropChance: 0,
      dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    this.world.addComponent(entity, HealthStore, {
      current: state.hp,
      max: state.maxHp,
      iFrameTimer: 0,
      iFrameDuration: 0,
      damageFlashTimer: 0,
      damageFlashDuration: 200,
    });

    return entity;
  }

  // ── Prediction Correction ──

  private updateCorrection(dt: number): void {
    if (!this.correction) return;

    const entityId = this.getLocalEntityId();
    if (entityId === null) return;

    const transform = this.world.getComponent(entityId, TransformStore);
    if (!transform) return;

    // Apply portion of correction offset this frame
    const progress = Math.min(dt / this.correction.remaining, 1);
    const applyX = this.correction.offsetX * progress;
    const applyY = this.correction.offsetY * progress;

    transform.x += applyX;
    transform.y += applyY;

    this.correction.offsetX -= applyX;
    this.correction.offsetY -= applyY;
    this.correction.remaining -= dt;

    if (this.correction.remaining <= 0) {
      // Apply any remainder
      transform.x += this.correction.offsetX;
      transform.y += this.correction.offsetY;
      this.correction = null;
    }
  }

  /** Reset all state (for game restart or disconnect). */
  reset(): void {
    // Destroy all tracked entities
    for (const entityId of this.playerEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.zombieEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.projectileEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.grenadeEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.barricadeEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.itemEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.deployableEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }
    for (const entityId of this.doorEntityMap.values()) {
      this.world.destroyEntity(entityId);
    }

    this.playerEntityMap.clear();
    this.zombieEntityMap.clear();
    this.projectileEntityMap.clear();
    this.grenadeEntityMap.clear();
    this.barricadeEntityMap.clear();
    this.itemEntityMap.clear();
    this.deployableEntityMap.clear();
    this.doorEntityMap.clear();

    this.playerInterpolation.clear();
    this.zombieInterpolation.clear();

    this.previousZombieHp.clear();
    this.previousLocalPlayerHp = null;
    this.previousLocalPlayerShield = 0;
    this.bossVisuals.clear();
    this.previousBossStates.clear();

    this.correction = null;
    this._lastWaveInfo = null;
    this._lastSnapshot = null;
    // A fresh session restarts the server's tick counter, so a stale high-water
    // mark here would swallow every effect of the new run.
    this.lastEffectTick = null;
  }
}

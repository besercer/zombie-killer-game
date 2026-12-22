import type { EventBus } from '@shared/game/events/event-bus';

import { HealthStore } from '../components/health';
import { PlayerInfoStore } from '../components/player-info';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';

import { healHealth } from './health-system';

/** Distance in pixels within which a standing player can revive a downed teammate. */
export const REVIVE_RANGE = 64;

/** Time in milliseconds a player must continuously hold E to complete a revive. */
export const REVIVE_DURATION_MS = 3000;

/** HP percentage restored upon successful revive. */
export const REVIVE_HP_FRACTION = 0.5;

/** Milliseconds a downed player survives before permanent death. */
export const DOWN_TIMER_MS = 15_000;

/**
 * Manages the downed/revive mechanic for multi-player games.
 *
 * Lifecycle:
 *  - When a player's HP reaches 0 → PlayerInfo.isDowned = true + downTimer starts.
 *  - A nearby standing teammate (< REVIVE_RANGE px) holding E accumulates
 *    reviveProgress on the downed player's PlayerInfo over REVIVE_DURATION_MS.
 *  - On full progress: downed player is healed to 50% HP, isDowned = false.
 *  - If downTimer expires: emit 'player:permanentDeath'; player stays at 0 HP.
 *  - If ALL players are downed or permanently dead → emit 'wave:stateChanged' GAME_OVER
 *    via the provided callback.
 *
 * The `interactKeyHeld` callback provides per-entity input: returns true when the
 * entity's interact key (E) is currently held. On the server this is fed from the
 * processed input snapshot; on the client it comes from InputManager.
 *
 * @see STORY-62
 */
export class ReviveSystem extends System {
  readonly priority = 82; // After HealthSystem (80), before ZombieDeathSystem (85)

  constructor(
    private readonly interactKeyHeld: (entityId: number) => boolean,
    private readonly onAllDownedOrDead: () => void,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    // Collect all player entities
    const players: number[] = [];
    for (const [entity] of world.query(PlayerTagStore, PlayerInfoStore)) {
      players.push(entity);
    }

    if (players.length === 0) return;

    // Step 1: detect newly downed players (HP just reached 0)
    for (const entity of players) {
      const info = PlayerInfoStore.get(entity);
      const health = HealthStore.get(entity);
      if (!info || !health) continue;

      if (!info.isDowned && health.current <= 0) {
        info.isDowned = true;
        info.downTimer = DOWN_TIMER_MS;
        info.reviveProgress = 0;
        const transform = TransformStore.get(entity);
        this.eventBus?.emit('player:downed', {
          entityId: entity, playerId: info.playerId,
          x: transform?.x ?? 0, y: transform?.y ?? 0,
        });
      }
    }

    // Separate living (standing) and downed players
    const standing: number[] = [];
    const downed: number[] = [];

    for (const entity of players) {
      const info = PlayerInfoStore.get(entity);
      if (!info) continue;
      if (info.isDowned) {
        downed.push(entity);
      } else {
        standing.push(entity);
      }
    }

    // Step 2: reset all revive progress each tick, then recompute
    for (const downedId of downed) {
      const info = PlayerInfoStore.get(downedId);
      if (info) {
        info.reviveProgress = 0;
      }
    }

    // Step 3: standing players holding E contribute revive progress to nearest downed teammate
    for (const standerId of standing) {
      if (!this.interactKeyHeld(standerId)) continue;

      const stTransform = TransformStore.get(standerId);
      if (!stTransform) continue;

      // Find closest downed player within range
      let closestId = -1;
      let closestDist = REVIVE_RANGE + 1;

      for (const downedId of downed) {
        const dTransform = TransformStore.get(downedId);
        if (!dTransform) continue;

        const dx = stTransform.x - dTransform.x;
        const dy = stTransform.y - dTransform.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < closestDist) {
          closestDist = dist;
          closestId = downedId;
        }
      }

      if (closestId === -1) continue;

      const downedInfo = PlayerInfoStore.get(closestId);
      if (!downedInfo) continue;

      // Accumulate revive progress (0.0 → 1.0 over REVIVE_DURATION_MS)
      downedInfo.reviveProgress = Math.min(
        1,
        downedInfo.reviveProgress + dt / REVIVE_DURATION_MS,
      );

      // Revive complete
      if (downedInfo.reviveProgress >= 1) {
        downedInfo.isDowned = false;
        downedInfo.downTimer = 0;
        downedInfo.reviveProgress = 0;

        const health = HealthStore.get(closestId);
        if (health) {
          const reviveHp = health.max * REVIVE_HP_FRACTION;
          healHealth(health, reviveHp - health.current + health.current);
          // Set exactly to 50% HP
          health.current = reviveHp;
        }

        const reviveTransform = TransformStore.get(closestId);
        this.eventBus?.emit('player:revived', {
          entityId: closestId,
          playerId: downedInfo.playerId,
          reviverEntityId: standerId,
          x: reviveTransform?.x ?? 0, y: reviveTransform?.y ?? 0,
        });

        // Remove from downed list so we don't process it further this tick
        const idx = downed.indexOf(closestId);
        if (idx >= 0) {
          downed.splice(idx, 1);
        }
      }
    }

    // Step 4: tick down downTimer for remaining downed players
    const permanentlyDead = new Set<number>();
    for (const downedId of downed) {
      const info = PlayerInfoStore.get(downedId);
      if (!info) continue;

      info.downTimer = Math.max(0, info.downTimer - dt);

      if (info.downTimer <= 0) {
        permanentlyDead.add(downedId);
        this.eventBus?.emit('player:permanentDeath', {
          entityId: downedId,
          playerId: info.playerId,
        });
      }
    }

    // Step 5: check if all players are downed or permanently dead
    const activePlayers = players.filter((e) => {
      const info = PlayerInfoStore.get(e);
      // "active" means not downed (or downed but still with time remaining)
      return info && (!info.isDowned || info.downTimer > 0);
    });

    const livingCount = standing.filter((e) => !permanentlyDead.has(e)).length;
    const downsWithTime = downed.filter((e) => !permanentlyDead.has(e)).length;

    if (activePlayers.length > 0 && livingCount === 0 && downsWithTime === 0) {
      // All players are permanently dead
      this.onAllDownedOrDead();
    } else if (activePlayers.length === 0) {
      // All players are permanently dead (none with remaining downTimer)
      this.onAllDownedOrDead();
    }
  }

  /** Reset all downed state (call on game restart / new wave). */
  reset(world: World): void {
    for (const [, info] of world.query(PlayerInfoStore)) {
      info.isDowned = false;
      info.downTimer = 0;
      info.reviveProgress = 0;
    }
  }
}

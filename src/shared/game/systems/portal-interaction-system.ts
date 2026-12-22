import { TILE_SIZE } from '@shared/constants';

import type { TileMap } from '../../map/tile-map';
import { keepInPlayableArea } from '../collision/tile-collision';
import { PlayerTagStore } from '../components/player-tag';
import type { Portal } from '../components/portal';
import { PortalStore } from '../components/portal';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

/**
 * Interaction range in pixels — the same 64 as doors and containers, so the
 * `[E]` prompt means one consistent thing everywhere. Portal placement keeps
 * 3 tiles (96 px) clear of doors precisely so these ranges never overlap.
 */
const INTERACT_RANGE = 64;
const INTERACT_RANGE_SQ = INTERACT_RANGE * INTERACT_RANGE;

/**
 * Shared cooldown per pair, in ms.
 *
 * Shared rather than per-end on purpose: without it, arriving on top of the
 * far end and still holding E would bounce the player back and forth. The
 * cooldown is what makes a portal a shortcut instead of a toggle.
 */
export const PORTAL_COOLDOWN_MS = 2000;

/** Player collision radius — mirrors the value used by the movement systems. */
const PLAYER_RADIUS = TILE_SIZE / 2;

/**
 * Portals — press E on a maintenance shaft to cross to its twin (#596).
 *
 * Deliberately player-only. Zombies never take portals and A* never sees them:
 * the generator settles reachability before portals exist and never turns a tile
 * solid for one, so a portal can hand out a shortcut but can never create the
 * kind of routing softlock #616 and #621 were about.
 *
 * Multiplayer: this system is **solo-only**. The server owns the hop, the client
 * receives the new position through the snapshot (a pair is always far enough
 * apart to trip the position snap rather than the 100 ms lerp — see
 * `PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR`), and the presentation arrives through the
 * effect channel. Left enabled client-side it would fire `portal:used` locally
 * *and* replay the relayed one — the double-bang trap from #610.
 */
export class PortalInteractionSystem extends System {
  readonly priority = 84; // Alongside the other interaction systems

  private interactHeld = false;

  constructor(
    private readonly tileMap: TileMap,
    private readonly getInteractKey: () => boolean,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  /** Reset edge-detection state (call on game restart and map rebuild). */
  reset(): void {
    this.interactHeld = false;
  }

  update(world: World, dt: number): void {
    // Cooldowns tick regardless of input — otherwise a pair used just before the
    // player let go of E would stay locked.
    for (const [, portal] of world.query(PortalStore)) {
      if (portal.cooldownMs > 0) portal.cooldownMs = Math.max(0, portal.cooldownMs - dt);
    }

    const pressed = this.getInteractKey();
    const justPressed = pressed && !this.interactHeld;
    this.interactHeld = pressed;
    if (!justPressed) return;

    for (const [entityId, transform] of world.query(TransformStore, PlayerTagStore)) {
      const hit = this.nearestUsableEnd(world, transform.x, transform.y);
      if (!hit) continue;

      const { portal, exitTileX, exitTileY } = hit;
      const from = { x: transform.x, y: transform.y };

      transform.x = exitTileX * TILE_SIZE + TILE_SIZE / 2;
      transform.y = exitTileY * TILE_SIZE + TILE_SIZE / 2;
      // The exit tile is walkable by construction, but furniture placed after
      // generation or a destroyed barricade can change what "walkable" means at
      // runtime, and arriving inside a wall is a softlock.
      keepInPlayableArea(transform, PLAYER_RADIUS, this.tileMap);

      portal.cooldownMs = PORTAL_COOLDOWN_MS;

      this.eventBus?.emit('portal:used', {
        entityId,
        x: from.x, y: from.y,
        toX: transform.x, toY: transform.y,
      });
      // One hop per keypress, even if both ends were somehow in range.
      return;
    }
  }

  /**
   * Closest end of a usable (off-cooldown) pair within reach, plus the tile the
   * player comes out at.
   */
  private nearestUsableEnd(
    world: World,
    px: number,
    py: number,
  ): { portal: Portal; exitTileX: number; exitTileY: number } | null {
    let best: { portal: Portal; exitTileX: number; exitTileY: number } | null = null;
    let bestDistSq = INTERACT_RANGE_SQ;

    for (const [, portal] of world.query(PortalStore)) {
      if (portal.cooldownMs > 0) continue;

      const ends = [
        { tileX: portal.ax, tileY: portal.ay, exitTileX: portal.bx, exitTileY: portal.by },
        { tileX: portal.bx, tileY: portal.by, exitTileX: portal.ax, exitTileY: portal.ay },
      ];
      for (const end of ends) {
        const cx = end.tileX * TILE_SIZE + TILE_SIZE / 2;
        const cy = end.tileY * TILE_SIZE + TILE_SIZE / 2;
        const distSq = (cx - px) * (cx - px) + (cy - py) * (cy - py);
        if (distSq > bestDistSq) continue;
        bestDistSq = distSq;
        best = { portal, exitTileX: end.exitTileX, exitTileY: end.exitTileY };
      }
    }
    return best;
  }
}

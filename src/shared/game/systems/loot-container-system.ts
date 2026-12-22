import { TILE_SIZE } from '@shared/constants';

import type { TileMap } from '../../map/tile-map';
import { LootContainerStore, LOOT_TABLES } from '../components/loot-container';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

import type { ItemSpawnSystem } from './item-spawn-system';

/**
 * Interaction range in pixels. Same value as doors, and for the same reason:
 * furniture tiles are **walls** (`features.ts` marks them solid), so the player
 * always stands on an adjacent tile rather than on the container.
 */
const INTERACT_RANGE = 64;
const INTERACT_RANGE_SQ = INTERACT_RANGE * INTERACT_RANGE;

/** Tile offsets checked for somewhere to drop the loot, nearest first. */
const NEIGHBOUR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [0, -1], [1, 0], [-1, 0],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/**
 * Lootable containers — press E next to an intact crate/cabinet/rack (#597).
 *
 * The loot itself goes through `ItemSpawnSystem.trySpawnKillDrop` with a
 * guaranteed chance, so containers share the map cap, the TTL and the single
 * item-creation path with every other spawn. A second creation path would drift.
 *
 * Multiplayer: registered server-side and driven by the existing `interact`
 * action, exactly like `DoorInteractionSystem`. Items reach clients through the
 * normal `items` snapshot array, sound and particles through the effect channel
 * (ADR-0017).
 */
export class LootContainerSystem extends System {
  readonly priority = 84; // Alongside the other interaction systems

  private interactHeld = false;

  constructor(
    private readonly tileMap: TileMap,
    private readonly itemSpawnSystem: ItemSpawnSystem,
    private readonly getInteractKey: () => boolean,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  /** Reset edge-detection state (call on game restart). */
  reset(): void {
    this.interactHeld = false;
  }

  update(world: World): void {
    const pressed = this.getInteractKey();
    // Edge detection: holding E must not empty every container it passes.
    const justPressed = pressed && !this.interactHeld;
    this.interactHeld = pressed;
    if (!justPressed) return;

    for (const [, playerTransform] of world.query(TransformStore, PlayerTagStore)) {
      const target = this.nearestFullContainer(world, playerTransform.x, playerTransform.y);
      if (!target) continue;

      const [entity, container] = target;
      const spot = this.dropSpot(container.tileX, container.tileY);
      if (!spot) continue; // Walled in — leave it full rather than lose the loot.

      container.full = false;
      const table = LOOT_TABLES[container.furnitureType];
      // Guaranteed drop: the roll already happened when the map decided this
      // container exists.
      this.itemSpawnSystem.trySpawnKillDrop(world, spot.x, spot.y, 1, [...table]);

      this.eventBus?.emit('container:looted', {
        entityId: entity,
        furnitureType: container.furnitureType,
        // Tile for the renderer (it keys its glow by tile), world position for
        // the sound and the particles.
        tileX: container.tileX,
        tileY: container.tileY,
        x: spot.x,
        y: spot.y,
      });
      // One container per keypress — otherwise a rack next to a cabinet empties
      // both from a single press.
      return;
    }
  }

  /** Closest still-full container within reach, or null. */
  private nearestFullContainer(
    world: World,
    px: number,
    py: number,
  ): [number, { tileX: number; tileY: number; furnitureType: keyof typeof LOOT_TABLES; full: boolean }] | null {
    let best: [number, { tileX: number; tileY: number; furnitureType: keyof typeof LOOT_TABLES; full: boolean }] | null = null;
    let bestDistSq = INTERACT_RANGE_SQ;

    for (const [entity, container] of world.query(LootContainerStore)) {
      if (!container.full) continue;
      const cx = container.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = container.tileY * TILE_SIZE + TILE_SIZE / 2;
      const distSq = (cx - px) * (cx - px) + (cy - py) * (cy - py);
      if (distSq > bestDistSq) continue;
      bestDistSq = distSq;
      best = [entity, container];
    }
    return best;
  }

  /**
   * A walkable tile centre next to the container.
   *
   * The container's own tile is solid, so an item spawned there would sit inside
   * a wall — unreachable and invisible behind the furniture sprite.
   */
  private dropSpot(tileX: number, tileY: number): { x: number; y: number } | null {
    for (const [dx, dy] of NEIGHBOUR_OFFSETS) {
      const tx = tileX + dx;
      const ty = tileY + dy;
      if (this.tileMap.isSolid(tx, ty)) continue;
      return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
    }
    return null;
  }
}

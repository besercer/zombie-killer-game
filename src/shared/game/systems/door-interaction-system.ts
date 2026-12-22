import { TILE_SIZE } from '@shared/constants';

import { TileType } from '../../map/game-map-data';
import type { TileMap } from '../../map/tile-map';
import { DoorStore } from '../components/door';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';
import type { NavGrid } from '../pathfinding/nav-grid';

/** Interaction range for opening/closing doors (pixels). */
const INTERACT_RANGE = 64;
const INTERACT_RANGE_SQ = INTERACT_RANGE * INTERACT_RANGE;

/**
 * DoorInteractionSystem — player presses E to toggle doors open/closed.
 *
 * - Closed door: TileType.DOOR tile (solid), blocks movement + pathfinding
 * - Open door: TileType.FLOOR tile (passable), nav grid updated as walkable
 *
 * On toggle: updates TileMap tile + NavGrid walkability + emits door:stateChanged.
 * Key-edge detection prevents repeated toggle while E is held.
 */
export class DoorInteractionSystem extends System {
  readonly priority = 84; // After light-interaction-system (83)

  private interactHeld = false;

  /** Reset all internal state (call on game restart). */
  reset(): void {
    this.interactHeld = false;
  }

  constructor(
    private readonly tileMap: TileMap,
    private readonly navGrid: NavGrid,
    private readonly getInteractKey: () => boolean,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  private applyDoorState(
    entityId: number,
    door: { tileX: number; tileY: number; isOpen: boolean },
    newOpen: boolean,
  ): void {
    door.isOpen = newOpen;
    const newTileType = newOpen ? TileType.FLOOR : TileType.DOOR;
    this.tileMap.setTile(door.tileX, door.tileY, newTileType);
    this.navGrid.setWalkable(door.tileX, door.tileY, newOpen);

    // Debug assertion: verify TileMap and NavGrid stay in sync
    if (process.env.NODE_ENV !== 'production') {
      const tileIsPassable = this.tileMap.getTile(door.tileX, door.tileY) === TileType.FLOOR;
      const navWalkable = this.navGrid.isWalkable(door.tileX, door.tileY);
      // eslint-disable-next-line no-console -- debug assertion for TileMap/NavGrid sync
      console.assert(
        tileIsPassable === navWalkable,
        `Door TileMap/NavGrid desync at (${String(door.tileX)}, ${String(door.tileY)})`,
      );
    }

    this.eventBus?.emit('door:stateChanged', {
      entityId, tileX: door.tileX, tileY: door.tileY, isOpen: newOpen,
    });
  }

  /**
   * Propagate open/close state to adjacent door tiles in the same group.
   * Door groups are 3 tiles spanning a corridor (H: same x, y±1 / V: same y, x±1).
   */
  private propagateGroup(
    world: World,
    primaryEntity: number,
    primary: { tileX: number; tileY: number },
    newOpen: boolean,
  ): void {
    for (const [entity, door] of world.query(DoorStore)) {
      if (entity === primaryEntity) continue;
      if (door.isOpen === newOpen) continue;
      const sameCol = door.tileX === primary.tileX && Math.abs(door.tileY - primary.tileY) === 1;
      const sameRow = door.tileY === primary.tileY && Math.abs(door.tileX - primary.tileX) === 1;
      if (sameCol || sameRow) {
        this.applyDoorState(entity, door, newOpen);
      }
    }
  }

  update(world: World, _dt: number): void {
    const interact = this.getInteractKey();

    if (!interact) {
      this.interactHeld = false;
      return;
    }
    if (this.interactHeld) return;
    this.interactHeld = true;

    // Find nearest door to any living player
    for (const [, playerTransform] of world.query(TransformStore, PlayerTagStore)) {

      let nearestEntity = -1;
      let nearestDistSq = INTERACT_RANGE_SQ;

      for (const [entity, door] of world.query(DoorStore)) {
        const wx = door.tileX * TILE_SIZE + TILE_SIZE / 2;
        const wy = door.tileY * TILE_SIZE + TILE_SIZE / 2;
        const dx = wx - playerTransform.x;
        const dy = wy - playerTransform.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < nearestDistSq) {
          nearestDistSq = distSq;
          nearestEntity = entity;
        }
      }

      if (nearestEntity >= 0) {
        const door = DoorStore.get(nearestEntity);
        if (door) {
          const newOpen = !door.isOpen;
          this.applyDoorState(nearestEntity, door, newOpen);
          // Propagate to adjacent door tiles (door groups block full 3-wide corridors)
          this.propagateGroup(world, nearestEntity, door, newOpen);
        }
        break; // Only one door toggle per E press
      }
    }
  }
}

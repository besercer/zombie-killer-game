import { TILE_SIZE } from '@shared/constants';

import { TileType } from '../../map/game-map-data';
import type { TileMap } from '../../map/tile-map';
import { DoorStore } from '../components/door';
import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';
import type { NavGrid } from '../pathfinding/nav-grid';

/** Cooldown in ms between damage hits per door (prevents burst). */
const DOOR_HIT_COOLDOWN_MS = 800;

/**
 * DoorDamageSystem — zombies attack closed doors they are adjacent to.
 *
 * - Regular zombies deal zombie.damage per hit (one hit per DOOR_HIT_COOLDOWN_MS)
 * - Boss/tank zombies (isBoss or type==='tank') destroy the door instantly
 * - When door HP reaches 0: door is forced open (TileMap + NavGrid updated)
 * - Emits door:stateChanged event on force-open
 *
 * Door damage has lower priority than player damage — if a zombie already
 * dealt contact damage to a player this tick (attackCooldownTimer > 0),
 * it will NOT also damage the door in the same tick.
 */
export class DoorDamageSystem extends System {
  readonly priority = 36; // After ZombieAISystem (35), before camera (50)

  /** Per-door remaining hit cooldown in ms. Key = door entity ID. */
  private readonly hitCooldowns = new Map<number, number>();

  constructor(
    private readonly tileMap: TileMap,
    private readonly navGrid: NavGrid,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    // Tick all per-door cooldowns
    for (const [doorEntity, remaining] of this.hitCooldowns) {
      const newVal = remaining - dt;
      if (newVal <= 0) {
        this.hitCooldowns.delete(doorEntity);
      } else {
        this.hitCooldowns.set(doorEntity, newVal);
      }
    }

    // Gather zombie data
    const zombies: Array<{ x: number; y: number; damage: number; size: number; onCooldown: boolean; isBoss: boolean }> = [];
    for (const [entity, transform, tag] of world.query(TransformStore, ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current <= 0) continue;
      zombies.push({
        x: transform.x,
        y: transform.y,
        damage: tag.damage,
        size: tag.size,
        onCooldown: tag.attackCooldownTimer > 0,
        isBoss: tag.isBoss,
      });
    }

    if (zombies.length === 0) return;

    for (const [doorEntity, door] of world.query(DoorStore)) {
      if (door.isOpen) continue;

      // Skip if door is on cooldown
      if (this.hitCooldowns.has(doorEntity)) continue;

      const doorWorldX = door.tileX * TILE_SIZE + TILE_SIZE / 2;
      const doorWorldY = door.tileY * TILE_SIZE + TILE_SIZE / 2;

      // Find the nearest zombie that is adjacent and NOT on its own attack cooldown
      let attacker: (typeof zombies)[0] | null = null;
      let nearestDistSq = Infinity;

      for (const z of zombies) {
        // Zombies on player-attack cooldown skip door attacks
        if (z.onCooldown) continue;

        const attackRange = z.size + TILE_SIZE / 2;
        const dx = doorWorldX - z.x;
        const dy = doorWorldY - z.y;
        const distSq = dx * dx + dy * dy;

        if (distSq <= attackRange * attackRange && distSq < nearestDistSq) {
          nearestDistSq = distSq;
          attacker = z;
        }
      }

      if (!attacker) continue;

      // Boss / tank = instant open
      const damage = attacker.isBoss ? door.currentHp : attacker.damage;
      door.currentHp = Math.max(0, door.currentHp - damage);
      this.hitCooldowns.set(doorEntity, DOOR_HIT_COOLDOWN_MS);

      if (door.currentHp <= 0) {
        this.forceOpen(world, doorEntity, door);
      } else {
        // Door took damage but didn't break
        this.eventBus?.emit('door:damaged', {
          entityId: doorEntity, tileX: door.tileX, tileY: door.tileY,
          currentHp: door.currentHp, maxHp: door.maxHp,
        });
      }
    }
  }

  /** Force a door open: update tile, NavGrid, component, emit event. */
  private forceOpen(
    world: World,
    doorEntity: number,
    door: { tileX: number; tileY: number; currentHp: number; isOpen: boolean },
  ): void {
    door.currentHp = 0;
    door.isOpen = true;
    this.tileMap.setTile(door.tileX, door.tileY, TileType.FLOOR);
    this.navGrid.setWalkable(door.tileX, door.tileY, true);
    this.assertDoorSync(door.tileX, door.tileY);
    this.hitCooldowns.delete(doorEntity);
    this.eventBus?.emit('door:destroyed', {
      entityId: doorEntity, tileX: door.tileX, tileY: door.tileY,
    });
    this.eventBus?.emit('door:stateChanged', {
      entityId: doorEntity,
      tileX: door.tileX,
      tileY: door.tileY,
      isOpen: true,
    });
    // Propagate force-open to adjacent door tiles (door groups)
    for (const [entity, adj] of world.query(DoorStore)) {
      if (entity === doorEntity || adj.isOpen) continue;
      const sameCol = adj.tileX === door.tileX && Math.abs(adj.tileY - door.tileY) === 1;
      const sameRow = adj.tileY === door.tileY && Math.abs(adj.tileX - door.tileX) === 1;
      if (sameCol || sameRow) {
        adj.currentHp = 0;
        adj.isOpen = true;
        this.tileMap.setTile(adj.tileX, adj.tileY, TileType.FLOOR);
        this.navGrid.setWalkable(adj.tileX, adj.tileY, true);
        this.assertDoorSync(adj.tileX, adj.tileY);
        this.hitCooldowns.delete(entity);
        this.eventBus?.emit('door:destroyed', {
          entityId: entity, tileX: adj.tileX, tileY: adj.tileY,
        });
        this.eventBus?.emit('door:stateChanged', {
          entityId: entity, tileX: adj.tileX, tileY: adj.tileY, isOpen: true,
        });
      }
    }
  }

  /** Debug assertion: verify TileMap and NavGrid stay in sync after door state change. */
  private assertDoorSync(tileX: number, tileY: number): void {
    if (process.env.NODE_ENV !== 'production') {
      const tileIsPassable = this.tileMap.getTile(tileX, tileY) === TileType.FLOOR;
      const navWalkable = this.navGrid.isWalkable(tileX, tileY);
      // eslint-disable-next-line no-console -- debug assertion for TileMap/NavGrid sync
      console.assert(
        tileIsPassable === navWalkable,
        `Door TileMap/NavGrid desync at (${String(tileX)}, ${String(tileY)})`,
      );
    }
  }

  /** Reset cooldowns (call on wave reset or game restart). */
  reset(): void {
    this.hitCooldowns.clear();
  }
}

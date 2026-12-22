import { TILE_SIZE } from '@shared/constants';
import { resolveCircleTileX, resolveCircleTileY } from '@shared/game/collision/tile-collision';
import { BarricadeStore } from '@shared/game/components/barricade';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import { composePlayerSpeed } from '@shared/game/movement-speed';
import type { TileMap } from '@shared/map/tile-map';

import type { ServerInputState } from './server-game-instance';

/** Time constant for acceleration (seconds). @see PlayerMovementSystem */
const ACCEL_TAU = 0.08;
/** Time constant for deceleration (seconds). @see PlayerMovementSystem */
const DECEL_TAU = 0.05;
/** Velocity below this threshold (px/s) snaps to zero to prevent drift. */
const VELOCITY_EPSILON = 0.5;

/** Per-entity velocity state for acceleration ramping. */
interface VelocityState {
  vx: number;
  vy: number;
}

/**
 * Server-side player movement system.
 * Reads movement keys and aim angle from network InputState
 * instead of the browser InputManager.
 *
 * @see PlayerMovementSystem (client)
 */
export class ServerPlayerMovementSystem extends System {
  readonly priority = 10;

  /** Per-entity velocity state, lazily initialized. */
  private readonly velocities = new Map<EntityId, VelocityState>();

  constructor(
    private readonly getInput: (entityId: EntityId) => ServerInputState | undefined,
    private mapWidth: number,
    private mapHeight: number,
    private readonly playerRadius: number,
    private readonly tileMap: TileMap,
  ) {
    super();
  }

  setMapBounds(width: number, height: number): void {
    this.mapWidth = width;
    this.mapHeight = height;
  }

  /** Clear all stored velocity state (e.g. on game restart). */
  resetVelocities(): void {
    this.velocities.clear();
  }

  private getVelocity(entity: EntityId): VelocityState {
    let vel = this.velocities.get(entity);
    if (!vel) {
      vel = { vx: 0, vy: 0 };
      this.velocities.set(entity, vel);
    }
    return vel;
  }

  update(world: World, dt: number): void {
    const dtSec = dt / 1000;

    for (const [entity, transform, player] of world.query(TransformStore, PlayerTagStore)) {
      const input = this.getInput(entity);
      if (!input) continue;

      const vel = this.getVelocity(entity);

      // Compute direction from movement keys
      let dx = 0;
      let dy = 0;
      if (input.keys.includes('w')) dy -= 1;
      if (input.keys.includes('s')) dy += 1;
      if (input.keys.includes('a')) dx -= 1;
      if (input.keys.includes('d')) dx += 1;

      // Normalize so diagonal movement is not faster than cardinal
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0) {
        dx /= len;
        dy /= len;
      }

      // Axis-separated movement + tile collision resolution for wall sliding
      const speedFactor = this.getBarricadeSpeedFactor(world, transform.x, transform.y);
      const speed = composePlayerSpeed(entity, player.speed, speedFactor);

      // Target velocity based on input direction and speed
      const targetVx = dx * speed;
      const targetVy = dy * speed;

      // Exponential lerp toward target velocity
      const hasInput = len > 0;
      const tau = hasInput ? ACCEL_TAU : DECEL_TAU;
      const alpha = 1 - Math.exp(-dtSec / tau);
      vel.vx += (targetVx - vel.vx) * alpha;
      vel.vy += (targetVy - vel.vy) * alpha;

      // Snap to zero when velocity is negligible
      if (!hasInput && Math.abs(vel.vx) < VELOCITY_EPSILON && Math.abs(vel.vy) < VELOCITY_EPSILON) {
        vel.vx = 0;
        vel.vy = 0;
      }

      // Apply velocity
      if (vel.vx !== 0) {
        transform.x += vel.vx * dtSec;
        resolveCircleTileX(transform, this.playerRadius, this.tileMap);
      }

      if (vel.vy !== 0) {
        transform.y += vel.vy * dtSec;
        resolveCircleTileY(transform, this.playerRadius, this.tileMap);
      }

      // Clamp to map boundaries
      transform.x = Math.max(
        this.playerRadius,
        Math.min(this.mapWidth - this.playerRadius, transform.x),
      );
      transform.y = Math.max(
        this.playerRadius,
        Math.min(this.mapHeight - this.playerRadius, transform.y),
      );

      // Set facing direction from mouse angle
      transform.rotation = input.mouseAngle;
    }
  }

  private getBarricadeSpeedFactor(world: World, x: number, y: number): number {
    const tileX = Math.floor(x / TILE_SIZE);
    const tileY = Math.floor(y / TILE_SIZE);
    for (const [, barricade] of world.query(BarricadeStore)) {
      if (!barricade.destroyed && barricade.tileX === tileX && barricade.tileY === tileY) {
        return 0.6;
      }
    }
    return 1;
  }
}

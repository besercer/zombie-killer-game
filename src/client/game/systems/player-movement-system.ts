import { TILE_SIZE } from '@shared/constants';
import { resolveCircleTileX, resolveCircleTileY } from '@shared/game/collision/tile-collision';
import { BarricadeStore } from '@shared/game/components/barricade';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import type { Transform } from '@shared/game/components/transform';
import { TransformStore } from '@shared/game/components/transform';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import { composePlayerSpeed } from '@shared/game/movement-speed';
import type { TileMap } from '@shared/map/tile-map';

import type { InputManager } from '../../input/input-manager';
import type { Camera } from '../camera';

/**
 * Time constant for acceleration (seconds).
 * Player reaches ~63% of target speed in this time, ~95% in 3x.
 * 80ms feels responsive while adding subtle polish.
 */
const ACCEL_TAU = 0.08;

/**
 * Time constant for deceleration (seconds).
 * Slightly faster than acceleration for tight, responsive stop feel.
 */
const DECEL_TAU = 0.05;

/** Velocity below this threshold (px/s) snaps to zero to prevent drift. */
const VELOCITY_EPSILON = 0.5;

/** Per-entity velocity state for acceleration ramping. */
interface VelocityState {
  vx: number;
  vy: number;
}

/**
 * Handles WASD movement, tile-based wall collision, and mouse aiming for player entities.
 *
 * - 8-direction movement with diagonal normalization
 * - Smooth acceleration/deceleration via exponential velocity ramping
 * - Axis-separated tile collision resolution for wall sliding
 * - Camera-aware mouse aiming (screen → world coordinate conversion)
 * - Map boundary clamping
 *
 * @see STORY-2.1, STORY-2.2, STORY-6.2
 */
export class PlayerMovementSystem extends System {
  readonly priority = 10;

  /** Per-entity velocity state, lazily initialized. */
  private readonly velocities = new Map<EntityId, VelocityState>();

  constructor(
    private readonly input: InputManager,
    private readonly camera: Camera,
    private mapWidth: number,
    private mapHeight: number,
    private readonly playerRadius: number,
    private viewportWidth: number,
    private viewportHeight: number,
    private readonly tileMap?: TileMap,
  ) {
    super();
  }

  setMapBounds(width: number, height: number): void {
    this.mapWidth = width;
    this.mapHeight = height;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  /** Clear all stored velocity state (e.g. on game restart). */
  resetVelocities(): void {
    this.velocities.clear();
  }

  update(world: World, dt: number): void {
    const dtSec = dt / 1000;

    for (const [entity, transform, player] of world.query(TransformStore, PlayerTagStore)) {
      const speedFactor = getBarricadeSpeedFactor(world, transform.x, transform.y);
      // Compose at read time — nothing writes the base speed (client prediction).
      const speed = composePlayerSpeed(entity, player.speed, speedFactor);
      this.updateMovement(entity, transform, speed, dtSec);
      this.updateAiming(transform);
    }
  }

  private getVelocity(entity: EntityId): VelocityState {
    let vel = this.velocities.get(entity);
    if (!vel) {
      vel = { vx: 0, vy: 0 };
      this.velocities.set(entity, vel);
    }
    return vel;
  }

  private updateMovement(
    entity: EntityId,
    transform: Transform,
    speed: number,
    dtSec: number,
  ): void {
    const vel = this.getVelocity(entity);

    // Compute direction from WASD
    let dx = 0;
    let dy = 0;
    if (this.input.isKeyDown('w')) dy -= 1;
    if (this.input.isKeyDown('s')) dy += 1;
    if (this.input.isKeyDown('a')) dx -= 1;
    if (this.input.isKeyDown('d')) dx += 1;

    // Normalize so diagonal movement is not faster than cardinal
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0) {
      dx /= len;
      dy /= len;
    }

    // Target velocity based on input direction and speed
    const targetVx = dx * speed;
    const targetVy = dy * speed;

    // Choose time constant: accelerate when input active, decelerate when stopping
    const hasInput = len > 0;
    const tau = hasInput ? ACCEL_TAU : DECEL_TAU;

    // Exponential lerp toward target velocity: v = lerp(v, target, 1 - e^(-dt/tau))
    const alpha = 1 - Math.exp(-dtSec / tau);
    vel.vx += (targetVx - vel.vx) * alpha;
    vel.vy += (targetVy - vel.vy) * alpha;

    // Snap to zero when velocity is negligible (avoid drifting)
    if (!hasInput && Math.abs(vel.vx) < VELOCITY_EPSILON && Math.abs(vel.vy) < VELOCITY_EPSILON) {
      vel.vx = 0;
      vel.vy = 0;
    }

    // Apply velocity with axis-separated tile collision resolution for wall sliding
    if (vel.vx !== 0) {
      transform.x += vel.vx * dtSec;
      if (this.tileMap) {
        resolveCircleTileX(transform, this.playerRadius, this.tileMap);
      }
    }

    if (vel.vy !== 0) {
      transform.y += vel.vy * dtSec;
      if (this.tileMap) {
        resolveCircleTileY(transform, this.playerRadius, this.tileMap);
      }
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
  }

  private updateAiming(transform: Transform): void {
    const mouse = this.input.mousePosition;

    // Convert screen mouse coords to world coords (accounting for camera offset)
    const worldMouseX = mouse.x + this.camera.x - this.viewportWidth / 2;
    const worldMouseY = mouse.y + this.camera.y - this.viewportHeight / 2;

    const deltaX = worldMouseX - transform.x;
    const deltaY = worldMouseY - transform.y;
    const distSq = deltaX * deltaX + deltaY * deltaY;

    // Only rotate if mouse is not exactly on player (avoid atan2(0,0))
    if (distSq > 1) {
      transform.rotation = Math.atan2(deltaY, deltaX);
    }
  }
}

/** Speed multiplier applied when an entity stands on an alive barricade tile (40% slowdown). */
const BARRICADE_SPEED_FACTOR = 0.6;

/**
 * Returns 0.6 if the entity at (x, y) is standing on an alive barricade tile, 1 otherwise.
 * Barricades are passable but slow — this replicates the "wading through debris" feel.
 */
function getBarricadeSpeedFactor(world: World, x: number, y: number): number {
  const tileX = Math.floor(x / TILE_SIZE);
  const tileY = Math.floor(y / TILE_SIZE);
  for (const [, barricade] of world.query(BarricadeStore)) {
    if (!barricade.destroyed && barricade.tileX === tileX && barricade.tileY === tileY) {
      return BARRICADE_SPEED_FACTOR;
    }
  }
  return 1;
}

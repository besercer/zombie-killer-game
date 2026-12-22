import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';

import type { Camera } from '../camera';

/** Callback that returns the current canvas-relative mouse position. */
type MousePositionGetter = () => { readonly x: number; readonly y: number };

/**
 * Smoothly follows the player with configurable lerp, look-ahead, and map-edge clamping.
 *
 * - Lerps camera toward target position each tick
 * - Look-ahead: offsets target toward mouse direction so the player sees more ahead
 * - Clamps so the viewport never shows outside the map boundaries
 * - If map is smaller than viewport on an axis, camera centers on that axis
 *
 * @see STORY-2.2
 */
export class CameraFollowSystem extends System {
  readonly priority = 50; // After movement (10)

  constructor(
    private readonly camera: Camera,
    private readonly lerpFactor: number,
    private readonly lookAheadFactor: number,
    private readonly getMousePosition: MousePositionGetter,
    private mapWidth: number,
    private mapHeight: number,
    private viewportWidth: number,
    private viewportHeight: number,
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

  update(world: World, _dt: number): void {
    for (const [, transform] of world.query(TransformStore, PlayerTagStore)) {
      // Calculate look-ahead offset from mouse position relative to screen center
      let targetX = transform.x;
      let targetY = transform.y;

      if (this.lookAheadFactor > 0) {
        const mouse = this.getMousePosition();
        const offsetX = mouse.x - this.viewportWidth / 2;
        const offsetY = mouse.y - this.viewportHeight / 2;
        targetX += offsetX * this.lookAheadFactor;
        targetY += offsetY * this.lookAheadFactor;
      }

      // Lerp toward target
      this.camera.x += (targetX - this.camera.x) * this.lerpFactor;
      this.camera.y += (targetY - this.camera.y) * this.lerpFactor;

      // Clamp to map bounds so viewport doesn't show outside the map
      const halfW = this.viewportWidth / 2;
      const halfH = this.viewportHeight / 2;

      if (this.mapWidth > this.viewportWidth) {
        this.camera.x = Math.max(halfW, Math.min(this.mapWidth - halfW, this.camera.x));
      } else {
        this.camera.x = this.mapWidth / 2;
      }

      if (this.mapHeight > this.viewportHeight) {
        this.camera.y = Math.max(halfH, Math.min(this.mapHeight - halfH, this.camera.y));
      } else {
        this.camera.y = this.mapHeight / 2;
      }

      break; // Single player
    }
  }
}

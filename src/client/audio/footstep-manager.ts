import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';

import type { AudioManager } from './audio-manager';

/** Minimum distance (px) between footstep sounds. */
const STEP_DISTANCE = 40;

/** Minimum time (ms) between footstep sounds to prevent spamming. */
const MIN_STEP_INTERVAL_MS = 180;

/**
 * Manages procedural footstep sounds for the local player.
 * Triggers footstep audio when the player has moved a threshold distance.
 */
export class FootstepManager {
  private lastX = 0;
  private lastY = 0;
  private accumulated = 0;
  private lastStepTime = 0;
  private enabled = true;

  constructor(
    private readonly audio: AudioManager,
    private readonly world: World,
    private readonly playerId: number,
  ) {
    const transform = TransformStore.get(playerId);
    if (transform) {
      this.lastX = transform.x;
      this.lastY = transform.y;
    }
  }

  /** Enable or disable footstep sounds. */
  setEnabled(value: boolean): void {
    this.enabled = value;
  }

  /** Call each frame to check for movement and trigger footstep sounds. */
  update(): void {
    if (!this.enabled) return;

    const transform = TransformStore.get(this.playerId);
    if (!transform) return;

    const player = PlayerTagStore.get(this.playerId);
    if (!player) return;

    const dx = transform.x - this.lastX;
    const dy = transform.y - this.lastY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    this.lastX = transform.x;
    this.lastY = transform.y;

    if (dist < 0.1) return; // Not moving

    this.accumulated += dist;

    if (this.accumulated >= STEP_DISTANCE) {
      const now = performance.now();
      if (now - this.lastStepTime >= MIN_STEP_INTERVAL_MS) {
        this.audio.play('footstep');
        this.lastStepTime = now;
      }
      this.accumulated = 0;
    }
  }

  /** Reset tracking state (e.g., on respawn or teleport). */
  reset(): void {
    this.accumulated = 0;
    const transform = TransformStore.get(this.playerId);
    if (transform) {
      this.lastX = transform.x;
      this.lastY = transform.y;
    }
  }
}

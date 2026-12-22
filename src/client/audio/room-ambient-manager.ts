import { TILE_SIZE } from '@shared/constants';
import type { TileMap } from '@shared/map/tile-map';

import type { AudioManager } from './audio-manager';

const ROOM_CHECK_INTERVAL_MS = 500;

/**
 * Per-room-type ambient sound scheduling.
 *
 * Uses the existing AudioManager one-shot synths (ambient_drip, ambient_hum,
 * ambient_wind) and plays them at room-appropriate intervals when the player
 * is inside a room.
 *
 * - storage:  drip (3-8s)
 * - lab:      hum  (2-5s, frequent)
 * - office:   hum  (4-8s, occasional)
 * - armory:   drip (5-12s, metallic)
 * - medbay:   drip (1-2s, regular beep-like)
 * - hallway:  wind (3-6s)
 */
export class RoomAmbientManager {
  private currentRoomType: string | undefined;
  private checkTimer = 0;
  private soundTimer = 0;
  private nextSoundDelay = 0;
  private enabled = true;

  constructor(
    private readonly audio: AudioManager,
    private readonly tileMap: TileMap,
  ) {}

  /**
   * Update room detection and ambient scheduling.
   * @param playerX World x position.
   * @param playerY World y position.
   * @param dt Frame delta in ms.
   */
  update(playerX: number, playerY: number, dt: number): void {
    if (!this.enabled) return;

    this.checkTimer += dt;
    if (this.checkTimer >= ROOM_CHECK_INTERVAL_MS) {
      this.checkTimer -= ROOM_CHECK_INTERVAL_MS;
      const tileX = Math.floor(playerX / TILE_SIZE);
      const tileY = Math.floor(playerY / TILE_SIZE);
      const room = this.tileMap.getRoomAt(tileX, tileY);
      const newType = room?.roomType ?? 'hallway';

      if (newType !== this.currentRoomType) {
        this.currentRoomType = newType;
        // Reset sound timer for the new room type
        this.soundTimer = 0;
        this.nextSoundDelay = this.getInitialDelay(newType);
      }
    }

    if (!this.currentRoomType) return;

    this.soundTimer += dt;
    if (this.soundTimer >= this.nextSoundDelay) {
      this.soundTimer -= this.nextSoundDelay;
      this.playRoomSound(this.currentRoomType);
      this.nextSoundDelay = this.getNextDelay(this.currentRoomType);
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  reset(): void {
    this.currentRoomType = undefined;
    this.checkTimer = 0;
    this.soundTimer = 0;
  }

  private playRoomSound(roomType: string): void {
    const soundId = ROOM_SOUND_MAP[roomType];
    if (soundId) {
      this.audio.play(soundId);
    }
  }

  /** Initial delay before the first sound in a new room (shorter for immediate feedback). */
  private getInitialDelay(roomType: string): number {
    const range = ROOM_DELAY_RANGES[roomType];
    if (!range) return 3000;
    // Start at ~40% of min delay for quicker first impression
    return range[0] * 0.4 + Math.random() * range[0] * 0.6;
  }

  /** Next delay with ±30% variation for anti-fatigue. */
  private getNextDelay(roomType: string): number {
    const range = ROOM_DELAY_RANGES[roomType];
    if (!range) return 5000;
    const base = range[0] + Math.random() * (range[1] - range[0]);
    // ±30% variation
    return base * (0.7 + Math.random() * 0.6);
  }
}

/** Maps room type to audio synth ID. */
const ROOM_SOUND_MAP: Record<string, string> = {
  storage: 'ambient_drip',
  lab: 'ambient_hum',
  office: 'ambient_hum',
  armory: 'ambient_drip',
  medbay: 'ambient_drip',
  hallway: 'ambient_wind',
};

/** Delay range in ms [min, max] between ambient sounds per room type. */
const ROOM_DELAY_RANGES: Record<string, [number, number]> = {
  storage: [3000, 8000],
  lab: [2000, 5000],
  office: [4000, 8000],
  armory: [5000, 12000],
  medbay: [1000, 2000],
  hallway: [3000, 6000],
};

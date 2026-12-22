import type { GameStateSnapshot } from '@shared/network/protocol';

/**
 * Manages spectator view state.
 * Spectators can switch between player views (keys 1-4) or free-camera (WASD).
 */
export class SpectatorMode {
  /** Index of the player being watched, or -1 for free camera. */
  private watchedPlayerIndex = 0;
  /** Free-camera position. */
  cameraX = 0;
  cameraY = 0;
  /** Whether free-camera mode is active. */
  isFreeCam = false;

  private readonly FREE_CAM_SPEED = 300; // px/s
  private keys: Set<string> = new Set();

  private boundKeydown: (e: KeyboardEvent) => void;
  private boundKeyup: (e: KeyboardEvent) => void;

  constructor() {
    this.boundKeydown = (e: KeyboardEvent) => {
      this.keys.add(e.key);
      // Switch player view with keys 1-4
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 4) {
        this.watchedPlayerIndex = num - 1;
        this.isFreeCam = false;
      }
      // Toggle free-cam with F key
      if (e.key === 'f' || e.key === 'F') {
        this.isFreeCam = !this.isFreeCam;
      }
    };
    this.boundKeyup = (e: KeyboardEvent) => {
      this.keys.delete(e.key);
    };
    window.addEventListener('keydown', this.boundKeydown);
    window.addEventListener('keyup', this.boundKeyup);
  }

  /** Get the camera position based on current snapshot. */
  getCameraTarget(snapshot: GameStateSnapshot | null): { x: number; y: number } {
    if (this.isFreeCam) {
      return { x: this.cameraX, y: this.cameraY };
    }
    if (!snapshot || snapshot.players.length === 0) {
      return { x: this.cameraX, y: this.cameraY };
    }
    const idx = Math.min(this.watchedPlayerIndex, snapshot.players.length - 1);
    const player = snapshot.players[idx];
    if (!player) return { x: this.cameraX, y: this.cameraY };
    return { x: player.x, y: player.y };
  }

  /** Update free-cam position based on held keys. */
  update(dt: number): void {
    if (!this.isFreeCam) return;
    const speed = this.FREE_CAM_SPEED * (dt / 1000);
    if (this.keys.has('w') || this.keys.has('W') || this.keys.has('ArrowUp')) this.cameraY -= speed;
    if (this.keys.has('s') || this.keys.has('S') || this.keys.has('ArrowDown')) this.cameraY += speed;
    if (this.keys.has('a') || this.keys.has('A') || this.keys.has('ArrowLeft')) this.cameraX -= speed;
    if (this.keys.has('d') || this.keys.has('D') || this.keys.has('ArrowRight')) this.cameraX += speed;
  }

  /** Get which player index is currently watched. */
  get watchedIndex(): number {
    return this.watchedPlayerIndex;
  }

  /** Clean up event listeners. */
  destroy(): void {
    this.keys.clear();
    window.removeEventListener('keydown', this.boundKeydown);
    window.removeEventListener('keyup', this.boundKeyup);
  }
}

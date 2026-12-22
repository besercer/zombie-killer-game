/**
 * Tracks kills per wave for the post-game summary graph.
 * Updated via EventBus events.
 */
export class WaveKillTracker {
  private killsPerWave: number[] = [];
  private currentWave = 1;

  recordKill(): void {
    const idx = this.currentWave - 1;
    if (this.killsPerWave[idx] === undefined) {
      this.killsPerWave[idx] = 0;
    }
    this.killsPerWave[idx] = (this.killsPerWave[idx] ?? 0) + 1;
  }

  advanceWave(wave: number): void {
    this.currentWave = wave;
  }

  getKillsPerWave(): readonly number[] {
    return this.killsPerWave;
  }

  reset(): void {
    this.killsPerWave = [];
    this.currentWave = 1;
  }
}

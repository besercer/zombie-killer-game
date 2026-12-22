import { describe, expect, it } from 'vitest';

import { WaveKillTracker } from './wave-kill-tracker';

describe('WaveKillTracker', () => {
  it('starts with empty kills per wave', () => {
    const tracker = new WaveKillTracker();
    expect(tracker.getKillsPerWave()).toHaveLength(0);
  });

  it('records kills in the current wave', () => {
    const tracker = new WaveKillTracker();
    tracker.recordKill();
    tracker.recordKill();
    expect(tracker.getKillsPerWave()[0]).toBe(2);
  });

  it('advances wave correctly', () => {
    const tracker = new WaveKillTracker();
    tracker.recordKill();
    tracker.advanceWave(2);
    tracker.recordKill();
    tracker.recordKill();
    tracker.recordKill();
    expect(tracker.getKillsPerWave()[0]).toBe(1);
    expect(tracker.getKillsPerWave()[1]).toBe(3);
  });

  it('reset clears all data', () => {
    const tracker = new WaveKillTracker();
    tracker.recordKill();
    tracker.advanceWave(3);
    tracker.reset();
    expect(tracker.getKillsPerWave()).toHaveLength(0);
  });
});

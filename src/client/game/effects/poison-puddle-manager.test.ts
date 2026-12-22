import { describe, expect, it, beforeEach } from 'vitest';

import { PoisonPuddleManager } from './poison-puddle-manager';

// Minimal world mock
function makeWorld() {
  return {} as never;
}

describe('PoisonPuddleManager', () => {
  let mgr: PoisonPuddleManager;

  beforeEach(() => {
    mgr = new PoisonPuddleManager(makeWorld(), 1);
  });

  it('starts with no puddles', () => {
    expect(mgr.activePuddleCount).toBe(0);
  });

  it('spawn() adds a puddle', () => {
    mgr.spawn(100, 200);
    expect(mgr.activePuddleCount).toBe(1);
  });

  it('getSnapshots() returns one entry per puddle', () => {
    mgr.spawn(50, 75);
    mgr.spawn(120, 200);
    expect(mgr.getSnapshots()).toHaveLength(2);
  });

  it('snapshot alpha is between 0 and 1', () => {
    mgr.spawn(0, 0);
    const snaps = mgr.getSnapshots();
    expect(snaps[0]).toBeDefined();
    const snap = snaps[0];
    if (snap) {
      expect(snap.alpha).toBeGreaterThan(0);
      expect(snap.alpha).toBeLessThanOrEqual(1);
    }
  });

  it('puddle expires after 6000ms', () => {
    mgr.spawn(0, 0);
    mgr.update(6001);
    expect(mgr.activePuddleCount).toBe(0);
  });

  it('reset() clears all puddles', () => {
    mgr.spawn(0, 0);
    mgr.spawn(50, 50);
    mgr.reset();
    expect(mgr.activePuddleCount).toBe(0);
  });

  it('multiple puddles can coexist', () => {
    mgr.spawn(0, 0);
    mgr.spawn(100, 100);
    mgr.spawn(200, 200);
    expect(mgr.activePuddleCount).toBe(3);
  });
});

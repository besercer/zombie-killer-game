import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AfkTracker, AFK_KICK_MS, AFK_WARNING_MS } from './afk-tracker';

describe('AfkTracker', () => {
  let tracker: AfkTracker;

  beforeEach(() => {
    vi.useFakeTimers();
    tracker = new AfkTracker();
  });

  afterEach(() => {
    tracker.stop();
    vi.useRealTimers();
  });

  describe('constants', () => {
    it('exports warning threshold at 2 minutes', () => {
      expect(AFK_WARNING_MS).toBe(120_000);
    });

    it('exports kick threshold at 3 minutes', () => {
      expect(AFK_KICK_MS).toBe(180_000);
    });
  });

  describe('addPlayer / removePlayer', () => {
    it('tracks added players without triggering callbacks', () => {
      const onWarning = vi.fn();
      const onKick = vi.fn();
      tracker.setCallbacks(onWarning, onKick, vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      // Advance less than warning threshold
      vi.advanceTimersByTime(AFK_WARNING_MS - 1);
      expect(onWarning).not.toHaveBeenCalled();
      expect(onKick).not.toHaveBeenCalled();
    });

    it('stops tracking removed players', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      tracker.removePlayer('p1');
      vi.advanceTimersByTime(AFK_KICK_MS + 10_000);

      expect(onWarning).not.toHaveBeenCalled();
    });
  });

  describe('warning callback', () => {
    it('fires onWarning after AFK_WARNING_MS of inactivity', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);

      expect(onWarning).toHaveBeenCalledWith('p1');
    });

    it('does not warn the same player twice without activity', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      // First check after warning threshold
      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);
      expect(onWarning).toHaveBeenCalledTimes(1);

      // Another check interval — should not warn again
      vi.advanceTimersByTime(10_000);
      expect(onWarning).toHaveBeenCalledTimes(1);
    });
  });

  describe('kick callback', () => {
    it('fires onKick after AFK_KICK_MS and removes the player', () => {
      const onKick = vi.fn();
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, onKick, vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      vi.advanceTimersByTime(AFK_KICK_MS + 10_000);

      expect(onKick).toHaveBeenCalledWith('p1');
    });

    it('does not fire onKick again after player is removed', () => {
      const onKick = vi.fn();
      tracker.setCallbacks(vi.fn(), onKick, vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      vi.advanceTimersByTime(AFK_KICK_MS + 10_000);
      expect(onKick).toHaveBeenCalledTimes(1);

      // More time passes — player already removed, no duplicate kick
      vi.advanceTimersByTime(AFK_KICK_MS);
      expect(onKick).toHaveBeenCalledTimes(1);
    });
  });

  describe('recordActivity', () => {
    it('resets the inactivity timer', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      // Advance close to warning threshold
      vi.advanceTimersByTime(AFK_WARNING_MS - 5_000);
      tracker.recordActivity('p1');

      // Advance past original warning time — should NOT trigger
      vi.advanceTimersByTime(10_000);
      expect(onWarning).not.toHaveBeenCalled();
    });

    it('clears warned flag so player can be warned again after re-idling', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      // First warning
      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);
      expect(onWarning).toHaveBeenCalledTimes(1);

      // Activity resets timer and warned flag
      tracker.recordActivity('p1');

      // Second warning after re-idling
      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);
      expect(onWarning).toHaveBeenCalledTimes(2);
    });
  });

  describe('host AFK callback', () => {
    it('fires onHostAfk when warned player is the host', () => {
      const onHostAfk = vi.fn();
      tracker.setCallbacks(vi.fn(), vi.fn(), onHostAfk);
      tracker.setHost('host-1');
      tracker.addPlayer('host-1');
      tracker.start();

      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);

      expect(onHostAfk).toHaveBeenCalledWith('host-1');
    });

    it('does not fire onHostAfk for non-host players', () => {
      const onHostAfk = vi.fn();
      tracker.setCallbacks(vi.fn(), vi.fn(), onHostAfk);
      tracker.setHost('host-1');
      tracker.addPlayer('non-host');
      tracker.start();

      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);

      expect(onHostAfk).not.toHaveBeenCalled();
    });
  });

  describe('start / stop', () => {
    it('start is idempotent — calling twice does not create duplicate intervals', () => {
      const onWarning = vi.fn();
      tracker.setCallbacks(onWarning, vi.fn(), vi.fn());
      tracker.addPlayer('p1');

      tracker.start();
      tracker.start(); // second call should be no-op

      vi.advanceTimersByTime(AFK_WARNING_MS + 10_000);
      // Should only fire once (not twice from duplicate intervals)
      expect(onWarning).toHaveBeenCalledTimes(1);
    });

    it('stop clears all state and prevents further callbacks', () => {
      const onKick = vi.fn();
      tracker.setCallbacks(vi.fn(), onKick, vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      tracker.stop();

      vi.advanceTimersByTime(AFK_KICK_MS + 10_000);
      expect(onKick).not.toHaveBeenCalled();
    });
  });

  describe('multiple players', () => {
    it('tracks and warns/kicks players independently', () => {
      const onWarning = vi.fn();
      const onKick = vi.fn();
      tracker.setCallbacks(onWarning, onKick, vi.fn());
      tracker.addPlayer('p1');
      tracker.start();

      // p1 is idle for 1 minute, then p2 joins
      vi.advanceTimersByTime(60_000);
      tracker.addPlayer('p2');

      // At AFK_WARNING_MS: p1 warned, p2 still active
      vi.advanceTimersByTime(AFK_WARNING_MS - 60_000 + 10_000);
      expect(onWarning).toHaveBeenCalledWith('p1');
      expect(onWarning).not.toHaveBeenCalledWith('p2');
    });
  });
});

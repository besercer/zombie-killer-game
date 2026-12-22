import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DISCONNECT_GRACE_MS } from '../../shared/network/protocol';

import { DisconnectHandler } from './disconnect-handler';

// Minimal stub that satisfies the ServerGameInstance interface used by DisconnectHandler
function makeGameInstanceStub() {
  return {
    removePlayer: vi.fn(),
    playerCount: 1,
  };
}

describe('DisconnectHandler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('startGrace', () => {
    it('calls removePlayer and onRemoved after grace period expires', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();
      const onRemoved = vi.fn();

      handler.startGrace('player-1', game as never, onRemoved);

      expect(game.removePlayer).not.toHaveBeenCalled();
      expect(onRemoved).not.toHaveBeenCalled();

      vi.advanceTimersByTime(DISCONNECT_GRACE_MS);

      expect(game.removePlayer).toHaveBeenCalledOnce();
      expect(game.removePlayer).toHaveBeenCalledWith('player-1');
      expect(onRemoved).toHaveBeenCalledOnce();
      expect(onRemoved).toHaveBeenCalledWith('player-1');
    });

    it('marks the player as pending during the grace period', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();

      handler.startGrace('player-1', game as never, vi.fn());

      expect(handler.isPending('player-1')).toBe(true);
      expect(handler.pendingCount).toBe(1);
    });

    it('clears pending state after grace period expires', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();

      handler.startGrace('player-1', game as never, vi.fn());
      vi.advanceTimersByTime(DISCONNECT_GRACE_MS);

      expect(handler.isPending('player-1')).toBe(false);
      expect(handler.pendingCount).toBe(0);
    });

    it('restarts the timer when called again for the same player', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();
      const onRemoved = vi.fn();

      handler.startGrace('player-1', game as never, onRemoved);

      // Advance just before expiry, then restart
      vi.advanceTimersByTime(DISCONNECT_GRACE_MS - 1);
      handler.startGrace('player-1', game as never, onRemoved);

      // Original timer should be cancelled — not fired yet
      vi.advanceTimersByTime(DISCONNECT_GRACE_MS - 1);
      expect(onRemoved).not.toHaveBeenCalled();

      // Complete the new timer
      vi.advanceTimersByTime(1);
      expect(onRemoved).toHaveBeenCalledOnce();
    });
  });

  describe('cancel', () => {
    it('returns true and prevents removal when cancelled within grace period', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();
      const onRemoved = vi.fn();

      handler.startGrace('player-1', game as never, onRemoved);
      const result = handler.cancel('player-1');

      vi.advanceTimersByTime(DISCONNECT_GRACE_MS);

      expect(result).toBe(true);
      expect(onRemoved).not.toHaveBeenCalled();
      expect(game.removePlayer).not.toHaveBeenCalled();
    });

    it('returns false when no timer is pending for the player', () => {
      const handler = new DisconnectHandler();
      expect(handler.cancel('unknown-player')).toBe(false);
    });

    it('removes the player from pending after cancel', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();

      handler.startGrace('player-1', game as never, vi.fn());
      handler.cancel('player-1');

      expect(handler.isPending('player-1')).toBe(false);
    });
  });

  describe('cancelAll', () => {
    it('cancels all pending timers and clears state', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();
      const onRemoved = vi.fn();

      handler.startGrace('player-1', game as never, onRemoved);
      handler.startGrace('player-2', game as never, onRemoved);

      expect(handler.pendingCount).toBe(2);

      handler.cancelAll();

      expect(handler.pendingCount).toBe(0);

      vi.advanceTimersByTime(DISCONNECT_GRACE_MS);
      expect(onRemoved).not.toHaveBeenCalled();
    });
  });

  describe('isPending / pendingCount', () => {
    it('returns false for a player with no grace timer', () => {
      const handler = new DisconnectHandler();
      expect(handler.isPending('nobody')).toBe(false);
    });

    it('tracks multiple players independently', () => {
      const handler = new DisconnectHandler();
      const game = makeGameInstanceStub();

      handler.startGrace('player-1', game as never, vi.fn());
      handler.startGrace('player-2', game as never, vi.fn());

      expect(handler.isPending('player-1')).toBe(true);
      expect(handler.isPending('player-2')).toBe(true);
      expect(handler.pendingCount).toBe(2);

      handler.cancel('player-1');
      expect(handler.isPending('player-1')).toBe(false);
      expect(handler.isPending('player-2')).toBe(true);
      expect(handler.pendingCount).toBe(1);
    });
  });
});

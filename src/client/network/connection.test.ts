// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectionManager } from './connection';

// Track registered handlers per event
const socketHandlers: Record<string, Array<(...args: unknown[]) => void>> = {};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!socketHandlers[event]) socketHandlers[event] = [];
      socketHandlers[event].push(handler);
    }),
    off: vi.fn(),
    once: vi.fn(),
    emit: vi.fn(),
    volatile: { emit: vi.fn() },
    connected: false,
    disconnect: vi.fn(),
  })),
}));

function triggerSocketEvent(event: string, ...args: unknown[]): void {
  for (const h of socketHandlers[event] ?? []) h(...args);
}

describe('ConnectionManager', () => {
  beforeEach(() => {
    // Clear handlers between tests
    for (const key of Object.keys(socketHandlers)) {
      socketHandlers[key] = [];
    }
  });

  describe('onDisconnect', () => {
    it('calls listener when socket disconnects', () => {
      const manager = new ConnectionManager();
      const listener = vi.fn();
      manager.onDisconnect(listener);
      manager.connect();

      triggerSocketEvent('disconnect', 'transport close');

      expect(listener).toHaveBeenCalledWith('transport close');
    });

    it('unsubscribe function removes the listener', () => {
      const manager = new ConnectionManager();
      const listener = vi.fn();
      const unsub = manager.onDisconnect(listener);
      unsub();
      manager.connect();

      triggerSocketEvent('disconnect', 'io server disconnect');

      expect(listener).not.toHaveBeenCalled();
    });

    it('supports multiple listeners', () => {
      const manager = new ConnectionManager();
      const listener1 = vi.fn();
      const listener2 = vi.fn();
      manager.onDisconnect(listener1);
      manager.onDisconnect(listener2);
      manager.connect();

      triggerSocketEvent('disconnect', 'ping timeout');

      expect(listener1).toHaveBeenCalledOnce();
      expect(listener2).toHaveBeenCalledOnce();
    });
  });
});

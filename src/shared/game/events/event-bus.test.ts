import { describe, expect, it, vi } from 'vitest';

import { EventBus } from './event-bus';

describe('EventBus', () => {
  it('calls handler when event is emitted', () => {
    const bus = new EventBus();
    const handler = vi.fn();
    bus.on('shot:fired', handler);
    bus.emit('shot:fired', { pellets: 1, x: 10, y: 20, angle: 0.5, weaponType: 'pistol' });
    expect(handler).toHaveBeenCalledWith({ pellets: 1, x: 10, y: 20, angle: 0.5, weaponType: 'pistol' });
  });

  it('supports multiple handlers for the same event', () => {
    const bus = new EventBus();
    const h1 = vi.fn();
    const h2 = vi.fn();
    bus.on('projectile:hit', h1);
    bus.on('projectile:hit', h2);
    bus.emit('projectile:hit', { damage: 25, x: 100, y: 200 });
    expect(h1).toHaveBeenCalledOnce();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('does not call handler after off()', () => {
    const bus = new EventBus();
    const handler = vi.fn();
    bus.on('entity:died', handler);
    bus.off('entity:died', handler);
    bus.emit('entity:died', { entityId: 1 });
    expect(handler).not.toHaveBeenCalled();
  });

  it('returns unsubscribe function from on()', () => {
    const bus = new EventBus();
    const handler = vi.fn();
    const unsub = bus.on('zombie:died', handler);
    unsub();
    bus.emit('zombie:died', { entityId: 1, lootValue: 10, x: 0, y: 0 });
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not affect other handlers when one is removed', () => {
    const bus = new EventBus();
    const h1 = vi.fn();
    const h2 = vi.fn();
    bus.on('explosion:visual', h1);
    bus.on('explosion:visual', h2);
    bus.off('explosion:visual', h1);
    bus.emit('explosion:visual', { x: 50, y: 50, radius: 100 });
    expect(h1).not.toHaveBeenCalled();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('does nothing when emitting an event with no handlers', () => {
    const bus = new EventBus();
    expect(() => {
      bus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol' });
    }).not.toThrow();
  });

  it('does nothing when removing a handler that was never added', () => {
    const bus = new EventBus();
    expect(() => {
      bus.off('entity:died', vi.fn());
    }).not.toThrow();
  });

  it('clears all handlers', () => {
    const bus = new EventBus();
    const h1 = vi.fn();
    const h2 = vi.fn();
    bus.on('shot:fired', h1);
    bus.on('projectile:hit', h2);
    bus.clear();
    bus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol' });
    bus.emit('projectile:hit', { damage: 10, x: 0, y: 0 });
    expect(h1).not.toHaveBeenCalled();
    expect(h2).not.toHaveBeenCalled();
  });

  it('reports listener count', () => {
    const bus = new EventBus();
    expect(bus.listenerCount('shot:fired')).toBe(0);
    bus.on('shot:fired', vi.fn());
    bus.on('shot:fired', vi.fn());
    expect(bus.listenerCount('shot:fired')).toBe(2);
  });

  it('handles events synchronously in order', () => {
    const bus = new EventBus();
    const order: number[] = [];
    bus.on('wave:stateChanged', () => { order.push(1); });
    bus.on('wave:stateChanged', () => { order.push(2); });
    bus.on('wave:stateChanged', () => { order.push(3); });
    bus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });
    expect(order).toEqual([1, 2, 3]);
  });

  it('isolates different event types', () => {
    const bus = new EventBus();
    const shotHandler = vi.fn();
    const hitHandler = vi.fn();
    bus.on('shot:fired', shotHandler);
    bus.on('projectile:hit', hitHandler);
    bus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol' });
    expect(shotHandler).toHaveBeenCalledOnce();
    expect(hitHandler).not.toHaveBeenCalled();
  });
});

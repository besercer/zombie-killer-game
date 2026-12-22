import { describe, expect, it, vi } from 'vitest';

import { EventBus } from '../events/event-bus';

import { GameStatsTracker } from './game-stats-tracker';

describe('GameStatsTracker', () => {
  function setup() {
    const eventBus = new EventBus();
    const tracker = new GameStatsTracker();
    tracker.registerPlayer('player1', 100);
    tracker.subscribe(eventBus);
    return { eventBus, tracker };
  }

  describe('shot tracking', () => {
    it('counts shots fired per player', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      expect(tracker.getStats('player1')?.shotsFired).toBe(2);
    });

    it('counts shotgun pellets as multiple shots', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('shot:fired', { pellets: 5, x: 0, y: 0, angle: 0, weaponType: 'shotgun', ownerEntityId: 100 });
      expect(tracker.getStats('player1')?.shotsFired).toBe(5);
    });

    it('ignores shots without ownerEntityId', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol' });
      expect(tracker.getStats('player1')?.shotsFired).toBe(0);
    });

    it('ignores shots from unknown entities', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 999 });
      expect(tracker.getStats('player1')?.shotsFired).toBe(0);
    });
  });

  describe('hit tracking', () => {
    it('counts hits and accumulates damage', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('projectile:hit', { damage: 25, x: 0, y: 0, ownerEntityId: 100 });
      eventBus.emit('projectile:hit', { damage: 50, x: 0, y: 0, ownerEntityId: 100 });
      expect(tracker.getStats('player1')?.shotsHit).toBe(2);
      expect(tracker.getStats('player1')?.damageDealt).toBe(75);
    });

    it('ignores hits without ownerEntityId', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('projectile:hit', { damage: 25, x: 0, y: 0 });
      expect(tracker.getStats('player1')?.shotsHit).toBe(0);
    });
  });

  describe('kill tracking', () => {
    it('increments kills for all players on zombie death', () => {
      const { eventBus, tracker } = setup();
      tracker.registerPlayer('player2', 200);
      eventBus.emit('zombie:died', { entityId: 50, lootValue: 10, x: 0, y: 0 });
      expect(tracker.getStats('player1')?.kills).toBe(1);
      expect(tracker.getStats('player2')?.kills).toBe(1);
    });
  });

  describe('boss kill tracking', () => {
    it('increments bossesKilled for all players on boss death', () => {
      const { eventBus, tracker } = setup();
      tracker.registerPlayer('player2', 200);
      eventBus.emit('boss:died', { entityId: 50, bossType: 'brute', lootValue: 300, x: 0, y: 0 });
      expect(tracker.getStats('player1')?.bossesKilled).toBe(1);
      expect(tracker.getStats('player2')?.bossesKilled).toBe(1);
    });

    it('counts multiple boss kills', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('boss:died', { entityId: 50, bossType: 'brute', lootValue: 300, x: 0, y: 0 });
      eventBus.emit('boss:died', { entityId: 51, bossType: 'necromancer', lootValue: 500, x: 0, y: 0 });
      expect(tracker.getStats('player1')?.bossesKilled).toBe(2);
    });
  });

  describe('death tracking', () => {
    it('counts player deaths', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('player:downed', { entityId: 100, playerId: 'player1', x: 0, y: 0 });
      expect(tracker.getStats('player1')?.deaths).toBe(1);
    });

    it('ignores deaths for unknown players', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('player:downed', { entityId: 999, playerId: 'unknown', x: 0, y: 0 });
      expect(tracker.getStats('player1')?.deaths).toBe(0);
    });
  });

  describe('revive tracking', () => {
    it('credits revives to the reviver', () => {
      const { eventBus, tracker } = setup();
      tracker.registerPlayer('player2', 200);
      // player2 (entity 200) revives player1 (entity 100)
      eventBus.emit('player:revived', { entityId: 100, playerId: 'player1', reviverEntityId: 200, x: 0, y: 0 });
      expect(tracker.getStats('player2')?.revives).toBe(1);
      expect(tracker.getStats('player1')?.revives).toBe(0);
    });
  });

  describe('wave tracking', () => {
    it('updates wave reached', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 5 });
      expect(tracker.getStats('player1')?.waveReached).toBe(5);
    });
  });

  describe('accuracy', () => {
    it('returns 0 when no shots fired', () => {
      const { tracker } = setup();
      expect(tracker.getAccuracy('player1')).toBe(0);
    });

    it('calculates accuracy correctly', () => {
      const { eventBus, tracker } = setup();
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('projectile:hit', { damage: 25, x: 0, y: 0, ownerEntityId: 100 });
      eventBus.emit('projectile:hit', { damage: 25, x: 0, y: 0, ownerEntityId: 100 });
      eventBus.emit('projectile:hit', { damage: 25, x: 0, y: 0, ownerEntityId: 100 });
      expect(tracker.getAccuracy('player1')).toBeCloseTo(0.75);
    });
  });

  describe('duration', () => {
    it('tracks duration from subscribe time', () => {
      vi.useFakeTimers();
      const eventBus = new EventBus();
      const tracker = new GameStatsTracker();
      tracker.registerPlayer('player1', 100);
      tracker.subscribe(eventBus);

      vi.advanceTimersByTime(5000);
      const stats = tracker.getStats('player1');
      expect(stats?.durationMs).toBeGreaterThanOrEqual(5000);

      vi.useRealTimers();
      tracker.destroy();
    });
  });

  describe('getAllStats', () => {
    it('returns stats for all registered players', () => {
      const { eventBus, tracker } = setup();
      tracker.registerPlayer('player2', 200);
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      eventBus.emit('shot:fired', { pellets: 2, x: 0, y: 0, angle: 0, weaponType: 'shotgun', ownerEntityId: 200 });

      const all = tracker.getAllStats();
      expect(all.size).toBe(2);
      expect(all.get('player1')?.shotsFired).toBe(1);
      expect(all.get('player2')?.shotsFired).toBe(2);
    });
  });

  describe('destroy', () => {
    it('unsubscribes from all events', () => {
      const { eventBus, tracker } = setup();
      tracker.destroy();

      // Events after destroy should not be tracked
      eventBus.emit('shot:fired', { pellets: 1, x: 0, y: 0, angle: 0, weaponType: 'pistol', ownerEntityId: 100 });
      // Stats were cleared
      expect(tracker.getStats('player1')).toBeUndefined();
    });
  });
});

import { describe, expect, it, vi } from 'vitest';

import { KillStreakTracker, STREAK_TIERS } from './kill-streak-tracker';

describe('KillStreakTracker', () => {
  it('does not fire for a single kill', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    expect(cb).not.toHaveBeenCalled();
  });

  it('fires double_kill for 2 rapid kills', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    tracker.recordKill(1500);

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'double_kill', kills: 2 }),
      2,
    );
  });

  it('fires multi_kill for 3 rapid kills', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    tracker.recordKill(1200);
    tracker.recordKill(1400);

    expect(cb).toHaveBeenCalledTimes(2); // double_kill + multi_kill
    expect(cb).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'multi_kill', kills: 3 }),
      3,
    );
  });

  it('fires all tiers up to god_like for 7+ kills', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    for (let i = 0; i < 7; i++) {
      tracker.recordKill(1000 + i * 100);
    }

    // Should have fired: double (2), multi (3), mega (4), ultra (5), monster (6), god_like (7)
    expect(cb).toHaveBeenCalledTimes(6);
    expect(cb).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'god_like', kills: 7 }),
      7,
    );
  });

  it('stays on god_like for kills beyond 7', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    for (let i = 0; i < 10; i++) {
      tracker.recordKill(1000 + i * 100);
    }

    // god_like first fired at 7, then again at 8, 9, 10
    const godLikeCalls = cb.mock.calls.filter(
      (args: unknown[]) => (args[0] as { key: string }).key === 'god_like',
    );
    expect(godLikeCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('resets streak counter and allows new streak after gap', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    tracker.recordKill(1500); // double_kill (2 in window)
    expect(cb).toHaveBeenCalledTimes(1);

    // Gap — both old kills expire, then start new rapid streak
    tracker.recordKill(5000); // only 1 in window (1000 and 1500 pruned)
    tracker.recordKill(5200); // 2 in window → new double_kill

    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'double_kill' }),
      2,
    );
  });

  it('does not fire streak when kills are too far apart', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    tracker.recordKill(5000); // 4s gap — only 1 kill in window

    expect(cb).not.toHaveBeenCalled();
  });

  it('reset() clears all state', () => {
    const tracker = new KillStreakTracker();
    const cb = vi.fn();
    tracker.onStreak(cb);

    tracker.recordKill(1000);
    tracker.recordKill(1200);
    expect(cb).toHaveBeenCalledTimes(1);

    tracker.reset();
    cb.mockClear();

    // After reset, a single kill should not trigger
    tracker.recordKill(2000);
    expect(cb).not.toHaveBeenCalled();

    // But two rapid kills should trigger double_kill again
    tracker.recordKill(2200);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'double_kill' }),
      2,
    );
  });

  it('exports all 6 streak tiers', () => {
    expect(STREAK_TIERS).toHaveLength(6);
    expect(STREAK_TIERS[0]?.key).toBe('double_kill');
    expect(STREAK_TIERS[5]?.key).toBe('god_like');
  });
});

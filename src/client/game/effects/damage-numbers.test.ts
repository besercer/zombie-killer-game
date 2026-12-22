import { describe, expect, it } from 'vitest';

import { DamageNumberManager } from './damage-numbers';

describe('DamageNumberManager', () => {
  it('starts with no active numbers', () => {
    const dm = new DamageNumberManager();
    expect(dm.activeCount).toBe(0);
  });

  it('spawns a damage number', () => {
    const dm = new DamageNumberManager();
    dm.spawn(100, 200, 25);
    expect(dm.activeCount).toBe(1);
    expect(dm.getActive()[0]?.value).toBe(25);
    expect(dm.getActive()[0]?.x).toBe(100);
    expect(dm.getActive()[0]?.y).toBe(200);
  });

  it('floats upward over time', () => {
    const dm = new DamageNumberManager();
    dm.spawn(100, 200, 25);
    const initialY = dm.getActive()[0]?.y ?? 0;

    dm.update(100); // 100ms

    const newY = dm.getActive()[0]?.y ?? 0;
    expect(newY).toBeLessThan(initialY);
  });

  it('removes expired numbers', () => {
    const dm = new DamageNumberManager();
    dm.spawn(0, 0, 10);
    expect(dm.activeCount).toBe(1);

    dm.update(700); // Exceeds 600ms lifetime
    expect(dm.activeCount).toBe(0);
  });

  it('decreases life over time', () => {
    const dm = new DamageNumberManager();
    dm.spawn(0, 0, 10);
    const initial = dm.getActive()[0]?.life ?? 0;

    dm.update(100);

    expect(dm.getActive()[0]?.life).toBe(initial - 100);
  });

  it('can spawn multiple numbers', () => {
    const dm = new DamageNumberManager();
    dm.spawn(0, 0, 10);
    dm.spawn(50, 50, 20);
    dm.spawn(100, 100, 30);
    expect(dm.activeCount).toBe(3);
  });

  it('clear removes all active numbers', () => {
    const dm = new DamageNumberManager();
    dm.spawn(0, 0, 10);
    dm.spawn(50, 50, 20);
    dm.spawn(100, 100, 30);
    expect(dm.activeCount).toBe(3);

    dm.clear();

    expect(dm.activeCount).toBe(0);
    expect(dm.getActive()).toHaveLength(0);
  });

  it('clear works when no numbers are active', () => {
    const dm = new DamageNumberManager();
    dm.clear();
    expect(dm.activeCount).toBe(0);
  });

  it('does nothing when disabled', () => {
    const dm = new DamageNumberManager();
    dm.setEnabled(false);
    dm.spawn(0, 0, 10);
    expect(dm.activeCount).toBe(0);
  });

  it('starts enabled', () => {
    const dm = new DamageNumberManager();
    expect(dm.isEnabled).toBe(true);
  });
});

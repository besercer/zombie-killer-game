import { describe, expect, it } from 'vitest';

import { Hitmarker } from './hitmarker';

describe('Hitmarker', () => {
  it('starts inactive', () => {
    const hm = new Hitmarker();
    expect(hm.isActive).toBe(false);
    expect(hm.opacity).toBe(0);
  });

  it('becomes active after trigger', () => {
    const hm = new Hitmarker();
    hm.trigger();
    expect(hm.isActive).toBe(true);
    expect(hm.opacity).toBe(1);
  });

  it('fades over duration', () => {
    const hm = new Hitmarker(100);
    hm.trigger();
    hm.update(50); // 50% through
    expect(hm.opacity).toBe(0.5);
    expect(hm.isActive).toBe(true);
  });

  it('becomes inactive after duration', () => {
    const hm = new Hitmarker(100);
    hm.trigger();
    hm.update(100);
    expect(hm.isActive).toBe(false);
    expect(hm.opacity).toBe(0);
  });

  it('can be re-triggered', () => {
    const hm = new Hitmarker(100);
    hm.trigger();
    hm.update(80); // Nearly expired
    hm.trigger(); // Reset
    expect(hm.opacity).toBe(1);
  });

  it('can be disabled', () => {
    const hm = new Hitmarker();
    hm.setEnabled(false);
    hm.trigger();
    expect(hm.isActive).toBe(false);
  });

  it('disabling clears active hitmarker', () => {
    const hm = new Hitmarker();
    hm.trigger();
    hm.setEnabled(false);
    expect(hm.isActive).toBe(false);
  });

  it('starts enabled', () => {
    const hm = new Hitmarker();
    expect(hm.isEnabled).toBe(true);
  });
});

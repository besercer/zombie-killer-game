/* eslint-disable @typescript-eslint/unbound-method */
import { describe, expect, it, vi } from 'vitest';

import type { ParticleSystem } from '../particles/particle-system';

import { PlayerMovementVFX } from './player-movement-vfx';

function mockParticles(): ParticleSystem {
  return {
    emit: vi.fn(),
    emitDirectional: vi.fn(),
  } as unknown as ParticleSystem;
}

describe('PlayerMovementVFX', () => {
  it('emits dust particles when moving fast', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);

    // First frame: establish position
    vfx.update(0, 0, 16);
    // Second frame: move fast (200 px/s = 3.2px per 16ms frame)
    vfx.update(3.5, 0, 16);
    // Third frame: continue moving, exceed dust interval (150ms)
    for (let i = 0; i < 10; i++) {
      vfx.update(3.5 + (i + 1) * 3.5, 0, 16);
    }

    expect(ps.emit).toHaveBeenCalledWith('player_dust', expect.any(Number), expect.any(Number));
  });

  it('does not emit dust when moving slowly', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);

    vfx.update(0, 0, 16);
    // Move very slowly (< 50% of 200 = 100 px/s)
    for (let i = 0; i < 20; i++) {
      vfx.update(i * 0.5, 0, 16);
    }

    expect(ps.emit).not.toHaveBeenCalledWith('player_dust', expect.any(Number), expect.any(Number));
  });

  it('emits brake dust when stopping', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);

    // Moving fast
    vfx.update(0, 0, 16);
    vfx.update(4, 0, 16);
    // Stop
    vfx.update(4, 0, 16);

    expect(ps.emit).toHaveBeenCalledWith('brake_dust', 4, 0);
  });

  it('provides recoil offset after trigger', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);

    vfx.triggerRecoil(0); // firing right
    const offset = vfx.getRecoilOffset();
    expect(offset.x).toBeLessThan(0); // nudge left (opposite)
    expect(Math.abs(offset.y)).toBeLessThan(0.1);
  });

  it('recoil decays over time', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);

    vfx.triggerRecoil(0);
    vfx.update(0, 0, 50); // half of 100ms duration
    const mid = vfx.getRecoilOffset();
    vfx.update(0, 0, 60); // past duration
    const end = vfx.getRecoilOffset();

    expect(Math.abs(mid.x)).toBeGreaterThan(0);
    expect(end.x).toBe(0);
    expect(end.y).toBe(0);
  });

  it('does nothing when disabled', () => {
    const ps = mockParticles();
    const vfx = new PlayerMovementVFX(ps);
    vfx.setEnabled(false);

    vfx.update(0, 0, 16);
    vfx.update(4, 0, 16);
    vfx.update(4, 0, 16);
    vfx.triggerRecoil(0);

    expect(ps.emit).not.toHaveBeenCalled();
    expect(vfx.getRecoilOffset()).toEqual({ x: 0, y: 0 });
  });
});

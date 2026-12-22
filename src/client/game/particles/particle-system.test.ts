import { describe, expect, it } from 'vitest';

import { ParticleSystem } from './particle-system';

describe('ParticleSystem', () => {
  describe('emit', () => {
    it('spawns particles for a known effect', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 100, 200);
      // blood effect has count: 10
      expect(ps.activeCount).toBe(10);
    });

    it('ignores unknown effect names', () => {
      const ps = new ParticleSystem();
      ps.emit('nonexistent', 0, 0);
      expect(ps.activeCount).toBe(0);
    });

    it('sets particle position to emit coordinates', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 150, 250);
      const particles = ps.getActive();
      for (const p of particles) {
        expect(p.x).toBe(150);
        expect(p.y).toBe(250);
      }
    });

    it('gives particles velocity', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 0, 0);
      const particles = ps.getActive();
      // At least some should have non-zero velocity
      const hasVelocity = particles.some((p) => p.vx !== 0 || p.vy !== 0);
      expect(hasVelocity).toBe(true);
    });

    it('sets lifetime from config', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 0, 0);
      // blood lifetime: 500ms
      for (const p of ps.getActive()) {
        expect(p.maxLife).toBe(500);
        expect(p.life).toBe(500);
      }
    });

    it('does nothing when disabled', () => {
      const ps = new ParticleSystem();
      ps.setEnabled(false);
      ps.emit('blood', 0, 0);
      expect(ps.activeCount).toBe(0);
    });
  });

  describe('emitDirectional', () => {
    it('spawns particles in a directional cone', () => {
      const ps = new ParticleSystem();
      ps.emitDirectional('muzzle_flash', 100, 100, 0);
      expect(ps.activeCount).toBe(3); // muzzle_flash count: 3
    });

    it('does nothing when disabled', () => {
      const ps = new ParticleSystem();
      ps.setEnabled(false);
      ps.emitDirectional('muzzle_flash', 0, 0, 0);
      expect(ps.activeCount).toBe(0);
    });
  });

  describe('update', () => {
    it('moves particles based on velocity', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 0, 0);
      const before = ps.getActive().map((p) => ({ x: p.x, y: p.y }));

      ps.update(16); // One tick

      const after = ps.getActive();
      // At least some particles should have moved
      const anyMoved = after.some((a, i) => {
        const b = before[i];
        return b !== undefined && (a.x !== b.x || a.y !== b.y);
      });
      expect(anyMoved).toBe(true);
    });

    it('removes expired particles', () => {
      const ps = new ParticleSystem();
      ps.emit('muzzle_flash', 0, 0); // 100ms lifetime
      expect(ps.activeCount).toBe(3);

      ps.update(100); // Exceeds lifetime
      expect(ps.activeCount).toBe(0);
    });

    it('decreases particle life over time', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 0, 0);
      const first = ps.getActive()[0];
      expect(first).toBeDefined();
      const initialLife = first?.life ?? 0;

      ps.update(50);

      const updated = ps.getActive()[0];
      expect(updated?.life).toBe(initialLife - 50);
    });

    it('applies drag to velocity', () => {
      const ps = new ParticleSystem();
      ps.emit('explosion', 0, 0);
      const particles = ps.getActive();
      const initialSpeeds = particles.map((p) => Math.sqrt(p.vx * p.vx + p.vy * p.vy));

      ps.update(16);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const initSpeed = initialSpeeds[i];
        if (!p || initSpeed === undefined) continue;
        const newSpeed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        expect(newSpeed).toBeLessThan(initSpeed);
      }
    });

    it('recycles expired particles back to pool', () => {
      const ps = new ParticleSystem();
      ps.emit('muzzle_flash', 0, 0); // 3 particles, 100ms
      expect(ps.activeCount).toBe(3);

      ps.update(110);
      expect(ps.activeCount).toBe(0);

      // Can emit more (pool recycled)
      ps.emit('muzzle_flash', 0, 0);
      expect(ps.activeCount).toBe(3);
    });
  });

  describe('enable/disable', () => {
    it('starts enabled', () => {
      const ps = new ParticleSystem();
      expect(ps.isEnabled).toBe(true);
    });

    it('can be disabled', () => {
      const ps = new ParticleSystem();
      ps.setEnabled(false);
      expect(ps.isEnabled).toBe(false);
    });

    it('can be re-enabled', () => {
      const ps = new ParticleSystem();
      ps.setEnabled(false);
      ps.setEnabled(true);
      expect(ps.isEnabled).toBe(true);

      ps.emit('blood', 0, 0);
      expect(ps.activeCount).toBe(10);
    });
  });

  describe('clear', () => {
    it('removes all active particles', () => {
      const ps = new ParticleSystem();
      ps.emit('explosion', 0, 0);
      expect(ps.activeCount).toBeGreaterThan(0);

      ps.clear();
      expect(ps.activeCount).toBe(0);
    });

    it('returns particles to pool for reuse', () => {
      const ps = new ParticleSystem();
      ps.emit('explosion', 0, 0); // 20 particles
      ps.clear();

      // Can still emit after clear
      ps.emit('explosion', 0, 0);
      expect(ps.activeCount).toBe(20);
    });
  });

  describe('multiple effects', () => {
    it('can mix different effect types', () => {
      const ps = new ParticleSystem();
      ps.emit('blood', 0, 0);      // 10
      ps.emit('explosion', 50, 50); // 20
      expect(ps.activeCount).toBe(30);
    });

    it('handles high particle counts', () => {
      const ps = new ParticleSystem();
      // Emit many explosions
      for (let i = 0; i < 40; i++) {
        ps.emit('explosion', i * 10, 0); // 20 each = 800
      }
      expect(ps.activeCount).toBe(800);

      // Update should handle all of them
      ps.update(16);
      expect(ps.activeCount).toBe(800); // Still alive (600ms lifetime)

      // All expire
      ps.update(700);
      expect(ps.activeCount).toBe(0);
    });
  });
});

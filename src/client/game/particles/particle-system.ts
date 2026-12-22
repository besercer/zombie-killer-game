import { particleConfig } from '@shared/config';
import type { ParticleEffect } from '@shared/config';
import { ObjectPool } from '@shared/game/pool/object-pool';

/** A single particle with position, velocity, and lifetime. */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  fadeOut: boolean;
}

/**
 * Lightweight particle system using ObjectPool for GC-free recycling.
 *
 * Does NOT depend on PixiJS — stores pure data. The renderer reads
 * active particles each frame and draws them.
 */
export class ParticleSystem {
  private readonly pool: ObjectPool<Particle>;
  private readonly active: Particle[] = [];
  private enabled = true;

  constructor() {
    this.pool = new ObjectPool<Particle>({
      factory: () => ({
        x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 0,
        size: 3, color: 0xffffff, fadeOut: true,
      }),
      reset: (p) => {
        p.x = 0; p.y = 0; p.vx = 0; p.vy = 0;
        p.life = 0; p.maxLife = 0;
        p.size = 3; p.color = 0xffffff; p.fadeOut = true;
      },
      initialSize: particleConfig.poolSize,
      maxSize: particleConfig.maxPoolSize,
    });
  }

  /** Emit a burst of particles at position using a named effect from config. */
  emit(effectName: string, x: number, y: number): void {
    if (!this.enabled) return;

    const effect = particleConfig.effects[effectName] as ParticleEffect | undefined;
    if (!effect) return;

    const color = parseInt(effect.color.replace('0x', ''), 16);

    for (let i = 0; i < effect.count; i++) {
      const p = this.pool.acquire();
      if (!p) break; // Pool exhausted

      const angle = Math.random() * Math.PI * 2;
      const speed = effect.speed * (0.5 + Math.random() * 0.5);

      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = effect.lifetime;
      p.maxLife = effect.lifetime;
      p.size = effect.size * (0.7 + Math.random() * 0.6);
      p.color = color;
      p.fadeOut = effect.fadeOut;

      this.active.push(p);
    }
  }

  /** Emit a directional burst (e.g., muzzle flash in firing direction). */
  emitDirectional(effectName: string, x: number, y: number, angle: number): void {
    if (!this.enabled) return;

    const effect = particleConfig.effects[effectName] as ParticleEffect | undefined;
    if (!effect) return;

    const color = parseInt(effect.color.replace('0x', ''), 16);
    const spread = Math.PI / 4; // 45° cone

    for (let i = 0; i < effect.count; i++) {
      const p = this.pool.acquire();
      if (!p) break;

      const a = angle + (Math.random() - 0.5) * spread;
      const speed = effect.speed * (0.5 + Math.random() * 0.5);

      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.life = effect.lifetime;
      p.maxLife = effect.lifetime;
      p.size = effect.size * (0.7 + Math.random() * 0.6);
      p.color = color;
      p.fadeOut = effect.fadeOut;

      this.active.push(p);
    }
  }

  /** Update all active particles. Call once per tick with dt in ms. */
  update(dt: number): void {
    const dtSec = dt / 1000;
    let writeIdx = 0;

    for (let readIdx = 0; readIdx < this.active.length; readIdx++) {
      const p = this.active[readIdx];
      if (!p) continue;

      p.life -= dt;

      if (p.life <= 0) {
        this.pool.release(p);
        continue;
      }

      // Apply velocity with drag
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vx *= 0.95;
      p.vy *= 0.95;

      this.active[writeIdx] = p;
      writeIdx++;
    }

    this.active.length = writeIdx;
  }

  /** Get all active particles for rendering. */
  getActive(): ReadonlyArray<Particle> {
    return this.active;
  }

  /** Number of currently active particles. */
  get activeCount(): number {
    return this.active.length;
  }

  /** Enable or disable particle spawning. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Whether particle spawning is enabled. */
  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Remove all active particles immediately. */
  clear(): void {
    while (this.active.length > 0) {
      const p = this.active.pop();
      if (p) {
        this.pool.release(p);
      }
    }
  }
}

import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import type { World } from '@shared/game/ecs/World';
import type { Container } from 'pixi.js';
import { Graphics } from 'pixi.js';

import { PROJECTILE_VISUALS, PROJECTILE_VISUAL_DEFAULT } from './renderer-constants';

/**
 * Renders projectile entities with weapon-type-specific visuals.
 *
 * - pistol: small white circle
 * - shotgun: small amber circle
 * - mg: blue elongated rect
 * - sniper: white elongated rect
 */
export class ProjectileRenderer {
  private readonly sprites = new Map<number, Graphics>();

  constructor(
    private readonly container: Container,
    private readonly world: World,
  ) {}

  update(): void {
    const active = new Set<number>();
    for (const [entity, pTransform, projectile] of this.world.query(TransformStore, ProjectileStore)) {
      active.add(entity);
      let sprite = this.sprites.get(entity);
      if (!sprite) {
        const vis = PROJECTILE_VISUALS[projectile.weaponType] ?? PROJECTILE_VISUAL_DEFAULT;
        sprite = new Graphics();
        if (vis.shape === 'circle') {
          sprite.circle(0, 0, vis.w);
          sprite.fill(vis.color);
        } else {
          sprite.rect(-vis.w / 2, -vis.h / 2, vis.w, vis.h);
          sprite.fill(vis.color);
        }
        this.container.addChild(sprite);
        this.sprites.set(entity, sprite);
      }
      sprite.x = pTransform.x;
      sprite.y = pTransform.y;
      sprite.rotation = Math.atan2(projectile.vy, projectile.vx);
    }

    for (const [entity, sprite] of this.sprites) {
      if (!active.has(entity)) {
        this.container.removeChild(sprite);
        sprite.destroy();
        this.sprites.delete(entity);
      }
    }
  }

  destroy(): void {
    for (const [, sprite] of this.sprites) {
      this.container.removeChild(sprite);
      sprite.destroy();
    }
    this.sprites.clear();
  }
}

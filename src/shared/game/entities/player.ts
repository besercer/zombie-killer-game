import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import type { EntityId } from '../ecs/Entity';
import type { World } from '../ecs/World';

interface PlayerConfig {
  speed: number;
  maxHp: number;
  iFrameDuration: number;
  damageFlashDuration: number;
}

/**
 * Create a player entity with Transform, PlayerTag, and Health components.
 * Player starts at the given position facing right (rotation = 0).
 */
export function createPlayer(
  world: World,
  x: number,
  y: number,
  config: PlayerConfig,
): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed: config.speed });
  world.addComponent(entity, HealthStore, {
    current: config.maxHp,
    max: config.maxHp,
    iFrameTimer: 0,
    iFrameDuration: config.iFrameDuration,
    damageFlashTimer: 0,
    damageFlashDuration: config.damageFlashDuration,
  });

  return entity;
}

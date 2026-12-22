import { resetAllComponentStores } from '@shared/game/components/registry';
import { beforeEach, describe, expect, it } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';

import { createPlayer } from './player';

const TEST_CONFIG = { speed: 200, maxHp: 100, iFrameDuration: 500, damageFlashDuration: 200 };

describe('createPlayer', () => {
  let world: World;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(HealthStore);
  });

  it('creates an entity with Transform component', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    expect(TransformStore.has(id)).toBe(true);
  });

  it('creates an entity with PlayerTag component', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    expect(PlayerTagStore.has(id)).toBe(true);
  });

  it('creates an entity with Health component', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    expect(HealthStore.has(id)).toBe(true);
  });

  it('sets position to specified coordinates', () => {
    const id = createPlayer(world, 150, 250, TEST_CONFIG);
    const t = TransformStore.get(id);
    expect(t).toBeDefined();
    expect(t?.x).toBe(150);
    expect(t?.y).toBe(250);
  });

  it('sets initial rotation to 0 (facing right)', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    const t = TransformStore.get(id);
    expect(t).toBeDefined();
    expect(t?.rotation).toBe(0);
  });

  it('stores speed from config in PlayerTag', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    const tag = PlayerTagStore.get(id);
    expect(tag).toBeDefined();
    expect(tag?.speed).toBe(200);
  });

  it('initializes Health at maxHP', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    const h = HealthStore.get(id);
    expect(h).toBeDefined();
    expect(h?.current).toBe(100);
    expect(h?.max).toBe(100);
  });

  it('initializes i-frame timer at 0', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    const h = HealthStore.get(id);
    expect(h?.iFrameTimer).toBe(0);
    expect(h?.iFrameDuration).toBe(500);
  });

  it('returns a valid entity ID', () => {
    const id = createPlayer(world, 100, 200, TEST_CONFIG);
    expect(world.isAlive(id)).toBe(true);
  });
});

import { zombiesConfig, waveConfig } from '@shared/config';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { describe, expect, it, beforeEach } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';
import { ZombieManager } from '../entities/zombie';
import { EventBus } from '../events/event-bus';

import type { ItemSpawnSystem } from './item-spawn-system';
import { ZombieAISystem } from './zombie-ai-system';
import { ZombieDeathSystem } from './zombie-death-system';

// Item creation is covered by item-spawn-system.test.ts — these tests only
// exercise splitter/screamer/shielded mechanics, so a no-op stub is enough.
const STUB_ITEM_SPAWN_SYSTEM = { trySpawnKillDrop: (): void => {} } as unknown as ItemSpawnSystem;

function createWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(ZombieTagStore);
  world.registerStore(HealthStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(ProjectileStore);
  world.registerStore(ZombiePathStore);
  return world;
}

function addPlayer(world: World, x: number, y: number): number {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x, y, rotation: 0 });
  world.addComponent(entity, PlayerTagStore, { speed: 200 });
  world.addComponent(entity, HealthStore, {
    current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 500,
    damageFlashTimer: 0, damageFlashDuration: 200,
  });
  return entity;
}

describe('new zombie types (DD2 Phase 5)', () => {
  let world: World;
  let manager: ZombieManager;

  beforeEach(() => {
    resetAllComponentStores();
    world = createWorld();
    manager = new ZombieManager(world);
  });

  describe('config', () => {
    it('declares all four new types with their mechanics', () => {
      expect(zombiesConfig['splitter']?.splitInto).toBe('spawnling');
      expect(zombiesConfig['spawnling']).toBeDefined();
      expect(zombiesConfig['screamer']?.screamRadius).toBe(220);
      expect(zombiesConfig['shielded']?.frontalDamageReduction).toBe(0.75);
      expect(zombiesConfig['tank']?.knockbackResistance).toBe(0.7);
    });

    it('unlocks the new types at the planned waves, spawnling never in the pool', () => {
      expect(waveConfig.typeUnlocks['splitter']).toBe(12);
      expect(waveConfig.typeUnlocks['screamer']).toBe(16);
      expect(waveConfig.typeUnlocks['shielded']).toBe(20);
      expect(waveConfig.typeWeights['spawnling']).toBeUndefined();
    });
  });

  describe('splitter', () => {
    it('bursts into its spawnlings on death', () => {
      const config = zombiesConfig['splitter'];
      if (!config) throw new Error('splitter config missing');
      const eventBus = new EventBus();
      const deathSystem = new ZombieDeathSystem(manager, STUB_ITEM_SPAWN_SYSTEM, eventBus);

      const splitter = manager.spawn({ x: 200, y: 200, zombieType: 'splitter', config });
      if (splitter === undefined) throw new Error('spawn failed');
      const health = HealthStore.get(splitter);
      if (!health) throw new Error('health missing');
      health.current = 0;

      deathSystem.update(world, 16);

      const spawnlings = [...world.query(ZombieTagStore)].filter(([, z]) => z.zombieType === 'spawnling');
      expect(spawnlings).toHaveLength(2);
      // Spawnlings appear around the corpse
      for (const [entity] of spawnlings) {
        const t = TransformStore.get(entity);
        expect(t).toBeDefined();
        if (t) {
          expect(Math.hypot(t.x - 200, t.y - 200)).toBeLessThan(64);
        }
      }
    });

    it('marks spawnlings as outside the wave budget (#611)', () => {
      const config = zombiesConfig['splitter'];
      if (!config) throw new Error('splitter config missing');
      const deathSystem = new ZombieDeathSystem(manager, STUB_ITEM_SPAWN_SYSTEM, new EventBus());

      const splitter = manager.spawn({ x: 200, y: 200, zombieType: 'splitter', config });
      if (splitter === undefined) throw new Error('spawn failed');
      // The splitter itself is a budgeted wave zombie
      expect(ZombieTagStore.get(splitter)?.countsTowardWave).toBe(true);

      const health = HealthStore.get(splitter);
      if (!health) throw new Error('health missing');
      health.current = 0;
      deathSystem.update(world, 16);

      const spawnlings = [...world.query(ZombieTagStore)].filter(([, z]) => z.zombieType === 'spawnling');
      expect(spawnlings).toHaveLength(2);
      for (const [, tag] of spawnlings) {
        // Counting these would push the kill counter past the wave budget and
        // end the wave while budgeted zombies (and the boss) are still alive.
        expect(tag.countsTowardWave).toBe(false);
      }
    });

    it('does not split twice for the same death', () => {
      const config = zombiesConfig['splitter'];
      if (!config) throw new Error('splitter config missing');
      const deathSystem = new ZombieDeathSystem(manager, STUB_ITEM_SPAWN_SYSTEM, new EventBus());

      const splitter = manager.spawn({ x: 200, y: 200, zombieType: 'splitter', config });
      if (splitter === undefined) throw new Error('spawn failed');
      const health = HealthStore.get(splitter);
      if (health) health.current = 0;

      deathSystem.update(world, 16);
      deathSystem.update(world, 16);

      const spawnlings = [...world.query(ZombieTagStore)].filter(([, z]) => z.zombieType === 'spawnling');
      expect(spawnlings).toHaveLength(2);
    });
  });

  describe('screamer', () => {
    it('buffs zombies in radius and emits zombie:screamed', () => {
      const screamerConfig = zombiesConfig['screamer'];
      const standardConfig = zombiesConfig['standard'];
      if (!screamerConfig || !standardConfig) throw new Error('config missing');
      addPlayer(world, 900, 900); // Far away — no contact interference
      const eventBus = new EventBus();
      const ai = new ZombieAISystem(undefined, undefined, eventBus);

      const screamer = manager.spawn({ x: 100, y: 100, zombieType: 'screamer', config: screamerConfig });
      const near = manager.spawn({ x: 200, y: 100, zombieType: 'standard', config: standardConfig }); // 100px
      const far = manager.spawn({ x: 600, y: 100, zombieType: 'standard', config: standardConfig }); // 500px
      if (screamer === undefined || near === undefined || far === undefined) throw new Error('spawn failed');

      let screamed: { radius: number } | null = null;
      eventBus.on('zombie:screamed', (data) => { screamed = data; });

      // First scream fires after a full cooldown cycle (6 s). Split into two
      // ticks — one giant dt would also expire the fresh buff immediately.
      ai.update(world, 5000);
      ai.update(world, 1100);

      expect(screamed).not.toBeNull();
      expect(ZombieTagStore.get(near)?.buffTimerMs ?? 0).toBeGreaterThan(0);
      expect(ZombieTagStore.get(near)?.buffSpeedMultiplier).toBeCloseTo(1.35, 5);
      expect(ZombieTagStore.get(far)?.buffTimerMs ?? 0).toBe(0);
    });

    it('buff wears off after its duration without ever mutating base speed', () => {
      const screamerConfig = zombiesConfig['screamer'];
      const standardConfig = zombiesConfig['standard'];
      if (!screamerConfig || !standardConfig) throw new Error('config missing');
      addPlayer(world, 900, 900);
      const ai = new ZombieAISystem(undefined, undefined, new EventBus());

      manager.spawn({ x: 100, y: 100, zombieType: 'screamer', config: screamerConfig });
      const near = manager.spawn({ x: 200, y: 100, zombieType: 'standard', config: standardConfig });
      if (near === undefined) throw new Error('spawn failed');

      ai.update(world, 5000);
      ai.update(world, 1100); // Scream fires
      const baseSpeed = zombiesConfig['standard']?.speed;
      expect(ZombieTagStore.get(near)?.speed).toBe(baseSpeed); // Never mutated
      expect(ZombieTagStore.get(near)?.buffTimerMs ?? 0).toBeGreaterThan(0);

      ai.update(world, 4500); // Buff duration (4 s) expires
      expect(ZombieTagStore.get(near)?.buffTimerMs ?? 0).toBe(0);
    });
  });
});

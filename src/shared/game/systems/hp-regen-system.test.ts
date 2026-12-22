import { beforeEach, describe, expect, it } from 'vitest';

import { CharacterClassStore } from '../components/character-class';
import { HealthStore } from '../components/health';
import { World } from '../ecs/World';

import { HpRegenSystem } from './hp-regen-system';

describe('HpRegenSystem', () => {
  let world: World;
  let system: HpRegenSystem;

  beforeEach(() => {
    world = new World();
    system = new HpRegenSystem();
  });

  it('does not regen entity without CharacterClass component', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 50, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    system.update(world, 500);
    expect(HealthStore.get(entity)?.current).toBe(50);
  });

  it('does not regen entity without hpRegenPerSec passive', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 50, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'soldier', passives: {} });
    system.update(world, 500);
    expect(HealthStore.get(entity)?.current).toBe(50);
  });

  it('regens HP over time for medic class', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 80, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'medic', passives: { hpRegenPerSec: 0.2 } });
    // 500ms → accumulated >= 250 → processes: dtSec = 0.5, regen = 0.1 HP
    system.update(world, 500);
    const hp = HealthStore.get(entity)?.current ?? 0;
    expect(hp).toBeGreaterThan(80);
    expect(hp).toBeLessThanOrEqual(100);
  });

  it('does not regen beyond max HP', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 99, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'medic', passives: { hpRegenPerSec: 100 } });
    system.update(world, 500);
    expect(HealthStore.get(entity)?.current).toBe(100);
  });

  it('does not regen dead entity (hp <= 0)', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 0, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'medic', passives: { hpRegenPerSec: 10 } });
    system.update(world, 500);
    expect(HealthStore.get(entity)?.current).toBe(0);
  });

  it('does not regen entity at full HP', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'medic', passives: { hpRegenPerSec: 10 } });
    system.update(world, 500);
    expect(HealthStore.get(entity)?.current).toBe(100);
  });

  it('reset() clears accumulated time', () => {
    const entity = world.createEntity();
    HealthStore.set(entity, { current: 50, max: 100, iFrameTimer: 0, iFrameDuration: 0, damageFlashTimer: 0, damageFlashDuration: 0 });
    CharacterClassStore.set(entity, { classId: 'medic', passives: { hpRegenPerSec: 10 } });
    system.update(world, 200); // < 250ms threshold, no regen
    system.reset();
    system.update(world, 200); // accumulated reset, still < 250ms
    // After reset the 200ms progress was cleared, so no regen
    expect(HealthStore.get(entity)?.current).toBe(50);
  });
});

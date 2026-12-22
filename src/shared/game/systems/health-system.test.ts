import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Health } from '../components/health';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { World } from '../ecs/World';

import { HealthSystem, applyDamage, applyShield, healHealth, setInvulnerable } from './health-system';

function makeHealth(overrides: Partial<Health> = {}): Health {
  return {
    current: 100,
    max: 100,
    iFrameTimer: 0,
    iFrameDuration: 500,
    damageFlashTimer: 0,
    damageFlashDuration: 200,
    ...overrides,
  };
}

describe('god mode (invulnerable)', () => {
  // Regression guard: the DevOverlay god-mode checkbox existed for two sprints
  // wired to an empty callback — isGodMode() had no consumer, so damage still
  // applied. Nothing failed, because nothing tested it.
  it('blocks all damage while invulnerable', () => {
    const h = makeHealth({ invulnerable: true });
    expect(applyDamage(h, 999)).toBe(0);
    expect(h.current).toBe(100);
  });

  it('does not start i-frames or damage flash while invulnerable', () => {
    const h = makeHealth({ invulnerable: true });
    applyDamage(h, 10);
    expect(h.iFrameTimer).toBe(0);
    expect(h.damageFlashTimer).toBe(0);
  });

  it('takes damage again once invulnerability is switched off', () => {
    const h = makeHealth({ invulnerable: true });
    applyDamage(h, 30);
    expect(h.current).toBe(100);
    h.invulnerable = false;
    expect(applyDamage(h, 30)).toBe(30);
    expect(h.current).toBe(70);
  });

  it('setInvulnerable toggles the flag on an entity with Health', () => {
    const world = new World();
    world.registerStore(HealthStore);
    const entity = world.createEntity();
    world.addComponent(entity, HealthStore, makeHealth());

    const health = HealthStore.get(entity);
    if (!health) throw new Error('expected Health component');

    setInvulnerable(world, entity, true);
    expect(health.invulnerable).toBe(true);
    expect(applyDamage(health, 50)).toBe(0);

    setInvulnerable(world, entity, false);
    expect(applyDamage(health, 50)).toBe(50);
  });

  it('setInvulnerable is a no-op for an entity without Health', () => {
    const world = new World();
    world.registerStore(HealthStore);
    const entity = world.createEntity();
    expect(() => { setInvulnerable(world, entity, true); }).not.toThrow();
  });
});

describe('applyDamage', () => {
  it('reduces current HP by damage amount', () => {
    const h = makeHealth();
    const dealt = applyDamage(h, 30);
    expect(dealt).toBe(30);
    expect(h.current).toBe(70);
  });

  it('does not reduce HP below 0', () => {
    const h = makeHealth({ current: 10 });
    const dealt = applyDamage(h, 50);
    expect(dealt).toBe(10);
    expect(h.current).toBe(0);
  });

  it('starts i-frame timer on damage', () => {
    const h = makeHealth();
    applyDamage(h, 10);
    expect(h.iFrameTimer).toBe(500);
  });

  it('starts damage flash timer on damage', () => {
    const h = makeHealth();
    applyDamage(h, 10);
    expect(h.damageFlashTimer).toBe(200);
  });

  it('returns 0 and does nothing during i-frames', () => {
    const h = makeHealth({ iFrameTimer: 300 });
    const dealt = applyDamage(h, 50);
    expect(dealt).toBe(0);
    expect(h.current).toBe(100);
  });

  it('returns 0 when entity is already dead', () => {
    const h = makeHealth({ current: 0 });
    const dealt = applyDamage(h, 50);
    expect(dealt).toBe(0);
    expect(h.current).toBe(0);
  });

  it('drains the shield before HP and reports the absorbed hit', () => {
    const h = makeHealth({ shield: 25, shieldMax: 50 });
    const dealt = applyDamage(h, 10);
    expect(h.shield).toBe(15);
    expect(h.current).toBe(100); // HP untouched while armor holds
    expect(dealt).toBe(10); // absorbed damage still counts as a hit, not as an i-frame no-op
  });

  it('spills damage exceeding the shield over to HP', () => {
    const h = makeHealth({ shield: 20, shieldMax: 50 });
    const dealt = applyDamage(h, 35);
    expect(h.shield).toBe(0);
    expect(h.current).toBe(85);
    expect(dealt).toBe(35);
  });

  it('ignores the shield during i-frames', () => {
    const h = makeHealth({ shield: 25, shieldMax: 50, iFrameTimer: 300 });
    expect(applyDamage(h, 10)).toBe(0);
    expect(h.shield).toBe(25);
  });
});

describe('applyShield', () => {
  it('grants shield up to the cap', () => {
    const h = makeHealth();
    expect(applyShield(h, 25, 50)).toBe(25);
    expect(h.shield).toBe(25);
    expect(h.shieldMax).toBe(50);
  });

  it('clamps at the cap and reports what was actually added', () => {
    const h = makeHealth({ shield: 40, shieldMax: 50 });
    expect(applyShield(h, 25, 50)).toBe(10);
    expect(h.shield).toBe(50);
  });

  it('grants nothing when already full', () => {
    const h = makeHealth({ shield: 50, shieldMax: 50 });
    expect(applyShield(h, 25, 50)).toBe(0);
    expect(h.shield).toBe(50);
  });
});

describe('healHealth', () => {
  it('increases current HP by heal amount', () => {
    const h = makeHealth({ current: 60 });
    const healed = healHealth(h, 20);
    expect(healed).toBe(20);
    expect(h.current).toBe(80);
  });

  it('does not heal above max HP', () => {
    const h = makeHealth({ current: 90 });
    const healed = healHealth(h, 30);
    expect(healed).toBe(10);
    expect(h.current).toBe(100);
  });

  it('returns 0 when already at max HP', () => {
    const h = makeHealth({ current: 100 });
    const healed = healHealth(h, 20);
    expect(healed).toBe(0);
    expect(h.current).toBe(100);
  });
});

describe('HealthSystem', () => {
  let world: World;
  let system: HealthSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(HealthStore);
    eventBus = new EventBus();
    system = new HealthSystem(eventBus);
  });

  it('ticks down i-frame timer', () => {
    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ iFrameTimer: 500 }));
    system.update(world, 100);
    const h = HealthStore.get(e);
    expect(h).toBeDefined();
    expect((h as Health).iFrameTimer).toBe(400);
  });

  it('ticks down damage flash timer', () => {
    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ damageFlashTimer: 200 }));
    system.update(world, 80);
    const h = HealthStore.get(e);
    expect(h).toBeDefined();
    expect((h as Health).damageFlashTimer).toBe(120);
  });

  it('does not tick timers below 0', () => {
    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ iFrameTimer: 30, damageFlashTimer: 10 }));
    system.update(world, 100);
    const h = HealthStore.get(e);
    expect(h).toBeDefined();
    expect((h as Health).iFrameTimer).toBe(0);
    expect((h as Health).damageFlashTimer).toBe(0);
  });

  it('fires death event when HP reaches 0', () => {
    const onDeath = vi.fn();
    eventBus.on('entity:died', onDeath);

    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ current: 0 }));
    system.update(world, 16);

    expect(onDeath).toHaveBeenCalledWith({ entityId: e });
    expect(onDeath).toHaveBeenCalledTimes(1);
  });

  it('fires death event only once per entity', () => {
    const onDeath = vi.fn();
    eventBus.on('entity:died', onDeath);

    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ current: 0 }));
    system.update(world, 16);
    system.update(world, 16);
    system.update(world, 16);

    expect(onDeath).toHaveBeenCalledTimes(1);
  });

  it('does not fire death event when HP is above 0', () => {
    const onDeath = vi.fn();
    eventBus.on('entity:died', onDeath);

    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ current: 50 }));
    system.update(world, 16);

    expect(onDeath).not.toHaveBeenCalled();
  });

  it('reset clears dead entity tracking', () => {
    const onDeath = vi.fn();
    eventBus.on('entity:died', onDeath);

    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth({ current: 0 }));
    system.update(world, 16);
    expect(onDeath).toHaveBeenCalledTimes(1);

    system.reset();
    system.update(world, 16);
    expect(onDeath).toHaveBeenCalledTimes(2);
  });
});

describe('HealthSystem player damage detection', () => {
  let world: World;
  let system: HealthSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(HealthStore);
    world.registerStore(PlayerTagStore);
    eventBus = new EventBus();
    system = new HealthSystem(eventBus);
  });

  function makePlayer(health: Partial<Health> = {}): number {
    const e = world.createEntity();
    world.addComponent(e, HealthStore, makeHealth(health));
    world.addComponent(e, PlayerTagStore, { speed: 200 });
    return e;
  }

  it('emits player:damaged on HP loss', () => {
    const onDamaged = vi.fn();
    eventBus.on('player:damaged', onDamaged);

    const e = makePlayer();
    system.update(world, 16); // establish baseline
    const h = HealthStore.get(e) as Health;
    h.current = 80;
    system.update(world, 16);

    expect(onDamaged).toHaveBeenCalledWith({ amount: 20 });
  });

  it('emits player:damaged when armor absorbs the hit and HP never moves', () => {
    const onDamaged = vi.fn();
    eventBus.on('player:damaged', onDamaged);

    const e = makePlayer({ shield: 25, shieldMax: 50 });
    system.update(world, 16);
    const h = HealthStore.get(e) as Health;
    applyDamage(h, 10);
    system.update(world, 16);

    expect(h.current).toBe(100);
    expect(onDamaged).toHaveBeenCalledWith({ amount: 10 });
  });

  it('sums shield and HP loss of a hit that breaks through the armor', () => {
    const onDamaged = vi.fn();
    eventBus.on('player:damaged', onDamaged);

    const e = makePlayer({ shield: 5, shieldMax: 50 });
    system.update(world, 16);
    const h = HealthStore.get(e) as Health;
    applyDamage(h, 20);
    system.update(world, 16);

    expect(onDamaged).toHaveBeenCalledWith({ amount: 20 });
  });

  it('stays silent when nothing changed', () => {
    const onDamaged = vi.fn();
    eventBus.on('player:damaged', onDamaged);

    makePlayer({ shield: 25, shieldMax: 50 });
    system.update(world, 16);
    system.update(world, 16);

    expect(onDamaged).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { ComponentStore } from './Component';
import type { System } from './System';
import { World } from './World';

interface Position {
  x: number;
  y: number;
}

interface Velocity {
  vx: number;
  vy: number;
}

interface Health {
  current: number;
  max: number;
}

function createTestWorld() {
  const world = new World();
  const positions = new ComponentStore<Position>();
  const velocities = new ComponentStore<Velocity>();
  const healths = new ComponentStore<Health>();

  world.registerStore(positions);
  world.registerStore(velocities);
  world.registerStore(healths);

  return { world, positions, velocities, healths };
}

describe('World — Entity + Component', () => {
  it('creates entities and adds components', () => {
    const { world, positions } = createTestWorld();
    const id = world.createEntity();

    world.addComponent(id, positions, { x: 10, y: 20 });

    const pos = world.getComponent(id, positions);
    expect(pos).toEqual({ x: 10, y: 20 });
  });

  it('removes components', () => {
    const { world, positions } = createTestWorld();
    const id = world.createEntity();

    world.addComponent(id, positions, { x: 0, y: 0 });
    expect(world.hasComponent(id, positions)).toBe(true);

    world.removeComponent(id, positions);
    expect(world.hasComponent(id, positions)).toBe(false);
  });

  it('cleans up components on entity destroy after update', () => {
    const { world, positions, velocities } = createTestWorld();
    const id = world.createEntity();

    world.addComponent(id, positions, { x: 5, y: 5 });
    world.addComponent(id, velocities, { vx: 1, vy: 1 });

    world.destroyEntity(id);

    // Components still exist before flush
    expect(world.hasComponent(id, positions)).toBe(true);

    // Trigger flush via update
    world.update(16);

    // Now cleaned up
    expect(positions.size).toBe(0);
    expect(velocities.size).toBe(0);
  });
});

describe('World — Queries', () => {
  it('queries single component', () => {
    const { world, positions } = createTestWorld();
    const a = world.createEntity();
    const b = world.createEntity();

    world.addComponent(a, positions, { x: 1, y: 2 });
    world.addComponent(b, positions, { x: 3, y: 4 });

    const results = [...world.query(positions)];
    expect(results).toHaveLength(2);
  });

  it('queries two components — intersection', () => {
    const { world, positions, velocities } = createTestWorld();
    const a = world.createEntity();
    const b = world.createEntity();
    const c = world.createEntity();

    world.addComponent(a, positions, { x: 0, y: 0 });
    world.addComponent(a, velocities, { vx: 1, vy: 0 });

    world.addComponent(b, positions, { x: 5, y: 5 });
    // b has no velocity

    world.addComponent(c, velocities, { vx: 0, vy: 1 });
    // c has no position

    const results = [...world.query(positions, velocities)];
    expect(results).toHaveLength(1);
    expect(results[0]?.[0]).toBe(a);
  });

  it('queries three components', () => {
    const { world, positions, velocities, healths } = createTestWorld();
    const a = world.createEntity();

    world.addComponent(a, positions, { x: 0, y: 0 });
    world.addComponent(a, velocities, { vx: 1, vy: 1 });
    world.addComponent(a, healths, { current: 100, max: 100 });

    const results = [...world.query(positions, velocities, healths)];
    expect(results).toHaveLength(1);
    expect(results[0]?.[1]).toEqual({ x: 0, y: 0 });
    expect(results[0]?.[2]).toEqual({ vx: 1, vy: 1 });
    expect(results[0]?.[3]).toEqual({ current: 100, max: 100 });
  });

  it('excludes destroyed entities from queries', () => {
    const { world, positions } = createTestWorld();
    const a = world.createEntity();
    const b = world.createEntity();

    world.addComponent(a, positions, { x: 1, y: 1 });
    world.addComponent(b, positions, { x: 2, y: 2 });

    world.destroyEntity(a);
    world.update(16); // flushes destroy

    const results = [...world.query(positions)];
    expect(results).toHaveLength(1);
    expect(results[0]?.[0]).toBe(b);
  });
});

describe('World — Systems', () => {
  it('runs systems in priority order', () => {
    const order: string[] = [];

    const systemA: System = {
      priority: 20,
      enabled: true,
      update: () => {
        order.push('A');
      },
    };
    const systemB: System = {
      priority: 10,
      enabled: true,
      update: () => {
        order.push('B');
      },
    };
    const systemC: System = {
      priority: 30,
      enabled: true,
      update: () => {
        order.push('C');
      },
    };

    const world = new World();
    world.addSystem(systemA);
    world.addSystem(systemB);
    world.addSystem(systemC);

    world.update(16);

    expect(order).toEqual(['B', 'A', 'C']);
  });

  it('passes dt to systems', () => {
    const updateFn = vi.fn();
    const system: System = {
      priority: 0,
      enabled: true,
      update: (_world, dt) => {
        updateFn(dt);
      },
    };

    const world = new World();
    world.addSystem(system);
    world.update(16.667);

    expect(updateFn).toHaveBeenCalledWith(16.667);
  });

  it('runs a system once even if the same instance is registered twice', () => {
    // A system instance added twice would run twice per tick, which silently
    // doubles whatever it does — damage, movement, a loot roll. Registering the
    // same instance twice is always a mistake, so the World refuses the second
    // one instead of trusting every call site to be careful.
    // Found in create-systems.ts, where lootContainerSystem was added twice.
    const updateFn = vi.fn();
    const system: System = {
      priority: 0,
      enabled: true,
      update: () => {
        updateFn();
      },
    };

    const world = new World();
    world.addSystem(system);
    world.addSystem(system);
    world.update(16);

    expect(updateFn).toHaveBeenCalledTimes(1);
  });

  it('still runs two distinct systems that share a priority', () => {
    // The duplicate guard must key on identity, not on priority — the
    // interaction systems all sit on 84 and must all still run.
    const calls: string[] = [];
    const makeSystem = (name: string): System => ({
      priority: 84,
      enabled: true,
      update: () => {
        calls.push(name);
      },
    });

    const world = new World();
    world.addSystem(makeSystem('doors'));
    world.addSystem(makeSystem('containers'));
    world.update(16);

    expect(calls).toHaveLength(2);
  });

  it('deferred destruction happens after all systems run', () => {
    const { world, positions } = createTestWorld();
    const entity = world.createEntity();
    world.addComponent(entity, positions, { x: 0, y: 0 });

    // System that destroys the entity
    const destroyer: System = {
      priority: 10,
      enabled: true,
      update: (w) => {
        w.destroyEntity(entity);
      },
    };

    // System that reads the entity (runs after destroyer)
    const reader: System = {
      priority: 20,
      enabled: true,
      update: (w) => {
        // Entity should still be alive during this tick
        const results = [...w.query(positions)];
        expect(results).toHaveLength(1);
      },
    };

    world.addSystem(destroyer);
    world.addSystem(reader);
    world.update(16);

    // After update, entity is destroyed
    expect(world.isAlive(entity)).toBe(false);
    expect(positions.size).toBe(0);
  });
});

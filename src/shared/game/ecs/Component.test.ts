import { describe, expect, it } from 'vitest';

import { ComponentStore } from './Component';
import type { EntityId } from './Entity';

interface TestComponent {
  value: number;
  name: string;
}

describe('ComponentStore', () => {
  it('creates a store', () => {
    const store = new ComponentStore<TestComponent>();
    expect(store).toBeDefined();
    expect(store.size).toBe(0);
  });

  it('set stores a component for an entity', () => {
    const store = new ComponentStore<TestComponent>();
    const entity = 1 as EntityId;

    store.set(entity, { value: 42, name: 'test' });

    expect(store.has(entity)).toBe(true);
    expect(store.size).toBe(1);
  });

  it('get retrieves the stored component', () => {
    const store = new ComponentStore<TestComponent>();
    const entity = 1 as EntityId;

    store.set(entity, { value: 42, name: 'test' });
    const result = store.get(entity);

    expect(result).toBeDefined();
    expect(result?.value).toBe(42);
    expect(result?.name).toBe('test');
  });

  it('get returns undefined for unknown entity', () => {
    const store = new ComponentStore<TestComponent>();
    expect(store.get(999 as EntityId)).toBeUndefined();
  });

  it('has returns true for existing entity', () => {
    const store = new ComponentStore<TestComponent>();
    store.set(1 as EntityId, { value: 0, name: '' });
    expect(store.has(1 as EntityId)).toBe(true);
  });

  it('has returns false for unknown entity', () => {
    const store = new ComponentStore<TestComponent>();
    expect(store.has(999 as EntityId)).toBe(false);
  });

  it('delete removes the component', () => {
    const store = new ComponentStore<TestComponent>();
    const entity = 1 as EntityId;

    store.set(entity, { value: 0, name: '' });
    store.delete(entity);

    expect(store.has(entity)).toBe(false);
    expect(store.get(entity)).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it('mutations on retrieved component are visible', () => {
    const store = new ComponentStore<TestComponent>();
    const entity = 1 as EntityId;

    store.set(entity, { value: 0, name: '' });
    const retrieved = store.get(entity);
    if (!retrieved) throw new Error('expected component');
    retrieved.value = 99;
    retrieved.name = 'modified';

    expect(store.get(entity)?.value).toBe(99);
    expect(store.get(entity)?.name).toBe('modified');
  });

  it('entries iterates over all stored components', () => {
    const store = new ComponentStore<TestComponent>();

    store.set(1 as EntityId, { value: 10, name: 'a' });
    store.set(2 as EntityId, { value: 20, name: 'b' });
    store.set(3 as EntityId, { value: 30, name: 'c' });

    const values: number[] = [];
    for (const [, component] of store.entries()) {
      values.push(component.value);
    }

    expect(values.sort()).toEqual([10, 20, 30]);
  });

  it('keys returns all entity IDs', () => {
    const store = new ComponentStore<TestComponent>();

    store.set(1 as EntityId, { value: 0, name: '' });
    store.set(5 as EntityId, { value: 0, name: '' });

    const ids = [...store.keys()];
    expect(ids).toContain(1 as EntityId);
    expect(ids).toContain(5 as EntityId);
  });

  it('values returns all components', () => {
    const store = new ComponentStore<TestComponent>();

    store.set(1 as EntityId, { value: 10, name: '' });
    store.set(2 as EntityId, { value: 20, name: '' });

    const vals = [...store.values()].map((c) => c.value).sort();
    expect(vals).toEqual([10, 20]);
  });

  it('clear removes all components', () => {
    const store = new ComponentStore<TestComponent>();

    store.set(1 as EntityId, { value: 0, name: '' });
    store.set(2 as EntityId, { value: 0, name: '' });
    store.clear();

    expect(store.size).toBe(0);
    expect(store.has(1 as EntityId)).toBe(false);
    expect(store.has(2 as EntityId)).toBe(false);
  });

  it('overwriting an entity replaces the component', () => {
    const store = new ComponentStore<TestComponent>();
    const entity = 1 as EntityId;

    store.set(entity, { value: 1, name: 'first' });
    store.set(entity, { value: 2, name: 'second' });

    expect(store.size).toBe(1);
    expect(store.get(entity)?.name).toBe('second');
  });
});

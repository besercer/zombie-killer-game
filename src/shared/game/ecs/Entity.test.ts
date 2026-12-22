import { describe, expect, it } from 'vitest';

import { EntityManager, packEntityId, unpackGeneration, unpackIndex } from './Entity';

describe('packEntityId / unpack', () => {
  it('roundtrips index and generation', () => {
    const id = packEntityId(42, 7);
    expect(unpackIndex(id)).toBe(42);
    expect(unpackGeneration(id)).toBe(7);
  });

  it('handles zero values', () => {
    const id = packEntityId(0, 0);
    expect(unpackIndex(id)).toBe(0);
    expect(unpackGeneration(id)).toBe(0);
  });

  it('handles max index (20 bits)', () => {
    const maxIndex = (1 << 20) - 1;
    const id = packEntityId(maxIndex, 1);
    expect(unpackIndex(id)).toBe(maxIndex);
    expect(unpackGeneration(id)).toBe(1);
  });
});

describe('EntityManager', () => {
  it('creates entities with unique IDs', () => {
    const em = new EntityManager();
    const a = em.create();
    const b = em.create();
    const c = em.create();

    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
    expect(em.count).toBe(3);
  });

  it('reports entities as alive after creation', () => {
    const em = new EntityManager();
    const id = em.create();
    expect(em.isAlive(id)).toBe(true);
  });

  it('defers destruction until flush', () => {
    const em = new EntityManager();
    const id = em.create();

    em.destroy(id);
    expect(em.isAlive(id)).toBe(true); // still alive before flush
    expect(em.count).toBe(1);

    em.flushDestroyed();
    expect(em.isAlive(id)).toBe(false);
    expect(em.count).toBe(0);
  });

  it('recycles slots with incremented generation', () => {
    const em = new EntityManager();
    const first = em.create();
    em.destroy(first);
    em.flushDestroyed();

    const second = em.create();
    // Same index, different generation → different ID
    expect(unpackIndex(second)).toBe(unpackIndex(first));
    expect(unpackGeneration(second)).toBe(unpackGeneration(first) + 1);
    expect(second).not.toBe(first);
  });

  it('detects stale IDs after recycling', () => {
    const em = new EntityManager();
    const staleId = em.create();
    em.destroy(staleId);
    em.flushDestroyed();

    em.create(); // recycles the slot

    // Old ID should be stale (wrong generation)
    expect(em.isAlive(staleId)).toBe(false);
  });

  it('handles 1000 create/destroy cycles', () => {
    const em = new EntityManager();
    const ids: number[] = [];

    for (let i = 0; i < 1000; i++) {
      ids.push(em.create());
    }
    expect(em.count).toBe(1000);

    for (const id of ids) {
      em.destroy(id);
    }
    em.flushDestroyed();
    expect(em.count).toBe(0);

    // Recreate — all should be alive
    const newIds: number[] = [];
    for (let i = 0; i < 1000; i++) {
      newIds.push(em.create());
    }
    expect(em.count).toBe(1000);

    for (const id of newIds) {
      expect(em.isAlive(id)).toBe(true);
    }

    // Old IDs should all be stale
    for (const id of ids) {
      expect(em.isAlive(id)).toBe(false);
    }
  });

  it('returns destroyed IDs from flushDestroyed', () => {
    const em = new EntityManager();
    const a = em.create();
    const b = em.create();
    em.create(); // c — not destroyed

    em.destroy(a);
    em.destroy(b);

    const destroyed = em.flushDestroyed();
    expect(destroyed).toContain(a);
    expect(destroyed).toContain(b);
    expect(destroyed).toHaveLength(2);
  });

  it('ignores double-destroy of same entity', () => {
    const em = new EntityManager();
    const id = em.create();

    em.destroy(id);
    em.destroy(id); // duplicate
    em.flushDestroyed();

    expect(em.count).toBe(0);
  });
});

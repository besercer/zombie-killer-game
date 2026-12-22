import { TransformStore } from '@shared/game/components/transform';
import { beforeEach, describe, expect, it } from 'vitest';

import { unpackIndex } from './Entity';
import { World } from './World';
import {
  allocateEntitySlice,
  ENTITY_SLICE_COUNT,
  ENTITY_SLICE_SIZE,
  releaseEntitySlice,
  resetEntitySlices,
} from './entity-slices';

/**
 * The collision this guards against (#623): component stores are module singletons,
 * every game builds its own `EntityManager`, and each of those counts from zero. Two
 * rooms therefore hand out identical entity ids and share component rows.
 */
describe('entity index slices', () => {
  beforeEach(() => {
    resetEntitySlices();
    TransformStore.clear();
  });

  it('two worlds in one process never hand out the same entity id', () => {
    const a = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);
    const b = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);

    const idsA = [a.createEntity(), a.createEntity(), a.createEntity()];
    const idsB = [b.createEntity(), b.createEntity(), b.createEntity()];

    expect(new Set([...idsA, ...idsB]).size).toBe(6);
  });

  it('a component written by one world is invisible to the other world', () => {
    // The failure mode in prose: room B's player answers to room A's player id, so
    // whatever A writes, B reads — and A's cleanup deletes B's rows.
    const a = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);
    const b = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);

    const playerA = a.createEntity();
    const playerB = b.createEntity();
    TransformStore.set(playerA, { x: 100, y: 100, rotation: 0 });

    expect(TransformStore.get(playerB)).toBeUndefined();
  });

  it('destroying every entity of one world leaves the other world untouched', () => {
    const a = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);
    const b = new World(allocateEntitySlice(), ENTITY_SLICE_SIZE);
    a.registerStore(TransformStore);
    b.registerStore(TransformStore);

    const entityA = a.createEntity();
    const entityB = b.createEntity();
    TransformStore.set(entityA, { x: 1, y: 1, rotation: 0 });
    TransformStore.set(entityB, { x: 2, y: 2, rotation: 0 });

    // What a map rotation does: destroy the world's entities and let the tick flush
    // them. `update` is the production path; no systems are registered here.
    a.destroyEntity(entityA);
    a.update(0);

    expect(TransformStore.get(entityA)).toBeUndefined();
    expect(TransformStore.get(entityB)).toEqual({ x: 2, y: 2, rotation: 0 });
  });

  it('recycles a released slice instead of walking off the end', () => {
    const first = allocateEntitySlice();
    releaseEntitySlice(first);
    expect(allocateEntitySlice()).toBe(first);
  });

  it('refuses to hand out more slices than the index space holds', () => {
    for (let i = 0; i < ENTITY_SLICE_COUNT; i++) allocateEntitySlice();
    expect(() => allocateEntitySlice()).toThrow(/entity index space exhausted/);
  });

  it('keeps ids inside the slice and fails loudly when a world outgrows it', () => {
    // A silent overflow into the neighbouring slice would be the original bug again,
    // so the capacity is a hard edge rather than a wrap.
    const base = allocateEntitySlice();
    const small = new World(base, 2);
    expect(unpackIndex(small.createEntity())).toBe(base);
    expect(unpackIndex(small.createEntity())).toBe(base + 1);
    expect(() => small.createEntity()).toThrow(/entity slice/);
  });
});

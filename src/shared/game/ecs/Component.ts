import type { EntityId } from './Entity';

/**
 * Generic component storage using Map<EntityId, T>.
 * Sparse storage — only entities with this component allocate memory.
 */
export class ComponentStore<T> {
  private data = new Map<EntityId, T>();

  set(entity: EntityId, component: T): void {
    this.data.set(entity, component);
  }

  get(entity: EntityId): T | undefined {
    return this.data.get(entity);
  }

  has(entity: EntityId): boolean {
    return this.data.has(entity);
  }

  delete(entity: EntityId): void {
    this.data.delete(entity);
  }

  entries(): IterableIterator<[EntityId, T]> {
    return this.data.entries();
  }

  keys(): IterableIterator<EntityId> {
    return this.data.keys();
  }

  values(): IterableIterator<T> {
    return this.data.values();
  }

  get size(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }
}

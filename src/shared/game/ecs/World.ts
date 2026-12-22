import { ComponentStore } from './Component';
import type { EntityId } from './Entity';
import { EntityManager } from './Entity';
import type { System } from './System';

/**
 * ECS World — manages entities, components, and systems.
 *
 * - Entity lifecycle with generational indices
 * - Component storage via ComponentStore<T>
 * - Multi-component queries (up to 4 stores)
 * - System execution in priority order
 * - Deferred entity destruction (flushed at end of tick)
 */
export class World {
  private entities: EntityManager;
  private systems: System[] = [];
  private systemsSorted = false;
  private componentStores: ComponentStore<unknown>[] = [];

  /**
   * @param indexBase     first entity index this world may use (see `entity-slices.ts`)
   * @param indexCapacity how many indices it may use from there
   *
   * Both default to the whole space, which is right for a process that runs one game.
   * A server running several rooms at once must give each world its own slice —
   * component stores are shared, so worlds that both count from zero silently overwrite
   * each other's components (#623).
   */
  constructor(indexBase?: number, indexCapacity?: number) {
    this.entities = new EntityManager(indexBase, indexCapacity);
  }

  // ── Entity Management ──

  createEntity(): EntityId {
    return this.entities.create();
  }

  destroyEntity(id: EntityId): void {
    this.entities.destroy(id);
  }

  isAlive(id: EntityId): boolean {
    return this.entities.isAlive(id);
  }

  get entityCount(): number {
    return this.entities.count;
  }

  // ── Component Management ──

  /** Register a component store so destroyed entities get cleaned up automatically. */
  registerStore<T>(store: ComponentStore<T>): void {
    this.componentStores.push(store as ComponentStore<unknown>);
  }

  addComponent<T>(entity: EntityId, store: ComponentStore<T>, data: T): void {
    store.set(entity, data);
  }

  removeComponent<T>(entity: EntityId, store: ComponentStore<T>): void {
    store.delete(entity);
  }

  getComponent<T>(entity: EntityId, store: ComponentStore<T>): T | undefined {
    return store.get(entity);
  }

  hasComponent<T>(entity: EntityId, store: ComponentStore<T>): boolean {
    return store.has(entity);
  }

  // ── Queries ──

  /** Query entities with a single component. */
  query<A>(a: ComponentStore<A>): IterableIterator<[EntityId, A]>;
  /** Query entities with two components. */
  query<A, B>(a: ComponentStore<A>, b: ComponentStore<B>): IterableIterator<[EntityId, A, B]>;
  /** Query entities with three components. */
  query<A, B, C>(
    a: ComponentStore<A>,
    b: ComponentStore<B>,
    c: ComponentStore<C>,
  ): IterableIterator<[EntityId, A, B, C]>;
  /** Query entities with four components. */
  query<A, B, C, D>(
    a: ComponentStore<A>,
    b: ComponentStore<B>,
    c: ComponentStore<C>,
    d: ComponentStore<D>,
  ): IterableIterator<[EntityId, A, B, C, D]>;
  query(...stores: ComponentStore<unknown>[]): IterableIterator<[EntityId, ...unknown[]]> {
    return this.queryImpl(stores);
  }

  private *queryImpl(
    stores: ComponentStore<unknown>[],
  ): Generator<[EntityId, ...unknown[]]> {
    if (stores.length === 0) return;

    // Iterate over the smallest store for efficiency
    const first = stores[0];
    if (!first) return;
    let smallestStore = first;
    for (let i = 1; i < stores.length; i++) {
      const store = stores[i];
      if (store && store.size < smallestStore.size) {
        smallestStore = store;
      }
    }

    for (const [entity] of smallestStore.entries()) {
      if (!this.entities.isAlive(entity)) continue;

      const components: unknown[] = [];
      let hasAll = true;

      for (const store of stores) {
        const component = store.get(entity);
        if (component === undefined) {
          hasAll = false;
          break;
        }
        components.push(component);
      }

      if (hasAll) {
        yield [entity, ...components];
      }
    }
  }

  // ── System Management ──

  /**
   * Register a system. Adding the same instance twice is refused.
   *
   * A system that runs twice per tick silently doubles its effect — damage, a
   * movement step, a loot roll — and nothing about the symptom points back at
   * the registration. Since one instance can only ever belong in the list once,
   * the World rejects the duplicate rather than trusting every call site.
   */
  addSystem(system: System): void {
    if (this.systems.includes(system)) return;
    this.systems.push(system);
    this.systemsSorted = false;
  }

  /** Run all systems in priority order, then flush destroyed entities. */
  update(dt: number): void {
    if (!this.systemsSorted) {
      this.systems.sort((a, b) => a.priority - b.priority);
      this.systemsSorted = true;
    }

    for (const system of this.systems) {
      if (system.enabled) system.update(this, dt);
    }

    this.flushDestroyed();
  }

  /**
   * Destroy every entity and its components.
   *
   * Stores outlive the world, and the next game on the same entity slice starts
   * with the same ids — leftover rows would attach to its entities.
   */
  destroyAllEntities(): void {
    this.entities.destroyAll();
    this.flushDestroyed();
  }

  /** Flush pending entity destructions and clean up their components. */
  private flushDestroyed(): void {
    const destroyed = this.entities.flushDestroyed();
    for (const id of destroyed) {
      for (const store of this.componentStores) {
        store.delete(id);
      }
    }
  }
}

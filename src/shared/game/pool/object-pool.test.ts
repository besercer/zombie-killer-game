import { describe, expect, it } from 'vitest';

import { ObjectPool } from './object-pool';

interface TestObj {
  value: number;
}

function createPool(initial = 3, max = 5): ObjectPool<TestObj> {
  return new ObjectPool<TestObj>({
    factory: () => ({ value: 0 }),
    reset: (obj) => {
      obj.value = 0;
    },
    initialSize: initial,
    maxSize: max,
  });
}

describe('ObjectPool', () => {
  it('pre-warms with initialSize objects', () => {
    const pool = createPool(5, 10);
    expect(pool.available).toBe(5);
    expect(pool.active).toBe(0);
  });

  it('acquire returns an object from pool', () => {
    const pool = createPool(3, 5);
    const obj = pool.acquire();
    expect(obj).toBeDefined();
    expect(pool.available).toBe(2);
    expect(pool.active).toBe(1);
  });

  it('release returns object to pool', () => {
    const pool = createPool(3, 5);
    const obj = pool.acquire();
    expect(obj).toBeDefined();
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    pool.release(obj!);
    expect(pool.available).toBe(3);
    expect(pool.active).toBe(0);
  });

  it('reset function is called on release', () => {
    const pool = createPool(1, 5);
    const obj = pool.acquire();
    expect(obj).toBeDefined();
    if (obj) {
      obj.value = 42;
      pool.release(obj);
    }
    const reused = pool.acquire();
    expect(reused).toBeDefined();
    expect(reused?.value).toBe(0);
  });

  it('dynamically expands beyond initial size up to max', () => {
    const pool = createPool(1, 3);
    const a = pool.acquire();
    const b = pool.acquire(); // Beyond initial, dynamically created
    const c = pool.acquire();
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(c).toBeDefined();
    expect(pool.active).toBe(3);
  });

  it('returns undefined when max capacity reached', () => {
    const pool = createPool(2, 2);
    pool.acquire();
    pool.acquire();
    const result = pool.acquire();
    expect(result).toBeUndefined();
  });

  it('tracks capacity correctly', () => {
    const pool = createPool(3, 5);
    expect(pool.capacity).toBe(3);
    pool.acquire();
    expect(pool.capacity).toBe(3); // 1 active + 2 available
    pool.acquire();
    pool.acquire();
    pool.acquire(); // Dynamic expansion
    expect(pool.capacity).toBe(4); // 4 active + 0 available
  });

  it('can reuse released objects after pool was empty', () => {
    const pool = createPool(1, 1);
    const obj = pool.acquire();
    expect(pool.acquire()).toBeUndefined(); // Pool exhausted

    if (obj) {
      pool.release(obj);
    }
    const reused = pool.acquire();
    expect(reused).toBeDefined();
    expect(reused).toBe(obj); // Same reference
  });
});

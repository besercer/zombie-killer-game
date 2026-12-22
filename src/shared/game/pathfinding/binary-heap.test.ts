import { describe, expect, it } from 'vitest';

import { BinaryHeap } from './binary-heap';

describe('BinaryHeap', () => {
  it('pops elements in ascending order', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(5);
    heap.push(3);
    heap.push(8);
    heap.push(1);
    heap.push(4);

    expect(heap.pop()).toBe(1);
    expect(heap.pop()).toBe(3);
    expect(heap.pop()).toBe(4);
    expect(heap.pop()).toBe(5);
    expect(heap.pop()).toBe(8);
  });

  it('returns undefined when empty', () => {
    const heap = new BinaryHeap<number>((n) => n);
    expect(heap.pop()).toBeUndefined();
  });

  it('tracks size correctly', () => {
    const heap = new BinaryHeap<number>((n) => n);
    expect(heap.size).toBe(0);

    heap.push(1);
    heap.push(2);
    expect(heap.size).toBe(2);

    heap.pop();
    expect(heap.size).toBe(1);
  });

  it('works with object scores', () => {
    interface Node { name: string; priority: number }
    const heap = new BinaryHeap<Node>((n) => n.priority);

    heap.push({ name: 'B', priority: 5 });
    heap.push({ name: 'A', priority: 1 });
    heap.push({ name: 'C', priority: 3 });

    expect(heap.pop()?.name).toBe('A');
    expect(heap.pop()?.name).toBe('C');
    expect(heap.pop()?.name).toBe('B');
  });

  it('handles single element', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(42);
    expect(heap.pop()).toBe(42);
    expect(heap.size).toBe(0);
  });

  it('handles duplicate scores', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(3);
    heap.push(3);
    heap.push(3);

    expect(heap.pop()).toBe(3);
    expect(heap.pop()).toBe(3);
    expect(heap.pop()).toBe(3);
    expect(heap.size).toBe(0);
  });

  it('clear empties the heap', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(1);
    heap.push(2);
    heap.push(3);
    heap.clear();
    expect(heap.size).toBe(0);
    expect(heap.pop()).toBeUndefined();
  });

  it('maintains heap property with 1000 elements', () => {
    const heap = new BinaryHeap<number>((n) => n);
    for (let i = 0; i < 1000; i++) {
      heap.push(Math.floor(Math.random() * 10000));
    }

    let prev = -Infinity;
    while (heap.size > 0) {
      const current = heap.pop() ?? -Infinity;
      expect(current).toBeGreaterThanOrEqual(prev);
      prev = current;
    }
  });

  it('handles negative and floating-point scores', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(-5.5);
    heap.push(0);
    heap.push(2.3);
    heap.push(-10);
    heap.push(0.1);

    expect(heap.pop()).toBe(-10);
    expect(heap.pop()).toBe(-5.5);
    expect(heap.pop()).toBe(0);
    expect(heap.pop()).toBeCloseTo(0.1);
    expect(heap.pop()).toBeCloseTo(2.3);
  });

  it('handles interleaved push/pop operations', () => {
    const heap = new BinaryHeap<number>((n) => n);
    heap.push(5);
    heap.push(3);
    expect(heap.pop()).toBe(3);
    heap.push(1);
    heap.push(7);
    expect(heap.pop()).toBe(1);
    expect(heap.pop()).toBe(5);
    expect(heap.pop()).toBe(7);
    expect(heap.size).toBe(0);
  });
});

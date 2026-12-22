/**
 * Min-heap priority queue for A* open set.
 * Compares by a numeric score function. O(log n) push/pop.
 */
export class BinaryHeap<T> {
  private readonly data: T[] = [];
  private readonly score: (item: T) => number;

  constructor(scoreFunc: (item: T) => number) {
    this.score = scoreFunc;
  }

  get size(): number {
    return this.data.length;
  }

  push(item: T): void {
    this.data.push(item);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;

    const top = this.data[0];
    const last = this.data.pop();

    if (this.data.length > 0 && last !== undefined) {
      this.data[0] = last;
      this.sinkDown(0);
    }

    return top;
  }

  clear(): void {
    this.data.length = 0;
  }

  private bubbleUp(idx: number): void {
    const item = this.data[idx];
    if (item === undefined) return;
    const itemScore = this.score(item);

    while (idx > 0) {
      const parentIdx = ((idx - 1) >> 1);
      const parent = this.data[parentIdx];
      if (parent === undefined || itemScore >= this.score(parent)) break;

      this.data[idx] = parent;
      idx = parentIdx;
    }

    this.data[idx] = item;
  }

  private findSmallestChild(idx: number, length: number, parentScore: number): number {
    const leftIdx = 2 * idx + 1;
    const rightIdx = 2 * idx + 2;
    let swapIdx = -1;
    let swapScore = parentScore;

    if (leftIdx < length) {
      const left = this.data[leftIdx];
      if (left !== undefined) {
        const leftScore = this.score(left);
        if (leftScore < swapScore) {
          swapIdx = leftIdx;
          swapScore = leftScore;
        }
      }
    }

    if (rightIdx < length) {
      const right = this.data[rightIdx];
      if (right !== undefined) {
        const rightScore = this.score(right);
        if (rightScore < swapScore) {
          swapIdx = rightIdx;
        }
      }
    }

    return swapIdx;
  }

  private sinkDown(idx: number): void {
    const length = this.data.length;
    const item = this.data[idx];
    if (item === undefined) return;
    const itemScore = this.score(item);

    let swapIdx = this.findSmallestChild(idx, length, itemScore);
    while (swapIdx !== -1) {
      const swapItem = this.data[swapIdx];
      if (swapItem === undefined) break;
      this.data[idx] = swapItem;
      this.data[swapIdx] = item;
      idx = swapIdx;
      swapIdx = this.findSmallestChild(idx, length, itemScore);
    }
  }
}

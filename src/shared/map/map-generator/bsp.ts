import type { BspNode, Mulberry32 } from './types';
import { MIN_PARTITION } from './types';

/** Create a new BSP node for the given rectangle. */
export function createBspNode(x: number, y: number, w: number, h: number): BspNode {
  return { x, y, w, h };
}

/** Recursively split a BSP node into left/right children. */
export function splitNode(node: BspNode, rng: Mulberry32, depth: number): void {
  if (depth > 5) return;
  if (node.w < MIN_PARTITION * 2 && node.h < MIN_PARTITION * 2) return;

  // Decide split direction based on aspect ratio + randomness
  let splitH: boolean;
  if (node.w > node.h * 1.3) {
    splitH = false; // Vertical split (too wide)
  } else if (node.h > node.w * 1.3) {
    splitH = true;  // Horizontal split (too tall)
  } else {
    splitH = rng.chance(0.5);
  }

  if (splitH && node.h < MIN_PARTITION * 2) splitH = false;
  if (!splitH && node.w < MIN_PARTITION * 2) splitH = true;

  // Can't split if too small in both directions
  if ((splitH && node.h < MIN_PARTITION * 2) || (!splitH && node.w < MIN_PARTITION * 2)) {
    return;
  }

  // Constrain split to 30%-70% range to avoid extremely lopsided partitions
  if (splitH) {
    const minSplit = Math.max(MIN_PARTITION, Math.floor(node.h * 0.3));
    const maxSplit = Math.min(node.h - MIN_PARTITION, Math.ceil(node.h * 0.7));
    const splitY = minSplit >= maxSplit ? minSplit : rng.nextInt(minSplit, maxSplit);
    node.left = createBspNode(node.x, node.y, node.w, splitY);
    node.right = createBspNode(node.x, node.y + splitY, node.w, node.h - splitY);
  } else {
    const minSplit = Math.max(MIN_PARTITION, Math.floor(node.w * 0.3));
    const maxSplit = Math.min(node.w - MIN_PARTITION, Math.ceil(node.w * 0.7));
    const splitX = minSplit >= maxSplit ? minSplit : rng.nextInt(minSplit, maxSplit);
    node.left = createBspNode(node.x, node.y, splitX, node.h);
    node.right = createBspNode(node.x + splitX, node.y, node.w - splitX, node.h);
  }

  splitNode(node.left, rng, depth + 1);
  splitNode(node.right, rng, depth + 1);
}

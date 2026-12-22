import { BinaryHeap } from './binary-heap';
import type { NavGrid } from './nav-grid';

const SQRT2_MINUS_1 = Math.SQRT2 - 1;

interface PathResult {
  /** Tile coordinates from start to goal (inclusive). Empty if no path. */
  path: { x: number; y: number }[];
  /** Whether a valid path was found. */
  found: boolean;
  /** Total path cost. */
  cost: number;
}

interface AStarNode {
  x: number;
  y: number;
  /** Cost from start to this node. */
  g: number;
  /** Estimated total cost (g + h). */
  f: number;
  /** Parent node key for path reconstruction. */
  parentKey: number;
}

/** Octile distance heuristic for 8-directional movement. */
function octileDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  return Math.max(dx, dy) + SQRT2_MINUS_1 * Math.min(dx, dy);
}

function nodeKey(x: number, y: number, width: number): number {
  return y * width + x;
}

/**
 * A* pathfinding on a NavGrid.
 *
 * @param grid - Navigation grid with walkability data
 * @param startX - Start tile X
 * @param startY - Start tile Y
 * @param goalX - Goal tile X
 * @param goalY - Goal tile Y
 * @param maxNodes - Optional node expansion limit (budget)
 * @returns Path result with tile coordinates
 */
export function findPath(
  grid: NavGrid,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  maxNodes = 2500,
): PathResult {
  const NO_PATH: PathResult = { path: [], found: false, cost: 0 };

  // Bounds check
  if (!grid.isWalkable(startX, startY) || !grid.isWalkable(goalX, goalY)) {
    return NO_PATH;
  }

  // Already at goal
  if (startX === goalX && startY === goalY) {
    return { path: [{ x: startX, y: startY }], found: true, cost: 0 };
  }

  const gridWidth = grid.width;
  const goalKey = nodeKey(goalX, goalY, gridWidth);

  // g-scores and parent pointers
  const gScore = new Map<number, number>();
  const parent = new Map<number, number>();
  const closed = new Set<number>();

  const startKey = nodeKey(startX, startY, gridWidth);
  const startH = octileDistance(startX, startY, goalX, goalY);

  gScore.set(startKey, 0);

  const openSet = new BinaryHeap<AStarNode>((n) => n.f);
  openSet.push({ x: startX, y: startY, g: 0, f: startH, parentKey: -1 });

  let nodesExpanded = 0;

  while (openSet.size > 0) {
    const current = openSet.pop();
    if (!current) break;

    const currentKey = nodeKey(current.x, current.y, gridWidth);

    // Skip if already processed with better cost
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);

    nodesExpanded++;
    if (nodesExpanded > maxNodes) break;

    // Goal reached
    if (currentKey === goalKey) {
      return reconstructPath(parent, currentKey, gridWidth, current.g);
    }

    // Expand neighbors
    const neighbors = grid.getNeighbors(current.x, current.y);
    for (const neighbor of neighbors) {
      const nKey = nodeKey(neighbor.x, neighbor.y, gridWidth);
      if (closed.has(nKey)) continue;

      const tentativeG = current.g + neighbor.cost;
      const existingG = gScore.get(nKey);

      if (existingG === undefined || tentativeG < existingG) {
        gScore.set(nKey, tentativeG);
        parent.set(nKey, currentKey);

        const h = octileDistance(neighbor.x, neighbor.y, goalX, goalY);
        openSet.push({
          x: neighbor.x, y: neighbor.y, g: tentativeG, f: tentativeG + h, parentKey: currentKey,
        });
      }
    }
  }

  return NO_PATH;
}

function reconstructPath(
  parent: Map<number, number>,
  goalKey: number,
  gridWidth: number,
  cost: number,
): PathResult {
  const path: { x: number; y: number }[] = [];
  let key = goalKey;

  while (key !== -1) {
    const x = key % gridWidth;
    const y = Math.floor(key / gridWidth);
    path.push({ x, y });

    const p = parent.get(key);
    key = p !== undefined ? p : -1;
  }

  path.reverse();
  return { path, found: true, cost };
}

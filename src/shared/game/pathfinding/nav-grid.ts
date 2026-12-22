import { TILE_SIZE } from '@shared/constants';

interface Neighbor {
  x: number;
  y: number;
  cost: number;
}

const SQRT2 = Math.SQRT2;

/**
 * Navigation grid for A* pathfinding.
 * Stores walkability per tile. 8-directional with diagonal corner-cutting prevention.
 */
export class NavGrid {
  private readonly walkable: boolean[];
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.walkable = new Array<boolean>(width * height).fill(true);
  }

  isWalkable(x: number, y: number): boolean {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.walkable[y * this.width + x] === true;
  }

  setWalkable(x: number, y: number, value: boolean): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.walkable[y * this.width + x] = value;
  }

  /** Get valid neighbors (8-directional). Diagonal only if both adjacent cardinals are walkable. */
  getNeighbors(x: number, y: number): Neighbor[] {
    const neighbors: Neighbor[] = [];

    // Cardinal directions
    const up = this.isWalkable(x, y - 1);
    const down = this.isWalkable(x, y + 1);
    const left = this.isWalkable(x - 1, y);
    const right = this.isWalkable(x + 1, y);

    if (up) neighbors.push({ x, y: y - 1, cost: 1 });
    if (down) neighbors.push({ x, y: y + 1, cost: 1 });
    if (left) neighbors.push({ x: x - 1, y, cost: 1 });
    if (right) neighbors.push({ x: x + 1, y, cost: 1 });

    // Diagonal directions (only if both adjacent cardinals are free)
    if (up && right && this.isWalkable(x + 1, y - 1)) {
      neighbors.push({ x: x + 1, y: y - 1, cost: SQRT2 });
    }
    if (up && left && this.isWalkable(x - 1, y - 1)) {
      neighbors.push({ x: x - 1, y: y - 1, cost: SQRT2 });
    }
    if (down && right && this.isWalkable(x + 1, y + 1)) {
      neighbors.push({ x: x + 1, y: y + 1, cost: SQRT2 });
    }
    if (down && left && this.isWalkable(x - 1, y + 1)) {
      neighbors.push({ x: x - 1, y: y + 1, cost: SQRT2 });
    }

    return neighbors;
  }

  /** Convert world position to tile coordinate. */
  worldToTile(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: Math.floor(worldX / TILE_SIZE),
      y: Math.floor(worldY / TILE_SIZE),
    };
  }

  /** Convert tile coordinate to world center position. */
  tileToWorld(tileX: number, tileY: number): { x: number; y: number } {
    return {
      x: tileX * TILE_SIZE + TILE_SIZE / 2,
      y: tileY * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  /** Mark obstacle tiles as blocked. Takes world-space AABB (centered). */
  blockRect(cx: number, cy: number, width: number, height: number): void {
    const halfW = width / 2;
    const halfH = height / 2;
    const minTile = this.worldToTile(cx - halfW, cy - halfH);
    const maxTile = this.worldToTile(cx + halfW - 1, cy + halfH - 1);

    for (let ty = minTile.y; ty <= maxTile.y; ty++) {
      for (let tx = minTile.x; tx <= maxTile.x; tx++) {
        this.setWalkable(tx, ty, false);
      }
    }
  }
}

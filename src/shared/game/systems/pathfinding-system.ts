import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombiePathStore } from '../components/zombie-path';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import { findPath } from '../pathfinding/astar';
import type { NavGrid } from '../pathfinding/nav-grid';

const DIRECT_PURSUIT_DIST_SQ = (2 * 32) * (2 * 32); // 2 tiles squared

/**
 * Budgeted pathfinding system. Computes A* paths for zombies that need them,
 * limited to a configurable number per tick.
 *
 * @see STORY-4.2, ADR-0008
 */
export class PathfindingSystem extends System {
  readonly priority = 32; // After projectile-hit (30), before zombie AI (35)

  private readonly budgetPerTick: number;
  private readonly recalcInterval: number;

  constructor(
    private readonly navGrid: NavGrid,
    budgetPerTick: number,
    recalcInterval: number,
  ) {
    super();
    this.budgetPerTick = budgetPerTick;
    this.recalcInterval = recalcInterval;
  }

  update(world: World, dt: number): void {
    // Gather alive player positions (tile coords)
    const players: { x: number; y: number; worldX: number; worldY: number }[] = [];
    for (const [entity, transform] of world.query(TransformStore, PlayerTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current > 0) {
        const tile = this.navGrid.worldToTile(transform.x, transform.y);
        players.push({ x: tile.x, y: tile.y, worldX: transform.x, worldY: transform.y });
      }
    }
    if (players.length === 0) return;

    // Collect zombies that need paths, tick recalc timers
    const needsPath: { entity: number; distSq: number }[] = [];

    for (const [entity, transform] of world.query(TransformStore, ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current <= 0) continue;

      const path = ZombiePathStore.get(entity);
      if (!path) continue;

      // Find nearest player distance
      let minDistSq = Infinity;
      for (const p of players) {
        const dx = p.worldX - transform.x;
        const dy = p.worldY - transform.y;
        minDistSq = Math.min(minDistSq, dx * dx + dy * dy);
      }

      // Close enough → direct pursuit, no pathfinding needed
      if (minDistSq < DIRECT_PURSUIT_DIST_SQ) {
        path.waypoints = [];
        path.currentWaypoint = 0;
        path.needsPath = false;
        continue;
      }

      // Tick recalc timer
      path.recalcTimer += dt;
      if (path.recalcTimer >= this.recalcInterval || path.needsPath) {
        needsPath.push({ entity, distSq: minDistSq });
      }
    }

    // Sort by distance (closer zombies get priority)
    needsPath.sort((a, b) => a.distSq - b.distSq);

    // Compute paths (budgeted)
    let computed = 0;
    for (const item of needsPath) {
      if (computed >= this.budgetPerTick) break;

      const transform = TransformStore.get(item.entity);
      const path = ZombiePathStore.get(item.entity);
      if (!transform || !path) continue;

      // Find nearest player for this zombie
      let nearestPlayer = players[0];
      let nearestDistSq = Infinity;
      for (const p of players) {
        const dx = p.worldX - transform.x;
        const dy = p.worldY - transform.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestPlayer = p;
        }
      }
      if (!nearestPlayer) continue;

      const startTile = this.navGrid.worldToTile(transform.x, transform.y);
      const result = findPath(
        this.navGrid,
        startTile.x, startTile.y,
        nearestPlayer.x, nearestPlayer.y,
      );

      if (result.found) {
        // Skip first waypoint (current position)
        path.waypoints = result.path.length > 1 ? result.path.slice(1) : [];
        path.currentWaypoint = 0;
      } else {
        // No path → clear waypoints (AI falls back to direct pursuit)
        path.waypoints = [];
        path.currentWaypoint = 0;
      }

      path.recalcTimer = 0;
      path.needsPath = false;
      computed++;
    }
  }
}

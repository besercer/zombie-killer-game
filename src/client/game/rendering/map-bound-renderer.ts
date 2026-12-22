import type { World } from '@shared/game/ecs/World';
import type { TileMap } from '@shared/map/tile-map';

/** Everything a renderer needs in order to describe the new layout. */
export interface MapRebuildContext {
  world: World;
  tileMap: TileMap;
}

/**
 * A renderer whose display objects belong to exactly one map layout.
 *
 * Why this exists as a marker rather than a list in the rebuild hook: the same
 * bug class came back four times. Lights (#612), furniture (#597), portals
 * (#596, caught before shipping) and finally barricades/doors/barrels (#627)
 * each snapshotted their sprites once and kept drawing the previous map after a
 * theme rotation or "play again". Every time the fix was "add one more line to
 * the hook", and every time the next renderer forgot it.
 *
 * A renderer is now picked up because it *declares* itself map-bound, not
 * because someone remembered to extend a list. `mapBound` is a marker rather
 * than a bare `rebuild` duck-check because the scene also holds PixiJS objects,
 * and a future Pixi version growing a `rebuild()` method must not be swept in.
 */
export interface MapBoundRenderer {
  /** Marks this renderer for {@link rebuildMapBoundRenderers}. */
  readonly mapBound: true;
  /** Drop everything from the old layout and re-read the new one. */
  rebuild(ctx: MapRebuildContext): void;
}

function isMapBound(value: unknown): value is MapBoundRenderer {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<MapBoundRenderer>;
  return candidate.mapBound === true && typeof candidate.rebuild === 'function';
}

/**
 * Rebuild every map-bound renderer held by `scene`.
 *
 * Returns the renderers it touched so callers and tests can assert coverage
 * instead of trusting that the loop ran.
 */
export function rebuildMapBoundRenderers(
  scene: Record<string, unknown>,
  ctx: MapRebuildContext,
): MapBoundRenderer[] {
  const rebuilt: MapBoundRenderer[] = [];
  for (const value of Object.values(scene)) {
    if (!isMapBound(value)) continue;
    value.rebuild(ctx);
    rebuilt.push(value);
  }
  return rebuilt;
}

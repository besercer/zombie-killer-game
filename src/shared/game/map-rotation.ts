import type { TileMap } from '@shared/map/tile-map';

import { DeployableStore } from './components/deployable';
import { GrenadeStore } from './components/grenade';
import { ItemStore } from './components/item';
import { PlayerTagStore } from './components/player-tag';
import { TransformStore } from './components/transform';
import type { World } from './ecs/World';

/**
 * Shared pieces of a map rotation ("descent" to a new theme at a wave
 * boundary). Client and server both have to throw away everything that is
 * positioned on the old layout and move the players onto the new spawn —
 * these helpers are the side-neutral part of that.
 */

/**
 * Destroy every entity whose position only makes sense on the old layout:
 * dropped items, in-flight grenades, planted deployables (mines, bait).
 *
 * Destructions are queued — the caller's next `world.update()` flushes them
 * (rebuildMapForWave does this as part of its teardown).
 */
export function clearTransientEntities(world: World): void {
  for (const [entity] of world.query(ItemStore)) world.destroyEntity(entity);
  for (const [entity] of world.query(GrenadeStore)) world.destroyEntity(entity);
  for (const [entity] of world.query(DeployableStore)) world.destroyEntity(entity);
}

/** Spacing of the ring used when several players land on the same spawn. */
const COOP_SPAWN_OFFSET = 28;

/**
 * Move every player onto the new map's spawn.
 *
 * Without this a rotation leaves players standing wherever they were, which on
 * the new layout is very likely inside a wall — and a body inside solid space
 * gets pushed further out every tick until it is off the map entirely.
 * Co-op players fan out on a small ring so they do not overlap.
 */
export function relocatePlayersToSpawn(world: World, tileMap: TileMap): void {
  const spawn = tileMap.playerSpawn;
  let index = 0;
  const players = [...world.query(TransformStore, PlayerTagStore)];

  for (const [, transform] of players) {
    if (players.length === 1) {
      transform.x = spawn.x;
      transform.y = spawn.y;
    } else {
      const angle = (index / players.length) * Math.PI * 2;
      transform.x = spawn.x + Math.cos(angle) * COOP_SPAWN_OFFSET;
      transform.y = spawn.y + Math.sin(angle) * COOP_SPAWN_OFFSET;
    }
    index++;
  }
}

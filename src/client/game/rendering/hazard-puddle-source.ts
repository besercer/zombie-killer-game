/**
 * Singleplayer AND multiplayer source for map-baked poison puddle snapshots:
 * collects them from the local ECS world each frame. Hazard entities are
 * created identically on client and server from the same seed-deterministic
 * map data (see create-systems.ts / server-game-instance.ts), so this stays
 * correct even when HazardSystem itself is disabled client-side in
 * multiplayer (damage is server-authoritative — see HazardSystem's class doc).
 *
 * Feeds the same PoisonPuddleRenderer that already draws the boss/corrupted-
 * zombie poison clouds from PoisonPuddleManager — see boss-visual-source.ts
 * for the analogous pattern used for boss telegraphs/hazards.
 */

import { HazardStore } from '@shared/game/components/hazard';
import type { World } from '@shared/game/ecs/World';

import type { PuddleSnapshot } from '../effects/poison-puddle-manager';

/**
 * Collect PuddleSnapshot descriptors for every map hazard puddle in the world.
 *
 * Ids are negative (`-(entity + 1)`) so they can never collide with
 * PoisonPuddleManager's positive incrementing ids when the two arrays are
 * combined for rendering — the renderer uses `id` purely as an animation
 * phase seed, so two puddles sharing one would visually "sync up".
 */
export function collectHazardPuddleSnapshots(world: World): PuddleSnapshot[] {
  const snapshots: PuddleSnapshot[] = [];

  for (const [entity, hazard] of world.query(HazardStore)) {
    snapshots.push({
      id: -(entity + 1),
      x: hazard.x,
      y: hazard.y,
      radius: hazard.radius,
      alpha: 1,
    });
  }

  return snapshots;
}

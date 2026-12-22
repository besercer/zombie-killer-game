/**
 * Singleplayer source for BossVisual descriptors: collects them from the
 * local ECS world each frame. In multiplayer the same descriptors come from
 * StateSync.getBossVisuals() (built by the server snapshot builder) — both
 * paths feed the identical telegraph/hazard renderers.
 */

import { BossStateStore } from '@shared/game/components/boss-state';
import { HealthStore } from '@shared/game/components/health';
import { TransformStore } from '@shared/game/components/transform';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import { buildBossVisual } from '@shared/game/systems/boss-visual-state';
import type { BossVisual } from '@shared/game/systems/boss-visual-state';

/** Collect visual descriptors for all living bosses in the world. */
export function collectBossVisuals(world: World): BossVisual[] {
  const visuals: BossVisual[] = [];

  for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
    if (!zombie.isBoss) continue;

    const bossState = BossStateStore.get(entity);
    if (!bossState) continue;

    // No telegraphs/hazards from dying bosses (death choreography runs)
    const health = HealthStore.get(entity);
    if (health && health.current <= 0) continue;

    visuals.push(buildBossVisual(entity, zombie.zombieType, bossState, transform, zombie.size));
  }

  return visuals;
}

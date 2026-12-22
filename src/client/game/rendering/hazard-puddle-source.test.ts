import { HazardStore } from '@shared/game/components/hazard';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { World } from '@shared/game/ecs/World';
import { beforeEach, describe, expect, it } from 'vitest';

import { collectHazardPuddleSnapshots } from './hazard-puddle-source';

describe('collectHazardPuddleSnapshots', () => {
  let world: World;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(HazardStore);
  });

  it('returns an empty array when there are no hazard entities', () => {
    expect(collectHazardPuddleSnapshots(world)).toEqual([]);
  });

  it('returns one snapshot per hazard entity, carrying position and radius through', () => {
    const entity = world.createEntity();
    world.addComponent(entity, HazardStore, { x: 100, y: 200, radius: 64, dps: 6 });

    const snapshots = collectHazardPuddleSnapshots(world);

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ x: 100, y: 200, radius: 64, alpha: 1 });
  });

  it('assigns negative ids that can never collide with a positive counter-based id', () => {
    const a = world.createEntity();
    const b = world.createEntity();
    world.addComponent(a, HazardStore, { x: 0, y: 0, radius: 64, dps: 6 });
    world.addComponent(b, HazardStore, { x: 10, y: 10, radius: 64, dps: 6 });

    const snapshots = collectHazardPuddleSnapshots(world);

    for (const snap of snapshots) {
      expect(snap.id).toBeLessThan(0);
    }
  });

  it('does not include destroyed hazard entities', () => {
    const entity = world.createEntity();
    world.addComponent(entity, HazardStore, { x: 0, y: 0, radius: 64, dps: 6 });
    world.destroyEntity(entity);
    world.update(0); // flush

    expect(collectHazardPuddleSnapshots(world)).toEqual([]);
  });
});

import { gameConfig } from '@shared/config';
import { HealthStore } from '@shared/game/components/health';
import { LightSourceStore } from '@shared/game/components/light-source';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { WaveState } from '@shared/game/systems/wave-system';
import { mapDataForWave } from '@shared/maps';
import { beforeEach, describe, expect, it } from 'vitest';

import { ServerGameInstance } from './server-game-instance';

/**
 * #613 — broken lights spark for real damage on the server.
 *
 * Client-side the system stays in the solo-only list: local damage would be
 * reverted by the next snapshot, but the HP dip in between still fires
 * `player:damaged` and so produces blood, vignette and a hit sound for a hazard
 * that cannot actually hurt anyone. Damage therefore has to originate here.
 */

const SEED = 'AAAAAA';

/** Advance the instance by a whole number of ticks. */
function tick(inst: ServerGameInstance, count: number): void {
  for (let i = 0; i < count; i++) inst.tickOnce();
}

describe('server-side broken light sparks (#613)', () => {
  beforeEach(() => {
    // Stores are process-wide singletons and entity ids collide across worlds
    // (see #623) — scrub so a leftover light cannot masquerade as this world's
    // player.
    resetAllComponentStores();
  });

  it('creates a light entity per map light source', () => {
    const inst = new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);

    expect(inst.tileMap.lightSources.length).toBeGreaterThan(0);
    const count = [...inst.world.query(LightSourceStore)].length;
    expect(count).toBe(inst.tileMap.lightSources.length);

    inst.destroy();
  });

  it('gives server lights no Transform — they are hazards, not bodies', () => {
    const inst = new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);

    for (const [entity] of inst.world.query(LightSourceStore)) {
      expect(TransformStore.has(entity)).toBe(false);
    }

    inst.destroy();
  });

  it('damages a player standing on a broken light once the wave is active', () => {
    const inst = new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);
    const entityId = inst.addPlayer('p1', 'Alice');

    // Force one light broken and stand the player on it. Using a real map light
    // keeps the position walkable.
    const first = [...inst.world.query(LightSourceStore)][0];
    expect(first).toBeDefined();
    const [, light] = first as [number, { broken: boolean; worldX: number; worldY: number }];
    light.broken = true;

    const transform = TransformStore.get(entityId);
    expect(transform).toBeDefined();
    if (transform) {
      transform.x = light.worldX;
      transform.y = light.worldY;
    }

    const health = HealthStore.get(entityId);
    expect(health).toBeDefined();
    const before = health?.current ?? 0;

    // The system only runs while a wave is ACTIVE (same convention as items).
    inst.eventBus.emit('wave:stateChanged', { newState: WaveState.ACTIVE, waveNumber: 1 });
    // One full spark interval, plus a tick to cross the threshold.
    tick(inst, Math.ceil(gameConfig.brokenLight.sparkIntervalMs / (1000 / 60)) + 2);

    expect(health?.current).toBeLessThan(before);

    inst.destroy();
  });

  it('does not spark during PREP', () => {
    const inst = new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);
    const entityId = inst.addPlayer('p1', 'Alice');

    const first = [...inst.world.query(LightSourceStore)][0];
    const [, light] = first as [number, { broken: boolean; worldX: number; worldY: number }];
    light.broken = true;
    const transform = TransformStore.get(entityId);
    if (transform) {
      transform.x = light.worldX;
      transform.y = light.worldY;
    }

    const health = HealthStore.get(entityId);
    const before = health?.current ?? 0;

    inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 1 });
    tick(inst, Math.ceil(gameConfig.brokenLight.sparkIntervalMs / (1000 / 60)) + 2);

    expect(health?.current).toBe(before);

    inst.destroy();
  });

  it('broadcasts the spark as a snapshot effect so clients can show it', () => {
    const inst = new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);
    inst.addPlayer('p1', 'Alice');

    // Observed through the broadcast callback, not a bare getSnapshot(): the
    // effects are flushed right after each broadcast, so a later read would
    // find them already consumed — which is the intended lifetime.
    const kinds: string[] = [];
    inst.setSnapshotCallback((snapshot) => {
      for (const effect of snapshot.effects ?? []) kinds.push(effect.kind);
    });

    const first = [...inst.world.query(LightSourceStore)][0];
    const [, light] = first as [number, { broken: boolean }];
    light.broken = true;

    inst.eventBus.emit('wave:stateChanged', { newState: WaveState.ACTIVE, waveNumber: 1 });
    tick(inst, Math.ceil(gameConfig.brokenLight.sparkIntervalMs / (1000 / 60)) + 2);

    expect(kinds).toContain('spark');

    inst.destroy();
  });
});

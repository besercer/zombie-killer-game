// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import type { SystemsBundle } from './create-systems';
import { getSoloOnlySystems } from './setup-lobby-callbacks';

/**
 * Guard for the trap that comes with the effect channel (#610, ADR-0017).
 *
 * The server now relays one-off presentation effects. Any client-side system
 * that emits one of those events itself must therefore be disabled in
 * multiplayer — otherwise the client fires it twice: once locally, once from the
 * relay. `DeployableSystem` and `ExplosiveBarrelSystem` both emit
 * `grenade:exploded`, and both were missing from the list when the relay landed;
 * a mine would have banged twice.
 *
 * The list is identity-based, so this test builds a bundle of unique sentinels
 * and checks membership by identity rather than by name.
 */

/** Systems whose events the server relays — they must all be solo-only. */
const RELAY_RELEVANT: readonly (keyof SystemsBundle)[] = [
  'deployableSystem',
  'explosiveBarrelSystem',
  'itemPickupSystem',
  'brokenLightSparkSystem',
  'projectileHitSystem',
  'grenadeSystem',
  'portalInteractionSystem',
];

/** Additional systems that must stay solo-only for authority reasons. */
const AUTHORITY_ONLY: readonly (keyof SystemsBundle)[] = [
  'waveSystem', 'spawnSystem', 'shootingSystem', 'weaponSwitchSystem',
  'projectileMovementSystem', 'pathfindingSystem', 'bossAISystem',
  'zombieAISystem', 'separationSystem', 'healthSystem', 'barricadeSystem',
  'zombieDeathSystem', 'itemSpawnSystem', 'hazardSystem',
];

function makeBundle(): SystemsBundle {
  const bundle: Record<string, unknown> = {};
  for (const key of [...RELAY_RELEVANT, ...AUTHORITY_ONLY]) {
    bundle[key] = { enabled: true, __name: key };
  }
  return bundle as unknown as SystemsBundle;
}

describe('getSoloOnlySystems (#610)', () => {
  const bundle = makeBundle();
  const soloOnly = getSoloOnlySystems(bundle);

  it.each([...RELAY_RELEVANT])(
    'disables %s in multiplayer — the server relays its effect',
    (key) => {
      expect(soloOnly).toContain(bundle[key]);
    },
  );

  it.each([...AUTHORITY_ONLY])('disables %s in multiplayer (server-authoritative)', (key) => {
    expect(soloOnly).toContain(bundle[key]);
  });

  it('lists nothing twice', () => {
    expect(new Set(soloOnly).size).toBe(soloOnly.length);
  });
});

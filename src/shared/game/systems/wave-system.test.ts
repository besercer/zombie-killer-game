import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { ZombieTagStore } from '../components/zombie-tag';
import { World } from '../ecs/World';

import { WaveState, WaveSystem } from './wave-system';

/**
 * Wave config for state machine tests.
 * Uses soloScaleFactor=1.0 so counts are predictable with 1 player.
 * Scaling math is tested separately in wave-scaling.test.ts.
 */
const TEST_CONFIG = {
  baseZombieCount: 10,
  zombieCountGrowth: 1.15,
  baseHpMultiplier: 1.0,
  hpGrowthPerWave: 0.08,
  spawnIntervalBase: 2.0,
  spawnIntervalDecay: 0.92,
  spawnIntervalMin: 0.3,
  soloScaleFactor: 1.0,
  prepDuration: 15,
  startPrepDuration: 3,
  completeDelay: 2,
  typeUnlocks: { fast: 3, tank: 5, exploding: 7 },
  typeWeights: { standard: 60, fast: 20, tank: 10, exploding: 10 },
  maxConcurrentZombies: 150,
  lootGrowthPerWave: 0,
};

describe('WaveSystem', () => {
  let world: World;
  let system: WaveSystem;
  let eventBus: EventBus;

  beforeEach(() => {
    resetAllComponentStores();

    world = new World();
    world.registerStore(PlayerTagStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);

    eventBus = new EventBus();
    system = new WaveSystem(TEST_CONFIG, eventBus);
  });

  function createPlayer(hp = 100): number {
    const entity = world.createEntity();
    world.addComponent(entity, PlayerTagStore, { speed: 200 });
    world.addComponent(entity, HealthStore, {
      current: hp, max: 100,
      iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  /** A living zombie in the ECS — what the phantom-zombie guard counts. */
  function createZombie(): number {
    const entity = world.createEntity();
    world.addComponent(entity, ZombieTagStore, {
      zombieType: 'standard', speed: 100, damage: 10,
      attackCooldownMs: 1000, attackCooldownTimer: 0, size: 12, lootValue: 10,
      explosionRadius: 0, explosionDamage: 0, isBoss: false,
      stunTimer: 0, originalSpeed: 0, dropChance: 0, dropTable: [],
      knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0,
      boltSpeed: 0, boltDamage: 0, boltRange: 0,
    });
    world.addComponent(entity, HealthStore, {
      current: 100, max: 100, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 0,
    });
    return entity;
  }

  /** Simulate a full wave: spawn all zombies, then kill all zombies. */
  function completeWave(): void {
    const total = system.zombiesTotal;
    for (let i = 0; i < total; i++) {
      system.notifyZombieSpawned();
    }
    for (let i = 0; i < total; i++) {
      system.notifyZombieDeath();
    }
  }

  // ── Initial State ──

  describe('initial state', () => {
    it('starts in PREP state', () => {
      expect(system.state).toBe(WaveState.PREP);
    });

    it('starts at wave 1', () => {
      expect(system.waveNumber).toBe(1);
    });

    it('uses startPrepDuration for initial prep timer', () => {
      expect(system.timer).toBe(3000); // 3s * 1000
    });

    it('calculates wave 1 zombie count from config', () => {
      // baseZombieCount=10, growth=1.15, wave 1 → 10 * 1.15^0 = 10
      expect(system.zombiesTotal).toBe(10);
    });

    it('starts with zero spawned and killed', () => {
      expect(system.zombiesSpawned).toBe(0);
      expect(system.zombiesKilled).toBe(0);
    });

    it('zombiesRemaining equals total at start', () => {
      expect(system.zombiesRemaining).toBe(10);
    });
  });

  // ── PREP → ACTIVE Transition ──

  describe('PREP → ACTIVE', () => {
    it('stays in PREP while timer has not expired', () => {
      createPlayer();
      system.update(world, 1000); // 1s of 3s
      expect(system.state).toBe(WaveState.PREP);
    });

    it('transitions to ACTIVE when prep timer expires', () => {
      createPlayer();
      system.update(world, 3000); // Exactly 3s
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('transitions to ACTIVE when timer overshoots', () => {
      createPlayer();
      system.update(world, 5000); // Overshoot
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('decrements timer across multiple ticks', () => {
      createPlayer();
      system.update(world, 1000);
      expect(system.timer).toBeCloseTo(2000, 0);
      system.update(world, 1000);
      expect(system.timer).toBeCloseTo(1000, 0);
      system.update(world, 1000);
      expect(system.state).toBe(WaveState.ACTIVE);
    });
  });

  // ── ACTIVE State ──

  describe('ACTIVE state', () => {
    beforeEach(() => {
      createPlayer();
      system.update(world, 3000); // Skip prep
    });

    it('shouldSpawn is true when zombies remain to spawn', () => {
      expect(system.shouldSpawn).toBe(true);
    });

    it('shouldSpawn is false after all zombies spawned', () => {
      for (let i = 0; i < 10; i++) {
        system.notifyZombieSpawned();
      }
      expect(system.shouldSpawn).toBe(false);
    });

    it('tracks spawned zombies', () => {
      system.notifyZombieSpawned();
      system.notifyZombieSpawned();
      expect(system.zombiesSpawned).toBe(2);
    });

    it('tracks killed zombies', () => {
      system.notifyZombieDeath();
      system.notifyZombieDeath();
      expect(system.zombiesKilled).toBe(2);
    });

    it('zombiesRemaining decreases with kills', () => {
      system.notifyZombieDeath();
      expect(system.zombiesRemaining).toBe(9);
    });

    it('stays ACTIVE while zombies remain', () => {
      // Spawn 5 of 10, kill 5
      for (let i = 0; i < 5; i++) {
        system.notifyZombieSpawned();
        system.notifyZombieDeath();
      }
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('transitions to COMPLETE when all spawned AND killed', () => {
      completeWave();
      system.update(world, 16);
      expect(system.state).toBe(WaveState.COMPLETE);
    });

    it('does not count bonus-spawn kills toward the wave budget (#611)', () => {
      // All 10 budgeted zombies are on the map, 8 of them are dead. Two splitter
      // spawnlings (added on top of the budget, never counted as spawns) also die.
      for (let i = 0; i < 10; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 8; i++) system.notifyZombieDeath();
      system.notifyZombieDeath(false);
      system.notifyZombieDeath(false);

      expect(system.zombiesKilled).toBe(8);
      expect(system.zombiesRemaining).toBe(2);
    });

    it('stays ACTIVE while budgeted zombies live, however many bonus spawns die (#611)', () => {
      // The bug: bonus kills pushed _zombiesKilled to the total, so the wave
      // completed with budgeted zombies — including the boss — still alive, and
      // the wave-end despawn then deleted them.
      // The two survivors must exist in the ECS, otherwise the phantom-zombie
      // guard force-completes the wave (correctly) on a zero-alive count.
      createZombie();
      createZombie();
      for (let i = 0; i < 10; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 8; i++) system.notifyZombieDeath();
      for (let i = 0; i < 12; i++) system.notifyZombieDeath(false);

      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('completes once the last budgeted zombie dies, bonus spawns aside (#611)', () => {
      createZombie();
      for (let i = 0; i < 10; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 9; i++) system.notifyZombieDeath();
      for (let i = 0; i < 5; i++) system.notifyZombieDeath(false);
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);

      system.notifyZombieDeath(); // the last budgeted zombie
      system.update(world, 16);
      expect(system.state).toBe(WaveState.COMPLETE);
    });

    it('does not transition if spawned < total (even if killed >= total)', () => {
      // Spawn only 9 of 10, kill 10 (edge case: kills exceed spawns)
      for (let i = 0; i < 9; i++) {
        system.notifyZombieSpawned();
      }
      for (let i = 0; i < 10; i++) {
        system.notifyZombieDeath();
      }
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });
  });

  // ── Mid-wave horde surge ──

  describe('horde event', () => {
    const HORDE_CONFIG = {
      ...TEST_CONFIG,
      hordeEvent: {
        enabled: true,
        minWave: 3,
        chance: 1, // deterministic: always rolls in
        triggerAtProgress: 0.5,
        warningSec: 3,
        durationSec: 20,
        spawnIntervalMult: 0.33,
        bonusCountFraction: 0.3,
      },
    };

    /**
     * Put the system into ACTIVE on `wave` and report `fraction` of its spawn
     * budget as already spawned (the horde roll is gated on that progress).
     */
    function activeWaveAt(wave: number, fraction: number, config = HORDE_CONFIG): WaveSystem {
      const sys = new WaveSystem(config, eventBus);
      sys.skipToWave(wave);
      createPlayer();
      sys.markReady();
      sys.update(world, 60_000); // burn through PREP
      const spawned = Math.ceil(sys.zombiesTotal * fraction);
      for (let i = 0; i < spawned; i++) sys.notifyZombieSpawned();
      return sys;
    }

    it('does not roll before minWave', () => {
      const sys = activeWaveAt(2, 0.9);
      sys.update(world, 16);
      expect(sys.hordePhase).toBeUndefined();
    });

    it('does not roll before the wave is far enough along', () => {
      const sys = activeWaveAt(5, 0);
      sys.update(world, 16);
      expect(sys.hordePhase).toBeUndefined();
    });

    it('enters the warning phase once past triggerAtProgress', () => {
      const sys = activeWaveAt(5, 0.6);
      const seen: string[] = [];
      eventBus.on('wave:hordeEvent', ({ phase }) => seen.push(phase));

      sys.update(world, 16);

      expect(sys.hordePhase).toBe('warning');
      expect(seen).toEqual(['warning']);
      expect(sys.spawnIntervalMultiplier).toBe(1); // not yet surging
    });

    it('runs warning → started → ended and compresses spawns while active', () => {
      const sys = activeWaveAt(5, 0.6);
      const seen: string[] = [];
      eventBus.on('wave:hordeEvent', ({ phase }) => seen.push(phase));

      sys.update(world, 16); // → warning
      const totalBefore = sys.zombiesTotal;

      sys.update(world, 3000); // warning elapsed → started
      expect(sys.hordePhase).toBe('active');
      expect(sys.spawnIntervalMultiplier).toBeCloseTo(0.33);
      // Bonus zombies join the wave budget so they must be killed, not ignored
      expect(sys.zombiesTotal).toBe(totalBefore + Math.ceil(totalBefore * 0.3));

      sys.update(world, 20_000); // surge elapsed → ended
      expect(sys.hordePhase).toBeUndefined();
      expect(sys.spawnIntervalMultiplier).toBe(1);
      expect(seen).toEqual(['warning', 'started', 'ended']);
    });

    it('rolls only once per wave', () => {
      const missConfig = { ...HORDE_CONFIG, hordeEvent: { ...HORDE_CONFIG.hordeEvent, chance: 0 } };
      const sys = activeWaveAt(5, 0.6, missConfig);
      const seen: string[] = [];
      eventBus.on('wave:hordeEvent', ({ phase }) => seen.push(phase));

      for (let i = 0; i < 50; i++) sys.update(world, 100);

      expect(seen).toEqual([]);
      expect(sys.hordePhase).toBeUndefined();
    });

    it('stays off entirely when disabled', () => {
      const offConfig = { ...HORDE_CONFIG, hordeEvent: { ...HORDE_CONFIG.hordeEvent, enabled: false } };
      const sys = activeWaveAt(5, 0.6, offConfig);
      sys.update(world, 16);
      expect(sys.hordePhase).toBeUndefined();
    });

    it('clears the surge when the wave changes', () => {
      const sys = activeWaveAt(5, 0.6);
      sys.update(world, 16);
      sys.update(world, 3000);
      expect(sys.hordePhase).toBe('active');

      sys.skipToWave(6);
      expect(sys.hordePhase).toBeUndefined();
      expect(sys.spawnIntervalMultiplier).toBe(1);
    });
  });

  // ── COMPLETE → PREP (next wave) ──

  describe('COMPLETE → next wave PREP', () => {
    beforeEach(() => {
      createPlayer();
      system.update(world, 3000); // Skip initial prep → ACTIVE
      completeWave();
      system.update(world, 16); // → COMPLETE
    });

    it('enters COMPLETE state', () => {
      expect(system.state).toBe(WaveState.COMPLETE);
    });

    it('sets completeDelay timer', () => {
      expect(system.timer).toBe(2000); // 2s
    });

    it('stays COMPLETE while delay has not expired', () => {
      system.update(world, 1000); // 1s of 2s
      expect(system.state).toBe(WaveState.COMPLETE);
    });

    it('transitions to PREP after completeDelay', () => {
      system.update(world, 2000);
      expect(system.state).toBe(WaveState.PREP);
    });

    it('increments wave number on advance', () => {
      system.update(world, 2000); // → PREP wave 2
      expect(system.waveNumber).toBe(2);
    });

    it('uses prepDuration (not startPrepDuration) for subsequent preps', () => {
      system.update(world, 2000); // → PREP wave 2
      expect(system.timer).toBe(15000); // 15s
    });

    it('resets zombie counters for new wave', () => {
      system.update(world, 2000); // → PREP wave 2
      expect(system.zombiesSpawned).toBe(0);
      expect(system.zombiesKilled).toBe(0);
    });

    it('calculates new zombie total for wave 2', () => {
      system.update(world, 2000); // → PREP wave 2
      // 10 * 1.15^1 = 11.5 → ceil = 12
      expect(system.zombiesTotal).toBe(12);
    });
  });

  // ── Full Cycle ──

  describe('full wave cycle', () => {
    it('completes wave 1 → wave 2 → wave 3 cycle', () => {
      createPlayer();

      // Wave 1 PREP (3s)
      expect(system.state).toBe(WaveState.PREP);
      expect(system.waveNumber).toBe(1);
      system.update(world, 3000);

      // Wave 1 ACTIVE
      expect(system.state).toBe(WaveState.ACTIVE);
      completeWave();
      system.update(world, 16);

      // Wave 1 COMPLETE (2s)
      expect(system.state).toBe(WaveState.COMPLETE);
      system.update(world, 2000);

      // Wave 2 PREP (player must signal ready for wave 2+)
      expect(system.state).toBe(WaveState.PREP);
      expect(system.waveNumber).toBe(2);
      system.markReady();
      system.update(world, 16);

      // Wave 2 ACTIVE
      expect(system.state).toBe(WaveState.ACTIVE);
      expect(system.zombiesTotal).toBe(12); // ceil(10 * 1.15^1)
      completeWave();
      system.update(world, 16);

      // Wave 2 COMPLETE
      expect(system.state).toBe(WaveState.COMPLETE);
      system.update(world, 2000);

      // Wave 3 PREP
      expect(system.state).toBe(WaveState.PREP);
      expect(system.waveNumber).toBe(3);
      expect(system.zombiesTotal).toBe(14); // ceil(10 * 1.15^2) = ceil(13.225)
    });
  });

  // ── GAME_OVER ──

  describe('GAME_OVER', () => {
    it('transitions to GAME_OVER when all players are dead', () => {
      const player = createPlayer(100);
      system.update(world, 3000); // Skip prep → ACTIVE

      // Kill player
      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16);
      expect(system.state).toBe(WaveState.GAME_OVER);
    });

    it('does not transition if at least one player is alive', () => {
      createPlayer(0); // Dead player
      createPlayer(50); // Alive player
      system.update(world, 3000); // → ACTIVE

      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('does not transition to GAME_OVER when no players exist', () => {
      // No players created
      system.update(world, 3000); // → ACTIVE
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('stops processing after GAME_OVER', () => {
      const player = createPlayer(100);
      system.update(world, 3000); // → ACTIVE

      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16); // → GAME_OVER
      expect(system.state).toBe(WaveState.GAME_OVER);

      // Revive player — should stay GAME_OVER
      if (health) health.current = 100;
      system.update(world, 16);
      expect(system.state).toBe(WaveState.GAME_OVER);
    });

    it('triggers GAME_OVER during PREP phase', () => {
      const player = createPlayer(100);

      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16); // Still in PREP but player dead
      expect(system.state).toBe(WaveState.GAME_OVER);
    });

    it('triggers GAME_OVER during COMPLETE phase', () => {
      const player = createPlayer(100);
      system.update(world, 3000); // → ACTIVE
      completeWave();
      system.update(world, 16); // → COMPLETE

      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16);
      expect(system.state).toBe(WaveState.GAME_OVER);
    });
  });

  // ── shouldSpawn ──

  describe('shouldSpawn', () => {
    it('is false during PREP', () => {
      expect(system.state).toBe(WaveState.PREP);
      expect(system.shouldSpawn).toBe(false);
    });

    it('is true during ACTIVE with zombies to spawn', () => {
      createPlayer();
      system.update(world, 3000); // → ACTIVE
      expect(system.shouldSpawn).toBe(true);
    });

    it('is false during COMPLETE', () => {
      createPlayer();
      system.update(world, 3000); // → ACTIVE
      completeWave();
      system.update(world, 16); // → COMPLETE
      expect(system.shouldSpawn).toBe(false);
    });

    it('is false during GAME_OVER', () => {
      const player = createPlayer(100);
      system.update(world, 3000); // → ACTIVE

      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16); // → GAME_OVER
      expect(system.shouldSpawn).toBe(false);
    });
  });

  // ── State Change Event ──

  describe('wave:stateChanged event', () => {
    it('emits on every state transition', () => {
      const callback = vi.fn();
      eventBus.on('wave:stateChanged', callback);
      createPlayer();

      // PREP → ACTIVE
      system.update(world, 3000);
      expect(callback).toHaveBeenCalledWith({ newState: WaveState.ACTIVE, waveNumber: 1 });

      // ACTIVE → COMPLETE
      completeWave();
      system.update(world, 16);
      expect(callback).toHaveBeenCalledWith({ newState: WaveState.COMPLETE, waveNumber: 1 });

      // COMPLETE → PREP (wave 2)
      system.update(world, 2000);
      expect(callback).toHaveBeenCalledWith({ newState: WaveState.PREP, waveNumber: 2 });

      expect(callback).toHaveBeenCalledTimes(3);
    });

    it('emits GAME_OVER with current wave number', () => {
      const callback = vi.fn();
      eventBus.on('wave:stateChanged', callback);
      const player = createPlayer(100);

      system.update(world, 3000); // → ACTIVE

      const health = HealthStore.get(player);
      if (health) health.current = 0;

      system.update(world, 16); // → GAME_OVER
      expect(callback).toHaveBeenCalledWith({ newState: WaveState.GAME_OVER, waveNumber: 1 });
    });
  });

  // ── Zombie Count Scaling ──

  describe('zombie count calculation', () => {
    it('wave 1 = base count (10)', () => {
      expect(system.zombiesTotal).toBe(10);
    });

    it('wave counts grow exponentially', () => {
      createPlayer();

      // Wave 1: 10, Wave 2: ceil(11.5)=12, Wave 3: ceil(13.225)=14
      const expectedCounts = [10, 12, 14];

      for (let i = 0; i < expectedCounts.length; i++) {
        expect(system.zombiesTotal).toBe(expectedCounts[i]);

        // Complete current wave cycle
        if (i === 0) {
          system.update(world, 3000); // Wave 1: auto-advance PREP → ACTIVE
        } else {
          system.markReady(); // Wave 2+: must signal ready
          system.update(world, 16);
        }
        completeWave();
        system.update(world, 16);  // ACTIVE → COMPLETE
        if (i < expectedCounts.length - 1) {
          system.update(world, 2000); // COMPLETE → PREP
        }
      }
    });
  });

  // ── Reset ──

  describe('reset()', () => {
    it('resets to wave 1 PREP state', () => {
      createPlayer();

      // Advance to wave 2 ACTIVE
      system.update(world, 3000); // PREP → ACTIVE
      completeWave();
      system.update(world, 16); // → COMPLETE
      system.update(world, 2000); // → PREP wave 2
      system.markReady();
      system.update(world, 16); // → ACTIVE wave 2

      expect(system.waveNumber).toBe(2);
      expect(system.state).toBe(WaveState.ACTIVE);

      system.reset();

      expect(system.state).toBe(WaveState.PREP);
      expect(system.waveNumber).toBe(1);
      expect(system.zombiesSpawned).toBe(0);
      expect(system.zombiesKilled).toBe(0);
      expect(system.zombiesTotal).toBe(10); // base count for wave 1
      expect(system.timer).toBe(3000); // startPrepDuration * 1000
    });

    it('emits wave:stateChanged event on reset', () => {
      const callback = vi.fn();
      eventBus.on('wave:stateChanged', callback);

      system.reset();

      expect(callback).toHaveBeenCalledWith({ newState: WaveState.PREP, waveNumber: 1 });
    });

    it('allows normal game flow after reset from GAME_OVER', () => {
      const player = createPlayer(100);
      system.update(world, 3000); // → ACTIVE

      // Kill player → GAME_OVER
      const health = HealthStore.get(player);
      if (health) health.current = 0;
      system.update(world, 16);
      expect(system.state).toBe(WaveState.GAME_OVER);

      // Reset
      system.reset();

      // Revive player
      if (health) health.current = 100;

      // Should tick through PREP → ACTIVE normally
      expect(system.state).toBe(WaveState.PREP);
      system.update(world, 3000);
      expect(system.state).toBe(WaveState.ACTIVE);
    });
  });

  // ── Phantom Zombie Guard ──

  describe('phantom zombie guard', () => {
    function createZombie(hp: number): number {
      const entity = world.createEntity();
      world.addComponent(entity, ZombieTagStore, {
        zombieType: 'standard', speed: 100, damage: 10,
        attackCooldownMs: 1000, attackCooldownTimer: 0, size: 16,
        lootValue: 5, explosionRadius: 0, explosionDamage: 0,
        isBoss: false, stunTimer: 0, originalSpeed: 100, dropChance: 0, dropTable: [], knockbackVx: 0, knockbackVy: 0, boltCooldownMs: 0, boltCooldownTimer: 0, boltSpeed: 0, boltDamage: 0, boltRange: 0,
      });
      world.addComponent(entity, HealthStore, {
        current: hp, max: 100,
        iFrameTimer: 0, iFrameDuration: 0,
        damageFlashTimer: 0, damageFlashDuration: 0,
      });
      return entity;
    }

    beforeEach(() => {
      createPlayer();
      system.update(world, 3000); // PREP → ACTIVE
    });

    it('completes wave via ECS alive-count when kill counter is short', () => {
      // Spawn all zombies, notify kills for all but 1 (phantom)
      for (let i = 0; i < 10; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 9; i++) system.notifyZombieDeath();

      // Create real zombie entity with HP > 0 (phantom still alive)
      const phantomEntity = createZombie(50);
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE); // still alive

      // Kill phantom: HP to 0
      const h = HealthStore.get(phantomEntity);
      if (h) h.current = 0;

      // One more tick: no alive zombies → force-complete
      system.update(world, 16);
      expect(system.state).toBe(WaveState.COMPLETE);
    });

    it('does NOT force-complete via stale timeout while zombies are still alive', () => {
      // The stale timer is a warning logger only — it must never skip alive zombies.
      for (let i = 0; i < 10; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 9; i++) system.notifyZombieDeath();

      // Keep a phantom alive so ECS-count path doesn't fire
      createZombie(50);

      // 30+ seconds elapsed: wave must remain ACTIVE — player still has a zombie to kill
      system.update(world, 30_000);
      expect(system.state).toBe(WaveState.ACTIVE);

      system.update(world, 30_000);
      expect(system.state).toBe(WaveState.ACTIVE);
    });

    it('does not fire phantom-guard while zombies are still alive', () => {
      for (let i = 0; i < 5; i++) system.notifyZombieSpawned();
      for (let i = 0; i < 5; i++) system.notifyZombieDeath();
      // Only 5 of 10 spawned — guard should not fire
      system.update(world, 16);
      expect(system.state).toBe(WaveState.ACTIVE);
    });
  });

  // ── Edge Cases ──

  describe('edge cases', () => {
    it('atomic state transitions — no undefined frame', () => {
      createPlayer();
      // Should never be in an inconsistent state
      const validStates = new Set([
        WaveState.PREP, WaveState.ACTIVE, WaveState.COMPLETE, WaveState.GAME_OVER,
      ]);

      for (let i = 0; i < 100; i++) {
        expect(validStates.has(system.state)).toBe(true);
        system.update(world, 16.67);
      }
    });

    it('priority is 5 (runs before movement systems)', () => {
      expect(system.priority).toBe(5);
    });
  });

  describe('boss override', () => {
    // The campaign declares the boss a mission fights. Without an override the
    // boss came only from waves.json, so mission 5 promised the necromancer and
    // spawned the brute that wave 5 schedules.
    it('forces the configured boss type on the overridden wave', () => {
      system.setBossOverride({ 5: 'necromancer' });
      system.skipToWave(5);
      expect(system.bossType).toBe('necromancer');
      expect(system.currentWaveIsBoss).toBe(true);
    });

    it('leaves non-overridden waves on the normal schedule', () => {
      system.setBossOverride({ 5: 'necromancer' });
      system.skipToWave(4);
      expect(system.bossType).toBeUndefined();
    });

    it('applies immediately to the current wave', () => {
      system.skipToWave(5);
      expect(system.bossType).toBeUndefined();
      system.setBossOverride({ 5: 'hivemind' });
      expect(system.bossType).toBe('hivemind');
    });

    it('setBossOverride(null) drops back to the schedule', () => {
      system.setBossOverride({ 5: 'necromancer' });
      system.skipToWave(5);
      expect(system.bossType).toBe('necromancer');

      system.setBossOverride(null);
      expect(system.bossType).toBeUndefined();
    });

    it('reset() clears the override so a normal run is unaffected', () => {
      system.setBossOverride({ 5: 'necromancer' });
      system.reset();
      system.skipToWave(5);
      expect(system.bossType).toBeUndefined();
    });
  });
});

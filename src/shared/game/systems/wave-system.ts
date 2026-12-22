import type { WaveConfig } from '@shared/config';
import type { DifficultyPreset } from '@shared/config/difficulty';
import type { EventBus } from '@shared/game/events/event-bus';

import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import { gameRandom } from '../rng';

import type { WaveModifier } from './wave-modifier';
import { selectWaveModifier } from './wave-modifier';
import { calculateWaveScaling, getBossTypeForWave } from './wave-scaling';

/**
 * Lifecycle of the mid-wave horde surge. `active` and `warning` are the only
 * phases the client needs to know about; the rest is internal bookkeeping.
 */
export type HordePhase = 'idle' | 'warning' | 'active' | 'done';

/** Wave lifecycle states. */
export enum WaveState {
  PREP = 'PREP',
  ACTIVE = 'ACTIVE',
  COMPLETE = 'COMPLETE',
  GAME_OVER = 'GAME_OVER',
}

/**
 * Wave State Machine — manages the core gameplay loop:
 *   PREP → ACTIVE → COMPLETE → PREP (next wave) → ...
 *
 * Tracks wave number, zombie spawn/kill counters, and state timers.
 * Spawning logic is external — reads `shouldSpawn` and calls `notifyZombieSpawned()`.
 * Boss waves are detected via config and tracked separately.
 *
 * @see STORY-5.1
 */
export class WaveSystem extends System {
  readonly priority = 5; // Runs early, before movement systems

  private _state: WaveState = WaveState.PREP;
  private _waveNumber = 1;
  private _timer: number;
  private _zombiesSpawned = 0;
  private _zombiesKilled = 0;
  private _zombiesTotal: number;
  private _playerCount = 1;
  private _difficulty: DifficultyPreset | undefined;
  private _bossSpawned = false;
  private _bossType: string | undefined;

  /**
   * Forces a specific boss type on specific waves, keyed by wave number.
   *
   * The campaign needs this: mission 5 declares `bossType: 'necromancer'`, but the
   * boss for a wave was derived purely from waves.json, so wave 5 spawned the
   * brute and the mission's stated objective was simply wrong on screen.
   */
  private _bossOverride: Record<number, string> | null = null;
  private _previousWaveWasBoss = false;
  private _playerReady = false;
  private _modifier: WaveModifier | undefined;
  /**
   * Counts ms elapsed since all zombies were spawned but wave hasn't completed.
   * Used to force-complete a wave if a zombie gets permanently stuck / out of bounds.
   */
  private _staleTimer = 0;

  /**
   * Mid-wave horde surge. One roll per wave once the wave is `triggerAtProgress`
   * through its spawn budget: `idle` → (roll) → `warning` → `active` → `done`.
   * `done` also covers a lost roll, so a wave can never surge twice.
   */
  private _hordePhase: HordePhase = 'idle';
  private _hordeTimer = 0;

  constructor(
    private readonly config: WaveConfig,
    private readonly eventBus?: EventBus,
  ) {
    super();
    this._timer = config.startPrepDuration * 1000;
    this._zombiesTotal = this.calculateZombieCount(1);
    this._bossType = this.resolveBossType(1);
  }

  // ── Reset ──

  /** Reset to wave 1 PREP state for game restart. Emits wave:stateChanged. */
  /**
   * Set (or clear with null) forced boss types per wave. Cleared by reset().
   */
  setBossOverride(override: Record<number, string> | null): void {
    this._bossOverride = override;
    this._bossType = this.resolveBossType(this._waveNumber);
  }

  /** Boss type for a wave — override first, then the waves.json schedule. */
  private resolveBossType(wave: number): string | undefined {
    return this._bossOverride?.[wave] ?? getBossTypeForWave(wave, this.config);
  }

  reset(): void {
    this._state = WaveState.PREP;
    this._waveNumber = 1;
    this._timer = this.config.startPrepDuration * 1000;
    this._zombiesSpawned = 0;
    this._zombiesKilled = 0;
    this._zombiesTotal = this.calculateZombieCount(1);
    this._playerCount = 1;
    this._bossSpawned = false;
    this._bossOverride = null;
    this._bossType = this.resolveBossType(1);
    this._previousWaveWasBoss = false;
    this._playerReady = false;
    this._modifier = undefined;
    this._staleTimer = 0;
    this.resetHordeEvent();
    this.eventBus?.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 1 });
  }

  setDifficulty(preset: DifficultyPreset | undefined): void {
    this._difficulty = preset;
  }

  // ── Read-only State ──

  get state(): WaveState {
    return this._state;
  }

  get waveNumber(): number {
    return this._waveNumber;
  }

  /** Remaining timer in ms for current state (PREP countdown, COMPLETE delay). */
  get timer(): number {
    return this._timer;
  }

  get zombiesSpawned(): number {
    return this._zombiesSpawned;
  }

  get zombiesKilled(): number {
    return this._zombiesKilled;
  }

  get zombiesTotal(): number {
    return this._zombiesTotal;
  }

  get zombiesRemaining(): number {
    return Math.max(0, this._zombiesTotal - this._zombiesKilled);
  }

  /**
   * Horde phase for the client (snapshot + HUD). `idle`/`done` collapse to
   * undefined — the client only cares about the warning and the surge itself.
   */
  get hordePhase(): 'warning' | 'active' | undefined {
    return this._hordePhase === 'warning' || this._hordePhase === 'active'
      ? this._hordePhase
      : undefined;
  }

  /** Spawn interval multiplier — below 1 while a horde surge is running. */
  get spawnIntervalMultiplier(): number {
    return this._hordePhase === 'active'
      ? (this.config.hordeEvent?.spawnIntervalMult ?? 1)
      : 1;
  }

  /** Whether the current wave is a boss wave. */
  get currentWaveIsBoss(): boolean {
    return this._bossType !== undefined;
  }

  /** The boss type for the current wave, or undefined. */
  get bossType(): string | undefined {
    return this._bossType;
  }

  /** Whether the boss has already been spawned this wave. */
  get bossSpawned(): boolean {
    return this._bossSpawned;
  }

  /** The active wave modifier (undefined if none). */
  get currentModifier(): WaveModifier | undefined {
    return this._modifier;
  }

  /** Whether the spawn system should spawn zombies (ACTIVE + not all spawned). */
  get shouldSpawn(): boolean {
    return (
      this._state === WaveState.ACTIVE &&
      this._zombiesSpawned < this._zombiesTotal
    );
  }

  /** Called by the spawn system when a zombie is placed on the map. */
  notifyZombieSpawned(): void {
    this._zombiesSpawned++;
  }

  /**
   * Called when a zombie is confirmed killed.
   *
   * `countsTowardWave` is false for zombies that were added ON TOP of the wave
   * budget — splitter spawnlings, necromancer summons, hivemind minis. Those
   * never incremented `_zombiesSpawned`, so counting their deaths pushed
   * `_zombiesKilled` past the budget and completed the wave while budgeted
   * zombies — the boss among them — were still alive. The wave-end despawn then
   * silently deleted them: no boss fight, no boss loot, no `boss:died` (#611).
   *
   * The rule lives here on purpose: both the SP and the MP call site just
   * forward the flag from the event, so it cannot drift apart between them.
   */
  notifyZombieDeath(countsTowardWave = true): void {
    if (!countsTowardWave) return;
    this._zombiesKilled++;
  }

  /** Mark the boss as spawned for this wave. */
  notifyBossSpawned(): void {
    this._bossSpawned = true;
  }

  /** Signal that the player is ready to start the next wave (during PREP phase). */
  markReady(): void {
    if (this._state === WaveState.PREP) {
      this._playerReady = true;
    }
  }

  /**
   * Dev-mode: skip directly to a specific wave number.
   * Resets counters and enters PREP state for that wave.
   * Only intended for use by admin/tester dev overlay.
   */
  skipToWave(wave: number): void {
    const target = Math.max(1, Math.floor(wave));
    this._previousWaveWasBoss = false;
    this._waveNumber = target;
    this._zombiesSpawned = 0;
    this._zombiesKilled = 0;
    this._staleTimer = 0;
    this._bossSpawned = false;
    this._bossType = this.resolveBossType(target);
    this._modifier = selectWaveModifier(target);
    this.resetHordeEvent();
    this._zombiesTotal = this.calculateZombieCount(target);
    this._timer = this.config.prepDuration * 1000;
    this._playerReady = false;
    this.transition(WaveState.PREP);
  }

  // ── System Update ──

  update(world: World, dt: number): void {
    if (this._state === WaveState.GAME_OVER) return;

    this._playerCount = this.countPlayers(world);

    // GAME_OVER check: all players dead
    if (this.allPlayersDead(world)) {
      this.transition(WaveState.GAME_OVER);
      return;
    }

    switch (this._state) {
      case WaveState.PREP:
        this._timer -= dt;
        if (this._waveNumber === 1) {
          // Wave 1: auto-start after short countdown (startPrepDuration)
          if (this._timer <= 0) {
            this._playerReady = false;
            this.transition(WaveState.ACTIVE);
          }
        } else {
          // Wave 2+: wait for player to press "Ready"
          if (this._playerReady) {
            this._playerReady = false;
            this.transition(WaveState.ACTIVE);
          }
        }
        break;

      case WaveState.ACTIVE:
        this.updateHordeEvent(dt);

        if (this._zombiesSpawned >= this._zombiesTotal) {
          if (this._zombiesKilled >= this._zombiesTotal) {
            // Normal completion: all kills accounted for.
            this._staleTimer = 0;
            this._timer = this.config.completeDelay * 1000;
            this.transition(WaveState.COMPLETE);
          } else {
            // Phantom-zombie guard: count actual alive zombies in the ECS.
            // Force-complete ONLY when zero alive zombies remain in the world
            // (handles counter desync — kill events missed or duplicated).
            // The stale timer is kept only for a periodic desync warning;
            // it must NOT force-complete while zombies are still alive.
            this._staleTimer += dt;
            const noAliveZombies = this.countAliveZombies(world) === 0;
            if (noAliveZombies) {
              this._zombiesKilled = this._zombiesTotal;
              this._staleTimer = 0;
              this._timer = this.config.completeDelay * 1000;
              this.transition(WaveState.COMPLETE);
            } else if (this._staleTimer >= 30_000) {
              // Warn every 30 s if the counter is stuck but zombies are still alive.
              // This indicates a counter desync — zombies ARE alive so we do NOT skip them.
              console.warn(
                '[WaveSystem] Wave ' + String(this._waveNumber) + ' stale: ' +
                String(this._zombiesKilled) + '/' + String(this._zombiesTotal) +
                ' kills, ' + String(this.countAliveZombies(world)) + ' alive in ECS.',
              );
              this._staleTimer = 0; // reset to avoid spam
            }
          }
        }
        break;

      case WaveState.COMPLETE:
        this._timer -= dt;
        if (this._timer <= 0) {
          this.advanceWave();
        }
        break;
    }
  }

  // ── Private ──

  /** Check if all players exist but are dead. No players = not game over. */
  private allPlayersDead(world: World): boolean {
    let hasPlayers = false;
    for (const [, health] of world.query(HealthStore, PlayerTagStore)) {
      hasPlayers = true;
      if (health.current > 0) return false;
    }
    return hasPlayers;
  }

  /** Count number of player entities. */
  private countPlayers(world: World): number {
    let count = 0;
    for (const _ of world.query(PlayerTagStore)) {
      void _;
      count++;
    }
    return count;
  }

  /** Calculate zombie count for a given wave using scaling module. */
  private calculateZombieCount(wave: number): number {
    return calculateWaveScaling(wave, this.config, this._playerCount, this._difficulty, this._modifier).zombieCount;
  }

  /** Advance to the next wave: increment counter, reset counters, start prep. */
  private advanceWave(): void {
    this._previousWaveWasBoss = this.currentWaveIsBoss;
    this._waveNumber++;
    this._zombiesSpawned = 0;
    this._zombiesKilled = 0;
    this._staleTimer = 0;
    this._bossSpawned = false;
    this._bossType = this.resolveBossType(this._waveNumber);
    this._modifier = selectWaveModifier(this._waveNumber);
    this.resetHordeEvent();
    this._zombiesTotal = this.calculateZombieCount(this._waveNumber);

    // Boss wave prep bonus: extra prep time after defeating a boss
    let prepDuration = this.config.prepDuration;
    if (this._previousWaveWasBoss) {
      prepDuration += this.config.bossWavePrepBonus ?? 0;
    }
    this._timer = prepDuration * 1000;

    this.transition(WaveState.PREP);
  }

  /** Count zombies currently alive (HP > 0) in the ECS world. */
  /**
   * Drives the mid-wave horde surge.
   *
   * Called from the ACTIVE branch of `update`, so the emitted `wave:hordeEvent`
   * fires inside `world.update()`. That is safe here because every consumer is
   * presentation-only (banner, siren, vignette) — nothing rebuilds the world.
   * A handler that spawns or destroys entities MUST defer instead, or it will
   * mutate collections the tick is still iterating.
   */
  /** Every wave gets its own roll — clear the surge state on any wave change. */
  private resetHordeEvent(): void {
    this._hordePhase = 'idle';
    this._hordeTimer = 0;
  }

  private updateHordeEvent(dt: number): void {
    const cfg = this.config.hordeEvent;
    if (!cfg?.enabled) return;

    switch (this._hordePhase) {
      case 'idle': {
        if (this._waveNumber < cfg.minWave) return;
        // One roll per wave, made once the wave is far enough along that the
        // surge lands mid-fight instead of on top of the opening spawns.
        if (this._zombiesSpawned < this._zombiesTotal * cfg.triggerAtProgress) return;

        if (gameRandom() < cfg.chance) {
          this._hordePhase = 'warning';
          this._hordeTimer = cfg.warningSec * 1000;
          this.eventBus?.emit('wave:hordeEvent', { phase: 'warning', waveNumber: this._waveNumber });
        } else {
          this._hordePhase = 'done'; // rolled and lost — no second chance this wave
        }
        return;
      }

      case 'warning': {
        this._hordeTimer -= dt;
        if (this._hordeTimer > 0) return;
        this._hordePhase = 'active';
        this._hordeTimer = cfg.durationSec * 1000;
        // The surge is extra pressure the player has to clear, so the bonus
        // zombies join the wave budget: they spawn through SpawnSystem and are
        // counted on death like any other wave zombie (#611).
        this._zombiesTotal += Math.ceil(this._zombiesTotal * cfg.bonusCountFraction);
        this.eventBus?.emit('wave:hordeEvent', { phase: 'started', waveNumber: this._waveNumber });
        return;
      }

      case 'active': {
        this._hordeTimer -= dt;
        if (this._hordeTimer > 0) return;
        this._hordePhase = 'done';
        this._hordeTimer = 0;
        this.eventBus?.emit('wave:hordeEvent', { phase: 'ended', waveNumber: this._waveNumber });
        return;
      }

      case 'done':
        return;
    }
  }

  private countAliveZombies(world: World): number {
    let count = 0;
    for (const [entity] of world.query(ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (health && health.current > 0) count++;
    }
    return count;
  }

  private transition(newState: WaveState): void {
    this._state = newState;
    this.eventBus?.emit('wave:stateChanged', { newState, waveNumber: this._waveNumber });
  }
}

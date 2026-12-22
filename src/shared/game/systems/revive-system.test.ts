import { resetAllComponentStores } from '@shared/game/components/registry';
import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthStore } from '../components/health';
import { PlayerInfoStore } from '../components/player-info';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { World } from '../ecs/World';

import {
  DOWN_TIMER_MS,
  REVIVE_DURATION_MS,
  REVIVE_HP_FRACTION,
  REVIVE_RANGE,
  ReviveSystem,
} from './revive-system';

// ── Helpers ────────────────────────────────────────────────────────────────

function makeWorld(): World {
  const world = new World();
  world.registerStore(TransformStore);
  world.registerStore(PlayerTagStore);
  world.registerStore(PlayerInfoStore);
  world.registerStore(HealthStore);
  return world;
}

interface PlayerOpts {
  x?: number;
  y?: number;
  hp?: number;
  maxHp?: number;
  playerId?: string;
  colorIndex?: number;
}

function addPlayer(world: World, opts: PlayerOpts = {}): number {
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, {
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    rotation: 0,
  });
  world.addComponent(entity, PlayerTagStore, { speed: 200 });
  world.addComponent(entity, PlayerInfoStore, {
    playerId: opts.playerId ?? 'player-' + String(entity),
    nickname: 'Player ' + String(entity),
    colorIndex: opts.colorIndex ?? 0,
    isDowned: false,
    downTimer: 0,
    reviveProgress: 0,
  });
  world.addComponent(entity, HealthStore, {
    current: opts.hp ?? 100,
    max: opts.maxHp ?? 100,
    iFrameTimer: 0,
    iFrameDuration: 500,
    damageFlashTimer: 0,
    damageFlashDuration: 200,
  });
  return entity;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('ReviveSystem', () => {
  let world: World;
  let eventBus: EventBus;
  let interactMap: Map<number, boolean>;
  let onAllDead: ReturnType<typeof vi.fn>;
  let system: ReviveSystem;

  beforeEach(() => {
    // Clear static component stores between tests
    resetAllComponentStores();

    world = makeWorld();
    eventBus = new EventBus();
    interactMap = new Map();
    onAllDead = vi.fn();

    system = new ReviveSystem(
      (id) => interactMap.get(id) ?? false,
      onAllDead,
      eventBus,
    );
  });

  // ── Downed detection ──────────────────────────────────────────────────

  it('sets isDowned when player HP reaches 0', () => {
    const p = addPlayer(world, { hp: 0 });
    system.update(world, 16);

    const info = PlayerInfoStore.get(p);
    expect(info?.isDowned).toBe(true);
    // downTimer starts at DOWN_TIMER_MS and immediately ticks down by dt (16ms)
    expect(info?.downTimer).toBeGreaterThan(0);
    expect(info?.downTimer).toBeLessThanOrEqual(DOWN_TIMER_MS);
  });

  it('does NOT set isDowned when player HP > 0', () => {
    const p = addPlayer(world, { hp: 50 });
    system.update(world, 16);

    const info = PlayerInfoStore.get(p);
    expect(info?.isDowned).toBe(false);
  });

  it('emits player:downed event when HP reaches 0', () => {
    const onDowned = vi.fn();
    eventBus.on('player:downed', onDowned);

    const p = addPlayer(world, { hp: 0, playerId: 'p1' });
    system.update(world, 16);

    expect(onDowned).toHaveBeenCalledOnce();
    expect(onDowned).toHaveBeenCalledWith(expect.objectContaining({ entityId: p, playerId: 'p1' }));
  });

  it('emits player:downed only once per down event', () => {
    const onDowned = vi.fn();
    eventBus.on('player:downed', onDowned);

    addPlayer(world, { hp: 0 });
    system.update(world, 16);
    system.update(world, 16);

    expect(onDowned).toHaveBeenCalledOnce();
  });

  // ── Down timer ────────────────────────────────────────────────────────

  it('ticks down the downTimer each update', () => {
    const p = addPlayer(world, { hp: 0 });
    system.update(world, 1000);

    const info = PlayerInfoStore.get(p);
    expect(info?.downTimer).toBe(DOWN_TIMER_MS - 1000);
  });

  it('emits player:permanentDeath when downTimer expires', () => {
    const onDeath = vi.fn();
    eventBus.on('player:permanentDeath', onDeath);

    const p = addPlayer(world, { hp: 0, playerId: 'p1' });
    system.update(world, 16); // down
    system.update(world, DOWN_TIMER_MS); // expire

    expect(onDeath).toHaveBeenCalledOnce();
    expect(onDeath).toHaveBeenCalledWith({ entityId: p, playerId: 'p1' });
  });

  it('calls onAllDownedOrDead when sole player dies permanently', () => {
    addPlayer(world, { hp: 0 });
    system.update(world, 16); // downed
    system.update(world, DOWN_TIMER_MS); // permanent death

    expect(onAllDead).toHaveBeenCalled();
  });

  // ── Revive mechanic ───────────────────────────────────────────────────

  it('accumulates revive progress when stander holds E near downed player', () => {
    const reviver = addPlayer(world, { x: 0, y: 0, hp: 100 });
    const downed = addPlayer(world, { x: 30, y: 0, hp: 0 }); // within REVIVE_RANGE

    system.update(world, 16); // detect downed

    interactMap.set(reviver, true);
    system.update(world, REVIVE_DURATION_MS / 2);

    const info = PlayerInfoStore.get(downed);
    expect(info?.reviveProgress).toBeGreaterThan(0);
    expect(info?.reviveProgress).toBeLessThan(1);
    expect(info?.isDowned).toBe(true);
  });

  it('revives the downed player after REVIVE_DURATION_MS of holding E', () => {
    const revived = vi.fn();
    eventBus.on('player:revived', revived);

    const reviver = addPlayer(world, { x: 0, y: 0, hp: 100, playerId: 'reviver' });
    const downed = addPlayer(world, { x: 20, y: 0, hp: 0, playerId: 'downed' });

    system.update(world, 16); // detect downed

    interactMap.set(reviver, true);
    system.update(world, REVIVE_DURATION_MS); // full revive

    const info = PlayerInfoStore.get(downed);
    expect(info?.isDowned).toBe(false);
    expect(info?.reviveProgress).toBe(0);

    const health = HealthStore.get(downed);
    expect(health?.current).toBeCloseTo(health?.max ? health.max * REVIVE_HP_FRACTION : 50);

    expect(revived).toHaveBeenCalledOnce();
    expect(revived).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: downed, playerId: 'downed', reviverEntityId: reviver }),
    );
  });

  it('does NOT accumulate revive progress when stander is too far', () => {
    const reviver = addPlayer(world, { x: 0, y: 0, hp: 100 });
    const downed = addPlayer(world, { x: REVIVE_RANGE + 50, y: 0, hp: 0 });

    system.update(world, 16); // detect downed

    interactMap.set(reviver, true);
    system.update(world, REVIVE_DURATION_MS / 2);

    const info = PlayerInfoStore.get(downed);
    // Progress reset each tick (no standing player nearby)
    expect(info?.reviveProgress).toBe(0);
    expect(info?.isDowned).toBe(true);
  });

  it('does NOT accumulate progress without E key held', () => {
    const reviver = addPlayer(world, { x: 0, y: 0, hp: 100 });
    const downed = addPlayer(world, { x: 20, y: 0, hp: 0 });

    system.update(world, 16); // detect downed

    // E key NOT held
    interactMap.set(reviver, false);
    system.update(world, REVIVE_DURATION_MS / 2);

    const info = PlayerInfoStore.get(downed);
    expect(info?.reviveProgress).toBe(0);
    expect(info?.isDowned).toBe(true);
  });

  it('resets revive progress when E is released', () => {
    const reviver = addPlayer(world, { x: 0, y: 0, hp: 100 });
    const downed = addPlayer(world, { x: 20, y: 0, hp: 0 });

    system.update(world, 16); // detect downed

    // Hold E for a bit
    interactMap.set(reviver, true);
    system.update(world, REVIVE_DURATION_MS / 2);

    // Release E — progress resets next tick
    interactMap.set(reviver, false);
    system.update(world, 16);

    const info = PlayerInfoStore.get(downed);
    expect(info?.reviveProgress).toBe(0);
  });

  // ── Game over ─────────────────────────────────────────────────────────

  it('calls onAllDownedOrDead when all players are downed with timer expired', () => {
    const p1 = addPlayer(world, { hp: 0 });
    const p2 = addPlayer(world, { hp: 0 });

    system.update(world, 16); // both downed
    system.update(world, DOWN_TIMER_MS); // both expire

    expect(onAllDead).toHaveBeenCalled();
    expect(PlayerInfoStore.get(p1)?.isDowned).toBe(true);
    expect(PlayerInfoStore.get(p2)?.isDowned).toBe(true);
  });

  it('does NOT call onAllDownedOrDead when at least one player is alive', () => {
    addPlayer(world, { hp: 0 });
    addPlayer(world, { hp: 100 }); // alive

    system.update(world, 16);
    system.update(world, DOWN_TIMER_MS);

    expect(onAllDead).not.toHaveBeenCalled();
  });

  // ── Reset ─────────────────────────────────────────────────────────────

  it('reset clears downed state on all players', () => {
    const p = addPlayer(world, { hp: 0 });
    system.update(world, 16); // downed

    const infoBefore = PlayerInfoStore.get(p);
    expect(infoBefore?.isDowned).toBe(true);

    system.reset(world);

    const infoAfter = PlayerInfoStore.get(p);
    expect(infoAfter?.isDowned).toBe(false);
    expect(infoAfter?.downTimer).toBe(0);
    expect(infoAfter?.reviveProgress).toBe(0);
  });

  // ── Single player ─────────────────────────────────────────────────────

  it('does not fire onAllDownedOrDead for a single player still with down time', () => {
    addPlayer(world, { hp: 0 });

    system.update(world, 16); // downed, still has timer

    // Should NOT call yet (timer still running)
    expect(onAllDead).not.toHaveBeenCalled();
  });

  it('fires onAllDownedOrDead for a solo player when their timer expires', () => {
    addPlayer(world, { hp: 0 });

    system.update(world, 16); // downed
    system.update(world, DOWN_TIMER_MS + 100); // timer expires

    expect(onAllDead).toHaveBeenCalled();
  });
});

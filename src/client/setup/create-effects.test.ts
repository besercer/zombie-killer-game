import { EventBus } from '@shared/game/events/event-bus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createEffects } from './create-effects';
import type { SessionStats } from './create-systems';

// Stub wave system (only needs notifyZombieDeath)
function createStubWaveSystem() {
  return {
    deaths: 0,
    notifyZombieDeath() { this.deaths++; },
  };
}

// Mock localStorage and window.matchMedia
const localStorageMap = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => localStorageMap.get(key) ?? null,
  setItem: (key: string, value: string) => { localStorageMap.set(key, value); },
  removeItem: (key: string) => { localStorageMap.delete(key); },
});

vi.stubGlobal('window', {
  matchMedia: () => ({ matches: false }),
});
vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0; });

// Mock document for wave-complete flash element
const mockElement = { className: '', style: { cssText: '' }, classList: { add: vi.fn(), remove: vi.fn() }, innerHTML: '', addEventListener: vi.fn(), remove: vi.fn(), setAttribute: vi.fn(), appendChild: vi.fn(), querySelector: vi.fn(() => null) };
vi.stubGlobal('document', {
  createElement: () => mockElement,
  body: { appendChild: vi.fn() },
});

// Mock AudioContext (createEffects creates AudioManager which uses it)
vi.stubGlobal('AudioContext', class {
  state = 'running';
  createGain() { return { gain: { value: 0 }, connect: vi.fn() }; }
  createOscillator() { return { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, type: '', detune: { value: 0 } }; }
  createBufferSource() { return { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), buffer: null }; }
  createBiquadFilter() { return { connect: vi.fn(), frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, type: '' }; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  get sampleRate() { return 44100; }
  get currentTime() { return 0; }
  resume() { return Promise.resolve(); }
});

describe('createEffects', () => {
  let eventBus: EventBus;
  let wave: ReturnType<typeof createStubWaveSystem>;
  let stats: SessionStats;

  beforeEach(() => {
    localStorageMap.clear();
    eventBus = new EventBus();
    wave = createStubWaveSystem();
    stats = { shotsFired: 0, shotsHit: 0, damageDealt: 0, bossesKilled: 0, gameStartTime: 0 };
  });

  function callCreateEffects() {
    return createEffects({
      eventBus,
      waveSystem: wave as never,
      sessionStats: stats,
      playerId: 1,
      // Minimal World stub — boss:died counts living zombies via query()
      world: { query: () => [] } as never,
      tileMap: { getRoomAt: () => undefined, theme: 'bunker' } as never,
    });
  }

  it('returns all effect systems', () => {
    const effects = callCreateEffects();
    expect(effects.audio).toBeDefined();
    expect(effects.particles).toBeDefined();
    expect(effects.screenShake).toBeDefined();
    expect(effects.damageNumbers).toBeDefined();
    expect(effects.hitmarker).toBeDefined();
  });

  it('wires shot:fired event to update stats', () => {
    callCreateEffects();
    eventBus.emit('shot:fired', { pellets: 3, x: 100, y: 200, angle: 0, weaponType: 'pistol' });
    expect(stats.shotsFired).toBe(3);
  });

  it('wires projectile:hit event to update stats', () => {
    callCreateEffects();
    eventBus.emit('projectile:hit', { damage: 25, x: 100, y: 200 });
    expect(stats.shotsHit).toBe(1);
    expect(stats.damageDealt).toBe(25);
  });

  it('wires projectile:hit event to trigger hitmarker', () => {
    const effects = callCreateEffects();
    eventBus.emit('projectile:hit', { damage: 10, x: 0, y: 0 });
    expect(effects.hitmarker.isActive).toBe(true);
  });

  it('wires projectile:hit event to spawn damage number', () => {
    const effects = callCreateEffects();
    eventBus.emit('projectile:hit', { damage: 42, x: 150, y: 250 });
    expect(effects.damageNumbers.activeCount).toBe(1);
  });

  it('wires projectile:hit event to emit blood particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('projectile:hit', { damage: 10, x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires zombie:died event to notify wave system', () => {
    callCreateEffects();
    eventBus.emit('zombie:died', { entityId: 1, lootValue: 50, x: 100, y: 200 });
    expect(wave.deaths).toBe(1);
  });

  it('wires zombie:died event to emit loot particles when loot > 0', () => {
    const effects = callCreateEffects();
    eventBus.emit('zombie:died', { entityId: 1, lootValue: 25, x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires explosion:visual event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('explosion:visual', { x: 100, y: 200, radius: 80 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires grenade:exploded event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('grenade:exploded', { x: 50, y: 50, radius: 120 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires shot:fired event to emit muzzle flash particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('shot:fired', { pellets: 1, x: 100, y: 200, angle: 0, weaponType: 'pistol' });
    expect(effects.particles.activeCount).toBe(3); // muzzle_flash count: 3
  });

  it('wires item:picked event to sparks particles for any item', () => {
    const effects = callCreateEffects();
    eventBus.emit('item:picked', { entityId: 1, itemType: 'medkit', playerEntityId: 2, x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires item:picked (coins) event to an extra coin_rain burst', () => {
    const effects = callCreateEffects();
    const emitSpy = vi.spyOn(effects.particles, 'emit');
    eventBus.emit('item:picked', { entityId: 1, itemType: 'coins', playerEntityId: 2, x: 100, y: 200 });
    expect(emitSpy).toHaveBeenCalledWith('coin_rain', 100, 200);
  });

  it('does not emit coin_rain particles for non-coins pickups', () => {
    const effects = callCreateEffects();
    const emitSpy = vi.spyOn(effects.particles, 'emit');
    eventBus.emit('item:picked', { entityId: 1, itemType: 'medkit', playerEntityId: 2, x: 100, y: 200 });
    expect(emitSpy).not.toHaveBeenCalledWith('coin_rain', expect.anything(), expect.anything());
  });

  it('migrates old mute toggle to master volume 0', () => {
    localStorageMap.set('zk-audio-muted', 'true');
    const effects = callCreateEffects();
    expect(effects.audio.getVolume()).toBe(0);
    // Old key should be removed after migration
    expect(localStorageMap.has('zk-audio-muted')).toBe(false);
  });

  it('defaults gore level to 0 (off)', () => {
    const effects = callCreateEffects();
    expect(effects.goreLevel).toBe(0);
  });

  it('loads gore level from localStorage', () => {
    localStorageMap.set('zk-gore-level', '2');
    const effects = callCreateEffects();
    expect(effects.goreLevel).toBe(2);
  });

  it('migrates old zk-gore-enabled to level 1', () => {
    localStorageMap.set('zk-gore-enabled', 'true');
    const effects = callCreateEffects();
    expect(effects.goreLevel).toBe(1);
  });

  it('setGoreLevel updates the current level', () => {
    const effects = callCreateEffects();
    expect(effects.goreLevel).toBe(0);
    effects.setGoreLevel(2);
    expect(effects.goreLevel).toBe(2);
    effects.setGoreLevel(0);
    expect(effects.goreLevel).toBe(0);
  });

  it('loads VFX disabled setting from localStorage', () => {
    localStorageMap.set('zk-vfx-disabled', 'true');
    const effects = callCreateEffects();
    expect(effects.particles.isEnabled).toBe(false);
    expect(effects.screenShake.isEnabled).toBe(false);
    expect(effects.damageNumbers.isEnabled).toBe(false);
    expect(effects.hitmarker.isEnabled).toBe(false);
  });

  it('wires barricade:stateChanged event for audio', () => {
    const effects = callCreateEffects();
    // Just verify it doesn't throw — audio is mocked
    eventBus.emit('barricade:stateChanged', { entityId: 1, tileX: 3, tileY: 3, destroyed: true });
    eventBus.emit('barricade:stateChanged', { entityId: 1, tileX: 3, tileY: 3, destroyed: false });
    expect(effects.audio).toBeDefined();
  });

  it('wires wave:stateChanged ACTIVE/COMPLETE/GAME_OVER for audio', () => {
    const effects = callCreateEffects();
    // Just verify no crash — audio internals are mocked
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });
    eventBus.emit('wave:stateChanged', { newState: 'COMPLETE', waveNumber: 1 });
    eventBus.emit('wave:stateChanged', { newState: 'GAME_OVER', waveNumber: 5 });
    expect(effects.audio).toBeDefined();
  });

  it('wires player:downed event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('player:downed', { entityId: 1, playerId: 'p1', x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires player:revived event with particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('player:revived', { entityId: 1, playerId: 'p1', reviverEntityId: 2, x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  // ── Boss event wiring ──

  it('wires boss:spawned event for audio', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:spawned', { entityId: 1, bossType: 'brute', x: 100, y: 200 });
    expect(effects.audio).toBeDefined();
  });

  it('wires boss:slamImpact event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:slamImpact', { entityId: 1, x: 100, y: 200, radius: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires boss:chargeStart event with particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:chargeStart', { entityId: 1, x: 100, y: 200, vx: 1, vy: 0 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires boss:summon event with particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:summon', { entityId: 1, x: 100, y: 200, count: 3 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires boss:bolt event with particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:bolt', { entityId: 1, x: 100, y: 200, angle: 0 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
  });

  it('wires boss:phaseShift event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:phaseShift', { entityId: 1, fromX: 100, fromY: 200, toX: 300, toY: 400 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires boss:died event with particles and screen shake', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:died', { entityId: 1, bossType: 'brute', lootValue: 200, x: 100, y: 200 });
    expect(effects.particles.activeCount).toBeGreaterThan(0);
    expect(effects.screenShake.isActive).toBe(true);
  });

  it('wires boss:died event to increment bossesKilled stat', () => {
    callCreateEffects();
    eventBus.emit('boss:died', { entityId: 1, bossType: 'brute', lootValue: 300, x: 0, y: 0 });
    expect(stats.bossesKilled).toBe(1);
    eventBus.emit('boss:died', { entityId: 2, bossType: 'necromancer', lootValue: 500, x: 0, y: 0 });
    expect(stats.bossesKilled).toBe(2);
  });

  it('wires boss:died event to emit extra loot particles', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:died', { entityId: 1, bossType: 'brute', lootValue: 300, x: 100, y: 200 });
    // Boss death emits: boss_death + explosion + smoke + 4x loot = at least 7 bursts
    expect(effects.particles.activeCount).toBeGreaterThan(6);
  });

  it('wires boss:died to the victory moment (hit-stop + triumph slow-mo)', () => {
    const effects = callCreateEffects();
    eventBus.emit('boss:died', { entityId: 1, bossType: 'brute', lootValue: 300, x: 100, y: 200 });
    // Hit-stop swallows the next ~90ms of frame time
    expect(effects.hitStop.consume(16)).toBe(0);
    // Triumph slow-mo scales frame time down
    expect(effects.triumphEffect.scaleTime(100)).toBeLessThan(100);
  });

  // ── Perfect Wave Tracker ──

  it('perfectWaveTracker starts as perfect', () => {
    const effects = callCreateEffects();
    expect(effects.perfectWaveTracker.isPerfect).toBe(true);
  });

  it('perfectWaveTracker marks imperfect after player:damaged', () => {
    const effects = callCreateEffects();
    eventBus.emit('player:damaged', { amount: 10 });
    expect(effects.perfectWaveTracker.isPerfect).toBe(false);
  });

  it('perfectWaveTracker resets on wave ACTIVE', () => {
    const effects = callCreateEffects();
    eventBus.emit('player:damaged', { amount: 10 });
    expect(effects.perfectWaveTracker.isPerfect).toBe(false);
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 2 });
    expect(effects.perfectWaveTracker.isPerfect).toBe(true);
  });

  it('perfectWaveTracker stays perfect through wave without damage', () => {
    const effects = callCreateEffects();
    eventBus.emit('wave:stateChanged', { newState: 'ACTIVE', waveNumber: 1 });
    // No player:damaged emitted
    eventBus.emit('wave:stateChanged', { newState: 'COMPLETE', waveNumber: 1 });
    expect(effects.perfectWaveTracker.isPerfect).toBe(true);
  });
});

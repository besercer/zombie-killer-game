import { gameConfig, shopConfig, weaponsConfig } from '@shared/config';
import { TICK_DURATION } from '@shared/constants';
import { BarricadeStore } from '@shared/game/components/barricade';
import { CharacterClassStore } from '@shared/game/components/character-class';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { createWeaponData } from '@shared/game/entities/weapon-factory';
import { WaveState } from '@shared/game/systems/wave-system';
import { generateMap } from '@shared/map/map-generator';
import { mapDataForWave } from '@shared/maps';
import type { InputMessage } from '@shared/network/protocol';
import type { MapRotatePayload } from '@shared/network/socket-events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import arenaJson from '../../shared/maps/arena.json';

import { ServerGameInstance } from './server-game-instance';

/** Helper: create a minimal arena map for fast tests. */
function createSmallMapJson(): unknown {
  return {
    name: 'TestArena',
    width: 10,
    height: 10,
    terrain: [
      'WWWWWWWWWW',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'W........W',
      'WWWWWWWWWW',
    ],
    playerSpawn: { x: 5, y: 5 },
    spawnPoints: [
      { x: 1, y: 1, weight: 1 },
      { x: 8, y: 1, weight: 1 },
    ],
    barricades: [],
  };
}

/** Helper: create a default InputMessage. */
function createInput(overrides: Partial<InputMessage> = {}): InputMessage {
  return {
    seq: 1,
    keys: [],
    mouseAngle: 0,
    mouseDown: false,
    actions: [],
    ...overrides,
  };
}

describe('ServerGameInstance', () => {
  let instance: ServerGameInstance;

  /** Equip an entity with a pistol (ranged weapon) for shooting tests. */
  function equipPistol(entityId: number): void {
    const pistolCfg = weaponsConfig['pistol'];
    if (!pistolCfg) throw new Error('pistol config not found');
    const pistol = createWeaponData('pistol', pistolCfg);
    const existing = WeaponStore.get(entityId);
    if (existing) {
      Object.assign(existing, pistol);
    }
    const inv = WeaponInventoryStore.get(entityId);
    if (inv) {
      inv.slots[inv.activeSlot] = { ...pistol };
    }
  }

  beforeEach(() => {
    instance = new ServerGameInstance(createSmallMapJson());
  });

  afterEach(() => {
    instance.destroy();
  });

  // ── Construction ──

  describe('constructor', () => {
    it('creates an instance with a valid map', () => {
      expect(instance).toBeDefined();
      expect(instance.tileMap.name).toBe('TestArena');
      expect(instance.tileMap.width).toBe(10);
      expect(instance.tileMap.height).toBe(10);
    });

    it('creates an instance with the arena map', () => {
      const arenaInstance = new ServerGameInstance(arenaJson);
      expect(arenaInstance.tileMap.name).toBe('Arena');
      expect(arenaInstance.tileMap.width).toBe(60);
      expect(arenaInstance.tileMap.height).toBe(40);
      arenaInstance.destroy();
    });

    it('builds NavGrid from tile map walls', () => {
      expect(instance.navGrid.width).toBe(10);
      expect(instance.navGrid.height).toBe(10);
      // Corner should be blocked (wall)
      expect(instance.navGrid.isWalkable(0, 0)).toBe(false);
      // Interior should be walkable
      expect(instance.navGrid.isWalkable(5, 5)).toBe(true);
    });

    it('starts with tick 0 and not running', () => {
      expect(instance.tick).toBe(0);
      expect(instance.isRunning()).toBe(false);
    });
  });

  // ── Player Management ──

  describe('addPlayer / removePlayer', () => {
    it('adds a player with all required components', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      expect(entityId).toBeDefined();
      expect(instance.playerCount).toBe(1);

      // Check all components are present
      expect(TransformStore.get(entityId)).toBeDefined();
      expect(PlayerTagStore.get(entityId)).toBeDefined();
      expect(HealthStore.get(entityId)).toBeDefined();
      expect(WeaponStore.get(entityId)).toBeDefined();
      expect(WeaponInventoryStore.get(entityId)).toBeDefined();
      expect(CurrencyStore.get(entityId)).toBeDefined();
      expect(GrenadeInventoryStore.get(entityId)).toBeDefined();
      expect(UpgradeStore.get(entityId)).toBeDefined();
    });

    it('spawns player at map spawn point', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      const transform = TransformStore.get(entityId);

      expect(transform).toBeDefined();
      expect(transform?.x).toBe(instance.tileMap.playerSpawn.x);
      expect(transform?.y).toBe(instance.tileMap.playerSpawn.y);
    });

    it('gives player a pistol as active weapon with knife backup', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      const weapon = WeaponStore.get(entityId);

      expect(weapon).toBeDefined();
      expect(weapon?.weaponType).toBe('pistol');

      const inventory = WeaponInventoryStore.get(entityId);
      expect(inventory?.slots[0]?.weaponType).toBe('knife');
      expect(inventory?.slots[1]?.weaponType).toBe('pistol');
      expect(inventory?.activeSlot).toBe(1);
    });

    it('gives player starting grenade count from config', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      const inv = GrenadeInventoryStore.get(entityId);

      expect(inv).toBeDefined();
      expect(inv?.count).toBe(gameConfig.grenade.startCount);
    });

    it('returns existing entityId for duplicate player', () => {
      const first = instance.addPlayer('p1', 'Alice');
      const second = instance.addPlayer('p1', 'Alice');
      expect(first).toBe(second);
      expect(instance.playerCount).toBe(1);
    });

    it('adds multiple players', () => {
      instance.addPlayer('p1', 'Alice');
      instance.addPlayer('p2', 'Bob');
      instance.addPlayer('p3', 'Charlie');
      expect(instance.playerCount).toBe(3);
    });

    it('removes a player', () => {
      instance.addPlayer('p1', 'Alice');
      expect(instance.playerCount).toBe(1);

      instance.removePlayer('p1');
      expect(instance.playerCount).toBe(0);
    });

    it('removing non-existent player is a no-op', () => {
      instance.removePlayer('nonexistent');
      expect(instance.playerCount).toBe(0);
    });

    it('getPlayerEntityId returns entityId for existing player', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      expect(instance.getPlayerEntityId('p1')).toBe(entityId);
    });

    it('getPlayerEntityId returns undefined for missing player', () => {
      expect(instance.getPlayerEntityId('missing')).toBeUndefined();
    });
  });

  // ── Tick Execution ──

  describe('tickOnce', () => {
    it('increments tick counter', () => {
      instance.addPlayer('p1', 'Alice');
      expect(instance.tick).toBe(0);

      instance.tickOnce();
      expect(instance.tick).toBe(1);

      instance.tickOnce();
      expect(instance.tick).toBe(2);
    });

    it('runs without error with players present', () => {
      instance.addPlayer('p1', 'Alice');
      instance.addPlayer('p2', 'Bob');

      // Run 10 ticks without errors
      for (let i = 0; i < 10; i++) {
        instance.tickOnce();
      }

      expect(instance.tick).toBe(10);
    });

    it('runs without error with no players', () => {
      instance.tickOnce();
      expect(instance.tick).toBe(1);
    });
  });

  // ── Input Processing ──

  describe('applyInput', () => {
    it('processes movement input (WASD)', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      const startTransform = TransformStore.get(entityId);
      const startX = startTransform?.x ?? 0;

      // Send input with 'd' key (move right)
      instance.applyInput('p1', createInput({ keys: ['d'], seq: 1 }));
      instance.tickOnce();

      const afterTransform = TransformStore.get(entityId);
      // Player should have moved right
      expect(afterTransform?.x).toBeGreaterThan(startX);
    });

    it('processes aim angle', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      const targetAngle = Math.PI / 4;
      instance.applyInput('p1', createInput({ mouseAngle: targetAngle, seq: 1 }));
      instance.tickOnce();

      const transform = TransformStore.get(entityId);
      expect(transform?.rotation).toBeCloseTo(targetAngle);
    });

    it('processes reload action', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      equipPistol(entityId); // Knife has no reload — test with ranged weapon
      const weapon = WeaponStore.get(entityId);

      // Empty the magazine
      if (weapon) {
        weapon.ammoInMag = 0;
      }

      // Send reload action
      instance.applyInput('p1', createInput({
        seq: 1,
        actions: [{ type: 'reload' }],
      }));
      instance.tickOnce();

      // Weapon should now be reloading
      const updatedWeapon = WeaponStore.get(entityId);
      expect(updatedWeapon?.reloadTimer).toBeGreaterThan(0);
    });

    it('processes weapon switch action', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      // Add a second weapon to slot 1
      const inventory = WeaponInventoryStore.get(entityId);
      if (inventory) {
        const weapon = WeaponStore.get(entityId);
        if (weapon) {
          inventory.slots[1] = { ...weapon, weaponType: 'shotgun' };
        }
      }

      // Switch to slot 1
      instance.applyInput('p1', createInput({
        seq: 1,
        actions: [{ type: 'weaponSwitch', slot: 1 }],
      }));
      instance.tickOnce();

      const updatedInventory = WeaponInventoryStore.get(entityId);
      expect(updatedInventory?.activeSlot).toBe(1);
    });

    it('drops input for unknown player', () => {
      // Should not throw
      instance.applyInput('unknown', createInput({ seq: 1 }));
      instance.tickOnce();
    });

    it('respects MAX_QUEUED_INPUTS limit', () => {
      instance.addPlayer('p1', 'Alice');

      // Queue more than MAX_QUEUED_INPUTS
      for (let i = 0; i < 20; i++) {
        instance.applyInput('p1', createInput({ seq: i }));
      }

      // Should not throw, excess inputs are dropped
      instance.tickOnce();
    });

    it('tracks last processed input sequence per player', () => {
      instance.addPlayer('p1', 'Alice');

      instance.applyInput('p1', createInput({ seq: 5 }));
      instance.tickOnce();

      const snapshot = instance.getSnapshot();
      expect(snapshot.lastProcessedInput['p1']).toBe(5);
    });
  });

  // ── Snapshot Generation ──

  describe('getSnapshot', () => {
    it('returns a complete snapshot', () => {
      instance.addPlayer('p1', 'Alice');
      instance.tickOnce();

      const snapshot = instance.getSnapshot();

      expect(snapshot.tick).toBe(1);
      expect(snapshot.gameState).toBe('IN_GAME');
      expect(snapshot.wave).toBeDefined();
      expect(snapshot.wave.waveNumber).toBe(1);
      expect(snapshot.players).toHaveLength(1);
      expect(snapshot.zombies).toBeDefined();
      expect(snapshot.projectiles).toBeDefined();
      expect(snapshot.barricades).toBeDefined();
      expect(snapshot.grenades).toBeDefined();
      expect(snapshot.lastProcessedInput).toBeDefined();
    });

    it('includes correct player state', () => {
      instance.addPlayer('p1', 'Alice');
      instance.tickOnce();

      const snapshot = instance.getSnapshot();
      const playerState = snapshot.players[0];

      expect(playerState).toBeDefined();
      expect(playerState?.playerId).toBe('p1');
      expect(playerState?.nickname).toBe('Alice');
      expect(playerState?.hp).toBe(gameConfig.player.maxHp);
      expect(playerState?.maxHp).toBe(gameConfig.player.maxHp);
      expect(playerState?.activeWeapon).toBe('pistol');
      expect(playerState?.isDowned).toBe(false);
      expect(playerState?.currency).toBe(shopConfig.startingCurrency);
    });

    it('includes all players in snapshot', () => {
      instance.addPlayer('p1', 'Alice');
      instance.addPlayer('p2', 'Bob');
      instance.tickOnce();

      const snapshot = instance.getSnapshot();
      expect(snapshot.players).toHaveLength(2);

      const playerIds = snapshot.players.map((p) => p.playerId);
      expect(playerIds).toContain('p1');
      expect(playerIds).toContain('p2');
    });

    it('wave info starts in PREP state', () => {
      instance.addPlayer('p1', 'Alice');
      instance.tickOnce();

      const snapshot = instance.getSnapshot();
      expect(snapshot.wave.waveState).toBe('PREP');
      expect(snapshot.wave.waveNumber).toBe(1);
      expect(snapshot.wave.prepTimeLeft).toBeGreaterThan(0);
    });
  });

  // ── Start / Stop / Destroy ──

  describe('start / stop / destroy', () => {
    it('starts and stops the game loop', () => {
      vi.useFakeTimers();

      instance.addPlayer('p1', 'Alice');
      instance.start();
      expect(instance.isRunning()).toBe(true);

      // Advance time to run a few ticks
      vi.advanceTimersByTime(100);
      expect(instance.tick).toBeGreaterThan(0);

      instance.stop();
      expect(instance.isRunning()).toBe(false);

      vi.useRealTimers();
    });

    it('start is idempotent', () => {
      vi.useFakeTimers();

      instance.addPlayer('p1', 'Alice');
      instance.start();
      instance.start(); // Should not create a second interval
      expect(instance.isRunning()).toBe(true);

      instance.stop();

      vi.useRealTimers();
    });

    it('destroy cleans up everything', () => {
      instance.addPlayer('p1', 'Alice');
      instance.start();
      instance.destroy();

      expect(instance.isRunning()).toBe(false);
      expect(instance.playerCount).toBe(0);
    });

    it('destroy leaves no component rows behind for the next game on the same slice', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      expect(TransformStore.has(entityId)).toBe(true);
      expect(CharacterClassStore.has(entityId)).toBe(true);

      instance.destroy();

      expect(TransformStore.has(entityId)).toBe(false);
      expect(CharacterClassStore.has(entityId)).toBe(false);
    });
  });

  // ── Snapshot Callback ──

  describe('snapshot callback', () => {
    it('calls snapshot callback at ~20Hz', () => {
      vi.useFakeTimers();

      const snapshots: number[] = [];
      instance.setSnapshotCallback((snapshot) => {
        snapshots.push(snapshot.tick);
      });

      instance.addPlayer('p1', 'Alice');
      instance.start();

      // Run for 100ms = 6 ticks at 60Hz, should get ~2 snapshots at 20Hz
      vi.advanceTimersByTime(100);
      instance.stop();

      expect(snapshots.length).toBeGreaterThanOrEqual(1);
      expect(snapshots.length).toBeLessThanOrEqual(3);

      vi.useRealTimers();
    });
  });

  // ── Game Over Callback ──

  describe('game over callback', () => {
    it('triggers game over when all players die', () => {
      let gameOverWave = -1;
      instance.setGameOverCallback((wave) => {
        gameOverWave = wave;
      });

      const entityId = instance.addPlayer('p1', 'Alice');

      // Kill the player
      const health = HealthStore.get(entityId);
      if (health) {
        health.current = 0;
        health.iFrameTimer = 0;
      }

      // Run enough ticks for the wave system to detect all players dead
      for (let i = 0; i < 5; i++) {
        instance.tickOnce();
      }

      expect(gameOverWave).toBe(1);
      expect(instance.isRunning()).toBe(false);
    });
  });

  // ── Barricade Setup ──

  describe('barricades', () => {
    it('creates barricade entities from map data', () => {
      const mapWithBarricades = {
        ...createSmallMapJson() as Record<string, unknown>,
        barricades: [
          { x: 3, y: 3 },
          { x: 6, y: 6 },
        ],
      };

      const barricadeInstance = new ServerGameInstance(mapWithBarricades);

      const barricades: number[] = [];
      for (const [entity] of barricadeInstance.world.query(BarricadeStore)) {
        barricades.push(entity);
      }

      expect(barricades).toHaveLength(2);
      barricadeInstance.destroy();
    });
  });

  // ── Shooting ──

  describe('shooting', () => {
    it('fires projectile when mouse is clicked', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      equipPistol(entityId); // Knife is melee — test with ranged weapon

      // Verify entity query works - iterate manually
      let queryCount = 0;
      for (const [eid] of instance.world.query(TransformStore, WeaponStore, PlayerTagStore)) {
        if (eid === entityId) queryCount++;
      }
      expect(queryCount).toBe(1);

      // Make weapon automatic to avoid mouseJustDown complexity
      const weapon = WeaponStore.get(entityId);
      expect(weapon).toBeDefined();
      if (weapon) {
        weapon.automatic = true;
        weapon.fireCooldownTimer = 0;
        weapon.reloadTimer = 0;
      }
      const ammoBeforeFire = weapon?.ammoInMag ?? 0;
      expect(ammoBeforeFire).toBeGreaterThan(0);

      // Send input with mouseDown=true (automatic fires on hold)
      instance.applyInput('p1', createInput({ seq: 1, mouseDown: true, mouseAngle: 0 }));
      instance.tickOnce();

      // Check if ammo was consumed (proves ShootingSystem fired)
      const weaponAfterFire = WeaponStore.get(entityId);
      expect(weaponAfterFire?.ammoInMag).toBe(ammoBeforeFire - 1);
    });

    it('fires continuously with automatic weapon when mouse held', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      equipPistol(entityId); // Knife is melee — test with ranged weapon

      // Give player an automatic weapon with no cooldown
      const weapon = WeaponStore.get(entityId);
      expect(weapon).toBeDefined();
      if (weapon) {
        weapon.automatic = true;
        weapon.fireCooldownMs = 0; // No cooldown for test
        weapon.ammoInMag = 100;
      }
      const startAmmo = weapon?.ammoInMag ?? 0;

      // Hold mouse down over multiple ticks (automatic fires on continuous hold)
      instance.applyInput('p1', createInput({ seq: 1, mouseDown: true }));
      instance.tickOnce();
      instance.applyInput('p1', createInput({ seq: 2, mouseDown: true }));
      instance.tickOnce();
      instance.applyInput('p1', createInput({ seq: 3, mouseDown: true }));
      instance.tickOnce();

      // With automatic weapon and no cooldown, should have consumed ammo on each tick
      const weaponAfter = WeaponStore.get(entityId);
      expect(weaponAfter?.ammoInMag).toBe(startAmmo - 3);
    });
  });

  // ── Shop actions (MP server-side processing) ──

  describe('shop actions during PREP phase', () => {
    it('processes shopPurchase weapon action and adds weapon to inventory', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      // Give player enough currency
      const currency = CurrencyStore.get(entityId);
      expect(currency).toBeDefined();
      if (currency) currency.amount = 9999;

      // Shotgun is not in starting inventory (knife + pistol are), so it can be purchased
      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'shotgun' }],
      });
      instance.tickOnce();

      const inventory = WeaponInventoryStore.get(entityId);
      const hasShotgun = inventory?.slots.some((s) => s?.weaponType === 'shotgun');
      expect(hasShotgun).toBe(true);
    });

    it('processes shopPurchase ammo and refills reserve ammo', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      equipPistol(entityId);

      // Drain reserve ammo
      const weapon = WeaponStore.get(entityId);
      if (weapon) weapon.reserveAmmo = 0;
      const inventory = WeaponInventoryStore.get(entityId);
      const slot = inventory?.slots.find((s) => s?.weaponType === 'pistol');
      if (slot) slot.reserveAmmo = 0;

      // Give enough currency
      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 9999;

      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'ammo', itemId: '' }],
      });
      instance.tickOnce();

      const weaponAfter = WeaponStore.get(entityId);
      expect((weaponAfter?.reserveAmmo ?? 0)).toBeGreaterThan(0);
    });

    it('processes shopPurchase grenade and increases grenade count', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      const grenades = GrenadeInventoryStore.get(entityId);
      const before = grenades?.count ?? 0;

      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 9999;

      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'grenade', itemId: '' }],
      });
      instance.tickOnce();

      const grenadesAfter = GrenadeInventoryStore.get(entityId);
      expect((grenadesAfter?.count ?? 0)).toBeGreaterThan(before);
    });

    it('processes shopUpgrade and applies upgrade to weapon', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      equipPistol(entityId);

      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 9999;

      const weaponBefore = WeaponStore.get(entityId);
      const damageBefore = weaponBefore?.damage ?? 0;

      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopUpgrade', weaponType: 'pistol', stat: 'damage' }],
      });
      instance.tickOnce();

      const upgrades = UpgradeStore.get(entityId);
      expect(upgrades?.levels['pistol']?.['damage']).toBe(1);

      const weaponAfter = WeaponStore.get(entityId);
      expect((weaponAfter?.damage ?? 0)).toBeGreaterThan(damageBefore);
    });

    it('does not process shop actions when wave is ACTIVE', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 9999;

      // Force wave to ACTIVE by marking ready and ticking
      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'ready' }],
      });
      instance.tickOnce();

      const inventoryBefore = WeaponInventoryStore.get(entityId);
      const pistolsBefore = inventoryBefore?.slots.filter((s) => s?.weaponType === 'pistol').length ?? 0;

      // Now try to buy during ACTIVE phase
      instance.applyInput('p1', {
        seq: 2, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'pistol' }],
      });
      instance.tickOnce();

      const inventoryAfter = WeaponInventoryStore.get(entityId);
      const pistolsAfter = inventoryAfter?.slots.filter((s) => s?.weaponType === 'pistol').length ?? 0;
      expect(pistolsAfter).toBe(pistolsBefore); // No change during ACTIVE phase
    });

    it('ignores purchase when player cannot afford it', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      // Give zero currency — can't afford anything
      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 0;

      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'shotgun' }],
      });
      instance.tickOnce();

      const inventory = WeaponInventoryStore.get(entityId);
      const hasShotgun = inventory?.slots.some((s) => s?.weaponType === 'shotgun');
      expect(hasShotgun).toBe(false);
    });

    it('deducts currency on successful weapon purchase', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      const currency = CurrencyStore.get(entityId);
      if (currency) currency.amount = 9999;

      // Use shotgun (not pistol — player already starts with pistol)
      instance.applyInput('p1', {
        seq: 1, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'shotgun' }],
      });
      instance.tickOnce();

      const currencyAfter = CurrencyStore.get(entityId);
      expect((currencyAfter?.amount ?? 9999)).toBeLessThan(9999);
    });
  });

  // ── Poison Puddle Hazards (server-authoritative) ──

  describe('poison puddle hazards', () => {
    /** Component stores are module singletons — scrub before each test so a
     *  HazardSystem query across Transform/Health/PlayerTag cannot pick up
     *  stale entries left by earlier tests' (different) World instances. */
    beforeEach(() => {
      resetAllComponentStores();
    });

    it('damages a player standing inside a hazard entity on a fixed cadence', () => {
      const entityId = instance.addPlayer('p1', 'Alice');
      const transform = TransformStore.get(entityId);

      const hazardEntity = instance.world.createEntity();
      instance.world.addComponent(hazardEntity, HazardStore, {
        x: transform?.x ?? 0, y: transform?.y ?? 0,
        radius: 64, dps: gameConfig.poisonPuddle.dps,
      });

      const before = HealthStore.get(entityId)?.current ?? 0;

      const ticksNeeded = Math.ceil(gameConfig.poisonPuddle.tickIntervalMs / TICK_DURATION);
      for (let i = 0; i < ticksNeeded; i++) instance.tickOnce();

      const after = HealthStore.get(entityId)?.current ?? 0;
      expect(after).toBeLessThan(before);
    });

    it('never damages a player standing outside the hazard radius', () => {
      const entityId = instance.addPlayer('p1', 'Alice');

      const hazardEntity = instance.world.createEntity();
      instance.world.addComponent(hazardEntity, HazardStore, {
        x: 99999, y: 99999, // far from the player's spawn position
        radius: 64, dps: gameConfig.poisonPuddle.dps,
      });

      const before = HealthStore.get(entityId)?.current ?? 0;
      const ticksNeeded = Math.ceil(gameConfig.poisonPuddle.tickIntervalMs / TICK_DURATION);
      for (let i = 0; i < ticksNeeded; i++) instance.tickOnce();

      expect(HealthStore.get(entityId)?.current ?? 0).toBe(before);
    });

    it('creates one hazard entity per map-data poison puddle (lab theme spore sector)', () => {
      let found = false;
      for (let seed = 0; seed < 30 && !found; seed++) {
        const mapData = generateMap(seed, 'lab');
        if (mapData.poisonPuddles.length === 0) continue;
        found = true;

        resetAllComponentStores();
        const inst = new ServerGameInstance(mapData);
        const hazardCount = [...inst.world.query(HazardStore)].length;
        expect(hazardCount).toBe(mapData.poisonPuddles.length);
        inst.destroy();
      }
      expect(found).toBe(true);
    });
  });

  // ── Map Rotation (theme boundary) ──

  describe('map rotation', () => {
    const SEED = 'AAAAAA';

    /**
     * Component stores are module singletons — scrub before each rotation test
     * so `world.query()` in rotateMap cannot see stale entries whose entity ids
     * happen to be alive in the fresh world.
     *
     * This used to be a hand-written list of stores, and the list was the bug:
     * when lights became server-side entities (#613) it did not include
     * `LightSourceStore`, so a leftover light id from an earlier test collided
     * with the fresh world's player id and rotation destroyed the player.
     * `resetAllComponentStores()` is the whole registry and cannot fall behind
     * — that is exactly why #607 introduced it.
     */
    beforeEach(() => {
      resetAllComponentStores();
    });

    function createRotatableInstance(): ServerGameInstance {
      return new ServerGameInstance(mapDataForWave(SEED, 1), 'normal', undefined, SEED);
    }

    it('rotates to the lab map at the wave-10 PREP boundary, deferred to the next tick', () => {
      const inst = createRotatableInstance();
      const rotations: MapRotatePayload[] = [];
      inst.setMapRotateCallback((payload) => rotations.push(payload));

      expect(inst.tileMap.theme).toBe('bunker');
      inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 10 });

      // The listener only flags — the rebuild happens at the top of the next tick
      expect(inst.tileMap.theme).toBe('bunker');
      expect(rotations).toHaveLength(0);

      inst.tickOnce();
      expect(inst.tileMap.theme).toBe('lab');
      expect(rotations).toEqual([{ wave: 10, theme: 'lab' }]);
      inst.destroy();
    });

    it('teleports players onto the new spawn and refreshes the nav grid', () => {
      const inst = createRotatableInstance();
      const entityId = inst.addPlayer('p1', 'Alice');

      inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 10 });
      inst.tickOnce();

      const transform = TransformStore.get(entityId);
      expect(transform?.x).toBe(inst.tileMap.playerSpawn.x);
      expect(transform?.y).toBe(inst.tileMap.playerSpawn.y);

      // NavGrid must mirror the new layout everywhere
      for (let y = 0; y < inst.tileMap.height; y++) {
        for (let x = 0; x < inst.tileMap.width; x++) {
          expect(inst.navGrid.isWalkable(x, y)).toBe(!inst.tileMap.isSolid(x, y));
        }
      }
      inst.destroy();
    });

    it('destroys old hazard puddle entities and recreates them for the new map', () => {
      const inst = createRotatableInstance();
      const oldHazard = inst.world.createEntity();
      inst.world.addComponent(oldHazard, HazardStore, {
        x: 1, y: 1, radius: 64, dps: gameConfig.poisonPuddle.dps,
      });

      inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 10 });
      inst.tickOnce();

      expect(inst.world.isAlive(oldHazard)).toBe(false);
      // Whatever the new (lab) map rolled, hazard entities must match it exactly.
      const hazardCount = [...inst.world.query(HazardStore)].length;
      expect(hazardCount).toBe(inst.tileMap.poisonPuddles.length);
      inst.destroy();
    });

    it('does not rotate within the same theme', () => {
      const inst = createRotatableInstance();
      const rotations: MapRotatePayload[] = [];
      inst.setMapRotateCallback((payload) => rotations.push(payload));

      inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 5 });
      inst.tickOnce();

      expect(inst.tileMap.theme).toBe('bunker');
      expect(rotations).toHaveLength(0);
      inst.destroy();
    });

    it('does not rotate without a seed code', () => {
      const inst = new ServerGameInstance(mapDataForWave(SEED, 1));
      const rotations: MapRotatePayload[] = [];
      inst.setMapRotateCallback((payload) => rotations.push(payload));

      inst.eventBus.emit('wave:stateChanged', { newState: WaveState.PREP, waveNumber: 10 });
      inst.tickOnce();

      expect(inst.tileMap.theme).toBe('bunker');
      expect(rotations).toHaveLength(0);
      inst.destroy();
    });
  });
});

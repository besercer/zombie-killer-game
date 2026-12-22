import { gameConfig, shopConfig } from '@shared/config';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { World } from '@shared/game/ecs/World';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ServerPlayerManager } from './server-player-manager';

/** Minimal 10x10 map JSON for tests. */
const TEST_MAP_JSON = {
  name: 'TestMap',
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
  spawnPoints: [{ x: 1, y: 1, weight: 1 }],
  barricades: [],
};

describe('ServerPlayerManager', () => {
  let pm: ServerPlayerManager;
  let world: World;
  let tileMap: TileMap;

  beforeEach(() => {
    world = new World();
    // Register all stores needed by addPlayer
    world.registerStore(TransformStore);
    world.registerStore(PlayerTagStore);
    world.registerStore(PlayerInfoStore);
    world.registerStore(HealthStore);
    world.registerStore(WeaponStore);
    world.registerStore(WeaponInventoryStore);
    world.registerStore(CurrencyStore);
    world.registerStore(GrenadeInventoryStore);
    world.registerStore(UpgradeStore);

    tileMap = tileMapFromJSON(TEST_MAP_JSON);
    pm = new ServerPlayerManager();
  });

  afterEach(() => {
    pm.clear();
  });

  // ── addPlayer ──

  describe('addPlayer', () => {
    it('creates a player entity and tracks it', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');

      expect(entityId).toBeDefined();
      expect(pm.playerCount).toBe(1);
      expect(pm.players.has('p1')).toBe(true);
      expect(pm.entityToPlayer.get(entityId)).toBe('p1');
    });

    it('spawns at map playerSpawn position', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const transform = TransformStore.get(entityId);

      expect(transform?.x).toBe(tileMap.playerSpawn.x);
      expect(transform?.y).toBe(tileMap.playerSpawn.y);
    });

    it('gives player knife (slot 0) and pistol (slot 1) with pistol active', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');

      const weapon = WeaponStore.get(entityId);
      expect(weapon?.weaponType).toBe('pistol');

      const inv = WeaponInventoryStore.get(entityId);
      expect(inv?.slots[0]?.weaponType).toBe('knife');
      expect(inv?.slots[1]?.weaponType).toBe('pistol');
      expect(inv?.activeSlot).toBe(1);
    });

    it('gives pistol limited reserve ammo (18)', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const inv = WeaponInventoryStore.get(entityId);
      const pistolSlot = inv?.slots[1];

      expect(pistolSlot?.reserveAmmo).toBe(18);
    });

    it('starts with starting currency from shop config', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const currency = CurrencyStore.get(entityId);

      expect(currency?.amount).toBe(shopConfig.startingCurrency);
    });

    it('sets grenade inventory from config', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const grenades = GrenadeInventoryStore.get(entityId);

      expect(grenades?.count).toBe(gameConfig.grenade.startCount);
      expect(grenades?.cooldownTimer).toBe(0);
    });

    it('sets player info with nickname and colorIndex', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice', 3);
      const info = PlayerInfoStore.get(entityId);

      expect(info?.playerId).toBe('p1');
      expect(info?.nickname).toBe('Alice');
      expect(info?.colorIndex).toBe(3);
      expect(info?.isDowned).toBe(false);
    });

    it('initializes input state and kill count', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');

      expect(pm.inputQueues.get('p1')).toEqual([]);
      expect(pm.kills.get('p1')).toBe(0);
    });

    it('returns existing entityId for duplicate playerId', () => {
      const first = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const second = pm.addPlayer(world, tileMap, 'p1', 'Alice');

      expect(first).toBe(second);
      expect(pm.playerCount).toBe(1);
    });

    it('supports multiple players', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');
      pm.addPlayer(world, tileMap, 'p2', 'Bob');
      pm.addPlayer(world, tileMap, 'p3', 'Charlie');

      expect(pm.playerCount).toBe(3);
    });

    it('defaults colorIndex to 0', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      const info = PlayerInfoStore.get(entityId);

      expect(info?.colorIndex).toBe(0);
    });
  });

  // ── removePlayer ──

  describe('removePlayer', () => {
    it('removes a player and cleans up all tracking maps', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');

      pm.removePlayer(world, 'p1');

      expect(pm.playerCount).toBe(0);
      expect(pm.players.has('p1')).toBe(false);
      expect(pm.entityToPlayer.has(entityId)).toBe(false);
      expect(pm.inputStates.has(entityId)).toBe(false);
      expect(pm.inputQueues.has('p1')).toBe(false);
      expect(pm.prevMouseDown.has(entityId)).toBe(false);
    });

    it('is a no-op for non-existent player', () => {
      pm.removePlayer(world, 'nonexistent');
      expect(pm.playerCount).toBe(0);
    });

    it('only removes the specified player', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');
      pm.addPlayer(world, tileMap, 'p2', 'Bob');

      pm.removePlayer(world, 'p1');

      expect(pm.playerCount).toBe(1);
      expect(pm.players.has('p2')).toBe(true);
    });
  });

  // ── applyInput ──

  describe('applyInput', () => {
    it('queues input messages for a player', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');

      pm.applyInput('p1', { seq: 1, keys: ['w'], mouseAngle: 0, mouseDown: false, actions: [] });
      pm.applyInput('p1', { seq: 2, keys: ['a'], mouseAngle: 0, mouseDown: false, actions: [] });

      expect(pm.inputQueues.get('p1')).toHaveLength(2);
    });

    it('ignores input for non-existent player', () => {
      pm.applyInput('unknown', { seq: 1, keys: [], mouseAngle: 0, mouseDown: false, actions: [] });
      // Should not throw
    });

    it('respects MAX_QUEUED_INPUTS cap', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');

      for (let i = 0; i < 20; i++) {
        pm.applyInput('p1', { seq: i, keys: [], mouseAngle: 0, mouseDown: false, actions: [] });
      }

      const queue = pm.inputQueues.get('p1');
      expect(queue?.length).toBeLessThanOrEqual(10); // MAX_QUEUED_INPUTS = 10
    });
  });

  // ── getPlayerEntityId ──

  describe('getPlayerEntityId', () => {
    it('returns entityId for existing player', () => {
      const entityId = pm.addPlayer(world, tileMap, 'p1', 'Alice');
      expect(pm.getPlayerEntityId('p1')).toBe(entityId);
    });

    it('returns undefined for missing player', () => {
      expect(pm.getPlayerEntityId('missing')).toBeUndefined();
    });
  });

  // ── getKillRecord ──

  describe('getKillRecord', () => {
    it('returns empty record with no players', () => {
      expect(pm.getKillRecord()).toEqual({});
    });

    it('returns kill counts for all players', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');
      pm.addPlayer(world, tileMap, 'p2', 'Bob');

      pm.kills.set('p1', 5);
      pm.kills.set('p2', 10);

      const record = pm.getKillRecord();
      expect(record).toEqual({ p1: 5, p2: 10 });
    });
  });

  // ── clear ──

  describe('clear', () => {
    it('clears all tracking state', () => {
      pm.addPlayer(world, tileMap, 'p1', 'Alice');
      pm.addPlayer(world, tileMap, 'p2', 'Bob');

      pm.clear();

      expect(pm.playerCount).toBe(0);
      expect(pm.entityToPlayer.size).toBe(0);
      expect(pm.inputStates.size).toBe(0);
      expect(pm.inputQueues.size).toBe(0);
      expect(pm.prevMouseDown.size).toBe(0);
      expect(pm.kills.size).toBe(0);
    });
  });
});

import { charactersConfig, gameConfig, shopConfig, weaponsConfig } from '@shared/config';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import type { EntityId } from '@shared/game/ecs/Entity';
import type { World } from '@shared/game/ecs/World';
import { createPlayer } from '@shared/game/entities/player';
import { createWeaponData } from '@shared/game/entities/weapon-factory';
import { applyCharacterPassives } from '@shared/game/systems/character-passive-applicator';
import type { TileMap } from '@shared/map/tile-map';
import type { InputMessage } from '@shared/network/protocol';
import { MAX_QUEUED_INPUTS } from '@shared/network/protocol';

import { createEmptyInput } from './server-input-handler';
import type { ServerInputState } from './server-input-handler';

/** Maps a player socket ID to their entity ID. */
export interface PlayerEntry {
  playerId: string;
  nickname: string;
  entityId: EntityId;
}

/**
 * Manages player lifecycle: join, leave, input queuing, kill tracking.
 */
export class ServerPlayerManager {
  readonly players = new Map<string, PlayerEntry>();
  readonly entityToPlayer = new Map<EntityId, string>();
  readonly inputStates = new Map<EntityId, ServerInputState>();
  readonly inputQueues = new Map<string, InputMessage[]>();
  readonly prevMouseDown = new Map<EntityId, boolean>();
  readonly kills = new Map<string, number>();

  get playerCount(): number {
    return this.players.size;
  }

  /** Add a player to the game. Returns the created entity ID. */
  addPlayer(world: World, tileMap: TileMap, playerId: string, nickname: string, colorIndex = 0, classId = 'soldier'): EntityId {
    if (this.players.has(playerId)) {
      const existing = this.players.get(playerId);
      if (existing) return existing.entityId;
    }

    const spawn = tileMap.playerSpawn;
    const entityId = createPlayer(world, spawn.x, spawn.y, {
      speed: gameConfig.player.speed,
      maxHp: gameConfig.player.maxHp,
      iFrameDuration: gameConfig.player.iFrameDuration,
      damageFlashDuration: gameConfig.player.damageFlashDuration,
    });

    // Slot 0: knife (melee backup), Slot 1: pistol with limited ammo (active)
    const knifeConfig = weaponsConfig['knife'];
    const pistolConfig = weaponsConfig['pistol'];
    const knife = knifeConfig ? createWeaponData('knife', knifeConfig) : null;
    const pistol = pistolConfig ? createWeaponData('pistol', pistolConfig) : null;
    if (pistol) {
      pistol.reserveAmmo = 18; // 12 in mag + 18 reserve = 30 total
    }
    const activeWeapon = pistol ?? knife;
    if (activeWeapon) {
      world.addComponent(entityId, WeaponStore, { ...activeWeapon });
    }
    world.addComponent(entityId, WeaponInventoryStore, {
      slots: [knife ? { ...knife } : null, pistol ? { ...pistol } : null, null, null],
      activeSlot: pistol ? 1 : 0,
    });

    // Add currency (match singleplayer starting amount)
    world.addComponent(entityId, CurrencyStore, { amount: shopConfig.startingCurrency });

    // Add grenade inventory
    world.addComponent(entityId, GrenadeInventoryStore, {
      count: gameConfig.grenade.startCount,
      cooldownTimer: 0,
      cooldownMs: gameConfig.grenade.cooldown * 1000,
    });

    // Add upgrade tracker
    world.addComponent(entityId, UpgradeStore, { levels: {} });

    // Add player info (color index from lobby selection)
    world.addComponent(entityId, PlayerInfoStore, {
      playerId,
      nickname,
      colorIndex,
      isDowned: false,
      downTimer: 0,
      reviveProgress: 0,
    });

    // Apply character class passives (speed, reloadSpeed, medkitBonus, etc.)
    const charClass = charactersConfig[classId as keyof typeof charactersConfig];
    if (charClass) {
      const startGrenades = charClass.passives.startGrenades;
      if (startGrenades !== undefined) {
        const inv = world.getComponent(entityId, GrenadeInventoryStore);
        if (inv) inv.count = Math.min(startGrenades, gameConfig.grenade.maxCount);
      }
      applyCharacterPassives(entityId, classId as keyof typeof charactersConfig, charClass.passives, world);
    }

    // Track player
    const entry: PlayerEntry = { playerId, nickname, entityId };
    this.players.set(playerId, entry);
    this.entityToPlayer.set(entityId, playerId);
    this.inputStates.set(entityId, createEmptyInput());
    this.inputQueues.set(playerId, []);
    this.prevMouseDown.set(entityId, false);
    this.kills.set(playerId, 0);

    return entityId;
  }

  /** Remove a player from the game. */
  removePlayer(world: World, playerId: string): void {
    const entry = this.players.get(playerId);
    if (!entry) return;

    world.destroyEntity(entry.entityId);
    this.players.delete(playerId);
    this.entityToPlayer.delete(entry.entityId);
    this.inputStates.delete(entry.entityId);
    this.inputQueues.delete(playerId);
    this.prevMouseDown.delete(entry.entityId);
  }

  /** Queue an InputMessage from a client. */
  applyInput(playerId: string, input: InputMessage): void {
    const queue = this.inputQueues.get(playerId);
    if (!queue) return;

    // Cap queue size to prevent memory abuse
    if (queue.length < MAX_QUEUED_INPUTS) {
      queue.push(input);
    }
  }

  /** Get the entity ID for a player. */
  getPlayerEntityId(playerId: string): EntityId | undefined {
    return this.players.get(playerId)?.entityId;
  }

  /** Build kill record for game over reporting. */
  getKillRecord(): Record<string, number> {
    const record: Record<string, number> = {};
    for (const [playerId, count] of this.kills) {
      record[playerId] = count;
    }
    return record;
  }

  /** Clear all tracking state. */
  clear(): void {
    this.players.clear();
    this.entityToPlayer.clear();
    this.inputStates.clear();
    this.inputQueues.clear();
    this.prevMouseDown.clear();
    this.kills.clear();
  }
}

import { gameConfig, waveConfig, type ItemConfig } from '@shared/config';

import { applyDamageBuff, applySpeedBuff, BuffsStore, createBuffs } from '../components/buffs';
import { CharacterClassStore } from '../components/character-class';
import { CurrencyStore } from '../components/currency';
import { GrenadeInventoryStore } from '../components/grenade';
import { HealthStore } from '../components/health';
import { ItemStore } from '../components/item';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { WeaponStore } from '../components/weapon';
import { WeaponInventoryStore } from '../components/weapon-inventory';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { EventBus } from '../events/event-bus';

import { applyDamage, applyShield } from './health-system';
import { lootWaveFactor } from './wave-scaling';
import { EXPLOSION_EDGE_FALLOFF } from './zombie-death-system';

/**
 * Checks proximity between players and items, applying pickup effects.
 *
 * Effects per item type:
 * - ammo: refill active weapon magazine by ammoPercent
 * - grenade: add grenadeCount grenades
 * - medkit: heal by healAmount (capped at maxHp)
 * - armor: grant a damage-absorbing shield up to shieldMax
 * - speed: temporary movement speed multiplier
 * - coins: instant currency, scaled by the wave loot-growth factor
 * - damage_boost: temporary outgoing-damage multiplier
 * - nuke: area damage to nearby zombies (bosses immune), same falloff as an explosion
 */
export class ItemPickupSystem extends System {
  readonly priority = 86; // Just after ItemSpawnSystem

  /**
   * Current wave number, tracked from `wave:stateChanged` — used to scale coins
   * pickups by the same loot-growth factor as zombie loot. This class has no
   * `reset()` method (nothing else on it needs resetting today); the field
   * simply defaults to 1 on construction, matching a fresh game's wave count.
   */
  private currentWave = 1;

  constructor(
    private readonly config: ItemConfig,
    private readonly eventBus: EventBus,
  ) {
    super();
    this.eventBus.on('wave:stateChanged', ({ waveNumber }) => {
      this.currentWave = waveNumber;
    });
  }

  update(world: World, _dt: number): void {
    const pickupRadiusSq = this.config.pickupRadius * this.config.pickupRadius;

    for (const [itemEntity, itemTransform, item] of world.query(TransformStore, ItemStore)) {
      let picked = false;

      for (const [playerEntity, playerTransform] of world.query(TransformStore, PlayerTagStore)) {
        const dx = itemTransform.x - playerTransform.x;
        const dy = itemTransform.y - playerTransform.y;
        if (dx * dx + dy * dy > pickupRadiusSq) continue;

        // Skip if player cannot benefit from this item
        if (!this.canPickup(world, playerEntity, item.itemType)) continue;

        // Apply item effect
        this.applyEffect(world, playerEntity, item.itemType, itemTransform.x, itemTransform.y);

        this.eventBus.emit('item:picked', {
          entityId: itemEntity,
          itemType: item.itemType,
          playerEntityId: playerEntity,
          x: itemTransform.x,
          y: itemTransform.y,
        });

        picked = true;
        break; // One player picks up the item
      }

      if (picked) {
        world.destroyEntity(itemEntity);
      }
    }
  }

  private canPickup(world: World, playerEntity: number, itemType: string): boolean {
    if (itemType === 'grenade') {
      const grenadeInv = world.getComponent(playerEntity, GrenadeInventoryStore);
      if (grenadeInv && grenadeInv.count >= gameConfig.grenade.maxCount) return false;
    }
    // Leave armor lying for a teammate whose shield is not full yet.
    if (itemType === 'armor') {
      const shieldMax = this.config.types['armor']?.shieldMax;
      const health = world.getComponent(playerEntity, HealthStore);
      if (shieldMax !== undefined && health && (health.shield ?? 0) >= shieldMax) return false;
    }
    return true;
  }

  private applyEffect(world: World, playerEntity: number, itemType: string, x: number, y: number): void {
    const typeCfg = this.config.types[itemType];
    if (!typeCfg) return;

    if (itemType === 'ammo' && typeCfg.ammoPercent) {
      const weapon = world.getComponent(playerEntity, WeaponStore);
      const inventory = world.getComponent(playerEntity, WeaponInventoryStore);
      if (weapon && inventory) {
        // Refill reserve ammo for active weapon
        const addAmount = Math.ceil(weapon.magazineSize * typeCfg.ammoPercent);
        weapon.reserveAmmo += addAmount;
        // Also update the inventory slot
        const slot = inventory.slots[inventory.activeSlot];
        if (slot) {
          slot.reserveAmmo = weapon.reserveAmmo;
        }
      }
    }

    if (itemType === 'grenade' && typeCfg.grenadeCount) {
      const grenadeInv = world.getComponent(playerEntity, GrenadeInventoryStore);
      if (grenadeInv && grenadeInv.count < gameConfig.grenade.maxCount) {
        grenadeInv.count = Math.min(grenadeInv.count + typeCfg.grenadeCount, gameConfig.grenade.maxCount);
      }
    }

    if (itemType === 'medkit' && typeCfg.healAmount) {
      const health = world.getComponent(playerEntity, HealthStore);
      if (health) {
        const cls = CharacterClassStore.get(playerEntity);
        const mult = cls?.passives.medkitEffectivenessMultiplier ?? 1;
        const heal = typeCfg.healAmount * mult;
        health.current = Math.min(health.current + heal, health.max);
      }
    }

    if (itemType === 'armor' && typeCfg.shieldAmount && typeCfg.shieldMax) {
      const health = world.getComponent(playerEntity, HealthStore);
      if (health) {
        applyShield(health, typeCfg.shieldAmount, typeCfg.shieldMax);
      }
    }

    if (itemType === 'speed' && typeCfg.speedMultiplier && typeCfg.durationMs) {
      // Timed multiplier instead of writing the base speed: BuffTickSystem counts
      // it down with the simulation clock, and movement composes it at read time.
      let buffs = world.getComponent(playerEntity, BuffsStore);
      if (!buffs) {
        buffs = createBuffs();
        world.addComponent(playerEntity, BuffsStore, buffs);
      }
      applySpeedBuff(buffs, typeCfg.speedMultiplier, typeCfg.durationMs);
    }

    if (itemType === 'coins' && typeCfg.currencyAmount) {
      const currency = world.getComponent(playerEntity, CurrencyStore);
      if (currency) {
        // Same wave-loot-growth factor zombie kills use, so coin drops stay
        // proportionally relevant as waves scale up.
        const factor = lootWaveFactor(this.currentWave, waveConfig.lootGrowthPerWave);
        currency.amount += Math.round(typeCfg.currencyAmount * factor);
      }
    }

    if (itemType === 'damage_boost' && typeCfg.damageMultiplier && typeCfg.durationMs) {
      // Same timed-multiplier pattern as the speed buff: BuffTickSystem counts it
      // down, and outgoing damage is composed at read time (composeOutgoingDamage).
      let buffs = world.getComponent(playerEntity, BuffsStore);
      if (!buffs) {
        buffs = createBuffs();
        world.addComponent(playerEntity, BuffsStore, buffs);
      }
      applyDamageBuff(buffs, typeCfg.damageMultiplier, typeCfg.durationMs);
    }

    if (itemType === 'nuke' && typeCfg.nukeDamage && typeCfg.nukeRadius) {
      this.triggerNuke(world, x, y, typeCfg.nukeRadius, typeCfg.nukeDamage);
    }
  }

  /**
   * Nuke pickup: area damage to nearby zombies with the same linear falloff as
   * a zombie's own death explosion (100% at center, 25% at the edge). Bosses are
   * immune and players are never targeted — this is a zombie-clearing item only.
   */
  private triggerNuke(world: World, x: number, y: number, radius: number, maxDamage: number): void {
    this.eventBus.emit('explosion:visual', { x, y, radius });

    for (const [, transform, zombie, health] of world.query(TransformStore, ZombieTagStore, HealthStore)) {
      if (zombie.isBoss) continue;

      const dx = transform.x - x;
      const dy = transform.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius) continue;

      const falloff = 1 - EXPLOSION_EDGE_FALLOFF * (dist / radius);
      const damage = Math.round(maxDamage * falloff);
      if (damage > 0) {
        applyDamage(health, damage);
      }
    }
  }
}

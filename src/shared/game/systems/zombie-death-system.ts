import { zombiesConfig } from '@shared/config';
import type { EventBus } from '@shared/game/events/event-bus';

import { CurrencyStore } from '../components/currency';
import { HealthStore } from '../components/health';
import { PlayerTagStore } from '../components/player-tag';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import type { World } from '../ecs/World';
import type { ZombieManager } from '../entities/zombie';
import { gameRandom } from '../rng';

import { applyDamage } from './health-system';
import type { ItemSpawnSystem } from './item-spawn-system';

const DEATH_DELAY_MS = 300;
/** Linear falloff: 100% at center, 25% at edge (same as grenade). Exported so the
 * nuke item pickup effect shares the exact same falloff curve. */
export const EXPLOSION_EDGE_FALLOFF = 0.75;

interface DyingZombie {
  entityId: number;
  timer: number;
  lootValue: number;
  lootAwarded: boolean;
  explosionTriggered: boolean;
  explosionRadius: number;
  explosionDamage: number;
  dropChance: number;
  dropTable: string[];
  /** False for zombies spawned on top of the wave budget — see WaveSystem.notifyZombieDeath (#611). */
  countsTowardWave: boolean;
}

/**
 * Handles zombie death: detects dead zombies, awards loot to players,
 * triggers explosions for exploding types, waits 300ms for death visual,
 * then despawns to pool.
 *
 * Chain reactions: an explosion can kill nearby zombies, triggering
 * their own death (and explosion, if exploding type) on the next tick.
 *
 * @see STORY-4.3, STORY-4.4
 */
export class ZombieDeathSystem extends System {
  readonly priority = 85; // After HealthSystem (80)
  private readonly dying: DyingZombie[] = [];

  constructor(
    private readonly zombieManager: ZombieManager,
    private readonly itemSpawnSystem: ItemSpawnSystem,
    private readonly eventBus?: EventBus,
  ) {
    super();
  }

  /** Clear dying queue and despawn all dying zombies immediately. */
  reset(): void {
    for (const dying of this.dying) {
      this.zombieManager.despawn(dying.entityId);
    }
    this.dying.length = 0;
  }

  update(world: World, dt: number): void {
    // Detect newly dead zombies
    for (const [entity, zombie] of world.query(ZombieTagStore)) {
      const health = HealthStore.get(entity);
      if (!health || health.current > 0) continue;

      // Check if already in dying list
      if (this.dying.some((d) => d.entityId === entity)) continue;

      this.dying.push({
        entityId: entity,
        timer: DEATH_DELAY_MS,
        lootValue: zombie.lootValue,
        lootAwarded: false,
        explosionTriggered: false,
        explosionRadius: zombie.explosionRadius,
        explosionDamage: zombie.explosionDamage,
        dropChance: zombie.dropChance,
        dropTable: zombie.dropTable,
        // Captured now, not at despawn time: the pooled tag gets recycled.
        countsTowardWave: zombie.countsTowardWave !== false,
      });

      // Splitter: bursts into its spawn kin at the moment of death
      if (zombie.splitInto !== undefined) {
        this.spawnSplitlings(entity, zombie.splitInto, zombie.splitCount ?? 2);
      }
    }

    // Process dying zombies
    const toRemove: number[] = [];
    for (let i = 0; i < this.dying.length; i++) {
      const dying = this.dying[i];
      if (!dying) continue;

      // Award loot + trigger explosion on first tick of death
      if (!dying.lootAwarded) {
        dying.lootAwarded = true;
        this.awardLoot(world, dying.lootValue);
        const dyingTransform = TransformStore.get(dying.entityId);
        const dx = dyingTransform?.x ?? 0;
        const dy = dyingTransform?.y ?? 0;
        // Boss death event (separate from zombie:died for boss-specific VFX)
        const zombieTag = ZombieTagStore.get(dying.entityId);
        this.eventBus?.emit('zombie:died', {
          entityId: dying.entityId, lootValue: dying.lootValue,
          x: dx, y: dy, zombieType: zombieTag?.zombieType,
          countsTowardWave: dying.countsTowardWave,
        });

        // Item drop on death — delegated so kill drops share the map cap, TTL
        // and creation path with the timed spawn (ItemSpawnSystem).
        this.itemSpawnSystem.trySpawnKillDrop(world, dx, dy, dying.dropChance, dying.dropTable);
        if (zombieTag?.isBoss) {
          this.eventBus?.emit('boss:died', {
            entityId: dying.entityId, bossType: zombieTag.zombieType,
            lootValue: dying.lootValue, x: dx, y: dy,
          });
        }
      }

      if (!dying.explosionTriggered && dying.explosionRadius > 0) {
        dying.explosionTriggered = true;
        this.triggerExplosion(world, dying.entityId, dying.explosionRadius, dying.explosionDamage);
      }

      // Tick down death timer
      dying.timer -= dt;
      if (dying.timer <= 0) {
        this.zombieManager.despawn(dying.entityId);
        toRemove.push(i);
      }
    }

    // Remove despawned entries (reverse order to preserve indices)
    for (let i = toRemove.length - 1; i >= 0; i--) {
      const idx = toRemove[i];
      if (idx !== undefined) {
        this.dying.splice(idx, 1);
      }
    }
  }

  private triggerExplosion(
    world: World,
    zombieEntity: number,
    radius: number,
    maxDamage: number,
  ): void {
    const origin = TransformStore.get(zombieEntity);
    if (!origin) return;

    const { x: ox, y: oy } = origin;

    // Visual callback
    this.eventBus?.emit('explosion:visual', { x: ox, y: oy, radius });

    // Apply damage to all entities with Health in radius (except self)
    for (const [entity, transform, health] of world.query(TransformStore, HealthStore)) {
      if (entity === zombieEntity) continue;

      const dx = transform.x - ox;
      const dy = transform.y - oy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > radius) continue;

      // Linear falloff: 100% at center, 25% at edge
      const falloff = 1 - EXPLOSION_EDGE_FALLOFF * (dist / radius);
      const damage = Math.round(maxDamage * falloff);
      if (damage > 0) {
        applyDamage(health, damage);
      }
    }
  }

  /** Splitter mechanic: spawn the split-kin in a small ring around the corpse. */
  private spawnSplitlings(dyingEntity: number, splitInto: string, count: number): void {
    const config = zombiesConfig[splitInto];
    const transform = TransformStore.get(dyingEntity);
    if (!config || !transform) return;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + gameRandom() * 0.8;
      const dist = 18 + gameRandom() * 14;
      this.zombieManager.spawn({
        x: transform.x + Math.cos(angle) * dist,
        y: transform.y + Math.sin(angle) * dist,
        zombieType: splitInto,
        config,
        countsTowardWave: false, // bonus enemies, not part of the wave budget (#611)
      });
    }
  }

  private awardLoot(world: World, lootValue: number): void {
    // Award to all players
    for (const [entity] of world.query(PlayerTagStore)) {
      const currency = CurrencyStore.get(entity);
      if (currency) {
        currency.amount += lootValue;
      }
    }
  }

  /** Number of zombies currently in death animation. */
  get dyingCount(): number {
    return this.dying.length;
  }
}
